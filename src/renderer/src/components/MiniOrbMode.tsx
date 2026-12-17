import React, { useEffect, useRef, useState } from 'react'
import JarvisOrb3D, { JarvisOrbState } from './JarvisOrb3D'
import { MiniOrbStatePayload } from '@shared/types/dashboard'
import { getShortLangCode } from '../utils/speechEngine'

const MINI_ORB_POS_KEY = 'tiyan_mini_orb_pos'

export default function MiniOrbMode(): React.JSX.Element {
  const [orbState, setOrbState] = useState<JarvisOrbState>('idle')
  const [langCode, setLangCode] = useState<string>('AUTO')
  const [audioLevel, setAudioLevel] = useState<number>(0)

  const dragRef = useRef({
    isDown: false,
    dragging: false,
    startScreenX: 0,
    startScreenY: 0,
    winStartX: 0,
    winStartY: 0
  })
  const clickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Restore saved screen position on mount & subscribe to main state + tray language changes
  useEffect(() => {
    try {
      const savedPos = localStorage.getItem(MINI_ORB_POS_KEY)
      if (savedPos) {
        const parsed = JSON.parse(savedPos) as { x?: number; y?: number }
        if (typeof parsed.x === 'number' && typeof parsed.y === 'number') {
          void window.tiyan.miniOrb.setBounds(parsed.x, parsed.y)
        }
      }
      const savedSettings = localStorage.getItem('tiyan_settings')
      if (savedSettings) {
        const parsed = JSON.parse(savedSettings) as { voiceLanguage?: string }
        if (parsed.voiceLanguage) {
          setLangCode(getShortLangCode(parsed.voiceLanguage))
        }
      }
    } catch {
      // ignore storage errors
    }

    const unsubState = window.tiyan.miniOrb.onState((payload: MiniOrbStatePayload) => {
      if (payload.state) setOrbState(payload.state)
      if (payload.langCode) setLangCode(payload.langCode.toUpperCase())
      if (typeof payload.audioLevel === 'number') setAudioLevel(payload.audioLevel)
    })

    const unsubTray = window.tiyan.system.onTraySettingsChanged((patch) => {
      if (patch.voiceLanguage) {
        setLangCode(getShortLangCode(patch.voiceLanguage))
      }
    })

    return () => {
      unsubState()
      unsubTray()
      if (clickTimerRef.current) clearTimeout(clickTimerRef.current)
    }
  }, [])

  const handlePointerDown = async (e: React.PointerEvent<HTMLDivElement>): Promise<void> => {
    if (e.button !== 0) return
    const bounds = await window.tiyan.miniOrb.getBounds().catch(() => ({ x: 0, y: 0 }))
    dragRef.current = {
      isDown: true,
      dragging: false,
      startScreenX: e.screenX,
      startScreenY: e.screenY,
      winStartX: bounds.x,
      winStartY: bounds.y
    }
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>): void => {
    const d = dragRef.current
    if (!d.isDown) return
    const dx = e.screenX - d.startScreenX
    const dy = e.screenY - d.startScreenY
    if (!d.dragging && Math.hypot(dx, dy) >= 6) {
      d.dragging = true
    }
    if (d.dragging) {
      const nextX = d.winStartX + dx
      const nextY = d.winStartY + dy
      void window.tiyan.miniOrb.setBounds(nextX, nextY)
    }
  }

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>): void => {
    const d = dragRef.current
    if (!d.isDown) return
    d.isDown = false

    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId)
      }
    } catch {
      // ignore
    }

    if (d.dragging) {
      const nextX = Math.round(d.winStartX + (e.screenX - d.startScreenX))
      const nextY = Math.round(d.winStartY + (e.screenY - d.startScreenY))
      try {
        localStorage.setItem(MINI_ORB_POS_KEY, JSON.stringify({ x: nextX, y: nextY }))
      } catch {}
      d.dragging = false
      return
    }

    // Debounce single click so double-click cleanly restores Dashboard without toggling voice
    if (clickTimerRef.current) {
      clearTimeout(clickTimerRef.current)
      clickTimerRef.current = null
      void window.tiyan.miniOrb.restoreDashboard()
    } else {
      clickTimerRef.current = setTimeout(() => {
        clickTimerRef.current = null
        void window.tiyan.miniOrb.toggleListen()
      }, 220)
    }
  }

  const stateLabel =
    orbState === 'listening'
      ? 'LISTENING'
      : orbState === 'processing'
        ? 'THINKING'
        : orbState === 'speaking'
          ? 'SPEAKING'
          : 'IDLE'

  const pillDotClass =
    orbState === 'listening'
      ? 'bg-[#00f0ff] shadow-[0_0_8px_#00f0ff]'
      : orbState === 'processing'
        ? 'bg-amber-400 shadow-[0_0_8px_#facc15]'
        : orbState === 'speaking'
          ? 'bg-emerald-400 shadow-[0_0_8px_#10b981]'
          : 'bg-cyan-400/75'

  return (
    <div
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      title="Click to talk • Drag to move • Double-click to open Dashboard"
      className="w-screen h-screen flex flex-col items-center justify-center bg-transparent select-none cursor-grab active:cursor-grabbing overflow-hidden"
    >
      <div className="w-[148px] h-[148px] flex items-center justify-center pointer-events-none">
        <JarvisOrb3D state={orbState} audioLevel={audioLevel} size={148} />
      </div>

      {/* Tiny subtle floating state + language pill */}
      <div className="mt-0.5 flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#060d19]/90 border border-cyan-500/35 backdrop-blur-md shadow-[0_0_12px_rgba(0,240,255,0.2)] pointer-events-none">
        <span className={`w-1.5 h-1.5 rounded-full ${pillDotClass}`} />
        <span className="text-[9px] font-mono font-semibold tracking-wider text-slate-200">
          {stateLabel}
        </span>
        <span className="text-slate-600 text-[9px]">·</span>
        <span className="text-[9px] font-mono font-bold text-[#00f0ff]">{langCode}</span>
      </div>
    </div>
  )
}
