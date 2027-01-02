import { existsSync, readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { airDriveByLever } from '../src/airDrive.ts';
import { AirPlay } from '../src/airPlay.ts';
import { pairTraces } from '../src/inference/air.ts';
import { Kinematics } from '../src/kinematics.ts';
import { valveLevers } from '../src/valves.ts';
import { loadPinsAsDrawn } from './pins-as-drawn.ts';

// The air's drive (decision 513, B2b's second piece): Kinematics.driveSlides slides the cylinders a
// valve's place drives, together, the cylinders it closes held by their air, each driven one
// dropped and held at its travel's end. Read from the OMR files, which a checkout on GitHub does
// not have.
const ready = (file: string) => existsSync(file) && existsSync('ldraw/parts/4694c04.dat');

async function load(set: string) {
  const d = JSON.parse(readFileSync(`data/sets/${set}.json`, 'utf-8'));
  const { parts, mech } = await loadPinsAsDrawn(d.curated.model);
  const traces = pairTraces(mech.airTraces ?? [], d.curated.airPairings, parts);
  const byLever = airDriveByLever(mech, parts, traces, valveLevers(parts).map((v) => v.casing));
  // The drive for one valve's place, from the model as built: how far each driven slide went, why
  // each stopped, and how far each part's middle moved.
  const drive = (valve: number, place: 'down' | 'up', amount: number) => {
    const r = byLever.get(valve)![place];
    const kin = new Kinematics(mech);
    kin.holdByAir(r.held.map((h) => h.joint));
    const at = () => parts.map((p, i) => new Vector3().setFromMatrixPosition(kin.poses[mech.bodyOf[i]].clone().multiply(p.matrix)));
    const start = at();
    const heldFrom = r.held.map((h) => kin.slideOffset(h.joint));
    const result = kin.driveSlides(r.drives, amount);
    const moved = at().map((p, i) => p.distanceTo(start[i]));
    return { r, kin, result, moved, heldNow: r.held.map((h, i) => Math.abs(kin.slideOffset(h.joint) - heldFrom[i])) };
  };
  return { parts, mech, drive };
}

describe.skipIf(!ready('omr/8049-1 Tractor with Log Loader.mpd'))("the 8049's boom-top cylinder driven", async () => {
  const { mech, drive } = ready('omr/8049-1 Tractor with Log Loader.mpd') ? await load('8049-1') : ({} as Awaited<ReturnType<typeof load>>);
  it('goes out to the end of its stroke with the right valve down, and in to the other end with it up, the post cylinder held', () => {
    for (const place of ['down', 'up'] as const) {
      const { r, kin, result, heldNow } = drive(290, place, 100);
      const j = r.drives[0].joint;
      const range = mech.joints[j].range!;
      expect(result.stopped).toEqual([{ joint: j, why: 'end' }]);
      // At the end its way leads to, and as far as that is.
      const end = r.drives[0].way > 0 ? range[1] : range[0];
      expect(Math.abs(kin.slideOffset(j) - end)).toBeLessThan(1e-2);
      expect(Math.abs(result.went[0] - Math.abs(end))).toBeLessThan(1e-2);
      for (const x of heldNow) expect(x).toBeLessThan(1e-6);
      expect(kin.atLimit()).toBeNull();
      // Held by its air where it stopped.
      expect(kin.airHeldSlides()).toContain(j);
    }
  });
  // Closing the loops after each step moves every part by a hair; the arm's 37 parts move far.
  it('moves the arm, not the tractor: the frame stands still', () => {
    const { moved } = drive(290, 'down', 100);
    const still = moved.filter((x) => x < 0.01).length;
    expect(still).toBeGreaterThan(400);
    expect(Math.max(...moved)).toBeGreaterThan(100);
  });
  // Each step is its first order's 1 LDU, which closing the loops changes by a hair.
  it('goes no further than asked', () => {
    const { result } = drive(290, 'down', 5);
    expect(Math.abs(result.went[0] - 5)).toBeLessThan(0.02);
    expect(result.stopped).toEqual([]);
  });
});

describe.skipIf(!ready('omr/8868-1 Air Tech Claw Rig.mpd'))("the 8868's slew pair driven", async () => {
  const { drive } = ready('omr/8868-1 Air Tech Claw Rig.mpd') ? await load('8868-1') : ({} as Awaited<ReturnType<typeof load>>);
  it('slides both cylinders of the pair together, one out and one in, as far as the first end; the other then stops with it', () => {
    const { r, result } = drive(1952, 'down', 100);
    expect(r.drives.length).toBe(2);
    expect(result.went[0]).toBeGreaterThan(1);
    expect(Math.abs(result.went[0] - result.went[1])).toBeLessThan(1e-3);
    expect(result.stopped.map((s) => s.why).sort()).toEqual(['end', 'stuck']);
  });
});

// The valve's lever (B2b's third piece): its hinge on the casing stops at the down and up places,
// 30 degrees each side of the middle, and a lever let go clicks into the nearest of its three.
describe.skipIf(!ready('omr/8049-1 Tractor with Log Loader.mpd'))("the 8049's valve levers", async () => {
  const { parts, mech } = ready('omr/8049-1 Tractor with Log Loader.mpd') ? await load('8049-1') : ({} as Awaited<ReturnType<typeof load>>);
  const { leverAngleNow, placeAt, valveLevers } = await import('../src/valves.ts');
  const deg = Math.PI / 180;
  it('stop a turn at 30 degrees either way, and click into the place there, as the valve rule reads it', () => {
    for (const v of valveLevers(parts)) {
      const j = mech.joints.findIndex((x) => x.turnPlaces && x.stopParts?.[0] === v.lever);
      expect(j).toBeGreaterThanOrEqual(0);
      expect(mech.joints[j].turnStops!.map((x) => x / deg)).toEqual([expect.closeTo(-30, 6), expect.closeTo(30, 6)]);
      for (const way of [1, -1]) {
        const kin = new Kinematics(mech);
        const turned = kin.turnJoint(j, way, () => kin.atLimit() === null);
        expect(Math.abs(turned)).toBeGreaterThan(29 * deg);
        expect(Math.abs(turned)).toBeLessThanOrEqual(30 * deg + 1e-6);
        kin.snapToPlace(j, () => kin.atLimit() === null);
        expect(Math.abs(kin.revoluteTurn(j))).toBeCloseTo(30 * deg, 6);
        expect(placeAt(v, leverAngleNow(v, parts, mech, (b) => kin.poses[b]))).toBe(way > 0 === mech.joints[j].turnPlaces![0] > 0 ? 'down' : 'up');
      }
      // Let go a few degrees off the middle, it goes back to the middle.
      const kin = new Kinematics(mech);
      kin.turnJoint(j, 8 * deg, () => kin.atLimit() === null);
      kin.snapToPlace(j);
      expect(kin.revoluteTurn(j)).toBeCloseTo(0, 6);
    }
  });
});

// A snapshot restored after a drive puts the air-held slides back as they were with it: a slide the
// drive dropped at its end and held there, held at that end after the restore while the slide was
// back where it began, closed every later step's loops towards the end, and the lever, turned back,
// turned 0 (the worker's restore-after-drive-repro.ts).
describe.skipIf(!ready('omr/8049-1 Tractor with Log Loader.mpd'))('a restore after a drive', async () => {
  const { parts, mech } = ready('omr/8049-1 Tractor with Log Loader.mpd') ? await load('8049-1') : ({} as Awaited<ReturnType<typeof load>>);
  it("lets the 8049's lever turn back as a fresh solver does", async () => {
    const { airDrive } = await import('../src/airDrive.ts');
    const traces = pairTraces(mech.airTraces ?? [], [], parts);
    const kin = new Kinematics(mech);
    kin.holdByAir(airDrive(mech, parts, traces, new Map()).held.map((h) => h.joint));
    const b = mech.bodyOf[507];
    const j = kin.parentLink(b)!.joint;
    const turn = (amount: number) => {
      kin.holdWhatTheDragDoesntNeed(b, () => kin.jointMotion(j) !== null, j);
      const went = kin.turnJoint(j, amount);
      kin.letGoAfterDrag();
      return went;
    };
    const start = kin.snapshot();
    expect(turn(0.52)).toBeCloseTo(0.52, 3);
    const r = airDrive(mech, parts, traces, new Map([[291, 'down' as const]]));
    expect(kin.driveSlides(r.drives, 100).stopped.map((s) => s.why)).toEqual(['end']);
    kin.restore(start);
    expect(turn(-0.52)).toBeCloseTo(-0.52, 3);
  });
});

// Two cylinders on one boom, driven together: the 42080's pair (p1946 and p1949, valve p385). Each
// step closing the loops keeps 72% of the step's first order, at any size; the drive takes such a
// step (the slides went their way) and goes on, where it stopped at once before.
describe.skipIf(!ready('omr/42080-1 Forest Machine.mpd'))("the 42080's boom pair driven", async () => {
  const { mech, drive } = ready('omr/42080-1 Forest Machine.mpd') ? await load('42080-1') : ({} as Awaited<ReturnType<typeof load>>);
  it('goes together to the end of the stroke each way', () => {
    for (const place of ['up', 'down'] as const) {
      const { r, kin, result } = drive(385, place, 200);
      expect(r.drives.length).toBe(2);
      expect(result.stopped.map((s) => s.why)).toEqual(['end', 'end']);
      expect(Math.abs(result.went[0] - result.went[1])).toBeLessThan(1e-3);
      const j = r.drives[0].joint;
      const range = mech.joints[j].range!;
      const end = r.drives[0].way > 0 ? range[1] : range[0];
      expect(Math.abs(kin.slideOffset(j) - end)).toBeLessThan(LEAST);
    }
  });
});
const LEAST = 1 / 64;

// The drive holds still what it doesn't need (see slideDriveMotion): the 42080's single cylinder
// p1421, its valve's lever (p396's) turned to its stop, was refused at every step, each step turning
// the lever a hair past its stop; with the lever held it goes to its end each way.
describe.skipIf(!ready('omr/42080-1 Forest Machine.mpd'))("the 42080's p1421 driven with its lever at the stop", async () => {
  const { parts, mech } = ready('omr/42080-1 Forest Machine.mpd') ? await load('42080-1') : ({} as Awaited<ReturnType<typeof load>>);
  it('goes to the end of its stroke, the lever kept within its stop', async () => {
    const d = JSON.parse(readFileSync('data/sets/42080-1.json', 'utf-8'));
    const traces = pairTraces(mech.airTraces ?? [], d.curated.airPairings, parts);
    const lever = valveLevers(parts).find((v) => v.casing === 396)!;
    const hinge = mech.joints.findIndex((x) => x.turnPlaces && x.stopParts?.[0] === lever.lever);
    for (const place of ['down', 'up'] as const) {
      const kin = new Kinematics(mech);
      const r0 = airDriveByLever(mech, parts, traces, [396]).get(396)!.middle;
      kin.holdByAir(r0.held.map((h) => h.joint));
      const want = mech.joints[hinge].turnPlaces![place === 'down' ? 0 : 2];
      kin.turnJoint(hinge, want, () => kin.atLimit() === null);
      kin.snapToPlace(hinge, () => kin.atLimit() === null);
      const r = airDriveByLever(mech, parts, traces, [396]).get(396)![place];
      kin.holdByAir(r.held.map((h) => h.joint));
      const res = kin.driveSlides(r.drives, 200, () => kin.atLimit() === null);
      expect(res.stopped.map((s) => s.why)).toEqual(['end']);
      expect(res.went[0]).toBeGreaterThan(8);
      expect(kin.atLimit()).toBeNull();
    }
  });
});

// reset() puts back the air as built (see holdByAir): a slide a drive left held at its end is held
// again where it stands as built, and the next motion is not pulled towards the end.
describe.skipIf(!ready('omr/8049-1 Tractor with Log Loader.mpd'))('a reset after a drive', async () => {
  const { drive } = ready('omr/8049-1 Tractor with Log Loader.mpd') ? await load('8049-1') : ({} as Awaited<ReturnType<typeof load>>);
  it("holds the 8049's cylinders where they stand as built", () => {
    const { r, kin } = drive(290, 'down', 100);
    const j = r.drives[0].joint;
    expect(kin.slideOffset(j)).toBeGreaterThan(20);
    kin.reset();
    expect(Math.abs(kin.slideOffset(j))).toBeLessThan(1e-9);
    // Held as given at the start (the post's cylinder; the driven one was not held then), each where
    // it stands as built, so a step that closes the loops leaves them there.
    expect(kin.airHeldSlides().sort()).toEqual(r.held.map((h) => h.joint).sort());
    const s = kin.snapshot();
    expect(s.airHeld!.every(([, at]) => Math.abs(at) < 1e-9)).toBe(true);
  });
});

// A joint that only hangs, the drive aside, is held first (see slideDriveMotion): the 8868's claw
// head hangs on its arm (j116), in a loop only through the claw's own cylinder p3204. Held after
// the faster joints, it couldn't be once five of them were, and the claw driven out swung the head
// up into the arm (fn8, stay-forced). Down, then up from there, it now stays still on the arm.
describe.skipIf(!ready('omr/8868-1 Air Tech Claw Rig.mpd'))("the 8868's claw head, its claw driven", async () => {
  const { parts, mech } = ready('omr/8868-1 Air Tech Claw Rig.mpd') ? await load('8868-1') : ({} as Awaited<ReturnType<typeof load>>);
  it('stays still on its arm, the claw driven down and then up', async () => {
    const d = JSON.parse(readFileSync('data/sets/8868-1.json', 'utf-8'));
    const traces = pairTraces(mech.airTraces ?? [], d.curated.airPairings, parts);
    const valve = valveLevers(parts).find((v) => v.lever === 3361)!.casing;
    const byPlace = airDriveByLever(mech, parts, traces, [valve]).get(valve)!;
    const kin = new Kinematics(mech);
    const [head, arm] = [mech.bodyOf[3207], mech.bodyOf[2831]];
    const relative = () => kin.poses[arm].clone().invert().multiply(kin.poses[head]);
    const start = relative();
    for (const place of ['down', 'up'] as const) {
      const r = byPlace[place];
      kin.holdByAir(r.held.map((h) => h.joint));
      kin.driveSlides(r.drives, 200);
      kin.holdByAir(byPlace.middle.held.map((h) => h.joint));
    }
    const turn = relative().multiply(start.clone().invert());
    const angle = Math.acos(Math.min(1, (turn.elements[0] + turn.elements[5] + turn.elements[10] - 1) / 2));
    expect(angle).toBeLessThan(Math.PI / 180);
  });
});

// The crane's main boom: over a hundred joints move a little as its cylinder goes, and most can be
// held still. What they are is searched for in the first steps, and once a step of the arm moves
// nothing new it is solved with them held, not searched for again.
describe.skipIf(!ready('omr/8110-1 Mercedes-Benz Unimog U 400.mpd'))("the 8110's boom cylinder driven", async () => {
  it('holds the joints it held at the step before, and searches no further once they are found', async () => {
    const { mech } = await load('8110-1');
    const kin = new Kinematics(mech);
    // p2319, the boom's cylinder (47224), in its slide: its valve is fed only once the knob and the
    // lever before it are set, so the slide is named here.
    const joint = mech.joints.findIndex((x) => x.kind === 'slide' && x.range && [x.bodyA, x.bodyB].includes(mech.bodyOf[2319]));
    const drives = [{ joint, way: 1 as const }];
    const inner = kin as unknown as { slideDriveIn: (...a: unknown[]) => number[] | null; driveStill: Map<string, { joints: number[]; movers: Set<number> }> };
    const solve = inner.slideDriveIn.bind(kin);
    let solves = 0;
    inner.slideDriveIn = (...a) => {
      solves++;
      return solve(...a);
    };
    const each: number[] = [];
    for (let step = 0; step < 8; step++) {
      solves = 0;
      expect(kin.driveSlides(drives, 1).went[0]).toBeCloseTo(1, 2);
      each.push(solves);
    }
    // Two a step: with nothing held, and with what was held.
    expect(each.slice(-2)).toEqual([2, 2]);
    const [still] = [...inner.driveStill.values()];
    expect(still.joints.length).toBeGreaterThan(50);
    // Those held stand still in the step's motion; those that move are the arm's, few.
    const motion = kin.slideDriveMotion(drives)!;
    const rate = (j: number) => Math.abs((kin as unknown as { anyJointRate: (m: number[], j: number) => number }).anyJointRate(motion, j));
    for (const j of still.joints) expect(rate(j)).toBeLessThan(1e-3);
    expect(still.movers.size).toBeLessThan(mech.joints.length / 20);
  }, 120_000);
  // Its working set (see driveSets in kinematics.ts): two steps in full, the rest on the few columns the arm
  // moves; and the truck, which the full steps' closing moved a hair more at each, stays put.
  it('is worked in full for two steps, then on the joints it moves, as far as in full, the truck still', async () => {
    const { mech, parts } = await load('8110-1');
    const joint = mech.joints.findIndex((x) => x.kind === 'slide' && x.range && [x.bodyA, x.bodyB].includes(mech.bodyOf[2319]));
    const run = (workingSet: boolean) => {
      const kin = new Kinematics(mech, { workingSet });
      const { airSmall, airFull } = kin.wsStats;
      let went = 0;
      // p2080, a pin in the truck's bed.
      const truck = () => new Vector3().setFromMatrixPosition(kin.poses[mech.bodyOf[2080]].clone().multiply(parts[2080].matrix));
      let afterFull = truck();
      for (let step = 0; step < 6; step++) {
        went += kin.driveSlides([{ joint, way: -1 }], 1).went[0];
        if (step === 1) afterFull = truck();
      }
      const at = parts.map((p, i) => new Vector3().setFromMatrixPosition(kin.poses[mech.bodyOf[i]].clone().multiply(p.matrix)));
      return { went, at, afterFull, small: kin.wsStats.airSmall - airSmall, full: kin.wsStats.airFull - airFull };
    };
    const onSet = run(true);
    const inFull = run(false);
    expect([onSet.small, onSet.full]).toEqual([4, 2]);
    expect([inFull.small, inFull.full]).toEqual([0, 6]);
    expect(onSet.went).toBeCloseTo(inFull.went, 2);
    for (let i = 0; i < parts.length; i++) expect(onSet.at[i].distanceTo(inFull.at[i])).toBeLessThan(0.1);
    // The two full steps' closing moves the truck a hair (0.0003 to 0.0012 LDU); the steps on the set, none.
    expect(onSet.at[2080].distanceTo(onSet.afterFull)).toBeLessThan(1e-9);
    const built = new Vector3().setFromMatrixPosition(parts[2080].matrix);
    expect(onSet.at[2080].distanceTo(built)).toBeLessThan(0.01);
  }, 120_000);
  // A valve's lever put over to and fro: a stroke that goes a way the cylinder has gone before is worked on
  // that way's set from its first step, and searches for nothing. With the joints it holds kept for the last way
  // only, its first two steps were worked in full again at each turn of the lever, 2 to 6 s on this model.
  it('goes a way it has gone before without a step in full', async () => {
    const { mech } = await load('8110-1');
    const joint = mech.joints.findIndex((x) => x.kind === 'slide' && x.range && [x.bodyA, x.bodyB].includes(mech.bodyOf[2319]));
    const kin = new Kinematics(mech);
    const stroke = (way: 1 | -1) => {
      const { airSmall, airFull } = kin.wsStats;
      const { went } = kin.driveSlides([{ joint, way }], 4);
      expect(went[0]).toBeCloseTo(4, 1);
      return [kin.wsStats.airSmall - airSmall, kin.wsStats.airFull - airFull];
    };
    // Each way's first stroke, with two steps in full or more.
    for (const way of [1, -1] as const) expect(stroke(way)[1]).toBeGreaterThan(1);
    expect([stroke(1), stroke(-1), stroke(1)]).toEqual([[4, 0], [4, 0], [4, 0]]);
  }, 120_000);
});

// The backhoe's arm swings free on its slew (p224), and no cylinder of the arm turns it. The last billionth of an LDU
// that rounding leaves between the arm's loops swung it at random in each step, up to 0.0135 radian in a whole drive.
describe.skipIf(!ready('models/8862-Backhoe.mpd'))("the 8862's dipper arm driven", () => {
  it('leaves the slew where it was, driven down and then up', async () => {
    const { mech, drive } = await load('8862-1');
    const { kin, result } = drive(513, 'down', 100);
    const up = kin.driveSlides(drive(513, 'up', 1).r.drives, 200);
    for (const { went } of [result, up]) expect(went.every((w) => Math.abs(w) > 10)).toBe(true);
    const slew = kin.parentLink(mech.bodyOf[224])!.joint;
    expect(Math.abs(kin.jointAngles[slew])).toBeLessThan(1e-5);
  }, 60_000);
});

// Holding a joint leaves another motion, which may move one that stood next to still before (see
// slideDriveMotion): the 8868's loose claw finger turned 10 degrees in place on the page, where the claw was
// switched off 2.3 to 2.7 or 10.5 to 11 LDU from closed and the crane slewed next (found 1 January 2027).
describe.skipIf(!ready('omr/8868-1 Air Tech Claw Rig.mpd'))("the 8868's loose claw finger, the crane slewed", async () => {
  const { parts, mech } = ready('omr/8868-1 Air Tech Claw Rig.mpd') ? await load('8868-1') : ({} as Awaited<ReturnType<typeof load>>);
  it('stays still wherever the claw was switched off, while the slew lever is still turning', () => {
    const d = JSON.parse(readFileSync('data/sets/8868-1.json', 'utf-8'));
    let kin = new Kinematics(mech);
    const joint = (part: number) => kin.parentLink(mech.bodyOf[part])!.joint;
    const [finger, claw, slew] = [joint(3240), joint(3361), joint(3364)];
    const turn = (lever: number, by: number) => {
      kin.holdWhatTheDragDoesntNeed(mech.bodyOf[lever === claw ? 3361 : 3364], () => kin.jointMotion(lever) !== null, lever);
      kin.turnJoint(lever, by);
    };
    const angle = () => kin.revoluteTurn(finger);
    const turned: string[] = [];
    // The claw opened by air, a third of an LDU a frame: 9 to 12 LDU out.
    for (let n = 27; n <= 36; n++) {
      // A new solver each time: what it held in the slew before, it holds again.
      kin = new Kinematics(mech);
      const air = new AirPlay(mech, parts, d.curated.airPairings);
      air.set(kin);
      turn(claw, 0.5236);
      kin.letGoAfterDrag();
      for (let i = 0; i < n; i++) air.frame(kin, 1 / 60);
      turn(claw, -0.5236);
      kin.letGoAfterDrag();
      air.set(kin);
      turn(slew, 0.35);
      const from = angle();
      let went = 0;
      for (let i = 0; i < 10; i++) went += air.frame(kin, 1 / 60);
      kin.letGoAfterDrag();
      expect(went).toBeGreaterThan(1);
      if (Math.abs(angle() - from) > 0.005) turned.push(`${n}: ${(angle() - from).toFixed(3)}`);
    }
    expect(turned).toEqual([]);
  });
});
