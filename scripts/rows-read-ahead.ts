// Whether a reading that the viewer's helper makes ahead for a row of the Mechanisms card (readRowsAhead in
// src/main.ts) is the one the page would make itself when Play needs it: every row alone, and every row after
// every other, whose pins then hold again but are read as free all the same. The helper is src/pinWorker.ts
// itself, run here with the messages copied as a worker's are. In between the row played before is turned, and
// the key the answer was asked for by must still be the one the press looks for: else it would never be used.
// Then the reading made early (startEarly in src/main.ts): the first row's, by a helper told of no shapes, with
// the pins that turn as loaded taken from the kept file, where the page would start it so; and whether the site's
// list of the models that read early (earlyModels in src/panels-plugin.ts) names the model just then.
// Prints too how long the helper takes: to build its own model, and for each reading, with what it had to ask.
//   npx tsx scripts/rows-read-ahead.ts [set ...]     every set with a row that frees pins, or with a rope
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import type { Carriers } from '../src/carriers.ts';
import { keptFileName, type PartMesh, shapesFrom } from '../src/collisions.ts';
import { pinOf } from '../src/inference/pins.ts';
import { ropesOf } from '../src/inference/ropes.ts';
import { joinSetOf } from '../src/joins.ts';
import { embeddedParts, parseModel } from '../src/ldr.ts';
import { Kinematics } from '../src/kinematics.ts';
import { inferMechanism, type Mechanism, meshNames } from '../src/mechanism.ts';
import { canReadEarly } from '../src/early-helper.ts';
import { drawnDirectly, libraryCopy, piecesLines, piecesRole } from '../src/pack.ts';
import { panelName, panelsOf, rowsToRead } from '../src/panel-rows.ts';
import { panelsPlugin } from '../src/panels-plugin.ts';
import { freedKey } from '../src/pinsKey.ts';
import { readingAsked, readingBack, readingKey } from '../src/readings.ts';
import { ShapesNoted, tellShapes } from '../src/shapes-told.ts';
import type { KeptPivots } from '../src/keptPivots.ts';
import { keptPivots, keptPressPins, readParts, touchingFor } from './load-model.ts';
import { partShapes } from './part-shapes.ts';

// A model from the OMR is read with the whole library's table; one of ours, in models/, as the page's packed files have it.
const fromOmr = (file: string) => file.startsWith('omr/');
const json = (file: string) => JSON.parse(readFileSync(file, 'utf-8'));
export const whole = (mech: Mechanism) => JSON.stringify(mech, (_, v) => (v instanceof Map || v instanceof Set ? [...v] : v));

// The helper's own code, its messages copied both ways as between a page and a worker.
type Helper = { send: (message: unknown) => void; on: (message: any) => void };
// `load`: loads that code afresh, as it keeps the model it was told of.
type Load = () => Promise<unknown>;
const loadAfresh: Load = () => import(`../src/pinWorker.ts?${Math.random()}`);
async function startHelper(load: Load): Promise<Helper> {
  const helper: Helper = { send: () => {}, on: () => {} };
  const self: { onmessage?: (event: { data: unknown }) => void; postMessage: (message: unknown) => void } = { postMessage: (message) => helper.on(structuredClone(message)) };
  (globalThis as any).self = self;
  await load();
  helper.send = (message) => self.onmessage!({ data: structuredClone(message) });
  return helper;
}

// Which files the model's text places are drawn shapes, and which parts are read as their pieces, as the page's
// packer finds them (packModel in src/pack.ts) and as readParts reads them.
function primitivesAndPieces(text: string, roles: Record<string, string>) {
  const [drawn, pieces]: [Set<string>, Record<string, string[]>] = [new Set(json('packed/primitives.json')), json('packed/pieces.json')];
  const embedded = embeddedParts(text);
  const library = (n: string) => ['ldraw/parts/', 'ldraw/p/'].map((dir) => dir + n).filter((f) => existsSync(f)).map((f) => readFileSync(f, 'utf-8'))[0] ?? null;
  const piecesOf = (n: string) => {
    if (!embedded.has(n)) return pieces[n] ?? null;
    const copy = libraryCopy(n, embedded, roles, library);
    const role = piecesRole(n, roles, embedded);
    return copy ? (pieces[copy] ?? null) : role ? piecesLines(role, embedded.get(n)!) : null;
  };
  const [primitives, own]: [Set<string>, Record<string, string[]>] = [new Set(), {}];
  const isPrimitive = (n: string) => drawnDirectly(n, drawn) && !!primitives.add(n);
  parseModel(text, isPrimitive, (n) => {
    const lines = n in own ? own[n] : piecesOf(n);
    if (lines) own[n] = lines;
    return lines;
  });
  return { primitives: [...primitives], pieces: own };
}

// `tell`: whether the helper is told with the model what the page's own reading asked about, as the page does; if
// not, it has to ask for all of it.
export async function rowsReadAhead(set: string, file: string, load = loadAfresh, tell = true) {
  const roles: Record<string, string> = json('data/roles.json');
  const { parts, paths, table, text } = readParts(file, fromOmr(file));
  const shapes: PartMesh[][] = (await partShapes(file, text, parts)).map((s, i) => (parts[i]?.path || parts[i]?.flexible ? [] : s.shape));
  const built = parts.map((p) => p.matrix);
  // As the page has them: the touches from the kept collision pass where there is one, the shapes always.
  const touching = await touchingFor(file, parts, async () => shapes, paths);
  const ownShapes = new ShapesNoted(shapesFrom(shapes));
  touching.shapes = ownShapes;
  const press = keptPressPins(file, parts, table, roles);
  const asLoaded = keptPivots(file, parts, table, roles);
  const given = (pins: Iterable<number>) => (freedKey(pins) ? (press?.pivots[freedKey(pins)] ?? null) : asLoaded);
  // As the page reads: as loaded with no meshes given, and ever after with those as built (see builtMeshes in main.ts).
  const read = (freed: Set<number>, pins: Iterable<number>, lasting: Set<string> | null) => inferMechanism(parts, table, roles, paths, freed, false, given(pins), new Set(), touching, lasting);
  const first = read(new Set(), [], null);
  const lasting = meshNames(first.gears, first.meshes);
  const turnsAsLoaded = first.connections.filter((c) => c.freed).map(pinOf);

  // The helper, told of the model as the page tells it, and answered as the page answers.
  const packed: { primitives: string[]; pieces: Record<string, string[]> } = fromOmr(file) ? primitivesAndPieces(text, roles) : json('packed/models.json')[file.replace(/^.*\/|\.mpd$/g, '')];
  const helper = await startHelper(load);
  let answered: { key: string; answer: { mech: Mechanism; paths: typeof paths } | null } | null = null;
  let [asked, paid] = [0, 0]; // questions the helper had for the page, and the page's time to answer
  helper.on = (message) => {
    if (!message.need) return void (answered = message);
    asked++;
    const t = performance.now();
    const answer = { touches: [...touching(built, message.need, true)], shapes: message.shapes && tellShapes(message.shapes, ownShapes, shapes), retry: message.retry };
    paid += performance.now() - t;
    helper.send(answer);
  };
  const joinSet = joinSetOf(file);
  const joins = joinSet && existsSync(`data/joins/${joinSet}.json`) ? json(`data/joins/${joinSet}.json`) : null;
  const carriers: Carriers = json('data/carriers.json');
  const touches = touching.prepare || !tell ? [] : [...touching(built, parts.map((_, i) => i), true)];
  let t = performance.now();
  helper.send({ model: { text, primitives: packed.primitives, pieces: packed.pieces, table, roles, carriers: fromOmr(file) ? carriers[set] ?? null : null, joins, proposed: false, touches, shapes: tell ? tellShapes(ownShapes.noted(), ownShapes, shapes) : null } });
  const modelMs = performance.now() - t;

  const record = json(`data/sets/${set}.json`);
  const viewer = existsSync(`data/viewer/${set}.json`) ? json(`data/viewer/${set}.json`) : null;
  const rows = [...panelsOf(set, record, viewer, json('data/holds.json'), json('data/mechanisms.json').kinds, 'all')].filter(([model]) => keptFileName(model) === keptFileName(file)).flatMap(([, p]) => p.rows);
  // Each lot alone, then each after each other: what is free by then is the first's.
  const alone = rowsToRead(rows, new Set());
  const cases = [...alone.map((lot) => [[], lot]), ...alone.flatMap((before) => rowsToRead(rows, new Set(before)).map((lot) => [before, lot]))];
  if (!cases.length) cases.push([[], []]); // a rope and no pins: the reading as loaded
  const found: { before: number[]; lot: number[]; same: boolean; key: boolean; ms: number; asked: number; pageMs: number }[] = [];
  const free = (pins: number[]) => (pins.length ? new Set([...pins, ...turnsAsLoaded]) : new Set<number>());
  for (const [before, lot] of cases) {
    const pins = [...before, ...lot];
    const freed = free(pins);
    const key = () => readingKey(parts, paths, freed, new Set(), given(pins));
    const asKey = key();
    [asked, paid, answered] = [0, 0, null];
    t = performance.now();
    helper.send({ reading: readingAsked(parts, paths, freed, new Set(), given(pins), lasting), key: asKey });
    const ms = performance.now() - t;
    const got = answered as unknown as { key: string; answer: { mech: Mechanism; paths: typeof paths } | null } | null;
    t = performance.now();
    const back = got?.answer ? readingBack(got.answer, paths) : null;
    const pageMs = paid + performance.now() - t;
    // The row before is played: up to 12 of its joints turned or slid a little.
    const kin = new Kinematics(before.length ? read(free(before), before, lasting) : first);
    for (let j = 0, turned = 0; j < kin.mech.joints.length && turned < 12; j++) if (kin.jointMotion(j) !== null && Math.abs(kin.turnJoint(j, kin.mech.joints[j].kind === 'slide' ? 2 : 0.3)) > 1e-3) turned++;
    const own = read(freed, pins, lasting);
    found.push({ before, lot, same: back !== null && whole(back) === whole(own), key: key() === asKey, ms: Math.round(ms), asked, pageMs: Math.round(pageMs) });
  }
  t = performance.now();
  helper.send({ ready: true });
  const readyMs = performance.now() - t;
  // The first row's reading, asked for early.
  let early: { same: boolean; key: boolean; asked: number; ms: number } | null = null;
  const keptFile = `data/pivots/${keptFileName(file)}.json`;
  const kept: KeptPivots | null = asLoaded && json(keptFile);
  if (alone.length && !touching.prepare && canReadEarly(kept, paths, roles)) {
    const lot = alone[0];
    const sooner = await startHelper(load);
    let [came, needs]: [{ mech: Mechanism; paths: typeof paths } | null, number] = [null, 0];
    sooner.on = (message) => void (message.need ? needs++ : (came = message.answer));
    t = performance.now();
    sooner.send({ model: { text, primitives: packed.primitives, pieces: packed.pieces, table, roles, carriers: fromOmr(file) ? carriers[set] ?? null : null, joins, proposed: false, touches: [...touching(built, parts.map((_, i) => i), true)], shapes: null } });
    const freed = new Set([...lot, ...kept.pins]);
    const asked = readingKey(parts, paths, freed, new Set(), given(lot));
    sooner.send({ reading: readingAsked(parts, paths, freed, new Set(), given(lot), null), key: 'early' });
    const ms = Math.round(performance.now() - t);
    early = { same: came !== null && whole(readingBack(came, paths)) === whole(read(free(lot), lot, lasting)), key: asked === readingKey(parts, paths, free(lot), new Set(), given(lot)), asked: needs, ms };
  }
  return { ropes: ropesOf(paths, roles).length, early, readyMs: Math.round(readyMs), paths: paths.length, modelMs: Math.round(modelMs), found };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const wanted = process.argv.slice(2);
  const listed: string[] = JSON.parse(/earlyModels = (.*);/.exec((panelsPlugin(process.cwd()).load as any)('\0virtual:panels'))![1]);
  let [models, readings, bad, early] = [0, 0, 0, 0];
  for (const name of readdirSync('data/sets').filter((f) => f.endsWith('.json'))) {
    const set = name.replace(/\.json$/, '');
    if (wanted.length && !wanted.includes(set)) continue;
    const record = json(`data/sets/${name}`);
    const file = record.curated?.model;
    if (!file || !existsSync(file)) continue;
    const frees = (record.generated?.functions ?? []).some((f: any) => f.shiftPressed?.length || f.freedFor?.length);
    if (!wanted.length && !frees && !ropesOf(readParts(file, fromOmr(file)).paths, json('data/roles.json')).length) continue;
    const r = await rowsReadAhead(set, file);
    models++;
    readings += r.found.length;
    bad += r.found.filter((f) => !f.same || !f.key).length;
    if (r.early) early++;
    if (r.early && (!r.early.same || !r.early.key || r.early.asked)) bad++;
    const e = r.early;
    if (listed.includes(panelName(file)) !== !!e) {
      bad++;
      console.log(`${set}: ${e ? 'reads early, and is not' : 'does not read early, and is'} on the site's list`);
    }
    console.log(`${set}: early ${e ? `${e.same ? 'same' : 'DIFFERS'}${e.key ? '' : ', ANOTHER KEY'} (${e.ms} ms with the model, asked ${e.asked})` : 'not started'}`);
    console.log(`${set}: ${r.ropes} ropes, ${r.paths} paths; the model in ${r.modelMs} ms, with all pins free in ${r.readyMs}; ${r.found.map((f) => `${f.before.length ? `${f.before.length} pins before, ` : ''}${f.lot.length} freed: ${f.same ? 'same' : 'DIFFERS'}${f.key ? '' : ', ANOTHER KEY'} (${f.ms} ms, asked ${f.asked}, page ${f.pageMs})`).join('; ')}`);
  }
  console.log(`${models} models, ${readings} readings made ahead and ${early} early: ${bad} differ from the page's own or would not be used`);
  process.exit(bad ? 1 : 0);
}
