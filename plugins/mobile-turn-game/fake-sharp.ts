// Deterministic in-memory stand-in for the native `sharp` factory used by the render tests.
//
// It models only the dimension/transform orchestration the plugin relies on: metadata, extract,
// resize, composite and the final encode. Output buffers carry a tiny `RSF1` envelope with their
// width/height/format, so a pipeline that re-feeds a rendered buffer (`sharp(resized.data)`) keeps
// resolving dimensions without the real addon. Tests never import `sharp` directly.

import type { SharpFactory, SharpInfo, SharpInstance } from './load-sharp.js';
import { writeFile } from 'node:fs/promises';

const MAGIC = Buffer.from('RSF1', 'ascii');
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export interface FakeExtract {
  left: number;
  top: number;
  width: number;
  height: number;
}
export interface FakeResize {
  width: number;
  height: number;
  options?: Record<string, unknown>;
  /** The raw first argument, so object-form `fit` options stay observable. */
  request?: unknown;
}

export class FakeSharp implements SharpInstance {
  width: number;
  height: number;
  format: 'png' | 'jpeg' = 'png';
  quality?: number;
  rotateCount = 0;
  greyscaleCount = 0;
  extracts: FakeExtract[] = [];
  resizes: FakeResize[] = [];
  composites: Array<{ input: Buffer | Uint8Array | string; top?: number; left?: number }> = [];

  constructor(width: number, height: number, format: 'png' | 'jpeg' = 'png') {
    this.width = width;
    this.height = height;
    this.format = format;
  }

  rotate(): this {
    this.rotateCount += 1;
    return this;
  }

  metadata(): Promise<{ width: number; height: number; format: string }> {
    return Promise.resolve({ width: this.width, height: this.height, format: this.format });
  }

  extract(rect: FakeExtract): this {
    this.extracts.push({ ...rect });
    this.width = rect.width;
    this.height = rect.height;
    return this;
  }

  resize(width: number | { width?: number; height?: number; fit?: string; withoutEnlargement?: boolean }, height?: number, options?: Record<string, unknown>): this {
    let w: number;
    let h: number;
    if (typeof width === 'object' && width !== null) {
      const boxW = width.width;
      const boxH = width.height;
      if (width.fit === 'inside' && boxW && boxH) {
        const scale = Math.min(boxW / this.width, boxH / this.height);
        w = Math.max(1, Math.round(this.width * scale));
        h = Math.max(1, Math.round(this.height * scale));
      } else {
        w = boxW ?? this.width;
        h = boxH ?? this.height;
      }
    } else {
      w = width as number;
      h = height as number;
    }
    this.resizes.push({ width: w, height: h, options, request: width });
    this.width = w;
    this.height = h;
    return this;
  }

  composite(layers: Array<{ input: Buffer | Uint8Array | string; top?: number; left?: number }>): this {
    this.composites.push(...layers);
    return this;
  }

  jpeg(options?: Record<string, unknown>): this {
    this.format = 'jpeg';
    this.quality = typeof options?.quality === 'number' ? options.quality : undefined;
    return this;
  }

  png(): this {
    this.format = 'png';
    return this;
  }

  greyscale(): this {
    this.greyscaleCount += 1;
    return this;
  }

  stats(): Promise<{ channels: Array<{ mean: number }> }> {
    // Deterministic mid-gray; the real-sharp suite covers actual pixel values when sharp exists.
    return Promise.resolve({ channels: [{ mean: 128 }] });
  }

  async toFile(path: string): Promise<{ format: string; width: number; height: number }> {
    await writeFile(path, encodeFakeImage(this.width, this.height, this.format));
    return { format: this.format, width: this.width, height: this.height };
  }

  async toBuffer(options: { resolveWithObject: true }): Promise<{ data: Buffer; info: SharpInfo }>;
  async toBuffer(options?: { resolveWithObject?: false }): Promise<Buffer>;
  async toBuffer(options?: { resolveWithObject?: boolean }): Promise<Buffer | { data: Buffer; info: SharpInfo }> {
    // Each composite layer adds deterministic payload, mirroring the bytes a painted grid contributes.
    const data = encodeFakeImage(this.width, this.height, this.format, this.composites.length * 256);
    if (options?.resolveWithObject) {
      return { data, info: { width: this.width, height: this.height, format: this.format } };
    }
    return data;
  }
}

export interface FakeSharpFactory extends SharpFactory {
  (input?: unknown, options?: Record<string, unknown>): FakeSharp;
  calls: FakeSharp[];
}

/** Encode a dimension/format envelope the fake can decode again. */
export function encodeFakeImage(width: number, height: number, format: 'png' | 'jpeg' = 'png', extraBytes = 0): Buffer {
  const header = Buffer.alloc(13);
  MAGIC.copy(header, 0);
  header.writeUInt32BE(width, 4);
  header.writeUInt32BE(height, 8);
  header[12] = format === 'jpeg' ? 1 : 0;
  // A deterministic payload so buffers are non-empty and length tracks raster area plus applied layers.
  const payloadLength = Math.max(16, Math.min(width * height, 4096)) + extraBytes;
  return Buffer.concat([header, Buffer.alloc(payloadLength, 0x5a)]);
}

function decodeDimensions(input: unknown): { width: number; height: number; format: 'png' | 'jpeg' } {
  if (input && typeof input === 'object' && 'create' in input) {
    const create = (input as { create: { width?: number; height?: number } }).create;
    return { width: create.width ?? 1, height: create.height ?? 1, format: 'png' };
  }
  if (Buffer.isBuffer(input) || input instanceof Uint8Array) {
    const buffer = Buffer.from(input);
    if (buffer.length >= 13 && buffer.subarray(0, 4).equals(MAGIC)) {
      return {
        width: buffer.readUInt32BE(4),
        height: buffer.readUInt32BE(8),
        format: buffer[12] === 1 ? 'jpeg' : 'png',
      };
    }
    if (buffer.length >= 24 && buffer.subarray(0, 8).equals(PNG_SIGNATURE)) {
      return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20), format: 'png' };
    }
  }
  return { width: 100, height: 100, format: 'png' };
}

/** Build a factory that records every instance it creates. */
export function createFakeSharp(): { factory: FakeSharpFactory; calls: FakeSharp[] } {
  const calls: FakeSharp[] = [];
  const factory = ((input?: unknown) => {
    const dims = decodeDimensions(input);
    const instance = new FakeSharp(dims.width, dims.height, dims.format);
    calls.push(instance);
    return instance;
  }) as FakeSharpFactory;
  factory.calls = calls;
  return { factory, calls };
}
