export interface AudioRecordingResult {
  blob: Blob
  durationMs: number
}

export interface StartRecordingOptions {
  silenceThreshold?: number
  silenceTimeoutMs?: number
  maxDurationMs?: number
  onVolumeChange?: (volume: number) => void
  onSpeechDetected?: () => void
}

export interface VoiceRecorderController {
  stop: () => Promise<AudioRecordingResult>
  cancel: () => void
  resultPromise: Promise<AudioRecordingResult>
}

/**
 * Continuous microphone recorder with Web Audio API silence detection (VAD).
 * Automatically stops recording after 1.4 seconds of silence following detected speech.
 * Enforces Jarvis barge-in by immediately cancelling active speech synthesis.
 */
export async function startVoiceRecording(
  options: StartRecordingOptions = {}
): Promise<VoiceRecorderController> {
  const {
    silenceThreshold = 14,
    silenceTimeoutMs = 1400,
    maxDurationMs = 20000,
    onVolumeChange,
    onSpeechDetected
  } = options

  // ── Jarvis Barge-In Interruption ──────────────────────────────────────────
  if ('speechSynthesis' in window) {
    window.speechSynthesis.cancel()
  }
  if (window.tiyan?.voice?.stop) {
    window.tiyan.voice.stop().catch(() => {})
  }

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true
    }
  })

  const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext
  const audioContext = new AudioContextClass()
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
  let maxTimerId: any = null
  const startTime = Date.now()

  let resolveResult!: (res: AudioRecordingResult) => void
  let rejectResult!: (err: any) => void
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
      audioContext.close().catch(() => {})
    } catch {
      // ignore
    }
    stream.getTracks().forEach((track) => track.stop())
  }

  const stop = async (): Promise<AudioRecordingResult> => {
    if (!isRecording && chunks.length > 0) {
      return {
        blob: new Blob(chunks, { type: mediaRecorder.mimeType || 'audio/webm' }),
        durationMs: Date.now() - startTime
      }
    }
    cleanup()
    return new Promise((resolve) => {
      mediaRecorder.onstop = () => {
        const finalBlob = new Blob(chunks, { type: mediaRecorder.mimeType || 'audio/webm' })
        resolve({
          blob: finalBlob,
          durationMs: Date.now() - startTime
        })
      }
      if (mediaRecorder.state !== 'inactive') {
        mediaRecorder.stop()
      } else {
        const finalBlob = new Blob(chunks, { type: mediaRecorder.mimeType || 'audio/webm' })
        resolve({
          blob: finalBlob,
          durationMs: Date.now() - startTime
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
        stop().then((res) => resolveResult(res)).catch((err) => rejectResult(err))
        return
      }
    }

    animationFrameId = requestAnimationFrame(checkAudioLevels)
  }

  mediaRecorder.start(100)
  checkAudioLevels()

  maxTimerId = setTimeout(() => {
    if (isRecording) {
      stop().then((res) => resolveResult(res)).catch((err) => rejectResult(err))
    }
  }, maxDurationMs)

  return {
    stop: async () => {
      const res = await stop()
      resolveResult(res)
      return res
    },
    cancel,
    resultPromise
  }
}
