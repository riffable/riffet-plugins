import { afterEach, expect, it, vi } from 'vitest';
import { DICTATION_BUDGET, DICTATION_SAMPLE_RATE as RATE } from '@riffet/contracts';
import type { SpeechRecognizer } from '@riffet/plugin-api';
import type { EnhancementModel } from './enhancement.js';
import { detectPauses } from './pauses.js';
import { MAX_SEGMENT_SAMPLES, withEnhancement } from './segments.js';

vi.mock('./pauses.js', () => ({ detectPauses: vi.fn(() => ({ append() {}, stop() {} })) }));
afterEach(() => { vi.useRealTimers(); vi.clearAllMocks(); });

async function open(transcribe: EnhancementModel['transcribe'], base = 'full local result') {
  const controller = new AbortController();
  const warm = vi.fn();
  const onPartial = vi.fn();
  const local: SpeechRecognizer = {
    status: () => ({ ready: true, streaming: true }),
    open: options => ({
      append() { if (base) options.onPartial([{ text: base, final: false }]); },
      finish: async () => base,
    }),
  };
  const recognizer = withEnhancement(local, '', () => ({ id: 'test', title: 'test', warm, transcribe }));
  const session = await recognizer.open({ language: 'en-US', signal: controller.signal, onPartial });
  return { session, controller, warm, onPartial };
}

it('delivers every sample once across a pause, continuous speech and release', async () => {
  const pieces: Int16Array[] = [];
  const { session, warm, onPartial } = await open(async (audio, language) => {
    expect(language).toBe('en');
    pieces.push(audio);
    return String(pieces.length);
  });
  const frame = DICTATION_BUDGET.frameBytes / 2;
  const recording = Int16Array.from({ length: 42 * RATE + 17 }, (_, i) => i);
  for (let at = 0; at < recording.length; at += frame) {
    session.append(recording.subarray(at, at + frame));
    if (at === 9 * RATE) vi.mocked(detectPauses).mock.calls[0][1]({ sample: 8 * RATE, pause: RATE });
  }
  expect(onPartial).toHaveBeenCalled();
  await expect(session.finish()).resolves.toBe('1 2 3');
  expect(warm).toHaveBeenCalledOnce();
  expect(pieces[0].length).toBe(8 * RATE);
  expect(pieces.every(piece => piece.length <= MAX_SEGMENT_SAMPLES)).toBe(true);
  const bytes = Buffer.concat(pieces.map(piece => Buffer.from(piece.buffer)));
  expect(bytes.equals(Buffer.from(recording.buffer))).toBe(true);
});

it('uses the entire local result when the engine disappears after returning a phrase', async () => {
  const transcribe = vi.fn().mockResolvedValueOnce('first').mockRejectedValueOnce(new Error('engine stopped'));
  const { session } = await open(transcribe);
  const frame = new Int16Array(DICTATION_BUDGET.frameBytes / 2);
  for (let i = 0; i <= MAX_SEGMENT_SAMPLES; i += frame.length) session.append(frame);
  await expect(session.finish()).resolves.toBe('full local result');
  expect(transcribe).toHaveBeenCalledTimes(2);
});

it('falls back on timeout even if the engine ignores its abort signal', async () => {
  vi.useFakeTimers();
  let signal: AbortSignal | undefined;
  const { session } = await open((_pcm, _language, current) => {
    signal = current;
    return new Promise(() => {});
  });
  session.append(new Int16Array([1]));
  const final = session.finish();
  await vi.advanceTimersByTimeAsync(DICTATION_BUDGET.remoteTimeoutMs);
  await expect(final).resolves.toBe('full local result');
  expect(signal?.aborted).toBe(true);
});

it('discards a late enhancement after the user cancels', async () => {
  const { session, controller } = await open(async () => {
    controller.abort();
    return 'too late';
  });
  session.append(new Int16Array([1]));
  await expect(session.finish()).rejects.toMatchObject({ name: 'AbortError' });
});

it('discards invented text on silent input', async () => {
  const { session } = await open(async () => 'made up', '');
  session.append(new Int16Array([0]));
  await expect(session.finish()).resolves.toBe('');
});

it('does not opt buffered audio into a model selected while local recognition opens', async () => {
  let selected: EnhancementModel | undefined;
  const recognizer = withEnhancement({
    status: () => ({ ready: true, streaming: true }),
    open: async () => ({ append() {}, finish: async () => 'local' }),
  }, '', () => selected);
  const pending = recognizer.open({ signal: new AbortController().signal, onPartial() {} });
  selected = { id: 'other/model', title: 'Other', transcribe: vi.fn(async () => 'remote') };
  const session = await pending;
  session.append(Int16Array.of(1));
  expect(await session.finish()).toBe('local');
  expect(selected.transcribe).not.toHaveBeenCalled();
});
