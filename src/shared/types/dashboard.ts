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

export type VoiceLanguageCode = 'auto' | 'en' | 'bn' | 'es' | 'ar' | 'zh' | 'fr' | 'hi'

export interface VoiceLanguageOption {
  id: VoiceLanguageCode
  label: string
  nativeName: string
  shortCode: string
  bcp47: string
  whisperCode?: string
}

export const SUPPORTED_VOICE_LANGUAGES: VoiceLanguageOption[] = [
  { id: 'auto', label: 'Auto-Detect', nativeName: 'Auto-Detect (7 Languages)', shortCode: 'AUTO', bcp47: 'en-US' },
  { id: 'en', label: 'English', nativeName: 'English', shortCode: 'EN', bcp47: 'en-US', whisperCode: 'en' },
  { id: 'bn', label: 'Bengali', nativeName: 'বাংলা (Bengali)', shortCode: 'BN', bcp47: 'bn-BD', whisperCode: 'bn' },
  { id: 'es', label: 'Spanish', nativeName: 'Español (Spanish)', shortCode: 'ES', bcp47: 'es-ES', whisperCode: 'es' },
  { id: 'ar', label: 'Arabic', nativeName: 'العربية (Arabic)', shortCode: 'AR', bcp47: 'ar-SA', whisperCode: 'ar' },
  { id: 'zh', label: 'Chinese', nativeName: '中文 (Chinese)', shortCode: 'ZH', bcp47: 'zh-CN', whisperCode: 'zh' },
  { id: 'fr', label: 'French', nativeName: 'Français (French)', shortCode: 'FR', bcp47: 'fr-FR', whisperCode: 'fr' },
  { id: 'hi', label: 'Hindi', nativeName: 'हिन्दी (Hindi)', shortCode: 'HI', bcp47: 'hi-IN', whisperCode: 'hi' }
]

export interface MiniOrbStatePayload {
  state: 'idle' | 'listening' | 'processing' | 'speaking'
  langCode?: string
  audioLevel?: number
  statusText?: string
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
  voicePauseMs?: number
  autoSpeak: boolean
  soundEffects: boolean
  clapWakeEnabled?: boolean
  clapWakeMode?: 'double' | 'single'
  clapSensitivity?: number
  voiceLanguage?: VoiceLanguageCode
  voiceMuted?: boolean
  continuousConversation?: boolean
  bargeInEnabled?: boolean
  launchOnBoot?: boolean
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
