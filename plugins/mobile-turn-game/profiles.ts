// Server-side GameProfile catalog for the `riffet.mobile-turn-game` marketplace plugin.
//
// Profiles are pure server data: the four calibrated templates below are preserved from the former
// on-device `:plugins:turn-game` module, and owner custom calibrations are persisted atomically in
// `host.stateDir()/profiles.json`. The phone only runs the generic `riffet.mobile.screen-agent`
// visual primitives; every game-specific coordinate lives here.

import { mkdir, open, readFile, rename, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import type { PluginHost } from '@riffet/plugin-api';

export const NORM_MIN = 0;
export const NORM_MAX = 999;
export const GENERIC_ID = 'generic';
export const PROFILES_FILE = 'profiles.json';
const PROFILES_FORMAT_VERSION = 1;

export interface RectNorm {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface PointNorm {
  x: number;
  y: number;
}

export type GameOrientation = 'landscape' | 'portrait';

/**
 * Calibrated board geometry for one turn-based card game. Every coordinate is normalized 0..999;
 * `right`/`bottom` name the last included grid line, matching the phone actuator's
 * `n * (span - 1) / 999` mapping. Nullable geometry is present as an explicit `null` so the
 * serialized profile keeps one stable shape.
 */
export interface GameProfile {
  id: string;
  name: string;
  packageNames: string[];
  orientation: GameOrientation;
  turnWatchRois: RectNorm[];
  handRoi: RectNorm | null;
  boardRoi: RectNorm | null;
  turnButtonRoi: RectNorm | null;
  endTurnPoint: PointNorm | null;
  defaultSettleMs: number;
  minChangeRatio: number;
}

/** Thrown for malformed upsert input; the tool maps it to `INVALID_ARGUMENT`. */
export class ProfileValidationError extends Error {}

const rect = (left: number, top: number, right: number, bottom: number): RectNorm => ({ left, top, right, bottom });
const point = (x: number, y: number): PointNorm => ({ x, y });

/** Hearthstone (炉石传说): right-side End Turn oval + bottom hand fan. */
export const HEARTHSTONE: GameProfile = {
  id: 'hearthstone',
  name: 'Hearthstone',
  packageNames: ['com.blizzard.wtcg.hearthstone'],
  orientation: 'landscape',
  turnWatchRois: [
    rect(830, 360, 990, 640),
    rect(170, 790, 830, 999),
  ],
  handRoi: rect(150, 780, 850, 999),
  boardRoi: rect(120, 120, 880, 760),
  turnButtonRoi: rect(852, 388, 978, 612),
  endTurnPoint: point(905, 500),
  defaultSettleMs: 2000,
  minChangeRatio: 0.04,
};

/** Tencent Dou Dizhu / Happy Landlords (欢乐斗地主): bottom action row + hand. */
export const DOUDIZHU: GameProfile = {
  id: 'doudizhu',
  name: 'Dou Dizhu',
  packageNames: ['com.qqgame.hlddz'],
  orientation: 'landscape',
  turnWatchRois: [
    rect(520, 660, 990, 860),
    rect(40, 820, 960, 999),
  ],
  handRoi: rect(40, 830, 960, 999),
  boardRoi: rect(120, 180, 880, 720),
  turnButtonRoi: rect(818, 692, 962, 828),
  endTurnPoint: point(870, 760),
  defaultSettleMs: 1200,
  minChangeRatio: 0.05,
};

/** Happy Mahjong (欢乐麻将): Chi/Pong/Kong/Hu claim strip + hand. */
export const MAHJONG: GameProfile = {
  id: 'mahjong',
  name: 'Mahjong',
  packageNames: ['com.tencent.qqgame.mj', 'com.qqgame.mj'],
  orientation: 'landscape',
  turnWatchRois: [
    rect(270, 590, 730, 780),
    rect(120, 820, 880, 999),
  ],
  handRoi: rect(120, 820, 880, 999),
  boardRoi: rect(150, 150, 850, 700),
  turnButtonRoi: rect(280, 600, 720, 770),
  endTurnPoint: null,
  defaultSettleMs: 1400,
  minChangeRatio: 0.05,
};

/** Fallback for a game with no calibrated template: watch the full frame. */
export const GENERIC: GameProfile = {
  id: GENERIC_ID,
  name: 'Generic Turn Game',
  packageNames: [],
  orientation: 'landscape',
  turnWatchRois: [rect(0, 0, 999, 999)],
  handRoi: null,
  boardRoi: null,
  turnButtonRoi: null,
  endTurnPoint: null,
  defaultSettleMs: 2000,
  minChangeRatio: 0.05,
};

/** The three calibrated built-ins. `generic` is the resolution fallback and is not in this list. */
export const BUILT_IN: readonly GameProfile[] = [HEARTHSTONE, DOUDIZHU, MAHJONG];

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new ProfileValidationError('profile must be an object');
  }
  return value as Record<string, unknown>;
}

function trimmedString(value: unknown, field: string, maxLength: number, required = true): string | undefined {
  if (value === undefined || value === null) {
    if (required) throw new ProfileValidationError(`profile.${field} is required`);
    return undefined;
  }
  if (typeof value !== 'string') throw new ProfileValidationError(`profile.${field} must be a string`);
  const trimmed = value.trim();
  if (!trimmed) {
    if (required) throw new ProfileValidationError(`profile.${field} must not be blank`);
    return undefined;
  }
  if (trimmed.length > maxLength) throw new ProfileValidationError(`profile.${field} must be at most ${maxLength} characters`);
  return trimmed;
}

/** Parse one normalized rect from `{left,top,right,bottom}` (also accepts `[l,t,r,b]`). */
export function parseNormRect(raw: unknown, field = 'roi'): RectNorm {
  let left: unknown;
  let top: unknown;
  let right: unknown;
  let bottom: unknown;
  if (Array.isArray(raw)) {
    if (raw.length < 4) throw new ProfileValidationError(`${field} array form needs [left,top,right,bottom]`);
    [left, top, right, bottom] = raw;
  } else if (raw && typeof raw === 'object') {
    const o = raw as Record<string, unknown>;
    left = o.left;
    top = o.top;
    right = o.right;
    bottom = o.bottom;
  } else {
    throw new ProfileValidationError(`${field} must be an object with left/top/right/bottom`);
  }
  if (![left, top, right, bottom].every(isFiniteNumber)) {
    throw new ProfileValidationError(`${field} left/top/right/bottom must be finite numbers`);
  }
  const roi: RectNorm = { left: left as number, top: top as number, right: right as number, bottom: bottom as number };
  for (const [key, value] of [['left', roi.left], ['top', roi.top], ['right', roi.right], ['bottom', roi.bottom]] as const) {
    if (value < NORM_MIN || value > NORM_MAX) throw new ProfileValidationError(`${field}.${key} must be within 0..999`);
  }
  if (roi.left >= roi.right) throw new ProfileValidationError(`${field} requires left < right`);
  if (roi.top >= roi.bottom) throw new ProfileValidationError(`${field} requires top < bottom`);
  return roi;
}

/** Parse one normalized point from `{x,y}` / `{left,top}` or `[x,y]`. */
export function parseNormPoint(raw: unknown, field = 'point'): PointNorm {
  let x: unknown;
  let y: unknown;
  if (Array.isArray(raw)) {
    if (raw.length < 2) throw new ProfileValidationError(`${field} array form needs [x,y]`);
    [x, y] = raw;
  } else if (raw && typeof raw === 'object') {
    const o = raw as Record<string, unknown>;
    x = o.x ?? o.left;
    y = o.y ?? o.top;
  } else {
    throw new ProfileValidationError(`${field} must be an object with x/y or an [x,y] array`);
  }
  if (!isFiniteNumber(x) || !isFiniteNumber(y)) {
    throw new ProfileValidationError(`${field} x/y must be finite numbers`);
  }
  if (x < NORM_MIN || x > NORM_MAX || y < NORM_MIN || y > NORM_MAX) {
    throw new ProfileValidationError(`${field} coordinates must be within 0..999`);
  }
  return { x, y };
}

function parseOptionalRect(raw: unknown, field: string): RectNorm | null {
  if (raw === undefined || raw === null) return null;
  return parseNormRect(raw, `profile.${field}`);
}

function parseOptionalPoint(raw: unknown, field: string): PointNorm | null {
  if (raw === undefined || raw === null) return null;
  return parseNormPoint(raw, `profile.${field}`);
}

function parsePackageNames(raw: unknown): string[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) throw new ProfileValidationError('profile.packageNames must be an array of strings');
  const names: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') throw new ProfileValidationError('profile.packageNames must contain only strings');
    const name = item.trim();
    if (name && !names.includes(name)) names.push(name);
    if (name.length > 200) throw new ProfileValidationError('profile.packageNames entries must be at most 200 characters');
  }
  return names;
}

function parseRois(raw: unknown, field: string, required: boolean): RectNorm[] {
  if (raw === undefined || raw === null) {
    if (required) throw new ProfileValidationError(`profile.${field} is required`);
    return [];
  }
  if (!Array.isArray(raw)) throw new ProfileValidationError(`profile.${field} must be an array of rects`);
  if (required && raw.length === 0) throw new ProfileValidationError(`profile.${field} must not be empty`);
  return raw.map((item, index) => parseNormRect(item, `profile.${field}[${index}]`));
}

/**
 * Validate and canonicalize an upsert payload into a full `GameProfile`. Missing optional geometry
 * becomes `null`; omitted `orientation` defaults to landscape (all built-ins are landscape).
 */
export function normalizeProfile(input: unknown): GameProfile {
  const o = asRecord(input);
  const id = trimmedString(o.id, 'id', 64);
  const name = trimmedString(o.name, 'name', 80);
  if (!id || !name) throw new ProfileValidationError('profile.id and profile.name are required');

  let orientation: GameOrientation = 'landscape';
  if (o.orientation !== undefined && o.orientation !== null) {
    if (o.orientation !== 'landscape' && o.orientation !== 'portrait') {
      throw new ProfileValidationError("profile.orientation must be 'landscape' or 'portrait'");
    }
    orientation = o.orientation;
  }

  const turnWatchRois = parseRois(o.turnWatchRois, 'turnWatchRois', true);
  const packageNames = parsePackageNames(o.packageNames);

  let defaultSettleMs = GENERIC.defaultSettleMs;
  if (o.defaultSettleMs !== undefined && o.defaultSettleMs !== null) {
    if (!isFiniteNumber(o.defaultSettleMs) || o.defaultSettleMs <= 0) {
      throw new ProfileValidationError('profile.defaultSettleMs must be a positive number');
    }
    defaultSettleMs = o.defaultSettleMs;
  }

  let minChangeRatio = GENERIC.minChangeRatio;
  if (o.minChangeRatio !== undefined && o.minChangeRatio !== null) {
    if (!isFiniteNumber(o.minChangeRatio) || o.minChangeRatio < 0 || o.minChangeRatio > 1) {
      throw new ProfileValidationError('profile.minChangeRatio must be a number from 0 to 1');
    }
    minChangeRatio = o.minChangeRatio;
  }

  return {
    id,
    name,
    packageNames,
    orientation,
    turnWatchRois,
    handRoi: parseOptionalRect(o.handRoi, 'handRoi'),
    boardRoi: parseOptionalRect(o.boardRoi, 'boardRoi'),
    turnButtonRoi: parseOptionalRect(o.turnButtonRoi, 'turnButtonRoi'),
    endTurnPoint: parseOptionalPoint(o.endTurnPoint, 'endTurnPoint'),
    defaultSettleMs,
    minChangeRatio,
  };
}

/**
 * Resolve the profile for a call.
 *
 * - Explicit `profileId`: custom override → calibrated built-in → the `generic` template; an unknown
 *   id returns `undefined` so the tool can answer `PROFILE_NOT_FOUND`.
 * - No id: custom package match → built-in package match → `GENERIC`.
 */
export function resolveProfile(
  profileId?: string | null,
  foregroundPackage?: string | null,
  custom: readonly GameProfile[] = [],
): GameProfile | undefined {
  if (typeof profileId === 'string' && profileId.trim()) {
    const id = profileId.trim();
    return custom.find(profile => profile.id === id)
      ?? BUILT_IN.find(profile => profile.id === id)
      ?? (id === GENERIC_ID ? GENERIC : undefined);
  }
  if (foregroundPackage) {
    return custom.find(profile => profile.packageNames.includes(foregroundPackage))
      ?? BUILT_IN.find(profile => profile.packageNames.includes(foregroundPackage))
      ?? GENERIC;
  }
  return GENERIC;
}

/** Merge custom profiles over the built-ins: overrides keep built-in positions, new ids append. */
export function mergeProfiles(custom: readonly GameProfile[]): GameProfile[] {
  const merged = BUILT_IN.map(builtIn => custom.find(profile => profile.id === builtIn.id) ?? builtIn);
  for (const profile of custom) {
    if (!BUILT_IN.some(builtIn => builtIn.id === profile.id)) merged.push(profile);
  }
  return merged;
}

interface PersistedFile {
  version: number;
  profiles: GameProfile[];
}

/**
 * Filesystem-backed custom profile catalog rooted at one plugin state directory. Every mutation is
 * a temp-file + rename so a crash mid-write never leaves a half-written `profiles.json`.
 */
export class ProfileStore {
  readonly file: string;

  constructor(stateDir: string) {
    this.file = join(stateDir, PROFILES_FILE);
  }

  /** Read custom profiles; a missing file means "none yet". */
  async loadCustom(): Promise<GameProfile[]> {
    let raw: string;
    try {
      raw = await readFile(this.file, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw error;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new Error(`${PROFILES_FILE} is not valid JSON`);
    }
    const list = Array.isArray(parsed)
      ? parsed
      : (parsed && typeof parsed === 'object' && Array.isArray((parsed as { profiles?: unknown }).profiles)
        ? (parsed as { profiles: unknown[] }).profiles
        : undefined);
    if (!list) throw new Error(`${PROFILES_FILE} must contain a profiles array`);
    // Re-validate persisted rows so a hand-edited or older file cannot poison resolution.
    return list.map((row, index) => {
      try {
        return normalizeProfile(row);
      } catch (error) {
        throw new Error(`${PROFILES_FILE} entry ${index} is invalid: ${error instanceof Error ? error.message : String(error)}`);
      }
    });
  }

  /** Built-ins with custom overrides, plus custom-only ids. */
  async list(): Promise<GameProfile[]> {
    return mergeProfiles(await this.loadCustom());
  }

  /** Validate and persist one profile (insert or override by id); returns the canonical row. */
  async upsert(input: unknown): Promise<GameProfile> {
    const profile = normalizeProfile(input);
    const custom = await this.loadCustom();
    const index = custom.findIndex(existing => existing.id === profile.id);
    if (index >= 0) custom[index] = profile;
    else custom.push(profile);
    await this.writeAll(custom);
    return profile;
  }

  /** Resolve with the persisted custom catalog loaded. */
  async resolve(profileId?: string | null, foregroundPackage?: string | null): Promise<GameProfile | undefined> {
    return resolveProfile(profileId, foregroundPackage, await this.loadCustom());
  }

  private async writeAll(profiles: GameProfile[]): Promise<void> {
    const dir = join(this.file, '..');
    await mkdir(dir, { recursive: true, mode: 0o700 });
    const payload: PersistedFile = { version: PROFILES_FORMAT_VERSION, profiles };
    const temporary = `${this.file}.${randomUUID()}.tmp`;
    try {
      const handle = await open(temporary, 'wx', 0o600);
      try {
        await handle.writeFile(`${JSON.stringify(payload, null, 2)}\n`, 'utf8');
      } finally {
        await handle.close();
      }
      await rename(temporary, this.file);
    } finally {
      await rm(temporary, { force: true });
    }
  }
}

/** Open the catalog inside the host-private plugin state directory. */
export async function openProfileStore(host: PluginHost): Promise<ProfileStore> {
  return new ProfileStore(await host.stateDir());
}
