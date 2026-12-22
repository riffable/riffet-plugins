export interface Copy {
  tabs: { pulse: string; stars: string; repos: string; discover: string };
  syncedNow: string;
  syncedAt(time: string): string;
  refresh: string;
  searchPlaceholder: string;
  emptyTitle: string;
  emptyClear: string;
  yearCommits: string;
  openPrs: string;
  starredTotal: string;
  followers: string;
  heatSummary(total: number): string;
  less: string;
  more: string;
  notifications: string;
  all: string;
  readAll: string;
  markRead: string;
  markedRead: string;
  mute: string;
  unmuteAll(count: number): string;
  emptyNotif: string;
  releases: string;
  releasesMeta(count: number): string;
  emptyReleases: string;
  language: string;
  sortStarred: string;
  sortStars: string;
  sortPushed: string;
  healthAll(count: number): string;
  healthFresh: string;
  healthStale: string;
  healthArchived: string;
  cleanupHint(count: number): string;
  selectedCount(count: number): string;
  compare: string;
  compareMode: string;
  exitCompare: string;
  clear: string;
  owned: string;
  org: string;
  privateBadge: string;
  rising: string;
  trending: string;
  channel: string;
  feedAll: string;
  day: string;
  week: string;
  month: string;
  newChannel: string;
  hideStarred: string;
  hideIgnored: string;
  ignore: string;
  restoreIgnored(count: number): string;
  starredBadge: string;
  close: string;
  back: string;
  star: string;
  starred: string;
  openExternal: string;
  readme: string;
  files: string;
  about: string;
  contributors: string;
  updated(when: string): string;
  starredOn(date: string): string;
  languages: string;
  noReleases: string;
  noReadme: string;
  binaryFile: string;
  fileTruncated: string;
  noteLabel: string;
  notePlaceholder: string;
  noteSaved: string;
  listsLabel: string;
  copy: string;
  copied: string;
  compareTitle(count: number): string;
  dimension: string;
  summary: string;
  starsForks: string;
  license: string;
  activity: string;
  latestRelease: string;
  note: string;
  archived: string;
  stale: string;
  draft: string;
  prerelease: string;
  today: string;
  yesterday: string;
  daysAgo(n: number): string;
  monthsAgo(n: number): string;
  yearsAgo(n: number): string;
  toastStarred(repo: string): string;
  toastUnstarred(repo: string): string;
  toastMuted(repo: string): string;
  toastReadAll: string;
  toastIgnored(repo: string): string;
  toastRestored: string;
  toastMaxCompare: string;
}

const zh: Copy = {
  tabs: { pulse: '动态', stars: '收藏', repos: '仓库', discover: '发现' },
  syncedNow: '刚刚同步',
  syncedAt: (time) => `同步于 ${time}`,
  refresh: '刷新',
  searchPlaceholder: '搜索仓库、备注、语言，或输入 owner/repo…',
  emptyTitle: '没有匹配的仓库',
  emptyClear: '清空筛选',
  yearCommits: '近一年提交',
  openPrs: '进行中 PR',
  starredTotal: '已收藏',
  followers: 'Followers',
  heatSummary: (total) => `近 26 周 ${total} 次贡献`,
  less: '少',
  more: '多',
  notifications: '通知',
  all: '全部',
  readAll: '全部已读',
  markRead: '标已读',
  markedRead: '已读',
  mute: '静音',
  unmuteAll: (count) => `恢复 ${count} 个静音仓库`,
  emptyNotif: '暂无未处理通知',
  releases: '关注发版',
  releasesMeta: (count) => `近 30 天 · ${count} 个`,
  emptyReleases: '近 30 天没有关注仓库发布新版本',
  language: '语言',
  sortStarred: '按收藏时间',
  sortStars: '按 Star 数',
  sortPushed: '按最近更新',
  healthAll: (count) => `全部 (${count})`,
  healthFresh: '30 天有发版',
  healthStale: '久未更新',
  healthArchived: '已归档',
  cleanupHint: (count) => `${count} 个待清理`,
  selectedCount: (count) => `已选 ${count} 个仓库`,
  compare: '对比',
  compareMode: '对比仓库',
  exitCompare: '退出对比',
  clear: '清空',
  owned: '我的仓库',
  org: '组织与协作',
  privateBadge: '私有',
  rising: '新星榜',
  trending: '趋势榜',
  channel: '频道',
  feedAll: '综合 Feed',
  day: '今日',
  week: '本周',
  month: '本月',
  newChannel: '新建频道',
  hideStarred: '隐藏已收藏',
  hideIgnored: '隐藏已忽略',
  ignore: '忽略',
  restoreIgnored: (count) => `恢复 ${count} 个已忽略`,
  starredBadge: '已收藏',
  close: '关闭',
  back: '返回',
  star: 'Star',
  starred: '已 Star',
  openExternal: '在 GitHub 打开',
  readme: 'README',
  files: '文件',
  about: '概览',
  contributors: '贡献者',
  updated: (when) => `${when}更新`,
  starredOn: (date) => `收藏于 ${date}`,
  languages: '语言构成',
  noReleases: '暂无 Release 记录',
  noReadme: '该仓库暂无 README',
  binaryFile: '二进制文件无法直接预览，可在 GitHub 查看。',
  fileTruncated: '文件较大，仅展示前 180 KB 内容。',
  noteLabel: '私有备注',
  notePlaceholder: '记录用途、适用场景或备忘…',
  noteSaved: '保存在本机',
  listsLabel: '自定义分组',
  copy: '复制',
  copied: '已复制',
  compareTitle: (count) => `仓库对比（${count}）`,
  dimension: '维度',
  summary: '简介',
  starsForks: 'Star / Fork',
  license: 'License',
  activity: '最近更新',
  latestRelease: '最新 Release',
  note: '私有备注',
  archived: '已归档',
  stale: '久未更新',
  draft: 'Draft',
  prerelease: 'Pre-release',
  today: '今天',
  yesterday: '昨天',
  daysAgo: (n) => `${n} 天前`,
  monthsAgo: (n) => `${n} 个月前`,
  yearsAgo: (n) => `${n} 年前`,
  toastStarred: (repo) => `已 Star ${repo}`,
  toastUnstarred: (repo) => `已取消 Star ${repo}`,
  toastMuted: (repo) => `已静音 ${repo} 的通知`,
  toastReadAll: '全部通知已标为已读',
  toastIgnored: (repo) => `已隐藏 ${repo}`,
  toastRestored: '已恢复全部忽略仓库',
  toastMaxCompare: '最多同时对比 4 个仓库',
};

const en: Copy = {
  tabs: { pulse: 'Pulse', stars: 'Stars', repos: 'Repos', discover: 'Discover' },
  syncedNow: 'Just synced',
  syncedAt: (time) => `Synced ${time}`,
  refresh: 'Refresh',
  searchPlaceholder: 'Search repos, notes, languages, or owner/repo…',
  emptyTitle: 'No matching repositories',
  emptyClear: 'Clear filters',
  yearCommits: 'Commits (1y)',
  openPrs: 'Open PRs',
  starredTotal: 'Starred',
  followers: 'Followers',
  heatSummary: (total) => `${total} contributions in 26 weeks`,
  less: 'Less',
  more: 'More',
  notifications: 'Notifications',
  all: 'All',
  readAll: 'Mark all read',
  markRead: 'Read',
  markedRead: 'Read',
  mute: 'Mute',
  unmuteAll: (count) => `Unmute ${count} repos`,
  emptyNotif: 'No unread notifications',
  releases: 'Releases',
  releasesMeta: (count) => `Last 30 days · ${count}`,
  emptyReleases: 'No releases in 30 days',
  language: 'Language',
  sortStarred: 'Recently starred',
  sortStars: 'Most stars',
  sortPushed: 'Recently updated',
  healthAll: (count) => `All (${count})`,
  healthFresh: 'Released < 30d',
  healthStale: 'Stale',
  healthArchived: 'Archived',
  cleanupHint: (count) => `${count} stale`,
  selectedCount: (count) => `${count} selected`,
  compare: 'Compare',
  compareMode: 'Compare',
  exitCompare: 'Done',
  clear: 'Clear',
  owned: 'Owned',
  org: 'Org & Collab',
  privateBadge: 'Private',
  rising: 'Rising',
  trending: 'Trending',
  channel: 'Channels',
  feedAll: 'All Feed',
  day: 'Today',
  week: 'Week',
  month: 'Month',
  newChannel: 'New channel',
  hideStarred: 'Hide starred',
  hideIgnored: 'Hide ignored',
  ignore: 'Ignore',
  restoreIgnored: (count) => `Restore ${count} ignored`,
  starredBadge: 'Starred',
  close: 'Close',
  back: 'Back',
  star: 'Star',
  starred: 'Starred',
  openExternal: 'Open on GitHub',
  readme: 'README',
  files: 'Files',
  about: 'About',
  contributors: 'Contributors',
  updated: (when) => `Updated ${when}`,
  starredOn: (date) => `Starred ${date}`,
  languages: 'Languages',
  noReleases: 'No releases yet',
  noReadme: 'This repository has no README',
  binaryFile: 'Binary file cannot be previewed here. Open on GitHub instead.',
  fileTruncated: 'Large file truncated to first 180 KB.',
  noteLabel: 'Private note',
  notePlaceholder: 'Notes, use case, or follow-up…',
  noteSaved: 'Stored locally',
  listsLabel: 'Lists',
  copy: 'Copy',
  copied: 'Copied',
  compareTitle: (count) => `Compare (${count})`,
  dimension: 'Metric',
  summary: 'Description',
  starsForks: 'Stars / Forks',
  license: 'License',
  activity: 'Updated',
  latestRelease: 'Latest release',
  note: 'Note',
  archived: 'Archived',
  stale: 'Stale',
  draft: 'Draft',
  prerelease: 'Pre-release',
  today: 'today',
  yesterday: 'yesterday',
  daysAgo: (n) => `${n}d ago`,
  monthsAgo: (n) => `${n}mo ago`,
  yearsAgo: (n) => `${n}y ago`,
  toastStarred: (repo) => `Starred ${repo}`,
  toastUnstarred: (repo) => `Unstarred ${repo}`,
  toastMuted: (repo) => `Muted ${repo}`,
  toastReadAll: 'All notifications marked read',
  toastIgnored: (repo) => `Hidden ${repo}`,
  toastRestored: 'Restored ignored repositories',
  toastMaxCompare: 'Select up to 4 repositories',
};

export function pickCopy(locale: string): Copy {
  return locale.toLowerCase().startsWith('zh') ? zh : en;
}
