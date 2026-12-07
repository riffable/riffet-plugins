import { readFile } from 'node:fs/promises';
import { Script } from 'node:vm';
import { describe, expect, it } from 'vitest';
import manifest from './riffet-plugin.json';
import pkg from './package.json';

const engines = [
  {
    id: 'riffet.diagrams/d2',
    languages: ['d2'],
    extensions: ['d2'],
    script: 'assets/d2.js',
    wasm: true,
  },
  {
    id: 'riffet.diagrams/plantuml',
    languages: ['plantuml', 'puml', 'uml', 'wsd'],
    extensions: ['plantuml', 'puml', 'wsd'],
    script: 'assets/plantuml.js',
    wasm: true,
  },
  {
    id: 'riffet.diagrams/dot',
    languages: ['dot', 'graphviz', 'gv'],
    extensions: ['dot', 'gv'],
    script: 'assets/dot.js',
    wasm: true,
  },
  {
    id: 'riffet.diagrams/vega',
    languages: ['vega', 'vega-lite', 'vegalite', 'vl'],
    extensions: ['vega', 'vl'],
    fileSuffixes: ['.vega.json', '.vl.json', '.vega-lite.json'],
    script: 'assets/vega.js',
  },
];

describe('riffet.diagrams', () => {
  it('registers all four engines as static diagram contributions', () => {
    expect(manifest).toMatchObject({
      id: 'riffet.diagrams',
      apiVersion: 1,
      version: pkg.version,
      defaultEnabled: true,
    });
    expect(manifest).not.toHaveProperty('entries');
    expect(manifest.contributes.diagrams.map(({ title, ...engine }) => engine)).toEqual(engines);
  });

  it.each(manifest.contributes.diagrams)('ships a valid browser script within 16 MiB for $id', async ({ script }) => {
    const asset = await readFile(new URL(script, import.meta.url));
    expect(asset.length).toBeGreaterThan(0);
    expect(asset.length).toBeLessThanOrEqual(16 * 1024 * 1024);
    expect(() => new Script(asset.toString('utf8'), { filename: script })).not.toThrow();
  });
});
