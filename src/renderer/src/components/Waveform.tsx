import React from 'react'
import { motion } from 'framer-motion'

interface WaveformProps {
  active: boolean
}

export default function Waveform({ active }: WaveformProps): React.JSX.Element {
  // 5 bars representing audio frequencies
  const bars = [1, 2, 3, 4, 5]

  return (
    <div className="flex items-center justify-center gap-1 h-8 px-3 rounded-full bg-navy-950 border border-cyan-500/30">
      {bars.map((i) => (
        <motion.div
          key={i}
          className="w-1 rounded-full bg-cyan-400"
          animate={
            active
              ? {
                  height: [8, 24 + i * 4, 12, 28 - i * 3, 8],
                  backgroundColor: ['#06b6d4', '#3b82f6', '#22d3ee', '#06b6d4']
                }
              : {
                  height: 4,
                  backgroundColor: '#3d5a82'
                }
          }
          transition={
            active
              ? {
                  duration: 0.8,
                  repeat: Infinity,
                  repeatType: 'reverse',
                  delay: i * 0.1,
                  ease: 'easeInOut'
                }
              : { duration: 0.3 }
          }
        />
      ))}
    </div>
  )
}
