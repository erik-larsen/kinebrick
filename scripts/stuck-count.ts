// Counts what the rule for stuck actuators costs where a model is read afresh (see pivotsOfStuckSlides
// in src/mechanism.ts): how often it is asked, how long it takes, and where its answer differs from the
// one for the model as loaded, with the same friction pins freed. Only with KINEBRICK_COUNT_STUCK=1; the
// function check then prints lines that begin with STUCK, and its results stay the same.
//   KINEBRICK_COUNT_STUCK=1 npm run functions -- 42131-1 > log 2>&1
//   npx tsx scripts/stuck-count.ts log       the three numbers, and each function with a differing answer

import { readFileSync, writeSync } from 'node:fs';
import { type Mechanism, type StuckAsked, stuckWatch } from '../src/mechanism.ts';

export const COUNT_STUCK = true; // for one run on the iMac; never to be merged

// Readings of one function that came to the same, counted together.
export interface StuckRow {
  model: string;
  does: string; // the function, by its text; '' before the first
  fresh: boolean; // read with parts moved or slid; else as loaded, with pins freed
  readings: number;
  asked: number; // readings in which the rule was asked
  stuck: number; // of those, with an actuator stuck
  builds: number; // whole builds of the model the rule made
  ms: number;
  most: number; // the longest it took
  sets: string[]; // the sets of freed pins it was asked with, each once
  differs?: { freed: number[]; slid: number[]; pins: number[]; loaded: number[]; stuck: string[]; loadedStuck: string[] };
}

let does = '';
const rows = new Map<string, StuckRow>();
const answers = new Map<string, StuckAsked | null>();
let listening = false;

function print() {
  for (const row of rows.values()) writeSync(2, `STUCK ${JSON.stringify(row)}\n`);
  rows.clear();
}

// Said as the check of a function begins: the lines of the one before are printed.
export function countFor(next: string) {
  if (!COUNT_STUCK) return;
  print();
  does = next;
}

// Reads a model with `read`, and says what the rule was asked meanwhile (null if it wasn't).
function listen(read: () => Mechanism): { mech: Mechanism; asked: StuckAsked | null } {
  let asked: StuckAsked | null = null;
  const before = stuckWatch.tell;
  stuckWatch.tell = (a) => (asked = a);
  try {
    return { mech: read(), asked };
  } finally {
    stuckWatch.tell = before;
  }
}

const sorted = (of: Iterable<number>) => [...of].sort((a, b) => a - b);
const slides = (a: StuckAsked | null) => (a?.stuck ?? []).map((s) => s.join('/')).sort();

// A reading of `model`, counted. `loaded` reads the model as loaded with the same pins freed, the rule
// worked out: only for a fresh reading that asked the rule, and once for each set of pins.
export function countedReading(model: string, fresh: boolean, freed: Set<number>, slid: Set<number>, read: () => Mechanism, loaded: () => Mechanism): Mechanism {
  if (!listening) process.on('exit', print);
  listening = true;
  const { mech, asked } = listen(read);
  let differs: StuckRow['differs'];
  if (fresh && asked) {
    const key = `${model} ${sorted(freed).join(',')}`;
    if (!answers.has(key)) answers.set(key, listen(loaded).asked);
    const as = answers.get(key) ?? null;
    if (asked.pins.join(',') !== (as?.pins ?? []).join(',')) differs = { freed: sorted(freed), slid: sorted(slid), pins: asked.pins, loaded: as?.pins ?? [], stuck: slides(asked), loadedStuck: slides(as) };
  }
  const key = JSON.stringify([model, fresh, differs]);
  const row = rows.get(key) ?? { model, does, fresh, readings: 0, asked: 0, stuck: 0, builds: 0, ms: 0, most: 0, sets: [], ...(differs ? { differs } : {}) };
  row.readings++;
  if (asked) {
    row.asked++;
    const freedPins = sorted(freed).join(',');
    if (!row.sets.includes(freedPins)) row.sets.push(freedPins);
    if (asked.stuck.length) row.stuck++;
    row.builds += asked.builds;
    row.ms = Math.round(row.ms + asked.ms);
    row.most = Math.max(row.most, Math.round(asked.ms));
  }
  rows.set(key, row);
  return mech;
}

// The lines of a check's output, summed up.
export function stuckTable(log: string): string[] {
  const all = log.split('\n').flatMap((line) => {
    const at = line.indexOf('STUCK {');
    return at < 0 ? [] : [JSON.parse(line.slice(at + 6)) as StuckRow];
  });
  const sum = (of: StuckRow[], what: 'readings' | 'asked' | 'stuck' | 'builds' | 'ms') => of.reduce((n, row) => n + row[what], 0);
  const out: string[] = [];
  for (const fresh of [true, false]) {
    const of = all.filter((row) => row.fresh === fresh);
    out.push(`${fresh ? 'Fresh readings' : 'Readings as loaded'}: ${sum(of, 'readings')}; the rule asked at ${sum(of, 'asked')}, with ${new Set(of.flatMap((row) => row.sets.map((s) => `${row.model} ${s}`))).size} sets of freed pins; an actuator stuck at ${sum(of, 'stuck')}; ${sum(of, 'builds')} whole builds, ${Math.round(sum(of, 'ms') / 1000)} s in all`);
  }
  const other = all.filter((row) => row.differs);
  // An actuator stuck that was not stuck as loaded: there a kept answer would be asked for again.
  const newly = (row: StuckRow) => row.differs!.stuck.some((s) => !row.differs!.loadedStuck.includes(s));
  out.push(`Its answer differs from the loaded model's at ${sum(other, 'asked')} fresh readings, ${sum(other.filter(newly), 'asked')} of them with an actuator stuck that was not stuck as loaded`);
  for (const row of other) {
    const d = row.differs!;
    out.push(`${row.model} | ${row.does.slice(0, 60)} | ${row.asked} readings, ${row.ms} ms | pins ${d.pins.join(',') || 'none'}, as loaded ${d.loaded.join(',') || 'none'} | freed ${d.freed.join(',') || 'none'} | slid ${d.slid.join(',') || 'none'} | stuck ${d.stuck.join(' ')}, as loaded ${d.loadedStuck.join(' ') || 'none'}`);
  }
  return out;
}

if (process.argv[1]?.endsWith('stuck-count.ts')) for (const line of stuckTable(process.argv.slice(2).map((f) => readFileSync(f, 'utf-8')).join('\n'))) console.log(line);
