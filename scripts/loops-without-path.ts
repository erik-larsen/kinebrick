// Which loops of links (chains and tracks) the viewer can't run round their wheels, and so draws with each link on the body
// it was read with: those on a wheel turn with it and the rest stand still, so the loop comes apart as it runs (the 42055's
// belt of 66 links, 31 December 2026). That is so where no path can be made of its circles (loopLinks in src/paths.ts) and
// where no wheel was found for it (main.ts asks for none then). For every model of a set, as it is loaded:
//
//   npx tsx scripts/loops-without-path.ts 42055-1
//
// For one that has a path, also how far apart neighbouring links stand as built and at the widest as it goes round by 200 LDU
// either way (the third worker's measure): a loop can come apart on a path too.
//
// A line for each loop, and one of JSON for the set, after "JSON ". Nothing is stored. Read as loaded only: a loop can also
// lose its path where its model is read afresh from where its parts have gone.

import { existsSync, readFileSync } from 'node:fs';
import { type Matrix4, Vector3 } from 'three';
import type { Kinematics } from '../src/kinematics.ts';
import type { Mechanism } from '../src/mechanism.ts';
import { motorRunPart } from '../src/mechanism.ts';
import { LoopPath, loopLinks } from '../src/paths.ts';
import { loadModel } from './load-model.ts';
import { modelsOf } from './unread-tracks.ts';

const sets = process.argv.slice(2);
const json = (file: string) => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf-8')) : null);
const working: string[] = json('data/working-sets.json') ?? [];
const round = (x: number) => Math.round(x * 1000) / 1000;
const partsOf = (words: string) => [...words.matchAll(/\bp(\d+)\b/g)].map((m) => Number(m[1]));

// How far a function's controls take the loop as the model is loaded, before any first step, in LDU for 0.05 radian of the
// control; null where no control turns on a joint. A row whose lever must be set first may read 0 here and drive it.
function drives(kin: Kinematics, mech: Mechanism, controls: number[], loop: number): number | null {
  let most: number | null = null;
  for (const part of controls) {
    const body = mech.bodyOf[motorRunPart(mech, part)]; // for a motor, the part that it turns
    const link = body === undefined ? null : kin.parentLink(body);
    if (!link || mech.joints[link.joint].kind !== 'revolute') continue;
    const stood = kin.snapshot();
    const from = kin.loopTravel(loop);
    kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(link.joint) !== null, link.joint);
    kin.turnJoint(link.joint, 0.05);
    most = Math.max(most ?? 0, Math.abs(kin.loopTravel(loop) - from));
    kin.letGoAfterDrag();
    kin.restore(stood);
  }
  return most;
}

// How far apart neighbours stand at the widest, as built and going round; null where the loop has no path. Neighbours in the
// order of the links along the path.
function widest(path: LoopPath, place: (travel: number) => Matrix4[], built: Matrix4[], middle = new Vector3()): { asBuilt: number; goingRound: number; at: number } {
  const order = built.map((m, i) => ({ i, s: path.nearest(middle.clone().applyMatrix4(m)) })).sort((a, b) => a.s - b.s).map(({ i }) => i);
  const gap = (now: Matrix4[]) => {
    const at = order.map((i) => middle.clone().applyMatrix4(now[i]));
    return Math.max(...at.map((p, k) => p.distanceTo(at[(k + 1) % at.length])));
  };
  let [goingRound, at] = [0, 0];
  for (let travel = -200; travel <= 200; travel += 5) {
    const now = gap(place(travel));
    if (now > goingRound) [goingRound, at] = [now, travel];
  }
  return { asBuilt: round(gap(built)), goingRound: round(goingRound), at };
}

for (const set of sets) {
  const { curated } = json(`data/sets/${set}.json`);
  const played = new Map<number, string>((json(`data/panel/${set}.json`)?.functions ?? []).map((f: any) => [f.function, f.verdict]));
  const found: object[] = [];
  for (const model of new Set(modelsOf(curated))) {
    if (!existsSync(model)) {
      console.log(`${set}: ${model} is not here`);
      found.push({ model, missing: true });
      continue;
    }
    const { mech, kin, parts } = await loadModel(model, model.startsWith('omr/'));
    mech.loops.forEach((loop, k) => {
      if (!loop.links.length) return; // a rubber band: drawn by showBands
      const { points, skin, byHand } = loop.path;
      let why: string | null = null;
      if (!loop.wheels.length) why = 'no wheel was found for it';
      else
        try {
          new LoopPath(points);
        } catch (err) {
          why = (err as Error).message;
        }
      // As LoopPath measures them: along the first circle's axis, from its middle.
      const axis = points[0].axis.clone().normalize();
      const outOfPlane = Math.max(...points.map((p) => Math.abs(new Vector3().subVectors(p.center, points[0].center).dot(axis))));
      const askew = Math.max(...points.map((p) => Math.abs(Math.abs(p.axis.dot(axis)) - 1)));
      const built = loop.links.map((i) => parts[i].matrix);
      const place = why ? null : loopLinks(points, built, loop.path.byHand && loop.path.halfWidth !== undefined, loop.path.middle);
      const gaps = place ? widest(new LoopPath(points), place, built, loop.path.middle) : null;
      const wheelBodies = new Set(loop.wheels.map((w) => w.body));
      const onWheels = loop.links.filter((i) => wheelBodies.has(mech.bodyOf[i])).length;
      const treads = mech.treads.flatMap((t, i) => (t.track === k ? [i] : []));
      const its = new Set([...loop.links, ...loop.wheels.flatMap((w) => mech.bodies[w.body].parts)]);
      // Every loop without a path, with the rows that have to do with it; of the others only their measures.
      const rows = !why
        ? []
        : curated.functions.flatMap((fn: any, i: number) => {
            if ((fn.model ?? curated.model) !== model || fn.skip) return [];
            const controls = [fn.control ?? []].flat().flatMap(partsOf);
            const moves = [fn.moves ?? []].flat().flatMap(partsOf);
            const listed = [...controls, ...moves].some((p) => its.has(p));
            let by: number | string | null;
            try {
              by = drives(kin, mech, controls, k);
            } catch (err) {
              by = `threw: ${(err as Error).message}`;
            }
            if (!listed && !by) return [];
            return [{ function: i + 1, listed, turnsIt: typeof by === 'number' ? round(by) : by, card: played.get(i + 1) ?? null, mechanisms: fn.mechanisms }];
          });
      const entry = {
        model, loop: k, links: loop.links.length, first: `p${loop.links[0]} ${parts[loop.links[0]].name}`, skin, byHand: !!byHand, circles: points.length, wheels: loop.wheels.length,
        path: !why, why, gaps, outOfPlane: round(outOfPlane), askew: Number(askew.toExponential(1)), linksOnItsWheels: onWheels,
        track: treads.length > 0, onGround: treads.some((i) => kin.contactTreads.includes(i)), menu: working.some((name) => name.startsWith(`${set} `) || name === set), rows,
      };
      found.push(entry);
      console.log(`${set} loop ${k}: ${entry.links} links from ${entry.first}${entry.byHand ? ', placed by hand' : ''}, ${entry.circles} circles on ${entry.wheels} wheels, ${entry.onGround ? 'on the ground' : entry.track ? 'a track, off the ground' : 'a belt or chain'}: ${why ? `NO PATH: ${why}` : `a path, neighbours up to ${gaps?.asBuilt} LDU apart as built and ${gaps?.goingRound} going round`}; out of plane ${entry.outOfPlane} LDU, askew ${entry.askew}, ${onWheels} links on its wheels' bodies${why ? `; in the menu: ${entry.menu}; rows ${JSON.stringify(rows)}` : ''}`);
    });
  }
  console.log(`JSON ${JSON.stringify({ set, loops: found })}`);
}
