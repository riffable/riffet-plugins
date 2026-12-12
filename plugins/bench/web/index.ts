/// <reference lib="dom" />
import { connect, type BridgeConnection } from '@riffet/plugin-web/bridge-client';
import { type App, type Panel, button, div, el, heading, language, mode, note, select, split, stamp, status, tr } from './ui.js';
import type { Action, Question, Snapshot } from '../types.js';
import { styles } from './styles.js';
import { React } from './controls.js';
import { setup } from './setup.js';
import { library } from './library.js';
import { navigation } from './navigation.js';
import { runs, confirmRunAction } from './runs.js';
import { renderRank } from './rank.js';
import { renderAnswer, renderDuel, renderReview } from './review.js';

const root = document.getElementById('root')!;
const header = div(''),
  notice = div('rb-warn'),
  area = el('main', 'rb-page');
const navigationRoot = React.createRoot(header);
area.id = 'bench-content';
area.role = 'tabpanel';
area.tabIndex = 0;
notice.role = 'alert';
notice.hidden = true;
root.replaceChildren(el('style', '', styles), header, notice, area);

function fail(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  const details: Record<string, string> = {
    BUSY: tr('已有实验在运行', 'An experiment is already running'),
    HISTORY_FULL: tr('已保存 24 个实验，请先删除旧实验', '24 experiments saved. Delete an older experiment first.'),
    MODEL_UNAVAILABLE: tr('模型配置已变化，请重新选择', 'Model configuration changed. Choose again.'),
    NO_SANDBOX: tr('验收环境不可用', 'No verifier available'),
    INPUT_CHANGED: tr('题目材料已变更，请新建实验', 'Case inputs have changed. Create a new experiment.'),
    INVALID_PRICE: tr('单价需为 0 到 1,000,000 之间的数值', 'Rates must be between 0 and 1,000,000'),
  };
  notice.hidden = false;
  notice.textContent = details[message] ?? message;
}
async function main(bridge: BridgeConnection) {
  language(bridge.context.locale);
  const scheme = ({ scheme }: { scheme: string }) => document.documentElement.classList.toggle('dark', scheme === 'dark');
  scheme(bridge.theme);
  bridge.on('theme', scheme);
  const read = <T>(params: Record<string, string>) =>
    bridge.call('plugin.query', { id: 'riffet.bench/read', params }) as Promise<T>;
  const { version, questions } = await read<{ version: string; questions: Question[] }>({ type: 'cases' });
  let data = await read<Snapshot>({ type: 'snapshot' });
  let panel: Panel = data.active?.state === 'running' ? 'runs' : 'rank',
    arg: string | undefined;
  let generation = 0,
    refreshId = 0,
    mutating = false,
    dirty = false,
    refreshing = false;
  let runPage: { id: string; root: ReturnType<typeof React.createRoot> } | undefined;
  let cleanup: (() => void) | undefined;
  function go(next: Panel, id?: string) {
    panel = next;
    arg = id;
    paint();
    window.scrollTo?.(0, 0);
  }
  async function load(id: string, next: Panel) {
    const serial = ++refreshId;
    try {
      const snapshot = await read<Snapshot>({ type: 'snapshot', id });
      if (serial !== refreshId) return;
      data = snapshot;
      go(next);
    } catch (err) {
      fail(err);
    }
  }
  // Only read-through invalidations. A stale snapshot must not change the selected experiment.
  async function refresh() {
    dirty = true;
    if (refreshing || mutating || !bridge.context.visible) return;
    refreshing = true;
    try {
      while (dirty && !mutating && bridge.context.visible) {
        dirty = false;
        const serial = ++refreshId,
          id = data.active?.id;
        const snapshot = await read<Snapshot>({ type: 'snapshot', ...(id ? { id } : {}) });
        if (serial !== refreshId || mutating) continue;
        const old = data.active;
        data = snapshot;
        if (old && !snapshot.active) {
          go('runs');
          continue;
        }
        if (panel === 'runs' || panel === 'review' || panel === 'rank') paint();
      }
    } catch (err) {
      fail(err);
    } finally {
      refreshing = false;
    }
  }
  async function run(action: Action, after: Panel = panel, id?: string) {
    if (mutating) return;
    const startGeneration = generation;
    mutating = true;
    refreshId++;
    const payload = JSON.stringify(action);
    area.inert = true;
    try {
      await bridge.call('commands.execute', { id: 'riffet.bench/change', args: { payload } });
      const expId =
        action.op === 'start'
          ? action.plan.key
          : action.op === 'regrade'
            ? action.key
            : action.op === 'delete'
              ? undefined
              : action.id;
      const snapshot = await read<Snapshot>({ type: 'snapshot', ...(expId ? { id: expId } : {}) });
      if (generation !== startGeneration) {
        dirty = true;
        return;
      }
      data = snapshot;
      if (panel === after && (!id || id === arg)) paint();
      else go(after, action.op === 'start' || action.op === 'regrade' ? undefined : id);
    } catch (err) {
      fail(err);
    } finally {
      area.inert = false;
      mutating = false;
      if (dirty) void refresh();
    }
  }
  function paint() {
    cleanup?.();
    cleanup = undefined;
    const ticket = ++generation,
      id = data.active?.id;
    const app: App = {
      area,
      data,
      questions,
      version,
      zh: bridge.context.locale.startsWith('zh'),
      paint,
      go,
      load,
      run,
      fail,
      query: <T>(type: string, params = {}) => read<T>({ type, ...(id ? { id } : {}), ...params }),
      isCurrent: () => generation === ticket,
    };
    notice.hidden = true;
    const main =
      panel === 'duel'
        ? 'review'
        : panel === 'answer' || panel === 'delete' || panel === 'stop' || panel === 'new' || panel === 'confirm'
          ? 'runs'
          : panel;
    navigationRoot.render(
      navigation(app, panel, main, panel === 'library' && !!arg, (key) => {
        if (panel !== key || arg) go(key);
      })
    );
    // Reconcile updates in place. Redrawing the entire area would close the
    // experiment menu and reset the comparison table's scroll position on every turn.
    if (runPage && (panel !== 'runs' || id !== runPage.id)) {
      runPage.root.unmount();
      runPage = undefined;
    }
    if (panel === 'runs' && data.active) {
      const first = !runPage;
      if (!runPage) {
        area.replaceChildren();
        area.className = 'rb-page rb-results';
        runPage = { id: data.active.id, root: React.createRoot(area) };
      }
      runPage.root.render(runs(app, first ? arg : undefined));
      return;
    }
    area.replaceChildren();
    area.className = 'rb-page';
    if (['rank', 'runs', 'review'].includes(panel)) {
      if (!data.history.length) {
        area.append(
          div(
            'rb-stack rb-empty',
            heading(tr('还没有评测结果', 'No evaluations yet')),
            note(tr('题库', 'Case set') + ' v' + version + ' · ' + questions.length),
            button(tr('浏览题库', 'Explore cases'), () => go('library'))
          )
        );
        return;
      }
      if (!data.active) {
        void load(data.history[0].id, panel);
        return;
      }
      const e = data.active;
      const menu = select(
        tr('实验', 'Experiment'),
        data.history.map((x) => [
          x.id,
          [stamp(x), mode(x), x.regradedFrom ? tr('重评', 'Regrade') : status(x), x.id.slice(0, 5)].join(' · '),
        ]),
        e.id,
        (v) => load(v, panel)
      );
      area.append(
        split(
          menu,
          panel !== 'rank' &&
            note(
              'v' +
                e.version +
                ' · ' +
                e.plan.tasks.length +
                tr(' 组 × ', ' cases × ') +
                e.configs.length +
                tr(' 套 × ', ' configs × ') +
                e.plan.repeat +
                tr(' 次', ' trials')
            )
        )
      );
    }
    const guard = (err: unknown) => {
      if (app.isCurrent()) fail(err);
    };
    switch (panel) {
      case 'rank':
        cleanup = renderRank(app);
        break;

      case 'review':
        renderReview(app);
        break;
      case 'duel':
        void renderDuel(app, arg!).catch(guard);
        break;
      case 'answer':
        void renderAnswer(app, arg!).catch(guard);
        break;
      case 'library':
      case 'confirm':
      case 'new': {
        area.classList.add('rb-narrow');
        const content = React.createRoot(area);
        cleanup = () => content.unmount();
        if (panel === 'library') content.render(library(app, arg));
        else void setup(app, panel === 'confirm', content).catch(guard);
        break;
      }
      case 'delete':
      case 'stop':
        confirmRunAction(app, panel === 'stop');
        break;
    }
  }
  bridge.on('plugin.data', () => {
    void refresh();
  });
  bridge.on('context', (ctx) => {
    language(ctx.locale);
    paint();
    if (ctx.visible) void refresh();
  });
  paint();
  window.addEventListener(
    'pagehide',
    () => {
      cleanup?.();
      runPage?.root.unmount();
      navigationRoot.unmount();
      bridge.close();
    },
    { once: true }
  );
}
void connect({ requiredMethods: ['plugin.query', 'commands.execute'] })
  .then(main)
  .catch(fail);
