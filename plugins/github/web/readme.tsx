import type { ReactNode } from 'react';
import { React } from './controls.js';
import { resolveRepoRelativePath } from './data.js';

const { Button } = React;

export type ProxyImageFn = (params: { url?: string; repoId?: string; path?: string; ref?: string }) => Promise<string | null>;

interface ResolvedImgEntry {
  status: 'loading' | 'ok' | 'failed';
  src?: string;
}

const imgCache = new Map<string, ResolvedImgEntry>();
let onImgReady: (() => void) | null = null;
let imgRedrawTimer: number | undefined;

export function setReadmeImageListener(cb: () => void): void {
  onImgReady = cb;
}

function scheduleImgRedraw(): void {
  if (imgRedrawTimer !== undefined) return;
  imgRedrawTimer = window.setTimeout(() => {
    imgRedrawTimer = undefined;
    onImgReady?.();
  }, 60);
}

function isExternalUrl(raw: string): boolean {
  return /^https?:\/\//i.test(raw) || /^mailto:/i.test(raw);
}

function firstSrcsetUrl(srcset: string): string {
  const first = srcset.split(',')[0]?.trim() ?? '';
  return first.split(/\s+/)[0] ?? '';
}

function parseDimAttr(raw: string | null): number | string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (/^\d+%$/.test(trimmed)) return trimmed;
  const n = parseInt(trimmed, 10);
  if (Number.isFinite(n) && n > 0 && n <= 2400) return n;
  return undefined;
}

function ensureImageLoaded(
  key: string,
  candidates: string[],
  proxyCandidates: Array<{ url?: string; repoId?: string; path?: string; ref?: string }>,
  proxyImage: ProxyImageFn,
  preferProxy: boolean,
): ResolvedImgEntry {
  const hit = imgCache.get(key);
  if (hit) return hit;

  const entry: ResolvedImgEntry = { status: 'loading' };
  imgCache.set(key, entry);

  const run = async () => {
    const tryClientFetch = async (url: string): Promise<string | null> => {
      try {
        const res = await fetch(url, { mode: 'cors' });
        if (!res.ok) return null;
        const blob = await res.blob();
        if (!blob.type.startsWith('image/') && !url.toLowerCase().endsWith('.svg')) return null;
        const finalBlob = blob.type.startsWith('image/') ? blob : new Blob([blob], { type: 'image/svg+xml' });
        return URL.createObjectURL(finalBlob);
      } catch {
        return null;
      }
    };

    if (!preferProxy) {
      for (const url of candidates) {
        const blobUrl = await tryClientFetch(url);
        if (blobUrl) {
          imgCache.set(key, { status: 'ok', src: blobUrl });
          scheduleImgRedraw();
          return;
        }
      }
    }

    for (const proxyParams of proxyCandidates) {
      try {
        const dataUrl = await proxyImage(proxyParams);
        if (dataUrl) {
          imgCache.set(key, { status: 'ok', src: dataUrl });
          scheduleImgRedraw();
          return;
        }
      } catch {
        // try next fallback
      }
    }

    imgCache.set(key, { status: 'failed' });
    scheduleImgRedraw();
  };

  void run();
  return entry;
}

export interface ReadmeRenderContext {
  repoId: string;
  branch: string;
  basePath: string;
  isPrivate: boolean;
  isDark: boolean;
  copyLabel: string;
  proxyImage: ProxyImageFn;
  onOpenExternal(url: string): void;
  onOpenRepoFile(path: string): void;
  onCopy(text: string): void;
}

function renderImageElement(
  el: Element,
  ctx: ReadmeRenderContext,
  key: string,
  overrideSrc?: string,
): ReactNode {
  const rawSrc = (overrideSrc || el.getAttribute('src') || '').trim();
  const canonicalSrc = (el.getAttribute('data-canonical-src') || '').trim();
  if (!rawSrc && !canonicalSrc) return null;

  const alt = el.getAttribute('alt') || '';
  const widthAttr = parseDimAttr(el.getAttribute('width'));
  const heightAttr = parseDimAttr(el.getAttribute('height'));
  const isBadge =
    (typeof heightAttr === 'number' && heightAttr <= 34)
    || /shields\.io|badgen\.net|badge\.svg|badge\.fury\.io|codecov\.io|coveralls\.io/i.test(`${rawSrc} ${canonicalSrc}`);

  let cacheKey = '';
  const candidates: string[] = [];
  const proxyCandidates: Array<{ url?: string; repoId?: string; path?: string; ref?: string }> = [];
  let preferProxy = false;

  if (rawSrc.startsWith('data:image/')) {
    return (
      <img
        key={key}
        src={rawSrc}
        alt={alt}
        className={isBadge ? 'gh-md-badge-img' : 'gh-md-img'}
        style={{
          ...(widthAttr !== undefined ? { width: widthAttr } : {}),
          ...(heightAttr !== undefined ? { height: heightAttr } : {}),
        }}
      />
    );
  }

  if (isExternalUrl(rawSrc) || isExternalUrl(canonicalSrc)) {
    const primary = canonicalSrc && /^https:\/\//i.test(canonicalSrc) ? canonicalSrc : rawSrc;
    cacheKey = `ext:${primary}`;
    if (canonicalSrc && /^https:\/\//i.test(canonicalSrc)) {
      candidates.push(canonicalSrc);
      proxyCandidates.push({ url: canonicalSrc });
    }
    if (rawSrc && /^https:\/\//i.test(rawSrc) && rawSrc !== canonicalSrc) {
      candidates.push(rawSrc);
      proxyCandidates.push({ url: rawSrc });
    }
  } else {
    const resolved = resolveRepoRelativePath(ctx.basePath, rawSrc);
    if (!resolved) return null;
    cacheKey = `repo:${ctx.repoId.toLowerCase()}@${ctx.branch}:${resolved}`;
    const rawUrl = `https://raw.githubusercontent.com/${ctx.repoId}/${encodeURIComponent(ctx.branch)}/${resolved.split('/').map(encodeURIComponent).join('/')}`;
    candidates.push(rawUrl);
    proxyCandidates.push({ repoId: ctx.repoId, path: resolved, ref: ctx.branch });
    preferProxy = ctx.isPrivate;
  }

  const entry = ensureImageLoaded(cacheKey, candidates, proxyCandidates, ctx.proxyImage, preferProxy);
  if (entry.status === 'ok' && entry.src) {
    return (
      <img
        key={key}
        src={entry.src}
        alt={alt}
        className={isBadge ? 'gh-md-badge-img' : 'gh-md-img'}
        style={{
          ...(widthAttr !== undefined ? { width: widthAttr } : {}),
          ...(heightAttr !== undefined ? { height: heightAttr } : {}),
        }}
      />
    );
  }
  if (entry.status === 'loading') {
    if (isBadge) return alt ? <span key={key} className="gh-md-badge-placeholder">{alt}</span> : null;
    return alt ? <span key={key} className="gh-md-img-loading">{alt}</span> : null;
  }
  return alt ? <span key={key} className="gh-md-badge-placeholder">{alt}</span> : null;
}

function scrollToAnchor(slug: string): void {
  const clean = slug.replace(/^#/, '');
  if (!clean) return;
  const target =
    document.getElementById(`user-content-${clean}`)
    ?? document.getElementById(clean)
    ?? document.querySelector(`[data-gh-anchor="${CSS.escape(clean)}"]`);
  if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function pickPictureSrc(pictureEl: Element, isDark: boolean): string | undefined {
  const sources = Array.from(pictureEl.children).filter((ch) => ch.tagName.toLowerCase() === 'source');
  const wanted = isDark ? 'dark' : 'light';
  for (const s of sources) {
    const media = (s.getAttribute('media') || '').toLowerCase();
    const srcset = (s.getAttribute('srcset') || '').trim();
    if (!srcset) continue;
    if (media.includes(`prefers-color-scheme: ${wanted}`) || media.includes(`prefers-color-scheme:${wanted}`)) {
      return firstSrcsetUrl(srcset);
    }
  }
  return undefined;
}

function walkNode(node: ChildNode, ctx: ReadmeRenderContext, key: string): ReactNode {
  if (node.nodeType === Node.TEXT_NODE) {
    return node.textContent;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return null;

  const el = node as Element;
  const tag = el.tagName.toLowerCase();
  const cls = el.getAttribute('class') || '';

  // Skip scripts, styles, GitHub permalink anchor icons, clipboard buttons.
  if (
    tag === 'script' || tag === 'style' || tag === 'iframe' || tag === 'object' || tag === 'embed'
    || tag === 'form' || tag === 'svg' || tag === 'button' || tag === 'clipboard-copy'
  ) {
    return null;
  }
  if (tag === 'a' && cls.split(/\s+/).includes('anchor')) {
    return null;
  }

  // Handle GitHub <themed-picture> / <picture>.
  if (tag === 'themed-picture') {
    const pic = el.querySelector('picture');
    if (pic) return walkNode(pic, ctx, `${key}-pic`);
    const img = el.querySelector('img');
    if (img) return renderImageElement(img, ctx, `${key}-img`);
    return null;
  }
  if (tag === 'picture') {
    const img = el.querySelector('img');
    if (!img) return null;
    const themedSrc = pickPictureSrc(el, ctx.isDark);
    return renderImageElement(img, ctx, `${key}-pimg`, themedSrc);
  }
  if (tag === 'img') {
    return renderImageElement(el, ctx, key);
  }

  // GitHub heading wrapper <div class="markdown-heading"><h2>...</h2><a id="user-content-..."></a></div>
  if (tag === 'div' && cls.split(/\s+/).includes('markdown-heading')) {
    const heading = Array.from(el.children).find((ch) => /^h[1-6]$/.test(ch.tagName.toLowerCase()));
    const anchor = el.querySelector('a.anchor');
    const anchorId = anchor?.getAttribute('id') || undefined;
    if (heading) {
      const hTag = heading.tagName.toLowerCase();
      const children = Array.from(heading.childNodes).map((ch, idx) => walkNode(ch, ctx, `${key}-h-${idx}`));
      return React.createElement(hTag, { key, ...(anchorId ? { id: anchorId } : {}) }, ...children);
    }
  }

  // GitHub syntax-highlighted code wrapper <div class="highlight ..."><pre>...</pre></div>
  if (tag === 'div' && cls.split(/\s+/).includes('highlight')) {
    const pre = el.querySelector('pre');
    if (pre) {
      const rawCode = el.getAttribute('data-snippet-clipboard-copy-content') ?? pre.textContent ?? '';
      return (
        <div key={key} className="gh-md-code-wrap">
          <div className="gh-md-code-copy">
            <Button size="xs" variant="ghost" onClick={() => ctx.onCopy(rawCode)}>
              {ctx.copyLabel}
            </Button>
          </div>
          <pre className="gh-md-pre"><code>{rawCode}</code></pre>
        </div>
      );
    }
  }

  if (tag === 'pre') {
    const rawCode = el.textContent ?? '';
    return (
      <div key={key} className="gh-md-code-wrap">
        <div className="gh-md-code-copy">
          <Button size="xs" variant="ghost" onClick={() => ctx.onCopy(rawCode)}>
            {ctx.copyLabel}
          </Button>
        </div>
        <pre className="gh-md-pre"><code>{rawCode}</code></pre>
      </div>
    );
  }

  // GitHub markdown alerts (Note / Tip / Important / Warning / Caution).
  if (tag === 'div' && cls.includes('markdown-alert')) {
    const kind = cls.includes('markdown-alert-caution') ? 'caution'
      : cls.includes('markdown-alert-warning') ? 'warning'
      : cls.includes('markdown-alert-tip') ? 'tip'
      : cls.includes('markdown-alert-important') ? 'important'
      : 'note';
    const children = Array.from(el.childNodes).map((ch, idx) => walkNode(ch, ctx, `${key}-al-${idx}`));
    return <div key={key} className={`gh-md-alert is-${kind}`}>{children}</div>;
  }

  // GitHub table wrapper <markdown-accessiblity-table>
  if (tag === 'markdown-accessiblity-table') {
    const children = Array.from(el.childNodes).map((ch, idx) => walkNode(ch, ctx, `${key}-tw-${idx}`));
    return <div key={key} className="gh-md-table-wrap">{children}</div>;
  }

  if (tag === 'table') {
    const children = Array.from(el.childNodes).map((ch, idx) => walkNode(ch, ctx, `${key}-tb-${idx}`));
    return (
      <div key={key} className="gh-md-table-wrap">
        <table>{children}</table>
      </div>
    );
  }

  if (tag === 'a') {
    const href = (el.getAttribute('href') || '').trim();
    const children = Array.from(el.childNodes).map((ch, idx) => walkNode(ch, ctx, `${key}-a-${idx}`));
    if (!href || /^javascript:/i.test(href) || /^data:/i.test(href)) {
      return <span key={key}>{children}</span>;
    }
    return (
      <a
        key={key}
        href={href}
        onClick={(ev) => {
          ev.preventDefault();
          if (href.startsWith('#')) {
            scrollToAnchor(href);
          } else if (isExternalUrl(href)) {
            ctx.onOpenExternal(href);
          } else {
            const resolved = resolveRepoRelativePath(ctx.basePath, href);
            if (resolved) ctx.onOpenRepoFile(resolved);
            else ctx.onOpenExternal(`https://github.com/${ctx.repoId}/blob/${encodeURIComponent(ctx.branch)}/${href.replace(/^\/+/, '')}`);
          }
        }}
      >
        {children}
      </a>
    );
  }

  if (tag === 'input' && (el.getAttribute('type') || '').toLowerCase() === 'checkbox') {
    const checked = el.hasAttribute('checked');
    return <input key={key} type="checkbox" checked={checked} disabled readOnly className="gh-md-checkbox" />;
  }

  if (tag === 'br') return <br key={key} />;
  if (tag === 'hr') return <hr key={key} />;

  const ALLOWED_TAGS = new Set([
    'article', 'section', 'div', 'p', 'span',
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
    'ul', 'ol', 'li', 'dl', 'dt', 'dd',
    'blockquote', 'code', 'strong', 'b', 'em', 'i', 'del', 's', 'sub', 'sup', 'kbd', 'mark', 'small',
    'thead', 'tbody', 'tfoot', 'tr', 'th', 'td',
    'details', 'summary',
  ]);

  const children = Array.from(el.childNodes).map((ch, idx) => walkNode(ch, ctx, `${key}-${idx}`));
  if (!ALLOWED_TAGS.has(tag)) {
    return React.createElement('span', { key }, ...children);
  }

  const align = el.getAttribute('align');
  const id = el.getAttribute('id') || undefined;
  const props: Record<string, unknown> = { key };
  if (id && /^user-content-[A-Za-z0-9_-]+$/.test(id)) props.id = id;
  if (align === 'center' || align === 'right' || align === 'left') {
    props.style = { textAlign: align };
  }
  if (tag === 'details' && el.hasAttribute('open')) props.open = true;
  if (tag === 'td' || tag === 'th') {
    const colSpan = parseInt(el.getAttribute('colspan') || '', 10);
    const rowSpan = parseInt(el.getAttribute('rowspan') || '', 10);
    if (Number.isFinite(colSpan) && colSpan > 1 && colSpan <= 20) props.colSpan = colSpan;
    if (Number.isFinite(rowSpan) && rowSpan > 1 && rowSpan <= 20) props.rowSpan = rowSpan;
  }
  if (tag === 'p' && cls.includes('markdown-alert-title')) {
    props.className = 'gh-md-alert-title';
  }

  return React.createElement(tag, props, ...children);
}

// Parse HTML into a DOM Document once per unique HTML string.
const parsedDocCache = new Map<string, Element | null>();

function parseHtmlRoot(html: string): Element | null {
  if (!html) return null;
  const hit = parsedDocCache.get(html);
  if (hit !== undefined) return hit;
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const root = doc.querySelector('article.markdown-body') ?? doc.querySelector('#readme') ?? doc.body;
  parsedDocCache.set(html, root);
  if (parsedDocCache.size > 30) {
    const oldest = parsedDocCache.keys().next().value;
    if (oldest) parsedDocCache.delete(oldest);
  }
  return root;
}

export function ReadmeHtml({
  html,
  repoId,
  branch,
  basePath = 'README.md',
  isPrivate = false,
  isDark = false,
  copyLabel,
  proxyImage,
  onOpenExternal,
  onOpenRepoFile,
  onCopy,
}: {
  html: string;
  repoId: string;
  branch: string;
  basePath?: string;
  isPrivate?: boolean;
  isDark?: boolean;
  copyLabel: string;
  proxyImage: ProxyImageFn;
  onOpenExternal(url: string): void;
  onOpenRepoFile(path: string): void;
  onCopy(text: string): void;
}) {
  const root = parseHtmlRoot(html);
  if (!root) return null;
  const ctx: ReadmeRenderContext = {
    repoId,
    branch,
    basePath,
    isPrivate,
    isDark,
    copyLabel,
    proxyImage,
    onOpenExternal,
    onOpenRepoFile,
    onCopy,
  };
  const nodes = Array.from(root.childNodes).map((ch, idx) => walkNode(ch, ctx, `md-${idx}`));
  return <div className="gh-md">{nodes}</div>;
}
