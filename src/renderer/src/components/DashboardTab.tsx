import React, { useState, useRef, useEffect } from 'react'
import { motion } from 'framer-motion'
import tiyanAvatar from '../assets/tiyan-avatar.png'
import { SystemTelemetry, AppSettings } from '@shared/types/dashboard'
import { startVoiceRecording, VoiceRecorderController } from '../utils/audioRecorder'

interface DashboardTabProps {
  telemetry?: SystemTelemetry
  settings?: AppSettings
  onNavigateTab: (tab: string) => void
  onQuickChat: (prompt: string, fromVoice?: boolean) => void
}

interface SegmentedArcGaugeProps {
  value: number
  centerLabel: string
  gradientId: string
  stops: Array<{ offset: string; color: string }>
  centerColor: string
  glowColor: string
}

function SegmentedArcGauge({
  value,
  centerLabel,
  gradientId,
  stops,
  centerColor,
  glowColor
}: SegmentedArcGaugeProps): React.JSX.Element {
  const clamped = Math.max(0, Math.min(100, Math.round(value)))
  const radius = 44
  const circumference = 2 * Math.PI * radius
  const dashOffset = circumference - (clamped / 100) * circumference

  return (
    <div className="relative w-[110px] h-[110px] flex items-center justify-center flex-shrink-0">
      <svg viewBox="0 0 110 110" className="w-[110px] h-[110px]">
        <defs>
          <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
            {stops.map((s, idx) => (
              <stop key={idx} offset={s.offset} stopColor={s.color} />
            ))}
          </linearGradient>
        </defs>

        {/* Outer subtle segmented tick track */}
        <circle
          cx="55"
          cy="55"
          r="51"
          fill="none"
          stroke={`url(#${gradientId})`}
          strokeWidth="1.5"
          strokeDasharray="3 5"
          opacity="0.38"
        />
        {/* Inner segmented background track */}
        <circle
          cx="55"
          cy="55"
          r={radius}
          fill="none"
          stroke="rgba(30, 41, 59, 0.55)"
          strokeWidth="6.5"
          strokeDasharray="9 3"
          transform="rotate(-90 55 55)"
        />
        {/* Active segmented progress ring */}
        <circle
          cx="55"
          cy="55"
          r={radius}
          fill="none"
          stroke={`url(#${gradientId})`}
          strokeWidth="6.5"
          strokeDasharray={`${circumference}`}
          strokeDashoffset={dashOffset}
          strokeLinecap="butt"
          transform="rotate(-90 55 55)"
          style={{
            transition: 'stroke-dashoffset 0.4s ease',
            filter: `drop-shadow(0 0 6px ${glowColor})`
          }}
        />
        {/* Crisp segmented mask overlay */}
        <circle
          cx="55"
          cy="55"
          r={radius}
          fill="none"
          stroke="#060c18"
          strokeWidth="7.5"
          strokeDasharray="2 10"
          strokeDashoffset="1"
          transform="rotate(-90 55 55)"
        />
      </svg>

      <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
        <span className="text-[8px] font-mono uppercase tracking-wider text-slate-400 leading-tight px-2">
          {centerLabel}
        </span>
        <span
          className="text-lg font-mono font-bold leading-tight mt-0.5 tabular-nums"
          style={{ color: centerColor, textShadow: `0 0 10px ${glowColor}` }}
        >
          {clamped}%
        </span>
      </div>
    </div>
  )
}

function buildSparklinePoints(values: number[], width: number, height: number): string {
  if (values.length === 0) return `0,${height / 2} ${width},${height / 2}`
  const maxIdx = Math.max(1, values.length - 1)
  return values
    .map((val, idx) => {
      const x = (idx / maxIdx) * width
      const normalized = Math.max(0, Math.min(100, val)) / 100
      const y = height - 4 - normalized * (height - 8)
      return `${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')
}

const RADIAL_TICKS = Array.from({ length: 48 }, (_, i) => i * 7.5)

export default function DashboardTab({
  telemetry,
  settings,
  onNavigateTab,
  onQuickChat
}: DashboardTabProps): React.JSX.Element {
  const [voiceActive, setVoiceActive] = useState(false)
  const [quickInput, setQuickInput] = useState('')
  const [speechStatus, setSpeechStatus] = useState<string | null>(null)
  const [isSpeaking, setIsSpeaking] = useState(false)
  const [cpuHistory, setCpuHistory] = useState<number[]>([18, 24, 19, 28, 22, 31, 25, 20, 26, 22])
  const [ramHistory, setRamHistory] = useState<number[]>([44, 46, 45, 48, 47, 49, 48, 50, 48, 49])

  const activeRecorderRef = useRef<VoiceRecorderController | null>(null)
  const waveCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const waveStateRef = useRef({ active: false })

  const cpuUsage = telemetry?.cpuUsage ?? 0
  const ramUsage = telemetry?.ramUsage ?? 0
  const ramTotal = telemetry?.ramTotal ?? '8 GB'
  const ollamaOnline = (telemetry?.ollamaStatus ?? 'offline') === 'online'
  const omniRouteOnline = (telemetry?.omniRouteStatus ?? 'offline') === 'online'
  const activeProviderName = (settings?.activeProvider || 'omniroute').toUpperCase()

  useEffect(() => {
    waveStateRef.current.active = voiceActive || isSpeaking
  }, [voiceActive, isSpeaking])

  useEffect(() => {
    setCpuHistory((prev) => [...prev.slice(-11), cpuUsage])
  }, [cpuUsage])

  useEffect(() => {
    setRamHistory((prev) => [...prev.slice(-11), ramUsage])
  }, [ramUsage])

  // Live Neural Waveform Canvas: Cyan, Magenta & Amber Yellow harmonic waves
  useEffect(() => {
    const canvas = waveCanvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let animId = 0
    let width = 0
    let height = 0

    const resize = (): void => {
      const parent = canvas.parentElement
      if (!parent) return
      const rect = parent.getBoundingClientRect()
      const dpr = window.devicePixelRatio || 1
      width = Math.max(120, rect.width)
      height = Math.max(56, rect.height)
      canvas.width = Math.floor(width * dpr)
      canvas.height = Math.floor(height * dpr)
      canvas.style.width = `${width}px`
      canvas.style.height = `${height}px`
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }

    resize()
    window.addEventListener('resize', resize)

    let phase = 0
    let intensity = 0.28

    const draw = (): void => {
      const targetIntensity = waveStateRef.current.active ? 1.0 : 0.34
      intensity += (targetIntensity - intensity) * 0.08
      phase += waveStateRef.current.active ? 0.14 : 0.048

      ctx.clearRect(0, 0, width, height)
      const midY = height / 2

      // Subtle horizon baseline
      ctx.strokeStyle = 'rgba(0, 240, 255, 0.14)'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(0, midY)
      ctx.lineTo(width, midY)
      ctx.stroke()

      const layers = [
        { amp: 15, freq: 0.044, speed: 1.0, color: '#00f0ff', glow: '#00f0ff', alpha: 0.92, lw: 1.8 },
        { amp: 12, freq: 0.068, speed: -1.25, color: '#ec4899', glow: '#ec4899', alpha: 0.78, lw: 1.5 },
        { amp: 9, freq: 0.095, speed: 1.55, color: '#facc15', glow: '#facc15', alpha: 0.65, lw: 1.25 }
      ]

      for (const layer of layers) {
        ctx.save()
        ctx.beginPath()
        ctx.strokeStyle = layer.color
        ctx.globalAlpha = layer.alpha
        ctx.lineWidth = layer.lw
        ctx.shadowColor = layer.glow
        ctx.shadowBlur = 8

        for (let x = 0; x <= width; x += 3) {
          const edgeFade = Math.sin((x / width) * Math.PI)
          const harmonic =
            Math.sin(x * layer.freq + phase * layer.speed) +
            0.42 * Math.cos(x * layer.freq * 1.85 - phase * 1.35)
          const y = midY + harmonic * layer.amp * intensity * edgeFade
          if (x === 0) ctx.moveTo(x, y)
          else ctx.lineTo(x, y)
        }
        ctx.stroke()
        ctx.restore()
      }

      animId = requestAnimationFrame(draw)
    }

    animId = requestAnimationFrame(draw)
    return () => {
      cancelAnimationFrame(animId)
      window.removeEventListener('resize', resize)
    }
  }, [])

  // Continuous MediaRecorder + OmniRoute STT with Web Audio API 1.4s Silence Detection (VAD)
  const handlePushToTalk = async (): Promise<void> => {
    if (voiceActive) {
      setSpeechStatus('⚡ Processing speech...')
      if (activeRecorderRef.current) {
        await activeRecorderRef.current.stop()
      }
      return
    }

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
    setIsSpeaking(false)

    setVoiceActive(true)
    setSpeechStatus('🎙️ Listening... Speak naturally (stops on 1.4s silence)')

    try {
      const recorder = await startVoiceRecording({
        silenceThreshold: 14,
        silenceTimeoutMs: 1400,
        onSpeechDetected: () => setSpeechStatus('🎙️ Voice detected... listening (stops on silence)'),
        onVolumeChange: () => {}
      })
      activeRecorderRef.current = recorder

      const recording = await recorder.resultPromise
      activeRecorderRef.current = null
      setVoiceActive(false)

      if (!recording?.blob || recording.blob.size < 100) {
        setSpeechStatus('ℹ️ No audio captured. Try speaking closer to your mic.')
        return
      }

      setSpeechStatus('⚡ Transcribing audio via OmniRoute...')
      let transcriptionSucceeded = false

      try {
        const arrayBuffer = await recording.blob.arrayBuffer()
        const res = await window.tiyan.voice.transcribe(arrayBuffer, recording.blob.type)
        if (res && res.success && res.text) {
          transcriptionSucceeded = true
          setQuickInput(res.text)
          setSpeechStatus(`Heard: "${res.text}"`)
          onQuickChat(res.text, true)
        }
      } catch (err) {
        console.warn('[Transcription error]:', err)
      }

      if (!transcriptionSucceeded) {
        setSpeechStatus(
          'Voice audio captured! Connect Groq (free Whisper) or local Whisper in OmniRoute /v1/audio/transcriptions to enable speech-to-text.'
        )
      }
    } catch (err: any) {
      activeRecorderRef.current = null
      setVoiceActive(false)
      if (err?.message?.includes('cancelled')) {
        setSpeechStatus(null)
      } else {
        setSpeechStatus(`Microphone notice: ${err?.message || err}`)
      }
    }
  }

  const handleStopSpeaking = (): void => {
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
    setIsSpeaking(false)
  }

  const handleQuickSubmit = (e: React.FormEvent): void => {
    e.preventDefault()
    if (!quickInput.trim()) return
    const prompt = quickInput.trim()
    setSpeechStatus(`Dispatching: "${prompt}"`)
    onQuickChat(prompt, false)
    setQuickInput('')
  }

  // Dynamic CPU spectrum color based on load
  const cpuAccentColor = cpuUsage >= 75 ? '#f97316' : cpuUsage >= 45 ? '#facc15' : '#10b981'
  const cpuGlowColor =
    cpuUsage >= 75
      ? 'rgba(249, 115, 22, 0.55)'
      : cpuUsage >= 45
        ? 'rgba(250, 204, 21, 0.5)'
        : 'rgba(16, 185, 129, 0.55)'

  const ramHigh = ramUsage > 85
  const ramStops = ramHigh
    ? [
        { offset: '0%', color: '#2563eb' },
        { offset: '50%', color: '#c026d3' },
        { offset: '100%', color: '#f97316' }
      ]
    : [
        { offset: '0%', color: '#2563eb' },
        { offset: '100%', color: '#c026d3' }
      ]
  const ramAccentColor = ramHigh ? '#f97316' : '#e879f9'
  const ramGlowColor = ramHigh ? 'rgba(249, 115, 22, 0.55)' : 'rgba(217, 70, 239, 0.55)'

  const cpuSparkPoints = buildSparklinePoints(cpuHistory, 128, 34)
  const ramSparkPoints = buildSparklinePoints(ramHistory, 128, 34)

  const equalizerBars = [
    { h: 38, color: '#00f0ff', glow: 'rgba(0,240,255,0.5)' },
    { h: 74, color: '#d946ef', glow: 'rgba(217,70,239,0.5)' },
    { h: 52, color: '#facc15', glow: 'rgba(250,204,21,0.5)' },
    { h: 90, color: '#f97316', glow: 'rgba(249,115,22,0.5)' },
    { h: 64, color: '#00f0ff', glow: 'rgba(0,240,255,0.5)' },
    { h: 82, color: '#d946ef', glow: 'rgba(217,70,239,0.5)' },
    { h: 48, color: '#facc15', glow: 'rgba(250,204,21,0.5)' },
    { h: 78, color: '#f97316', glow: 'rgba(249,115,22,0.5)' },
    { h: 56, color: '#00f0ff', glow: 'rgba(0,240,255,0.5)' },
    { h: 86, color: '#d946ef', glow: 'rgba(217,70,239,0.5)' }
  ]

  const networkBars = [
    { h: 44, color: '#2563eb' },
    { h: 72, color: '#00f0ff' },
    { h: 58, color: '#10b981' },
    { h: 88, color: '#facc15' },
    { h: 64, color: '#2563eb' },
    { h: 94, color: '#00f0ff' },
    { h: 76, color: '#10b981' },
    { h: 60, color: '#facc15' },
    { h: 84, color: '#2563eb' },
    { h: 70, color: '#00f0ff' },
    { h: 90, color: '#10b981' },
    { h: 66, color: '#facc15' },
    { h: 80, color: '#2563eb' },
    { h: 96, color: '#00f0ff' }
  ]

  return (
    <div className="flex-1 flex flex-col h-full min-h-0 w-full px-5 pt-3.5 pb-2.5 overflow-hidden bg-[#040811] relative select-none">
      {/* Subtle Multi-Spectrum Radial HUD Grid & Deep Obsidian Ambient Glow */}
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.07]"
        style={{
          backgroundImage:
            'linear-gradient(rgba(0, 240, 255, 0.28) 1px, transparent 1px), linear-gradient(90deg, rgba(217, 70, 239, 0.24) 1px, transparent 1px)',
          backgroundSize: '36px 36px',
          maskImage: 'radial-gradient(circle at 50% 45%, black 25%, transparent 85%)',
          WebkitMaskImage: 'radial-gradient(circle at 50% 45%, black 25%, transparent 85%)'
        }}
      />
      <div
        className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[720px] h-[720px] rounded-full blur-3xl opacity-20"
        style={{
          background:
            'radial-gradient(circle, rgba(0,240,255,0.18) 0%, rgba(217,70,239,0.12) 40%, rgba(29,78,216,0.1) 65%, transparent 78%)'
        }}
      />

      {/* 3-Column Symmetrical Multi-Spectrum Jarvis Radial HUD Workspace */}
      <div className="flex-1 min-h-0 flex gap-4 z-10 overflow-hidden">
        {/* ═══ LEFT COLUMN: Color-Coded Telemetry & Provider Health ═══ */}
        <div className="w-[290px] shrink-0 flex flex-col gap-3 min-h-0">
          {/* Top Panel — Circular SVG Arc Gauges (CPU & RAM) */}
          <div className="bg-[#08101e]/80 border border-cyan-500/25 rounded-2xl p-3.5 backdrop-blur-md flex flex-col gap-3 shadow-[0_0_24px_rgba(0,240,255,0.06)]">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-mono font-semibold tracking-widest uppercase text-cyan-300/90">
                CORE TELEMETRY
              </span>
              <span className="text-[9px] font-mono text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 px-2 py-0.5 rounded-full">
                ● LIVE
              </span>
            </div>

            {/* CPU Gauge (Emerald -> Amber Yellow -> Neon Orange) + Yellow-Orange Sparkline */}
            <div className="flex items-center gap-3 bg-[#040811]/70 border border-amber-500/25 rounded-xl p-2">
              <SegmentedArcGauge
                value={cpuUsage}
                centerLabel="CPU USAGE"
                gradientId="cpu-spectrum-grad"
                stops={[
                  { offset: '0%', color: '#10b981' },
                  { offset: '55%', color: '#facc15' },
                  { offset: '100%', color: '#f97316' }
                ]}
                centerColor={cpuAccentColor}
                glowColor={cpuGlowColor}
              />
              <div className="flex-1 min-w-0 flex flex-col gap-1">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-mono text-amber-300/85">LOAD</span>
                  <span className="text-xs font-mono font-bold text-[#facc15] tabular-nums">
                    {cpuUsage}%
                  </span>
                </div>
                <svg viewBox="0 0 128 34" className="w-full h-8 overflow-visible">
                  <defs>
                    <linearGradient id="cpu-spark-grad" x1="0%" y1="0%" x2="100%" y2="0%">
                      <stop offset="0%" stopColor="#facc15" />
                      <stop offset="100%" stopColor="#f97316" />
                    </linearGradient>
                  </defs>
                  <polyline
                    fill="none"
                    stroke="url(#cpu-spark-grad)"
                    strokeWidth="1.8"
                    strokeLinejoin="round"
                    points={cpuSparkPoints}
                    style={{ filter: 'drop-shadow(0 0 4px rgba(249,115,22,0.55))' }}
                  />
                </svg>
                <span className="text-[9px] font-mono text-amber-400/70">Thermal &amp; Clock Sync</span>
              </div>
            </div>

            {/* RAM (8 GB) Gauge (Deep Blue -> Magenta -> Neon Orange if >85%) + Magenta Wave Sparkline */}
            <div className="flex items-center gap-3 bg-[#040811]/70 border border-fuchsia-500/25 rounded-xl p-2">
              <SegmentedArcGauge
                value={ramUsage}
                centerLabel={`RAM (${ramTotal})`}
                gradientId="ram-spectrum-grad"
                stops={ramStops}
                centerColor={ramAccentColor}
                glowColor={ramGlowColor}
              />
              <div className="flex-1 min-w-0 flex flex-col gap-1">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-mono text-fuchsia-300/85">IN USE</span>
                  <span className="text-xs font-mono font-bold text-[#e879f9] tabular-nums">
                    {ramUsage}%
                  </span>
                </div>
                <svg viewBox="0 0 128 34" className="w-full h-8 overflow-visible">
                  <polyline
                    fill="none"
                    stroke={ramHigh ? '#f97316' : '#d946ef'}
                    strokeWidth="1.8"
                    strokeLinejoin="round"
                    points={ramSparkPoints}
                    style={{ filter: 'drop-shadow(0 0 4px rgba(217,70,239,0.55))' }}
                  />
                </svg>
                <span className="text-[9px] font-mono text-fuchsia-400/70">Capacity: {ramTotal}</span>
              </div>
            </div>
          </div>

          {/* Bottom Panel — Provider Health (Deep Green + Emerald) & Multi-Spectrum Mini Telemetry */}
          <div className="bg-[#08101e]/80 border border-emerald-500/25 rounded-2xl p-3.5 backdrop-blur-md flex-1 min-h-0 flex flex-col justify-between gap-2.5 shadow-[0_0_24px_rgba(16,185,129,0.08)]">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-mono font-semibold tracking-widest uppercase text-emerald-300">
                PROVIDER HEALTH
              </span>
              <span className="text-[10px] font-mono text-cyan-300 bg-blue-950/60 border border-blue-500/35 px-2 py-0.5 rounded">
                Win 11 x64
              </span>
            </div>

            <div className="flex flex-col gap-2">
              <div
                className={`flex items-center justify-between rounded-xl px-3 py-2 border ${
                  ollamaOnline
                    ? 'bg-[#065f46]/25 border-emerald-500/40 shadow-[0_0_12px_rgba(34,197,94,0.12)]'
                    : 'bg-rose-950/20 border-rose-500/30'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`w-6 h-6 rounded-full border flex items-center justify-center text-[10px] font-mono shrink-0 ${
                      ollamaOnline
                        ? 'border-[#22c55e] bg-[#065f46]/70 text-emerald-200 shadow-[0_0_10px_rgba(34,197,94,0.5)]'
                        : 'border-rose-400/50 bg-rose-950/50 text-rose-300'
                    }`}
                  >
                    OL
                  </span>
                  <span className="text-[11px] font-medium text-slate-200 truncate">
                    Ollama (Local :11434)
                  </span>
                </div>
                <span
                  className={`flex items-center gap-1.5 text-[10px] font-mono font-semibold uppercase shrink-0 px-2 py-0.5 rounded-full border ${
                    ollamaOnline
                      ? 'text-[#22c55e] bg-[#065f46]/60 border-[#22c55e]/50'
                      : 'text-rose-400 bg-rose-950/50 border-rose-500/40'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      ollamaOnline
                        ? 'bg-[#22c55e] shadow-[0_0_8px_#22c55e]'
                        : 'bg-rose-400 shadow-[0_0_6px_#fb7185]'
                    }`}
                  />
                  {ollamaOnline ? 'ONLINE' : 'OFFLINE'}
                </span>
              </div>

              <div
                className={`flex items-center justify-between rounded-xl px-3 py-2 border ${
                  omniRouteOnline
                    ? 'bg-[#065f46]/25 border-emerald-500/40 shadow-[0_0_12px_rgba(34,197,94,0.12)]'
                    : 'bg-rose-950/20 border-rose-500/30'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`w-6 h-6 rounded-full border flex items-center justify-center text-[10px] font-mono shrink-0 ${
                      omniRouteOnline
                        ? 'border-[#22c55e] bg-[#065f46]/70 text-emerald-200 shadow-[0_0_10px_rgba(34,197,94,0.5)]'
                        : 'border-rose-400/50 bg-rose-950/50 text-rose-300'
                    }`}
                  >
                    OR
                  </span>
                  <span className="text-[11px] font-medium text-slate-200 truncate">
                    OmniRoute (Port :20128)
                  </span>
                </div>
                <span
                  className={`flex items-center gap-1.5 text-[10px] font-mono font-semibold uppercase shrink-0 px-2 py-0.5 rounded-full border ${
                    omniRouteOnline
                      ? 'text-[#22c55e] bg-[#065f46]/60 border-[#22c55e]/50'
                      : 'text-rose-400 bg-rose-950/50 border-rose-500/40'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      omniRouteOnline
                        ? 'bg-[#22c55e] shadow-[0_0_8px_#22c55e]'
                        : 'bg-rose-400 shadow-[0_0_6px_#fb7185]'
                    }`}
                  />
                  {omniRouteOnline ? 'ONLINE' : 'OFFLINE'}
                </span>
              </div>
            </div>

            {/* Compact SYSTEM TELEMETRY footer: Emerald wave + Cyan/Magenta/Yellow/Orange EQ */}
            <div className="pt-2 border-t border-emerald-500/20 flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-[9px] font-mono tracking-wider uppercase text-slate-400">
                <span>SYSTEM TELEMETRY</span>
                <span className="text-[#22c55e]">SPECTRUM SYNC</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="h-7 rounded-lg bg-[#040811]/85 border border-emerald-500/25 px-2 flex items-center">
                  <svg viewBox="0 0 90 22" className="w-full h-5">
                    <path
                      d="M0 11 Q 8 3, 16 11 T 32 11 T 48 11 T 64 11 T 80 11 T 90 11"
                      fill="none"
                      stroke="#22c55e"
                      strokeWidth="1.6"
                      style={{ filter: 'drop-shadow(0 0 4px rgba(34,197,94,0.6))' }}
                    />
                  </svg>
                </div>
                <div className="h-7 rounded-lg bg-[#040811]/85 border border-cyan-500/20 px-2 flex items-end justify-between gap-0.5 py-1.5">
                  {equalizerBars.map((bar, idx) => (
                    <span
                      key={idx}
                      className="flex-1 rounded-sm"
                      style={{
                        height: `${bar.h}%`,
                        backgroundColor: bar.color,
                        boxShadow: `0 0 5px ${bar.glow}`
                      }}
                    />
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ═══ CENTER COLUMN: Multi-Spectrum Radial Hub & Voice/Command Deck ═══ */}
        <div className="flex-1 min-w-0 bg-[#08101e]/55 border border-cyan-500/20 rounded-2xl backdrop-blur-md flex flex-col items-center justify-between py-3 px-4 relative overflow-hidden shadow-[0_0_32px_rgba(29,78,216,0.12)]">
          {/* Top Centered Pill Badge & Heading */}
          <div className="flex flex-col items-center text-center z-10">
            <span className="text-[10px] font-mono font-semibold tracking-[0.22em] uppercase text-[#00f0ff] bg-gradient-to-r from-blue-950/70 via-fuchsia-950/40 to-cyan-950/70 px-3 py-0.5 rounded-full border border-cyan-500/35 shadow-[0_0_12px_rgba(0,240,255,0.2)]">
              ACTIVE PROVIDER: {activeProviderName}
            </span>
            <h2 className="text-xl font-bold text-white tracking-wide mt-1">
              TIYAN AI Companion
            </h2>
          </div>

          {/* Central Segmented Radial Core (280px) + 4 Color-Coded Curved Radial Action Pills */}
          <div className="relative flex items-center justify-center w-full max-w-[560px] h-[282px] z-10 my-auto">
            {/* Top-Left: AI Chat & Tools (Electric Cyan / Deep Blue #0284c7) */}
            <motion.button
              type="button"
              onClick={() => onNavigateTab('chat')}
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.96 }}
              className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#061326]/90 border border-[#0284c7]/80 hover:border-[#00f0ff] text-[11px] font-semibold text-sky-200 hover:text-[#00f0ff] shadow-[0_0_16px_rgba(2,132,199,0.28)] transition-all absolute left-0 top-12 z-20"
            >
              <span className="text-[#00f0ff]">💬</span>
              <span>AI Chat &amp; Tools</span>
            </motion.button>

            {/* Bottom-Left: Memory (Amber Yellow #eab308) */}
            <motion.button
              type="button"
              onClick={() => onNavigateTab('memory')}
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.96 }}
              className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#181304]/90 border border-[#eab308]/75 hover:border-[#facc15] text-[11px] font-semibold text-amber-200 hover:text-[#facc15] shadow-[0_0_16px_rgba(234,179,8,0.25)] transition-all absolute left-4 bottom-12 z-20"
            >
              <span className="text-[#facc15]">💾</span>
              <span>Memory</span>
            </motion.button>

            {/* Top-Right: Models (Magenta #d946ef) */}
            <motion.button
              type="button"
              onClick={() => onNavigateTab('models')}
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.96 }}
              className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#1a0724]/90 border border-[#d946ef]/75 hover:border-[#e879f9] text-[11px] font-semibold text-fuchsia-200 hover:text-[#e879f9] shadow-[0_0_16px_rgba(217,70,239,0.26)] transition-all absolute right-4 top-12 z-20"
            >
              <span className="text-[#e879f9]">🧠</span>
              <span>Models</span>
            </motion.button>

            {/* Bottom-Right: Settings (Neon Orange #f97316) */}
            <motion.button
              type="button"
              onClick={() => onNavigateTab('settings')}
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.96 }}
              className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#1f0c04]/90 border border-[#f97316]/75 hover:border-[#fb923c] text-[11px] font-semibold text-orange-200 hover:text-[#fb923c] shadow-[0_0_16px_rgba(249,115,22,0.26)] transition-all absolute right-0 bottom-12 z-20"
            >
              <span className="text-[#f97316]">⚙️</span>
              <span>Settings</span>
            </motion.button>

            {/* Central 280px Diameter Multi-Spectrum Segmented Radial Core */}
            <div
              onClick={handlePushToTalk}
              title={voiceActive ? 'Click to stop listening' : 'Click core to speak to TIYAN'}
              className="relative w-[280px] h-[280px] flex items-center justify-center cursor-pointer group"
            >
              {/* Static outer curved arc brackets + Magenta & Amber directional triangles */}
              <svg viewBox="0 0 280 280" className="absolute inset-0 w-full h-full pointer-events-none" fill="none">
                <defs>
                  <linearGradient id="core-bracket-left" x1="0%" y1="0%" x2="0%" y2="100%">
                    <stop offset="0%" stopColor="#1d4ed8" />
                    <stop offset="50%" stopColor="#00f0ff" />
                    <stop offset="100%" stopColor="#d946ef" />
                  </linearGradient>
                  <linearGradient id="core-bracket-right" x1="0%" y1="0%" x2="0%" y2="100%">
                    <stop offset="0%" stopColor="#d946ef" />
                    <stop offset="50%" stopColor="#00f0ff" />
                    <stop offset="100%" stopColor="#f97316" />
                  </linearGradient>
                </defs>
                {/* Outer left/right curved arc brackets */}
                <path
                  d="M 52 54 A 126 126 0 0 0 52 226"
                  stroke="url(#core-bracket-left)"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  opacity="0.7"
                />
                <path
                  d="M 228 54 A 126 126 0 0 1 228 226"
                  stroke="url(#core-bracket-right)"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  opacity="0.7"
                />
                {/* Directional Magenta & Amber Yellow triangle indicators */}
                <polygon
                  points="7,140 19,134 19,146"
                  fill="#ec4899"
                  opacity={voiceActive ? '1' : '0.85'}
                  style={{ filter: 'drop-shadow(0 0 6px #ec4899)' }}
                />
                <polygon
                  points="273,140 261,134 261,146"
                  fill="#facc15"
                  opacity={voiceActive ? '1' : '0.85'}
                  style={{ filter: 'drop-shadow(0 0 6px #facc15)' }}
                />
              </svg>

              {/* Outer segmented tick ring: Deep Blue (#1d4ed8) -> Electric Cyan (#00f0ff) + Magenta cardinal nodes */}
              <svg
                viewBox="0 0 260 260"
                className="absolute w-[256px] h-[256px] pointer-events-none animate-spin [animation-duration:28s]"
                fill="none"
              >
                <defs>
                  <linearGradient id="outer-tick-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#1d4ed8" />
                    <stop offset="50%" stopColor="#00f0ff" />
                    <stop offset="100%" stopColor="#1d4ed8" />
                  </linearGradient>
                </defs>
                {RADIAL_TICKS.map((deg) => {
                  const isMajor = deg % 30 === 0
                  const rad = (deg * Math.PI) / 180
                  const rOuter = 124
                  const rInner = isMajor ? 113 : 118
                  const x1 = 130 + rInner * Math.cos(rad)
                  const y1 = 130 + rInner * Math.sin(rad)
                  const x2 = 130 + rOuter * Math.cos(rad)
                  const y2 = 130 + rOuter * Math.sin(rad)
                  return (
                    <line
                      key={deg}
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke="url(#outer-tick-grad)"
                      strokeWidth={isMajor ? '1.8' : '1.0'}
                      opacity={voiceActive ? '0.95' : isMajor ? '0.85' : '0.5'}
                    />
                  )
                })}
                <circle
                  cx="130"
                  cy="130"
                  r="107"
                  stroke="url(#outer-tick-grad)"
                  strokeWidth="1.4"
                  strokeDasharray="34 16 12 18"
                  opacity={voiceActive ? '0.95' : '0.7'}
                />
                {/* Magenta accent nodes at the 4 cardinal points */}
                {[
                  { cx: 130, cy: 6 },
                  { cx: 254, cy: 130 },
                  { cx: 130, cy: 254 },
                  { cx: 6, cy: 130 }
                ].map((pt, idx) => (
                  <circle
                    key={idx}
                    cx={pt.cx}
                    cy={pt.cy}
                    r="3.2"
                    fill="#e879f9"
                    stroke="#d946ef"
                    strokeWidth="1"
                    style={{ filter: 'drop-shadow(0 0 6px #d946ef)' }}
                  />
                ))}
              </svg>

              {/* Counter-rotating inner dashed arc: Magenta (#ec4899) & Amber Yellow (#facc15) */}
              <motion.div
                className="absolute w-[196px] h-[196px] pointer-events-none"
                animate={{
                  rotate: -360,
                  opacity: voiceActive || isSpeaking ? [0.75, 1, 0.75] : 0.85
                }}
                transition={{
                  rotate: { duration: voiceActive ? 9 : 22, repeat: Infinity, ease: 'linear' },
                  opacity: { duration: 1.3, repeat: Infinity, ease: 'easeInOut' }
                }}
              >
                <svg viewBox="0 0 196 196" className="w-full h-full" fill="none">
                  <defs>
                    <linearGradient id="inner-magenta-amber" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#ec4899" />
                      <stop offset="50%" stopColor="#facc15" />
                      <stop offset="100%" stopColor="#ec4899" />
                    </linearGradient>
                  </defs>
                  <circle
                    cx="98"
                    cy="98"
                    r="94"
                    stroke="url(#inner-magenta-amber)"
                    strokeWidth="1.6"
                    strokeDasharray="24 14 8 14"
                    style={{
                      filter:
                        voiceActive || isSpeaking
                          ? 'drop-shadow(0 0 6px rgba(236,72,153,0.7))'
                          : 'drop-shadow(0 0 3px rgba(250,204,21,0.35))'
                    }}
                  />
                  <circle
                    cx="98"
                    cy="98"
                    r="86"
                    stroke="#facc15"
                    strokeWidth="0.8"
                    strokeDasharray="4 10"
                    opacity="0.55"
                  />
                </svg>
              </motion.div>

              {/* 150px Multi-Spectrum Glowing Frame + TIYAN Avatar */}
              <motion.div
                className="relative w-[150px] h-[150px] rounded-full p-[3px] flex items-center justify-center"
                style={{
                  background: voiceActive
                    ? 'linear-gradient(135deg, #f97316 0%, #ec4899 50%, #facc15 100%)'
                    : 'linear-gradient(135deg, #1d4ed8 0%, #00f0ff 45%, #d946ef 100%)'
                }}
                animate={
                  voiceActive
                    ? {
                        scale: [1, 1.04, 1],
                        boxShadow: [
                          '0 0 24px rgba(236, 72, 153, 0.6), 0 0 54px rgba(249, 115, 22, 0.35)',
                          '0 0 40px rgba(0, 240, 255, 0.85), 0 0 78px rgba(236, 72, 153, 0.5)',
                          '0 0 24px rgba(236, 72, 153, 0.6), 0 0 54px rgba(249, 115, 22, 0.35)'
                        ]
                      }
                    : {
                        scale: 1,
                        boxShadow:
                          '0 0 26px rgba(0, 240, 255, 0.32), 0 0 52px rgba(217, 70, 239, 0.18)'
                      }
                }
                transition={voiceActive ? { duration: 1.4, repeat: Infinity, ease: 'easeInOut' } : { duration: 0.3 }}
              >
                <div className="w-full h-full rounded-full overflow-hidden bg-[#040811] relative">
                  <img
                    src={tiyanAvatar}
                    alt="TIYAN AI Core"
                    className="w-full h-full rounded-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                  <div
                    className="pointer-events-none absolute inset-0 rounded-full"
                    style={{ boxShadow: 'inset 0 0 20px rgba(0, 240, 255, 0.25)' }}
                  />
                </div>
              </motion.div>
            </div>
          </div>

          {/* Bottom Voice Activation & Command Input Deck */}
          <div className="w-full max-w-lg z-10 flex flex-col items-center gap-2">
            {speechStatus && (
              <div className="text-[11px] font-mono text-amber-200 bg-[#040811]/90 border border-fuchsia-500/40 px-3.5 py-1 rounded-full max-w-full truncate shadow-[0_0_12px_rgba(217,70,239,0.2)]">
                {speechStatus}
              </div>
            )}

            <div className="flex items-center justify-center gap-2">
              <motion.button
                type="button"
                onClick={handlePushToTalk}
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                className={`flex items-center gap-2 px-5 py-2 rounded-xl font-semibold text-xs text-white transition-all ${
                  voiceActive
                    ? 'bg-gradient-to-r from-[#f97316] via-[#ec4899] to-[#d946ef] shadow-[0_0_26px_rgba(249,115,22,0.65)] animate-pulse border border-orange-300/50'
                    : 'bg-gradient-to-r from-[#1d4ed8] via-[#d946ef] to-[#00f0ff] shadow-[0_0_22px_rgba(217,70,239,0.38)] hover:shadow-[0_0_30px_rgba(0,240,255,0.55)] border border-cyan-300/30'
                }`}
              >
                <span>{voiceActive ? '🎙️ Listening (auto-stops on silence)...' : '🎙️ Speak to Tiyan (Push-to-Talk)'}</span>
              </motion.button>

              {isSpeaking && (
                <button
                  type="button"
                  onClick={handleStopSpeaking}
                  className="px-3 py-2 bg-rose-500/20 border border-rose-500/40 text-rose-300 rounded-xl text-xs font-semibold hover:bg-rose-500/30 transition-colors"
                >
                  Stop ⏹️
                </button>
              )}
            </div>

            <form onSubmit={handleQuickSubmit} className="w-full flex gap-2">
              <input
                type="text"
                value={quickInput}
                onChange={(e) => setQuickInput(e.target.value)}
                placeholder="Ask Tiyan anything or speak via voice..."
                className="flex-1 bg-[#040811]/90 border border-cyan-500/30 rounded-xl px-4 py-2 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-[#00f0ff] focus:shadow-[0_0_16px_rgba(0,240,255,0.2)] transition-all"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-xl text-xs font-bold bg-gradient-to-r from-[#f59e0b] to-[#ea580c] text-slate-950 shadow-[0_0_18px_rgba(249,115,22,0.45)] hover:shadow-[0_0_24px_rgba(245,158,11,0.65)] transition-all shrink-0"
              >
                Send ⚡
              </button>
            </form>
          </div>
        </div>

        {/* ═══ RIGHT COLUMN: Network, Neural Waveform & Color-Coded Quick Skills ═══ */}
        <div className="w-[290px] shrink-0 flex flex-col gap-3 min-h-0">
          {/* Top Panel — SYSTEM STATUS & NETWORK */}
          <div className="bg-[#08101e]/80 border border-blue-500/30 rounded-2xl p-3.5 backdrop-blur-md flex flex-col gap-2.5 shadow-[0_0_24px_rgba(37,99,235,0.08)]">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-mono font-semibold tracking-widest uppercase text-cyan-300/90">
                SYSTEM STATUS &amp; NETWORK
              </span>
              <span className="w-2 h-2 rounded-full bg-[#10b981] shadow-[0_0_8px_#10b981]" />
            </div>

            {/* Multi-Tone Spike/Bar Telemetry Chart (Deep Blue, Cyan, Emerald Green, Amber Yellow) */}
            <div className="h-11 rounded-xl bg-[#040811]/85 border border-cyan-500/20 px-2.5 py-2 flex items-end justify-between gap-1">
              {networkBars.map((bar, idx) => (
                <span
                  key={idx}
                  className="flex-1 rounded-t-sm"
                  style={{
                    height: `${bar.h}%`,
                    backgroundColor: bar.color,
                    boxShadow: `0 0 6px ${bar.color}66`
                  }}
                />
              ))}
            </div>

            {/* Key-Value Telemetry Rows */}
            <div className="flex flex-col gap-1.5 text-[11px]">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Local Host</span>
                <span className="font-mono text-[#00f0ff]">127.0.0.1</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Response Latency</span>
                <span className="font-mono text-[#10b981]">
                  {omniRouteOnline || ollamaOnline ? '~14 ms' : 'Standby'}
                </span>
              </div>
              <div className="flex flex-col gap-1 pt-1">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Memory Buffers</span>
                  <span className="font-mono text-[10px] text-[#facc15]">{ramUsage}%</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <div className="h-1.5 rounded-full bg-slate-800/90 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#065f46] to-[#10b981] transition-all duration-300"
                      style={{ width: `${Math.min(100, Math.max(12, ramUsage))}%` }}
                    />
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-800/90 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#d946ef] to-[#f97316] transition-all duration-300"
                      style={{ width: `${Math.min(100, Math.max(18, Math.round(100 - cpuUsage * 0.4)))}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Middle Panel — Live Multi-Spectrum Neural Waveform */}
          <div className="bg-[#08101e]/80 border border-fuchsia-500/25 rounded-2xl p-3 backdrop-blur-md flex flex-col gap-1.5 shadow-[0_0_24px_rgba(217,70,239,0.08)]">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-mono font-semibold tracking-widest uppercase text-fuchsia-300">
                NEURAL WAVEFORM
              </span>
              <span className="text-[9px] font-mono text-[#facc15]">
                {voiceActive ? 'ACTIVE SIGNAL' : 'TRI-BAND SYNC'}
              </span>
            </div>
            <div className="h-[62px] w-full rounded-xl bg-[#040811]/85 border border-cyan-500/20 overflow-hidden flex items-center justify-center">
              <canvas ref={waveCanvasRef} className="w-full h-full block" />
            </div>
          </div>

          {/* Bottom Panel — QUICK NAVIGATION & SKILLS (Color-Coded 2x2 Grid) */}
          <div className="bg-[#08101e]/80 border border-cyan-500/25 rounded-2xl p-3.5 backdrop-blur-md flex-1 min-h-0 flex flex-col gap-2.5 shadow-[0_0_24px_rgba(0,240,255,0.06)]">
            <span className="text-[10px] font-mono font-semibold tracking-widest uppercase text-slate-300">
              QUICK NAVIGATION &amp; SKILLS
            </span>
            <div className="grid grid-cols-2 gap-2 flex-1 min-h-0">
              {/* 1. Workspace Code Tools (Amber Yellow #eab308) */}
              <button
                type="button"
                onClick={() => onNavigateTab('chat')}
                className="flex flex-col items-start justify-between p-2.5 rounded-xl bg-[#181304]/70 border border-[#eab308]/45 hover:border-[#facc15] hover:bg-amber-500/10 text-left transition-all shadow-[0_0_12px_rgba(234,179,8,0.12)] group"
              >
                <span className="text-base text-[#eab308] drop-shadow-[0_0_6px_rgba(234,179,8,0.65)]">📁</span>
                <span className="text-[11px] font-semibold text-amber-100 group-hover:text-[#facc15] leading-tight">
                  Workspace Code Tools
                </span>
              </button>

              {/* 2. Voice Automation (Magenta #ec4899) */}
              <button
                type="button"
                onClick={() => onNavigateTab('voice')}
                className="flex flex-col items-start justify-between p-2.5 rounded-xl bg-[#1a0717]/70 border border-[#ec4899]/45 hover:border-[#f472b6] hover:bg-pink-500/10 text-left transition-all shadow-[0_0_12px_rgba(236,72,153,0.12)] group"
              >
                <span className="text-base text-[#ec4899] drop-shadow-[0_0_6px_rgba(236,72,153,0.65)]">🎙️</span>
                <span className="text-[11px] font-semibold text-pink-100 group-hover:text-pink-300 leading-tight">
                  Voice Automation
                </span>
              </button>

              {/* 3. SQLite Store (Emerald / Deep Green #10b981) */}
              <button
                type="button"
                onClick={() => onNavigateTab('memory')}
                className="flex flex-col items-start justify-between p-2.5 rounded-xl bg-[#041a13]/75 border border-[#10b981]/45 hover:border-[#22c55e] hover:bg-emerald-500/10 text-left transition-all shadow-[0_0_12px_rgba(16,185,129,0.14)] group"
              >
                <span className="text-base text-[#10b981] drop-shadow-[0_0_6px_rgba(16,185,129,0.65)]">🗄️</span>
                <span className="text-[11px] font-semibold text-emerald-100 group-hover:text-emerald-300 leading-tight">
                  SQLite Store
                </span>
              </button>

              {/* 4. System Modules (Deep Blue / Neon Orange #3b82f6 / #f97316) */}
              <button
                type="button"
                onClick={() => onNavigateTab('status')}
                className="flex flex-col items-start justify-between p-2.5 rounded-xl bg-gradient-to-br from-[#071530]/80 to-[#1f0c04]/70 border border-[#f97316]/45 hover:border-[#3b82f6] hover:from-blue-950/60 hover:to-orange-950/50 text-left transition-all shadow-[0_0_12px_rgba(249,115,22,0.12)] group"
              >
                <span className="text-base text-[#f97316] drop-shadow-[0_0_6px_rgba(59,130,246,0.65)]">🧊</span>
                <span className="text-[11px] font-semibold text-slate-100 group-hover:text-orange-300 leading-tight">
                  System Modules
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Developer Attribution Footer */}
      <footer className="mt-2.5 pt-2 border-t border-cyan-500/15 flex flex-col sm:flex-row items-center justify-between text-xs text-slate-400 gap-2 z-10 flex-shrink-0">
        <div className="flex items-center gap-2 text-slate-500 text-[11px] font-mono">
          <span className="w-1.5 h-1.5 rounded-full bg-cyan-400/80 shadow-[0_0_8px_rgba(6,182,212,0.6)]" />
          <span className="tracking-wider uppercase">TIYAN AI</span>
          <span>&bull;</span>
          <span>Desktop Companion</span>
        </div>
        <div className="flex items-center gap-1.5 text-xs text-slate-400">
          <span>Developed by</span>
          <span className="font-medium text-slate-200">Subhadeep Roy</span>
          <span className="text-cyan-400/90 font-medium">(শুভদীপ রায়)</span>
        </div>
      </footer>
    </div>
  )
}
