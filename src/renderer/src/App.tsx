import React, { useState, useEffect, useCallback, useRef } from 'react'
import Header from './components/Header'
import DashboardTab from './components/DashboardTab'
import ChatTab from './components/ChatTab'
import HistoryTab from './components/HistoryTab'
import ModelsTab from './components/ModelsTab'
import StatusTab from './components/StatusTab'
import MemoryTab from './components/MemoryTab'
import VoiceTab from './components/VoiceTab'
import SettingsTab from './components/SettingsTab'
import ErrorBoundary from './components/ErrorBoundary'
import SplashScreen from './components/SplashScreen'
import CommandHUD from './components/CommandHUD'
import MiniOrbMode from './components/MiniOrbMode'
import { useClapWake } from './hooks/useClapWake'
import {
  playActivationChime,
  startVoiceRecording,
  startBargeInMonitor,
  VoiceRecorderController
} from './utils/audioRecorder'
import {
  createStreamingSpeechController,
  StreamingSpeechController,
  getShortLangCode
} from './utils/speechEngine'
import {
  Conversation,
  MemoryItem,
  SystemTelemetry,
  AppSettings
} from '@shared/types/dashboard'

const DEFAULT_SETTINGS: AppSettings = {
  theme: 'spectrum-hud',
  activeProvider: 'omniroute',
  ollamaModel: 'qwen2.5-coder:3b',
  omniRouteModel: 'tiyan-fast',
  primaryProvider: 'omniroute',
  primaryModel: 'tiyan-fast',
  fallbackProvider: 'ollama',
  fallbackModel: 'qwen2.5-coder:3b',
  voiceEngine: 'omniroute-stt',
  ttsEngine: 'web-speech',
  voiceSpeed: 1.0,
  voicePauseMs: 180,
  autoSpeak: false,
  soundEffects: true,
  clapWakeEnabled: true,
  clapWakeMode: 'double',
  clapSensitivity: 0.65,
  voiceLanguage: 'auto',
  voiceMuted: false,
  continuousConversation: true,
  bargeInEnabled: true,
  launchOnBoot: false
}

function mergeSettings(partial?: Partial<AppSettings> | null): AppSettings {
  return {
    ...DEFAULT_SETTINGS,
    ...(partial || {}),
    primaryProvider: partial?.primaryProvider ?? partial?.activeProvider ?? DEFAULT_SETTINGS.primaryProvider,
    primaryModel: partial?.primaryModel ?? partial?.omniRouteModel ?? DEFAULT_SETTINGS.primaryModel,
    fallbackProvider: partial?.fallbackProvider ?? DEFAULT_SETTINGS.fallbackProvider,
    fallbackModel: partial?.fallbackModel ?? partial?.ollamaModel ?? DEFAULT_SETTINGS.fallbackModel,
    clapWakeEnabled: partial?.clapWakeEnabled ?? DEFAULT_SETTINGS.clapWakeEnabled,
    clapWakeMode: partial?.clapWakeMode ?? DEFAULT_SETTINGS.clapWakeMode,
    clapSensitivity: partial?.clapSensitivity ?? DEFAULT_SETTINGS.clapSensitivity,
    voiceLanguage: partial?.voiceLanguage ?? DEFAULT_SETTINGS.voiceLanguage,
    voiceMuted: partial?.voiceMuted ?? DEFAULT_SETTINGS.voiceMuted,
    continuousConversation: partial?.continuousConversation ?? DEFAULT_SETTINGS.continuousConversation,
    bargeInEnabled: partial?.bargeInEnabled ?? DEFAULT_SETTINGS.bargeInEnabled,
    voicePauseMs: partial?.voicePauseMs ?? DEFAULT_SETTINGS.voicePauseMs,
    launchOnBoot: partial?.launchOnBoot ?? DEFAULT_SETTINGS.launchOnBoot
  }
}

export default function App(): React.JSX.Element {
  const [isHudRoute, setIsHudRoute] = useState<boolean>(() =>
    typeof window !== 'undefined' && window.location.hash.startsWith('#/hud')
  )
  const [isMiniOrbRoute, setIsMiniOrbRoute] = useState<boolean>(() =>
    typeof window !== 'undefined' && window.location.hash.startsWith('#/mini-orb')
  )
  const [showSplash, setShowSplash] = useState(true)
  const [activeTab, setActiveTab] = useState('dashboard')

  useEffect(() => {
    const syncRoute = (): void => {
      const hash = window.location.hash
      const hudActive = hash.startsWith('#/hud')
      const miniOrbActive = hash.startsWith('#/mini-orb')
      setIsHudRoute(hudActive)
      setIsMiniOrbRoute(miniOrbActive)
      const transparentMode = hudActive || miniOrbActive
      document.documentElement.classList.toggle('hud-mode', transparentMode)
      document.body.classList.toggle('hud-mode', transparentMode)
    }
    syncRoute()
    window.addEventListener('hashchange', syncRoute)
    return () => window.removeEventListener('hashchange', syncRoute)
  }, [])

  const handleSplashFinished = useCallback((): void => {
    setShowSplash(false)
    setActiveTab((prev) => prev || 'dashboard')
  }, [])
  const [pendingAutoTrigger, setPendingAutoTrigger] = useState<{
    prompt: string
    fromVoice: boolean
  } | null>(null)

  // Real system telemetry state
  const [telemetry, setTelemetry] = useState<SystemTelemetry>({
    cpuUsage: 14,
    ramUsage: 48,
    ramTotal: '8 GB',
    ollamaStatus: 'online',
    omniRouteStatus: 'online'
  })

  const isOverlayWindow = isHudRoute || isMiniOrbRoute

  useEffect(() => {
    if (isOverlayWindow) return
    const fetchTelemetry = async (): Promise<void> => {
      try {
        const data = await window.tiyan.system.getTelemetry()
        if (data) {
          setTelemetry(data)
        }
      } catch {
        // Fallback to basic health check if telemetry fails
        try {
          const health = await window.tiyan.ai.checkHealth()
          setTelemetry((prev) => ({
            ...prev,
            ollamaStatus: health.ollama,
            omniRouteStatus: health.omniRoute
          }))
        } catch {
          // ignore
        }
      }
    }
    fetchTelemetry()
    const interval = setInterval(fetchTelemetry, 6000)
    return () => clearInterval(interval)
  }, [isOverlayWindow])

  // Settings state (merged safely with defaults so older persisted configs never lack fields)
  const [settings, setSettings] = useState<AppSettings>(() => {
    try {
      const savedTheme = localStorage.getItem('tiyan_theme')
      const initialTheme = savedTheme || DEFAULT_SETTINGS.theme
      document.documentElement.setAttribute('data-theme', initialTheme)
      const raw = localStorage.getItem('tiyan_settings')
      const clapRaw = localStorage.getItem('tiyan_clap_wake_settings')
      const parsedSettings = raw ? (JSON.parse(raw) as Partial<AppSettings>) : {}
      const parsedClap = clapRaw ? (JSON.parse(clapRaw) as Partial<AppSettings>) : {}
      if (raw || clapRaw) {
        return mergeSettings({ ...parsedSettings, ...parsedClap })
      }
    } catch {
      // ignore corrupted localStorage and fall back to defaults
    }
    return DEFAULT_SETTINGS
  })

  const settingsRef = useRef<AppSettings>(settings)
  useEffect(() => {
    settingsRef.current = settings
  }, [settings])

  const persistSettings = useCallback((merged: AppSettings): void => {
    try {
      localStorage.setItem('tiyan_settings', JSON.stringify(merged))
      localStorage.setItem(
        'tiyan_clap_wake_settings',
        JSON.stringify({
          clapWakeEnabled: merged.clapWakeEnabled ?? true,
          clapWakeMode: merged.clapWakeMode ?? 'double',
          clapSensitivity: merged.clapSensitivity ?? 0.65
        })
      )
    } catch {
      // ignore storage quota errors
    }
    if (!isOverlayWindow && window.tiyan?.system?.syncTraySettings) {
      void window.tiyan.system.syncTraySettings({
        clapWakeEnabled: merged.clapWakeEnabled,
        voiceLanguage: merged.voiceLanguage,
        voiceMuted: merged.voiceMuted,
        launchOnBoot: merged.launchOnBoot
      })
    }
  }, [isOverlayWindow])

  const handleUpdateSettings = useCallback((next: AppSettings): void => {
    const merged = mergeSettings(next)
    setSettings(merged)
    persistSettings(merged)
  }, [persistSettings])

  // Initial Tray + LoginItem sync and live Tray -> App settings updates
  useEffect(() => {
    if (isOverlayWindow) return

    const initTraySync = async (): Promise<void> => {
      try {
        const openAtLogin = await window.tiyan.system.getLoginItem()
        setSettings((prev) => {
          const merged = mergeSettings({ ...prev, launchOnBoot: openAtLogin })
          persistSettings(merged)
          return merged
        })
      } catch {
        // ignore
      }
    }
    void initTraySync()

    const unsubTray = window.tiyan.system.onTraySettingsChanged((patch) => {
      setSettings((prev) => {
        const merged = mergeSettings({ ...prev, ...patch })
        try {
          localStorage.setItem('tiyan_settings', JSON.stringify(merged))
          localStorage.setItem(
            'tiyan_clap_wake_settings',
            JSON.stringify({
              clapWakeEnabled: merged.clapWakeEnabled ?? true,
              clapWakeMode: merged.clapWakeMode ?? 'double',
              clapSensitivity: merged.clapSensitivity ?? 0.65
            })
          )
        } catch {}
        return merged
      })
      if (patch.voiceMuted) {
        voiceSpeechRef.current?.stop()
      }
      if (patch.voiceLanguage) {
        void window.tiyan.miniOrb.syncState({
          state: voiceSpeakingRef.current
            ? 'speaking'
            : voiceLoopActiveRef.current
              ? 'listening'
              : 'idle',
          langCode: getShortLangCode(patch.voiceLanguage)
        })
      }
    })

    return () => {
      unsubTray()
    }
  }, [isOverlayWindow, persistSettings])

  // ── Full-Duplex Continuous Multilingual Voice Conversation Loop ──────────
  const [isVoiceSessionActive, setIsVoiceSessionActive] = useState(false)
  const voiceLoopActiveRef = useRef(false)
  const voiceSpeakingRef = useRef(false)
  const voiceSessionTokenRef = useRef(0)
  const activeVoiceRecorderRef = useRef<VoiceRecorderController | null>(null)
  const voiceSpeechRef = useRef<StreamingSpeechController | null>(null)
  const bargeInStopRef = useRef<(() => void) | null>(null)
  const voiceHistoryRef = useRef<Array<{ role: 'user' | 'assistant'; content: string }>>([])

  const stopVoiceSession = useCallback((): void => {
    voiceSessionTokenRef.current += 1
    voiceLoopActiveRef.current = false
    voiceSpeakingRef.current = false
    setIsVoiceSessionActive(false)
    if (activeVoiceRecorderRef.current) {
      activeVoiceRecorderRef.current.cancel()
      activeVoiceRecorderRef.current = null
    }
    bargeInStopRef.current?.()
    bargeInStopRef.current = null
    voiceSpeechRef.current?.stop()
    voiceSpeechRef.current = null
    void window.tiyan.miniOrb.syncState({
      state: 'idle',
      audioLevel: 0,
      langCode: getShortLangCode(settingsRef.current.voiceLanguage)
    })
  }, [])

  const runVoiceConversationLoop = useCallback(
    async (triggerSource: 'clap' | 'mini-orb'): Promise<void> => {
      if (isOverlayWindow) return

      // If speaking and barge-in is enabled, interrupt TTS and immediately start listening
      if (voiceLoopActiveRef.current && voiceSpeakingRef.current && settingsRef.current.bargeInEnabled !== false) {
        voiceSpeechRef.current?.stop()
        bargeInStopRef.current?.()
        bargeInStopRef.current = null
        return
      }

      if (voiceLoopActiveRef.current) {
        if (triggerSource === 'mini-orb') {
          stopVoiceSession()
        }
        return
      }

      const token = ++voiceSessionTokenRef.current
      voiceLoopActiveRef.current = true
      setIsVoiceSessionActive(true)
      const showHud = triggerSource === 'clap'

      if (settingsRef.current.soundEffects) {
        await playActivationChime()
      }
      if (showHud) {
        await window.tiyan.hud.show()
      }

      let isFollowUp = false

      try {
        while (voiceSessionTokenRef.current === token) {
          const cfg = settingsRef.current
          let activeLangCode = getShortLangCode(cfg.voiceLanguage)

          void window.tiyan.miniOrb.syncState({
            state: 'listening',
            langCode: activeLangCode,
            audioLevel: 0
          })
          if (showHud) {
            void window.tiyan.hud.syncVoiceState({
              voiceActive: true,
              statusNotice: isFollowUp
                ? '🎙️ Listening for follow-up (6s)...'
                : '🎙️ Listening... Speak naturally (stops on 1.4s silence)'
            })
          }

          let lastSyncTs = 0
          const recorder = await startVoiceRecording({
            silenceThreshold: 14,
            silenceTimeoutMs: 1400,
            noSpeechTimeoutMs: isFollowUp ? 6000 : 0,
            onSpeechDetected: () => {
              if (showHud) {
                void window.tiyan.hud.syncVoiceState({
                  voiceActive: true,
                  statusNotice: '🎙️ Voice detected — listening...'
                })
              }
            },
            onVolumeChange: (vol) => {
              const now = performance.now()
              if (now - lastSyncTs > 75) {
                lastSyncTs = now
                void window.tiyan.miniOrb.syncState({
                  state: 'listening',
                  langCode: activeLangCode,
                  audioLevel: Math.min(1, vol / 45)
                })
              }
            }
          })
          activeVoiceRecorderRef.current = recorder

          const recording = await recorder.resultPromise
          activeVoiceRecorderRef.current = null

          if (voiceSessionTokenRef.current !== token) break

          if (recording.timedOutNoSpeech || !recording?.blob || recording.blob.size < 100) {
            if (showHud && !isFollowUp) {
              void window.tiyan.hud.syncVoiceState({
                voiceActive: false,
                statusNotice: 'ℹ️ No speech detected.'
              })
            } else if (showHud) {
              void window.tiyan.hud.syncVoiceState({
                voiceActive: false,
                statusNotice: null
              })
            }
            break
          }

          void window.tiyan.miniOrb.syncState({
            state: 'processing',
            langCode: activeLangCode,
            audioLevel: 0
          })
          if (showHud) {
            void window.tiyan.hud.syncVoiceState({
              voiceActive: false,
              statusNotice: '⚡ Transcribing speech...'
            })
          }

          const audioBuf = await recording.blob.arrayBuffer()
          const sttRes = await window.tiyan.voice.transcribe(
            audioBuf,
            recording.blob.type,
            cfg.voiceLanguage ?? 'auto'
          )

          if (voiceSessionTokenRef.current !== token) break

          if (!sttRes?.success || !sttRes.text) {
            if (showHud) {
              void window.tiyan.hud.syncVoiceState({
                voiceActive: false,
                statusNotice:
                  sttRes?.error || 'Voice captured! Connect Groq or local Whisper in OmniRoute STT.'
              })
            }
            break
          }

          const userTranscript = sttRes.text.trim()
          activeLangCode = getShortLangCode(sttRes.detectedLanguage || cfg.voiceLanguage)
          void window.tiyan.miniOrb.syncState({
            state: 'processing',
            langCode: activeLangCode,
            audioLevel: 0
          })
          if (showHud) {
            void window.tiyan.hud.syncVoiceState({
              voiceActive: false,
              statusNotice: `Heard (${activeLangCode}): "${userTranscript}"`
            })
          }

          // Stream LLM response & sentence-by-sentence multilingual TTS directly
          voiceHistoryRef.current = [
            ...voiceHistoryRef.current.slice(-8),
            { role: 'user', content: userTranscript }
          ]

          let bargedIn = false
          let speakingDoneResolve!: () => void
          const speakingDonePromise = new Promise<void>((res) => {
            speakingDoneResolve = res
          })

          const speechCtrl = createStreamingSpeechController({
            speed: cfg.voiceSpeed ?? 1.0,
            pauseMs: cfg.voicePauseMs ?? 180,
            preferredLang: (sttRes.detectedLanguage as AppSettings['voiceLanguage']) || cfg.voiceLanguage,
            muted: Boolean(cfg.voiceMuted),
            onLanguageDetected: (langInfo) => {
              activeLangCode = langInfo.shortCode
              void window.tiyan.miniOrb.syncState({
                state: voiceSpeakingRef.current ? 'speaking' : 'processing',
                langCode: langInfo.shortCode
              })
            },
            onSpeakingStart: (langInfo) => {
              voiceSpeakingRef.current = true
              activeLangCode = langInfo.shortCode
              void window.tiyan.miniOrb.syncState({
                state: 'speaking',
                langCode: langInfo.shortCode
              })
              if (cfg.bargeInEnabled !== false) {
                void startBargeInMonitor(() => {
                  bargedIn = true
                  speechCtrl.stop()
                }).then((stopFn) => {
                  if (voiceSpeakingRef.current && voiceSessionTokenRef.current === token) {
                    bargeInStopRef.current = stopFn
                  } else {
                    stopFn()
                  }
                })
              }
            },
            onSpeakingEnd: () => {
              voiceSpeakingRef.current = false
              bargeInStopRef.current?.()
              bargeInStopRef.current = null
              speakingDoneResolve()
            }
          })
          voiceSpeechRef.current = speechCtrl

          const streamProvider: 'ollama' | 'omniroute' =
            cfg.activeProvider === 'ollama' ? 'ollama' : 'omniroute'
          const activeModel =
            streamProvider === 'ollama' ? cfg.ollamaModel : cfg.omniRouteModel

          let fullReply = ''
          const unsubChunk = window.tiyan.ai.onStreamChunk(({ chunk, done, fullText }) => {
            if (voiceSessionTokenRef.current !== token) return
            if (chunk) {
              fullReply += chunk
              speechCtrl.pushChunk(chunk)
            }
            if (done) {
              if (!fullReply.trim() && fullText) {
                fullReply = fullText
                speechCtrl.pushChunk(fullText)
              }
              unsubChunk()
              speechCtrl.flush()
            }
          })

          const chatRes = await window.tiyan.ai.chatStream(
            streamProvider,
            activeModel,
            voiceHistoryRef.current,
            {
              isVoice: true,
              voiceLanguage: cfg.voiceLanguage ?? 'auto'
            }
          )
          unsubChunk()

          if (!fullReply.trim() && chatRes.text) {
            fullReply = chatRes.text
            speechCtrl.pushChunk(chatRes.text)
          }
          speechCtrl.flush()

          if (fullReply.trim()) {
            voiceHistoryRef.current = [
              ...voiceHistoryRef.current.slice(-8),
              { role: 'assistant', content: fullReply.trim() }
            ]
          }

          await speakingDonePromise
          voiceSpeechRef.current = null

          if (voiceSessionTokenRef.current !== token) break

          if (bargedIn) {
            isFollowUp = false
            continue
          }

          if (settingsRef.current.continuousConversation === false) {
            break
          }

          // Wait 400ms TTS cooldown tail before reopening follow-up listener
          await new Promise((r) => setTimeout(r, 420))
          isFollowUp = true
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err)
        if (showHud && !msg.includes('cancelled')) {
          void window.tiyan.hud
            .syncVoiceState({
              voiceActive: false,
              statusNotice: `Microphone notice: ${msg}`
            })
            .catch(() => {})
        }
      } finally {
        if (voiceSessionTokenRef.current === token) {
          voiceLoopActiveRef.current = false
          voiceSpeakingRef.current = false
          setIsVoiceSessionActive(false)
          bargeInStopRef.current?.()
          bargeInStopRef.current = null
          void window.tiyan.miniOrb.syncState({
            state: 'idle',
            audioLevel: 0,
            langCode: getShortLangCode(settingsRef.current.voiceLanguage)
          })
        }
      }
    },
    [isOverlayWindow, stopVoiceSession]
  )

  useEffect(() => {
    if (isOverlayWindow) return
    const unsubListen = window.tiyan.miniOrb.onListenToggle(() => {
      void runVoiceConversationLoop('mini-orb')
    })
    return () => unsubListen()
  }, [isOverlayWindow, runVoiceConversationLoop])

  const clapStatus = useClapWake({
    enabled: !isOverlayWindow && Boolean(settings.clapWakeEnabled ?? true),
    requireDoubleClap: (settings.clapWakeMode ?? 'double') === 'double',
    sensitivity: settings.clapSensitivity ?? 0.65,
    cooldownMs: 1500,
    paused: isVoiceSessionActive,
    onWake: () => {
      void runVoiceConversationLoop('clap')
    }
  })

  // Conversations loaded from SQLite memory service
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [currentConversationId, setCurrentConversationId] = useState<string>('1')

  // Memories loaded from SQLite memory service
  const [memories, setMemories] = useState<MemoryItem[]>([])

  useEffect(() => {
    if (isOverlayWindow) return
    const loadPersistedData = async (): Promise<void> => {
      try {
        const dbConvs = await window.tiyan.memory.getConversations()
        if (dbConvs && dbConvs.length > 0) {
          setConversations(dbConvs)
          setCurrentConversationId(dbConvs[0].id)
        } else {
          // Default initial conversation
          const initialConv: Conversation = {
            id: '1',
            title: 'TIYAN AI Assistant Session',
            model: 'tiyan-fast',
            updatedAt: 'Just now',
            messages: [
              {
                id: 'm1',
                role: 'assistant',
                content: 'Hello! I am TIYAN, your Windows 11 desktop assistant. How may I assist you today?',
                timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                model: 'tiyan-fast'
              }
            ]
          }
          setConversations([initialConv])
          window.tiyan.memory.saveConversation(initialConv)
        }

        const dbMems = await window.tiyan.memory.getMemories()
        if (dbMems && dbMems.length > 0) {
          setMemories(dbMems)
          // Extract saved API key if present
          const savedKey = dbMems.find((m: MemoryItem) => m.key === 'omniroute_api_key')
          if (savedKey && savedKey.value) {
            setSettings((prev) => mergeSettings({ ...prev, omniRouteApiKey: savedKey.value }))
            window.tiyan.ai.setOmniRouteKey(savedKey.value)
          }
        } else {
          const defaultMems: MemoryItem[] = [
            {
              id: '1',
              category: 'preference',
              key: 'preferred_language',
              value: 'TypeScript and React with Tailwind CSS',
              updatedAt: 'Persisted'
            },
            {
              id: '2',
              category: 'fact',
              key: 'environment_specs',
              value: 'Windows 11, 8 GB RAM, Intel Celeron N3350',
              updatedAt: 'Persisted'
            },
            {
              id: '3',
              category: 'preference',
              key: 'assistant_role',
              value: 'Windows 11 Jarvis Desktop Voice & Task Assistant',
              updatedAt: 'Persisted'
            }
          ]
          for (const m of defaultMems) {
            await window.tiyan.memory.saveMemory(m)
          }
          setMemories(defaultMems)
        }

        // Also fetch active key from main process (.env)
        const envKey = await window.tiyan.ai.getOmniRouteKey()
        if (envKey) {
          setSettings((prev) => mergeSettings({ ...prev, omniRouteApiKey: envKey }))
        }
      } catch (err) {
        console.error('[App] Load persisted data error:', err)
      }
    }
    loadPersistedData()
  }, [isOverlayWindow])

  const currentConversation =
    conversations.find((c) => c.id === currentConversationId) ||
    conversations[0] || {
      id: '1',
      title: 'New Session',
      model: 'tiyan-coding',
      updatedAt: 'Just now',
      messages: []
    }

  const handleUpdateConversation = (updatedConv: Conversation): void => {
    setConversations(
      conversations.map((c) => (c.id === updatedConv.id ? updatedConv : c))
    )
    window.tiyan.memory.saveConversation(updatedConv)
  }

  const handleNewConversation = (): void => {
    const activeModel =
      settings.activeProvider === 'ollama' ? settings.ollamaModel : settings.omniRouteModel
    const newConv: Conversation = {
      id: Date.now().toString(),
      title: `New Session (${conversations.length + 1})`,
      model: activeModel,
      updatedAt: 'Just now',
      messages: []
    }
    const updated = [newConv, ...conversations]
    setConversations(updated)
    setCurrentConversationId(newConv.id)
    window.tiyan.memory.saveConversation(newConv)
    setActiveTab('chat')
  }

  const handleQuickChat = (prompt: string, fromVoice: boolean = false): void => {
    const activeModel =
      settings.activeProvider === 'ollama' ? settings.ollamaModel : settings.omniRouteModel
    const newConv: Conversation = {
      id: Date.now().toString(),
      title: prompt.slice(0, 30) + '...',
      model: activeModel,
      updatedAt: 'Just now',
      messages: [
        {
          id: Date.now().toString(),
          role: 'user',
          content: prompt,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        }
      ]
    }
    const updated = [newConv, ...conversations]
    setConversations(updated)
    setCurrentConversationId(newConv.id)
    window.tiyan.memory.saveConversation(newConv)
    setPendingAutoTrigger({ prompt, fromVoice })
    setActiveTab('chat')
  }

  const handleDeleteConversation = (id: string): void => {
    window.tiyan.memory.deleteConversation(id)
    const remaining = conversations.filter((c) => c.id !== id)
    if (remaining.length === 0) {
      handleNewConversation()
    } else {
      setConversations(remaining)
      if (currentConversationId === id) {
        setCurrentConversationId(remaining[0].id)
      }
    }
  }

  const handleAddMemory = (mem: MemoryItem): void => {
    window.tiyan.memory.saveMemory(mem)
    setMemories([mem, ...memories])
  }

  const handleDeleteMemory = (id: string): void => {
    window.tiyan.memory.deleteMemory(id)
    setMemories(memories.filter((m) => m.id !== id))
  }

  if (isHudRoute) {
    return (
      <ErrorBoundary fallbackTitle="TIYAN Command HUD Error">
        <CommandHUD />
      </ErrorBoundary>
    )
  }

  if (isMiniOrbRoute) {
    return (
      <ErrorBoundary fallbackTitle="TIYAN Mini Orb Error">
        <MiniOrbMode />
      </ErrorBoundary>
    )
  }

  return (
    <ErrorBoundary fallbackTitle="TIYAN Application Error">
      {showSplash && <SplashScreen onFinished={handleSplashFinished} />}
      <div className="flex flex-col h-full w-full bg-navy-900 overflow-hidden">
        <Header
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          ollamaStatus={telemetry?.ollamaStatus ?? 'offline'}
          omniRouteStatus={telemetry?.omniRouteStatus ?? 'offline'}
        />

        <div className="flex-1 flex min-h-0 w-full overflow-hidden">
          <ErrorBoundary fallbackTitle="View Encountered an Error">
            {activeTab === 'dashboard' && (
              <DashboardTab
                telemetry={telemetry}
                settings={settings}
                onNavigateTab={setActiveTab}
                onQuickChat={handleQuickChat}
              />
            )}
            {activeTab === 'chat' && (
              <ChatTab
                currentConversation={currentConversation}
                onUpdateConversation={handleUpdateConversation}
                settings={settings}
                onUpdateSettings={handleUpdateSettings}
                autoTrigger={pendingAutoTrigger}
                onClearAutoTrigger={() => setPendingAutoTrigger(null)}
              />
            )}
            {activeTab === 'history' && (
              <HistoryTab
                conversations={conversations}
                currentConversationId={currentConversationId}
                onSelectConversation={(id) => {
                  setCurrentConversationId(id)
                  setActiveTab('chat')
                }}
                onDeleteConversation={handleDeleteConversation}
                onNewConversation={handleNewConversation}
              />
            )}
            {activeTab === 'models' && (
              <ModelsTab settings={settings} onUpdateSettings={handleUpdateSettings} />
            )}
            {activeTab === 'status' && <StatusTab telemetry={telemetry} />}
            {activeTab === 'memory' && (
              <MemoryTab
                memories={memories}
                onAddMemory={handleAddMemory}
                onDeleteMemory={handleDeleteMemory}
              />
            )}
            {activeTab === 'voice' && (
              <VoiceTab
                settings={settings}
                onUpdateSettings={handleUpdateSettings}
                clapStatus={clapStatus}
              />
            )}
            {activeTab === 'settings' && (
              <SettingsTab settings={settings} onUpdateSettings={handleUpdateSettings} />
            )}
          </ErrorBoundary>
        </div>
      </div>
    </ErrorBoundary>
  )
}
