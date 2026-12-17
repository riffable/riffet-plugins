import { describe, expect, it } from 'vitest';
import { decodeAction, decodeActions, parsePoint, parseRect } from './actions.js';

describe('parsePoint / parseRect flexibility', () => {
  it('accepts objects, arrays and left/top aliases', () => {
    expect(parsePoint({ x: 1, y: 2 })).toEqual({ x: 1, y: 2 });
    expect(parsePoint({ left: 3, top: 4 })).toEqual({ x: 3, y: 4 });
    expect(parsePoint([5, 6])).toEqual({ x: 5, y: 6 });
    expect(parsePoint([1])).toBeUndefined();
    expect(parsePoint({ x: 1000, y: 1 })).toBeUndefined();
    expect(parseRect([1, 2, 3, 4])).toEqual({ left: 1, top: 2, right: 3, bottom: 4 });
    expect(parseRect({ x: 1, y: 2, width: 10, height: 20 })).toEqual({ left: 1, top: 2, right: 11, bottom: 22 });
    expect(parseRect({ left: 0, top: 0, right: 1, bottom: 1 })).toEqual({ left: 0, top: 0, right: 1, bottom: 1 });
    expect(parseRect({ left: 9, top: 0, right: 1, bottom: 1 })).toBeUndefined();
  });
});

describe('decodeAction type aliases', () => {
  it.each([
    ['tap', { type: 'tap', point: { x: 1, y: 2 } }, { type: 'tap', point: { x: 1, y: 2 } }],
    ['click alias', { type: 'click', point: [1, 2] }, { type: 'tap', point: { x: 1, y: 2 } }],
    ['tapPoint alias', { type: 'TAP_POINT', at: { x: 3, y: 4 } }, { type: 'tap', point: { x: 3, y: 4 } }],
    ['drag_card', { type: 'drag_card', from: { x: 1, y: 1 }, to: { x: 2, y: 2 } }, { type: 'arc_drag', from: { x: 1, y: 1 }, to: { x: 2, y: 2 } }],
    ['dragCard camel', { type: 'dragCard', start: [1, 1], end: [2, 2] }, { type: 'arc_drag', from: { x: 1, y: 1 }, to: { x: 2, y: 2 } }],
    ['swipe alias', { type: 'swipe', source: { x: 0, y: 0 }, destination: { x: 9, y: 9 } }, { type: 'arc_drag', from: { x: 0, y: 0 }, to: { x: 9, y: 9 } }],
    ['select_and_play', { type: 'select_and_play', cardPoints: [{ x: 1, y: 1 }], confirmPoint: { x: 9, y: 9 } },
      { type: 'multi_tap', points: [{ x: 1, y: 1 }, { x: 9, y: 9 }] }],
    ['multitap alias', { type: 'multiTap', points: [{ x: 1, y: 1 }, { x: 2, y: 2 }] },
      { type: 'multi_tap', points: [{ x: 1, y: 1 }, { x: 2, y: 2 }] }],
    ['wait_stable', { type: 'wait_stable' }, { type: 'wait_stable' }],
    ['wait alias', { type: 'wait', timeout: 100 }, { type: 'wait_stable', timeoutMs: 100 }],
  ])('lowers %s', (_label, input, expected) => {
    expect(decodeAction(input)).toMatchObject(expected);
  });

  it('passes through optional numeric/label fields with snake/camel aliases', () => {
    const tap = decodeAction({ type: 'tap', point: { x: 1, y: 2 }, hold_ms: 30, label: 'end' });
    expect(tap).toEqual({ type: 'tap', point: { x: 1, y: 2 }, holdMs: 30, label: 'end' });
    const drag = decodeAction({ type: 'drag', from: { x: 1, y: 1 }, to: { x: 2, y: 2 }, arcHeight: -70, duration_ms: 300, text: 'd' });
    expect(drag).toMatchObject({ arcHeight: -70, durationMs: 300, label: 'd' });
  });

  it('infers the action when type is omitted', () => {
    expect(decodeAction({ point: { x: 1, y: 2 } }).type).toBe('tap');
    expect(decodeAction({ from: { x: 1, y: 1 }, to: { x: 2, y: 2 } }).type).toBe('arc_drag');
    expect(decodeAction({ cardPoints: [{ x: 1, y: 1 }], confirm: { x: 2, y: 2 } }).type).toBe('multi_tap');
    expect(decodeAction({ roi: [0, 0, 1, 1] }).type).toBe('wait_stable');
  });

  it('throws on unknown types and missing geometry', () => {
    expect(() => decodeAction({ type: 'explode' })).toThrow(/unknown card action type/);
    expect(() => decodeAction({ type: 'tap' })).toThrow(/point/);
    expect(() => decodeAction({ type: 'drag_card', from: { x: 1, y: 1 } })).toThrow(/to/);
    expect(() => decodeAction({ type: 'select_and_play', cardPoints: [], confirmPoint: { x: 1, y: 1 } })).toThrow(/cardPoints/);
    expect(() => decodeAction(null)).toThrow(/object/);
  });

  it('enforces the 1..64 array bounds', () => {
    expect(() => decodeActions('nope')).toThrow(/array/);
    expect(() => decodeActions([])).toThrow(/non-empty/);
    expect(() => decodeActions(Array.from({ length: 65 }, () => ({ type: 'wait' })))).toThrow(/at most 64/);
    expect(decodeActions([{ type: 'wait' }])).toHaveLength(1);
  });
});
