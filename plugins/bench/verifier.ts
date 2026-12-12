import { spawn } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import type { Catalog } from './types.js';

// The OS sandbox is the isolation boundary. No source, ref, solution or writable host volume
// is mounted. Run the submitted module before linking the trusted test in a fresh realm.
const harness = `
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const {answer,test} = JSON.parse(readFileSync(0, 'utf8'));
const context=vm.createContext({}, {codeGeneration:{strings:false,wasm:false}});
const opts={context};
try {
  const mod=new vm.SourceTextModule(answer, opts);
  await mod.link(()=>{throw Error('imports disabled')});
  await mod.evaluate();
  const tests=new vm.SourceTextModule(test, opts);
  const check=new vm.SyntheticModule(['default'],function(){this.setExport('default',assert)},opts);
  await tests.link(name=>{
    if(name==='node:assert/strict') return check;
    if(name==='./answer.mjs') return mod;
    throw Error('unexpected import');
  });
  await tests.evaluate();
  process.stdout.write('PASS');
} catch {process.stdout.write('FAIL')}
`;
type Sandbox = NonNullable<Catalog['sandbox']>;
const image = 'node:24-alpine';
function run(sandbox: Sandbox, answer: string, test: string, signal: AbortSignal): Promise<boolean> {
  const name = 'riffet-bench-' + randomUUID();
  const node = [
    '--permission',
    '--jitless',
    '--no-warnings',
    '--experimental-vm-modules',
    '--max-old-space-size=96',
    '--input-type=module',
    '-e',
    harness,
  ];
  const args =
    sandbox === 'bwrap'
      ? [
          '--as=1073741824',
          '--cpu=3',
          '--nofile=64',
          '--fsize=0',
          '--',
          'bwrap',
          '--unshare-all',
          '--die-with-parent',
          '--new-session',
          '--clearenv',
          '--ro-bind',
          '/lib',
          '/lib',
          '--ro-bind-try',
          '/lib64',
          '/lib64',
          '--dev',
          '/dev',
          '--proc',
          '/proc',
          '--ro-bind',
          realpathSync(process.execPath),
          '/node',
          '--remount-ro',
          '/',
          '--cap-drop',
          'ALL',
          '/node',
          ...node,
        ]
      : [
          'run',
          '--name',
          name,
          '--rm',
          '--pull=never',
          '--network=none',
          '--read-only',
          '--pids-limit=32',
          '--cpus=1',
          '--memory=192m',
          '--cap-drop=ALL',
          '--security-opt=no-new-privileges',
          '--user=65534:65534',
          '-i',
          image,
          'node',
          ...node,
        ];
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const child = spawn(sandbox === 'bwrap' ? 'prlimit' : 'docker', args, {
      stdio: ['pipe', 'pipe', 'ignore'],
      cwd: '/',
      windowsHide: true,
    });
    let out = '',
      timedOut = false;
    const cancel = () => {
      child.kill('SIGKILL');
      if (sandbox === 'docker') spawn('docker', ['rm', '-f', name], { stdio: 'ignore', timeout: 5000 }).on('error', () => {});
    };
    const timer = setTimeout(
      () => {
        timedOut = true;
        cancel();
      },
      sandbox === 'docker' ? 12000 : 4000
    );
    signal.addEventListener('abort', cancel, { once: true });
    child.on('error', reject);
    child.stdout.on('data', (data) => {
      if (out.length < 32) out += String(data).slice(0, 32);
    });
    child.stdin.on('error', () => {});
    child.once('close', (code) => {
      clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
      if (signal.aborted) reject(signal.reason);
      else if (timedOut) resolve(false);
      else if (code === 0 && (out === 'PASS' || out === 'FAIL')) resolve(out === 'PASS');
      else reject(Error('SANDBOX_FAILED'));
    });
    child.stdin.end(JSON.stringify({ answer, test }));
  });
}
export async function detect(signal: AbortSignal) {
  const options: Sandbox[] = process.platform === 'linux' ? ['bwrap', 'docker'] : ['docker'];
  for (const s of options) {
    const probe = "import {x} from './answer.mjs';import assert from 'node:assert/strict';assert.equal(x,1)";
    try {
      if ((await run(s, 'export const x=1', probe, signal)) && !(await run(s, 'export const x=2', probe, signal))) return s;
    } catch {
      signal.throwIfAborted();
    }
  }
}
export function code(answer: string) {
  return answer.match(/^```(?:javascript|js|mjs)?\s*\n([\s\S]*?)\n```\s*$/im)?.[1] ?? answer;
}
export async function verify(sandbox: Sandbox, answer: string, tests: string[], signal: AbortSignal) {
  const results: boolean[] = [];
  for (const test of tests) results.push(await run(sandbox, code(answer), test, signal));
  return results;
}
