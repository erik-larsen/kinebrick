// The proof of the press's holds tried in blocks (Kinematics.holdsInBlocks, the orchestrator's mend (2)
// of 2026-12-10): for each set, its model loaded as the check loads it, and each body a visitor's drag
// pushes (the body the model stands on, and each listed control that has no turning joint of its own)
// pressed as the viewer presses it (holdWhatTheDragDoesntNeed, still possible while the grabbed point
// can move in as many directions as at the press), once with the candidates one by one and once in
// blocks. Says, for each, whether the holds are the same, and the time each took. One line of JSON a
// press, and a count at the end.
//
//   npx tsx scripts/perf/holds-blocks.ts [set …]      (every set in data/sets with none named)
import { readdirSync, readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { Kinematics, MAX_SCRUB, SCRUB_MARGIN } from '../../src/kinematics.ts';
import { pointDirections } from '../../src/push.ts';
import { loadModel } from '../load-model.ts';

const named = process.argv.slice(2);
const sets = named.length ? named : readdirSync('data/sets').filter((f) => /^\d.*\.json$/.test(f)).map((f) => f.replace(/\.json$/, ''));
let same = 0;
let differ = 0;
let failed = 0;
for (const set of sets) {
  const data = JSON.parse(readFileSync(`data/sets/${set}.json`, 'utf-8'));
  const models = new Map<string, number[]>();
  const main: string = data.curated.model;
  models.set(main, []);
  for (const fn of data.curated.functions ?? []) {
    const model: string = fn.model ?? main;
    if (!models.has(model)) models.set(model, []);
    for (const ref of [fn.control ?? []].flat() as string[]) {
      const m = /^p(\d+)/.exec(ref);
      if (m) models.get(model)!.push(Number(m[1]));
    }
  }
  for (const [model, controls] of models) {
    let loaded: Awaited<ReturnType<typeof loadModel>>;
    try {
      loaded = await loadModel(model, model.startsWith('omr/'));
    } catch (e) {
      console.log(JSON.stringify({ set, model, error: String(e).slice(0, 200) }));
      failed++;
      continue;
    }
    const { mech, kin } = loaded;
    const modelScrub = kin.scrub;
    const ground = kin.groundBody();
    const bodies = new Set<number>([ground > 0 ? ground : 0]);
    for (const part of controls) {
      const body = mech.bodyOf[part];
      if (body === undefined) continue;
      const link = kin.parentLink(body);
      if (!link || mech.joints[link.joint].kind !== 'revolute') bodies.add(body);
    }
    for (const body of bodies) {
      // The grabbed point: the body's first part's origin, where it is now.
      const part = mech.bodies[body].parts[0];
      const g = new Vector3().setFromMatrixPosition(loaded.parts[part].matrix).applyMatrix4(kin.poses[body]);
      // As the viewer's press: where the point can't move only for the tyres' scrub, the scrub is
      // raised to what it needs, in whole percent and SCRUB_MARGIN over (allowScrub in main.ts), as
      // often as that helps; both presses from the model's own scrub.
      const press = (blocks: boolean) => {
        kin.letGoAfterDrag();
        kin.scrub = modelScrub;
        Kinematics.holdsInBlocks = blocks;
        const t = performance.now();
        let directions = pointDirections(kin, body, g);
        while (directions === 0 && kin.scrubNeeded !== null) {
          const raised = Math.min(MAX_SCRUB, Math.ceil(kin.scrubNeeded * 100 + SCRUB_MARGIN));
          if (raised < kin.scrubNeeded * 100 || raised <= kin.scrub * 100) break;
          kin.scrub = raised / 100;
          directions = pointDirections(kin, body, g);
        }
        const tHolds = performance.now();
        const trace: number[][] = [];
        const keys = new Map<string, number>();
        let asked = 0;
        let askedMs = 0;
        if (directions > 0) kin.holdWhatTheDragDoesntNeed(body, () => { asked++; const t0 = performance.now(); const ok = pointDirections(kin, body, g) === directions; const dt = performance.now() - t0; askedMs += dt; if (process.env.KB_HOLDS_KEYS) { const dd = (kin as unknown as { drag: { held: Set<number>; heldToFrame: Set<number> } }).drag; const key = [...dd.held].sort((a, b) => a - b).join() + '|' + [...dd.heldToFrame].sort((a, b) => a - b).join(); keys.set(key, (keys.get(key) ?? 0) + 1); } if (process.env.KB_HOLDS_TRACE) trace.push([Math.round(dt), (kin as unknown as { drag: { held: Set<number> } }).drag.held.size, ok ? 1 : 0]); return ok; });
        const ms = performance.now() - t;
        const holdsMs = performance.now() - tHolds;
        const d = (kin as unknown as { drag: { held: Set<number>; heldToFrame: Set<number> } }).drag;
        const holds = { held: [...d.held].sort((a, b) => a - b), toFrame: [...d.heldToFrame].sort((a, b) => a - b), directions };
        if (process.env.KB_HOLDS_TRACE) console.log(JSON.stringify({ blocks, trace }));
        if (process.env.KB_HOLDS_KEYS) console.log(JSON.stringify({ blocks, questions: asked, distinct: keys.size, repeated: asked - keys.size, candidates: (kin as unknown as { order: number[] }).order.length }));
        kin.letGoAfterDrag();
        return { ms: Math.round(ms), holdsMs: Math.round(holdsMs), asked, askedMs: Math.round(askedMs), holds: { ...holds, scrub: kin.scrub } };
      };
      try {
        // KB_HOLDS_ORDER (blocks or one, comma-separated, e.g. blocks,one,one,blocks): the presses in that
        // order, each timed; the first of each kind is compared, and every time is printed.
        const order = (process.env.KB_HOLDS_ORDER ?? 'one,blocks').split(',');
        const runs = order.map((k) => ({ k, r: press(k === 'blocks') }));
        if (order.length > 2) console.log(JSON.stringify({ set, body, times: runs.map(({ k, r }) => [k, r.ms, r.asked]) }));
        const one = runs.find((x) => x.k === 'one')!.r;
        const blocks = runs.find((x) => x.k === 'blocks')!.r;
        const ok = JSON.stringify(one.holds) === JSON.stringify(blocks.holds);
        if (ok) same++;
        else differ++;
        console.log(JSON.stringify({ set, model: model.replace(/^.*\//, ''), body, bodies: mech.bodies.length, same: ok, msOneByOne: one.ms, msBlocks: blocks.ms, holdsMs: [one.holdsMs, blocks.holdsMs], asked: [one.asked, blocks.asked], askedMs: [one.askedMs, blocks.askedMs], held: one.holds.held.length, directions: one.holds.directions, ...(ok ? {} : { oneByOne: one.holds, inBlocks: blocks.holds }) }));
      } catch (e) {
        console.log(JSON.stringify({ set, model, body, error: String(e).slice(0, 200) }));
        failed++;
      }
    }
  }
}
Kinematics.holdsInBlocks = true;
console.log(`same ${same}, differ ${differ}, failed ${failed}`);
