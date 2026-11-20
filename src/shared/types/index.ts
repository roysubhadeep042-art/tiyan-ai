// ─── Shared types used by both main and renderer processes ───────────────────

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

export interface TiyanAPI {
  window: {
    minimize: () => Promise<void>
    maximize: () => Promise<void>
    close: () => Promise<void>
  }
  system: {
    getInfo: () => Promise<SystemInfo>
  }
  ai: {
    checkHealth: () => Promise<HealthStatus>
    listModels: (provider: 'ollama' | 'omniroute') => Promise<string[]>
    chatStream: (
      provider: 'ollama' | 'omniroute',
      model: string,
      messages: Array<{ role: 'user' | 'assistant' | 'system'; content: string }>
    ) => Promise<{ success: boolean; error?: string }>
    onStreamChunk: (callback: (data: { chunk: string; done: boolean }) => void) => () => void
  }
}

declare global {
  interface Window {
    tiyan: TiyanAPI
  }
}
