import { DICTATION_BUDGET, DICTATION_SAMPLE_RATE as RATE } from '@riffet/contracts';
import type { SpeechRecognizer, SpeechSessionOptions } from '@riffet/plugin-api';
import type { EnhancementModel } from './enhancement.js';
import { detectPauses } from './pauses.js';
import { joinSegments } from './recognizer.js';

export const MAX_SEGMENT_SAMPLES = RATE * 28;
const MAX_SAMPLES = DICTATION_BUDGET.maxDurationMs / 1000 * RATE;

// For uninterrupted speech (or no VAD), keep some context for the next phrase.
// Cut in the quietest 100 ms between seconds 22 and 26.
function quietBoundary(pcm: Int16Array) {
  const step = RATE / 10;
  let boundary = RATE * 22, quietest = Infinity;
  for (let i = boundary; i + step <= RATE * 26; i += step) {
    let energy = 0;
    for (let j = i; j < i + step; j++) energy += pcm[j] ** 2;
    if (energy <= quietest) { quietest = energy; boundary = i + step / 2; }
  }
  return boundary;
}

function enhance(model: EnhancementModel, engineDir: string, options: SpeechSessionOptions) {
  const language = options.language?.split('-')[0]?.toLowerCase() ?? '';
  const cancel = new AbortController();
  const signal = AbortSignal.any([options.signal, cancel.signal]);
  const texts: string[] = [];
  let work = Promise.resolve();
  let samples = 0, used = 0, cut = 0;
  let pending = new Int16Array(MAX_SEGMENT_SAMPLES);
  const vad = detectPauses(engineDir, ({ sample, pause }) => {
    // The detector can lag behind queued audio. Ignore boundaries already sent.
    const boundary = sample - (samples - used);
    const minimum = pause >= RATE * 1.1 ? 5 : 8;
    if (boundary >= RATE * minimum && boundary < used) cut = boundary;
  });
  const interrupted = new Promise<void>(resolve => {
    signal.addEventListener('abort', () => {
      vad.stop();
      pending = new Int16Array(0);
      resolve();
    }, { once: true });
  });

  // Keep delivery ordered. Even an engine that ignores cancellation must release
  // the queue on timeout, and a failed phrase invalidates the entire second pass.
  function queue(length: number) {
    const audio = pending.slice(0, length);
    pending.copyWithin(0, length, used);
    used -= length;
    cut = 0;
    work = work.then(async () => {
      if (signal.aborted) return;
      const text = await Promise.race([model.transcribe(audio, language, signal), interrupted]);
      if (!text || !text.trim()) cancel.abort();
      else texts.push(text.trim());
    }).catch(() => cancel.abort());
  }

  return {
    append(pcm: Int16Array) {
      if (signal.aborted || !pcm.length) return;
      if (!samples) void Promise.resolve().then(() => {
        if (!signal.aborted) return model.warm?.();
      }).catch(() => cancel.abort());
      samples += pcm.length;
      if (samples > MAX_SAMPLES) { cancel.abort(); return; }
      if (used + pcm.length > pending.length) queue(quietBoundary(pending));
      pending.set(pcm, used);
      used += pcm.length;
      vad.append(pcm);
      if (cut && used - cut >= RATE * 1.5) queue(cut);
    },
    async finish() {
      vad.stop();
      if (signal.aborted || !samples) { cancel.abort(); return; }
      if (used) queue(used);
      pending = new Int16Array(0);
      // Short utterances should fall back quickly; long recordings can have queued phrases.
      const waitMs = Math.min(DICTATION_BUDGET.remoteTimeoutMs, 15_000, 4000 + 300 * samples / RATE);
      const timer = setTimeout(() => cancel.abort(), waitMs).unref();
      try {
        await work;
        if (!signal.aborted) return joinSegments(texts.map(text => ({ text, final: true })));
      } finally {
        clearTimeout(timer);
        cancel.abort();
      }
    },
  };
}

export function withEnhancement(
  local: SpeechRecognizer, engineDir: string, select: (options: SpeechSessionOptions) => EnhancementModel | undefined,
): SpeechRecognizer {
  return {
    status: () => local.status(),
    async open(options) {
      // The host buffers audio while open() awaits the local engine. Pin its destination first.
      let model: EnhancementModel | undefined;
      try { model = select(options); } catch { return local.open(options); }
      if (!model) return local.open(options);
      let hasPreview = false;
      const session = await local.open({
        ...options,
        onPartial(segments) {
          hasPreview = segments.some(segment => segment.text.trim().length > 0);
          options.onPartial(segments);
        },
      });
      options.signal.throwIfAborted();
      let second;
      try {
        second = enhance(model, engineDir, options);
      } catch { return session; }
      return {
        append(pcm) { session.append(pcm); second.append(pcm); },
        async finish() {
          // A confirmed local preview lets us return early while SenseVoice loads.
          // Without one, wait for local confirmation to avoid transcribing silence.
          const localResult = session.finish().then(text => ({ text }), error => ({ error }));
          const revised = await second.finish();
          options.signal.throwIfAborted();
          if (revised && hasPreview) return revised;
          const base = await localResult;
          options.signal.throwIfAborted();
          if ('error' in base) throw base.error;
          return base.text && revised ? revised : base.text;
        },
      };
    },
  };
}
