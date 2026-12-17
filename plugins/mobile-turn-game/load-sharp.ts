// Runtime loader for the native `sharp` image addon.
//
// `riffet plugin pack` bundles the server entry with esbuild (`packages: 'bundle'`). A static or
// string-literal `import('sharp')` is resolved at bundle time and fails here because sharp is a
// native addon that is deliberately not a dependency of the marketplace repository. The specifier is
// assembled from a variable so esbuild leaves the call alone; at runtime the plugin first tries a
// normal resolution and then a `createRequire` anchored at the host process entry. Inside the Riffet
// server (a trusted host plugin) that second lookup resolves the host's own copy of sharp.
//
// Tests inject a deterministic `SharpFactory` instead of loading the addon.

import { createRequire } from 'node:module';

/** The slice of the sharp chain this plugin drives. Methods stay chainable and loosely typed. */
export interface SharpInstance {
  rotate(): SharpInstance;
  metadata(): Promise<{ width?: number; height?: number; format?: string }>;
  extract(rect: { left: number; top: number; width: number; height: number }): SharpInstance;
  resize(
    width: number | { width?: number; height?: number; fit?: string; withoutEnlargement?: boolean },
    height?: number,
    options?: Record<string, unknown>,
  ): SharpInstance;
  composite(layers: Array<{ input: Buffer | Uint8Array | string; top?: number; left?: number }>): SharpInstance;
  jpeg(options?: Record<string, unknown>): SharpInstance;
  png(options?: Record<string, unknown>): SharpInstance;
  greyscale(): SharpInstance;
  stats(): Promise<{ channels: Array<{ mean: number }> }>;
  toFile(path: string): Promise<{ format?: string; width?: number; height?: number }>;
  toBuffer(options: { resolveWithObject: true }): Promise<{ data: Buffer; info: SharpInfo }>;
  toBuffer(options?: { resolveWithObject?: false }): Promise<Buffer>;
}

export interface SharpInfo {
  width: number;
  height: number;
  format?: string;
}

export type SharpFactory = (input?: unknown, options?: Record<string, unknown>) => SharpInstance;

let cachedFactory: SharpFactory | undefined;

/** Load sharp once. Throws when neither a direct nor a host-anchored resolution can find it. */
export async function loadSharp(): Promise<SharpFactory> {
  if (cachedFactory) return cachedFactory;
  // Non-literal specifier: esbuild cannot statically resolve or bundle this.
  const id = 'sharp';
  try {
    const module = await import(id);
    cachedFactory = (module as { default?: SharpFactory }).default ?? (module as unknown as SharpFactory);
    return cachedFactory;
  } catch {
    // Fall through to a require anchored at the running host (Riffet server) entry.
  }
  const requireFromHost = createRequire(process.argv[1] || import.meta.url);
  const module = requireFromHost(id) as { default?: SharpFactory } | SharpFactory;
  cachedFactory = typeof module === 'function'
    ? (module as SharpFactory)
    : (module as { default: SharpFactory }).default;
  return cachedFactory;
}
