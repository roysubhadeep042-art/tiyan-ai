import { contextBridge, ipcRenderer } from 'electron'
import {
  TiyanAPI,
  WorkspaceFile,
  CommandResult,
  SystemTelemetry,
  VoiceListenResult,
  AppSettings,
  MiniOrbStatePayload
} from '../shared/types'

const tiyanAPI: TiyanAPI = {
  window: {
    minimize: (): Promise<void> => ipcRenderer.invoke('window:minimize'),
    maximize: (): Promise<void> => ipcRenderer.invoke('window:maximize'),
    close: (): Promise<void> => ipcRenderer.invoke('window:close')
  },
  system: {
    getInfo: (): Promise<{
      platform: string
      arch: string
      nodeVersion: string
      electronVersion: string
      chromiumVersion: string
    }> => ipcRenderer.invoke('system:info'),
    getTelemetry: (): Promise<SystemTelemetry> => ipcRenderer.invoke('system:telemetry'),
    getLoginItem: (): Promise<boolean> => ipcRenderer.invoke('system:get-login-item'),
    setLoginItem: (enabled: boolean): Promise<boolean> =>
      ipcRenderer.invoke('system:set-login-item', enabled),
    syncTraySettings: (settings: Partial<AppSettings>): Promise<void> =>
      ipcRenderer.invoke('tray:sync-settings', settings),
    onTraySettingsChanged: (callback: (patch: Partial<AppSettings>) => void) => {
      const subscription = (_event: any, patch: Partial<AppSettings>): void => callback(patch)
      ipcRenderer.on('tray:settings-changed', subscription)
      return () => {
        ipcRenderer.removeListener('tray:settings-changed', subscription)
      }
    }
  },
  ai: {
    checkHealth: (): Promise<{ ollama: 'online' | 'offline'; omniRoute: 'online' | 'offline' }> =>
      ipcRenderer.invoke('ai:check-health'),
    listModels: (provider: 'ollama' | 'omniroute'): Promise<string[]> =>
      ipcRenderer.invoke('ai:list-models', provider),
    chatStream: (
      provider: 'ollama' | 'omniroute',
      model: string,
      messages: Array<{ role: 'user' | 'assistant' | 'system'; content: string }>,
      options?: { isVoice?: boolean; voiceLanguage?: string }
    ): Promise<{ success: boolean; text?: string; error?: string }> =>
      ipcRenderer.invoke('ai:chat-stream', provider, model, messages, options),
    onStreamChunk: (
      callback: (data: { chunk: string; done: boolean; error?: string; fullText?: string }) => void
    ) => {
      const subscription = (
        _event: any,
        data: { chunk: string; done: boolean; error?: string; fullText?: string }
      ) => callback(data)
      ipcRenderer.on('ai:stream-chunk', subscription)
      return () => {
        ipcRenderer.removeListener('ai:stream-chunk', subscription)
      }
    },
    setOmniRouteKey: (key: string): Promise<{ success: boolean }> =>
      ipcRenderer.invoke('ai:set-omniroute-key', key),
    getOmniRouteKey: (): Promise<string> => ipcRenderer.invoke('ai:get-omniroute-key'),
    setApiKey: (provider: string, key: string): Promise<{ success: boolean }> =>
      ipcRenderer.invoke('ai:set-api-key', provider, key),
    getApiKey: (provider: string): Promise<string> =>
      ipcRenderer.invoke('ai:get-api-key', provider)
  },
  license: {
    verify: (key: string, productId?: string, testMode?: boolean) => ipcRenderer.invoke('license:verify', key, productId, testMode),
    getStatus: () => ipcRenderer.invoke('license:status')
  },
  companion: {
    start: () => ipcRenderer.invoke('companion:start'),
    stop: () => ipcRenderer.invoke('companion:stop'),
    getStatus: () => ipcRenderer.invoke('companion:status')
  },
  memory: {
    getConversations: (): Promise<any[]> => ipcRenderer.invoke('memory:get-conversations'),
    saveConversation: (conv: any): Promise<void> =>
      ipcRenderer.invoke('memory:save-conversation', conv),
    deleteConversation: (id: string): Promise<void> =>
      ipcRenderer.invoke('memory:delete-conversation', id),
    getMemories: (): Promise<any[]> => ipcRenderer.invoke('memory:get-memories'),
    saveMemory: (mem: any): Promise<void> => ipcRenderer.invoke('memory:save-memory', mem),
    deleteMemory: (id: string): Promise<void> => ipcRenderer.invoke('memory:delete-memory', id)
  },
  voice: {
    listen: (timeoutSeconds?: number): Promise<VoiceListenResult> =>
      ipcRenderer.invoke('tiyan:voice:listen', timeoutSeconds),
    speak: (text: string, rate?: number, lang?: string): Promise<{ success: boolean; error?: string }> =>
      ipcRenderer.invoke('speech:speak', text, rate, lang),
    stop: (): Promise<void> =>
      ipcRenderer.invoke('tiyan:voice:stop'),
    transcribe: (
      audioBuffer: ArrayBuffer,
      mimeType?: string,
      language?: string
    ): Promise<{ success: boolean; text?: string; detectedLanguage?: string; error?: string }> =>
      ipcRenderer.invoke('tiyan:voice:transcribe', audioBuffer, mimeType, language)
  },
  workspace: {
    selectDirectory: (): Promise<string | null> =>
      ipcRenderer.invoke('workspace:select-directory'),
    setTargetDirectory: (
      dirPath: string
    ): Promise<{ success: boolean; path: string; error?: string }> =>
      ipcRenderer.invoke('workspace:set-target-directory', dirPath),
    getTargetDirectory: (): Promise<string> =>
      ipcRenderer.invoke('workspace:get-target-directory'),
    listFiles: (
      subDir?: string
    ): Promise<{ success: boolean; files: WorkspaceFile[]; error?: string }> =>
      ipcRenderer.invoke('workspace:list-files', subDir),
    readFile: (
      relativePath: string
    ): Promise<{ success: boolean; content?: string; error?: string }> =>
      ipcRenderer.invoke('workspace:read-file', relativePath),
    writeFile: (
      relativePath: string,
      content: string,
      confirmed: boolean
    ): Promise<{ success: boolean; error?: string }> =>
      ipcRenderer.invoke('workspace:write-file', relativePath, content, confirmed),
    runCommand: (
      command: string,
      confirmed: boolean
    ): Promise<CommandResult> =>
      ipcRenderer.invoke('workspace:run-command', command, confirmed)
  },
  tools: {
    openUrl: (url: string): Promise<{ success: boolean; error?: string }> =>
      ipcRenderer.invoke('tools:open-url', url),
    launchApp: (appNameOrPath: string): Promise<{ success: boolean; error?: string }> =>
      ipcRenderer.invoke('tools:launch-app', appNameOrPath),
    readClipboard: (): Promise<string> => ipcRenderer.invoke('tools:read-clipboard'),
    writeClipboard: (text: string): Promise<{ success: boolean }> =>
      ipcRenderer.invoke('tools:write-clipboard', text),
    searchSystemFiles: (query: string, folder?: string) =>
      ipcRenderer.invoke('system:search-files', query, folder),
    readSystemFile: (filePath: string) =>
      ipcRenderer.invoke('system:read-file', filePath)
  },
  hud: {
    show: (): Promise<void> => ipcRenderer.invoke('hud:show'),
    hide: (): Promise<void> => ipcRenderer.invoke('hud:hide'),
    focusMain: (): Promise<void> => ipcRenderer.invoke('hud:focus-main'),
    captureScreen: (): Promise<{
      success: boolean
      dataUrl?: string
      width?: number
      height?: number
      error?: string
    }> => ipcRenderer.invoke('hud:capture-screen'),
    onShown: (callback: () => void) => {
      const subscription = (): void => callback()
      ipcRenderer.on('hud:shown', subscription)
      return () => {
        ipcRenderer.removeListener('hud:shown', subscription)
      }
    },
    syncVoiceState: (payload: {
      voiceActive?: boolean
      statusNotice?: string | null
      transcript?: string
      submitPrompt?: string
    }): Promise<void> => ipcRenderer.invoke('hud:voice-sync', payload),
    onVoiceSync: (
      callback: (payload: {
        voiceActive?: boolean
        statusNotice?: string | null
        transcript?: string
        submitPrompt?: string
      }) => void
    ) => {
      const subscription = (
        _event: any,
        payload: {
          voiceActive?: boolean
          statusNotice?: string | null
          transcript?: string
          submitPrompt?: string
        }
      ): void => callback(payload)
      ipcRenderer.on('hud:voice-sync-event', subscription)
      return () => {
        ipcRenderer.removeListener('hud:voice-sync-event', subscription)
      }
    }
  },
  miniOrb: {
    show: (): Promise<void> => ipcRenderer.invoke('mini-orb:show'),
    hide: (): Promise<void> => ipcRenderer.invoke('mini-orb:hide'),
    toggle: (): Promise<void> => ipcRenderer.invoke('mini-orb:toggle'),
    restoreDashboard: (): Promise<void> => ipcRenderer.invoke('mini-orb:restore-dashboard'),
    setBounds: (x: number, y: number): Promise<void> =>
      ipcRenderer.invoke('mini-orb:set-bounds', x, y),
    getBounds: (): Promise<{ x: number; y: number }> => ipcRenderer.invoke('mini-orb:get-bounds'),
    toggleListen: (): Promise<void> => ipcRenderer.invoke('mini-orb:toggle-listen'),
    syncState: (payload: MiniOrbStatePayload): Promise<void> =>
      ipcRenderer.invoke('mini-orb:sync-state', payload),
    onState: (callback: (payload: MiniOrbStatePayload) => void) => {
      const subscription = (_event: any, payload: MiniOrbStatePayload): void => callback(payload)
      ipcRenderer.on('mini-orb:state-event', subscription)
      return () => {
        ipcRenderer.removeListener('mini-orb:state-event', subscription)
      }
    },
    onListenToggle: (callback: () => void) => {
      const subscription = (): void => callback()
      ipcRenderer.on('mini-orb:listen-toggle-event', subscription)
      return () => {
        ipcRenderer.removeListener('mini-orb:listen-toggle-event', subscription)
      }
    }
  }
}

if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('tiyan', tiyanAPI)
  } catch (error) {
    console.error('[Preload] contextBridge error:', error)
  }
} else {
  // @ts-ignore
  window.tiyan = tiyanAPI
}
