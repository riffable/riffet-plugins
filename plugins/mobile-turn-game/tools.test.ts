import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SCREEN_AGENT_PLUGIN_ID, type HostWithDevices, type PluginDeviceCallResult, type PluginDevicesHost } from './bridge.js';
import { createFakeSharp, encodeFakeImage } from './fake-sharp.js';
import { toolGroup, type ToolDeps } from './tools.js';

const ctx = { callId: 'c1', sessionId: 's1', signal: new AbortController().signal };

type InvokeRequest = Parameters<PluginDevicesHost['invokePlugin']>[0];
type InvokeFn = (req: InvokeRequest) => Promise<PluginDeviceCallResult>;
const invokeMock = (impl: InvokeFn) => vi.fn(impl);

// The marketplace checkout does not install sharp; all raster paths run against this deterministic fake.
const sharpDeps: ToolDeps = { sharpFactory: createFakeSharp().factory };

let stateDir: string;
beforeEach(async () => {
  stateDir = await mkdtemp(join(tmpdir(), 'game-state-'));
});
afterEach(async () => {
  await rm(stateDir, { recursive: true, force: true });
});

function hostWith(invoke: ReturnType<typeof vi.fn>): HostWithDevices {
  return {
    error: (code: string, message: string, statusCode = 400) => Object.assign(new Error(message), { code, statusCode }),
    devices: { listForSession: () => [], invokePlugin: invoke },
    stateDir: async () => stateDir,
  } as unknown as HostWithDevices;
}

function groupWith(invoke: ReturnType<typeof vi.fn>) {
  return toolGroup(hostWith(invoke), sharpDeps);
}

const ok = (result: Record<string, unknown>, files?: PluginDeviceCallResult['files']): PluginDeviceCallResult =>
  ({ ok: true, deviceId: 'd1', result, ...(files ? { files } : {}) });

async function boardFile(): Promise<{ dir: string; path: string }> {
  const dir = await mkdtemp(join(tmpdir(), 'game-board-'));
  const path = join(dir, 'board.png');
  await writeFile(path, encodeFakeImage(1024, 768));
  return { dir, path };
}

function waitCall(invoke: ReturnType<typeof vi.fn>): InvokeRequest {
  const req = invoke.mock.calls.find(call => call[0].op === 'wait_visual')?.[0] as InvokeRequest | undefined;
  if (!req) throw new Error('wait_visual was not called');
  return req;
}

describe('mobile-turn-game tool group', () => {
  it('exposes the six game_* tools', () => {
    const group = groupWith(vi.fn());
    expect(group.tools.map(t => t.name)).toEqual([
      'game_observe_board', 'game_wait_turn', 'game_play', 'game_profiles', 'game_status', 'game_help',
    ]);
  });

  it('game_help returns the combined guide and a per-game playbook without a device call', async () => {
    const invoke = invokeMock(async () => ok({}));
    const group = groupWith(invoke);
    const all = await group.call(ctx, 'game_help', {});
    const allText = (all.content[0] as { text: string }).text;
    expect(allText).toContain('select_and_play');
    expect(allText).toContain('lumaCondition');
    expect(allText).toContain('炉石');
    expect(invoke).not.toHaveBeenCalled();

    const hs = await group.call(ctx, 'game_help', { game: 'hearthstone' });
    const hsText = (hs.content[0] as { text: string }).text;
    expect(hsText).toContain('905');
    expect(hsText).toContain('drag_card');
    expect(JSON.parse(JSON.stringify(hs.structuredContent)).game).toBe('hearthstone');

    await expect(group.call(ctx, 'game_help', { game: 'pokemon' })).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
  });

  it('observe_board calls screen-agent capture_frame and enriches the grid image with the server profile', async () => {
    const { dir, path } = await boardFile();
    try {
      const invoke = invokeMock(async () => ok(
        { fileId: 'b1', width: 1024, height: 768, packageName: 'com.blizzard.wtcg.hearthstone', activityName: 'Main', timestampMs: 123 },
        [{ fileId: 'b1', path, mimeType: 'image/png', name: 'board.png' }],
      ));
      const res = await groupWith(invoke).call(ctx, 'game_observe_board', { profileId: 'hearthstone', maxEdge: 1024 });
      const req = invoke.mock.calls[0]![0];
      expect(req).toMatchObject({ pluginId: SCREEN_AGENT_PLUGIN_ID, op: 'capture_frame', args: { maxEdge: 1024 } });
      const value = JSON.parse((res.content[0] as { text: string }).text);
      expect(value).toMatchObject({
        fileId: 'b1', width: 1024, height: 768, packageName: 'com.blizzard.wtcg.hearthstone',
        profileId: 'hearthstone', orientation: 'landscape', gridOverlaid: true,
        endTurnPoint: { x: 905, y: 500 },
      });
      expect(value.turnButtonRoi).toEqual({ left: 852, top: 388, right: 978, bottom: 612 });
      expect(res.content.some(b => b.type === 'image' && b.mimeType === 'image/jpeg')).toBe(true);
    } finally { await rm(dir, { recursive: true, force: true }); }
  });

  it('observe_board resolves the profile from the foreground package when profileId is omitted', async () => {
    const invoke = invokeMock(async () => ok({ fileId: 'b1', packageName: 'com.qqgame.hlddz' }));
    const res = await groupWith(invoke).call(ctx, 'game_observe_board', { drawGrid: false });
    const value = JSON.parse((res.content[0] as { text: string }).text);
    expect(value.profileId).toBe('doudizhu');
    expect(value.endTurnPoint).toEqual({ x: 870, y: 760 });
  });

  it('observe_board returns PROFILE_NOT_FOUND for an unknown explicit profileId', async () => {
    const invoke = invokeMock(async () => ok({ fileId: 'b1' }));
    const res = await groupWith(invoke).call(ctx, 'game_observe_board', { profileId: 'totally-real' });
    expect(res.isError).toBe(true);
    expect((res.content[0] as { text: string }).text).toContain('PROFILE_NOT_FOUND');
    expect(res.structuredContent).toMatchObject({ code: 'PROFILE_NOT_FOUND', profileId: 'totally-real' });
  });

  it('drawGrid=false returns the JSON without an image block', async () => {
    const { dir, path } = await boardFile();
    try {
      const invoke = invokeMock(async () => ok({ fileId: 'b1' }, [{ fileId: 'b1', path, mimeType: 'image/png', name: 'b.png' }]));
      const res = await groupWith(invoke).call(ctx, 'game_observe_board', { drawGrid: false });
      expect(res.content.some(b => b.type === 'image')).toBe(false);
      expect(JSON.parse((res.content[0] as { text: string }).text).gridOverlaid).toBe(false);
    } finally { await rm(dir, { recursive: true, force: true }); }
  });

  it('cropRois adds extra HD image blocks with crop metadata', async () => {
    const { dir, path } = await boardFile();
    try {
      const invoke = invokeMock(async () => ok(
        { fileId: 'b1', packageName: 'com.blizzard.wtcg.hearthstone' },
        [{ fileId: 'b1', path, mimeType: 'image/png', name: 'board.png' }],
      ));
      const res = await groupWith(invoke).call(ctx, 'game_observe_board', {
        drawGrid: false,
        cropRois: [{ label: 'hand', left: 150, top: 780, right: 850, bottom: 999 }],
      });
      const images = res.content.filter(b => b.type === 'image');
      expect(images).toHaveLength(1);
      const value = JSON.parse((res.content[0] as { text: string }).text);
      expect(value.crops).toHaveLength(1);
      expect(value.crops[0]).toMatchObject({ label: 'hand', roi: { left: 150, top: 780, right: 850, bottom: 999 } });
      expect(value.crops[0].width).toBeGreaterThan(0);
    } finally { await rm(dir, { recursive: true, force: true }); }
  });

  it('includeHandCrop auto-crops the resolved server profile hand/board ROIs', async () => {
    const { dir, path } = await boardFile();
    try {
      const invoke = invokeMock(async () => ok(
        { fileId: 'b1', packageName: 'com.blizzard.wtcg.hearthstone' },
        [{ fileId: 'b1', path, mimeType: 'image/png', name: 'board.png' }],
      ));
      const res = await groupWith(invoke).call(ctx, 'game_observe_board', { profileId: 'hearthstone', includeHandCrop: true });
      const value = JSON.parse((res.content[0] as { text: string }).text);
      expect(value.crops.map((c: { label: string }) => c.label)).toEqual(['hand', 'board']);
      expect(value.crops[0].roi).toMatchObject({ left: 150, top: 780, right: 850, bottom: 999 });
      expect(value.crops[1].roi).toMatchObject({ left: 120, top: 120, right: 880, bottom: 760 });
      // grid + 2 crops = 3 image blocks.
      expect(res.content.filter(b => b.type === 'image')).toHaveLength(3);
    } finally { await rm(dir, { recursive: true, force: true }); }
  });

  it('rejects malformed cropRois before invoking the device', async () => {
    const invoke = invokeMock(async () => ok({}));
    const group = groupWith(invoke);
    await expect(group.call(ctx, 'game_observe_board', { cropRois: [{ left: 900, top: 0, right: 10, bottom: 10 }] }))
      .rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    expect(invoke).not.toHaveBeenCalled();
  });

  it('wait_turn uses the explicit profile defaults without a status call and forwards lumaCondition', async () => {
    const invoke = invokeMock(async () => ok({ changed: true, lumaMatched: true, lumaMean: 210 }));
    const res = await groupWith(invoke).call(ctx, 'game_wait_turn', {
      profileId: 'hearthstone',
      lumaCondition: { roi: { left: 852, top: 388, right: 978, bottom: 612 }, mode: 'above', threshold: 150 },
    });
    expect(invoke.mock.calls).toHaveLength(1);
    const req = waitCall(invoke);
    expect(req.pluginId).toBe(SCREEN_AGENT_PLUGIN_ID);
    expect(req.op).toBe('wait_visual');
    expect(req.args!.rois).toEqual([
      { left: 830, top: 360, right: 990, bottom: 640 },
      { left: 170, top: 790, right: 830, bottom: 999 },
    ]);
    expect(req.args!.minChangeRatio).toBe(0.04);
    expect(req.args!.lumaCondition).toMatchObject({ mode: 'above', threshold: 150 });
    expect(JSON.parse((res.content[0] as { text: string }).text).lumaMatched).toBe(true);
  });

  it('wait_turn calls status once to learn the package and applies profile defaults', async () => {
    const invoke = invokeMock(async (req) => {
      if (req.op === 'status') return ok({ packageName: 'com.qqgame.hlddz' });
      return ok({ changed: true, timedOut: false, changeRatio: 0.2 });
    });
    await groupWith(invoke).call(ctx, 'game_wait_turn', {});
    expect(invoke.mock.calls.map(call => call[0].op)).toEqual(['status', 'wait_visual']);
    const req = waitCall(invoke);
    expect(req.args!.rois).toEqual([
      { left: 520, top: 660, right: 990, bottom: 860 },
      { left: 40, top: 820, right: 960, bottom: 999 },
    ]);
    expect(req.args!.minChangeRatio).toBe(0.05);
    expect(req.args!.timeoutMs).toBe(30000);
  });

  it('wait_turn fills a missing luma roi from turnButtonRoi then the first watch roi', async () => {
    const invoke = invokeMock(async () => ok({ changed: true }));
    const waitRoi = (req: InvokeRequest) => (req.args!.lumaCondition as { roi: unknown }).roi;
    await groupWith(invoke).call(ctx, 'game_wait_turn', {
      profileId: 'hearthstone',
      lumaCondition: { mode: 'above', threshold: 150 },
    });
    expect(waitRoi(waitCall(invoke))).toEqual({ left: 852, top: 388, right: 978, bottom: 612 });

    await groupWith(invoke).call(ctx, 'game_wait_turn', {
      rois: [{ left: 10, top: 10, right: 20, bottom: 20 }],
      lumaCondition: { mode: 'below', threshold: 80 },
    });
    const waitRequests = invoke.mock.calls as unknown as InvokeRequest[][];
    const second = waitRequests.filter(call => call[0].op === 'wait_visual')[1]![0]!;
    expect(waitRoi(second)).toEqual({ left: 10, top: 10, right: 20, bottom: 20 });
  });

  it('wait_turn maps timeoutSeconds to timeoutMs and leaves capture headroom in the call deadline', async () => {
    const invoke = invokeMock(async () => ok({ changed: true, changeRatio: 0.2, timedOut: false }));
    await groupWith(invoke).call(ctx, 'game_wait_turn', { timeoutSeconds: 20, rois: [{ left: 800, top: 400, right: 990, bottom: 600 }] });
    const req = waitCall(invoke);
    expect(req.args!.timeoutMs).toBe(20000);
    expect(req.timeoutSeconds).toBe(40);
    expect(req.args!.rois).toHaveLength(1);
  });

  it('wait_turn returns PROFILE_NOT_FOUND for an unknown explicit id without a device call', async () => {
    const invoke = invokeMock(async () => ok({}));
    const res = await groupWith(invoke).call(ctx, 'game_wait_turn', { profileId: 'nope' });
    expect(res.isError).toBe(true);
    expect((res.content[0] as { text: string }).text).toContain('PROFILE_NOT_FOUND');
    expect(invoke).not.toHaveBeenCalled();
  });

  it('play validates action count and lowers semantic actions to generic gestures', async () => {
    const invoke = invokeMock(async () => ok({ executed: 4 }));
    const group = groupWith(invoke);
    await expect(group.call(ctx, 'game_play', { actions: [] })).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    await expect(group.call(ctx, 'game_play', { actions: Array.from({ length: 65 }, () => ({ type: 'tap', point: { x: 1, y: 1 } })) }))
      .rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    await expect(group.call(ctx, 'game_play', { actions: [{ type: 'tap', point: { x: 100, y: 200 } }], settleMode: 'bogus' }))
      .rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    await expect(group.call(ctx, 'game_play', { actions: [{ type: 'nope' }] })).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });

    const res = await group.call(ctx, 'game_play', {
      actions: [
        { type: 'click', point: [100, 200] },
        { type: 'dragCard', from: { x: 10, y: 20 }, to: [30, 40], arc_height: -90, duration_ms: 420 },
        { type: 'select_and_play', card_points: [{ x: 1, y: 2 }, [3, 4]], confirm_point: { x: 905, y: 500 }, tap_delay_ms: 120 },
        { type: 'wait', roi: [0, 0, 999, 999], timeout_ms: 5000 },
      ],
      settleMs: 900,
    });
    const req = invoke.mock.calls[invoke.mock.calls.length - 1]![0];
    expect(req.pluginId).toBe(SCREEN_AGENT_PLUGIN_ID);
    expect(req.op).toBe('act_gestures');
    expect(req.args!.allowObstacleClearing).toBe(false);
    expect(req.args!.settleMode).toBe('frame_stable');
    expect(req.args!.observeAfter).toBe(true);
    expect(req.args!.settleMs).toBe(900);
    expect(req.args!.gestures).toEqual([
      { type: 'tap', point: { x: 100, y: 200 } },
      { type: 'arc_drag', from: { x: 10, y: 20 }, to: { x: 30, y: 40 }, arcHeight: -90, durationMs: 420 },
      { type: 'multi_tap', points: [{ x: 1, y: 2 }, { x: 3, y: 4 }, { x: 905, y: 500 }], tapDelayMs: 120 },
      { type: 'wait_stable', roi: { left: 0, top: 0, right: 999, bottom: 999 }, timeoutMs: 5000 },
    ]);
    expect(req.timeoutSeconds).toBe(120);
    expect(JSON.parse((res.content[0] as { text: string }).text).executed).toBe(4);
  });

  it('play with observeAfter=false returns the raw result without overlay work', async () => {
    const invoke = invokeMock(async () => ok({ executed: 1 }));
    const res = await groupWith(invoke).call(ctx, 'game_play', {
      actions: [{ type: 'tap', point: { x: 1, y: 1 } }], observeAfter: false,
    });
    const req = invoke.mock.calls[0]![0];
    expect(req.args!.observeAfter).toBe(false);
    expect(res.content.some(b => b.type === 'image')).toBe(false);
    expect(JSON.parse((res.content[0] as { text: string }).text).executed).toBe(1);
  });

  it('play overlays the post-action board and tags the resolved profile when observeAfter leaves a frame', async () => {
    const { dir, path } = await boardFile();
    try {
      const invoke = invokeMock(async () => ok(
        { fileId: 'r1', executed: 1, packageName: 'com.blizzard.wtcg.hearthstone' },
        [{ fileId: 'r1', path, mimeType: 'image/jpeg', name: 'r.jpg' }],
      ));
      const res = await groupWith(invoke).call(ctx, 'game_play', { actions: [{ type: 'tap', point: { x: 1, y: 1 } }] });
      expect(res.content.some(b => b.type === 'image')).toBe(true);
      expect(JSON.parse((res.content[0] as { text: string }).text).profileId).toBe('hearthstone');
    } finally { await rm(dir, { recursive: true, force: true }); }
  });

  it('game_profiles lists merged built-ins and upserts to the server state dir without a device call', async () => {
    const invoke = invokeMock(async () => ok({}));
    const group = groupWith(invoke);
    const listed = await group.call(ctx, 'game_profiles', {});
    const profiles = JSON.parse((listed.content[0] as { text: string }).text).profiles as Array<{ id: string }>;
    expect(profiles.map(p => p.id)).toEqual(['hearthstone', 'doudizhu', 'mahjong']);

    const upserted = await group.call(ctx, 'game_profiles', {
      upsert: { id: 'mine', name: 'Mine', packageNames: ['p'], orientation: 'landscape', turnWatchRois: [{ left: 0, top: 0, right: 10, bottom: 10 }] },
    });
    expect(JSON.parse((upserted.content[0] as { text: string }).text)).toEqual({ profileId: 'mine', saved: true });
    expect(invoke).not.toHaveBeenCalled();

    const onDisk = JSON.parse(await readFile(join(stateDir, 'profiles.json'), 'utf8'));
    expect(onDisk.profiles[0].id).toBe('mine');

    const relisted = await group.call(ctx, 'game_profiles', {});
    expect(JSON.parse((relisted.content[0] as { text: string }).text).profiles).toHaveLength(4);
  });

  it('game_profiles rejects invalid upsert input as INVALID_ARGUMENT', async () => {
    const group = groupWith(invokeMock(async () => ok({})));
    await expect(group.call(ctx, 'game_profiles', { upsert: { id: 'x', turnWatchRois: [] } }))
      .rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
  });

  it('game_status reports visual primitive readiness plus server profiles', async () => {
    const invoke = invokeMock(async () => ok({
      id: SCREEN_AGENT_PLUGIN_ID,
      ops: ['capture_frame', 'wait_visual', 'act_gestures', 'observe'],
      hasBaseline: true, packageName: 'com.game', activityName: 'Main',
    }));
    const res = await groupWith(invoke).call(ctx, 'game_status', {});
    const req = invoke.mock.calls[0]![0];
    expect(req).toMatchObject({ pluginId: SCREEN_AGENT_PLUGIN_ID, op: 'status' });
    const value = JSON.parse((res.content[0] as { text: string }).text);
    expect(value).toMatchObject({
      devicePluginId: SCREEN_AGENT_PLUGIN_ID,
      visualPrimitivesReady: true,
      hasBaseline: true,
      packageName: 'com.game',
      activityName: 'Main',
    });
    expect(value.ops).toContain('act_gestures');
    expect(value.profiles).toHaveLength(3);
  });

  it('game_status marks primitives missing when ops do not declare all three', async () => {
    const invoke = invokeMock(async () => ok({ ops: ['capture_frame'] }));
    const res = await groupWith(invoke).call(ctx, 'game_status', {});
    expect(JSON.parse((res.content[0] as { text: string }).text).visualPrimitivesReady).toBe(false);
  });

  it('game_status reports a device rejection in-band with deviceError and still lists profiles', async () => {
    const invoke = invokeMock(async () => ({ ok: false, deviceId: 'd1', code: 'DEVICE_NOT_ALLOWED', message: 'not approved' }));
    const res = await groupWith(invoke).call(ctx, 'game_status', {});
    expect(res.isError).toBeFalsy();
    const value = JSON.parse((res.content[0] as { text: string }).text);
    expect(value.deviceError).toMatchObject({ code: 'DEVICE_NOT_ALLOWED' });
    expect(value.visualPrimitivesReady).toBe(false);
    expect(value.profiles).toHaveLength(3);
  });

  it('surfaces other device rejections as isError', async () => {
    const invoke = invokeMock(async () => ({ ok: false, deviceId: 'd1', code: 'DEVICE_NOT_ALLOWED', message: 'not approved' }));
    const res = await groupWith(invoke).call(ctx, 'game_observe_board', { drawGrid: false });
    expect(res.isError).toBe(true);
    expect((res.content[0] as { text: string }).text).toContain('DEVICE_NOT_ALLOWED');
  });

  it('throws 501 without host.devices', async () => {
    const host = { error: (c: string, m: string, s = 400) => Object.assign(new Error(m), { code: c, statusCode: s }) } as unknown as HostWithDevices;
    await expect(toolGroup(host).call(ctx, 'game_status', {})).rejects.toMatchObject({ code: 'DEVICES_UNAVAILABLE', statusCode: 501 });
  });
});
