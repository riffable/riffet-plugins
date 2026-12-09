#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const TAG_PATTERN = /^([a-z0-9][a-z0-9-]*)\/v(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/;

function parseArgs(argv) {
  let tag;
  let out = join(root, 'build/release');
  let meta;
  let riffet = 'riffet';
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--tag') tag = argv[++i];
    else if (arg === '--out') out = resolve(argv[++i]);
    else if (arg === '--meta') meta = resolve(argv[++i]);
    else if (arg === '--riffet') riffet = argv[++i];
    else throw new Error(`Unknown argument: ${arg}`);
  }
  if (!tag) throw new Error('--tag <name>/v<version> is required');
  return { tag, out, meta, riffet };
}

function detectLicense(pluginDir, pkg) {
  if (typeof pkg?.license === 'string' && pkg.license.trim()) return pkg.license.trim();
  const licensePath = join(pluginDir, 'LICENSE');
  if (existsSync(licensePath)) {
    const text = readFileSync(licensePath, 'utf8');
    if (text.includes('Apache License') && text.includes('Version 2.0')) return 'Apache-2.0';
    if (text.includes('MIT License')) return 'MIT';
  }
  return 'Apache-2.0';
}

const opts = parseArgs(process.argv.slice(2));
const match = TAG_PATTERN.exec(opts.tag);
if (!match) throw new Error(`Invalid release tag "${opts.tag}": expected <plugin-dir>/v<x.y.z>`);

const [, name, version] = match;
const pluginDir = join(root, 'plugins', name);
const manifestPath = join(pluginDir, 'riffet-plugin.json');
if (!existsSync(manifestPath)) throw new Error(`Plugin directory not found: plugins/${name}`);

const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
if (manifest.version !== version) {
  throw new Error(`Tag version (${version}) does not match plugins/${name}/riffet-plugin.json (${manifest.version})`);
}
const pkgPath = join(pluginDir, 'package.json');
const pkg = existsSync(pkgPath) ? JSON.parse(readFileSync(pkgPath, 'utf8')) : undefined;
if (pkg?.version && pkg.version !== version) {
  throw new Error(`Tag version (${version}) does not match plugins/${name}/package.json (${pkg.version})`);
}

mkdirSync(opts.out, { recursive: true });
const archiveName = `${manifest.id}-${version}.tgz`;
const archivePath = join(opts.out, archiveName);

const packedOut = execFileSync(opts.riffet, ['plugin', 'pack', `plugins/${name}`, '--out', archivePath], {
  cwd: root,
  encoding: 'utf8',
  stdio: ['ignore', 'pipe', 'inherit'],
});
const lines = packedOut.trim().split('\n').map(line => line.trim()).filter(Boolean);
const integrity = lines.find(line => line.startsWith('sha256-'));
if (!integrity || !existsSync(archivePath)) {
  throw new Error(`riffet plugin pack failed to emit archive and integrity:\n${packedOut}`);
}

const bytes = readFileSync(archivePath);
const archiveSha256 = createHash('sha256').update(bytes).digest('hex');
writeFileSync(join(opts.out, 'SHA256SUMS'), `${archiveSha256}  ${archiveName}\n`);

const date = new Date().toISOString().slice(0, 10);
const info = {
  name,
  id: manifest.id,
  version,
  tag: opts.tag,
  archiveName,
  archivePath,
  archiveSha256,
  integrity,
  license: detectLicense(pluginDir, pkg),
  date,
  hasReadme: existsSync(join(pluginDir, 'README.md')),
};

if (opts.meta) {
  mkdirSync(resolve(opts.meta, '..'), { recursive: true });
  writeFileSync(opts.meta, `${JSON.stringify(info, null, 2)}\n`);
}
console.log(JSON.stringify(info, null, 2));
