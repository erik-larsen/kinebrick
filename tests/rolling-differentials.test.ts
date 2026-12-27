import { existsSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';
import { pushStep, rollsAlong } from '../src/push.ts';

// Decision 746: the reading names each differential's planet gears (Mechanism.differentials), and a
// push that rolls the model on its standing body holds no part of a differential (its planets, side
// gears or casing); a hand on a single part still may.

const unimog = 'omr/8110-1 Mercedes-Benz Unimog U 400.mpd';
const towTruck = 'omr/42070-1 6x6 All Terrain Tow Truck.mpd';

describe('a rolling push leaves the differentials free', () => {
  it.skipIf(!existsSync(unimog) || !existsSync('ldraw/parts'))("the 8110's three differentials, and its rolling push", async () => {
    const m = await loadModel(unimog, true);
    const planets = (m.mech.differentials ?? []).map((d) => d.satellites.map((b) => m.mech.bodies[b].parts.join('+')).join(','));
    // The centre one at the gearbox (p8), the rear (p591) and the front (p970), each a 12 tooth bevel.
    expect(planets.sort()).toEqual(['591', '8', '970']);
    const kin = new Kinematics(m.mech, { lifted: false });
    const body = kin.standingBody(0);
    const tread = m.mech.treads[kin.contactTreads[0]];
    const forward = new Vector3(0, 1, 0).cross(tread.axis.clone().transformDirection(kin.poses[tread.body])).normalize();
    const grab = new Vector3().setFromMatrixPosition(m.parts[m.mech.bodies[body].parts[0]].matrix);
    kin.holdWhatTheDragDoesntNeed(body, () => rollsAlong(kin, body, grab, forward));
    for (const d of m.mech.differentials ?? []) for (const b of [d.casing, ...d.sides, ...d.satellites]) expect(kin.drag.held.has(b)).toBe(false);
  });

  // With its differentials free, the 42070's drive shaft on its swing arm was held before its rear
  // walking beams, which then couldn't be, swung in the push and met a beam after 23 LDU. A rolling
  // push holds the loops first.
  it.skipIf(!existsSync(towTruck) || !existsSync('ldraw/parts'))("the 42070's walking beams are held in its rolling push", async () => {
    const m = await loadModel(towTruck, true);
    const kin = new Kinematics(m.mech, { lifted: false });
    const body = kin.standingBody(0);
    const tread = m.mech.treads[kin.contactTreads[0]];
    const forward = new Vector3(0, 1, 0).cross(tread.axis.clone().transformDirection(kin.poses[tread.body])).normalize();
    const grab = new Vector3().setFromMatrixPosition(m.parts[m.mech.bodies[body].parts[0]].matrix);
    kin.holdWhatTheDragDoesntNeed(body, () => rollsAlong(kin, body, grab, forward));
    // The rear walking beams (p503, p506) hang by two long pins, bodies 84 and 85 at 2026-12-15. The pins can
    // only spin in place, so every drag holds them as loose pins (see Drag.loosePins), and the push
    // needn't.
    const pins = [84, 85].map((b) => m.mech.bodies[b].parts);
    expect(pins.map((parts) => parts.map((p) => m.parts[p].name))).toEqual([['32556.dat'], ['32556.dat']]);
    for (const b of [84, 85]) expect(kin.drag.held.has(b) || kin.drag.loosePins.includes(b)).toBe(true);
    // And the beams and the arm between them (p541) stand still on the frame for 40 LDU: in the fault the
    // arm swung 12 degrees and took p506 12 LDU along, till it met p503 after 22.
    const beams = [503, 506, 541].map((p) => m.mech.bodyOf[p]);
    const onFrame = () => beams.flatMap((b) => kin.poses[body].clone().invert().multiply(kin.poses[b]).elements);
    const before = onFrame();
    for (let i = 0; i < 20; i++) expect(pushStep(kin, body, grab, forward, 2)).toBe('moved');
    expect(Math.max(...onFrame().map((x, i) => Math.abs(x - before[i])))).toBeLessThan(0.01);
  });
});
