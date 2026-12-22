/// <reference lib="dom" />
import { connect, type BridgeConnection } from '@riffet/plugin-web/bridge-client';
import { React } from './controls.js';
import { ContributionHeatmap, LanguageDot, OwnerAvatar, setAvatarLoadListener } from './charts.js';
import {
  ALL_LISTS,
  DEFAULT_CHANNELS,
  formatCompact,
  hashColor,
  type AccountOverviewClient,
  type DiscoverChannel,
  type DiscoverFeedPayload,
  type DiscoverMode,
  type DiscoverSourceStatus,
  type FeedSourceKey,
  type HealthFilter,
  type NotifItem,
  type NotifKind,
  type OwnerDetailClient,
  type RepoDetailClient,
  type RepoFileClient,
  type RepoItem,
  type RepoScope,
  type TabId,
  type UserPrefsClient,
  type ViewerProfile,
} from './data.js';
import { pickCopy, type Copy } from './messages.js';
import { setReadmeImageListener, type ProxyImageFn } from './readme.js';
import { OwnerFullPage, RepoFullPage, type RepoSubTab } from './subpages.js';
import { STYLES } from './styles.js';

const { Badge, Button, Checkbox, EmptyState, Input, Segmented, Select, Spinner, StatusDot, Switch, TooltipProvider, UnderlineTabs, IconArrowLeft, IconX } = React;

const styleEl = document.createElement('style');
styleEl.textContent = STYLES;
document.head.append(styleEl);

const mount = document.getElementById('root')!;
const appRoot = React.createRoot(mount);

type Route =
  | { kind: 'home' }
  | { kind: 'repo'; repoId: string }
  | { kind: 'owner'; owner: string };

interface HistoryEntry {
  route: Route;
  subTab: RepoSubTab;
  scrollTop: number;
}

const PAGE_SIZE = 20;
const REPO_SLUG_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

function routeKey(route: Route): string {
  if (route.kind === 'home') return 'home';
  if (route.kind === 'repo') return `repo:${route.repoId.toLowerCase()}`;
  return `owner:${route.owner.toLowerCase()}`;
}

interface AppState {
  isDark: boolean;
  route: Route;
  backStack: HistoryEntry[];
  forwardStack: HistoryEntry[];
  repoSubTab: RepoSubTab;
  issueFilter: 'open' | 'closed';
  tab: TabId;
  page: number;
  search: string;
  syncedLabel: string;
  refreshing: boolean;

  repos: RepoItem[];
  notifications: NotifItem[];
  notifFilter: 'all' | NotifKind;
  mutedRepos: string[];

  starList: string;
  starLang: string;
  starHealth: HealthFilter;
  starSort: 'starred' | 'stars' | 'pushed';
  compareMode: boolean;
  selectedCompare: string[];
  compareOpen: boolean;

  repoScope: RepoScope;

  discoverMode: DiscoverMode;
  discoverWindow: 'day' | 'week' | 'month';
  discoverSourceFilter: FeedSourceKey | 'all';
  feedLoading: boolean;
  feedError: string | null;
  feedLive: boolean;
  feedFromCache: boolean;
  feedSources: Record<FeedSourceKey, DiscoverSourceStatus> | null;
  liveRepos: RepoItem[];

  channels: DiscoverChannel[];
  channelId: string;
  channelModalOpen: boolean;
  channelDraftName: string;
  channelDraftLang: string;
  hideStarred: boolean;
  hideIgnored: boolean;
  ignoredIds: string[];

  notesByRepo: Record<string, string>;
  listsByRepo: Record<string, string[]>;

  repoDetails: Map<string, RepoDetailClient>;
  repoDetailLoading: Set<string>;
  repoDetailError: Map<string, string>;

  codeDirPath: string;
  codeDirEntries: Array<{ path: string; name: string; kind: 'dir' | 'file'; size?: string }>;
  codeDirLoading: boolean;
  codeActiveFile: RepoFileClient | undefined;
  codeFileLoading: boolean;
  codeFileError: string | null;

  ownerDetails: Map<string, OwnerDetailClient>;
  ownerLoading: Set<string>;
  ownerError: Map<string, string>;

  toastText: string | null;
  accountLoading: boolean;
  accountLive: boolean;
  accountError: string | null;
  viewer: ViewerProfile | null;
  notificationsNote: string | null;
}

function fmtDays(c: Copy, d: number): string {
  if (d === 0) return c.today;
  if (d === 1) return c.yesterday;
  if (d < 30) return c.daysAgo(d);
  if (d < 365) return c.monthsAgo(Math.floor(d / 30));
  return c.yearsAgo(Math.floor(d / 365));
}

function buildPageButtons(page: number, totalPages: number): Array<number | 'ellipsis'> {
  if (totalPages <= 7) return Array.from({ length: totalPages }, (_, i) => i + 1);
  const items: Array<number | 'ellipsis'> = [1];
  const left = Math.max(2, page - 1);
  const right = Math.min(totalPages - 1, page + 1);
  if (left > 2) items.push('ellipsis');
  for (let i = left; i <= right; i++) items.push(i);
  if (right < totalPages - 1) items.push('ellipsis');
  items.push(totalPages);
  return items;
}

async function boot(bridge: BridgeConnection): Promise<void> {
  let c = pickCopy(bridge.context.locale);

  const state: AppState = {
    isDark: bridge.theme.scheme === 'dark',
    route: { kind: 'home' },
    backStack: [],
    forwardStack: [],
    repoSubTab: 'readme',
    issueFilter: 'open',
    tab: 'pulse',
    page: 1,
    search: '',
    syncedLabel: c.syncedNow,
    refreshing: false,

    repos: [],
    notifications: [],
    notifFilter: 'all',
    mutedRepos: [],

    starList: 'ALL',
    starLang: 'ALL',
    starHealth: 'all',
    starSort: 'starred',
    compareMode: false,
    selectedCompare: [],
    compareOpen: false,

    repoScope: 'all',

    discoverMode: 'feed',
    discoverWindow: 'week',
    discoverSourceFilter: 'all',
    feedLoading: false,
    feedError: null,
    feedLive: false,
    feedFromCache: false,
    feedSources: null,
    liveRepos: [],

    channels: DEFAULT_CHANNELS.map((ch) => ({ ...ch, langs: [...ch.langs] })),
    channelId: DEFAULT_CHANNELS[0]!.id,
    channelModalOpen: false,
    channelDraftName: '',
    channelDraftLang: 'Go',
    hideStarred: false,
    hideIgnored: true,
    ignoredIds: [],

    notesByRepo: {},
    listsByRepo: {},

    repoDetails: new Map(),
    repoDetailLoading: new Set(),
    repoDetailError: new Map(),

    codeDirPath: '',
    codeDirEntries: [],
    codeDirLoading: false,
    codeActiveFile: undefined,
    codeFileLoading: false,
    codeFileError: null,

    ownerDetails: new Map(),
    ownerLoading: new Set(),
    ownerError: new Map(),

    toastText: null,
    accountLoading: true,
    accountLive: false,
    accountError: null,
    viewer: null,
    notificationsNote: null,
  };

  const applyScheme = ({ scheme }: { scheme: string }) => {
    const dark = scheme === 'dark';
    state.isDark = dark;
    document.documentElement.classList.toggle('dark', dark);
    paint();
  };
  document.documentElement.classList.toggle('dark', state.isDark);
  bridge.on('theme', applyScheme);
  bridge.on('context', (ctx) => {
    c = pickCopy(ctx.locale);
    paint();
  });

  let toastTimer: number | undefined;
  const notify = (text: string) => {
    state.toastText = text;
    paint();
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      state.toastText = null;
      paint();
    }, 2200);
  };

  const openExternal = (url: string) => {
    void bridge.call('navigation.openExternal', { url }).catch(() => notify(url));
  };

  const copyText = (text: string) => {
    void navigator.clipboard?.writeText(text).catch(() => {});
    notify(c.copied);
  };

  const proxyImage: ProxyImageFn = async (params) => {
    try {
      const res = await bridge.call('plugin.query', {
        id: 'riffet.github/proxy-image',
        params: params as Record<string, string>,
      }) as { dataUrl?: string } | null;
      return res?.dataUrl ?? null;
    } catch {
      return null;
    }
  };

  const persistPrefs = (patch: Record<string, unknown>) => {
    void bridge.call('commands.execute', {
      id: 'riffet.github/save-prefs',
      args: { patch: JSON.stringify(patch) },
    }).catch(() => {});
  };

  const noteTimers = new Map<string, number>();
  const scheduleNoteSave = (repoId: string, text: string) => {
    const key = repoId.toLowerCase();
    state.notesByRepo[key] = text;
    const repo = findRepo(repoId);
    if (repo) repo.note = text;
    paint();
    window.clearTimeout(noteTimers.get(key));
    noteTimers.set(key, window.setTimeout(() => {
      noteTimers.delete(key);
      persistPrefs({ noteRepoId: key, noteText: text });
    }, 450));
  };

  const toggleRepoList = (repoId: string, listName: string) => {
    const key = repoId.toLowerCase();
    const current = state.listsByRepo[key] ?? [];
    const next = current.includes(listName) ? current.filter((x) => x !== listName) : [...current, listName];
    state.listsByRepo[key] = next;
    const repo = findRepo(repoId);
    if (repo) repo.lists = [...next];
    paint();
    persistPrefs({ listsRepoId: key, listsValue: next });
  };

  const findRepo = (id: string): RepoItem | undefined => {
    const lower = id.toLowerCase();
    return state.repos.find((r) => r.id.toLowerCase() === lower)
      ?? state.liveRepos.find((r) => r.id.toLowerCase() === lower);
  };

  const applyPrefsToRepos = () => {
    for (const r of [...state.repos, ...state.liveRepos]) {
      const key = r.id.toLowerCase();
      if (state.notesByRepo[key] !== undefined) r.note = state.notesByRepo[key]!;
      if (state.listsByRepo[key] !== undefined) r.lists = [...state.listsByRepo[key]!];
    }
  };

  const loadPrefs = async () => {
    try {
      const saved = await bridge.call('plugin.query', { id: 'riffet.github/prefs', params: {} }) as UserPrefsClient | null;
      if (!saved) return;
      state.notesByRepo = { ...(saved.notes ?? {}) };
      state.listsByRepo = { ...(saved.lists ?? {}) };
      state.mutedRepos = [...(saved.mutedRepos ?? [])];
      state.ignoredIds = [...(saved.ignoredIds ?? [])];
      if (saved.channels?.length) {
        state.channels = [
          ...DEFAULT_CHANNELS.map((ch) => ({ ...ch, langs: [...ch.langs] })),
          ...saved.channels.filter((ch) => !DEFAULT_CHANNELS.some((d) => d.id === ch.id)),
        ];
      }
      applyPrefsToRepos();
      paint();
    } catch {
      // ignore if prefs unavailable
    }
  };

  const loadRepoDetail = async (repoId: string, force = false) => {
    const key = repoId.toLowerCase();
    if (!force && state.repoDetails.has(key)) return;
    if (state.repoDetailLoading.has(key)) return;
    state.repoDetailLoading.add(key);
    state.repoDetailError.delete(key);
    paint();
    try {
      const payload = await bridge.call('plugin.query', {
        id: 'riffet.github/repo-detail',
        params: { repoId, ...(force ? { force: '1' } : {}) },
      }) as RepoDetailClient;
      state.repoDetails.set(key, payload);
      if (state.route.kind === 'repo' && state.route.repoId.toLowerCase() === key && !state.codeDirPath) {
        state.codeDirEntries = payload.files;
      }
    } catch (err) {
      state.repoDetailError.set(key, err instanceof Error ? err.message : String(err));
    } finally {
      state.repoDetailLoading.delete(key);
      paint();
    }
  };

  const browseRepoDir = async (repoId: string, path: string) => {
    const key = repoId.toLowerCase();
    const branch = state.repoDetails.get(key)?.repo?.branch ?? findRepo(repoId)?.branch;
    state.codeDirPath = path;
    if (!path && state.repoDetails.get(key)?.files.length) {
      state.codeDirEntries = state.repoDetails.get(key)!.files;
      state.codeDirLoading = false;
      paint();
      return;
    }
    state.codeDirLoading = true;
    paint();
    try {
      const res = await bridge.call('plugin.query', {
        id: 'riffet.github/repo-file',
        params: { repoId, path, ...(branch ? { ref: branch } : {}) },
      }) as RepoFileClient;
      if (res.kind === 'dir') {
        state.codeDirEntries = res.entries ?? [];
      } else {
        state.codeActiveFile = res;
      }
    } catch (err) {
      state.codeFileError = err instanceof Error ? err.message : String(err);
    } finally {
      state.codeDirLoading = false;
      paint();
    }
  };

  const openRepoFile = async (repoId: string, path: string) => {
    const key = repoId.toLowerCase();
    const branch = state.repoDetails.get(key)?.repo?.branch ?? findRepo(repoId)?.branch;
    state.codeFileLoading = true;
    state.codeFileError = null;
    paint();
    try {
      const res = await bridge.call('plugin.query', {
        id: 'riffet.github/repo-file',
        params: { repoId, path, ...(branch ? { ref: branch } : {}) },
      }) as RepoFileClient;
      if (res.kind === 'dir') {
        state.codeDirPath = res.path;
        state.codeDirEntries = res.entries ?? [];
      } else {
        state.codeActiveFile = res;
        // Also align left directory pane to parent dir if navigated via README link.
        const parentDir = path.includes('/') ? path.split('/').slice(0, -1).join('/') : '';
        if (parentDir !== state.codeDirPath) {
          void browseRepoDir(repoId, parentDir);
        }
      }
    } catch (err) {
      state.codeFileError = err instanceof Error ? err.message : String(err);
    } finally {
      state.codeFileLoading = false;
      paint();
    }
  };

  const loadOwnerDetail = async (owner: string) => {
    const key = owner.toLowerCase();
    if (state.ownerDetails.has(key) || state.ownerLoading.has(key)) return;
    state.ownerLoading.add(key);
    state.ownerError.delete(key);
    paint();
    try {
      const payload = await bridge.call('plugin.query', {
        id: 'riffet.github/owner',
        params: { owner },
      }) as OwnerDetailClient;
      state.ownerDetails.set(key, payload);
    } catch (err) {
      state.ownerError.set(key, err instanceof Error ? err.message : String(err));
    } finally {
      state.ownerLoading.delete(key);
      paint();
    }
  };

  const syncOverscrollLock = () => {
    const lock = state.route.kind !== 'home' || state.backStack.length > 0 || state.forwardStack.length > 0;
    document.documentElement.classList.toggle('gh-lock-overscroll-x', lock);
  };

  const applyRouteState = (next: Route, subTab: RepoSubTab, targetScroll: number) => {
    const sameRoute = routeKey(state.route) === routeKey(next);
    state.route = next;
    if (next.kind === 'repo') {
      state.repoSubTab = subTab;
      if (!sameRoute) {
        state.issueFilter = 'open';
        const detail = state.repoDetails.get(next.repoId.toLowerCase());
        state.codeDirPath = '';
        state.codeDirEntries = detail?.files ?? [];
        state.codeDirLoading = false;
        state.codeActiveFile = undefined;
        state.codeFileLoading = false;
        state.codeFileError = null;
        void loadRepoDetail(next.repoId, false);
      } else if (subTab === 'code' && !state.codeDirPath) {
        const detail = state.repoDetails.get(next.repoId.toLowerCase());
        if (detail?.files.length) state.codeDirEntries = detail.files;
      }
    } else if (next.kind === 'owner' && !sameRoute) {
      void loadOwnerDetail(next.owner);
    }

    syncOverscrollLock();
    paint();
    window.requestAnimationFrame(() => {
      document.getElementById('gh-scroll')?.scrollTo?.(0, targetScroll);
    });
  };

  const navigate = (next: Route, subTab: RepoSubTab = 'readme') => {
    const scrollTop = document.getElementById('gh-scroll')?.scrollTop ?? 0;
    state.backStack = [...state.backStack, { route: state.route, subTab: state.repoSubTab, scrollTop }];
    state.forwardStack = [];
    applyRouteState(next, subTab, 0);
  };

  const goBack = (): boolean => {
    if (state.backStack.length === 0) {
      if (state.route.kind !== 'home') {
        applyRouteState({ kind: 'home' }, 'readme', 0);
        return true;
      }
      return false;
    }
    const prev = state.backStack[state.backStack.length - 1]!;
    const currentScroll = document.getElementById('gh-scroll')?.scrollTop ?? 0;
    state.backStack = state.backStack.slice(0, -1);
    state.forwardStack = [...state.forwardStack, { route: state.route, subTab: state.repoSubTab, scrollTop: currentScroll }];
    applyRouteState(prev.route, prev.subTab, prev.scrollTop);
    return true;
  };

  const goForward = (): boolean => {
    if (state.forwardStack.length === 0) return false;
    const next = state.forwardStack[state.forwardStack.length - 1]!;
    const currentScroll = document.getElementById('gh-scroll')?.scrollTop ?? 0;
    state.forwardStack = state.forwardStack.slice(0, -1);
    state.backStack = [...state.backStack, { route: state.route, subTab: state.repoSubTab, scrollTop: currentScroll }];
    applyRouteState(next.route, next.subTab, next.scrollTop);
    return true;
  };

  // Dedicated lightweight DOM overlay for 60fps trackpad/touch swipe feedback without React re-renders.
  const swipePill = document.createElement('div');
  swipePill.className = 'gh-swipe-pill is-left';
  swipePill.setAttribute('aria-hidden', 'true');
  document.body.append(swipePill);

  const showSwipePill = (dir: 'back' | 'forward', progress: number) => {
    const clamped = Math.max(0, Math.min(1, progress));
    swipePill.className = `gh-swipe-pill ${dir === 'back' ? 'is-left' : 'is-right'}${clamped >= 1 ? ' is-ready' : ''}`;
    swipePill.textContent = dir === 'back' ? `← ${c.back}` : '前进 →';
    const offset = dir === 'back' ? -16 + clamped * 16 : 16 - clamped * 16;
    swipePill.style.opacity = clamped > 0.08 ? String(Math.min(1, clamped * 1.15)) : '0';
    swipePill.style.transform = `translate3d(${offset.toFixed(1)}px, -50%, 0)`;
  };

  const hideSwipePill = () => {
    swipePill.style.opacity = '0';
  };

  const hasScrollableHorizontalAncestor = (target: EventTarget | null, dir: 'back' | 'forward'): boolean => {
    let el = target instanceof Element ? target : null;
    while (el && el !== document.body && el !== document.documentElement) {
      if (el.scrollWidth > el.clientWidth + 2) {
        const style = window.getComputedStyle(el);
        const ox = style.overflowX;
        if (ox === 'auto' || ox === 'scroll') {
          if (dir === 'back' && el.scrollLeft > 1) return true;
          if (dir === 'forward' && el.scrollLeft + el.clientWidth < el.scrollWidth - 2) return true;
        }
      }
      el = el.parentElement;
    }
    return false;
  };

  // Trackpad two-finger horizontal swipe (back / forward).
  let wheelAcc = 0;
  let wheelResetTimer: number | undefined;
  let gestureCooldownUntil = 0;
  const SWIPE_THRESHOLD = 110;

  window.addEventListener('wheel', (event) => {
    if (event.ctrlKey || Date.now() < gestureCooldownUntil) return;
    if (Math.abs(event.deltaX) <= Math.abs(event.deltaY) * 1.35 || Math.abs(event.deltaX) < 2) {
      if (Math.abs(event.deltaY) > 10 && wheelAcc !== 0) {
        wheelAcc = 0;
        hideSwipePill();
      }
      return;
    }

    const canBack = state.route.kind !== 'home' || state.backStack.length > 0;
    const canForward = state.forwardStack.length > 0;
    const dir: 'back' | 'forward' = event.deltaX < 0 ? 'back' : 'forward';

    if ((dir === 'back' && !canBack) || (dir === 'forward' && !canForward)) {
      wheelAcc = 0;
      hideSwipePill();
      return;
    }
    if (hasScrollableHorizontalAncestor(event.target, dir)) {
      wheelAcc = 0;
      hideSwipePill();
      return;
    }

    // Prevent browser edge overscroll while accumulating our in-plugin swipe.
    event.preventDefault();
    if ((wheelAcc < 0 && event.deltaX > 0) || (wheelAcc > 0 && event.deltaX < 0)) {
      wheelAcc = 0;
    }
    wheelAcc += event.deltaX;
    window.clearTimeout(wheelResetTimer);
    wheelResetTimer = window.setTimeout(() => {
      wheelAcc = 0;
      hideSwipePill();
    }, 220);

    const progress = Math.abs(wheelAcc) / SWIPE_THRESHOLD;
    showSwipePill(dir, progress);

    if (Math.abs(wheelAcc) >= SWIPE_THRESHOLD) {
      wheelAcc = 0;
      window.clearTimeout(wheelResetTimer);
      gestureCooldownUntil = Date.now() + 520;
      hideSwipePill();
      if (dir === 'back') goBack();
      else goForward();
    }
  }, { passive: false });

  // Touch left-edge swipe right to go back.
  let touchStartX = 0;
  let touchStartY = 0;
  let touchTracking = false;

  window.addEventListener('touchstart', (event) => {
    if (event.touches.length !== 1) return;
    const t = event.touches[0]!;
    const canBack = state.route.kind !== 'home' || state.backStack.length > 0;
    if (canBack && t.clientX <= 36) {
      touchStartX = t.clientX;
      touchStartY = t.clientY;
      touchTracking = true;
    } else {
      touchTracking = false;
    }
  }, { passive: true });

  window.addEventListener('touchmove', (event) => {
    if (!touchTracking || event.touches.length !== 1) return;
    const t = event.touches[0]!;
    const dx = t.clientX - touchStartX;
    const dy = Math.abs(t.clientY - touchStartY);
    if (dy > dx * 0.75 && dy > 16) {
      touchTracking = false;
      hideSwipePill();
      return;
    }
    if (dx > 12) showSwipePill('back', dx / 84);
  }, { passive: true });

  window.addEventListener('touchend', (event) => {
    if (!touchTracking) return;
    touchTracking = false;
    const t = event.changedTouches[0];
    hideSwipePill();
    if (t && t.clientX - touchStartX >= 76 && Math.abs(t.clientY - touchStartY) < 60) {
      goBack();
    }
  }, { passive: true });

  // Mouse side buttons (Back = 3, Forward = 4).
  window.addEventListener('mouseup', (event) => {
    if (event.button === 3 && (state.route.kind !== 'home' || state.backStack.length > 0)) {
      event.preventDefault();
      goBack();
    } else if (event.button === 4 && state.forwardStack.length > 0) {
      event.preventDefault();
      goForward();
    }
  });

  const matchesSearch = (repo: RepoItem) => {
    const q = state.search.trim().toLowerCase();
    if (!q) return true;
    return [repo.id, repo.desc, repo.lang, repo.note, ...repo.lists, ...repo.topics].join(' ').toLowerCase().includes(q);
  };

  const getFilteredStars = () =>
    state.repos
      .filter((r) => r.starred)
      .filter((r) => state.starList === 'ALL' || r.lists.includes(state.starList))
      .filter((r) => state.starLang === 'ALL' || r.lang === state.starLang)
      .filter((r) => {
        if (state.starHealth === 'fresh') return Boolean(r.latestRelease && r.latestRelease.daysAgo <= 30);
        if (state.starHealth === 'stale') return r.pushedDays > 365 && !r.archived;
        if (state.starHealth === 'archived') return r.archived;
        return true;
      })
      .filter(matchesSearch)
      .sort((a, b) => {
        if (state.starSort === 'stars') return b.stars - a.stars;
        if (state.starSort === 'pushed') return a.pushedDays - b.pushedDays;
        return (b.starredAt ?? '').localeCompare(a.starredAt ?? '');
      });

  const getFilteredRepos = () =>
    state.repos
      .filter((r) => r.mine)
      .filter((r) => state.repoScope === 'all' || r.scope === state.repoScope)
      .filter(matchesSearch)
      .sort((a, b) => a.pushedDays - b.pushedDays);

  const loadDiscoverFeed = async (windowKey: 'day' | 'week' | 'month', force = false) => {
    state.feedLoading = true;
    state.feedError = null;
    paint();
    try {
      const payload = await bridge.call('plugin.query', {
        id: 'riffet.github/discover',
        params: { window: windowKey, ...(force ? { force: '1' } : {}) },
      }) as DiscoverFeedPayload;

      if (payload && Array.isArray(payload.items)) {
        const localById = new Map(state.repos.map((r) => [r.id.toLowerCase(), r]));
        state.liveRepos = payload.items.map((item) => {
          const key = item.id.toLowerCase();
          const existing = localById.get(key);
          return {
            id: item.id,
            owner: item.owner,
            name: item.name,
            desc: item.desc || existing?.desc || '',
            lang: item.lang || existing?.lang || '',
            stars: item.stars || existing?.stars || 0,
            forks: item.forks || existing?.forks || 0,
            issues: item.openIssues ?? existing?.issues ?? 0,
            license: item.license || existing?.license || '—',
            pushedDays: existing?.pushedDays ?? 0,
            starredAt: existing?.starredAt ?? null,
            ...(existing?.latestRelease ? { latestRelease: existing.latestRelease } : {}),
            starred: existing?.starred ?? false,
            mine: existing?.mine ?? false,
            scope: existing?.scope ?? null,
            visibility: 'public',
            branch: existing?.branch ?? 'main',
            archived: false,
            lists: state.listsByRepo[key] ?? existing?.lists ?? [],
            note: state.notesByRepo[key] ?? existing?.note ?? '',
            topics: item.topics ?? existing?.topics ?? [],
            url: item.url,
            markColor: existing?.markColor ?? hashColor(item.owner),
            ...(item.avatarUrl ? { avatarUrl: item.avatarUrl } : existing?.avatarUrl ? { avatarUrl: existing.avatarUrl } : {}),
            sources: item.sources,
            discussions: item.discussions,
            ...(item.periodStars ? { periodStars: item.periodStars } : {}),
            score: item.score,
          };
        });
        state.feedSources = payload.sources;
        state.feedFromCache = payload.fromCache;
        state.feedLive = state.liveRepos.length > 0;
        if (force) notify(`已刷新发现 Feed（${state.liveRepos.length} 条）`);
      }
    } catch (err) {
      state.feedError = err instanceof Error ? err.message : String(err);
    } finally {
      state.feedLoading = false;
      paint();
    }
  };

  const getFilteredDiscover = () => {
    let list: RepoItem[] = state.liveRepos;
    if (state.discoverMode === 'rising') {
      list = list.filter((r) => r.sources?.includes('search'));
    } else if (state.discoverMode === 'trending') {
      list = list.filter((r) => r.sources?.includes('trending'));
    } else if (state.discoverMode === 'channel') {
      const ch = state.channels.find((x) => x.id === state.channelId) ?? state.channels[0];
      if (ch) {
        const pool = [...state.liveRepos, ...state.repos.filter((r) => !state.liveRepos.some((l) => l.id.toLowerCase() === r.id.toLowerCase()))];
        list = pool.filter((r) => {
          const langOk = !ch.langs.length || ch.langs.includes(r.lang);
          const qOk = !ch.query || `${r.id} ${r.desc} ${r.topics.join(' ')}`.toLowerCase().includes(ch.query.toLowerCase());
          return langOk && qOk;
        });
      }
    } else if (state.discoverSourceFilter !== 'all') {
      list = list.filter((r) => r.sources?.includes(state.discoverSourceFilter as FeedSourceKey));
    }
    if (state.hideStarred) list = list.filter((r) => !r.starred);
    if (state.hideIgnored) list = list.filter((r) => !state.ignoredIds.includes(r.id));
    const filtered = list.filter(matchesSearch);
    if (state.discoverMode === 'feed') {
      return filtered.sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || b.stars - a.stars);
    }
    if (state.discoverMode === 'trending') {
      return filtered.sort((a, b) => (b.periodStars ?? 0) - (a.periodStars ?? 0));
    }
    return filtered.sort((a, b) => b.stars - a.stars);
  };

  const paginate = <T,>(items: T[]) => {
    const totalPages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
    if (state.page > totalPages) state.page = totalPages;
    const start = (state.page - 1) * PAGE_SIZE;
    return { slice: items.slice(start, start + PAGE_SIZE), total: items.length, totalPages, page: state.page };
  };

  const loadAccount = async (force = false) => {
    state.accountLoading = true;
    state.accountError = null;
    paint();
    try {
      const payload = await bridge.call('plugin.query', {
        id: 'riffet.github/account',
        params: force ? { force: '1' } : {},
      }) as AccountOverviewClient;

      if (!payload || !payload.available || !payload.viewer) {
        state.accountLive = false;
        state.accountError = payload?.reason ?? '未检测到已登录的 GitHub CLI (gh)';
        return;
      }

      const relByRepo = new Map(payload.releases.map((rel) => [rel.repoId.toLowerCase(), rel]));
      const mergedMap = new Map<string, RepoItem>();

      const toRepoItem = (raw: AccountOverviewClient['starred'][number]): RepoItem => {
        const key = raw.id.toLowerCase();
        const rel = relByRepo.get(key);
        return {
          id: raw.id,
          owner: raw.owner,
          name: raw.name,
          desc: raw.desc,
          lang: raw.lang,
          stars: raw.stars,
          forks: raw.forks,
          issues: raw.issues,
          license: raw.license,
          pushedDays: raw.pushedDays,
          starredAt: raw.starredAt,
          ...(rel ? { latestRelease: { version: rel.version, daysAgo: rel.daysAgo, summary: rel.summary, url: rel.url } } : {}),
          starred: raw.starred,
          mine: raw.mine,
          scope: raw.scope,
          visibility: raw.visibility,
          branch: raw.branch,
          archived: raw.archived,
          lists: state.listsByRepo[key] ?? [],
          note: state.notesByRepo[key] ?? '',
          topics: raw.topics,
          ...(raw.homepage ? { homepage: raw.homepage } : {}),
          url: raw.url,
          markColor: hashColor(raw.owner),
          ...(raw.avatarUrl ? { avatarUrl: raw.avatarUrl } : {}),
        };
      };

      for (const r of payload.starred) mergedMap.set(r.id.toLowerCase(), toRepoItem(r));
      for (const r of payload.repos) {
        const key = r.id.toLowerCase();
        const prev = mergedMap.get(key);
        if (prev) {
          prev.mine = true;
          prev.scope = r.scope;
          prev.visibility = r.visibility;
        } else {
          mergedMap.set(key, toRepoItem(r));
        }
      }

      state.viewer = payload.viewer;
      state.repos = [...mergedMap.values()];
      state.notifications = payload.notifications;
      state.notificationsNote = payload.notificationsNote ?? null;
      state.accountLive = true;
      const d = new Date(payload.fetchedAt);
      state.syncedLabel = c.syncedAt(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`);
      if (force) notify(`已同步 @${payload.viewer.login}`);
    } catch (err) {
      state.accountError = err instanceof Error ? err.message : String(err);
    } finally {
      state.accountLoading = false;
      paint();
    }
  };

  const toggleStar = (id: string) => {
    const lower = id.toLowerCase();
    const r = findRepo(id);
    const detail = state.repoDetails.get(lower);
    const nextStarred = !(r?.starred ?? false);
    const applyLocal = (val: boolean) => {
      const delta = val ? 1 : -1;
      for (const list of [state.repos, state.liveRepos]) {
        const target = list.find((x) => x.id.toLowerCase() === lower);
        if (target) {
          if (target.starred !== val) target.stars = Math.max(0, target.stars + delta);
          target.starred = val;
          if (val && !target.starredAt) target.starredAt = new Date().toISOString().slice(0, 10);
        }
      }
      if (detail?.repo) {
        detail.repo.stars = Math.max(0, detail.repo.stars + delta);
      }
      if (state.viewer) state.viewer.starsCount = Math.max(0, state.viewer.starsCount + delta);
    };
    applyLocal(nextStarred);
    notify(nextStarred ? c.toastStarred(id) : c.toastUnstarred(id));
    if (state.accountLive) {
      void bridge.call('commands.execute', {
        id: 'riffet.github/star',
        args: { repoId: id, starred: nextStarred },
      }).catch((err) => {
        applyLocal(!nextStarred);
        notify(`操作失败：${err instanceof Error ? err.message : String(err)}`);
      });
    }
  };

  const markNotifRead = (n: NotifItem) => {
    if (n.read) return;
    n.read = true;
    paint();
    if (state.accountLive) {
      void bridge.call('commands.execute', {
        id: 'riffet.github/read-notification',
        args: { threadId: n.id },
      }).catch(() => {});
    }
  };

  const markAllNotifsRead = () => {
    state.notifications.forEach((n) => { n.read = true; });
    notify(c.toastReadAll);
    if (state.accountLive) {
      void bridge.call('commands.execute', {
        id: 'riffet.github/read-notification',
        args: { all: true },
      }).catch(() => {});
    }
  };

  const renderPager = (total: number, page: number, totalPages: number) => {
    if (total <= PAGE_SIZE) return null;
    const items = buildPageButtons(page, totalPages);
    const goPage = (n: number) => {
      state.page = n;
      paint();
      document.getElementById('gh-scroll')?.scrollTo?.(0, 0);
    };
    return (
      <div className="gh-pager">
        <span>共 {total} 条 · 第 {page} / {totalPages} 页</span>
        <div className="gh-row-actions">
          <Button size="xs" variant="secondary" disabled={page <= 1} onClick={() => goPage(Math.max(1, page - 1))}>
            上一页
          </Button>
          {items.map((item, idx) =>
            item === 'ellipsis' ? (
              <span key={`el-${idx}`} className="gh-meta" style={{ padding: '0 4px' }}>…</span>
            ) : (
              <Button key={item} size="xs" variant={item === page ? 'primary' : 'ghost'} onClick={() => goPage(item)}>
                {String(item)}
              </Button>
            ),
          )}
          <Button size="xs" variant="secondary" disabled={page >= totalPages} onClick={() => goPage(Math.min(totalPages, page + 1))}>
            下一页
          </Button>
        </div>
      </div>
    );
  };

  const renderDirectJumpBanner = () => {
    const q = state.search.trim();
    if (!REPO_SLUG_RE.test(q)) return null;
    return (
      <div className="gh-direct-jump">
        <span className="gh-meta" style={{ fontFamily: 'var(--riffet-font-mono)', color: 'var(--fg)' }}>{q}</span>
        <Button size="xs" variant="primary" onClick={() => navigate({ kind: 'repo', repoId: q })}>
          打开仓库
        </Button>
      </div>
    );
  };

  const renderRepoRow = (
    repo: RepoItem,
    opts: { selectable?: boolean; showLists?: boolean; showVisibility?: boolean; showGain?: boolean; showIgnore?: boolean } = {},
  ) => {
    const checked = state.selectedCompare.includes(repo.id);
    const latestRel = repo.latestRelease;

    return (
      <div
        key={repo.id}
        className={`gh-flat-row ${repo.archived ? 'is-dim' : ''}`}
        onClick={() => navigate({ kind: 'repo', repoId: repo.id })}
      >
        {opts.selectable && state.compareMode && (
          <div style={{ paddingTop: 6 }} onClick={(e) => e.stopPropagation()}>
            <Checkbox
              checked={checked}
              aria-label={repo.id}
              onCheckedChange={(val) => {
                if (val) {
                  if (state.selectedCompare.length >= 4) { notify(c.toastMaxCompare); return; }
                  state.selectedCompare = [...state.selectedCompare, repo.id];
                } else {
                  state.selectedCompare = state.selectedCompare.filter((x) => x !== repo.id);
                }
                paint();
              }}
            />
          </div>
        )}

        <button
          type="button"
          className="gh-link-reset"
          aria-label={repo.owner}
          onClick={(e) => { e.stopPropagation(); navigate({ kind: 'owner', owner: repo.owner }); }}
        >
          <OwnerAvatar owner={repo.owner} colorIndex={repo.markColor} size="md" avatarUrl={repo.avatarUrl} />
        </button>

        <div className="gh-row-body">
          <div className="gh-row-title-line">
            <span className="gh-repo-title">
              <button
                type="button"
                className="gh-link-reset gh-repo-owner"
                onClick={(e) => { e.stopPropagation(); navigate({ kind: 'owner', owner: repo.owner }); }}
              >
                {repo.owner}
              </button>
              <span className="gh-repo-owner"> / </span>
              <span>{repo.name}</span>
            </span>
            {opts.showVisibility && repo.visibility === 'private' && <Badge>{c.privateBadge}</Badge>}
            {repo.archived && <Badge tone="danger">{c.archived}</Badge>}
            {!repo.archived && repo.pushedDays > 365 && <Badge tone="warning">{c.stale}</Badge>}
            {!repo.archived && latestRel && latestRel.daysAgo <= 30 && <Badge tone="success">{latestRel.version}</Badge>}
            {opts.showLists && repo.lists.slice(0, 3).map((l) => <Badge key={l}>{l}</Badge>)}
            {opts.showGain && repo.starred && <Badge tone="warning">{c.starredBadge}</Badge>}
          </div>

          {repo.desc && <p className="gh-row-desc">{repo.desc}</p>}

          <div className="gh-row-meta">
            {repo.lang && <LanguageDot lang={repo.lang} />}
            <span>★ {formatCompact(repo.stars)}</span>
            {repo.forks > 0 && <span>Fork {formatCompact(repo.forks)}</span>}
            {opts.showGain && repo.periodStars ? (
              <span className="gh-src-pill gh-src-pill-multi">
                +{formatCompact(repo.periodStars)} {state.discoverWindow === 'day' ? c.day : state.discoverWindow === 'month' ? c.month : c.week}
              </span>
            ) : null}
            {opts.showGain && repo.sources && repo.sources.length > 0 ? (
              <span className="gh-src-bar" onClick={(e) => e.stopPropagation()}>
                {repo.sources.length >= 2 && <span className="gh-src-pill gh-src-pill-multi">{repo.sources.length} 源</span>}
                {repo.sources.includes('trending') && <span className="gh-src-pill">Trending</span>}
                {repo.sources.includes('search') && <span className="gh-src-pill">新星</span>}
                {repo.discussions?.slice(0, 2).map((d) => (
                  <button
                    key={d.url}
                    type="button"
                    className="gh-src-pill gh-src-pill-btn"
                    title={d.title}
                    onClick={() => openExternal(d.url)}
                  >
                    {d.source === 'hn' ? `HN ${d.points} pts ↗` : `Lobsters ${d.points} ↗`}
                  </button>
                ))}
              </span>
            ) : (
              <span>{fmtDays(c, repo.pushedDays)}</span>
            )}
            {repo.license && repo.license !== '—' && <span>{repo.license}</span>}
          </div>

          {repo.note && <div className="gh-note-inline">{repo.note}</div>}
        </div>

        <div className="gh-row-right" onClick={(e) => e.stopPropagation()}>
          <div className="gh-row-actions">
            {opts.showIgnore && (
              <Button
                size="xs"
                variant="ghost"
                onClick={() => {
                  state.ignoredIds = [...new Set([...state.ignoredIds, repo.id])];
                  persistPrefs({ ignoredIds: state.ignoredIds });
                  notify(c.toastIgnored(repo.id));
                }}
              >
                {c.ignore}
              </Button>
            )}
            <Button size="xs" variant={repo.starred ? 'secondary' : 'ghost'} onClick={() => toggleStar(repo.id)}>
              {repo.starred ? `★ ${c.starred}` : `☆ ${c.star}`}
            </Button>
          </div>
        </div>
      </div>
    );
  };

  const renderHomeBody = () => {
    if (state.tab === 'pulse') {
      const q = state.search.trim().toLowerCase();
      const notifs = state.notifications
        .filter((n) => !state.mutedRepos.includes(n.repoId))
        .filter((n) => state.notifFilter === 'all' || n.kind === state.notifFilter)
        .filter((n) => !q || `${n.repoId} ${n.title} ${n.sub}`.toLowerCase().includes(q));
      const releases = state.repos
        .filter((r) => (r.starred || r.mine) && r.latestRelease && r.latestRelease.daysAgo <= 30)
        .filter(matchesSearch)
        .sort((a, b) => (a.latestRelease?.daysAgo ?? 999) - (b.latestRelease?.daysAgo ?? 999));
      const pagedNotifs = paginate(notifs);

      const heroLogin = state.viewer?.login ?? (state.accountLoading ? '…' : '未登录');
      const heroName = state.viewer?.name ?? 'GitHub';
      const heroAvatar = state.viewer?.avatarUrl;

      return (
        <div className="gh-container">
          {renderDirectJumpBanner()}

          <section className="gh-hero gh-enter">
            <div className="gh-hero-left">
              <button
                type="button"
                className="gh-link-reset gh-profile-row"
                onClick={() => { if (state.viewer) navigate({ kind: 'owner', owner: state.viewer.login }); }}
              >
                <OwnerAvatar owner={heroLogin} colorIndex={1} size="lg" avatarUrl={heroAvatar} />
                <div>
                  <div className="gh-profile-name">{heroName}</div>
                  <div className="gh-profile-handle">
                    {state.viewer ? `@${state.viewer.login} · github.com` : (state.accountError || '')}
                  </div>
                </div>
              </button>
              <div className="gh-kpi-row">
                <div>
                  <div className="gh-kpi-primary">{(state.viewer?.yearCommits ?? 0).toLocaleString()}</div>
                  <div className="gh-kpi-label">{c.yearCommits}</div>
                </div>
                <div>
                  <div className="gh-kpi-num">{state.viewer?.openPrs ?? 0}</div>
                  <div className="gh-kpi-label">{c.openPrs}</div>
                </div>
                <div>
                  <div className="gh-kpi-num">{state.viewer?.starsCount ?? state.repos.filter((r) => r.starred).length}</div>
                  <div className="gh-kpi-label">{c.starredTotal}</div>
                </div>
                <div>
                  <div className="gh-kpi-num">{state.viewer?.followers ?? 0}</div>
                  <div className="gh-kpi-label">{c.followers}</div>
                </div>
              </div>
            </div>
            {state.viewer?.heatmapLevels?.length ? (
              <ContributionHeatmap
                levels={state.viewer.heatmapLevels}
                counts={state.viewer.heatmapCounts}
                dates={state.viewer.heatmapDates}
                totalLabel={c.heatSummary(state.viewer.heatmapTotal)}
                lessLabel={c.less}
                moreLabel={c.more}
              />
            ) : null}
          </section>

          <div className="gh-grid-2">
            <section className="gh-section gh-enter">
              <div className="gh-section-head">
                <h2 className="gh-section-title">{c.notifications}</h2>
                <div className="gh-row-actions" style={{ flexWrap: 'wrap' }}>
                  <Segmented
                    size="xs"
                    value={state.notifFilter}
                    ariaLabel={c.notifications}
                    onChange={(v) => { state.notifFilter = v as 'all' | NotifKind; state.page = 1; paint(); }}
                    options={[
                      { value: 'all', label: c.all },
                      { value: 'review', label: 'Review' },
                      { value: 'ci', label: 'CI' },
                      { value: 'issue', label: 'Issue' },
                      { value: 'release', label: 'Release' },
                    ]}
                  />
                  {state.mutedRepos.length > 0 && (
                    <Button
                      size="xs"
                      variant="ghost"
                      onClick={() => {
                        state.mutedRepos = [];
                        persistPrefs({ mutedRepos: [] });
                        paint();
                      }}
                    >
                      {c.unmuteAll(state.mutedRepos.length)}
                    </Button>
                  )}
                  <Button size="xs" variant="ghost" onClick={markAllNotifsRead}>
                    {c.readAll}
                  </Button>
                </div>
              </div>

              <div className="gh-flat-list">
                {pagedNotifs.slice.length > 0 ? pagedNotifs.slice.map((n) => {
                  const tone = n.kind === 'ci' ? 'danger' : n.kind === 'review' ? 'accent' : n.kind === 'issue' ? 'warning' : 'success';
                  const label = n.kind === 'ci' ? 'CI' : n.kind === 'review' ? 'Review' : n.kind === 'issue' ? 'Issue' : 'Release';
                  const repo = findRepo(n.repoId);
                  const notifAvatar = n.avatarUrl || repo?.avatarUrl;
                  const targetTab: RepoSubTab = n.kind === 'release' ? 'releases' : n.kind === 'issue' ? 'issues' : 'prs';
                  return (
                    <div
                      key={n.id}
                      className={`gh-flat-row ${n.read ? 'is-dim' : ''}`}
                      onClick={() => {
                        markNotifRead(n);
                        navigate({ kind: 'repo', repoId: n.repoId }, targetTab);
                      }}
                    >
                      <button
                        type="button"
                        className="gh-link-reset"
                        onClick={(e) => { e.stopPropagation(); navigate({ kind: 'repo', repoId: n.repoId }); }}
                      >
                        <OwnerAvatar owner={repo?.owner ?? n.repoId.split('/')[0] ?? n.repoId} colorIndex={repo?.markColor ?? hashColor(n.repoId)} size="sm" avatarUrl={notifAvatar} />
                      </button>
                      <div className="gh-row-body">
                        <div className="gh-row-title-line">
                          <Badge tone={tone}>{label}</Badge>
                          <button
                            type="button"
                            className="gh-link-reset gh-meta"
                            onClick={(e) => { e.stopPropagation(); navigate({ kind: 'repo', repoId: n.repoId }); }}
                          >
                            {n.repoId}{n.subjectNumber ? ` #${n.subjectNumber}` : ''}
                          </button>
                        </div>
                        <div style={{ fontSize: 13, fontWeight: n.read ? 400 : 500, color: 'var(--fg)', lineHeight: '19px' }}>{n.title}</div>
                        <div className="gh-meta">{n.sub}</div>
                      </div>
                      <div className="gh-row-actions" onClick={(e) => e.stopPropagation()}>
                        <Button size="xs" variant="secondary" onClick={() => { markNotifRead(n); openExternal(n.url); }}>
                          GitHub ↗
                        </Button>
                        {!n.read && (
                          <Button size="xs" variant="ghost" onClick={() => markNotifRead(n)}>
                            {c.markRead}
                          </Button>
                        )}
                        <Button
                          size="xs"
                          variant="ghost"
                          onClick={() => {
                            state.mutedRepos = [...new Set([...state.mutedRepos, n.repoId])];
                            persistPrefs({ mutedRepos: state.mutedRepos });
                            notify(c.toastMuted(n.repoId));
                          }}
                        >
                          {c.mute}
                        </Button>
                      </div>
                    </div>
                  );
                }) : (
                  <div className="gh-empty-box">
                    {state.notificationsNote || (state.accountLoading ? <Spinner /> : c.emptyNotif)}
                  </div>
                )}
              </div>
              {renderPager(pagedNotifs.total, pagedNotifs.page, pagedNotifs.totalPages)}
            </section>

            <section className="gh-section gh-enter">
              <div className="gh-section-head">
                <h2 className="gh-section-title">{c.releases}</h2>
                <span className="gh-meta">{c.releasesMeta(releases.length)}</span>
              </div>
              <div className="gh-flat-list">
                {releases.slice(0, 12).map((repo) => {
                  const rel = repo.latestRelease!;
                  return (
                    <div
                      key={repo.id}
                      className="gh-flat-row"
                      onClick={() => navigate({ kind: 'repo', repoId: repo.id }, 'releases')}
                    >
                      <OwnerAvatar owner={repo.owner} colorIndex={repo.markColor} size="sm" avatarUrl={repo.avatarUrl} />
                      <div className="gh-row-body">
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                            <span style={{ fontWeight: 500, fontSize: 13 }}>{repo.name}</span>
                            <Badge tone="success">{rel.version}</Badge>
                          </div>
                          <span className="gh-meta">{fmtDays(c, rel.daysAgo)}</span>
                        </div>
                        {rel.summary && <p className="gh-row-desc gh-clamp-2">{rel.summary}</p>}
                      </div>
                    </div>
                  );
                })}
                {releases.length === 0 && (
                  <div className="gh-empty-box">
                    {state.accountLoading ? <Spinner /> : c.emptyReleases}
                  </div>
                )}
              </div>
            </section>
          </div>
        </div>
      );
    }

    if (state.tab === 'stars') {
      const starredAll = state.repos.filter((r) => r.starred);
      const langs = [...new Set(starredAll.map((r) => r.lang).filter(Boolean))].sort();
      const allRows = getFilteredStars();
      const paged = paginate(allRows);
      const staleCount = starredAll.filter((r) => r.pushedDays > 365 || r.archived).length;
      return (
        <div className="gh-container gh-enter">
          {renderDirectJumpBanner()}
          <div className="gh-toolbar">
            {(['ALL', ...ALL_LISTS] as const).map((item) => (
              <Button key={item} size="xs" variant={state.starList === item ? 'primary' : 'secondary'} onClick={() => { state.starList = item; state.page = 1; paint(); }}>
                {item === 'ALL' ? c.all : item}
              </Button>
            ))}
            <div className="gh-spacer" />
            <div className="gh-select-wrap">
              <Select
                value={state.starLang}
                label={c.language}
                onChange={(v) => { state.starLang = v; state.page = 1; paint(); }}
                options={[{ value: 'ALL', label: `${c.language}：${c.all}` }, ...langs.map((l) => ({ value: l, label: l }))]}
              />
            </div>
            <div className="gh-select-wrap">
              <Select
                value={state.starSort}
                label={c.sortStarred}
                onChange={(v) => { state.starSort = v as 'starred' | 'stars' | 'pushed'; state.page = 1; paint(); }}
                options={[
                  { value: 'starred', label: c.sortStarred },
                  { value: 'stars', label: c.sortStars },
                  { value: 'pushed', label: c.sortPushed },
                ]}
              />
            </div>
          </div>

          <div className="gh-toolbar">
            <Segmented
              size="xs"
              value={state.starHealth}
              ariaLabel={c.tabs.stars}
              onChange={(v) => { state.starHealth = v as HealthFilter; state.page = 1; paint(); }}
              options={[
                { value: 'all', label: c.healthAll(starredAll.length) },
                { value: 'fresh', label: c.healthFresh },
                { value: 'stale', label: c.healthStale },
                { value: 'archived', label: c.healthArchived },
              ]}
            />
            <div className="gh-spacer" />
            <Button
              size="xs"
              variant={state.compareMode ? 'primary' : 'secondary'}
              onClick={() => {
                state.compareMode = !state.compareMode;
                if (!state.compareMode) state.selectedCompare = [];
                paint();
              }}
            >
              {state.compareMode ? c.exitCompare : c.compareMode}
            </Button>
            {staleCount > 0 && <span className="gh-meta">{c.cleanupHint(staleCount)}</span>}
          </div>

          <div className="gh-flat-list">
            {paged.slice.length > 0 ? paged.slice.map((repo) => renderRepoRow(repo, { selectable: true, showLists: true })) : (
              state.accountLoading ? (
                <div className="gh-empty-box"><Spinner /></div>
              ) : (
                <EmptyState title={c.emptyTitle}>
                  <Button size="sm" variant="secondary" onClick={() => { state.search = ''; state.starList = 'ALL'; state.starLang = 'ALL'; state.starHealth = 'all'; state.page = 1; paint(); }}>
                    {c.emptyClear}
                  </Button>
                </EmptyState>
              )
            )}
          </div>
          {renderPager(paged.total, paged.page, paged.totalPages)}
        </div>
      );
    }

    if (state.tab === 'repos') {
      const allRows = getFilteredRepos();
      const paged = paginate(allRows);
      return (
        <div className="gh-container gh-enter">
          {renderDirectJumpBanner()}
          <div className="gh-toolbar">
            <Segmented
              size="xs"
              value={state.repoScope}
              ariaLabel={c.tabs.repos}
              onChange={(v) => { state.repoScope = v as RepoScope; state.page = 1; paint(); }}
              options={[
                { value: 'all', label: `${c.all} (${state.repos.filter((r) => r.mine).length})` },
                { value: 'owned', label: c.owned },
                { value: 'org', label: c.org },
              ]}
            />
          </div>
          <div className="gh-flat-list">
            {paged.slice.length > 0 ? paged.slice.map((repo) => renderRepoRow(repo, { showVisibility: true })) : (
              <div className="gh-empty-box">{state.accountLoading ? <Spinner /> : c.emptyTitle}</div>
            )}
          </div>
          {renderPager(paged.total, paged.page, paged.totalPages)}
        </div>
      );
    }

    // Discover tab
    const allRows = getFilteredDiscover();
    const paged = paginate(allRows);
    const sourceMeta: Array<[FeedSourceKey, string]> = [
      ['trending', 'Trending'],
      ['search', 'Search'],
      ['hn', 'HN'],
      ['lobsters', 'Lobsters'],
    ];
    return (
      <div className="gh-container gh-enter">
        {renderDirectJumpBanner()}
        <div className="gh-toolbar">
          <Segmented
            size="xs"
            value={state.discoverMode}
            ariaLabel={c.tabs.discover}
            onChange={(v) => { state.discoverMode = v as DiscoverMode; state.page = 1; paint(); }}
            options={[
              { value: 'feed', label: c.feedAll },
              { value: 'trending', label: c.trending },
              { value: 'rising', label: c.rising },
              { value: 'channel', label: c.channel },
            ]}
          />
          {state.discoverMode === 'channel' ? (
            <div className="gh-row-actions" style={{ flexWrap: 'wrap' }}>
              {state.channels.map((ch) => (
                <Button key={ch.id} size="xs" variant={state.channelId === ch.id ? 'primary' : 'secondary'} onClick={() => { state.channelId = ch.id; state.page = 1; paint(); }}>
                  {ch.name}
                </Button>
              ))}
              <Button
                size="xs"
                variant="ghost"
                onClick={() => {
                  state.channelDraftName = '';
                  state.channelDraftLang = 'Go';
                  state.channelModalOpen = true;
                  paint();
                }}
              >
                {`+ ${c.newChannel}`}
              </Button>
            </div>
          ) : (
            <Segmented
              size="xs"
              value={state.discoverWindow}
              ariaLabel={c.tabs.discover}
              onChange={(v) => {
                const nextWin = v as 'day' | 'week' | 'month';
                state.discoverWindow = nextWin;
                state.page = 1;
                void loadDiscoverFeed(nextWin, false);
              }}
              options={[
                { value: 'day', label: c.day },
                { value: 'week', label: c.week },
                { value: 'month', label: c.month },
              ]}
            />
          )}
          <div className="gh-spacer" />
          <label className="gh-toggle-label">
            <Switch checked={state.hideStarred} onCheckedChange={(v) => { state.hideStarred = v; state.page = 1; paint(); }} aria-label={c.hideStarred} />
            <span>{c.hideStarred}</span>
          </label>
          <label className="gh-toggle-label">
            <Switch checked={state.hideIgnored} onCheckedChange={(v) => { state.hideIgnored = v; state.page = 1; paint(); }} aria-label={c.hideIgnored} />
            <span>{c.hideIgnored}</span>
          </label>
        </div>

        {state.discoverMode === 'feed' && state.feedLive && (
          <div className="gh-src-bar">
            {([['all', '全部来源'], ...sourceMeta] as Array<[FeedSourceKey | 'all', string]>).map(([key, label]) => (
              <Button
                key={key}
                size="xs"
                variant={state.discoverSourceFilter === key ? 'primary' : 'secondary'}
                onClick={() => { state.discoverSourceFilter = key; state.page = 1; paint(); }}
              >
                {label}
              </Button>
            ))}
            {state.feedLoading && <span className="gh-meta">更新中…</span>}
          </div>
        )}

        <div className="gh-flat-list">
          {paged.slice.length > 0 ? paged.slice.map((repo) => renderRepoRow(repo, { showGain: true, showIgnore: true })) : (
            <div className="gh-empty-box">
              {state.feedLoading ? <Spinner /> : (state.feedError || c.emptyTitle)}
            </div>
          )}
        </div>

        {renderPager(paged.total, paged.page, paged.totalPages)}

        <div className="gh-source-foot">
          {state.feedSources ? (
            <div className="gh-src-status-row">
              {sourceMeta.map(([key, label]) => {
                const st = state.feedSources![key];
                return (
                  <span key={key} className="gh-src-status-item" title={st.error ?? st.updatedAt}>
                    <StatusDot tone={st.ok ? 'success' : 'warning'} />
                    <span>{label} {st.count}</span>
                  </span>
                );
              })}
              <span>{state.feedFromCache ? '· 缓存' : '· 实时'}</span>
            </div>
          ) : <span />}
          <div className="gh-row-actions">
            {state.ignoredIds.length > 0 && (
              <Button
                size="xs"
                variant="ghost"
                onClick={() => {
                  state.ignoredIds = [];
                  persistPrefs({ ignoredIds: [] });
                  notify(c.toastRestored);
                }}
              >
                {c.restoreIgnored(state.ignoredIds.length)}
              </Button>
            )}
            <Button size="xs" variant="ghost" busy={state.feedLoading} onClick={() => { void loadDiscoverFeed(state.discoverWindow, true); }}>
              刷新发现源
            </Button>
          </div>
        </div>
      </div>
    );
  };

  const renderCompareModal = () => {
    if (!state.compareOpen || state.selectedCompare.length < 2) return null;
    const items = state.selectedCompare.map((id) => findRepo(id)).filter((x): x is RepoItem => Boolean(x));
    return (
      <div
        className="gh-modal-backdrop"
        role="dialog"
        aria-modal="true"
        aria-label={c.compareTitle(items.length)}
        onClick={(e) => { if (e.target === e.currentTarget) { state.compareOpen = false; paint(); } }}
      >
        <div className="gh-modal">
          <div className="gh-modal-head">
            <span>{c.compareTitle(items.length)}</span>
            <Button size="icon-sm" variant="ghost" aria-label={c.close} onClick={() => { state.compareOpen = false; paint(); }}>
              <IconX aria-hidden />
            </Button>
          </div>
          <div className="gh-modal-body">
            <table className="gh-table">
              <thead>
                <tr>
                  <th>{c.dimension}</th>
                  {items.map((r) => (
                    <th key={r.id} style={{ color: 'var(--fg)', fontWeight: 600 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <OwnerAvatar owner={r.owner} colorIndex={r.markColor} size="sm" avatarUrl={r.avatarUrl} />
                        <span>{r.name}</span>
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr><th>{c.summary}</th>{items.map((r) => <td key={r.id} style={{ color: 'var(--fg-2)' }}>{r.desc || '—'}</td>)}</tr>
                <tr><th>{c.starsForks}</th>{items.map((r) => <td key={r.id} style={{ fontFamily: 'var(--riffet-font-mono)' }}>{formatCompact(r.stars)} / {formatCompact(r.forks)}</td>)}</tr>
                <tr><th>{c.language}</th>{items.map((r) => <td key={r.id}><LanguageDot lang={r.lang} /></td>)}</tr>
                <tr><th>{c.license}</th>{items.map((r) => <td key={r.id}>{r.license}</td>)}</tr>
                <tr><th>{c.activity}</th>{items.map((r) => <td key={r.id}>{fmtDays(c, r.pushedDays)}</td>)}</tr>
                <tr><th>{c.latestRelease}</th>{items.map((r) => <td key={r.id} style={{ fontFamily: 'var(--riffet-font-mono)' }}>{r.latestRelease?.version ?? '—'}</td>)}</tr>
                <tr><th>{c.note}</th>{items.map((r) => <td key={r.id} style={{ color: 'var(--fg-2)' }}>{r.note || '—'}</td>)}</tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  };

  const renderChannelModal = () => {
    if (!state.channelModalOpen) return null;
    return (
      <div
        className="gh-modal-backdrop"
        role="dialog"
        aria-modal="true"
        aria-label={c.newChannel}
        onClick={(e) => { if (e.target === e.currentTarget) { state.channelModalOpen = false; paint(); } }}
      >
        <div className="gh-modal gh-modal-sm">
          <div className="gh-modal-head">
            <span>{c.newChannel}</span>
            <Button size="icon-sm" variant="ghost" aria-label={c.close} onClick={() => { state.channelModalOpen = false; paint(); }}>
              <IconX aria-hidden />
            </Button>
          </div>
          <div className="gh-modal-body">
            <Input
              value={state.channelDraftName}
              placeholder="例如：Go + 网络代理"
              onChange={(ev) => { state.channelDraftName = ev.target.value; paint(); }}
            />
            <div className="gh-select-wrap" style={{ width: '100%' }}>
              <Select
                value={state.channelDraftLang}
                label={c.language}
                onChange={(v) => { state.channelDraftLang = v; paint(); }}
                options={['Go', 'Rust', 'TypeScript', 'Python', 'Zig', 'Swift', 'Kotlin'].map((l) => ({ value: l, label: l }))}
              />
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <Button size="sm" variant="ghost" onClick={() => { state.channelModalOpen = false; paint(); }}>取消</Button>
              <Button
                size="sm"
                variant="primary"
                onClick={() => {
                  const name = state.channelDraftName.trim() || `${state.channelDraftLang} 精选`;
                  const id = `ch-${Date.now()}`;
                  const created: DiscoverChannel = { id, name, langs: [state.channelDraftLang], query: '' };
                  state.channels = [...state.channels, created];
                  state.channelId = id;
                  state.channelModalOpen = false;
                  state.page = 1;
                  const customOnly = state.channels.filter((ch) => !DEFAULT_CHANNELS.some((d) => d.id === ch.id));
                  persistPrefs({ channels: customOnly });
                  notify(`已创建频道：${name}`);
                }}
              >
                创建
              </Button>
            </div>
          </div>
        </div>
      </div>
    );
  };

  const renderTopbar = () => {
    if (state.route.kind !== 'home') {
      const route = state.route;
      const label = route.kind === 'repo' ? route.repoId : `@${route.owner}`;
      return (
        <div className="gh-topbar">
          <div className="gh-breadcrumb">
            <Button size="sm" variant="ghost" onClick={goBack}>
              <IconArrowLeft aria-hidden />
              <span>{c.back}</span>
            </Button>
            <span className="gh-crumb-sep">/</span>
            <button type="button" className="gh-link-reset gh-meta" onClick={() => navigate({ kind: 'home' })}>
              {c.tabs[state.tab]}
            </button>
            <span className="gh-crumb-sep">/</span>
            <span className="gh-crumb-current">{label}</span>
          </div>
          <div className="gh-top-right">
            <Button size="sm" variant="ghost" onClick={() => {
              const url = route.kind === 'repo' ? `https://github.com/${route.repoId}` : `https://github.com/${route.owner}`;
              openExternal(url);
            }}>
              {c.openExternal} ↗
            </Button>
          </div>
        </div>
      );
    }

    const unread = state.notifications.filter((n) => !n.read && !state.mutedRepos.includes(n.repoId)).length;
    const starredCount = state.viewer?.starsCount ?? state.repos.filter((r) => r.starred).length;
    const ownedCount = state.viewer?.reposCount ?? state.repos.filter((r) => r.mine).length;

    return (
      <div className="gh-topbar">
        <div className="gh-top-left">
          <UnderlineTabs
            ariaLabel="GitHub"
            scrollable
            value={state.tab}
            onChange={(v) => {
              state.tab = v as TabId;
              state.page = 1;
              if (state.tab === 'discover' && !state.feedLive && !state.feedLoading) {
                void loadDiscoverFeed(state.discoverWindow, false);
              }
              paint();
            }}
            options={[
              { value: 'pulse', label: unread ? `${c.tabs.pulse} (${unread})` : c.tabs.pulse, panelId: 'gh-panel' },
              { value: 'stars', label: `${c.tabs.stars} (${starredCount})`, panelId: 'gh-panel' },
              { value: 'repos', label: `${c.tabs.repos} (${ownedCount})`, panelId: 'gh-panel' },
              { value: 'discover', label: c.tabs.discover, panelId: 'gh-panel' },
            ]}
          />
          <button
            type="button"
            className="gh-link-reset gh-account"
            onClick={() => { if (state.viewer) navigate({ kind: 'owner', owner: state.viewer.login }); }}
          >
            <StatusDot tone={state.accountLive ? 'success' : state.accountLoading ? 'accent' : 'warning'} />
            <span>{state.viewer ? `@${state.viewer.login}` : (state.accountLoading ? '同步中…' : '未登录')}</span>
          </button>
        </div>

        <div className="gh-top-right">
          <span className="gh-meta gh-sync-label">{state.syncedLabel}</span>
          <Button
            size="sm"
            variant="ghost"
            busy={state.refreshing || state.feedLoading || state.accountLoading}
            onClick={() => {
              state.refreshing = true;
              paint();
              void Promise.all([loadAccount(true), loadDiscoverFeed(state.discoverWindow, true)]).finally(() => {
                state.refreshing = false;
                paint();
              });
            }}
          >
            {c.refresh}
          </Button>
          <div className="gh-search">
            <Input
              id="gh-search-input"
              value={state.search}
              placeholder={c.searchPlaceholder}
              onChange={(ev) => { state.search = ev.target.value; state.page = 1; paint(); }}
            />
          </div>
        </div>
      </div>
    );
  };

  function paint() {
    let pageContent;
    const route = state.route;
    if (route.kind === 'repo') {
      const key = route.repoId.toLowerCase();
      const repo = findRepo(route.repoId);
      const detail = state.repoDetails.get(key);
      pageContent = (
        <RepoFullPage
          repoId={route.repoId}
          repo={repo}
          detail={detail}
          detailLoading={state.repoDetailLoading.has(key)}
          detailError={state.repoDetailError.get(key) ?? null}
          subTab={state.repoSubTab}
          dirPath={state.codeDirPath}
          dirEntries={state.codeDirEntries.length ? state.codeDirEntries : (detail?.files ?? [])}
          dirLoading={state.codeDirLoading}
          activeFile={state.codeActiveFile}
          fileLoading={state.codeFileLoading}
          fileError={state.codeFileError}
          issueFilter={state.issueFilter}
          isDark={state.isDark}
          noteValue={state.notesByRepo[key] ?? repo?.note ?? ''}
          listsValue={state.listsByRepo[key] ?? repo?.lists ?? []}
          proxyImage={proxyImage}
          onSubTab={(t) => {
            state.repoSubTab = t;
            if (t === 'code' && !state.codeDirPath && detail?.files.length) {
              state.codeDirEntries = detail.files;
            }
            paint();
          }}
          onRefreshDetail={() => { void loadRepoDetail(route.repoId, true); }}
          onBrowseDir={(path) => { void browseRepoDir(route.repoId, path); }}
          onOpenFile={(path) => { void openRepoFile(route.repoId, path); }}
          onIssueFilter={(f) => { state.issueFilter = f; paint(); }}
          onOpenOwner={(owner) => navigate({ kind: 'owner', owner })}
          onToggleStar={toggleStar}
          onChangeNote={(text) => scheduleNoteSave(route.repoId, text)}
          onToggleList={(listName) => toggleRepoList(route.repoId, listName)}
          onCopy={copyText}
          onOpenExternal={openExternal}
          fmtDays={(d) => fmtDays(c, d)}
          c={c}
        />
      );
    } else if (route.kind === 'owner') {
      const key = route.owner.toLowerCase();
      pageContent = (
        <OwnerFullPage
          owner={route.owner}
          detail={state.ownerDetails.get(key)}
          loading={state.ownerLoading.has(key)}
          error={state.ownerError.get(key) ?? null}
          fallbackRepos={state.repos}
          viewer={state.viewer}
          onOpenRepo={(repoId) => navigate({ kind: 'repo', repoId })}
          onToggleStar={toggleStar}
          onOpenExternal={openExternal}
          fmtDays={(d) => fmtDays(c, d)}
          c={c}
        />
      );
    } else {
      pageContent = renderHomeBody();
    }

    appRoot.render(
      <TooltipProvider>
        <div className="gh-shell">
          <div className="gh-main">
            {renderTopbar()}
            <div className="gh-scroll" id="gh-scroll" role="tabpanel">
              {pageContent}
            </div>
          </div>
        </div>

        {state.route.kind === 'home' && state.tab === 'stars' && state.selectedCompare.length >= 2 && (
          <div className="gh-compare-bar">
            <span className="gh-meta">{c.selectedCount(state.selectedCompare.length)}</span>
            <Button size="xs" variant="primary" onClick={() => { state.compareOpen = true; paint(); }}>{c.compare}</Button>
            <Button size="xs" variant="ghost" onClick={() => { state.selectedCompare = []; state.compareMode = false; paint(); }}>{c.clear}</Button>
          </div>
        )}

        {renderCompareModal()}
        {renderChannelModal()}
        {state.toastText && <div className="gh-toast" role="status">{state.toastText}</div>}
      </TooltipProvider>,
    );
  }

  window.addEventListener('keydown', (event) => {
    const activeEl = document.activeElement as HTMLElement | null;
    const tag = activeEl?.tagName;
    const inInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
    if (event.key === 'Enter' && activeEl?.id === 'gh-search-input') {
      const q = state.search.trim();
      if (REPO_SLUG_RE.test(q)) {
        event.preventDefault();
        navigate({ kind: 'repo', repoId: q });
        return;
      }
    }
    if (event.key === 'Escape') {
      if (state.channelModalOpen) { state.channelModalOpen = false; paint(); return; }
      if (state.compareOpen) { state.compareOpen = false; paint(); return; }
      if (inInput) { activeEl?.blur(); return; }
      if (state.route.kind !== 'home') { goBack(); return; }
    }
    if (!inInput && ((event.metaKey && event.key === '[') || (event.altKey && event.key === 'ArrowLeft'))) {
      if (state.route.kind !== 'home' || state.backStack.length > 0) {
        event.preventDefault();
        goBack();
        return;
      }
    }
    if (!inInput && ((event.metaKey && event.key === ']') || (event.altKey && event.key === 'ArrowRight'))) {
      if (state.forwardStack.length > 0) {
        event.preventDefault();
        goForward();
        return;
      }
    }
    if (inInput || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === '/' && state.route.kind === 'home') {
      event.preventDefault();
      document.getElementById('gh-search-input')?.focus();
    }
  });

  setAvatarLoadListener(() => paint());
  setReadmeImageListener(() => paint());
  paint();
  void loadPrefs();
  void loadAccount(false);
  void loadDiscoverFeed('week', false);
}

void connect().then(boot);
