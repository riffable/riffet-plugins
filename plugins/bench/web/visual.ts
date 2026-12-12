/// <reference lib="dom" />

type Row = { kind: 'value' | 'edit' | 'link' | 'toggle' | 'forget'; label: string; value: string };
type Group = { heading: string; rows: Row[]; empty?: string };
type Layout = { title: string; sections: Group[]; rationale: string };

function record(value: unknown, fields: string[]): value is Record<string, unknown> {
  return (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).every((field) => fields.includes(field))
  );
}

function text(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.length <= max && !!value.trim();
}

function row(value: unknown): value is Row {
  return (
    record(value, ['label', 'value', 'kind']) &&
    text(value.label, 60) &&
    text(value.value, 120) &&
    typeof value.kind === 'string' &&
    ['value', 'edit', 'link', 'toggle', 'forget'].includes(value.kind) &&
    (value.kind !== 'toggle' || value.value === 'on' || value.value === 'off')
  );
}

function group(value: unknown): value is Group {
  return (
    record(value, ['heading', 'rows', 'empty']) &&
    text(value.heading, 32) &&
    Array.isArray(value.rows) &&
    value.rows.length > 0 &&
    value.rows.length <= 6 &&
    value.rows.every(row) &&
    ((value.empty === undefined && !value.rows.some((r) => r.kind === 'forget')) || text(value.empty, 80))
  );
}

function layout(answer: string): Layout | null {
  if (answer.length > 64_000) return null;
  const code = answer.trim().match(/^```json\s*\n([\s\S]*?)\n```$/im);
  let data: unknown;
  try {
    data = JSON.parse(code?.[1] ?? answer);
  } catch {
    return null;
  }
  if (
    !record(data, ['title', 'sections', 'rationale']) ||
    !text(data.title, 48) ||
    !text(data.rationale, 1200) ||
    !Array.isArray(data.sections) ||
    !data.sections.length ||
    data.sections.length > 5 ||
    !data.sections.every(group)
  )
    return null;
  return { title: data.title, sections: data.sections, rationale: data.rationale };
}

function node(tag: string, cls: string, content?: string) {
  const el = document.createElement(tag);
  el.className = cls;
  if (content !== undefined) el.textContent = content;
  return el;
}

/** A read-only specimen. Only validated row kinds affect styling. All answer text stays literal. */
export function visual(taskId: string, answer: string, zh: boolean): HTMLElement | null {
  if (taskId !== 'member-settings') return null;
  const plan = layout(answer);
  if (!plan) return null;
  const root = node('section', 'bench-layout');
  root.setAttribute('aria-label', zh ? '成员设置预览' : 'Member settings preview');
  root.append(node('style', '', css), node('strong', 'bl-title', plan.title));
  for (const section of plan.sections) {
    const list = node('ul', 'bl-list');
    for (const entry of section.rows) {
      const line = node('li', 'bl-row');
      let value = entry.value;
      if (entry.kind === 'toggle') value = value === 'on' ? (zh ? '已开启' : 'On') : zh ? '已关闭' : 'Off';
      const detail = node('span', 'bl-' + entry.kind, value);
      if (entry.kind === 'link') {
        const arrow = node('span', '', ' ›');
        arrow.setAttribute('aria-hidden', 'true');
        detail.append(arrow);
      }
      line.append(node('span', '', entry.label), detail);
      list.append(line);
    }
    if (section.empty) {
      const empty = node('li', 'bl-empty');
      empty.append(node('span', '', zh ? '无笔记时' : 'Without notes'), node('span', '', section.empty));
      list.append(empty);
    }
    root.append(node('strong', 'bl-heading', section.heading), list);
  }
  root.append(node('div', 'bl-reason', plan.rationale));
  return root;
}

const css = `
.bench-layout {
  display:grid; grid-template-columns:minmax(0,1fr); gap:var(--riffet-space-2); container-type:inline-size;
  padding:var(--riffet-space-4); overflow-wrap:anywhere; border-radius:var(--riffet-radius-card);
  color:var(--fg); background:var(--bg-subtle); font:var(--riffet-text-ui)/var(--riffet-leading-ui) var(--riffet-font-sans);
}
.bench-layout .bl-title {font-size:var(--riffet-text-reading)}
.bench-layout .bl-heading {margin-top:var(--riffet-space-2);font-weight:600}
.bench-layout .bl-list {
  list-style:none;padding:0 var(--riffet-space-3);margin:0;background:var(--bg-elevated);
  border-radius:var(--riffet-radius-container)
}
.bench-layout .bl-list li {
  display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr); align-items:center;
  gap:var(--riffet-space-2);padding:var(--riffet-space-2) 0
}
.bench-layout .bl-list li+li {border-top:var(--riffet-border-width) solid var(--line)}
.bench-layout .bl-list li span:last-child {justify-self:end}
.bench-layout .bl-edit {background:var(--bg-subtle);border-radius:var(--riffet-radius-control);padding:var(--riffet-space-1) var(--riffet-space-2)}
.bench-layout .bl-forget {color:var(--danger)}
.bench-layout :is(.bl-value,.bl-link,.bl-toggle,.bl-reason) {color:var(--fg-2)}
.bench-layout .bl-empty {color:var(--fg-3);font-size:var(--riffet-text-small)}
.bench-layout .bl-reason {white-space:pre-wrap;margin-top:var(--riffet-space-2);line-height:var(--riffet-leading-reading)}
@container (max-width:20rem) {
  .bench-layout .bl-list li {grid-template-columns:minmax(0,1fr);gap:var(--riffet-space-1)}
  .bench-layout .bl-list li span:last-child {justify-self:start}
}`;
