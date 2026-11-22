import { shell, clipboard, dialog, BrowserWindow } from 'electron'
import { existsSync, statSync, readdirSync, readFileSync, writeFileSync, mkdirSync } from 'fs'
import { join, resolve, relative, dirname } from 'path'
import { exec, spawn } from 'child_process'
import os from 'os'
import {
  WorkspaceFile,
  CommandResult,
  SystemTelemetry
} from '../../shared/types/dashboard'
import { aiProviderManager } from './aiProvider'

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
   * Check if a user's prompt explicitly asks about files, folders, code, or the workspace.
   * Returns false for general greetings, general queries, or desktop actions so list_files is never run unprompted.
   */
  public isWorkspaceRelevantPrompt(prompt: string): boolean {
    if (!prompt || typeof prompt !== 'string') return false
    const lower = prompt.toLowerCase().trim()
    if (!lower) return false

    // Explicit file / folder / code / workspace keywords
    const directKeywords = [
      'workspace',
      'list_files',
      'read_file',
      'listfiles',
      'readfile',
      'folder',
      'folders',
      'directory',
      'directories',
      'file',
      'files',
      'code',
      'codebase',
      'coding',
      'source code',
      'repository',
      'repo',
      'project files',
      'project structure',
      'file tree',
      'directory tree',
      'package.json',
      'tsconfig'
    ]

    // File extensions (e.g. .ts, .tsx, .js, .jsx, .json, .html, .css, .md, .py, .env)
    const fileExtensionPattern = /\b\w+\.(tsx?|jsx?|json|html?|css|md|py|env|toml|yml|yaml)\b/i

    const hasKeyword = directKeywords.some((kw) => {
      const re = new RegExp(`\\b${kw}\\b`, 'i')
      return re.test(lower)
    })

    return hasKeyword || fileExtensionPattern.test(lower)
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
  public async openUrl(urlStr: string): Promise<{ success: boolean; error?: string }> {
    try {
      const parsed = new URL(urlStr)
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return { success: false, error: 'Only http and https protocols are permitted.' }
      }
      await shell.openExternal(urlStr)
      return { success: true }
    } catch (err: any) {
      return { success: false, error: err.message || String(err) }
    }
  }

  public async launchApp(appNameOrPath: string): Promise<{ success: boolean; error?: string }> {
    try {
      const allowedWindowsApps: Record<string, string> = {
        notepad: 'notepad.exe',
        calc: 'calc.exe',
        calculator: 'calc.exe',
        explorer: 'explorer.exe',
        code: 'code.cmd',
        cmd: 'cmd.exe',
        powershell: 'powershell.exe'
      }

      const normalized = appNameOrPath.trim().toLowerCase()
      if (allowedWindowsApps[normalized]) {
        spawn(allowedWindowsApps[normalized], [], {
          detached: true,
          stdio: 'ignore'
        }).unref()
        return { success: true }
      }

      // Check if it's opening the target directory in explorer
      if (appNameOrPath === 'project-folder' || appNameOrPath === 'explorer-workspace') {
        await shell.openPath(this.targetDirectory)
        return { success: true }
      }

      // Check if it's an existing valid path in the project
      const resolved = resolve(this.targetDirectory, appNameOrPath)
      if (existsSync(resolved)) {
        await shell.openPath(resolved)
        return { success: true }
      }

      return {
        success: false,
        error: `App "${appNameOrPath}" is not on the allowed Windows tools whitelist (notepad, calc, explorer, code, powershell).`
      }
    } catch (err: any) {
      return { success: false, error: err.message || String(err) }
    }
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
