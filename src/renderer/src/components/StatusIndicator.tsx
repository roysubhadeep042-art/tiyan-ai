import React from 'react'
import { motion } from 'framer-motion'

interface StatusIndicatorProps {
  label: string
  status: 'ok' | 'warn' | 'error' | 'info'
}

const statusConfig = {
  ok: { color: '#22d3a8', glow: 'rgba(34,211,168,0.5)', bg: 'rgba(34,211,168,0.08)' },
  warn: { color: '#f59e0b', glow: 'rgba(245,158,11,0.5)', bg: 'rgba(245,158,11,0.08)' },
  error: { color: '#f43f5e', glow: 'rgba(244,63,94,0.5)', bg: 'rgba(244,63,94,0.08)' },
  info: { color: '#3b82f6', glow: 'rgba(59,130,246,0.5)', bg: 'rgba(59,130,246,0.08)' }
}

export default function StatusIndicator({ label, status }: StatusIndicatorProps): React.JSX.Element {
  const cfg = statusConfig[status]

  return (
    <motion.div
      className="flex items-center gap-2 px-3 py-1.5 rounded-full border text-xs font-semibold tracking-wide"
      style={{
        background: cfg.bg,
        borderColor: cfg.color + '40',
        color: cfg.color
      }}
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.4, ease: 'easeOut' }}
    >
      {/* Pulsing dot */}
      <motion.div
        className="w-1.5 h-1.5 rounded-full flex-shrink-0"
        style={{ background: cfg.color, boxShadow: `0 0 6px ${cfg.glow}` }}
        animate={{ opacity: [1, 0.4, 1] }}
        transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }}
      />
      {label}
    </motion.div>
  )
}
