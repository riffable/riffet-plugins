import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { deriveNotificationWebUrl, stripMarkdownSnippet } from './gh-account.js';
import { PrefsStore } from './prefs.js';
import { parseGitHubRepoUrl } from './sources.js';
import { resolveRepoRelativePath } from './web/data.js';

describe('github plugin helpers', () => {
  it('derives exact github.com URLs and numbers from notification API URLs', () => {
    expect(deriveNotificationWebUrl('riffable/riffet', 'https://api.github.com/repos/riffable/riffet/pulls/482', 'PullRequest'))
      .toEqual({ url: 'https://github.com/riffable/riffet/pull/482', number: 482 });
    expect(deriveNotificationWebUrl('riffable/riffet', 'https://api.github.com/repos/riffable/riffet/issues/99', 'Issue'))
      .toEqual({ url: 'https://github.com/riffable/riffet/issues/99', number: 99 });
    expect(deriveNotificationWebUrl('riffable/riffet', 'https://api.github.com/repos/riffable/riffet/releases/1234', 'Release'))
      .toEqual({ url: 'https://github.com/riffable/riffet/releases' });
    expect(deriveNotificationWebUrl('riffable/riffet', undefined, 'CheckSuite'))
      .toEqual({ url: 'https://github.com/riffable/riffet/actions' });
  });

  it('trims markdown snippets at word boundaries without chopping words mid-way', () => {
    const raw = '<!-- hidden -->\n## Release\nWorkbench — Default quick-chat presets, new team member templates, review messages, task briefs, and unattended member reports now follow your saved settings cleanly.';
    const snippet = stripMarkdownSnippet(raw, 90);
    expect(snippet).not.toContain('hidden');
    expect(snippet).not.toContain('##');
    expect(snippet.endsWith('…')).toBe(true);
    expect(snippet.length).toBeLessThanOrEqual(91);
    expect(snippet).toBe('Release Workbench — Default quick-chat presets, new team member templates, review…');
  });

  it('resolves repo-relative README paths cleanly', () => {
    expect(resolveRepoRelativePath('README.md', 'docs/brand/lockup.svg')).toBe('docs/brand/lockup.svg');
    expect(resolveRepoRelativePath('docs/guide/wsl.md', '../assets/hero.png?raw=true')).toBe('docs/assets/hero.png');
    expect(resolveRepoRelativePath('docs/guide/wsl.md', '/README.zh-CN.md#top')).toBe('README.zh-CN.md');
  });

  it('persists and reloads user preferences on disk', () => {
    const dir = mkdtempSync(join(tmpdir(), 'riffet-gh-prefs-'));
    try {
      const store1 = new PrefsStore(dir);
      store1.applyPatch({ noteRepoId: 'Riffable/Riffet', noteText: 'Core workbench' });
      store1.applyPatch({ listsRepoId: 'Riffable/Riffet', listsValue: ['AI Agent', '前端基建'] });
      store1.applyPatch({ mutedRepos: ['foo/bar'], ignoredIds: ['baz/qux'] });

      const store2 = new PrefsStore(dir);
      expect(store2.read()).toEqual({
        notes: { 'riffable/riffet': 'Core workbench' },
        lists: { 'riffable/riffet': ['AI Agent', '前端基建'] },
        mutedRepos: ['foo/bar'],
        ignoredIds: ['baz/qux'],
        channels: [],
      });

      store2.applyPatch({ noteRepoId: 'riffable/riffet', noteText: '   ' });
      expect(store2.read().notes).toEqual({});
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('parses valid GitHub repository URLs and rejects reserved prefixes', () => {
    expect(parseGitHubRepoUrl('https://github.com/riffable/riffet/issues/1')).toEqual({ owner: 'riffable', name: 'riffet' });
    expect(parseGitHubRepoUrl('https://github.com/trending/typescript')).toBeNull();
  });
});
