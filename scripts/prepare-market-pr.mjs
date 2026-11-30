#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

function parseArgs(argv) {
  let registry;
  let meta;
  let repo = 'riffable/riffet-plugins';
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--registry') registry = resolve(argv[++i]);
    else if (arg === '--meta') meta = resolve(argv[++i]);
    else if (arg === '--repo') repo = argv[++i];
    else throw new Error(`Unknown argument: ${arg}`);
  }
  if (!registry || !meta) throw new Error('--registry and --meta are required');
  return { registry, meta, repo };
}

function parseSemver(version) {
  const match = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?/.exec(version);
  if (!match) throw new Error(`Invalid semver: ${version}`);
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    pre: match[4] ? match[4].split('.') : [],
  };
}

/** Descending semver comparison (newest first). */
function compareVersionsDesc(a, b) {
  if (a === b) return 0;
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  for (const key of ['major', 'minor', 'patch']) {
    if (pa[key] !== pb[key]) return pb[key] - pa[key];
  }
  if (!pa.pre.length && pb.pre.length) return -1;
  if (pa.pre.length && !pb.pre.length) return 1;
  const len = Math.max(pa.pre.length, pb.pre.length);
  for (let i = 0; i < len; i++) {
    const sa = pa.pre[i];
    const sb = pb.pre[i];
    if (sa === undefined) return 1;
    if (sb === undefined) return -1;
    const na = /^\d+$/.test(sa) ? Number(sa) : undefined;
    const nb = /^\d+$/.test(sb) ? Number(sb) : undefined;
    if (na !== undefined && nb !== undefined && na !== nb) return nb - na;
    if (sa !== sb) return sb.localeCompare(sa);
  }
  return 0;
}

const opts = parseArgs(process.argv.slice(2));
const info = JSON.parse(readFileSync(opts.meta, 'utf8'));
mkdirSync(opts.registry, { recursive: true });

const recordPath = join(opts.registry, `${info.id}.json`);
const existing = existsSync(recordPath) ? JSON.parse(readFileSync(recordPath, 'utf8')) : undefined;

const encodedTag = encodeURIComponent(info.tag).replace(/%2F/gi, '/');
const releaseEntry = {
  version: info.version,
  date: info.date,
  archive: `https://github.com/${opts.repo}/releases/download/${encodedTag}/${info.archiveName}`,
  integrity: info.integrity,
};

let versions = [releaseEntry];
if (existing && !('path' in existing) && Array.isArray(existing.versions)) {
  const prev = existing.versions.find(item => item.version === info.version);
  if (prev) {
    if (prev.integrity !== info.integrity) {
      throw new Error(`${info.id} ${info.version} already exists in registry with integrity ${prev.integrity}, refusing to overwrite with ${info.integrity}; bump the version.`);
    }
    versions = existing.versions.map(item => (item.version === info.version ? { ...item, ...releaseEntry, date: item.date || releaseEntry.date } : item));
  } else {
    versions = [releaseEntry, ...existing.versions].sort((a, b) => compareVersionsDesc(a.version, b.version));
  }
}

const nextRecord = {
  id: info.id,
  source: `https://github.com/${opts.repo}/tree/main/plugins/${info.name}`,
  ...(info.hasReadme ? { readme: `https://raw.githubusercontent.com/${opts.repo}/${encodedTag}/plugins/${info.name}/README.md` } : {}),
  license: info.license,
  versions,
};

writeFileSync(recordPath, `${JSON.stringify(nextRecord, null, 2)}\n`);
console.log(`Updated ${recordPath}`);
