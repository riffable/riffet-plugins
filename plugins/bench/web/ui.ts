/// <reference lib="dom" />
import { React } from './controls.js';
import type { ReactNode } from 'react';
import type { Action, Experiment, Plan, Question, Snapshot, Trial } from '../types.js';

let zh = true;
export const language = (locale: string) => {
  zh = locale.startsWith('zh');
};
export const tr = (cn: string, en: string) => (zh ? cn : en);
export const question = (q: Question) => (zh ? q.title : q.titleEn);
export const names = (e: Experiment) => e.configs.map((c) => [c.name, c.effort].filter(Boolean).join(' · '));
export const money = (n?: number | null) => (n == null ? '—' : '$' + n.toFixed(n > 0 && n < 0.01 ? 4 : 2));
export const duration = (s: number | null) =>
  s == null ? '—' : s < 60 ? s.toFixed(1) + 's' : Math.floor(s / 60) + 'm ' + Math.floor(s % 60) + 's';
export const stamp = (e: Experiment) =>
  new Date(e.started).toLocaleString(zh ? 'zh-CN' : 'en', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
export const modeName = (value: Plan['mode']) =>
  value === 'standard' ? tr('直接调用模型', 'Call model directly') : tr('运行 Agent', 'Run Agent');
export const mode = (e: Experiment) => modeName(e.plan.mode);
export const status = (e: Experiment) =>
  ({
    running: tr('运行中', 'Running'),
    stopping: tr('正在停止', 'Stopping'),
    stopped: tr('已停止', 'Stopped'),
    interrupted: tr('中断', 'Interrupted'),
    finished: tr('已结束', 'Finished'),
  })[e.state];
export const gradeNames = () => ({
  accept: tr('直接采纳', 'Accept'),
  edit: tr('小改后采纳', 'Minor edits'),
  redo: tr('重做', 'Rework'),
  reject: tr('放弃', 'Reject'),
});
export const verdict = (t: Trial) =>
  t.grade
    ? gradeNames()[t.grade]
    : {
        pass: tr('通过', 'Pass'),
        fail: tr('未通过', 'Failed'),
        review: tr('待评', 'Pending'),
        cancel: tr('已取消', 'Cancelled'),
        error: tr('缺测', 'Missing'),
        timeout: tr('超时', 'Timeout'),
      }[t.verdict];
export type Body = Node | string | null | undefined | false;
export function el<K extends keyof HTMLElementTagNameMap>(name: K, cls = '', ...children: Body[]) {
  const node = document.createElement(name);
  if (cls) node.className = cls;
  for (const child of children) if (child != null && child !== false) node.append(child);
  return node;
}
export const div = (cls: string, ...children: Body[]) => el('div', cls, ...children);
export const row = (...children: Body[]) => div('rb-row', ...children);
export const split = (...children: Body[]) => div('rb-row rb-between', ...children);
export const stack = (...children: Body[]) => div('rb-stack', ...children);
export const note = (s: string) => el('small', 'rb-note', s);
export const heading = (s: string) => el('h2', 'rb-title', s);
export function button(label: string, fn: () => unknown, cls = '') {
  const variant = cls.includes('rb-danger')
    ? cls.includes('rb-quiet')
      ? 'danger-ghost'
      : 'danger'
    : cls === 'rb-action'
      ? 'primary'
      : cls === 'rb-quiet'
        ? 'quiet'
        : 'secondary';
  const b = el('button', React.buttonVariants({ variant }), label);
  b.type = 'button';
  b.onclick = () => {
    void fn();
  };
  return b;
}
// Chart and review pages build DOM fragments. The control owns its React root and any open menu.
class BenchControl extends HTMLElement {
  view?: ReactNode;
  root?: ReturnType<typeof React.createRoot>;
  connectedCallback() {
    this.root ??= React.createRoot(this);
    this.root.render(this.view);
  }
  disconnectedCallback() {
    queueMicrotask(() => {
      if (this.isConnected) return;
      this.root?.unmount();
      this.root = undefined;
    });
  }
}
customElements.define('bench-control', BenchControl);
function control(view: ReactNode, cls: string) {
  const host = new BenchControl();
  host.className = cls;
  host.view = view;
  return host;
}
export function select(label: string, items: [string, string][], value: string, onChange: (v: string) => void) {
  return control(
    React.createElement(React.Select, { label, options: items.map(([value, label]) => ({ value, label })), value, onChange }),
    'rb-select'
  );
}
export function checkbox(label: string, checked: boolean, onChange: (v: boolean) => void) {
  return el(
    'label',
    'rb-check',
    control(React.createElement(React.Checkbox, { checked, onCheckedChange: onChange }), 'rb-box'),
    label
  );
}
export function disclosure(label: string | HTMLElement, ...body: Body[]) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('viewBox', '0 0 16 16');
  const path = document.createElementNS(svg.namespaceURI, 'path');
  path.setAttribute('d', 'M6 3.5 10.5 8 6 12.5');
  path.setAttribute('fill', 'none');
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-width', '1.25');
  path.setAttribute('stroke-linecap', 'round');
  path.setAttribute('stroke-linejoin', 'round');
  path.setAttribute('vector-effect', 'non-scaling-stroke');
  svg.append(path);
  return el('details', 'rb-details', el('summary', '', svg, label), stack(...body));
}

export function material(q: Question) {
  const text = (s: string) => el('p', 'rb-text', s.trim());
  if (!q.codeRange) return text(q.brief);
  const [start, end] = q.codeRange;
  return div(
    'rb-material',
    text(q.brief.slice(0, start)),
    el('pre', 'rb-text', q.brief.slice(start, end)),
    end < q.brief.length && text(q.brief.slice(end))
  );
}
export function table(headers: string[], rows: Body[][]) {
  return div(
    'rb-table',
    el(
      'table',
      '',
      el('thead', '', el('tr', '', ...headers.map((s) => el('th', '', s)))),
      el('tbody', '', ...rows.map((cells) => el('tr', '', ...cells.map((c) => el('td', '', c)))))
    )
  );
}
export type Panel = 'rank' | 'runs' | 'library' | 'review' | 'new' | 'confirm' | 'answer' | 'duel' | 'stop' | 'delete';
export interface App {
  data: Snapshot;
  questions: Question[];
  version: string;
  zh: boolean;
  area: HTMLElement;
  go: (panel: Panel, id?: string) => void;
  load: (id: string, panel: Panel) => Promise<void>;
  run: (action: Action, after?: Panel, id?: string) => Promise<void>;
  query: <T>(type: string, params?: Record<string, string>) => Promise<T>;
  fail: (e: unknown) => void;
  paint: () => void;
  isCurrent: () => boolean;
}
export function scores(t: Trial) {
  const reasons: Record<string, string> = {
    EMPTY: tr('回答为空', 'Empty answer'),
    CUT_OFF: tr('输出截断', 'Output truncated'),
    AGENT_FAILED: tr('会话未完成', 'Conversation incomplete'),
    BLOCKED: tr('缺少前序交付物', 'Missing prior solution'),
    PLUGIN_AGENT_STOP_UNCONFIRMED: tr('未确认停止', 'Stop unconfirmed'),
    ERROR: tr('请求失败', 'Request failed'),
    SANDBOX_FAILED: tr('验收环境异常', 'Verifier failed'),
    PLUGIN_MODEL_UNAVAILABLE: tr('模型不可用', 'Model unavailable'),
    INVALID_INPUT: tr('配置无效', 'Invalid configuration'),
  };
  return [verdict(t), duration(t.ms / 1000), money(t.cost), t.reason && reasons[t.reason]].filter(Boolean).join(' · ');
}

export const assessment = (auto: boolean) => (auto ? tr('自动验收', 'Automatic checks') : tr('人工评审', 'Manual review'));
