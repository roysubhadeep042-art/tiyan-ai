import { net } from 'electron'

export interface HealthStatus {
  ollama: 'online' | 'offline'
  omniRoute: 'online' | 'offline'
}

export interface ChatMessage {
  role: 'user' | 'assistant' | 'system'
  content: string
}

class AIProviderManager {
  private ollamaBaseUrl = 'http://localhost:11434'
  private omniRouteBaseUrl = 'http://localhost:20128'

  constructor() {}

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
      // OmniRoute /v1/models or root check
      const omniRes = await this.fetchWithTimeout(`${this.omniRouteBaseUrl}/v1/models`, 3000, {
        Authorization: `Bearer ${process.env.OMNIROUTE_API_KEY || 'omniroute'}`
      })
      if (omniRes.ok || omniRes.status === 401 || omniRes.status === 200) {
        omniRoute = 'online'
      }
    } catch {
      // try root endpoint
      try {
        const rootRes = await this.fetchWithTimeout(`${this.omniRouteBaseUrl}/`, 2000)
        if (rootRes.ok || rootRes.status === 404) {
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
          const data = await res.json()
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
        const res = await this.fetchWithTimeout(`${this.omniRouteBaseUrl}/v1/models`, 4000, {
          Authorization: `Bearer ${process.env.OMNIROUTE_API_KEY || 'omniroute'}`
        })
        if (res.ok) {
          const data = await res.json()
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

    const response = await net.fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body
    })

    if (!response.ok || !response.body) {
      throw new Error(`Ollama API error: status ${response.status}`)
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
          if (json.message && json.message.content) {
            onChunk(json.message.content)
          }
        } catch {
          // ignore parse errors on partial JSON line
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
    const apiKey = process.env.OMNIROUTE_API_KEY || 'omniroute'

    const payload = {
      model: model || 'tiyan-coding',
      messages: messages.map((m) => ({
        role: m.role,
        content: m.content
      })),
      stream: true
    }

    const response = await net.fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify(payload)
    })

    if (!response.ok || !response.body) {
      throw new Error(`OmniRoute API error: status ${response.status}`)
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
          // OpenAI-compatible chat completion SSE format: choices[0].delta.content
          const deltaContent = json.choices?.[0]?.delta?.content
          if (typeof deltaContent === 'string') {
            onChunk(deltaContent)
          }
        } catch {
          // ignore parse errors on SSE meta lines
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
