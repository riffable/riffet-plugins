import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DICTATION_BUDGET, PLUGIN_QUERY_BUDGET, type LinkInfo } from '@riffet/contracts';
import type { ActivationScope } from '@riffet/plugin-api';
import { afterEach, expect, it, vi } from 'vitest';
import { type Links, peerModel, peerModels } from './peer.js';
import { targets } from './targets.js';
import { MAX_SEGMENT_SAMPLES } from './segments.js';

const cleanup: Array<() => unknown> = [];
afterEach(async () => { for (const fn of cleanup.splice(0).reverse()) await fn(); });

const model = { id: 'test.engine/model', title: 'Test' };
async function setup() {
  const root = await mkdtemp(join(tmpdir(), 'speech-target-'));
  cleanup.push(() => rm(root, { recursive: true, force: true }));
  const scope: ActivationScope = {
    generation: 1, signal: new AbortController().signal, onDispose(fn) { cleanup.push(fn); },
  };
  const link = { serverId: 'a', createdAt: 'today', inbound: true, state: 'online' } as LinkInfo;
  let peer = 'a';
  const links: Links = {
    list: () => [link], onChange: () => () => {},
    async requestJson<T>(_target: string, _method: string, _path: string, body: unknown, opts: { signal?: AbortSignal }) {
      if (Buffer.byteLength(JSON.stringify(body)) > PLUGIN_QUERY_BUDGET.requestBytes) throw Error('Packet too large');
      const { params } = body as { params: Record<string, unknown> };
      return await server.receiver.run({ linkedServerId: peer, params, signal: opts.signal ?? scope.signal }) as T;
    },
  };
  const server = await targets(root, links, scope);
  return {
    server, links, link, scope, root, setPeer: (id: string) => { peer = id; },
    allow: () => server.run('enhance.allow', 'a@today', true),
    deny: () => server.run('enhance.deny', 'a@today', true),
    list: () => peerModels(links, 'b', scope.signal),
    session: () => peerModel(links, 'b', model),
  };
}

it('shares only with the granted pairing, including after restarting the target', async () => {
  const ctx = await setup();
  await expect(ctx.list()).rejects.toThrow();
  await ctx.allow();
  const restarted = await targets(ctx.root, ctx.links, ctx.scope);
  const query = { params: { op: 'list', linkedServerId: 'a' }, signal: ctx.scope.signal };
  await expect(restarted.receiver.run(query)).rejects.toThrow();
  await expect(restarted.receiver.run({ ...query, linkedServerId: 'a' })).resolves.toEqual([]);
  ctx.setPeer('other');
  await expect(ctx.list()).rejects.toThrow();
  ctx.link.createdAt = 'tomorrow';
  await expect(restarted.receiver.run({ ...query, linkedServerId: 'a' })).rejects.toThrow();
});

it('reassembles a bounded segment once and refuses to continue with a restarted model', async () => {
  const ctx = await setup();
  const transcribe = vi.fn(async (_audio: Int16Array) => 'done');
  const unregister = ctx.server.models.service.register({ ...model, transcribe });
  await ctx.allow();
  expect(await ctx.list()).toEqual([model]);
  const session = ctx.session();
  const pcm = Int16Array.from({ length: MAX_SEGMENT_SAMPLES }, (_, i) => i);
  expect(await session.transcribe(pcm, 'zh', ctx.scope.signal)).toBe('done');
  expect(transcribe).toHaveBeenCalledOnce();
  expect(Buffer.from(transcribe.mock.calls[0][0].buffer).equals(Buffer.from(pcm.buffer))).toBe(true);
  unregister();
  ctx.server.models.service.register({ ...model, transcribe });
  await expect(session.transcribe(pcm, 'zh', ctx.scope.signal)).rejects.toThrow();
  expect(transcribe).toHaveBeenCalledOnce();
});

it('cancels in-flight inference on revocation and discards a late result', async () => {
  const ctx = await setup();
  let start!: (signal: AbortSignal) => void, finish!: (text: string) => void;
  const started = new Promise<AbortSignal>(resolve => { start = resolve; });
  const result = new Promise<string>(resolve => { finish = resolve; });
  ctx.server.models.service.register({
    ...model, transcribe(_pcm, _language, signal) { start(signal); return result; },
  });
  await ctx.allow();
  const pending = ctx.session().transcribe(Int16Array.of(2), 'en', ctx.scope.signal);
  const signal = await started;
  await ctx.deny();
  expect(signal.aborted).toBe(true);
  finish('late');
  await expect(pending).rejects.toThrow();
});

it('keeps enhancement off if a previous remote selection finishes looking up the model later', async () => {
  const ctx = await setup();
  ctx.link.outbound = true;
  let resolve!: (models: typeof model[]) => void;
  const response = new Promise<typeof model[]>(done => { resolve = done; });
  vi.spyOn(ctx.links, 'requestJson').mockReturnValueOnce(response);
  const choosing = ctx.server.run('enhance.use', 'a@today|' + model.id, true);
  await ctx.server.run('enhance.off', undefined, true);
  resolve([model]);
  await choosing;
  expect(ctx.server.select()).toBeUndefined();
  expect((await targets(ctx.root, ctx.links, ctx.scope)).select()).toBeUndefined();
});

it('releases capacity on query cancellation even if the model ignores its signal', async () => {
  const ctx = await setup();
  await ctx.allow();
  ctx.server.models.service.register({
    ...model, transcribe: pcm => pcm[0] ? Promise.resolve('done') : new Promise(() => {}),
  });
  const params = { op: 'audio', model: model.id, instance: ctx.server.models.instance(model.id),
    language: '', offset: 0, last: true, data: 'AAA=' };
  for (let i = 0; i < DICTATION_BUDGET.maxConnectionsPerUser; i++) {
    const call = new AbortController();
    void ctx.server.receiver.run({ linkedServerId: 'a', params: { ...params, id: crypto.randomUUID() },
      signal: call.signal }).catch(() => {});
    call.abort();
  }
  expect(await ctx.session().transcribe(Int16Array.of(1), '', ctx.scope.signal)).toBe('done');
});
