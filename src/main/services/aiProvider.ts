import { net, app } from 'electron'
import { existsSync, readFileSync } from 'fs'
import { join } from 'path'
import { desktopTools } from './desktopTools'

export interface HealthStatus {
  ollama: 'online' | 'offline'
  omniRoute: 'online' | 'offline'
}

export interface ChatMessage {
  role: 'user' | 'assistant' | 'system'
  content: string
}

export class AIProviderManager {
  private ollamaBaseUrl = 'http://localhost:11434'
  private omniRouteBaseUrl = 'http://localhost:20128'
  private omniRouteApiKey: string = ''

  constructor() {
    this.initApiKey()
  }

  /**
   * Initialize API key by inspecting .env file in project directory or process.env
   */
  public initApiKey(): void {
    try {
      const candidates = [
        join(process.cwd(), '.env'),
        join(app ? app.getAppPath() : process.cwd(), '.env'),
        'D:\\Tiyan\\.env'
      ]

      for (const envPath of candidates) {
        if (existsSync(envPath)) {
          const content = readFileSync(envPath, 'utf-8')
          const lines = content.split('\n')
          for (const line of lines) {
            const trimmed = line.trim()
            if (trimmed.startsWith('OMNIROUTE_API_KEY=')) {
              let val = trimmed.substring('OMNIROUTE_API_KEY='.length).trim()
              if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
                val = val.substring(1, val.length - 1).trim()
              }
              if (val) {
                this.omniRouteApiKey = val
                process.env.OMNIROUTE_API_KEY = val
                break
              }
            }
          }
          if (this.omniRouteApiKey) break
        }
      }
    } catch (err) {
      console.warn('[AIProviderManager] Could not read .env file:', err)
    }

    if (!this.omniRouteApiKey && process.env.OMNIROUTE_API_KEY) {
      this.omniRouteApiKey = process.env.OMNIROUTE_API_KEY.trim()
    }
  }

  public setApiKey(key: string): void {
    this.omniRouteApiKey = (key || '').trim()
    process.env.OMNIROUTE_API_KEY = this.omniRouteApiKey
  }

  public getApiKey(): string {
    if (!this.omniRouteApiKey && process.env.OMNIROUTE_API_KEY) {
      this.omniRouteApiKey = process.env.OMNIROUTE_API_KEY.trim()
    }
    return this.omniRouteApiKey
  }

  // ── Health Check ────────────────────────────────────────────────────────────
  async checkHealth(): Promise<HealthStatus> {
    let ollama: 'online' | 'offline' = 'offline'
    let omniRoute: 'online' | 'offline' = 'offline'

    try {
      const ollamaRes = await this.fetchWithTimeout(`${this.ollamaBaseUrl}/api/tags`, 3000)
      if (ollamaRes.ok) ollama = 'online'
    } catch {
      ollama = 'offline'
    }

    try {
      const apiKey = this.getApiKey()
      const headers: Record<string, string> = {}
      if (apiKey) {
        headers['Authorization'] = `Bearer ${apiKey}`
      }

      // OmniRoute /v1/models or root check
      const omniRes = await this.fetchWithTimeout(`${this.omniRouteBaseUrl}/v1/models`, 3000, headers)
      if (omniRes.ok || omniRes.status === 200 || omniRes.status === 401) {
        omniRoute = 'online'
      }
    } catch {
      // try root endpoint
      try {
        const rootRes = await this.fetchWithTimeout(`${this.omniRouteBaseUrl}/`, 2000)
        if (rootRes.ok || rootRes.status === 404 || rootRes.status === 200) {
          omniRoute = 'online'
        }
      } catch {
        omniRoute = 'offline'
      }
    }

    return { ollama, omniRoute }
  }

  // ── List Models ─────────────────────────────────────────────────────────────
  async listModels(provider: 'ollama' | 'omniroute'): Promise<string[]> {
    if (provider === 'ollama') {
      try {
        const res = await this.fetchWithTimeout(`${this.ollamaBaseUrl}/api/tags`, 4000)
        if (res.ok) {
          const data = (await res.json()) as any
          if (data && Array.isArray(data.models)) {
            return data.models.map((m: any) => m.name)
          }
        }
      } catch {
        // fallback
      }
      return ['qwen2.5-coder:3b', 'llama3:8b']
    } else {
      try {
        const apiKey = this.getApiKey()
        const headers: Record<string, string> = {}
        if (apiKey) {
          headers['Authorization'] = `Bearer ${apiKey}`
        }
        const res = await this.fetchWithTimeout(`${this.omniRouteBaseUrl}/v1/models`, 4000, headers)
        if (res.ok) {
          const data = (await res.json()) as any
          if (data && Array.isArray(data.data)) {
            return data.data.map((m: any) => m.id)
          }
        }
      } catch {
        // fallback
      }
      return ['tiyan-coding', 'claude-sonnet-4-6', 'multiengine']
    }
  }

  // ── Streaming Chat ──────────────────────────────────────────────────────────
  async chatStream(
    provider: 'ollama' | 'omniroute',
    model: string,
    messages: ChatMessage[],
    onChunk: (chunk: string) => void
  ): Promise<void> {
    if (provider === 'ollama') {
      await this.chatOllama(model, messages, onChunk)
    } else {
      await this.chatOmniRoute(model, messages, onChunk)
    }
  }

  // ── Ollama Chat Stream with keep_alive: "1m" ──────────────────────────────
  private async chatOllama(
    model: string,
    messages: ChatMessage[],
    onChunk: (chunk: string) => void
  ): Promise<void> {
    const url = `${this.ollamaBaseUrl}/api/chat`
    const body = JSON.stringify({
      model: model || 'qwen2.5-coder:3b',
      messages,
      stream: true,
      keep_alive: '1m'
    })

    let response: Response
    try {
      response = await net.fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body
      })
    } catch (networkErr: any) {
      throw new Error(
        `Failed to connect to Ollama at ${this.ollamaBaseUrl}: ${networkErr.message || 'Connection refused. Ensure Ollama is running.'}`
      )
    }

    if (!response.ok || !response.body) {
      let errorBody = ''
      try {
        errorBody = await response.text()
        const parsed = JSON.parse(errorBody)
        if (parsed.error) errorBody = parsed.error
      } catch {
        // keep text
      }
      throw new Error(`Ollama error (HTTP ${response.status}): ${errorBody || response.statusText || 'Unknown error'}`)
    }

    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let totalAccumulated = ''

    while (true) {
      const { done, value } = await reader.read()
      if (done) break

      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop() || ''

      for (const line of lines) {
        if (!line.trim()) continue
        try {
          const json = JSON.parse(line)
          if (json.error) {
            throw new Error(`Ollama stream error: ${json.error}`)
          }
          if (json.message && json.message.content) {
            totalAccumulated += json.message.content
            onChunk(json.message.content)
          }
        } catch (e: any) {
          if (e.message && e.message.startsWith('Ollama stream error:')) throw e
        }
      }
    }

    if (!totalAccumulated.trim()) {
      const fallback = `⚡ [Ollama Diagnostic: Model "${model}" completed with HTTP ${response.status}, but returned no text delta.]`
      onChunk(fallback)
    }
  }

  // ── OmniRoute Chat Stream (/v1/chat/completions Multi-Format & Tools Parser) ──
  private async chatOmniRoute(
    model: string,
    messages: ChatMessage[],
    onChunk: (chunk: string) => void
  ): Promise<void> {
    const url = `${this.omniRouteBaseUrl}/v1/chat/completions`
    const apiKey = this.getApiKey()

    const headers: Record<string, string> = {
      'Content-Type': 'application/json'
    }

    if (apiKey) {
      headers['Authorization'] = `Bearer ${apiKey}`
    }

    // Provide workspace tools definitions so tiyan-coding can invoke desktop tools
    const tools = [
      {
        type: 'function',
        function: {
          name: 'list_files',
          description: 'List project files in the active workspace project (e.g. AshuAITosh React/Vite source)',
          parameters: {
            type: 'object',
            properties: {
              subDir: { type: 'string', description: 'Optional subdirectory to inspect' }
            }
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'read_file',
          description: 'Read the contents of a specific file in the active workspace project',
          parameters: {
            type: 'object',
            properties: {
              relativePath: { type: 'string', description: 'Relative path of the file to read, e.g. App.tsx' }
            },
            required: ['relativePath']
          }
        }
      }
    ]

    const payload = {
      model: model || 'tiyan-coding',
      messages: messages.map((m) => ({
        role: m.role,
        content: m.content
      })),
      tools,
      stream: true
    }

    let response: Response
    try {
      response = await net.fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload)
      })
    } catch (networkErr: any) {
      throw new Error(
        `Failed to connect to OmniRoute at ${this.omniRouteBaseUrl}: ${networkErr.message || 'Connection refused. Ensure OmniRoute is running on port 20128.'}`
      )
    }

    if (!response.ok || !response.body) {
      let errorBody = ''
      try {
        errorBody = await response.text()
        const parsed = JSON.parse(errorBody)
        if (parsed.error) {
          errorBody = typeof parsed.error === 'string' ? parsed.error : parsed.error.message || JSON.stringify(parsed.error)
        } else if (parsed.message) {
          errorBody = parsed.message
        }
      } catch {
        // use raw text
      }

      if (response.status === 401) {
        throw new Error(
          `OmniRoute error (HTTP 401 Unauthorized): Invalid or missing API key. Please check your OmniRoute API key in Settings. (${errorBody || 'Unauthorized'})`
        )
      }

      throw new Error(`OmniRoute error (HTTP ${response.status}): ${errorBody || response.statusText || 'Request failed'}`)
    }

    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let totalTextAccumulated = ''
    let finishReason: string | null = null
    const toolCallAccumulator: Array<{ id: string; name: string; args: string }> = []

    while (true) {
      const { done, value } = await reader.read()
      if (done) break

      const chunkText = decoder.decode(value, { stream: true })
      buffer += chunkText
      const lines = buffer.split('\n')
      buffer = lines.pop() || '' // keep last incomplete line

      for (const line of lines) {
        const trimmed = line.trim()
        if (!trimmed) continue

        // Check if line is SSE data line
        let dataStr = ''
        if (trimmed.startsWith('data:')) {
          dataStr = trimmed.replace(/^data:\s*/, '').trim()
        } else if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
          // Non-SSE single JSON line
          dataStr = trimmed
        } else {
          continue
        }

        if (dataStr === '[DONE]') continue

        try {
          const json = JSON.parse(dataStr)

          if (json.error) {
            const errStr = typeof json.error === 'string' ? json.error : json.error.message || JSON.stringify(json.error)
            throw new Error(`OmniRoute stream error: ${errStr}`)
          }

          // 1. Extract text from various provider schemas:
          // - OpenAI SSE: choices[0].delta.content
          // - Anthropic/Claude SSE: choices[0].delta.text or delta.text
          // - Non-streaming OpenAI: choices[0].message.content
          // - Anthropic non-streaming: content[0].text
          // - Generic text: choices[0].text
          let textDelta: string | null = null
          if (typeof json.choices?.[0]?.delta?.content === 'string') {
            textDelta = json.choices[0].delta.content
          } else if (typeof json.choices?.[0]?.delta?.text === 'string') {
            textDelta = json.choices[0].delta.text
          } else if (typeof json.choices?.[0]?.message?.content === 'string') {
            textDelta = json.choices[0].message.content
          } else if (typeof json.choices?.[0]?.text === 'string') {
            textDelta = json.choices[0].text
          } else if (typeof json.delta?.text === 'string') {
            textDelta = json.delta.text
          } else if (Array.isArray(json.content) && typeof json.content[0]?.text === 'string') {
            textDelta = json.content[0].text
          }

          if (textDelta) {
            totalTextAccumulated += textDelta
            onChunk(textDelta)
          }

          // 2. Track finish reason
          if (json.choices?.[0]?.finish_reason) {
            finishReason = json.choices[0].finish_reason
          } else if (json.finish_reason) {
            finishReason = json.finish_reason
          }

          // 3. Accumulate tool_calls from choices[0].delta.tool_calls or choices[0].message.tool_calls
          const toolCalls = json.choices?.[0]?.delta?.tool_calls || json.choices?.[0]?.message?.tool_calls
          if (Array.isArray(toolCalls)) {
            for (const tc of toolCalls) {
              const idx = tc.index ?? 0
              if (!toolCallAccumulator[idx]) {
                toolCallAccumulator[idx] = {
                  id: tc.id || `call_${idx}`,
                  name: tc.function?.name || '',
                  args: tc.function?.arguments || ''
                }
              } else {
                if (tc.id) toolCallAccumulator[idx].id = tc.id
                if (tc.function?.name) toolCallAccumulator[idx].name += tc.function.name
                if (tc.function?.arguments) toolCallAccumulator[idx].args += tc.function.arguments
              }
            }
          }
        } catch (e: any) {
          if (e.message && e.message.startsWith('OmniRoute stream error:')) throw e
        }
      }
    }

    // Process leftover buffer as full non-streaming JSON if nothing was accumulated
    if (buffer.trim() && !totalTextAccumulated) {
      try {
        const cleanBuf = buffer.trim().replace(/^data:\s*/, '')
        if (cleanBuf !== '[DONE]') {
          const json = JSON.parse(cleanBuf)
          const content =
            json.choices?.[0]?.message?.content ||
            json.choices?.[0]?.delta?.content ||
            json.choices?.[0]?.delta?.text ||
            json.content?.[0]?.text
          if (typeof content === 'string' && content) {
            totalTextAccumulated += content
            onChunk(content)
          }
          const tc = json.choices?.[0]?.message?.tool_calls || json.choices?.[0]?.delta?.tool_calls
          if (Array.isArray(tc)) {
            for (const item of tc) {
              toolCallAccumulator.push({
                id: item.id || 'call_0',
                name: item.function?.name || '',
                args: item.function?.arguments || ''
              })
            }
          }
        }
      } catch {
        // ignore JSON parse error on trailing buffer
      }
    }

    // ── Execute Tool Calls (Desktop Tools & Workspace Inspection) ───────────────
    if (toolCallAccumulator.length > 0) {
      for (const tc of toolCallAccumulator) {
        if (!tc || !tc.name) continue
        const toolName = tc.name.toLowerCase()

        if (toolName.includes('list_files') || toolName.includes('listfiles')) {
          onChunk('\n\n🛠️ *Invoking tool:* `list_files`...\n')
          const res = await desktopTools.listFiles()
          const targetDir = desktopTools.getTargetDirectory()
          let out = `\n📁 **Workspace Files (${res.files.length} items)** in \`${targetDir}\`:\n\n`
          if (res.success && res.files && res.files.length > 0) {
            const topFiles = res.files.slice(0, 35)
            for (const f of topFiles) {
              out += `- ${f.isDirectory ? '📁' : '📄'} \`${f.relativePath}\`${f.size > 0 ? ` (${Math.round(f.size / 1024)} KB)` : ''}\n`
            }
            if (res.files.length > 35) {
              out += `\n_... and ${res.files.length - 35} more files (see full list in the Workspace & Tools panel)_\n`
            }
          } else {
            out += `No files found or error: ${res.error || 'Empty workspace'}\n`
          }
          totalTextAccumulated += out
          onChunk(out)
        } else if (toolName.includes('read_file') || toolName.includes('readfile')) {
          let argsObj: any = {}
          try {
            argsObj = JSON.parse(tc.args)
          } catch {
            argsObj = { relativePath: tc.args }
          }
          const relPath = argsObj.relativePath || argsObj.path || 'App.tsx'
          onChunk(`\n\n🛠️ *Invoking tool:* \`read_file\` (\`${relPath}\`)...\n`)
          const res = await desktopTools.readFile(relPath)
          let out = `\n📄 **File Contents:** \`${relPath}\`\n\n`
          if (res.success && typeof res.content === 'string') {
            out += `\`\`\`tsx\n${res.content.slice(0, 2500)}\n\`\`\`\n`
            if (res.content.length > 2500) {
              out += `\n_(Preview truncated at 2,500 chars. Total: ${res.content.length} chars. Inspect full file in Workspace & Tools panel)_\n`
            }
          } else {
            out += `Could not read file: ${res.error || 'File not found'}\n`
          }
          totalTextAccumulated += out
          onChunk(out)
        } else if (toolName.includes('run_command') || toolName.includes('runcommand')) {
          let argsObj: any = {}
          try {
            argsObj = JSON.parse(tc.args)
          } catch {
            argsObj = { command: tc.args }
          }
          const cmd = argsObj.command || tc.args || 'npm run build'
          const out = `\n\n⚙️ **Tool Action Requested: \`run_command\`**\nCommand: \`${cmd}\`\n\n_Security Notice: Shell execution modifies environment state. Please confirm and run this command via the **Workspace & Tools** panel on the right._\n`
          totalTextAccumulated += out
          onChunk(out)
        } else {
          const out = `\n\n🛠️ **Tool Invocation: \`${tc.name}\`**\n\`\`\`json\n${tc.args}\n\`\`\`\n`
          totalTextAccumulated += out
          onChunk(out)
        }
      }
    }

    // ── Fallback Guarantee: Assistant Bubble Is NEVER Empty ──────────────────
    if (!totalTextAccumulated.trim()) {
      const diag = `⚡ [OmniRoute Status: Model "${model}" responded with HTTP ${response.status} (finish_reason: ${finishReason || 'stop'}). No text delta was returned in the stream. Response headers: ${response.headers.get('content-type') || 'none'}]`
      totalTextAccumulated = diag
      onChunk(diag)
    }
  }

  // ── Helper: fetch with timeout ──────────────────────────────────────────────
  private async fetchWithTimeout(url: string, timeoutMs: number, extraHeaders?: Record<string, string>): Promise<Response> {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), timeoutMs)
    try {
      const res = await net.fetch(url, {
        signal: controller.signal,
        headers: extraHeaders ? extraHeaders : undefined
      })
      clearTimeout(timeout)
      return res
    } catch (err) {
      clearTimeout(timeout)
      throw err
    }
  }
}

export const aiProviderManager = new AIProviderManager()
