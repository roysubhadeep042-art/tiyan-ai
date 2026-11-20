import { net, app } from 'electron'
import { existsSync, readFileSync } from 'fs'
import { join } from 'path'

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
    // 1. Try reading from .env in workspace root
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
              // Remove surrounding quotes if present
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
      throw new Error(`Failed to connect to Ollama at ${this.ollamaBaseUrl}: ${networkErr.message || 'Connection refused. Ensure Ollama is running.'}`)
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
            onChunk(json.message.content)
          }
        } catch (e: any) {
          if (e.message && e.message.startsWith('Ollama stream error:')) throw e
        }
      }
    }
  }

  // ── OmniRoute Chat Stream (/v1/chat/completions OpenAI-compatible format) ────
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

    const payload = {
      model: model || 'tiyan-coding',
      messages: messages.map((m) => ({
        role: m.role,
        content: m.content
      })),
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
      throw new Error(`Failed to connect to OmniRoute at ${this.omniRouteBaseUrl}: ${networkErr.message || 'Connection refused. Ensure OmniRoute is running on port 20128.'}`)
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
        throw new Error(`OmniRoute error (HTTP 401 Unauthorized): Invalid or missing API key. Please verify your OmniRoute API key in Settings. (${errorBody || 'Unauthorized'})`)
      }

      throw new Error(`OmniRoute error (HTTP ${response.status}): ${errorBody || response.statusText || 'Request failed'}`)
    }

    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''

    while (true) {
      const { done, value } = await reader.read()
      if (done) break

      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop() || '' // keep last incomplete line

      for (const line of lines) {
        const trimmed = line.trim()
        if (!trimmed.startsWith('data:')) continue
        const dataStr = trimmed.replace(/^data:\s*/, '')
        if (dataStr === '[DONE]') continue

        try {
          const json = JSON.parse(dataStr)
          if (json.error) {
            throw new Error(`OmniRoute stream error: ${typeof json.error === 'string' ? json.error : json.error.message}`)
          }
          // OpenAI-compatible chat completion SSE format: choices[0].delta.content
          const deltaContent = json.choices?.[0]?.delta?.content
          if (typeof deltaContent === 'string') {
            onChunk(deltaContent)
          }
        } catch (e: any) {
          if (e.message && e.message.startsWith('OmniRoute stream error:')) throw e
        }
      }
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
