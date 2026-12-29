import { randomUUID } from 'node:crypto';
import type { PluginService } from '@riffet/plugin-api';

/** A deployed model, not a second dictation session. PCM is mono 16 kHz, at most 28 seconds per call. */
export interface EnhancementModel {
  id: string;
  title: string;
  warm?(): void;
  transcribe(pcm: Int16Array, language: string, signal: AbortSignal): Promise<string>;
}

export interface EnhancementService extends PluginService {
  register(model: EnhancementModel): () => void;
}

export type ModelInfo = Pick<EnhancementModel, 'id' | 'title'>;

export function validModel(info: unknown): info is ModelInfo {
  if (!info || typeof info !== 'object') return false;
  const { id, title } = info as ModelInfo;
  return typeof id === 'string' && /^[a-z0-9.-]{1,64}\/[a-z0-9._-]{1,64}$/.test(id)
    && typeof title === 'string' && !!title.trim() && title.length <= 80 && !/[\r\n]/.test(title);
}

export const SENSEVOICE = 'riffet.speech-local/sensevoice';

/** A session pins one registration. A replacement with the same id cannot finish the old one's work. */
export class Models {
  private readonly entries = new Map<string, { model: EnhancementModel; instance: string; lifetime: AbortController }>();

  constructor(private readonly onRemove: () => void = () => {}) {}

  readonly service: EnhancementService = {
    version: '1.0.0',
    register: model => {
      if (!validModel(model) || this.entries.has(model.id)) throw Error('Invalid or duplicate speech model');
      const lifetime = new AbortController();
      const signal = lifetime.signal;
      const entry = {
        lifetime, instance: randomUUID(),
        model: {
          id: model.id, title: model.title,
          warm() { if (!signal.aborted) return model.warm?.(); },
          async transcribe(pcm: Int16Array, language: string, call: AbortSignal) {
            const combined = AbortSignal.any([call, signal]);
            combined.throwIfAborted();
            const text = await model.transcribe(pcm, language, combined);
            combined.throwIfAborted();
            return text;
          },
        },
      };
      this.entries.set(model.id, entry);
      return () => {
        if (this.entries.get(model.id) === entry) this.entries.delete(model.id);
        lifetime.abort();
        this.onRemove();
      };
    },
  };

  list(): ModelInfo[] { return Array.from(this.entries.values(), ({ model: { id, title } }) => ({ id, title })); }
  instance(id: string) { return this.entries.get(id)?.instance; }
  get(id: string) { return this.entries.get(id)?.model; }
  stop() {
    for (const entry of this.entries.values()) entry.lifetime.abort();
    this.entries.clear();
  }
}
