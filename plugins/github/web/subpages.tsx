import { React } from './controls.js';
import { ContributionHeatmap, LanguageBar, LanguageDot, OwnerAvatar } from './charts.js';
import {
  ALL_LISTS,
  formatCompact,
  hashColor,
  type OwnerDetailClient,
  type RepoDetailClient,
  type RepoFileClient,
  type RepoItem,
  type ViewerProfile,
} from './data.js';
import type { Copy } from './messages.js';
import { ReadmeHtml, type ProxyImageFn } from './readme.js';

const { Badge, Button, Segmented, Spinner, StatusDot, Textarea } = React;

export type RepoSubTab = 'readme' | 'code' | 'issues' | 'prs' | 'releases';

export function RepoFullPage({
  repoId,
  repo,
  detail,
  detailLoading,
  detailError,
  subTab,
  dirPath,
  dirEntries,
  dirLoading,
  activeFile,
  fileLoading,
  fileError,
  issueFilter,
  isDark,
  noteValue,
  listsValue,
  proxyImage,
  onSubTab,
  onRefreshDetail,
  onBrowseDir,
  onOpenFile,
  onIssueFilter,
  onOpenOwner,
  onToggleStar,
  onChangeNote,
  onToggleList,
  onCopy,
  onOpenExternal,
  fmtDays,
  c,
}: {
  repoId: string;
  repo?: RepoItem;
  detail?: RepoDetailClient;
  detailLoading: boolean;
  detailError: string | null;
  subTab: RepoSubTab;
  dirPath: string;
  dirEntries: Array<{ path: string; name: string; kind: 'dir' | 'file'; size?: string }>;
  dirLoading: boolean;
  activeFile?: RepoFileClient;
  fileLoading: boolean;
  fileError: string | null;
  issueFilter: 'open' | 'closed';
  isDark: boolean;
  noteValue: string;
  listsValue: string[];
  proxyImage: ProxyImageFn;
  onSubTab(tab: RepoSubTab): void;
  onRefreshDetail(): void;
  onBrowseDir(path: string): void;
  onOpenFile(path: string): void;
  onIssueFilter(filter: 'open' | 'closed'): void;
  onOpenOwner(owner: string): void;
  onToggleStar(id: string): void;
  onChangeNote(text: string): void;
  onToggleList(listName: string): void;
  onCopy(text: string): void;
  onOpenExternal(url: string): void;
  fmtDays(d: number): string;
  c: Copy;
}) {
  const [fallbackOwner = '', fallbackName = ''] = repoId.split('/');
  const meta = detail?.repo;
  const owner = meta?.owner || repo?.owner || fallbackOwner;
  const name = meta?.name || repo?.name || fallbackName;
  const fullId = meta?.id || repo?.id || repoId;
  const desc = meta?.desc || repo?.desc || '';
  const stars = meta?.stars ?? repo?.stars ?? 0;
  const forks = meta?.forks ?? repo?.forks ?? 0;
  const openIssuesCount = meta?.issues ?? repo?.issues ?? 0;
  const license = meta?.license || repo?.license || '—';
  const branch = meta?.branch || repo?.branch || 'main';
  const pushedDays = meta?.pushedDays ?? repo?.pushedDays ?? 0;
  const visibility = meta?.visibility || repo?.visibility || 'public';
  const archived = meta?.archived ?? repo?.archived ?? false;
  const avatarUrl = meta?.avatarUrl || repo?.avatarUrl || '';
  const topics = meta?.topics?.length ? meta.topics : (repo?.topics ?? []);
  const homepage = meta?.homepage || repo?.homepage;
  const starred = repo?.starred ?? false;
  const cloneCmd = `gh repo clone ${fullId}`;

  const issues = detail?.issues ?? [];
  const openIssues = issues.filter((i) => i.state === 'open');
  const closedIssues = issues.filter((i) => i.state === 'closed');
  const visibleIssues = issueFilter === 'open' ? openIssues : closedIssues;
  const prs = detail?.prs ?? [];
  const releases = detail?.releases ?? [];
  const languages = detail?.languages ?? [];
  const contributors = detail?.contributors ?? [];
  const latestRel = releases[0];
  const healthTone = archived ? 'danger' : pushedDays > 365 ? 'warning' : 'success';

  const openRepoFileFromLink = (path: string) => {
    onSubTab('code');
    onOpenFile(path);
  };

  const dirSegments = dirPath ? dirPath.split('/').filter(Boolean) : [];

  return (
    <div className="gh-container gh-enter">
      <header className="gh-repo-header">
        <div className="gh-repo-header-top">
          <div className="gh-profile-row" style={{ flex: '1 1 360px' }}>
            <button type="button" className="gh-link-reset" onClick={() => onOpenOwner(owner)} aria-label={owner}>
              <OwnerAvatar owner={owner} colorIndex={hashColor(owner)} size="lg" avatarUrl={avatarUrl} />
            </button>
            <div style={{ minWidth: 0 }}>
              <div className="gh-profile-name">
                <button type="button" className="gh-link-reset gh-repo-owner" onClick={() => onOpenOwner(owner)}>
                  {owner}
                </button>
                <span className="gh-repo-owner">/</span>
                <span>{name}</span>
                {visibility === 'private' && <Badge>{c.privateBadge}</Badge>}
                {archived && <Badge tone="danger">{c.archived}</Badge>}
                {latestRel && <Badge tone="success">{latestRel.version}</Badge>}
              </div>
              {desc && <p className="gh-repo-desc">{desc}</p>}
              {homepage && /^https?:\/\//i.test(homepage) && (
                <button
                  type="button"
                  className="gh-link-reset gh-meta"
                  style={{ marginTop: 4, color: 'var(--accent)' }}
                  onClick={() => onOpenExternal(homepage)}
                >
                  {homepage.replace(/^https?:\/\//, '')} ↗
                </button>
              )}
            </div>
          </div>

          <div className="gh-row-actions" style={{ flexWrap: 'wrap' }}>
            <Button size="sm" variant={starred ? 'secondary' : 'primary'} onClick={() => onToggleStar(fullId)}>
              {starred ? `★ ${c.starred} · ${formatCompact(stars)}` : `☆ ${c.star} · ${formatCompact(stars)}`}
            </Button>
            <Button size="sm" variant="secondary" busy={detailLoading} onClick={onRefreshDetail}>
              {c.refresh}
            </Button>
          </div>
        </div>

        <div className="gh-toolbar">
          <Segmented
            size="xs"
            value={subTab}
            ariaLabel={fullId}
            onChange={(v) => onSubTab(v as RepoSubTab)}
            options={[
              { value: 'readme', label: c.readme },
              { value: 'code', label: c.files },
              { value: 'issues', label: detail ? `Issues (${openIssues.length})` : 'Issues' },
              { value: 'prs', label: detail ? `PR (${prs.length})` : 'PR' },
              { value: 'releases', label: detail ? `Releases (${releases.length})` : 'Releases' },
            ]}
          />
          <div className="gh-spacer" />
          <span className="gh-meta" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <StatusDot tone={healthTone} />
            <span>{branch} · {c.updated(fmtDays(pushedDays))}</span>
          </span>
        </div>
      </header>

      {detailError && !detail && (
        <div className="gh-flat-list">
          <div className="gh-empty-box">
            <span>{detailError}</span>
            <Button size="sm" variant="secondary" onClick={onRefreshDetail}>{c.refresh}</Button>
          </div>
        </div>
      )}

      {subTab === 'readme' && (
        <div className="gh-detail-grid">
          <section className="gh-readme-card">
            <div className="gh-readme-bar">
              <span>{detail?.readmePath || 'README.md'}</span>
              <div className="gh-row-actions">
                <Button
                  size="xs"
                  variant="ghost"
                  onClick={() => onOpenExternal(`https://github.com/${fullId}/blob/${encodeURIComponent(branch)}/${detail?.readmePath || 'README.md'}`)}
                >
                  GitHub ↗
                </Button>
              </div>
            </div>
            <div className="gh-readme-body">
              {detailLoading && !detail ? (
                <div className="gh-empty-box">
                  <Spinner />
                </div>
              ) : detail?.readmeHtml ? (
                <ReadmeHtml
                  html={detail.readmeHtml}
                  repoId={fullId}
                  branch={branch}
                  basePath={detail.readmePath || 'README.md'}
                  isPrivate={visibility === 'private'}
                  isDark={isDark}
                  copyLabel={c.copy}
                  proxyImage={proxyImage}
                  onOpenExternal={onOpenExternal}
                  onOpenRepoFile={openRepoFileFromLink}
                  onCopy={onCopy}
                />
              ) : (
                <div className="gh-empty-box">{c.noReadme}</div>
              )}
            </div>
          </section>

          <aside className="gh-sidebar">
            <section className="gh-side-card">
              <h4>{c.about}</h4>
              <div className="gh-stat-grid">
                <div className="gh-stat-cell">
                  <div className="gh-stat-val">{formatCompact(stars)}</div>
                  <div className="gh-stat-key">Stars</div>
                </div>
                <div className="gh-stat-cell">
                  <div className="gh-stat-val">{formatCompact(forks)}</div>
                  <div className="gh-stat-key">Forks</div>
                </div>
                <div className="gh-stat-cell">
                  <div className="gh-stat-val">{formatCompact(openIssuesCount)}</div>
                  <div className="gh-stat-key">Issues</div>
                </div>
              </div>
              <div className="gh-row-meta">
                <span>{license}</span>
                <span>{branch}</span>
                {repo?.starredAt && <span>{c.starredOn(repo.starredAt)}</span>}
              </div>
              {topics.length > 0 && (
                <div className="gh-topics">
                  {topics.map((tp) => <span key={tp} className="gh-topic-pill">{tp}</span>)}
                </div>
              )}
              <div className="gh-cmd-box">
                <code>{cloneCmd}</code>
                <Button size="xs" variant="ghost" onClick={() => onCopy(cloneCmd)}>{c.copy}</Button>
              </div>
            </section>

            {languages.length > 0 && (
              <section className="gh-side-card">
                <h4>{c.languages}</h4>
                <LanguageBar languages={languages} showLegend />
              </section>
            )}

            {latestRel && (
              <section className="gh-side-card">
                <div className="gh-section-head">
                  <h4>{c.latestRelease}</h4>
                  <Button size="xs" variant="ghost" onClick={() => onSubTab('releases')}>
                    {releases.length > 1 ? `全部 (${releases.length})` : '详情'}
                  </Button>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Badge tone="success">{latestRel.version}</Badge>
                  <span className="gh-meta">{fmtDays(latestRel.daysAgo)}</span>
                </div>
                {latestRel.summary && <p className="gh-row-desc gh-clamp-2">{latestRel.summary}</p>}
              </section>
            )}

            {repo?.discussions && repo.discussions.length > 0 && (
              <section className="gh-side-card">
                <h4>社区讨论</h4>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {repo.discussions.map((d) => (
                    <button
                      key={d.url}
                      type="button"
                      className="gh-link-reset"
                      style={{ display: 'flex', flexDirection: 'column', gap: 2 }}
                      onClick={() => onOpenExternal(d.url)}
                    >
                      <span style={{ fontSize: 12.5, fontWeight: 500, color: 'var(--fg)' }}>{d.title} ↗</span>
                      <span className="gh-meta">{d.source === 'hn' ? 'Hacker News' : 'Lobsters'} · {d.points} pts · {d.comments} 评</span>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {contributors.length > 0 && (
              <section className="gh-side-card">
                <h4>{c.contributors}</h4>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  {contributors.slice(0, 6).map((u) => (
                    <div key={u.login} className="gh-contrib-row" onClick={() => onOpenOwner(u.login)}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                        <OwnerAvatar owner={u.login} colorIndex={hashColor(u.login)} size="sm" avatarUrl={u.avatarUrl} />
                        <span style={{ fontSize: 12.5, color: 'var(--fg)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {u.login}
                        </span>
                      </div>
                      <span className="gh-meta">{u.contributions}</span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            <section className="gh-side-card">
              <div className="gh-section-head">
                <h4>{c.noteLabel}</h4>
                <span className="gh-meta">{c.noteSaved}</span>
              </div>
              <Textarea
                rows={3}
                value={noteValue}
                placeholder={c.notePlaceholder}
                onChange={(ev) => onChangeNote(ev.target.value)}
              />
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {ALL_LISTS.map((listName) => {
                  const active = listsValue.includes(listName);
                  return (
                    <Button
                      key={listName}
                      size="xs"
                      variant={active ? 'primary' : 'secondary'}
                      onClick={() => onToggleList(listName)}
                    >
                      {listName}
                    </Button>
                  );
                })}
              </div>
            </section>
          </aside>
        </div>
      )}

      {subTab === 'code' && (
        <div className="gh-code-grid">
          <div className="gh-flat-list">
            <div className="gh-file-crumbs">
              <button type="button" className="gh-link-reset" style={{ fontWeight: dirSegments.length === 0 ? 600 : 400 }} onClick={() => onBrowseDir('')}>
                {name}
              </button>
              {dirSegments.map((seg, idx) => {
                const segPath = dirSegments.slice(0, idx + 1).join('/');
                return (
                  <span key={segPath} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <span className="gh-crumb-sep">/</span>
                    <button
                      type="button"
                      className="gh-link-reset"
                      style={{ fontWeight: idx === dirSegments.length - 1 ? 600 : 400 }}
                      onClick={() => onBrowseDir(segPath)}
                    >
                      {seg}
                    </button>
                  </span>
                );
              })}
            </div>

            {dirPath && (
              <div
                className="gh-flat-row"
                style={{ padding: '9px 12px' }}
                onClick={() => {
                  const parent = dirSegments.slice(0, -1).join('/');
                  onBrowseDir(parent);
                }}
              >
                <span style={{ fontFamily: 'var(--riffet-font-mono)', fontSize: 12, color: 'var(--fg-2)' }}>..</span>
              </div>
            )}

            {dirLoading ? (
              <div className="gh-empty-box"><Spinner /></div>
            ) : dirEntries.length > 0 ? dirEntries.map((f) => {
              const isSelected = activeFile?.path === f.path;
              return (
                <div
                  key={f.path}
                  className={`gh-flat-row ${isSelected ? 'is-active' : ''}`}
                  style={{ padding: '9px 12px', alignItems: 'center' }}
                  onClick={() => {
                    if (f.kind === 'dir') onBrowseDir(f.path);
                    else onOpenFile(f.path);
                  }}
                >
                  <div className="gh-row-body">
                    <div
                      style={{
                        fontFamily: 'var(--riffet-font-mono)',
                        fontSize: 12,
                        fontWeight: f.kind === 'dir' ? 500 : 400,
                        color: f.kind === 'dir' ? 'var(--accent)' : 'var(--fg)',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {f.name}
                    </div>
                  </div>
                  {f.size && <span className="gh-meta">{f.size}</span>}
                </div>
              );
            }) : <div className="gh-empty-box">{detailLoading ? <Spinner /> : '空目录'}</div>}
          </div>

          <section className="gh-readme-card">
            <div className="gh-readme-bar">
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {activeFile?.path || detail?.readmePath || 'README.md'}
                {activeFile?.size ? ` · ${activeFile.size}` : ''}
              </span>
              <div className="gh-row-actions">
                {activeFile?.content !== undefined && (
                  <Button size="xs" variant="ghost" onClick={() => onCopy(activeFile.content!)}>{c.copy}</Button>
                )}
                {activeFile?.url && (
                  <Button size="xs" variant="ghost" onClick={() => onOpenExternal(activeFile.url)}>GitHub ↗</Button>
                )}
              </div>
            </div>

            {fileLoading ? (
              <div className="gh-empty-box"><Spinner /></div>
            ) : fileError ? (
              <div className="gh-empty-box">{fileError}</div>
            ) : activeFile?.html ? (
              <div className="gh-readme-body">
                <ReadmeHtml
                  html={activeFile.html}
                  repoId={fullId}
                  branch={branch}
                  basePath={activeFile.path}
                  isPrivate={visibility === 'private'}
                  isDark={isDark}
                  copyLabel={c.copy}
                  proxyImage={proxyImage}
                  onOpenExternal={onOpenExternal}
                  onOpenRepoFile={openRepoFileFromLink}
                  onCopy={onCopy}
                />
              </div>
            ) : activeFile?.content !== undefined ? (
              <div>
                {activeFile.truncated && (
                  <div className="gh-readme-bar" style={{ color: 'var(--fg-3)' }}>{c.fileTruncated}</div>
                )}
                <pre className="gh-code-pre">{activeFile.content}</pre>
              </div>
            ) : activeFile?.binary ? (
              <div className="gh-empty-box">
                <span>{c.binaryFile}</span>
                <Button size="sm" variant="secondary" onClick={() => onOpenExternal(activeFile.url)}>{c.openExternal} ↗</Button>
              </div>
            ) : (
              <div className="gh-empty-box">选择左侧文件查看源码或文档</div>
            )}
          </section>
        </div>
      )}

      {subTab === 'issues' && (
        <div className="gh-section">
          <div className="gh-toolbar">
            <Segmented
              size="xs"
              value={issueFilter}
              ariaLabel="Issues"
              onChange={(v) => onIssueFilter(v as 'open' | 'closed')}
              options={[
                { value: 'open', label: `Open (${openIssues.length})` },
                { value: 'closed', label: `Closed (${closedIssues.length})` },
              ]}
            />
            <div className="gh-spacer" />
            <Button size="xs" variant="ghost" onClick={() => onOpenExternal(`https://github.com/${fullId}/issues`)}>
              在 GitHub 查看全部 ↗
            </Button>
          </div>
          <div className="gh-flat-list">
            {detailLoading && !detail ? (
              <div className="gh-empty-box"><Spinner /></div>
            ) : visibleIssues.length > 0 ? visibleIssues.map((issue) => (
              <div key={issue.number} className="gh-flat-row" onClick={() => onOpenExternal(issue.url)}>
                <div style={{ paddingTop: 5 }}>
                  <StatusDot tone={issue.state === 'open' ? 'success' : 'idle'} />
                </div>
                <div className="gh-row-body">
                  <div className="gh-row-title-line">
                    <span className="gh-repo-title">#{issue.number} {issue.title}</span>
                    {issue.labels.map((l) => (
                      <Badge key={l} tone={l.toLowerCase().includes('bug') ? 'danger' : l.toLowerCase().includes('perf') ? 'accent' : 'neutral'}>
                        {l}
                      </Badge>
                    ))}
                  </div>
                  {issue.bodySnippet && <p className="gh-row-desc gh-clamp-2">{issue.bodySnippet}</p>}
                  <div className="gh-row-meta">
                    <span>@{issue.author}</span>
                    <span>{fmtDays(issue.daysAgo)}</span>
                    <span>{issue.comments} 条回复</span>
                  </div>
                </div>
                <span className="gh-meta" style={{ alignSelf: 'center' }}>↗</span>
              </div>
            )) : <div className="gh-empty-box">暂无 {issueFilter} Issue</div>}
          </div>
        </div>
      )}

      {subTab === 'prs' && (
        <div className="gh-section">
          <div className="gh-toolbar">
            <span className="gh-meta">{prs.length} 个打开中的 Pull Request</span>
            <div className="gh-spacer" />
            <Button size="xs" variant="ghost" onClick={() => onOpenExternal(`https://github.com/${fullId}/pulls`)}>
              在 GitHub 查看全部 ↗
            </Button>
          </div>
          <div className="gh-flat-list">
            {detailLoading && !detail ? (
              <div className="gh-empty-box"><Spinner /></div>
            ) : prs.length > 0 ? prs.map((pr) => (
              <div key={pr.number} className="gh-flat-row" onClick={() => onOpenExternal(pr.url)}>
                <div style={{ paddingTop: 5 }}>
                  <StatusDot tone={pr.draft ? 'idle' : 'success'} />
                </div>
                <div className="gh-row-body">
                  <div className="gh-row-title-line">
                    <span className="gh-repo-title">#{pr.number} {pr.title}</span>
                    {pr.draft && <Badge>{c.draft}</Badge>}
                  </div>
                  <div className="gh-row-meta">
                    <span style={{ fontFamily: 'var(--riffet-font-mono)' }}>{pr.branch}</span>
                    <span>@{pr.author}</span>
                    <span>{fmtDays(pr.daysAgo)}</span>
                  </div>
                </div>
                <span className="gh-meta" style={{ alignSelf: 'center' }}>↗</span>
              </div>
            )) : <div className="gh-empty-box">暂无打开中的 Pull Request</div>}
          </div>
        </div>
      )}

      {subTab === 'releases' && (
        <div className="gh-section" style={{ gap: 14 }}>
          {detailLoading && !detail ? (
            <div className="gh-flat-list"><div className="gh-empty-box"><Spinner /></div></div>
          ) : releases.length > 0 ? releases.map((rel, idx) => (
            <article key={rel.version} className="gh-release-card">
              <div className="gh-release-head">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <Badge tone={idx === 0 ? 'success' : 'neutral'}>{rel.version}</Badge>
                  {rel.name && rel.name !== rel.version && (
                    <span style={{ fontWeight: 600, fontSize: 13.5, color: 'var(--fg)' }}>{rel.name}</span>
                  )}
                  {rel.prerelease && <Badge tone="warning">{c.prerelease}</Badge>}
                  <span className="gh-meta">{fmtDays(rel.daysAgo)}</span>
                </div>
                <Button size="xs" variant="ghost" onClick={() => onOpenExternal(rel.url)}>GitHub ↗</Button>
              </div>
              <div className="gh-release-body">
                {rel.bodyHtml ? (
                  <ReadmeHtml
                    html={rel.bodyHtml}
                    repoId={fullId}
                    branch={rel.version}
                    basePath="README.md"
                    isPrivate={visibility === 'private'}
                    isDark={isDark}
                    copyLabel={c.copy}
                    proxyImage={proxyImage}
                    onOpenExternal={onOpenExternal}
                    onOpenRepoFile={openRepoFileFromLink}
                    onCopy={onCopy}
                  />
                ) : (
                  <p className="gh-row-desc" style={{ whiteSpace: 'normal' }}>{rel.summary || '—'}</p>
                )}
              </div>
            </article>
          )) : <div className="gh-flat-list"><div className="gh-empty-box">{c.noReleases}</div></div>}
        </div>
      )}
    </div>
  );
}

export function OwnerFullPage({
  owner,
  detail,
  loading,
  error,
  fallbackRepos,
  viewer,
  onOpenRepo,
  onToggleStar,
  onOpenExternal,
  fmtDays,
  c,
}: {
  owner: string;
  detail?: OwnerDetailClient;
  loading: boolean;
  error: string | null;
  fallbackRepos: readonly RepoItem[];
  viewer: ViewerProfile | null;
  onOpenRepo(id: string): void;
  onToggleStar(id: string): void;
  onOpenExternal(url: string): void;
  fmtDays(d: number): string;
  c: Copy;
}) {
  const isViewer = Boolean(viewer && viewer.login.toLowerCase() === owner.toLowerCase());
  const localOwned = fallbackRepos.filter((r) => r.owner.toLowerCase() === owner.toLowerCase());

  const avatarUrl = detail?.avatarUrl || (isViewer ? viewer?.avatarUrl : localOwned[0]?.avatarUrl) || '';
  const displayName = detail?.name || (isViewer ? viewer?.name : owner) || owner;
  const bio = detail?.bio || (isViewer ? viewer?.bio : '') || '';
  const location = detail?.location || (isViewer ? viewer?.location : '') || '';
  const company = detail?.company || '';
  const blog = detail?.blog || '';
  const followers = detail?.followers ?? (isViewer ? viewer?.followers : undefined);
  const publicRepos = detail?.publicRepos ?? (isViewer ? viewer?.reposCount : localOwned.length);

  const displayRepos: RepoItem[] = detail?.repos?.length
    ? detail.repos.map((r) => ({
        id: r.id,
        owner: r.owner,
        name: r.name,
        desc: r.desc,
        lang: r.lang,
        stars: r.stars,
        forks: r.forks,
        issues: r.issues,
        license: r.license,
        pushedDays: r.pushedDays,
        starredAt: r.starredAt,
        starred: r.starred,
        mine: r.mine,
        scope: r.scope,
        visibility: r.visibility,
        branch: r.branch,
        archived: r.archived,
        lists: [],
        note: '',
        topics: r.topics,
        ...(r.homepage ? { homepage: r.homepage } : {}),
        url: r.url,
        markColor: hashColor(r.owner),
        avatarUrl: r.avatarUrl,
      }))
    : [...localOwned];

  return (
    <div className="gh-container gh-enter">
      <section className="gh-hero">
        <div className="gh-hero-left">
          <div className="gh-profile-row">
            <OwnerAvatar owner={owner} colorIndex={hashColor(owner)} size="lg" avatarUrl={avatarUrl} />
            <div style={{ minWidth: 0 }}>
              <div className="gh-profile-name">
                <span>{displayName}</span>
                <span className="gh-profile-handle">@{detail?.login || owner}</span>
                {detail?.kind === 'org' && <Badge>Org</Badge>}
              </div>
              {bio && <p className="gh-repo-desc" style={{ marginTop: 2 }}>{bio}</p>}
              {(company || location || blog) && (
                <div className="gh-row-meta" style={{ marginTop: 4 }}>
                  {company && <span>{company}</span>}
                  {location && <span>{location}</span>}
                  {blog && (
                    <button
                      type="button"
                      className="gh-link-reset"
                      style={{ color: 'var(--accent)' }}
                      onClick={() => onOpenExternal(/^https?:\/\//i.test(blog) ? blog : `https://${blog}`)}
                    >
                      {blog.replace(/^https?:\/\//, '')} ↗
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="gh-kpi-row">
            {followers !== undefined && (
              <div>
                <div className="gh-kpi-primary">{formatCompact(followers)}</div>
                <div className="gh-kpi-label">Followers</div>
              </div>
            )}
            <div>
              <div className="gh-kpi-num">{publicRepos}</div>
              <div className="gh-kpi-label">{c.tabs.repos}</div>
            </div>
          </div>
        </div>

        {isViewer && viewer?.heatmapLevels?.length ? (
          <ContributionHeatmap
            levels={viewer.heatmapLevels}
            counts={viewer.heatmapCounts}
            dates={viewer.heatmapDates}
            totalLabel={c.heatSummary(viewer.heatmapTotal)}
            lessLabel={c.less}
            moreLabel={c.more}
          />
        ) : null}
      </section>

      {loading && !detail && (
        <div className="gh-empty-box"><Spinner /></div>
      )}
      {error && !detail && <div className="gh-empty-box">{error}</div>}

      {displayRepos.length > 0 && (
        <section className="gh-section">
          <div className="gh-section-head">
            <h2 className="gh-section-title">{c.tabs.repos}</h2>
            <span className="gh-meta">{displayRepos.length}</span>
          </div>
          <div className="gh-flat-list">
            {displayRepos.map((repo) => (
              <div key={repo.id} className="gh-flat-row" onClick={() => onOpenRepo(repo.id)}>
                <div className="gh-row-body">
                  <div className="gh-row-title-line">
                    <span className="gh-repo-title">{repo.owner} / {repo.name}</span>
                    {repo.visibility === 'private' && <Badge>{c.privateBadge}</Badge>}
                    {repo.archived && <Badge tone="danger">{c.archived}</Badge>}
                  </div>
                  {repo.desc && <p className="gh-row-desc">{repo.desc}</p>}
                  <div className="gh-row-meta">
                    {repo.lang && <LanguageDot lang={repo.lang} />}
                    <span>★ {formatCompact(repo.stars)}</span>
                    {repo.forks > 0 && <span>Fork {formatCompact(repo.forks)}</span>}
                    <span>{fmtDays(repo.pushedDays)}</span>
                  </div>
                </div>
                <div className="gh-row-right" onClick={(e) => e.stopPropagation()}>
                  <Button size="xs" variant={repo.starred ? 'secondary' : 'ghost'} onClick={() => onToggleStar(repo.id)}>
                    {repo.starred ? `★ ${c.starred}` : `☆ ${c.star}`}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
