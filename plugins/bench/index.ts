import { join } from 'node:path';
import type { Plugin } from '@riffet/plugin-api';
import manifest from './riffet-plugin.json';
import { cases, CASESET_VERSION } from './cases/index.js';
import { catalog, execute, planExperiment, regradePlan, regrade } from './runner.js';
import { Store, maxHistory } from './store.js';
import { detect } from './verifier.js';
import type { Action, Experiment, Question } from './types.js';

const questions: Question[] = cases.map(({ steps, ...item }) => ({
  ...item,
  steps: steps.map(({ prompt, rubric }) => ({ prompt, rubric })),
  auto: steps.every((s) => !!s.tests),
}));

const plugin: Plugin = {
  manifest: manifest as Plugin['manifest'],
  async activate(host, scope) {
    const db = new Store(join(await host.stateDir(), 'bench.sqlite'));
    let job: { exp: Experiment; controller: AbortController; done: Promise<void> } | undefined;
    let preparing = false,
      closed = false;
    let sandbox: ReturnType<typeof detect> | undefined;
    const getCatalog = async () => catalog(host, await (sandbox ??= detect(scope.signal)));
    const invalidate = () => {
      if (!closed) host.views?.invalidate('results');
    };
    const fail = (message: string) => host.error('BENCH_INVALID', message, 400);
    return {
      page: {
        read({ locale }) {
          const zh = locale?.startsWith('zh'),
            history = db.history();
          return {
            sections: [
              {
                id: 'bench',
                items: [
                  {
                    id: 'cases',
                    kind: 'row',
                    label: zh ? '题库' : 'Case set',
                    value: CASESET_VERSION + ' · ' + questions.length,
                  },
                  { id: 'history', kind: 'row', label: zh ? '本机实验' : 'Local experiments', value: String(history.length) },
                  ...(job
                    ? [
                        {
                          id: 'active',
                          kind: 'row' as const,
                          label: zh ? '运行中' : 'Running',
                          value: job.exp.done + ' / ' + job.exp.total,
                        },
                      ]
                    : []),
                ],
              },
            ],
          };
        },
      },
      queries: {
        'riffet.bench/read': {
          async run({ params }) {
            const id = typeof params.id === 'string' ? params.id : undefined;
            switch (params.type) {
              case 'cases':
                return { questions, version: CASESET_VERSION };
              case 'catalog':
                return getCatalog();
              case 'agent-models': {
                const agents = host.agents as
                  | { listModels?(backendId: string, projectId?: string): Promise<unknown[]> }
                  | undefined;
                if (typeof params.backendId !== 'string') throw fail('INVALID_INPUT');
                return (
                  agents?.listModels?.(params.backendId, typeof params.projectId === 'string' ? params.projectId : undefined) ??
                  []
                );
              }
              case 'snapshot':
                return db.snapshot(id);
              case 'answer': {
                const trial = String(params.trial);
                if (!id || !db.trials(id).find((t) => t.id === trial)?.seen) throw fail('INSPECT_FIRST');
                return { answer: db.answer(id, trial) };
              }
              case 'review': {
                const exp = db.history().find((e) => e.id === id);
                if (!exp) throw fail('NO_EXPERIMENT');
                return db.readReview(exp, String(params.duel));
              }
              default:
                throw fail('NO_QUERY');
            }
          },
        },
      },
      commands: {
        'riffet.bench/change': {
          async run(ctx) {
            let a: Action;
            try {
              a = JSON.parse(String(ctx.args.payload));
            } catch {
              throw fail('INVALID_REQUEST');
            }
            if (!a || typeof a !== 'object' || closed) throw fail('INVALID_REQUEST');
            try {
              if (a.op === 'start' || a.op === 'regrade') {
                if (db.history().some((e) => e.id === (a.op === 'start' ? a.plan?.key : a.key))) return { kind: 'done' };
                if (job || preparing) throw fail('BUSY');
                if (db.history().length >= maxHistory) throw fail('HISTORY_FULL');
                preparing = true;
                try {
                  let exp: Experiment;
                  if (a.op === 'start') exp = planExperiment(a.plan, await getCatalog());
                  else {
                    const source = db.history().find((e) => e.id === a.id);
                    if (!source) throw fail('NO_EXPERIMENT');
                    exp = regradePlan(source, a.key, await (sandbox ??= detect(scope.signal)));
                  }
                  scope.signal.throwIfAborted();
                  const controller = new AbortController();
                  const signal = AbortSignal.any([controller.signal, scope.signal]);
                  db.put(exp);
                  const done = Promise.resolve()
                    .then(() =>
                      exp.regradedFrom ? regrade(exp, db, signal, invalidate) : execute(exp, host, db, signal, invalidate)
                    )
                    .catch(() => host.logger?.error('Could not persist a Bench run'))
                    .finally(() => {
                      job = undefined;
                      invalidate();
                    });
                  job = { exp, done, controller };
                  invalidate();
                } finally {
                  preparing = false;
                }
              } else {
                if (typeof a.id !== 'string' || !db.history().some((e) => e.id === a.id)) throw fail('NO_EXPERIMENT');
                if (a.op === 'stop') {
                  if (job?.exp.id === a.id && job.exp.state === 'running') {
                    job.exp.state = 'stopping';
                    db.put(job.exp);
                    job.controller.abort();
                  }
                } else if (a.op === 'delete') {
                  if (job?.exp.id === a.id || job?.exp.regradedFrom === a.id || preparing) throw fail('BUSY');
                  db.remove(a.id);
                } else if (a.op === 'vote' || a.op === 'reveal' || a.op === 'inspect' || a.op === 'grade') db.judge(a);
                else throw fail('BAD_COMMAND');
                invalidate();
              }
            } catch (err) {
              if (err instanceof Error && /^[A-Z_]+$/.test(err.message)) throw fail(err.message);
              throw err;
            }
            return { kind: 'done' };
          },
        },
      },
      async dispose() {
        closed = true;
        job?.controller.abort();
        try {
          await job?.done;
        } finally {
          db.close();
        }
      },
    };
  },
};
export default plugin;
