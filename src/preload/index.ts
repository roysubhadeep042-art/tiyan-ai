import { contextBridge, ipcRenderer } from 'electron'

const tiyanAPI = {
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
    }> => ipcRenderer.invoke('system:info')
  },
  ai: {
    checkHealth: (): Promise<{ ollama: 'online' | 'offline'; omniRoute: 'online' | 'offline' }> =>
      ipcRenderer.invoke('ai:check-health'),
    listModels: (provider: 'ollama' | 'omniroute'): Promise<string[]> =>
      ipcRenderer.invoke('ai:list-models', provider),
    chatStream: (
      provider: 'ollama' | 'omniroute',
      model: string,
      messages: Array<{ role: 'user' | 'assistant' | 'system'; content: string }>
    ): Promise<{ success: boolean; error?: string }> =>
      ipcRenderer.invoke('ai:chat-stream', provider, model, messages),
    onStreamChunk: (callback: (data: { chunk: string; done: boolean }) => void) => {
      const subscription = (_event: any, data: { chunk: string; done: boolean }) => callback(data)
      ipcRenderer.on('ai:stream-chunk', subscription)
      return () => {
        ipcRenderer.removeListener('ai:stream-chunk', subscription)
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
