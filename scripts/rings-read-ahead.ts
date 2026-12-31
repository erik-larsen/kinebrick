// Whether the readings that the viewer's helper makes ahead for the driving rings (src/rings-ahead.ts) are those that
// the page needs: each row of the Mechanisms card that shifts a ring is worked here from the model as loaded, its first
// steps and then its control there and back, with the solver, and each time a catch has its ring due at another place
// the parts are placed as the page's readAsBuilt does. Such a reading is met where its key is that of one made ahead.
// The reading itself is not made again to compare: the same key is the same input (scripts/rows-read-ahead.ts compares).
// No part stops another here, so a control may come to a place that the page's own does not.
//   npx tsx scripts/rings-read-ahead.ts [set ...]     every set with a changeover catch, or a ring set by a first step
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { Matrix4 } from 'three';
import { type PartMesh, shapesFrom } from '../src/collisions.ts';
import { joinSetOf } from '../src/joins.ts';
import { Kinematics } from '../src/kinematics.ts';
import { modelSettings, type PlacedPart } from '../src/ldr.ts';
import { inferMechanism, motorRunPart } from '../src/mechanism.ts';
import { panelsOf } from '../src/panel-rows.ts';
import { readingAsked, readingBack, readingKey } from '../src/readings.ts';
import { type RingPlace, ringsAhead, withRings } from '../src/rings-ahead.ts';
import { ShapesNoted, tellShapes } from '../src/shapes-told.ts';
import { catchShifts, findCatches, findSliders, sliderMovedTo } from '../src/shift.ts';
import { keptPivots, loadModel, readParts, touchingFor } from './load-model.ts';
import { partShapes } from './part-shapes.ts';
import { loadAfresh, primitivesAndPieces, startHelper, whole } from './rows-read-ahead.ts';

const json = (file: string) => JSON.parse(readFileSync(file, 'utf-8'));

export async function ringsReadAhead(set: string, file: string) {
  const model: any = await loadModel(file, file.startsWith('omr/'));
  const { table } = model;
  const start: PlacedPart[] = model.parts;
  const sliders0 = findSliders(start, model.mech, table, model.slides);
  const catches0 = findCatches(start, sliders0, model.mech.roles, []);
  const viewer = existsSync(`data/viewer/${set}.json`) ? json(`data/viewer/${set}.json`) : null;
  const rows = [...panelsOf(set, json(`data/sets/${set}.json`), viewer, json('data/holds.json'), json('data/mechanisms.json').kinds, 'all')].filter(([m]) => m === file).flatMap(([, p]) => p.rows);
  const t = performance.now();
  const ahead = ringsAhead(rows, { parts: start, mech: model.mech, table, sliders: sliders0, catches: catches0 });
  const planMs = Math.round(performance.now() - t);
  const keyOf = (parts: PlacedPart[]) => readingKey(parts, [], new Set(), new Set());
  const made = new Set(ahead.map(({ rings }) => keyOf(withRings({ parts: start, table, sliders: sliders0 }, rings))));
  const found: { row: number; needed: number; met: number; missed: string[]; why?: string }[] = [];
  for (const row of rows) {
    let { mech } = model;
    let parts = start;
    let [sliders, catches] = [sliders0, catches0];
    let kin = new Kinematics(mech);
    const needed = new Set<string>();
    const missed: string[] = [];
    const drag = () => {
      const back = kin.poses[0].clone().invert();
      const now = parts.map((p, i) => ({ ...p, matrix: back.clone().multiply(kin.poses[mech.bodyOf[i]]).multiply(p.matrix) }));
      const shifts = catchShifts(now, table, catches);
      if (!shifts.size) return;
      const moves = new Map<number, Matrix4>();
      for (const [ring, to] of shifts) {
        const slider = sliders.find((s) => s.part === ring || s.riders?.includes(ring))!;
        const by = sliderMovedTo(now, table, slider, to).multiply(now[ring].matrix.clone().invert());
        for (const i of slider.riders ?? [ring]) moves.set(i, by);
      }
      const [was, old] = [mech, kin];
      const placed = parts.map((p, i) => {
        if (!moves.has(i)) return p;
        const body = back.clone().multiply(old.poses[was.bodyOf[i]]);
        return { ...p, matrix: body.clone().invert().multiply(moves.get(i)!).multiply(body).multiply(p.matrix) };
      });
      const key = keyOf(placed);
      if (!needed.has(key) && !made.has(key)) missed.push([...shifts].map(([ring, to]) => `p${ring} to ${to}`).join(' and '));
      needed.add(key);
      ({ mech, parts } = model.read(placed));
      kin = new Kinematics(mech);
      sliders = findSliders(parts, mech, table, model.slides);
      catches = findCatches(parts, sliders, mech.roles, catches);
      kin.poseAsRead(was, old.poses, old.jointAngles, new Map());
    };
    // The control turned by `by` in small steps, a ring due shifted after each (`each`) or at the end; how far it went.
    const turn = (part: number, by: number, each: boolean) => {
      let went = 0;
      const steps = Math.ceil(Math.abs(by) / 0.05);
      for (let k = 0; k < steps; k++) {
        const body = mech.bodyOf[motorRunPart(mech, part)];
        const link = kin.parentLink(body);
        if (!link) return 0;
        kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(link.joint) !== null, link.joint);
        const step = kin.turnJoint(link.joint, by / steps);
        kin.letGoAfterDrag();
        went += step;
        if (each) drag();
        if (Math.abs(step) < 1e-6) break;
      }
      if (!each) drag();
      return went;
    };
    let why: string | undefined;
    for (const step of row.first ?? []) {
      if (step.slide || step.place !== undefined || sliders.some((s) => s.part === step.control)) why = 'a first step slides a part or sets a ring';
      else if (!why) turn(step.control, step.by ?? 0, false);
    }
    if (row.paddle) why = 'a paddle clicks the wheel of its catch on';
    // Only a control that can shift a ring is played: the rest take long and read nothing.
    const plays = catches0.some((c) => mech.bodyOf[c.part] === mech.bodyOf[motorRunPart(mech, row.control)] || row.moves.some(([p]) => p === c.part || p === c.ring.part));
    if (!why && !row.shift?.length && plays) {
      const way = (row.way ?? 1) < 0 ? -1 : 1;
      const reach = catches0.some((c) => c.rotary) ? 2 * Math.PI : 0.6;
      const went = turn(row.control, way * reach, true);
      if (reach < 1) turn(row.control, -went - way * reach, true);
      if (reach < 1) turn(row.control, way * reach, true);
    }
    if (needed.size || why) found.push({ row: row.n, needed: needed.size, met: needed.size - missed.length, missed, why });
  }
  return { catches: catches0.length, ahead, planMs, found };
}

// The helper itself (src/pinWorker.ts, as scripts/rows-read-ahead.ts runs it), told of the model and asked as the page
// asks it: the places it answers with, and whether its reading for each of the first `most` is the page's own.
export async function ringsFromHelper(set: string, file: string, load = loadAfresh, most = 2) {
  const { parts, paths, table, text } = readParts(file, true);
  const roles: Record<string, string> = json('data/roles.json');
  const shapes: PartMesh[][] = (await partShapes(file, text, parts)).map((s, i) => (parts[i]?.path || parts[i]?.flexible ? [] : s.shape));
  const built = parts.map((p) => p.matrix);
  const touching = await touchingFor(file, parts, async () => shapes, paths);
  const own = new ShapesNoted(shapesFrom(shapes));
  touching.shapes = own;
  const given = keptPivots(file, parts, table, roles);
  const mech = inferMechanism(parts, table, roles, paths, new Set(), false, given, new Set(), touching);
  const slides = modelSettings(text).slides;
  const sliders = findSliders(parts, mech, table, slides);
  const helper = await startHelper(load);
  let answered: any = null;
  helper.on = (message) => {
    if (!message.need) return void (answered = message);
    helper.send({ touches: [...touching(built, message.need, true)], shapes: message.shapes && tellShapes(message.shapes, own, shapes), retry: message.retry });
  };
  const joinSet = joinSetOf(file);
  const joins = joinSet && existsSync(`data/joins/${joinSet}.json`) ? json(`data/joins/${joinSet}.json`) : null;
  helper.send({ model: { text, ...primitivesAndPieces(text, roles), table, roles, carriers: json('data/carriers.json')[set] ?? null, joins, proposed: false, touches: [], shapes: tellShapes(own.noted(), own, shapes) } });
  const viewer = existsSync(`data/viewer/${set}.json`) ? json(`data/viewer/${set}.json`) : null;
  const rows = [...panelsOf(set, json(`data/sets/${set}.json`), viewer, json('data/holds.json'), json('data/mechanisms.json').kinds, 'all')].filter(([m]) => m === file).flatMap(([, p]) => p.rows);
  helper.send({ rings: rows, reading: readingAsked(parts, paths, new Set(), new Set(), given), slides });
  const places = answered.ringPlaces as RingPlace[];
  const same: boolean[] = [];
  for (const { rings } of places.slice(0, most)) {
    const placed = withRings({ parts, table, sliders }, rings);
    helper.send({ reading: readingAsked(placed, paths, new Set(), new Set(), mech.pivots ?? null), key: 'k' });
    const back = answered.answer && readingBack(answered.answer, paths);
    same.push(back !== null && whole(back) === whole(inferMechanism(placed, table, roles, paths, new Set(), false, mech.pivots ?? null, new Set(), touching)));
  }
  return { places, same };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const wanted = process.argv.slice(2);
  let [sets, needed, met] = [0, 0, 0];
  for (const name of readdirSync('data/sets').filter((f) => f.endsWith('.json'))) {
    const set = name.replace(/\.json$/, '');
    if (wanted.length && !wanted.includes(set)) continue;
    const file = json(`data/sets/${name}`).curated?.model;
    if (!file || !existsSync(file)) continue;
    const r = await ringsReadAhead(set, file);
    if (!r.catches) continue;
    sets++;
    for (const f of r.found) [needed, met] = [needed + f.needed, met + f.met];
    console.log(`${set}: ${r.catches} catches; ${r.ahead.length} made ahead (worked out in ${r.planMs} ms): ${r.ahead.map((a) => `f${a.rows.join('/')} ${[...a.rings].map(([p, to]) => `p${p}@${to}`).join('+')}`).join(', ')}`);
    for (const f of r.found) console.log(`   f${f.row}: ${f.met} of ${f.needed} needed are among them${f.missed.length ? `; missed: ${f.missed.join('; ')}` : ''}${f.why ? ` (not followed: ${f.why})` : ''}`);
  }
  console.log(`${sets} sets with a catch; ${met} of ${needed} readings needed are made ahead`);
}
