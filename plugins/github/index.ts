import type { Plugin } from '@riffet/plugin-api';
import manifest from './riffet-plugin.json';
import { GitHubAccountService } from './gh-account.js';
import { PrefsStore } from './prefs.js';
import { DiscoverAggregator, type FeedWindow } from './sources.js';

function parseWindow(raw: unknown): FeedWindow {
  if (raw === 'day' || raw === 'week' || raw === 'month') return raw;
  return 'week';
}

const plugin: Plugin = {
  manifest: manifest as Plugin['manifest'],
  async activate(host) {
    const stateDir = await host.stateDir();
    const aggregator = new DiscoverAggregator(stateDir);
    const account = new GitHubAccountService(stateDir);
    const prefs = new PrefsStore(stateDir);

    return {
      page: {
        read({ locale }) {
          const zh = locale?.startsWith('zh');
          const feedInfo = aggregator.summary();
          const accInfo = account.summary();
          return {
            sections: [
              {
                id: 'account',
                items: [
                  {
                    id: 'login',
                    kind: 'row',
                    label: zh ? '已登录账号' : 'Signed-in account',
                    value: accInfo.login ? `@${accInfo.login} · ${accInfo.starsCount ?? 0} stars · ${accInfo.reposCount ?? 0} repos` : (zh ? '尚未同步' : 'Not synced yet'),
                  },
                ],
              },
              {
                id: 'feed',
                items: [
                  {
                    id: 'sources',
                    kind: 'row',
                    label: zh ? '发现聚合源' : 'Discovery sources',
                    value: 'GitHub Trending · Search · HN · Lobsters',
                  },
                  {
                    id: 'cache',
                    kind: 'row',
                    label: zh ? '发现缓存窗口' : 'Cached windows',
                    value: feedInfo.lastFetchedAt ? `${feedInfo.cachedWindows} · ${feedInfo.lastFetchedAt.slice(0, 16).replace('T', ' ')}` : String(feedInfo.cachedWindows),
                  },
                ],
              },
            ],
          };
        },
      },
      queries: {
        'riffet.github/discover': {
          async run({ params, signal }) {
            const window = parseWindow(params.window);
            const force = params.force === '1' || params.force === true;
            return aggregator.getFeed(window, force, signal);
          },
        },
        'riffet.github/account': {
          async run({ params, signal }) {
            const force = params.force === '1' || params.force === true;
            return account.getOverview(force, signal);
          },
        },
        'riffet.github/repo-detail': {
          async run({ params, signal }) {
            const repoId = typeof params.repoId === 'string' ? params.repoId : '';
            const force = params.force === '1' || params.force === true;
            if (!repoId) throw host.error('INVALID_INPUT', 'repoId is required', 400);
            return account.getRepoDetail(repoId, force, signal);
          },
        },
        'riffet.github/repo-file': {
          async run({ params, signal }) {
            const repoId = typeof params.repoId === 'string' ? params.repoId : '';
            const path = typeof params.path === 'string' ? params.path : '';
            const ref = typeof params.ref === 'string' ? params.ref : undefined;
            if (!repoId) throw host.error('INVALID_INPUT', 'repoId is required', 400);
            return account.getRepoFile(repoId, path, ref, signal);
          },
        },
        'riffet.github/owner': {
          async run({ params, signal }) {
            const owner = typeof params.owner === 'string' ? params.owner : '';
            if (!owner) throw host.error('INVALID_INPUT', 'owner is required', 400);
            return account.getOwnerDetail(owner, signal);
          },
        },
        'riffet.github/proxy-image': {
          async run({ params, signal }) {
            const url = typeof params.url === 'string' ? params.url : undefined;
            const repoId = typeof params.repoId === 'string' ? params.repoId : undefined;
            const path = typeof params.path === 'string' ? params.path : undefined;
            const ref = typeof params.ref === 'string' ? params.ref : undefined;
            return account.proxyImage({ url, repoId, path, ref }, signal);
          },
        },
        'riffet.github/prefs': {
          async run() {
            return prefs.read();
          },
        },
      },
      commands: {
        'riffet.github/star': {
          async run({ args, signal }) {
            const repoId = typeof args.repoId === 'string' ? args.repoId : '';
            const starred = args.starred === true || args.starred === 'true';
            if (!repoId) throw host.error('INVALID_INPUT', 'repoId is required', 400);
            await account.setStar(repoId, starred, signal);
            return {
              kind: 'done',
              message: {
                'zh-Hans': starred ? `已收藏 ${repoId}` : `已取消收藏 ${repoId}`,
                en: starred ? `Starred ${repoId}` : `Unstarred ${repoId}`,
              },
            };
          },
        },
        'riffet.github/read-notification': {
          async run({ args, signal }) {
            const all = args.all === true || args.all === 'true';
            const threadId = typeof args.threadId === 'string' ? args.threadId : undefined;
            await account.markNotificationRead({ all, threadId }, signal);
            return {
              kind: 'done',
              message: {
                'zh-Hans': all ? '全部通知已标为已读' : '已标为已读',
                en: all ? 'All notifications marked read' : 'Marked as read',
              },
            };
          },
        },
        'riffet.github/save-prefs': {
          async run({ args }) {
            const next = prefs.applyPatch(args.patch);
            return {
              kind: 'done',
              data: next,
              message: {
                'zh-Hans': '已保存',
                en: 'Saved',
              },
            };
          },
        },
      },
    };
  },
};

export default plugin;
