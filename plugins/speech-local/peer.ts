import { randomUUID } from 'node:crypto';
import { DICTATION_BUDGET, LINK_BUDGET, PLUGIN_QUERY_BUDGET, type LinkInfo } from '@riffet/contracts';
import type { PluginHost, PluginQueryContext } from '@riffet/plugin-api';
import { validModel, type EnhancementModel, type ModelInfo, type Models } from './enhancement.js';
import { MAX_SEGMENT_SAMPLES } from './segments.js';

// The published SDK predates linked queries. Old hosts still handle local dictation.
export interface Links {
  list(): LinkInfo[];
  onChange(listener: () => void): () => void;
  requestJson<T>(serverId: string, method: 'POST', path: string, body: unknown,
    options: { signal?: AbortSignal; timeoutMs: number }): Promise<T>;
}
export type SpeechHost = PluginHost & { links?: Links };
type LinkedQuery = PluginQueryContext & { linkedServerId?: string };

const route = '/api/integrations/riffet.speech-local/queries/enhance';
// Reserve the JSON envelope. Six PCM bytes encode to eight base64 characters.
const packetBytes = Math.floor((PLUGIN_QUERY_BUDGET.requestBytes - 1024) / 8) * 6;

export function peerModels(links: Links, peer: string, signal: AbortSignal): Promise<ModelInfo[]> {
  return links.requestJson<unknown>(peer, 'POST', route, { params: { op: 'list' } },
    { signal, timeoutMs: LINK_BUDGET.firstListWaitMs }).then(result => {
    if (!Array.isArray(result) || !result.every(validModel)) throw Error('Invalid model list');
    return result;
  });
}

export function peerModel(links: Links, peer: string, model: ModelInfo): EnhancementModel {
  const request = (params: object, signal?: AbortSignal, timeoutMs: number = LINK_BUDGET.firstListWaitMs) =>
    links.requestJson<{ text?: unknown; offset?: number; instance?: string }>(peer, 'POST', route,
      { params: { ...params, model: model.id } }, { signal, timeoutMs });
  let ready: Promise<string | undefined> | undefined;
  const warm = () => ready ??= request({ op: 'warm' }).then(reply => reply.instance).catch(() => undefined);
  return {
    ...model,
    warm() { void warm(); },
    async transcribe(pcm, language, signal) {
      const instance = await warm();
      if (!instance) throw Error('Speech model not ready');
      const id = randomUUID();
      const audio = Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength);
      try {
        for (let offset = 0; offset < audio.length; offset += packetBytes) {
          signal.throwIfAborted();
          const chunk = audio.subarray(offset, offset + packetBytes);
          const last = offset + chunk.length === audio.length;
          const result = await request({ op: 'audio', instance, id, offset, language, last, data: chunk.toString('base64') },
            signal, last ? PLUGIN_QUERY_BUDGET.timeoutMs : LINK_BUDGET.firstListWaitMs);
          signal.throwIfAborted();
          if (last && typeof result.text === 'string') return result.text;
          if (last || result.offset !== offset + chunk.length) throw Error('Incomplete speech packet');
        }
        throw Error('Missing audio');
      } catch (error) {
        void request({ op: 'cancel', id }).catch(() => {});
        throw error;
      }
    },
  };
}

interface Transfer {
  peer: string;
  model: EnhancementModel;
  language: string;
  audio: Buffer[];
  size: number;
  controller: AbortController;
  expiry?: NodeJS.Timeout;
}

/** Only the authenticated direct peer can continue a transfer. No deployment or forwarding via this query. */
export class Receiver {
  private readonly transfers = new Map<string, Transfer>();

  constructor(private models: Models, private allowed: (peer: string) => boolean) {}

  private drop(key: string, item: Transfer) {
    if (this.transfers.get(key) !== item) return;
    this.transfers.delete(key);
    clearTimeout(item.expiry);
    item.controller.abort();
  }

  revoke(stopping = false) {
    for (const [key, item] of this.transfers) {
      if (stopping || !this.allowed(item.peer) || this.models.get(item.model.id) !== item.model) this.drop(key, item);
    }
  }

  async run({ linkedServerId: peer, params, signal }: LinkedQuery) {
    signal.throwIfAborted();
    if (!peer || !this.allowed(peer)) throw Error('Speech sharing is off for this server');
    const { op, model: modelId, id, language, offset, data, last } = params;
    if (op === 'list') return this.models.list();
    const model = typeof modelId === 'string' && this.models.get(modelId);
    if (!model) throw Error('Speech model is unavailable');
    const instance = this.models.instance(model.id);
    if (op === 'warm') { await model.warm?.(); return { instance }; }
    if (op === 'audio' && params.instance !== instance) throw Error('Speech model changed');
    if (typeof id !== 'string' || !/^[a-f0-9-]{36}$/.test(id)) throw Error('Invalid segment id');
    const key = JSON.stringify([peer, id]);
    const prev = this.transfers.get(key);
    if (op === 'cancel') {
      if (prev) this.drop(key, prev);
      return {};
    }
    if (op !== 'audio' || typeof language !== 'string' || !/^[a-z]{0,3}$/.test(language)
        || typeof data !== 'string' || typeof last !== 'boolean') throw Error('Invalid speech packet');
    const chunk = Buffer.from(data, 'base64');
    if (prev && (!prev.expiry || prev.model !== model || prev.language !== language)
        || offset !== (prev?.size ?? 0) || !chunk.length || chunk.length % 2 || chunk.length > packetBytes || !last && chunk.length !== packetBytes
        || offset + chunk.length > MAX_SEGMENT_SAMPLES * 2 || chunk.toString('base64') !== data) {
      if (prev?.expiry) this.drop(key, prev);
      throw Error('Invalid speech range');
    }
    if (!prev && this.transfers.size >= DICTATION_BUDGET.maxConnectionsPerUser) throw Error('Speech service busy');
    const item: Transfer = prev ?? { peer, model, language, audio: [], size: 0, controller: new AbortController() };
    if (!prev) this.transfers.set(key, item);
    item.size += chunk.length;
    item.audio.push(chunk);
    if (!last) {
      if (item.expiry) item.expiry.refresh();
      else item.expiry = setTimeout(() => this.drop(key, item), DICTATION_BUDGET.idleTimeoutMs).unref();
      return { offset: item.size };
    }
    clearTimeout(item.expiry);
    item.expiry = undefined;
    // A provider may ignore cancellation. Release its slot as soon as the query ends.
    const cancel = () => this.drop(key, item);
    signal.addEventListener('abort', cancel, { once: true });
    const execution = item.controller.signal;
    try {
      const buf = Buffer.concat(item.audio);
      item.audio.length = 0;
      const text = await model.transcribe(new Int16Array(buf.buffer, buf.byteOffset, buf.byteLength / 2), language, execution);
      execution.throwIfAborted();
      return { text };
    } finally {
      signal.removeEventListener('abort', cancel);
      this.drop(key, item);
    }
  }
}
