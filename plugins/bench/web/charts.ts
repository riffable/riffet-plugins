/// <reference lib="dom" />
import type { ChartRow } from '../types';

type Axis = 'cost' | 'seconds' | 'tokens';
type Metric = 'passed' | 'stable';
type Options = { zh: boolean; selected: string[]; onSelect: (id: string) => void };
type Entry = { row: ChartRow; count: number; rate: number; rank: number };
type Point = Entry & { x: number; frontier: boolean };
const axes: Axis[] = ['cost', 'seconds', 'tokens'];
const measured = (n: number | null): n is number => n != null && Number.isFinite(n) && n >= 0;
const title = (row: ChartRow) => [row.name, row.effort].filter(Boolean).join(' · ');

// Display preferences survive the enclosing page rebuilding after a comparison change.
// They belong only to the current view and never change stored experiment results.
const preferences = {
  axis: undefined as Axis | undefined,
  metric: 'passed' as Metric,
  limits: new Map<Axis, number>(),
  minimum: 75,
};

function rankRows(rows: ChartRow[], metric: Metric): Entry[] {
  const entries: Entry[] = [];
  for (const row of rows) {
    const count = row[metric];
    if (row.total > 0 && measured(count) && count <= row.passed) entries.push({ row, count, rate: count / row.total, rank: 0 });
  }
  entries.sort((a, b) => b.rate - a.rate);
  entries.forEach((entry, i) => {
    const previous = entries[i - 1];
    entry.rank = previous?.rate === entry.rate ? previous.rank : i + 1;
  });
  return entries;
}

// Measured points only. For equal x, the best rate comes first. Identical pairs
// share a place on the frontier, but only a single vertex is drawn there.
function tradeoffs(entries: Entry[], axis: Axis) {
  const points: Point[] = [];
  for (const entry of entries) {
    const x = entry.row[axis];
    if (measured(x)) points.push({ ...entry, x, frontier: false });
  }
  points.sort((a, b) => a.x - b.x || b.rate - a.rate);
  const frontier: Point[] = [];
  for (const p of points) {
    const last = frontier.at(-1);
    if (!last || p.rate > last.rate) {
      p.frontier = true;
      frontier.push(p);
    } else if (p.x === last.x && p.rate === last.rate) p.frontier = true;
  }
  return { points, frontier };
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text != null) el.textContent = text;
  return el;
}

function label(cls: string, text?: string) {
  return element('span', cls, text);
}
function block(cls: string) {
  return element('div', cls);
}
function button(cls: string, name: string, onClick: () => void) {
  const el = element('button', cls, name);
  el.type = 'button';
  el.onclick = onClick;
  return el;
}

function picker(text: string, values: number[], chosen: number, format: (n: number) => string, set: (n: number) => void) {
  const field = element('label', 'bc-field', text);
  const select = element('select', '');
  for (const v of values) {
    const option = element('option', '', format(v));
    option.value = String(v);
    option.selected = v === chosen;
    select.append(option);
  }
  select.onchange = () => set(Number(select.value));
  field.append(select);
  return field;
}

type Marker = { point: Point; dot: HTMLButtonElement; name: HTMLElement; number: HTMLElement; selected: boolean };

// Keep point coordinates fixed. Place the most important labels first, then
// try a rank alone; the corresponding bar remains accessible at any density.
function placeLabels(markers: Marker[], width: number, height: number) {
  if (!width || !height) return;
  const list = markers.map((m) => ({
    ...m,
    x: m.dot.offsetLeft,
    y: m.dot.offsetTop,
    nameWidth: m.name.offsetWidth,
    rankWidth: m.number.offsetWidth,
    h: m.number.offsetHeight,
  }));
  const occupied = list.map((m) => [m.x - 11, m.y - 11, m.x + 11, m.y + 11]);
  const priority = (m: Marker) => (m.selected ? 0 : m.point.frontier ? 1 : 2);
  for (const m of list.sort((a, b) => priority(a) - priority(b) || a.point.rank - b.point.rank)) {
    const { x, y, h } = m;
    m.name.style.visibility = m.number.style.visibility = 'hidden';
    for (const full of [true, false]) {
      if (full && !(m.selected || (m.point.frontier && width > 480))) continue;
      const w = full ? m.nameWidth : m.rankWidth;
      const pos = [
        [x + 13, y - h / 2],
        [x - 13 - w, y - h / 2],
        [x - w / 2, y - h - 12],
        [x - w / 2, y + 12],
        [x + 8, y + 8],
        [x - w - 8, y + 8],
        [x + 8, y - h - 8],
        [x - w - 8, y - h - 8],
      ].find(
        ([l, t]) =>
          l >= 0 &&
          t >= 0 &&
          l + w <= width &&
          t + h <= height &&
          !occupied.some(([a, b, c, d]) => l < c + 3 && l + w > a - 3 && t < d + 2 && t + h > b - 2)
      );
      if (!pos) continue;
      const [left, top] = pos;
      occupied.push([left, top, left + w, top + h]);
      const el = full ? m.name : m.number;
      el.style.transform = 'translate(' + left + 'px,' + top + 'px)';
      el.style.visibility = 'visible';
      break;
    }
  }
}

function grid(target: HTMLElement, step: number) {
  for (let y = 0; y <= 100; y += step) {
    const line = block('bc-line');
    line.style.bottom = y + '%';
    line.append(label('', y + '%'));
    line.setAttribute('aria-hidden', 'true');
    target.append(line);
  }
}

// Match markers by configuration, rather than rank. Read both sets of
// positions before writing offsets, even when a new metric has fewer rows.
function positions(marks: Map<string, HTMLButtonElement[]>) {
  const result = new Map<string, DOMRect>();
  for (const [id, nodes] of marks) {
    for (const el of nodes) result.set(el.classList[0] + id, el.getBoundingClientRect());
  }
  return result;
}

export function renderCharts(root: HTMLElement, rows: ChartRow[], options: Options): () => void {
  const { zh, selected, onSelect } = options;
  const t = (cn: string, en: string) => (zh ? cn : en);
  const locale = zh ? 'zh-CN' : 'en-US';
  const percentage = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 });
  const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
  const number = new Intl.NumberFormat(locale, { maximumSignificantDigits: 6 });
  const axisName = { cost: t('成本', 'Cost'), seconds: t('耗时', 'Time'), tokens: 'Token' };
  const metrics = { passed: t('首次通过率', 'First pass rate'), stable: t('重复全过率', 'All runs passed') };
  const units = {
    cost: t('每次通过成本 · 美元', 'Cost per pass · USD'),
    seconds: t('中位耗时 · 秒', 'Median time · s'),
    tokens: t('每题 Token', 'Tokens per task'),
  };
  const display = (axis: Axis, value: number | null): string => {
    if (!measured(value)) return t('未知', 'Unknown');
    if (axis === 'cost') return '$' + (value >= 0.01 ? value.toFixed(2) : number.format(value));
    if (axis === 'seconds')
      return value < 60 ? number.format(value) + ' s' : Math.floor(value / 60) + 'm ' + Math.floor(value % 60) + 's';
    return number.format(value);
  };
  const view = element('section', 'bench-charts');
  const style = element('style', '', stylesheet);
  root.replaceChildren(style, view);
  const data = rows.filter((r) => measured(r.total) && r.total > 0 && measured(r.passed) && r.passed <= r.total);
  if (!data.length) {
    view.append(label('bc-empty', t('暂无共同评测结果', 'No shared results yet')));
    return () => {
      style.remove();
      view.remove();
    };
  }

  const families = Array.from(new Set(data.map((r) => r.family))).sort();
  const tint = (family: string) => 'var(--chart-' + ((families.indexOf(family) % 8) + 1) + ')';
  const hasAxis = (key: Axis) => data.some((r) => measured(r[key]));
  const repeat = data.some((r) => measured(r.stable) && r.stable <= r.passed);
  let axis = preferences.axis ?? axes.find(hasAxis) ?? 'cost';
  if (!hasAxis(axis)) axis = axes.find(hasAxis) ?? 'cost';
  let metric: Metric = repeat ? preferences.metric : 'passed';
  const heading = block('bc-row');
  const titleBox = element('h3', 'bc-title');
  heading.append(titleBox);
  const switches = block('bc-switches');
  function group<K extends string>(
    name: string,
    modes: K[],
    selected: () => K,
    describe: (k: K) => string,
    choose: (k: K) => void
  ) {
    const group = block('bc-group');
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', name);
    const buttons = modes.map((key) => {
      const b = button('', describe(key), () => {
        if (selected() === key) return;
        choose(key);
        update();
        draw();
      });
      group.append(b);
      return b;
    });
    function update() {
      buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(modes[i] === selected())));
    }
    update();
    switches.append(group);
    return buttons;
  }
  if (repeat)
    group<Metric>(
      t('通过口径', 'Outcome'),
      ['passed', 'stable'],
      () => metric,
      (k) => metrics[k],
      (key) => (metric = preferences.metric = key)
    );
  const axisButtons = group(
    t('横轴', 'Horizontal axis'),
    axes,
    () => axis,
    (k) => axisName[k],
    (key) => (axis = preferences.axis = key)
  );
  axisButtons.forEach((b, i) => {
    b.disabled = !hasAxis(axes[i]);
  });
  heading.append(switches);
  const thresholds = block('bc-row');
  const criteria = block('bc-switches');
  const result = label('bc-result');
  result.setAttribute('role', 'status');
  thresholds.append(criteria, result);
  const plot = block('bc-plot');
  const panel = block('bc-panel');
  const info = block('bc-inspect');
  const barHeader = block('bc-row');
  const bars = block('bc-bars');
  const missing = label('bc-note');
  view.append(heading, thresholds, panel, info, barHeader, bars, missing);

  const marks = new Map<string, HTMLButtonElement[]>();
  let markers: Marker[] = [];
  let resizeTicks = () => {};
  function sizeCharts() {
    const width = plot.clientWidth;
    const font = parseFloat(getComputedStyle(bars).fontSize) || 13;
    const horizontal = bars.clientWidth < Math.max(36, bars.querySelectorAll('button').length * 5.3) * font;
    bars.classList.toggle('bc-horizontal', horizontal);
    if (!width) return;
    resizeTicks();
    placeLabels(markers, width, plot.clientHeight);
  }
  const resize = new ResizeObserver(sizeCharts);
  resize.observe(view);

  function draw() {
    const old = positions(marks);
    marks.clear();
    const ranked = rankRows(data, metric);
    const { points, frontier } = tradeoffs(ranked, axis);
    const values = Array.from(new Set(points.map((p) => p.x)));
    const max = values.at(-1) || 1;
    const factor = 10 ** Math.floor(Math.log10(max / 5));
    const tick = (Math.ceil((max / factor / 5) * 2) / 2) * factor;
    const ceiling = Math.ceil(max / tick) * tick;
    const limits = [...new Set([...values, preferences.limits.get(axis) ?? values[Math.floor(values.length / 2)]])]
      .filter(measured)
      .sort((a, b) => a - b);
    const cap = () => preferences.limits.get(axis) ?? values[Math.floor(values.length / 2)];
    const area = block('bc-target');
    const summary = () => {
      area.style.transform = 'scale(' + Math.min(1, cap() / ceiling) + ',' + (100 - preferences.minimum) / 100 + ')';
      const valid = ranked.filter((p) => measured(p.row[axis]) && p.row[axis]! <= cap() && p.rate >= preferences.minimum / 100);
      if (!valid.length) {
        result.textContent = t('当前条件下无配置达标', 'No matches at these limits');
        return;
      }
      const best = valid.filter((p) => p.rank === valid[0].rank);
      const prefix = t(valid.length + ' 套达标 · ', valid.length + ' qualify · ');
      result.textContent =
        prefix +
        (best.length > 1
          ? t(best.length + ' 套并列最高', best.length + ' tied for first')
          : t(title(best[0].row) + ' 通过率最高', title(best[0].row) + ' leads'));
    };

    const primary = ranked.find((p) => selected.includes(p.row.id)) ?? ranked[0];
    function inspect(entry: Entry) {
      const { row, rank, count, rate } = entry;
      for (const [id, nodes] of marks) for (const n of nodes) n.classList.toggle('bc-active', id === row.id);
      const details = [
        ['#' + rank, title(row)],
        [metrics[metric], percentage.format(rate) + ' · ' + count + '/' + row.total],
        [t('每次通过', 'Cost per pass'), display('cost', row.cost)],
        [t('中位耗时', 'Median time'), display('seconds', row.seconds)],
        [units.tokens, display('tokens', row.tokens)],
      ];
      info.replaceChildren(
        ...details.map(([name, value]) => {
          const cell = block('bc-stat');
          cell.append(label('bc-note', name), element('strong', '', value));
          return cell;
        })
      );
    }
    function interactive(entry: Entry, cls: string) {
      const { row, rank, count, rate } = entry;
      const b = button(cls, '', () => onSelect(row.id));
      b.style.setProperty('--bc-color', tint(row.family));
      const parts = ['#' + rank, title(row), metrics[metric], percentage.format(rate), count + '/' + row.total];
      if (metric === 'passed' && repeat)
        parts.push(metrics.stable, measured(row.stable) ? row.stable + '/' + row.total : t('未知', 'Unknown'));
      for (const key of axes) parts.push(axisName[key], display(key, row[key]));
      b.setAttribute('aria-label', parts.join(' · '));
      b.setAttribute('aria-pressed', String(selected.includes(row.id)));
      b.onpointerenter = b.onfocus = () => inspect(entry);
      b.onpointerleave = () => {
        if (document.activeElement !== b) inspect(primary);
      };
      b.onblur = () => inspect(primary);
      marks.set(row.id, [...(marks.get(row.id) ?? []), b]);
      return b;
    }

    titleBox.textContent = t(
      '质量与' + (axis === 'tokens' ? '用量' : axisName[axis]),
      'Quality vs. ' + (axis === 'tokens' ? 'tokens' : axisName[axis].toLowerCase())
    );
    plot.replaceChildren();
    panel.replaceChildren();
    criteria.replaceChildren();
    thresholds.hidden = !points.length;
    markers = [];
    if (points.length) {
      criteria.append(
        picker(
          t('最低通过率', 'Min. pass rate'),
          Array.from({ length: 21 }, (_, i) => i * 5),
          preferences.minimum,
          (n) => n + '%',
          (v) => {
            preferences.minimum = v;
            summary();
          }
        ),
        picker(
          t('上限', 'Limit'),
          limits,
          cap(),
          (v) => display(axis, v),
          (v) => {
            preferences.limits.set(axis, v);
            summary();
          }
        )
      );
      const legend = block('bc-legend');
      for (const family of families) {
        const key = label('bc-key', family);
        key.style.setProperty('--bc-color', tint(family));
        legend.append(key);
      }
      legend.append(
        label('bc-key bc-front', t('帕累托前沿', 'Pareto frontier')),
        label('bc-key bc-zone', t('目标区间', 'Target range'))
      );
      const labels = block('bc-row bc-note');
      labels.append(label('', metrics[metric]), label('', t('数字为名次', 'Numbers show rank')), label('', units[axis]));
      panel.append(legend, plot, labels);
      plot.append(area);
      grid(plot, 25);
      summary();
      const xLabels = block('bc-ticks');
      resizeTicks = () => {
        const count = plot.clientWidth < 450 ? 2 : 5;
        xLabels.replaceChildren(
          ...Array.from({ length: count + 1 }, (_, i) => {
            const n = (ceiling * i) / count;
            const l = label('', (axis === 'cost' ? '$' : '') + (n >= 1000 ? compact.format(n) : number.format(n)));
            l.style.left = (i * 100) / count + '%';
            return l;
          })
        );
      };
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 100 100');
      svg.setAttribute('preserveAspectRatio', 'none');
      svg.setAttribute('aria-hidden', 'true');
      const poly = document.createElementNS(svg.namespaceURI, 'polyline');
      poly.setAttribute('points', frontier.map((p) => [(p.x / ceiling) * 100, (1 - p.rate) * 100].join(',')).join(' '));
      svg.append(poly);
      plot.append(xLabels, svg);
      for (const point of points) {
        const dot = interactive(point, 'bc-dot');
        dot.style.left = (point.x / ceiling) * 100 + '%';
        dot.style.top = (1 - point.rate) * 100 + '%';
        const name = label('bc-label', '#' + point.rank + ' ' + title(point.row));
        const number = label('bc-label bc-note', '#' + point.rank);
        name.setAttribute('aria-hidden', 'true');
        number.setAttribute('aria-hidden', 'true');
        markers.push({ point, dot, name, number, selected: selected.includes(point.row.id) });
        plot.append(dot, name, number);
      }
    } else {
      panel.append(label('bc-empty', t('当前指标暂无计量', 'No measurements for this metric')));
    }

    barHeader.replaceChildren(element('h3', 'bc-title', t(metrics[metric] + '排名', metrics[metric] + ' ranking')));
    // An incomplete repetition set cannot supply a meaningful dark segment.
    const layered = metric === 'passed' && data.every((r) => measured(r.stable) && r.stable <= r.passed);
    if (layered) {
      const legend = block('bc-legend');
      legend.append(
        label('bc-key bc-base', t('重复全过', 'All passed')),
        label('bc-key bc-cap', t('首次通过，后续有失败', 'Passed first, failed later'))
      );
      barHeader.append(legend);
    }
    bars.replaceChildren();
    grid(bars, 50);
    bars.style.setProperty('--bc-count', String(ranked.length));
    for (const entry of ranked) {
      const { row, rate } = entry;
      const bar = interactive(entry, 'bc-column');
      const shaft = label('bc-shaft');
      const base = label('bc-fill');
      const frac = layered && row.passed > 0 ? row.stable! / row.passed : 1;
      shaft.style.setProperty('--bc-rate', String(rate));
      base.style.setProperty('--bc-part', String(frac));
      shaft.append(base);
      const score = label('bc-score', percentage.format(rate));
      score.style.bottom = rate * 100 + '%';
      const name = label('bc-name', row.name);
      name.append(element('small', '', row.effort));
      bar.append(name, shaft, score);
      bars.append(bar);
    }
    const unavailable = rows.length - ranked.length;
    const yMissing = unavailable ? t(unavailable + ' 套缺少通过数据', unavailable + ' missing outcomes') : '';
    const xMissing = ranked.length - points.length;
    const noX = xMissing
      ? t(xMissing + ' 套缺少' + axisName[axis] + '数据', xMissing + ' without ' + axisName[axis] + ' data')
      : '';
    missing.textContent = [yMissing, noX].filter(Boolean).join(' · ');
    missing.hidden = !missing.textContent;
    inspect(primary);
    sizeCharts();
    if (old.size) {
      const current = positions(marks);
      for (const [id, nodes] of marks)
        for (const el of nodes) {
          const key = el.classList[0] + id;
          const start = old.get(key),
            end = current.get(key);
          if (!start || !end || (start.x === end.x && start.y === end.y)) continue;
          el.style.setProperty('--bc-dx', start.x - end.x + 'px');
          el.style.setProperty('--bc-dy', start.y - end.y + 'px');
          el.classList.add('bc-shift');
        }
    }
  }
  draw();
  return () => {
    resize.disconnect();
    style.remove();
    view.remove();
  };
}

// Isolated views receive a single script. Scope all styles to the host element
// and use the inherited theme, typography and compact controls of plugin-web.
const stylesheet = `
.bench-charts{
  --bc-target:color-mix(in srgb,var(--chart-1) 8%,var(--bg));
  --bc-grid:color-mix(in srgb,var(--fg-3) 20%,transparent);
  --bc-time:var(--duration-base,200ms) var(--ease-standard,cubic-bezier(.2,0,0,1));
  container:bench-charts / inline-size;
  display:grid;grid-template-columns:minmax(0,1fr);gap:var(--riffet-space-4);
  min-width:0;font-variant-numeric:tabular-nums;color:var(--fg)
}
.bench-charts [hidden]{display:none}
.bench-charts :is(.bc-row,.bc-switches,.bc-legend,.bc-field,.bc-key,.bc-group){
  display:flex;align-items:center;gap:var(--riffet-space-2);flex-wrap:wrap;min-width:0
}
.bench-charts .bc-row{justify-content:space-between}
.bench-charts .bc-title{font-size:var(--riffet-text-reading);font-weight:600;margin:0}
.bench-charts .bc-legend{gap:var(--riffet-space-2) var(--riffet-space-4)}
.bench-charts :is(.bc-note,.bc-empty,.bc-legend,.bc-field,.bc-ticks,.bc-line){
  color:var(--fg-3);font-size:var(--riffet-text-small);line-height:var(--riffet-leading-small)
}
.bench-charts .bc-result,.bench-charts .bc-key{overflow-wrap:anywhere}
.bench-charts .bc-result{font-size:var(--riffet-text-small)}
.bench-charts .bc-shift{animation:bench-chart-shift var(--bc-time)}
@keyframes bench-chart-shift{from{translate:var(--bc-dx) var(--bc-dy)}to{translate:0 0}}
.bench-charts .bc-empty{display:block;padding:var(--riffet-space-5);text-align:center}
.bench-charts .bc-field select{color:var(--fg);width:auto;max-width:100%}
.bench-charts .bc-group{padding:var(--riffet-space-1);border-radius:var(--riffet-radius-container);gap:0;background:var(--bg-subtle)}
.bench-charts .bc-group button{
  padding:0 var(--riffet-space-2);height:calc(var(--riffet-control-height) - var(--riffet-space-2));
  border:none;background:none;color:var(--fg-2);font-size:var(--riffet-text-small)
}
.bench-charts .bc-group button[aria-pressed=true]{background:var(--bg-elevated);color:var(--fg)}
.bench-charts .bc-group button:not(:disabled):hover{color:var(--fg)}
.bench-charts .bc-key{display:inline-flex;flex-wrap:nowrap;gap:var(--riffet-space-1)}
.bench-charts .bc-key:before{
  content:"";flex:none;display:inline-block;width:.75em;height:.75em;border-radius:50%;background:var(--bc-color)
}
.bench-charts .bc-front:before{width:1.8em;height:0;border-radius:0;border-top:2px dotted var(--fg-3)}
.bench-charts .bc-zone:before{border-radius:0;background:var(--bc-target);border:1px dashed var(--fg-4)}
.bench-charts :is(.bc-cap,.bc-base):before{border-radius:var(--riffet-border-width);background:var(--fg-3)}
.bench-charts .bc-cap:before{opacity:.35}
.bench-charts .bc-panel{min-width:0}
.bench-charts .bc-plot,.bench-charts .bc-bars{
  position:relative;isolation:isolate;margin:var(--riffet-space-5) 2.3em 2.5em 3.5em;
  height:clamp(16em,30cqw,22em)
}
.bench-charts .bc-target{
  position:absolute;inset:0;transform-origin:top left;background:var(--bc-target);
  transition:transform var(--bc-time);
  border-right:1px dashed var(--fg-4);border-bottom:1px dashed var(--fg-4)
}
.bench-charts .bc-line{
  position:absolute;inset-inline:0;border-top:var(--riffet-border-width) solid var(--bc-grid);pointer-events:none
}
.bench-charts .bc-line span{
  position:absolute;right:calc(100% + var(--riffet-space-2));white-space:nowrap;transform:translateY(-50%)
}
.bench-charts .bc-ticks span{position:absolute;top:calc(100% + var(--riffet-space-2));transform:translateX(-50%)}
.bench-charts .bc-plot svg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.bench-charts .bc-plot polyline{
  fill:none;stroke:var(--fg-3);stroke-width:1.5;stroke-linecap:round;stroke-dasharray:2 5;vector-effect:non-scaling-stroke
}
.bench-charts button:is(.bc-dot,.bc-column){
  display:block;position:relative;border:0;background:transparent;min-width:0;
  padding:0;color:var(--fg);font-size:var(--riffet-text-small);line-height:var(--riffet-leading-small)
}
.bench-charts button.bc-dot{
  position:absolute;width:var(--riffet-control-height);height:var(--riffet-control-height);
  transform:translate(-50%,-50%);border-radius:50%;z-index:1
}
.bench-charts .bc-dot:before,.bench-charts .bc-dot[aria-pressed=true]:after{
  position:absolute;content:"";inset:30%;border-radius:50%;background:var(--bc-color);
  box-sizing:border-box;border:var(--riffet-border-width) solid var(--bg);transition:transform var(--bc-time)
}
.bench-charts .bc-dot[aria-pressed=true]:after{inset:20%;background:none;border:1.5px solid var(--bc-color)}
.bench-charts .bc-dot.bc-active{z-index:2}
.bench-charts .bc-dot.bc-active:before{transform:scale(1.22)}
.bench-charts .bc-label{
  position:absolute;top:0;left:0;visibility:hidden;pointer-events:none;
  background:color-mix(in srgb,var(--bg) 85%,transparent);white-space:nowrap;
  font-size:var(--riffet-text-small);line-height:var(--riffet-leading-small);max-width:100%;overflow:hidden
}
.bench-charts .bc-inspect{
  display:grid;grid-template-columns:minmax(0,1.8fr) repeat(4,minmax(0,1fr));gap:var(--riffet-space-3);
  padding:var(--riffet-space-3) var(--riffet-space-4);border-radius:var(--riffet-radius-container);background:var(--bg-subtle)
}
.bench-charts .bc-stat{display:flex;flex-direction:column;gap:var(--riffet-space-1);overflow-wrap:anywhere}
.bench-charts .bc-stat strong{font-size:var(--riffet-text-reading);font-weight:600}
.bench-charts .bc-bars{
  display:grid;grid-template-columns:repeat(var(--bc-count),minmax(0,1fr));
  height:14em;margin:var(--riffet-space-3) 0 3.7em 3.5em
}
.bench-charts .bc-bars .bc-line{border-top-style:dashed}
.bench-charts .bc-bars .bc-line:first-child{border-top-style:solid}
.bench-charts button.bc-column{height:100%;width:100%}
.bench-charts .bc-shaft{
  background:color-mix(in srgb,var(--bc-color) 32%,var(--bg));position:absolute;
  bottom:0;left:50%;transform:translateX(-50%);width:min(68%,5em);height:calc(var(--bc-rate) * 100%);
  border-radius:var(--riffet-space-1) var(--riffet-space-1) 0 0;overflow:hidden
}
.bench-charts .bc-fill{
  position:absolute;inset:auto 0 0;height:calc(var(--bc-part) * 100%);
  background:color-mix(in srgb,var(--bc-color) 75%,var(--bg))
}
.bench-charts .bc-column:is([aria-pressed=true],.bc-active) .bc-fill{background:var(--bc-color)}
.bench-charts .bc-column[aria-pressed=true] .bc-name{text-decoration:underline;text-underline-offset:3px}
.bench-charts .bc-column.bc-active .bc-score{font-weight:600}
.bench-charts .bc-name,.bench-charts .bc-score{
  position:absolute;left:0;text-align:center;width:100%;overflow:hidden;text-overflow:ellipsis
}
.bench-charts .bc-score{padding-bottom:var(--riffet-space-1)}
.bench-charts .bc-name{top:calc(100% + var(--riffet-space-2))}
.bench-charts .bc-name small{
  display:block;overflow:hidden;text-overflow:ellipsis;font:inherit;color:var(--fg-3);margin-top:var(--riffet-space-1)
}
.bench-charts .bc-bars.bc-horizontal{display:grid;grid-template-columns:1fr;height:auto;margin:0}
.bench-charts .bc-horizontal .bc-line{display:none}
.bench-charts .bc-horizontal .bc-column{height:max(44px,3.5em)}
.bench-charts .bc-horizontal .bc-name{top:50%;transform:translateY(-50%);width:34%;text-align:left}
.bench-charts .bc-horizontal .bc-score{inset:auto 0 50% auto;width:5em;padding:0;transform:translateY(50%);text-align:right}
.bench-charts .bc-horizontal .bc-shaft{
  left:36%;bottom:50%;width:calc((64% - 5.3em) * var(--bc-rate));transform:translateY(50%);
  height:1.15em;border-radius:0 var(--riffet-space-1) var(--riffet-space-1) 0
}
.bench-charts .bc-horizontal .bc-fill{height:100%;width:calc(var(--bc-part) * 100%)}
@container bench-charts (max-width:720px){
  .bench-charts .bc-inspect{grid-template-columns:repeat(3,minmax(0,1fr))}
  .bench-charts .bc-stat:first-child{grid-column:span 2}
}
@container bench-charts (max-width:420px){
  .bench-charts .bc-inspect{grid-template-columns:repeat(2,minmax(0,1fr))}
  .bench-charts .bc-stat:first-child{grid-column:span 2}
}
@media(pointer:coarse){
  .bench-charts .bc-group button,.bench-charts .bc-field select{min-height:44px}
}
@media(prefers-reduced-motion:reduce){
  .bench-charts *,.bench-charts *:before{transition:none;animation:none}
}
`;
