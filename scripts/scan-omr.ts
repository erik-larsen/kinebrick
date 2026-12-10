// Measures how much of the real Technic sets Kinebrick understands: reads every model in omr/
// (npm run omr downloads them) as the viewer reads a model you open yourself, with the connection
// table for the whole library, and writes omr/coverage.md: for each model, how many of its parts
// are attached and what moves; and the parts most worth teaching Kinebrick next, ranked by how
// many models they leave short:
//   - parts with no connection points at all, which can't connect to anything
//   - the moving parts Kinebrick knows it can't move yet (data/not-moving-yet.json)
//   - parts that look like they move (by their LDraw title: a gear, a tyre, a shock absorber) but
//     have no role and aren't on that list, so nobody has checked yet whether Kinebrick takes them
//     for plain structure: a gear that doesn't mesh, a tyre
//     that doesn't roll
//   - parts left loose, not attached to the rest of their model
//
// Needs the LDraw parts library in ldraw/. Run with: npm run scan

import { applyErrata } from '../src/errata.ts';
import { readErrata } from './load-model.ts';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { libraryConnections, markFlexible } from '../src/connections.ts';
import { parseModel } from '../src/ldr.ts';
import { inferMechanism, libraryName } from '../src/mechanism.ts';
import { touchingFrom } from '../src/collisions.ts';
import { partShapes } from './part-shapes.ts';

const LDRAW_DIR = 'ldraw';
const OMR_DIR = 'omr';
const REPORT = join(OMR_DIR, 'coverage.md');

const table = libraryConnections(JSON.parse(readFileSync('data/library-connections.json', 'utf-8')));
const roles: Record<string, string> = JSON.parse(readFileSync('data/roles.json', 'utf-8'));
const notMovingYet: Record<string, string> = JSON.parse(readFileSync('data/not-moving-yet.json', 'utf-8'));
// A part that looks like it moves, has connection points, but no role, and isn't known not to move yet.
const unchecked = (name: string) => !roles[name] && !(name in notMovingYet) && !!table.parts[name]?.length && !!kindOf(title(name));
const primitives = new Set<string>(JSON.parse(readFileSync('packed/primitives.json', 'utf-8')));

const readPart = (name: string) => {
  const path = join(LDRAW_DIR, 'parts', name);
  return existsSync(path) ? readFileSync(path, 'utf-8') : null;
};
const title = (name: string) => (readPart(name)?.split(/\r?\n/)[0] ?? '').replace(/^0\s+/, '').trim();
const piecesOf = (name: string) => (roles[name] === 'split' || roles[name] === 'pieces' || roles[name] === 'valve pieces' ? (readPart(name) ?? '').split(/\r?\n/).filter((line) => /^\s*1\s/.test(line)) : null);

// What a part looks like it does, from its title, if it looks like it moves.
const MOVERS = /\b(gear|worm|rack|differential|turntable|tyre|tire|wheel|rim|steering|universal joint|ball joint|shock absorber|spring|pneumatic|engine cylinder|pump|actuator|motor|piston|crankshaft|driving ring|clutch|chain|tread|link)\b/i;
const kindOf = (t: string) => (/sticker/i.test(t) ? null : (MOVERS.exec(t)?.[1].toLowerCase() ?? null));

interface PartStats {
  models: Set<string>; // models it's in
  copies: number;
  looseModels: Set<string>; // models it's loose in
  looseCopies: number;
}
const stats = new Map<string, PartStats>();
const statsOf = (name: string) => {
  if (!stats.has(name)) stats.set(name, { models: new Set(), copies: 0, looseModels: new Set(), looseCopies: 0 });
  return stats.get(name)!;
};

const rows: string[] = [];
let attachedModels = 0;
const files = readdirSync(OMR_DIR).filter((f) => /\.(ldr|mpd)$/i.test(f)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
for (const file of files) {
  const model = file.replace(/\.(ldr|mpd)$/i, '');
  const started = Date.now();
  try {
    // Read with its set's errata, as the check reads it (see src/errata.ts).
    const original = readFileSync(join(OMR_DIR, file), 'utf-8');
    const asIs = () => parseModel(original, (name) => primitives.has(name), piecesOf).parts;
    let asIsParts: ReturnType<typeof asIs> | null = null;
    const { text } = applyErrata(original, readErrata(join(OMR_DIR, file)), false, (n) => (asIsParts ??= asIs())[n]?.name);
    const { parts: read, paths } = parseModel(text, (name) => primitives.has(name), piecesOf);
    // Parts the file brings with it under its own names, read as the library's (see libraryName).
    const parts = markFlexible(read.map((p) => ({ ...p, name: libraryName(p.name, table) })), table);
    const mech = inferMechanism(parts, table, roles, paths, new Set(), false, null, new Set(), touchingFrom((await partShapes(join(OMR_DIR, file), text, parts)).map((s, i) => (parts[i]?.path || parts[i]?.flexible ? [] : s.shape))));
    const loose = new Set(mech.loose);
    parts.forEach((p, i) => {
      const s = statsOf(p.name);
      s.models.add(model);
      s.copies++;
      if (loose.has(i)) {
        s.looseModels.add(model);
        s.looseCopies++;
      }
    });
    const names = new Set(parts.map((p) => p.name));
    const unconnected = [...names].filter((n) => !table.parts[n]?.length && roles[n] !== 'decoration' && roles[n] !== 'air hose' && !table.stickers?.includes(n)).length;
    const unknownMovers = [...names].filter(unchecked).length;
    const stuck = [...names].filter((n) => n in notMovingYet).length;
    const attached = 1 - loose.size / parts.length;
    if (loose.size === 0) attachedModels++;
    rows.push(`| ${model} | ${parts.length} | ${(attached * 100).toFixed(0)}% | ${unconnected} | ${stuck} | ${unknownMovers} | ${mech.joints.length} | ${mech.meshes.length} | ${mech.treads.length} | ${((Date.now() - started) / 1000).toFixed(1)} s |`);
    console.log(`${model}: ${parts.length} parts, ${loose.size} loose`);
  } catch (err) {
    rows.push(`| ${model} | | | | | | | | | error: ${(err as Error).message} |`);
    console.log(`${model}: ${(err as Error).message}`);
  }
}

// The parts ranked by how many models they're in (or loose in), with what Kinebrick knows of them.
const ranked = (keep: (name: string, s: PartStats) => boolean, by: (s: PartStats) => number) =>
  [...stats]
    .filter(([name, s]) => keep(name, s))
    .sort(([, a], [, b]) => by(b) - by(a))
    .slice(0, 60)
    .map(([name, s]) => `| ${name} | ${title(name)} | ${s.models.size} | ${s.copies} | ${s.looseModels.size} | ${s.looseCopies} | ${roles[name] ?? ''} |`);
const partHeader = '| Part | Title | Models | Copies | Loose in models | Loose copies | Role |\n|---|---|---|---|---|---|---|';

// Parts that look like they move but have no role, by kind.
const kinds = new Map<string, { parts: number; models: Set<string> }>();
for (const [name, s] of stats) {
  const kind = kindOf(title(name));
  if (!kind || !unchecked(name)) continue;
  const k = kinds.get(kind) ?? { parts: 0, models: new Set<string>() };
  k.parts++;
  s.models.forEach((m) => k.models.add(m));
  kinds.set(kind, k);
}

const report = `# Kinebrick coverage of the OMR's Technic sets

${files.length} models from the LDraw Official Model Repository, read as the viewer reads a model you open yourself (written by \`npm run scan\`). ${attachedModels} have every part attached.

## Parts with no connection points

They can't connect to anything (stickers and decoration aside).

${partHeader}
${ranked((name) => !table.parts[name]?.length && roles[name] !== 'decoration' && roles[name] !== 'air hose' && !table.stickers?.includes(name), (s) => s.models.size).join('\n')}

## Parts that don't move as they should yet

The parts on data/not-moving-yet.json, which the viewer lists as not moving yet.

| Part | Title | Models | Copies | Loose in models | Loose copies | Doesn't |
|---|---|---|---|---|---|---|
${[...stats].filter(([name]) => name in notMovingYet).sort(([, a], [, b]) => b.models.size - a.models.size).map(([name, s]) => `| ${name} | ${title(name)} | ${s.models.size} | ${s.copies} | ${s.looseModels.size} | ${s.looseCopies} | ${notMovingYet[name]} |`).join('\n')}

## Parts that look like they move, unchecked

No role, and not on data/not-moving-yet.json: Kinebrick takes them for plain structure, which may be right (a steering arm turns on its pins without one) or not. Check each, and give it a role or put it on the list. By kind (from their LDraw titles):

| Kind | Parts | Models |
|---|---|---|
${[...kinds].sort(([, a], [, b]) => b.models.size - a.models.size).map(([kind, k]) => `| ${kind} | ${k.parts} | ${k.models.size} |`).join('\n')}

The parts themselves:

${partHeader}
${ranked(unchecked, (s) => s.models.size).join('\n')}

## Parts most often left loose

${partHeader}
${ranked((_, s) => s.looseCopies > 0, (s) => s.looseModels.size).join('\n')}

## Models

Attached: the share of its parts attached to the rest of it. No connections: parts with no connection points. Not moving yet: parts on data/not-moving-yet.json. Unchecked: parts that look like they move but have no role and aren't on that list. Treads: wheels and tracks on the ground.

| Model | Parts | Attached | No connections | Not moving yet | Unchecked | Joints | Gear meshes | Treads | Time |
|---|---|---|---|---|---|---|---|---|---|
${rows.join('\n')}
`;
writeFileSync(REPORT, report);
console.log(`Wrote ${REPORT}`);
