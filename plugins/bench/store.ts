import { DatabaseSync } from 'node:sqlite';
import { randomInt, randomUUID } from 'node:crypto';
import type { Action, Duel, Experiment, Grade, Review, Snapshot, Trial } from './types.js';

function decode<T>(rows: Record<string, unknown>[]): T[] {
  return rows.map((row) => JSON.parse(row.json as string) as T);
}

const grades = ['accept', 'edit', 'redo', 'reject'];
const validGrade = (v: Grade | null) => v === null || grades.includes(v);
export const maxHistory = 24;

// Metadata stays small enough for one view reply. Large artifacts never travel with the list.
export class Store {
  private db: DatabaseSync;
  constructor(path: string) {
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA foreign_keys=ON;
      CREATE TABLE IF NOT EXISTS experiments (id TEXT PRIMARY KEY, json TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS attempts (id TEXT PRIMARY KEY, experiment TEXT NOT NULL REFERENCES experiments(id) ON DELETE CASCADE, json TEXT NOT NULL, answer TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS exp_attempts ON attempts(experiment);
      CREATE TABLE IF NOT EXISTS duels (id TEXT PRIMARY KEY, experiment TEXT NOT NULL REFERENCES experiments(id) ON DELETE CASCADE, json TEXT NOT NULL);
    `);
    // The outcome of an in-flight provider request is unknown after a crash. Never replay it.
    for (const exp of this.history())
      if (exp.state === 'running' || exp.state === 'stopping') {
        exp.state = 'interrupted';
        this.put(exp);
      }
  }
  close() {
    this.db.close();
  }
  private transaction(fn: () => void) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      fn();
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }
  history() {
    return decode<Experiment>(this.db.prepare('SELECT json FROM experiments ORDER BY rowid DESC').all());
  }
  put(exp: Experiment) {
    this.db
      .prepare('INSERT INTO experiments VALUES (?,?) ON CONFLICT(id) DO UPDATE SET json=excluded.json')
      .run(exp.id, JSON.stringify(exp));
  }
  remove(id: string) {
    this.db.prepare('DELETE FROM experiments WHERE id=?').run(id);
  }
  snapshot(id?: string): Snapshot {
    const history = this.history();
    const active = id ? history.find((e) => e.id === id) : history[0];
    return { history, active, trials: active ? this.trials(active.id) : [], duels: active ? this.duels(active.id) : [] };
  }
  trials(id: string) {
    return decode<Trial>(this.db.prepare('SELECT json FROM attempts WHERE experiment=? ORDER BY rowid').all(id));
  }
  private duels(id: string) {
    return decode<Duel>(this.db.prepare('SELECT json FROM duels WHERE experiment=? ORDER BY rowid').all(id));
  }
  answer(id: string, trial: string) {
    const value = this.db.prepare('SELECT answer FROM attempts WHERE id=? AND experiment=?').get(trial, id);
    if (!value) throw Error('NO_ARTIFACT');
    return String(value.answer);
  }
  private updateTrial(id: string, t: Trial) {
    this.db.prepare('UPDATE attempts SET json=? WHERE id=? AND experiment=?').run(JSON.stringify(t), t.id, id);
  }
  record(exp: Experiment, t: Trial, answer: string) {
    this.transaction(() => {
      this.db.prepare('INSERT INTO attempts VALUES (?,?,?,?)').run(t.id, exp.id, JSON.stringify(t), answer);
      this.put(exp);
      if (t.verdict !== 'review') return;
      const others = this.trials(exp.id).filter(
        (o) => o.id !== t.id && o.task === t.task && o.step === t.step && o.attempt === t.attempt && o.verdict === 'review'
      );
      // A randomized adjacent pairing keeps reviews linear in the number of configurations.
      if (others.length % 2 === 0) return;
      const previous = others.at(-1)!;
      const [a, b] = randomInt(2) ? [t.id, previous.id] : [previous.id, t.id];
      const duel: Duel = { id: randomUUID(), a, b, informed: Boolean(previous.seen) };
      this.db.prepare('INSERT INTO duels VALUES (?,?,?)').run(duel.id, exp.id, JSON.stringify(duel));
    });
  }
  readReview(exp: Experiment, id: string): Review {
    const duel = this.duels(exp.id).find((d) => d.id === id);
    if (!duel) throw Error('NO_REVIEW');
    const list = this.trials(exp.id);
    const pair = [duel.a, duel.b].map((i) => list.find((t) => t.id === i)!);
    return {
      id,
      task: pair[0].task,
      answers: pair.map((t) => this.answer(exp.id, t.id)),
      grades: pair.map((t) => t.grade ?? null),
      names: duel.revealed ? pair.map((t) => exp.configs[t.config].name) : undefined,
      informed: !!duel.informed,
      vote: duel.vote,
    };
  }
  judge(a: Extract<Action, { trial: string } | { duel: string }>) {
    const trials = this.trials(a.id);
    const duels = this.duels(a.id);
    const update = (d: Duel) =>
      this.db.prepare('UPDATE duels SET json=? WHERE experiment=? AND id=?').run(JSON.stringify(d), a.id, d.id);
    this.transaction(() => {
      if ('trial' in a) {
        const t = trials.find((t) => t.id === a.trial);
        if (!t) throw Error('NO_ARTIFACT');
        if (a.op === 'grade') {
          if (!validGrade(a.grade) || t.verdict !== 'review') throw Error('INVALID_GRADE');
          t.grade = a.grade ?? undefined;
        }
        t.seen = true;
        this.updateTrial(a.id, t);
        for (const d of duels)
          if (d.a === t.id || d.b === t.id) {
            if (!d.vote) d.informed = true;
            d.revealed = true;
            update(d);
          }
        return;
      }
      const d = duels.find((d) => d.id === a.duel);
      if (!d) throw Error('NO_REVIEW');
      if (a.op === 'reveal') {
        if (!d.vote) throw Error('VOTE_FIRST');
        d.revealed = true;
      } else {
        if (a.vote !== undefined && !['a', 'b', 'tie', 'neither', 'skip'].includes(a.vote)) throw Error('INVALID_VOTE');
        if (d.revealed) d.informed = true;
        d.vote = a.vote;
        if (a.grades) {
          if (!Array.isArray(a.grades) || a.grades.length !== 2 || !a.grades.every(validGrade)) throw Error('INVALID_GRADE');
          [d.a, d.b].forEach((key, i) => {
            const t = trials.find((t) => t.id === key)!;
            t.grade = a.grades![i] ?? undefined;
            this.updateTrial(a.id, t);
          });
        }
      }
      update(d);
    });
  }
}
