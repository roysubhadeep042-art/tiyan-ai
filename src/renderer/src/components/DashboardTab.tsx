import React, { useState, useRef } from 'react'
import { motion } from 'framer-motion'
import OrbVisualizer from './OrbVisualizer'
import Waveform from './Waveform'
import StatusIndicator from './StatusIndicator'
import { SystemTelemetry, AppSettings } from '@shared/types/dashboard'
import { startVoiceRecording, VoiceRecorderController } from '../utils/audioRecorder'

interface DashboardTabProps {
  telemetry?: SystemTelemetry
  settings?: AppSettings
  onNavigateTab: (tab: string) => void
  onQuickChat: (prompt: string, fromVoice?: boolean) => void
}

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
  const activeRecorderRef = useRef<VoiceRecorderController | null>(null)
  const speechRecognitionRef = useRef<any>(null)

  // Continuous MediaRecorder + OmniRoute STT + Parallel Browser SpeechRecognition Fallback
  const handlePushToTalk = async (): Promise<void> => {
    // If already recording, stop manually
    if (voiceActive) {
      setSpeechStatus('⚡ Processing speech...')
      if (speechRecognitionRef.current) {
        try {
          speechRecognitionRef.current.stop()
        } catch {
          // ignore
        }
      }
      if (activeRecorderRef.current) {
        await activeRecorderRef.current.stop()
      }
      return
    }

    // Jarvis Barge-In Interruption
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel()
    }
    if (window.tiyan?.voice?.stop) {
      window.tiyan.voice.stop().catch(() => {})
    }
    setIsSpeaking(false)

    // Start browser SpeechRecognition in parallel if available
    let browserLiveTranscript = ''
    const SpeechRecClass =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition

    if (SpeechRecClass) {
      try {
        const recognition = new SpeechRecClass()
        recognition.continuous = true
        recognition.interimResults = true
        recognition.lang = 'en-US'

        recognition.onresult = (event: any) => {
          let interim = ''
          for (let i = 0; i < event.results.length; i++) {
            interim += event.results[i][0].transcript + ' '
          }
          const cleaned = interim.trim()
          if (cleaned) {
            browserLiveTranscript = cleaned
            setQuickInput(cleaned)
            setSpeechStatus(`Live: "${cleaned}"`)
          }
        }

        recognition.onerror = (errEvent: any) => {
          console.warn('[Browser SpeechRecognition]:', errEvent?.error)
        }

        recognition.start()
        speechRecognitionRef.current = recognition
      } catch (recErr) {
        console.warn('[Could not initialize SpeechRecognition]:', recErr)
      }
    }

    setVoiceActive(true)
    setSpeechStatus('🎙️ Listening... Speak naturally (auto-stops on silence)')

    try {
      const recorder = await startVoiceRecording({
        silenceThreshold: 14,
        silenceTimeoutMs: 1400,
        onSpeechDetected: () => setSpeechStatus('🎙️ Voice detected... listening'),
        onVolumeChange: () => {}
      })
      activeRecorderRef.current = recorder

      const recording = await recorder.resultPromise
      activeRecorderRef.current = null
      setVoiceActive(false)

      if (speechRecognitionRef.current) {
        try {
          speechRecognitionRef.current.stop()
        } catch {
          // ignore
        }
        speechRecognitionRef.current = null
      }

      let finalTranscript = browserLiveTranscript.trim()

      // Attempt OmniRoute STT if audio data was captured
      if (recording?.blob && recording.blob.size >= 100) {
        setSpeechStatus('⚡ Transcribing speech...')
        try {
          const arrayBuffer = await recording.blob.arrayBuffer()
          const res = await window.tiyan.voice.transcribe(arrayBuffer, recording.blob.type)
          if (res && res.success && res.text) {
            finalTranscript = res.text.trim()
          }
        } catch (sttErr) {
          console.warn('[OmniRoute STT failed, using fallback]:', sttErr)
        }
      }

      if (finalTranscript) {
        setQuickInput(finalTranscript)
        setSpeechStatus(`Heard: "${finalTranscript}"`)
        // Immediately trigger execution with fromVoice = true
        onQuickChat(finalTranscript, true)
      } else {
        setSpeechStatus('ℹ️ No speech recognized. Try speaking closer to your mic.')
      }
    } catch (err: any) {
      activeRecorderRef.current = null
      if (speechRecognitionRef.current) {
        try {
          speechRecognitionRef.current.stop()
        } catch {
          // ignore
        }
        speechRecognitionRef.current = null
      }
      setVoiceActive(false)

      if (browserLiveTranscript.trim()) {
        const transcript = browserLiveTranscript.trim()
        setQuickInput(transcript)
        setSpeechStatus(`Heard: "${transcript}"`)
        onQuickChat(transcript, true)
      } else if (err?.message?.includes('cancelled')) {
        setSpeechStatus(null)
      } else {
        setSpeechStatus(`Microphone notice: ${err?.message || err}`)
      }
    }
  }

  const handleStopSpeaking = (): void => {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel()
    }
    if (window.tiyan?.voice?.stop) {
      window.tiyan.voice.stop().catch(() => {})
    }
    setIsSpeaking(false)
  }

  const handleQuickSubmit = (e: React.FormEvent): void => {
    e.preventDefault()
    if (!quickInput.trim()) return
    onQuickChat(quickInput, false)
    setQuickInput('')
  }

  return (
    <div className="flex-1 flex flex-col p-6 overflow-y-auto gap-6 bg-navy-900">
      {/* Top Hero Section */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Central Orb & Voice Activation Card */}
        <div className="lg:col-span-2 bg-navy-800/80 border border-navy-700 rounded-2xl p-6 flex flex-col items-center justify-between relative overflow-hidden backdrop-blur-md">
          <div className="absolute inset-0 pointer-events-none opacity-5 bg-[radial-gradient(#06b6d4_1px,transparent_1px)] [background-size:24px_24px]" />

          <div className="flex items-center justify-between w-full z-10 mb-4">
            <div>
              <span className="text-[10px] font-mono font-semibold tracking-widest uppercase text-cyan-400 bg-cyan-500/10 px-2.5 py-1 rounded-full border border-cyan-500/20">
                ACTIVE PROVIDER: {(settings?.activeProvider || 'omniroute').toUpperCase()}
              </span>
              <h2 className="text-xl font-bold text-slate-100 mt-2">TIYAN AI Companion</h2>
              <p className="text-xs text-slate-400">Offline speech recognition, code workspace tools, and dual AI engines.</p>
            </div>
            <div className="flex items-center gap-2">
              <Waveform active={voiceActive || isSpeaking} />
              {isSpeaking && (
                <button
                  onClick={handleStopSpeaking}
                  className="px-3 py-1 bg-red-500/20 border border-red-500/40 text-red-300 rounded-lg text-xs font-semibold hover:bg-red-500/30 transition-colors"
                >
                  Stop Speaking ⏹️
                </button>
              )}
            </div>
          </div>

          {/* Animated AI Orb */}
          <div className="my-4 cursor-pointer" onClick={handlePushToTalk}>
            <OrbVisualizer status={voiceActive ? 'active' : 'idle'} />
          </div>

          {/* Speech status banner */}
          {speechStatus && (
            <div className="text-xs font-mono text-cyan-300 bg-cyan-500/10 px-3 py-1.5 rounded-lg border border-cyan-500/30 max-w-md text-center">
              {speechStatus}
            </div>
          )}

          {/* Voice Activation / Push to Talk Bar */}
          <div className="w-full max-w-md z-10 flex flex-col gap-3 mt-2">
            <div className="flex items-center justify-center gap-3">
              <motion.button
                onClick={handlePushToTalk}
                className={`flex items-center gap-2 px-6 py-3 rounded-xl font-semibold text-sm transition-all shadow-lg ${
                  voiceActive
                    ? 'bg-gradient-to-r from-red-500 to-pink-600 text-white shadow-red-500/30'
                    : 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-cyan-500/30 hover:shadow-cyan-500/50'
                }`}
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
              >
                <span>{voiceActive ? '🎙️ Listening (auto-stops on silence)...' : '🎙️ Continuous Voice (Speech Recognition)'}</span>
              </motion.button>
            </div>

            {/* Quick Prompt Input */}
            <form onSubmit={handleQuickSubmit} className="flex gap-2">
              <input
                type="text"
                value={quickInput}
                onChange={(e) => setQuickInput(e.target.value)}
                placeholder="Ask Tiyan anything or speak via voice..."
                className="flex-1 bg-navy-900 border border-navy-700 rounded-xl px-4 py-2.5 text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:border-cyan-500 transition-colors"
              />
              <button
                type="submit"
                className="bg-navy-700 hover:bg-cyan-600 text-slate-200 hover:text-white px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors border border-navy-600 hover:border-cyan-500"
              >
                Send ⚡
              </button>
            </form>
          </div>
        </div>

        {/* Right Side Status & Quick Stats */}
        <div className="flex flex-col gap-4">
          <div className="bg-navy-800/80 border border-navy-700 rounded-2xl p-5 flex flex-col gap-4 backdrop-blur-md">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold tracking-wider uppercase text-slate-400">System Telemetry</h3>
              <span className="text-[10px] font-mono text-cyan-400 bg-cyan-500/10 px-2 py-0.5 rounded">Win 11 x64</span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="bg-navy-900/80 border border-navy-700/60 p-3 rounded-xl flex flex-col gap-1">
                <span className="text-[11px] text-slate-400">CPU Usage</span>
                <div className="flex items-baseline justify-between">
                  <span className="text-lg font-mono font-bold text-slate-100">{telemetry?.cpuUsage ?? 0}%</span>
                  <span className="text-[10px] text-emerald-400 font-mono">Live</span>
                </div>
                <div className="w-full bg-navy-800 h-1.5 rounded-full overflow-hidden mt-1">
                  <div
                    className="bg-cyan-400 h-full rounded-full transition-all duration-300"
                    style={{ width: `${Math.min(100, Math.max(0, telemetry?.cpuUsage ?? 0))}%` }}
                  />
                </div>
              </div>

              <div className="bg-navy-900/80 border border-navy-700/60 p-3 rounded-xl flex flex-col gap-1">
                <span className="text-[11px] text-slate-400">RAM ({telemetry?.ramTotal ?? '8 GB'})</span>
                <div className="flex items-baseline justify-between">
                  <span className="text-lg font-mono font-bold text-slate-100">{telemetry?.ramUsage ?? 0}%</span>
                  <span className="text-[10px] text-cyan-400 font-mono">In Use</span>
                </div>
                <div className="w-full bg-navy-800 h-1.5 rounded-full overflow-hidden mt-1">
                  <div
                    className="bg-blue-500 h-full rounded-full transition-all duration-300"
                    style={{ width: `${Math.min(100, Math.max(0, telemetry?.ramUsage ?? 0))}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-2 pt-2 border-t border-navy-700/60">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">Ollama (Local :11434)</span>
                <StatusIndicator
                  label={telemetry?.ollamaStatus ?? 'offline'}
                  status={(telemetry?.ollamaStatus ?? 'offline') === 'online' ? 'ok' : 'error'}
                />
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">OmniRoute (Port :20128)</span>
                <StatusIndicator
                  label={telemetry?.omniRouteStatus ?? 'offline'}
                  status={(telemetry?.omniRouteStatus ?? 'offline') === 'online' ? 'ok' : 'error'}
                />
              </div>
            </div>
          </div>

          {/* Quick Shortcuts */}
          <div className="bg-navy-800/80 border border-navy-700 rounded-2xl p-5 flex flex-col gap-3 backdrop-blur-md flex-1">
            <h3 className="text-xs font-semibold tracking-wider uppercase text-slate-400">Quick Navigation</h3>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => onNavigateTab('chat')}
                className="flex items-center gap-2 p-2.5 rounded-xl bg-navy-900/60 border border-navy-700 hover:border-cyan-500/50 hover:bg-navy-900 text-left transition-all group"
              >
                <span className="text-lg">💬</span>
                <div>
                  <div className="text-xs font-semibold text-slate-200 group-hover:text-cyan-300">AI Chat &amp; Tools</div>
                  <div className="text-[10px] text-slate-500">Desktop &amp; Workspace</div>
                </div>
              </button>

              <button
                onClick={() => onNavigateTab('models')}
                className="flex items-center gap-2 p-2.5 rounded-xl bg-navy-900/60 border border-navy-700 hover:border-cyan-500/50 hover:bg-navy-900 text-left transition-all group"
              >
                <span className="text-lg">🧠</span>
                <div>
                  <div className="text-xs font-semibold text-slate-200 group-hover:text-cyan-300">Models</div>
                  <div className="text-[10px] text-slate-500">Switch engines</div>
                </div>
              </button>

              <button
                onClick={() => onNavigateTab('memory')}
                className="flex items-center gap-2 p-2.5 rounded-xl bg-navy-900/60 border border-navy-700 hover:border-cyan-500/50 hover:bg-navy-900 text-left transition-all group"
              >
                <span className="text-lg">💾</span>
                <div>
                  <div className="text-xs font-semibold text-slate-200 group-hover:text-cyan-300">Memory</div>
                  <div className="text-[10px] text-slate-500">SQLite store</div>
                </div>
              </button>

              <button
                onClick={() => onNavigateTab('settings')}
                className="flex items-center gap-2 p-2.5 rounded-xl bg-navy-900/60 border border-navy-700 hover:border-cyan-500/50 hover:bg-navy-900 text-left transition-all group"
              >
                <span className="text-lg">⚙️</span>
                <div>
                  <div className="text-xs font-semibold text-slate-200 group-hover:text-cyan-300">Settings</div>
                  <div className="text-[10px] text-slate-500">OmniRoute key &amp; paths</div>
                </div>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

