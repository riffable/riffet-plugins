import type { Action, Duel, Experiment, Grade, Review, Trial, Vote } from '../types.js';
import {
  button,
  disclosure,
  div,
  el,
  gradeNames,
  heading,
  material,
  names,
  note,
  question,
  row,
  scores,
  select,
  split,
  stack,
  table,
  tr,
  verdict,
  type App,
} from './ui.js';
import { visual } from './visual.js';

function voteNames(): Record<Vote, string> {
  return {
    a: tr('A 更好', 'Prefer A'),
    tie: tr('相当', 'Tie'),
    b: tr('B 更好', 'Prefer B'),
    neither: tr('都不接受', 'Neither'),
    skip: tr('跳过', 'Skip'),
  };
}

function taskName(app: App, t: Trial) {
  const item = app.questions.find((q) => q.id === t.task);
  const attempt = app.data.active!.plan.repeat > 1 ? tr('尝试 ', 'Attempt ') + (t.attempt + 1) : '';
  const step = item && item.steps.length > 1 ? tr('第 ' + (t.step + 1) + ' 轮', 'Step ' + (t.step + 1)) : '';
  return [item ? question(item) : t.task, attempt, step].filter(Boolean).join(' · ');
}

function taskContext(app: App, t: Trial) {
  const q = app.questions.find((x) => x.id === t.task);
  if (!q || !q.steps[t.step] || app.data.active?.version !== app.version) {
    return note(tr('当前题库缺少该版本的题干。', 'This case version is unavailable.'));
  }
  const steps = q.steps.slice(0, t.step + 1);
  const task = disclosure(tr('题目', 'Task'), material(q), ...steps.map((s) => el('div', 'rb-text', s.prompt)));
  task.open = !q.auto;
  return stack(
    task,
    disclosure(tr('评审要点', 'Review criteria'), ...steps.map((s) => el('ul', '', ...s.rubric.map((r) => el('li', '', r)))))
  );
}

function artifact(app: App, t: Trial, answer: string) {
  if (!answer) return note(tr('没有交付物', 'No submission'));
  const preview = visual(t.task, answer, app.zh);
  const raw = el(t.checks ? 'pre' : 'div', 'rb-text', answer);
  return preview ? stack(preview, disclosure(tr('原文', 'Original'), raw)) : raw;
}

function gradePicker(name: string, current: Grade | null, change: (grade: Grade | null) => void) {
  const caption = tr('采纳判断', 'Acceptance');
  return row(
    note(caption),
    select(name + ' · ' + caption, [['', tr('未评', 'Unrated')], ...Object.entries(gradeNames())], current ?? '', (value) =>
      change(value ? (value as Grade) : null)
    )
  );
}

// A per-configuration total can reveal who was A or B before the explicit reveal.
// Hidden votes and hidden individual grades stay out of this named summary.
function preferences(exp: Experiment, trials: Trial[], duels: Duel[], byId: Map<string, Trial>) {
  const stats = names(exp).map((name) => ({
    name,
    accept: 0,
    edit: 0,
    redo: 0,
    reject: 0,
    count: 0,
    win: 0,
    loss: 0,
    tie: 0,
    neither: 0,
  }));
  const hidden = new Set<string>();
  for (const d of duels) {
    if (!d.revealed) {
      hidden.add(d.a);
      hidden.add(d.b);
      continue;
    }
    if (!d.vote || d.vote === 'skip' || d.informed) continue;
    const a = stats[byId.get(d.a)!.config],
      b = stats[byId.get(d.b)!.config];
    if (d.vote === 'a') {
      a.win++;
      b.loss++;
    } else if (d.vote === 'b') {
      b.win++;
      a.loss++;
    } else {
      a[d.vote]++;
      b[d.vote]++;
    }
  }
  for (const t of trials) {
    if (!t.grade || hidden.has(t.id)) continue;
    stats[t.config][t.grade]++;
    stats[t.config].count++;
  }
  const rate = (s: (typeof stats)[number]) => (s.count ? s.accept / s.count : -1);
  stats.sort((a, b) => rate(b) - rate(a));
  const labels = gradeNames();
  return stack(
    heading(tr('个人排行', 'My ranking')),
    note(
      tr(
        '未揭晓的对比暂不计入。胜负只统计盲评。',
        'Unrevealed pairs are excluded. Only blind votes count towards head-to-head results.'
      )
    ),
    table(
      [
        tr('配置', 'Configuration'),
        tr('直接采纳率', 'Acceptance rate'),
        labels.edit,
        labels.redo,
        labels.reject,
        tr('胜 / 负 / 平', 'W / L / T'),
        tr('双拒', 'Neither'),
      ],
      stats.map((s) => [
        s.name,
        s.count ? Math.round(100 * rate(s)) + '% · ' + s.accept + '/' + s.count : '—',
        ...[s.edit, s.redo, s.reject].map((n) => (s.count ? String(n) : '—')),
        s.win + ' / ' + s.loss + ' / ' + s.tie,
        String(s.neither),
      ])
    )
  );
}

export function renderReview(app: App): void {
  const { active: exp, duels, trials } = app.data;
  const open = trials.filter((t) => t.verdict === 'review');
  if (!exp || !open.length) {
    app.area.append(
      div(
        'rb-stack rb-empty',
        heading(tr('暂无人工评审', 'No submissions for review')),
        button(tr('题库', 'Cases'), () => app.go('library'))
      )
    );
    return;
  }
  const byId = new Map(open.map((t) => [t.id, t]));
  const paired = new Set(duels.flatMap((d) => [d.a, d.b]));
  const singles = open.filter((t) => !paired.has(t.id));
  const pending = duels.filter((d) => !d.vote);
  const needsGrade = (d: Duel) => d.vote && d.vote !== 'skip' && (!byId.get(d.a)?.grade || !byId.get(d.b)?.grade);
  const ungraded = duels.filter(needsGrade);
  const judged = duels.filter((d) => d.vote && !needsGrade(d));
  const labels = names(exp);
  function list(items: Duel[]) {
    return table(
      [tr('题目', 'Task'), tr('方式', 'Mode'), tr('投票', 'Vote'), tr('采纳判断', 'Grades'), ''],
      items.map((d) => {
        const a = byId.get(d.a)!,
          b = byId.get(d.b)!;
        const openPair = button(d.vote ? tr('查看', 'View') : tr('评审', 'Review'), () => app.go('duel', d.id));
        openPair.ariaLabel = openPair.textContent + ' · ' + taskName(app, a);
        return [
          taskName(app, a),
          d.informed ? tr('知情', 'Informed') : tr('盲评', 'Blind'),
          d.vote ? voteNames()[d.vote] : '—',
          [a.grade, b.grade].filter(Boolean).length + '/2',
          openPair,
        ];
      })
    );
  }
  if (pending.length) app.area.append(stack(heading(tr('待投票', 'Awaiting votes') + ' · ' + pending.length), list(pending)));
  if (ungraded.length) app.area.append(stack(heading(tr('待评分', 'Awaiting grades') + ' · ' + ungraded.length), list(ungraded)));
  if (singles.length)
    app.area.append(
      stack(
        heading(tr('单份交付', 'Individual submissions')),
        (exp.state === 'running' || exp.state === 'stopping') &&
          note(
            tr(
              '查看具名结果后，后续配对会标为知情评审。',
              'Viewing an identified submission marks any later pairing as informed.'
            )
          ),
        table(
          [tr('题目', 'Task'), tr('配置', 'Configuration'), tr('采纳判断', 'Grade'), ''],
          singles.map((t) => [
            taskName(app, t),
            labels[t.config],
            verdict(t),
            button(tr('具名查看', 'View identified'), () => app.run({ op: 'inspect', id: exp.id, trial: t.id }, 'answer', t.id)),
          ])
        )
      )
    );
  if (judged.length) app.area.append(disclosure(tr('已评或跳过', 'Reviewed or skipped') + ' · ' + judged.length, list(judged)));
  app.area.append(preferences(exp, open, duels, byId));
}

const back = (app: App) => button(tr('返回评审', 'Back to reviews'), () => app.go('review'), 'rb-quiet');
const absent = (app: App) => app.area.append(back(app), note(tr('交付物不可用', 'Submission unavailable')));

// The side selection survives an in-place vote or grade refresh, never switches the pair.
let narrow: { duel: string; side: number } | undefined;
export async function renderDuel(app: App, duel: string): Promise<void> {
  const { active: exp, duels, trials } = app.data;
  const d = duels.find((item) => item.id === duel);
  const trial = trials.find((t) => t.id === d?.a);
  if (!d || !trial || !exp) return absent(app);
  const review = await app.query<Review>('review', { duel });
  if (!app.isCurrent()) return;
  const id = exp.id;
  const cards = div('rb-twin');
  const picker = div('rb-choices rb-side');
  if (narrow?.duel !== duel) narrow = { duel, side: 0 };
  function switchSide(index: number) {
    narrow = { duel, side: index };
    Array.from(cards.children).forEach((node, i) => node.classList.toggle('rb-other', index !== i));
    Array.from(picker.children).forEach((node, i) => node.setAttribute('aria-pressed', String(index === i)));
  }
  const submit = (action: Action) => app.run(action, 'duel', duel);
  const configs = names(exp);
  const choices = voteNames();
  review.answers.forEach((answer, i) => {
    const side = i ? 'B' : 'A';
    const t = trials.find((item) => item.id === (i ? d.b : d.a))!;
    const title = review.names ? side + ' · ' + configs[t.config] : tr('方案 ', 'Option ') + side;
    const grade = gradePicker(title, review.grades[i], (value) => {
      if (review.names) return submit({ op: 'grade', id, trial: t.id, grade: value });
      const grades = [...review.grades];
      grades[i] = value;
      return submit({ op: 'vote', id, duel, vote: review.vote, grades });
    });
    picker.append(button(title, () => switchSide(i)));
    cards.append(div('rb-stack rb-surface', split(heading(title), grade), artifact(app, t, answer)));
  });
  switchSide(narrow.side);
  const controls = div('rb-choices');
  if (review.vote) {
    controls.append(
      heading(choices[review.vote]),
      button(tr('撤回投票', 'Undo vote'), () => submit({ op: 'vote', id, duel }), 'rb-quiet')
    );
    if (!review.names) controls.append(button(tr('揭晓', 'Reveal'), () => submit({ op: 'reveal', id, duel })));
    const next = duels.find((item) => !item.vote && item.id !== duel);
    if (next) controls.append(button(tr('下一题', 'Next'), () => app.go('duel', next.id), 'rb-action'));
  } else {
    for (const vote of ['a', 'tie', 'b', 'neither', 'skip'] as const) {
      controls.append(button(choices[vote], () => submit({ op: 'vote', id, duel, vote }), vote === 'skip' ? 'rb-quiet' : ''));
    }
  }
  const mode = review.informed
    ? tr('知情评审', 'Informed review')
    : review.names
      ? tr('盲评 · 已揭晓', 'Blind · Revealed')
      : tr('盲评', 'Blind review');
  app.area.append(
    split(row(back(app), heading(taskName(app, trial))), note(mode)),
    taskContext(app, trial),
    el(
      'style',
      '',
      `
      .rb-choices.rb-side{display:none}
      @container bench (max-width:650px){
        .rb-choices.rb-side{display:flex}
        .rb-side button{white-space:normal;height:auto;min-height:var(--riffet-control-height);max-width:100%}
        .rb-side+.rb-twin .rb-other{display:none}
      }`
    ),
    picker,
    cards,
    controls
  );
}

export async function renderAnswer(app: App, trial: string): Promise<void> {
  const exp = app.data.active;
  const t = app.data.trials.find((item) => item.id === trial);
  if (!t || !exp) return absent(app);
  const { answer } = await app.query<{ answer: string }>('answer', { trial });
  if (!app.isCurrent()) return;
  const label = names(exp)[t.config];
  const grade =
    t.verdict === 'review'
      ? gradePicker(label, t.grade ?? null, (value) => app.run({ op: 'grade', id: exp.id, trial, grade: value }, 'answer', trial))
      : null;
  const exit =
    t.verdict === 'review' ? back(app) : button(tr('返回实验', 'Back to experiments'), () => app.go('runs'), 'rb-quiet');
  const details = [t.model && tr('实际模型 ', 'Resolved model ') + t.model, scores(t)].filter(Boolean).join(' · ');
  app.area.append(
    split(row(exit, heading(taskName(app, t))), grade),
    stack(heading(label), note(details)),
    taskContext(app, t),
    artifact(app, t, answer)
  );
  if (t.usage || t.sessionId) {
    const u = t.usage;
    const counts = [tr('输入', 'Input'), tr('输出', 'Output'), tr('缓存读', 'Cache read'), tr('缓存写', 'Cache write')];
    app.area.append(
      disclosure(
        tr('运行与计量', 'Run and usage'),
        u && table(counts, [[u.input, u.output, u.cacheRead, u.cacheWrite].map((n) => n?.toLocaleString() ?? '—')]),
        t.sessionId && note('Session ID · ' + t.sessionId),
        t.runId && note('Run ID · ' + t.runId)
      )
    );
  }
  if (t.checks?.length)
    app.area.append(
      row(
        ...t.checks.map((ok, i) =>
          note(tr('第 ' + (i + 1) + ' 轮', 'Step ' + (i + 1)) + ' · ' + (ok ? tr('通过', 'Passed') : tr('未通过', 'Failed')))
        )
      )
    );
}
