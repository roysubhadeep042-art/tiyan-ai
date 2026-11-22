import { execFile, ChildProcess } from 'child_process'
import { aiProviderManager } from './aiProvider'

export interface VoiceListenResponse {
  success: boolean
  text?: string
  error?: string
}

export class VoiceService {
  private currentProcess: ChildProcess | null = null
  private currentSpeakProcess: ChildProcess | null = null

  /**
   * Run offline text-to-speech using Windows PowerShell System.Speech.Synthesis
   */
  async speak(text: string, rate: number = 1.0): Promise<{ success: boolean; error?: string }> {
    this.stopSpeaking()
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
      const ps = execFile(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
        {
          windowsHide: true,
          timeout: 30000,
          encoding: 'utf-8'
        },
        (error, _stdout, stderr) => {
          this.currentSpeakProcess = null
          if (error) {
            resolve({ success: false, error: stderr?.trim() || error.message })
          } else {
            resolve({ success: true })
          }
        }
      )
      this.currentSpeakProcess = ps
    })
  }

  /**
   * Stop any active speech synthesis output
   */
  stopSpeaking(): void {
    if (this.currentSpeakProcess) {
      try {
        this.currentSpeakProcess.kill()
      } catch {
        // ignore
      }
      this.currentSpeakProcess = null
    }
  }

  /**
   * Stop all active voice operations (listening and speaking) - Jarvis Barge-In
   */
  stop(): void {
    this.cancel()
    this.stopSpeaking()
  }

  /**
   * Run offline push-to-talk speech recognition using Windows' built-in System.Speech.Recognition
   */
  async listen(timeoutSeconds: number = 6): Promise<VoiceListenResponse> {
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

  /**
   * Transcribe recorded audio using OmniRoute STT (POST /v1/audio/transcriptions)
   */
  async transcribeAudio(
    audioBuffer: Buffer,
    mimeType: string = 'audio/webm'
  ): Promise<{ success: boolean; text?: string; error?: string }> {
    try {
      if (!audioBuffer || audioBuffer.length === 0) {
        return { success: false, error: 'Empty audio buffer' }
      }

      const apiKey = aiProviderManager.getApiKey()
      const url = 'http://localhost:20128/v1/audio/transcriptions'

      const formData = new FormData()
      const blob = new Blob([audioBuffer], { type: mimeType })
      formData.append('file', blob, 'audio.webm')
      formData.append('model', 'groq/whisper-large-v3-turbo')
      formData.append('language', 'en')

      const headers: Record<string, string> = {}
      if (apiKey) {
        headers['Authorization'] = `Bearer ${apiKey}`
      }

      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 10000)

      let res: Response
      try {
        res = await fetch(url, {
          method: 'POST',
          headers,
          body: formData,
          signal: controller.signal
        })
      } catch (fetchErr: any) {
        clearTimeout(timer)
        return {
          success: false,
          error: `OmniRoute STT unavailable: ${fetchErr?.message || 'Connection refused or timed out'}`
        }
      }
      clearTimeout(timer)

      if (!res.ok) {
        const errText = await res.text().catch(() => '')
        return {
          success: false,
          error: `OmniRoute STT error (HTTP ${res.status}): ${errText.slice(0, 150) || res.statusText}`
        }
      }

      let data: any
      try {
        data = await res.json()
      } catch {
        return {
          success: false,
          error: 'OmniRoute STT returned invalid non-JSON response'
        }
      }

      const text = data?.text || data?.transcript || ''
      if (!text.trim()) {
        return {
          success: false,
          error: 'No speech recognized in audio.'
        }
      }

      return {
        success: true,
        text: text.trim()
      }
    } catch (err: any) {
      return {
        success: false,
        error: `OmniRoute STT unavailable: ${err?.message || 'Internal transcription error'}`
      }
    }
  }
}

export const voiceService = new VoiceService()
