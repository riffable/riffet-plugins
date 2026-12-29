import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { DICTATION_BUDGET } from '@riffet/contracts';
import { download } from '../speech-local/install.js';
import { python, type Device } from './engine.js';
import { worker } from './worker.js';

const model = 'https://huggingface.co/Qwen/Qwen3-ASR-1.7B-hf/resolve/bcd2b5b7f32b480ab5790554cfa8347f246a14f3/';
const files = {
  'chat_template.jinja': 'f50e6b694fbf4a683206e37869990d68333fe95d285730f084c838a34b0d98c2',
  'config.json': '117ac8e63e2af7cae3665e5a632d6eb03f5f384915519ceb6403c15ec6533f63',
  'generation_config.json': '9939fc9388b79bd70757f938b87381e817173d6a6158f5af6506c0b73e775c3c',
  'processor_config.json': 'bc0b230081b44e629dd5b9045b78495615c1831b4b9f4cffe97bd37e82a6156a',
  'tokenizer_config.json': '945e980986de2ca7768f3326bfdbb4fbea3406f972b8ae0be233089f2b253c11',
  'tokenizer.json': 'fe1fad59be22a41ee293363fcf95fdedbc7c93f3b49270b1d2e18bd1399a7a05',
  'model.safetensors': '2db53c7d81bd9b8cbc6a074e89be2c968a0d373fb4ee68bb1b1e14f7042dfee1',
};
export const modelBytes = 4076193080 + 11429653 + 1434 + 2399 + 165 + 487 + 998;
export interface Task {
  stage: 'runtime' | 'download' | 'check';
  controller: AbortController;
  received: number;
}

export async function installed(root: string): Promise<Device | undefined> {
  const device = await readFile(join(root, 'device'), 'utf8').catch(() => undefined);
  if (device !== 'cpu' && device !== 'cuda') return;
  if (!await stat(python(root)).catch(() => undefined)) return;
  if ((await stat(join(root, 'model/model.safetensors')).catch(() => undefined))?.size === 4076193080) return device;
}

function run(cwd: string, executable: string, args: string[], signal: AbortSignal, probe = false): Promise<void> {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, {
      cwd, windowsHide: true, stdio: ['pipe', 'ignore', 'ignore'],
      env: probe ? { ...process.env, HF_HUB_OFFLINE: '1', HF_HUB_DISABLE_TELEMETRY: '1' } : process.env,
    });
    const cancel = () => child.kill();
    signal.addEventListener('abort', cancel, { once: true });
    child.once('error', reject);
    child.once('close', code => {
      signal.removeEventListener('abort', cancel);
      if (code === 0 && !signal.aborted) resolve();
      else reject(Error('Deployment failed'));
    });
    child.stdin.on('error', cancel);
    child.stdin.end(probe ? Buffer.alloc(5) : undefined);
  });
}

// Only publish a deployment that has run a decode step. No partial Python install is reusable.
export async function deploy(dir: string, uv: string, device: Device, task: Task) {
  const signal = task.controller.signal;
  const temp = await mkdtemp(join(dir, '.install-'));
  try {
    const venv = join(temp, 'venv');
    await run(temp, uv, ['venv', '--no-config', '--no-project', '--relocatable', '--python', '3.11', venv], signal);
    const backend = process.arch === 'x64' ? ['--torch-backend', device === 'cuda' ? 'cu126' : 'cpu'] : [];
    await run(temp, uv, [
      'pip', 'install', '--no-config', '--no-cache', '--python', python(temp), '--only-binary', ':all:', ...backend,
      'torch==2.8.0', 'transformers==5.17.0', 'numpy==2.2.6', 'opencc-python-reimplemented==0.1.7',
    ], signal);
    task.stage = 'download';
    for (const [file, expected] of Object.entries(files)) {
      await download(model + file, join(temp, 'model', file), { algorithm: 'sha256', encoding: 'hex', expected }, task);
    }
    task.stage = 'check';
    await run(temp, python(temp), ['-I', '-B', '-c', worker, device],
      AbortSignal.any([signal, AbortSignal.timeout(DICTATION_BUDGET.finishTimeoutMs)]), true);
    await writeFile(join(temp, 'device'), device);
    signal.throwIfAborted();
    await rename(temp, join(dir, 'runtime'));
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}
