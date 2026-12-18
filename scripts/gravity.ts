// The gravity trial, run on sets: for each set named, the bodies of its model that would fall
// from their built position under their own weight (see gravity-fall.ts for how it asks).
//
//   npx tsx scripts/gravity.ts 42024-1 8012-1
//   npx tsx scripts/gravity.ts --all                (every set in data/sets: the survey)
//   npx tsx scripts/gravity.ts --lines 42024-1      (every listed line, not only the new ones)
//   npx tsx scripts/gravity.ts --as-read 42024-1    (the table only, nothing written: without the
//                                                    hold on the friction pins the reading takes as free)
//
// Read only: nothing of the model, its mechanism or its record changes. It writes one file of its
// own for each set, data/gravity/<set>.json, and a table to the screen. A set's file holds one
// line for each body or group that falls, with its parts as the function lists write them
// (p251 32140), the joint it falls on, which way and how far it goes, and a link that marks it in
// the viewer on port 5174. The groups that fall only by turning a gear train, or only with bands
// and hoses taken as slack, are kept apart in the file (`apart`) and shown as counts only: in the
// trial of ten sets all twelve were right as built.
//
// Each run is compared with the set's stored file, as the function check compares with its
// records: the table shows the lines that are new (not in the stored file, by `key`) and names
// those that are gone. A line sorted by hand in data/gravity/sorts.json (by set and key: a file
// fault, a reading fault, right as built, or a limit of this script, with one line of reason)
// carries its sort in the file and in the table, so a line looked at once need not be looked at
// again.

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { collisionKey, keptFileName, libraryRelease } from '../src/collisions.ts';
import { type Fall, gravityFalls } from './gravity-fall.ts';
import { loadModel, readParts } from './load-model.ts';
import { partShapes } from './part-shapes.ts';

// The most parts a viewer link marks: a whole superstructure's parts make a link too long to use.
const MARKED = 80;

export type Line = ReturnType<typeof describe> & { sort?: { as: string; why: string } };

// The kinds shown as counts only (see the top).
const APART = ['geared', 'band or hose'];

export async function gravityOfSet(set: string, asRead = false) {
  const record = JSON.parse(readFileSync(`data/sets/${set}.json`, 'utf-8'));
  const model: string = record.curated.model;
  const omr = model.startsWith('omr/');
  // The shapes and the pairs that touch as built, read as the check reads them (see prepare in
  // check-functions.ts).
  const read = readParts(model, omr);
  const shapes = await partShapes(model, read.text, read.parts);
  const keptFile = `data/collisions/${keptFileName(model)}.json`;
  const kept = existsSync(keptFile) ? JSON.parse(readFileSync(keptFile, 'utf-8')) : null;
  const release = existsSync('ldraw/LDConfig.ldr') ? libraryRelease(readFileSync('ldraw/LDConfig.ldr', 'utf-8')) : '';
  const near: [number, number][] | null = kept && kept.key === (await collisionKey(read.parts, release)) ? kept.near : null;
  const { mech, parts } = await loadModel(model, omr, undefined, shapes);
  const found = gravityFalls(mech, parts, shapes.map((s) => s.shape), near, asRead);
  const name = (p: number) => `p${p} ${parts[p].name.replace(/\.dat$/, '')}`;
  const sorts: Record<string, Record<string, { as: string; why: string }>> = existsSync('data/gravity/sorts.json') ? JSON.parse(readFileSync('data/gravity/sorts.json', 'utf-8')) : {};
  const lines: Line[] = found.falls.map((f) => describe(f, name, model, (b) => mech.bodies[b].parts)).map((line) => (sorts[set]?.[line.key] ? { ...line, sort: sorts[set][line.key] } : line));
  return { set, model, bodies: found.bodies, parts: parts.length, counts: found.counts, holds: found.holds, falls: lines.filter((l) => !APART.includes(l.kind)), apart: lines.filter((l) => APART.includes(l.kind)) };
}

// What a run's lines are against the stored ones, by key: the new, and the keys that are gone.
export function compare(stored: { key?: string }[], now: { key: string }[]): { fresh: Set<string>; gone: string[] } {
  const before = new Set(stored.map((l) => l.key ?? ''));
  const after = new Set(now.map((l) => l.key));
  return { fresh: new Set([...after].filter((k) => !before.has(k))), gone: [...before].filter((k) => k && !after.has(k)) };
}

// One fall as the record keeps it and the table prints it.
function describe(f: Fall, name: (p: number) => string, model: string, partsOf: (body: number) => number[]) {
  // Its heaviest body's first parts name it; the link marks all of it, up to MARKED parts, or for
  // the model as a whole what stopped it (the tyre that met the ground).
  const first = partsOf(f.bodies[0]);
  const stopper = f.stopped ? (f.stopped.by === 'ground' ? [f.stopped.part!] : f.stopped.by) : [];
  const marked = f.kind === 'the model settles' && stopper.length ? stopper : f.parts.slice(0, MARKED);
  const spin = f.kind === 'the model settles' && stopper.length ? stopper[0] : f.joint ? f.joint.part : first[0];
  const joint = f.joint ? { kind: f.joint.kind, part: name(f.joint.part), on: name(f.joint.on) } : null;
  return {
    // What the line is known by from run to run: its kind, its heaviest body's first part and its joint.
    key: `${f.kind}: ${name(first[0])} on ${joint ? `${joint.part} in ${joint.on}` : 'nothing'}`,
    kind: f.kind,
    parts: first.slice(0, 3).map(name),
    partCount: f.parts.length,
    bodies: f.bodies.length,
    joint,
    way: f.way,
    rate: f.rate,
    travel: f.travel,
    drop: f.drop,
    turned: f.turned,
    asOne: f.asOne,
    stopped: f.stopped ? { after: f.stopped.after, by: f.stopped.by === 'ground' ? `the ground under ${name(f.stopped.part!)}` : f.stopped.by.map(name).join(' and ') } : null,
    // One of Kinebrick's own models (models/) opens by its name, a set's file from omr/ by its path.
    link: `http://localhost:5174/?${model.startsWith('models/') ? `model=${model.replace(/^models\//, '').replace(/\.(ldr|mpd)$/, '')}` : `file=${model}`}&show=${marked.join(',')}&autospin=${spin},paused`.replace(/ /g, '+'),
  };
}

// The way its centre of weight starts, in words.
function wayWords([x, y, z]: number[]): string {
  const words = [y > 0.3 ? 'down' : y < -0.3 ? 'up' : '', Math.abs(x) > 0.5 ? (x > 0 ? '+x' : '-x') : '', Math.abs(z) > 0.5 ? (z > 0 ? '+z' : '-z') : ''].filter(Boolean);
  return words.join(' ') || 'level';
}

if (process.argv[1]?.endsWith('gravity.ts')) {
  const flags = process.argv.slice(2).filter((a) => a.startsWith('-'));
  const all = flags.includes('--all');
  const sets = all ? readdirSync('data/sets').filter((f) => /^[^.].*\.json$/.test(f)).map((f) => f.replace(/\.json$/, '')).sort() : process.argv.slice(2).filter((a) => !a.startsWith('-'));
  if (!sets.length) {
    console.error('usage: npx tsx scripts/gravity.ts [--all] [--lines] [--as-read] <set> [<set> ...]   (a set as in data/sets: 42024-1)');
    process.exit(1);
  }
  const asRead = flags.includes('--as-read');
  const everyLine = flags.includes('--lines') || asRead;
  mkdirSync('data/gravity', { recursive: true });
  const totals: Record<string, number> = {};
  let fresh = 0;
  const began = Date.now();
  for (const set of sets) {
    const start = Date.now();
    let result: Awaited<ReturnType<typeof gravityOfSet>>;
    try {
      result = await gravityOfSet(set, asRead);
    } catch (e) {
      console.log(`\n${set}  not read: ${String(e).slice(0, 200)}`);
      totals['not read'] = (totals['not read'] ?? 0) + 1;
      continue;
    }
    const file = `data/gravity/${set}.json`;
    const stored: { falls?: { key?: string }[] } = existsSync(file) ? JSON.parse(readFileSync(file, 'utf-8')) : {};
    const against = compare(stored.falls ?? [], result.falls);
    if (!asRead) writeFileSync(file, JSON.stringify(result, null, 1) + '\n');
    for (const [kind, n] of Object.entries(result.counts)) totals[kind] = (totals[kind] ?? 0) + n;
    fresh += against.fresh.size;
    console.log(`\n${set}  ${result.model}  (${result.parts} parts, ${result.bodies} bodies, ${((Date.now() - start) / 1000).toFixed(1)} s)`);
    for (const f of result.falls) {
      if (!everyLine && !against.fresh.has(f.key)) continue;
      const group = f.bodies > 1 ? ` and ${f.partCount - Math.min(3, f.parts.length)} more parts in ${f.bodies} bodies` : f.partCount > 3 ? ` and ${f.partCount - 3} more parts` : '';
      const on = f.joint ? `on ${f.joint.kind} ${f.joint.part} in ${f.joint.on}` : 'joined to nothing that stays';
      const far = `${wayWords(f.way)}, centre of weight ${f.drop} LDU lower after ${f.travel} LDU of travel (${f.turned}${f.joint?.kind === 'slide' ? ' LDU' : '°'} at the joint)`;
      const stop = (f.stopped ? `, then stopped by ${f.stopped.by}` : '') + (f.kind !== 'the model settles' ? '' : `; ${f.asOne} of its ${f.bodies} bodies move as one piece`);
      const sorted = f.sort ? `\n               sorted as ${f.sort.as}: ${f.sort.why}` : '';
      console.log(`  ${against.fresh.has(f.key) ? 'new ' : '    '}${f.kind.padEnd(12)} ${f.parts.join(', ')}${group}; ${on}; ${far}${stop}${sorted}\n               ${f.link}`);
    }
    for (const key of against.gone) console.log(`  gone  ${key}`);
    console.log(`  lines: ${result.falls.length} listed, ${against.fresh.size} new, ${against.gone.length} gone`);
    console.log(`  counts: ${Object.entries(result.counts).map(([k, v]) => `${k} ${v}`).join(', ') || 'nothing falls'}`);
    console.log(`  held: ${Object.entries(result.holds).map(([k, v]) => `${v} × ${k}`).join(', ')}`);
  }
  if (sets.length > 1) console.log(`\n${sets.length} sets in ${((Date.now() - began) / 1000).toFixed(0)} s; ${fresh} new lines; in all: ${Object.entries(totals).map(([k, v]) => `${k} ${v}`).join(', ')}`);
}
