import React, { useState, useRef } from 'react'
import { motion } from 'framer-motion'
import { AppSettings } from '@shared/types/dashboard'
import Waveform from './Waveform'
import { startVoiceRecording, VoiceRecorderController } from '../utils/audioRecorder'

interface VoiceTabProps {
  settings: AppSettings
  onUpdateSettings: (settings: AppSettings) => void
}

export default function VoiceTab({
  settings,
  onUpdateSettings
}: VoiceTabProps): React.JSX.Element {
  const voiceSpeed = settings.voiceSpeed ?? 1.0
  const voiceEngine = settings.voiceEngine ?? 'omniroute-stt'
  const ttsEngine = settings.ttsEngine ?? 'web-speech'
  const autoSpeak = settings.autoSpeak ?? false

  const [isPlayingTest, setIsPlayingTest] = useState(false)
  const [isListeningTest, setIsListeningTest] = useState(false)
  const [listenResult, setListenResult] = useState<string | null>(null)
  const [testText, setTestText] = useState('Hello! I am TIYAN, your Windows 11 desktop companion. Voice synthesis is fully operational.')
  const activeRecorderRef = useRef<VoiceRecorderController | null>(null)

  const handleTestAudio = async (): Promise<void> => {
    setIsPlayingTest(true)
    handleStopSpeaking()
    try {
      const speechSynth =
        typeof window !== 'undefined'
          ? (window as { speechSynthesis?: SpeechSynthesis }).speechSynthesis
          : undefined
      if (speechSynth) {
        speechSynth.cancel()
        const utterance = new SpeechSynthesisUtterance(testText)
        utterance.rate = voiceSpeed
        utterance.onstart = () => setIsPlayingTest(true)
        utterance.onend = () => setIsPlayingTest(false)
        utterance.onerror = () => {
          if (window.tiyan?.voice?.speak) {
            window.tiyan.voice.speak(testText, voiceSpeed).finally(() => setIsPlayingTest(false))
          } else {
            setIsPlayingTest(false)
          }
        }
        speechSynth.speak(utterance)
      } else if (window.tiyan?.voice?.speak) {
        await window.tiyan.voice.speak(testText, voiceSpeed)
        setIsPlayingTest(false)
      } else {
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
    if (window.tiyan?.voice?.stop) {
      window.tiyan.voice.stop().catch(() => {})
    }
    setIsPlayingTest(false)
  }

  const handleTestSpeechRecognition = async (): Promise<void> => {
    // If already listening, stop
    if (isListeningTest && activeRecorderRef.current) {
      await activeRecorderRef.current.stop()
      return
    }

    handleStopSpeaking()
    setIsListeningTest(true)

    if (voiceEngine === 'system-speech') {
      setListenResult('Listening via Windows System.Speech (6s)... Speak into your microphone.')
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
      return
    }

    // Default: Continuous VAD recording with OmniRoute STT
    setListenResult('🎙️ Listening... Speak naturally (stops after 1.4s of silence).')
    try {
      const recorder = await startVoiceRecording({
        silenceThreshold: 14,
        silenceTimeoutMs: 1400,
        onSpeechDetected: () => setListenResult('🎙️ Voice detected... recording (stops on silence)'),
        onVolumeChange: () => {}
      })
      activeRecorderRef.current = recorder

      const recording = await recorder.resultPromise
      activeRecorderRef.current = null
      setIsListeningTest(false)

      if (!recording.blob || recording.blob.size < 100) {
        setListenResult('ℹ️ No audio captured. Please check microphone permissions.')
        return
      }

      setListenResult('⚡ Sending audio to OmniRoute STT for transcription...')
      const arrayBuffer = await recording.blob.arrayBuffer()
      const res = await window.tiyan.voice.transcribe(arrayBuffer, recording.blob.type)

      if (res.success && res.text) {
        setListenResult(`✅ Transcribed: "${res.text}"`)
      } else {
        setListenResult(`⚠️ ${res.error || 'OmniRoute STT was unreachable at localhost:20128.'}`)
      }
    } catch (err: any) {
      activeRecorderRef.current = null
      setIsListeningTest(false)
      if (err.message?.includes('cancelled')) {
        setListenResult(null)
      } else {
        setListenResult(`❌ Microphone error: ${err.message || err}`)
      }
    }
  }

  return (
    <div className="flex-1 flex flex-col p-6 overflow-y-auto gap-6 bg-navy-900">
      <div>
        <h2 className="text-xl font-bold text-slate-100">Voice System &amp; Speech Configuration</h2>
        <p className="text-xs text-slate-400">Configure continuous speech recognition (OmniRoute STT), speech synthesis, and voice speed.</p>
      </div>

      {/* Voice Engine Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Speech-to-Text Card */}
        <div className="bg-navy-800 border border-navy-700 rounded-2xl p-6 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Speech-to-Text (STT)</h3>
            <span className="text-[10px] font-mono text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
              Continuous VAD
            </span>
          </div>

          <div className="flex flex-col gap-3">
            {[
              {
                id: 'omniroute-stt',
                name: 'OmniRoute STT (Continuous VAD)',
                desc: 'Web Audio MediaRecorder with 1.4s silence auto-stop and OmniRoute Whisper transcription.'
              },
              {
                id: 'system-speech',
                name: 'Windows System.Speech (Offline Native)',
                desc: 'Built-in Windows native dictation engine via PowerShell IPC. No cloud required.'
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
                  voiceEngine === eng.id
                    ? 'bg-cyan-500/10 border-cyan-500 text-cyan-300'
                    : 'bg-navy-900/60 border-navy-700 text-slate-400 hover:border-slate-600'
                }`}
              >
                <div>
                  <div className="text-xs font-bold text-slate-200">{eng.name}</div>
                  <div className="text-[11px] text-slate-500">{eng.desc}</div>
                </div>
                {voiceEngine === eng.id && (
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
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  isListeningTest
                    ? 'bg-red-500/20 text-red-300 border border-red-500/40 animate-pulse'
                    : 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 hover:bg-cyan-500/30'
                }`}
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
              >
                {isListeningTest ? '🎙️ Listening (Speak)...' : '🎙️ Test Mic Now'}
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
                  ttsEngine === eng.id
                    ? 'bg-cyan-500/10 border-cyan-500 text-cyan-300'
                    : 'bg-navy-900/60 border-navy-700 text-slate-400 hover:border-slate-600'
                }`}
              >
                <div>
                  <div className="text-xs font-bold text-slate-200">{eng.name}</div>
                  <div className="text-[11px] text-slate-500">{eng.desc}</div>
                </div>
                {ttsEngine === eng.id && (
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
                <span className="text-cyan-400 font-mono">{voiceSpeed}x</span>
              </div>
              <input
                type="range"
                min="0.5"
                max="2.0"
                step="0.1"
                value={voiceSpeed}
                onChange={(e) => onUpdateSettings({ ...settings, voiceSpeed: parseFloat(e.target.value) || 1.0 })}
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
                <div className="text-[10px] text-slate-500">Read assistant replies aloud with speech synthesis (spoken requests are always read)</div>
              </div>
              <input
                type="checkbox"
                checked={autoSpeak}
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
