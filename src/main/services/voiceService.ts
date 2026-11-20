import { execFile, ChildProcess } from 'child_process'

export interface VoiceListenResponse {
  success: boolean
  text?: string
  error?: string
}

export class VoiceService {
  private currentProcess: ChildProcess | null = null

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
