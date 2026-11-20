import { app, BrowserWindow, shell, ipcMain } from 'electron'
import { join } from 'path'
import { is } from '@electron-toolkit/utils'
import { aiProviderManager } from './services/aiProvider'
import { memoryService } from './services/memoryService'

let mainWindow: BrowserWindow | null = null

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    show: false,
    backgroundColor: '#050d1a',
    frame: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: join(__dirname, '../preload/index.js'),
      disableBlinkFeatures: 'Auxclick'
    }
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow?.show()
  })

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(() => {
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

// ─── IPC Handlers: Window Controls ──────────────────────────────────────────
ipcMain.handle('window:minimize', () => mainWindow?.minimize())
ipcMain.handle('window:maximize', () => {
  if (mainWindow?.isMaximized()) {
    mainWindow.unmaximize()
  } else {
    mainWindow?.maximize()
  }
})
ipcMain.handle('window:close', () => mainWindow?.close())

// ─── IPC Handlers: System Info ──────────────────────────────────────────────
ipcMain.handle('system:info', () => ({
  platform: process.platform,
  arch: process.arch,
  nodeVersion: process.versions.node,
  electronVersion: process.versions.electron,
  chromiumVersion: process.versions.chrome
}))

// ─── IPC Handlers: AI Provider Manager ──────────────────────────────────────
ipcMain.handle('ai:check-health', async () => {
  return await aiProviderManager.checkHealth()
})

ipcMain.handle('ai:list-models', async (_, provider: 'ollama' | 'omniroute') => {
  return await aiProviderManager.listModels(provider)
})

ipcMain.handle(
  'ai:chat-stream',
  async (
    event,
    provider: 'ollama' | 'omniroute',
    model: string,
    messages: Array<{ role: 'user' | 'assistant' | 'system'; content: string }>
  ) => {
    const channel = 'ai:stream-chunk'
    try {
      // Inject persistent memories as system prompt if available
      const memories = memoryService.getMemories()
      const memoryContext = memories.length > 0
        ? `\n\nPersistent User Memories & Preferences:\n` + memories.map(m => `- [${m.category}] ${m.key}: ${m.value}`).join('\n')
        : ''

      const enhancedMessages = messages.map(m => {
        if (m.role === 'system') {
          return { ...m, content: m.content + memoryContext }
        }
        return m
      })

      if (!enhancedMessages.some(m => m.role === 'system')) {
        enhancedMessages.unshift({
          role: 'system',
          content: `You are TIYAN AI, a secure Windows 11 desktop assistant.${memoryContext}`
        })
      }

      await aiProviderManager.chatStream(provider, model, enhancedMessages, (chunk: string) => {
        event.sender.send(channel, { chunk, done: false })
      })
      event.sender.send(channel, { chunk: '', done: true })
      return { success: true }
    } catch (error: any) {
      const errMsg = `\n[Error: ${error.message || error}]`
      event.sender.send(channel, { chunk: errMsg, done: true })
      return { success: false, error: error.message }
    }
  }
)

// ─── IPC Handlers: Persistent Memory Service ────────────────────────────────
ipcMain.handle('memory:get-conversations', () => memoryService.getConversations())
ipcMain.handle('memory:save-conversation', (_, conv) => memoryService.saveConversation(conv))
ipcMain.handle('memory:delete-conversation', (_, id) => memoryService.deleteConversation(id))

ipcMain.handle('memory:get-memories', () => memoryService.getMemories())
ipcMain.handle('memory:save-memory', (_, mem) => memoryService.saveMemory(mem))
ipcMain.handle('memory:delete-memory', (_, id) => memoryService.deleteMemory(id))
