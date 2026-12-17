// ─── Shared types used by both main and renderer processes ───────────────────

import {
  AppSettings,
  Conversation,
  MemoryItem,
  SystemTelemetry,
  WorkspaceFile,
  CommandResult,
  MiniOrbStatePayload
} from './dashboard'

export * from './dashboard'

export interface SystemInfo {
  platform: string
  arch: string
  nodeVersion: string
  electronVersion: string
  chromiumVersion: string
}

export interface HealthStatus {
  ollama: 'online' | 'offline'
  omniRoute: 'online' | 'offline'
}

export interface VoiceListenResult {
  success: boolean
  text?: string
  error?: string
}

export interface TiyanAPI {
  window: {
    minimize: () => Promise<void>
    maximize: () => Promise<void>
    close: () => Promise<void>
  }
  system: {
    getInfo: () => Promise<SystemInfo>
    getTelemetry: () => Promise<SystemTelemetry>
    getLoginItem: () => Promise<boolean>
    setLoginItem: (enabled: boolean) => Promise<boolean>
    syncTraySettings: (settings: Partial<AppSettings>) => Promise<void>
    onTraySettingsChanged: (callback: (patch: Partial<AppSettings>) => void) => () => void
  }
  ai: {
    checkHealth: () => Promise<HealthStatus>
    listModels: (provider: 'ollama' | 'omniroute') => Promise<string[]>
    chatStream: (
      provider: 'ollama' | 'omniroute',
      model: string,
      messages: Array<{ role: 'user' | 'assistant' | 'system'; content: string }>,
      options?: { isVoice?: boolean; voiceLanguage?: string }
    ) => Promise<{ success: boolean; text?: string; error?: string }>
    onStreamChunk: (callback: (data: { chunk: string; done: boolean; error?: string; fullText?: string }) => void) => () => void
    setOmniRouteKey: (key: string) => Promise<{ success: boolean }>
    getOmniRouteKey: () => Promise<string>
  }
  memory: {
    getConversations: () => Promise<Conversation[]>
    saveConversation: (conv: Conversation) => Promise<void>
    deleteConversation: (id: string) => Promise<void>
    getMemories: () => Promise<MemoryItem[]>
    saveMemory: (mem: MemoryItem) => Promise<void>
    deleteMemory: (id: string) => Promise<void>
  }
  voice: {
    listen: (timeoutSeconds?: number) => Promise<VoiceListenResult>
    speak: (text: string, rate?: number, lang?: string) => Promise<{ success: boolean; error?: string }>
    stop: () => Promise<void>
    transcribe: (
      audioBuffer: ArrayBuffer,
      mimeType?: string,
      language?: string
    ) => Promise<{ success: boolean; text?: string; detectedLanguage?: string; error?: string }>
  }
  workspace: {
    selectDirectory: () => Promise<string | null>
    setTargetDirectory: (dirPath: string) => Promise<{ success: boolean; path: string; error?: string }>
    getTargetDirectory: () => Promise<string>
    listFiles: (subDir?: string) => Promise<{ success: boolean; files: WorkspaceFile[]; error?: string }>
    readFile: (relativePath: string) => Promise<{ success: boolean; content?: string; error?: string }>
    writeFile: (
      relativePath: string,
      content: string,
      confirmed: boolean
    ) => Promise<{ success: boolean; error?: string }>
    runCommand: (
      command: string,
      confirmed: boolean
    ) => Promise<CommandResult>
  }
  license: {
    verify: (key: string, productId?: string, testMode?: boolean) => Promise<{ success: boolean; data?: any; error?: string }>
    getStatus: () => Promise<{ active: boolean; email?: string; verifiedAt?: string }>
  }
  companion: {
    start: () => Promise<{ success: boolean; url: string; token: string; error?: string }>
    stop: () => Promise<{ success: boolean }>
    getStatus: () => Promise<{ isRunning: boolean; url: string; token: string }>
  }
  tools: {
    openUrl: (url: string) => Promise<{ success: boolean; error?: string }>
    launchApp: (appNameOrPath: string) => Promise<{ success: boolean; error?: string }>
    readClipboard: () => Promise<string>
    writeClipboard: (text: string) => Promise<{ success: boolean }>
    searchSystemFiles: (query: string, folder?: string) => Promise<{
      success: boolean
      folder: string
      files: Array<{ name: string; fullPath: string; size: number; isDirectory: boolean; extension: string; modifiedTime: string }>
      error?: string
    }>
    readSystemFile: (filePath: string) => Promise<{
      success: boolean
      filePath: string
      content?: string
      size?: number
      type?: string
      error?: string
    }>
  }
  hud: {
    show: () => Promise<void>
    hide: () => Promise<void>
    focusMain: () => Promise<void>
    captureScreen: () => Promise<{
      success: boolean
      dataUrl?: string
      width?: number
      height?: number
      error?: string
    }>
    onShown: (callback: () => void) => () => void
    syncVoiceState: (payload: {
      voiceActive?: boolean
      statusNotice?: string | null
      transcript?: string
      submitPrompt?: string
    }) => Promise<void>
    onVoiceSync: (
      callback: (payload: {
        voiceActive?: boolean
        statusNotice?: string | null
        transcript?: string
        submitPrompt?: string
      }) => void
    ) => () => void
  }
  miniOrb: {
    show: () => Promise<void>
    hide: () => Promise<void>
    toggle: () => Promise<void>
    restoreDashboard: () => Promise<void>
    setBounds: (x: number, y: number) => Promise<void>
    getBounds: () => Promise<{ x: number; y: number }>
    toggleListen: () => Promise<void>
    syncState: (payload: MiniOrbStatePayload) => Promise<void>
    onState: (callback: (payload: MiniOrbStatePayload) => void) => () => void
    onListenToggle: (callback: () => void) => () => void
  }
}

declare global {
  interface Window {
    tiyan: TiyanAPI
  }
}
