// Lower the semantic `game_play` card actions onto the phone's generic
// `riffet.mobile.screen-agent.act_gestures` GestureOp wire format.
//
// The input codec stays deliberately flexible (camelCase/snake_case aliases, object or `[x,y]`
// points) so prompts and older callers keep working; the output is the exact generic primitive
// contract with no game-specific vocabulary.

import type { PointNorm, RectNorm } from './profiles.js';

export const MAX_ACTIONS = 64;

export interface TapGesture {
  type: 'tap';
  point: PointNorm;
  holdMs?: number;
  label?: string;
}

export interface ArcDragGesture {
  type: 'arc_drag';
  from: PointNorm;
  to: PointNorm;
  arcHeight?: number;
  durationMs?: number;
  label?: string;
}

export interface MultiTapGesture {
  type: 'multi_tap';
  points: PointNorm[];
  tapDelayMs?: number;
  holdMs?: number;
  label?: string;
}

export interface WaitStableGesture {
  type: 'wait_stable';
  roi?: RectNorm;
  timeoutMs?: number;
}

export type GestureOp = TapGesture | ArcDragGesture | MultiTapGesture | WaitStableGesture;

type RawObject = Record<string, unknown>;

function isObject(value: unknown): value is RawObject {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function finiteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** Read the first defined numeric field among camelCase/snake_case aliases. */
function num(o: RawObject, ...keys: string[]): number | undefined {
  for (const key of keys) {
    const value = o[key];
    if (finiteNumber(value)) return value;
  }
  return undefined;
}

function str(o: RawObject, ...keys: string[]): string | undefined {
  for (const key of keys) {
    const value = o[key];
    if (typeof value === 'string' && value.trim()) return value.trim().slice(0, 64);
  }
  return undefined;
}

/** Parse a point from `{x,y}` / `{left,top}` or `[x,y]`; returns undefined when unusable. */
export function parsePoint(value: unknown): PointNorm | undefined {
  let x: unknown;
  let y: unknown;
  if (Array.isArray(value)) {
    if (value.length < 2) return undefined;
    [x, y] = value;
  } else if (isObject(value)) {
    x = value.x ?? value.left;
    y = value.y ?? value.top;
  } else {
    return undefined;
  }
  if (!finiteNumber(x) || !finiteNumber(y)) return undefined;
  if (x < 0 || x > 999 || y < 0 || y > 999) return undefined;
  return { x, y };
}

/** Parse a rect from `{left,top,right,bottom}` / `{x,y,width,height}` or `[l,t,r,b]`. */
export function parseRect(value: unknown): RectNorm | undefined {
  let left: unknown;
  let top: unknown;
  let right: unknown;
  let bottom: unknown;
  if (Array.isArray(value)) {
    if (value.length < 4) return undefined;
    [left, top, right, bottom] = value;
  } else if (isObject(value)) {
    left = value.left ?? value.x;
    top = value.top ?? value.y;
    const width = value.width;
    const height = value.height;
    right = value.right ?? (finiteNumber(width) && finiteNumber(left) ? left + width : undefined);
    bottom = value.bottom ?? (finiteNumber(height) && finiteNumber(top) ? top + height : undefined);
  } else {
    return undefined;
  }
  const nums: unknown[] = [left, top, right, bottom];
  if (!nums.every(finiteNumber)) return undefined;
  const [l, t, r, b] = nums as number[];
  if (l < 0 || t < 0 || r > 999 || b > 999 || l >= r || t >= b) return undefined;
  return { left: l, top: t, right: r, bottom: b };
}

function pointField(o: RawObject, ...keys: string[]): PointNorm {
  for (const key of keys) {
    const point = parsePoint(o[key]);
    if (point) return point;
  }
  throw new Error(`action requires a valid point (one of ${keys.join('/')})`);
}

function rectField(o: RawObject, ...keys: string[]): RectNorm | undefined {
  for (const key of keys) {
    if (o[key] === undefined || o[key] === null) continue;
    const rect = parseRect(o[key]);
    if (rect) return rect;
  }
  return undefined;
}

function labelOf(o: RawObject): string | undefined {
  return str(o, 'label', 'text', 'name');
}

function decodeTap(o: RawObject): TapGesture {
  const gesture: TapGesture = { type: 'tap', point: pointField(o, 'point', 'at', 'target', 'coords') };
  const holdMs = num(o, 'holdMs', 'hold_ms', 'hold');
  if (holdMs !== undefined && holdMs >= 0) gesture.holdMs = holdMs;
  const label = labelOf(o);
  if (label) gesture.label = label;
  return gesture;
}

function decodeDrag(o: RawObject): ArcDragGesture {
  const gesture: ArcDragGesture = {
    type: 'arc_drag',
    from: pointField(o, 'from', 'start', 'source'),
    to: pointField(o, 'to', 'end', 'target', 'destination'),
  };
  const arcHeight = num(o, 'arcHeight', 'arc_height');
  if (arcHeight !== undefined) gesture.arcHeight = arcHeight;
  const durationMs = num(o, 'durationMs', 'duration_ms', 'duration');
  if (durationMs !== undefined && durationMs > 0) gesture.durationMs = durationMs;
  const label = labelOf(o);
  if (label) gesture.label = label;
  return gesture;
}

function decodeSelect(o: RawObject, bareMultiTap = false): MultiTapGesture {
  const rawCards = o.cardPoints ?? o.card_points ?? o.points;
  if (!Array.isArray(rawCards) || rawCards.length === 0) {
    throw new Error(bareMultiTap
      ? 'multi_tap requires a non-empty points array'
      : 'select_and_play requires a non-empty cardPoints array');
  }
  const cardPoints = rawCards.map((item, index) => {
    const point = parsePoint(item);
    if (!point) throw new Error(`points[${index}] is not a valid point`);
    return point;
  });
  // select_and_play appends the confirm/play tap after the selected cards. A bare `multitap`
  // without a confirm is already the full ordered sequence; when a confirm is supplied it appends.
  const confirm = ['confirmPoint', 'confirm_point', 'confirm']
    .map(key => parsePoint(o[key]))
    .find((candidate): candidate is PointNorm => Boolean(candidate));
  let points: PointNorm[];
  if (confirm) points = [...cardPoints, confirm];
  else if (bareMultiTap) points = cardPoints;
  else throw new Error('select_and_play requires a confirmPoint');
  const gesture: MultiTapGesture = { type: 'multi_tap', points };
  const tapDelayMs = num(o, 'tapDelayMs', 'tap_delay_ms', 'delayMs', 'delay');
  if (tapDelayMs !== undefined && tapDelayMs >= 0) gesture.tapDelayMs = tapDelayMs;
  const holdMs = num(o, 'holdMs', 'hold_ms', 'hold');
  if (holdMs !== undefined && holdMs >= 0) gesture.holdMs = holdMs;
  const label = labelOf(o);
  if (label) gesture.label = label;
  return gesture;
}

function decodeWait(o: RawObject): WaitStableGesture {
  const gesture: WaitStableGesture = { type: 'wait_stable' };
  const roi = rectField(o, 'roi', 'region', 'rect');
  if (roi) gesture.roi = roi;
  const timeoutMs = num(o, 'timeoutMs', 'timeout_ms', 'timeout');
  if (timeoutMs !== undefined && timeoutMs > 0) gesture.timeoutMs = timeoutMs;
  return gesture;
}

function hasAny(o: RawObject, ...keys: string[]): boolean {
  return keys.some(key => o[key] !== undefined);
}

function inferAction(o: RawObject): GestureOp {
  if (hasAny(o, 'cardPoints', 'card_points', 'points') && hasAny(o, 'confirmPoint', 'confirm_point', 'confirm')) {
    return decodeSelect(o);
  }
  if (hasAny(o, 'from', 'start', 'source') && hasAny(o, 'to', 'end', 'target', 'destination')) {
    return decodeDrag(o);
  }
  if (hasAny(o, 'roi', 'region', 'rect') || hasAny(o, 'timeoutMs', 'timeout_ms', 'timeout')) {
    return decodeWait(o);
  }
  return decodeTap(o);
}

/** Collapse camelCase / snake_case / kebab / spaces to one lowercased token. */
function actionType(o: RawObject): string | undefined {
  const raw = o.type ?? o.action ?? o.kind ?? o.op;
  if (typeof raw !== 'string') return undefined;
  return raw.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** Decode one semantic action; throws a plain Error with an INVALID_ARGUMENT-ready message. */
export function decodeAction(raw: unknown): GestureOp {
  if (!isObject(raw)) throw new Error('each action must be an object');
  const o = raw;
  const token = actionType(o);
  switch (token) {
    case 'tap':
    case 'click':
    case 'tappoint':
      return decodeTap(o);
    case 'drag':
    case 'dragcard':
    case 'swipe':
      return decodeDrag(o);
    case 'selectandplay':
    case 'selectplay':
    case 'select':
      return decodeSelect(o);
    case 'multitap':
      return decodeSelect(o, true);
    case 'waitstable':
    case 'wait':
    case 'stable':
      return decodeWait(o);
    case undefined:
      return inferAction(o);
    default:
      throw new Error(`unknown card action type '${String(o.type ?? o.action ?? o.kind ?? o.op)}'`);
  }
}

/** Validate the array bounds and lower every action to a generic gesture. */
export function decodeActions(raw: unknown): GestureOp[] {
  if (!Array.isArray(raw)) throw new Error('actions must be an array');
  if (raw.length === 0) throw new Error('actions must be a non-empty array');
  if (raw.length > MAX_ACTIONS) throw new Error(`actions must contain at most ${MAX_ACTIONS} items`);
  return raw.map(decodeAction);
}
