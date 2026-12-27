// What else ran on the machine while something was measured: a frame figure taken beside another job says
// so itself (the orchestrator's order of 27 December 2026). A measure calls besideStart() just before it
// begins and besideEnd() when it is over, and keeps the answer in its record as `beside`.
//
// `othersCores` is the figure that counts: how many processor cores were busy, on the average over the
// measure, with anything but the measure itself. The machine counts it, so it also holds a job that the
// pool doesn't know, and one that began and ended in between. The load average that the records have
// besides is a mean over a minute and holds the measure too. `jobs` gives names, of the pool's jobs that
// ran at the start or at the end; no other program is named, as the records are public.
// The measure is this script and every process it made: the browser with its page and its drawing
// process, and the two looks themselves. The viewer's server is not among them, as another command
// started it: what it does counts with the others. It has no work while a loaded model moves.
// A process of the measure that has ended before the second look can't be seen any more and counts with the
// others. So take it round one window in which the browser lives on, never round a whole sweep, which closes
// a browser after each set (four quiet sweeps read 1.8 so).
// An empty machine does not read 0: on the Mac mini (12 cores) 0.2 to 0.4 with nothing else running, for the
// system and the programs that stand open, and no more round a frame window of a sweep: 11 of 12 windows read
// 0.3 to 0.6. The twelfth, of 4 seconds, read 1.5, and what ran then is not known. (27 December 2026, in two quiets.)
// Neither call may stand inside what is measured: each takes some tens of ms, in which this script does nothing.
// Nothing is judged by it yet.

import { execFileSync } from 'node:child_process';
import { cpus, loadavg } from 'node:os';
import { IN_QUIET, Pool, poolDir } from './check-pool.ts';
import { cpuSeconds } from './pool-watch.ts';

export interface Beside {
  from: string; // when the measure began and ended
  to: string;
  load: [number, number]; // the load average (1 minute) then
  jobs: string[]; // the pool's other jobs that ran then
  othersSeconds: number; // the processor time that everything but the measure used in between
  othersCores: number; // the same for each second of the measure
}

// One look at the machine.
export interface Look {
  at: number; // ms
  load: number;
  busy: number; // processor seconds all programs have used since the machine started
  own: Map<number, number>; // the same for this process and each one it made, by process number
  jobs: string[];
}

function look(): Look {
  const rows = execFileSync('ps', ['-axo', 'pid=,ppid=,time='], { encoding: 'utf-8', maxBuffer: 1 << 26 })
    .trim()
    .split('\n')
    .map((line) => line.trim().split(/\s+/));
  const own = new Map<number, number>();
  const todo = [process.pid];
  while (todo.length) {
    const pid = todo.pop()!;
    for (const [id, parent, time] of rows) {
      if (Number(id) === pid) own.set(pid, cpuSeconds(time));
      if (Number(parent) === pid) todo.push(Number(id));
    }
  }
  let busy = 0;
  for (const { times } of cpus()) busy += (times.user + times.nice + times.sys + times.irq) / 1000;
  // An entry of this process or of one that started it is the measure's own, and no other job; nor is a
  // quiet. In a quiet the measure has a pool of its own; the others' jobs are in the one that keeps the quiet.
  const parents = new Map(rows.map(([id, parent]) => [Number(id), Number(parent)]));
  const mine = new Set<number>();
  for (let pid = process.pid; pid > 1 && !mine.has(pid); pid = parents.get(pid) ?? 0) mine.add(pid);
  const jobs: string[] = [];
  for (const entry of new Pool(process.env[IN_QUIET] || poolDir()).entries().values()) {
    if (!entry.quiet && !mine.has(entry.child ?? entry.owner)) jobs.push(entry.what);
  }
  return { at: Date.now(), load: Math.round(loadavg()[0] * 10) / 10, busy, own, jobs };
}

// What two looks say of the time between them.
export function between(before: Look, now: Look): Beside {
  let own = 0;
  for (const [pid, seconds] of now.own) own += seconds - (before.own.get(pid) ?? 0);
  // (The two are counted apart, so that on a machine with nothing else to do the difference can fall below 0.)
  const others = Math.max(0, now.busy - before.busy - own);
  const seconds = (now.at - before.at) / 1000;
  return {
    from: new Date(before.at).toISOString(),
    to: new Date(now.at).toISOString(),
    load: [before.load, now.load],
    jobs: [...new Set([...before.jobs, ...now.jobs])],
    othersSeconds: Math.round(others * 10) / 10,
    othersCores: seconds > 0 ? Math.round((others / seconds) * 10) / 10 : 0,
  };
}

// Null where the machine can't be looked at, and said once: a measure never fails for it.
let said = false;
export function besideStart(): Look | null {
  try {
    return look();
  } catch (err) {
    if (!said) console.error(`beside: what else runs can't be told: ${(err as Error).message}`);
    said = true;
    return null;
  }
}
export function besideEnd(start: Look | null): Beside | null {
  const now = start && besideStart();
  return now && between(start, now);
}
