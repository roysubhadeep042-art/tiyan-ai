import { execFile, ChildProcess } from 'child_process'
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts'
import { aiProviderManager } from './aiProvider'

export interface VoiceListenResponse {
  success: boolean
  text?: string
  error?: string
}

const REGIONAL_CULTURE_MAP: Record<string, string[]> = {
  en: ['en-US', 'en-IN', 'en-GB'],
  bn: ['bn-BD', 'bn-IN'],
  zh: ['zh-CN', 'zh-TW'],
  es: ['es-ES', 'es-MX'],
  ar: ['ar-SA', 'ar-EG'],
  hi: ['hi-IN'],
  fr: ['fr-FR', 'fr-CA']
}

const EDGE_VOICE_MAP: Record<string, { primary: string; fallback?: string }> = {
  en: { primary: 'en-US-AriaNeural', fallback: 'en-IN-NeerjaNeural' },
  bn: { primary: 'bn-IN-TanishaaNeural', fallback: 'bn-BD-NabanitaNeural' },
  zh: { primary: 'zh-CN-XiaoxiaoNeural' },
  es: { primary: 'es-ES-ElviraNeural', fallback: 'es-MX-DaliaNeural' },
  ar: { primary: 'ar-SA-ZariyahNeural', fallback: 'ar-EG-SalmaNeural' },
  hi: { primary: 'hi-IN-SwaraNeural' },
  fr: { primary: 'fr-FR-DeniseNeural', fallback: 'fr-CA-SylvieNeural' }
}

export function detectLanguageFromText(text: string): string {
  const sample = (text || '').trim()
  if (!sample) return 'en'
  if (/[\u0980-\u09FF]/.test(sample)) return 'bn'
  if (/[\u0900-\u097F]/.test(sample)) return 'hi'
  if (/[\u0600-\u06FF]/.test(sample)) return 'ar'
  if (/[\u4E00-\u9FFF]/.test(sample)) return 'zh'

  const lower = sample.toLowerCase()
  const banglishRegex = /\b(kemon|acho|kemon acho|namaskar|nomoshkar|ki korcho|valo|bhalo|achi|tumi|ki khobor|ki abostha|dhonnobad)\b/i
  if (banglishRegex.test(lower)) return 'bn'

  if (/[¿¡ñ]|\b(hola|gracias|buenos|cómo|qué|dónde|por favor|necesito|quiero|está)\b/i.test(lower)) {
    return 'es'
  }
  if (/[çœ]|\b(bonjour|merci|comment|pourquoi|salut|s'il vous plaît|je veux|est-ce que)\b/i.test(lower)) {
    return 'fr'
  }
  return 'en'
}

function normalizeLanguageCode(raw?: string): string | undefined {
  if (!raw) return undefined
  const lower = raw.toLowerCase().trim()
  if (!lower || lower === 'auto') return undefined
  if (lower.startsWith('en')) return 'en'
  if (lower.startsWith('bn') || lower.includes('bengali') || lower.includes('bangla')) return 'bn'
  if (lower.startsWith('es') || lower.includes('spanish')) return 'es'
  if (lower.startsWith('ar') || lower.includes('arabic')) return 'ar'
  if (lower.startsWith('zh') || lower.includes('chinese') || lower.includes('mandarin')) return 'zh'
  if (lower.startsWith('fr') || lower.includes('french')) return 'fr'
  if (lower.startsWith('hi') || lower.includes('hindi')) return 'hi'
  return undefined
}

export class VoiceService {
  private currentProcess: ChildProcess | null = null
  private currentSpeakProcess: ChildProcess | null = null

  /**
   * Synthesize natural speech using Edge Neural TTS with automatic Windows SAPI offline fallback.
   */
  async speak(text: string, rate: number = 1.0, lang?: string): Promise<{ success: boolean; audioBase64?: string; error?: string }> {
    this.stopSpeaking()
    const cleanText = (text || '').replace(/"/g, '`"').trim()
    if (!cleanText) return { success: true }

    const normLang = normalizeLanguageCode(lang) || 'en'
    const voiceConfig = EDGE_VOICE_MAP[normLang] || EDGE_VOICE_MAP.en

    try {
      const edgePromise = (async () => {
        const tts = new MsEdgeTTS()
        await tts.setMetadata(
          voiceConfig.primary,
          OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3
        )
        const audioStream = await tts.toStream(cleanText)
        const chunks: Buffer[] = []
        for await (const chunk of audioStream) {
          chunks.push(Buffer.from(chunk))
        }
        const buffer = Buffer.concat(chunks)
        if (buffer.length > 100) {
          return buffer.toString('base64')
        }
        if (voiceConfig.fallback) {
          const ttsFallback = new MsEdgeTTS()
          await ttsFallback.setMetadata(
            voiceConfig.fallback,
            OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3
          )
          const fallbackStream = await ttsFallback.toStream(cleanText)
          const fbChunks: Buffer[] = []
          for await (const chunk of fallbackStream) {
            fbChunks.push(Buffer.from(chunk))
          }
          const fbBuffer = Buffer.concat(fbChunks)
          if (fbBuffer.length > 100) {
            return fbBuffer.toString('base64')
          }
        }
        throw new Error('Edge TTS buffer empty')
      })()

      const timeoutPromise = new Promise<string>((_, reject) =>
        setTimeout(() => reject(new Error('Edge TTS timeout')), 4000)
      )

      const base64Audio = await Promise.race([edgePromise, timeoutPromise])
      return { success: true, audioBase64: base64Audio }
    } catch {
      return this.speakWindowsSapi(cleanText, rate, normLang)
    }
  }

  private async speakWindowsSapi(text: string, rate: number = 1.0, normLang: string): Promise<{ success: boolean; error?: string }> {
    const psRate = Math.min(10, Math.max(-10, Math.round((rate - 1.0) * 8)))
    const cultures = REGIONAL_CULTURE_MAP[normLang] || ['en-US', 'en-IN', 'en-GB']

    const cultureSelectSnippet = `
    $cultures = @(${cultures.map(c => `'${c}'`).join(', ')})
    $selected = $false
    foreach ($c in $cultures) {
      try {
        $synth.SelectVoiceByHints([System.Speech.Synthesis.VoiceGender]::NotSet, [System.Speech.Synthesis.VoiceAge]::NotSet, 0, [System.Globalization.CultureInfo]::GetCultureInfo($c))
        $selected = $true
        break
      } catch {}
    }
    if (-not $selected) {
      try {
        $synth.SelectVoiceByHints([System.Speech.Synthesis.VoiceGender]::NotSet, [System.Speech.Synthesis.VoiceAge]::NotSet, 0, [System.Globalization.CultureInfo]::GetCultureInfo('en-US'))
      } catch {}
    }
    `

    const script = `
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Speech
try {
  $synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
  ${cultureSelectSnippet}
  $synth.Rate = ${psRate}
  $synth.Speak("${text}")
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
   * Transcribe recorded audio using OmniRoute STT (POST /v1/audio/transcriptions).
   * Omit 'language' when language is 'auto' so Whisper auto-detects across all 7 languages & code-switching.
   */
  async transcribeAudio(
    audioBuffer: Buffer,
    mimeType: string = 'audio/webm',
    language?: string
  ): Promise<{ success: boolean; text?: string; detectedLanguage?: string; error?: string }> {
    try {
      if (!audioBuffer || audioBuffer.length === 0) {
        return { success: false, error: 'Empty audio buffer' }
      }

      const apiKey = aiProviderManager.getApiKey()
      const url = 'http://localhost:20128/v1/audio/transcriptions'
      const pinnedLang = normalizeLanguageCode(language)

      const formData = new FormData()
      const blob = new Blob([audioBuffer], { type: mimeType })
      formData.append('file', blob, 'audio.webm')
      formData.append('model', 'groq/whisper-large-v3-turbo')
      if (pinnedLang) {
        formData.append('language', pinnedLang)
      }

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

      const cleanText = text.trim()
      const detectedLanguage =
        pinnedLang || normalizeLanguageCode(data?.language) || detectLanguageFromText(cleanText)

      return {
        success: true,
        text: cleanText,
        detectedLanguage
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
