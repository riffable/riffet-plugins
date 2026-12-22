import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

export type FeedSourceKey = 'trending' | 'search' | 'hn' | 'lobsters';
export type FeedWindow = 'day' | 'week' | 'month';

export interface FeedDiscussion {
  source: 'hn' | 'lobsters';
  title: string;
  url: string;
  points: number;
  comments: number;
  createdAt?: string;
}

export interface DiscoverFeedItem {
  id: string;
  owner: string;
  name: string;
  desc: string;
  lang: string;
  stars: number;
  forks: number;
  periodStars?: number;
  avatarUrl?: string;
  url: string;
  sources: FeedSourceKey[];
  discussions: FeedDiscussion[];
  score: number;
  updatedAt: string;
  topics?: string[];
  license?: string;
  openIssues?: number;
}

export interface SourceStatus {
  ok: boolean;
  count: number;
  updatedAt: string;
  error?: string;
}

export interface DiscoverFeedPayload {
  window: FeedWindow;
  items: DiscoverFeedItem[];
  sources: Record<FeedSourceKey, SourceStatus>;
  fetchedAt: string;
  fromCache: boolean;
}

interface RawEntry {
  owner: string;
  name: string;
  desc?: string;
  lang?: string;
  stars?: number;
  forks?: number;
  periodStars?: number;
  avatarUrl?: string;
  source: FeedSourceKey;
  discussion?: FeedDiscussion;
  topics?: string[];
  license?: string;
  openIssues?: number;
}

const UA = 'Mozilla/5.0 (compatible; riffet-github-plugin/0.2)';
const CACHE_TTL_MS = 20 * 60 * 1000;
const FETCH_TIMEOUT_MS = 14_000;

function decodeHtml(raw: string): string {
  return raw
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, num: string) => String.fromCodePoint(parseInt(num, 10)))
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseCount(raw: string | undefined): number {
  if (!raw) return 0;
  const clean = raw.replace(/,/g, '').trim();
  const match = /^([\d.]+)\s*([kKmM]?)$/.exec(clean);
  if (!match) return parseInt(clean, 10) || 0;
  const val = parseFloat(match[1]!);
  const unit = match[2]!.toLowerCase();
  if (unit === 'k') return Math.round(val * 1000);
  if (unit === 'm') return Math.round(val * 1_000_000);
  return Math.round(val);
}

const IGNORED_OWNERS = new Set(['orgs', 'topics', 'features', 'trending', 'settings', 'marketplace', 'sponsors', 'apps', 'collections', 'events', 'explore', 'login', 'join']);

export function parseGitHubRepoUrl(rawUrl: string | undefined | null): { owner: string; name: string } | null {
  if (!rawUrl) return null;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }
  const host = parsed.hostname.toLowerCase();
  if (host !== 'github.com' && host !== 'www.github.com') return null;
  const parts = parsed.pathname.split('/').filter(Boolean);
  if (parts.length < 2) return null;
  const owner = parts[0]!;
  const name = parts[1]!.replace(/\.git$/i, '');
  if (IGNORED_OWNERS.has(owner.toLowerCase())) return null;
  if (!/^[A-Za-z0-9_.-]+$/.test(owner) || !/^[A-Za-z0-9_.-]+$/.test(name)) return null;
  return { owner, name };
}

async function fetchGitHubTrending(window: FeedWindow, signal?: AbortSignal): Promise<RawEntry[]> {
  const since = window === 'day' ? 'daily' : window === 'month' ? 'monthly' : 'weekly';
  const res = await fetch(`https://github.com/trending?since=${since}`, {
    headers: { 'user-agent': UA, accept: 'text/html' },
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(FETCH_TIMEOUT_MS)]) : AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const html = await res.text();
  const blocks = html.match(/<article class="Box-row">[\s\S]*?<\/article>/g) ?? [];
  const entries: RawEntry[] = [];
  for (const block of blocks) {
    const repoMatch = /<h2[^>]*>[\s\S]*?href="\/([^/"?#]+)\/([^/"?#]+)"/.exec(block);
    if (!repoMatch) continue;
    const owner = repoMatch[1]!.trim();
    const name = repoMatch[2]!.trim();
    const descMatch = /<p class="col-9[^"]*">([\s\S]*?)<\/p>/.exec(block);
    const langMatch = /itemprop="programmingLanguage">([^<]+)</.exec(block);
    const starsMatch = /href="\/[^"]+\/stargazers"[^>]*>[\s\S]*?<\/svg>\s*([\d,]+)/.exec(block);
    const forksMatch = /href="\/[^"]+\/forks"[^>]*>[\s\S]*?<\/svg>\s*([\d,]+)/.exec(block);
    const periodMatch = /([\d,]+)\s+stars?\s+(?:today|this week|this month)/i.exec(block);
    const avatarMatch = /<img[^>]+class="[^"]*avatar[^"]*"[^>]+src="([^"]+)"/.exec(block);
    entries.push({
      owner,
      name,
      desc: descMatch ? decodeHtml(descMatch[1]!) : '',
      lang: langMatch ? decodeHtml(langMatch[1]!) : '',
      stars: starsMatch ? parseCount(starsMatch[1]) : 0,
      forks: forksMatch ? parseCount(forksMatch[1]) : 0,
      periodStars: periodMatch ? parseCount(periodMatch[1]) : 0,
      ...(avatarMatch?.[1] ? { avatarUrl: decodeHtml(avatarMatch[1]).replace(/s=\d+/, 's=80') } : {}),
      source: 'trending',
    });
  }
  return entries;
}

async function fetchGitHubSearch(window: FeedWindow, signal?: AbortSignal): Promise<RawEntry[]> {
  const days = window === 'day' ? 7 : window === 'month' ? 30 : 14;
  const createdAfter = new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
  const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(`created:>${createdAfter}`)}&sort=stars&order=desc&per_page=18`;
  const res = await fetch(url, {
    headers: { 'user-agent': UA, accept: 'application/vnd.github+json' },
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(FETCH_TIMEOUT_MS)]) : AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json() as {
    items?: Array<{
      name?: string;
      owner?: { login?: string; avatar_url?: string };
      description?: string | null;
      language?: string | null;
      stargazers_count?: number;
      forks_count?: number;
      open_issues_count?: number;
      topics?: string[];
      license?: { spdx_id?: string } | null;
    }>;
  };
  return (data.items ?? [])
    .filter((item) => item.owner?.login && item.name)
    .map((item) => ({
      owner: item.owner!.login!,
      name: item.name!,
      desc: item.description ?? '',
      lang: item.language ?? '',
      stars: item.stargazers_count ?? 0,
      forks: item.forks_count ?? 0,
      periodStars: item.stargazers_count ?? 0,
      openIssues: item.open_issues_count ?? 0,
      ...(item.owner?.avatar_url ? { avatarUrl: item.owner.avatar_url } : {}),
      ...(item.topics?.length ? { topics: item.topics.slice(0, 5) } : {}),
      ...(item.license?.spdx_id && item.license.spdx_id !== 'NOASSERTION' ? { license: item.license.spdx_id } : {}),
      source: 'search' as const,
    }));
}

async function fetchHackerNews(window: FeedWindow, signal?: AbortSignal): Promise<RawEntry[]> {
  const days = window === 'day' ? 3 : window === 'month' ? 30 : 14;
  const sinceSec = Math.floor(Date.now() / 1000) - days * 86_400;
  const url = `https://hn.algolia.com/api/v1/search?query=github.com&tags=story&hitsPerPage=35&numericFilters=${encodeURIComponent(`points>25,created_at_i>${sinceSec}`)}`;
  const res = await fetch(url, {
    headers: { 'user-agent': UA },
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(FETCH_TIMEOUT_MS)]) : AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json() as {
    hits?: Array<{
      objectID?: string;
      title?: string;
      url?: string;
      points?: number;
      num_comments?: number;
      created_at?: string;
    }>;
  };
  const entries: RawEntry[] = [];
  for (const hit of data.hits ?? []) {
    const repo = parseGitHubRepoUrl(hit.url);
    if (!repo || !hit.objectID) continue;
    entries.push({
      owner: repo.owner,
      name: repo.name,
      desc: hit.title ? decodeHtml(hit.title) : '',
      source: 'hn',
      discussion: {
        source: 'hn',
        title: hit.title ? decodeHtml(hit.title) : `${repo.owner}/${repo.name}`,
        url: `https://news.ycombinator.com/item?id=${hit.objectID}`,
        points: hit.points ?? 0,
        comments: hit.num_comments ?? 0,
        ...(hit.created_at ? { createdAt: hit.created_at } : {}),
      },
    });
  }
  return entries;
}

async function fetchLobsters(signal?: AbortSignal): Promise<RawEntry[]> {
  const res = await fetch('https://lobste.rs/domains/github.com.json', {
    headers: { 'user-agent': UA },
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(FETCH_TIMEOUT_MS)]) : AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const list = await res.json() as Array<{
    short_id?: string;
    title?: string;
    url?: string | null;
    score?: number;
    comment_count?: number;
    created_at?: string;
    comments_url?: string;
    tags?: string[];
  }>;
  const entries: RawEntry[] = [];
  for (const item of list) {
    if (!item.short_id || (item.score ?? 0) < 2) continue;
    const repo = parseGitHubRepoUrl(item.url);
    if (!repo) continue;
    entries.push({
      owner: repo.owner,
      name: repo.name,
      desc: item.title ? decodeHtml(item.title) : '',
      ...(item.tags?.length ? { topics: item.tags.slice(0, 4) } : {}),
      source: 'lobsters',
      discussion: {
        source: 'lobsters',
        title: item.title ? decodeHtml(item.title) : `${repo.owner}/${repo.name}`,
        url: item.comments_url || `https://lobste.rs/s/${item.short_id}`,
        points: item.score ?? 0,
        comments: item.comment_count ?? 0,
        ...(item.created_at ? { createdAt: item.created_at } : {}),
      },
    });
  }
  return entries;
}

async function resolveMissingAvatars(items: DiscoverFeedItem[], signal?: AbortSignal): Promise<void> {
  const targets = items.filter((item) => !item.avatarUrl).slice(0, 18);
  if (!targets.length) return;
  await Promise.all(
    targets.map(async (item) => {
      try {
        const res = await fetch(`https://github.com/${encodeURIComponent(item.owner)}.png?size=80`, {
          redirect: 'manual',
          signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(3_500)]) : AbortSignal.timeout(3_500),
        });
        const loc = res.headers.get('location');
        if (loc && loc.startsWith('https://avatars.githubusercontent.com/')) {
          item.avatarUrl = loc;
        }
      } catch {
        // fallback to letter mark
      }
    }),
  );
}

function mergeEntries(entries: RawEntry[], nowIso: string): DiscoverFeedItem[] {
  const map = new Map<string, DiscoverFeedItem>();
  for (const entry of entries) {
    const key = `${entry.owner}/${entry.name}`.toLowerCase();
    let item = map.get(key);
    if (!item) {
      item = {
        id: `${entry.owner}/${entry.name}`,
        owner: entry.owner,
        name: entry.name,
        desc: entry.desc ?? '',
        lang: entry.lang ?? '',
        stars: entry.stars ?? 0,
        forks: entry.forks ?? 0,
        ...(entry.periodStars ? { periodStars: entry.periodStars } : {}),
        ...(entry.avatarUrl ? { avatarUrl: entry.avatarUrl } : {}),
        url: `https://github.com/${entry.owner}/${entry.name}`,
        sources: [],
        discussions: [],
        score: 0,
        updatedAt: nowIso,
        ...(entry.topics?.length ? { topics: [...entry.topics] } : {}),
        ...(entry.license ? { license: entry.license } : {}),
        ...(entry.openIssues !== undefined ? { openIssues: entry.openIssues } : {}),
      };
      map.set(key, item);
    } else {
      // Prefer GitHub API/Trending descriptions & metadata over discussion titles.
      if ((entry.source === 'search' || entry.source === 'trending') && entry.desc) item.desc = entry.desc;
      else if (!item.desc && entry.desc) item.desc = entry.desc;
      if (entry.lang && !item.lang) item.lang = entry.lang;
      if ((entry.stars ?? 0) > item.stars) item.stars = entry.stars!;
      if ((entry.forks ?? 0) > item.forks) item.forks = entry.forks!;
      if ((entry.periodStars ?? 0) > (item.periodStars ?? 0)) item.periodStars = entry.periodStars;
      if (entry.avatarUrl && !item.avatarUrl) item.avatarUrl = entry.avatarUrl;
      if (entry.license && !item.license) item.license = entry.license;
      if (entry.openIssues !== undefined && item.openIssues === undefined) item.openIssues = entry.openIssues;
      if (entry.topics?.length) {
        item.topics = [...new Set([...(item.topics ?? []), ...entry.topics])].slice(0, 5);
      }
    }
    if (!item.sources.includes(entry.source)) item.sources.push(entry.source);
    if (entry.discussion && !item.discussions.some((d) => d.url === entry.discussion!.url)) {
      item.discussions.push(entry.discussion);
    }
  }

  for (const item of map.values()) {
    const trendingBoost = item.sources.includes('trending') ? 45 + Math.min(80, Math.round((item.periodStars ?? 0) / 35)) : 0;
    const searchBoost = item.sources.includes('search') ? 32 + Math.min(60, Math.round(item.stars / 80)) : 0;
    const hnBoost = item.discussions.filter((d) => d.source === 'hn').reduce((sum, d) => sum + 25 + Math.min(70, Math.round(d.points / 6)), 0);
    const lobBoost = item.discussions.filter((d) => d.source === 'lobsters').reduce((sum, d) => sum + 28 + Math.min(50, d.points), 0);
    const multiSourceBonus = item.sources.length >= 2 ? (item.sources.length - 1) * 40 : 0;
    item.score = trendingBoost + searchBoost + hnBoost + lobBoost + multiSourceBonus;
    item.discussions.sort((a, b) => b.points - a.points);
  }

  return [...map.values()].sort((a, b) => b.score - a.score || b.stars - a.stars);
}

interface CacheFile {
  windows: Partial<Record<FeedWindow, { cachedAtMs: number; payload: DiscoverFeedPayload }>>;
}

export class DiscoverAggregator {
  private readonly cachePath: string;
  private cache: CacheFile = { windows: {} };
  private inflight = new Map<FeedWindow, Promise<DiscoverFeedPayload>>();

  constructor(stateDir: string) {
    this.cachePath = join(stateDir, 'discover-cache.json');
    this.loadCache();
  }

  private loadCache(): void {
    if (!existsSync(this.cachePath)) return;
    try {
      const parsed = JSON.parse(readFileSync(this.cachePath, 'utf8')) as CacheFile;
      if (parsed && typeof parsed === 'object' && parsed.windows) this.cache = parsed;
    } catch {
      this.cache = { windows: {} };
    }
  }

  private saveCache(): void {
    try {
      mkdirSync(dirname(this.cachePath), { recursive: true, mode: 0o700 });
      const tmp = `${this.cachePath}.tmp`;
      writeFileSync(tmp, JSON.stringify(this.cache), { mode: 0o600 });
      renameSync(tmp, this.cachePath);
    } catch {
      // ignore disk cache write failure
    }
  }

  async getFeed(window: FeedWindow, force = false, signal?: AbortSignal): Promise<DiscoverFeedPayload> {
    const existing = this.cache.windows[window];
    if (!force && existing && Date.now() - existing.cachedAtMs < CACHE_TTL_MS) {
      return { ...existing.payload, fromCache: true };
    }
    const running = this.inflight.get(window);
    if (running) return running;

    const task = this.refresh(window, existing?.payload, signal).finally(() => {
      this.inflight.delete(window);
    });
    this.inflight.set(window, task);
    return task;
  }

  summary(): { cachedWindows: number; lastFetchedAt?: string } {
    const entries = Object.values(this.cache.windows).filter(Boolean);
    const latest = entries.sort((a, b) => b!.cachedAtMs - a!.cachedAtMs)[0];
    return {
      cachedWindows: entries.length,
      ...(latest ? { lastFetchedAt: latest.payload.fetchedAt } : {}),
    };
  }

  private async refresh(window: FeedWindow, previous: DiscoverFeedPayload | undefined, signal?: AbortSignal): Promise<DiscoverFeedPayload> {
    const nowIso = new Date().toISOString();
    const runSource = async (fn: () => Promise<RawEntry[]>) => {
      try {
        const list = await fn();
        return { ok: true as const, list };
      } catch (err) {
        return { ok: false as const, error: err instanceof Error ? err.message : String(err), list: [] as RawEntry[] };
      }
    };

    const [trending, search, hn, lobsters] = await Promise.all([
      runSource(() => fetchGitHubTrending(window, signal)),
      runSource(() => fetchGitHubSearch(window, signal)),
      runSource(() => fetchHackerNews(window, signal)),
      runSource(() => fetchLobsters(signal)),
    ]);

    const collect = (key: FeedSourceKey, res: { ok: true; list: RawEntry[] } | { ok: false; error: string; list: RawEntry[] }): { status: SourceStatus; rows: RawEntry[] } => {
      if (res.ok) {
        return { status: { ok: true, count: res.list.length, updatedAt: nowIso }, rows: res.list };
      }
      const prevStatus = previous?.sources[key];
      const prevRows: RawEntry[] = (previous?.items ?? [])
        .filter((item) => item.sources.includes(key))
        .map((item) => ({
          owner: item.owner,
          name: item.name,
          desc: item.desc,
          lang: item.lang,
          stars: item.stars,
          forks: item.forks,
          periodStars: item.periodStars,
          avatarUrl: item.avatarUrl,
          source: key,
          discussion: item.discussions.find((d) => d.source === key),
          topics: item.topics,
          license: item.license,
          openIssues: item.openIssues,
        }));
      return {
        status: {
          ok: false,
          count: prevRows.length,
          updatedAt: prevStatus?.updatedAt ?? nowIso,
          error: res.error,
        },
        rows: prevRows,
      };
    };

    const cTrending = collect('trending', trending);
    const cSearch = collect('search', search);
    const cHn = collect('hn', hn);
    const cLobsters = collect('lobsters', lobsters);

    const items = mergeEntries([...cTrending.rows, ...cSearch.rows, ...cHn.rows, ...cLobsters.rows], nowIso);
    await resolveMissingAvatars(items, signal);
    const payload: DiscoverFeedPayload = {
      window,
      items,
      sources: {
        trending: cTrending.status,
        search: cSearch.status,
        hn: cHn.status,
        lobsters: cLobsters.status,
      },
      fetchedAt: nowIso,
      fromCache: false,
    };

    if (items.length > 0) {
      this.cache.windows[window] = { cachedAtMs: Date.now(), payload };
      this.saveCache();
    }
    return payload;
  }
}
