import { useCallback, useEffect, useRef, useState } from 'react';
import { voiceService } from '../services/apiServices';
import { extractErrorMessage } from '../lib/api';

export type VoiceRecognitionState =
  | 'idle'
  | 'requesting'
  | 'listening'
  | 'processing'
  | 'speaking'
  | 'error';

export type RecognitionMode = 'speech-recognition' | 'media-recorder';

export interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<{
    isFinal: boolean;
    0: { transcript: string };
  }>;
}

export interface SpeechRecognitionErrorEventLike {
  error: string;
}

export interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives?: number;
  start(): void;
  stop(): void;
  abort(): void;
  onstart: (() => void) | null;
  onspeechstart?: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
}

export interface SpeechRecognitionConstructor {
  new (): SpeechRecognitionLike;
}

declare global {
  interface Window {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  }
}

export function appendTranscriptSegment(existing: string, segment: string): string {
  const cleanExisting = existing.trim();
  const cleanSegment = segment.trim();
  if (!cleanSegment) return cleanExisting;
  if (!cleanExisting) return cleanSegment;
  return `${cleanExisting} ${cleanSegment}`.replace(/\s+/g, ' ').trim();
}

export function combineTranscriptParts(finalized: string, interim: string): string {
  const cleanFinal = finalized.trim();
  const cleanInterim = interim.trim();
  if (!cleanFinal) return cleanInterim;
  if (!cleanInterim) return cleanFinal;
  return `${cleanFinal} ${cleanInterim}`.replace(/\s+/g, ' ').trim();
}

function mapMediaErrorMessage(err: unknown): string {
  if (err instanceof DOMException) {
    if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
      return 'Microphone permission was denied. Allow microphone access and try again.';
    }
    if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
      return 'No microphone was found. Connect a microphone or use the text input below.';
    }
    if (err.name === 'NotReadableError' || err.name === 'TrackStartError') {
      return 'Microphone is currently in use by another application.';
    }
  }
  return 'Microphone is unavailable or could not be opened.';
}

export interface UseVoiceRecognitionOptions {
  language: string;
  silenceTimeoutMs: number;
  recordingChunkMs: number;
  onFinalUtterance: (question: string) => Promise<void>;
  transcribeAudio?: (audio: Blob, language: string) => Promise<{ text: string }>;
}

const DEFAULT_WAVE_BARS = Array.from({ length: 36 }, () => 12);
const VOICE_ACTIVITY_RMS_THRESHOLD = 0.025;
const SPEECH_RECOGNITION_RMS_THRESHOLD = 0.035;

export function useVoiceRecognition({
  language,
  silenceTimeoutMs,
  recordingChunkMs,
  onFinalUtterance,
  transcribeAudio = voiceService.transcribe,
}: UseVoiceRecognitionOptions) {
  const [voiceState, setVoiceState] = useState<VoiceRecognitionState>('idle');
  const [finalizedTranscript, setFinalizedTranscript] = useState('');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [recognitionMode, setRecognitionMode] = useState<RecognitionMode>('speech-recognition');
  const [waveBars, setWaveBars] = useState<number[]>(DEFAULT_WAVE_BARS);

  const voiceStateRef = useRef<VoiceRecognitionState>('idle');
  const languageRef = useRef(language);
  const silenceTimeoutMsRef = useRef(silenceTimeoutMs);
  const recordingChunkMsRef = useRef(recordingChunkMs);
  const onFinalUtteranceRef = useRef(onFinalUtterance);
  const transcribeAudioRef = useRef(transcribeAudio);

  const sessionActiveRef = useRef(false);
  const manualStopRef = useRef(false);
  const pausedForTtsRef = useRef(false);
  const isSubmittingRef = useRef(false);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const recognitionActiveRef = useRef(false);
  const recognitionRunIdRef = useRef(0);
  const processedFinalMapRef = useRef<Map<number, string>>(new Map());
  const restartTimerRef = useRef<number | null>(null);

  const accumulatedFinalTextRef = useRef('');
  const interimTextRef = useRef('');
  const lastObservedSpeechKeyRef = useRef('');
  const lastSpeechActivityAtRef = useRef(0);
  const silenceTimerRef = useRef<number | null>(null);

  const useMediaFallbackRef = useRef(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaRecordingTimerRef = useRef<number | null>(null);
  const mediaHasSpeechRef = useRef(false);
  const mediaStopActionRef = useRef<'auto' | 'manual_send' | 'discard'>('auto');
  const transcribingRef = useRef(false);
  const pendingManualSendRef = useRef(false);

  const streamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const animationFrameRef = useRef<number | null>(null);

  useEffect(() => {
    languageRef.current = language;
  }, [language]);

  useEffect(() => {
    silenceTimeoutMsRef.current = silenceTimeoutMs;
  }, [silenceTimeoutMs]);

  useEffect(() => {
    recordingChunkMsRef.current = recordingChunkMs;
  }, [recordingChunkMs]);

  useEffect(() => {
    onFinalUtteranceRef.current = onFinalUtterance;
  }, [onFinalUtterance]);

  useEffect(() => {
    transcribeAudioRef.current = transcribeAudio;
  }, [transcribeAudio]);

  const setVoiceStateSync = useCallback((next: VoiceRecognitionState) => {
    voiceStateRef.current = next;
    setVoiceState(next);
  }, []);

  const syncTranscriptDisplay = useCallback(() => {
    setFinalizedTranscript(accumulatedFinalTextRef.current);
    setInterimTranscript(interimTextRef.current);
  }, []);

  const clearSilenceTimer = useCallback(() => {
    if (silenceTimerRef.current !== null) {
      window.clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
  }, []);

  const clearRestartTimer = useCallback(() => {
    if (restartTimerRef.current !== null) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
  }, []);

  const clearMediaRecordingTimer = useCallback(() => {
    if (mediaRecordingTimerRef.current !== null) {
      window.clearTimeout(mediaRecordingTimerRef.current);
      mediaRecordingTimerRef.current = null;
    }
  }, []);

  const teardownRecognitionInstance = useCallback(() => {
    clearRestartTimer();
    recognitionRunIdRef.current += 1;
    const current = recognitionRef.current;
    recognitionRef.current = null;
    recognitionActiveRef.current = false;
    if (current) {
      current.onstart = null;
      current.onspeechstart = null;
      current.onresult = null;
      current.onerror = null;
      current.onend = null;
      try {
        current.stop();
      } catch {
        try {
          current.abort();
        } catch {
          // Already stopped.
        }
      }
    }
  }, [clearRestartTimer]);

  const stopMediaRecorder = useCallback(
    (action: 'auto' | 'manual_send' | 'discard') => {
      clearMediaRecordingTimer();
      mediaStopActionRef.current = action;
      const recorder = mediaRecorderRef.current;
      if (recorder && recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          // Recorder already inactive.
        }
      }
    },
    [clearMediaRecordingTimer]
  );

  const releaseMediaResources = useCallback(() => {
    if (animationFrameRef.current !== null) {
      window.cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (audioContextRef.current) {
      void audioContextRef.current.close().catch(() => undefined);
      audioContextRef.current = null;
    }
    analyserRef.current = null;
    setWaveBars(DEFAULT_WAVE_BARS);
  }, []);

  const submitCurrentTranscript = useCallback(
    async (trigger: 'silence' | 'manual') => {
      if (isSubmittingRef.current) return;
      clearSilenceTimer();
      clearRestartTimer();

      const question = combineTranscriptParts(
        accumulatedFinalTextRef.current,
        interimTextRef.current
      );

      if (!question) {
        if (trigger === 'manual') {
          sessionActiveRef.current = false;
          manualStopRef.current = true;
          teardownRecognitionInstance();
          stopMediaRecorder('discard');
          setVoiceStateSync('idle');
        }
        return;
      }

      isSubmittingRef.current = true;
      pausedForTtsRef.current = true;
      if (trigger === 'manual') {
        sessionActiveRef.current = false;
      }
      teardownRecognitionInstance();
      stopMediaRecorder('discard');

      accumulatedFinalTextRef.current = '';
      interimTextRef.current = '';
      lastObservedSpeechKeyRef.current = '';
      syncTranscriptDisplay();
      setVoiceStateSync('processing');

      try {
        await onFinalUtteranceRef.current(question);
      } finally {
        isSubmittingRef.current = false;
      }
    },
    [
      clearRestartTimer,
      clearSilenceTimer,
      setVoiceStateSync,
      stopMediaRecorder,
      syncTranscriptDisplay,
      teardownRecognitionInstance,
    ]
  );

  const scheduleSilenceSubmit = useCallback(() => {
    clearSilenceTimer();
    const timeoutMs = Math.max(500, silenceTimeoutMsRef.current);

    const checkAndSubmit = () => {
      silenceTimerRef.current = null;
      if (
        !sessionActiveRef.current ||
        manualStopRef.current ||
        pausedForTtsRef.current ||
        isSubmittingRef.current ||
        voiceStateRef.current !== 'listening'
      ) {
        return;
      }

      const elapsed = Date.now() - lastSpeechActivityAtRef.current;
      const targetTimeout = Math.max(500, silenceTimeoutMsRef.current);
      if (elapsed < targetTimeout - 50) {
        const remaining = Math.max(150, targetTimeout - elapsed);
        silenceTimerRef.current = window.setTimeout(checkAndSubmit, remaining);
        return;
      }

      void submitCurrentTranscript('silence');
    };

    silenceTimerRef.current = window.setTimeout(checkAndSubmit, timeoutMs);
  }, [clearSilenceTimer, submitCurrentTranscript]);

  const startMediaRecorderCycle = useCallback(() => {
    if (
      !sessionActiveRef.current ||
      manualStopRef.current ||
      pausedForTtsRef.current ||
      isSubmittingRef.current ||
      !streamRef.current?.active
    ) {
      return;
    }

    if (typeof MediaRecorder === 'undefined') {
      setError('Audio recording is not supported in this browser.');
      sessionActiveRef.current = false;
      setVoiceStateSync('error');
      return;
    }

    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      return;
    }

    const mimeType = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find((type) =>
      MediaRecorder.isTypeSupported(type)
    );

    let chunks: Blob[] = [];
    mediaHasSpeechRef.current = false;
    mediaStopActionRef.current = 'auto';
    lastSpeechActivityAtRef.current = Date.now();

    const recorder = mimeType
      ? new MediaRecorder(streamRef.current, { mimeType })
      : new MediaRecorder(streamRef.current);
    mediaRecorderRef.current = recorder;

    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) {
        chunks.push(event.data);
      }
    };

    recorder.onstop = async () => {
      clearMediaRecordingTimer();
      mediaRecorderRef.current = null;
      const action = mediaStopActionRef.current;
      const blob = new Blob(chunks, {
        type: recorder.mimeType || mimeType || 'audio/webm',
      });
      chunks = [];

      if (action === 'discard' || !sessionActiveRef.current) {
        return;
      }

      const hadVoice = mediaHasSpeechRef.current;
      const shouldSkipEmptyAuto = action === 'auto' && (blob.size < 800 || !hadVoice);
      const shouldSkipEmptyManual = action === 'manual_send' && blob.size === 0;
      if (shouldSkipEmptyAuto || shouldSkipEmptyManual) {
        if (action === 'manual_send' || pendingManualSendRef.current) {
          pendingManualSendRef.current = false;
          if (accumulatedFinalTextRef.current.trim()) {
            await submitCurrentTranscript('manual');
          } else {
            sessionActiveRef.current = false;
            manualStopRef.current = true;
            setVoiceStateSync('idle');
          }
          return;
        }
        if (
          sessionActiveRef.current &&
          !manualStopRef.current &&
          !pausedForTtsRef.current &&
          voiceStateRef.current === 'listening'
        ) {
          window.setTimeout(() => startMediaRecorderCycle(), 180);
        }
        return;
      }

      transcribingRef.current = true;
      setIsTranscribing(true);
      setNotice('Transcribing your voice...');
      try {
        const result = await transcribeAudioRef.current(blob, languageRef.current);
        const cleanText = result.text?.trim() || '';
        if (cleanText) {
          accumulatedFinalTextRef.current = appendTranscriptSegment(
            accumulatedFinalTextRef.current,
            cleanText
          );
          syncTranscriptDisplay();
        }
        transcribingRef.current = false;
        setIsTranscribing(false);
        setNotice('');

        if (action === 'manual_send' || pendingManualSendRef.current) {
          pendingManualSendRef.current = false;
          if (accumulatedFinalTextRef.current.trim()) {
            await submitCurrentTranscript('manual');
          } else {
            sessionActiveRef.current = false;
            manualStopRef.current = true;
            setVoiceStateSync('idle');
          }
          return;
        }

        const silenceElapsed = Date.now() - lastSpeechActivityAtRef.current;
        if (
          accumulatedFinalTextRef.current.trim() &&
          silenceElapsed >= silenceTimeoutMsRef.current - 150
        ) {
          await submitCurrentTranscript('silence');
          return;
        }

        if (
          sessionActiveRef.current &&
          !manualStopRef.current &&
          !pausedForTtsRef.current &&
          voiceStateRef.current === 'listening'
        ) {
          startMediaRecorderCycle();
        }
      } catch (err) {
        transcribingRef.current = false;
        pendingManualSendRef.current = false;
        setIsTranscribing(false);
        setNotice('');
        sessionActiveRef.current = false;
        setError(
          extractErrorMessage(
            err,
            'Voice transcription failed. Check your connection or use the text input.'
          )
        );
        setVoiceStateSync('error');
      }
    };

    try {
      recorder.start(1000);
    } catch {
      recorder.start();
    }

    mediaRecordingTimerRef.current = window.setTimeout(() => {
      if (recorder.state === 'recording') {
        mediaStopActionRef.current = 'auto';
        recorder.stop();
      }
    }, Math.max(10000, recordingChunkMsRef.current));
  }, [
    clearMediaRecordingTimer,
    setVoiceStateSync,
    submitCurrentTranscript,
    syncTranscriptDisplay,
  ]);

  const launchSpeechRecognition = useCallback(() => {
    if (
      !sessionActiveRef.current ||
      manualStopRef.current ||
      pausedForTtsRef.current ||
      isSubmittingRef.current ||
      useMediaFallbackRef.current
    ) {
      return;
    }

    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) {
      useMediaFallbackRef.current = true;
      setRecognitionMode('media-recorder');
      setNotice('Browser speech recognition is unavailable — using Groq Whisper recording.');
      startMediaRecorderCycle();
      return;
    }

    teardownRecognitionInstance();

    const runId = recognitionRunIdRef.current;
    processedFinalMapRef.current = new Map();

    const recognition = new Recognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    recognition.lang = languageRef.current;

    recognition.onstart = () => {
      if (runId !== recognitionRunIdRef.current) return;
      recognitionActiveRef.current = true;
      setVoiceStateSync('listening');
    };

    recognition.onspeechstart = () => {
      if (runId !== recognitionRunIdRef.current) return;
      lastSpeechActivityAtRef.current = Date.now();
    };

    recognition.onresult = (event: SpeechRecognitionEventLike) => {
      if (runId !== recognitionRunIdRef.current) return;
      if (
        manualStopRef.current ||
        pausedForTtsRef.current ||
        isSubmittingRef.current ||
        voiceStateRef.current !== 'listening'
      ) {
        return;
      }

      let newlyFinalized = '';
      const interimParts: string[] = [];
      const resultIndex = Math.max(0, event.resultIndex ?? 0);

      for (let i = 0; i < event.results.length; i++) {
        const result = event.results[i];
        const raw = result?.[0]?.transcript ?? '';
        const text = raw.trim();
        if (!text) continue;

        if (result.isFinal) {
          const previousAtIndex = processedFinalMapRef.current.get(i);
          if (i >= resultIndex && previousAtIndex !== text) {
            processedFinalMapRef.current.set(i, text);
            newlyFinalized = appendTranscriptSegment(newlyFinalized, text);
          } else if (previousAtIndex === undefined) {
            processedFinalMapRef.current.set(i, text);
            newlyFinalized = appendTranscriptSegment(newlyFinalized, text);
          }
        } else {
          interimParts.push(text);
        }
      }

      if (newlyFinalized) {
        accumulatedFinalTextRef.current = appendTranscriptSegment(
          accumulatedFinalTextRef.current,
          newlyFinalized
        );
      }

      interimTextRef.current = interimParts.join(' ').trim();
      syncTranscriptDisplay();

      const speechKey = `${accumulatedFinalTextRef.current}|${interimTextRef.current}`;
      if (
        (accumulatedFinalTextRef.current || interimTextRef.current) &&
        speechKey !== lastObservedSpeechKeyRef.current
      ) {
        lastObservedSpeechKeyRef.current = speechKey;
        lastSpeechActivityAtRef.current = Date.now();
        scheduleSilenceSubmit();
      }
    };

    recognition.onerror = (event: SpeechRecognitionErrorEventLike) => {
      if (runId !== recognitionRunIdRef.current) return;
      if (event.error === 'aborted' || event.error === 'no-speech') {
        return;
      }

      if (event.error === 'not-allowed') {
        sessionActiveRef.current = false;
        manualStopRef.current = true;
        clearSilenceTimer();
        teardownRecognitionInstance();
        setError('Microphone permission was denied. Allow microphone access and try again.');
        setVoiceStateSync('error');
        return;
      }

      if (event.error === 'audio-capture') {
        sessionActiveRef.current = false;
        manualStopRef.current = true;
        clearSilenceTimer();
        teardownRecognitionInstance();
        setError('Microphone audio could not be captured. Check your microphone connection.');
        setVoiceStateSync('error');
        return;
      }

      if (
        event.error === 'network' ||
        event.error === 'service-not-allowed' ||
        event.error === 'language-not-supported'
      ) {
        if (interimTextRef.current.trim()) {
          accumulatedFinalTextRef.current = appendTranscriptSegment(
            accumulatedFinalTextRef.current,
            interimTextRef.current
          );
          interimTextRef.current = '';
          syncTranscriptDisplay();
        }

        if (event.error === 'network' && typeof navigator !== 'undefined' && navigator.onLine === false) {
          sessionActiveRef.current = false;
          clearSilenceTimer();
          teardownRecognitionInstance();
          setError('Network connection lost. Your captured text has been preserved.');
          setVoiceStateSync('error');
          return;
        }

        if (typeof MediaRecorder !== 'undefined' && streamRef.current?.active) {
          teardownRecognitionInstance();
          clearSilenceTimer();
          useMediaFallbackRef.current = true;
          setRecognitionMode('media-recorder');
          setError('');
          setNotice(
            event.error === 'language-not-supported'
              ? 'Browser speech recognition does not support this language — switched to Groq Whisper recording.'
              : 'Browser speech service unavailable — switched to Groq Whisper recording.'
          );
          setVoiceStateSync('listening');
          startMediaRecorderCycle();
          return;
        }
      }

      sessionActiveRef.current = false;
      clearSilenceTimer();
      teardownRecognitionInstance();
      setError(`Speech recognition error: ${event.error}`);
      setVoiceStateSync('error');
    };

    recognition.onend = () => {
      if (runId !== recognitionRunIdRef.current) return;
      recognitionActiveRef.current = false;
      recognitionRef.current = null;

      if (
        !sessionActiveRef.current ||
        manualStopRef.current ||
        pausedForTtsRef.current ||
        isSubmittingRef.current ||
        useMediaFallbackRef.current
      ) {
        return;
      }

      // Preserve any partial interim phrase before restarting so no words are lost.
      if (interimTextRef.current.trim()) {
        accumulatedFinalTextRef.current = appendTranscriptSegment(
          accumulatedFinalTextRef.current,
          interimTextRef.current
        );
        interimTextRef.current = '';
        syncTranscriptDisplay();
        lastSpeechActivityAtRef.current = Date.now();
        scheduleSilenceSubmit();
      } else if (accumulatedFinalTextRef.current.trim() && silenceTimerRef.current === null) {
        scheduleSilenceSubmit();
      }

      if (voiceStateRef.current === 'listening') {
        clearRestartTimer();
        restartTimerRef.current = window.setTimeout(() => {
          restartTimerRef.current = null;
          if (
            sessionActiveRef.current &&
            !manualStopRef.current &&
            !pausedForTtsRef.current &&
            !useMediaFallbackRef.current &&
            voiceStateRef.current === 'listening'
          ) {
            launchSpeechRecognition();
          }
        }, 120);
      }
    };

    recognitionRef.current = recognition;
    recognitionActiveRef.current = true;

    try {
      recognition.start();
    } catch {
      recognitionActiveRef.current = false;
      recognitionRef.current = null;
      if (typeof MediaRecorder !== 'undefined' && streamRef.current?.active) {
        useMediaFallbackRef.current = true;
        setRecognitionMode('media-recorder');
        setNotice('Switched to Groq Whisper audio recording.');
        startMediaRecorderCycle();
      } else {
        sessionActiveRef.current = false;
        setError('Could not start speech recognition in this browser.');
        setVoiceStateSync('error');
      }
    }
  }, [
    clearRestartTimer,
    clearSilenceTimer,
    scheduleSilenceSubmit,
    setVoiceStateSync,
    startMediaRecorderCycle,
    syncTranscriptDisplay,
    teardownRecognitionInstance,
  ]);

  const startWaveformLoop = useCallback(() => {
    if (!analyserRef.current) return;
    if (animationFrameRef.current !== null) {
      window.cancelAnimationFrame(animationFrameRef.current);
    }

    const animate = () => {
      const analyser = analyserRef.current;
      if (!analyser) return;

      const freqValues = new Uint8Array(analyser.frequencyBinCount);
      analyser.getByteFrequencyData(freqValues);
      setWaveBars(
        Array.from({ length: 36 }, (_, index) => {
          const value = freqValues[(index * 2) % freqValues.length] || 0;
          return Math.max(8, Math.min(64, value / 2.8));
        })
      );

      if (
        sessionActiveRef.current &&
        !manualStopRef.current &&
        !pausedForTtsRef.current &&
        voiceStateRef.current === 'listening' &&
        typeof analyser.getByteTimeDomainData === 'function'
      ) {
        const timeValues = new Uint8Array(analyser.fftSize);
        analyser.getByteTimeDomainData(timeValues);
        let sumSquares = 0;
        for (let i = 0; i < timeValues.length; i++) {
          const sample = (timeValues[i] - 128) / 128;
          sumSquares += sample * sample;
        }
        const rms = Math.sqrt(sumSquares / Math.max(1, timeValues.length));

        if (useMediaFallbackRef.current) {
          if (rms > VOICE_ACTIVITY_RMS_THRESHOLD) {
            mediaHasSpeechRef.current = true;
            lastSpeechActivityAtRef.current = Date.now();
          } else if (
            mediaHasSpeechRef.current &&
            mediaRecorderRef.current?.state === 'recording' &&
            Date.now() - lastSpeechActivityAtRef.current >= silenceTimeoutMsRef.current
          ) {
            stopMediaRecorder('auto');
          }
        } else if (
          rms > SPEECH_RECOGNITION_RMS_THRESHOLD &&
          (accumulatedFinalTextRef.current || interimTextRef.current)
        ) {
          lastSpeechActivityAtRef.current = Date.now();
        }
      }

      animationFrameRef.current = window.requestAnimationFrame(animate);
    };

    animate();
  }, [stopMediaRecorder]);

  const startSession = useCallback(async () => {
    clearSilenceTimer();
    clearRestartTimer();
    teardownRecognitionInstance();
    stopMediaRecorder('discard');
    releaseMediaResources();

    accumulatedFinalTextRef.current = '';
    interimTextRef.current = '';
    lastObservedSpeechKeyRef.current = '';
    lastSpeechActivityAtRef.current = 0;
    syncTranscriptDisplay();

    sessionActiveRef.current = false;
    manualStopRef.current = false;
    pausedForTtsRef.current = false;
    isSubmittingRef.current = false;
    useMediaFallbackRef.current = false;
    transcribingRef.current = false;
    pendingManualSendRef.current = false;
    setIsTranscribing(false);
    setRecognitionMode('speech-recognition');
    setError('');
    setNotice('');
    setVoiceStateSync('requesting');

    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Microphone access is not available in this browser.');
      setVoiceStateSync('error');
      return;
    }

    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
      } catch (constraintErr) {
        if (constraintErr instanceof DOMException && constraintErr.name === 'OverconstrainedError') {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        } else {
          throw constraintErr;
        }
      }

      streamRef.current = stream;

      if (typeof AudioContext !== 'undefined') {
        const audioContext = new AudioContext();
        if (audioContext.state === 'suspended') {
          void audioContext.resume().catch(() => undefined);
        }
        const analyser = audioContext.createAnalyser();
        analyser.fftSize = 128;
        audioContext.createMediaStreamSource(stream).connect(analyser);
        audioContextRef.current = audioContext;
        analyserRef.current = analyser;
      }

      sessionActiveRef.current = true;
      setVoiceStateSync('listening');
      startWaveformLoop();

      const hasSpeechRecognition = Boolean(
        window.SpeechRecognition || window.webkitSpeechRecognition
      );
      if (hasSpeechRecognition) {
        launchSpeechRecognition();
      } else if (typeof MediaRecorder !== 'undefined') {
        useMediaFallbackRef.current = true;
        setRecognitionMode('media-recorder');
        setNotice('Using Groq Whisper audio recording.');
        startMediaRecorderCycle();
      } else {
        sessionActiveRef.current = false;
        releaseMediaResources();
        setError('This browser does not provide supported live voice recognition.');
        setVoiceStateSync('error');
      }
    } catch (err) {
      sessionActiveRef.current = false;
      releaseMediaResources();
      setError(mapMediaErrorMessage(err));
      setVoiceStateSync('error');
    }
  }, [
    clearRestartTimer,
    clearSilenceTimer,
    launchSpeechRecognition,
    releaseMediaResources,
    setVoiceStateSync,
    startMediaRecorderCycle,
    startWaveformLoop,
    stopMediaRecorder,
    syncTranscriptDisplay,
    teardownRecognitionInstance,
  ]);

  const stopAndSend = useCallback(async () => {
    clearSilenceTimer();
    clearRestartTimer();

    if (useMediaFallbackRef.current && mediaRecorderRef.current?.state === 'recording') {
      manualStopRef.current = true;
      stopMediaRecorder('manual_send');
      return;
    }

    if (useMediaFallbackRef.current && transcribingRef.current) {
      manualStopRef.current = true;
      pendingManualSendRef.current = true;
      return;
    }

    manualStopRef.current = true;
    teardownRecognitionInstance();

    const question = combineTranscriptParts(
      accumulatedFinalTextRef.current,
      interimTextRef.current
    );
    if (!question) {
      sessionActiveRef.current = false;
      pausedForTtsRef.current = false;
      setVoiceStateSync('idle');
      return;
    }

    await submitCurrentTranscript('manual');
  }, [
    clearRestartTimer,
    clearSilenceTimer,
    setVoiceStateSync,
    stopMediaRecorder,
    submitCurrentTranscript,
    teardownRecognitionInstance,
  ]);

  const pauseForSpeaking = useCallback(() => {
    pausedForTtsRef.current = true;
    clearSilenceTimer();
    clearRestartTimer();
    teardownRecognitionInstance();
    stopMediaRecorder('discard');
    setVoiceStateSync('speaking');
  }, [
    clearRestartTimer,
    clearSilenceTimer,
    setVoiceStateSync,
    stopMediaRecorder,
    teardownRecognitionInstance,
  ]);

  const resumeAfterSpeaking = useCallback(() => {
    if (!sessionActiveRef.current || !streamRef.current?.active) {
      pausedForTtsRef.current = false;
      setVoiceStateSync('idle');
      return;
    }

    pausedForTtsRef.current = false;
    manualStopRef.current = false;
    accumulatedFinalTextRef.current = '';
    interimTextRef.current = '';
    lastObservedSpeechKeyRef.current = '';
    syncTranscriptDisplay();
    setVoiceStateSync('listening');

    if (useMediaFallbackRef.current) {
      startMediaRecorderCycle();
    } else {
      launchSpeechRecognition();
    }
  }, [
    launchSpeechRecognition,
    setVoiceStateSync,
    startMediaRecorderCycle,
    syncTranscriptDisplay,
  ]);

  const endSession = useCallback(() => {
    sessionActiveRef.current = false;
    manualStopRef.current = true;
    pausedForTtsRef.current = false;
    transcribingRef.current = false;
    pendingManualSendRef.current = false;
    setIsTranscribing(false);
    setNotice('');
    clearSilenceTimer();
    clearRestartTimer();
    teardownRecognitionInstance();
    stopMediaRecorder('discard');
    releaseMediaResources();
    accumulatedFinalTextRef.current = '';
    interimTextRef.current = '';
    lastObservedSpeechKeyRef.current = '';
    syncTranscriptDisplay();
    setVoiceStateSync('idle');
  }, [
    clearRestartTimer,
    clearSilenceTimer,
    releaseMediaResources,
    setVoiceStateSync,
    stopMediaRecorder,
    syncTranscriptDisplay,
    teardownRecognitionInstance,
  ]);

  // Restart active SpeechRecognition cleanly when language changes, preserving captured text.
  useEffect(() => {
    if (
      sessionActiveRef.current &&
      !manualStopRef.current &&
      !pausedForTtsRef.current &&
      voiceStateRef.current === 'listening' &&
      !useMediaFallbackRef.current &&
      recognitionRef.current &&
      recognitionRef.current.lang !== language
    ) {
      if (interimTextRef.current.trim()) {
        accumulatedFinalTextRef.current = appendTranscriptSegment(
          accumulatedFinalTextRef.current,
          interimTextRef.current
        );
        interimTextRef.current = '';
        syncTranscriptDisplay();
      }
      launchSpeechRecognition();
    }
  }, [language, launchSpeechRecognition, syncTranscriptDisplay]);

  // Gracefully pause on browser offline events without losing accumulated text.
  useEffect(() => {
    const handleOffline = () => {
      if (sessionActiveRef.current && voiceStateRef.current === 'listening') {
        if (interimTextRef.current.trim()) {
          accumulatedFinalTextRef.current = appendTranscriptSegment(
            accumulatedFinalTextRef.current,
            interimTextRef.current
          );
          interimTextRef.current = '';
          syncTranscriptDisplay();
        }
        clearSilenceTimer();
        teardownRecognitionInstance();
        stopMediaRecorder('discard');
        setError('Network connection lost. Your captured transcript has been preserved.');
        setVoiceStateSync('error');
      }
    };

    window.addEventListener('offline', handleOffline);
    return () => window.removeEventListener('offline', handleOffline);
  }, [
    clearSilenceTimer,
    setVoiceStateSync,
    stopMediaRecorder,
    syncTranscriptDisplay,
    teardownRecognitionInstance,
  ]);

  useEffect(() => () => {
    sessionActiveRef.current = false;
    manualStopRef.current = true;
    clearSilenceTimer();
    clearRestartTimer();
    teardownRecognitionInstance();
    stopMediaRecorder('discard');
    releaseMediaResources();
  }, [
    clearRestartTimer,
    clearSilenceTimer,
    releaseMediaResources,
    stopMediaRecorder,
    teardownRecognitionInstance,
  ]);

  const liveTranscript = combineTranscriptParts(finalizedTranscript, interimTranscript);

  return {
    voiceState,
    setVoiceState: setVoiceStateSync,
    finalizedTranscript,
    interimTranscript,
    liveTranscript,
    error,
    setError,
    notice,
    isTranscribing,
    recognitionMode,
    waveBars,
    startSession,
    stopAndSend,
    pauseForSpeaking,
    resumeAfterSpeaking,
    endSession,
    hasActiveSession: () => sessionActiveRef.current,
  };
}
