import { describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { PluginHost } from '@riffet/plugin-api';
import { Store } from './store';
import { planExperiment, execute, price } from './runner';
import type { Catalog, Plan } from './types';

const targets = ['a', 'b'].map((id) => ({ id, label: id, model: id, backendId: 'local' }));
const cat: Catalog = { models: targets, agents: [], projects: [] };
function plan(): Plan {
  return {
    key: randomUUID(),
    mode: 'standard',
    entries: targets.map(({ id }) => ({ id })),
    tasks: ['member-settings'],
    repeat: 1,
    timeout: 30,
  };
}

describe('review history', () => {
  it('keeps each owner’s votes and answers local, remembers a reveal after withdrawal and cascades deletion', async () => {
    const base = mkdtempSync(join(tmpdir(), 'bench-review-'));
    const local = join(base, 'bench.sqlite');
    let store = new Store(local);
    const other = new Store(':memory:');
    try {
      const exp = planExperiment(plan(), cat);
      const host = {
        models: { generate: async ({ targetId }: { targetId: string }) => ({ text: 'Answer', model: targetId }) },
      } as unknown as PluginHost;
      await execute(exp, host, store, new AbortController().signal, () => {});
      const { id } = exp,
        duel = store.snapshot(id).duels[0].id;
      expect(store.readReview(exp, duel).names).toBeUndefined();
      store.judge({ id, duel, op: 'vote', vote: 'b', grades: ['reject', 'accept'] });
      store.judge({ id, duel, op: 'reveal' });
      expect(other.snapshot().history).toEqual([]);
      store.close();
      store = new Store(local);
      expect(store.readReview(exp, duel)).toMatchObject({ grades: ['reject', 'accept'], vote: 'b', informed: false });
      store.judge({ id, duel, op: 'vote' });
      expect(store.readReview(exp, duel).informed).toBe(true);
      expect(store.readReview(exp, duel).vote).toBeUndefined();
      const trial = store.trials(id)[0];
      store.remove(id);
      expect(store.trials(id)).toEqual([]);
      expect(() => store.answer(id, trial.id)).toThrow();
    } finally {
      store.close();
      other.close();
      rmSync(base, { recursive: true, force: true });
    }
  });
  it('keeps costs unknown when a priced dimension was not measured', () => {
    const usage = { input: 8, output: 5, cacheRead: 2 };
    expect(price([1, 2, 1, 0], usage)).toBeCloseTo(0.00002, 8);
    expect(price([1, 2, 1, 1], usage)).toBeUndefined();
  });
});

describe('dispatch', () => {
  it('does not send a second request after cancellation and does not resume on restart', async () => {
    const base = mkdtempSync(join(tmpdir(), 'bench-stop-'));
    const file = join(base, 'bench.sqlite');
    let db = new Store(file);
    try {
      const abort = new AbortController();
      let sends = 0;
      const host = {
        models: {
          generate: async () => {
            sends++;
            abort.abort();
            return { text: 'late' };
          },
        },
      } as unknown as PluginHost;
      const exp = planExperiment(plan(), cat);
      await execute(exp, host, db, abort.signal, () => {});
      expect([sends, exp.state, db.trials(exp.id)[0].verdict]).toEqual([1, 'stopped', 'cancel']);
      const pending = planExperiment(plan(), cat);
      db.put(pending);
      db.close();
      db = new Store(file);
      expect(db.snapshot(pending.id).active?.state).toBe('interrupted');
      expect(db.trials(pending.id)).toEqual([]);
    } finally {
      db.close();
      rmSync(base, { recursive: true, force: true });
    }
  });
  it('stops the batch when the Agent cannot confirm interruption', async () => {
    const db = new Store(':memory:');
    try {
      const exp = planExperiment(
        {
          ...plan(),
          mode: 'agent',
          project: 'p',
          entries: [
            { id: 'agent', model: 'x' },
            { id: 'agent', model: 'y' },
          ],
        },
        { ...cat, projects: [{ id: 'p', name: 'p' }], agents: [{ id: 'agent', label: 'test', consultPermission: 'read-only' }] }
      );
      let sends = 0;
      const host = {
        agents: {
          run: async (req: { listed?: boolean; stopOnAbort?: boolean; target: { approval: string } }) => {
            sends++;
            expect(req.listed).toBe(false);
            expect(req.stopOnAbort).toBe(true);
            expect(req.target.approval).toBe('read-only');
            throw Object.assign(Error(), { code: 'PLUGIN_AGENT_STOP_UNCONFIRMED' });
          },
        },
      } as unknown as PluginHost;
      await execute(exp, host, db, new AbortController().signal, () => {});
      expect([sends, exp.state, db.trials(exp.id)[0].reason]).toEqual([1, 'interrupted', 'PLUGIN_AGENT_STOP_UNCONFIRMED']);
    } finally {
      db.close();
    }
  });
  it('rejects unsupported code execution before starting any model', () => {
    expect(() => planExperiment({ ...plan(), tasks: ['cursor-path'] }, cat)).toThrow('NO_SANDBOX');
  });
});

it('stops between requests when the configured estimate is exhausted or incomplete', async () => {
  for (const missing of [true, false]) {
    const db = new Store(':memory:');
    try {
      const exp = planExperiment(
        { ...plan(), spendThreshold: 0.001, entries: targets.map(({ id }) => ({ id, prices: [1, 2, 0, 0] })) },
        cat
      );
      let sent = 0;
      const host = {
        models: {
          generate: async () => {
            sent++;
            return { text: 'answer', usage: missing ? {} : { input: 1000, output: 100 } };
          },
        },
      } as unknown as PluginHost;
      await execute(exp, host, db, new AbortController().signal, () => {});
      expect([sent, exp.state, exp.stopReason]).toEqual([1, 'stopped', missing ? 'unmetered' : 'limit']);
    } finally {
      db.close();
    }
  }
});
