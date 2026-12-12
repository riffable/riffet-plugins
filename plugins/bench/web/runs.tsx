import { React } from './controls.js';
import {
  type App,
  button,
  heading,
  mode,
  money,
  note,
  question,
  row,
  stack,
  status,
  tr,
  duration,
  verdict,
  stamp,
  scores,
} from './ui.js';
import { newKey, prepare } from './setup.js';
import type { Candidate, Experiment, Question, Trial } from '../types.js';

const { Button, Progress, Select, StatusDot, Badge, Tip, TooltipProvider, IconChevronRight } = React;
const running = (exp: Experiment) => exp.state === 'running' || exp.state === 'stopping';
function changes(t: Trial, prev?: Trial) {
  if (!t.checks || !t.step) return '';
  return t.checks
    .slice(0, t.step)
    .map((pass, i) => {
      const before = prev?.checks?.[i];
      if (pass && before !== false) return '';
      const result = pass
        ? tr('恢复', 'Recovered')
        : before === true
          ? tr('回归', 'Regression')
          : before === false
            ? tr('遗留', 'Inherited')
            : tr('未通过', 'Failed');
      return tr('第 ' + (i + 1) + ' 轮', 'Turn ' + (i + 1)) + ' ' + result;
    })
    .filter(Boolean)
    .join(' / ');
}
export function confirmRunAction(app: App, stop: boolean) {
  const e = app.data.active!;
  const label = stop ? tr('停止评测', 'Stop evaluation') : tr('删除实验', 'Delete experiment');
  app.area.append(
    stack(
      heading(label),
      note(
        stop
          ? tr('保留已完成结果，已产生的费用无法撤销。', 'Completed results are kept. Existing charges cannot be reversed.')
          : tr(
              '永久删除本机实验、交付物和个人评分。关联的 Agent 会话仍会保留。',
              'Permanently delete the local results, artifacts and votes. Agent conversations will remain.'
            )
      ),
      row(
        button(tr('取消', 'Cancel'), () => app.go('runs')),
        button(label, () => app.run({ op: stop ? 'stop' : 'delete', id: e.id }, 'runs'), 'rb-danger')
      )
    )
  );
  app.area.querySelector('button')?.focus();
}

function modelLabels(c: Candidate) {
  const { model, params } = React.parseSelection(c.requested);
  const source = c.name.startsWith(c.requested + ' · ')
    ? c.name.slice(c.requested.length + 3)
    : c.name.endsWith(' · ' + c.requested)
      ? c.name.slice(0, -c.requested.length - 3)
      : c.name;
  const modifiers = Object.entries(params).map(([key, value]) => {
    if (key === 'effort') return value;
    if (key === 'fast' && value === 'true') return 'Fast';
    return key + ' ' + value;
  });
  return { model, detail: [source, c.effort, ...modifiers].filter(Boolean).join(' · ') };
}

type Tone = 'success' | 'danger' | 'warning' | 'idle' | 'accent';
type Result = { trial?: Trial; blind?: string; active: boolean; tone: Tone; label: string; detail: string };
type Line = { item: Question; attempt: number; step: number; cells: Result[] };
function lines(app: App, e: Experiment): Line[] {
  const { trials, duels } = app.data;
  const blind = new Map<string, string>();
  for (const d of duels)
    if (!d.revealed) {
      blind.set(d.a, d.id);
      blind.set(d.b, d.id);
    }
  const indexed = new Map(trials.map((t) => [[t.task, t.attempt, t.step, t.config].join('/'), t]));
  const current = running(e) ? e.current : undefined;
  const output: Line[] = [];
  for (const task of e.plan.tasks) {
    const item = app.questions.find((q) => q.id === task);
    if (!item) continue;
    for (let attempt = 0; attempt < e.plan.repeat; attempt++) {
      for (let step = 0; step < item.steps.length; step++) {
        const cells = e.configs.map((config, i): Result => {
          const find = (j: number) => indexed.get([task, attempt, j, i].join('/'));
          const t = find(step);
          if (!t) {
            const active = current?.task === task && current.attempt === attempt && current.step === step && current.config === i;
            return {
              active,
              tone: active ? 'accent' : 'idle',
              label: active
                ? current.checking
                  ? tr('验收中', 'Checking')
                  : tr('执行中', 'Running')
                : running(e)
                  ? tr('排队中', 'Queued')
                  : tr('未运行', 'Not run'),
              detail: '',
            };
          }
          const duel = blind.get(t.id);
          if (duel) return { active: false, blind: duel, tone: 'accent', label: tr('进入盲评', 'Blind review'), detail: '' };
          const tone =
            t.reason === 'BLOCKED'
              ? 'idle'
              : t.grade
                ? t.grade === 'accept'
                  ? 'success'
                  : 'warning'
                : (
                    {
                      pass: 'success',
                      fail: 'danger',
                      timeout: 'warning',
                      error: 'danger',
                      cancel: 'idle',
                      review: 'accent',
                    } as const
                  )[t.verdict];
          const identity = t.model
            ? React.parseSelection(t.model).model !== React.parseSelection(config.requested).model &&
              tr('实际模型 ', 'Resolved model ') + t.model
            : (t.verdict === 'pass' || t.verdict === 'fail' || t.verdict === 'review') &&
              tr('模型身份未确认', 'Unconfirmed model');
          const previous = e.configs[(i + e.configs.length - 1) % e.configs.length];
          const detail = [
            identity,
            changes(t, find(step - 1)),
            e.plan.control === 'handoff' && step > 0 && tr('接手自 ', 'From ') + modelLabels(previous).model,
          ]
            .filter(Boolean)
            .join(' · ');
          return {
            active: false,
            trial: t,
            tone,
            label: t.reason === 'BLOCKED' ? tr('已跳过', 'Skipped') : verdict(t),
            detail,
          };
        });
        output.push({ item, attempt, step, cells });
      }
    }
  }
  return output;
}

function resultCell(app: App, e: Experiment, cell: Result, i: number) {
  const t = cell.trial;
  const state = (
    <span className="rb-outcome">
      <StatusDot tone={cell.tone} shape={cell.tone === 'idle' ? 'ring' : 'dot'} />
      {cell.label}
    </span>
  );
  if (!t && !cell.blind)
    return (
      <td key={i}>
        <div className={cell.active ? 'rb-state rb-now' : 'rb-state'}>{state}</div>
      </td>
    );
  const open = () =>
    cell.blind ? app.go('duel', cell.blind) : t && app.run({ op: 'inspect', id: e.id, trial: t.id }, 'answer', t.id);
  const tip =
    t?.reason === 'BLOCKED'
      ? tr('缺少前序交付物', 'Missing prior solution')
      : t
        ? [scores(t), cell.detail].filter(Boolean).join(' · ')
        : cell.label;
  return (
    <td key={i}>
      <Tip label={tip}>
        <Button variant="ghost" className="rb-cell" onClick={open}>
          {state}
          {t && t.reason !== 'BLOCKED' && (
            <span className="rb-timing">
              {duration(t.ms / 1000)}
              {t.cost != null && <span>{money(t.cost)}</span>}
            </span>
          )}
          <IconChevronRight aria-hidden />
        </Button>
      </Tip>
      {cell.detail && <div className="rb-cell-note">{cell.detail}</div>}
    </td>
  );
}

function modelColumn(config: Candidate, i: number, rows: Line[]) {
  const { model, detail } = modelLabels(config);
  const cells = rows.map((r) => r.cells[i]);
  const counts = new Map<string, number>();
  for (const c of cells) {
    if (!c.trial && !c.blind) continue;
    const label = c.blind ? tr('待评', 'Pending') : c.label;
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  const summary = [...counts].map(([label, n]) => label + ' ' + n).join(' · ');
  return (
    <th key={i} scope="col">
      <div className="rb-model-title">{model}</div>
      <div className="rb-note">{detail}</div>
      <div className="rb-track" aria-hidden="true">
        {cells.map((cell, j) => (
          <span key={j} data-tone={cell.trial || cell.blind || cell.active ? cell.tone : 'empty'} />
        ))}
      </div>
      <div className="rb-note">{summary || tr('等待开始', 'Waiting')}</div>
    </th>
  );
}

function comparison(app: App, e: Experiment, task?: string) {
  const rows = lines(app, e);
  return (
    <div className="rb-grid-scroll" tabIndex={0} role="region" aria-label={tr('逐题对比', 'Case comparison')}>
      <table className="rb-grid" style={{ '--rb-columns': e.configs.length } as import('react').CSSProperties}>
        <thead>
          <tr>
            <th scope="col">
              <div className="rb-model-title">{tr('题目', 'Cases')}</div>
              <div className="rb-note">
                {e.plan.tasks.length}
                {tr(' 题 · ', ' cases · ')}
                {rows.length}
                {tr(' 轮 / 配置', ' turns per config')}
              </div>
            </th>
            {e.configs.map((config, i) => modelColumn(config, i, rows))}
          </tr>
        </thead>
        {e.plan.tasks.map((id) => {
          const group = rows.filter((r) => r.item.id === id);
          return (
            <tbody
              key={id}
              ref={
                task === id
                  ? (node) => {
                      node?.scrollIntoView?.({ block: 'nearest' });
                    }
                  : undefined
              }
            >
              {group.map(({ item, attempt, step, cells }, j) => {
                const round = [
                  e.plan.repeat > 1 && tr('尝试 ', 'Trial ') + (attempt + 1),
                  item.steps.length > 1 && tr('第 ' + (step + 1) + ' 轮', 'Turn ' + (step + 1)),
                ]
                  .filter(Boolean)
                  .join(' · ');
                return (
                  <tr key={j}>
                    <th scope="row">
                      {j === 0 ? (
                        <Tip label={item.source}>
                          <span>{question(item)}</span>
                        </Tip>
                      ) : (
                        <span className="sr-only">{question(item)}</span>
                      )}
                      {round && <div className="rb-note">{round}</div>}
                    </th>
                    {cells.map((cell, i) => resultCell(app, e, cell, i))}
                  </tr>
                );
              })}
            </tbody>
          );
        })}
      </table>
    </div>
  );
}

export function runs(app: App, task?: string) {
  const { active: e, history, trials } = app.data;
  if (!e) return null;
  const busy = running(e);
  const pending = trials.filter((t) => t.verdict === 'review' && !t.grade).length;
  const metered = trials.filter((t) => t.cost != null);
  const amount = metered.reduce((n, t) => n + t.cost!, 0);
  const current = busy ? e.current : undefined;
  const q = app.questions.find((item) => item.id === current?.task);
  const options = history.map((x) => ({
    value: x.id,
    label: [stamp(x), x.regradedFrom ? tr('重评', 'Regrade') : mode(x), x.projectName].filter(Boolean).join(' · '),
    detail: [status(x), x.id.slice(0, 5)].join(' · '),
  }));
  const facts = [
    e.configs.length + tr(' 套配置', ' configs'),
    e.plan.repeat + tr(' 次尝试', ' trials'),
    e.plan.timeout + tr(' 秒 / 轮', ' s per turn'),
    e.plan.control === 'handoff'
      ? tr('交叉接手', 'Handoff')
      : e.plan.control === 'reference'
        ? tr('历史参考', 'Reference')
        : null,
    metered.length > 0 &&
      tr('估算 ', 'Estimated ') + money(amount) + (metered.length < trials.length ? tr('（部分）', ' (partial)') : ''),
  ]
    .filter(Boolean)
    .join(' · ');
  const metadata = ['v' + e.version, e.sandbox, e.id, !metered.length && tr('费用未知', 'Cost unknown')]
    .filter(Boolean)
    .join(' · ');
  return (
    <TooltipProvider>
      <div className="rb-run-header">
        <div className="rb-run-pick">
          <Select
            appearance="heading"
            label={tr('实验', 'Experiment')}
            options={options}
            value={e.id}
            onChange={(id) => app.load(id, 'runs')}
          />
        </div>
        <div className="rb-row">
          {!!pending && (
            <Button size="sm" onClick={() => app.go('review')}>
              {tr('待评 ', 'Pending ')}
              {pending}
            </Button>
          )}
          {busy ? (
            <Button variant="danger-ghost" size="sm" disabled={e.state === 'stopping'} onClick={() => app.go('stop')}>
              {tr('停止', 'Stop')}
            </Button>
          ) : (
            <div className="rb-row">
              {e.state === 'finished' && trials.some((t) => t.checks) && (
                <Button size="sm" variant="ghost" onClick={() => app.run({ op: 'regrade', id: e.id, key: newKey() }, 'runs')}>
                  {tr('重评代码', 'Regrade code')}
                </Button>
              )}
              <Button size="sm" onClick={() => prepare(app, e)}>
                {tr('复制实验', 'Duplicate')}
              </Button>
              <Button size="sm" variant="quiet" onClick={() => app.go('delete')}>
                {tr('删除', 'Delete')}
              </Button>
            </div>
          )}
        </div>
      </div>
      <div className="rb-run-card">
        <div className="rb-summary">
          <div className="rb-row rb-between">
            <div className="rb-row">
              <Badge tone={busy ? 'accent' : e.state === 'finished' ? 'success' : 'warning'}>{status(e)}</Badge>
              <strong>
                {e.done} / {e.total} {tr('轮', 'turns')}
              </strong>
            </div>
            <Tip label={metadata}>
              <span className="rb-note">{facts}</span>
            </Tip>
          </div>
          {busy && <Progress label={tr('完成轮次', 'Completed turns')} value={e.total ? e.done / e.total : 0} />}
          {current && q && (
            <div className="rb-row">
              <StatusDot tone="accent" />
              {question(q)}
              <span className="rb-note">
                {modelLabels(e.configs[current.config]).model} ·{' '}
                {current.checking ? tr('验收中', 'Checking') : tr('执行中', 'Running')}
              </span>
            </div>
          )}
          {e.regradedFrom && (
            <span className="rb-note">
              {tr(
                '本次只重验保存的代码，用量和费用来自原实验。',
                'Rechecked stored code. Usage and costs refer to the original experiment.'
              )}
            </span>
          )}
          {e.stopReason ? (
            <p className="rb-note">
              {
                {
                  limit: tr('已达到估算费用阈值', 'Estimated spending threshold reached'),
                  unmetered: tr('本轮用量缺失，已停止派发', 'Missing usage. Further dispatch stopped.'),
                  unconfirmed: tr('未确认 Agent 停止，请核对原会话', 'Agent stop unconfirmed. Check the original conversation.'),
                }[e.stopReason]
              }
            </p>
          ) : (
            e.state === 'interrupted' && (
              <p className="rb-note">
                {tr('运行中断，重试前核对原会话和费用。', 'Interrupted. Check the original session and cost before retrying.')}
              </p>
            )
          )}
        </div>
        {comparison(app, e, task)}
      </div>
    </TooltipProvider>
  );
}
