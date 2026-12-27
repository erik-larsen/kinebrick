// Whether a set's functions come out the same checked alone as checked after the set's others.
//
//   npx tsx scripts/order-check.ts 8859-1
//
// Checks the whole set in one process, then each function in a process of its own (as --only does), and
// prints one line of JSON: the functions checked, and for each that differs, what does. It writes nothing.
// Made for a run over all sets on a test runner (scripts/runner/dispatch.ts script): the 8859's function 4
// ended at -0.73 rad after function 1 and at -0.60 alone (27 December 2026).

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

// What this looks at in an entry of check-functions.ts; the rest is compared by name.
interface Checked {
  result: string;
  cause?: string;
  turned?: unknown;
  collisionStops?: unknown;
}

const set = process.argv[2];
const file = `data/sets/${set}.json`;
const functions = JSON.parse(readFileSync(file, 'utf-8')).curated?.functions ?? [];

function check(only: number | null): (Checked | null)[] {
  const args = ['node_modules/tsx/dist/cli.mjs', 'scripts/check-functions.ts', '--one', file, ...(only === null ? [] : ['--only', String(only)])];
  const out = execFileSync(process.execPath, args, { encoding: 'utf-8', maxBuffer: 1024 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
  return JSON.parse(out).functions;
}

// The fields of an entry that aren't the same in both, but for how long the check took.
function differing(a: Checked, b: Checked): string[] {
  const [x, y] = [a, b] as unknown as Record<string, unknown>[];
  const fields = [...new Set([...Object.keys(x), ...Object.keys(y)])].filter((k) => k !== 'seconds');
  return fields.filter((k) => JSON.stringify(x[k]) !== JSON.stringify(y[k]));
}

const started = Date.now();
const said: { set: string; checked: number; differ: object[]; failed: string[]; seconds?: number } = { set, checked: 0, differ: [], failed: [] };
let whole: (Checked | null)[] | null = null;
try {
  if (functions.length) whole = check(null);
} catch (err) {
  said.failed.push(`whole set: ${(err as Error).message.slice(0, 200)}`);
}
for (let i = 0; whole && i < functions.length; i++) {
  const after = whole[i];
  // The first function has nothing before it.
  if (!after || after.result === 'skipped' || after.result === 'not checked') continue;
  said.checked++;
  if (i === 0) continue;
  try {
    const alone = check(i)[i]!;
    const fields = differing(after, alone);
    if (!fields.length) continue;
    const short = (c: Checked) => ({ result: c.result, cause: c.cause, turned: c.turned, stops: c.collisionStops });
    said.differ.push({ function: i + 1, verdict: after.result !== alone.result, end: fields.some((k) => k === 'turned' || k === 'stop' || k === 'collisionStops'), fields, after: short(after), alone: short(alone) });
  } catch (err) {
    said.failed.push(`function ${i + 1}: ${(err as Error).message.slice(0, 200)}`);
  }
}
said.seconds = Math.round((Date.now() - started) / 1000);
console.log(JSON.stringify(said));
