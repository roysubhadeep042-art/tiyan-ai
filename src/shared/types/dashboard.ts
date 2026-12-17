export interface Message {
  id: string
  role: 'user' | 'assistant' | 'system'
  content: string
  timestamp: string
  model?: string
  isError?: boolean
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
  theme: 'dark' | 'navy' | 'midnight' | 'deep-navy' | 'carbon-dark' | 'midnight-violet' | 'spectrum-hud'
  activeProvider: 'ollama' | 'omniroute' | 'anthropic' | 'openai' | 'gemini'
  ollamaModel: string
  omniRouteModel: string
  omniRouteApiKey?: string
  primaryProvider: 'ollama' | 'omniroute' | 'anthropic' | 'openai' | 'gemini'
  primaryModel: string
  fallbackProvider: 'ollama' | 'omniroute' | 'anthropic' | 'openai' | 'gemini'
  fallbackModel: string
  anthropicApiKey?: string
  openaiApiKey?: string
  geminiApiKey?: string
  targetProjectPath?: string
  voiceEngine: 'whisper' | 'system-speech' | 'browser' | 'omniroute-stt'
  ttsEngine: 'piper' | 'web-speech'
  voiceSpeed: number
  autoSpeak: boolean
  soundEffects: boolean
  clapWakeEnabled?: boolean
  clapWakeMode?: 'double' | 'single'
  clapSensitivity?: number
}

export interface WorkspaceFile {
  name: string
  relativePath: string
  isDirectory: boolean
  size: number
}

export interface CommandResult {
  success: boolean
  stdout?: string
  stderr?: string
  error?: string
}

export interface ToolConfirmationRequest {
  id: string
  type: 'write_file' | 'run_command'
  title: string
  target: string
  preview?: string
  command?: string
  relativePath?: string
  timestamp: string
}
