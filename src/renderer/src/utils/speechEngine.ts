import { VoiceLanguageCode, SUPPORTED_VOICE_LANGUAGES } from '@shared/types/dashboard'
import { notifyTtsStart, notifyTtsEnd } from './audioRecorder'

export interface DetectedLanguageInfo {
  id: Exclude<VoiceLanguageCode, 'auto'>
  shortCode: string
  bcp47: string
}

const LANG_MAP: Record<Exclude<VoiceLanguageCode, 'auto'>, DetectedLanguageInfo> = {
  en: { id: 'en', shortCode: 'EN', bcp47: 'en-US' },
  bn: { id: 'bn', shortCode: 'BN', bcp47: 'bn-BD' },
  es: { id: 'es', shortCode: 'ES', bcp47: 'es-ES' },
  ar: { id: 'ar', shortCode: 'AR', bcp47: 'ar-SA' },
  zh: { id: 'zh', shortCode: 'ZH', bcp47: 'zh-CN' },
  fr: { id: 'fr', shortCode: 'FR', bcp47: 'fr-FR' },
  hi: { id: 'hi', shortCode: 'HI', bcp47: 'hi-IN' }
}

export function normalizeVoiceLangId(raw?: string): Exclude<VoiceLanguageCode, 'auto'> | null {
  if (!raw) return null
  const lower = raw.toLowerCase().trim()
  if (!lower || lower === 'auto') return null
  if (lower.startsWith('en')) return 'en'
  if (lower.startsWith('bn') || lower.includes('bengali') || lower.includes('bangla')) return 'bn'
  if (lower.startsWith('es') || lower.includes('spanish')) return 'es'
  if (lower.startsWith('ar') || lower.includes('arabic')) return 'ar'
  if (lower.startsWith('zh') || lower.includes('chinese')) return 'zh'
  if (lower.startsWith('fr') || lower.includes('french')) return 'fr'
  if (lower.startsWith('hi') || lower.includes('hindi')) return 'hi'
  return null
}

export function detectLanguage(
  text: string,
  fallbackLang?: VoiceLanguageCode
): DetectedLanguageInfo {
  const sample = (text || '').trim()
  if (/[\u0980-\u09FF]/.test(sample)) return LANG_MAP.bn
  if (/[\u0900-\u097F]/.test(sample)) return LANG_MAP.hi
  if (/[\u0600-\u06FF]/.test(sample)) return LANG_MAP.ar
  if (/[\u4E00-\u9FFF]/.test(sample)) return LANG_MAP.zh

  const lower = sample.toLowerCase()
  const banglishRegex = /\b(kemon|acho|kemon acho|namaskar|nomoshkar|ki korcho|valo|bhalo|achi|tumi|ki khobor|ki abostha|dhonnobad)\b/i
  if (banglishRegex.test(lower)) return LANG_MAP.bn

  if (
    /[¿¡ñ]|\b(hola|gracias|buenos|cómo|qué|dónde|por favor|necesito|quiero|está|tengo)\b/i.test(
      lower
    )
  ) {
    return LANG_MAP.es
  }
  if (
    /[çœ]|\b(bonjour|merci|comment|pourquoi|salut|s'il vous plaît|je veux|est-ce que|oui)\b/i.test(
      lower
    )
  ) {
    return LANG_MAP.fr
  }

  const normalizedFallback = normalizeVoiceLangId(fallbackLang)
  if (normalizedFallback) return LANG_MAP[normalizedFallback]
  return LANG_MAP.en
}

export function getShortLangCode(lang?: string): string {
  const norm = normalizeVoiceLangId(lang)
  if (norm) return LANG_MAP[norm].shortCode
  const found = SUPPORTED_VOICE_LANGUAGES.find((l) => l.id === lang)
  return found?.shortCode || 'AUTO'
}

/**
 * Strip markdown symbols, links, code fences, and raw URLs so TTS reads smoothly and naturally.
 */
export function cleanTextForSpeech(text: string): string {
  return (text || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/^[\s>*#-]+/gm, '')
    .replace(/[*_~|]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

const REGIONAL_FALLBACKS: Record<string, string[]> = {
  en: ['en-US', 'en-IN', 'en-GB'],
  bn: ['bn-BD', 'bn-IN'],
  zh: ['zh-CN', 'zh-TW'],
  es: ['es-ES', 'es-MX'],
  ar: ['ar-SA', 'ar-EG'],
  hi: ['hi-IN'],
  fr: ['fr-FR', 'fr-CA']
}

/**
 * Pick the highest-quality installed Windows / Edge neural voice matching the detected language.
 */
export function pickBestVoice(
  bcp47: string,
  langId: Exclude<VoiceLanguageCode, 'auto'>
): SpeechSynthesisVoice | null {
  const synth =
    typeof window !== 'undefined'
      ? (window as { speechSynthesis?: SpeechSynthesis }).speechSynthesis
      : undefined
  if (!synth) return null

  const voices = synth.getVoices() || []
  if (voices.length === 0) return null

  const prefix = langId.toLowerCase()
  const fallbacks = REGIONAL_FALLBACKS[prefix] || [bcp47]

  for (const locale of fallbacks) {
    const match = voices.find((v) => v.lang.toLowerCase() === locale.toLowerCase())
    if (match) return match
  }

  const matching = voices.filter(
    (v) =>
      v.lang.toLowerCase().startsWith(`${prefix}-`) ||
      v.lang.toLowerCase() === prefix
  )

  const pool = matching.length > 0 ? matching : voices

  const scoreVoice = (v: SpeechSynthesisVoice): number => {
    const name = v.name.toLowerCase()
    let score = 0
    if (fallbacks.some((f) => v.lang.toLowerCase() === f.toLowerCase())) score += 25
    else if (v.lang.toLowerCase().startsWith(`${prefix}-`)) score += 15
    if (name.includes('natural')) score += 40
    if (name.includes('neural')) score += 35
    if (name.includes('online')) score += 25
    if (name.includes('microsoft')) score += 15
    if (name.includes('google')) score += 10
    return score
  }

  return [...pool].sort((a, b) => scoreVoice(b) - scoreVoice(a))[0] || null
}

export interface StreamingSpeechOptions {
  speed?: number
  pauseMs?: number
  preferredLang?: VoiceLanguageCode
  muted?: boolean
  onSpeakingStart?: (lang: DetectedLanguageInfo) => void
  onSpeakingEnd?: () => void
  onLanguageDetected?: (lang: DetectedLanguageInfo) => void
}

export interface StreamingSpeechController {
  pushChunk: (chunk: string) => void
  flush: () => void
  stop: () => void
  isSpeaking: () => boolean
}

export function createStreamingSpeechController(
  options: StreamingSpeechOptions = {}
): StreamingSpeechController {
  const rate = options.speed ?? 1.0
  const pauseMs = Math.max(0, options.pauseMs ?? 180)
  const muted = Boolean(options.muted)

  let buffer = ''
  const sentenceQueue: string[] = []
  let active = false
  let stopped = false
  let streamFlushed = false
  let pauseTimer: ReturnType<typeof setTimeout> | null = null
  let hasNotifiedStart = false
  let currentAudioElement: HTMLAudioElement | null = null
  let detectedLang: DetectedLanguageInfo = detectLanguage('', options.preferredLang)

  const finishPlayback = (): void => {
    active = false
    if (hasNotifiedStart) {
      hasNotifiedStart = false
      notifyTtsEnd()
      options.onSpeakingEnd?.()
    }
  }

  const speakNextSentence = async (): Promise<void> => {
    if (stopped || muted) {
      sentenceQueue.length = 0
      finishPlayback()
      return
    }

    const next = sentenceQueue.shift()
    if (!next) {
      if (streamFlushed) {
        finishPlayback()
      } else {
        active = false
      }
      return
    }

    const cleanSentence = cleanTextForSpeech(next)
    if (!cleanSentence) {
      void speakNextSentence()
      return
    }

    active = true
    detectedLang = detectLanguage(cleanSentence, options.preferredLang)
    options.onLanguageDetected?.(detectedLang)

    if (!hasNotifiedStart) {
      hasNotifiedStart = true
      notifyTtsStart()
      options.onSpeakingStart?.(detectedLang)
    }

    const scheduleNext = (): void => {
      if (stopped) return
      if (pauseMs > 0 && (sentenceQueue.length > 0 || !streamFlushed)) {
        pauseTimer = setTimeout(() => {
          pauseTimer = null
          void speakNextSentence()
        }, pauseMs)
      } else {
        void speakNextSentence()
      }
    }

    const fallbackToWebSpeech = (): void => {
      if (stopped) return
      const speechSynth =
        typeof window !== 'undefined'
          ? (window as { speechSynthesis?: SpeechSynthesis }).speechSynthesis
          : undefined

      if (speechSynth) {
        const utterance = new SpeechSynthesisUtterance(cleanSentence)
        utterance.rate = rate
        utterance.lang = detectedLang.bcp47
        const bestVoice = pickBestVoice(detectedLang.bcp47, detectedLang.id)
        if (bestVoice) {
          utterance.voice = bestVoice
        }

        utterance.onend = () => {
          scheduleNext()
        }
        utterance.onerror = () => {
          scheduleNext()
        }
        speechSynth.speak(utterance)
      } else {
        scheduleNext()
      }
    }

    // Try Edge Neural TTS from main process via IPC first
    if (window.tiyan?.voice?.speak) {
      try {
        const res = await window.tiyan.voice.speak(cleanSentence, rate, detectedLang.id)
        if (stopped) return
        if (res?.success && res.audioBase64) {
          const audio = new Audio(`data:audio/mp3;base64,${res.audioBase64}`)
          currentAudioElement = audio
          audio.onended = () => {
            currentAudioElement = null
            scheduleNext()
          }
          audio.onerror = () => {
            currentAudioElement = null
            fallbackToWebSpeech()
          }
          await audio.play().catch(() => {
            currentAudioElement = null
            fallbackToWebSpeech()
          })
          return
        }
      } catch {
        // ignore IPC error, fall back to Web Speech
      }
    }

    fallbackToWebSpeech()
  }

  const extractCompleteSentences = (): void => {
    // Split on natural sentence terminators across Latin, Bengali/Hindi danda (।), Arabic (؟), and CJK (。！？)
    const boundaryRegex = /([\s\S]*?(?:[.!?।؟。！？](?=\s|$)|\n+))([\s\S]*)/
    let safety = 0
    while (safety < 24) {
      safety += 1
      const match = buffer.match(boundaryRegex)
      if (!match) break
      const candidate = match[1].trim()
      buffer = match[2]
      // Skip tiny 1-char splits like "1." unless it's CJK
      if (candidate.length >= 2) {
        sentenceQueue.push(candidate)
      }
    }

    if (!active && sentenceQueue.length > 0 && !stopped && !muted) {
      speakNextSentence()
    }
  }

  return {
    pushChunk: (chunk: string) => {
      if (stopped || muted || !chunk) return
      buffer += chunk
      extractCompleteSentences()
    },
    flush: () => {
      if (stopped || muted) {
        finishPlayback()
        return
      }
      streamFlushed = true
      if (buffer.trim()) {
        sentenceQueue.push(buffer.trim())
        buffer = ''
      }
      if (!active) {
        if (sentenceQueue.length > 0) {
          speakNextSentence()
        } else {
          finishPlayback()
        }
      }
    },
    stop: () => {
      stopped = true
      streamFlushed = true
      buffer = ''
      sentenceQueue.length = 0
      if (pauseTimer) {
        clearTimeout(pauseTimer)
        pauseTimer = null
      }
      if (currentAudioElement) {
        try {
          currentAudioElement.pause()
          currentAudioElement.currentTime = 0
        } catch {}
        currentAudioElement = null
      }
      const speechSynth =
        typeof window !== 'undefined'
          ? (window as { speechSynthesis?: SpeechSynthesis }).speechSynthesis
          : undefined
      if (speechSynth) {
        speechSynth.cancel()
      }
      if (window.tiyan?.voice?.stop) {
        window.tiyan.voice.stop().catch(() => {})
      }
      finishPlayback()
    },
    isSpeaking: () => active || sentenceQueue.length > 0
  }
}
