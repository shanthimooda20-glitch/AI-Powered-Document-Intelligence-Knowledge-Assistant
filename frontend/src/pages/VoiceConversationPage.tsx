import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AudioLines,
  Mic,
  MicOff,
  PhoneOff,
  Send,
  Settings,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { aiService } from '../services/apiServices';
import type { ChatMode, ChatResponse } from '../types';
import { extractErrorMessage } from '../lib/api';
import { useVoiceRecognition } from '../hooks/useVoiceRecognition';

interface TranscriptItem {
  id: string;
  role: 'USER' | 'ASSISTANT';
  text: string;
  grounded: boolean;
  citations: ChatResponse['citations'];
  createdAt: string;
}

export function VoiceConversationPage() {
  const navigate = useNavigate();
  const activeConversationIdRef = useRef<string | undefined>(undefined);
  const speakingRef = useRef(false);
  const mutedRef = useRef(false);
  const speechFallbackTimerRef = useRef<number | null>(null);

  const [transcript, setTranscript] = useState<TranscriptItem[]>([]);
  const [chatMode, setChatMode] = useState<ChatMode>('GENERAL');
  const [language, setLanguage] = useState('en-US');
  const [rate, setRate] = useState(1);
  const [muted, setMuted] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoiceURI, setSelectedVoiceURI] = useState('');
  const [textFallback, setTextFallback] = useState('');
  const [silenceTimeoutMs, setSilenceTimeoutMs] = useState(2500);
  const [recordingChunkMs, setRecordingChunkMs] = useState(45000);

  const voiceBridgeRef = useRef<{
    pauseForSpeaking: () => void;
    resumeAfterSpeaking: () => void;
    setVoiceState: (state: 'idle' | 'requesting' | 'listening' | 'processing' | 'speaking' | 'error') => void;
    setError: (msg: string) => void;
  }>({
    pauseForSpeaking: () => undefined,
    resumeAfterSpeaking: () => undefined,
    setVoiceState: () => undefined,
    setError: () => undefined,
  });

  const stopSpeaking = useCallback(() => {
    if (speechFallbackTimerRef.current !== null) {
      window.clearTimeout(speechFallbackTimerRef.current);
      speechFallbackTimerRef.current = null;
    }
    window.speechSynthesis?.cancel();
    speakingRef.current = false;
  }, []);

  const speakAnswer = useCallback(
    (text: string) => {
      if (
        !('speechSynthesis' in window) ||
        typeof SpeechSynthesisUtterance === 'undefined' ||
        mutedRef.current
      ) {
        speakingRef.current = false;
        voiceBridgeRef.current.resumeAfterSpeaking();
        return;
      }

      voiceBridgeRef.current.pauseForSpeaking();
      stopSpeaking();

      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = language;
      utterance.rate = rate;

      const langPrefix = language.split('-')[0].toLowerCase();
      const selected =
        availableVoices.find((voice) => voice.voiceURI === selectedVoiceURI) ||
        availableVoices.find((voice) => voice.lang.toLowerCase() === language.toLowerCase()) ||
        availableVoices.find((voice) => voice.lang.toLowerCase().startsWith(langPrefix));
      if (selected) utterance.voice = selected;

      let finished = false;
      const finishSpeaking = () => {
        if (finished) return;
        finished = true;
        speakingRef.current = false;
        if (speechFallbackTimerRef.current !== null) {
          window.clearTimeout(speechFallbackTimerRef.current);
          speechFallbackTimerRef.current = null;
        }
        voiceBridgeRef.current.resumeAfterSpeaking();
      };

      utterance.onstart = () => {
        speakingRef.current = true;
      };

      utterance.onend = finishSpeaking;

      utterance.onerror = (event) => {
        if (event.error !== 'interrupted' && event.error !== 'canceled') {
          voiceBridgeRef.current.setError('Text-to-speech could not play this response.');
        } else {
          voiceBridgeRef.current.setError('');
        }
        finishSpeaking();
      };

      speakingRef.current = true;
      window.speechSynthesis.speak(utterance);
      const estimatedSeconds = Math.max(8, Math.min(120, text.length / 12));
      speechFallbackTimerRef.current = window.setTimeout(finishSpeaking, estimatedSeconds * 1000);
    },
    [availableVoices, language, rate, selectedVoiceURI, stopSpeaking]
  );

  const processSpeech = useCallback(
    async (question: string) => {
      const cleaned = question.trim();
      if (!cleaned) return;

      stopSpeaking();
      voiceBridgeRef.current.setError('');
      voiceBridgeRef.current.setVoiceState('processing');

      setTranscript((items) => [
        ...items,
        {
          id: `user-${Date.now()}`,
          role: 'USER',
          text: cleaned,
          grounded: true,
          citations: [],
          createdAt: new Date().toISOString(),
        },
      ]);

      try {
        const response = await aiService.chat({
          conversationId: activeConversationIdRef.current,
          question: cleaned,
          chatMode,
        });

        activeConversationIdRef.current = response.conversationId;
        setTranscript((items) => [
          ...items,
          {
            id: response.messageId,
            role: 'ASSISTANT',
            text: response.answer,
            grounded: response.grounded,
            citations: response.citations,
            createdAt: response.createdAt,
          },
        ]);
        speakAnswer(response.answer);
      } catch (err) {
        const message = extractErrorMessage(err, 'I could not process that request.');
        setTextFallback(cleaned);
        voiceBridgeRef.current.setError(message);
        voiceBridgeRef.current.setVoiceState('error');
      }
    },
    [chatMode, speakAnswer, stopSpeaking]
  );

  const {
    voiceState,
    setVoiceState,
    finalizedTranscript,
    interimTranscript,
    liveTranscript,
    error,
    setError,
    notice,
    recognitionMode,
    waveBars,
    startSession,
    stopAndSend,
    pauseForSpeaking,
    resumeAfterSpeaking,
    endSession,
  } = useVoiceRecognition({
    language,
    silenceTimeoutMs,
    recordingChunkMs,
    onFinalUtterance: processSpeech,
  });

  voiceBridgeRef.current = {
    pauseForSpeaking,
    resumeAfterSpeaking,
    setVoiceState,
    setError,
  };

  useEffect(() => {
    const loadVoices = () => setAvailableVoices(window.speechSynthesis?.getVoices() || []);
    loadVoices();
    window.speechSynthesis?.addEventListener('voiceschanged', loadVoices);
    return () => window.speechSynthesis?.removeEventListener('voiceschanged', loadVoices);
  }, []);

  useEffect(() => () => {
    stopSpeaking();
  }, [stopSpeaking]);

  const endConversation = () => {
    endSession();
    stopSpeaking();
    navigate('/assistant');
  };

  const sendTextFallback = async (event: FormEvent) => {
    event.preventDefault();
    const text = textFallback.trim();
    if (!text) return;
    setTextFallback('');
    pauseForSpeaking();
    await processSpeech(text);
  };

  const toggleMute = () => {
    const nextMuted = !muted;
    setMuted(nextMuted);
    mutedRef.current = nextMuted;
    if (nextMuted) {
      stopSpeaking();
      if (voiceState === 'speaking') {
        resumeAfterSpeaking();
      }
    }
  };

  const handlePrimaryStopOrSend = () => {
    if (voiceState === 'speaking') {
      stopSpeaking();
      resumeAfterSpeaking();
      return;
    }
    void stopAndSend();
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <header className="flex h-16 items-center justify-between px-5 md:px-8">
        <button
          type="button"
          onClick={endConversation}
          className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-900"
          aria-label="End voice conversation"
        >
          <PhoneOff className="h-4 w-4" />
        </button>

        <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
          <span
            className={`h-2 w-2 rounded-full ${
              voiceState === 'listening'
                ? 'bg-emerald-500'
                : voiceState === 'processing'
                  ? 'animate-pulse bg-amber-500'
                  : voiceState === 'speaking'
                    ? 'bg-indigo-500'
                    : voiceState === 'requesting'
                      ? 'animate-pulse bg-sky-500'
                      : 'bg-slate-300'
            }`}
          />
          {voiceState === 'idle'
            ? 'Ready'
            : voiceState === 'requesting'
              ? 'Requesting microphone'
              : voiceState === 'listening'
                ? recognitionMode === 'media-recorder'
                  ? 'Recording (Whisper)'
                  : 'Listening'
                : voiceState === 'processing'
                  ? 'Processing'
                  : voiceState === 'speaking'
                    ? 'AI Speaking'
                    : 'Needs attention'}
        </div>

        <button
          type="button"
          onClick={() => setSettingsOpen((open) => !open)}
          className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-900"
          aria-label="Voice settings"
        >
          <Settings className="h-4 w-4" />
        </button>
      </header>

      {settingsOpen && (
        <div className="absolute right-5 top-16 z-20 w-[280px] rounded-2xl border border-slate-200 bg-white p-4 shadow-xl md:right-8 dark:border-slate-800 dark:bg-slate-900">
          <div className="space-y-4">
            <label className="block text-xs font-medium">
              Language
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="en-US">English (US)</option>
                <option value="en-IN">English (India)</option>
                <option value="te-IN">Telugu</option>
              </select>
            </label>
            <label className="block text-xs font-medium">
              Mode
              <select
                value={chatMode}
                onChange={(e) => setChatMode(e.target.value as ChatMode)}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="GENERAL">General AI</option>
                <option value="DOCUMENT">Document AI</option>
                <option value="AGENT">AI Agent</option>
              </select>
            </label>
            <label className="block text-xs font-medium">
              Voice
              <select
                value={selectedVoiceURI}
                onChange={(e) => setSelectedVoiceURI(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="">Browser default</option>
                {availableVoices.map((voice) => (
                  <option key={voice.voiceURI} value={voice.voiceURI}>
                    {voice.name} ({voice.lang})
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-xs font-medium">
              Silence before send: {(silenceTimeoutMs / 1000).toFixed(1)}s
              <input
                type="range"
                min="1500"
                max="5000"
                step="500"
                value={silenceTimeoutMs}
                onChange={(e) => setSilenceTimeoutMs(Number(e.target.value))}
                className="mt-2 w-full"
              />
            </label>
            <label className="block text-xs font-medium">
              Whisper recording chunk: {(recordingChunkMs / 1000).toFixed(0)}s
              <input
                type="range"
                min="15000"
                max="60000"
                step="5000"
                value={recordingChunkMs}
                onChange={(e) => setRecordingChunkMs(Number(e.target.value))}
                className="mt-2 w-full"
              />
            </label>
            <label className="block text-xs font-medium">
              Speaking speed: {rate.toFixed(1)}x
              <input
                type="range"
                min="0.7"
                max="1.4"
                step="0.1"
                value={rate}
                onChange={(e) => setRate(Number(e.target.value))}
                className="mt-2 w-full"
              />
            </label>
          </div>
        </div>
      )}

      <main className="flex min-h-0 flex-1 flex-col items-center justify-center px-5 pb-5">
        {error && (
          <p role="alert" className="mb-3 max-w-xl text-center text-sm text-rose-600">
            {error}
          </p>
        )}
        {!error && notice && (
          <p role="status" className="mb-3 max-w-xl text-center text-xs text-slate-500">
            {notice}
          </p>
        )}

        <div className="relative mb-6 flex h-52 w-52 items-center justify-center md:h-64 md:w-64">
          <div
            className={`absolute inset-0 rounded-full transition-all duration-700 ${
              voiceState === 'speaking'
                ? 'scale-105 bg-indigo-100/80 dark:bg-indigo-950/60'
                : voiceState === 'processing'
                  ? 'animate-pulse bg-amber-100/70 dark:bg-amber-950/40'
                  : voiceState === 'listening'
                    ? 'scale-100 bg-emerald-100/70 dark:bg-emerald-950/40'
                    : 'bg-slate-100 dark:bg-slate-900'
            }`}
          />
          <div
            className={`relative flex h-28 w-28 items-center justify-center rounded-full border border-slate-200 bg-white shadow-[0_20px_60px_rgba(15,23,42,0.12)] md:h-36 md:w-36 dark:border-slate-700 dark:bg-slate-900 ${
              voiceState === 'speaking' ? 'animate-pulse' : ''
            }`}
          >
            <AudioLines
              className={`h-10 w-10 ${
                voiceState === 'speaking'
                  ? 'text-indigo-600'
                  : voiceState === 'listening'
                    ? 'text-emerald-600'
                    : 'text-slate-500'
              }`}
            />
          </div>
        </div>

        <div className="mb-5 flex h-12 items-center gap-1" aria-label="Microphone waveform">
          {waveBars.map((height, index) => (
            <span
              key={index}
              className={`w-1 rounded-full transition-all ${
                voiceState === 'speaking' ? 'bg-indigo-400' : 'bg-emerald-400'
              }`}
              style={{ height: `${height}px`, opacity: 0.35 + height / 100 }}
            />
          ))}
        </div>

        {(liveTranscript || voiceState === 'listening') && (
          <div
            data-testid="live-transcript"
            aria-live="polite"
            className="mb-3 flex max-h-28 w-full max-w-2xl flex-col items-center overflow-y-auto rounded-2xl border border-slate-200/80 bg-slate-50/70 px-4 py-2.5 text-center text-sm dark:border-slate-800 dark:bg-slate-900/60"
          >
            {liveTranscript ? (
              <p className="text-slate-700 dark:text-slate-200">
                {finalizedTranscript && <span>{finalizedTranscript}</span>}
                {finalizedTranscript && interimTranscript && ' '}
                {interimTranscript && (
                  <span className="italic text-slate-500 dark:text-slate-400">
                    {interimTranscript}
                  </span>
                )}
              </p>
            ) : (
              <p className="text-xs text-slate-400">
                Speak your full question naturally — pauses up to {(silenceTimeoutMs / 1000).toFixed(1)}s are allowed.
              </p>
            )}
            {voiceState === 'listening' && liveTranscript && (
              <button
                type="button"
                onClick={() => void stopAndSend()}
                className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-indigo-600 px-3 py-1 text-xs font-medium text-white hover:bg-indigo-700"
              >
                <Send className="h-3 w-3" />
                Stop &amp; Send
              </button>
            )}
          </div>
        )}

        <form onSubmit={sendTextFallback} className="mb-4 flex w-full max-w-xl items-center gap-2">
          <input
            value={textFallback}
            onChange={(event) => setTextFallback(event.target.value)}
            placeholder="Type if microphone is unavailable"
            aria-label="Voice text fallback"
            className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-800 dark:bg-slate-900"
          />
          <button
            type="submit"
            disabled={!textFallback.trim()}
            className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-40 dark:bg-white dark:text-slate-900"
          >
            Send
          </button>
        </form>

        {transcript.length > 0 && (
          <div className="mb-4 max-h-32 w-full max-w-2xl overflow-y-auto rounded-2xl px-4 text-center text-sm">
            {transcript.slice(-4).map((item) => (
              <p
                key={item.id}
                className={`mb-2 ${
                  item.role === 'ASSISTANT'
                    ? 'font-medium text-slate-700 dark:text-slate-200'
                    : 'text-slate-400'
                }`}
              >
                {item.role === 'USER' ? 'You: ' : 'DocuMind: '}
                {item.text}
              </p>
            ))}
          </div>
        )}

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={toggleMute}
            className="flex h-12 w-12 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-sm hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
            aria-label={muted ? 'Unmute AI voice' : 'Mute AI voice'}
          >
            {muted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
          </button>

          {voiceState === 'idle' || voiceState === 'error' ? (
            <button
              type="button"
              onClick={() => void startSession()}
              className="flex h-16 w-16 items-center justify-center rounded-full bg-indigo-600 text-white shadow-xl shadow-indigo-600/20 hover:bg-indigo-700"
              aria-label="Start voice conversation"
            >
              <Mic className="h-6 w-6" />
            </button>
          ) : (
            <button
              type="button"
              disabled={voiceState === 'processing'}
              onClick={handlePrimaryStopOrSend}
              className="flex h-16 w-16 items-center justify-center rounded-full bg-slate-900 text-white shadow-xl hover:bg-slate-800 disabled:opacity-50 dark:bg-white dark:text-slate-900"
              aria-label="Stop and send voice transcript"
            >
              <MicOff className="h-6 w-6" />
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              stopSpeaking();
              resumeAfterSpeaking();
            }}
            className="flex h-12 w-12 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-sm hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
            aria-label="Stop AI speaking"
          >
            <Mic className="h-5 w-5" />
          </button>
        </div>
      </main>
    </div>
  );
}
