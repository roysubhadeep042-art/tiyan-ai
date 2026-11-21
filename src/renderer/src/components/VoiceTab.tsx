import React, { useState } from 'react'
import { motion } from 'framer-motion'
import { AppSettings } from '@shared/types/dashboard'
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
  const [isListeningTest, setIsListeningTest] = useState(false)
  const [listenResult, setListenResult] = useState<string | null>(null)
  const [testText, setTestText] = useState('Hello! Tiyan is online. Voice synthesis and Windows speech engine are fully operational.')

  const handleTestAudio = async (): Promise<void> => {
    setIsPlayingTest(true)
    try {
      // Try Web Speech first
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel()
        const utterance = new SpeechSynthesisUtterance(testText)
        utterance.rate = settings.voiceSpeed
        utterance.onstart = () => setIsPlayingTest(true)
        utterance.onend = () => setIsPlayingTest(false)
        utterance.onerror = () => {
          // fallback to PowerShell IPC speech
          window.tiyan.voice.speak(testText, settings.voiceSpeed).finally(() => setIsPlayingTest(false))
        }
        window.speechSynthesis.speak(utterance)
      } else {
        await window.tiyan.voice.speak(testText, settings.voiceSpeed)
        setIsPlayingTest(false)
      }
    } catch {
      setIsPlayingTest(false)
    }
  }

  const handleStopSpeaking = (): void => {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel()
    }
    setIsPlayingTest(false)
  }

  const handleTestSpeechRecognition = async (): Promise<void> => {
    setIsListeningTest(true)
    setListenResult('Listening via Windows System.Speech (6s)... Please speak into your microphone.')
    try {
      const res = await window.tiyan.voice.listen(6)
      setIsListeningTest(false)
      if (res.success && res.text) {
        setListenResult(`✅ Transcribed: "${res.text}"`)
      } else if (res.error) {
        setListenResult(`⚠️ Recognition Notice: ${res.error}`)
      } else {
        setListenResult('ℹ️ No speech detected during the 6-second window.')
      }
    } catch (err: any) {
      setIsListeningTest(false)
      setListenResult(`❌ Speech error: ${err.message || err}`)
    }
  }

  return (
    <div className="flex-1 flex flex-col p-6 overflow-y-auto gap-6 bg-navy-900">
      <div>
        <h2 className="text-xl font-bold text-slate-100">Voice System &amp; Speech Configuration</h2>
        <p className="text-xs text-slate-400">Configure offline Windows speech recognition and speech synthesis.</p>
      </div>

      {/* Voice Engine Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Speech-to-Text Card */}
        <div className="bg-navy-800 border border-navy-700 rounded-2xl p-6 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Speech-to-Text (STT)</h3>
            <span className="text-[10px] font-mono text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
              Offline Native
            </span>
          </div>

          <div className="flex flex-col gap-3">
            {[
              {
                id: 'system-speech',
                name: 'Windows System.Speech (Active Engine)',
                desc: 'Built-in Windows native dictation engine via PowerShell IPC. No cloud or internet required.'
              },
              {
                id: 'whisper',
                name: 'Whisper.cpp (Local Binary)',
                desc: 'Optional high-accuracy local Whisper binary pipeline.'
              }
            ].map((eng) => (
              <div
                key={eng.id}
                onClick={() => onUpdateSettings({ ...settings, voiceEngine: eng.id as any })}
                className={`p-3.5 rounded-xl border cursor-pointer transition-all flex items-center justify-between ${
                  settings.voiceEngine === eng.id || (eng.id === 'system-speech' && settings.voiceEngine !== 'whisper')
                    ? 'bg-cyan-500/10 border-cyan-500 text-cyan-300'
                    : 'bg-navy-900/60 border-navy-700 text-slate-400 hover:border-slate-600'
                }`}
              >
                <div>
                  <div className="text-xs font-bold text-slate-200">{eng.name}</div>
                  <div className="text-[11px] text-slate-500">{eng.desc}</div>
                </div>
                {(settings.voiceEngine === eng.id || (eng.id === 'system-speech' && settings.voiceEngine !== 'whisper')) && (
                  <span className="text-xs font-mono bg-cyan-500/20 text-cyan-300 px-2.5 py-1 rounded-full border border-cyan-500/30">
                    Active
                  </span>
                )}
              </div>
            ))}
          </div>

          {/* Interactive STT Tester */}
          <div className="pt-2 border-t border-navy-700 flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="text-xs text-slate-300 font-medium">Test Microphone Input</span>
              <motion.button
                onClick={handleTestSpeechRecognition}
                disabled={isListeningTest}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  isListeningTest
                    ? 'bg-red-500/20 text-red-300 border border-red-500/40 animate-pulse'
                    : 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 hover:bg-cyan-500/30'
                }`}
                whileHover={!isListeningTest ? { scale: 1.02 } : {}}
                whileTap={!isListeningTest ? { scale: 0.98 } : {}}
              >
                {isListeningTest ? '🎙️ Listening (6s)...' : '🎙️ Test Mic Now'}
              </motion.button>
            </div>
            {listenResult && (
              <div className="p-3 rounded-xl bg-navy-900 border border-navy-700 text-xs font-mono text-cyan-300">
                {listenResult}
              </div>
            )}
          </div>
        </div>

        {/* Text-to-Speech Card */}
        <div className="bg-navy-800 border border-navy-700 rounded-2xl p-6 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Text-to-Speech (TTS)</h3>
            <span className="text-[10px] font-mono text-cyan-400 bg-cyan-500/10 px-2 py-0.5 rounded border border-cyan-500/20">
              Voice Output
            </span>
          </div>

          <div className="flex flex-col gap-3">
            {[
              { id: 'web-speech', name: 'Web Speech Synthesis (Active)', desc: 'Windows built-in high clarity system voices' },
              { id: 'piper', name: 'Piper Neural TTS', desc: 'Fast local neural voice model' }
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
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Voice Synthesis Preview</h3>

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
                <div className="text-[10px] text-slate-500">Read assistant replies aloud with speech synthesis</div>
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
