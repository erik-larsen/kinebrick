import { existsSync } from 'node:fs';
import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { PlacedPart } from '../src/ldr.ts';
import type { Connection } from '../src/mechanism.ts';
import { slidingOnAxles, slidingOnParallelAxles } from '../src/inference/axleSlides.ts';
import type { WorldCylinder } from '../src/inference/shared.ts';
import { Kinematics } from '../src/kinematics.ts';
import { loadModel } from '../scripts/load-model.ts';

// Parts that slide along the axles they turn on (src/inference/axleSlides.ts).

const X = new Vector3(1, 0, 0);
const Y = new Vector3(0, 1, 0);
// An axle or a round hole along `dir`, from `lo` to `hi` along it, on the line through `at`.
const cylinder = (part: number, gender: 'M' | 'F', dir: Vector3, at: Vector3, lo: number, hi: number): WorldCylinder => ({ part, gender, caps: 'none', start: at.clone().addScaledVector(dir, lo), dir: dir.clone(), secs: [{ shape: gender === 'M' ? 'A' : 'R', radius: 6, length: hi - lo }] }) as unknown as WorldCylinder;
const hinge = (male: number, female: number, dir: Vector3, at: Vector3, lo: number, hi: number): Connection => ({ male, female, kind: 'revolute', from: at.clone().addScaledVector(dir, lo), to: at.clone().addScaledVector(dir, hi) });

describe('a part on two axles that cross', () => {
  // Parts: 0 an axle along x; 1 an axle along y, 40 LDU beside it; 2 the part on both; 3 and 4 the
  // frame's hole for each axle.
  const roles = ['axle', 'axle', 'structure', 'structure', 'structure'];
  const bodyOf = [1, 2, 3, 0, 0];
  const O = new Vector3();
  const beside = new Vector3(0, 0, 40);
  const cyls = [cylinder(0, 'M', X, O, -100, 100), cylinder(1, 'M', Y, beside, -100, 100), cylinder(2, 'F', X, O, -10, 10), cylinder(2, 'F', Y, beside, -10, 10), cylinder(3, 'F', X, O, 60, 80), cylinder(4, 'F', Y, beside, 60, 80)];
  const read = (order: WorldCylinder[]) => {
    const connections = [hinge(0, 2, X, O, -8, 8), hinge(1, 2, Y, beside, -8, 8), hinge(0, 3, X, O, 62, 78), hinge(1, 4, Y, beside, 62, 78)];
    slidingOnAxles([], roles, order, connections, bodyOf);
    return connections;
  };

  it('slides along both, whichever axle comes first in the model', () => {
    for (const order of [cyls, cyls.slice().reverse()]) {
      const connections = read(order);
      expect(connections.map((c) => c.kind)).toEqual(['slide', 'slide', 'revolute', 'revolute']);
      // 50 LDU to the frame's hole one way, 90 to the axle's end the other.
      for (const c of connections.slice(0, 2)) expect(c.extents).toEqual({ male: [0, 0], female: [-50, 90], overlap: 0 });
    }
  });

  const plane = 'models/8855-Prop Plane.mpd';
  it.skipIf(!existsSync('ldraw/parts'))("the 8855's elevator link slides on the stick's shaft", async () => {
    const { parts, mech } = await loadModel(plane, false);
    expect([parts[165].name, parts[26].name]).toEqual(['3706.dat', '3651.dat']);
    const between = mech.joints.filter((j) => [j.bodyA, j.bodyB].includes(mech.bodyOf[165]) && [j.bodyA, j.bodyB].includes(mech.bodyOf[26]));
    expect(between.map((j) => [j.kind, j.turns])).toEqual([['slide', true]]);
  }, 240000);
});

describe("a link's hub on a crank's stub", () => {
  // The 42093's steering: a crank (6553 p192) turns on the shaft along z and holds the hub (22961 p194) on its stub;
  // the hub's own stub goes into the steering link (32524 p189), which the steering arms carry back a little as they
  // swing. The hub's erratum (steering-link-hub-on-its-crank) puts it on the crank.
  const file = 'omr/42093-1 Chevrolet Corvette ZR1.mpd';
  const has = existsSync('ldraw/parts') && existsSync(file);
  it.skipIf(!has)('slides out along the crank, and the link along the hub, and the wheels steer', async () => {
    const { parts, mech, kin } = await loadModel(file, true);
    expect([192, 194, 189].map((p) => parts[p].name)).toEqual(['6553.dat', '22961.dat', '32524.dat']);
    const between = (p: number, q: number) => mech.joints.filter((j) => [j.bodyA, j.bodyB].includes(mech.bodyOf[p]) && [j.bodyA, j.bodyB].includes(mech.bodyOf[q]));
    expect(between(192, 194).map((j) => [j.kind, j.turns])).toEqual([['slide', true]]);
    expect(between(194, 189).map((j) => [j.kind, j.turns])).toEqual([['slide', true]]);
    // The crank's shaft turned 0.3 radians turns both steering arms as far, to a few per cent.
    const [shaft, arm, other] = [192, 179, 180].map((p) => kin.parentLink(mech.bodyOf[p])!.joint);
    expect(kin.turnJoint(shaft, 0.3)).toBeCloseTo(0.3, 6);
    for (const j of [arm, other]) expect(Math.abs(kin.jointAngles[j])).toBeGreaterThan(0.25);
    expect(kin.onPlay).toBe(0);
  }, 240000);
  it.skipIf(!has)('leaves the steering as it is where a front wheel rolls the car', async () => {
    const { mech, kin } = await loadModel(file, true);
    const [wheel, arm] = [567, 179].map((p) => mech.bodyOf[p]);
    const joint = kin.parentLink(wheel)!.joint;
    kin.holdWhatTheDragDoesntNeed(wheel, () => kin.jointMotion(joint) !== null, joint);
    expect(kin.turnJoint(joint, 0.5)).toBeCloseTo(0.5, 6);
    expect(Math.abs(kin.jointAngles[kin.parentLink(arm)!.joint])).toBeLessThan(0.001);
  }, 240000);
});

describe("a link's hub on the stub of a crank in a rocking axle", () => {
  const Z = new Vector3(0, 0, 1);
  const at = (x: number, y: number, z: number) => new Vector3(x, y, z);
  // Parts, each its own body: 0 the frame; 1 the front axle, which rocks on it about z; 2 the crank, which turns in the
  // axle on that line; 3 the shaft that drives it; 4 the hub on the crank's stub; 5 the steering bar on the hub's own
  // stub, held there by 6, a half bush on the same stub; 7 a steering arm, from the bar back to the axle.
  const bodyOf = [0, 1, 2, 3, 4, 5, 4, 6];
  const parts = bodyOf.map((_, i) => ({ name: '', matrix: new Matrix4().makeTranslation(0, i === 4 ? 30 : 0, 0) }) as PlacedPart);
  const cyls = [cylinder(2, 'M', Y, at(0, 0, 0), 10, 40), cylinder(4, 'F', Y, at(0, 0, 0), 20, 40), cylinder(4, 'M', Z, at(0, 30, 0), 10, 30), cylinder(5, 'F', Z, at(0, 30, 0), 10, 20), cylinder(6, 'F', Z, at(0, 30, 0), 20, 30)];
  const read = (joint: boolean) => {
    const connections = [hinge(2, 4, Y, at(0, 0, 0), 22, 38), hinge(4, 5, Z, at(0, 30, 0), 12, 18), hinge(1, 0, Z, at(0, 0, 0), -60, -50), hinge(2, 1, Z, at(0, 0, 0), -30, -20), hinge(3, 0, Z, at(0, 0, 0), -90, -80), hinge(7, 5, Y, at(80, 0, 15), 0, 10), hinge(7, 1, Y, at(80, 0, -25), 0, 10)];
    if (joint) connections.push({ male: 2, female: 3, kind: 'coupling', from: at(0, 0, -70), to: at(0, 0, -70) });
    slidingOnAxles(parts, bodyOf.map(() => 'structure'), cyls, connections, bodyOf);
    return connections;
  };
  it('slides out along the crank, and the bar along the hub by the clearance', () => {
    const connections = read(true);
    expect(connections.slice(0, 3).map((c) => c.kind)).toEqual(['slide', 'slide', 'revolute']);
    expect(connections[1].extents?.female).toEqual([-2, 2]);
  });
  it('only turns where no universal joint drives the crank', () => {
    expect(read(false).every((c) => c.kind === 'revolute')).toBe(true);
  });

  // The 42122's steering: the crank (6553 p144) in the front axle (p70), the hub (22961 p155), the bar (p145), the arms
  // (p130, p131), and the gear on top (p85) that works it. Page 30 of its booklet, step 53, shows the half bush on the
  // hub's own stub, and the crank's stub open at its end.
  const file = 'omr/42122-1 Jeep Wrangler.mpd';
  const has = existsSync('ldraw/parts') && existsSync(file);
  it.skipIf(!has)("steers the 42122's wheels without play, the axle level, and comes home the solver's own way", async () => {
    const { mech, kin: loaded } = await loadModel(file, true);
    const between = (p: number, q: number) => mech.joints.findIndex((j) => [j.bodyA, j.bodyB].includes(mech.bodyOf[p]) && [j.bodyA, j.bodyB].includes(mech.bodyOf[q]));
    expect([between(144, 155), between(155, 145)].map((j) => [mech.joints[j].kind, mech.joints[j].turns])).toEqual([['slide', true], ['slide', true]]);
    for (const step of [0.01, 0.03, 0.12]) {
      const kin = new Kinematics(mech, { lifted: false });
      kin.scrub = loaded.scrub;
      kin.keepsPoses = false;
      const gear = kin.parentLink(mech.bodyOf[85])!.joint;
      const turn = (by: number) => {
        kin.holdWhatTheDragDoesntNeed(mech.bodyOf[85], () => kin.jointMotion(gear) !== null, gear);
        for (let n = 0; n < Math.round(0.24 / Math.abs(by)); n++) expect(kin.turnJoint(gear, by, () => kin.atLimit() === null)).toBeCloseTo(by, 6);
        kin.letGoAfterDrag();
      };
      turn(step);
      for (const arm of [130, 131]) expect(Math.abs(kin.revoluteTurn(between(arm, 70)))).toBeGreaterThan(0.23);
      expect(Math.abs(kin.revoluteTurn(between(70, 22)))).toBeLessThan(0.001);
      expect(kin.onPlay).toBe(0);
      turn(-step);
      for (const j of [between(130, 70), between(131, 70), between(70, 22)]) expect(Math.abs(kin.revoluteTurn(j))).toBeLessThan(0.001);
    }
  }, 240000);
  // The 42123's doors: the hinge pieces (27940 p870 and p877) turn in links that turn on the frame, and are no cranks.
  const doors = 'omr/42123-1 McLaren Senna GTR.mpd';
  it.skipIf(!existsSync('ldraw/parts') || !existsSync(doors))("leaves the 42123's door hinges turning only", async () => {
    const { mech } = await loadModel(doors, true);
    for (const [p, q] of [[870, 873], [877, 880]]) expect(mech.joints.filter((j) => [j.bodyA, j.bodyB].includes(mech.bodyOf[p]) && [j.bodyA, j.bodyB].includes(mech.bodyOf[q])).map((j) => j.kind)).toEqual(['revolute']);
  }, 240000);
});

describe('a part on two parallel axles', () => {
  // Parts: 0 and 1 two axles along x, 40 LDU apart, both gripped by 2; 3 the rider, with two holes on
  // the first axle and one on the second; 4 a link from the rider's ball back to 2.
  const roles = ['axle', 'axle', 'structure', 'structure', 'structure'];
  const O = new Vector3();
  const beside = new Vector3(0, 0, 40);
  const cyls = [cylinder(0, 'M', X, O, -100, 100), cylinder(1, 'M', X, beside, -100, 100), cylinder(2, 'F', X, O, 80, 100), cylinder(2, 'F', X, beside, 80, 100), cylinder(3, 'F', X, O, -40, -20), cylinder(3, 'F', X, O, 20, 40), cylinder(3, 'F', X, beside, -40, -20)];

  it('slides as far as its neighbours leave it room, its two holes on one axle counted once', () => {
    const grip = (axle: number): Connection => ({ male: axle, female: 2, kind: 'rigid', from: O.clone(), to: X.clone() });
    const connections: Connection[] = [grip(0), grip(1), hinge(0, 3, X, O, -38, -22), hinge(0, 3, X, O, 22, 38), hinge(1, 3, X, beside, -38, -22), { male: 3, female: 4, kind: 'ball', from: Y.clone(), to: Y.clone() }, hinge(4, 2, Y, beside, -8, 8)];
    slidingOnParallelAxles(roles, roles, cyls, connections, 5);
    expect(connections.map((c) => c.kind)).toEqual(['rigid', 'rigid', 'slide', 'slide', 'slide', 'ball', 'revolute']);
    // 40 LDU forward to the grip at 80; 60 back to the axles' ends.
    expect(connections.map((c) => c.extents?.female)).toEqual([undefined, undefined, [-40, 60], undefined, [-40, 60], undefined, undefined]);
  });

  // Parts 5 and 6, fixed to part 3, make it the frame; 7 is a pin across the axles, in 2 and in 3.
  const inFrame = (more: Connection[] = []) => {
    const fixed = (male: number, female: number): Connection => ({ male, female, kind: 'rigid', from: O.clone(), to: X.clone() });
    const connections: Connection[] = [fixed(0, 2), fixed(1, 2), fixed(5, 3), fixed(6, 3), hinge(0, 3, X, O, -38, -22), hinge(1, 3, X, beside, -38, -22), { male: 2, female: 4, kind: 'ball', from: Y.clone(), to: Y.clone() }, hinge(4, 3, Y, new Vector3(0, 0, 80), 0, 10), ...more];
    const structure = [...roles, 'structure', 'structure', 'pin'];
    slidingOnParallelAxles(structure, structure, cyls, connections, 8);
    return connections.map((c) => c.kind);
  };

  it('slides also where the frame has the holes and the axles move', () => {
    expect(inFrame()).toEqual(['rigid', 'rigid', 'rigid', 'rigid', 'slide', 'slide', 'ball', 'revolute']);
  });

  it('is held where a pin goes through both', () => {
    const at = new Vector3(0, 0, 20);
    expect(inFrame([hinge(7, 2, Y, at, 0, 10), hinge(7, 3, Y, at, 10, 20)])).not.toContain('slide');
  });

  const racer = 'omr/42000-1 Grand Prix Racer.mpd';
  it.skipIf(!existsSync(racer) || !existsSync('ldraw/parts'))("the 42000's body on two 5 long axles slides 5.8 LDU along them, not by the holes' distance more", async () => {
    const { parts, mech } = await loadModel(racer, true);
    expect([parts[1080].name, parts[1079].name]).toEqual(['32073.dat', '64681.dat']);
    const slides = mech.joints.filter((j) => j.kind === 'slide' && [j.bodyA, j.bodyB].includes(mech.bodyOf[1080]) && [j.bodyA, j.bodyB].includes(mech.bodyOf[1079]));
    expect(slides).toHaveLength(1);
    expect(slides[0].range![0]).toBeCloseTo(0, 3);
    expect(slides[0].range![1]).toBeCloseTo(5.795, 2);
  }, 240000);
});

describe('a part on two loose axles, with a gear on a rack', () => {
  // Parts: 0 and 1 two loose axles along x, 80 LDU apart; 2 and 6 the holder, one with a hole at the
  // axles' near ends and one at the far; 3 the rider, with a hole on each; 4 the rack, fixed to the
  // holder; 5 the gear, turning in the rider, its axis along z.
  const roles = ['axle', 'axle', 'structure', 'structure', 'rack', 'gear', 'structure'];
  const lines = [new Vector3(), new Vector3(0, 0, 80)];
  const rack = { part: 4, gender: 'M', caps: 'none', start: new Vector3(-72, -60, 40), dir: X.clone(), secs: [{ shape: 'G', radius: 0, length: 144, width: 20, teeth: 18, rack: true }], face: new Vector3(0, -1, 0) } as unknown as WorldCylinder;
  const gear = (up: number) => ({ part: 5, gender: 'M', caps: 'none', start: new Vector3(0, -60 - up, 30), dir: new Vector3(0, 0, 1), secs: [{ shape: 'G', radius: 10, length: 20, teeth: 8 }] }) as unknown as WorldCylinder;
  const rails = lines.flatMap((at, axle) => [cylinder(axle, 'M', X, at, -100, 100), cylinder(2, 'F', X, at, -100, -80), cylinder(6, 'F', X, at, 80, 100), cylinder(3, 'F', X, at, 10, 30)]);
  const fixed = (male: number, female: number): Connection => ({ male, female, kind: 'rigid', from: new Vector3(), to: X.clone() });
  const kinds = (up: number, more: Connection[] = []) => {
    const connections = [...lines.flatMap((at, axle) => [hinge(axle, 2, X, at, -98, -82), hinge(axle, 6, X, at, 82, 98), hinge(axle, 3, X, at, 12, 28)]), fixed(4, 2), fixed(6, 2), hinge(5, 3, new Vector3(0, 0, 1), new Vector3(0, -60 - up, 0), 50, 60), ...more];
    slidingOnParallelAxles(roles, roles, [...rails, rack, gear(up)], connections, 7);
    return connections;
  };

  it('slides along them, from one end of the holder to the other', () => {
    const connections = kinds(10);
    expect(connections.map((c) => c.kind)).toEqual(['revolute', 'revolute', 'slide', 'revolute', 'revolute', 'slide', 'rigid', 'rigid', 'revolute']);
    // How far the axle may go against the rider: 90 LDU one way and 50 the other, the rider's room turned round.
    expect(connections[2].extents).toEqual({ male: [0, 0], female: [-50, 90], overlap: 0 });
    expect(connections[5].extents).toEqual(connections[2].extents);
  });

  it('stays on them with no gear on the rack, or with a hinge of its own on the holder', () => {
    expect(kinds(30).some((c) => c.kind === 'slide')).toBe(false);
    expect(kinds(10, [hinge(3, 2, Y, new Vector3(0, 40, 40), 0, 10)]).some((c) => c.kind === 'slide')).toBe(false);
  });

  it.skipIf(!existsSync('ldraw/parts'))("the 8865's knobs slide its seats along their rails, each by its own", async () => {
    const { parts, mech } = await loadModel('models/8865-Test Car.mpd', false);
    for (const [knob, seat, other] of [[336, 833, 856], [335, 856, 833]]) {
      expect([parts[knob].name, parts[seat].name]).toEqual(['4019.dat', '3958.dat']);
      const kin = new Kinematics(mech, { lifted: true });
      kin.turnJoint(kin.parentLink(mech.bodyOf[knob])!.joint, 0.5, () => kin.atLimit() === null);
      const back = kin.turnJoint(kin.parentLink(mech.bodyOf[knob])!.joint, -1, () => kin.atLimit() === null);
      const moved = (part: number) => new Vector3().setFromMatrixPosition(kin.poses[mech.bodyOf[part]]).length();
      expect(Math.abs(back)).toBeGreaterThan(0.9);
      expect(moved(seat)).toBeGreaterThan(5);
      expect(moved(other)).toBeLessThan(0.01);
    }
  }, 240000);
});
