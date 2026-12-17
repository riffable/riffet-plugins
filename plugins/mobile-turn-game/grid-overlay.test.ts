import { describe, expect, it } from 'vitest';
import { buildGridSvg, normToPixel, overlayGridBuffer } from './grid-overlay.js';
import { loadSharp } from './load-sharp.js';
import { createFakeSharp, encodeFakeImage } from './fake-sharp.js';

const realSharp = await loadSharp().catch(() => undefined);

describe('normToPixel', () => {
  it('maps 0..999 onto the actuator pixel span (dimension - 1)', () => {
    expect(normToPixel(0, 1000)).toBe(0);
    expect(normToPixel(999, 1000)).toBe(999);
    expect(normToPixel(500, 1001)).toBeCloseTo(500.5, 2);
  });
});

describe('buildGridSvg', () => {
  it('draws one labeled line per 100 units with labels 0..900 on both axes', () => {
    const svg = buildGridSvg(1024, 768);
    for (const label of ['0', '100', '200', '300', '400', '500', '600', '700', '800', '900']) {
      expect(svg).toContain(`>${label}</text>`);
    }
    // 10 vertical + 10 horizontal interior lines, plus the frame rect.
    expect(svg.match(/<line /g)).toHaveLength(20);
    expect(svg).toContain('<rect');
    // The frame spans the full raster; the 999 normalized edge maps to the last pixel.
    expect(svg).toContain('width="1024" height="768"');
    expect(normToPixel(999, 1024)).toBe(1023);
  });

  it('places the 900 line at the normalized mapping and never labels 999/1000', () => {
    const svg = buildGridSvg(1000, 1000);
    expect(svg).toContain(`x1="${normToPixel(900, 1000).toFixed(2)}"`);
    expect(svg).not.toContain('>999</text>');
    expect(svg).not.toContain('>1000</text>');
  });

  it('can omit labels and honor a custom step', () => {
    const plain = buildGridSvg(800, 600, { labels: false, step: 250 });
    expect(plain).not.toContain('<text');
    // 0,250,500,750 -> 4 lines per axis.
    expect(plain.match(/<line /g)).toHaveLength(8);
  });

  it('escapes nothing user-controlled but rejects bad geometry/step', () => {
    expect(() => buildGridSvg(0, 100)).toThrow();
    expect(() => buildGridSvg(100, -1)).toThrow();
    expect(() => buildGridSvg(100, 100, { step: 0 })).toThrow();
  });
});

describe('overlayGridBuffer (fake sharp)', () => {
  it('composites the grid SVG onto the image and keeps dimensions', async () => {
    const { factory, calls } = createFakeSharp();
    const base = encodeFakeImage(640, 480);
    const out = await overlayGridBuffer(base, {}, factory);
    expect(out.width).toBe(640);
    expect(out.height).toBe(480);
    // The final encode is a JPEG envelope and the buffer is non-empty.
    expect(out.data.subarray(0, 4).toString('ascii')).toBe('RSF1');
    expect(out.data[12]).toBe(1);
    expect(out.data.length).toBeGreaterThan(100);
    const last = calls[calls.length - 1]!;
    expect(last.format).toBe('jpeg');
    expect(last.quality).toBe(90);
    expect(last.composites).toHaveLength(1);
    const svg = Buffer.isBuffer(last.composites[0]!.input)
      ? last.composites[0]!.input.toString('utf8')
      : String(last.composites[0]!.input);
    expect(svg).toContain('<svg');
    expect(svg).toContain('>100</text>');
  });

  it('downscales oversized captures to maxEdge before drawing', async () => {
    const { factory, calls } = createFakeSharp();
    const base = encodeFakeImage(2000, 1000);
    const out = await overlayGridBuffer(base, { maxEdge: 1000 }, factory);
    // fit:'inside' preserves the 2:1 aspect ratio inside the 1000 box.
    expect(Math.max(out.width, out.height)).toBe(1000);
    expect(out.width).toBe(1000);
    expect(out.height).toBe(500);
    const resize = calls[0]!.resizes[0]!;
    expect(resize.width).toBe(1000);
    expect(resize.height).toBe(500);
    expect(resize.request).toMatchObject({ width: 1000, height: 1000, fit: 'inside' });
  });

  it('honors a custom quality and disables labels through the SVG options', async () => {
    const { factory, calls } = createFakeSharp();
    await overlayGridBuffer(encodeFakeImage(320, 200), { quality: 72, labels: false }, factory);
    expect(calls[calls.length - 1]!.quality).toBe(72);
    const svg = calls[calls.length - 1]!.composites[0]!.input as Buffer;
    expect(svg.toString('utf8')).not.toContain('<text');
  });
});

describe.skipIf(!realSharp)('overlayGridBuffer (real sharp when available)', () => {
  it('composites a readable grid onto a real image and keeps dimensions', async () => {
    const sharp = realSharp!;
    const base = await sharp({ create: { width: 640, height: 480, channels: 3, background: { r: 40, g: 80, b: 120 } } }).png().toBuffer();
    const out = await overlayGridBuffer(base);
    expect(out.width).toBe(640);
    expect(out.height).toBe(480);
    const meta = await sharp(out.data).metadata();
    expect(meta.format).toBe('jpeg');
    expect(meta.width).toBe(640);
    expect(out.data.length).toBeGreaterThan(100);
  });

  it('downscales oversized captures to maxEdge before drawing', async () => {
    const sharp = realSharp!;
    const base = await sharp({ create: { width: 2000, height: 1000, channels: 3, background: '#222' } }).png().toBuffer();
    const out = await overlayGridBuffer(base, { maxEdge: 1000 });
    expect(Math.max(out.width, out.height)).toBe(1000);
  });
});
