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
      // OmniRoute root or /v1/models check
      const omniRes = await this.fetchWithTimeout(`${this.omniRouteBaseUrl}/v1/models`, 3000)
      if (omniRes.ok || omniRes.status === 401) {
        omniRoute = 'online'
      }
    } catch {
      omniRoute = 'offline'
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
      return ['qwen2.5-coder:3b']
    } else {
      // OmniRoute /v1/models or default combo
      try {
        const res = await this.fetchWithTimeout(`${this.omniRouteBaseUrl}/v1/models`, 4000)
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

  // ── Ollama Chat Stream ──────────────────────────────────────────────────────
  private async chatOllama(
    model: string,
    messages: ChatMessage[],
    onChunk: (chunk: string) => void
  ): Promise<void> {
    const url = `${this.ollamaBaseUrl}/api/chat`
    const body = JSON.stringify({
      model: model || 'qwen2.5-coder:3b',
      messages,
      stream: true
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

    while (true) {
      const { done, value } = await reader.read()
      if (done) break

      const chunkStr = decoder.decode(value, { stream: true })
      const lines = chunkStr.split('\n')

      for (const line of lines) {
        if (!line.trim()) continue
        try {
          const json = JSON.parse(line)
          if (json.message && json.message.content) {
            onChunk(json.message.content)
          }
        } catch {
          // parse error on partial JSON line, ignore
        }
      }
    }
  }

  // ── OmniRoute Chat Stream (Anthropic Messages API format) ───────────────────
  private async chatOmniRoute(
    model: string,
    messages: ChatMessage[],
    onChunk: (chunk: string) => void
  ): Promise<void> {
    const url = `${this.omniRouteBaseUrl}/v1/messages`

    // Separate system message if present
    const systemMsg = messages.find((m) => m.role === 'system')?.content
    const chatMsgs = messages
      .filter((m) => m.role !== 'system')
      .map((m) => ({
        role: m.role,
        content: m.content
      }))

    const payload: any = {
      model: model || 'tiyan-coding',
      messages: chatMsgs,
      max_tokens: 4096,
      stream: true
    }

    if (systemMsg) {
      payload.system = systemMsg
    }

    const response = await net.fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'anthropic-version': '2023-06-01'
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
          // Anthropic SSE event format: content_block_delta with delta.text
          if (
            json.type === 'content_block_delta' &&
            json.delta &&
            json.delta.type === 'text_delta'
          ) {
            onChunk(json.delta.text)
          } else if (json.delta && json.delta.text) {
            onChunk(json.delta.text)
          } else if (json.message && json.message.content) {
            // fallback for non-delta messages
            const text = json.message.content
            if (typeof text === 'string') onChunk(text)
          }
        } catch {
          // ignore parse errors on SSE meta lines
        }
      }
    }
  }

  // ── Helper: fetch with timeout ──────────────────────────────────────────────
  private async fetchWithTimeout(url: string, timeoutMs: number): Promise<Response> {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), timeoutMs)
    try {
      const res = await net.fetch(url, { signal: controller.signal })
      clearTimeout(timeout)
      return res
    } catch (err) {
      clearTimeout(timeout)
      throw err
    }
  }
}

export const aiProviderManager = new AIProviderManager()
