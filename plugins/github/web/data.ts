export type TabId = 'pulse' | 'stars' | 'repos' | 'discover';
export type DiscoverMode = 'feed' | 'trending' | 'rising' | 'channel';
export type FeedSourceKey = 'trending' | 'search' | 'hn' | 'lobsters';
export type HealthFilter = 'all' | 'fresh' | 'stale' | 'archived';
export type RepoScope = 'all' | 'owned' | 'org';
export type NotifKind = 'review' | 'ci' | 'issue' | 'release';

export interface FeedDiscussion {
  source: 'hn' | 'lobsters';
  title: string;
  url: string;
  points: number;
  comments: number;
  createdAt?: string;
}

export interface DiscoverSourceStatus {
  ok: boolean;
  count: number;
  updatedAt: string;
  error?: string;
}

export interface DiscoverFeedPayload {
  window: 'day' | 'week' | 'month';
  items: Array<{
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
  }>;
  sources: Record<FeedSourceKey, DiscoverSourceStatus>;
  fetchedAt: string;
  fromCache: boolean;
}

export interface LanguageSlice {
  name: string;
  pct: number;
}

export interface ReleaseSummary {
  version: string;
  daysAgo: number;
  summary: string;
  url: string;
}

export interface RepoItem {
  id: string;
  owner: string;
  name: string;
  desc: string;
  lang: string;
  stars: number;
  forks: number;
  issues: number;
  license: string;
  pushedDays: number;
  starredAt: string | null;
  latestRelease?: ReleaseSummary;
  starred: boolean;
  mine: boolean;
  scope: 'owned' | 'org' | null;
  visibility: 'public' | 'private';
  branch: string;
  archived: boolean;
  lists: string[];
  note: string;
  topics: string[];
  homepage?: string;
  url: string;
  markColor: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
  avatarUrl?: string;
  sources?: FeedSourceKey[];
  discussions?: FeedDiscussion[];
  periodStars?: number;
  score?: number;
}

export interface NotifItem {
  id: string;
  kind: NotifKind;
  repoId: string;
  avatarUrl?: string;
  title: string;
  reason?: string;
  sub: string;
  subjectType?: string;
  subjectNumber?: number;
  read: boolean;
  url: string;
  updatedAt?: string;
}

export interface DiscoverChannel {
  id: string;
  name: string;
  langs: string[];
  query: string;
}

export interface ViewerProfile {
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

export interface AccountOverviewClient {
  available: boolean;
  ghPath?: string;
  reason?: string;
  loginHint?: string;
  viewer?: ViewerProfile;
  starred: Array<{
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
  }>;
  repos: Array<{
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
  }>;
  notifications: NotifItem[];
  notificationsNote?: string;
  releases: Array<{
    repoId: string;
    owner: string;
    name: string;
    avatarUrl: string;
    version: string;
    publishedAt: string;
    daysAgo: number;
    summary: string;
    url: string;
  }>;
  fetchedAt: string;
  fromCache: boolean;
}

export interface RepoDetailClient {
  id: string;
  repo?: {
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
  };
  readmeHtml: string;
  readmePath: string;
  languages: LanguageSlice[];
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

export interface RepoFileClient {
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

export interface OwnerDetailClient {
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
  repos: AccountOverviewClient['repos'];
}

export interface UserPrefsClient {
  notes: Record<string, string>;
  lists: Record<string, string[]>;
  mutedRepos: string[];
  ignoredIds: string[];
  channels: DiscoverChannel[];
}

export const ALL_LISTS = ['AI Agent', '终端与 CLI', '前端基建', '系统与网络', '待试跑'] as const;

export const DEFAULT_CHANNELS: DiscoverChannel[] = [
  { id: 'rust-cli', name: 'Rust + CLI', langs: ['Rust', 'Zig'], query: '' },
  { id: 'ai-agent', name: 'AI Agent', langs: ['TypeScript', 'Python', 'Rust'], query: 'agent' },
  { id: 'web-infra', name: '前端工具链', langs: ['TypeScript', 'Rust', 'Zig'], query: '' },
  { id: 'sys-net', name: '系统与网络', langs: ['Go', 'Rust', 'C'], query: '' },
];

export function formatCompact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}m`;
  return n >= 1000 ? `${(n / 1000).toFixed(n >= 10_000 ? 0 : 1)}k` : String(n);
}

export function hashColor(text: string): 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0;
  return (((Math.abs(h) % 8) + 1) as 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8);
}

/** Resolve a repo-relative path against a base file path (e.g. "docs/README.md" + "../img.png" -> "img.png"). */
export function resolveRepoRelativePath(baseFilePath: string, rel: string): string {
  const cleanRel = rel.split(/[?#]/)[0] ?? '';
  if (!cleanRel) return '';
  const baseParts = baseFilePath.split('/').slice(0, -1);
  const relParts = cleanRel.startsWith('/') ? cleanRel.slice(1).split('/') : [...baseParts, ...cleanRel.split('/')];
  const out: string[] = [];
  for (const part of relParts) {
    if (!part || part === '.') continue;
    if (part === '..') out.pop();
    else out.push(part);
  }
  return out.join('/');
}
