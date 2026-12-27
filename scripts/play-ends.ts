// A trial, not part of the check: where a turn on play ends, for the functions whose loops open 0.77 LDU and more, at
// three step lengths. Nothing in the solver is changed and nothing is stored.
//   npx tsx scripts/play-ends.ts <set-1>      runs the set's functions, each step length in a process of its own, and
//                                             prints one line of JSON for each control and way
// For each: the angle at which the loops first stand 0.25, 0.5 and 1 LDU open; where the turn ends today; and where it
// would end if a refused step on play were halved until none goes on, with how open the loops stand there, in LDU and as
// a share of their own play (Kinematics.loopBudgets).
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Kinematics } from '../src/kinematics.ts';

const FUNCTIONS: Record<string, number[]> = { '42000-1': [3], '42024-1': [2], '42060-1': [1], '42076-1': [6], '42084-1': [1], '42101-1': [1], '42114-1': [4], '8275-1': [7], '8865-1': [8, 9], '9395-1': [3], '9396-1': [5] };
const STEPS = [0.035, 0.0175, 0.00875];
const LIMITS = [0.25, 0.5, 1];
const [set, fnText, stepText] = process.argv.slice(2);
const mark = 'PLAY-END ';

if (!fnText) {
  let failed = false;
  const one = (fn: number, step: number) => new Promise<void>((done) => {
    const began = Date.now();
    const run = spawn(process.execPath, [...process.execArgv, fileURLToPath(import.meta.url), set, String(fn), String(step)]);
    let [out, err] = ['', ''];
    run.stdout.on('data', (d) => (out += d));
    run.stderr.on('data', (d) => (err += d));
    run.on('close', (code) => {
      const lines = out.split('\n').filter((l) => l.startsWith(mark));
      for (const l of lines) console.log(l.slice(mark.length));
      console.error(`${set} fn ${fn} step ${step}: ${lines.length} ways, exit ${code}, ${Math.round((Date.now() - began) / 1000)} s`);
      if (code || !lines.length) { failed = true; console.error(err.slice(-1500)); }
      done();
    });
  });
  const jobs = (FUNCTIONS[set] ?? []).flatMap((fn) => STEPS.map((step) => [fn, step] as const));
  // The 42114's function takes half an hour or more at each step length: all three beside each other (KINEBRICK_ONE_BY_ONE=1: not).
  if (set === '42114-1' && process.env.KINEBRICK_ONE_BY_ONE !== '1') await Promise.all(jobs.map(([fn, step]) => one(fn, step)));
  else for (const [fn, step] of jobs) await one(fn, step);
  process.exit(failed ? 1 : 0);
}

const step = Number(stepText);
type Way = { end: number; endOpen: number; most: number; cross: (number | null)[]; tried?: number; fine?: number; fineOpen?: number; fineShare?: number };
const found = new Map<string, Way>();
const ids = new WeakMap<object, number>();
let id = 0;
let inside = false;
const proto = Kinematics.prototype as any;
const turn = proto.turnJoint;
// How far the loops are open as a share of their own play: the most of any joint that closes one.
const share = (k: any) => {
  const all: Map<number, number> = k.loopBudgets();
  let most = 0;
  try {
    for (const [j, budget] of all) { k.budgets = new Map([[j, budget]]); most = Math.max(most, k.loopOpening().most / budget); }
  } finally { k.budgets = all; }
  return most;
};
proto.turnJoint = function (this: any, j: number, angle: number, allowed?: () => boolean, maxStep?: number): number {
  if (inside) return turn.call(this, j, angle, allowed, maxStep);
  inside = true;
  if (!ids.has(this)) ids.set(this, ++id);
  const way = Math.sign(angle);
  const key = `${ids.get(this)}/${j}${way > 0 ? '+' : '-'}`;
  const e: Way = found.get(key) ?? { end: 0, endOpen: 0, most: 0, cross: LIMITS.map(() => null) };
  let last = [this.jointAngles[j], this.loopOpening().most];
  const watch = () => {
    const now = [this.jointAngles[j], this.loopOpening().most];
    if (now[0] * way > 0) LIMITS.forEach((lim, i) => { if (e.cross[i] === null && now[1] > lim && last[1] <= lim) e.cross[i] = (last[0] + ((lim - last[1]) / (now[1] - last[1])) * (now[0] - last[0])) * way; });
    last = now;
  };
  try {
    const went = turn.call(this, j, angle, () => { const ok = allowed ? allowed() : true; if (ok) watch(); return ok; }, Math.min(maxStep ?? step, step));
    watch();
    const at = this.jointAngles[j] * way;
    const open = this.loopOpening().most;
    if (at > e.end + 1e-12) [e.end, e.endOpen] = [at, open];
    if (at > 0) e.most = Math.max(e.most, open);
    if (Math.abs(went) > 1e-9 && at > 0) found.set(key, e);
    // The end by halves, from the farthest place, and everything put back after.
    if (Math.abs(went) < Math.abs(angle) - 1e-9 && at > 0.01 && open > 0.1 && Math.abs(at - e.end) < 1e-9 && e.tried !== e.end) {
      const here = this.snapshot();
      const carried = this.carriedOver();
      try {
        for (let by = step / 2; by > 2e-5; by /= 2) for (let m = 0; m < 4; m++) {
          this.deadPoint = null;
          const before = this.jointAngles[j];
          turn.call(this, j, way * by, allowed, by);
          if ((this.jointAngles[j] - before) * way < by / 2) break;
        }
        e.tried = e.end;
        [e.fine, e.fineOpen, e.fineShare] = [this.jointAngles[j] * way, this.loopOpening().most, share(this)];
      } finally { this.restore(here); this.carryOver(carried); }
    }
    return went;
  } finally { inside = false; }
};
process.on('exit', () => { console.log(); for (const [key, e] of found) console.log(mark + JSON.stringify({ set, fn: Number(fnText), step, way: key, ...e })); });
process.argv = [process.argv[0], fileURLToPath(new URL('./check-functions.ts', import.meta.url)), '--one', `data/sets/${set}.json`, '--only', String(Number(fnText) - 1)];
await import('./check-functions.ts');
