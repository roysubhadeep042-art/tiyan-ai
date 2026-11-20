import React, { useState } from 'react'
import { motion } from 'framer-motion'
import { AppSettings } from '../../shared/types/dashboard'
import Waveform from './Waveform'

interface VoiceTabProps {
  settings: AppSettings
  onUpdateSettings: (settings: AppSettings) => void
}

export default function VoiceTab({
  settings,
  onUpdateSettings
}: VoiceTabProps): React.JSX.Element {
  const [isPlayingTest, setIsPlayingTest] = useState(false)
  const [testText, setTestText] = useState('Hello! Tiyan is online. Voice synthesis is fully operational.')

  const handleTestAudio = (): void => {
    if (!('speechSynthesis' in window)) {
      alert('Speech synthesis not supported in this browser environment.')
      return
    }

    window.speechSynthesis.cancel()
    const utterance = new SpeechSynthesisUtterance(testText)
    utterance.rate = settings.voiceSpeed

    utterance.onstart = () => setIsPlayingTest(true)
    utterance.onend = () => setIsPlayingTest(false)
    utterance.onerror = () => setIsPlayingTest(false)

    window.speechSynthesis.speak(utterance)
  }

  const handleStopSpeaking = (): void => {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel()
    }
    setIsPlayingTest(false)
  }

  return (
    <div className="flex-1 flex flex-col p-6 overflow-y-auto gap-6 bg-navy-900">
      <div>
        <h2 className="text-xl font-bold text-slate-100">Voice System &amp; Speech Configuration</h2>
        <p className="text-xs text-slate-400">Configure Whisper.cpp STT and Piper TTS / Web Speech synthesis.</p>
      </div>

      {/* Voice Engine Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-navy-800 border border-navy-700 rounded-2xl p-6 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Speech-to-Text (STT)</h3>
            <span className="text-[10px] font-mono text-cyan-400 bg-cyan-500/10 px-2 py-0.5 rounded border border-cyan-500/20">
              Milestone 7
            </span>
          </div>

          <div className="flex flex-col gap-3">
            {[
              { id: 'whisper', name: 'Whisper.cpp (Local Binary)', desc: 'Fast, offline local audio transcription' },
              { id: 'browser', name: 'Web Speech API (Built-in)', desc: 'Browser native speech recognition' }
            ].map((eng) => (
              <div
                key={eng.id}
                onClick={() => onUpdateSettings({ ...settings, voiceEngine: eng.id as any })}
                className={`p-3.5 rounded-xl border cursor-pointer transition-all flex items-center justify-between ${
                  settings.voiceEngine === eng.id
                    ? 'bg-cyan-500/10 border-cyan-500 text-cyan-300'
                    : 'bg-navy-900/60 border-navy-700 text-slate-400 hover:border-slate-600'
                }`}
              >
                <div>
                  <div className="text-xs font-bold text-slate-200">{eng.name}</div>
                  <div className="text-[11px] text-slate-500">{eng.desc}</div>
                </div>
                {settings.voiceEngine === eng.id && (
                  <span className="text-xs font-mono bg-cyan-500/20 text-cyan-300 px-2.5 py-1 rounded-full border border-cyan-500/30">
                    Active
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="bg-navy-800 border border-navy-700 rounded-2xl p-6 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Text-to-Speech (TTS)</h3>
            <span className="text-[10px] font-mono text-cyan-400 bg-cyan-500/10 px-2 py-0.5 rounded border border-cyan-500/20">
              Milestone 8
            </span>
          </div>

          <div className="flex flex-col gap-3">
            {[
              { id: 'piper', name: 'Piper TTS (Local Binary)', desc: 'Natural high-speed local neural voice synthesis' },
              { id: 'web-speech', name: 'Web Speech Synthesis', desc: 'OS built-in speech synthesis fallback' }
            ].map((eng) => (
              <div
                key={eng.id}
                onClick={() => onUpdateSettings({ ...settings, ttsEngine: eng.id as any })}
                className={`p-3.5 rounded-xl border cursor-pointer transition-all flex items-center justify-between ${
                  settings.ttsEngine === eng.id
                    ? 'bg-cyan-500/10 border-cyan-500 text-cyan-300'
                    : 'bg-navy-900/60 border-navy-700 text-slate-400 hover:border-slate-600'
                }`}
              >
                <div>
                  <div className="text-xs font-bold text-slate-200">{eng.name}</div>
                  <div className="text-[11px] text-slate-500">{eng.desc}</div>
                </div>
                {settings.ttsEngine === eng.id && (
                  <span className="text-xs font-mono bg-cyan-500/20 text-cyan-300 px-2.5 py-1 rounded-full border border-cyan-500/30">
                    Active
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Voice Controls & Test Preview */}
      <div className="bg-navy-800 border border-navy-700 rounded-2xl p-6 flex flex-col gap-5">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Voice Parameters &amp; Preview</h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <div className="flex justify-between text-xs">
                <span className="text-slate-300 font-medium">Voice Speed</span>
                <span className="text-cyan-400 font-mono">{settings.voiceSpeed}x</span>
              </div>
              <input
                type="range"
                min="0.5"
                max="2.0"
                step="0.1"
                value={settings.voiceSpeed}
                onChange={(e) => onUpdateSettings({ ...settings, voiceSpeed: parseFloat(e.target.value) })}
                className="accent-cyan-400 cursor-pointer"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-xs text-slate-300 font-medium">Test Synthesis Text</label>
              <input
                type="text"
                value={testText}
                onChange={(e) => setTestText(e.target.value)}
                className="bg-navy-900 border border-navy-700 rounded-xl px-3.5 py-2.5 text-xs text-slate-200 focus:outline-none focus:border-cyan-500 font-mono"
              />
            </div>

            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs font-medium text-slate-200">Auto-Speak AI Responses</div>
                <div className="text-[10px] text-slate-500">Automatically speak AI assistant replies aloud</div>
              </div>
              <input
                type="checkbox"
                checked={settings.autoSpeak}
                onChange={(e) => onUpdateSettings({ ...settings, autoSpeak: e.target.checked })}
                className="w-4 h-4 accent-cyan-500 rounded cursor-pointer"
              />
            </div>
          </div>

          <div className="flex flex-col justify-center items-center p-5 rounded-xl bg-navy-900 border border-navy-700 gap-4">
            <div className="text-xs font-mono text-slate-400 text-center">
              Audio Waveform &amp; Voice Synthesis Preview
            </div>

            <Waveform active={isPlayingTest} />

            <div className="flex gap-2">
              <motion.button
                onClick={handleTestAudio}
                disabled={isPlayingTest}
                className={`px-5 py-2.5 rounded-xl text-xs font-semibold shadow-lg transition-all ${
                  isPlayingTest
                    ? 'bg-navy-700 text-slate-400 cursor-not-allowed'
                    : 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-cyan-500/25 hover:shadow-cyan-500/40'
                }`}
                whileHover={!isPlayingTest ? { scale: 1.02 } : {}}
                whileTap={!isPlayingTest ? { scale: 0.98 } : {}}
              >
                {isPlayingTest ? '🔊 Speaking...' : '🔊 Test Voice Output'}
              </motion.button>

              {isPlayingTest && (
                <button
                  onClick={handleStopSpeaking}
                  className="px-4 py-2.5 rounded-xl text-xs font-semibold bg-red-500/20 border border-red-500/40 text-red-300 hover:bg-red-500/30 transition-colors"
                >
                  Stop ⏹️
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
