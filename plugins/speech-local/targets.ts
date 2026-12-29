import { readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { LinkInfo } from '@riffet/contracts';
import type { ActivationScope, PluginPageSection, PluginPageItem } from '@riffet/plugin-api';
import { Models, SENSEVOICE, validModel, type ModelInfo } from './enhancement.js';
import { peerModel, peerModels, Receiver, type Links } from './peer.js';

interface Selection extends ModelInfo { peer?: string }
interface Settings { selected?: Selection; allowed: string[] }

// Removing a link and pairing the same server again must not restore microphone access.
function pairing(link: LinkInfo) { return link.serverId + '@' + link.createdAt; }

async function readSettings(file: string): Promise<Settings> {
  try {
    const data = JSON.parse(await readFile(file, 'utf8'));
    if (!data || !Array.isArray(data.allowed) || !data.allowed.every((id: unknown) => typeof id === 'string')
      || data.selected && (!validModel(data.selected) || data.selected.peer !== undefined && typeof data.selected.peer !== 'string')) {
      return { allowed: [] };
    }
    return data;
  } catch (error) {
    // A broken optional configuration must never disable the base recognizer or grant access.
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error;
    return { allowed: [] };
  }
}

export async function targets(root: string, links: Links | undefined, scope: ActivationScope) {
  const file = join(root, 'enhancement.json');
  let settings = await readSettings(file);
  const models: Models = new Models(() => receiver.revoke());
  // Installed SenseVoice already runs automatically here. Offer it to other servers only.
  const localChoices = () => models.list().filter(model => model.id !== SENSEVOICE);
  const peers = () => links?.list().filter(link => link.state !== 'removed') ?? [];
  const online = (link: LinkInfo) => link.outbound && link.state === 'online';
  const allowed = (link: LinkInfo) => settings.allowed.includes(pairing(link));
  const receiver = new Receiver(models, peer => peers().some(link =>
    link.serverId === peer && link.state === 'online' && link.inbound && allowed(link)));
  const found = new Map<string, ModelInfo[]>();
  let selection = new AbortController();
  function updateLinks() {
    const live = peers().filter(online).map(pairing);
    for (const key of found.keys()) if (!live.includes(key)) found.delete(key);
    if (settings.selected?.peer && !live.includes(settings.selected.peer)) resetSelection();
    receiver.revoke();
  }
  function resetSelection() {
    selection.abort();
    selection = new AbortController();
  }
  if (links) scope.onDispose(links.onChange(updateLinks));
  let pending = Promise.resolve();
  let selectionRevision = 0;
  scope.onDispose(() => {
    selection.abort();
    receiver.revoke(true);
    models.stop();
    return pending;
  });

  function select() {
    const target = settings.selected;
    if (!target || !target.peer && target.id === SENSEVOICE) return;
    const link = target.peer && peers().find(item => pairing(item) === target.peer && online(item));
    const model = target.peer ? link && links && peerModel(links, link.serverId, target) : models.get(target.id);
    if (!model) return;
    const current = selection.signal;
    return {
      id: model.id, title: model.title,
      warm() { if (!current.aborted) return model.warm?.(); },
      transcribe: (pcm: Int16Array, language: string, signal: AbortSignal) =>
        model.transcribe(pcm, language, AbortSignal.any([signal, current])),
    };
  }

  async function run(action: string, item: string | undefined, zh: boolean) {
    const unavailable = () => Error(zh ? '模型不可用，请重新查找' : 'Model unavailable. Check again.');
    // A slow catalog lookup must never turn sharing back on after a newer choice.
    const revision = action === 'enhance.off' || action === 'enhance.use' ? ++selectionRevision : undefined;
    const [key, modelId] = (item ?? '').split('|');
    const link = peers().find(it => pairing(it) === key);
    if (action === 'enhance.find' || action === 'enhance.use' && key) {
      if (!links || !link || !online(link)) throw unavailable();
      let list;
      try { list = await peerModels(links, link.serverId, scope.signal); }
      catch {
        found.delete(key);
        throw Error(zh ? '请在目标机器更新 Riffet、启用本机语音识别并允许这台机器使用' :
          'Update Riffet, enable Local speech recognition and allow this server on the target.');
      }
      scope.signal.throwIfAborted();
      if (!peers().some(it => pairing(it) === key && online(it))) throw unavailable();
      found.set(key, list);
      if (action === 'enhance.find') return;
    }
    const change = pending.then(async () => {
      scope.signal.throwIfAborted();
      if (revision !== undefined && revision !== selectionRevision) return;
      const next: Settings = { ...settings, allowed: peers().filter(allowed).map(pairing) };
      if (action === 'enhance.off') delete next.selected;
      else if (action === 'enhance.use') {
        const model = (key ? found.get(key) : localChoices())?.find(it => it.id === modelId);
        if (!model) throw unavailable();
        next.selected = { id: model.id, title: model.title, ...(key ? { peer: key } : {}) };
      } else if (action === 'enhance.allow' && link?.inbound) {
        if (!allowed(link)) next.allowed.push(key);
      } else if (action === 'enhance.deny') next.allowed = next.allowed.filter(id => id !== key);
      else throw unavailable();
      await writeFile(file + '.tmp', JSON.stringify(next), { mode: 0o600 });
      scope.signal.throwIfAborted();
      await rename(file + '.tmp', file);
      if (settings.selected !== next.selected) resetSelection();
      settings = next;
      receiver.revoke();
    });
    pending = change.catch(() => {});
    await change;
  }

  function sections(zh: boolean): PluginPageSection[] {
    const t = (cn: string, en: string) => zh ? cn : en;
    const selected = settings.selected;
    const all = peers();
    const target = all.find(link => pairing(link) === selected?.peer);
    const name = (link: LinkInfo) => all.some(other => other.serverId !== link.serverId && other.name === link.name)
      ? link.name + ' (' + link.alias + ')' : link.name;
    const here = t('本机', 'This server');
    const offline = t('不可用，使用本机结果', 'Unavailable · using local results');
    const connected = selected?.peer ? target && online(target) && (found.get(selected.peer)?.some(m => m.id === selected.id) ?? true)
      : selected && models.get(selected.id);
    const items: PluginPageItem[] = [{
      kind: 'row', id: 'selected', label: t('增强识别', 'Enhanced recognition'),
      value: selected?.title ?? t('关闭', 'Off'),
      detail: !selected ? undefined : !connected ? offline : target
        ? t('录音会发送到「' + name(target) + '」', 'Audio goes to ' + name(target)) : here,
      buttons: selected ? [{ action: 'enhance.off', label: t('关闭', 'Turn off') }] : [],
    }];
    function add(model: ModelInfo, link?: LinkInfo) {
      const key = link && pairing(link);
      if (selected?.peer === key && selected?.id === model.id) return;
      items.push({ kind: 'row', id: 'model-' + items.length, label: model.title, value: link ? name(link) : here,
        buttons: [{ action: 'enhance.use', item: (key ?? '') + '|' + model.id, label: t('使用', 'Use'),
          ...(link ? { confirm: t('将录音发送到「' + name(link) + '」？', 'Send recordings to ' + name(link) + '?'),
            confirmDetail: t('取消前发出的音频可能已被处理。', 'Audio sent before cancellation may already have been processed.') } : {}) }] });
    }
    for (const model of localChoices()) add(model);
    const sharing: PluginPageItem[] = [];
    for (const link of all) {
      const key = pairing(link);
      if (link.outbound) {
        const list = found.get(key);
        items.push({ kind: 'row', id: 'peer-' + link.serverId, label: name(link),
          value: !online(link) ? t('离线', 'Offline') : list?.length === 0 ? t('未部署模型', 'No deployed models') : undefined,
          buttons: online(link) ? [{ action: 'enhance.find', item: key, label: t('查找模型', 'Find models') }] : [] });
        for (const model of list ?? []) add(model, link);
      }
      if (link.inbound || allowed(link)) {
        const on = allowed(link);
        sharing.push({ kind: 'row', id: 'share-' + link.serverId, label: name(link),
          value: on && link.inbound ? t('已允许', 'Allowed') : undefined,
          buttons: [on ? { action: 'enhance.deny', item: key, label: t('撤销', 'Revoke') } :
            { action: 'enhance.allow', item: key, label: t('允许', 'Allow'),
              confirm: t('允许「' + name(link) + '」使用本机增强模型？', 'Allow ' + name(link) + ' to use local enhancement models?') }] });
      }
    }
    return [{ id: 'enhance', items, footer: items.length === 1 && !selected
      ? t('在本机安装识别扩展，或在「多机互联」中添加机器。', 'Install an enhancement here or link another server.') : undefined },
      ...(sharing.length ? [{ id: 'share', title: t('共享增强模型', 'Share enhancement models'), items: sharing }] : [])];
  }

  return { models, receiver, select, sections, run };
}

export type Targets = Awaited<ReturnType<typeof targets>>;
