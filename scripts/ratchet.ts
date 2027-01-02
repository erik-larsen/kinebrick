// The ratchet: what works may not break (see docs/plan.md, "The gate"). Compares each set's
// function check results as they are now, in data/sets/, with what they were at a commit, and
// lists every function that got worse: a result that fell (works to partly or no, partly to no),
// a part that now moves by the wrong amount, or a way worked that no longer comes back. Fails if
// any did. What got better is counted too.
// Nor may a function lose a part of what it did and keep its result (see lost): partly before and
// after, the 8466's function 3 lost a wheel that had turned, as the car lay on its roof, and the
// check of every set said 0 worse (22 December 2026).
// A hook on a string may not go less far for the same turn either.
// Nor may a function whose parts went far enough to be seen now move them only a little (see moved-little.ts).
// And a model that stands worse than it did is worse: a wheel off the ground, or tipped further (see
// standing.ts).
// A way back that went through the poses its drag kept is judged twice: as a person sees it, and by the
// way the solver finds without them (`ownBack`), so that a fault the kept poses hide can't grow unseen.
// (Coming back is counted by the ways worked that leave a part out of place, from `back`, not by
// the parts the check names in `strayed`: it names the one part left furthest each way, and where
// two parts are left as far as each other to the eighth decimal, as the 9394's are, which one it
// names turns on rounding, so the number of names went up and down with nothing changed.)
//
//   npm run ratchet                against the last commit (HEAD)
//   npm run ratchet -- preview     against a branch, tag or commit

import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { wentFar } from './moved-little.ts';
import { standsWorse } from './standing.ts';

const SETS_DIR = 'data/sets';
// How each result ranks, best first.
const RANK: Record<string, number> = { works: 0, partly: 1, no: 2, error: 3 };

// A function's record, as far as it is compared.
export interface Checked {
  result: string;
  still?: string[]; // the parts it lists that should move and don't
  turned?: [number, number][]; // for each control, how far it went each way (radians, or LDU for one that slides)
  hold?: unknown; // held at its result by a ruling (see holds.ts): what was found is in `found`
  found?: Checked;
  back?: [number, number][][]; // there and back was measured: for each control, each way, the furthest a part is left (LDU, degrees)
  ownBack?: ([number, number] | null)[][]; // where a way back went through the poses its drag kept: how far out the solver's own way back ends
  homeOpen?: (number | null)[][]; // for each control, each way: how much further open the loops stood as its springs, let go, came home (LDU)
  wrong?: string[];
  movedLittle?: true; // no part it lists went 5 LDU or 5 degrees, and its control met no end (see moved-little.ts)
  shortByMark?: true; // its controls were not turned on as far as the others', by a signed mark (see moved-little.ts)
  went?: Record<string, [number, number]>; // the farthest each part in `moves` got from where it stood (LDU, degrees)
  hookUp?: Record<string, number>[]; // for each control, how far each hook goes up for a radian of it (below 0, down)
}

// As BACK in check-functions.ts: how far from its start, in LDU or degrees, a part counts as not back.
const BACK = 0.5;
// How many of the ways a function's controls were worked leave a part not back.
const away = ([ldu, degrees]: [number, number]) => ldu > BACK || degrees > BACK;
const notBack = (c: Checked) => (c.back ?? []).flat().filter(away).length;
// The same by the solver's own way back: a way that came home through kept poses counts by what the solver finds
// without them. In a record made before that was measured, every way back was the solver's own.
export const notBackOwn = (c: Checked) => (c.back ?? []).flatMap((ways, k) => ways.map((w, i) => c.ownBack?.[k]?.[i] ?? w)).filter(away).length;
// How far open, in LDU, the loops may stand as springs come home: what the solver itself allows between two kept
// poses (BLEND_GAP in kinematics.ts).
const HOME_OPEN = 0.05;
// How many ways' springs tore the model on their way home.
export const tornHome = (c: Checked) => (c.homeOpen ?? []).flat().filter((x) => x !== null && x > HOME_OPEN).length;
// A function that comes home only through kept poses.
export const homeByKeptPoses = (c: Checked) => !!c.ownBack && notBack(c) === 0 && notBackOwn(c) > 0;

// A way that went less far than this before has no travel to lose: figures are kept to 0.01.
const TRAVEL = 0.02;

// What the check turns a control at least, where nothing stops it (REACH in check-functions.ts, radians).
const REACH = 1.5;

// Whether some part went far, as the check measured it: how far it got from where it stood. Its rate can't say that, as it
// counts the whole way of a part that swings to and fro. A record made before the check measured it (2 January 2027) says
// nothing of it, and then the check's own line "moved little" names the function.
const wentFarBefore = (c: Checked) => Object.values(c.went ?? {}).some(wentFar);

// What a function with the same result as before has lost: a part it lists that moved and now stands
// still, a way that had travel and now has none, or one that goes less than half as far. A control's
// two ways are compared by size, the longer with the longer: which is called forward can change with
// nothing lost. A held function is compared by what was found, and only if it was held both times.
export function lost(before: Checked, now: Checked): string[] {
  if (before.result !== now.result || !before.hold !== !now.hold) return [];
  const [b, n] = [before.found ?? before, now.found ?? now];
  const lines: string[] = [];
  const stopped = (n.still ?? []).filter((p) => !(b.still ?? []).includes(p));
  if (b.turned && stopped.length) lines.push(`${stopped.join(', ')} moved and now ${stopped.length > 1 ? 'stand' : 'stands'} still`);
  // A hook that goes the other way for the same turn: nothing else in the record shows it.
  n.hookUp?.forEach((hooks, k) => {
    for (const [ref, up] of Object.entries(hooks)) {
      const had = b.hookUp?.[k]?.[ref];
      if (had !== undefined && up * had < 0) lines.push(`${ref} goes ${up > 0 ? 'up' : 'down'} for the turn that took it ${up > 0 ? 'down' : 'up'}`);
    }
  });
  if (n.movedLittle && !n.shortByMark && wentFarBefore(b)) lines.push('it moves its parts only a little (under 5 LDU and 5 degrees), and moved one further');
  if (!b.turned || !n.turned || b.turned.length !== n.turned.length) return lines;
  b.turned.forEach((ways, k) => {
    const size = (w: [number, number]) => w.map(Math.abs).sort((x, y) => y - x);
    const [was, is] = [size(ways), size(n.turned![k])];
    const of = b.turned!.length > 1 ? `control ${k + 1}` : 'the control';
    was.forEach((far, w) => {
      // Turned the whole way before, and less far now by its mark: it is to go as far as any control does.
      const asked = n.shortByMark && !b.shortByMark ? Math.min(far, REACH) : far;
      if (far < TRAVEL || is[w] >= asked / 2) return;
      lines.push(is[w] === 0 ? `${of} has no travel one way, had ${far}` : `${of} goes ${is[w]} one way, went ${far}`);
    });
  });
  // A hook that goes less than two thirds as far for the same turn: the 8258's function 9 went 6.74 LDU for
  // each radian of its reel where it had gone 12.7, its string read as going round the hook and back.
  n.hookUp?.forEach((hooks, k) => {
    for (const [ref, up] of Object.entries(hooks)) {
      const had = b.hookUp?.[k]?.[ref];
      if (had !== undefined && Math.abs(had) >= TRAVEL && up * had >= 0 && Math.abs(up) < (Math.abs(had) * 2) / 3) lines.push(`${ref} goes ${Math.abs(up)} for each radian, went ${Math.abs(had)}`);
    }
  });
  return lines;
}

// A set's file in data/sets, as far as it is compared.
export interface SetFile {
  set: string;
  curated?: { functions?: { does?: string }[] };
  generated?: { functions?: Checked[]; standing?: Parameters<typeof standsWorse>[0] };
}

// What got worse in a set between two of its files, a line for each function or model, and how many functions got better.
export function worseIn(was: SetFile | null, now: SetFile): { worse: string[]; better: number } {
  const worse: string[] = [];
  let better = 0;
  const [is, old] = [now.generated?.functions ?? [], was?.generated?.functions ?? []];
  // A set that timed out or failed where it had results has lost them all.
  if (old.length && !is.length) worse.push(`${now.set}: no results now (it had ${old.length} functions' before)`);
  for (const line of standsWorse(was?.generated?.standing, now.generated?.standing)) worse.push(`${now.set}: ${line}`);
  is.forEach((c, i) => {
    const b = old[i];
    // Only functions checked both times compare (not skipped, or new).
    if (!b || !(b.result in RANK) || !(c.result in RANK)) return;
    const what = `${now.set} function ${i + 1} (${String(now.curated?.functions?.[i]?.does ?? '').slice(0, 60)})`;
    const lines = lost(b, c);
    if (RANK[c.result] > RANK[b.result]) lines.push(`${b.result} → ${c.result}`);
    // Amounts and coming back compare only once both were measured for them.
    if (!b.back || !c.back) {
      if (lines.length) worse.push(`${what}: ${lines.join('; ')}`);
      else if (RANK[c.result] < RANK[b.result]) better++;
      return;
    }
    if ((c.wrong?.length ?? 0) > (b.wrong?.length ?? 0)) lines.push(`${c.wrong!.length} parts by the wrong amount, had ${b.wrong?.length ?? 0}`);
    if (notBack(c) > notBack(b)) lines.push(`${notBack(c)} ways not back, had ${notBack(b)}`);
    else if (notBackOwn(c) > notBackOwn(b)) lines.push(`${notBackOwn(c)} ways not back by the solver's own way, had ${notBackOwn(b)}`);
    if (b.homeOpen && c.homeOpen && tornHome(c) > tornHome(b)) lines.push(`${tornHome(c)} ways whose loops open as the springs go home, had ${tornHome(b)}`);
    if (lines.length) worse.push(`${what}: ${lines.join('; ')}`);
    else if (RANK[c.result] < RANK[b.result] || (c.wrong?.length ?? 0) < (b.wrong?.length ?? 0) || notBack(c) < notBack(b) || notBackOwn(c) < notBackOwn(b)) better++;
  });
  return { worse, better };
}

// A set's file as it was at the commit, or null if it wasn't there.
function before(file: string, ref: string) {
  try {
    return JSON.parse(execFileSync('git', ['show', `${ref}:${SETS_DIR}/${file}`], { encoding: 'utf-8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 }));
  } catch {
    return null;
  }
}

function main(ref: string) {
  const worse: string[] = [];
  let better = 0;
  const totals = { before: 0, now: 0 };
  for (const file of readdirSync(SETS_DIR).filter((f) => f.endsWith('.json'))) {
    const now = JSON.parse(readFileSync(join(SETS_DIR, file), 'utf-8'));
    const was = before(file, ref);
    const [is, old]: Checked[][] = [now.generated?.functions ?? [], was?.generated?.functions ?? []];
    totals.now += is.filter((c) => c.result === 'works').length;
    totals.before += old.filter((c) => c.result === 'works').length;
    const found = worseIn(was, now);
    worse.push(...found.worse);
    better += found.better;
  }

  console.log(`Against ${ref}: ${totals.now} functions work (${totals.before} before); ${better} better, ${worse.length} worse`);
  for (const line of worse) console.log(`  worse: ${line}`);
  process.exit(worse.length ? 1 : 0);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv[2] ?? 'HEAD');
