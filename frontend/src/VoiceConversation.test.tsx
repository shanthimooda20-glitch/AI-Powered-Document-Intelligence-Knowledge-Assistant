import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VoiceConversationPage } from './pages/VoiceConversationPage';
import { aiService, voiceService } from './services/apiServices';
import type {
  SpeechRecognitionErrorEventLike,
  SpeechRecognitionEventLike,
  SpeechRecognitionLike,
} from './hooks/useVoiceRecognition';

vi.mock('./services/apiServices', () => ({
  aiService: {
    chat: vi.fn(),
  },
  voiceService: {
    transcribe: vi.fn(),
  },
}));

class MockSpeechRecognition implements SpeechRecognitionLike {
  static instances: MockSpeechRecognition[] = [];

  continuous = false;
  interimResults = false;
  lang = 'en-US';
  maxAlternatives = 1;
  started = false;
  stopped = false;
  aborted = false;

  onstart: (() => void) | null = null;
  onspeechstart?: (() => void) | null = null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null = null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null = null;
  onend: (() => void) | null = null;

  constructor() {
    MockSpeechRecognition.instances.push(this);
  }

  start() {
    this.started = true;
    this.stopped = false;
    this.onstart?.();
  }

  stop() {
    this.stopped = true;
    this.started = false;
    this.onend?.();
  }

  abort() {
    this.aborted = true;
    this.started = false;
    this.onend?.();
  }

  emitResult(
    results: Array<{ isFinal: boolean; transcript: string }>,
    resultIndex = 0
  ) {
    const arrayLike = Object.assign(
      results.map((r) => ({
        isFinal: r.isFinal,
        0: { transcript: r.transcript },
      })),
      { length: results.length }
    );
    this.onresult?.({
      resultIndex,
      results: arrayLike,
    });
  }

  emitError(error: string) {
    this.onerror?.({ error });
  }

  emitEnd() {
    this.started = false;
    this.onend?.();
  }
}

class MockMediaRecorder {
  static instances: MockMediaRecorder[] = [];
  static isTypeSupported = vi.fn(() => true);

  state: 'inactive' | 'recording' | 'paused' = 'inactive';
  mimeType = 'audio/webm';
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;

  constructor(public stream: MediaStream, public options?: { mimeType?: string }) {
    MockMediaRecorder.instances.push(this);
  }

  start() {
    this.state = 'recording';
  }

  stop() {
    if (this.state === 'inactive') return;
    this.state = 'inactive';
    const blob = new Blob(['x'.repeat(2048)], { type: this.mimeType });
    this.ondataavailable?.({ data: blob });
    void this.onstop?.();
  }
}

function setupMediaAndSpeechMocks(options?: {
  withSpeechRecognition?: boolean;
  withMediaRecorder?: boolean;
}) {
  const withSpeech = options?.withSpeechRecognition ?? true;
  const withRecorder = options?.withMediaRecorder ?? true;

  MockSpeechRecognition.instances = [];
  MockMediaRecorder.instances = [];

  const mockTrack = { stop: vi.fn() };
  const mockStream = {
    active: true,
    getTracks: () => [mockTrack],
  } as unknown as MediaStream;

  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: {
      getUserMedia: vi.fn().mockResolvedValue(mockStream),
    },
  });

  Object.defineProperty(window, 'AudioContext', {
    configurable: true,
    writable: true,
    value: undefined,
  });

  Object.defineProperty(window, 'SpeechRecognition', {
    configurable: true,
    writable: true,
    value: withSpeech ? MockSpeechRecognition : undefined,
  });
  Object.defineProperty(window, 'webkitSpeechRecognition', {
    configurable: true,
    writable: true,
    value: undefined,
  });

  Object.defineProperty(globalThis, 'MediaRecorder', {
    configurable: true,
    writable: true,
    value: withRecorder ? MockMediaRecorder : undefined,
  });

  Object.defineProperty(window, 'SpeechSynthesisUtterance', {
    configurable: true,
    writable: true,
    value: class MockSpeechSynthesisUtterance {
      lang = 'en-US';
      rate = 1;
      voice: SpeechSynthesisVoice | null = null;
      onstart: (() => void) | null = null;
      onend: (() => void) | null = null;
      onerror: ((event: { error: string }) => void) | null = null;
      constructor(public text: string) {}
    },
  });

  Object.defineProperty(window, 'speechSynthesis', {
    configurable: true,
    writable: true,
    value: {
      getVoices: () => [],
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      speak: vi.fn((utterance: { onstart?: (() => void) | null; onend?: (() => void) | null }) => {
        utterance.onstart?.();
        utterance.onend?.();
      }),
      cancel: vi.fn(),
    },
  });

  return { mockStream, mockTrack };
}

describe('Live Voice Conversation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setupMediaAndSpeechMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders the live voice controls and settings', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <VoiceConversationPage />
      </MemoryRouter>
    );

    expect(screen.getByRole('button', { name: /Start voice conversation/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Voice settings/i })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Voice settings/i }));
    expect(screen.getByText(/Speaking speed/i)).toBeInTheDocument();
    expect(screen.getByText(/Silence before send/i)).toBeInTheDocument();
  });

  it('captures a 25-second multi-sentence question across natural pauses without dropping or duplicating words', async () => {
    vi.useFakeTimers();
    vi.mocked(aiService.chat).mockResolvedValue({
      conversationId: 'conv-voice-1',
      conversationTitle: 'Contract Summary',
      messageId: 'msg-voice-1',
      answer: 'Here is the complete summary of your contract clauses.',
      grounded: true,
      citations: [],
      tokensUsed: 95,
      createdAt: '2026-12-18T16:00:00Z',
    });

    render(
      <MemoryRouter>
        <VoiceConversationPage />
      </MemoryRouter>
    );

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Start voice conversation/i }));
      await Promise.resolve();
    });

    const rec = MockSpeechRecognition.instances[0];
    expect(rec).toBeDefined();
    expect(rec.continuous).toBe(true);
    expect(rec.interimResults).toBe(true);
    expect(rec.lang).toBe('en-US');

    // t=0s to t=6s: continuous speaking with interim updates every 1.5s, then Sentence 1 finalized
    act(() => {
      rec.emitResult([{ isFinal: false, transcript: 'Please review' }], 0);
    });
    expect(screen.getByTestId('live-transcript')).toHaveTextContent('Please review');
    expect(aiService.chat).not.toHaveBeenCalled();

    await act(async () => {
      vi.advanceTimersByTime(1500);
      rec.emitResult([{ isFinal: false, transcript: 'Please review the vendor' }], 0);
      vi.advanceTimersByTime(1500);
      rec.emitResult([{ isFinal: false, transcript: 'Please review the vendor agreement' }], 0);
      vi.advanceTimersByTime(1500);
      rec.emitResult([{ isFinal: true, transcript: 'Please review the vendor agreement in detail.' }], 0);
    });
    expect(screen.getByTestId('live-transcript')).toHaveTextContent(
      'Please review the vendor agreement in detail.'
    );
    expect(aiService.chat).not.toHaveBeenCalled();

    // Natural pause of 1.8s (< 2.5s default silence timeout) -> must NOT submit yet
    await act(async () => {
      vi.advanceTimersByTime(1800);
    });
    expect(aiService.chat).not.toHaveBeenCalled();

    // Sentence 2 spoken over 6s with interim results and finalized (cumulative event.results)
    await act(async () => {
      rec.emitResult(
        [
          { isFinal: true, transcript: 'Please review the vendor agreement in detail.' },
          { isFinal: false, transcript: 'Highlight all termination' },
        ],
        1
      );
      vi.advanceTimersByTime(2000);
      rec.emitResult(
        [
          { isFinal: true, transcript: 'Please review the vendor agreement in detail.' },
          { isFinal: false, transcript: 'Highlight all termination clauses and late' },
        ],
        1
      );
      vi.advanceTimersByTime(2000);
      rec.emitResult(
        [
          { isFinal: true, transcript: 'Please review the vendor agreement in detail.' },
          { isFinal: true, transcript: 'Highlight all termination clauses and late payment penalties.' },
        ],
        1
      );
    });

    // Natural pause of 2.0s (< 2.5s) -> still waiting
    await act(async () => {
      vi.advanceTimersByTime(2000);
    });
    expect(aiService.chat).not.toHaveBeenCalled();

    // Sentence 3 spoken over 6s and finalized (total elapsed ~20+ seconds)
    await act(async () => {
      rec.emitResult(
        [
          { isFinal: true, transcript: 'Please review the vendor agreement in detail.' },
          { isFinal: true, transcript: 'Highlight all termination clauses and late payment penalties.' },
          { isFinal: false, transcript: 'Also list every renewal deadline' },
        ],
        2
      );
      vi.advanceTimersByTime(2000);
      rec.emitResult(
        [
          { isFinal: true, transcript: 'Please review the vendor agreement in detail.' },
          { isFinal: true, transcript: 'Highlight all termination clauses and late payment penalties.' },
          { isFinal: true, transcript: 'Also list every renewal deadline mentioned in section four.' },
        ],
        2
      );
    });

    expect(screen.getByTestId('live-transcript')).toHaveTextContent(
      'Please review the vendor agreement in detail. Highlight all termination clauses and late payment penalties. Also list every renewal deadline mentioned in section four.'
    );

    // Final silence of 2.5s triggers a single submission with the entire 3-sentence question
    await act(async () => {
      vi.advanceTimersByTime(2500);
      await Promise.resolve();
    });

    expect(aiService.chat).toHaveBeenCalledTimes(1);
    expect(aiService.chat).toHaveBeenCalledWith({
      conversationId: undefined,
      question:
        'Please review the vendor agreement in detail. Highlight all termination clauses and late payment penalties. Also list every renewal deadline mentioned in section four.',
      chatMode: 'GENERAL',
    });
  });

  it('preserves interim and finalized transcript across recognition.onend restarts without duplicate instances', async () => {
    vi.useFakeTimers();
    vi.mocked(aiService.chat).mockResolvedValue({
      conversationId: 'conv-voice-2',
      conversationTitle: 'Restart Preservation',
      messageId: 'msg-voice-2',
      answer: 'Preserved.',
      grounded: true,
      citations: [],
      tokensUsed: 40,
      createdAt: '2026-12-18T16:00:00Z',
    });

    render(
      <MemoryRouter>
        <VoiceConversationPage />
      </MemoryRouter>
    );

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Start voice conversation/i }));
      await Promise.resolve();
    });

    const firstRec = MockSpeechRecognition.instances[0];
    act(() => {
      firstRec.emitResult(
        [
          { isFinal: true, transcript: 'First sentence captured.' },
          { isFinal: false, transcript: 'Second partial sentence' },
        ],
        0
      );
    });

    // Browser unexpectedly fires onend mid-sentence
    await act(async () => {
      firstRec.emitEnd();
      vi.advanceTimersByTime(150);
    });

    // Exactly one new recognition instance started and previous text (including interim) is preserved
    expect(MockSpeechRecognition.instances).toHaveLength(2);
    const secondRec = MockSpeechRecognition.instances[1];
    expect(secondRec.started).toBe(true);
    expect(screen.getByTestId('live-transcript')).toHaveTextContent(
      'First sentence captured. Second partial sentence'
    );

    // User finishes speaking on restarted recognition instance
    await act(async () => {
      secondRec.emitResult(
        [{ isFinal: true, transcript: 'and third sentence completed.' }],
        0
      );
      vi.advanceTimersByTime(2500);
      await Promise.resolve();
    });

    expect(aiService.chat).toHaveBeenCalledTimes(1);
    expect(aiService.chat).toHaveBeenCalledWith({
      conversationId: undefined,
      question: 'First sentence captured. Second partial sentence and third sentence completed.',
      chatMode: 'GENERAL',
    });
  });

  it('submits complete transcript immediately on manual Stop & Send and does not restart recognition', async () => {
    vi.useFakeTimers();
    vi.mocked(aiService.chat).mockResolvedValue({
      conversationId: 'conv-voice-3',
      conversationTitle: 'Manual Stop',
      messageId: 'msg-voice-3',
      answer: 'Done.',
      grounded: true,
      citations: [],
      tokensUsed: 20,
      createdAt: '2026-12-18T16:00:00Z',
    });

    render(
      <MemoryRouter>
        <VoiceConversationPage />
      </MemoryRouter>
    );

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Start voice conversation/i }));
      await Promise.resolve();
    });

    const rec = MockSpeechRecognition.instances[0];
    act(() => {
      rec.emitResult(
        [
          { isFinal: true, transcript: 'Summarize the Q4 budget.' },
          { isFinal: false, transcript: 'Include travel expenses' },
        ],
        0
      );
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Stop and send voice transcript/i }));
      await Promise.resolve();
    });

    expect(aiService.chat).toHaveBeenCalledTimes(1);
    expect(aiService.chat).toHaveBeenCalledWith({
      conversationId: undefined,
      question: 'Summarize the Q4 budget. Include travel expenses',
      chatMode: 'GENERAL',
    });

    // Advance timers to verify onend did not auto-restart a second instance
    await act(async () => {
      vi.advanceTimersByTime(500);
    });
    expect(MockSpeechRecognition.instances).toHaveLength(1);
  });

  it('honors configurable silence timeout and Telugu language selection', async () => {
    vi.useFakeTimers();
    vi.mocked(aiService.chat).mockResolvedValue({
      conversationId: 'conv-voice-4',
      conversationTitle: 'Telugu Query',
      messageId: 'msg-voice-4',
      answer: 'సమాధానం సిద్ధంగా ఉంది.',
      grounded: true,
      citations: [],
      tokensUsed: 30,
      createdAt: '2026-12-18T16:00:00Z',
    });

    render(
      <MemoryRouter>
        <VoiceConversationPage />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('button', { name: /Voice settings/i }));
    fireEvent.change(screen.getByLabelText(/Language/i), { target: { value: 'te-IN' } });
    fireEvent.change(screen.getByLabelText(/Silence before send/i), { target: { value: '4000' } });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Start voice conversation/i }));
      await Promise.resolve();
    });

    const rec = MockSpeechRecognition.instances[0];
    expect(rec.lang).toBe('te-IN');

    act(() => {
      rec.emitResult([{ isFinal: true, transcript: 'ఈ పత్రం యొక్క ముఖ్య అంశాలు ఏమిటి' }], 0);
    });

    // 3.0s pause (< 4.0s configured timeout) must NOT submit yet
    await act(async () => {
      vi.advanceTimersByTime(3000);
    });
    expect(aiService.chat).not.toHaveBeenCalled();

    // Remaining 1.0s triggers submit
    await act(async () => {
      vi.advanceTimersByTime(1000);
      await Promise.resolve();
    });

    expect(aiService.chat).toHaveBeenCalledWith({
      conversationId: undefined,
      question: 'ఈ పత్రం యొక్క ముఖ్య అంశాలు ఏమిటి',
      chatMode: 'GENERAL',
    });
  });

  it('falls back to MediaRecorder + Whisper transcription when SpeechRecognition is unavailable or hits network error', async () => {
    setupMediaAndSpeechMocks({ withSpeechRecognition: false, withMediaRecorder: true });
    vi.mocked(voiceService.transcribe).mockResolvedValue({
      text: 'This is a full multi-sentence question recorded via MediaRecorder fallback.',
    });
    vi.mocked(aiService.chat).mockResolvedValue({
      conversationId: 'conv-voice-5',
      conversationTitle: 'Fallback',
      messageId: 'msg-voice-5',
      answer: 'Processed via Whisper fallback.',
      grounded: true,
      citations: [],
      tokensUsed: 50,
      createdAt: '2026-12-18T16:00:00Z',
    });

    render(
      <MemoryRouter>
        <VoiceConversationPage />
      </MemoryRouter>
    );

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Start voice conversation/i }));
      await Promise.resolve();
    });

    expect(MockMediaRecorder.instances).toHaveLength(1);
    expect(MockMediaRecorder.instances[0].state).toBe('recording');

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Stop and send voice transcript/i }));
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(voiceService.transcribe).toHaveBeenCalledTimes(1);
    expect(aiService.chat).toHaveBeenCalledWith({
      conversationId: undefined,
      question: 'This is a full multi-sentence question recorded via MediaRecorder fallback.',
      chatMode: 'GENERAL',
    });
  });

  it('preserves captured text in fallback input if AI backend call fails', async () => {
    vi.useFakeTimers();
    vi.mocked(aiService.chat).mockRejectedValue(new Error('Network Error'));

    render(
      <MemoryRouter>
        <VoiceConversationPage />
      </MemoryRouter>
    );

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Start voice conversation/i }));
      await Promise.resolve();
    });

    const rec = MockSpeechRecognition.instances[0];
    act(() => {
      rec.emitResult([{ isFinal: true, transcript: 'Keep this long question safe on failure.' }], 0);
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Stop and send voice transcript/i }));
      await Promise.resolve();
    });

    expect(screen.getByRole('alert')).toHaveTextContent('Network Error');
    expect(screen.getByLabelText(/Voice text fallback/i)).toHaveValue(
      'Keep this long question safe on failure.'
    );
  });

  it('switches mid-session from SpeechRecognition to MediaRecorder on network error without losing earlier sentences', async () => {
    vi.mocked(voiceService.transcribe).mockResolvedValue({
      text: 'and please compare both clauses.',
    });
    vi.mocked(aiService.chat).mockResolvedValue({
      conversationId: 'conv-voice-6',
      conversationTitle: 'Mid-session fallback',
      messageId: 'msg-voice-6',
      answer: 'Combined cleanly.',
      grounded: true,
      citations: [],
      tokensUsed: 45,
      createdAt: '2026-12-18T16:00:00Z',
    });

    render(
      <MemoryRouter>
        <VoiceConversationPage />
      </MemoryRouter>
    );

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Start voice conversation/i }));
      await Promise.resolve();
    });

    const rec = MockSpeechRecognition.instances[0];
    act(() => {
      rec.emitResult(
        [
          { isFinal: true, transcript: 'Explain the indemnification section' },
          { isFinal: false, transcript: 'in detail' },
        ],
        0
      );
    });

    act(() => {
      rec.emitError('network');
    });

    expect(MockMediaRecorder.instances).toHaveLength(1);
    expect(screen.getByTestId('live-transcript')).toHaveTextContent(
      'Explain the indemnification section in detail'
    );

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Stop and send voice transcript/i }));
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(aiService.chat).toHaveBeenCalledWith({
      conversationId: undefined,
      question: 'Explain the indemnification section in detail and please compare both clauses.',
      chatMode: 'GENERAL',
    });
  });
});
