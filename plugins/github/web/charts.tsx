import { React } from './controls.js';
import type { LanguageSlice } from './data.js';

const CHART_VARS = [
  'var(--chart-1)',
  'var(--chart-2)',
  'var(--chart-3)',
  'var(--chart-4)',
  'var(--chart-5)',
  'var(--chart-6)',
  'var(--chart-7)',
  'var(--chart-8)',
] as const;

const LANG_COLORS: Record<string, string> = {
  TypeScript: '#3178c6',
  JavaScript: '#f1e05a',
  Rust: '#dea584',
  Go: '#00add8',
  Python: '#3572a5',
  Swift: '#f05138',
  Kotlin: '#a97bff',
  Java: '#b07219',
  C: '#555555',
  'C++': '#f34b7d',
  'C#': '#178600',
  Zig: '#ec915c',
  Shell: '#89e051',
  CSS: '#563d7c',
  HTML: '#e34c26',
  Vue: '#41b883',
  Svelte: '#ff3e00',
  Ruby: '#701516',
  PHP: '#4f5d95',
  Lua: '#000080',
  Dart: '#00b4ab',
  Scala: '#c22d40',
  Elixir: '#6e4a7e',
  Haskell: '#5e5086',
  SQL: '#e38c00',
};

// Loads real GitHub avatars via fetch -> blob: URL so they pass the isolated frame's `img-src data: blob:` CSP.
const avatarCache = new Map<string, string | 'failed'>();
const avatarInflight = new Set<string>();
let onAvatarLoaded: (() => void) | null = null;
let redrawTimer: number | undefined;

export function setAvatarLoadListener(cb: () => void): void {
  onAvatarLoaded = cb;
}

function scheduleAvatarRedraw(): void {
  if (redrawTimer !== undefined) return;
  redrawTimer = window.setTimeout(() => {
    redrawTimer = undefined;
    onAvatarLoaded?.();
  }, 60);
}

function ensureAvatarBlob(owner: string, directUrl?: string): string | null {
  const key = directUrl || owner.toLowerCase();
  const cached = avatarCache.get(key);
  if (cached === 'failed') return null;
  if (cached) return cached;
  if (!directUrl || avatarInflight.has(key)) return null;
  avatarInflight.add(key);
  void fetch(directUrl, { mode: 'cors' })
    .then((res) => (res.ok ? res.blob() : Promise.reject(new Error(`HTTP ${res.status}`))))
    .then((blob) => {
      if (!blob.type.startsWith('image/')) throw new Error('not an image');
      avatarCache.set(key, URL.createObjectURL(blob));
      scheduleAvatarRedraw();
    })
    .catch(() => {
      avatarCache.set(key, 'failed');
    })
    .finally(() => {
      avatarInflight.delete(key);
    });
  return null;
}

export function OwnerAvatar({
  owner,
  colorIndex,
  size = 'md',
  avatarUrl,
}: {
  owner: string;
  colorIndex: number;
  size?: 'sm' | 'md' | 'lg';
  avatarUrl?: string;
}) {
  const blobUrl = ensureAvatarBlob(owner, avatarUrl);
  if (blobUrl) {
    return (
      <img
        src={blobUrl}
        alt={owner}
        className={`gh-avatar gh-avatar-${size} gh-avatar-img`}
        decoding="async"
      />
    );
  }
  const letter = (owner.trim()[0] ?? '?').toUpperCase();
  const base = CHART_VARS[(colorIndex - 1 + CHART_VARS.length) % CHART_VARS.length]!;
  return (
    <span
      aria-hidden="true"
      className={`gh-avatar gh-avatar-${size}`}
      style={{
        backgroundColor: `color-mix(in oklab, ${base} 15%, var(--bg-elevated))`,
        color: `color-mix(in oklab, ${base} 78%, var(--fg))`,
      }}
    >
      {letter}
    </span>
  );
}

export function langColor(lang: string, fallbackIdx = 0): string {
  return LANG_COLORS[lang] ?? CHART_VARS[fallbackIdx % CHART_VARS.length]!;
}

export function LanguageDot({ lang }: { lang: string }) {
  if (!lang) return null;
  return (
    <span className="gh-lang-chip">
      <span className="gh-lang-dot" style={{ backgroundColor: langColor(lang) }} />
      <span>{lang}</span>
    </span>
  );
}

export function LanguageBar({ languages, showLegend = false }: { languages: readonly LanguageSlice[]; showLegend?: boolean }) {
  if (!languages.length) return null;
  return (
    <div>
      <div className="gh-lang-track" role="img" aria-label={languages.map((l) => `${l.name} ${l.pct}%`).join(', ')}>
        {languages.map((slice, index) => (
          <div
            key={slice.name}
            style={{
              width: `${slice.pct}%`,
              backgroundColor: langColor(slice.name, index),
              borderLeft: index > 0 ? '1px solid var(--bg-elevated)' : 'none',
            }}
          />
        ))}
      </div>
      {showLegend && (
        <div className="gh-lang-legend">
          {languages.map((slice, index) => (
            <span key={slice.name} className="gh-lang-legend-item">
              <span className="gh-lang-dot" style={{ backgroundColor: langColor(slice.name, index) }} />
              <span style={{ color: 'var(--fg-2)' }}>{slice.name}</span>
              <span>{slice.pct}%</span>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

export function ContributionHeatmap({
  levels,
  counts,
  dates,
  totalLabel,
  lessLabel,
  moreLabel,
}: {
  levels: readonly number[];
  counts?: readonly number[];
  dates?: readonly string[];
  totalLabel: string;
  lessLabel: string;
  moreLabel: string;
}) {
  if (!levels.length) return null;
  const cellBg = (lvl: number) => {
    if (lvl <= 0) return 'var(--bg-muted)';
    const alpha = lvl === 1 ? 26 : lvl === 2 ? 48 : lvl === 3 ? 72 : 100;
    return `color-mix(in oklab, var(--chart-1) ${alpha}%, var(--bg-elevated))`;
  };
  return (
    <div className="gh-heatmap-wrap">
      <div className="gh-heatmap" role="img" aria-label={totalLabel}>
        {levels.map((lvl, idx) => {
          const dateStr = dates?.[idx];
          const countNum = counts?.[idx];
          const tip = dateStr && countNum !== undefined ? `${dateStr} · ${countNum}` : undefined;
          return <span key={idx} className="gh-heat-cell" style={{ backgroundColor: cellBg(lvl) }} title={tip} />;
        })}
      </div>
      <div className="gh-heat-foot">
        <span>{totalLabel}</span>
        <span className="gh-heat-legend">
          <span>{lessLabel}</span>
          {[0, 1, 2, 3, 4].map((lvl) => (
            <span key={lvl} className="gh-heat-legend-box" style={{ backgroundColor: cellBg(lvl) }} />
          ))}
          <span>{moreLabel}</span>
        </span>
      </div>
    </div>
  );
}
