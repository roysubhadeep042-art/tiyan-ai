import React, { useState, useEffect, useRef, useCallback } from 'react'
import { motion } from 'framer-motion'
import JarvisOrb3D from './JarvisOrb3D'
import { SystemTelemetry, AppSettings } from '@shared/types/dashboard'
import {
  startVoiceRecording,
  VoiceRecorderController,
  notifyTtsStart,
  notifyTtsEnd
} from '../utils/audioRecorder'

interface RingGaugeProps {
  label: string
  value: number
  color: string
}

function MiniRingGauge({ label, value, color }: RingGaugeProps): React.JSX.Element {
  const clamped = Math.max(0, Math.min(100, Math.round(value)))
  const radius = 12
  const circumference = 2 * Math.PI * radius
  const offset = circumference - (clamped / 100) * circumference

  return (
    <div className="flex items-center gap-2 bg-[#040812]/80 border border-cyan-500/20 rounded-xl px-2.5 py-1">
      <div className="relative w-7 h-7 flex items-center justify-center flex-shrink-0">
        <svg viewBox="0 0 30 30" className="w-7 h-7 -rotate-90">
          <circle
            cx="15"
            cy="15"
            r={radius}
            fill="none"
            stroke="rgba(148, 163, 184, 0.16)"
            strokeWidth="2.5"
          />
          <circle
            cx="15"
            cy="15"
            r={radius}
            fill="none"
            stroke={color}
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            style={{
              transition: 'stroke-dashoffset 0.35s ease',
              filter: `drop-shadow(0 0 4px ${color})`
            }}
          />
        </svg>
        <span className="absolute text-[8px] font-mono font-bold text-slate-200 tabular-nums">
          {clamped}
        </span>
      </div>
      <div className="flex flex-col leading-tight">
        <span className="text-[9px] font-mono uppercase tracking-wider text-slate-400">{label}</span>
        <span className="text-[11px] font-mono font-semibold text-slate-100 tabular-nums">{clamped}%</span>
      </div>
    </div>
  )
}

function readActiveAiConfig(): { provider: 'ollama' | 'omniroute'; model: string } {
  try {
    const raw = localStorage.getItem('tiyan_settings')
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AppSettings>
      const provider: 'ollama' | 'omniroute' = parsed.activeProvider === 'ollama' ? 'ollama' : 'omniroute'
      const model =
        provider === 'ollama'
          ? parsed.ollamaModel || 'qwen2.5-coder:3b'
          : parsed.omniRouteModel || 'tiyan-fast'
      return { provider, model }
    }
  } catch {
    // ignore
  }
  return { provider: 'omniroute', model: 'tiyan-fast' }
}

export default function CommandHUD(): React.JSX.Element {
  const [query, setQuery] = useState('')
  const [responseText, setResponseText] = useState('')
  const [statusNotice, setStatusNotice] = useState<string | null>(null)
  const [capturedImage, setCapturedImage] = useState<string | null>(null)
  const [isGenerating, setIsGenerating] = useState(false)
  const [voiceActive, setVoiceActive] = useState(false)
  const [audioLevel, setAudioLevel] = useState(0)
  const [telemetry, setTelemetry] = useState<SystemTelemetry>({
    cpuUsage: 14,
    ramUsage: 48,
    ramTotal: '8 GB',
    ollamaStatus: 'online',
    omniRouteStatus: 'online'
  })
  const [aiConfig, setAiConfig] = useState<{ provider: 'ollama' | 'omniroute'; model: string }>(() =>
    readActiveAiConfig()
  )

  const inputRef = useRef<HTMLInputElement | null>(null)
  const recorderRef = useRef<VoiceRecorderController | null>(null)
  const responseEndRef = useRef<HTMLDivElement | null>(null)

  const refreshTelemetry = useCallback(async (): Promise<void> => {
    setAiConfig(readActiveAiConfig())
    try {
      const data = await window.tiyan.system.getTelemetry()
      if (data) setTelemetry(data)
    } catch {
      // keep previous telemetry
    }
  }, [])

  const sendPrompt = useCallback(async (promptText: string, fromVoice: boolean = false): Promise<void> => {
    const clean = promptText.trim()
    if (!clean) return

    const cfg = readActiveAiConfig()
    setAiConfig(cfg)
    setCapturedImage(null)
    setStatusNotice(`Routing to ${cfg.provider.toUpperCase()} · ${cfg.model}`)
    setResponseText('')
    setIsGenerating(true)

    let accumulated = ''

    const cleanup = window.tiyan.ai.onStreamChunk(({ chunk, done, error, fullText }) => {
      if (chunk) {
        accumulated += chunk
      }
      if (fullText && !accumulated) {
        accumulated = fullText
      }
      if (error && !accumulated.includes(error)) {
        accumulated += (accumulated ? '\n\n' : '') + `⚠️ Error: ${error}`
      }
      const currentText = accumulated || fullText || ''
      setResponseText(currentText)

      if (done) {
        setIsGenerating(false)
        setStatusNotice(null)
        cleanup()

        if (fromVoice && currentText.trim()) {
          const speechSynth =
            typeof window !== 'undefined'
              ? (window as { speechSynthesis?: SpeechSynthesis }).speechSynthesis
              : undefined
          if (speechSynth) {
            speechSynth.cancel()
            const utterance = new SpeechSynthesisUtterance(currentText)
            utterance.onstart = () => notifyTtsStart()
            utterance.onend = () => notifyTtsEnd()
            utterance.onerror = () => notifyTtsEnd()
            notifyTtsStart()
            speechSynth.speak(utterance)
          }
        }
      }
    })

    try {
      const res = await window.tiyan.ai.chatStream(cfg.provider, cfg.model, [
        { role: 'user', content: clean }
      ])
      if (!res.success) {
        setIsGenerating(false)
        setStatusNotice(null)
        cleanup()
        setResponseText(
          accumulated
            ? `${accumulated}\n\n⚠️ Error: ${res.error || 'Request failed'}`
            : `⚠️ Error: ${res.error || 'Request failed'}`
        )
      } else if (res.text && !accumulated.trim()) {
        setResponseText(res.text)
      }
    } catch (err: any) {
      setIsGenerating(false)
      setStatusNotice(null)
      cleanup()
      setResponseText(`⚠️ Error: ${err?.message || String(err)}`)
    }
  }, [])

  // Focus input when HUD opens, poll telemetry while mounted, handle Escape & Clap-Wake sync
  useEffect(() => {
    inputRef.current?.focus()
    refreshTelemetry()

    const unsubscribeShown = window.tiyan.hud.onShown(() => {
      refreshTelemetry()
      setTimeout(() => inputRef.current?.focus(), 20)
    })

    const unsubscribeVoiceSync = window.tiyan.hud.onVoiceSync((payload) => {
      if (typeof payload.voiceActive === 'boolean') {
        setVoiceActive(payload.voiceActive)
      }
      if (payload.statusNotice !== undefined) {
        setStatusNotice(payload.statusNotice)
      }
      if (typeof payload.transcript === 'string') {
        setQuery(payload.transcript)
      }
      if (payload.submitPrompt) {
        setQuery('')
        void sendPrompt(payload.submitPrompt, true)
      }
    })

    const interval = setInterval(refreshTelemetry, 5000)

    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault()
        window.tiyan.hud.hide()
      }
    }
    window.addEventListener('keydown', onKeyDown)

    return () => {
      unsubscribeShown()
      unsubscribeVoiceSync()
      clearInterval(interval)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [refreshTelemetry, sendPrompt])

  useEffect(() => {
    responseEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [responseText])

  const handleSubmit = (e: React.FormEvent): void => {
    e.preventDefault()
    if (!query.trim() || isGenerating) return
    const promptToSend = query
    setQuery('')
    void sendPrompt(promptToSend)
  }

  const handleVoiceAction = async (): Promise<void> => {
    if (voiceActive) {
      setStatusNotice('⚡ Processing voice audio...')
      if (recorderRef.current) {
        await recorderRef.current.stop()
      }
      return
    }

    setVoiceActive(true)
    setCapturedImage(null)
    setStatusNotice('🎙️ Listening... Speak naturally (auto-stops on silence)')

    try {
      const recorder = await startVoiceRecording({
        silenceThreshold: 14,
        silenceTimeoutMs: 1400,
        onSpeechDetected: () => setStatusNotice('🎙️ Voice detected... listening'),
        onVolumeChange: (vol) => setAudioLevel(Math.min(1, vol / 45))
      })
      recorderRef.current = recorder

      const recording = await recorder.resultPromise
      recorderRef.current = null
      setVoiceActive(false)
      setAudioLevel(0)

      if (!recording?.blob || recording.blob.size < 100) {
        setStatusNotice('ℹ️ No audio captured. Try again closer to the mic.')
        return
      }

      setStatusNotice('⚡ Transcribing via OmniRoute STT...')
      const buffer = await recording.blob.arrayBuffer()
      const res = await window.tiyan.voice.transcribe(buffer, recording.blob.type)

      if (res?.success && res.text) {
        setQuery(res.text)
        setStatusNotice(`Heard: "${res.text}"`)
        void sendPrompt(res.text)
        setQuery('')
      } else {
        setStatusNotice(res?.error || 'STT unavailable — check OmniRoute transcription setup.')
      }
    } catch (err: any) {
      recorderRef.current = null
      setVoiceActive(false)
      setAudioLevel(0)
      setStatusNotice(`Microphone notice: ${err?.message || String(err)}`)
    }
  }

  const handleClipboardAction = async (): Promise<void> => {
    try {
      const text = await window.tiyan.tools.readClipboard()
      setCapturedImage(null)
      if (text && text.trim()) {
        setQuery(text.trim())
        setStatusNotice(`📋 Loaded ${text.trim().length} chars from clipboard`)
        inputRef.current?.focus()
      } else {
        setStatusNotice('📋 Clipboard is currently empty.')
      }
    } catch (err: any) {
      setStatusNotice(`Clipboard error: ${err?.message || String(err)}`)
    }
  }

  const handleScreenAction = async (): Promise<void> => {
    setStatusNotice('📸 Capturing active display...')
    try {
      const res = await window.tiyan.hud.captureScreen()
      if (res.success && res.dataUrl) {
        setCapturedImage(res.dataUrl)
        setResponseText('')
        setStatusNotice(`📸 Screen captured (${res.width}×${res.height}) & copied to clipboard`)
      } else {
        setStatusNotice(`📸 Capture notice: ${res.error || 'Unable to capture screen'}`)
      }
    } catch (err: any) {
      setStatusNotice(`Capture error: ${err?.message || String(err)}`)
    }
  }

  const handleFocusDashboard = (): void => {
    void window.tiyan.hud.focusMain()
  }

  const activeStatus =
    aiConfig.provider === 'ollama' ? telemetry.ollamaStatus : telemetry.omniRouteStatus
  const activeProviderLabel = aiConfig.provider === 'ollama' ? 'Ollama' : 'OmniRoute'

  // Curved arc offsets hugging the right side of the 120px radial core
  const quickActions = [
    { id: 'voice', icon: '🎤', label: voiceActive ? 'Stop Mic' : 'Voice', offsetClass: 'translate-x-0', onClick: handleVoiceAction, highlight: voiceActive },
    { id: 'clipboard', icon: '📋', label: 'Clipboard', offsetClass: 'translate-x-4', onClick: handleClipboardAction, highlight: false },
    { id: 'screen', icon: '📸', label: 'Screen', offsetClass: 'translate-x-4', onClick: handleScreenAction, highlight: false },
    { id: 'dashboard', icon: '📊', label: 'Full Dashboard', offsetClass: 'translate-x-0', onClick: handleFocusDashboard, highlight: false }
  ]

  return (
    <div className="w-screen h-screen p-2.5 flex items-center justify-center bg-transparent select-none">
      <div className="w-full h-full bg-[#080d17]/95 backdrop-blur-xl border border-cyan-500/30 rounded-2xl shadow-[0_0_40px_rgba(0,240,255,0.18)] flex items-stretch overflow-hidden relative">
        {/* Subtle HUD Grid Overlay */}
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.06]"
          style={{
            backgroundImage:
              'linear-gradient(rgba(0, 240, 255, 0.35) 1px, transparent 1px), linear-gradient(90deg, rgba(0, 240, 255, 0.35) 1px, transparent 1px)',
            backgroundSize: '28px 28px'
          }}
        />

        {/* LEFT PANEL: Radial Core + Curved Quick-Action Arc */}
        <div className="relative w-[305px] flex-shrink-0 flex items-center pl-4 pr-2 border-r border-cyan-500/15 z-10">
          {/* Decorative Right-Arc Connector Curve */}
          <svg
            viewBox="0 0 110 260"
            className="pointer-events-none absolute left-[118px] top-1/2 -translate-y-1/2 w-[110px] h-[260px]"
            fill="none"
          >
            <path
              d="M 10 26 Q 74 130 10 234"
              stroke="url(#hud-arc-grad)"
              strokeWidth="1.2"
              strokeDasharray="4 4"
              opacity="0.55"
            />
            <defs>
              <linearGradient id="hud-arc-grad" x1="10" y1="26" x2="10" y2="234" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#00f0ff" stopOpacity="0.2" />
                <stop offset="50%" stopColor="#00f0ff" stopOpacity="0.9" />
                <stop offset="100%" stopColor="#8b5cf6" stopOpacity="0.2" />
              </linearGradient>
            </defs>
          </svg>

          {/* 144px 3D Interactive Radial Core */}
          <div className="flex-shrink-0 flex items-center justify-center">
            <JarvisOrb3D
              state={voiceActive ? 'listening' : isGenerating ? 'processing' : 'idle'}
              audioLevel={audioLevel}
              size={144}
              onClick={handleVoiceAction}
              title={voiceActive ? 'Click to stop voice capture' : 'Drag to rotate 360° • Click to speak'}
            />
          </div>

          {/* Curved Quick-Action Arc Pills */}
          <div className="flex flex-col justify-center gap-3.5 ml-1.5 z-10">
            {quickActions.map((act) => (
              <motion.button
                key={act.id}
                type="button"
                onClick={act.onClick}
                whileHover={{ scale: 1.04 }}
                whileTap={{ scale: 0.96 }}
                className={`${act.offsetClass} flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-medium border backdrop-blur-md transition-all whitespace-nowrap ${
                  act.highlight
                    ? 'bg-cyan-500/25 border-[#00f0ff] text-cyan-200 shadow-[0_0_16px_rgba(0,240,255,0.45)]'
                    : 'bg-[#0b1322]/90 border-cyan-500/25 text-slate-200 hover:border-[#00f0ff]/70 hover:text-cyan-200 hover:bg-cyan-500/10 shadow-[0_0_12px_rgba(0,240,255,0.08)]'
                }`}
              >
                <span className="text-xs">{act.icon}</span>
                <span>{act.label}</span>
              </motion.button>
            ))}
          </div>
        </div>

        {/* RIGHT PANEL: Telemetry + Command Bar + Scrollable Preview */}
        <div className="flex-1 min-w-0 flex flex-col p-4 gap-2.5 z-10">
          {/* Top Mini Circular Ring Gauges & Provider Status */}
          <div className="flex items-center justify-between gap-2 flex-shrink-0">
            <div className="flex items-center gap-2">
              <MiniRingGauge label="CPU" value={telemetry.cpuUsage} color="#00f0ff" />
              <MiniRingGauge label="RAM" value={telemetry.ramUsage} color="#8b5cf6" />

              <div className="flex items-center gap-1.5 bg-[#040812]/80 border border-cyan-500/20 rounded-xl px-2.5 py-1.5">
                <span
                  className={`w-2 h-2 rounded-full ${
                    activeStatus === 'online'
                      ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]'
                      : 'bg-rose-400 shadow-[0_0_6px_#fb7185]'
                  }`}
                />
                <div className="flex flex-col leading-none">
                  <span className="text-[10px] font-semibold text-slate-200">{activeProviderLabel}</span>
                  <span className="text-[9px] font-mono text-cyan-400/90 truncate max-w-[92px]">
                    {aiConfig.model}
                  </span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => window.tiyan.hud.hide()}
              title="Close Command HUD (Esc)"
              className="px-2 py-1 rounded-lg text-[10px] font-mono text-slate-400 hover:text-cyan-300 bg-[#040812]/70 border border-slate-700/60 hover:border-cyan-500/40 transition-colors"
            >
              ESC
            </button>
          </div>

          {/* Glowing Command Input Bar */}
          <form onSubmit={handleSubmit} className="flex items-center gap-2 flex-shrink-0">
            <div className="relative flex-1">
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Ask TIYAN anything or press Mic..."
                disabled={isGenerating}
                className="w-full bg-[#040812]/90 border border-cyan-500/35 rounded-xl pl-3.5 pr-10 py-2.5 text-xs text-slate-100 placeholder-slate-400/80 focus:outline-none focus:border-[#00f0ff] focus:shadow-[0_0_20px_rgba(0,240,255,0.25)] transition-all"
              />
              <button
                type="button"
                onClick={handleVoiceAction}
                title="Voice Input"
                className={`absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 rounded-lg flex items-center justify-center text-xs transition-colors ${
                  voiceActive
                    ? 'bg-cyan-500/30 text-[#00f0ff]'
                    : 'text-slate-400 hover:text-cyan-300 hover:bg-cyan-500/10'
                }`}
              >
                🎤
              </button>
            </div>

            <button
              type="submit"
              disabled={isGenerating || !query.trim()}
              className="px-3.5 py-2.5 rounded-xl text-xs font-semibold bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-[0_0_16px_rgba(0,240,255,0.28)] hover:shadow-[0_0_22px_rgba(0,240,255,0.45)] disabled:opacity-45 transition-all flex-shrink-0"
            >
              {isGenerating ? '...' : '⚡'}
            </button>
          </form>

          {/* Compact Scrollable Response Preview Area */}
          <div className="flex-1 min-h-0 overflow-y-auto rounded-xl bg-[#040812]/75 border border-cyan-500/15 px-3.5 py-2.5 text-xs text-slate-200 leading-relaxed select-text">
            {statusNotice && (
              <div className="text-[10px] font-mono text-cyan-300/90 mb-1.5 flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-[#00f0ff] inline-block" />
                <span>{statusNotice}</span>
              </div>
            )}

            {capturedImage && (
              <div className="mt-1 flex items-center gap-3">
                <img
                  src={capturedImage}
                  alt="Captured Display"
                  className="h-24 rounded-lg border border-cyan-500/30 object-contain bg-black/50"
                />
                <div className="text-[11px] text-slate-400">
                  Screenshot saved to clipboard. You can paste it anywhere or ask TIYAN in the main dashboard.
                </div>
              </div>
            )}

            {responseText ? (
              <div className="whitespace-pre-wrap break-words text-slate-200">
                {responseText}
                <div ref={responseEndRef} />
              </div>
            ) : !capturedImage && !statusNotice ? (
              <div className="h-full flex flex-col items-center justify-center text-center text-slate-500 gap-1">
                <div className="text-[11px] text-slate-400">
                  TIYAN Floating Command HUD · v3.2.0
                </div>
                <div className="text-[10px] font-mono text-slate-500">
                  Press Enter to send • Alt+Space to toggle • Esc to hide
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  )
}
