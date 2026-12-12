import { paired, summarize } from '../metrics.js';
import type { ChartRow, Experiment, Question, Trial } from '../types.js';
import { renderCharts } from './charts.js';
import {
  type App,
  button,
  checkbox,
  disclosure,
  div,
  duration,
  el,
  heading,
  mode,
  money,
  names,
  note,
  question,
  row,
  select,
  split,
  stack,
  status,
  table,
  tr,
  verdict,
} from './ui.js';

type Results = ReturnType<typeof summarize>;
type Sort = 'passed' | 'stable' | 'cost' | 'seconds' | 'tokens';

export function kindName(kind: string) {
  const labels: Record<string, string> = {
    fix: tr('缺陷修复', 'Bug fixes'),
    implement: tr('功能实现', 'Implementation'),
    architecture: tr('架构设计', 'Architecture'),
    discovery: tr('自主发现', 'Discovery'),
    performance: tr('性能优化', 'Performance'),
    design: tr('界面交互', 'Interaction'),
    product: tr('产品设想', 'Product'),
    evolve: tr('持续迭代', 'Evolution'),
  };
  return labels[kind] ?? kind;
}

const count = (n: number | null, total: number) => (n == null ? '—' : n + '/' + total);
const name = (c: ChartRow) => [c.name, c.effort].filter(Boolean).join(' · ');

function contrast(results: Results, left: number, right: number, questions: Map<string, Question>) {
  const a = results.rows[left],
    b = results.rows[right];
  const { wins, losses, ties, interval } = paired(results.successes[left], results.successes[right]);
  const diff = a.passed - b.passed;
  const lead = tr(
    'A 对 B · ' + wins + ' 胜 · ' + losses + ' 负 · ' + ties + ' 平',
    'A vs B · ' + wins + ' wins · ' + losses + ' losses · ' + ties + ' ties'
  );
  const delta =
    diff === 0
      ? tr('通过数相同', 'Equal pass counts')
      : tr(
          (diff > 0 ? '多' : '少') + '通过 ' + Math.abs(diff) + ' 组',
          Math.abs(diff) + (diff > 0 ? ' more' : ' fewer') + ' passed'
        );
  const cost =
    a.cost == null || b.cost == null || a.cost === b.cost
      ? ''
      : tr(
          '每次通过' + (a.cost > b.cost ? '多花 ' : '节省 ') + money(Math.abs(a.cost - b.cost)),
          money(Math.abs(a.cost - b.cost)) + (a.cost > b.cost ? ' more' : ' less') + ' per pass'
        );
  const confidence = interval
    ? tr('通过率差的 95% 配对区间 ', '95% paired interval for difference ') +
      interval.map((v) => String(Number(v.toFixed(1)))).join(' ~ ') +
      tr(' 个百分点', ' pp')
    : tr('样本量或变异不足，无法估计区间', 'Insufficient observations or variation for an interval');
  const uncertain = !interval || (interval[0] <= 0 && interval[1] >= 0);
  const heat = (kind: string, index: number, total: number) => {
    const n = results.counts[kind][index];
    const cell = el('span', 'rb-heat', count(n, total));
    cell.style.background = 'color-mix(in srgb, var(--chart-1) ' + (n * 26) / total + '%, var(--bg-subtle))';
    return cell;
  };
  const kinds = Object.keys(results.counts);
  const grid = table(
    [tr('题型', 'Category'), 'A', 'B'],
    kinds.map((kind) => {
      const total = results.eligible.filter((id) => questions.get(id)?.kind === kind).length;
      return [kindName(kind), heat(kind, left, total), heat(kind, right, total)];
    })
  );
  return stack(
    split(el('strong', '', lead), note([delta, cost].filter(Boolean).join(' · '))),
    note(confidence + (uncertain ? tr(' · 差异不确定', ' · Inconclusive') : '')),
    grid
  );
}

// Opening a named submission can permanently change a blind review.
// Ask only at the point of opening; never fetch an answer as a side effect of ranking.
function artifact(app: App, exp: Experiment, trial: Trial) {
  const open = () => app.run({ op: 'inspect', id: exp.id, trial: trial.id }, 'answer', trial.id);
  const pending = app.data.duels.some((d) => !d.vote && !d.revealed && !d.informed && (d.a === trial.id || d.b === trial.id));
  const box = row();
  const trigger = button(
    verdict(trial) + ' · ' + duration(trial.ms / 1000),
    () => {
      if (!pending) return open();
      const cancel = button(tr('取消', 'Cancel'), () => {
        box.replaceChildren(trigger);
        trigger.focus();
      });
      box.replaceChildren(
        note(tr('查看署名后，这一对只能知情评审。', 'Revealing authors ends blind review for this pair.')),
        cancel,
        button(tr('查看署名结果', 'Reveal answer'), open)
      );
      cancel.focus();
    },
    'rb-quiet'
  );
  box.append(trigger);
  return box;
}

function evidence(app: App, exp: Experiment, results: Results, selection: number[], questions: Map<string, Question>) {
  const trials = app.data.trials.filter((t) => t.attempt === 0);
  const score = (i: number) => selection.map((c) => results.successes[c][i]);
  const priority = (i: number) => {
    const values = score(i);
    if (values.length === 2 && values[0] !== values[1]) return 0;
    return values[0] ? 1 : 2;
  };
  const tasks = results.eligible.map((id, i) => ({ id, i })).sort((a, b) => priority(a.i) - priority(b.i));
  return disclosure(
    tr('首次验收记录', 'First attempt evidence'),
    ...tasks.map(({ id, i }) => {
      const item = questions.get(id)!;
      const cells = selection.map((c, j) => {
        const outcomes = trials.filter((t) => t.task === id && t.config === c).sort((a, b) => a.step - b.step);
        return stack(
          note((j ? 'B' : 'A') + ' · ' + (score(i)[j] ? tr('通过', 'Passed') : tr('未通过', 'Failed'))),
          ...outcomes.map((t) => row(item.steps.length > 1 && note('#' + (t.step + 1)), artifact(app, exp, t)))
        );
      });
      return div(
        'rb-surface rb-stack',
        split(
          el('strong', '', question(item)),
          button(tr('实验记录', 'Open trial'), () => app.go('runs', id), 'rb-quiet')
        ),
        div('rb-twin', ...cells)
      );
    })
  );
}

// Store only presentation choices for the last experiment, never trial content.
let last:
  | {
      id: string;
      personal: boolean;
      kind: string;
      selected: number[];
      sort: Sort;
      reverse: boolean;
      expanded: boolean;
      preview: boolean;
    }
  | undefined;

export function renderRank(app: App): () => void {
  if (!app.data.active) return () => {};
  const exp = app.data.active;
  if (exp.state !== 'finished' || exp.version !== app.version) {
    app.area.append(
      div(
        'rb-empty rb-stack',
        note(
          exp.version !== app.version
            ? tr('题库版本不同，仅保留实验记录。', 'Different task version. Trial history only.')
            : status(exp) + ' · ' + exp.done + '/' + exp.total
        ),
        button(tr('实验记录', 'View trials'), () => app.go('runs'))
      )
    );
    return () => {};
  }
  const questions = new Map(app.questions.filter((t) => exp.plan.tasks.includes(t.id)).map((t) => [t.id, t]));
  const hasPersonal = Array.from(questions.values()).some((q) => !q.auto);
  const hidden = new Set(app.data.duels.flatMap((d) => (d.revealed ? [] : [d.a, d.b])));
  const labels = names(exp);
  if (last?.id !== exp.id)
    last = {
      id: exp.id,
      personal: hasPersonal && ![...questions.values()].some((q) => q.auto),
      kind: '',
      selected: [],
      sort: 'passed',
      reverse: false,
      expanded: false,
      preview: false,
    };
  const state = last;
  let clear: (() => void) | undefined;
  const header = stack(),
    graph = div(''),
    compare = stack(),
    details = stack();
  app.area.append(header, graph, compare, details);

  function choose(i: number) {
    state.selected = state.selected.includes(i) ? state.selected.filter((c) => c !== i) : [...state.selected, i].slice(-2);
    refresh('selection');
  }

  function detailTable(results: Results) {
    const sortLabels: Record<Sort, string> = {
      passed: tr('首次通过', 'First pass'),
      stable: tr('重复全过', 'All passed'),
      seconds: tr('中位耗时', 'Median time'),
      cost: tr('每次通过', 'Cost per pass'),
      tokens: tr('每题 Token', 'Tokens/task'),
    };
    const columns = (Object.keys(sortLabels) as Sort[]).filter((key) => key !== 'stable' || exp.plan.repeat > 1);
    const convert = (item: ChartRow, key: Sort) => {
      const v = item[key];
      if (v == null) return tr('未知', 'Unknown');
      if (key === 'cost') return money(v);
      if (key === 'seconds') return duration(v);
      if (key === 'tokens') return Math.round(v).toLocaleString(app.zh ? 'zh-CN' : 'en-US');
      return count(v, item.total);
    };
    const desc = (key: Sort) => (key === 'passed' || key === 'stable') !== state.reverse;
    const sorted = results.rows.slice().sort((a, b) => {
      const x = a[state.sort],
        y = b[state.sort];
      if (x == null || y == null) return Number(x == null) - Number(y == null);
      return (x - y) * (desc(state.sort) ? -1 : 1);
    });
    const grid = table(
      [tr('配置', 'Configuration'), ...columns.map((k) => sortLabels[k])],
      sorted.map((item) => [
        checkbox(name(item), state.selected.includes(+item.id), () => choose(+item.id)),
        ...columns.map((k) => convert(item, k)),
      ])
    );
    const heads = grid.querySelectorAll('th');
    columns.forEach((key, j) => {
      const head = heads[j + 1];
      const active = key === state.sort;
      const sort = button(
        sortLabels[key] + (active ? (desc(key) ? ' ↓' : ' ↑') : ''),
        () => {
          state.reverse = active && !state.reverse;
          state.sort = key;
          details.replaceChildren(detailTable(results));
          details.querySelectorAll<HTMLButtonElement>('th button')[j]?.focus({ preventScroll: true });
        },
        'rb-quiet'
      );
      if (active) head.setAttribute('aria-sort', desc(key) ? 'descending' : 'ascending');
      head.replaceChildren(sort);
    });
    const section = disclosure(tr('配置明细', 'Configuration details'), grid);
    section.open = state.expanded;
    section.ontoggle = () => {
      if (section.isConnected) state.expanded = section.open;
    };
    return section;
  }

  function refresh(reason: 'selection' | 'filter' | 'start', focus?: string) {
    const selector = 'button,input';
    const previous =
      reason === 'selection' ? [graph, compare, details].find((el) => el.contains(document.activeElement)) : undefined;
    const index = previous
      ? Array.from(previous.querySelectorAll(selector)).findIndex((el) => el === document.activeElement)
      : -1;
    clear?.();
    clear = undefined;
    const pool = Array.from(questions.values()).filter((q) => q.auto !== state.personal);
    const kinds = [...new Set(pool.map((q) => q.kind))];
    const ids = new Set(pool.filter((q) => !state.kind || q.kind === state.kind).map((q) => q.id));
    const n = ids.size;
    const all = app.data.trials.filter((t) => ids.has(t.task));
    // A pending blind pair must exclude its entire case from all named rankings,
    // including exploratory previews with relaxed model identification.
    const trials = all.filter((t) => !hidden.has(t.id));
    const strict = summarize(exp, trials, pool, state.kind);
    const preview = summarize(exp, trials, pool, state.kind, true);
    const unconfirmed = preview.eligible.length - strict.eligible.length;
    const results = state.preview && unconfirmed ? preview : strict;
    const { eligible, rows } = results;
    const filters = row();
    const standardLabel = tr('自动验收', 'Automatic');
    if (hasPersonal)
      filters.append(
        select(
          tr('评分依据', 'Scoring'),
          [
            ['auto', standardLabel],
            ['personal', tr('个人采纳', 'Personal acceptance')],
          ],
          state.personal ? 'personal' : 'auto',
          (v) => {
            state.personal = v === 'personal';
            state.kind = '';
            state.preview = false;
            refresh('filter', '.rb-select button');
          }
        )
      );
    else filters.append(note(standardLabel));
    if (kinds.length > 1) {
      const input = select(
        tr('题型', 'Category'),
        [['', tr('全部题型', 'All categories')], ...kinds.map((k): [string, string] => [k, kindName(k)])],
        state.kind,
        (v) => {
          state.kind = v;
          refresh('filter', '.rb-select:last-of-type button');
        }
      );
      filters.append(input);
    }
    if (unconfirmed)
      filters.append(
        checkbox(tr('含未核实模型', 'Include unverified models'), state.preview, (v) => {
          state.preview = v;
          refresh('filter', '[role=checkbox]');
        })
      );
    const context = [
      mode(exp),
      exp.plan.control === 'handoff'
        ? tr('交叉接手', 'Handoff')
        : exp.plan.control === 'reference'
          ? tr('历史参考', 'Reference')
          : '',
      n && tr(eligible.length + '/' + n + ' 组共同样本', eligible.length + '/' + n + ' shared cases'),
      rows.some((r) => r.cost != null) && tr('费用为估算值', 'Estimated costs'),
    ];
    header.replaceChildren(split(note(context.filter(Boolean).join(' · ')), filters));
    if (state.personal)
      header.append(
        note(
          tr('仅直接采纳计为通过，未揭晓的对比暂不计入。', 'Only submissions accepted as is pass. Unrevealed pairs are excluded.')
        )
      );
    if (!n && hasPersonal && !state.personal)
      header.append(
        note(
          tr('本次实验仅有人工评审题，可查看个人采纳。', 'This experiment only contains manual tasks. See Personal acceptance.')
        )
      );
    if (unconfirmed)
      header.append(
        note(
          (state.preview ? tr('预览 · ', 'Preview · ') : '') +
            tr(
              unconfirmed + ' 组的实际模型缺失或与请求不符。',
              unconfirmed + ' cases have missing or mismatched model identities.'
            )
        )
      );
    const pending = all.filter((t) => t.verdict === 'review' && (!t.grade || hidden.has(t.id))).length;
    if (pending)
      header.append(
        row(
          note(tr(pending + ' 份待评或待揭晓', pending + ' submissions awaiting review or reveal')),
          button(tr('去评审', 'Review'), () => app.go('review'), 'rb-quiet')
        )
      );
    if (!pending && n > preview.eligible.length)
      header.append(button(tr('查看待评或缺测的案例', 'Review incomplete cases'), () => app.go('runs'), 'rb-quiet'));
    if (reason === 'start' && !state.selected.length) {
      state.selected = rows
        .slice()
        .sort((a, b) => b.passed - a.passed)
        .slice(0, 2)
        .map((r) => +r.id);
    }
    if (n) clear = renderCharts(graph, rows, { zh: app.zh, selected: state.selected.map(String), onSelect: (i) => choose(+i) });
    compare.replaceChildren();
    details.replaceChildren();
    if (eligible.length) {
      const choices = state.selected.map((c, j) => {
        const pick = select(
          j ? tr('配置 B', 'Configuration B') : tr('配置 A', 'Configuration A'),
          labels
            .map((name, i): [string, string] => [String(i), name])
            .filter(([id]) => +id === c || !state.selected.includes(+id)),
          String(c),
          (v) => {
            state.selected[j] = Number(v);
            refresh('selection');
          }
        );
        return el('label', 'rb-field', note(j ? 'B' : 'A'), pick);
      });
      compare.append(heading(tr('同题对比 · 首次尝试', 'Matched comparison · first attempt')));
      if (choices.length) compare.append(row(...choices));
      if (choices.length === 2) compare.append(contrast(results, state.selected[0], state.selected[1], questions));
      else if (rows.length > 1)
        compare.append(
          note(tr('还需选择 ' + (2 - choices.length) + ' 套配置', 'Select ' + (2 - choices.length) + ' more to compare'))
        );
      if (choices.length) compare.append(evidence(app, exp, results, state.selected, questions));
      details.append(detailTable(results));
    }
    if (focus || index >= 0)
      requestAnimationFrame(() => {
        if (!header.isConnected || document.activeElement !== document.body) return;
        if (reason === 'filter' && focus) header.querySelector<HTMLElement>(focus)?.focus({ preventScroll: true });
        if (previous && index >= 0) previous.querySelectorAll<HTMLElement>(selector)[index]?.focus({ preventScroll: true });
      });
  }
  refresh('start');
  return () => clear?.();
}
