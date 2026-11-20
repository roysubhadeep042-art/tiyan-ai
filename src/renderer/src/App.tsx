import React, { useState, useEffect } from 'react'
import Header from './components/Header'
import DashboardTab from './components/DashboardTab'
import ChatTab from './components/ChatTab'
import HistoryTab from './components/HistoryTab'
import ModelsTab from './components/ModelsTab'
import StatusTab from './components/StatusTab'
import MemoryTab from './components/MemoryTab'
import VoiceTab from './components/VoiceTab'
import SettingsTab from './components/SettingsTab'
import {
  Conversation,
  MemoryItem,
  SystemTelemetry,
  AppSettings
} from '../../shared/types/dashboard'

export default function App(): React.JSX.Element {
  const [activeTab, setActiveTab] = useState('dashboard')

  // Telemetry state
  const [telemetry, setTelemetry] = useState<SystemTelemetry>({
    cpuUsage: 14,
    ramUsage: 48,
    ramTotal: '8 GB',
    ollamaStatus: 'online',
    omniRouteStatus: 'online'
  })

  useEffect(() => {
    const checkHealth = async (): Promise<void> => {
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
    checkHealth()
    const interval = setInterval(checkHealth, 10000)
    return () => clearInterval(interval)
  }, [])

  // Settings state
  const [settings, setSettings] = useState<AppSettings>({
    theme: 'navy',
    activeProvider: 'omniroute',
    ollamaModel: 'qwen2.5-coder:3b',
    omniRouteModel: 'tiyan-coding',
    voiceEngine: 'whisper',
    ttsEngine: 'piper',
    voiceSpeed: 1.0,
    autoSpeak: false,
    soundEffects: true
  })

  // Conversations loaded from SQLite memory service
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [currentConversationId, setCurrentConversationId] = useState<string>('1')

  // Memories loaded from SQLite memory service
  const [memories, setMemories] = useState<MemoryItem[]>([])

  useEffect(() => {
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
            model: 'tiyan-coding',
            updatedAt: 'Just now',
            messages: [
              {
                id: 'm1',
                role: 'assistant',
                content: 'Hello! Tiyan is online. How may I assist you?',
                timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                model: 'tiyan-coding'
              }
            ]
          }
          setConversations([initialConv])
          window.tiyan.memory.saveConversation(initialConv)
        }

        const dbMems = await window.tiyan.memory.getMemories()
        if (dbMems && dbMems.length > 0) {
          setMemories(dbMems)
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
            }
          ]
          for (const m of defaultMems) {
            await window.tiyan.memory.saveMemory(m)
          }
          setMemories(defaultMems)
        }
      } catch (err) {
        console.error('[App] Load persisted data error:', err)
      }
    }
    loadPersistedData()
  }, [])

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

  const handleQuickChat = (prompt: string): void => {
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

  return (
    <div className="flex flex-col h-full bg-navy-900 overflow-hidden">
      <Header
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        ollamaStatus={telemetry.ollamaStatus}
        omniRouteStatus={telemetry.omniRouteStatus}
      />

      <div className="flex-1 flex overflow-hidden">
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
            onUpdateSettings={setSettings}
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
          <ModelsTab settings={settings} onUpdateSettings={setSettings} />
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
          <VoiceTab settings={settings} onUpdateSettings={setSettings} />
        )}
        {activeTab === 'settings' && (
          <SettingsTab settings={settings} onUpdateSettings={setSettings} />
        )}
      </div>
    </div>
  )
}
