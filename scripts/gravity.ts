// The gravity trial, run on sets: for each set named, the bodies of its model that would fall
// from their built position under their own weight (see gravity-fall.ts for how it asks).
//
//   npx tsx scripts/gravity.ts 42024-1 8012-1
//   npx tsx scripts/gravity.ts --as-read 42024-1    (the table only, nothing written: without the
//                                                    hold on the friction pins the reading takes as free)
//
// Read only: nothing of the model, its mechanism or its record changes. It writes one file of its
// own for each set, data/gravity/<set>.json, and a table to the screen: one line for each body or
// group that falls, with its parts as the function lists write them (p251 32140), the joint it
// falls on, which way and how far it goes, and a link that marks it in the viewer on port 5174.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { collisionKey, keptFileName, libraryRelease } from '../src/collisions.ts';
import { type Fall, gravityFalls } from './gravity-fall.ts';
import { loadModel, readParts } from './load-model.ts';
import { partShapes } from './part-shapes.ts';

// The most parts a viewer link marks: a whole superstructure's parts make a link too long to use.
const MARKED = 80;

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
  const lines = found.falls.map((f) => describe(f, name, model, (b) => mech.bodies[b].parts));
  return { set, model, bodies: found.bodies, parts: parts.length, counts: found.counts, holds: found.holds, falls: lines };
}

// One fall as the record keeps it and the table prints it.
function describe(f: Fall, name: (p: number) => string, model: string, partsOf: (body: number) => number[]) {
  // Its heaviest body's first parts name it; the link marks all of it, up to MARKED parts.
  const first = partsOf(f.bodies[0]);
  const marked = f.parts.slice(0, MARKED);
  const spin = f.joint ? f.joint.part : first[0];
  return {
    kind: f.kind,
    parts: first.slice(0, 3).map(name),
    partCount: f.parts.length,
    bodies: f.bodies.length,
    joint: f.joint ? { kind: f.joint.kind, part: name(f.joint.part), on: name(f.joint.on) } : null,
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
  const sets = process.argv.slice(2).filter((a) => !a.startsWith('-'));
  if (!sets.length) {
    console.error('usage: npx tsx scripts/gravity.ts <set> [<set> ...]   (a set as in data/sets: 42024-1)');
    process.exit(1);
  }
  const asRead = process.argv.includes('--as-read');
  mkdirSync('data/gravity', { recursive: true });
  for (const set of sets) {
    const start = Date.now();
    const result = await gravityOfSet(set, asRead);
    if (!asRead) writeFileSync(`data/gravity/${set}.json`, JSON.stringify(result, null, 1) + '\n');
    console.log(`\n${set}  ${result.model}  (${result.parts} parts, ${result.bodies} bodies, ${((Date.now() - start) / 1000).toFixed(1)} s)`);
    for (const f of result.falls) {
      const group = f.bodies > 1 ? ` and ${f.partCount - Math.min(3, f.parts.length)} more parts in ${f.bodies} bodies` : f.partCount > 3 ? ` and ${f.partCount - 3} more parts` : '';
      const on = f.joint ? `on ${f.joint.kind} ${f.joint.part} in ${f.joint.on}` : 'joined to nothing that stays';
      const far = `${wayWords(f.way)}, centre of weight ${f.drop} LDU lower after ${f.travel} LDU of travel (${f.turned}${f.joint?.kind === 'slide' ? ' LDU' : '°'} at the joint)`;
      const stop = (f.stopped ? `, then stopped by ${f.stopped.by}` : '') + (f.kind !== 'the model settles' ? '' : `; ${f.asOne} of its ${f.bodies} bodies move as one piece`);
      console.log(`  ${f.kind.padEnd(12)} ${f.parts.join(', ')}${group}; ${on}; ${far}${stop}\n               ${f.link}`);
    }
    console.log(`  counts: ${Object.entries(result.counts).map(([k, v]) => `${k} ${v}`).join(', ') || 'nothing falls'}`);
    console.log(`  held: ${Object.entries(result.holds).map(([k, v]) => `${v} × ${k}`).join(', ')}`);
  }
}
