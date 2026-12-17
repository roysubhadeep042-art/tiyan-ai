import React, { useState, useRef } from 'react'
import { motion } from 'framer-motion'
import { AppSettings } from '@shared/types/dashboard'
import Waveform from './Waveform'
import {
  startVoiceRecording,
  VoiceRecorderController,
  notifyTtsStart,
  notifyTtsEnd
} from '../utils/audioRecorder'

interface VoiceTabProps {
  settings: AppSettings
  onUpdateSettings: (settings: AppSettings) => void
  clapStatus?: {
    isArmed: boolean
    isPausedForTts: boolean
    lastPeakLevel: number
    error: string | null
  }
}

export default function VoiceTab({
  settings,
  onUpdateSettings,
  clapStatus
}: VoiceTabProps): React.JSX.Element {
  const voiceSpeed = settings.voiceSpeed ?? 1.0
  const voiceEngine = settings.voiceEngine ?? 'omniroute-stt'
  const ttsEngine = settings.ttsEngine ?? 'web-speech'
  const autoSpeak = settings.autoSpeak ?? false
  const clapWakeEnabled = settings.clapWakeEnabled ?? true
  const clapWakeMode = settings.clapWakeMode ?? 'double'
  const clapSensitivity = settings.clapSensitivity ?? 0.65

  const updateClapWakeSettings = (patch: Partial<AppSettings>): void => {
    const updated: AppSettings = { ...settings, ...patch }
    onUpdateSettings(updated)
    try {
      localStorage.setItem(
        'tiyan_clap_wake_settings',
        JSON.stringify({
          clapWakeEnabled: updated.clapWakeEnabled ?? true,
          clapWakeMode: updated.clapWakeMode ?? 'double',
          clapSensitivity: updated.clapSensitivity ?? 0.65
        })
      )
    } catch { }
  }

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
        utterance.onstart = () => {
          notifyTtsStart()
          setIsPlayingTest(true)
        }
        utterance.onend = () => {
          notifyTtsEnd()
          setIsPlayingTest(false)
        }
        utterance.onerror = () => {
          if (window.tiyan?.voice?.speak) {
            notifyTtsStart()
            window.tiyan.voice
              .speak(testText, voiceSpeed)
              .finally(() => {
                notifyTtsEnd()
                setIsPlayingTest(false)
              })
          } else {
            notifyTtsEnd()
            setIsPlayingTest(false)
          }
        }
        notifyTtsStart()
        speechSynth.speak(utterance)
      } else if (window.tiyan?.voice?.speak) {
        notifyTtsStart()
        await window.tiyan.voice.speak(testText, voiceSpeed)
        notifyTtsEnd()
        setIsPlayingTest(false)
      } else {
        setIsPlayingTest(false)
      }
    } catch {
      notifyTtsEnd()
      setIsPlayingTest(false)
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
      window.tiyan.voice.stop().catch(() => { })
    }
    notifyTtsEnd()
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
        onVolumeChange: () => { }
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
                className={`p-3.5 rounded-xl border cursor-pointer transition-all flex items-center justify-between ${voiceEngine === eng.id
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
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${isListeningTest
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
                className={`p-3.5 rounded-xl border cursor-pointer transition-all flex items-center justify-between ${ttsEngine === eng.id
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

      {/* Hands-Free Clap Wake Card */}
      <div className="bg-navy-800 border border-cyan-500/30 rounded-2xl p-6 flex flex-col gap-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-cyan-300">
              Hands-Free Clap Wake Activation
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Uses a warm Web Audio 1800 Hz band-pass detector to trigger OmniRoute STT &amp; Command HUD with zero mic startup lag. Automatically pauses during TTS + 400ms cooldown.
            </p>
          </div>

          <div className="flex items-center gap-3 flex-shrink-0">
            <span
              className={`text-[10px] font-mono px-2.5 py-1 rounded-full border ${!clapWakeEnabled
                  ? 'text-slate-400 bg-slate-800 border-slate-700'
                  : clapStatus?.isPausedForTts
                    ? 'text-amber-300 bg-amber-500/10 border-amber-500/40'
                    : clapStatus?.isArmed
                      ? 'text-emerald-300 bg-emerald-500/15 border-emerald-500/40'
                      : 'text-cyan-300 bg-cyan-500/10 border-cyan-500/30'
                }`}
            >
              {!clapWakeEnabled
                ? '⚪ DISABLED'
                : clapStatus?.isPausedForTts
                  ? '⏸️ PAUSED (TTS)'
                  : clapStatus?.isArmed
                    ? '🟢 ARMED (WARM MIC)'
                    : '⚡ INITIALIZING'}
            </span>
            <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={clapWakeEnabled}
                onChange={(e) => updateClapWakeSettings({ clapWakeEnabled: e.target.checked })}
                className="w-4 h-4 accent-cyan-400 rounded cursor-pointer"
              />
              <span className="font-semibold">Enable Clap Wake</span>
            </label>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Single / Double Clap Selector */}
          <div className="flex flex-col gap-2">
            <span className="text-xs font-medium text-slate-300">Clap Trigger Mode</span>
            <div className="grid grid-cols-2 gap-2.5">
              {[
                {
                  id: 'double' as const,
                  label: 'Double Clap',
                  desc: '150–650ms window (Recommended)'
                },
                {
                  id: 'single' as const,
                  label: 'Single Clap',
                  desc: 'Instant single transient peak'
                }
              ].map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => updateClapWakeSettings({ clapWakeMode: mode.id })}
                  className={`p-3 rounded-xl border text-left transition-all ${clapWakeMode === mode.id
                      ? 'bg-cyan-500/15 border-cyan-400 text-cyan-200 shadow-[0_0_12px_rgba(6,182,212,0.18)]'
                      : 'bg-navy-900/70 border-navy-700 text-slate-400 hover:border-slate-600'
                    }`}
                >
                  <div className="text-xs font-bold text-slate-100">{mode.label}</div>
                  <div className="text-[10px] text-slate-400 mt-0.5">{mode.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Sensitivity Slider & Live Transient Meter */}
          <div className="flex flex-col gap-2 justify-center">
            <div className="flex justify-between text-xs">
              <span className="text-slate-300 font-medium">Clap Sensitivity</span>
              <span className="text-cyan-400 font-mono font-semibold">
                {Math.round(clapSensitivity * 100)}%
              </span>
            </div>
            <input
              type="range"
              min="0.1"
              max="1.0"
              step="0.05"
              value={clapSensitivity}
              onChange={(e) =>
                updateClapWakeSettings({ clapSensitivity: parseFloat(e.target.value) || 0.65 })
              }
              className="accent-cyan-400 cursor-pointer"
            />
            <div className="flex items-center gap-2 mt-1">
              <span className="text-[10px] font-mono text-slate-400 shrink-0">1800 Hz Peak:</span>
              <div className="flex-1 h-1.5 rounded-full bg-navy-900 border border-navy-700 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-emerald-400 via-cyan-400 to-fuchsia-500 transition-all duration-75"
                  style={{ width: `${clapWakeEnabled ? clapStatus?.lastPeakLevel ?? 0 : 0}%` }}
                />
              </div>
            </div>
            {clapStatus?.error && (
              <div className="text-[11px] font-mono text-rose-400">
                Mic Notice: {clapStatus.error}
              </div>
            )}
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
                className={`px-5 py-2.5 rounded-xl text-xs font-semibold shadow-lg transition-all ${isPlayingTest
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
