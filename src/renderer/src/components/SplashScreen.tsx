import React, { useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import tiyanAvatar from '../assets/tiyan-avatar.png'

interface SplashScreenProps {
  onFinished: () => void
}

interface ParticleConfig {
  id: number
  leftPercent: number
  size: number
  duration: number
  delay: number
  driftX: number
}

const PARTICLES: ParticleConfig[] = [
  { id: 0, leftPercent: 18, size: 2.5, duration: 3.4, delay: 0.0, driftX: -8 },
  { id: 1, leftPercent: 28, size: 3.0, duration: 2.9, delay: 0.5, driftX: 6 },
  { id: 2, leftPercent: 37, size: 2.0, duration: 3.8, delay: 1.1, driftX: -5 },
  { id: 3, leftPercent: 45, size: 3.5, duration: 3.1, delay: 0.2, driftX: 9 },
  { id: 4, leftPercent: 52, size: 2.5, duration: 2.7, delay: 0.9, driftX: -7 },
  { id: 5, leftPercent: 60, size: 3.0, duration: 3.6, delay: 0.4, driftX: 5 },
  { id: 6, leftPercent: 68, size: 2.0, duration: 3.2, delay: 1.4, driftX: -6 },
  { id: 7, leftPercent: 76, size: 3.0, duration: 2.8, delay: 0.7, driftX: 8 },
  { id: 8, leftPercent: 83, size: 2.5, duration: 3.5, delay: 1.2, driftX: -4 },
  { id: 9, leftPercent: 33, size: 2.0, duration: 3.3, delay: 1.7, driftX: 4 },
  { id: 10, leftPercent: 56, size: 2.5, duration: 3.0, delay: 1.9, driftX: -9 },
  { id: 11, leftPercent: 71, size: 2.0, duration: 3.7, delay: 0.3, driftX: 7 }
]

const FILL_DURATION_MS = 3200
const HOLD_DURATION_MS = 600
const EXIT_DURATION_MS = 500

export default function SplashScreen({ onFinished }: SplashScreenProps): React.JSX.Element {
  const [progress, setProgress] = useState(0)
  const [isExiting, setIsExiting] = useState(false)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const onFinishedRef = useRef(onFinished)

  useEffect(() => {
    onFinishedRef.current = onFinished
  }, [onFinished])

  // Smooth 0% -> 100% progress over 3.2s, 600ms hold, 0.5s scale-up fade-out
  useEffect(() => {
    let rafId = 0
    let holdTimer: ReturnType<typeof setTimeout> | null = null
    let exitTimer: ReturnType<typeof setTimeout> | null = null
    let finished = false
    let completionStarted = false
    const startTime = performance.now()

    const finishOnce = (): void => {
      if (finished) return
      finished = true
      onFinishedRef.current()
    }

    const triggerExitSequence = (): void => {
      if (completionStarted) return
      completionStarted = true
      setProgress(100)
      holdTimer = setTimeout(() => {
        setIsExiting(true)
        exitTimer = setTimeout(finishOnce, EXIT_DURATION_MS)
      }, HOLD_DURATION_MS)
    }

    const tick = (now: number): void => {
      const elapsed = Math.max(0, now - startTime)
      const rawRatio = Math.max(0, Math.min(1, elapsed / FILL_DURATION_MS))
      // Subtle easeInOutCubic curve for fluid progress feel
      const eased =
        rawRatio < 0.5
          ? 4 * rawRatio * rawRatio * rawRatio
          : 1 - Math.pow(-2 * rawRatio + 2, 3) / 2
      const nextProgress = Math.min(100, Math.round(eased * 100))
      setProgress(nextProgress)

      if (rawRatio < 1) {
        rafId = requestAnimationFrame(tick)
      } else {
        triggerExitSequence()
      }
    }

    rafId = requestAnimationFrame(tick)
    // Backup timer in case requestAnimationFrame is throttled when the Electron window is unfocused
    const safetyTimer = setTimeout(triggerExitSequence, FILL_DURATION_MS + 100)

    return () => {
      cancelAnimationFrame(rafId)
      clearTimeout(safetyTimer)
      if (holdTimer) clearTimeout(holdTimer)
      if (exitTimer) clearTimeout(exitTimer)
    }
  }, [])

  // HTML5 <canvas> horizontal cyan (#00f0ff) sine-wave ribbons extending left and right
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let animId = 0
    let width = 0
    let height = 0

    const resize = (): void => {
      const parent = canvas.parentElement
      const rect = parent ? parent.getBoundingClientRect() : { width: window.innerWidth, height: 260 }
      const dpr = window.devicePixelRatio || 1
      width = rect.width
      height = rect.height
      canvas.width = Math.max(1, Math.floor(width * dpr))
      canvas.height = Math.max(1, Math.floor(height * dpr))
      canvas.style.width = `${width}px`
      canvas.style.height = `${height}px`
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }

    resize()
    window.addEventListener('resize', resize)

    const waves = [
      { amplitude: 22, frequency: 0.011, speed: 0.024, phase: 0.0, lineWidth: 1.8, alpha: 0.55 },
      { amplitude: 15, frequency: 0.017, speed: -0.019, phase: 1.4, lineWidth: 1.25, alpha: 0.38 },
      { amplitude: 28, frequency: 0.008, speed: 0.014, phase: 2.8, lineWidth: 1.0, alpha: 0.24 },
      { amplitude: 10, frequency: 0.023, speed: 0.031, phase: 4.1, lineWidth: 0.9, alpha: 0.28 }
    ]

    let time = 0

    const render = (): void => {
      time += 1
      ctx.clearRect(0, 0, width, height)

      const centerY = height / 2
      const centerX = width / 2

      for (const w of waves) {
        ctx.save()
        ctx.beginPath()

        const grad = ctx.createLinearGradient(0, centerY, width, centerY)
        grad.addColorStop(0, 'rgba(0, 240, 255, 0)')
        grad.addColorStop(0.18, `rgba(0, 240, 255, ${w.alpha * 0.7})`)
        grad.addColorStop(0.36, `rgba(0, 240, 255, ${w.alpha})`)
        grad.addColorStop(0.5, `rgba(0, 240, 255, ${w.alpha * 0.25})`)
        grad.addColorStop(0.64, `rgba(0, 240, 255, ${w.alpha})`)
        grad.addColorStop(0.82, `rgba(0, 240, 255, ${w.alpha * 0.7})`)
        grad.addColorStop(1, 'rgba(0, 240, 255, 0)')

        ctx.strokeStyle = grad
        ctx.lineWidth = w.lineWidth
        ctx.shadowColor = '#00f0ff'
        ctx.shadowBlur = 10

        const step = 4
        for (let x = 0; x <= width; x += step) {
          // Taper slightly near screen edges while keeping fluent horizontal ribbons
          const distFromCenter = Math.abs(x - centerX) / Math.max(1, centerX)
          const envelope = Math.max(0.15, Math.sin(Math.min(1, distFromCenter) * Math.PI * 0.85) + 0.35)
          const y =
            centerY +
            Math.sin(x * w.frequency + time * w.speed + w.phase) * w.amplitude * Math.min(1, envelope) * 0.85 +
            Math.cos(x * w.frequency * 0.5 - time * w.speed * 0.7) * (w.amplitude * 0.25)

          if (x === 0) {
            ctx.moveTo(x, y)
          } else {
            ctx.lineTo(x, y)
          }
        }

        ctx.stroke()
        ctx.restore()
      }

      animId = requestAnimationFrame(render)
    }

    animId = requestAnimationFrame(render)

    return () => {
      cancelAnimationFrame(animId)
      window.removeEventListener('resize', resize)
    }
  }, [])

  const isInitialized = progress >= 100

  let statusMessage = 'INITIALIZING NEURAL CORE...'
  if (progress >= 100) {
    statusMessage = 'STATUS: SYSTEM INITIALIZED'
  } else if (progress >= 70) {
    statusMessage = 'VERIFYING SECURE CONTAINMENT...'
  } else if (progress >= 35) {
    statusMessage = 'SYNCING MULTI-MODEL ROUTING...'
  }

  return (
    <motion.div
      initial={{ opacity: 1, scale: 1 }}
      animate={
        isExiting
          ? { opacity: 0, scale: 1.06 }
          : { opacity: 1, scale: 1 }
      }
      transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
      className={`fixed inset-0 z-50 flex flex-col items-center justify-between px-6 py-10 overflow-hidden select-none ${
        isExiting ? 'pointer-events-none' : ''
      }`}
      style={{
        background: 'radial-gradient(circle at 50% 42%, #080d17 0%, #050911 55%, #03060c 100%)'
      }}
    >
      {/* Faint radial grid vignette */}
      <div
        className="pointer-events-none absolute inset-0 opacity-10"
        style={{
          backgroundImage:
            'linear-gradient(rgba(0, 240, 255, 0.28) 1px, transparent 1px), linear-gradient(90deg, rgba(0, 240, 255, 0.28) 1px, transparent 1px)',
          backgroundSize: '42px 42px',
          maskImage: 'radial-gradient(circle at 50% 44%, rgba(0,0,0,1) 18%, rgba(0,0,0,0.35) 55%, transparent 82%)',
          WebkitMaskImage:
            'radial-gradient(circle at 50% 44%, rgba(0,0,0,1) 18%, rgba(0,0,0,0.35) 55%, transparent 82%)'
        }}
      />

      {/* Ambient cyan/violet radial aura */}
      <div
        className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-[58%] w-[520px] h-[520px] rounded-full blur-3xl opacity-30"
        style={{
          background:
            'radial-gradient(circle, rgba(0,240,255,0.22) 0%, rgba(139,92,246,0.16) 45%, transparent 72%)'
        }}
      />

      {/* Top spacer to vertically balance centered hero and bottom progress */}
      <div className="h-4 flex-shrink-0" />

      {/* Center Stage: Horizontal Canvas Waveforms + Emblem + Typography */}
      <div className="relative flex flex-col items-center justify-center w-full z-10">
        {/* Horizontal HTML5 Canvas Sine-Wave Ribbons */}
        <div className="pointer-events-none absolute left-0 right-0 top-[140px] -translate-y-1/2 h-[240px] w-full">
          <canvas ref={canvasRef} className="w-full h-full block" />
        </div>

        {/* Central Avatar Emblem Container */}
        <div className="relative flex items-center justify-center w-[280px] h-[280px]">
          {/* Subtle upward-drifting cyan particles */}
          <div className="pointer-events-none absolute inset-0 overflow-visible">
            {PARTICLES.map((p) => (
              <motion.span
                key={p.id}
                className="absolute rounded-full bg-[#00f0ff]"
                style={{
                  left: `${p.leftPercent}%`,
                  bottom: '22%',
                  width: `${p.size}px`,
                  height: `${p.size}px`,
                  boxShadow: '0 0 8px rgba(0, 240, 255, 0.85)'
                }}
                initial={{ y: 12, x: 0, opacity: 0 }}
                animate={{
                  y: [12, -110],
                  x: [0, p.driftX, p.driftX * 0.5],
                  opacity: [0, 0.85, 0.5, 0]
                }}
                transition={{
                  duration: p.duration,
                  delay: p.delay,
                  repeat: Infinity,
                  ease: 'easeOut'
                }}
              />
            ))}
          </div>

          {/* Outer counter-rotating thin wireframe arc 1 (clockwise) */}
          <motion.div
            className="absolute w-[262px] h-[262px] pointer-events-none"
            animate={{ rotate: 360 }}
            transition={{ duration: 28, repeat: Infinity, ease: 'linear' }}
          >
            <svg viewBox="0 0 262 262" className="w-full h-full" fill="none">
              <circle
                cx="131"
                cy="131"
                r="128"
                stroke="url(#splash-arc-outer)"
                strokeWidth="1"
                strokeDasharray="68 24 14 28"
                opacity="0.7"
              />
              <circle
                cx="131"
                cy="131"
                r="122"
                stroke="#00f0ff"
                strokeWidth="0.6"
                strokeDasharray="4 16"
                opacity="0.35"
              />
              <defs>
                <linearGradient id="splash-arc-outer" x1="0" y1="0" x2="262" y2="262">
                  <stop offset="0%" stopColor="#00f0ff" stopOpacity="0.9" />
                  <stop offset="50%" stopColor="#8b5cf6" stopOpacity="0.65" />
                  <stop offset="100%" stopColor="#00f0ff" stopOpacity="0.9" />
                </linearGradient>
              </defs>
            </svg>
          </motion.div>

          {/* Inner counter-rotating thin wireframe arc 2 (counter-clockwise) */}
          <motion.div
            className="absolute w-[230px] h-[230px] pointer-events-none"
            animate={{ rotate: -360 }}
            transition={{ duration: 20, repeat: Infinity, ease: 'linear' }}
          >
            <svg viewBox="0 0 230 230" className="w-full h-full" fill="none">
              <circle
                cx="115"
                cy="115"
                r="112"
                stroke="url(#splash-arc-inner)"
                strokeWidth="1"
                strokeDasharray="42 18 8 22"
                opacity="0.75"
              />
              <defs>
                <linearGradient id="splash-arc-inner" x1="230" y1="0" x2="0" y2="230">
                  <stop offset="0%" stopColor="#a855f7" stopOpacity="0.85" />
                  <stop offset="50%" stopColor="#00f0ff" stopOpacity="0.85" />
                  <stop offset="100%" stopColor="#8b5cf6" stopOpacity="0.4" />
                </linearGradient>
              </defs>
            </svg>
          </motion.div>

          {/* 200px circular glowing cyan/violet sci-fi ring + humanoid avatar */}
          <motion.div
            className="relative w-[200px] h-[200px] rounded-full p-[2.5px] flex items-center justify-center"
            style={{
              background: 'linear-gradient(135deg, #00f0ff 0%, #38bdf8 40%, #8b5cf6 80%, #00f0ff 100%)',
              boxShadow:
                '0 0 32px rgba(0, 240, 255, 0.35), 0 0 64px rgba(139, 92, 246, 0.22), inset 0 0 18px rgba(0, 240, 255, 0.28)'
            }}
            initial={{ scale: 0.92, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.6, ease: 'easeOut' }}
          >
            <div className="relative w-full h-full rounded-full overflow-hidden bg-[#050911]">
              <img
                src={tiyanAvatar}
                alt="TIYAN AI Emblem"
                className="w-full h-full rounded-full object-cover"
              />
              {/* Subtle sci-fi inner rim vignette */}
              <div
                className="pointer-events-none absolute inset-0 rounded-full"
                style={{
                  boxShadow: 'inset 0 0 24px rgba(0, 240, 255, 0.28)'
                }}
              />
            </div>
          </motion.div>
        </div>

        {/* Centered Typography below Emblem */}
        <motion.div
          className="mt-4 flex flex-col items-center text-center gap-2"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.15, ease: 'easeOut' }}
        >
          <div className="text-xs tracking-[0.35em] text-sky-400 font-medium uppercase">
            WELCOME TO TIYAN AI
          </div>

          <h1 className="text-5xl font-bold tracking-[0.18em] leading-none my-1">
            <span className="text-white">TIYAN </span>
            <span
              className="text-[#00f0ff]"
              style={{
                textShadow: '0 0 22px rgba(0, 240, 255, 0.65), 0 0 46px rgba(0, 240, 255, 0.25)'
              }}
            >
              AI
            </span>
          </h1>

          <div className="text-xs tracking-[0.25em] text-slate-400 font-mono uppercase mt-1">
            VERSION 3.2 // ZERO-G ENGINE
          </div>

          <div className="text-xs tracking-[0.2em] text-slate-400/80 uppercase">
            YOUR PERSONAL AI COMPANION
          </div>
        </motion.div>
      </div>

      {/* Bottom-centered minimal progress bar */}
      <div className="w-full max-w-md mx-auto flex flex-col gap-2.5 z-10 mb-2">
        <div className="flex items-center justify-between text-[11px] font-mono tracking-wider">
          <div className="flex items-center gap-2 text-slate-300">
            {isInitialized && (
              <span
                className="w-2 h-2 rounded-full bg-emerald-400 inline-block"
                style={{ boxShadow: '0 0 8px rgba(52, 211, 153, 0.9)' }}
              />
            )}
            <span className={isInitialized ? 'text-emerald-400 font-semibold' : 'text-sky-300/90'}>
              {statusMessage}
            </span>
          </div>
          <span className="text-slate-400 tabular-nums">{progress}%</span>
        </div>

        <div className="w-full h-1 rounded-full bg-slate-800/80 overflow-hidden border border-slate-700/40">
          <div
            className="h-full rounded-full transition-[width] duration-75 ease-linear"
            style={{
              width: `${progress}%`,
              background: isInitialized
                ? 'linear-gradient(90deg, #00f0ff 0%, #34d399 100%)'
                : 'linear-gradient(90deg, #0284c7 0%, #00f0ff 70%, #a855f7 100%)',
              boxShadow: '0 0 12px rgba(0, 240, 255, 0.7)'
            }}
          />
        </div>
      </div>
    </motion.div>
  )
}
