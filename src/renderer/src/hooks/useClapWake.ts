import { useEffect, useRef, useState } from 'react'
import { acquireWarmAudioSession, releaseWarmAudioSession } from '../utils/audioRecorder'

export interface UseClapWakeOptions {
  enabled: boolean
  requireDoubleClap?: boolean
  sensitivity?: number // 0.1 to 1.0 (default 0.65)
  cooldownMs?: number // default 1500
  doubleClapMinMs?: number // default 150
  doubleClapMaxMs?: number // default 650
  paused?: boolean // e.g., pause while voice recording is active
  isTtsSpeaking?: boolean
  onClap?: (clapCount: 1 | 2) => void
  onWake: () => void
}

export interface UseClapWakeResult {
  isArmed: boolean
  isPausedForTts: boolean
  lastPeakLevel: number
  lastWakeAt: number | null
  error: string | null
}

const BANDPASS_FREQUENCY_HZ = 1800
const BANDPASS_Q = 0.8
const CLAP_DEBOUNCE_MS = 115
const TTS_POST_COOLDOWN_MS = 400

export function useClapWake({
  enabled,
  requireDoubleClap = true,
  sensitivity = 0.65,
  cooldownMs = 1500,
  doubleClapMinMs = 150,
  doubleClapMaxMs = 650,
  paused = false,
  isTtsSpeaking = false,
  onClap,
  onWake
}: UseClapWakeOptions): UseClapWakeResult {
  const [isArmed, setIsArmed] = useState(false)
  const [isPausedForTts, setIsPausedForTts] = useState(false)
  const [lastPeakLevel, setLastPeakLevel] = useState(0)
  const [lastWakeAt, setLastWakeAt] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)

  const onWakeRef = useRef(onWake)
  const onClapRef = useRef(onClap)
  const optionsRef = useRef({
    requireDoubleClap,
    sensitivity,
    cooldownMs,
    doubleClapMinMs,
    doubleClapMaxMs,
    paused,
    isTtsSpeaking
  })
  const externalTtsActiveRef = useRef(false)

  useEffect(() => {
    onWakeRef.current = onWake
  }, [onWake])

  useEffect(() => {
    onClapRef.current = onClap
  }, [onClap])

  useEffect(() => {
    optionsRef.current = {
      requireDoubleClap,
      sensitivity,
      cooldownMs,
      doubleClapMinMs,
      doubleClapMaxMs,
      paused,
      isTtsSpeaking
    }
  }, [
    requireDoubleClap,
    sensitivity,
    cooldownMs,
    doubleClapMinMs,
    doubleClapMaxMs,
    paused,
    isTtsSpeaking
  ])

  // Track custom TTS lifecycle events from PowerShell & Web Speech synthesis
  useEffect(() => {
    const handleTtsStart = (): void => {
      externalTtsActiveRef.current = true
    }
    const handleTtsEnd = (): void => {
      externalTtsActiveRef.current = false
    }
    window.addEventListener('tiyan:tts-start', handleTtsStart)
    window.addEventListener('tiyan:tts-end', handleTtsEnd)
    return () => {
      window.removeEventListener('tiyan:tts-start', handleTtsStart)
      window.removeEventListener('tiyan:tts-end', handleTtsEnd)
    }
  }, [])

  useEffect(() => {
    if (!enabled) {
      setIsArmed(false)
      setIsPausedForTts(false)
      setLastPeakLevel(0)
      setError(null)
      return
    }

    let cancelled = false
    let rafId = 0
    let leaseAcquired = false
    let sourceNode: MediaStreamAudioSourceNode | null = null
    let bandPassFilter: BiquadFilterNode | null = null
    let analyserNode: AnalyserNode | null = null

    let firstClapAt: number | null = null
    let lastClapPeakAt = 0
    let cooldownUntil = 0
    let ttsCooldownUntil = 0
    let wasTtsSpeaking = false
    let wasRecordingPaused = false
    let noiseFloor = 0.012
    let lastMeterUpdate = 0

    const startDetection = async (): Promise<void> => {
      try {
        const session = await acquireWarmAudioSession()
        leaseAcquired = true

        if (cancelled) {
          releaseWarmAudioSession()
          leaseAcquired = false
          return
        }

        const { stream, audioContext } = session
        sourceNode = audioContext.createMediaStreamSource(stream)

        // 1800 Hz band-pass filter (Q=0.8) isolates crisp hand-clap transients
        bandPassFilter = audioContext.createBiquadFilter()
        bandPassFilter.type = 'bandpass'
        bandPassFilter.frequency.value = BANDPASS_FREQUENCY_HZ
        bandPassFilter.Q.value = BANDPASS_Q

        analyserNode = audioContext.createAnalyser()
        analyserNode.fftSize = 256
        analyserNode.smoothingTimeConstant = 0.1

        sourceNode.connect(bandPassFilter)
        bandPassFilter.connect(analyserNode)

        const timeData = new Float32Array(analyserNode.fftSize)
        setIsArmed(true)
        setError(null)

        const tick = (now: number): void => {
          if (cancelled || !analyserNode) return

          const opts = optionsRef.current
          const synth = (window as { speechSynthesis?: SpeechSynthesis }).speechSynthesis
          const ttsCurrentlySpeaking = Boolean(
            opts.isTtsSpeaking || externalTtsActiveRef.current || synth?.speaking
          )

          // Pause detection while TTS is speaking + enforce 400ms cooldown after TTS finishes
          if (ttsCurrentlySpeaking) {
            wasTtsSpeaking = true
            firstClapAt = null
            setIsPausedForTts(true)
            rafId = requestAnimationFrame(tick)
            return
          }

          if (wasTtsSpeaking) {
            wasTtsSpeaking = false
            ttsCooldownUntil = now + TTS_POST_COOLDOWN_MS
          }

          if (now < ttsCooldownUntil) {
            setIsPausedForTts(true)
            rafId = requestAnimationFrame(tick)
            return
          }

          setIsPausedForTts(false)

          // Pause detection while active voice recording is capturing user speech
          if (opts.paused) {
            wasRecordingPaused = true
            firstClapAt = null
            rafId = requestAnimationFrame(tick)
            return
          }

          if (wasRecordingPaused) {
            wasRecordingPaused = false
            cooldownUntil = Math.max(cooldownUntil, now + 400)
          }

          analyserNode.getFloatTimeDomainData(timeData)

          let peak = 0
          let sumSq = 0
          for (let i = 0; i < timeData.length; i++) {
            const sample = Math.abs(timeData[i])
            if (sample > peak) peak = sample
            sumSq += sample * sample
          }
          const rms = Math.sqrt(sumSq / timeData.length)

          // Smooth ambient baseline update when not clipping
          noiseFloor = noiseFloor * 0.96 + Math.min(rms, 0.15) * 0.04

          if (now - lastMeterUpdate > 90) {
            lastMeterUpdate = now
            setLastPeakLevel(Math.min(100, Math.round(peak * 250)))
          }

          // Expire stale single-clap window
          if (firstClapAt !== null && now - firstClapAt > opts.doubleClapMaxMs) {
            firstClapAt = null
          }

          if (now >= cooldownUntil && now - lastClapPeakAt >= CLAP_DEBOUNCE_MS) {
            const clampedSens = Math.max(0.1, Math.min(1.0, opts.sensitivity))
            const amplitudeThreshold = 0.28 - clampedSens * 0.23 // 0.257 (low sens) -> 0.05 (high sens)
            const dynamicFloorThreshold = Math.max(amplitudeThreshold, noiseFloor * 3.1)

            // Transient peak must sharply exceed ambient noise floor
            if (peak >= dynamicFloorThreshold && peak > rms * 1.45) {
              lastClapPeakAt = now

              if (!opts.requireDoubleClap) {
                firstClapAt = null
                cooldownUntil = now + opts.cooldownMs
                setLastWakeAt(Date.now())
                onClapRef.current?.(1)
                onWakeRef.current()
              } else if (firstClapAt === null) {
                firstClapAt = now
                onClapRef.current?.(1)
              } else {
                const delta = now - firstClapAt
                if (delta >= opts.doubleClapMinMs && delta <= opts.doubleClapMaxMs) {
                  firstClapAt = null
                  cooldownUntil = now + opts.cooldownMs
                  setLastWakeAt(Date.now())
                  onClapRef.current?.(2)
                  onWakeRef.current()
                } else if (delta > opts.doubleClapMaxMs) {
                  firstClapAt = now
                  onClapRef.current?.(1)
                }
              }
            }
          }

          rafId = requestAnimationFrame(tick)
        }

        rafId = requestAnimationFrame(tick)
      } catch (err: unknown) {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : String(err)
          setError(msg)
          setIsArmed(false)
        }
      }
    }

    void startDetection()

    return () => {
      cancelled = true
      if (rafId) cancelAnimationFrame(rafId)
      try {
        sourceNode?.disconnect()
        bandPassFilter?.disconnect()
        analyserNode?.disconnect()
      } catch {
        // ignore
      }
      if (leaseAcquired) {
        releaseWarmAudioSession()
      }
      setIsArmed(false)
    }
  }, [enabled])

  return {
    isArmed,
    isPausedForTts,
    lastPeakLevel,
    lastWakeAt,
    error
  }
}
