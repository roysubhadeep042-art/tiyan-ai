import React from 'react'
import { motion } from 'framer-motion'

interface OrbVisualizerProps {
  status?: 'idle' | 'active' | 'thinking'
}

export default function OrbVisualizer({ status = 'idle' }: OrbVisualizerProps): React.JSX.Element {
  const isActive = status === 'active' || status === 'thinking'

  return (
    <div className="relative flex items-center justify-center w-40 h-40 select-none">
      {/* Outermost ambient glow ring */}
      <motion.div
        className="absolute inset-0 rounded-full"
        style={{
          background: 'radial-gradient(circle, rgba(6,182,212,0.06) 0%, transparent 70%)'
        }}
        animate={{ scale: [1, 1.08, 1], opacity: [0.6, 1, 0.6] }}
        transition={{ duration: 4, repeat: Infinity, ease: 'easeInOut' }}
      />

      {/* Rotating outer ring */}
      <motion.div
        className="absolute inset-2"
        animate={{ rotate: 360 }}
        transition={{ duration: 20, repeat: Infinity, ease: 'linear' }}
      >
        <svg viewBox="0 0 160 160" className="w-full h-full" fill="none">
          <circle
            cx="80" cy="80" r="76"
            stroke="url(#ring1-grad)"
            strokeWidth="1"
            strokeDasharray="12 8"
            opacity="0.4"
          />
          <defs>
            <linearGradient id="ring1-grad" x1="0" y1="0" x2="160" y2="160">
              <stop offset="0%" stopColor="#06b6d4" stopOpacity="0.8" />
              <stop offset="50%" stopColor="#3b82f6" stopOpacity="0.3" />
              <stop offset="100%" stopColor="#06b6d4" stopOpacity="0.8" />
            </linearGradient>
          </defs>
        </svg>
      </motion.div>

      {/* Counter-rotating middle ring */}
      <motion.div
        className="absolute inset-6"
        animate={{ rotate: -360 }}
        transition={{ duration: 14, repeat: Infinity, ease: 'linear' }}
      >
        <svg viewBox="0 0 120 120" className="w-full h-full" fill="none">
          <circle
            cx="60" cy="60" r="56"
            stroke="url(#ring2-grad)"
            strokeWidth="1"
            strokeDasharray="4 14"
            opacity="0.5"
          />
          <defs>
            <linearGradient id="ring2-grad" x1="0" y1="0" x2="120" y2="120">
              <stop offset="0%" stopColor="#3b82f6" stopOpacity="0.9" />
              <stop offset="100%" stopColor="#06b6d4" stopOpacity="0.4" />
            </linearGradient>
          </defs>
        </svg>
      </motion.div>

      {/* Pulsing core orb */}
      <motion.div
        className="absolute inset-12 rounded-full"
        style={{
          background: 'radial-gradient(circle at 38% 35%, #22d3ee 0%, #06b6d4 25%, #2563eb 60%, #1e3a8a 100%)',
          boxShadow: isActive
            ? '0 0 30px rgba(6,182,212,0.6), 0 0 60px rgba(6,182,212,0.2)'
            : '0 0 20px rgba(6,182,212,0.35), 0 0 40px rgba(6,182,212,0.1)'
        }}
        animate={{
          scale: [1, 1.05, 1],
          boxShadow: isActive
            ? [
                '0 0 30px rgba(6,182,212,0.6), 0 0 60px rgba(6,182,212,0.2)',
                '0 0 40px rgba(6,182,212,0.8), 0 0 80px rgba(6,182,212,0.3)',
                '0 0 30px rgba(6,182,212,0.6), 0 0 60px rgba(6,182,212,0.2)'
              ]
            : [
                '0 0 20px rgba(6,182,212,0.35), 0 0 40px rgba(6,182,212,0.1)',
                '0 0 25px rgba(6,182,212,0.5), 0 0 50px rgba(6,182,212,0.15)',
                '0 0 20px rgba(6,182,212,0.35), 0 0 40px rgba(6,182,212,0.1)'
              ]
        }}
        transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}
      />

      {/* Inner highlight */}
      <div
        className="absolute rounded-full w-6 h-6"
        style={{
          top: '38%',
          left: '42%',
          background: 'radial-gradient(circle, rgba(255,255,255,0.5) 0%, transparent 70%)',
          transform: 'translate(-50%, -50%)'
        }}
      />
    </div>
  )
}
