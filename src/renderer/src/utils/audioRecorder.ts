export interface AudioRecordingResult {
  blob: Blob
  durationMs: number
  timedOutNoSpeech?: boolean
}

export interface StartRecordingOptions {
  silenceThreshold?: number
  silenceTimeoutMs?: number
  noSpeechTimeoutMs?: number
  maxDurationMs?: number
  onVolumeChange?: (volume: number) => void
  onSpeechDetected?: () => void
}

export interface VoiceRecorderController {
  stop: () => Promise<AudioRecordingResult>
  cancel: () => void
  resultPromise: Promise<AudioRecordingResult>
}

export interface WarmAudioSession {
  stream: MediaStream
  audioContext: AudioContext
}

// ── Single Warm AudioContext & MediaStream Singleton ──────────────────────────
let warmStream: MediaStream | null = null
let warmAudioContext: AudioContext | null = null
let warmSessionPromise: Promise<WarmAudioSession> | null = null
let warmRefCount = 0

function isStreamLive(stream: MediaStream | null): stream is MediaStream {
  return Boolean(stream && stream.getAudioTracks().some((t) => t.readyState === 'live'))
}

function getAudioContextConstructor(): typeof AudioContext {
  return window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
}

/**
 * Acquire (or reuse) the single warm AudioContext & MediaStream.
 * Keeping these warm eliminates the 300-600ms microphone startup lag.
 */
export async function acquireWarmAudioSession(): Promise<WarmAudioSession> {
  warmRefCount += 1

  if (isStreamLive(warmStream) && warmAudioContext && warmAudioContext.state !== 'closed') {
    if (warmAudioContext.state === 'suspended') {
      await warmAudioContext.resume().catch(() => {})
    }
    return { stream: warmStream, audioContext: warmAudioContext }
  }

  if (warmSessionPromise) {
    return warmSessionPromise
  }

  warmSessionPromise = (async () => {
    try {
      if (!isStreamLive(warmStream)) {
        warmStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true
          }
        })
      }

      if (!warmAudioContext || warmAudioContext.state === 'closed') {
        const AudioContextClass = getAudioContextConstructor()
        warmAudioContext = new AudioContextClass()
      }

      if (warmAudioContext.state === 'suspended') {
        await warmAudioContext.resume().catch(() => {})
      }

      return { stream: warmStream, audioContext: warmAudioContext }
    } finally {
      warmSessionPromise = null
    }
  })()

  try {
    return await warmSessionPromise
  } catch (err) {
    warmRefCount = Math.max(0, warmRefCount - 1)
    throw err
  }
}

/**
 * Decrement warm reference count and release hardware only when no consumer holds a warm lease.
 */
export function releaseWarmAudioSession(): void {
  warmRefCount = Math.max(0, warmRefCount - 1)
  if (warmRefCount === 0) {
    if (warmStream) {
      warmStream.getTracks().forEach((track) => track.stop())
      warmStream = null
    }
    if (warmAudioContext && warmAudioContext.state !== 'closed') {
      warmAudioContext.close().catch(() => {})
      warmAudioContext = null
    }
  }
}

/**
 * Subtle futuristic two-tone activation chime played on wake trigger.
 */
export async function playActivationChime(): Promise<void> {
  try {
    let ctx = warmAudioContext
    let createdTemp = false
    if (!ctx || ctx.state === 'closed') {
      const AudioContextClass = getAudioContextConstructor()
      ctx = new AudioContextClass()
      createdTemp = true
    }
    if (ctx.state === 'suspended') {
      await ctx.resume().catch(() => {})
    }

    const now = ctx.currentTime
    const masterGain = ctx.createGain()
    masterGain.gain.setValueAtTime(0.001, now)
    masterGain.gain.exponentialRampToValueAtTime(0.075, now + 0.015)
    masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22)
    masterGain.connect(ctx.destination)

    const osc1 = ctx.createOscillator()
    osc1.type = 'sine'
    osc1.frequency.setValueAtTime(740, now)
    osc1.frequency.exponentialRampToValueAtTime(1108.73, now + 0.09)
    osc1.connect(masterGain)
    osc1.start(now)
    osc1.stop(now + 0.23)

    if (createdTemp) {
      setTimeout(() => {
        ctx?.close().catch(() => {})
      }, 300)
    }
  } catch {
    // non-fatal chime error
  }
}

export function notifyTtsStart(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('tiyan:tts-start'))
  }
}

export function notifyTtsEnd(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('tiyan:tts-end'))
  }
}

/**
 * Continuous microphone recorder with Web Audio API silence detection (VAD).
 * Reuses the warm AudioContext & MediaStream when available for instant 0ms capture startup.
 * Automatically stops recording after 1.4 seconds of silence following detected speech.
 * Enforces Jarvis barge-in by immediately cancelling active speech synthesis.
 */
export async function startVoiceRecording(
  options: StartRecordingOptions = {}
): Promise<VoiceRecorderController> {
  const {
    silenceThreshold = 14,
    silenceTimeoutMs = 1400,
    noSpeechTimeoutMs = 0,
    maxDurationMs = 20000,
    onVolumeChange,
    onSpeechDetected
  } = options

  // ── Jarvis Barge-In Interruption ──────────────────────────────────────────
  const speechSynth =
    typeof window !== 'undefined'
      ? (window as { speechSynthesis?: SpeechSynthesis }).speechSynthesis
      : undefined
  if (speechSynth) {
    speechSynth.cancel()
  }
  if (window.tiyan?.voice?.stop) {
    window.tiyan.voice.stop().catch(() => {})
  }
  notifyTtsEnd()

  // Reuse warm stream/context if already active; otherwise acquire transiently
  const usingWarmLease =
    warmRefCount > 0 && isStreamLive(warmStream) && warmAudioContext && warmAudioContext.state !== 'closed'

  let stream: MediaStream
  let audioContext: AudioContext

  if (usingWarmLease && warmStream && warmAudioContext) {
    stream = warmStream
    audioContext = warmAudioContext
    if (audioContext.state === 'suspended') {
      await audioContext.resume().catch(() => {})
    }
  } else {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true
      }
    })
    const AudioContextClass = getAudioContextConstructor()
    audioContext = new AudioContextClass()
  }

  const sourceNode = audioContext.createMediaStreamSource(stream)
  const analyserNode = audioContext.createAnalyser()
  analyserNode.fftSize = 512
  sourceNode.connect(analyserNode)

  const bufferLength = analyserNode.frequencyBinCount
  const dataArray = new Uint8Array(bufferLength)

  let mimeType = 'audio/webm;codecs=opus'
  if (!MediaRecorder.isTypeSupported(mimeType)) {
    mimeType = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : ''
  }

  const mediaRecorder = mimeType
    ? new MediaRecorder(stream, { mimeType })
    : new MediaRecorder(stream)

  const chunks: BlobPart[] = []
  mediaRecorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) {
      chunks.push(e.data)
    }
  }

  let isRecording = true
  let speechDetected = false
  let lastSpeechTimestamp = Date.now()
  let animationFrameId: number | null = null
  let maxTimerId: ReturnType<typeof setTimeout> | null = null
  const startTime = Date.now()

  let resolveResult!: (res: AudioRecordingResult) => void
  let rejectResult!: (err: unknown) => void
  const resultPromise = new Promise<AudioRecordingResult>((resolve, reject) => {
    resolveResult = resolve
    rejectResult = reject
  })

  const cleanup = (): void => {
    isRecording = false
    if (animationFrameId) {
      cancelAnimationFrame(animationFrameId)
      animationFrameId = null
    }
    if (maxTimerId) {
      clearTimeout(maxTimerId)
      maxTimerId = null
    }
    try {
      sourceNode.disconnect()
      analyserNode.disconnect()
      if (!usingWarmLease) {
        audioContext.close().catch(() => {})
      }
    } catch {
      // ignore
    }
    if (!usingWarmLease) {
      stream.getTracks().forEach((track) => track.stop())
    }
  }

  const stop = async (timedOutNoSpeech: boolean = false): Promise<AudioRecordingResult> => {
    if (!isRecording && chunks.length > 0) {
      return {
        blob: new Blob(chunks, { type: mediaRecorder.mimeType || 'audio/webm' }),
        durationMs: Date.now() - startTime,
        timedOutNoSpeech
      }
    }
    cleanup()
    return new Promise((resolve) => {
      mediaRecorder.onstop = () => {
        const finalBlob = new Blob(chunks, { type: mediaRecorder.mimeType || 'audio/webm' })
        resolve({
          blob: finalBlob,
          durationMs: Date.now() - startTime,
          timedOutNoSpeech
        })
      }
      if (mediaRecorder.state !== 'inactive') {
        mediaRecorder.stop()
      } else {
        const finalBlob = new Blob(chunks, { type: mediaRecorder.mimeType || 'audio/webm' })
        resolve({
          blob: finalBlob,
          durationMs: Date.now() - startTime,
          timedOutNoSpeech
        })
      }
    })
  }

  const cancel = (): void => {
    cleanup()
    if (mediaRecorder.state !== 'inactive') {
      try {
        mediaRecorder.stop()
      } catch {
        // ignore
      }
    }
    rejectResult(new Error('Recording cancelled by user'))
  }

  // Silence detection loop
  const checkAudioLevels = (): void => {
    if (!isRecording) return

    analyserNode.getByteFrequencyData(dataArray)
    let sum = 0
    for (let i = 0; i < bufferLength; i++) {
      sum += dataArray[i]
    }
    const average = sum / bufferLength
    onVolumeChange?.(average)

    if (average > silenceThreshold) {
      if (!speechDetected) {
        speechDetected = true
        onSpeechDetected?.()
      }
      lastSpeechTimestamp = Date.now()
    } else if (speechDetected) {
      if (Date.now() - lastSpeechTimestamp > silenceTimeoutMs) {
        // Automatically stop recording when silence is detected
        stop(false)
          .then((res) => resolveResult(res))
          .catch((err) => rejectResult(err))
        return
      }
    } else if (noSpeechTimeoutMs > 0 && Date.now() - startTime > noSpeechTimeoutMs) {
      // Follow-up listen timed out cleanly without speech
      stop(true)
        .then((res) => resolveResult(res))
        .catch((err) => rejectResult(err))
      return
    }

    animationFrameId = requestAnimationFrame(checkAudioLevels)
  }

  mediaRecorder.start(100)
  checkAudioLevels()

  maxTimerId = setTimeout(() => {
    if (isRecording) {
      stop()
        .then((res) => resolveResult(res))
        .catch((err) => rejectResult(err))
    }
  }, maxDurationMs)

  return {
    stop: async () => {
      const res = await stop(false)
      resolveResult(res)
      return res
    },
    cancel,
    resultPromise
  }
}

/**
 * Lightweight voice-onset barge-in detector using the echo-cancelled warm microphone stream.
 * Triggers `onBargeIn` when sustained human speech is detected while TIYAN TTS is playing.
 */
export async function startBargeInMonitor(onBargeIn: () => void): Promise<() => void> {
  let stopped = false
  let rafId = 0
  let leaseAcquired = false
  let sourceNode: MediaStreamAudioSourceNode | null = null
  let analyserNode: AnalyserNode | null = null

  const cleanup = (): void => {
    stopped = true
    if (rafId) cancelAnimationFrame(rafId)
    try {
      sourceNode?.disconnect()
      analyserNode?.disconnect()
    } catch {
      // ignore
    }
    if (leaseAcquired) {
      releaseWarmAudioSession()
      leaseAcquired = false
    }
  }

  try {
    const session = await acquireWarmAudioSession()
    leaseAcquired = true
    if (stopped) {
      cleanup()
      return cleanup
    }

    sourceNode = session.audioContext.createMediaStreamSource(session.stream)
    analyserNode = session.audioContext.createAnalyser()
    analyserNode.fftSize = 256
    sourceNode.connect(analyserNode)

    const timeData = new Float32Array(analyserNode.fftSize)
    let speechFrames = 0
    const startedAt = performance.now()

    const tick = (now: number): void => {
      if (stopped || !analyserNode) return

      // Brief 350ms grace window right after TTS begins so speaker start pop isn't misread
      if (now - startedAt < 350) {
        rafId = requestAnimationFrame(tick)
        return
      }

      analyserNode.getFloatTimeDomainData(timeData)
      let sumSq = 0
      for (let i = 0; i < timeData.length; i++) {
        sumSq += timeData[i] * timeData[i]
      }
      const rms = Math.sqrt(sumSq / timeData.length)

      if (rms > 0.085) {
        speechFrames += 1
        if (speechFrames >= 10) {
          cleanup()
          onBargeIn()
          return
        }
      } else {
        speechFrames = Math.max(0, speechFrames - 1)
      }

      rafId = requestAnimationFrame(tick)
    }

    rafId = requestAnimationFrame(tick)
  } catch {
    cleanup()
  }

  return cleanup
}
