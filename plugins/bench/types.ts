import type { ModelInfo } from '@riffet/contracts';
export type ChartRow = {
  id: string;
  name: string;
  family: string;
  effort: string;
  total: number;
  passed: number;
  stable: number | null;
  cost: number | null;
  seconds: number | null;
  tokens: number | null;
};

export type BenchCase = {
  id: string;
  source: string;
  kind: string;
  title: string;
  titleEn: string;
  brief: string;
  codeRange?: [number, number];
  steps: { prompt: string; rubric: string[]; tests?: string }[];
};

// Mark the code for display without inserting Markdown fences into the model's input.
export function withCode(before: string, code: string, after?: string): Pick<BenchCase, 'brief' | 'codeRange'> {
  const start = before.length + 1;
  return { brief: [before, code, after].filter(Boolean).join('\n'), codeRange: [start, start + code.length] };
}

export type Target = {
  id: string;
  label: string;
  model: string;
  backendId: string;
  providerId?: string;
  providerName?: string;
  efforts?: string[];
};
export type Catalog = {
  models: Target[];
  agents: { id: string; label: string; defaultModel?: string; models?: ModelInfo[]; consultPermission: string }[];
  projects: { id: string; name: string }[];
  sandbox?: 'bwrap' | 'docker';
};
export type Entry = { id: string; effort?: string; model?: string; prices?: number[] };
export type Plan = {
  key: string;
  tasks: string[];
  entries: Entry[];
  repeat: number;
  timeout: number;
  mode: 'standard' | 'agent';
  project?: string;
  control?: 'own' | 'reference' | 'handoff';
  spendThreshold?: number;
};
export type Candidate = Entry & { name: string; backend: string; requested: string; permission?: string };
export type Status = 'running' | 'stopping' | 'stopped' | 'interrupted' | 'finished';
export type Experiment = {
  id: string;
  version: string;
  started: number;
  state: Status;
  plan: Plan;
  configs: Candidate[];
  sandbox?: Catalog['sandbox'];
  projectName?: string;
  total: number;
  done: number;
  regradedFrom?: string;
  inputs?: string;
  verifier?: string;
  stopReason?: 'limit' | 'unmetered' | 'unconfirmed';
  current?: { task: string; config: number; attempt: number; step: number; checking: boolean };
};
export type Usage = { input?: number; output?: number; cacheRead?: number; cacheWrite?: number };
export type Grade = 'accept' | 'edit' | 'redo' | 'reject';
export type Verdict = 'pass' | 'fail' | 'review' | 'cancel' | 'error' | 'timeout';
export type Trial = {
  id: string;
  task: string;
  config: number;
  attempt: number;
  step: number;
  ms: number;
  verdict: Verdict;
  usage?: Usage;
  model?: string;
  cost?: number;
  checks?: boolean[];
  sessionId?: string;
  runId?: string;
  grade?: Grade;
  seen?: boolean;
  reason?: string;
};
export type Vote = 'a' | 'b' | 'tie' | 'neither' | 'skip';
export type Duel = { id: string; a: string; b: string; vote?: Vote; revealed?: boolean; informed?: boolean };
export type Snapshot = { history: Experiment[]; active?: Experiment; trials: Trial[]; duels: Duel[] };
export type Question = Omit<BenchCase, 'steps'> & { steps: { prompt: string; rubric: string[] }[]; auto: boolean };
export type Review = {
  id: string;
  task: string;
  answers: string[];
  grades: (Grade | null)[];
  names?: string[];
  vote?: Vote;
  informed: boolean;
};
export type Action =
  | { op: 'start'; plan: Plan }
  | { op: 'regrade'; id: string; key: string }
  | { op: 'stop' | 'delete'; id: string }
  | { op: 'reveal' | 'vote'; id: string; duel: string; vote?: Vote; grades?: (Grade | null)[] }
  | { op: 'inspect'; id: string; trial: string }
  | { op: 'grade'; id: string; trial: string; grade: Grade | null };
