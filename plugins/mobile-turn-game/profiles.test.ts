import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  BUILT_IN,
  DOUDIZHU,
  GENERIC,
  HEARTHSTONE,
  MAHJONG,
  ProfileStore,
  resolveProfile,
  normalizeProfile,
  PROFILES_FILE,
} from './profiles.js';

const dirs: string[] = [];
async function freshDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'game-profiles-'));
  dirs.push(dir);
  return dir;
}
afterEach(async () => {
  await Promise.all(dirs.splice(0).map(dir => rm(dir, { recursive: true, force: true })));
});

describe('built-in presets', () => {
  it('exposes exactly hearthstone, doudizhu and mahjong in BUILT_IN with verbatim coordinates', () => {
    expect(BUILT_IN.map(p => p.id)).toEqual(['hearthstone', 'doudizhu', 'mahjong']);
    expect(HEARTHSTONE).toMatchObject({
      id: 'hearthstone',
      name: 'Hearthstone',
      packageNames: ['com.blizzard.wtcg.hearthstone'],
      orientation: 'landscape',
      turnWatchRois: [
        { left: 830, top: 360, right: 990, bottom: 640 },
        { left: 170, top: 790, right: 830, bottom: 999 },
      ],
      handRoi: { left: 150, top: 780, right: 850, bottom: 999 },
      boardRoi: { left: 120, top: 120, right: 880, bottom: 760 },
      turnButtonRoi: { left: 852, top: 388, right: 978, bottom: 612 },
      endTurnPoint: { x: 905, y: 500 },
      defaultSettleMs: 2000,
      minChangeRatio: 0.04,
    });
    expect(DOUDIZHU).toMatchObject({
      id: 'doudizhu',
      name: 'Dou Dizhu',
      packageNames: ['com.qqgame.hlddz'],
      turnWatchRois: [
        { left: 520, top: 660, right: 990, bottom: 860 },
        { left: 40, top: 820, right: 960, bottom: 999 },
      ],
      handRoi: { left: 40, top: 830, right: 960, bottom: 999 },
      boardRoi: { left: 120, top: 180, right: 880, bottom: 720 },
      turnButtonRoi: { left: 818, top: 692, right: 962, bottom: 828 },
      endTurnPoint: { x: 870, y: 760 },
      defaultSettleMs: 1200,
      minChangeRatio: 0.05,
    });
    expect(MAHJONG).toMatchObject({
      id: 'mahjong',
      name: 'Mahjong',
      packageNames: ['com.tencent.qqgame.mj', 'com.qqgame.mj'],
      turnWatchRois: [
        { left: 270, top: 590, right: 730, bottom: 780 },
        { left: 120, top: 820, right: 880, bottom: 999 },
      ],
      handRoi: { left: 120, top: 820, right: 880, bottom: 999 },
      boardRoi: { left: 150, top: 150, right: 850, bottom: 700 },
      turnButtonRoi: { left: 280, top: 600, right: 720, bottom: 770 },
      endTurnPoint: null,
      defaultSettleMs: 1400,
      minChangeRatio: 0.05,
    });
    expect(GENERIC).toMatchObject({
      id: 'generic',
      name: 'Generic Turn Game',
      packageNames: [],
      orientation: 'landscape',
      turnWatchRois: [{ left: 0, top: 0, right: 999, bottom: 999 }],
      defaultSettleMs: 2000,
      minChangeRatio: 0.05,
    });
    expect(GENERIC.handRoi).toBeNull();
    expect(MAHJONG.endTurnPoint).toBeNull();
  });
});

describe('normalizeProfile validation', () => {
  const valid = {
    id: 'mine', name: 'Mine', orientation: 'portrait',
    turnWatchRois: [{ left: 0, top: 0, right: 100, bottom: 100 }],
  };

  it('canonicalizes a minimal profile with null geometry and landscape default', () => {
    const profile = normalizeProfile(valid);
    expect(profile).toMatchObject({ id: 'mine', name: 'Mine', orientation: 'portrait' });
    expect(profile.packageNames).toEqual([]);
    expect(profile.handRoi).toBeNull();
    expect(profile.boardRoi).toBeNull();
    expect(profile.turnButtonRoi).toBeNull();
    expect(profile.endTurnPoint).toBeNull();
    expect(profile.defaultSettleMs).toBe(2000);
    expect(profile.minChangeRatio).toBe(0.05);
  });

  it('accepts array-form rects and points and trims ids/names', () => {
    const profile = normalizeProfile({
      ...valid,
      id: '  array-form  ',
      name: ' Array ',
      turnWatchRois: [[1, 2, 3, 4]],
      handRoi: [10, 20, 30, 40],
      endTurnPoint: [50, 60],
      packageNames: [' com.app ', 'com.app', ''],
    });
    expect(profile.id).toBe('array-form');
    expect(profile.turnWatchRois[0]).toEqual({ left: 1, top: 2, right: 3, bottom: 4 });
    expect(profile.handRoi).toEqual({ left: 10, top: 20, right: 30, bottom: 40 });
    expect(profile.endTurnPoint).toEqual({ x: 50, y: 60 });
    expect(profile.packageNames).toEqual(['com.app']);
  });

  it.each([
    ['missing id', { name: 'X', turnWatchRois: valid.turnWatchRois }],
    ['blank id', { id: '  ', name: 'X', turnWatchRois: valid.turnWatchRois }],
    ['missing name', { id: 'x', turnWatchRois: valid.turnWatchRois }],
    ['bad orientation', { id: 'x', name: 'X', orientation: 'sideways', turnWatchRois: valid.turnWatchRois }],
    ['empty turnWatchRois', { id: 'x', name: 'X', turnWatchRois: [] }],
    ['missing turnWatchRois', { id: 'x', name: 'X' }],
    ['inverted roi', { id: 'x', name: 'X', turnWatchRois: [{ left: 900, top: 0, right: 10, bottom: 10 }] }],
    ['out of range roi', { id: 'x', name: 'X', turnWatchRois: [{ left: 0, top: 0, right: 1000, bottom: 10 }] }],
    ['bad settle', { ...valid, defaultSettleMs: 0 }],
    ['negative settle', { ...valid, defaultSettleMs: -5 }],
    ['ratio too high', { ...valid, minChangeRatio: 1.5 }],
    ['ratio negative', { ...valid, minChangeRatio: -0.1 }],
    ['bad point', { ...valid, endTurnPoint: { x: 1000, y: 1 } }],
    ['not an object', null],
  ])('rejects %s', (_label, input) => {
    expect(() => normalizeProfile(input)).toThrow();
  });
});

describe('resolveProfile', () => {
  const custom = [normalizeProfile({
    id: 'hearthstone', name: 'Custom HS', packageNames: ['com.custom.hs'],
    turnWatchRois: [{ left: 1, top: 2, right: 3, bottom: 4 }],
  }), normalizeProfile({
    id: 'mygame', name: 'My Game', packageNames: ['com.my.game'],
    turnWatchRois: [{ left: 5, top: 6, right: 7, bottom: 8 }],
  })];

  it('looks explicit ids up custom -> built-in -> generic', () => {
    expect(resolveProfile('mygame', undefined, custom)?.id).toBe('mygame');
    // Custom override wins over the built-in with the same id.
    expect(resolveProfile('hearthstone', undefined, custom)?.name).toBe('Custom HS');
    expect(resolveProfile('doudizhu')).toBe(DOUDIZHU);
    expect(resolveProfile('mahjong')).toBe(MAHJONG);
    expect(resolveProfile('generic')).toBe(GENERIC);
  });

  it('returns undefined for an unknown explicit id instead of falling back', () => {
    expect(resolveProfile('nope', undefined, custom)).toBeUndefined();
  });

  it('matches package names custom first, then built-ins, then generic', () => {
    expect(resolveProfile(undefined, 'com.my.game', custom)?.id).toBe('mygame');
    expect(resolveProfile(undefined, 'com.custom.hs', custom)?.id).toBe('hearthstone');
    expect(resolveProfile(undefined, 'com.blizzard.wtcg.hearthstone', custom)?.id).toBe('hearthstone');
    expect(resolveProfile(undefined, 'com.qqgame.hlddz')).toBe(DOUDIZHU);
    expect(resolveProfile(undefined, 'com.tencent.qqgame.mj')).toBe(MAHJONG);
    expect(resolveProfile(undefined, 'com.unknown.game')).toBe(GENERIC);
    expect(resolveProfile(undefined, undefined)).toBe(GENERIC);
    expect(resolveProfile(undefined, null)).toBe(GENERIC);
  });
});

describe('ProfileStore persistence', () => {
  it('returns an empty custom list and the merged built-ins before any write', async () => {
    const store = new ProfileStore(await freshDir());
    expect(await store.loadCustom()).toEqual([]);
    expect((await store.list()).map(p => p.id)).toEqual(['hearthstone', 'doudizhu', 'mahjong']);
  });

  it('persists an upsert as atomic profiles.json and reloads it in a new store', async () => {
    const dir = await freshDir();
    const store = new ProfileStore(dir);
    const saved = await store.upsert({
      id: 'mygame', name: 'My Game', packageNames: ['com.my.game'],
      orientation: 'landscape',
      turnWatchRois: [{ left: 10, top: 20, right: 30, bottom: 40 }],
      handRoi: [1, 2, 3, 4],
    });
    expect(saved.id).toBe('mygame');

    const file = join(dir, PROFILES_FILE);
    const onDisk = JSON.parse(await readFile(file, 'utf8'));
    expect(onDisk.version).toBe(1);
    expect(onDisk.profiles).toHaveLength(1);
    expect(onDisk.profiles[0].id).toBe('mygame');
    // No temp files left behind.
    const { readdir } = await import('node:fs/promises');
    expect((await readdir(dir)).filter(name => name.endsWith('.tmp'))).toEqual([]);

    // Reload from disk through a fresh store instance.
    const reloaded = new ProfileStore(dir);
    const custom = await reloaded.loadCustom();
    expect(custom).toHaveLength(1);
    expect(custom[0]).toMatchObject({ id: 'mygame', handRoi: { left: 1, top: 2, right: 3, bottom: 4 } });
    expect(await reloaded.resolve('mygame')).toEqual(custom[0]);
  });

  it('custom profiles override built-ins by id across reloads and add new ids', async () => {
    const dir = await freshDir();
    const store = new ProfileStore(dir);
    await store.upsert({
      id: 'hearthstone', name: 'HS Calibrated', packageNames: ['com.blizzard.wtcg.hearthstone'],
      turnWatchRois: [{ left: 1, top: 1, right: 2, bottom: 2 }],
      minChangeRatio: 0.12,
    });
    await store.upsert({
      id: 'shooter', name: 'Shooter', packageNames: ['com.shooter'],
      turnWatchRois: [{ left: 0, top: 0, right: 999, bottom: 999 }],
    });

    const reloaded = new ProfileStore(dir);
    const list = await reloaded.list();
    expect(list.map(p => p.id)).toEqual(['hearthstone', 'doudizhu', 'mahjong', 'shooter']);
    const hs = list[0]!;
    expect(hs.name).toBe('HS Calibrated');
    expect(hs.minChangeRatio).toBe(0.12);
    expect(hs.turnWatchRois).toEqual([{ left: 1, top: 1, right: 2, bottom: 2 }]);
    // Resolution honors the override even by package.
    expect((await reloaded.resolve(undefined, 'com.blizzard.wtcg.hearthstone'))?.name).toBe('HS Calibrated');
    // Upserting the same id replaces rather than duplicates.
    await reloaded.upsert({
      id: 'shooter', name: 'Shooter 2', packageNames: ['com.shooter'],
      turnWatchRois: [{ left: 10, top: 10, right: 20, bottom: 20 }],
    });
    const again = new ProfileStore(dir);
    expect((await again.loadCustom())).toHaveLength(2);
    expect((await again.list()).find(p => p.id === 'shooter')?.name).toBe('Shooter 2');
  });

  it('rejects invalid upsert input without touching the file', async () => {
    const dir = await freshDir();
    const store = new ProfileStore(dir);
    await expect(store.upsert({ id: 'bad', turnWatchRois: [] })).rejects.toThrow();
    await expect(store.loadCustom()).resolves.toEqual([]);
  });

  it('throws a clear error for a corrupt profiles.json', async () => {
    const dir = await freshDir();
    const { writeFile } = await import('node:fs/promises');
    await writeFile(join(dir, PROFILES_FILE), '{not json', 'utf8');
    await expect(new ProfileStore(dir).loadCustom()).rejects.toThrow(/not valid JSON/);
  });
});
