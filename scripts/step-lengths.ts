// Which functions hang on the length of a step: the check's records at three step lengths, compared.
//
//   npx tsx scripts/step-lengths.ts <records, usual step> <half> <quarter> [--json]
//
// Each is a folder of set files as `npm run functions` writes them, made with KINEBRICK_STEP_PART unset, 0.5
// and 0.25. What a control does should not hang on the step. A function is counted where its three runs differ in
//   its result;
//   an end, by more than END radians (LDU for what slides or is pushed), but for a push that nothing stopped (see ends);
//   or what is left when it goes back, by more than HOME (LDU or degrees), with the springs or by itself.
// A function on hold (data/holds.json) is compared by what its runs found, which its record keeps beside the hold.
// It names each, the farthest first, and gives the counts, which each step of decision 767 must bring down or leave.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// More than an end is found to: a step is halved down to a sixteenth of the usual 0.035 rad, and records keep two places.
const END = 0.02;
const HOME = 0.1;

type Found = Record<string, unknown> & { result: string; found?: Found };
export type Hangs = { set: string; fn: number; results: string[] | null; end: number; home: number };

const numbers = (x: unknown): (number | null)[] => (Array.isArray(x) ? x.flatMap(numbers) : [typeof x === 'number' ? x : null]);
// The widest any one figure spreads over the runs; a figure that only some of them have counts as Infinity.
function spread(values: unknown[]): number {
  const lists = values.map((v) => numbers(v ?? []));
  const longest = Math.max(...lists.map((l) => l.length));
  let most = 0;
  for (let i = 0; i < longest; i++) {
    const at = lists.map((l) => l[i] ?? null);
    const known = at.filter((x) => x !== null);
    if (!known.length) continue;
    most = Math.max(most, known.length < at.length ? Infinity : Math.max(...known) - Math.min(...known));
  }
  return most;
}

// A push that nothing stopped ends with the first whole step past the reach it was asked for, so it goes further the
// longer its steps are: 9, 8.5 and 8.25 LDU for the 8820's third function. That is no end of anything. Where all runs
// were pushed so, the way is left out.
function ends(f: Found, all: Found[]): unknown {
  if (!Array.isArray(f.turned)) return f.turned;
  const unstopped = (g: Found, control: number, way: number) => {
    const stops = (g.stop as (string | null)[][] | undefined)?.[control] ?? [];
    // (A control worked one way only has one stop.)
    return !!(g.pushed as boolean[] | undefined)?.[control] && !(stops.length === 1 ? stops[0] : stops[way]);
  };
  return f.turned.map((ways, control) => numbers(ways).map((x, way) => (all.every((g) => unstopped(g, control, way)) ? 0 : x)));
}

// What `ownBack` leaves out is home: no figure there is 0, not a missing one.
const left = (f: Found, name: string) => Math.max(0, ...numbers(f[name] ?? []).map((x) => x ?? 0));

export function hangs(set: string, runs: (Found | null | undefined)[][]): Hangs[] {
  const out: Hangs[] = [];
  for (let fn = 0; fn < Math.max(...runs.map((r) => r.length)); fn++) {
    const at = runs.map((r) => r[fn]?.found ?? r[fn]);
    if (at.every((f) => !f)) continue;
    if (at.some((f) => !f)) {
      out.push({ set, fn: fn + 1, results: at.map((f) => f?.result ?? 'none'), end: Infinity, home: 0 });
      continue;
    }
    const all = at as Found[];
    const results = new Set(all.map((f) => f.result)).size > 1 ? all.map((f) => f.result) : null;
    const end = spread(all.map((f) => ends(f, all)));
    const home = Math.max(...['back', 'ownBack', 'springsHome'].map((name) => spread(all.map((f) => left(f, name)))));
    if (results || end > END + 1e-9 || home > HOME + 1e-9) out.push({ set, fn: fn + 1, results, end: end > END + 1e-9 ? end : 0, home: home > HOME + 1e-9 ? home : 0 });
  }
  return out;
}

function main() {
  const folders = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  if (folders.length !== 3) throw new Error('three folders of records are asked for: the usual step, half, a quarter');
  const names = folders.map((f) => new Set(readdirSync(f).filter((n) => n.endsWith('.json'))));
  const files = [...names[0]].filter((n) => names.every((s) => s.has(n))).sort();
  const missing = [...new Set(names.flatMap((s) => [...s]))].filter((n) => !files.includes(n));
  let functions = 0;
  const found: Hangs[] = [];
  for (const file of files) {
    const runs = folders.map((f) => (JSON.parse(readFileSync(join(f, file), 'utf-8')).generated?.functions ?? []) as (Found | null)[]);
    functions += runs[0].filter(Boolean).length;
    found.push(...hangs(file.replace(/\.json$/, ''), runs));
  }
  if (process.argv.includes('--json')) return console.log(JSON.stringify(found));
  const say = (x: number) => (x === Infinity ? 'not in every run' : x.toFixed(2));
  for (const h of found.sort((a, b) => Number(!!b.results) - Number(!!a.results) || b.end - a.end || b.home - a.home))
    console.log(`${h.set} function ${h.fn}: ${[h.results && `result ${h.results.join(', ')}`, h.end && `ends spread ${say(h.end)}`, h.home && `home spreads ${say(h.home)}`].filter(Boolean).join('; ')}`);
  console.log(`\n${found.length} of ${functions} functions in ${files.length} sets hang on the step: ${found.filter((h) => h.results).length} by their result, ${found.filter((h) => h.end).length} by an end, ${found.filter((h) => h.home).length} by the way home.`);
  if (missing.length) console.log(`Not in all three folders, so not compared: ${missing.join(', ')}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
