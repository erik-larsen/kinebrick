// The ratchet: what works may not break (see docs/plan.md, "The gate"). Compares each set's
// function check results as they are now, in data/sets/, with what they were at a commit, and
// lists every function that got worse: a result that fell (works to partly or no, partly to no),
// a part that now moves by the wrong amount, or a way worked that no longer comes back. Fails if
// any did. What got better is counted too.
// Nor may a function lose a part of what it did and keep its result (see lost): partly before and
// after, the 8466's function 3 lost a wheel that had turned, as the car lay on its roof, and the
// check of every set said 0 worse (22 December 2026).
// And a model that stands worse than it did is worse: a wheel off the ground, or tipped further (see
// standing.ts).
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
  wrong?: string[];
  hookUp?: Record<string, number>[]; // for each control, how far each hook goes up for a radian of it (below 0, down)
}

// As BACK in check-functions.ts: how far from its start, in LDU or degrees, a part counts as not back.
const BACK = 0.5;
// How many of the ways a function's controls were worked leave a part not back.
const notBack = (c: Checked) => (c.back ?? []).flat().filter(([ldu, degrees]) => ldu > BACK || degrees > BACK).length;

// A way that went less far than this before has no travel to lose: figures are kept to 0.01.
const TRAVEL = 0.02;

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
  if (!b.turned || !n.turned || b.turned.length !== n.turned.length) return lines;
  b.turned.forEach((ways, k) => {
    const size = (w: [number, number]) => w.map(Math.abs).sort((x, y) => y - x);
    const [was, is] = [size(ways), size(n.turned![k])];
    const of = b.turned!.length > 1 ? `control ${k + 1}` : 'the control';
    was.forEach((far, w) => {
      if (far < TRAVEL || is[w] >= far / 2) return;
      lines.push(is[w] === 0 ? `${of} has no travel one way, had ${far}` : `${of} goes ${is[w]} one way, went ${far}`);
    });
  });
  return lines;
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
    // A set that timed out or failed where it had results has lost them all.
    if (old.length && !is.length) worse.push(`${now.set}: no results now (it had ${old.length} functions' before)`);
    for (const line of standsWorse(was?.generated?.standing, now.generated?.standing)) worse.push(`${now.set}: ${line}`);
    is.forEach((c, i) => {
      const b = old[i];
      // Only functions checked both times compare (not skipped, or new).
      if (!b || !(b.result in RANK) || !(c.result in RANK)) return;
      const what = `${now.set} function ${i + 1} (${String(now.curated.functions[i]?.does ?? '').slice(0, 60)})`;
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
      if (lines.length) worse.push(`${what}: ${lines.join('; ')}`);
      else if (RANK[c.result] < RANK[b.result] || (c.wrong?.length ?? 0) < (b.wrong?.length ?? 0) || notBack(c) < notBack(b)) better++;
    });
  }

  console.log(`Against ${ref}: ${totals.now} functions work (${totals.before} before); ${better} better, ${worse.length} worse`);
  for (const line of worse) console.log(`  worse: ${line}`);
  process.exit(worse.length ? 1 : 0);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv[2] ?? 'HEAD');
