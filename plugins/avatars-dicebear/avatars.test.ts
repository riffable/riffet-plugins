import { describe, expect, it } from 'vitest';
import { avatarsDicebear } from './index.js';

const ids = avatarsDicebear.manifest.contributes!.avatarStyles!.map(style => style.id);
const provided = (avatarsDicebear.activate as () => { avatarStyles: Record<string, { generate(request: unknown): string }> })().avatarStyles;
const request = { seed: 'abc', size: 128, ink: '#2b2a27', paper: '#efebe3' };

describe('riffet.avatars-dicebear', () => {
  it('provides every style it declares, and nothing else', () => {
    expect(Object.keys(provided).sort()).toEqual([...ids].sort());
  });

  it('draws the same SVG for the same request, whatever has been drawn in between', () => {
    const id = 'riffet.avatars-dicebear/notionists';
    const first = provided[id]!.generate(request);
    provided[id]!.generate({ ...request, seed: 'other' });
    expect(provided[id]!.generate(request)).toBe(first);
  });

  it('paints a DiceBear style on the paper background', () => {
    expect(provided['riffet.avatars-dicebear/lorelei']!.generate(request)).toContain('efebe3');
  });
});
