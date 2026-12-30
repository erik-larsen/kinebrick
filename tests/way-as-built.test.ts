import { existsSync } from 'node:fs';
import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { goesHomeSteps, holesInLineSteps, uprightSteps, workFirst } from '../src/first-steps.ts';
import { runSteps, turnFar } from '../src/pieces.ts';
import { hungOn, otherWayRound, wayOf, waysAsBuilt } from '../src/way-as-built.ts';

// The sign of a list's first step is read on the model as built (see way-as-built.ts).
describe('which way a joint turns a part', () => {
  const [low, high] = [new Vector3(0, 0, 0), new Vector3(0, 0, 10)];
  const way = (joint: { from: Vector3; to: Vector3; bodyA: number; bodyB: number }, place = new Matrix4(), pose = new Matrix4()) => wayOf({ joints: [joint] } as any, 0, 1, pose, place);
  const built = way({ from: low, to: high, bodyA: 0, bodyB: 1 });

  it('turns round where the part is the first body instead of the second, or the line runs back, and not where both are so', () => {
    expect(otherWayRound(built, way({ from: low, to: high, bodyA: 1, bodyB: 0 }))).toBe(true);
    expect(otherWayRound(built, way({ from: high, to: low, bodyA: 0, bodyB: 1 }))).toBe(true);
    expect(otherWayRound(built, way({ from: high, to: low, bodyA: 1, bodyB: 0 }))).toBe(false);
  });

  it('is the same wherever the part has been carried or turned to', () => {
    const moved = new Matrix4().makeRotationAxis(new Vector3(1, 2, -1).normalize(), 1.3).setPosition(30, -8, 5);
    expect(way({ from: low, to: high, bodyA: 0, bodyB: 1 }, moved, moved).distanceTo(built)).toBeLessThan(1e-9);
  });

  it('is not compared where the part now turns about another line, or hung on nothing as built', () => {
    expect(otherWayRound(built, way({ from: low, to: new Vector3(10, 0, 0), bodyA: 1, bodyB: 0 }))).toBe(false);
    expect(otherWayRound(null, built)).toBe(false);
  });
});

// The 42077's bonnet (its function 5): the nose flap p813 is tipped from it first. The pins p793 and p809, which let the
// bonnet go, are freed after that step by the page and before it by the check, and by a hand's Shift at any time.
const car = 'omr/42077-1 Rally Car.mpd';
it.skipIf(!existsSync(car) || !existsSync('ldraw/parts'))("the 42077's nose flap is tipped the same way before its pins are freed and after", async () => {
  const { parts, mech, kin, read } = await loadModel(car, true);
  const [FLAP, HOOD] = [813, 697];
  const hung = hungOn(mech, kin);
  const wayAsBuilt = waysAsBuilt(parts, () => hung);
  const viewer = (now: { mech: typeof mech; kin: typeof kin }, asBuilt = true) => {
    const matrices = () => parts.map((p, i) => now.kin.poses[now.mech.bodyOf[i]].clone().multiply(p.matrix));
    return {
      ...now, matrices, turnedHome: new Set<number>(), ...(asBuilt ? { wayAsBuilt } : {}),
      setup: { camera: { position: new Vector3() }, blockedBy: () => null, onDragEnded: () => {} },
      interaction: {
        *turnPartSteps(part: number, turn: number, _from: unknown, slice: number) {
          const body = now.mech.bodyOf[part];
          const { joint } = now.kin.parentLink(body)!;
          now.kin.holdWhatTheDragDoesntNeed(body, () => now.kin.jointMotion(joint) !== null, joint);
          yield* turnFar(now.kin, joint, turn, () => true, slice, matrices);
          now.kin.letGoAfterDrag();
        },
      },
    };
  };
  // The flap as it stands against p697, which it meets where it is tipped to the bonnet, after the step `by`.
  const tipped = (now: { mech: typeof mech; kin: typeof kin }, by: number, asBuilt = true) => {
    const k = viewer(now, asBuilt);
    expect(workFirst(k, FLAP, by, null).went).toBeCloseTo(0.35, 6);
    const at = k.matrices();
    return at[HOOD].clone().invert().multiply(at[FLAP]).elements;
  };
  const freed = () => read(parts, new Set([793, 809]));
  const off = (a: number[], b: number[]) => Math.max(...a.map((x, i) => Math.abs(x - b[i])));
  const first = tipped(read(parts), 0.35);
  expect(off(tipped(freed(), 0.35), first)).toBeLessThan(1e-3);
  // The sign taken as the joint now has it, as it was: the other way round.
  expect(off(tipped(freed(), 0.35, false), first)).toBeGreaterThan(1);
  expect(off(tipped(freed(), -0.35, false), first)).toBeLessThan(1e-3);
  // Whole turns read on the joint as it now is are not turned round: a part put upright (uprightSteps, and
  // holesInLineSteps by the same) goes to the nearest whole turn, not to as many the other way.
  const round = freed();
  const k = viewer(round);
  const { joint } = round.kin.parentLink(round.mech.bodyOf[FLAP])!;
  for (const way of [1, -1]) {
    runSteps(turnFar(round.kin, joint, way * (2 * Math.PI + 0.3) - round.kin.jointAngles[joint], () => true, Infinity, k.matrices));
    expect(round.kin.jointAngles[joint]).toBeCloseTo(way * (2 * Math.PI + 0.3), 3);
    runSteps(uprightSteps(k, FLAP, Infinity));
    expect(round.kin.jointAngles[joint]).toBeCloseTo(way * 2 * Math.PI, 3);
  }

  // So does the flap as a row's own control, turned back for the holes of a part that goes back beside it: here for a
  // stand-in, a hole of the bonnet's 20 LDU off the flap's hinge.
  const own = mech.bodyOf[FLAP];
  const beside = parts.findIndex((_, i) => mech.joints.some((j) => (j.bodyA === own && j.bodyB === mech.bodyOf[i]) || (j.bodyB === own && j.bodyA === mech.bodyOf[i])));
  const aside = (v: Vector3, j: { from: Vector3; to: Vector3 }) => v.clone().add(new Vector3(1, 2, 3).cross(j.to.clone().sub(j.from)).normalize().multiplyScalar(20));
  const loaded = { ...mech, joints: mech.joints.map((j) => (j.bodyA === own || j.bodyB === own ? { ...j, from: aside(j.from, j), to: aside(j.to, j) } : j)) } as typeof mech;
  for (const way of [1, -1]) {
    runSteps(turnFar(round.kin, joint, way * (2 * Math.PI + 0.3) - round.kin.jointAngles[joint], () => true, Infinity, k.matrices));
    expect(runSteps(holesInLineSteps({ ...k, parts }, loaded, beside, [FLAP], [], Infinity))).toBe(null);
    expect(round.kin.jointAngles[joint]).toBeCloseTo(way * 2 * Math.PI, 3);
  }

  // And a part that goes out again to where it stood, to let a control past (goesHomeSteps), goes out the way it had come
  // from. The stand-in's stops: the flap comes no nearer than 0.15 while the gear p60 is off its place, and that gear
  // does not turn while the flap is nearer than 0.25.
  const GEAR = 60;
  const car2 = freed();
  const flapJoint = car2.kin.parentLink(car2.mech.bodyOf[FLAP])!.joint;
  const gearJoint = car2.kin.parentLink(car2.mech.bodyOf[GEAR])!.joint;
  const [flapAt, gearAt] = [flapJoint, gearJoint].map((j) => () => Math.abs(car2.kin.jointAngles[j]));
  const v = viewer(car2);
  const stops = () => ((gearAt() > 0.01 && flapAt() < 0.15) || (gearAt() > 0.01 && gearAt() < 0.49 && flapAt() < 0.25) ? [GEAR, FLAP] : null);
  let furthest = 0;
  const barred = {
    ...v, setup: { ...v.setup, blockedBy: stops },
    interaction: {
      *turnPartSteps(part: number, turn: number, _from: unknown, slice: number) {
        const body = car2.mech.bodyOf[part];
        const { joint: j } = car2.kin.parentLink(body)!;
        car2.kin.holdWhatTheDragDoesntNeed(body, () => car2.kin.jointMotion(j) !== null, j);
        yield* turnFar(car2.kin, j, turn, () => stops() === null, slice, v.matrices);
        car2.kin.letGoAfterDrag();
        furthest = Math.max(furthest, flapAt());
      },
    },
  };
  runSteps(v.interaction.turnPartSteps(FLAP, 0.3, null, Infinity));
  runSteps(v.interaction.turnPartSteps(GEAR, 0.5, null, Infinity));
  expect([flapAt(), gearAt()].map((x) => Math.round(x * 100))).toEqual([30, 50]);
  expect(runSteps(goesHomeSteps(barred, FLAP, [GEAR], [], Infinity))).toBe(null);
  expect([...barred.turnedHome]).toEqual([GEAR]); // told to who asks what the page itself turned home
  expect(flapAt()).toBeLessThan(0.02);
  expect(gearAt()).toBeLessThan(0.02);
  // (Asked out the wrong way, it is barred, and the knob's second try takes it twice as far as it had stood.)
  expect(furthest).toBeCloseTo(0.3, 3);

  // The same where the end of its first try reads the mechanism afresh, and the flap's joint then runs the other way:
  // here from the reading with the pins in to the one with them freed, both moved to the same place.
  const readings = [read(parts), freed()];
  const jointsIn = readings.map((r) => [FLAP, GEAR].map((p) => r.kin.parentLink(r.mech.bodyOf[p])!.joint));
  let at = 0;
  const angle = (i: number) => {
    const { kin: q } = readings[at];
    const j = jointsIn[at][i];
    return Math.abs(q.jointAngles[j]);
  };
  const meets = () => ((angle(1) > 0.01 && angle(0) < 0.15) || (angle(1) > 0.01 && angle(1) < 0.49 && angle(0) < 0.25) ? [GEAR, FLAP] : null);
  const place = () => parts.map((p, i) => readings[at].kin.poses[readings[at].mech.bodyOf[i]].clone().multiply(p.matrix));
  const turnIt = function* (part: number, turn: number, _from: unknown, slice: number): Generator<void, void> {
    const { mech: m, kin: q } = readings[at];
    const { joint: j } = q.parentLink(m.bodyOf[part])!;
    q.holdWhatTheDragDoesntNeed(m.bodyOf[part], () => q.jointMotion(j) !== null, j);
    yield* turnFar(q, j, turn, () => meets() === null, slice, place);
    q.letGoAfterDrag();
    out = Math.max(out, angle(0));
  };
  let out = 0;
  const flapStands = () => place()[HOOD].clone().invert().multiply(place()[FLAP]).elements;
  runSteps(turnIt(FLAP, 0.3, null, Infinity));
  runSteps(turnIt(GEAR, 0.5, null, Infinity));
  const stood = flapStands();
  at = 1;
  // Turned round: the one's 0.3 is the other's -0.3.
  runSteps(turnIt(FLAP, -0.3, null, Infinity));
  runSteps(turnIt(GEAR, 0.5, null, Infinity));
  expect(off(flapStands(), stood)).toBeLessThan(0.05);
  at = 0;
  const afresh = {
    turnedHome: new Set<number>(),
    get mech() { return readings[at].mech; }, get kin() { return readings[at].kin; }, matrices: place, wayAsBuilt,
    setup: {
      camera: { position: new Vector3() }, blockedBy: meets,
      onDragEnded: () => {
        if (at) return;
        const stands = angle(0);
        at = 1;
        const { kin: q } = readings[1];
        const j = jointsIn[1][0];
        runSteps(turnFar(q, j, -stands - q.jointAngles[j], () => true, Infinity, place));
      },
    },
    interaction: { turnPartSteps: turnIt },
  };
  out = 0;
  expect(runSteps(goesHomeSteps(afresh, FLAP, [GEAR], [], Infinity))).toBe(null);
  expect([at, angle(0) < 0.02, angle(1) < 0.02]).toEqual([1, true, true]);
  expect(out).toBeCloseTo(0.3, 3);

  // And the second try of a row's own control, turned back for the holes of the part beside it (controlHomeSteps): barred
  // short of the nearest whole turn, it goes on to the next one the other way round, where the end of the first try read
  // the mechanism afresh with the joint running the other way too. The stand-in's stop: the flap, one turn and 0.3 out,
  // comes no nearer than 0.15 to one whole turn.
  const again = [read(parts), freed()];
  const hinge = again.map((r) => r.kin.parentLink(r.mech.bodyOf[FLAP])!.joint);
  let reading = 0;
  // The flap's angle, counted as built.
  const turnedAsBuilt = () => {
    const { kin: q } = again[reading];
    const j = hinge[reading];
    return (reading ? -1 : 1) * q.jointAngles[j];
  };
  const stop = () => (turnedAsBuilt() < 2 * Math.PI + 0.15 ? [GEAR, FLAP] : null);
  const stands = () => parts.map((p, i) => again[reading].kin.poses[again[reading].mech.bodyOf[i]].clone().multiply(p.matrix));
  const turnTo = (angle: number) => {
    const { kin: q } = again[reading];
    const j = hinge[reading];
    runSteps(turnFar(q, j, (reading ? -1 : 1) * angle - q.jointAngles[j], () => true, Infinity, stands));
  };
  let tries = 0;
  const control = {
    turnedHome: new Set<number>(),
    get mech() { return again[reading].mech; }, get kin() { return again[reading].kin; }, matrices: stands, parts, wayAsBuilt,
    setup: {
      camera: { position: new Vector3() }, blockedBy: stop,
      onDragEnded: () => {
        tries++;
        if (reading) return;
        const angle = turnedAsBuilt();
        expect(angle - 2 * Math.PI).toBeGreaterThan(0.149);
        expect(angle - 2 * Math.PI).toBeLessThan(0.2);
        reading = 1;
        turnTo(angle);
      },
    },
    interaction: {
      *turnPartSteps(part: number, turn: number, _from: unknown, slice: number): Generator<void, void> {
        const { mech: m, kin: q } = again[reading];
        const { joint: j } = q.parentLink(m.bodyOf[part])!;
        q.holdWhatTheDragDoesntNeed(m.bodyOf[part], () => q.jointMotion(j) !== null, j);
        yield* turnFar(q, j, turn, () => stop() === null, slice, stands);
        q.letGoAfterDrag();
      },
    },
  };
  turnTo(2 * Math.PI + 0.3);
  expect(turnedAsBuilt()).toBeCloseTo(2 * Math.PI + 0.3, 3);
  expect(runSteps(holesInLineSteps(control, loaded, beside, [FLAP], [], Infinity))).toBe(null);
  expect([tries, reading]).toEqual([2, 1]);
  expect(turnedAsBuilt()).toBeCloseTo(4 * Math.PI, 3);
}, 120_000);
