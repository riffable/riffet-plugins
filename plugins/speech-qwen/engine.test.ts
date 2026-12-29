import { once } from 'node:events';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { expect, it } from 'vitest';
import { Engine, external, python } from './engine.js';

it.skipIf(process.platform === 'win32')('isolates the next request when a running decode is cancelled', async () => {
  const root = await mkdtemp(join(tmpdir(), 'qwen-'));
  const engine = new Engine(root, 'cpu');
  try {
    await mkdir(dirname(python(root)), { recursive: true });
    // One two-byte sample per request. Negative samples simulate stalled inference.
    await writeFile(python(root), `#!/usr/bin/env node
let pending = Buffer.alloc(0);
process.stdin.on('data', chunk => {
  pending = Buffer.concat([pending, chunk]);
  if (pending.length !== 7) return;
  const sample = pending.readInt16LE(5);
  pending = Buffer.alloc(0);
  if (sample >= 0) console.log(JSON.stringify({ text: String(sample) }));
});
`, { mode: 0o700 });
    const live = new AbortController();
    const call = new AbortController();
    const request = (sample: number, signal = live.signal) => engine.transcribe(Int16Array.of(sample), '', signal);
    expect(await request(1)).toBe('1');
    const stalled = request(-1, call.signal);
    const next = request(2);
    await Promise.resolve();
    call.abort();
    await expect(stalled).rejects.toThrow();
    expect(await next).toBe('2');
    expect(await request(3)).toBe('3');
    engine.stop();
    await expect(request(4)).rejects.toThrow();
  } finally {
    engine.stop();
    await rm(root, { recursive: true, force: true });
  }
});

it.skipIf(process.platform === 'win32')('preserves the private Qwen socket protocol and releases it on deactivation', async () => {
  const root = await mkdtemp(join(tmpdir(), 'qwen-'));
  const path = join(root, 'worker.sock');
  const server = createServer();
  const lifetime = new AbortController();
  const model = external(path, lifetime.signal);
  try {
    await once(server.listen(path), 'listening');
    const accept = once(server, 'connection');
    const result = model.transcribe(Int16Array.of(321, -321), 'zh', new AbortController().signal);
    const [socket] = await accept;
    const [frame] = await once(socket, 'data');
    expect(frame).toEqual(Buffer.from([0, 0, 0, 4, 2, 122, 104, 65, 1, 191, 254]));
    socket.end(JSON.stringify({ text: '完成' }));
    expect(await result).toBe('完成');
    const accepted = once(server, 'connection');
    const pending = model.transcribe(Int16Array.of(1), '', new AbortController().signal);
    const [waiting] = await accepted;
    waiting.resume();
    lifetime.abort();
    await expect(pending).rejects.toThrow();
  } finally {
    lifetime.abort();
    server.close();
    await rm(root, { recursive: true, force: true });
  }
});
