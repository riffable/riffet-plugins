// Uses only Riffet theme roles and `--riffet-*` tokens pushed to the isolated frame.
export const STYLES = `
:root {
  --gh-ease-decel: cubic-bezier(0.05, 0.7, 0.1, 1);
  --gh-ease-std: cubic-bezier(0.2, 0, 0, 1);
}

html, body, #root {
  margin: 0;
  height: 100%;
  background: var(--bg);
  color: var(--fg);
  font-family: var(--riffet-font-sans);
  overflow: hidden;
}

html.gh-lock-overscroll-x,
html.gh-lock-overscroll-x body,
html.gh-lock-overscroll-x .gh-scroll {
  overscroll-behavior-x: none;
}

.gh-swipe-pill {
  position: fixed;
  top: 50%;
  z-index: 70;
  pointer-events: none;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 14px;
  border-radius: 999px;
  border: 1px solid var(--line-strong);
  background: var(--bg-popover);
  color: var(--fg);
  font-size: var(--riffet-text-small);
  font-weight: 500;
  box-shadow: var(--shadow-pop);
  opacity: 0;
  transform: translate3d(-16px, -50%, 0);
  transition: opacity 120ms var(--gh-ease-std);
}

.gh-swipe-pill.is-left { left: 16px; }
.gh-swipe-pill.is-right { right: 16px; }
.gh-swipe-pill.is-ready {
  border-color: var(--accent);
  color: var(--accent);
}

.gh-shell {
  display: flex;
  height: 100%;
  min-height: 0;
  overflow: hidden;
  background: var(--bg);
}

.gh-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  position: relative;
  container-type: inline-size;
  container-name: gh-main;
}

.gh-topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 0 28px;
  border-bottom: 1px solid var(--line);
  background: var(--bg);
  flex-shrink: 0;
  min-height: 48px;
}

.gh-top-left {
  display: flex;
  align-items: center;
  gap: 14px;
  min-width: 0;
  flex: 1 1 auto;
  overflow: hidden;
}

.gh-top-right {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 0 1 auto;
  min-width: 0;
  padding: 6px 0;
}

.gh-breadcrumb {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  font-size: var(--riffet-text-ui);
}

.gh-crumb-sep { color: var(--fg-4); }

.gh-crumb-current {
  font-weight: 600;
  color: var(--fg);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.gh-account {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: var(--riffet-text-small);
  color: var(--fg-3);
  font-family: var(--riffet-font-mono);
  white-space: nowrap;
  flex-shrink: 0;
}

.gh-search {
  width: clamp(180px, 22vw, 320px);
  min-width: 140px;
  flex: 0 1 auto;
}

.gh-select-wrap {
  display: inline-flex;
  align-items: center;
  flex: 0 0 auto;
  width: 148px;
}

.gh-select-wrap > button,
.gh-select-wrap > div {
  width: 100%;
}

.gh-scroll {
  flex: 1;
  overflow-y: auto;
  padding: 20px 28px 72px;
}

.gh-container {
  width: 100%;
  max-width: 1600px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 18px;
}

/* Single overview-surface gradient allowed per screen. */
.gh-hero {
  border-radius: var(--riffet-radius-card);
  border: 1px solid var(--line);
  padding: 20px 24px;
  background: linear-gradient(
    135deg,
    color-mix(in oklab, var(--chart-1) 7%, var(--bg-elevated)) 0%,
    var(--bg-subtle) 65%
  );
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  flex-wrap: wrap;
}

.gh-hero-left {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 260px;
  flex: 1 1 320px;
}

.gh-profile-row {
  display: flex;
  align-items: center;
  gap: 14px;
  min-width: 0;
}

.gh-link-reset {
  background: none;
  border: 0;
  padding: 0;
  color: inherit;
  cursor: pointer;
  text-align: left;
  font: inherit;
}

.gh-link-reset:hover .gh-repo-owner,
.gh-link-reset:hover {
  color: var(--accent);
}

.gh-profile-name {
  font-size: 17px;
  font-weight: 600;
  line-height: 24px;
  color: var(--fg);
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}

.gh-profile-handle {
  font-size: var(--riffet-text-small);
  color: var(--fg-3);
  font-family: var(--riffet-font-mono);
  font-weight: 400;
}

.gh-kpi-row {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 28px;
  font-variant-numeric: tabular-nums;
}

.gh-kpi-primary {
  font-size: 24px;
  font-weight: 600;
  line-height: 28px;
  color: var(--fg);
}

.gh-kpi-num {
  font-size: 18px;
  font-weight: 600;
  line-height: 24px;
  color: var(--fg);
}

.gh-kpi-label {
  margin-top: 2px;
  font-size: var(--riffet-text-small);
  color: var(--fg-3);
}

.gh-heatmap-wrap {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
  max-width: 100%;
  overflow-x: auto;
}

.gh-heatmap {
  display: grid;
  grid-template-columns: repeat(26, 11px);
  grid-template-rows: repeat(7, 11px);
  grid-auto-flow: column;
  gap: 3px;
}

.gh-heat-cell {
  width: 11px;
  height: 11px;
  border-radius: 2px;
  transition: opacity 140ms var(--gh-ease-std);
}

.gh-heat-cell:hover { opacity: 0.72; }

.gh-heat-foot {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: var(--riffet-text-small);
  color: var(--fg-3);
  font-variant-numeric: tabular-nums;
}

.gh-heat-legend {
  display: inline-flex;
  align-items: center;
  gap: 3px;
}

.gh-heat-legend-box {
  width: 9px;
  height: 9px;
  border-radius: 2px;
  display: inline-block;
}

.gh-grid-2 {
  display: grid;
  grid-template-columns: minmax(0, 1.45fr) minmax(0, 1fr);
  gap: 24px;
  align-items: start;
}

.gh-section {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
}

.gh-section-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.gh-section-title {
  margin: 0;
  font-size: 13.5px;
  font-weight: 600;
  color: var(--fg);
}

.gh-meta {
  font-size: var(--riffet-text-small);
  color: var(--fg-3);
  font-variant-numeric: tabular-nums;
}

.gh-flat-list {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--line);
  border-radius: var(--riffet-radius-card);
  background: var(--bg-elevated);
  overflow: hidden;
}

.gh-flat-row {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 13px 16px;
  border-top: 1px solid var(--line-soft);
  cursor: pointer;
  transition: background-color 140ms var(--gh-ease-std);
}

.gh-flat-row:first-child { border-top: 0; }
.gh-flat-row:hover { background: var(--bg-hover); }
.gh-flat-row.is-active { background: var(--accent-soft); }
.gh-flat-row.is-dim { opacity: 0.62; }

.gh-row-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.gh-row-title-line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.gh-repo-title {
  font-size: var(--riffet-text-ui);
  font-weight: 500;
  color: var(--fg);
}

.gh-repo-owner {
  font-weight: 400;
  color: var(--fg-3);
}

.gh-row-desc {
  margin: 0;
  font-size: var(--riffet-text-small);
  line-height: 19px;
  color: var(--fg-2);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.gh-clamp-2 {
  white-space: normal;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.gh-row-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  font-size: var(--riffet-text-small);
  color: var(--fg-3);
  font-variant-numeric: tabular-nums;
  margin-top: 2px;
}

.gh-lang-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--fg-2);
  font-weight: 500;
}

.gh-note-inline {
  margin-top: 2px;
  font-size: var(--riffet-text-small);
  color: var(--fg-3);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.gh-row-right {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
  align-self: center;
}

.gh-row-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.gh-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.gh-spacer { flex: 1; }

.gh-toggle-label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: var(--riffet-text-small);
  color: var(--fg-2);
  cursor: pointer;
}

.gh-source-foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-top: 4px;
  font-size: var(--riffet-text-small);
  color: var(--fg-3);
}

.gh-pager {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-top: 6px;
  font-size: var(--riffet-text-small);
  color: var(--fg-3);
  font-variant-numeric: tabular-nums;
}

.gh-avatar {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  border-radius: var(--riffet-radius-container);
  font-weight: 600;
  user-select: none;
}

.gh-avatar-sm { width: 24px; height: 24px; font-size: 11px; }
.gh-avatar-md { width: 32px; height: 32px; font-size: 13px; }
.gh-avatar-lg { width: 48px; height: 48px; font-size: 18px; }

.gh-avatar-img {
  display: block;
  object-fit: cover;
  border: 1px solid var(--line);
  background: var(--bg-subtle);
}

.gh-lang-track {
  display: flex;
  height: 6px;
  width: 100%;
  border-radius: 999px;
  overflow: hidden;
  background: var(--bg-muted);
}

.gh-lang-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 12px;
  margin-top: 8px;
  font-size: var(--riffet-text-small);
  color: var(--fg-3);
  font-variant-numeric: tabular-nums;
}

.gh-lang-legend-item {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.gh-lang-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;
}

/* Repo Full Page — spacious GitHub-like 2-column layout */
.gh-repo-header {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding-bottom: 16px;
  border-bottom: 1px solid var(--line);
}

.gh-repo-header-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}

.gh-repo-desc {
  margin: 4px 0 0;
  font-size: var(--riffet-text-ui);
  line-height: 21px;
  color: var(--fg-2);
  max-width: 820px;
}

.gh-detail-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 300px;
  gap: 28px;
  align-items: start;
}

.gh-readme-card {
  border: 1px solid var(--line);
  border-radius: var(--riffet-radius-card);
  background: var(--bg-elevated);
  overflow: hidden;
  min-width: 0;
}

.gh-readme-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 18px;
  border-bottom: 1px solid var(--line);
  background: var(--bg-subtle);
  font-size: var(--riffet-text-small);
  font-family: var(--riffet-font-mono);
  color: var(--fg-2);
}

.gh-readme-body {
  padding: 24px 28px 32px;
  min-width: 0;
  overflow-x: auto;
}

.gh-sidebar {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}

.gh-side-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 16px;
  border: 1px solid var(--line);
  border-radius: var(--riffet-radius-card);
  background: var(--bg-elevated);
}

.gh-side-card h4 {
  margin: 0;
  font-size: 13px;
  font-weight: 600;
  color: var(--fg);
}

.gh-stat-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}

.gh-stat-cell {
  padding: 8px 10px;
  border-radius: var(--riffet-radius-control);
  background: var(--bg-subtle);
  font-variant-numeric: tabular-nums;
}

.gh-stat-val {
  font-size: 14px;
  font-weight: 600;
  color: var(--fg);
  line-height: 18px;
}

.gh-stat-key {
  font-size: 11px;
  color: var(--fg-3);
  margin-top: 2px;
}

.gh-topics {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.gh-topic-pill {
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--bg-subtle);
  border: 1px solid var(--line);
  font-size: 11.5px;
  color: var(--fg-2);
  font-family: var(--riffet-font-mono);
}

.gh-cmd-box {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 10px;
  border-radius: var(--riffet-radius-control);
  background: var(--bg-subtle);
  border: 1px solid var(--line);
}

.gh-cmd-box code {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  color: var(--fg-2);
  font-family: var(--riffet-font-mono);
}

.gh-contrib-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 4px;
  border-radius: var(--riffet-radius-control);
  cursor: pointer;
}

.gh-contrib-row:hover { background: var(--bg-hover); }

/* Interactive file browser */
.gh-code-grid {
  display: grid;
  grid-template-columns: 280px minmax(0, 1fr);
  gap: 20px;
  align-items: start;
}

.gh-file-crumbs {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  padding: 10px 14px;
  border-bottom: 1px solid var(--line);
  background: var(--bg-subtle);
  font-family: var(--riffet-font-mono);
  font-size: 12px;
}

.gh-code-pre {
  margin: 0;
  padding: 16px 18px;
  font-family: var(--riffet-font-mono);
  font-size: 12.5px;
  line-height: 20px;
  color: var(--fg);
  overflow-x: auto;
  white-space: pre;
  tab-size: 2;
}

/* Native GitHub Markdown rendering (.gh-md) */
.gh-md {
  font-size: 14px;
  line-height: 1.68;
  color: var(--fg);
  word-wrap: break-word;
}

.gh-md > *:first-child { margin-top: 0 !important; }
.gh-md > *:last-child { margin-bottom: 0 !important; }

.gh-md h1, .gh-md h2, .gh-md h3, .gh-md h4, .gh-md h5, .gh-md h6 {
  margin: 24px 0 12px;
  font-weight: 600;
  line-height: 1.3;
  color: var(--fg);
}

.gh-md h1 {
  font-size: 24px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--line);
}

.gh-md h2 {
  font-size: 19px;
  padding-bottom: 6px;
  border-bottom: 1px solid var(--line-soft);
}

.gh-md h3 { font-size: 16px; }
.gh-md h4 { font-size: 14.5px; }
.gh-md h5, .gh-md h6 { font-size: 13.5px; color: var(--fg-2); }

.gh-md p { margin: 0 0 14px; color: var(--fg); }

.gh-md a {
  color: var(--accent);
  text-decoration: none;
}

.gh-md a:hover { text-decoration: underline; }

.gh-md ul, .gh-md ol {
  margin: 0 0 14px;
  padding-left: 24px;
}

.gh-md li { margin: 4px 0; }
.gh-md li > p { margin: 4px 0; }

.gh-md hr {
  border: 0;
  border-top: 1px solid var(--line);
  margin: 22px 0;
}

.gh-md blockquote {
  margin: 0 0 14px;
  padding: 6px 14px;
  border-left: 3px solid var(--line-strong);
  color: var(--fg-2);
  background: var(--bg-subtle);
  border-radius: 0 var(--riffet-radius-control) var(--riffet-radius-control) 0;
}

.gh-md blockquote > *:last-child { margin-bottom: 0; }

.gh-md code {
  font-family: var(--riffet-font-mono);
  font-size: 0.88em;
  padding: 2px 5px;
  border-radius: 4px;
  background: var(--bg-subtle);
  border: 1px solid var(--line-soft);
  color: var(--fg);
}

.gh-md-code-wrap {
  position: relative;
  margin: 0 0 16px;
  border-radius: var(--riffet-radius-container);
  border: 1px solid var(--line);
  background: var(--bg-subtle);
  overflow: hidden;
}

.gh-md-code-copy {
  position: absolute;
  top: 6px;
  right: 6px;
  opacity: 0;
  transition: opacity 140ms var(--gh-ease-std);
  z-index: 2;
}

.gh-md-code-wrap:hover .gh-md-code-copy,
.gh-md-code-wrap:focus-within .gh-md-code-copy {
  opacity: 1;
}

.gh-md-pre {
  margin: 0;
  padding: 14px 16px;
  overflow-x: auto;
  font-family: var(--riffet-font-mono);
  font-size: 12.5px;
  line-height: 1.55;
  color: var(--fg);
  background: transparent;
}

.gh-md-pre code {
  padding: 0;
  border: 0;
  background: transparent;
  font-size: inherit;
}

.gh-md-table-wrap {
  width: 100%;
  overflow-x: auto;
  margin: 0 0 16px;
}

.gh-md table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
}

.gh-md th, .gh-md td {
  padding: 8px 12px;
  border: 1px solid var(--line);
  text-align: left;
  vertical-align: top;
}

.gh-md th {
  background: var(--bg-subtle);
  font-weight: 600;
  color: var(--fg);
}

.gh-md details {
  margin: 0 0 14px;
  padding: 10px 14px;
  border: 1px solid var(--line);
  border-radius: var(--riffet-radius-container);
  background: var(--bg-subtle);
}

.gh-md summary {
  cursor: pointer;
  font-weight: 600;
  color: var(--fg);
}

.gh-md kbd {
  display: inline-block;
  padding: 1px 6px;
  font-family: var(--riffet-font-mono);
  font-size: 11.5px;
  line-height: 18px;
  color: var(--fg);
  background: var(--bg-subtle);
  border: 1px solid var(--line-strong);
  border-radius: 4px;
}

.gh-md-img {
  display: inline-block;
  max-width: 100%;
  height: auto;
  border-radius: var(--riffet-radius-control);
  vertical-align: middle;
}

.gh-md-badge-img {
  display: inline-block;
  vertical-align: middle;
  max-width: 100%;
  height: auto;
  margin: 2px 4px 2px 0;
}

.gh-md-badge-placeholder {
  display: inline-block;
  padding: 1px 6px;
  margin: 2px 4px 2px 0;
  border-radius: 4px;
  background: var(--bg-subtle);
  border: 1px solid var(--line);
  font-size: 11px;
  color: var(--fg-3);
  vertical-align: middle;
}

.gh-md-img-loading {
  display: inline-block;
  padding: 8px 12px;
  border-radius: var(--riffet-radius-control);
  background: var(--bg-subtle);
  font-size: 12px;
  color: var(--fg-3);
}

.gh-md-checkbox {
  margin-right: 6px;
  vertical-align: middle;
}

.gh-md-alert {
  margin: 0 0 14px;
  padding: 10px 14px;
  border-left: 3px solid var(--accent);
  border-radius: 0 var(--riffet-radius-control) var(--riffet-radius-control) 0;
  background: var(--bg-subtle);
}

.gh-md-alert.is-tip { border-left-color: var(--success, #2da44e); }
.gh-md-alert.is-warning { border-left-color: var(--warning, #d29922); }
.gh-md-alert.is-caution { border-left-color: var(--danger, #cf222e); }
.gh-md-alert-title { font-weight: 600; margin-bottom: 6px !important; }

/* Release card */
.gh-release-card {
  border: 1px solid var(--line);
  border-radius: var(--riffet-radius-card);
  background: var(--bg-elevated);
  overflow: hidden;
}

.gh-release-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 18px;
  border-bottom: 1px solid var(--line-soft);
  background: var(--bg-subtle);
}

.gh-release-body {
  padding: 16px 20px;
}

/* Pinned repo grid on Owner page */
.gh-pinned-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
  gap: 12px;
}

.gh-pinned-card {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 14px 16px;
  border-radius: var(--riffet-radius-container);
  border: 1px solid var(--line);
  background: var(--bg-elevated);
  cursor: pointer;
  transition: background-color 140ms var(--gh-ease-std), border-color 140ms var(--gh-ease-std);
}

.gh-pinned-card:hover {
  background: var(--bg-hover);
  border-color: var(--line-strong);
}

.gh-src-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 1px 7px;
  border-radius: 4px;
  background: var(--bg-subtle);
  border: 1px solid var(--line);
  font-size: 11px;
  line-height: 17px;
  color: var(--fg-2);
  font-variant-numeric: tabular-nums;
}

.gh-src-pill-btn {
  cursor: pointer;
  font: inherit;
  font-size: 11px;
  line-height: 17px;
}

.gh-src-pill-btn:hover {
  border-color: var(--line-strong);
  color: var(--accent);
}

.gh-src-pill-multi {
  border-color: color-mix(in srgb, var(--chart-1) 40%, transparent);
  background: color-mix(in srgb, var(--chart-1) 10%, var(--bg-elevated));
  color: var(--fg);
}

.gh-src-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.gh-src-status-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  font-size: var(--riffet-text-small);
  color: var(--fg-3);
  font-variant-numeric: tabular-nums;
}

.gh-src-status-item {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.gh-empty-box {
  padding: 36px 20px;
  text-align: center;
  font-size: var(--riffet-text-small);
  color: var(--fg-3);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
}

.gh-loading-row {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: var(--fg-3);
  font-size: var(--riffet-text-small);
}

/* Quick jump banner when searching owner/repo */
.gh-direct-jump {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 14px;
  border-radius: var(--riffet-radius-container);
  border: 1px solid var(--line);
  background: var(--bg-subtle);
}

/* In-frame toast */
.gh-toast {
  position: fixed;
  right: 20px;
  bottom: 20px;
  padding: 8px 14px;
  border-radius: 8px;
  background: var(--toast, #25272b);
  color: #ffffff;
  font-size: var(--riffet-text-small);
  box-shadow: var(--shadow-pop);
  z-index: 60;
  animation: gh-fade-up 160ms var(--gh-ease-decel) both;
  pointer-events: none;
}

/* Floating compare bar */
.gh-compare-bar {
  position: fixed;
  left: 50%;
  bottom: 18px;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border-radius: var(--riffet-radius-card);
  border: 1px solid var(--line-strong);
  background: var(--bg-popover);
  box-shadow: var(--shadow-pop);
  z-index: 30;
  animation: gh-fade-up 180ms var(--gh-ease-decel) both;
}

/* Modal */
.gh-modal-backdrop {
  position: fixed;
  inset: 0;
  background: color-mix(in srgb, var(--bg) 68%, transparent);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  z-index: 50;
}

.gh-modal {
  width: 860px;
  max-width: 100%;
  max-height: 82vh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border-radius: var(--riffet-radius-card);
  border: 1px solid var(--line);
  background: var(--bg-popover);
  box-shadow: var(--shadow-pop);
  animation: gh-fade-up 200ms var(--gh-ease-decel) both;
}

.gh-modal-sm { width: 440px; }

.gh-modal-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 16px;
  border-bottom: 1px solid var(--line);
  font-size: 14px;
  font-weight: 600;
}

.gh-modal-body {
  overflow: auto;
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.gh-table {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--riffet-text-small);
}

.gh-table th, .gh-table td {
  padding: 10px 12px;
  border-bottom: 1px solid var(--line);
  text-align: left;
  vertical-align: top;
}

.gh-table th {
  color: var(--fg-3);
  font-weight: 500;
  width: 112px;
}

@keyframes gh-fade-up {
  from { opacity: 0; transform: translateY(4px); }
  to { opacity: 1; transform: translateY(0); }
}

.gh-enter { animation: gh-fade-up 180ms var(--gh-ease-decel) both; }

@container gh-main (max-width: 1080px) {
  .gh-account, .gh-sync-label { display: none; }
  .gh-detail-grid { grid-template-columns: 1fr; }
  .gh-code-grid { grid-template-columns: 1fr; }
}

@container gh-main (max-width: 900px) {
  .gh-grid-2 { grid-template-columns: 1fr; gap: 20px; }
  .gh-heatmap-wrap { align-items: flex-start; }
}

@container gh-main (max-width: 680px) {
  .gh-topbar { flex-wrap: wrap; padding: 6px 14px; gap: 8px; }
  .gh-top-right { width: 100%; }
  .gh-search { flex: 1; width: auto; }
  .gh-scroll { padding: 14px 14px 64px; }
  .gh-readme-body { padding: 16px 16px 24px; }
}

@media (prefers-reduced-motion: reduce) {
  .gh-enter, .gh-compare-bar, .gh-modal, .gh-toast {
    animation: none !important;
    transform: none !important;
  }
}
`;
