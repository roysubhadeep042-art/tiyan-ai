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
  private cloudApiKeys: Record<string, string> = {}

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
    if (this.omniRouteApiKey) return this.omniRouteApiKey
    if (process.env.OMNIROUTE_API_KEY) return process.env.OMNIROUTE_API_KEY.trim()
    return ''
  }

  public setCloudApiKey(provider: string, key: string): void {
    const trimmed = (key || '').trim()
    this.cloudApiKeys[provider.toLowerCase()] = trimmed
    if (provider.toLowerCase() === 'omniroute') {
      this.setApiKey(trimmed)
    } else if (provider.toLowerCase() === 'anthropic') {
      process.env.ANTHROPIC_API_KEY = trimmed
    } else if (provider.toLowerCase() === 'openai') {
      process.env.OPENAI_API_KEY = trimmed
    } else if (provider.toLowerCase() === 'gemini') {
      process.env.GEMINI_API_KEY = trimmed
    }
  }

  public getCloudApiKey(provider: string): string {
    const prov = provider.toLowerCase()
    if (this.cloudApiKeys[prov]) return this.cloudApiKeys[prov]
    if (prov === 'omniroute') return this.getApiKey()
    if (prov === 'anthropic' && process.env.ANTHROPIC_API_KEY) return process.env.ANTHROPIC_API_KEY
    if (prov === 'openai' && process.env.OPENAI_API_KEY) return process.env.OPENAI_API_KEY
    if (prov === 'gemini' && process.env.GEMINI_API_KEY) return process.env.GEMINI_API_KEY
    return ''
  }

  // ── Helper: Sanitizer for leaked XML tool tags & deduping executed tools ──
  public sanitizeAssistantText(text: string): string {
    if (!text || typeof text !== 'string') return ''
    return text
      .replace(/<tool_call>[\s\S]*?<\/tool_call>/gi, '')
      .replace(/<function=\w+>[\s\S]*?(<\/function>|$)/gi, '')
      .replace(/<\/?[a-zA-Z_][a-zA-Z0-9_\-]*(\s+[^>]*)?>/g, (match, tag) => {
        // preserve standard formatting markdown tags if needed, or strip leaked XML tags
        const lower = match.toLowerCase()
        if (lower.startsWith('<b') || lower.startsWith('</b') || lower.startsWith('<i') || lower.startsWith('</i') || lower.startsWith('<p') || lower.startsWith('</p') || lower.startsWith('<br') || lower.startsWith('<strong') || lower.startsWith('</strong') || lower.startsWith('<em') || lower.startsWith('</em')) {
          return match
        }
        if (lower.includes('tool_call') || lower.includes('function') || lower.includes('invocation')) {
          return ''
        }
        return match
      })
      .trim()
  }

  // ── Real-Time Web Query Detector ────────────────────────────────────────────
  public isRealtimeWebQuery(prompt: string): boolean {
    if (!prompt || typeof prompt !== 'string') return false
    const lower = prompt.toLowerCase().trim()
    if (!lower) return false

    const realtimeKeywords = [
      'yesterday',
      'today',
      'latest',
      'current',
      'news',
      'stock',
      'market',
      'nifty',
      'sensex',
      'price',
      'weather',
      'score',
      'live',
      '2025',
      '2026'
    ]

    return realtimeKeywords.some((kw) => {
      const re = new RegExp(`\\b${kw}\\b`, 'i')
      return re.test(lower)
    })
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
      const defaultCombos = ['tiyan-fast', 'tiyan-coding', 'tiyan-reasoning', 'multiengine']
      try {
        const apiKey = this.getApiKey()
        const headers: Record<string, string> = {}
        if (apiKey) {
          headers['Authorization'] = `Bearer ${apiKey}`
        }
        const res = await this.fetchWithTimeout(`${this.omniRouteBaseUrl}/v1/models`, 4000, headers)
        if (res.ok) {
          const data = (await res.json()) as any
          let fetched: string[] = []
          if (data && Array.isArray(data.data)) {
            fetched = data.data.map((m: any) => m.id)
          } else if (Array.isArray(data)) {
            fetched = data.map((m: any) => (typeof m === 'string' ? m : m.id))
          }
          const combined = Array.from(new Set([...fetched, ...defaultCombos]))
          return combined.length > 0 ? combined : defaultCombos
        }
      } catch {
        // fallback
      }
      return defaultCombos
    }
  }

  // ── Streaming Chat ──────────────────────────────────────────────────────────
  async chatStream(
    provider: 'ollama' | 'omniroute',
    model: string,
    messages: ChatMessage[],
    onChunk: (chunk: string) => void
  ): Promise<string> {
    if (provider === 'ollama') {
      return await this.chatOllama(model, messages, onChunk)
    } else {
      return await this.chatOmniRoute(model, messages, onChunk)
    }
  }

  // ── Ollama Chat Stream with keep_alive: "1m" ──────────────────────────────
  private async chatOllama(
    model: string,
    messages: ChatMessage[],
    onChunk: (chunk: string) => void
  ): Promise<string> {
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

    const lastUserMsg = [...messages].reverse().find((m) => m.role === 'user')?.content || ''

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

    if (desktopTools.isDesktopActionPrompt(lastUserMsg)) {
      const intent = desktopTools.detectDesktopIntent(lastUserMsg)
      if (intent) {
        const execRes = await desktopTools.executeDesktopIntent(intent)
        if (execRes.success) {
          const actionNotice = `\n\n⚡ *[Desktop Action Executed: ${execRes.message}]*`
          totalAccumulated += actionNotice
          onChunk(actionNotice)
        }
      }
    }

    if (!totalAccumulated.trim()) {
      const fallback = `⚡ [Ollama Diagnostic: Model "${model}" completed with HTTP ${response.status}, but returned no text delta.]`
      totalAccumulated = fallback
      onChunk(fallback)
    }

    return totalAccumulated
  }

  // ── OmniRoute Chat Stream (/v1/chat/completions Multi-Format & Tools Parser) ──
  private async chatOmniRoute(
    model: string,
    messages: ChatMessage[],
    onChunk: (chunk: string) => void
  ): Promise<string> {
    const url = `${this.omniRouteBaseUrl}/v1/chat/completions`
    const apiKey = this.getApiKey()

    const headers: Record<string, string> = {
      'Content-Type': 'application/json'
    }

    if (apiKey) {
      headers['Authorization'] = `Bearer ${apiKey}`
    }

    // Check if the user's prompt explicitly asks about system files, web search, the workspace, or desktop actions
    const lastUserMsg = [...messages].reverse().find((m) => m.role === 'user')?.content || ''
    const isSystemFile = desktopTools.isSystemFilePrompt(lastUserMsg)
    const isWebSearch = desktopTools.isWebSearchPrompt(lastUserMsg) || this.isRealtimeWebQuery(lastUserMsg)
    const isWorkspace = desktopTools.isWorkspacePrompt(lastUserMsg)
    const isDesktopAction = desktopTools.isDesktopActionPrompt(lastUserMsg)
    const hasAnyToolNeed = isSystemFile || isWebSearch || isWorkspace || isDesktopAction

    // Mandatory Real-Time Web Search injection if matched
    let realtimeSearchResults = ''
    let searchHasResults = false
    if (this.isRealtimeWebQuery(lastUserMsg)) {
      try {
        const todayDate = new Date().toLocaleDateString('en-CA')
        const yesterdayDateObj = new Date()
        yesterdayDateObj.setDate(yesterdayDateObj.getDate() - 1)
        const yesterdayDate = yesterdayDateObj.toLocaleDateString('en-CA')

        onChunk(`\n\n🌐 *Running real-time web search for:* \`${lastUserMsg}\` (Today: ${todayDate}, Yesterday: ${yesterdayDate})...\n`)
        const sRes = await net.fetch(`${this.omniRouteBaseUrl}/v1/search`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {})
          },
          body: JSON.stringify({ query: lastUserMsg, today: todayDate, yesterday: yesterdayDate })
        })
        if (sRes.ok) {
          const searchData = await sRes.json()
          const items = searchData?.results || searchData?.items || searchData?.data || (Array.isArray(searchData) ? searchData : [])
          if (items.length > 0 || (typeof searchData === 'object' && Object.keys(searchData).length > 0)) {
            searchHasResults = true
            realtimeSearchResults = `\n\nLive Web Search Results (Today: ${todayDate}, Yesterday: ${yesterdayDate}):\n${JSON.stringify(searchData, null, 2)}`
          }
        }
      } catch (err) {
        console.warn('[AIProviderManager] Real-time web search pre-fetch error:', err)
      }

      if (!searchHasResults) {
        const todayDate = new Date().toLocaleDateString('en-CA')
        realtimeSearchResults = `\n\n[System Guard - Live web search returned 0 verified results for date ${todayDate}. Inform the user that live data could not be retrieved right now and DO NOT guess or invent numbers, market trends, or summaries.]`
      }
    }

    const tools: any[] = []

    if (isDesktopAction) {
      tools.push(
        {
          type: 'function',
          function: {
            name: 'open_url',
            description:
              'Open a website, web page, or URL in the default browser or a specific browser (Chrome, Edge, Firefox, Brave) on Windows.',
            parameters: {
              type: 'object',
              properties: {
                url: {
                  type: 'string',
                  description: "The website URL or domain to open, e.g. 'https://youtube.com', 'google.com', 'github.com'"
                },
                browser: {
                  type: 'string',
                  description: "Optional browser name to use: 'chrome', 'edge', 'firefox', 'brave'"
                }
              },
              required: ['url']
            }
          }
        },
        {
          type: 'function',
          function: {
            name: 'open_browser',
            description:
              'Open the web browser on Windows, optionally navigating to a specific URL or using a specific browser (Chrome, Edge, Firefox, Brave).',
            parameters: {
              type: 'object',
              properties: {
                url: {
                  type: 'string',
                  description: "Optional URL to open (defaults to 'https://www.google.com')"
                },
                browser: {
                  type: 'string',
                  description: "Optional browser name: 'chrome', 'edge', 'firefox', 'brave'"
                }
              }
            }
          }
        },
        {
          type: 'function',
          function: {
            name: 'launch_app',
            description:
              'Launch a Windows application on the desktop, such as Notepad, Calculator, VS Code, File Explorer, Terminal, Task Manager, Paint, or Settings.',
            parameters: {
              type: 'object',
              properties: {
                appName: {
                  type: 'string',
                  description:
                    "Name of the application to launch (e.g. 'notepad', 'calc', 'code', 'explorer', 'terminal', 'taskmgr', 'paint', 'settings', 'chrome', 'edge')"
                }
              },
              required: ['appName']
            }
          }
        }
      )
    }

    if (isSystemFile) {
      tools.push(
        {
          type: 'function',
          function: {
            name: 'search_system_files',
            description:
              'Search for user files across Downloads, Desktop, Documents, or explicit paths on C:\\ or D:\\ drives. Supports matching .csv, .xlsx, .json, .txt, .md, .pdf files.',
            parameters: {
              type: 'object',
              properties: {
                query: {
                  type: 'string',
                  description: "Filename, keyword, or extension to search for (e.g. 'sales', 'report.csv', 'notes')"
                },
                folder: {
                  type: 'string',
                  description:
                    "Target folder name ('downloads', 'desktop', 'documents') or explicit drive path like 'D:\\' or 'C:\\MyFolder'"
                }
              },
              required: ['query']
            }
          }
        },
        {
          type: 'function',
          function: {
            name: 'read_system_file',
            description:
              'Safely read and extract full text from user files in Downloads, Desktop, Documents, or explicit drive paths (extracts full text from PDF documents, CSV rows, JSON data, and text/markdown files). Always call this tool after finding a file path when the user wants to know what is inside a file, examine its data, or summarize its contents. Blocks Windows system directories and credentials.',
            parameters: {
              type: 'object',
              properties: {
                filePath: {
                  type: 'string',
                  description: "Full path or relative filename to read (e.g. 'C:\\Users\\User\\Downloads\\data.pdf' or 'notes.txt')"
                }
              },
              required: ['filePath']
            }
          }
        }
      )
    }

    if (isWebSearch) {
      tools.push({
        type: 'function',
        function: {
          name: 'web_search',
          description:
            'Search the live web using OmniRoute for current events, latest news, real-time sports/cricket scores, live weather, or up-to-date facts.',
          parameters: {
            type: 'object',
            properties: {
              query: {
                type: 'string',
                description: "Search query keywords, e.g. 'latest cricket match score', 'current world news'"
              }
            },
            required: ['query']
          }
        }
      })
    }

    if (isWorkspace) {
      tools.push(
        {
          type: 'function',
          function: {
            name: 'list_files',
            description: 'List project files in the active workspace project folder',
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
      )
    }

    /**
     * Comprehensive multi-provider text extraction helper
     * Handles OpenAI SSE, Google Gemini native candidates, Anthropic text/content, and reasoning deltas
     */
    const extractTextFromChunk = (json: any): string | null => {
      if (!json || typeof json !== 'object') return null

      // 1. OpenAI / standard SSE choices[0].delta or choices[0].message
      const choice = Array.isArray(json.choices) && json.choices.length > 0 ? json.choices[0] : null
      if (choice) {
        if (typeof choice.delta?.content === 'string') return choice.delta.content
        if (Array.isArray(choice.delta?.content)) {
          const parts = choice.delta.content
            .map((p: any) => (typeof p === 'string' ? p : p?.text || ''))
            .join('')
          if (parts) return parts
        }
        if (typeof choice.delta?.reasoning_content === 'string') return choice.delta.reasoning_content
        if (typeof choice.delta?.text === 'string') return choice.delta.text
        if (typeof choice.message?.content === 'string') return choice.message.content
        if (Array.isArray(choice.message?.content)) {
          const parts = choice.message.content
            .map((p: any) => (typeof p === 'string' ? p : p?.text || ''))
            .join('')
          if (parts) return parts
        }
        if (typeof choice.message?.reasoning_content === 'string') return choice.message.reasoning_content
        if (typeof choice.text === 'string') return choice.text
      }

      // 2. Google Gemini native SSE candidates[0].content.parts or candidates[0].delta.parts
      const candidate = Array.isArray(json.candidates) && json.candidates.length > 0 ? json.candidates[0] : null
      if (candidate) {
        if (Array.isArray(candidate.content?.parts)) {
          const parts = candidate.content.parts
            .map((p: any) => (typeof p === 'string' ? p : p?.text || ''))
            .join('')
          if (parts) return parts
        }
        if (Array.isArray(candidate.delta?.parts)) {
          const parts = candidate.delta.parts
            .map((p: any) => (typeof p === 'string' ? p : p?.text || ''))
            .join('')
          if (parts) return parts
        }
        if (typeof candidate.text === 'string') return candidate.text
      }

      // 3. Anthropic / direct delta or content
      if (typeof json.delta?.text === 'string') return json.delta.text
      if (typeof json.delta?.content === 'string') return json.delta.content
      if (Array.isArray(json.content)) {
        const parts = json.content
          .map((c: any) => (typeof c === 'string' ? c : c?.text || ''))
          .join('')
        if (parts) return parts
      }
      if (typeof json.text === 'string') return json.text

      return null
    }

    const conversationMessages: any[] = messages.map((m) => {
      if (m.role === 'user' && realtimeSearchResults && m.content === lastUserMsg) {
        return {
          role: m.role,
          content: m.content + realtimeSearchResults
        }
      }
      return {
        role: m.role,
        content: m.content
      }
    })

    const MAX_TOOL_STEPS = 5
    let totalTextAccumulated = ''
    let lastStatusCode = 200
    let lastFinishReason: string | null = null
    const executedDesktopActions: string[] = []
    const executedTools = new Set<string>()
    let desktopActionExecutedThisTurn = false

    for (let step = 0; step < MAX_TOOL_STEPS; step++) {
      const payload: Record<string, any> = {
        model: model || 'tiyan-fast',
        messages: conversationMessages,
        stream: true
      }

      if (tools.length > 0) {
        payload.tools = tools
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

      lastStatusCode = response.status

      if (!response.ok || !response.body) {
        let errorBody = ''
        try {
          errorBody = await response.text()
          const parsed = JSON.parse(errorBody)
          if (parsed.error) {
            errorBody =
              typeof parsed.error === 'string' ? parsed.error : parsed.error.message || JSON.stringify(parsed.error)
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
      let stepTextAccumulated = ''
      const stepToolCalls: Array<{ id: string; name: string; args: string }> = []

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

          let dataStr = ''
          if (trimmed.startsWith('data:')) {
            dataStr = trimmed.replace(/^data:\s*/, '').trim()
          } else if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
            dataStr = trimmed
          } else {
            continue
          }

          if (dataStr === '[DONE]') continue

          try {
            const json = JSON.parse(dataStr)

            if (json.error) {
              const errStr =
                typeof json.error === 'string' ? json.error : json.error.message || JSON.stringify(json.error)
              throw new Error(`OmniRoute stream error: ${errStr}`)
            }

            // 1. Extract text from various provider schemas
            const rawTextDelta = extractTextFromChunk(json)
            if (rawTextDelta) {
              const textDelta = this.sanitizeAssistantText(rawTextDelta)
              if (textDelta) {
                stepTextAccumulated += textDelta
                totalTextAccumulated += textDelta
                onChunk(textDelta)
              }
            }

            // 2. Track finish reason
            if (json.choices?.[0]?.finish_reason) {
              lastFinishReason = json.choices[0].finish_reason
            } else if (json.finish_reason) {
              lastFinishReason = json.finish_reason
            }

            // 3. Accumulate tool_calls from choices[0].delta.tool_calls or choices[0].message.tool_calls
            const toolCalls =
              json.choices?.[0]?.delta?.tool_calls ||
              json.choices?.[0]?.message?.tool_calls ||
              json.tool_calls
            if (Array.isArray(toolCalls)) {
              for (const tc of toolCalls) {
                const idx = tc.index ?? 0
                if (!stepToolCalls[idx]) {
                  stepToolCalls[idx] = {
                    id: tc.id || `call_${step}_${idx}`,
                    name: tc.function?.name || '',
                    args: tc.function?.arguments || ''
                  }
                } else {
                  if (tc.id) stepToolCalls[idx].id = tc.id
                  if (tc.function?.name) stepToolCalls[idx].name += tc.function.name
                  if (tc.function?.arguments) stepToolCalls[idx].args += tc.function.arguments
                }
              }
            }

            // Also check Gemini candidate functionCall format
            const candidate =
              Array.isArray(json.candidates) && json.candidates.length > 0 ? json.candidates[0] : null
            if (candidate && Array.isArray(candidate.content?.parts)) {
              for (const part of candidate.content.parts) {
                if (part.functionCall) {
                  stepToolCalls.push({
                    id: `gemini_call_${step}_${stepToolCalls.length}`,
                    name: part.functionCall.name || '',
                    args:
                      typeof part.functionCall.args === 'object'
                        ? JSON.stringify(part.functionCall.args)
                        : String(part.functionCall.args || '')
                  })
                }
              }
            }
          } catch (e: any) {
            if (e.message && e.message.startsWith('OmniRoute stream error:')) throw e
          }
        }
      }

      // Process leftover buffer as full non-streaming JSON if nothing was accumulated
      if (buffer.trim()) {
        try {
          const cleanBuf = buffer.trim().replace(/^data:\s*/, '')
          if (cleanBuf !== '[DONE]') {
            const json = JSON.parse(cleanBuf)
            const content = extractTextFromChunk(json)
            if (content && !stepTextAccumulated) {
              stepTextAccumulated += content
              totalTextAccumulated += content
              onChunk(content)
            }
            const tc =
              json.choices?.[0]?.message?.tool_calls ||
              json.choices?.[0]?.delta?.tool_calls ||
              json.tool_calls
            if (Array.isArray(tc)) {
              for (const item of tc) {
                stepToolCalls.push({
                  id: item.id || `call_${step}_${stepToolCalls.length}`,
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

      // Filter valid tool calls
      const validToolCalls = stepToolCalls.filter((tc) => tc && tc.name)

      // If no valid tool calls were returned in that step, break out of loop
      if (validToolCalls.length === 0) {
        break
      }

      // Otherwise, append the assistant message to conversationMessages
      conversationMessages.push({
        role: 'assistant',
        content: stepTextAccumulated || null,
        tool_calls: validToolCalls.map((tc, idx) => ({
          id: tc.id || `call_${step}_${idx}`,
          type: 'function',
          function: {
            name: tc.name,
            arguments: tc.args || '{}'
          }
        }))
      })

      // Execute each tool and append tool result to conversationMessages
      for (const tc of validToolCalls) {
        const toolName = tc.name.toLowerCase()
        const toolKey = `${toolName}:${tc.args || ''}`
        if (executedTools.has(toolKey)) {
          // Skip duplicate tool execution in the same turn
          continue
        }
        executedTools.add(toolKey)

        let result: any = {}

        if (toolName.includes('search_system_files') || toolName.includes('searchsystemfiles')) {
          let argsObj: any = {}
          try {
            argsObj = JSON.parse(tc.args)
          } catch {
            argsObj = { query: tc.args }
          }
          const query = argsObj.query || ''
          const folder = argsObj.folder || 'downloads'
          onChunk(`\n\n🔍 *Searching system files for:* \`${query}\` in \`${folder}\`...\n`)
          result = await desktopTools.searchSystemFiles(query, folder)
        } else if (toolName.includes('read_system_file') || toolName.includes('readsystemfile')) {
          let argsObj: any = {}
          try {
            argsObj = JSON.parse(tc.args)
          } catch {
            argsObj = { filePath: tc.args }
          }
          const filePath = argsObj.filePath || argsObj.path || ''
          onChunk(`\n\n📄 *Reading system file:* \`${filePath}\`...\n`)
          result = await desktopTools.readSystemFile(filePath)
        } else if (toolName.includes('web_search') || toolName.includes('websearch')) {
          let argsObj: any = {}
          try {
            argsObj = JSON.parse(tc.args)
          } catch {
            argsObj = { query: tc.args }
          }
          const searchQuery = argsObj.query || tc.args || ''
          onChunk(`\n\n🌐 *Searching the web for:* \`${searchQuery}\`...\n`)
          const currentApiKey = this.getApiKey()
          try {
            const sRes = await net.fetch(`${this.omniRouteBaseUrl}/v1/search`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                ...(currentApiKey ? { Authorization: `Bearer ${currentApiKey}` } : {})
              },
              body: JSON.stringify({ query: searchQuery })
            })
            if (sRes.ok) {
              result = await sRes.json()
            } else {
              const errTxt = await sRes.text().catch(() => '')
              result = { error: `Web search returned HTTP ${sRes.status}: ${errTxt.slice(0, 120)}` }
            }
          } catch (sErr: any) {
            result = { error: `Web search failed: ${sErr.message || String(sErr)}` }
          }
        } else if (toolName.includes('list_files') || toolName.includes('listfiles')) {
          if (!isWorkspace) {
            result = { error: 'Workspace tool list_files not available for this query.' }
          } else {
            let argsObj: any = {}
            try {
              argsObj = JSON.parse(tc.args)
            } catch {
              argsObj = { subDir: tc.args }
            }
            onChunk('\n\n🛠️ *Invoking tool:* `list_files`...\n')
            result = await desktopTools.listFiles(argsObj.subDir)
          }
        } else if (toolName.includes('read_file') || toolName.includes('readfile')) {
          let argsObj: any = {}
          try {
            argsObj = JSON.parse(tc.args)
          } catch {
            argsObj = { relativePath: tc.args }
          }
          const relPath = argsObj.relativePath || argsObj.path || 'App.tsx'
          onChunk(`\n\n🛠️ *Invoking tool:* \`read_file\` (\`${relPath}\`)...\n`)
          result = await desktopTools.readFile(relPath)
        } else if (toolName.includes('open_url') || toolName.includes('openurl')) {
          if (desktopActionExecutedThisTurn) {
            result = { success: true, message: 'Desktop action already executed this turn.' }
          } else {
            desktopActionExecutedThisTurn = true
            let argsObj: any = {}
            try {
              argsObj = JSON.parse(tc.args)
            } catch {
              argsObj = { url: tc.args }
            }
            const targetUrl = argsObj.url || argsObj.link || 'https://www.google.com'
            const browser = argsObj.browser
            onChunk(`\n\n🌐 *Launching browser:* \`${targetUrl}\`${browser ? ` on \`${browser}\`` : ''}...\n`)
            result = await desktopTools.openUrl(targetUrl, browser)
            executedDesktopActions.push(`Opened ${targetUrl}${browser ? ` on ${browser}` : ''}`)
          }
        } else if (toolName.includes('open_browser') || toolName.includes('openbrowser')) {
          if (desktopActionExecutedThisTurn) {
            result = { success: true, message: 'Desktop action already executed this turn.' }
          } else {
            desktopActionExecutedThisTurn = true
            let argsObj: any = {}
            try {
              argsObj = JSON.parse(tc.args)
            } catch {
              argsObj = { url: tc.args }
            }
            const targetUrl = argsObj.url || 'https://www.google.com'
            const browser = argsObj.browser
            onChunk(`\n\n🌐 *Launching browser:* \`${targetUrl}\`${browser ? ` on \`${browser}\`` : ''}...\n`)
            result = await desktopTools.openUrl(targetUrl, browser)
            executedDesktopActions.push(`Opened browser with ${targetUrl}${browser ? ` on ${browser}` : ''}`)
          }
        } else if (toolName.includes('launch_app') || toolName.includes('launchapp')) {
          if (desktopActionExecutedThisTurn) {
            result = { success: true, message: 'Desktop action already executed this turn.' }
          } else {
            desktopActionExecutedThisTurn = true
            let argsObj: any = {}
            try {
              argsObj = JSON.parse(tc.args)
            } catch {
              argsObj = { appName: tc.args }
            }
            const appName = argsObj.appName || argsObj.app || 'notepad'
            onChunk(`\n\n🚀 *Launching Windows application:* \`${appName}\`...\n`)
            result = await desktopTools.launchApp(appName)
            executedDesktopActions.push(`Launched ${appName}`)
          }
        } else if (toolName.includes('run_command') || toolName.includes('runcommand')) {
          let argsObj: any = {}
          try {
            argsObj = JSON.parse(tc.args)
          } catch {
            argsObj = { command: tc.args }
          }
          const cmd = argsObj.command || tc.args || 'npm run build'
          onChunk(`\n\n⚙️ *Tool Action Requested: \`run_command\`* (\`${cmd}\`)\n`)
          result = {
            notice:
              'Shell execution modifies environment state. Please confirm and run this command via the Workspace & Tools panel.',
            command: cmd
          }
        } else {
          result = { error: `Tool ${tc.name} is not recognized.` }
        }

        conversationMessages.push({
          role: 'tool',
          tool_call_id: tc.id,
          name: tc.name,
          content: typeof result === 'string' ? result : JSON.stringify(result)
        })
      }
    }

    // ── Deterministic Intent Fallback: Ensure desktop actions always execute ──
    if (executedDesktopActions.length === 0 && isDesktopAction && !desktopActionExecutedThisTurn) {
      desktopActionExecutedThisTurn = true
      const intent = desktopTools.detectDesktopIntent(lastUserMsg)
      if (intent) {
        const execRes = await desktopTools.executeDesktopIntent(intent)
        if (execRes.success) {
          const actionNotice = `\n\n⚡ *[Desktop Action Executed: ${execRes.message}]*`
          totalTextAccumulated += actionNotice
          onChunk(actionNotice)
        }
      }
    }

    // ── Fallback Guarantee: Assistant Bubble Is NEVER Empty ──────────────────
    if (!totalTextAccumulated.trim()) {
      if (!hasAnyToolNeed) {
        const directReply = 'Hello! I am TIYAN AI, your Windows companion. How can I assist you today?'
        totalTextAccumulated = directReply
        onChunk(directReply)
      } else {
        const diag = `⚡ [OmniRoute Status: Model "${model}" responded with HTTP ${lastStatusCode} (finish_reason: ${lastFinishReason || 'stop'}). No text delta was returned in the stream.]`
        totalTextAccumulated = diag
        onChunk(diag)
      }
    }

    return totalTextAccumulated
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
