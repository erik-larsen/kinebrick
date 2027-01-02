// How the dispatcher (dispatch.ts) reaches a test runner: over SSH, or in a second folder on this
// machine that stands in for one. Both start the runner's script (runner.ts) with one of its
// requests, and nothing else, so that the runner's key can be limited to that script.

import { type ChildProcess, execFile, spawn } from 'node:child_process';
import { existsSync, lstatSync, readFileSync, symlinkSync } from 'node:fs';
import { homedir, hostname } from 'node:os';
import { join } from 'node:path';
import { poolDir } from '../check-pool.ts';
import { STAGES } from './runner.ts';

// A runner, as the list names it. The list is a file outside the repository, as it names hosts and accounts.
export interface Runner {
  name: string;
  transport: 'ssh' | 'local';
  host?: string;
  account?: string;
  key?: string; // the file of the SSH key; ~/ is the home folder
  folder: string; // holds runner.ts and the clone, kinebrick/
  node?: string; // Node on the runner; without it, this machine's (local) or "node" (ssh)
  processes?: number; // how many it runs at once: its knee, found by measure (`dispatch.ts knee`); its threads minus 2 without it
  measured?: string; // with processes: when it was measured, and what each number of processes took
  memoryMb?: number; // ssh: how much memory its function checks may take together
  speed?: number; // how fast one process is, this machine being 1
  chip: string; // process.arch there. Where it isn't this machine's, the last digits differ (see dispatch.ts)
  uses: string[]; // what it may be used for: functions, tests, viewer
  pages?: number; // viewer: how many pages it plays at once
  pageSpeed?: number; // viewer: how fast one page is, against the other runners' (default: `speed`)
  stages?: Record<string, { pages?: number; pageSpeed?: number }>; // viewer: the same two for one of its runs, such as play
  angle?: string; // viewer: what its browser draws with (Chromium's --use-angle); a Mac needs none
}

export interface RunnerList {
  here?: { processes?: number; testsMb?: number }; // this machine's own share
  runners: Runner[];
}

// How many pages a runner plays at once in one of the viewer's runs, and how fast one of them is, as its entry says.
export function pagesIn(r: Runner, stage: string): { pages?: number; speed?: number } {
  return { pages: r.stages?.[stage]?.pages ?? r.pages, speed: r.stages?.[stage]?.pageSpeed ?? r.pageSpeed ?? r.speed };
}

export const LIST = join(homedir(), '.config', 'kinebrick', 'runners.json');

export function readList(file = LIST): RunnerList {
  if (!existsSync(file)) throw new Error(`there is no list of runners at ${file} (see docs/test-runners.md)`);
  const list: RunnerList = JSON.parse(readFileSync(file, 'utf-8'));
  for (const r of list.runners) {
    const wrong =
      !/^[\w.-]+$/.test(r.name ?? '') || r.name === 'here' ? 'name'
      : r.transport !== 'ssh' && r.transport !== 'local' ? 'transport'
      // These become words of a command that the runner's shell reads.
      : !/^[\w./:-]+$/.test(r.folder ?? '') ? 'folder'
      : r.node !== undefined && !/^[\w./:-]+$/.test(r.node) ? 'node'
      : r.transport === 'ssh' && !/^[\w.-]+$/.test(r.host ?? '') ? 'host'
      : r.transport === 'ssh' && !/^[\w.-]+$/.test(r.account ?? '') ? 'account'
      : r.transport === 'ssh' && !r.key ? 'key'
      : r.processes !== undefined && !(Number.isInteger(r.processes) && r.processes > 0) ? 'processes'
      : r.processes !== undefined && !r.measured ? 'measured'
      : r.transport === 'ssh' && !(r.memoryMb! > 0) ? 'memoryMb'
      : r.speed !== undefined && !(r.speed > 0) ? 'speed'
      : !r.chip ? 'chip'
      : Object.keys(r.stages ?? {}).some((stage) => !Object.hasOwn(STAGES, stage)) ? 'stages'
      : [r, ...Object.values(r.stages ?? {})].some(({ pages }) => pages !== undefined && !(Number.isInteger(pages) && pages > 0)) ? 'pages'
      : [r, ...Object.values(r.stages ?? {})].some(({ pageSpeed }) => pageSpeed !== undefined && !(pageSpeed > 0)) ? 'pageSpeed'
      : r.angle !== undefined && !/^[a-z][a-z-]*$/.test(r.angle) ? 'angle'
      : !Array.isArray(r.uses) ? 'uses'
      : null;
    if (wrong) throw new Error(`${file}: the runner "${r.name}" has no "${wrong}", or one that can't be used`);
  }
  return list;
}

// The names of this machine and of the runners' hosts, which must not get into the repository. A runner's own name in the list may.
export function computerNames(file = LIST): string[] {
  const runners: Runner[] = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf-8')).runners ?? []) : [];
  const names = [hostname(), ...runners.flatMap((r) => r.host ?? [])];
  return [...new Set(names.flatMap((name) => (/^[\d.]+$/.test(name) ? [name] : [name, name.split('.')[0]])))].filter((name) => name);
}

export interface Transport {
  // Starts the runner's script with a request. Its input and output carry the messages.
  start(request: 'status' | 'job' | 'renew' | 'files'): ChildProcess;
  // Puts a commit of this checkout into the runner's clone, under a ref of its own.
  push(checkout: string, commit: string): Promise<void>;
}

function push(checkout: string, commit: string, script: string, clone: string, env: Record<string, string>): Promise<void> {
  const args = ['push', '--quiet', '--no-verify', `--receive-pack=${script} receive-pack`, clone, `${commit}:refs/runner/${commit}`];
  return new Promise((resolve, reject) => {
    execFile('git', args, { cwd: checkout, env: { ...process.env, ...env }, timeout: 10 * 60_000 }, (err, _out, said) => (err ? reject(new Error(`the commit could not be pushed to it: ${said.trim() || err.message}`)) : resolve()));
  });
}

export function sshTransport(r: Runner): Transport {
  const key = r.key!.replace(/^~(?=\/)/, homedir());
  // Never asks for anything, and notices within a minute that the runner has gone.
  const options = ['-i', key, ...['BatchMode=yes', 'IdentitiesOnly=yes', 'ConnectTimeout=10', 'ServerAliveInterval=15', 'ServerAliveCountMax=4'].flatMap((o) => ['-o', o])];
  const at = `${r.account}@${r.host}`;
  const script = `${r.node ?? 'node'} ${r.folder}/runner.ts`;
  return {
    start: (request) => spawn('ssh', [...options, at, `${script} ${request}`], { stdio: ['pipe', 'pipe', 'pipe'] }),
    push: (checkout, commit) => push(checkout, commit, script, `${at}:${r.folder}/kinebrick`, { GIT_SSH_COMMAND: ['ssh', ...options].map((o) => `'${o}'`).join(' ') }),
  };
}

export function localTransport(r: Runner): Transport {
  const node = r.node ?? process.execPath;
  // A second clone would have a memory pool of its own (check-pool.ts), and this machine has only one memory.
  const git = join(r.folder, 'kinebrick', '.git');
  const pool = join(git, 'check-pool');
  if (lstatSync(git).isDirectory() && !lstatSync(pool, { throwIfNoEntry: false })?.isSymbolicLink()) {
    if (existsSync(pool)) throw new Error(`${pool} is a pool of its own: take it away, so that the clone can share this machine's`);
    symlinkSync(poolDir(), pool);
  }
  return {
    start: (request) => spawn(node, [join(r.folder, 'runner.ts'), request], { stdio: ['pipe', 'pipe', 'pipe'] }),
    push: (checkout, commit) => push(checkout, commit, `'${node}' '${join(r.folder, 'runner.ts')}'`, join(r.folder, 'kinebrick'), {}),
  };
}

export function transportOf(r: Runner): Transport {
  return r.transport === 'ssh' ? sshTransport(r) : localTransport(r);
}
