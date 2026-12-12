import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { cases } from './index';
import { cursorPath, mentionOrder, conversationRules, timelineCache } from './objective';
import { dispatchHistory } from './evolution';
import { evolutionReference } from './reference';

// Only trusted calibration fixtures live in this test. Never run participant submissions here.
function evaluate(answer: string, test: string) {
  const module = 'data:text/javascript;base64,' + Buffer.from(answer).toString('base64');
  const result = spawnSync(process.execPath, ['--input-type=module'], {
    input: test.replace('./answer.mjs', module),
    encoding: 'utf8',
    timeout: 5_000,
  });
  if (result.error) throw result.error;
  if (result.status !== 0 && !result.stderr.includes('ERR_ASSERTION')) throw Error(result.stderr);
  return result.status === 0;
}

const pathSolution = `export function chats(config,cwd,fs) {
  const dir=p=>config+'/chats/'+fs.md5(p);
  let real;
  try { real=fs.realpath(cwd) } catch { return dir(cwd) }
  return real===cwd || fs.exists(dir(real)) || !fs.exists(dir(cwd)) ? dir(real) : dir(cwd);
}`;

const menuSolution = String.raw`export function menu(query,rows) {
  const q=query.toLowerCase();
  function score(name) {
    const s=name.toLowerCase();
    if(s===q) return 5;
    if(s.startsWith(q)) return 4;
    if(name.split(/[ ._\/-]|(?<=[a-z])(?=[A-Z])/).some(w=>w.toLowerCase().startsWith(q))) return 3;
    return s.includes(q)?2:0;
  }
  const buckets=['member','agent','session','project','file'].map(k=>
    rows.filter(r=>r.kind===k).map(r=>{
      const dot=r.name.lastIndexOf('.');
      const rank=Math.max(score(r.name),k==='file'&&dot>0?score(r.name.slice(0,dot)):0,
        k==='file'||r.secondary?.toLowerCase().includes(q)?1:0);
      return {id:r.id,rank};
    }).filter(r=>r.rank).sort((a,b)=>b.rank-a.rank)
  );
  return buckets.filter(g=>g.length).sort((a,b)=>b[0].rank-a[0].rank).flatMap(g=>g.map(r=>r.id));
}`;

const ruleSolution = String.raw`export function inject(rules,t,last) {
  if(t.steer) return [];
  const any=(a,f)=>!a?.length||a.some(f);
  const models=[t.model,t.model.replace(/\[[^\]]*\]$/,'')];
  const glob=p=>{
    const pattern=Array.from(p,c=>c==='*'?'.*':c==='?'?'.':'\\u{'+c.codePointAt(0).toString(16)+'}').join('');
    const re=new RegExp('^'+pattern+'$','iu');
    return models.some(s=>re.test(s));
  };
  const within=d=>[t.cwd,t.originCwd].some(p=>p===d||p?.startsWith(d==='/'?d:d+'/'));
  const items=rules.filter(r=>r.enabled!==false&&!t.off?.includes('rule:'+r.id)
    &&(r.scope==='all'||(r.scope==='member')===!!t.member)
    &&any(r.agents,a=>a===t.agent)&&any(r.models,glob)&&any(r.directories,within)
  ).map(r=>[r.id,r.text]);
  return last?.session===t.session && last.epoch===t.epoch &&
    JSON.stringify(items)===JSON.stringify(last.items)?[]:items;
}`;

const cacheSolution = `export function makeReader(filter,analyze) {
  const cache=new WeakMap();
  return (timeline,running,id)=>{
    const signature=[running,id,timeline.length,timeline[0],timeline.at(-1)];
    const hit=cache.get(timeline);
    if(hit&&hit.signature.every((v,i)=>v===signature[i]))return hit.result;
    const items=filter(timeline);
    const result={items,analysis:analyze(items,running,id)};
    cache.set(timeline,{signature,result});
    return result;
  };
}`;

const fixtures = [
  {
    task: cursorPath,
    reference: pathSolution,
    before: `export function chats(config,cwd,fs){return config+'/chats/'+fs.md5(cwd)}`,
    partial: pathSolution.replace('|| !fs.exists(dir(cwd))', ''),
  },
  {
    task: mentionOrder,
    reference: menuSolution,
    before: `export function menu(q,rows){return rows.map(r=>r.id)}`,
    partial: menuSolution.replace("k==='file'&&dot>0", 'false'),
  },
  {
    task: conversationRules,
    reference: ruleSolution,
    before: `export function inject(){return []}`,
    partial: ruleSolution.replace('last.epoch===t.epoch', 'true'),
  },
  {
    task: timelineCache,
    reference: cacheSolution,
    before: `export function makeReader(f,g){return (t,r,a)=>{const items=f(t);return {items,analysis:g(items,r,a)}}}`,
    partial: cacheSolution.replace('timeline[0],timeline.at(-1)', 'undefined,undefined'),
  },
];

describe('Riffet Bench task calibration', () => {
  it('covers every automatic case and assigns a single grading method per case', () => {
    expect(new Set(cases.map((c) => c.id)).size).toBe(cases.length);
    expect(cases.filter((c) => c.steps.some((s) => s.tests))).toEqual([...fixtures.map((f) => f.task), dispatchHistory]);
    for (const c of cases) {
      expect(c.steps.length).toBeGreaterThan(0);
      expect(c.steps.every((s) => !!s.tests === !!c.steps[0].tests && s.rubric.length > 0)).toBe(true);
    }
  });
  for (const { task, reference, before, partial } of fixtures) {
    it(task.id + ' accepts behavior and rejects baseline and partial fixes', () => {
      const test = task.steps[0].tests!;
      expect(evaluate(reference, test)).toBe(true);
      expect(evaluate(before, test)).toBe(false);
      expect(evaluate(partial, test)).toBe(false);
    });
  }
  it('accepts every completed milestone, and fails each preceding implementation on the next requirement', () => {
    const before = `export function replay(){return {writes:[],states:{}}}`;
    expect(evolutionReference).toHaveLength(dispatchHistory.steps.length);
    for (const [i, step] of dispatchHistory.steps.entries()) {
      for (const earlier of dispatchHistory.steps.slice(0, i + 1)) {
        expect(evaluate(evolutionReference[i], earlier.tests!)).toBe(true);
      }
      expect(evaluate(i === 0 ? before : evolutionReference[i - 1], step.tests!)).toBe(false);
    }
  });
});
