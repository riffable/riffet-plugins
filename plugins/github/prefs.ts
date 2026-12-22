import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

export interface SavedChannel {
  id: string;
  name: string;
  langs: string[];
  query: string;
}

export interface GitHubUserPrefs {
  notes: Record<string, string>;
  lists: Record<string, string[]>;
  mutedRepos: string[];
  ignoredIds: string[];
  channels: SavedChannel[];
}

export const DEFAULT_PREFS: GitHubUserPrefs = {
  notes: {},
  lists: {},
  mutedRepos: [],
  ignoredIds: [],
  channels: [],
};

function sanitizeStringRecord(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === 'string' && v.trim()) out[k.toLowerCase()] = v.slice(0, 4000);
  }
  return out;
}

function sanitizeStringArrayRecord(raw: unknown): Record<string, string[]> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, string[]> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (Array.isArray(v)) {
      const cleaned = [...new Set(v.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).map((x) => x.trim().slice(0, 40)))];
      if (cleaned.length) out[k.toLowerCase()] = cleaned;
    }
  }
  return out;
}

function sanitizeStringList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return [...new Set(raw.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).map((x) => x.trim()))].slice(0, 500);
}

function sanitizeChannels(raw: unknown): SavedChannel[] {
  if (!Array.isArray(raw)) return [];
  const out: SavedChannel[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const ch = item as Record<string, unknown>;
    if (typeof ch.id !== 'string' || typeof ch.name !== 'string') continue;
    const langs = Array.isArray(ch.langs) ? ch.langs.filter((l): l is string => typeof l === 'string' && l.trim().length > 0) : [];
    const query = typeof ch.query === 'string' ? ch.query.slice(0, 120) : '';
    out.push({ id: ch.id.slice(0, 64), name: ch.name.trim().slice(0, 40), langs, query });
  }
  return out.slice(0, 30);
}

export class PrefsStore {
  private readonly filePath: string;
  private prefs: GitHubUserPrefs = { ...DEFAULT_PREFS };

  constructor(stateDir: string) {
    this.filePath = join(stateDir, 'prefs.json');
    this.load();
  }

  private load(): void {
    if (!existsSync(this.filePath)) return;
    try {
      const parsed = JSON.parse(readFileSync(this.filePath, 'utf8')) as Partial<GitHubUserPrefs>;
      this.prefs = {
        notes: sanitizeStringRecord(parsed.notes),
        lists: sanitizeStringArrayRecord(parsed.lists),
        mutedRepos: sanitizeStringList(parsed.mutedRepos),
        ignoredIds: sanitizeStringList(parsed.ignoredIds),
        channels: sanitizeChannels(parsed.channels),
      };
    } catch {
      this.prefs = { ...DEFAULT_PREFS };
    }
  }

  private save(): void {
    mkdirSync(dirname(this.filePath), { recursive: true, mode: 0o700 });
    const tmp = `${this.filePath}.tmp`;
    writeFileSync(tmp, JSON.stringify(this.prefs, null, 2), { mode: 0o600 });
    renameSync(tmp, this.filePath);
  }

  read(): GitHubUserPrefs {
    return {
      notes: { ...this.prefs.notes },
      lists: Object.fromEntries(Object.entries(this.prefs.lists).map(([k, v]) => [k, [...v]])),
      mutedRepos: [...this.prefs.mutedRepos],
      ignoredIds: [...this.prefs.ignoredIds],
      channels: this.prefs.channels.map((c) => ({ ...c, langs: [...c.langs] })),
    };
  }

  applyPatch(rawPatch: unknown): GitHubUserPrefs {
    const patch = typeof rawPatch === 'string' ? JSON.parse(rawPatch) as Record<string, unknown> : rawPatch as Record<string, unknown>;
    if (!patch || typeof patch !== 'object') return this.read();

    if ('notes' in patch) this.prefs.notes = sanitizeStringRecord(patch.notes);
    if ('lists' in patch) this.prefs.lists = sanitizeStringArrayRecord(patch.lists);
    if ('mutedRepos' in patch) this.prefs.mutedRepos = sanitizeStringList(patch.mutedRepos);
    if ('ignoredIds' in patch) this.prefs.ignoredIds = sanitizeStringList(patch.ignoredIds);
    if ('channels' in patch) this.prefs.channels = sanitizeChannels(patch.channels);

    if (typeof patch.noteRepoId === 'string') {
      const key = patch.noteRepoId.toLowerCase();
      const val = typeof patch.noteText === 'string' ? patch.noteText.slice(0, 4000) : '';
      if (val.trim()) this.prefs.notes[key] = val;
      else delete this.prefs.notes[key];
    }
    if (typeof patch.listsRepoId === 'string' && Array.isArray(patch.listsValue)) {
      const key = patch.listsRepoId.toLowerCase();
      const cleaned = [...new Set(patch.listsValue.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).map((x) => x.trim().slice(0, 40)))];
      if (cleaned.length) this.prefs.lists[key] = cleaned;
      else delete this.prefs.lists[key];
    }

    this.save();
    return this.read();
  }
}
