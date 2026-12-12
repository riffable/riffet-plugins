import { expect, it } from 'vitest';
import { paired, summarize } from './metrics.js';
import type { Experiment, Question, Trial } from './types.js';

function fixture(repeat = 1) {
  const step = { prompt: '', rubric: [] };
  const tasks: Question[] = [
    { id: 'history', source: '', title: '', titleEn: '', kind: 'evolve', brief: '', auto: true, steps: [step, step] },
    { id: 'review', source: '', title: '', titleEn: '', kind: 'product', brief: '', auto: false, steps: [step] },
  ];
  const configs = ['model-a', 'model-b'].map((id) => ({
    id,
    name: id,
    backend: 'agent',
    requested: id + '[effort=high,fast=true]',
  }));
  const trials: Trial[] = [];
  for (let attempt = 0; attempt < repeat; attempt++)
    for (const task of tasks) {
      configs.forEach((c, config) =>
        task.steps.forEach((_, step) => {
          trials.push({
            id: String(trials.length),
            task: task.id,
            attempt,
            config,
            step,
            ms: 1000,
            model: c.id,
            cost: 1,
            verdict: task.auto ? 'pass' : 'review',
            grade: task.auto ? undefined : 'accept',
            usage: { input: 10, output: 4, cacheRead: 7, cacheWrite: 2 },
          });
        })
      );
    }
  const exp: Experiment = {
    id: 'id',
    version: '1',
    state: 'finished',
    started: 0,
    configs,
    total: trials.length,
    done: trials.length,
    plan: { key: 'id', mode: 'agent', timeout: 30, tasks: tasks.map((t) => t.id), entries: configs, repeat },
  };
  return { tasks, exp, trials };
}

it('counts complete deliveries and paired times, charging all attempts including failed steps', () => {
  const { tasks, exp, trials } = fixture(3);
  trials[1].verdict = 'fail';
  trials[1].ms = 9000;
  trials[9].verdict = 'timeout';
  trials[9].cost = undefined;
  trials[9].usage = undefined;
  const { rows, eligible, successes, counts } = summarize(exp, trials.reverse(), tasks, 'evolve');
  expect(eligible).toEqual(['history']);
  expect(successes).toEqual([[false], [true]]);
  expect(counts).toEqual({ evolve: [0, 1] });
  expect(rows[0]).toMatchObject({ id: '0', total: 1, passed: 0, stable: 0, cost: 3, tokens: 46, seconds: 2 });
  expect(rows[1]).toMatchObject({ id: '1', total: 1, passed: 1, stable: 0, cost: null, tokens: null, seconds: 2 });
});

it('keeps incomplete, duplicate and unjudged groups off both sides, including after a withdrawal', () => {
  const { tasks, exp, trials } = fixture();
  trials[4].grade = 'redo';
  const scored = summarize(exp, trials, tasks);
  expect(scored.successes).toEqual([
    [true, false],
    [true, true],
  ]);
  expect(scored.rows[0]).toMatchObject({ stable: null, cost: 3, seconds: 2 });
  trials[4].grade = undefined;
  expect(summarize(exp, trials, tasks).eligible).toEqual(['history']);
  trials[1].step = 0;
  expect(summarize(exp, trials, tasks).eligible).toEqual([]);
});

it('keeps model substitutions and missing identities out of the official comparison', () => {
  const { tasks, exp, trials } = fixture();
  trials[1].model = 'another/model-a';
  trials[5].model = undefined;
  expect(summarize(exp, trials, tasks).eligible).toEqual([]);
  expect(summarize(exp, trials, tasks, undefined, true).eligible).toEqual(['history', 'review']);
  trials[1].verdict = 'cancel';
  trials[5].verdict = 'error';
  expect(summarize(exp, trials, tasks, '', true).eligible).toEqual([]);
  expect(summarize({ ...exp, state: 'running' }, fixture().trials, tasks).eligible).toEqual([]);
});

it('computes paired case-level bootstrap bounds, withholding estimates for sparse evidence', () => {
  const a = [true, true, true, true, true, false, false, false, false, false];
  expect(
    paired(
      a,
      a.map((v) => !v)
    )
  ).toEqual({ wins: 5, losses: 5, ties: 0, interval: [-60, 60] });
  expect(
    paired(
      a,
      a.map(() => false)
    )
  ).toEqual({ wins: 5, losses: 0, ties: 5, interval: [20, 80] });
  expect(paired([true], [false]).interval).toBeNull();
  expect(paired(a, a).interval).toBeNull();
});
