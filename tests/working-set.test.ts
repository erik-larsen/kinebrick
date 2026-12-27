import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Matrix4, Vector3 } from 'three';
import { Kinematics, type Options } from '../src/kinematics.ts';
import { holdForPush, pointDirections, pushStep, wayOnJoint } from '../src/push.ts';
import { loadPinsAsDrawn } from './pins-as-drawn.ts';

// A drag's working set where the frame moves (decision 393). The 9397 Logging Truck rolled by a rear
// wheel: its set's ring goes by the tree path between each row's bodies, so the set is a small part
// of the model, where by whole chains it was 424 of 451 columns; and the turn ends where the same
// turn in full ends, within the set's second-order closing. Its front wheel, which doesn't touch the
// ground, goes on a set of its own when the frame clause is left out (wsFrame 'none'), and ends where
// it ends in full. That wheel was a lone joint (decision 632); since the hanging tyre rule (see
// bearHangingTyres) its tyre, drawn 4.7 LDU above the ground, bears on it, so it is no lone joint any
// more, and with the lone set on it still ends where it ends in full (lone joints: lone-joint.test.ts).
// To 2e-9: 1.2e-9 since its first step lets go 13 joints that kept its loops open (see Kinematics.closeLoops),
// 0.65e-9 before.
describe('the working set where the frame moves', () => {
  const truck = 'omr/9397-1 Logging Truck.mpd';
  const turned = async (part: number, options: Partial<Options>) => {
    const loaded = await loadModel(truck, true);
    const kin = new Kinematics(loaded.mech, options);
    kin.scrub = loaded.kin.scrub;
    const body = loaded.mech.bodyOf[part];
    const joint = kin.parentLink(body)!.joint;
    kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
    Kinematics.wsShared.small = 0;
    const went = kin.turnJoint(joint, 0.35);
    return { went, small: Kinematics.wsShared.small, lone: kin.ws?.lone !== undefined, columns: kin.ws?.columns.size ?? 0, poses: kin.poses.flatMap((m) => [...m.elements]) };
  };
  const apart = (a: number[], b: number[]) => Math.max(...a.map((x, i) => Math.abs(x - b[i])));
  it.skipIf(!existsSync(truck))("the 9397's rear wheel, rolled", async () => {
    const set = await turned(1450, {});
    const full = await turned(1450, { workingSet: false });
    expect(set.went).toBeCloseTo(full.went, 12);
    expect(set.small).toBeGreaterThan(5);
    expect(set.columns).toBeLessThan(100);
    expect(apart(set.poses, full.poses)).toBeLessThan(1e-6);
  }, 300_000);
  it.skipIf(!existsSync(truck))("the 9397's front wheel, without the frame clause", async () => {
    const set = await turned(1448, { wsFrame: 'none', loneSet: false });
    const full = await turned(1448, { workingSet: false });
    expect(set.went).toBeCloseTo(full.went, 12);
    expect(set.small).toBeGreaterThan(5);
    expect(apart(set.poses, full.poses)).toBeLessThan(2e-9);
    const lone = await turned(1448, { wsFrame: 'none' });
    expect(lone.lone).toBe(false);
    expect(lone.went).toBeCloseTo(full.went, 12);
    expect(apart(lone.poses, full.poses)).toBeLessThan(2e-9);
  }, 300_000);
});

// A push on the working set (step 7 of decision 378): the 42056 Porsche 911 GT3 RS's front hood, kept
// moving as the viewer's motor pushes a part (runPush in interaction.ts: its holds, then steps of
// 1 LDU, each aimed the way its hinge now carries the point), goes on the set after its first two
// steps and ends where the same push in full ends.
// A turn on the set that ends short is undone and taken again in full, from a drag still under way: a
// contact within its first step is closed in on by halves, as it is without the set. The undoing forgot
// that the drag was under way (see Kinematics.moving), and the turn ended where it began: the 42076's
// function 2 read 0.33 rad where it meets p177 at 0.36.
describe('a turn on the set, taken again in full', () => {
  const truck = 'omr/9397-1 Logging Truck.mpd';
  it.skipIf(!existsSync(truck))('closes in on what stops it, as it does without the set', async () => {
    const loaded = await loadModel(truck, true);
    const body = loaded.mech.bodyOf[1450];
    const met = (workingSet: boolean) => {
      const kin = new Kinematics(loaded.mech, { workingSet });
      kin.scrub = loaded.kin.scrub;
      const joint = kin.parentLink(body)!.joint;
      kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
      for (let i = 0; i < 4; i++) expect(kin.turnJoint(joint, 0.05)).toBeCloseTo(0.05, 9);
      const begun = kin.jointAngles[joint];
      Kinematics.wsShared.small = 0;
      const turned = kin.turnJoint(joint, 0.05, () => Math.abs(kin.jointAngles[joint] - begun) < 0.01);
      return { turned, back: kin.wsStats.fallback.short };
    };
    const set = met(true);
    expect(set.back).toBeGreaterThan(0); // it was taken again
    expect(set.turned).toBeGreaterThan(0.005);
    expect(set.turned).toBeCloseTo(met(false).turned, 6);
  }, 300_000);
});

describe('a push on the working set', () => {
  const porsche = 'omr/42056-1 Porsche 911 GT3 RS.mpd';
  const pushed = async (wsPush: boolean) => {
    const loaded = await loadModel(porsche, true);
    const kin = new Kinematics(loaded.mech, { wsPush });
    kin.scrub = loaded.kin.scrub;
    const part = 2132;
    const body = loaded.mech.bodyOf[part];
    const g = new Vector3().setFromMatrixPosition(loaded.parts[part].matrix).applyMatrix4(kin.poses[body]);
    const grab = g.clone().applyMatrix4(new Matrix4().copy(kin.poses[body]).invert());
    const now = () => grab.clone().applyMatrix4(kin.poses[body]);
    const directions = pointDirections(kin, body, now());
    kin.holdWhatTheDragDoesntNeed(body, () => pointDirections(kin, body, now()) === directions);
    const dir = wayOnJoint(kin, body, now())!;
    Kinematics.wsShared.pushSmall = 0;
    let moved = 0;
    for (let k = 0; k < 20; k++) {
      const way = wayOnJoint(kin, body, now());
      if (way) dir.copy(way.dot(dir) >= 0 ? way : way.negate());
      if (pushStep(kin, body, grab, dir, 1) !== 'moved') break;
      moved++;
    }
    return { moved, onSet: Kinematics.wsShared.pushSmall, poses: kin.poses.flatMap((m) => [...m.elements]) };
  };
  it.skipIf(!existsSync(porsche))("the 42056's front hood", async () => {
    const set = await pushed(true);
    const full = await pushed(false);
    expect(set.moved).toBe(20);
    expect(full.moved).toBe(20);
    expect(set.onSet).toBeGreaterThan(15);
    expect(Math.max(...set.poses.map((x, i) => Math.abs(x - full.poses[i])))).toBeLessThan(1e-9);
  }, 300_000);
});

// A step's motion searched on the wide set (decision 403). The 42004 Mini Backhoe Loader's front
// wheel, turned 1.5 radians: the rear wheels roll at -1.000 of it in full, with the free-parts rule
// in "wheels" (the default since decision 479): all four tyres on the ground are 54 LDU, so rolling
// straight is -1.000. With the rule off they rolled at -1.106, the model swinging a little as it rolls
// (decision 480); since the far tyre rule (see Slip.far in tyres.ts) the front unit's tyres, 80 LDU
// ahead of the turntable it swings on, keep that swing out, and they roll at -1.000 with it off too. Searched on the set alone (W and a
// ring of one joint), they turned at -1.007 with the rule off and the model ended 18.5 LDU from where
// full has it; searched on W and the whole-chain ring, it ends where full does.
// A push's set is made from its motion, not from what the step's closing moved (see setFromPush): the
// 8110's rear axle beam p608, pushed with the model off the floor, moves some 40 of 728 columns. Its set
// held 720, and a step on it took as long as in full.
describe("a push on the 8110's axle", () => {
  const unimog = 'omr/8110-1 Mercedes-Benz Unimog U 400.mpd';
  it.skipIf(!existsSync(unimog))('goes on the columns it moves, searched on those and their ring, and ends where it ends in full', async () => {
    const loaded = await loadPinsAsDrawn(unimog);
    const run = (workingSet: boolean) => {
      const kin = new Kinematics(loaded.mech, { lifted: true, freeParts: 'wheels', workingSet });
      const body = loaded.mech.bodyOf[608];
      const grab = new Vector3().setFromMatrixPosition(loaded.parts[608].matrix);
      holdForPush(kin, body, grab.clone());
      const dir = wayOnJoint(kin, body, grab)!;
      const { pushSmall, pushFull } = Kinematics.wsShared;
      for (let i = 0; i < 6; i++) expect(pushStep(kin, body, grab, dir, 1, () => kin.atLimit() === null)).toBe('moved');
      const at = loaded.parts.map((p, i) => new Vector3().setFromMatrixPosition(kin.poses[loaded.mech.bodyOf[i]].clone().multiply(p.matrix)));
      return { at, ws: kin.ws, small: Kinematics.wsShared.pushSmall - pushSmall, full: Kinematics.wsShared.pushFull - pushFull };
    };
    const set = run(true);
    const full = run(false);
    expect([set.small, set.full]).toEqual([4, 2]);
    expect(set.ws!.columns.size).toBeLessThan(150);
    // The narrow search still stands: at each step both were asked, it chose as the wide one did.
    expect(set.ws!.narrow!.columns.size).toBeLessThan(set.ws!.search!.size / 2);
    expect(set.ws!.narrow!.push).not.toBeNull();
    for (let i = 0; i < set.at.length; i++) expect(set.at[i].distanceTo(full.at[i])).toBeLessThan(1e-4);
  }, 300_000);
});

describe("the working set's wide search", () => {
  const backhoe = 'omr/42004-1 Mini Backhoe.mpd';
  const rolled = async (workingSet: boolean, freeParts: Options['freeParts'] = 'wheels') => {
    const loaded = await loadModel(backhoe, true);
    const kin = new Kinematics(loaded.mech, { workingSet, freeParts });
    kin.scrub = loaded.kin.scrub;
    const wheel = (part: number) => kin.parentLink(loaded.mech.bodyOf[part])!.joint;
    const joint = wheel(234);
    kin.holdWhatTheDragDoesntNeed(loaded.mech.bodyOf[234], () => kin.jointMotion(joint) !== null, joint);
    Kinematics.wsShared.small = 0;
    const went = kin.turnJoint(joint, 1.5);
    return { went, small: Kinematics.wsShared.small, rear: kin.jointAngles[wheel(238)], poses: kin.poses.flatMap((m) => [...m.elements]) };
  };
  it.skipIf(!existsSync(backhoe))("the 42004's wheels roll as in full", async () => {
    const set = await rolled(true);
    const full = await rolled(false);
    expect(set.small).toBeGreaterThan(5);
    expect(full.rear / full.went).toBeCloseTo(-1.0, 3);
    const off = await rolled(false, 'off');
    expect(off.rear / off.went).toBeCloseTo(-1.0, 3);
    expect(set.rear).toBeCloseTo(full.rear, 9);
    const apart = Math.max(...set.poses.map((x, i) => Math.abs(x - full.poses[i])));
    expect(apart).toBeLessThan(1e-9);
  }, 300_000);
});

// A set kept from one drag for the next of the same control (see keptSets), made at one step size, place or
// way and used at another. The 42066's landing gear, folded, first lifts its tyres off the ground by more of
// what they travel than counts as standing, so the plane rolls on it, 0.30 LDU at steps of 2 degrees, and from
// 0.09 radian by less, and the plane stands. The set made from there on, kept for the next drag, held no column of the plane's:
// turned again from the same place, the plane stood still (0.31 LDU off at 2 degrees, 1.44 at 45), and
// turned the other way, 4.83 LDU off.
describe('a kept working set', () => {
  const race = 'omr/42066-1 Air Race Jet.mpd';
  it.skipIf(!existsSync(race))("made by one turn of the 42066's landing gear, takes another as with none kept", async () => {
    const loaded = await loadModel(race, true);
    const { mech, parts } = loaded;
    const turned = (keptSets: boolean, turns: [number, number][]) => {
      const kin = new Kinematics(mech, { keptSets });
      kin.scrub = loaded.kin.scrub;
      const body = mech.bodyOf[1116];
      const joint = kin.parentLink(body)!.joint;
      const start = kin.snapshot();
      return turns.map(([by, degrees]) => {
        kin.restore(start);
        const step = (degrees * Math.PI) / 180;
        kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
        for (let went = 0; went < Math.abs(by) - 1e-9; went += step) {
          const next = Math.sign(by) * Math.min(step, Math.abs(by) - went);
          expect(kin.turnJoint(joint, next, undefined, step + 1e-9)).toBeCloseTo(next, 9);
        }
        kin.letGoAfterDrag();
        return parts.map((p, i) => new Vector3().setFromMatrixPosition(p.matrix).applyMatrix4(kin.poses[mech.bodyOf[i]]));
      });
    };
    const turns: [number, number][] = [[1.5, 2], [1.5, 2], [1.5, 45], [1.5, 2], [-1.5, 2], [1.5, 2]];
    const taken = Kinematics.wsShared.kept;
    const kept = turned(true, turns);
    expect(Kinematics.wsShared.kept - taken).toBeGreaterThan(3);
    const none = turned(false, turns);
    turns.forEach((_, k) => expect(Math.max(...kept[k].map((at, i) => at.distanceTo(none[k][i])))).toBeLessThan(1e-3));
  }, 300_000);
});
