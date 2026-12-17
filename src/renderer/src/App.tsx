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
import { useClapWake } from './hooks/useClapWake'
import { playActivationChime, startVoiceRecording } from './utils/audioRecorder'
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
  autoSpeak: false,
  soundEffects: true,
  clapWakeEnabled: true,
  clapWakeMode: 'double',
  clapSensitivity: 0.65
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
    clapSensitivity: partial?.clapSensitivity ?? DEFAULT_SETTINGS.clapSensitivity
  }
}

export default function App(): React.JSX.Element {
  const [isHudRoute, setIsHudRoute] = useState<boolean>(() =>
    typeof window !== 'undefined' && window.location.hash.startsWith('#/hud')
  )
  const [showSplash, setShowSplash] = useState(true)
  const [activeTab, setActiveTab] = useState('dashboard')

  useEffect(() => {
    const syncRoute = (): void => {
      const hudActive = window.location.hash.startsWith('#/hud')
      setIsHudRoute(hudActive)
      document.documentElement.classList.toggle('hud-mode', hudActive)
      document.body.classList.toggle('hud-mode', hudActive)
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

  useEffect(() => {
    if (isHudRoute) return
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
  }, [isHudRoute])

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

  const handleUpdateSettings = (next: AppSettings): void => {
    const merged = mergeSettings(next)
    setSettings(merged)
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
  }

  // Hands-free Double-Clap Wake Activation (main window only)
  const [isClapCapturing, setIsClapCapturing] = useState(false)
  const clapCapturingRef = useRef(false)

  const handleClapWake = useCallback(async (): Promise<void> => {
    if (isHudRoute || clapCapturingRef.current) return
    clapCapturingRef.current = true
    setIsClapCapturing(true)

    try {
      await playActivationChime()
      await window.tiyan.hud.show()
      await window.tiyan.hud.syncVoiceState({
        voiceActive: true,
        statusNotice: '🎙️ Clap Wake Activated — Listening (auto-stops on 1.4s silence)...'
      })

      const recorder = await startVoiceRecording({
        silenceThreshold: 14,
        silenceTimeoutMs: 1400,
        onSpeechDetected: () => {
          void window.tiyan.hud.syncVoiceState({
            voiceActive: true,
            statusNotice: '🎙️ Voice detected — listening...'
          })
        }
      })

      const recording = await recorder.resultPromise
      if (!recording?.blob || recording.blob.size < 100) {
        await window.tiyan.hud.syncVoiceState({
          voiceActive: false,
          statusNotice: 'ℹ️ No speech detected after clap wake.'
        })
        return
      }

      await window.tiyan.hud.syncVoiceState({
        voiceActive: false,
        statusNotice: '⚡ Transcribing via OmniRoute STT...'
      })

      const buffer = await recording.blob.arrayBuffer()
      const res = await window.tiyan.voice.transcribe(buffer, recording.blob.type)
      if (res?.success && res.text) {
        await window.tiyan.hud.syncVoiceState({
          voiceActive: false,
          statusNotice: `Heard: "${res.text}"`,
          submitPrompt: res.text
        })
      } else {
        await window.tiyan.hud.syncVoiceState({
          voiceActive: false,
          statusNotice:
            res?.error || 'Voice captured! Connect Groq or local Whisper in OmniRoute STT.'
        })
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      await window.tiyan.hud
        .syncVoiceState({
          voiceActive: false,
          statusNotice: `Microphone notice: ${msg}`
        })
        .catch(() => {})
    } finally {
      clapCapturingRef.current = false
      setIsClapCapturing(false)
    }
  }, [isHudRoute])

  const clapStatus = useClapWake({
    enabled: !isHudRoute && Boolean(settings.clapWakeEnabled ?? true),
    requireDoubleClap: (settings.clapWakeMode ?? 'double') === 'double',
    sensitivity: settings.clapSensitivity ?? 0.65,
    cooldownMs: 1500,
    paused: isClapCapturing,
    onWake: () => {
      void handleClapWake()
    }
  })

  // Conversations loaded from SQLite memory service
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [currentConversationId, setCurrentConversationId] = useState<string>('1')

  // Memories loaded from SQLite memory service
  const [memories, setMemories] = useState<MemoryItem[]>([])

  useEffect(() => {
    if (isHudRoute) return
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
  }, [isHudRoute])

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
