import React, { useState, useEffect, useRef, useCallback } from 'react'
import { motion } from 'framer-motion'
import tiyanAvatar from '../assets/tiyan-avatar.png'
import { SystemTelemetry, AppSettings } from '@shared/types/dashboard'
import { startVoiceRecording, VoiceRecorderController } from '../utils/audioRecorder'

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

const HUD_TICKS = Array.from({ length: 36 }, (_, i) => i * 10)

export default function CommandHUD(): React.JSX.Element {
  const [query, setQuery] = useState('')
  const [responseText, setResponseText] = useState('')
  const [statusNotice, setStatusNotice] = useState<string | null>(null)
  const [capturedImage, setCapturedImage] = useState<string | null>(null)
  const [isGenerating, setIsGenerating] = useState(false)
  const [voiceActive, setVoiceActive] = useState(false)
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

  // Focus input when HUD opens, poll telemetry while mounted, handle Escape key
  useEffect(() => {
    inputRef.current?.focus()
    refreshTelemetry()

    const unsubscribeShown = window.tiyan.hud.onShown(() => {
      refreshTelemetry()
      setTimeout(() => inputRef.current?.focus(), 20)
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
      clearInterval(interval)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [refreshTelemetry])

  useEffect(() => {
    responseEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [responseText])

  const sendPrompt = async (promptText: string): Promise<void> => {
    const clean = promptText.trim()
    if (!clean || isGenerating) return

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
      setResponseText(accumulated || fullText || '')

      if (done) {
        setIsGenerating(false)
        setStatusNotice(null)
        cleanup()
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
  }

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
        onVolumeChange: () => {}
      })
      recorderRef.current = recorder

      const recording = await recorder.resultPromise
      recorderRef.current = null
      setVoiceActive(false)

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

          {/* 120px Segmented Rotating Radial Core */}
          <div
            onClick={handleVoiceAction}
            title={voiceActive ? 'Click to stop voice capture' : 'Click to speak to TIYAN'}
            className="relative w-[144px] h-[144px] flex items-center justify-center flex-shrink-0 cursor-pointer group"
          >
            {/* Outer segmented tick-mark HUD ring */}
            <motion.div
              className="absolute inset-0 pointer-events-none"
              animate={{ rotate: 360 }}
              transition={{
                duration: voiceActive ? 8 : 26,
                repeat: Infinity,
                ease: 'linear'
              }}
            >
              <svg viewBox="0 0 144 144" className="w-full h-full" fill="none">
                {HUD_TICKS.map((deg) => {
                  const isMajor = deg % 30 === 0
                  const rad = (deg * Math.PI) / 180
                  const rOuter = 70
                  const rInner = isMajor ? 63 : 66
                  const x1 = 72 + rInner * Math.cos(rad)
                  const y1 = 72 + rInner * Math.sin(rad)
                  const x2 = 72 + rOuter * Math.cos(rad)
                  const y2 = 72 + rOuter * Math.sin(rad)
                  return (
                    <line
                      key={deg}
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke={voiceActive ? '#00f0ff' : isMajor ? '#00f0ff' : '#38bdf8'}
                      strokeWidth={isMajor ? 1.5 : 0.8}
                      opacity={voiceActive ? 0.95 : isMajor ? 0.75 : 0.38}
                    />
                  )
                })}
                <circle
                  cx="72"
                  cy="72"
                  r="60"
                  stroke="#00f0ff"
                  strokeWidth="1.2"
                  strokeDasharray="28 14 10 14"
                  opacity={voiceActive ? 0.95 : 0.6}
                />
              </svg>
            </motion.div>

            {/* Counter-rotating inner segmented accent ring */}
            <motion.div
              className="absolute inset-[10px] pointer-events-none"
              animate={{ rotate: -360 }}
              transition={{
                duration: voiceActive ? 6 : 18,
                repeat: Infinity,
                ease: 'linear'
              }}
            >
              <svg viewBox="0 0 124 124" className="w-full h-full" fill="none">
                <circle
                  cx="62"
                  cy="62"
                  r="59"
                  stroke="url(#hud-inner-ring)"
                  strokeWidth="1.2"
                  strokeDasharray="22 18"
                  opacity={voiceActive ? 0.95 : 0.65}
                />
                <defs>
                  <linearGradient id="hud-inner-ring" x1="0" y1="0" x2="124" y2="124">
                    <stop offset="0%" stopColor="#00f0ff" />
                    <stop offset="50%" stopColor="#8b5cf6" />
                    <stop offset="100%" stopColor="#00f0ff" />
                  </linearGradient>
                </defs>
              </svg>
            </motion.div>

            {/* 120px Circular Avatar Core */}
            <motion.div
              className="relative w-[120px] h-[120px] rounded-full p-[2px] flex items-center justify-center"
              style={{
                background: voiceActive
                  ? 'linear-gradient(135deg, #00f0ff 0%, #22d3ee 50%, #38bdf8 100%)'
                  : 'linear-gradient(135deg, #00f0ff 0%, #0284c7 50%, #8b5cf6 100%)'
              }}
              animate={
                voiceActive
                  ? {
                      scale: [1, 1.04, 1],
                      boxShadow: [
                        '0 0 22px rgba(0, 240, 255, 0.55), 0 0 44px rgba(0, 240, 255, 0.25)',
                        '0 0 36px rgba(0, 240, 255, 0.9), 0 0 68px rgba(0, 240, 255, 0.45)',
                        '0 0 22px rgba(0, 240, 255, 0.55), 0 0 44px rgba(0, 240, 255, 0.25)'
                      ]
                    }
                  : {
                      scale: 1,
                      boxShadow: '0 0 20px rgba(0, 240, 255, 0.28), 0 0 40px rgba(139, 92, 246, 0.14)'
                    }
              }
              transition={
                voiceActive
                  ? { duration: 1.4, repeat: Infinity, ease: 'easeInOut' }
                  : { duration: 0.3 }
              }
            >
              <div className="w-full h-full rounded-full overflow-hidden bg-[#040812] relative">
                <img
                  src={tiyanAvatar}
                  alt="TIYAN Radial Core"
                  className="w-full h-full rounded-full object-cover group-hover:scale-105 transition-transform duration-300"
                />
                {voiceActive && (
                  <div className="absolute inset-0 bg-cyan-400/15 animate-pulse rounded-full pointer-events-none" />
                )}
              </div>
            </motion.div>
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
