import React, { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Message, Conversation, AppSettings } from '../../shared/types/dashboard'

interface ChatTabProps {
  currentConversation: Conversation
  onUpdateConversation: (conv: Conversation) => void
  settings: AppSettings
  onUpdateSettings: (settings: AppSettings) => void
}

export default function ChatTab({
  currentConversation,
  onUpdateConversation,
  settings,
  onUpdateSettings
}: ChatTabProps): React.JSX.Element {
  const [inputMessage, setInputMessage] = useState('')
  const [isGenerating, setIsGenerating] = useState(false)

  const activeModel =
    settings.activeProvider === 'ollama' ? settings.ollamaModel : settings.omniRouteModel

  const handleProviderSwitch = (provider: 'ollama' | 'omniroute'): void => {
    const newModel = provider === 'ollama' ? settings.ollamaModel : settings.omniRouteModel
    onUpdateSettings({ ...settings, activeProvider: provider })
    onUpdateConversation({
      ...currentConversation,
      model: newModel,
      updatedAt: 'Just now'
    })
  }

  const handleModelChange = (model: string): void => {
    if (settings.activeProvider === 'ollama') {
      onUpdateSettings({ ...settings, ollamaModel: model })
    } else {
      onUpdateSettings({ ...settings, omniRouteModel: model })
    }
    onUpdateConversation({
      ...currentConversation,
      model,
      updatedAt: 'Just now'
    })
  }

  const handleSend = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    if (!inputMessage.trim() || isGenerating) return

    const userMsg: Message = {
      id: Date.now().toString(),
      role: 'user',
      content: inputMessage,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    }

    const updatedMessages = [...currentConversation.messages, userMsg]
    const updatedConv = {
      ...currentConversation,
      messages: updatedMessages,
      model: activeModel,
      updatedAt: 'Just now'
    }
    onUpdateConversation(updatedConv)
    window.tiyan.memory.saveConversation(updatedConv)

    setInputMessage('')
    setIsGenerating(true)

    const assistantMsgId = (Date.now() + 1).toString()
    const assistantMsg: Message = {
      id: assistantMsgId,
      role: 'assistant',
      content: '',
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      model: activeModel
    }

    const messagesWithPlaceholder = [...updatedMessages, assistantMsg]
    const placeholderConv = {
      ...currentConversation,
      messages: messagesWithPlaceholder,
      model: activeModel,
      updatedAt: 'Just now'
    }
    onUpdateConversation(placeholderConv)

    const cleanup = window.tiyan.ai.onStreamChunk(({ chunk, done }) => {
      const finalMessages = messagesWithPlaceholder.map((m) =>
        m.id === assistantMsgId ? { ...m, content: m.content + chunk } : m
      )
      const finalConv = {
        ...currentConversation,
        messages: finalMessages,
        updatedAt: 'Just now'
      }
      onUpdateConversation(finalConv)

      if (done) {
        setIsGenerating(false)
        window.tiyan.memory.saveConversation(finalConv)
        cleanup()
      }
    })

    const apiMessages = updatedMessages.map((m) => ({
      role: m.role,
      content: m.content
    }))

    try {
      const res = await window.tiyan.ai.chatStream(
        settings.activeProvider,
        activeModel,
        apiMessages
      )
      if (!res.success) {
        setIsGenerating(false)
        cleanup()
      }
    } catch (err: any) {
      setIsGenerating(false)
      cleanup()
    }
  }

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden bg-navy-900">
      {/* Chat Header with Quick Provider/Model Switcher */}
      <div className="px-6 py-3 bg-navy-800/80 border-b border-navy-700 flex items-center justify-between flex-wrap gap-3 flex-shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-cyan-500 to-blue-600 flex items-center justify-center shadow-md">
            <span>⚡</span>
          </div>
          <div>
            <h3 className="text-xs font-bold text-slate-100">{currentConversation.title}</h3>
            <p className="text-[10px] text-cyan-400 font-mono">
              Active: {settings.activeProvider.toUpperCase()} · {activeModel}
            </p>
          </div>
        </div>

        {/* Quick Header Toggle */}
        <div className="flex items-center gap-2">
          <div className="flex bg-navy-900 rounded-lg p-0.5 border border-navy-700">
            <button
              onClick={() => handleProviderSwitch('omniroute')}
              className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-colors ${
                settings.activeProvider === 'omniroute'
                  ? 'bg-cyan-500 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              OmniRoute
            </button>
            <button
              onClick={() => handleProviderSwitch('ollama')}
              className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-colors ${
                settings.activeProvider === 'ollama'
                  ? 'bg-cyan-500 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Ollama
            </button>
          </div>

          <select
            value={activeModel}
            onChange={(e) => handleModelChange(e.target.value)}
            className="bg-navy-900 border border-navy-700 rounded-lg px-2.5 py-1 text-[11px] font-mono text-cyan-300 focus:outline-none focus:border-cyan-500"
          >
            {settings.activeProvider === 'omniroute' ? (
              <>
                <option value="tiyan-coding">tiyan-coding</option>
                <option value="claude-sonnet-4-6">claude-sonnet-4-6</option>
                <option value="multiengine">multiengine</option>
              </>
            ) : (
              <>
                <option value="qwen2.5-coder:3b">qwen2.5-coder:3b</option>
                <option value="llama3:8b">llama3:8b</option>
              </>
            )}
          </select>
        </div>
      </div>

      {/* Message List */}
      <div className="flex-1 overflow-y-auto p-6 flex flex-col gap-4">
        {currentConversation.messages.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center gap-3 text-slate-500">
            <div className="w-12 h-12 rounded-2xl bg-navy-800 border border-navy-700 flex items-center justify-center text-2xl">
              💬
            </div>
            <p className="text-sm font-medium text-slate-300">Start a conversation with TIYAN AI</p>
            <p className="text-xs max-w-xs text-slate-500">
              Type a prompt below to stream real AI responses from OmniRoute or Ollama.
            </p>
          </div>
        ) : (
          <AnimatePresence>
            {currentConversation.messages.map((msg) => {
              const isUser = msg.role === 'user'
              return (
                <motion.div
                  key={msg.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3 }}
                  className={`flex gap-3 max-w-3xl ${isUser ? 'ml-auto flex-row-reverse' : 'mr-auto'}`}
                >
                  <div
                    className={`w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0 text-xs font-bold ${
                      isUser
                        ? 'bg-gradient-to-br from-blue-600 to-indigo-600 text-white shadow-md'
                        : 'bg-gradient-to-br from-cyan-500 to-blue-500 text-white shadow-md'
                    }`}
                  >
                    {isUser ? 'U' : 'T'}
                  </div>

                  <div className="flex flex-col gap-1 min-w-0">
                    <div className="flex items-center gap-2 px-1">
                      <span className="text-[11px] font-semibold text-slate-400">
                        {isUser ? 'You' : 'Tiyan AI'}
                      </span>
                      <span className="text-[10px] text-slate-600 font-mono">{msg.timestamp}</span>
                      {msg.model && (
                        <span className="text-[9px] font-mono bg-navy-800 text-cyan-400 px-1.5 py-0.5 rounded border border-navy-700">
                          {msg.model}
                        </span>
                      )}
                    </div>

                    <div
                      className={`p-4 rounded-2xl text-sm leading-relaxed whitespace-pre-wrap break-words ${
                        isUser
                          ? 'bg-blue-600 text-white rounded-tr-sm shadow-md'
                          : 'bg-navy-800 border border-navy-700 text-slate-200 rounded-tl-sm shadow-md font-sans'
                      }`}
                    >
                      {msg.content || (isGenerating ? '...' : '')}
                    </div>
                  </div>
                </motion.div>
              )
            })}
          </AnimatePresence>
        )}
      </div>

      {/* Input Footer */}
      <div className="p-4 bg-navy-800/80 border-t border-navy-700 flex-shrink-0">
        <form onSubmit={handleSend} className="flex gap-3 items-center">
          <input
            type="text"
            value={inputMessage}
            onChange={(e) => setInputMessage(e.target.value)}
            placeholder={`Ask ${settings.activeProvider === 'ollama' ? 'Ollama' : 'OmniRoute'} (${activeModel})...`}
            className="flex-1 bg-navy-900 border border-navy-700 rounded-xl px-4 py-3 text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:border-cyan-500 transition-colors shadow-inner"
          />
          <motion.button
            type="submit"
            disabled={!inputMessage.trim() || isGenerating}
            className={`px-6 py-3 rounded-xl text-sm font-semibold flex items-center gap-2 shadow-lg transition-all ${
              !inputMessage.trim() || isGenerating
                ? 'bg-navy-700 text-slate-500 cursor-not-allowed'
                : 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-cyan-500/25 hover:shadow-cyan-500/40'
            }`}
            whileHover={inputMessage.trim() && !isGenerating ? { scale: 1.02 } : {}}
            whileTap={inputMessage.trim() && !isGenerating ? { scale: 0.98 } : {}}
          >
            <span>{isGenerating ? 'Streaming...' : 'Send'}</span>
            <span>⚡</span>
          </motion.button>
        </form>
      </div>
    </div>
  )
}
