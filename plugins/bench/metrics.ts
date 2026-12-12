import type { ChartRow, Experiment, Question, Trial } from './types.js';

// The CLI can append [effort=...,fast=...] to either model name. Keep the
// provider namespace and version intact. A family or prefix is not an identity.
function modelName(value = '') {
  const text = value.trim();
  const start = text.lastIndexOf('[');
  if (start <= 0 || !text.endsWith(']')) return text;
  const fields = text.slice(start + 1, -1).split(',');
  return fields.every((f) => f.includes('=') && f.split('=').every((v) => v.trim())) ? text.slice(0, start).trim() : text;
}

function passed(t: Trial) {
  return t.verdict === 'pass' || (t.verdict === 'review' && t.grade === 'accept');
}

function median(samples: number[]) {
  if (!samples.length) return null;
  samples.sort((a, b) => a - b);
  const mid = Math.floor(samples.length / 2);
  return (samples[mid] + samples[Math.floor((samples.length - 1) / 2)]) / 2;
}

function tokens(t: Trial) {
  const u = t.usage;
  if (u?.input == null || u.output == null) return;
  // Host input excludes cache reads and writes. Providers may not use caching.
  return u.input + u.output + (u.cacheRead ?? 0) + (u.cacheWrite ?? 0);
}

function per(trials: Trial[], measure: (t: Trial) => number | undefined, denominator: number) {
  if (!denominator) return null;
  let sum = 0;
  for (const trial of trials) {
    const value = measure(trial);
    if (value == null || !Number.isFinite(value) || value < 0) return null;
    sum += value;
  }
  return sum / denominator;
}

export function summarize(exp: Experiment, trials: Trial[], tasks: Question[], kind?: string, includeUnconfirmed = false) {
  const { configs, plan } = exp;
  const questions = new Map(tasks.map((t) => [t.id, t]));
  const byTask = new Map<string, Trial[]>();
  for (const t of trials) {
    const group = byTask.get(t.task);
    if (group) group.push(t);
    else byTask.set(t.task, [t]);
  }
  const eligible: string[] = [];
  const counts: Record<string, number[]> = Object.create(null);
  const successes = configs.map(() => [] as boolean[]);
  const totals = configs.map(() => ({ trials: [] as Trial[], seconds: [] as number[], passed: 0, completed: 0, stable: 0 }));

  // Admit each case as one complete block for all candidates. Duplicate/missing
  // records and unrated reviews remove the same task on both sides.
  if (exp.state === 'finished')
    for (const id of plan.tasks) {
      const task = questions.get(id),
        group = byTask.get(id);
      if (
        !task ||
        (kind && task.kind !== kind) ||
        !group ||
        !task.steps.length ||
        group.length !== configs.length * plan.repeat * task.steps.length
      )
        continue;
      const attempts = configs.map(() => Array.from({ length: plan.repeat }, () => [] as Trial[]));
      const valid = group.every((t) => {
        const attempt = attempts[t.config]?.[t.attempt];
        if (!attempt || !task.steps[t.step] || attempt[t.step]) return false;
        if (!includeUnconfirmed && (!t.model || modelName(t.model) !== modelName(configs[t.config].requested))) return false;
        if (t.verdict === 'cancel' || t.verdict === 'error' || (t.verdict === 'review' && !t.grade)) return false;
        attempt[t.step] = t;
        return true;
      });
      if (!valid) continue;
      eligible.push(id);
      const category = (counts[task.kind] ??= configs.map(() => 0));
      const results = attempts.map((series) => series.map((steps) => steps.every(passed)));
      attempts.forEach((series, i) => {
        const stats = totals[i];
        successes[i].push(results[i][0]);
        if (results[i][0]) {
          category[i]++;
          stats.passed++;
        }
        if (results[i].every(Boolean)) stats.stable++;
        series.forEach((steps, run) => {
          stats.trials.push(...steps);
          if (results[i][run]) stats.completed++;
          // Compare time only on the same successful attempts, summing all steps.
          if (results.every((r) => r[run])) stats.seconds.push(steps.reduce((sum, t) => sum + t.ms, 0) / 1000);
        });
      });
    }
  const rows: ChartRow[] = configs.map((c, i) => {
    const stats = totals[i];
    return {
      id: String(i),
      name: c.name,
      family: c.backend,
      effort: c.effort ?? '',
      total: eligible.length,
      passed: stats.passed,
      stable: eligible.length && plan.repeat > 1 ? stats.stable : null,
      seconds: median(stats.seconds),
      cost: per(stats.trials, (t) => t.cost, stats.completed),
      tokens: per(stats.trials, tokens, eligible.length * plan.repeat),
    };
  });
  return { rows, eligible, successes, counts };
}

// Resample whole task pairs, never steps or repeats. Each draw is +1, 0 or
// -1, so a short convolution gives the exact bootstrap distribution without
// random seeds or run-to-run jitter. Bounds are in percentage points.
export function paired(a: boolean[], b: boolean[]) {
  if (a.length !== b.length) throw Error('UNPAIRED_SAMPLES');
  let wins = 0,
    losses = 0,
    ties = 0;
  const n = a.length;
  a.forEach((value, i) => {
    if (value === b[i]) ties++;
    else if (value) wins++;
    else losses++;
  });
  let interval: [number, number] | null = null;
  if (n >= 10 && Math.max(wins, losses, ties) < n) {
    let dist = [1];
    for (let draw = 0; draw < n; draw++) {
      const next = Array<number>(dist.length + 2).fill(0);
      dist.forEach((mass, i) => {
        next[i] += (mass * losses) / n;
        next[i + 1] += (mass * ties) / n;
        next[i + 2] += (mass * wins) / n;
      });
      dist = next;
    }
    function quantile(q: number) {
      let cdf = 0;
      const index = dist.findIndex((mass) => (cdf += mass) >= q - Number.EPSILON);
      return ((index - n) * 100) / n;
    }
    interval = [quantile(0.025), quantile(0.975)];
  }
  return { wins, losses, ties, interval };
}
