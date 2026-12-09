import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('..', import.meta.url));
const engines = ['d2', 'plantuml', 'dot', 'vega'];

await Promise.all(engines.map(engine => build({
  absWorkingDir: root,
  entryPoints: [`src/diagram-${engine}.ts`],
  outfile: `assets/${engine}.js`,
  bundle: true,
  platform: 'browser',
  format: 'iife',
  target: 'es2022',
  // esbuild's syntax minifier can break TeaVM's labels around try/catch.
  minify: engine !== 'plantuml',
  minifyWhitespace: true,
  legalComments: 'inline',
})));
