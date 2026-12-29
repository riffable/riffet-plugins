import { readdir, rm, stat } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import type { Plugin, PluginPageButton, PluginPageItem } from '@riffet/plugin-api';
import type { EnhancementService } from '../speech-local/enhancement.js';
import { deploy, installed, modelBytes, type Task } from './deploy.js';
import { Engine, external, title, type Device } from './engine.js';
import manifest from './riffet-plugin.json';

const en = {
  missing: 'Update Local speech recognition to 1.1.0 or later', unsupported: 'Unsupported platform',
  uv: 'Install uv on this machine', deploy: 'Deploy', remove: 'Delete', cancel: 'Cancel',
  runtime: 'Installing Python and PyTorch', download: 'Downloading model', check: 'Testing the model',
  failures: {
    runtime: 'Python or PyTorch installation failed. Check uv and available disk space.',
    download: 'Model download or verification failed. Check access to Hugging Face.',
    check: 'Inference failed. Check available memory and the device driver.',
  },
  confirm: 'Delete Qwen3-ASR and its Python environment?', missingFiles: 'Incomplete installation',
  external: 'Existing service', offline: 'Service socket unavailable', refresh: 'Reconnect',
  hint: 'Python, PyTorch and the model will be downloaded to this machine.',
};
const zh: typeof en = {
  missing: '请将本机语音识别升级到 1.1.0 或更高版本', unsupported: '不支持当前平台',
  uv: '请在这台机器上安装 uv', deploy: '部署', remove: '删除', cancel: '取消',
  runtime: '正在安装 Python 和 PyTorch', download: '正在下载模型', check: '正在验证模型',
  failures: {
    runtime: 'Python 或 PyTorch 安装失败，请检查 uv 和可用磁盘空间。',
    download: '模型下载或校验失败，请检查能否访问 Hugging Face。',
    check: '推理失败，请检查可用内存和设备驱动。',
  },
  confirm: '删除 Qwen3-ASR 和它的 Python 环境？', missingFiles: '安装文件不完整',
  external: '已有服务', offline: '服务套接字不可用', refresh: '重新连接',
  hint: 'Python、PyTorch 和模型会下载到这台机器。',
};

export default {
  manifest: manifest as Plugin['manifest'],
  async activate(host, scope) {
    const service = host.services?.get<EnhancementService>('riffet.speech-local', 'enhancement', '^1.0.0');
    const dir = await host.stateDir();
    const root = join(dir, 'runtime');
    const socket = process.env.RIFFET_QWEN_SOCKET;
    const supported = ['darwin-arm64', 'linux-arm64', 'linux-x64', 'win32-x64'].includes(process.platform + '-' + process.arch);
    const cuda = supported && process.arch === 'x64' && !!host.resolveCli('nvidia-smi');
    let engine: Engine | undefined;
    let unregister: (() => void) | undefined;
    let task: Task | undefined;
    let failure: Task['stage'] | undefined;
    let pending: Promise<void> | undefined;
    let damaged = false;

    function attach(device: Device) {
      if (scope.signal.aborted || !service) return;
      engine = new Engine(root, device);
      unregister = service.register(engine);
    }
    async function connect() {
      if (socket && service && isAbsolute(socket) && (await stat(socket).catch(() => undefined))?.isSocket()
          && !scope.signal.aborted && !unregister) unregister = service.register(external(socket, scope.signal));
    }
    function stop() {
      unregister?.();
      unregister = undefined;
      engine?.stop();
      engine = undefined;
    }
    scope.onDispose(async () => {
      task?.controller.abort();
      stop();
      await pending;
    });
    for (const file of await readdir(dir)) {
      if (file.startsWith('.install-')) await rm(join(dir, file), { recursive: true, force: true });
    }
    if (socket) await connect();
    else {
      const device = await installed(root);
      if (device) attach(device);
      else damaged = !!await stat(root).catch(() => undefined);
    }

    return {
      async status() {
        return { state: unregister ? 'ready' : 'attention' };
      },
      page: {
        read({ locale }) {
          const w = locale.toLowerCase().startsWith('zh') ? zh : en;
          const buttons: PluginPageButton[] = [];
          let info: string;
          if (!service) info = w.missing;
          else if (socket) {
            info = unregister ? w.external : w.offline;
            if (!unregister) buttons.push({ action: 'reconnect', label: w.refresh });
          } else if (engine || damaged) {
            info = engine ? engine.device.toUpperCase() : w.missingFiles;
            buttons.push({ action: 'delete', label: w.remove, destructive: true, confirm: w.confirm });
          } else if (task) {
            info = w[task.stage];
            buttons.push({ action: 'cancel', label: w.cancel });
          } else if (!supported) info = w.unsupported;
          else if (!host.resolveCli('uv')) info = w.uv;
          else {
            info = failure ? w.failures[failure] : '4.1 GB';
            const action = (device: Device) => ({ action: device, label: w.deploy + ' · ' + device.toUpperCase(), confirm: w.hint });
            if (cuda) buttons.push(action('cuda'));
            buttons.push(action('cpu'));
          }
          const item: PluginPageItem = task?.stage === 'download'
            ? { kind: 'meter', id: 'model', label: title, buttons, sense: 'progress', percent: Math.min(99, task.received / modelBytes * 100) }
            : { kind: 'row', id: 'model', label: title, buttons, detail: info };
          return { sections: [{ id: 'model', items: [item] }], refreshMs: task ? 1000 : undefined };
        },
        async run(_context, action) {
          if (!service || scope.signal.aborted) return;
          if (socket) {
            if (action === 'reconnect') await connect();
            return;
          }
          if (action === 'cancel') { task?.controller.abort(); return; }
          if (pending) return;
          if (action === 'delete' && (engine || damaged)) {
            stop();
            damaged = true;
            pending = rm(root, { recursive: true, force: true }).then(() => { damaged = false; }).finally(() => { pending = undefined; });
            await pending;
          } else if (!engine && !damaged && supported && (action === 'cpu' || (action === 'cuda' && cuda))) {
            const uv = host.resolveCli('uv');
            if (!uv) return;
            failure = undefined;
            const next: Task = { stage: 'runtime', controller: new AbortController(), received: 0 };
            task = next;
            pending = deploy(dir, uv, action, next).then(() => attach(action)).catch(() => {
              if (!next.controller.signal.aborted) failure = next.stage;
            }).finally(() => { pending = undefined; task = undefined; });
          }
        },
      },
    };
  },
} satisfies Plugin;
