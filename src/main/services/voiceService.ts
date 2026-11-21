import { execFile, ChildProcess } from 'child_process'

export interface VoiceListenResponse {
  success: boolean
  text?: string
  error?: string
}

export class VoiceService {
  private currentProcess: ChildProcess | null = null

  /**
      * Run offline text-to-speech using Windows PowerShell System.Speech.Synthesis
   */
  async speak(text: string, rate: number = 1.0): Promise<{ success: boolean; error?: string }> {
    const cleanText = (text || '').replace(/"/g, '`"').trim()
    if (!cleanText) return { success: true }

    // PowerShell rate range is typically -10 to 10. Map 0.5-2.0 speed to -4 to 4
    const psRate = Math.min(10, Math.max(-10, Math.round((rate - 1.0) * 8)))

    const script = `
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Speech
try {
  $synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
  $synth.Rate = ${psRate}
  $synth.Speak("${cleanText}")
  $synth.Dispose()
  exit 0
} catch {
  [Console]::Error.WriteLine($_.Exception.Message)
  exit 1
}
`

    return new Promise((resolve) => {
      execFile(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
        {
          windowsHide: true,
          timeout: 30000,
          encoding: 'utf-8'
        },
        (error, _stdout, stderr) => {
          if (error) {
            resolve({ success: false, error: stderr?.trim() || error.message })
          } else {
            resolve({ success: true })
          }
        }
      )
    })
  }

  /**
   * Run offline push-to-talk speech recognition using Windows' built-in System.Speech.Recognition
   */
  async listen(timeoutSeconds: number = 6): Promise<VoiceListenResponse> {
    // If a listening process is already active, stop it
    if (this.currentProcess) {
      try {
        this.currentProcess.kill()
      } catch {
        // ignore
      }
      this.currentProcess = null
    }

    return new Promise((resolve) => {
      const script = `
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Speech
try {
  $engine = New-Object System.Speech.Recognition.SpeechRecognitionEngine
  $engine.SetInputToDefaultAudioDevice()
  $engine.InitialSilenceTimeout = [TimeSpan]::FromSeconds(10)
  $grammar = New-Object System.Speech.Recognition.DictationGrammar
  $engine.LoadGrammar($grammar)
  $result = $engine.Recognize([TimeSpan]::FromSeconds(${timeoutSeconds}))
  if ($result -ne $null -and $result.Text) {
    [Console]::WriteLine($result.Text)
  }
} catch {
  [Console]::Error.WriteLine($_.Exception.Message)
  exit 1
} finally {
  if ($engine -ne $null) {
    $engine.Dispose()
  }
}
`

      const ps = execFile(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
        {
          windowsHide: true,
          timeout: (timeoutSeconds + 6) * 1000,
          encoding: 'utf-8'
        },
        (error, stdout, stderr) => {
          this.currentProcess = null

          if (error && error.killed) {
            resolve({ success: false, text: '', error: 'Listening cancelled or timed out.' })
            return
          }

          if (stderr && stderr.trim()) {
            const errTrim = stderr.trim()
            if (errTrim.includes('audio input device') || errTrim.includes('No audio')) {
              resolve({
                success: false,
                text: '',
                error: 'No active microphone found. Connect a microphone or check Windows audio settings.'
              })
              return
            }
            resolve({ success: false, text: '', error: `Windows Speech error: ${errTrim}` })
            return
          }

          const recognized = (stdout || '').trim()
          resolve({ success: true, text: recognized })
        }
      )

      this.currentProcess = ps
    })
  }

  cancel(): void {
    if (this.currentProcess) {
      try {
        this.currentProcess.kill()
      } catch {
        // ignore
      }
      this.currentProcess = null
    }
  }
}

export const voiceService = new VoiceService()
