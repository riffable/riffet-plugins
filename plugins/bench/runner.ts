import { createHash, randomUUID, randomInt } from 'node:crypto';
import type { PluginHost } from '@riffet/plugin-api';
import { cases, CASESET_VERSION } from './cases/index.js';
import { evolutionReference } from './cases/reference.js';
import type { Catalog, Experiment, Candidate, Plan, Target, Trial, Usage, BenchCase } from './types.js';
import { verify } from './verifier.js';
import { Store } from './store.js';

type Output = { text: string; model?: string; usage?: Usage; cutOff?: boolean; sessionId?: string; runId?: string };
type Models = {
  listTargets?(): Promise<Target[]>;
  generate?(request: {
    targetId: string;
    effort?: string;
    system: string;
    content: string;
    maxOutputTokens: number;
    timeoutMs: number;
    signal: AbortSignal;
  }): Promise<Output>;
};
type Agents = NonNullable<PluginHost['agents']>;
const digest = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex');
const inputs = digest([cases.map((q) => [q.id, q.brief, q.steps.map((s) => s.prompt)]), evolutionReference]);
const verifier = digest(cases.map((q) => q.steps.map((s) => [s.tests, s.rubric])));
type Backend = Awaited<ReturnType<Agents['listBackends']>>[number] & {
  consultPermission?: string;
  supportsStopOnAbort?: boolean;
};
export async function catalog(host: PluginHost, sandbox?: Catalog['sandbox']): Promise<Catalog> {
  const gateway = host.models as Models | undefined;
  const [models, backends] = await Promise.all([
    gateway?.generate && gateway.listTargets ? gateway.listTargets() : [],
    host.agents?.listBackends() ?? [],
  ]);
  const agents = (backends as Backend[]).flatMap((b) =>
    b.available && b.consultPermission && b.supportsStopOnAbort
      ? [{ id: b.id, label: b.label, defaultModel: b.defaultModel, consultPermission: b.consultPermission }]
      : []
  );
  return {
    models,
    agents,
    projects: agents.length ? host.agents!.listProjects().map(({ id, name }) => ({ id, name })) : [],
    sandbox,
  };
}

export function planExperiment(input: Plan, cat: Catalog): Experiment {
  const p = input;
  if (
    !p ||
    !['standard', 'agent'].includes(p.mode) ||
    !Array.isArray(p.tasks) ||
    !p.tasks.length ||
    new Set(p.tasks).size !== p.tasks.length ||
    !Array.isArray(p.entries) ||
    !p.entries.length ||
    p.entries.length > 12 ||
    ![1, 3].includes(p.repeat) ||
    ![30, 60, 120].includes(p.timeout) ||
    !['own', 'handoff', 'reference'].includes(p.control ?? 'own') ||
    typeof p.key !== 'string' ||
    !/^[a-z0-9-]{10,60}$/i.test(p.key)
  )
    throw Error('INVALID_PLAN');
  const project = p.mode === 'agent' ? cat.projects.find((o) => o.id === p.project) : undefined;
  if (p.mode === 'agent' && !project) throw Error('PROJECT_UNAVAILABLE');
  if (p.control === 'handoff' && p.entries.length < 2) throw Error('NEED_PAIR');
  const configs = p.entries.map((e): Candidate => {
    if (
      !e ||
      typeof e.id !== 'string' ||
      (e.prices !== undefined &&
        (!Array.isArray(e.prices) || e.prices.length !== 4 || !e.prices.every((n) => Number.isFinite(n) && n >= 0 && n <= 1e6)))
    )
      throw Error('INVALID_PRICE');
    if (p.mode === 'standard') {
      const t = cat.models.find((v) => v.id === e.id);
      if (!t || (e.effort !== undefined && !t.efforts?.includes(e.effort))) throw Error('MODEL_UNAVAILABLE');
      return { id: e.id, prices: e.prices, effort: e.effort, backend: t.backendId, name: t.label, requested: t.model };
    }
    const b = cat.agents.find((v) => v.id === e.id);
    if (!b || typeof e.model !== 'string' || !e.model.trim() || e.model.length > 180) throw Error('MODEL_UNAVAILABLE');
    return {
      id: e.id,
      prices: e.prices,
      backend: b.id,
      name: b.label + ' · ' + e.model.trim(),
      requested: e.model.trim(),
      permission: b.consultPermission,
    };
  });
  if (new Set(configs.map((c) => JSON.stringify([c.id, c.requested, c.effort]))).size !== configs.length)
    throw Error('DUPLICATE');
  if (
    p.spendThreshold !== undefined &&
    (!Number.isFinite(p.spendThreshold) || p.spendThreshold <= 0 || configs.some((c) => !c.prices))
  )
    throw Error('INVALID_PRICE');
  let steps = 0;
  for (const id of p.tasks) {
    const item = cases.find((t) => t.id === id);
    if (!item) throw Error('NO_CASE');
    if (item.steps.some((s) => s.tests) && !cat.sandbox) throw Error('NO_SANDBOX');
    if (p.control && p.control !== 'own' && id !== 'dispatch-history') throw Error('INVALID_CONTROL');
    steps += item.steps.length;
  }
  return {
    id: p.key,
    version: CASESET_VERSION,
    inputs,
    verifier,
    started: Date.now(),
    plan: p,
    configs,
    sandbox: cat.sandbox,
    projectName: project?.name,
    state: 'running',
    done: 0,
    total: steps * p.repeat * configs.length,
  };
}

// Re-evaluate frozen artifacts without a provider call. Retain original measurements
// and the original experiment, including the original per-step verdicts.
export function regradePlan(source: Experiment, key: string, sandbox: Catalog['sandbox']) {
  if (!sandbox) throw Error('NO_SANDBOX');
  if (source.state !== 'finished' || source.inputs !== inputs || typeof key !== 'string' || !/^[a-z0-9-]{10,60}$/i.test(key))
    throw Error('INPUT_CHANGED');
  const tasks = source.plan.tasks.filter((id) => cases.some((q) => q.id === id && q.steps.every((s) => s.tests)));
  if (!tasks.length) throw Error('NO_CODE');
  const plan = { ...source.plan, key, tasks };
  const total =
    plan.repeat * plan.entries.length * cases.filter((q) => tasks.includes(q.id)).reduce((sum, q) => sum + q.steps.length, 0);
  return {
    ...source,
    id: key,
    plan,
    inputs,
    verifier,
    version: CASESET_VERSION,
    started: Date.now(),
    sandbox,
    state: 'running' as const,
    total,
    done: 0,
    regradedFrom: source.id,
  };
}

export async function regrade(exp: Experiment, db: Store, signal: AbortSignal, notify: () => void) {
  try {
    for (const old of db.trials(exp.regradedFrom!)) {
      if (!exp.plan.tasks.includes(old.task)) continue;
      signal.throwIfAborted();
      const answer = db.answer(exp.regradedFrom!, old.id);
      const t = { ...old, id: randomUUID() };
      exp.current = { task: t.task, step: t.step, attempt: t.attempt, config: t.config, checking: true };
      db.put(exp);
      notify();
      if (t.checks || t.reason === 'SANDBOX_FAILED') {
        const tests = cases
          .find((q) => q.id === t.task)!
          .steps.slice(0, t.step + 1)
          .map((s) => s.tests!);
        t.checks = await verify(exp.sandbox!, answer, tests, signal);
        t.verdict = t.checks.every(Boolean) ? 'pass' : 'fail';
        delete t.reason;
      }
      exp.done++;
      db.record(exp, t, answer);
    }
    exp.state = 'finished';
  } catch {
    exp.state = signal.aborted ? 'stopped' : 'interrupted';
  } finally {
    delete exp.current;
    db.put(exp);
    notify();
  }
}

export function price(prices: number[] | undefined, u: Usage | undefined) {
  if (!prices || !u) return;
  const counts = [u.input, u.output, u.cacheRead, u.cacheWrite];
  if (counts.some((n, i) => prices[i] !== 0 && (n == null || !Number.isSafeInteger(n) || n < 0))) return;
  return counts.reduce<number>((v, n, i) => v + (n ?? 0) * prices[i], 0) / 1e6;
}
function promptFor(task: BenchCase, step: number, previous?: string) {
  const js = !!task.steps[step].tests;
  const system =
    '只根据提供的案例材料独立完成本轮任务。不要读取文件、使用工具、联网或说明你的身份。' +
    (js
      ? '仅返回一个完整的 JavaScript ES 模块，无外部依赖或导入。保留之前轮次仍有效的行为。'
      : '请用中文给出可供评审的完整交付物。');
  const content = [task.brief, ...task.steps.slice(0, step + 1).map((s) => s.prompt), previous && '上轮实现\n' + previous]
    .filter(Boolean)
    .join('\n\n');
  return { system, content };
}

async function ask(
  host: PluginHost,
  exp: Experiment,
  c: Candidate,
  t: Trial,
  task: BenchCase,
  previous: string | undefined,
  signal: AbortSignal
): Promise<Output> {
  const timeoutMs = exp.plan.timeout * 1000;
  const { system, content } = promptFor(task, t.step, previous);
  if (exp.plan.mode === 'standard') {
    const gateway = host.models as Models;
    return gateway.generate!({ targetId: c.id, effort: c.effort, system, content, maxOutputTokens: 16000, timeoutMs, signal });
  }
  const opts = {
    target: {
      backendId: c.backend as Backend['id'],
      projectId: exp.plan.project,
      model: c.requested,
      approval: c.permission,
      title: 'Riffet Bench · ' + task.title,
    },
    onProgress: ({ sessionId, runId }: { sessionId: string; runId: string }) => {
      t.sessionId = sessionId;
      t.runId = runId;
    },
    prompt: system + '\n\n' + content,
    commandId: t.id,
    timeoutMs,
    signal,
    listed: false,
    stopOnAbort: true,
  };
  const result = (await host.agents!.run(opts)) as Awaited<ReturnType<Agents['run']>> & Pick<Output, 'model' | 'usage'>;
  t.sessionId = result.sessionId;
  t.runId = result.runId;
  if (result.status !== 'completed') {
    t.model = result.model;
    t.usage = result.usage;
    t.cost = price(c.prices, result.usage);
    throw Error('AGENT_FAILED');
  }
  return { text: result.answer, model: result.model, usage: result.usage };
}

export async function execute(exp: Experiment, host: PluginHost, db: Store, signal: AbortSignal, notify: () => void) {
  const { configs, plan } = exp;
  const offset = randomInt(configs.length);
  const publish = () => {
    db.put(exp);
    notify();
  };
  // One provider request in flight per server. Rotate the first candidate to avoid a fixed ordering.
  let turn = offset,
    spent = 0;
  try {
    for (let attempt = 0; attempt < plan.repeat; attempt++)
      for (const id of plan.tasks) {
        const task = cases.find((q) => q.id === id)!;
        let prior: (string | undefined)[] = [];
        for (let step = 0; step < task.steps.length; step++) {
          const next: (string | undefined)[] = [];
          for (let index = 0; index < configs.length; index++) {
            signal.throwIfAborted();
            const config = (index + turn) % configs.length;
            const candidate = configs[config];
            const t: Trial = { id: randomUUID(), task: id, config, attempt, step, ms: 0, verdict: 'error' };
            exp.current = { task: id, config, attempt, step, checking: false };
            publish();
            const start = Date.now();
            let answer = '';
            let fatal = false;
            try {
              const previous =
                plan.control === 'reference'
                  ? evolutionReference[step - 1]
                  : prior[plan.control === 'handoff' ? (config + configs.length - 1) % configs.length : config];
              if (step > 0 && !previous) throw Error('BLOCKED');
              const out = await ask(host, exp, candidate, t, task, previous, signal);
              t.ms = Date.now() - start;
              t.model = out.model;
              t.usage = out.usage;
              t.cost = price(candidate.prices, t.usage);
              answer = out.text.slice(0, 64000);
              signal.throwIfAborted();
              if (out.cutOff || answer.length < out.text.length || !answer.trim()) {
                t.verdict = 'fail';
                t.reason = answer.trim() ? 'CUT_OFF' : 'EMPTY';
              } else if (task.steps[step].tests) {
                exp.current.checking = true;
                publish();
                t.checks = await verify(
                  exp.sandbox!,
                  answer,
                  task.steps.slice(0, step + 1).map((s) => s.tests!),
                  signal
                );
                t.verdict = t.checks.every(Boolean) ? 'pass' : 'fail';
                if (plan.control !== 'handoff' || t.verdict === 'pass') next[config] = answer;
              } else t.verdict = 'review';
            } catch (err) {
              t.ms ||= Date.now() - start;
              const code = String((err as { code?: string })?.code ?? (err as Error)?.message);
              fatal = code === 'PLUGIN_AGENT_STOP_UNCONFIRMED';
              t.verdict = signal.aborted ? 'cancel' : /TIMEOUT|timed out/i.test(code) ? 'timeout' : 'error';
              t.reason = [
                'BLOCKED',
                'SANDBOX_FAILED',
                'PLUGIN_AGENT_STOP_UNCONFIRMED',
                'AGENT_FAILED',
                'PLUGIN_MODEL_UNAVAILABLE',
                'INVALID_INPUT',
              ].includes(code)
                ? code
                : t.verdict.toUpperCase();
            }
            exp.done++;
            delete exp.current;
            db.record(exp, t, answer);
            notify();
            if (fatal) {
              exp.stopReason = 'unconfirmed';
              exp.state = 'interrupted';
              return;
            }
            spent += t.cost ?? 0;
            if (
              !signal.aborted &&
              plan.spendThreshold != null &&
              exp.done < exp.total &&
              (spent >= plan.spendThreshold || (t.cost == null && t.reason !== 'BLOCKED'))
            ) {
              exp.stopReason = spent >= plan.spendThreshold ? 'limit' : 'unmetered';
              exp.state = 'stopped';
              return;
            }
          }
          turn++;
          prior = next;
        }
      }
    exp.state = signal.aborted ? 'stopped' : 'finished';
  } catch {
    exp.state = signal.aborted ? 'stopped' : 'interrupted';
  } finally {
    delete exp.current;
    publish();
  }
}
