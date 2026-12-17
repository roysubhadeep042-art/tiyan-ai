import {
  app,
  BrowserWindow,
  shell,
  ipcMain,
  globalShortcut,
  screen,
  desktopCapturer,
  clipboard
} from 'electron'
import { join } from 'path'
import { existsSync, readFileSync } from 'fs'
import { aiProviderManager } from './services/aiProvider'
import { memoryService } from './services/memoryService'
import { voiceService } from './services/voiceService'
import { desktopTools } from './services/desktopTools'
import { licenseService } from './services/licenseService'
import { companionServer } from './services/companionServer'

// ─── Environment Loader ───────────────────────────────────────────────────────
function loadEnv(): void {
  const envCandidates = [
    join(process.cwd(), '.env'),
    join(__dirname, '../../.env'),
    'D:\\Tiyan\\.env'
  ]

  for (const envPath of envCandidates) {
    if (existsSync(envPath)) {
      try {
        const content = readFileSync(envPath, 'utf-8')
        for (const line of content.split('\n')) {
          const trimmed = line.trim()
          if (!trimmed || trimmed.startsWith('#')) continue
          const eqIdx = trimmed.indexOf('=')
          if (eqIdx !== -1) {
            const key = trimmed.slice(0, eqIdx).trim()
            let val = trimmed.slice(eqIdx + 1).trim()
            if (
              (val.startsWith('"') && val.endsWith('"')) ||
              (val.startsWith("'") && val.endsWith("'"))
            ) {
              val = val.slice(1, -1).trim()
            }
            if (key) {
              process.env[key] = val
              if (key === 'OMNIROUTE_API_KEY') {
                aiProviderManager.setApiKey(val)
              }
            }
          }
        }
        break
      } catch (err) {
        console.warn('[Main] Failed reading env file:', envPath, err)
      }
    }
  }
}

loadEnv()

let mainWindow: BrowserWindow | null = null
let hudWindow: BrowserWindow | null = null

function positionHudOnActiveDisplay(win: BrowserWindow): void {
  const hudWidth = 760
  const hudHeight = 340
  const cursorPoint = screen.getCursorScreenPoint()
  const display = screen.getDisplayNearestPoint(cursorPoint)
  const { x, y, width, height } = display.workArea
  const posX = Math.round(x + (width - hudWidth) / 2)
  const posY = Math.round(y + (height - hudHeight) / 2)
  win.setBounds({ x: posX, y: posY, width: hudWidth, height: hudHeight })
}

function createHudWindow(): BrowserWindow {
  hudWindow = new BrowserWindow({
    width: 760,
    height: 340,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    hasShadow: false,
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      preload: join(__dirname, '../preload/index.js'),
      disableBlinkFeatures: 'Auxclick',
      backgroundThrottling: false
    }
  })

  hudWindow.setAlwaysOnTop(true, 'floating')

  hudWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })

  hudWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'Escape') {
      event.preventDefault()
      hudWindow?.hide()
    }
  })

  hudWindow.on('blur', () => {
    if (hudWindow && !hudWindow.isDestroyed() && hudWindow.isVisible()) {
      hudWindow.hide()
    }
  })

  hudWindow.on('closed', () => {
    hudWindow = null
  })

  const isDev = process.env.NODE_ENV === 'development' || !app.isPackaged
  if (isDev && process.env['ELECTRON_RENDERER_URL']) {
    const baseUrl = process.env['ELECTRON_RENDERER_URL'].replace(/\/$/, '')
    hudWindow.loadURL(`${baseUrl}/#/hud`)
  } else {
    hudWindow.loadFile(join(__dirname, '../renderer/index.html'), { hash: 'hud' })
  }

  return hudWindow
}

function toggleHudWindow(): void {
  if (!hudWindow || hudWindow.isDestroyed()) {
    const win = createHudWindow()
    win.once('ready-to-show', () => {
      if (!win.isDestroyed()) {
        positionHudOnActiveDisplay(win)
        win.show()
        win.focus()
        win.webContents.send('hud:shown')
      }
    })
    return
  }

  if (hudWindow.isVisible()) {
    hudWindow.hide()
  } else {
    positionHudOnActiveDisplay(hudWindow)
    hudWindow.show()
    hudWindow.focus()
    hudWindow.webContents.send('hud:shown')
  }
}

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
      sandbox: false, // required for robust preload IPC bridging
      preload: join(__dirname, '../preload/index.js'),
      disableBlinkFeatures: 'Auxclick',
      backgroundThrottling: false
    }
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow?.show()
  })

  mainWindow.on('closed', () => {
    mainWindow = null
    if (hudWindow && !hudWindow.isDestroyed()) {
      hudWindow.destroy()
      hudWindow = null
    }
  })

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })

  const isDev = process.env.NODE_ENV === 'development' || !app.isPackaged
  if (isDev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(() => {
  createWindow()
  createHudWindow()

  const registeredAltSpace = globalShortcut.register('Alt+Space', toggleHudWindow)
  if (!registeredAltSpace) {
    const registeredFallback = globalShortcut.register('CommandOrControl+Shift+Space', toggleHudWindow)
    if (!registeredFallback) {
      console.warn('[Main] Failed to register both Alt+Space and CommandOrControl+Shift+Space global shortcuts')
    }
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('will-quit', () => {
  globalShortcut.unregisterAll()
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

// ─── IPC Handlers: System Info & Telemetry ───────────────────────────────────
ipcMain.handle('system:info', () => ({
  platform: process.platform,
  arch: process.arch,
  nodeVersion: process.versions.node,
  electronVersion: process.versions.electron,
  chromiumVersion: process.versions.chrome
}))

ipcMain.handle('system:telemetry', async () => {
  return await desktopTools.getSystemTelemetry()
})

// ─── IPC Handlers: AI Provider Manager ──────────────────────────────────────
ipcMain.handle('ai:check-health', async () => {
  return await aiProviderManager.checkHealth()
})

ipcMain.handle('ai:list-models', async (_, provider: 'ollama' | 'omniroute') => {
  return await aiProviderManager.listModels(provider)
})

ipcMain.handle('ai:set-omniroute-key', (_, key: string) => {
  aiProviderManager.setApiKey(key)
  return { success: true }
})

ipcMain.handle('ai:get-omniroute-key', () => {
  return aiProviderManager.getApiKey()
})

ipcMain.handle('ai:set-api-key', (_, provider: string, key: string) => {
  aiProviderManager.setCloudApiKey(provider, key)
  return { success: true }
})

ipcMain.handle('ai:get-api-key', (_, provider: string) => {
  return aiProviderManager.getCloudApiKey(provider)
})

ipcMain.handle('license:verify', async (_, key: string, productId?: string, testMode?: boolean) => {
  return await licenseService.verifyAndActivate(key, productId, testMode)
})

ipcMain.handle('license:status', () => {
  const cached = licenseService.getCachedLicense()
  if (!cached) return { active: false }
  return { active: true, email: cached.email, verifiedAt: cached.verifiedAt }
})

ipcMain.handle('companion:start', () => {
  return companionServer.start()
})

ipcMain.handle('companion:stop', () => {
  return companionServer.stop()
})

ipcMain.handle('companion:status', () => {
  return companionServer.getStatus()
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
      // Inject persistent memories and active project workspace context
      const memories = memoryService.getMemories()
      const memoryContext =
        memories.length > 0
          ? `\n\nPersistent User Memories & Preferences:\n` +
            memories.map((m) => `- [${m.category}] ${m.key}: ${m.value}`).join('\n')
          : ''

      const lastUserMsg = [...messages].reverse().find((m) => m.role === 'user')?.content || ''
      const isSystemFile = desktopTools.isSystemFilePrompt(lastUserMsg)
      const isWebSearch = desktopTools.isWebSearchPrompt(lastUserMsg)
      const isWorkspace = desktopTools.isWorkspacePrompt(lastUserMsg)
      const isDesktopAction = desktopTools.isDesktopActionPrompt(lastUserMsg)

      let fileContext = ''
      if (isSystemFile) {
        fileContext = `\n\nUser Files Access: The user is asking about files or user folders (Downloads, Desktop, Documents, C:, D:). Call 'search_system_files(query, folder)' and 'read_system_file(filePath)' directly. Do NOT call 'list_files' (which only lists the local project directory).`
      } else if (isWorkspace) {
        const workspacePath = desktopTools.getTargetDirectory()
        if (workspacePath) {
          fileContext = `\n\nActive Project Workspace: ${workspacePath}\nYou have access to workspace inspection and code tools ('list_files', 'read_file'). If modifying files or running commands, describe what you will do so the user can review and approve.`
        }
      }

      let webContext = ''
      if (isWebSearch) {
        webContext = `\n\nLive Web Search: The user is asking for live or real-time information, current news, sports/cricket scores, or weather. Call the 'web_search(query)' tool with clear search terms.`
      }

      let desktopActionContext = ''
      if (isDesktopAction) {
        desktopActionContext = `\n\nDesktop & Browser Actions: The user is requesting to launch an application, open their browser, or open a website URL. Always call the matching tool ('open_url', 'open_browser', or 'launch_app') to execute the user's command immediately on Windows.`
      }

      const enhancedMessages = messages.map((m) => {
        if (m.role === 'system') {
          return { ...m, content: m.content + memoryContext + fileContext + webContext + desktopActionContext }
        }
        return m
      })

      if (!enhancedMessages.some((m) => m.role === 'system')) {
        enhancedMessages.unshift({
          role: 'system',
          content: `You are TIYAN, a fast, intelligent Windows 11 Jarvis-style desktop assistant. You assist with general desktop tasks, queries, voice commands, system automation, live web search, user files across Downloads, Desktop, Documents, C:, and D: drives, and coding in the workspace when requested.${memoryContext}${fileContext}${webContext}${desktopActionContext}`
        })
      }

      const fullResponse = await aiProviderManager.chatStream(
        provider,
        model,
        enhancedMessages,
        (chunk: string) => {
          event.sender.send(channel, { chunk, done: false })
        }
      )

      event.sender.send(channel, { chunk: '', done: true, fullText: fullResponse })
      return { success: true, text: fullResponse }
    } catch (error: any) {
      const errMsg = error.message || String(error)
      // Send error chunk explicitly so the stream UI terminates and displays error
      event.sender.send(channel, {
        chunk: `\n\n⚠️ Error: ${errMsg}`,
        done: true,
        error: errMsg
      })
      return { success: false, error: errMsg }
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

// ─── IPC Handlers: Voice & Speech (Continuous VAD, OmniRoute STT, TTS, Barge-In) ──
ipcMain.handle('tiyan:voice:listen', async (_, timeoutSeconds?: number) => {
  return await voiceService.listen(timeoutSeconds || 6)
})

ipcMain.handle('speech:speak', async (_, text: string, rate?: number) => {
  return await voiceService.speak(text, rate || 1.0)
})

ipcMain.handle('tiyan:voice:speak', async (_, text: string, rate?: number) => {
  return await voiceService.speak(text, rate || 1.0)
})

ipcMain.handle('tiyan:voice:stop', () => {
  voiceService.stop()
  return { success: true }
})

ipcMain.handle('tiyan:voice:transcribe', async (_, arrayBuffer: any, mimeType?: string) => {
  try {
    if (!arrayBuffer) {
      return { success: false, error: 'OmniRoute STT unavailable: empty audio data' }
    }
    const buffer = Buffer.isBuffer(arrayBuffer)
      ? arrayBuffer
      : arrayBuffer instanceof ArrayBuffer
        ? Buffer.from(arrayBuffer)
        : ArrayBuffer.isView(arrayBuffer)
          ? Buffer.from(arrayBuffer.buffer, arrayBuffer.byteOffset, arrayBuffer.byteLength)
          : Buffer.from(arrayBuffer)

    return await voiceService.transcribeAudio(buffer, mimeType || 'audio/webm')
  } catch (err: any) {
    console.warn('[IPC tiyan:voice:transcribe error]:', err)
    return {
      success: false,
      error: `OmniRoute STT unavailable: ${err?.message || 'Transcription failed'}`
    }
  }
})

// ─── IPC Handlers: Workspace Code Tools ───────────────────────────────────────────
ipcMain.handle('workspace:select-directory', async () => {
  return await desktopTools.selectDirectory(mainWindow)
})

ipcMain.handle('workspace:set-target-directory', async (_, dirPath: string) => {
  return await desktopTools.setTargetDirectory(dirPath)
})

ipcMain.handle('workspace:get-target-directory', () => {
  return desktopTools.getTargetDirectory()
})

ipcMain.handle('workspace:list-files', async (_, subDir?: string) => {
  return await desktopTools.listFiles(subDir)
})

ipcMain.handle('workspace:read-file', async (_, relativePath: string) => {
  return await desktopTools.readFile(relativePath)
})

ipcMain.handle(
  'workspace:write-file',
  async (_, relativePath: string, content: string, confirmed: boolean) => {
    return await desktopTools.writeFile(relativePath, content, confirmed)
  }
)

ipcMain.handle('workspace:run-command', async (_, command: string, confirmed: boolean) => {
  return await desktopTools.runCommand(command, confirmed)
})

// ─── IPC Handlers: Safe Desktop Actions ─────────────────────────────────────
ipcMain.handle('tools:open-url', async (_, url: string) => {
  return await desktopTools.openUrl(url)
})

ipcMain.handle('tools:launch-app', async (_, appName: string) => {
  return await desktopTools.launchApp(appName)
})

ipcMain.handle('tools:read-clipboard', () => {
  return desktopTools.readClipboard()
})

ipcMain.handle('tools:write-clipboard', (_, text: string) => {
  desktopTools.writeClipboard(text)
  return { success: true }
})

// ─── IPC Handlers: System File Access (Downloads, Desktop, Documents, Drives) ──
ipcMain.handle('system:search-files', async (_, query: string, folder?: string) => {
  return await desktopTools.searchSystemFiles(query, folder)
})

ipcMain.handle('system:read-file', async (_, filePath: string) => {
  return await desktopTools.readSystemFile(filePath)
})

// ─── IPC Handlers: Floating Command HUD ─────────────────────────────────────
function showHudWindow(): void {
  if (!hudWindow || hudWindow.isDestroyed()) {
    const win = createHudWindow()
    win.once('ready-to-show', () => {
      if (!win.isDestroyed()) {
        positionHudOnActiveDisplay(win)
        win.show()
        win.focus()
        win.webContents.send('hud:shown')
      }
    })
    return
  }

  positionHudOnActiveDisplay(hudWindow)
  hudWindow.show()
  hudWindow.focus()
  hudWindow.webContents.send('hud:shown')
}

ipcMain.handle('hud:show', () => {
  showHudWindow()
})

ipcMain.handle(
  'hud:voice-sync',
  (
    _,
    payload: {
      voiceActive?: boolean
      statusNotice?: string | null
      transcript?: string
      submitPrompt?: string
    }
  ) => {
    if (!hudWindow || hudWindow.isDestroyed()) {
      const win = createHudWindow()
      win.webContents.once('did-finish-load', () => {
        if (!win.isDestroyed()) {
          win.webContents.send('hud:voice-sync-event', payload)
        }
      })
      return
    }
    hudWindow.webContents.send('hud:voice-sync-event', payload)
  }
)

ipcMain.handle('hud:hide', () => {
  if (hudWindow && !hudWindow.isDestroyed()) {
    hudWindow.hide()
  }
})

ipcMain.handle('hud:focus-main', () => {
  if (hudWindow && !hudWindow.isDestroyed() && hudWindow.isVisible()) {
    hudWindow.hide()
  }
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow()
    return
  }
  if (mainWindow.isMinimized()) {
    mainWindow.restore()
  }
  mainWindow.show()
  mainWindow.focus()
})

ipcMain.handle('hud:capture-screen', async () => {
  try {
    const cursorPoint = screen.getCursorScreenPoint()
    const activeDisplay = screen.getDisplayNearestPoint(cursorPoint)
    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: { width: 1280, height: 720 }
    })

    const matchedSource =
      sources.find((s) => s.display_id === String(activeDisplay.id)) || sources[0]

    if (!matchedSource) {
      return { success: false, error: 'No display source available for capture.' }
    }

    clipboard.writeImage(matchedSource.thumbnail)
    const size = matchedSource.thumbnail.getSize()
    return {
      success: true,
      dataUrl: matchedSource.thumbnail.toDataURL(),
      width: size.width,
      height: size.height
    }
  } catch (err: any) {
    return { success: false, error: err?.message || String(err) }
  }
})
