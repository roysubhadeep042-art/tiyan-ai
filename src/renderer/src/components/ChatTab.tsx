import React, { useState, useEffect, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Message,
  Conversation,
  AppSettings,
  WorkspaceFile,
  CommandResult
} from '@shared/types/dashboard'
import { notifyTtsEnd } from '../utils/audioRecorder'
import { createStreamingSpeechController, StreamingSpeechController } from '../utils/speechEngine'

interface ChatTabProps {
  currentConversation: Conversation
  onUpdateConversation: (conv: Conversation) => void
  settings: AppSettings
  onUpdateSettings: (settings: AppSettings) => void
  autoTrigger?: { prompt: string; fromVoice: boolean } | null
  onClearAutoTrigger?: () => void
}

export default function ChatTab({
  currentConversation,
  onUpdateConversation,
  settings,
  onUpdateSettings,
  autoTrigger,
  onClearAutoTrigger
}: ChatTabProps): React.JSX.Element {
  const [inputMessage, setInputMessage] = useState('')
  const [isGenerating, setIsGenerating] = useState(false)
  const spokenMessageIds = useRef<Set<string>>(new Set())
  const speechControllerRef = useRef<StreamingSpeechController | null>(null)
  const activeStreamCleanupRef = useRef<(() => void) | null>(null)
  const activeStreamTokenRef = useRef(0)

  // ── Workspace & Tools Panel State ──────────────────────────────────────────
  const [showToolsPanel, setShowToolsPanel] = useState(false)
  const [activeWorkspace, setActiveWorkspace] = useState('')
  const [workspaceFiles, setWorkspaceFiles] = useState<WorkspaceFile[]>([])
  const [fileSearch, setFileSearch] = useState('')
  const [selectedFileContent, setSelectedFileContent] = useState<{ path: string; content: string } | null>(null)
  const [isLoadingFiles, setIsLoadingFiles] = useState(false)

  // Code editor / patch state
  const [editFilePath, setEditFilePath] = useState('')
  const [editFileContent, setEditFileContent] = useState('')
  const [showFileConfirmModal, setShowFileConfirmModal] = useState(false)
  const [fileWriteStatus, setFileWriteStatus] = useState<string | null>(null)

  // Command runner state
  const [customCommand, setCustomCommand] = useState('git status')
  const [pendingCommand, setPendingCommand] = useState<string | null>(null)
  const [showCmdConfirmModal, setShowCmdConfirmModal] = useState(false)
  const [cmdRunning, setCmdRunning] = useState(false)
  const [cmdOutput, setCmdOutput] = useState<CommandResult | null>(null)

  const streamProvider: 'ollama' | 'omniroute' =
    settings.activeProvider === 'ollama' ? 'ollama' : 'omniroute'

  const activeModel =
    streamProvider === 'ollama' ? settings.ollamaModel : settings.omniRouteModel

  // Load workspace path and files on mount or toggle
  useEffect(() => {
    loadWorkspaceInfo()
  }, [])

  const loadWorkspaceInfo = async (): Promise<void> => {
    try {
      const dir = await window.tiyan.workspace.getTargetDirectory()
      if (dir) {
        setActiveWorkspace(dir)
      }
    } catch (err) {
      console.error('Failed getting workspace directory:', err)
    }
  }

  const handleRefreshFiles = async (): Promise<void> => {
    setIsLoadingFiles(true)
    try {
      const res = await window.tiyan.workspace.listFiles()
      if (res.success && res.files) {
        setWorkspaceFiles(res.files)
      }
    } catch (err) {
      console.error('Failed listing files:', err)
    }
    setIsLoadingFiles(false)
  }

  const handleSelectWorkspaceFolder = async (): Promise<void> => {
    try {
      const chosen = await window.tiyan.workspace.selectDirectory()
      if (chosen) {
        setActiveWorkspace(chosen)
        onUpdateSettings({ ...settings, targetProjectPath: chosen })
        handleRefreshFiles()
      }
    } catch (err) {
      console.error('Failed selecting workspace folder:', err)
    }
  }

  const handleStopSpeaking = (): void => {
    speechControllerRef.current?.stop()
    speechControllerRef.current = null
    const speechSynth =
      typeof window !== 'undefined'
        ? (window as { speechSynthesis?: SpeechSynthesis }).speechSynthesis
        : undefined
    if (speechSynth) {
      speechSynth.cancel()
    }
    if (window.tiyan?.voice?.stop) {
      window.tiyan.voice.stop().catch(() => {})
    }
    notifyTtsEnd()
  }

  const handleReadFile = async (relativePath: string): Promise<void> => {
    try {
      const res = await window.tiyan.workspace.readFile(relativePath)
      if (res.success && typeof res.content === 'string') {
        setSelectedFileContent({ path: relativePath, content: res.content })
        setEditFilePath(relativePath)
        setEditFileContent(res.content)
      } else {
        alert(`Could not read file: ${res.error}`)
      }
    } catch (err: any) {
      alert(`Error reading file: ${err.message}`)
    }
  }

  // ── Permission Gated Write File ───────────────────────────────────────────
  const handleRequestWriteFile = (): void => {
    if (!editFilePath.trim()) {
      alert('Please specify a relative file path (e.g. App.tsx or src/file.ts)')
      return
    }
    setShowFileConfirmModal(true)
  }

  const handleConfirmWriteFile = async (): Promise<void> => {
    setShowFileConfirmModal(false)
    setFileWriteStatus('Writing file to disk...')
    try {
      const res = await window.tiyan.workspace.writeFile(
        editFilePath.trim(),
        editFileContent,
        true // confirmed
      )
      if (res.success) {
        setFileWriteStatus(`✅ Successfully wrote ${editFilePath.trim()}`)
        handleRefreshFiles()
      } else {
        setFileWriteStatus(`❌ Write failed: ${res.error}`)
      }
    } catch (err: any) {
      setFileWriteStatus(`❌ Write error: ${err.message}`)
    }
    setTimeout(() => setFileWriteStatus(null), 5000)
  }

  // ── Permission Gated Run Command ──────────────────────────────────────────
  const handleRequestRunCommand = (cmd: string): void => {
    const trimmed = cmd.trim()
    if (!trimmed) return
    setPendingCommand(trimmed)
    setShowCmdConfirmModal(true)
  }

  const handleConfirmRunCommand = async (): Promise<void> => {
    if (!pendingCommand) return
    setShowCmdConfirmModal(false)
    setCmdRunning(true)
    setCmdOutput(null)
    try {
      const result = await window.tiyan.workspace.runCommand(pendingCommand, true)
      setCmdOutput(result)
    } catch (err: any) {
      setCmdOutput({ success: false, error: err.message })
    }
    setCmdRunning(false)
  }

  // ── Provider & Model Switcher ─────────────────────────────────────────────
  const handleProviderSwitch = (provider: 'ollama' | 'omniroute'): void => {
    const newModel = provider === 'ollama' ? settings.ollamaModel : settings.omniRouteModel
    onUpdateSettings({
      ...settings,
      activeProvider: provider,
      primaryProvider: provider,
      primaryModel: newModel
    })
    onUpdateConversation({
      ...currentConversation,
      model: newModel,
      updatedAt: 'Just now'
    })
  }

  const handleModelChange = (model: string): void => {
    if (streamProvider === 'ollama') {
      onUpdateSettings({
        ...settings,
        ollamaModel: model,
        primaryModel: settings.primaryProvider === 'ollama' ? model : settings.primaryModel
      })
    } else {
      onUpdateSettings({
        ...settings,
        omniRouteModel: model,
        primaryModel: settings.primaryProvider !== 'ollama' ? model : settings.primaryModel
      })
    }
    onUpdateConversation({
      ...currentConversation,
      model,
      updatedAt: 'Just now'
    })
  }

  // ── Auto-Trigger from Voice or Quick Prompts ─────────────────────────────
  useEffect(() => {
    if (autoTrigger && autoTrigger.prompt && !isGenerating) {
      const promptText = autoTrigger.prompt
      const fromVoice = autoTrigger.fromVoice
      onClearAutoTrigger?.()
      executeChatStream(promptText, fromVoice)
    }
  }, [autoTrigger, isGenerating])

  // ── Core AI Chat Streaming Execution ──────────────────────────────────────
  const executeChatStream = async (promptText: string, fromVoice: boolean = false): Promise<void> => {
    const cleanPrompt = promptText.trim()
    if (!cleanPrompt || isGenerating) return

    // Barge-in: cancel any active speech & previous stream listener
    handleStopSpeaking()
    if (activeStreamCleanupRef.current) {
      activeStreamCleanupRef.current()
      activeStreamCleanupRef.current = null
    }
    const token = ++activeStreamTokenRef.current

    let updatedMessages = [...currentConversation.messages]
    const lastMsg = updatedMessages[updatedMessages.length - 1]

    // If the conversation doesn't already end with this user message, add it
    if (!lastMsg || lastMsg.role !== 'user' || lastMsg.content !== cleanPrompt) {
      const userMsg: Message = {
        id: Date.now().toString(),
        role: 'user',
        content: cleanPrompt,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      }
      updatedMessages = [...updatedMessages, userMsg]
      const updatedConv = {
        ...currentConversation,
        messages: updatedMessages,
        model: activeModel,
        updatedAt: 'Just now'
      }
      onUpdateConversation(updatedConv)
      window.tiyan.memory.saveConversation(updatedConv)
    }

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

    let accumulatedAssistantText = ''
    let isEncounteredError = false
    const shouldSpeak = (fromVoice || settings.autoSpeak) && !settings.voiceMuted
    const streamSpeech =
      shouldSpeak && !spokenMessageIds.current.has(assistantMsgId)
        ? createStreamingSpeechController({
            speed: settings.voiceSpeed ?? 1.0,
            pauseMs: settings.voicePauseMs ?? 180,
            preferredLang: settings.voiceLanguage ?? 'auto',
            muted: Boolean(settings.voiceMuted)
          })
        : null

    if (streamSpeech) {
      spokenMessageIds.current.add(assistantMsgId)
      speechControllerRef.current?.stop()
      speechControllerRef.current = streamSpeech
    }

    const cleanup = window.tiyan.ai.onStreamChunk(({ chunk, done, error, fullText }) => {
      if (activeStreamTokenRef.current !== token) return
      if (chunk) {
        accumulatedAssistantText += chunk
        streamSpeech?.pushChunk(chunk)
      }
      if (fullText && !accumulatedAssistantText) {
        accumulatedAssistantText = fullText
      }
      if (error || chunk?.includes('⚠️ Error:')) {
        isEncounteredError = true
      }

      const currentContent = accumulatedAssistantText || fullText || ''

      const streamingMessages = messagesWithPlaceholder.map((m) => {
        if (m.id === assistantMsgId) {
          return {
            ...m,
            content: currentContent,
            isError: m.isError || isEncounteredError
          }
        }
        return m
      })

      const streamingConv = {
        ...currentConversation,
        messages: streamingMessages,
        updatedAt: 'Just now'
      }
      onUpdateConversation(streamingConv)

      if (done) {
        setIsGenerating(false)
        const guaranteedContent =
          accumulatedAssistantText.trim() ||
          fullText?.trim() ||
          `⚡ [OmniRoute Notice: Model ${activeModel} completed response without text content.]`

        const guaranteedMessages = messagesWithPlaceholder.map((m) => {
          if (m.id === assistantMsgId) {
            return {
              ...m,
              content: guaranteedContent,
              isError: isEncounteredError
            }
          }
          return m
        })
        const guaranteedConv = {
          ...currentConversation,
          messages: guaranteedMessages,
          updatedAt: 'Just now'
        }
        onUpdateConversation(guaranteedConv)
        window.tiyan.memory.saveConversation(guaranteedConv)
        cleanup()
        if (activeStreamCleanupRef.current === cleanup) {
          activeStreamCleanupRef.current = null
        }

        if (streamSpeech) {
          if (!accumulatedAssistantText.trim() && guaranteedContent) {
            streamSpeech.pushChunk(guaranteedContent)
          }
          streamSpeech.flush()
        }
      }
    })
    activeStreamCleanupRef.current = cleanup

    const apiMessages = updatedMessages.map((m) => ({
      role: m.role,
      content: m.content
    }))

    try {
      const res = await window.tiyan.ai.chatStream(
        streamProvider,
        activeModel,
        apiMessages,
        {
          isVoice: fromVoice,
          voiceLanguage: settings.voiceLanguage ?? 'auto'
        }
      )

      if (!res.success) {
        setIsGenerating(false)
        cleanup()
        const errMsgText = res.error || 'Request failed without response'
        const errorMessages = messagesWithPlaceholder.map((m) => {
          if (m.id === assistantMsgId) {
            return {
              ...m,
              content: accumulatedAssistantText
                ? `${accumulatedAssistantText}\n\n⚠️ Error: ${errMsgText}`
                : `⚠️ Error: ${errMsgText}`,
              isError: true
            }
          }
          return m
        })
        const errConv = {
          ...currentConversation,
          messages: errorMessages,
          updatedAt: 'Just now'
        }
        onUpdateConversation(errConv)
        window.tiyan.memory.saveConversation(errConv)
      } else if (res.text && !accumulatedAssistantText.trim()) {
        accumulatedAssistantText = res.text
        const syncedMessages = messagesWithPlaceholder.map((m) => {
          if (m.id === assistantMsgId) {
            return {
              ...m,
              content: res.text!,
              isError: false
            }
          }
          return m
        })
        const syncedConv = {
          ...currentConversation,
          messages: syncedMessages,
          updatedAt: 'Just now'
        }
        onUpdateConversation(syncedConv)
        window.tiyan.memory.saveConversation(syncedConv)
      }
    } catch (err: any) {
      setIsGenerating(false)
      cleanup()
      const errMsgText = err.message || String(err)
      const errorMessages = messagesWithPlaceholder.map((m) => {
        if (m.id === assistantMsgId) {
          return {
            ...m,
            content: accumulatedAssistantText
              ? `${accumulatedAssistantText}\n\n⚠️ Error: ${errMsgText}`
              : `⚠️ Error: ${errMsgText}`,
            isError: true
          }
        }
        return m
      })
      const errConv = {
        ...currentConversation,
        messages: errorMessages,
        updatedAt: 'Just now'
      }
      onUpdateConversation(errConv)
      window.tiyan.memory.saveConversation(errConv)
    }
  }

  // ── Send Message Form Handler ─────────────────────────────────────────────
  const handleSend = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    if (!inputMessage.trim() || isGenerating) return
    const textToSend = inputMessage
    setInputMessage('')
    await executeChatStream(textToSend, false)
  }

  const filteredFiles = workspaceFiles.filter(
    (f) =>
      !fileSearch ||
      f.name.toLowerCase().includes(fileSearch.toLowerCase()) ||
      f.relativePath.toLowerCase().includes(fileSearch.toLowerCase())
  )

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden bg-navy-900 relative">
      {/* Chat Header with Quick Provider/Model Switcher & Workspace Toggle */}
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

        {/* Quick Header Toggle & Tools Button */}
        <div className="flex items-center gap-2">
          {/* Workspace Drawer Toggle */}
          <button
            onClick={() => {
              const next = !showToolsPanel
              setShowToolsPanel(next)
              if (next && workspaceFiles.length === 0) {
                handleRefreshFiles()
              }
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition-all ${
              showToolsPanel
                ? 'bg-cyan-500/20 border-cyan-500 text-cyan-300 shadow-[0_0_12px_rgba(6,182,212,0.2)]'
                : 'bg-navy-900 border-navy-700 text-slate-300 hover:border-cyan-500/50'
            }`}
            title="Toggle Workspace Code Tools and Desktop Automation"
          >
            <span>🛠️</span>
            <span>Workspace &amp; Tools</span>
            {activeWorkspace && (
              <span className="hidden md:inline text-[10px] font-mono text-cyan-400 bg-cyan-500/10 px-1.5 py-0.5 rounded ml-1">
                {activeWorkspace.split('\\').pop() || 'Workspace'}
              </span>
            )}
          </button>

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
            {streamProvider !== 'ollama' ? (
              <>
                <option value="tiyan-fast">tiyan-fast</option>
                <option value="tiyan-coding">tiyan-coding</option>
                <option value="tiyan-reasoning">tiyan-reasoning</option>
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

      {/* Main Body Area: Message List + Optional Collapsible Workspace Panel */}
      <div className="flex-1 flex overflow-hidden">
        {/* Messages Stream */}
        <div className="flex-1 flex flex-col h-full overflow-hidden">
          <div className="flex-1 overflow-y-auto p-6 flex flex-col gap-4">
            {currentConversation.messages.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center gap-3 text-slate-500">
                <div className="w-12 h-12 rounded-2xl bg-navy-800 border border-navy-700 flex items-center justify-center text-2xl">
                  💬
                </div>
                <p className="text-sm font-medium text-slate-300">Start a conversation with TIYAN AI</p>
                <p className="text-xs max-w-xs text-slate-500">
                  Ask questions, inspect workspace code files, or run project commands with full user confirmation.
                </p>

                {/* Quick Prompts */}
                <div className="flex flex-wrap gap-2 justify-center max-w-lg mt-2">
                  {[
                    'What can you do as my Windows 11 desktop assistant?',
                    'Summarize active system telemetry and resources',
                    'Inspect and list files in my project workspace'
                  ].map((p, idx) => (
                    <button
                      key={idx}
                      onClick={() => setInputMessage(p)}
                      className="px-3 py-1.5 rounded-lg bg-navy-800 border border-navy-700 hover:border-cyan-500 text-xs text-slate-300 hover:text-cyan-300 transition-colors text-left"
                    >
                      💡 {p}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <AnimatePresence>
                {currentConversation.messages.map((msg) => {
                  const isUser = msg.role === 'user'
                  const isErrorMessage =
                    msg.isError ||
                    msg.content.startsWith('⚠️ Error:') ||
                    msg.content.startsWith('[Error:')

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
                            : isErrorMessage
                              ? 'bg-gradient-to-br from-red-500 to-rose-700 text-white shadow-md'
                              : 'bg-gradient-to-br from-cyan-500 to-blue-500 text-white shadow-md'
                        }`}
                      >
                        {isUser ? 'U' : isErrorMessage ? '⚠️' : 'T'}
                      </div>

                      <div className="flex flex-col gap-1 min-w-0">
                        <div className="flex items-center gap-2 px-1">
                          <span
                            className={`text-[11px] font-semibold ${
                              isErrorMessage ? 'text-red-400' : 'text-slate-400'
                            }`}
                          >
                            {isUser ? 'You' : isErrorMessage ? 'Tiyan AI (Error)' : 'Tiyan AI'}
                          </span>
                          <span className="text-[10px] text-slate-600 font-mono">{msg.timestamp}</span>
                          {msg.model && (
                            <span className="text-[9px] font-mono bg-navy-800 text-cyan-400 px-1.5 py-0.5 rounded border border-navy-700">
                              {msg.model}
                            </span>
                          )}
                        </div>

                        {/* Message Content Bubble with prominent error styling */}
                        <div
                          className={`p-4 rounded-2xl text-sm leading-relaxed whitespace-pre-wrap break-words ${
                            isUser
                              ? 'bg-blue-600 text-white rounded-tr-sm shadow-md'
                              : isErrorMessage
                                ? 'bg-red-950/60 border border-red-500/60 text-red-200 rounded-tl-sm shadow-lg shadow-red-900/20 font-mono text-xs'
                                : 'bg-navy-800 border border-navy-700 text-slate-200 rounded-tl-sm shadow-md font-sans'
                          }`}
                        >
                          {msg.content || (isGenerating ? 'Tiyan is thinking...' : '⚡ (Response completed)')}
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
                placeholder={`Ask ${settings.activeProvider === 'ollama' ? 'Ollama' : 'OmniRoute'} (${activeModel}) or request workspace code actions...`}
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

        {/* Phase 4: Project Workspace & Tools Panel (Collapsible Drawer) */}
        {showToolsPanel && (
          <div className="w-96 border-l border-navy-700 bg-navy-800/95 flex flex-col h-full overflow-hidden flex-shrink-0">
            {/* Tools Header */}
            <div className="p-4 border-b border-navy-700 flex items-center justify-between">
              <div>
                <h3 className="text-xs font-bold text-slate-100 uppercase tracking-wider flex items-center gap-1.5">
                  <span>🛠️</span>
                  <span>Project Workspace</span>
                </h3>
                <p className="text-[10px] text-slate-400 font-mono truncate max-w-[220px]" title={activeWorkspace}>
                  {activeWorkspace || 'No workspace selected'}
                </p>
              </div>
              <button
                onClick={() => setShowToolsPanel(false)}
                className="text-slate-400 hover:text-white text-sm p-1 rounded"
              >
                ✕
              </button>
            </div>

            {/* Workspace Controls */}
            <div className="p-3 bg-navy-900/60 border-b border-navy-700 flex flex-wrap gap-2">
              <button
                onClick={handleSelectWorkspaceFolder}
                className="px-2.5 py-1 rounded-lg bg-navy-800 border border-navy-700 text-[11px] text-slate-300 hover:border-cyan-500 hover:text-cyan-300 transition-colors flex items-center gap-1"
              >
                <span>📁</span>
                <span>Select Folder</span>
              </button>
              <button
                onClick={handleRefreshFiles}
                disabled={isLoadingFiles}
                className="px-2.5 py-1 rounded-lg bg-navy-800 border border-navy-700 text-[11px] text-slate-300 hover:border-cyan-500 hover:text-cyan-300 transition-colors flex items-center gap-1"
              >
                <span>🔄</span>
                <span>{isLoadingFiles ? 'Loading...' : 'Refresh'}</span>
              </button>
            </div>

            {/* Quick Desktop Actions Bar */}
            <div className="p-3 border-b border-navy-700 flex flex-wrap gap-2">
              <button
                onClick={() => window.tiyan.tools.launchApp('explorer-workspace')}
                className="px-2 py-1 rounded bg-navy-900 border border-navy-700 text-[10px] text-slate-300 hover:text-cyan-300 hover:border-cyan-500 transition-colors"
                title="Open workspace directory in Windows File Explorer"
              >
                📂 Explorer
              </button>
              <button
                onClick={() => window.tiyan.tools.launchApp('code')}
                className="px-2 py-1 rounded bg-navy-900 border border-navy-700 text-[10px] text-slate-300 hover:text-cyan-300 hover:border-cyan-500 transition-colors"
                title="Launch VS Code in workspace"
              >
                💻 VS Code
              </button>
              <button
                onClick={async () => {
                  if (activeWorkspace) {
                    await window.tiyan.tools.writeClipboard(activeWorkspace)
                    alert('Workspace path copied to clipboard!')
                  }
                }}
                className="px-2 py-1 rounded bg-navy-900 border border-navy-700 text-[10px] text-slate-300 hover:text-cyan-300 hover:border-cyan-500 transition-colors"
                title="Copy workspace path to clipboard"
              >
                📋 Copy Path
              </button>
            </div>

            {/* Scrollable Workspace Tools Body */}
            <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-5">
              {/* File Explorer Section */}
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-slate-300 uppercase tracking-wider">
                    Files ({workspaceFiles.length})
                  </span>
                  <input
                    type="text"
                    value={fileSearch}
                    onChange={(e) => setFileSearch(e.target.value)}
                    placeholder="Search files..."
                    className="w-32 bg-navy-900 border border-navy-700 rounded px-2 py-1 text-[10px] text-slate-200 placeholder-slate-500 font-mono focus:outline-none focus:border-cyan-500"
                  />
                </div>

                <div className="max-h-48 overflow-y-auto rounded-xl bg-navy-900/80 border border-navy-700 p-2 flex flex-col gap-1">
                  {filteredFiles.length === 0 ? (
                    <div className="text-[11px] text-slate-500 text-center py-4">
                      {isLoadingFiles ? 'Scanning workspace files...' : 'No files found. Click "Refresh" or select a valid project.'}
                    </div>
                  ) : (
                    filteredFiles.map((f) => (
                      <div
                        key={f.relativePath}
                        onClick={() => !f.isDirectory && handleReadFile(f.relativePath)}
                        className={`flex items-center justify-between px-2 py-1 rounded text-[11px] font-mono cursor-pointer transition-colors ${
                          f.isDirectory
                            ? 'text-cyan-400 font-semibold'
                            : 'text-slate-300 hover:bg-navy-800 hover:text-cyan-300'
                        }`}
                      >
                        <span className="truncate flex items-center gap-1.5">
                          <span>{f.isDirectory ? '📁' : '📄'}</span>
                          <span>{f.relativePath}</span>
                        </span>
                        {!f.isDirectory && f.size > 0 && (
                          <span className="text-[9px] text-slate-500 flex-shrink-0">
                            {f.size < 1024 ? `${f.size} B` : `${Math.round(f.size / 1024)} KB`}
                          </span>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Code Edit / Patch Section */}
              <div className="flex flex-col gap-2 p-3 bg-navy-900/60 rounded-xl border border-navy-700">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-slate-300 uppercase tracking-wider">
                    ✏️ Edit / Patch Code
                  </span>
                  <span className="text-[9px] font-mono text-cyan-400 bg-cyan-500/10 px-1.5 py-0.5 rounded">
                    Requires Approval
                  </span>
                </div>

                <input
                  type="text"
                  value={editFilePath}
                  onChange={(e) => setEditFilePath(e.target.value)}
                  placeholder="Target file (e.g. App.tsx, src/utils.ts)"
                  className="bg-navy-900 border border-navy-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 font-mono focus:outline-none focus:border-cyan-500"
                />

                <textarea
                  rows={4}
                  value={editFileContent}
                  onChange={(e) => setEditFileContent(e.target.value)}
                  placeholder="Code content or patch to write..."
                  className="bg-navy-900 border border-navy-700 rounded-lg p-2 text-xs text-slate-200 font-mono focus:outline-none focus:border-cyan-500 resize-y"
                />

                <button
                  onClick={handleRequestWriteFile}
                  disabled={!editFilePath.trim()}
                  className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-cyan-500 to-blue-600 text-white text-xs font-semibold shadow hover:opacity-90 disabled:opacity-50 transition-all flex items-center justify-center gap-1"
                >
                  <span>💾 Propose Write File</span>
                </button>

                {fileWriteStatus && (
                  <div className="text-[11px] font-mono text-cyan-300 p-2 rounded bg-navy-900 border border-cyan-500/30">
                    {fileWriteStatus}
                  </div>
                )}
              </div>

              {/* Project Commands Section */}
              <div className="flex flex-col gap-2 p-3 bg-navy-900/60 rounded-xl border border-navy-700">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-slate-300 uppercase tracking-wider">
                    ⚙️ Run Project Commands
                  </span>
                  <span className="text-[9px] font-mono text-cyan-400 bg-cyan-500/10 px-1.5 py-0.5 rounded">
                    Requires Approval
                  </span>
                </div>

                {/* Preset command pills */}
                <div className="flex flex-wrap gap-1.5">
                  {['git status', 'npm run build', 'git diff', 'npm test'].map((cmd) => (
                    <button
                      key={cmd}
                      onClick={() => setCustomCommand(cmd)}
                      className={`px-2 py-0.5 rounded text-[10px] font-mono border transition-colors ${
                        customCommand === cmd
                          ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500'
                          : 'bg-navy-900 text-slate-400 border-navy-700 hover:text-slate-200'
                      }`}
                    >
                      {cmd}
                    </button>
                  ))}
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={customCommand}
                    onChange={(e) => setCustomCommand(e.target.value)}
                    placeholder="Enter command (e.g. npm run build)"
                    className="flex-1 bg-navy-900 border border-navy-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 font-mono focus:outline-none focus:border-cyan-500"
                  />
                  <button
                    onClick={() => handleRequestRunCommand(customCommand)}
                    disabled={cmdRunning || !customCommand.trim()}
                    className="px-3 py-1.5 rounded-lg bg-navy-700 hover:bg-cyan-600 text-white text-xs font-semibold border border-navy-600 transition-colors disabled:opacity-50 whitespace-nowrap"
                  >
                    {cmdRunning ? 'Running...' : 'Run ▶'}
                  </button>
                </div>

                {/* Terminal Command Output */}
                {cmdOutput && (
                  <div className="mt-2 p-2.5 rounded-lg bg-black/80 border border-navy-700 flex flex-col gap-1 max-h-40 overflow-y-auto">
                    <div className="flex items-center justify-between text-[10px] font-mono">
                      <span className={cmdOutput.success ? 'text-emerald-400' : 'text-red-400'}>
                        {cmdOutput.success ? 'Command succeeded (exit 0)' : 'Command failed'}
                      </span>
                      <button
                        onClick={() => setCmdOutput(null)}
                        className="text-slate-500 hover:text-slate-300"
                      >
                        Clear
                      </button>
                    </div>
                    {cmdOutput.stdout && (
                      <pre className="text-[10px] font-mono text-slate-300 whitespace-pre-wrap break-words">
                        {cmdOutput.stdout}
                      </pre>
                    )}
                    {cmdOutput.stderr && (
                      <pre className="text-[10px] font-mono text-red-300 whitespace-pre-wrap break-words">
                        {cmdOutput.stderr}
                      </pre>
                    )}
                    {cmdOutput.error && (
                      <pre className="text-[10px] font-mono text-rose-400 whitespace-pre-wrap break-words">
                        {cmdOutput.error}
                      </pre>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ── Modal 1: Explicit Confirmation to Write / Patch File ──────────────── */}
      {showFileConfirmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-navy-800 border border-navy-700 rounded-2xl p-6 max-w-lg w-full flex flex-col gap-4 shadow-2xl"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-400 flex items-center justify-center text-xl">
                ⚠️
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-100">Confirm Disk File Modification</h3>
                <p className="text-xs text-slate-400">Security Gate: User authorization required.</p>
              </div>
            </div>

            <div className="p-3 bg-navy-900 border border-navy-700 rounded-xl flex flex-col gap-2">
              <div className="text-xs font-mono text-cyan-300">
                Target: <span className="text-white font-bold">{editFilePath}</span>
              </div>
              <div className="text-[11px] text-slate-400 font-mono">
                Workspace: {activeWorkspace}
              </div>
              <div className="text-[10px] text-slate-500">Preview:</div>
              <pre className="max-h-36 overflow-y-auto p-2 rounded bg-black/60 text-[10px] font-mono text-slate-300 whitespace-pre-wrap">
                {editFileContent.slice(0, 500) || '(Empty file content)'}
                {editFileContent.length > 500 && '... [truncated]'}
              </pre>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                onClick={() => setShowFileConfirmModal(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-300 hover:bg-navy-700 border border-navy-700 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmWriteFile}
                className="px-5 py-2 rounded-xl text-xs font-semibold bg-gradient-to-r from-amber-500 to-orange-600 text-white shadow-lg shadow-amber-500/20 hover:shadow-amber-500/35 transition-all"
              >
                Approve &amp; Write to Disk
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {/* ── Modal 2: Explicit Confirmation to Run Command ─────────────────────── */}
      {showCmdConfirmModal && pendingCommand && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-navy-800 border border-navy-700 rounded-2xl p-6 max-w-lg w-full flex flex-col gap-4 shadow-2xl"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-cyan-500/20 border border-cyan-500/40 text-cyan-400 flex items-center justify-center text-xl">
                ⚙️
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-100">Confirm Shell Command Execution</h3>
                <p className="text-xs text-slate-400">Security Gate: User authorization required.</p>
              </div>
            </div>

            <div className="p-3 bg-navy-900 border border-navy-700 rounded-xl flex flex-col gap-2">
              <div className="text-xs font-mono text-cyan-300">
                Command: <span className="text-white font-bold">{pendingCommand}</span>
              </div>
              <div className="text-[11px] text-slate-400 font-mono">
                Working Directory: {activeWorkspace}
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                onClick={() => {
                  setShowCmdConfirmModal(false)
                  setPendingCommand(null)
                }}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-300 hover:bg-navy-700 border border-navy-700 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmRunCommand}
                className="px-5 py-2 rounded-xl text-xs font-semibold bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-lg shadow-cyan-500/20 hover:shadow-cyan-500/35 transition-all"
              >
                Approve &amp; Execute Command
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {/* ── Modal 3: File Content Quick Viewer ─────────────────────────────────── */}
      {selectedFileContent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-navy-800 border border-navy-700 rounded-2xl p-6 max-w-2xl w-full flex flex-col gap-4 shadow-2xl max-h-[80vh]"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-lg">📄</span>
                <div>
                  <h3 className="text-xs font-bold text-slate-100 font-mono">{selectedFileContent.path}</h3>
                  <p className="text-[10px] text-slate-400">File viewer from project workspace</p>
                </div>
              </div>
              <button
                onClick={() => setSelectedFileContent(null)}
                className="text-slate-400 hover:text-white text-sm"
              >
                ✕
              </button>
            </div>

            <div className="flex-1 overflow-y-auto bg-black/80 border border-navy-700 rounded-xl p-3">
              <pre className="text-xs font-mono text-slate-200 whitespace-pre-wrap leading-relaxed">
                {selectedFileContent.content}
              </pre>
            </div>

            <div className="flex justify-between items-center gap-2">
              <button
                onClick={() => {
                  setInputMessage(`Please review and explain this file from my workspace: ${selectedFileContent.path}\n\n\`\`\`\n${selectedFileContent.content.slice(0, 1500)}\n\`\`\``)
                  setSelectedFileContent(null)
                }}
                className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-navy-700 hover:bg-cyan-600 text-slate-200 hover:text-white transition-colors"
              >
                💬 Ask AI about this file
              </button>
              <button
                onClick={() => setSelectedFileContent(null)}
                className="px-4 py-1.5 rounded-xl text-xs font-semibold bg-navy-700 hover:bg-navy-600 text-slate-300 transition-colors"
              >
                Close
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </div>
  )
}
