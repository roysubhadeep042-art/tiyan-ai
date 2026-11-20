import { app, BrowserWindow, shell, ipcMain } from 'electron'
import { join } from 'path'
import { is } from '@electron-toolkit/utils'
import { aiProviderManager } from './services/aiProvider'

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
      await aiProviderManager.chatStream(provider, model, messages, (chunk: string) => {
        event.sender.send(channel, { chunk, done: false })
      })
      event.sender.send(channel, { chunk: '', done: true })
      return { success: true }
    } catch (error: any) {
      event.sender.send(channel, { chunk: `\n[Error: ${error.message || error}]`, done: true })
      return { success: false, error: error.message }
    }
  }
)
