import { existsSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { Connection, Joint } from '../src/mechanism.ts';
import { dropBallsInBearings } from '../src/inference/couplings.ts';
import { guidedRings } from '../src/inference/racks.ts';
import type { WorldCylinder } from '../src/inference/shared.ts';
import { Kinematics } from '../src/kinematics.ts';
import { loadModel } from '../scripts/load-model.ts';

// A loose ring with inward teeth turns on what its pinions turn in (guidedRings). The parts: 0 the
// frame, 1 a pinion's axle, 2 the pinion, 3 the ring, whose axis is z through (0, 0).
const gear = (part: number, x: number, teeth: number, radius: number, internal = false) => ({ part, gender: 'M', caps: 'none', start: new Vector3(x, 0, -10), dir: new Vector3(0, 0, 1), secs: [{ shape: 'G', radius, length: 20, teeth, ...(internal ? { internal: true } : {}) }] }) as unknown as WorldCylinder;
const joined = (male: number, female: number, kind: Connection['kind'], x: number): Connection => ({ male, female, kind, from: new Vector3(x, 0, -30), to: new Vector3(x, 0, 30) });
const drive = [joined(1, 0, 'revolute', 160), joined(1, 2, 'rigid', 160)];

describe('a ring held only by the gears inside it', () => {
  it('turns about its own axis on the part the pinion turns in', () => {
    const got = guidedRings(4, [gear(2, 160, 12, 15), gear(3, 0, 140, 175, true)], drive);
    expect(got.map((c) => [c.male, c.female, c.kind])).toEqual([[3, 0, 'revolute']]);
    expect(got[0].from.x).toBeCloseTo(0);
    expect(got[0].from.y).toBeCloseTo(0);
  });
  it('gains nothing where something holds it already, or with no pinion on its teeth', () => {
    expect(guidedRings(4, [gear(2, 160, 12, 15), gear(3, 0, 140, 175, true)], [...drive, joined(3, 0, 'rigid', 175)])).toEqual([]);
    expect(guidedRings(4, [gear(2, 100, 12, 15), gear(3, 0, 140, 175, true)], drive)).toEqual([]);
  });
});

// Two shafts side by side, each joined by a nudged ball to a shaft below it. Parts and bodies are
// one: 0 the frame, 1 and 2 the lower shafts in it, 3 and 4 the upper ones, 5 what those turn in.
describe('a nudged ball between two shafts in bearings', () => {
  const roles = ['structure', 'nudged ball', 'nudged ball', 'axle', 'axle', 'structure'];
  const at = (x: number, y: number) => new Vector3(x, y, 0);
  const hinge = (bodyA: number, bodyB: number, from: Vector3, to: Vector3): Joint => ({ kind: 'revolute', bodyA, bodyB, from, to }) as Joint;
  const ball = (bodyA: number, bodyB: number, x: number): Joint => ({ kind: 'ball', bodyA, bodyB, from: at(x, 0), to: at(x, 0) }) as Joint;
  const joints = () => [hinge(0, 1, at(0, 20), at(0, 40)), hinge(0, 2, at(60, 20), at(60, 40)), hinge(5, 3, at(0, -40), at(0, -20)), hinge(5, 4, at(60, -40), at(60, -20)), ball(1, 3, 0), ball(2, 4, 60)];
  const pairs = [{ partA: 1, partB: 3, center: at(0, 0) }, { partA: 2, partB: 4, center: at(60, 0) }];
  const ballsLeft = (more: Joint[]) => {
    const all = [...joints(), ...more];
    dropBallsInBearings(all, pairs, roles, [0, 1, 2, 3, 4, 5]);
    return all.filter((j) => j.kind === 'ball').map((j) => j.bodyA);
  };
  it('goes where the upper bearing is held twice, or is fixed', () => {
    expect(ballsLeft([hinge(0, 5, at(-20, -60), at(80, -60)), hinge(0, 5, at(-20, -90), at(80, -90))])).toEqual([]);
    expect(ballsLeft([{ ...hinge(0, 5, at(0, -60), at(0, -60)), kind: 'slide' }])).toEqual([]);
  });
  it('stays once where the upper bearing hangs on one hinge', () => {
    expect(ballsLeft([hinge(0, 5, at(-20, -60), at(80, -60))])).toEqual([1]);
  });
});

const excavator = 'omr/42055-1 Bucket Wheel Excavator.mpd';
describe.skipIf(!existsSync(excavator) || !existsSync('ldraw/parts'))('42055: the bucket wheel and the connectors at the boom', () => {
  it('reads the wheel as a body that turns with its pinions, and holds the connectors by one ball', async () => {
    const { parts, mech } = await loadModel(excavator, true);
    expect([parts[2400].name, parts[2535].name].map((n) => n.replace(/^.* - /, ''))).toEqual(['24121.dat', '55615.dat']);
    const wheel = mech.bodyOf[2400];
    const boom = mech.bodyOf[2535];
    expect(wheel).not.toBe(boom);
    const hub = mech.joints.findIndex((j) => j.kind === 'revolute' && [j.bodyA, j.bodyB].includes(wheel) && [j.bodyA, j.bodyB].includes(boom));
    expect(hub).toBeGreaterThanOrEqual(0);
    // The ring has 140 teeth, so a pinion turns on the boom as many times as fast as 140 is of its own:
    // within half a percent, since the file has the pinions 0.056 LDU outside their exact distance.
    const kin = new Kinematics(mech, { lifted: true });
    const pinion = mech.meshes.map((m) => [mech.gears[m.gearA], mech.gears[m.gearB]]).find(([r, g]) => r.body === wheel && kin.parentLink(g.body)?.parent === boom)![1];
    const motion = kin.jointMotion(hub, false)!;
    expect(motion).not.toBeNull();
    expect(Math.abs(kin.jointRate(motion, kin.parentLink(pinion.body)!.joint) / kin.jointRate(motion, hub))).toBeCloseTo(140 / pinion.teeth, 0);
    // The row of connectors three of the shafts turn in (p2645).
    const row = mech.bodyOf[2645];
    const shafts = mech.joints.filter((j) => j.kind === 'revolute' && (j.bodyA === row || j.bodyB === row)).map((j) => (j.bodyA === row ? j.bodyB : j.bodyA));
    expect(mech.joints.filter((j) => j.kind === 'ball' && (shafts.includes(j.bodyA) || shafts.includes(j.bodyB)))).toHaveLength(1);
  }, 120_000);
});
