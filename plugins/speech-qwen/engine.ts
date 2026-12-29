import { spawn, type ChildProcessByStdio } from 'node:child_process';
import { connect } from 'node:net';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import type { Readable, Writable } from 'node:stream';
import { DICTATION_BUDGET, DICTATION_SAMPLE_RATE, PLUGIN_QUERY_BUDGET } from '@riffet/contracts';
import type { EnhancementModel } from '../speech-local/enhancement.js';
import { worker } from './worker.js';

export const title = 'Qwen3-ASR 1.7B';
const id = 'riffet.speech-qwen/qwen3-asr-1.7b';
export type Device = 'cuda' | 'cpu';
export const python = (root: string) => join(root, 'venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');

function packet(pcm: Int16Array, language: string) {
  if (!/^[a-z]{0,3}$/.test(language) || pcm.length > 28 * DICTATION_SAMPLE_RATE) throw Error('Invalid speech segment');
  const header = Buffer.alloc(5);
  header.writeUInt32BE(pcm.byteLength);
  header[4] = language.length;
  return Buffer.concat([header, Buffer.from(language), Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength)]);
}

function parse(result: string): string {
  const { text } = JSON.parse(result);
  if (typeof text !== 'string') throw Error('Invalid transcription');
  return text;
}

// An administrator can supply an existing private Qwen worker instead of installing another copy.
// Its five-byte header carries the PCM byte count (BE) and language length. EOF ends each reply.
export function external(path: string, lifetime: AbortSignal): EnhancementModel {
  return {
    id, title,
    warm() {
      const socket = connect({ path, signal: lifetime });
      socket.on('error', () => socket.destroy());
      socket.setTimeout(DICTATION_BUDGET.remoteTimeoutMs, () => socket.destroy());
      socket.end(Buffer.alloc(5));
    },
    async transcribe(pcm, language, call) {
      const data = packet(pcm, language);
      const signal = AbortSignal.any([call, lifetime, AbortSignal.timeout(DICTATION_BUDGET.remoteTimeoutMs)]);
      signal.throwIfAborted();
      const socket = connect({ path, signal });
      try {
        socket.write(data);
        let result = '';
        for await (const chunk of socket.setEncoding('utf8')) {
          result += chunk;
          if (result.length > PLUGIN_QUERY_BUDGET.resultBytes) throw Error('Invalid response size');
        }
        return parse(result);
      } finally { socket.destroy(); }
    },
  };
}

type Process = ChildProcessByStdio<Writable, Readable, null>;

// Serialize inference so each request owns the CUDA cache until its response arrives.
// Cancellation of the active request kills its process; queued requests can start a fresh one.
export class Engine implements EnhancementModel {
  readonly id = id;
  readonly title = title;
  private child?: Process;
  private idle?: NodeJS.Timeout;
  private tail = Promise.resolve();
  private pending = 0;
  private readonly lifetime = new AbortController();

  constructor(private root: string, readonly device: Device) {}

  warm() {
    if (!this.child && !this.pending) {
      void this.transcribe(new Int16Array(), '', this.lifetime.signal).catch(() => {});
    }
  }

  async transcribe(pcm: Int16Array, language: string, call: AbortSignal): Promise<string> {
    if (this.pending >= DICTATION_BUDGET.maxConnectionsPerUser + 1) throw Error('Qwen busy');
    const signal = AbortSignal.any([call, this.lifetime.signal, AbortSignal.timeout(DICTATION_BUDGET.finishTimeoutMs)]);
    signal.throwIfAborted();
    const data = packet(pcm, language);
    this.pending++;
    const done = this.tail.then(() => {
      signal.throwIfAborted();
      clearTimeout(this.idle);
      return this.request(data, signal);
    });
    this.tail = done.then(() => {}, () => {});
    try { return await done; }
    finally {
      this.pending--;
      if (!this.pending && this.child && !this.lifetime.signal.aborted) {
        this.idle = setTimeout(() => this.child?.kill(), DICTATION_BUDGET.workerIdleMs).unref();
      }
    }
  }

  stop() {
    clearTimeout(this.idle);
    this.lifetime.abort();
    this.child?.kill();
  }

  private request(data: Buffer, signal: AbortSignal): Promise<string> {
    if (!this.child || this.child.killed) {
      const child = this.child = spawn(python(this.root), ['-I', '-B', '-c', worker, this.device], {
        cwd: this.root, stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true,
        env: { ...process.env, HF_HUB_OFFLINE: '1', HF_HUB_DISABLE_TELEMETRY: '1', TOKENIZERS_PARALLELISM: 'false' },
      });
      child.stdin.on('error', () => child.kill());
      child.once('close', () => { if (this.child === child) this.child = undefined; });
    }
    const child = this.child;
    return new Promise((resolve, reject) => {
      const reader = createInterface({ input: child.stdout });
      const fail = () => {
        cleanup();
        child.kill();
        reject(Error('Qwen worker stopped'));
      };
      const cleanup = () => {
        signal.removeEventListener('abort', fail);
        child.off('error', fail);
        child.off('close', fail);
        reader.close();
      };
      signal.addEventListener('abort', fail, { once: true });
      child.once('error', fail);
      child.once('close', fail);
      reader.once('line', line => {
        cleanup();
        try { resolve(parse(line)); } catch (error) { reject(error); }
      });
      child.stdin.write(data);
    });
  }
}
