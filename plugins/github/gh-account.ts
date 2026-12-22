import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, extname, join } from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface RealViewer {
  login: string;
  name: string;
  bio: string;
  location: string;
  avatarUrl: string;
  followers: number;
  following: number;
  reposCount: number;
  starsCount: number;
  openPrs: number;
  yearCommits: number;
  yearContributions: number;
  heatmapLevels: number[];
  heatmapTotal: number;
  heatmapCounts: number[];
  heatmapDates: string[];
}

export interface RealRepo {
  id: string;
  owner: string;
  name: string;
  desc: string;
  lang: string;
  stars: number;
  forks: number;
  issues: number;
  license: string;
  pushedAt: string;
  pushedDays: number;
  starredAt: string | null;
  visibility: 'public' | 'private';
  branch: string;
  archived: boolean;
  avatarUrl: string;
  topics: string[];
  homepage?: string;
  url: string;
  mine: boolean;
  scope: 'owned' | 'org' | null;
  starred: boolean;
}

export interface RealNotification {
  id: string;
  kind: 'review' | 'ci' | 'issue' | 'release';
  repoId: string;
  avatarUrl?: string;
  title: string;
  reason: string;
  sub: string;
  subjectType: string;
  subjectNumber?: number;
  read: boolean;
  url: string;
  updatedAt: string;
}

export interface RealReleaseSummary {
  repoId: string;
  owner: string;
  name: string;
  avatarUrl: string;
  version: string;
  publishedAt: string;
  daysAgo: number;
  summary: string;
  url: string;
}

export interface AccountOverviewPayload {
  available: boolean;
  ghPath?: string;
  reason?: string;
  loginHint?: string;
  viewer?: RealViewer;
  starred: RealRepo[];
  repos: RealRepo[];
  notifications: RealNotification[];
  notificationsNote?: string;
  releases: RealReleaseSummary[];
  fetchedAt: string;
  fromCache: boolean;
}

export interface RepoDetailMeta {
  id: string;
  owner: string;
  name: string;
  desc: string;
  lang: string;
  stars: number;
  forks: number;
  issues: number;
  license: string;
  pushedAt: string;
  pushedDays: number;
  visibility: 'public' | 'private';
  branch: string;
  archived: boolean;
  avatarUrl: string;
  topics: string[];
  homepage?: string;
  url: string;
}

export interface RepoDetailPayload {
  id: string;
  repo?: RepoDetailMeta;
  readmeHtml: string;
  readmePath: string;
  languages: Array<{ name: string; pct: number }>;
  files: Array<{ path: string; name: string; kind: 'dir' | 'file'; size?: string; bytes?: number }>;
  issues: Array<{
    number: number;
    title: string;
    state: 'open' | 'closed';
    author: string;
    labels: string[];
    comments: number;
    daysAgo: number;
    bodySnippet: string;
    url: string;
  }>;
  prs: Array<{
    number: number;
    title: string;
    author: string;
    branch: string;
    daysAgo: number;
    url: string;
    draft: boolean;
  }>;
  releases: Array<{
    version: string;
    name: string;
    daysAgo: number;
    publishedAt: string;
    prerelease: boolean;
    summary: string;
    bodyHtml: string;
    url: string;
  }>;
  contributors: Array<{
    login: string;
    avatarUrl: string;
    contributions: number;
  }>;
  fetchedAt: string;
}

export interface RepoFilePayload {
  repoId: string;
  path: string;
  kind: 'dir' | 'file';
  entries?: Array<{ path: string; name: string; kind: 'dir' | 'file'; size?: string; bytes?: number }>;
  content?: string;
  html?: string;
  size?: string;
  truncated?: boolean;
  binary?: boolean;
  url: string;
}

export interface OwnerDetailPayload {
  login: string;
  name: string;
  kind: 'user' | 'org';
  bio: string;
  location: string;
  company: string;
  blog: string;
  avatarUrl: string;
  followers: number;
  following: number;
  publicRepos: number;
  htmlUrl: string;
  repos: RealRepo[];
}

const CACHE_TTL_MS = 10 * 60 * 1000;
const DETAIL_CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_BUFFER = 16 * 1024 * 1024;
const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
const SAFE_SEGMENT = /^[A-Za-z0-9_.-]+$/;

const ALLOWED_IMAGE_HOSTS = new Set([
  'raw.githubusercontent.com',
  'avatars.githubusercontent.com',
  'camo.githubusercontent.com',
  'user-images.githubusercontent.com',
  'private-user-images.githubusercontent.com',
  'objects.githubusercontent.com',
  'github.com',
  'img.shields.io',
  'shields.io',
  'badge.fury.io',
  'badgen.net',
  'flat.badgen.net',
  'codecov.io',
  'coveralls.io',
  'api.star-history.com',
  'repobeats.axiom.co',
]);

const EXT_MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
};

function daysSince(iso: string | undefined | null): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return 0;
  return Math.max(0, Math.floor((Date.now() - ms) / 86_400_000));
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
}

function assertSafeRepo(repoId: string): { owner: string; name: string } {
  const parts = repoId.split('/');
  if (parts.length !== 2 || !SAFE_SEGMENT.test(parts[0]!) || !SAFE_SEGMENT.test(parts[1]!)) {
    throw new Error(`Invalid repository id: ${repoId}`);
  }
  return { owner: parts[0]!, name: parts[1]! };
}

function sanitizeRepoPath(rawPath: string): string {
  const cleaned = rawPath.replace(/^\/+/, '').replace(/\/+$/, '');
  if (!cleaned) return '';
  const segments = cleaned.split('/');
  for (const seg of segments) {
    if (!seg || seg === '.' || seg === '..' || seg.includes('\\')) {
      throw new Error(`Invalid repository path: ${rawPath}`);
    }
  }
  return segments.join('/');
}

function relativeTimeLabel(iso: string | undefined): string {
  if (!iso) return '';
  const diffMin = Math.max(1, Math.floor((Date.now() - Date.parse(iso)) / 60_000));
  if (diffMin < 60) return `${diffMin} 分钟前`;
  const diffH = Math.floor(diffMin / 60);
  if (diffH < 24) return `${diffH} 小时前`;
  return `${Math.floor(diffH / 24)} 天前`;
}

/** Trim cleanly at a word or punctuation boundary so summaries never cut mid-word. */
export function stripMarkdownSnippet(raw: string | undefined | null, maxLen = 220): string {
  if (!raw) return '';
  const clean = raw
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]+\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[#>*_`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (clean.length <= maxLen) return clean;
  const slice = clean.slice(0, maxLen);
  const lastBreak = Math.max(slice.lastIndexOf(' '), slice.lastIndexOf('，'), slice.lastIndexOf('。'), slice.lastIndexOf(';'));
  const cut = lastBreak > Math.floor(maxLen * 0.6) ? slice.slice(0, lastBreak) : slice;
  return `${cut.replace(/[\s,.;:，。；：-]+$/, '')}…`;
}

/** Convert GitHub notification subject API URL to human-facing github.com URL + number. */
export function deriveNotificationWebUrl(
  repoFullName: string,
  subjectUrl: string | undefined,
  subjectType: string,
): { url: string; number?: number } {
  const base = `https://github.com/${repoFullName}`;
  if (subjectUrl) {
    const prMatch = /\/pulls\/(\d+)$/.exec(subjectUrl);
    if (prMatch) return { url: `${base}/pull/${prMatch[1]}`, number: Number(prMatch[1]) };
    const issueMatch = /\/issues\/(\d+)$/.exec(subjectUrl);
    if (issueMatch) return { url: `${base}/issues/${issueMatch[1]}`, number: Number(issueMatch[1]) };
    const commitMatch = /\/commits\/([0-9a-f]{7,40})$/i.exec(subjectUrl);
    if (commitMatch) return { url: `${base}/commit/${commitMatch[1]}` };
    if (/\/releases\/\d+$/.test(subjectUrl)) return { url: `${base}/releases` };
    const discMatch = /\/discussions\/(\d+)$/.exec(subjectUrl);
    if (discMatch) return { url: `${base}/discussions/${discMatch[1]}`, number: Number(discMatch[1]) };
  }
  const lower = subjectType.toLowerCase();
  if (lower === 'release') return { url: `${base}/releases` };
  if (lower === 'checksuite') return { url: `${base}/actions` };
  if (lower === 'pullrequest') return { url: `${base}/pulls` };
  if (lower === 'issue') return { url: `${base}/issues` };
  return { url: base };
}

function isProbablyBinary(buf: Buffer): boolean {
  const len = Math.min(buf.length, 4096);
  for (let i = 0; i < len; i++) {
    if (buf[i] === 0) return true;
  }
  return false;
}

let cachedGhPath: string | null | undefined;

export async function resolveRealGh(): Promise<string | null> {
  if (cachedGhPath !== undefined) return cachedGhPath;
  const candidates: string[] = [];
  if (process.env.GITHUB_CLI_PATH) candidates.push(process.env.GITHUB_CLI_PATH);
  candidates.push('/usr/bin/gh', '/bin/gh', '/opt/homebrew/bin/gh', '/usr/local/bin/gh', join(homedir(), '.local/bin/gh'));
  try {
    const { stdout } = await execFileAsync('which', ['-a', 'gh'], { timeout: 3_000 });
    for (const line of stdout.split(/\r?\n/)) {
      const p = line.trim();
      if (p && !candidates.includes(p)) candidates.push(p);
    }
  } catch {
    // ignore
  }
  const seen = new Set<string>();
  for (const bin of candidates) {
    if (!bin || seen.has(bin) || !existsSync(bin)) continue;
    seen.add(bin);
    try {
      const { stdout, stderr } = await execFileAsync(bin, ['--version'], { timeout: 4_000 });
      const text = `${stdout}\n${stderr}`;
      if (/^gh version \d+\.\d+/im.test(text)) {
        cachedGhPath = bin;
        return bin;
      }
    } catch {
      // try next candidate
    }
  }
  cachedGhPath = null;
  return null;
}

async function ghApi<T>(ghBin: string, args: string[], timeoutMs = 20_000, signal?: AbortSignal): Promise<T> {
  const { stdout } = await execFileAsync(ghBin, ['api', ...args], {
    timeout: timeoutMs,
    maxBuffer: MAX_BUFFER,
    env: { ...process.env, GH_PROMPT_DISABLED: '1', NO_COLOR: '1' },
    ...(signal ? { signal } : {}),
  });
  return JSON.parse(stdout) as T;
}

async function ghApiText(ghBin: string, args: string[], timeoutMs = 20_000, signal?: AbortSignal): Promise<string> {
  const { stdout } = await execFileAsync(ghBin, ['api', ...args], {
    timeout: timeoutMs,
    maxBuffer: MAX_BUFFER,
    env: { ...process.env, GH_PROMPT_DISABLED: '1', NO_COLOR: '1' },
    ...(signal ? { signal } : {}),
  });
  return stdout;
}

async function ghApiBuffer(ghBin: string, args: string[], timeoutMs = 20_000, signal?: AbortSignal): Promise<Buffer> {
  const { stdout } = await execFileAsync(ghBin, ['api', ...args], {
    timeout: timeoutMs,
    maxBuffer: MAX_BUFFER,
    encoding: 'buffer',
    env: { ...process.env, GH_PROMPT_DISABLED: '1', NO_COLOR: '1' },
    ...(signal ? { signal } : {}),
  });
  return stdout;
}

type GhRepoRaw = {
  full_name: string;
  name: string;
  owner: { login: string; avatar_url?: string };
  description?: string | null;
  language?: string | null;
  stargazers_count?: number;
  forks_count?: number;
  open_issues_count?: number;
  license?: { spdx_id?: string } | null;
  pushed_at?: string;
  private?: boolean;
  default_branch?: string;
  archived?: boolean;
  topics?: string[];
  homepage?: string | null;
  html_url?: string;
};

export class GitHubAccountService {
  private readonly cachePath: string;
  private cached: { atMs: number; payload: AccountOverviewPayload } | undefined;
  private inflight: Promise<AccountOverviewPayload> | undefined;
  private detailCache = new Map<string, { atMs: number; payload: RepoDetailPayload }>();
  private ownerCache = new Map<string, { atMs: number; payload: OwnerDetailPayload }>();
  private imageCache = new Map<string, string>();

  constructor(stateDir: string) {
    this.cachePath = join(stateDir, 'account-cache.json');
    this.loadCache();
  }

  private loadCache(): void {
    if (!existsSync(this.cachePath)) return;
    try {
      const parsed = JSON.parse(readFileSync(this.cachePath, 'utf8')) as { atMs: number; payload: AccountOverviewPayload };
      if (parsed?.payload?.viewer?.login) this.cached = parsed;
    } catch {
      this.cached = undefined;
    }
  }

  private saveCache(): void {
    if (!this.cached) return;
    try {
      mkdirSync(dirname(this.cachePath), { recursive: true, mode: 0o700 });
      const tmp = `${this.cachePath}.tmp`;
      writeFileSync(tmp, JSON.stringify(this.cached), { mode: 0o600 });
      renameSync(tmp, this.cachePath);
    } catch {
      // ignore cache write failure
    }
  }

  summary(): { login?: string; starsCount?: number; reposCount?: number; fetchedAt?: string } {
    const v = this.cached?.payload.viewer;
    if (!v) return {};
    return {
      login: v.login,
      starsCount: v.starsCount,
      reposCount: v.reposCount,
      fetchedAt: this.cached!.payload.fetchedAt,
    };
  }

  async getOverview(force = false, signal?: AbortSignal): Promise<AccountOverviewPayload> {
    if (!force && this.cached && Date.now() - this.cached.atMs < CACHE_TTL_MS) {
      return { ...this.cached.payload, fromCache: true };
    }
    if (this.inflight) return this.inflight;
    const task = this.refresh(signal).finally(() => {
      this.inflight = undefined;
    });
    this.inflight = task;
    return task;
  }

  async setStar(repoId: string, starred: boolean, signal?: AbortSignal): Promise<{ ok: true; repoId: string; starred: boolean }> {
    const gh = await resolveRealGh();
    if (!gh) throw new Error('未找到可用的 GitHub CLI (gh)');
    const { owner, name } = assertSafeRepo(repoId);
    await execFileAsync(gh, ['api', '-X', starred ? 'PUT' : 'DELETE', `user/starred/${owner}/${name}`], {
      timeout: 15_000,
      env: { ...process.env, GH_PROMPT_DISABLED: '1', NO_COLOR: '1' },
      ...(signal ? { signal } : {}),
    });
    if (this.cached?.payload) {
      const lower = repoId.toLowerCase();
      for (const r of [...this.cached.payload.starred, ...this.cached.payload.repos]) {
        if (r.id.toLowerCase() === lower) {
          if (r.starred !== starred) r.stars = Math.max(0, r.stars + (starred ? 1 : -1));
          r.starred = starred;
        }
      }
      if (!starred) {
        this.cached.payload.starred = this.cached.payload.starred.filter((r) => r.id.toLowerCase() !== lower);
      }
      if (this.cached.payload.viewer) {
        this.cached.payload.viewer.starsCount = Math.max(0, this.cached.payload.viewer.starsCount + (starred ? 1 : -1));
      }
      this.saveCache();
    }
    return { ok: true, repoId, starred };
  }

  async markNotificationRead(opts: { threadId?: string; all?: boolean }, signal?: AbortSignal): Promise<{ ok: true }> {
    const gh = await resolveRealGh();
    if (!gh) throw new Error('未找到可用的 GitHub CLI (gh)');
    if (opts.all) {
      await execFileAsync(gh, ['api', '-X', 'PUT', 'notifications', '-f', `last_read_at=${new Date().toISOString()}`], {
        timeout: 15_000,
        env: { ...process.env, GH_PROMPT_DISABLED: '1', NO_COLOR: '1' },
        ...(signal ? { signal } : {}),
      });
      if (this.cached?.payload) {
        for (const n of this.cached.payload.notifications) n.read = true;
        this.saveCache();
      }
      return { ok: true };
    }
    const threadId = opts.threadId?.trim();
    if (!threadId || !/^\d+$/.test(threadId)) throw new Error('Invalid notification thread id');
    await execFileAsync(gh, ['api', '-X', 'PATCH', `notifications/threads/${threadId}`], {
      timeout: 15_000,
      env: { ...process.env, GH_PROMPT_DISABLED: '1', NO_COLOR: '1' },
      ...(signal ? { signal } : {}),
    });
    if (this.cached?.payload) {
      const target = this.cached.payload.notifications.find((n) => n.id === threadId);
      if (target) target.read = true;
      this.saveCache();
    }
    return { ok: true };
  }

  async getRepoDetail(repoId: string, force = false, signal?: AbortSignal): Promise<RepoDetailPayload> {
    const { owner, name } = assertSafeRepo(repoId);
    const cacheKey = `${owner}/${name}`.toLowerCase();
    const hit = this.detailCache.get(cacheKey);
    if (!force && hit && Date.now() - hit.atMs < DETAIL_CACHE_TTL_MS) {
      return hit.payload;
    }

    const gh = await resolveRealGh();
    if (!gh) throw new Error('未找到可用的 GitHub CLI (gh)');

    const [repoRes, readmeHtmlRes, langRes, contentsRes, issuesRes, prsRes, relRes, contribRes] = await Promise.allSettled([
      ghApi<GhRepoRaw>(gh, [`repos/${owner}/${name}`], 15_000, signal),
      ghApiText(gh, [`repos/${owner}/${name}/readme`, '-H', 'Accept: application/vnd.github.html+json'], 18_000, signal),
      ghApi<Record<string, number>>(gh, [`repos/${owner}/${name}/languages`], 12_000, signal),
      ghApi<Array<{ path: string; name: string; type: string; size?: number }>>(gh, [`repos/${owner}/${name}/contents`], 12_000, signal),
      ghApi<Array<{
        number: number;
        title: string;
        state: string;
        body?: string | null;
        user?: { login?: string };
        labels?: Array<{ name?: string }>;
        comments?: number;
        updated_at?: string;
        html_url?: string;
        pull_request?: unknown;
      }>>(gh, [`repos/${owner}/${name}/issues?state=all&per_page=30`], 15_000, signal),
      ghApi<Array<{
        number: number;
        title: string;
        user?: { login?: string };
        head?: { ref?: string };
        updated_at?: string;
        html_url?: string;
        draft?: boolean;
      }>>(gh, [`repos/${owner}/${name}/pulls?state=open&per_page=20`], 15_000, signal),
      ghApi<Array<{
        tag_name?: string;
        name?: string;
        published_at?: string;
        prerelease?: boolean;
        body?: string;
        body_html?: string;
        html_url?: string;
      }>>(gh, [`repos/${owner}/${name}/releases?per_page=12`, '-H', 'Accept: application/vnd.github.html+json'], 15_000, signal),
      ghApi<Array<{ login?: string; avatar_url?: string; contributions?: number }>>(gh, [`repos/${owner}/${name}/contributors?per_page=8`], 12_000, signal),
    ]);

    let repo: RepoDetailMeta | undefined;
    if (repoRes.status === 'fulfilled' && repoRes.value?.full_name) {
      const r = repoRes.value;
      repo = {
        id: r.full_name,
        owner: r.owner.login,
        name: r.name,
        desc: r.description ?? '',
        lang: r.language ?? '',
        stars: r.stargazers_count ?? 0,
        forks: r.forks_count ?? 0,
        issues: r.open_issues_count ?? 0,
        license: r.license?.spdx_id && r.license.spdx_id !== 'NOASSERTION' ? r.license.spdx_id : '—',
        pushedAt: r.pushed_at ?? '',
        pushedDays: daysSince(r.pushed_at),
        visibility: r.private ? 'private' : 'public',
        branch: r.default_branch ?? 'main',
        archived: Boolean(r.archived),
        avatarUrl: r.owner.avatar_url ?? '',
        topics: (r.topics ?? []).slice(0, 8),
        ...(r.homepage ? { homepage: r.homepage } : {}),
        url: r.html_url ?? `https://github.com/${r.full_name}`,
      };
    }

    let readmeHtml = '';
    let readmePath = 'README.md';
    if (readmeHtmlRes.status === 'fulfilled' && readmeHtmlRes.value) {
      readmeHtml = readmeHtmlRes.value.slice(0, 320_000);
      const pathMatch = /data-path="([^"]+)"/.exec(readmeHtml);
      if (pathMatch?.[1]) readmePath = pathMatch[1];
    }

    let languages: Array<{ name: string; pct: number }> = [];
    if (langRes.status === 'fulfilled' && langRes.value) {
      const entries = Object.entries(langRes.value);
      const total = entries.reduce((sum, [, bytes]) => sum + bytes, 0);
      if (total > 0) {
        languages = entries
          .sort((a, b) => b[1] - a[1])
          .slice(0, 6)
          .map(([lang, bytes]) => ({ name: lang, pct: Math.max(1, Math.round((bytes / total) * 100)) }));
      }
    }

    const files = contentsRes.status === 'fulfilled' && Array.isArray(contentsRes.value)
      ? contentsRes.value
          .sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'dir' ? -1 : 1))
          .slice(0, 80)
          .map((f) => ({
            path: f.path,
            name: f.type === 'dir' ? `${f.name}/` : f.name,
            kind: f.type === 'dir' ? 'dir' as const : 'file' as const,
            ...(f.type === 'file' && typeof f.size === 'number'
              ? { size: formatBytes(f.size), bytes: f.size }
              : {}),
          }))
      : [];

    const issues = issuesRes.status === 'fulfilled' && Array.isArray(issuesRes.value)
      ? issuesRes.value
          .filter((i) => !i.pull_request)
          .map((i) => ({
            number: i.number,
            title: i.title,
            state: i.state === 'closed' ? 'closed' as const : 'open' as const,
            author: i.user?.login ?? 'unknown',
            labels: (i.labels ?? []).map((l) => l.name ?? '').filter(Boolean).slice(0, 4),
            comments: i.comments ?? 0,
            daysAgo: daysSince(i.updated_at),
            bodySnippet: stripMarkdownSnippet(i.body, 180),
            url: i.html_url ?? `https://github.com/${owner}/${name}/issues/${i.number}`,
          }))
      : [];

    const prs = prsRes.status === 'fulfilled' && Array.isArray(prsRes.value)
      ? prsRes.value.map((p) => ({
          number: p.number,
          title: p.title,
          author: p.user?.login ?? 'unknown',
          branch: p.head?.ref ?? 'branch',
          daysAgo: daysSince(p.updated_at),
          url: p.html_url ?? `https://github.com/${owner}/${name}/pull/${p.number}`,
          draft: Boolean(p.draft),
        }))
      : [];

    const releases = relRes.status === 'fulfilled' && Array.isArray(relRes.value)
      ? relRes.value.map((rel) => ({
          version: rel.tag_name || rel.name || 'release',
          name: rel.name || rel.tag_name || 'release',
          daysAgo: daysSince(rel.published_at),
          publishedAt: rel.published_at ?? '',
          prerelease: Boolean(rel.prerelease),
          summary: stripMarkdownSnippet(rel.body_html || rel.body, 220),
          bodyHtml: (rel.body_html ?? '').slice(0, 80_000),
          url: rel.html_url ?? `https://github.com/${owner}/${name}/releases`,
        }))
      : [];

    const contributors = contribRes.status === 'fulfilled' && Array.isArray(contribRes.value)
      ? contribRes.value
          .filter((u) => Boolean(u.login))
          .map((u) => ({
            login: u.login!,
            avatarUrl: u.avatar_url ?? '',
            contributions: u.contributions ?? 0,
          }))
      : [];

    const payload: RepoDetailPayload = {
      id: repo?.id ?? `${owner}/${name}`,
      ...(repo ? { repo } : {}),
      readmeHtml,
      readmePath,
      languages,
      files,
      issues,
      prs,
      releases,
      contributors,
      fetchedAt: new Date().toISOString(),
    };
    this.detailCache.set(cacheKey, { atMs: Date.now(), payload });
    if (this.detailCache.size > 40) {
      const oldest = this.detailCache.keys().next().value;
      if (oldest) this.detailCache.delete(oldest);
    }
    return payload;
  }

  async getRepoFile(repoId: string, rawPath: string, ref?: string, signal?: AbortSignal): Promise<RepoFilePayload> {
    const gh = await resolveRealGh();
    if (!gh) throw new Error('未找到可用的 GitHub CLI (gh)');
    const { owner, name } = assertSafeRepo(repoId);
    const cleanPath = sanitizeRepoPath(rawPath);
    const encodedPath = cleanPath ? cleanPath.split('/').map(encodeURIComponent).join('/') : '';
    const refQuery = ref && /^[A-Za-z0-9._/-]+$/.test(ref) ? `?ref=${encodeURIComponent(ref)}` : '';
    const endpoint = encodedPath
      ? `repos/${owner}/${name}/contents/${encodedPath}${refQuery}`
      : `repos/${owner}/${name}/contents${refQuery}`;

    const data = await ghApi<
      | Array<{ path: string; name: string; type: string; size?: number }>
      | { type?: string; path?: string; name?: string; size?: number; content?: string; encoding?: string; html_url?: string }
    >(gh, [endpoint], 15_000, signal);

    if (Array.isArray(data)) {
      const entries = data
        .sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'dir' ? -1 : 1))
        .slice(0, 120)
        .map((f) => ({
          path: f.path,
          name: f.type === 'dir' ? `${f.name}/` : f.name,
          kind: f.type === 'dir' ? 'dir' as const : 'file' as const,
          ...(f.type === 'file' && typeof f.size === 'number'
            ? { size: formatBytes(f.size), bytes: f.size }
            : {}),
        }));
      return {
        repoId: `${owner}/${name}`,
        path: cleanPath,
        kind: 'dir',
        entries,
        url: cleanPath
          ? `https://github.com/${owner}/${name}/tree/${ref || 'HEAD'}/${cleanPath}`
          : `https://github.com/${owner}/${name}`,
      };
    }

    const fileUrl = data.html_url || `https://github.com/${owner}/${name}/blob/${ref || 'HEAD'}/${cleanPath}`;
    const size = typeof data.size === 'number' ? formatBytes(data.size) : undefined;
    const lower = cleanPath.toLowerCase();
    const isMarkdown = lower.endsWith('.md') || lower.endsWith('.markdown') || lower.endsWith('.mdx');

    if (isMarkdown) {
      try {
        const html = await ghApiText(gh, [endpoint, '-H', 'Accept: application/vnd.github.html+json'], 15_000, signal);
        return {
          repoId: `${owner}/${name}`,
          path: cleanPath,
          kind: 'file',
          html: html.slice(0, 320_000),
          ...(size ? { size } : {}),
          url: fileUrl,
        };
      } catch {
        // fall through to raw text
      }
    }

    if (data.content && data.encoding === 'base64') {
      const buf = Buffer.from(data.content.replace(/\s+/g, ''), 'base64');
      if (isProbablyBinary(buf)) {
        return { repoId: `${owner}/${name}`, path: cleanPath, kind: 'file', binary: true, ...(size ? { size } : {}), url: fileUrl };
      }
      const maxChars = 180_000;
      const text = buf.toString('utf8');
      return {
        repoId: `${owner}/${name}`,
        path: cleanPath,
        kind: 'file',
        content: text.slice(0, maxChars),
        truncated: text.length > maxChars,
        ...(size ? { size } : {}),
        url: fileUrl,
      };
    }

    return { repoId: `${owner}/${name}`, path: cleanPath, kind: 'file', binary: true, ...(size ? { size } : {}), url: fileUrl };
  }

  async getOwnerDetail(owner: string, signal?: AbortSignal): Promise<OwnerDetailPayload> {
    if (!SAFE_SEGMENT.test(owner)) throw new Error(`Invalid owner: ${owner}`);
    const key = owner.toLowerCase();
    const hit = this.ownerCache.get(key);
    if (hit && Date.now() - hit.atMs < DETAIL_CACHE_TTL_MS) return hit.payload;

    const gh = await resolveRealGh();
    if (!gh) throw new Error('未找到可用的 GitHub CLI (gh)');

    const [userRes, reposRes] = await Promise.all([
      ghApi<{
        login: string;
        name?: string | null;
        type?: string;
        bio?: string | null;
        location?: string | null;
        company?: string | null;
        blog?: string | null;
        avatar_url?: string;
        followers?: number;
        following?: number;
        public_repos?: number;
        html_url?: string;
      }>(gh, [`users/${owner}`], 15_000, signal),
      ghApi<GhRepoRaw[]>(gh, [`users/${owner}/repos?sort=pushed&per_page=30`], 15_000, signal).catch(() => [] as GhRepoRaw[]),
    ]);

    const starredSet = new Set((this.cached?.payload.starred ?? []).map((r) => r.id.toLowerCase()));
    const viewerLogin = this.cached?.payload.viewer?.login.toLowerCase();
    const repos: RealRepo[] = reposRes.map((raw) => ({
      id: raw.full_name,
      owner: raw.owner.login,
      name: raw.name,
      desc: raw.description ?? '',
      lang: raw.language ?? '',
      stars: raw.stargazers_count ?? 0,
      forks: raw.forks_count ?? 0,
      issues: raw.open_issues_count ?? 0,
      license: raw.license?.spdx_id && raw.license.spdx_id !== 'NOASSERTION' ? raw.license.spdx_id : '—',
      pushedAt: raw.pushed_at ?? '',
      pushedDays: daysSince(raw.pushed_at),
      starredAt: null,
      visibility: raw.private ? 'private' : 'public',
      branch: raw.default_branch ?? 'main',
      archived: Boolean(raw.archived),
      avatarUrl: raw.owner.avatar_url ?? userRes.avatar_url ?? '',
      topics: (raw.topics ?? []).slice(0, 5),
      ...(raw.homepage ? { homepage: raw.homepage } : {}),
      url: raw.html_url ?? `https://github.com/${raw.full_name}`,
      mine: viewerLogin === raw.owner.login.toLowerCase(),
      scope: viewerLogin === raw.owner.login.toLowerCase() ? 'owned' : null,
      starred: starredSet.has(raw.full_name.toLowerCase()),
    }));

    const payload: OwnerDetailPayload = {
      login: userRes.login,
      name: userRes.name || userRes.login,
      kind: userRes.type === 'Organization' ? 'org' : 'user',
      bio: userRes.bio ?? '',
      location: userRes.location ?? '',
      company: userRes.company ?? '',
      blog: userRes.blog ?? '',
      avatarUrl: userRes.avatar_url ?? '',
      followers: userRes.followers ?? 0,
      following: userRes.following ?? 0,
      publicRepos: userRes.public_repos ?? repos.length,
      htmlUrl: userRes.html_url ?? `https://github.com/${userRes.login}`,
      repos,
    };
    this.ownerCache.set(key, { atMs: Date.now(), payload });
    if (this.ownerCache.size > 30) {
      const oldest = this.ownerCache.keys().next().value;
      if (oldest) this.ownerCache.delete(oldest);
    }
    return payload;
  }

  async proxyImage(
    opts: { url?: string; repoId?: string; path?: string; ref?: string },
    signal?: AbortSignal,
  ): Promise<{ dataUrl: string }> {
    const cacheKey = opts.repoId && opts.path
      ? `repo:${opts.repoId.toLowerCase()}@${opts.ref || ''}:${opts.path}`
      : `url:${opts.url || ''}`;
    const hit = this.imageCache.get(cacheKey);
    if (hit) return { dataUrl: hit };

    let buf: Buffer;
    let mime = '';

    if (opts.repoId && opts.path) {
      const gh = await resolveRealGh();
      if (!gh) throw new Error('gh unavailable');
      const { owner, name } = assertSafeRepo(opts.repoId);
      const cleanPath = sanitizeRepoPath(opts.path);
      const encodedPath = cleanPath.split('/').map(encodeURIComponent).join('/');
      const refQuery = opts.ref && /^[A-Za-z0-9._/-]+$/.test(opts.ref) ? `?ref=${encodeURIComponent(opts.ref)}` : '';
      buf = await ghApiBuffer(gh, [`repos/${owner}/${name}/contents/${encodedPath}${refQuery}`, '-H', 'Accept: application/vnd.github.raw+json'], 15_000, signal);
      mime = EXT_MIME[extname(cleanPath).toLowerCase()] ?? '';
    } else if (opts.url) {
      let parsed: URL;
      try {
        parsed = new URL(opts.url);
      } catch {
        throw new Error('Invalid image URL');
      }
      if (parsed.protocol !== 'https:' || !ALLOWED_IMAGE_HOSTS.has(parsed.hostname.toLowerCase())) {
        throw new Error('Host not allowed');
      }
      const res = await fetch(parsed.toString(), {
        headers: { 'user-agent': 'riffet-github-plugin/0.4' },
        signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(10_000)]) : AbortSignal.timeout(10_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const contentType = (res.headers.get('content-type') ?? '').split(';')[0]!.trim().toLowerCase();
      mime = contentType.startsWith('image/') ? contentType : (EXT_MIME[extname(parsed.pathname).toLowerCase()] ?? '');
      const arr = await res.arrayBuffer();
      buf = Buffer.from(arr);
    } else {
      throw new Error('Missing image source');
    }

    if (!mime.startsWith('image/')) throw new Error('Not an image');
    if (buf.length === 0 || buf.length > MAX_IMAGE_BYTES) throw new Error('Image size out of bounds');

    const dataUrl = `data:${mime};base64,${buf.toString('base64')}`;
    this.imageCache.set(cacheKey, dataUrl);
    if (this.imageCache.size > 80) {
      const oldest = this.imageCache.keys().next().value;
      if (oldest) this.imageCache.delete(oldest);
    }
    return { dataUrl };
  }

  private async refresh(signal?: AbortSignal): Promise<AccountOverviewPayload> {
    const nowIso = new Date().toISOString();
    const gh = await resolveRealGh();
    if (!gh) {
      return {
        available: false,
        reason: '未检测到真实的 GitHub CLI（gh）。',
        loginHint: '安装 gh 后运行 gh auth login',
        starred: [],
        repos: [],
        notifications: [],
        releases: [],
        fetchedAt: nowIso,
        fromCache: false,
      };
    }

    const query = `{ viewer { login name bio location avatarUrl followers { totalCount } following { totalCount } repositories { totalCount } starredRepositories { totalCount } pullRequests(states: OPEN) { totalCount } contributionsCollection { totalCommitContributions contributionCalendar { totalContributions weeks { contributionDays { date contributionCount } } } } } }`;

    type ViewerResp = {
      data?: {
        viewer?: {
          login: string;
          name?: string | null;
          bio?: string | null;
          location?: string | null;
          avatarUrl?: string;
          followers: { totalCount: number };
          following: { totalCount: number };
          repositories: { totalCount: number };
          starredRepositories: { totalCount: number };
          pullRequests: { totalCount: number };
          contributionsCollection: {
            totalCommitContributions: number;
            contributionCalendar: {
              totalContributions: number;
              weeks: Array<{ contributionDays: Array<{ date: string; contributionCount: number }> }>;
            };
          };
        };
      };
    };

    let viewerResp: ViewerResp;
    try {
      viewerResp = await ghApi<ViewerResp>(gh, ['graphql', '-f', `query=${query}`], 20_000, signal);
    } catch (err) {
      return {
        available: false,
        ghPath: gh,
        reason: err instanceof Error ? err.message.slice(0, 200) : 'GitHub CLI 未登录或无法访问 GitHub。',
        loginHint: `${gh} auth login`,
        starred: [],
        repos: [],
        notifications: [],
        releases: [],
        fetchedAt: nowIso,
        fromCache: false,
      };
    }

    const v = viewerResp.data?.viewer;
    if (!v?.login) {
      return {
        available: false,
        ghPath: gh,
        reason: 'GitHub CLI 返回的账号信息为空。',
        loginHint: `${gh} auth login`,
        starred: [],
        repos: [],
        notifications: [],
        releases: [],
        fetchedAt: nowIso,
        fromCache: false,
      };
    }

    const recentWeeks = v.contributionsCollection.contributionCalendar.weeks.slice(-26);
    const days = recentWeeks.flatMap((w) => w.contributionDays);
    const counts = days.map((d) => d.contributionCount);
    const dates = days.map((d) => d.date);
    const maxCount = Math.max(1, ...counts);
    const heatmapLevels = counts.map((cnt) => {
      if (cnt <= 0) return 0;
      const ratio = cnt / maxCount;
      if (ratio < 0.25) return 1;
      if (ratio < 0.5) return 2;
      if (ratio < 0.78) return 3;
      return 4;
    });
    const heatmapTotal = counts.reduce((sum, n) => sum + n, 0);

    const viewer: RealViewer = {
      login: v.login,
      name: v.name || v.login,
      bio: v.bio ?? '',
      location: v.location ?? '',
      avatarUrl: v.avatarUrl ?? '',
      followers: v.followers.totalCount,
      following: v.following.totalCount,
      reposCount: v.repositories.totalCount,
      starsCount: v.starredRepositories.totalCount,
      openPrs: v.pullRequests.totalCount,
      yearCommits: v.contributionsCollection.totalCommitContributions,
      yearContributions: v.contributionsCollection.contributionCalendar.totalContributions,
      heatmapLevels,
      heatmapTotal,
      heatmapCounts: counts,
      heatmapDates: dates,
    };

    const [starredRes, reposRes, notifRes] = await Promise.allSettled([
      ghApi<Array<{ starred_at: string; repo: GhRepoRaw }>>(gh, ['user/starred?per_page=100', '-H', 'Accept: application/vnd.github.star+json'], 25_000, signal),
      ghApi<GhRepoRaw[]>(gh, ['user/repos?per_page=100&sort=pushed&affiliation=owner,organization_member,collaborator'], 25_000, signal),
      ghApi<Array<{
        id: string;
        unread: boolean;
        reason: string;
        updated_at: string;
        subject: { title: string; type: string; url?: string };
        repository: { full_name: string; owner?: { avatar_url?: string } };
      }>>(gh, ['notifications?per_page=40&all=true'], 15_000, signal),
    ]);

    const mapRepo = (raw: GhRepoRaw, extra: { starredAt?: string | null; mine: boolean; starred: boolean }): RealRepo => ({
      id: raw.full_name,
      owner: raw.owner.login,
      name: raw.name,
      desc: raw.description ?? '',
      lang: raw.language ?? '',
      stars: raw.stargazers_count ?? 0,
      forks: raw.forks_count ?? 0,
      issues: raw.open_issues_count ?? 0,
      license: raw.license?.spdx_id && raw.license.spdx_id !== 'NOASSERTION' ? raw.license.spdx_id : '—',
      pushedAt: raw.pushed_at ?? '',
      pushedDays: daysSince(raw.pushed_at),
      starredAt: extra.starredAt ? extra.starredAt.slice(0, 10) : null,
      visibility: raw.private ? 'private' : 'public',
      branch: raw.default_branch ?? 'main',
      archived: Boolean(raw.archived),
      avatarUrl: raw.owner.avatar_url ?? '',
      topics: (raw.topics ?? []).slice(0, 6),
      ...(raw.homepage ? { homepage: raw.homepage } : {}),
      url: raw.html_url ?? `https://github.com/${raw.full_name}`,
      mine: extra.mine,
      scope: extra.mine ? (raw.owner.login.toLowerCase() === v.login.toLowerCase() ? 'owned' : 'org') : null,
      starred: extra.starred,
    });

    const starredRaw = starredRes.status === 'fulfilled' && Array.isArray(starredRes.value) ? starredRes.value : [];
    const starredSet = new Set(starredRaw.map((s) => s.repo.full_name.toLowerCase()));
    const reposRaw = reposRes.status === 'fulfilled' && Array.isArray(reposRes.value) ? reposRes.value : [];
    const mineSet = new Set(reposRaw.map((r) => r.full_name.toLowerCase()));

    const starred = starredRaw.map((s) =>
      mapRepo(s.repo, {
        starredAt: s.starred_at,
        mine: mineSet.has(s.repo.full_name.toLowerCase()),
        starred: true,
      }),
    );

    const repos = reposRaw.map((r) =>
      mapRepo(r, {
        starredAt: null,
        mine: true,
        starred: starredSet.has(r.full_name.toLowerCase()),
      }),
    );

    let notifications: RealNotification[] = [];
    let notificationsNote: string | undefined;
    if (notifRes.status === 'fulfilled' && Array.isArray(notifRes.value)) {
      notifications = notifRes.value.map((n) => {
        const subjectType = n.subject.type || 'Issue';
        const lowerType = subjectType.toLowerCase();
        const reason = (n.reason || '').toLowerCase();
        const kind: RealNotification['kind'] = lowerType === 'release' ? 'release'
          : lowerType === 'checksuite' || reason === 'ci_activity' ? 'ci'
          : lowerType === 'pullrequest' || reason === 'review_requested' || reason === 'mention' ? 'review'
          : 'issue';
        const derived = deriveNotificationWebUrl(n.repository.full_name, n.subject.url, subjectType);
        return {
          id: n.id,
          kind,
          repoId: n.repository.full_name,
          ...(n.repository.owner?.avatar_url ? { avatarUrl: n.repository.owner.avatar_url } : {}),
          title: n.subject.title,
          reason: n.reason,
          sub: `${n.reason} · ${relativeTimeLabel(n.updated_at)}`,
          subjectType,
          ...(derived.number ? { subjectNumber: derived.number } : {}),
          read: !n.unread,
          url: derived.url,
          updatedAt: n.updated_at,
        };
      });
    } else if (notifRes.status === 'rejected') {
      const msg = String(notifRes.reason?.message ?? notifRes.reason ?? '');
      if (msg.includes('403') || msg.includes('Resource not accessible')) {
        notificationsNote = `当前 Token 缺少 notifications 权限：运行 ${gh} auth refresh -h github.com -s notifications`;
      } else {
        notificationsNote = `通知拉取失败：${msg.slice(0, 120)}`;
      }
    }

    const releaseCandidates = [...repos.slice(0, 5), ...starred.filter((s) => !mineSet.has(s.id.toLowerCase())).slice(0, 8)]
      .filter((r, idx, arr) => arr.findIndex((x) => x.id === r.id) === idx)
      .slice(0, 10);
    const releaseReplies = await Promise.allSettled(
      releaseCandidates.map(async (repo) => {
        const list = await ghApi<Array<{ tag_name?: string; name?: string; published_at?: string; body?: string; html_url?: string }>>(gh, [`repos/${repo.id}/releases?per_page=1`], 10_000, signal);
        const rel = list[0];
        if (!rel?.published_at) return null;
        return {
          repoId: repo.id,
          owner: repo.owner,
          name: repo.name,
          avatarUrl: repo.avatarUrl,
          version: rel.tag_name || rel.name || 'release',
          publishedAt: rel.published_at,
          daysAgo: daysSince(rel.published_at),
          summary: stripMarkdownSnippet(rel.body, 220),
          url: rel.html_url ?? `${repo.url}/releases`,
        } satisfies RealReleaseSummary;
      }),
    );
    const releases = releaseReplies
      .filter((r): r is PromiseFulfilledResult<RealReleaseSummary | null> => r.status === 'fulfilled' && Boolean(r.value))
      .map((r) => r.value!)
      .sort((a, b) => a.daysAgo - b.daysAgo);

    const payload: AccountOverviewPayload = {
      available: true,
      ghPath: gh,
      viewer,
      starred,
      repos,
      notifications,
      ...(notificationsNote ? { notificationsNote } : {}),
      releases,
      fetchedAt: nowIso,
      fromCache: false,
    };
    this.cached = { atMs: Date.now(), payload };
    this.saveCache();
    return payload;
  }
}
