import { shell, clipboard, dialog, BrowserWindow } from 'electron'
import { existsSync, statSync, readdirSync, readFileSync, writeFileSync, mkdirSync } from 'fs'
import { join, resolve, relative, dirname } from 'path'
import { exec, spawn } from 'child_process'
import os from 'os'
// @ts-ignore
import _pdfParse from 'pdf-parse/lib/pdf-parse.js'
const pdfParse = typeof _pdfParse === 'function' ? _pdfParse : (_pdfParse as any)?.default || _pdfParse
import {
  WorkspaceFile,
  CommandResult,
  SystemTelemetry
} from '../../shared/types/dashboard'
import { aiProviderManager } from './aiProvider'

export interface DesktopActionIntent {
  type: 'open_url' | 'open_browser' | 'launch_app'
  url?: string
  browser?: string
  appName?: string
}

export class DesktopToolsRegistry {
  private targetDirectory: string = ''

  constructor() {
    this.initDefaultWorkspace()
  }

  private initDefaultWorkspace(): void {
    this.targetDirectory = process.cwd()
  }

  // ── Workspace Directory Management ──────────────────────────────────────────
  public async selectDirectory(window?: BrowserWindow | null): Promise<string | null> {
    const res = await dialog.showOpenDialog(window || undefined as any, {
      title: 'Select Project Workspace Directory',
      defaultPath: this.targetDirectory || process.cwd(),
      properties: ['openDirectory', 'createDirectory']
    })

    if (res.canceled || !res.filePaths || res.filePaths.length === 0) {
      return null
    }

    const selected = res.filePaths[0]
    await this.setTargetDirectory(selected)
    return selected
  }

  public async setTargetDirectory(dirPath: string): Promise<{ success: boolean; path: string; error?: string }> {
    try {
      const cleanPath = resolve(dirPath.trim())
      if (!existsSync(cleanPath)) {
        return { success: false, path: this.targetDirectory, error: `Directory does not exist: ${cleanPath}` }
      }
      const st = statSync(cleanPath)
      if (!st.isDirectory()) {
        return { success: false, path: this.targetDirectory, error: `Path is not a directory: ${cleanPath}` }
      }
      this.targetDirectory = cleanPath
      return { success: true, path: this.targetDirectory }
    } catch (err: any) {
      return { success: false, path: this.targetDirectory, error: err.message || String(err) }
    }
  }

  public getTargetDirectory(): string {
    return this.targetDirectory
  }

  /**
   * Check if a prompt explicitly refers to user files/folders like Downloads, Desktop, Documents, C:\, D:\, or files
   */
  public isSystemFilePrompt(prompt: string): boolean {
    if (!prompt || typeof prompt !== 'string') return false
    const lower = prompt.toLowerCase().trim()
    if (!lower) return false

    const folderKeywords = [
      'download',
      'downloads',
      'desktop',
      'document',
      'documents',
      'c drive',
      'd drive',
      'c:\\',
      'd:\\',
      'c:/',
      'd:/',
      'user folder',
      'user directory',
      'csv',
      'excel',
      'xlsx',
      'pdf',
      'search file',
      'find file',
      'search files',
      'find files',
      'locate file',
      'my files',
      'my file'
    ]

    const fileExtensionPattern = /\b[\w-]+\.(csv|xlsx|json|txt|md|pdf|docx?|tsv|log)\b/i
    const hasFolderKw = folderKeywords.some((kw) => lower.includes(kw))
    return hasFolderKw || fileExtensionPattern.test(lower)
  }

  /**
   * Check if a prompt asks for live web search, current news, sports/cricket scores, weather, etc.
   */
  public isWebSearchPrompt(prompt: string): boolean {
    if (!prompt || typeof prompt !== 'string') return false
    const lower = prompt.toLowerCase().trim()
    if (!lower) return false

    const searchKeywords = [
      'cricket',
      'score',
      'scores',
      'match',
      'ipl',
      'wpl',
      'live',
      'news',
      'weather',
      'search web',
      'web search',
      'search the web',
      'google',
      'stock price',
      'who won',
      'latest news',
      'today news',
      'current event',
      'real-time',
      'realtime'
    ]

    return searchKeywords.some((kw) => {
      const re = new RegExp(`\\b${kw}\\b`, 'i')
      return re.test(lower)
    })
  }

  /**
   * Check if a prompt explicitly asks for workspace project code inspection
   */
  public isWorkspacePrompt(prompt: string): boolean {
    if (!prompt || typeof prompt !== 'string') return false
    const lower = prompt.toLowerCase().trim()
    if (!lower) return false

    // If it's specifically about downloads/desktop/documents or web search, that's not workspace project
    if (this.isSystemFilePrompt(prompt) && !lower.includes('workspace') && !lower.includes('project')) {
      return false
    }

    const workspaceKeywords = [
      'workspace',
      'list_files',
      'read_file',
      'codebase',
      'project files',
      'project structure',
      'file tree',
      'directory tree',
      'repo',
      'repository',
      'git status',
      'git log',
      'npm run',
      'package.json',
      'tsconfig'
    ]

    return workspaceKeywords.some((kw) => {
      const re = new RegExp(`\\b${kw}\\b`, 'i')
      return re.test(lower)
    })
  }

  /**
   * Check if a prompt asks for desktop actions: launching apps, opening browser, or visiting URLs
   */
  public detectDesktopIntent(prompt: string): DesktopActionIntent | null {
    if (!prompt || typeof prompt !== 'string') return null
    const trimmed = prompt.trim()
    if (!trimmed) return null

    // Ignore purely informational or explanatory queries
    if (/^(how to|how do|how can|why|what is|what are|explain|tell me about)\b/i.test(trimmed)) {
      return null
    }

    const lower = trimmed.toLowerCase()

    // WhatsApp share intent: "share ... to whatsapp", "send ... on whatsapp", "share ... on whatsapp"
    const whatsappShareMatch = lower.match(/(?:share|send)\s+(.+?)\s+(?:to|on)\s+whatsapp\b/i)
    if (whatsappShareMatch) {
      const text = whatsappShareMatch[1].trim()
      const encodedText = encodeURIComponent(text)
      return {
        type: 'open_url',
        url: `https://web.whatsapp.com/send?text=${encodedText}`
      }
    }

    // Check for an action trigger verb
    const hasActionVerb = /\b(open|launch|start|run|browse|go to|goto|visit|navigate to)\b/i.test(lower)
    if (!hasActionVerb) {
      // Also catch direct URL inputs like "youtube.com" or "https://..."
      if (/^https?:\/\/[^\s]+$/i.test(trimmed) || /^[a-zA-Z0-9-]+\.(com|org|net|io|dev|ai|in|co|tv|app)(\/[^\s]*)?$/i.test(trimmed)) {
        return {
          type: 'open_url',
          url: trimmed.startsWith('http') ? trimmed : `https://${trimmed}`
        }
      }
      return null
    }

    // Extract target browser if explicitly specified
    let targetBrowser: string | undefined = undefined
    if (/\b(on|in|using|with)\s+(google\s+chrome|chrome)\b/i.test(lower) || /\bchrome\b/i.test(lower)) {
      targetBrowser = 'chrome'
    } else if (/\b(on|in|using|with)\s+(microsoft\s+edge|edge|msedge)\b/i.test(lower) || /\b(msedge|edge)\b/i.test(lower)) {
      targetBrowser = 'edge'
    } else if (/\b(on|in|using|with)\s+(firefox|mozilla)\b/i.test(lower) || /\bfirefox\b/i.test(lower)) {
      targetBrowser = 'firefox'
    } else if (/\b(on|in|using|with)\s+(brave)\b/i.test(lower) || /\bbrave\b/i.test(lower)) {
      targetBrowser = 'brave'
    }

    // 1. Direct explicit URL or domain in the prompt (e.g. "open youtube.com on chrome", "go to https://github.com")
    const urlMatch = trimmed.match(/https?:\/\/[^\s"'<>]+/i)
    if (urlMatch) {
      return {
        type: 'open_url',
        url: urlMatch[0],
        browser: targetBrowser
      }
    }

    const domainMatch = trimmed.match(/\b([a-zA-Z0-9-]+\.(com|org|net|io|dev|ai|in|co|edu|gov|tv|app|me|info|cc|xyz|tech|online|store))(\/[^\s"'<>]*)?\b/i)
    if (domainMatch) {
      return {
        type: 'open_url',
        url: `https://${domainMatch[0]}`,
        browser: targetBrowser
      }
    }

    // 2. Known popular sites (e.g. "open youtube on chrome", "open google", "launch reddit")
    const KNOWN_SITES: Record<string, string> = {
      youtube: 'https://www.youtube.com',
      yt: 'https://www.youtube.com',
      google: 'https://www.google.com',
      gmail: 'https://mail.google.com',
      github: 'https://www.github.com',
      reddit: 'https://www.reddit.com',
      twitter: 'https://x.com',
      x: 'https://x.com',
      facebook: 'https://www.facebook.com',
      instagram: 'https://www.instagram.com',
      linkedin: 'https://www.linkedin.com',
      chatgpt: 'https://chatgpt.com',
      netflix: 'https://www.netflix.com',
      spotify: 'https://open.spotify.com',
      amazon: 'https://www.amazon.com',
      wikipedia: 'https://www.wikipedia.org',
      twitch: 'https://www.twitch.tv',
      discord: 'https://discord.com/app',
      whatsapp: 'https://web.whatsapp.com',
      // WhatsApp share intent
      whatsapp_send: 'https://web.whatsapp.com/send?text='
    }

    for (const [siteKey, siteUrl] of Object.entries(KNOWN_SITES)) {
      const siteRegex = new RegExp(`\\b${siteKey}\\b`, 'i')
      if (siteRegex.test(lower)) {
        return {
          type: 'open_url',
          url: siteUrl,
          browser: targetBrowser
        }
      }
    }

    // 3. Generic "open (my/the) browser" (e.g. "open my browser", "launch browser", "start the browser")
    if (/\b(browser|web browser|internet)\b/i.test(lower)) {
      return {
        type: 'open_browser',
        url: 'https://www.google.com',
        browser: targetBrowser
      }
    }

    // 4. Known desktop applications (e.g. "open notepad", "launch calculator", "open vs code", "open settings")
    const KNOWN_APPS: Record<string, string> = {
      notepad: 'notepad',
      calc: 'calc',
      calculator: 'calc',
      explorer: 'explorer',
      'file explorer': 'explorer',
      files: 'explorer',
      folder: 'explorer',
      code: 'code',
      vscode: 'code',
      'vs code': 'code',
      terminal: 'terminal',
      wt: 'terminal',
      'windows terminal': 'terminal',
      cmd: 'cmd',
      'command prompt': 'cmd',
      powershell: 'powershell',
      taskmgr: 'taskmgr',
      'task manager': 'taskmgr',
      taskmanager: 'taskmgr',
      paint: 'paint',
      mspaint: 'paint',
      settings: 'settings',
      'windows settings': 'settings',
      chrome: 'chrome',
      'google chrome': 'chrome',
      edge: 'edge',
      msedge: 'edge',
      'microsoft edge': 'edge',
      firefox: 'firefox',
      brave: 'brave'
    }

    for (const [appKey, appVal] of Object.entries(KNOWN_APPS)) {
      const appRegex = new RegExp(`\\b${appKey}\\b`, 'i')
      if (appRegex.test(lower)) {
        if (['chrome', 'edge', 'firefox', 'brave'].includes(appVal)) {
          return {
            type: 'open_browser',
            browser: appVal,
            url: 'https://www.google.com'
          }
        }
        return {
          type: 'launch_app',
          appName: appVal
        }
      }
    }

    return null
  }

  public isDesktopActionPrompt(prompt: string): boolean {
    return this.detectDesktopIntent(prompt) !== null
  }

  /**
   * Check if a user's prompt explicitly asks about files, folders, code, workspace, or desktop actions.
   * Returns false for general greetings or general queries so tools are never run unprompted.
   */
  public isWorkspaceRelevantPrompt(prompt: string): boolean {
    return (
      this.isWorkspacePrompt(prompt) ||
      this.isSystemFilePrompt(prompt) ||
      this.isWebSearchPrompt(prompt) ||
      this.isDesktopActionPrompt(prompt)
    )
  }

  // ── Resolve System Folders (Downloads, Desktop, Documents, C:\, D:\) ─────────
  public resolveSystemFolder(folder?: string): string {
    const home = os.homedir()
    if (!folder) return join(home, 'Downloads')
    const fLower = folder.toLowerCase().trim()
    if (fLower === 'downloads' || fLower === 'download') {
      return join(home, 'Downloads')
    }
    if (fLower === 'desktop') {
      return join(home, 'Desktop')
    }
    if (fLower === 'documents' || fLower === 'document' || fLower === 'docs') {
      return join(home, 'Documents')
    }
    if (fLower === 'workspace') {
      return this.targetDirectory
    }
    if (/^[a-zA-Z]:[/\\]/.test(folder)) {
      return resolve(folder)
    }
    const fromHome = join(home, folder)
    if (existsSync(fromHome)) return fromHome
    return resolve(this.targetDirectory, folder)
  }

  // ── Search System Files Across Folders (Downloads, Desktop, Documents, C:\, D:\) ─
  public async searchSystemFiles(
    query: string,
    folder?: 'downloads' | 'desktop' | 'documents' | string
  ): Promise<{
    success: boolean
    folder: string
    files: Array<{ name: string; fullPath: string; size: number; isDirectory: boolean; extension: string; modifiedTime: string }>
    error?: string
  }> {
    try {
      const targetFolder = this.resolveSystemFolder(folder)
      if (!existsSync(targetFolder)) {
        return {
          success: false,
          folder: targetFolder,
          files: [],
          error: `Target folder does not exist: ${targetFolder}`
        }
      }

      const q = (query || '').toLowerCase().trim()
      const matches: Array<{ name: string; fullPath: string; size: number; isDirectory: boolean; extension: string; modifiedTime: string }> = []
      const ignored = new Set(['node_modules', '.git', 'appdata', 'windows', '$recycle.bin', 'system volume information'])

      const scan = (current: string, depth = 0): void => {
        if (depth > 4 || matches.length >= 60) return
        let entries: any[] = []
        try {
          entries = readdirSync(current, { withFileTypes: true })
        } catch {
          return // skip unreadable
        }

        for (const entry of entries) {
          if (matches.length >= 60) break
          const nameLower = entry.name.toLowerCase()
          if (ignored.has(nameLower)) continue
          if (entry.name.startsWith('.') && entry.name !== '.env') continue

          const fullPath = join(current, entry.name)
          let isDir = false
          let size = 0
          let mtime = ''
          try {
            const st = statSync(fullPath)
            isDir = st.isDirectory()
            size = isDir ? 0 : st.size
            mtime = st.mtime.toISOString()
          } catch {
            continue
          }

          const ext = entry.name.includes('.') ? entry.name.slice(entry.name.lastIndexOf('.')).toLowerCase() : ''
          const isCommonDoc = ['.csv', '.xlsx', '.json', '.txt', '.md', '.pdf', '.docx', '.doc', '.tsv'].includes(ext)
          const nameMatches = !q || q === '*' || q === 'all' || nameLower.includes(q) || ext.includes(q)

          if (!isDir && (nameMatches || (q && isCommonDoc && nameLower.includes(q)))) {
            matches.push({
              name: entry.name,
              fullPath,
              size,
              isDirectory: false,
              extension: ext,
              modifiedTime: mtime
            })
          } else if (isDir && nameMatches && q && q !== '*' && q !== 'all') {
            matches.push({
              name: entry.name,
              fullPath,
              size: 0,
              isDirectory: true,
              extension: '',
              modifiedTime: mtime
            })
          }

          if (isDir && depth < 3) {
            scan(fullPath, depth + 1)
          }
        }
      }

      scan(targetFolder, 0)
      return {
        success: true,
        folder: targetFolder,
        files: matches
      }
    } catch (err: any) {
      return {
        success: false,
        folder: folder || '',
        files: [],
        error: err.message || String(err)
      }
    }
  }

  // ── Read System File (Downloads, Desktop, Documents, Workspace, Drives) ──────
  public async readSystemFile(filePath: string): Promise<{
    success: boolean
    filePath: string
    content?: string
    size?: number
    type?: string
    error?: string
  }> {
    try {
      if (!filePath || !filePath.trim()) {
        return { success: false, filePath: '', error: 'File path cannot be empty' }
      }

      const cleanPath = filePath.trim().replace(/^["']|["']$/g, '')
      let resolved = resolve(cleanPath)

      // If relative, search Downloads, Desktop, Documents, or Workspace
      if (!existsSync(resolved)) {
        const home = os.homedir()
        const candidates = [
          join(home, 'Downloads', cleanPath),
          join(home, 'Desktop', cleanPath),
          join(home, 'Documents', cleanPath),
          resolve(this.targetDirectory, cleanPath)
        ]
        const found = candidates.find((p) => existsSync(p))
        if (found) {
          resolved = found
        }
      }

      if (!existsSync(resolved)) {
        return { success: false, filePath: cleanPath, error: `File not found: ${cleanPath}` }
      }

      // Security check: Block Windows system directories and sensitive credentials
      const normalized = resolved.toLowerCase().replace(/\\/g, '/')
      const isSystemBlocked =
        normalized.includes('/windows/') ||
        normalized.startsWith('c:/windows') ||
        normalized.includes('/program files/') ||
        normalized.includes('/program files (x86)/') ||
        normalized.endsWith('/.env') ||
        normalized.endsWith('/.env.local') ||
        normalized.includes('/id_rsa') ||
        normalized.includes('/.ssh/')

      if (isSystemBlocked) {
        return {
          success: false,
          filePath: resolved,
          error: `Security Restriction: Access to system directory or sensitive credentials file is blocked (${resolved})`
        }
      }

      const st = statSync(resolved)
      if (st.isDirectory()) {
        return {
          success: false,
          filePath: resolved,
          error: `Path is a directory, not a file: ${resolved}. Use search_system_files to inspect directory contents.`
        }
      }

      const ext = resolved.includes('.') ? resolved.slice(resolved.lastIndexOf('.')).toLowerCase() : ''

      if (st.size > 10 * 1024 * 1024) {
        return {
          success: false,
          filePath: resolved,
          size: st.size,
          error: `File is too large (${Math.round(st.size / (1024 * 1024))} MB) to display directly.`
        }
      }

      if (ext === '.pdf') {
        try {
          const dataBuffer = readFileSync(resolved)
          const pdfData = await pdfParse(dataBuffer)
          const rawText = (pdfData?.text || '').trim()
          const numPages = pdfData?.numpages || 1

          if (!rawText) {
            return {
              success: true,
              filePath: resolved,
              size: st.size,
              type: 'pdf',
              content: `[PDF Document: ${resolved} (${numPages} pages). The PDF contains no selectable text (likely scanned images or empty).]`
            }
          }

          let content = rawText
          if (content.length > 12000) {
            content =
              content.slice(0, 12000) +
              `\n\n... [Truncated: showing first 12,000 of ${content.length} characters across ${numPages} pages]`
          }

          return {
            success: true,
            filePath: resolved,
            size: st.size,
            type: 'pdf',
            content
          }
        } catch (pdfErr: any) {
          return {
            success: false,
            filePath: resolved,
            size: st.size,
            type: 'pdf',
            error: `Failed to parse PDF document: ${pdfErr?.message || String(pdfErr)}`
          }
        }
      }

      if (ext === '.xlsx') {
        return {
          success: true,
          filePath: resolved,
          size: st.size,
          type: 'xlsx',
          content: `[Excel Spreadsheet: ${resolved} (${Math.round(st.size / 1024)} KB). Binary Excel spreadsheet located on disk.]`
        }
      }

      const raw = readFileSync(resolved, 'utf-8')

      if (ext === '.csv' || ext === '.tsv') {
        const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0)
        const totalRows = lines.length
        const previewRows = lines.slice(0, 100).join('\n')
        const content =
          totalRows > 100
            ? `${previewRows}\n\n... [Truncated: showing first 100 of ${totalRows} rows]`
            : previewRows
        return {
          success: true,
          filePath: resolved,
          size: st.size,
          type: 'csv',
          content
        }
      }

      if (ext === '.json') {
        let content = raw
        try {
          const parsed = JSON.parse(raw)
          content = JSON.stringify(parsed, null, 2)
        } catch {
          // keep raw
        }
        if (content.length > 5000) {
          content = content.slice(0, 5000) + `\n\n... [Truncated: showing first 5000 of ${content.length} characters]`
        }
        return {
          success: true,
          filePath: resolved,
          size: st.size,
          type: 'json',
          content
        }
      }

      const content =
        raw.length > 5000 ? raw.slice(0, 5000) + `\n\n... [Truncated: showing first 5000 of ${raw.length} characters]` : raw

      return {
        success: true,
        filePath: resolved,
        size: st.size,
        type: ext.replace('.', '') || 'text',
        content
      }
    } catch (err: any) {
      return {
        success: false,
        filePath,
        error: err.message || String(err)
      }
    }
  }

  // ── List Files (ignoring node_modules, .git, etc.) ────────────────────────────
  public async listFiles(subDir?: string): Promise<{ success: boolean; files: WorkspaceFile[]; error?: string }> {
    try {
      const rootDir = this.targetDirectory
      if (!existsSync(rootDir)) {
        return { success: false, files: [], error: `Target workspace does not exist: ${rootDir}` }
      }

      const ignoredNames = new Set([
        'node_modules',
        '.git',
        '.vercel',
        '.next',
        'dist',
        'build',
        'out',
        'release',
        '.turbo',
        '.cache',
        '.vscode',
        '.idea'
      ])

      const files: WorkspaceFile[] = []

      const scanDir = (currentPath: string, depth = 0): void => {
        if (depth > 6) return // prevent excessive recursion
        const entries = readdirSync(currentPath, { withFileTypes: true })
        for (const entry of entries) {
          if (ignoredNames.has(entry.name)) continue
          if (entry.name.startsWith('.') && entry.name !== '.env.example' && entry.name !== '.env') {
            // ignore hidden files except env
            continue
          }

          const fullPath = join(currentPath, entry.name)
          const relPath = relative(rootDir, fullPath).replace(/\\/g, '/')

          try {
            const st = statSync(fullPath)
            const isDir = st.isDirectory()
            files.push({
              name: entry.name,
              relativePath: relPath,
              isDirectory: isDir,
              size: isDir ? 0 : st.size
            })

            if (isDir) {
              scanDir(fullPath, depth + 1)
            }
          } catch {
            // skip unreadable
          }
        }
      }

      scanDir(rootDir, 0)
      return { success: true, files }
    } catch (err: any) {
      return { success: false, files: [], error: err.message || String(err) }
    }
  }

  // ── Read File Safely ────────────────────────────────────────────────────────
  public async readFile(relativePath: string): Promise<{ success: boolean; content?: string; error?: string }> {
    try {
      const target = resolve(this.targetDirectory, relativePath)
      // Path traversal security check
      if (!target.startsWith(this.targetDirectory)) {
        return { success: false, error: 'Access denied: Path is outside workspace directory.' }
      }
      if (!existsSync(target)) {
        return { success: false, error: `File not found: ${relativePath}` }
      }
      const st = statSync(target)
      if (st.isDirectory()) {
        return { success: false, error: `Cannot read directory as file: ${relativePath}` }
      }
      if (st.size > 2 * 1024 * 1024) {
        return { success: false, error: 'File is too large (>2MB) to read in editor view.' }
      }

      const content = readFileSync(target, 'utf-8')
      return { success: true, content }
    } catch (err: any) {
      return { success: false, error: err.message || String(err) }
    }
  }

  // ── Write / Patch File (Permission Gated) ───────────────────────────────────
  public async writeFile(
    relativePath: string,
    content: string,
    confirmed: boolean
  ): Promise<{ success: boolean; error?: string }> {
    if (!confirmed) {
      return {
        success: false,
        error: 'Security Warning: User confirmation is strictly required to modify files on disk.'
      }
    }

    try {
      const target = resolve(this.targetDirectory, relativePath)
      if (!target.startsWith(this.targetDirectory)) {
        return { success: false, error: 'Access denied: Cannot write file outside target workspace.' }
      }

      const parentDir = dirname(target)
      if (!existsSync(parentDir)) {
        mkdirSync(parentDir, { recursive: true })
      }

      writeFileSync(target, content, 'utf-8')
      return { success: true }
    } catch (err: any) {
      return { success: false, error: err.message || String(err) }
    }
  }

  // ── Run Project Command (Permission Gated) ──────────────────────────────────
  public async runCommand(command: string, confirmed: boolean): Promise<CommandResult> {
    if (!confirmed) {
      return {
        success: false,
        error: 'Security Warning: User confirmation is strictly required to run project commands.'
      }
    }

    const trimmed = (command || '').trim()
    if (!trimmed) {
      return { success: false, error: 'Empty command string.' }
    }

    return new Promise((res) => {
      exec(
        trimmed,
        {
          cwd: this.targetDirectory,
          timeout: 60000,
          maxBuffer: 4 * 1024 * 1024,
          windowsHide: true
        },
        (error, stdout, stderr) => {
          if (error) {
            res({
              success: false,
              stdout: stdout ? stdout.toString() : '',
              stderr: stderr ? stderr.toString() : '',
              error: error.message
            })
          } else {
            res({
              success: true,
              stdout: stdout ? stdout.toString() : '',
              stderr: stderr ? stderr.toString() : ''
            })
          }
        }
      )
    })
  }

  // ── Safe Desktop Actions ───────────────────────────────────────────────────
  public async openUrl(urlStr: string, browser?: string): Promise<{ success: boolean; url: string; browser?: string; error?: string }> {
    try {
      let target = (urlStr || '').trim()
      if (!target) {
        target = 'https://www.google.com'
      } else if (!/^https?:\/\//i.test(target)) {
        target = `https://${target}`
      }

      const parsed = new URL(target)
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return { success: false, url: target, error: 'Only http and https protocols are permitted.' }
      }

      const bLower = (browser || '').toLowerCase().trim()
      if (process.platform === 'win32' && bLower) {
        if (bLower.includes('chrome')) {
          exec(`start chrome "${target}"`, (err) => {
            if (err) shell.openExternal(target).catch(() => {})
          })
          return { success: true, url: target, browser: 'chrome' }
        } else if (bLower.includes('edge') || bLower.includes('msedge')) {
          exec(`start msedge "${target}"`, (err) => {
            if (err) shell.openExternal(target).catch(() => {})
          })
          return { success: true, url: target, browser: 'edge' }
        } else if (bLower.includes('firefox')) {
          exec(`start firefox "${target}"`, (err) => {
            if (err) shell.openExternal(target).catch(() => {})
          })
          return { success: true, url: target, browser: 'firefox' }
        } else if (bLower.includes('brave')) {
          exec(`start brave "${target}"`, (err) => {
            if (err) shell.openExternal(target).catch(() => {})
          })
          return { success: true, url: target, browser: 'brave' }
        }
      }

      await shell.openExternal(target)
      return { success: true, url: target, browser }
    } catch (err: any) {
      return { success: false, url: urlStr, error: err.message || String(err) }
    }
  }

  public async launchApp(appNameOrPath: string): Promise<{ success: boolean; app: string; error?: string }> {
    try {
      const normalized = (appNameOrPath || '').trim().toLowerCase()

      if (normalized === 'settings' || normalized === 'windows-settings') {
        exec('start ms-settings:')
        return { success: true, app: 'settings' }
      }

      const allowedWindowsApps: Record<string, string> = {
        notepad: 'notepad.exe',
        calc: 'calc.exe',
        calculator: 'calc.exe',
        explorer: 'explorer.exe',
        'file explorer': 'explorer.exe',
        files: 'explorer.exe',
        folder: 'explorer.exe',
        code: 'code.cmd',
        vscode: 'code.cmd',
        'vs code': 'code.cmd',
        cmd: 'cmd.exe',
        'command prompt': 'cmd.exe',
        powershell: 'powershell.exe',
        terminal: 'wt.exe',
        wt: 'wt.exe',
        'windows terminal': 'wt.exe',
        taskmgr: 'taskmgr.exe',
        'task manager': 'taskmgr.exe',
        taskmanager: 'taskmgr.exe',
        paint: 'mspaint.exe',
        mspaint: 'mspaint.exe',
        chrome: 'chrome.exe',
        'google chrome': 'chrome.exe',
        edge: 'msedge.exe',
        msedge: 'msedge.exe',
        'microsoft edge': 'msedge.exe',
        firefox: 'firefox.exe',
        brave: 'brave.exe'
      }

      if (allowedWindowsApps[normalized]) {
        const bin = allowedWindowsApps[normalized]
        if (process.platform === 'win32') {
          exec(`start ${bin}`, (err) => {
            if (err) {
              spawn(bin, [], { detached: true, stdio: 'ignore' }).unref()
            }
          })
          return { success: true, app: normalized }
        } else {
          spawn(bin, [], { detached: true, stdio: 'ignore' }).unref()
          return { success: true, app: normalized }
        }
      }

      // Check if it's opening the target directory in explorer
      if (appNameOrPath === 'project-folder' || appNameOrPath === 'explorer-workspace') {
        await shell.openPath(this.targetDirectory)
        return { success: true, app: 'workspace-folder' }
      }

      // Check if it's an existing valid path in the project
      const resolved = resolve(this.targetDirectory, appNameOrPath)
      if (existsSync(resolved)) {
        await shell.openPath(resolved)
        return { success: true, app: resolved }
      }

      return {
        success: false,
        app: appNameOrPath,
        error: `App "${appNameOrPath}" is not on the allowed Windows tools whitelist (notepad, calc, explorer, code, powershell, chrome, edge, terminal, taskmgr, paint, settings).`
      }
    } catch (err: any) {
      return { success: false, app: appNameOrPath, error: err.message || String(err) }
    }
  }

  public async executeDesktopIntent(
    intent: DesktopActionIntent
  ): Promise<{ success: boolean; message: string; error?: string }> {
    if (intent.type === 'open_url' || intent.type === 'open_browser') {
      const targetUrl = intent.url || 'https://www.google.com'
      const res = await this.openUrl(targetUrl, intent.browser)
      if (res.success) {
        return {
          success: true,
          message: `Opened ${targetUrl}${intent.browser ? ` on ${intent.browser}` : ''}`
        }
      }
      return {
        success: false,
        message: `Failed to open ${targetUrl}`,
        error: res.error
      }
    } else if (intent.type === 'launch_app') {
      const appName = intent.appName || 'notepad'
      const res = await this.launchApp(appName)
      if (res.success) {
        return {
          success: true,
          message: `Launched ${appName}`
        }
      }
      return {
        success: false,
        message: `Failed to launch ${appName}`,
        error: res.error
      }
    }
    return { success: false, message: 'Unrecognized desktop intent' }
  }

  public readClipboard(): string {
    return clipboard.readText()
  }

  public writeClipboard(text: string): boolean {
    clipboard.writeText(text || '')
    return true
  }

  public async getSystemTelemetry(): Promise<SystemTelemetry> {
    const totalMemBytes = os.totalmem()
    const freeMemBytes = os.freemem()
    const usedMemBytes = totalMemBytes - freeMemBytes
    const ramUsage = Math.round((usedMemBytes / totalMemBytes) * 100)
    const ramTotalGB = `${Math.round(totalMemBytes / (1024 * 1024 * 1024))} GB`

    // CPU measurement using load average or cpus
    const cpus = os.cpus()
    let cpuUsage = 15
    if (cpus && cpus.length > 0) {
      let totalIdle = 0
      let totalTick = 0
      for (const cpu of cpus) {
        for (const type in cpu.times) {
          totalTick += (cpu.times as any)[type]
        }
        totalIdle += cpu.times.idle
      }
      const idlePercent = totalTick > 0 ? (totalIdle / totalTick) * 100 : 85
      cpuUsage = Math.min(100, Math.max(1, Math.round(100 - idlePercent)))
    }

    const health = await aiProviderManager.checkHealth()

    return {
      cpuUsage,
      ramUsage,
      ramTotal: ramTotalGB,
      ollamaStatus: health.ollama,
      omniRouteStatus: health.omniRoute
    }
  }
}

export const desktopTools = new DesktopToolsRegistry()
