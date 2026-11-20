export interface Message {
  id: string
  role: 'user' | 'assistant' | 'system'
  content: string
  timestamp: string
  model?: string
}

export interface Conversation {
  id: string
  title: string
  model: string
  updatedAt: string
  messages: Message[]
}

export interface MemoryItem {
  id: string
  category: 'preference' | 'fact' | 'instruction' | 'approved'
  key: string
  value: string
  updatedAt: string
}

export interface SystemTelemetry {
  cpuUsage: number // percentage
  ramUsage: number // percentage
  ramTotal: string
  ollamaStatus: 'online' | 'offline'
  omniRouteStatus: 'online' | 'offline'
}

export interface AppSettings {
  theme: 'dark' | 'navy' | 'midnight'
  activeProvider: 'ollama' | 'omniroute'
  ollamaModel: string
  omniRouteModel: string
  voiceEngine: 'whisper' | 'browser'
  ttsEngine: 'piper' | 'web-speech'
  voiceSpeed: number
  autoSpeak: boolean
  soundEffects: boolean
}
