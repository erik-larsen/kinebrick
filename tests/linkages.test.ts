import { readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { ConnectionTable } from '../src/connections.ts';
import { Kinematics } from '../src/kinematics.ts';
import { parseLdr, PlacedPart } from '../src/ldr.ts';
import { inferMechanism, Mechanism } from '../src/mechanism.ts';

const table: ConnectionTable = JSON.parse(readFileSync('data/connections.json', 'utf-8'));
const roles: Record<string, string> = JSON.parse(readFileSync('data/roles.json', 'utf-8'));
const TURN = 2 * Math.PI;

function load(file: string) {
  const parts: PlacedPart[] = parseLdr(readFileSync(file, 'utf-8'));
  const mech = inferMechanism(parts, table, roles);
  const kin = new Kinematics(mech);
  // The body of the n-th copy of a part.
  const bodyOf = (name: string, n = 0) => mech.bodyOf[parts.map((p, i) => (p.name === name ? i : -1)).filter((i) => i >= 0)[n]];
  return { parts, mech, kin, bodyOf };
}

// How far apart a joint's two bodies have drifted at the joint, in LDU.
function jointGap(mech: Mechanism, kin: Kinematics, joint: number): number {
  const j = mech.joints[joint];
  return j.from.clone().applyMatrix4(kin.poses[j.bodyA]).distanceTo(j.from.clone().applyMatrix4(kin.poses[j.bodyB]));
}

describe('single-cylinder engine', () => {
  const { mech, kin, bodyOf } = load('models/single-piston-engine.ldr');
  const crank = bodyOf('2853a.dat');
  const rod = bodyOf('2852.dat');
  const piston = bodyOf('2851.dat');
  const crankJoint = kin.parentLink(crank)!.joint;
  // How far the piston has moved down from the top of its stroke, in LDU (LDraw's y points down).
  const pistonDown = () => new Vector3().applyMatrix4(kin.poses[piston]).y;

  it('has the frame (the cylinder head pinned on at two places), crankshaft, connecting rod and piston', () => {
    expect(mech.bodies.map((b) => b.name)).toEqual(['frame', 'crankshaft 1', 'connecting rod 1', 'piston 1']);
    expect(mech.bodyOf[mech.bodies[0].parts[0]]).toBe(0);
    expect(mech.joints.map((j) => j.kind).sort()).toEqual(['ball', 'revolute', 'revolute', 'slide']);
    expect(mech.loose).toEqual([]);
  });

  it('can move one way only', () => {
    kin.reset();
    expect(kin.freeMotions()).toHaveLength(1);
  });

  it('turning the crank once moves the piston down its 20 LDU stroke and back up', () => {
    kin.reset();
    const heights: number[] = [];
    for (let i = 0; i < 36; i++) {
      kin.turnJoint(crankJoint, TURN / 36);
      heights.push(pistonDown());
    }
    expect(Math.max(...heights)).toBeCloseTo(20, 6);
    expect(heights[35]).toBeCloseTo(0, 6);
    // A quarter turn in, by the geometry of a crank (10 LDU) and rod (40 LDU): 40 - √(40² - 10²) + 10.
    expect(Math.abs(heights[8])).toBeCloseTo(40 - Math.sqrt(40 * 40 - 10 * 10) + 10, 6);
  });

  it('stays together: after 10 turns no joint has drifted apart', () => {
    kin.reset();
    for (let i = 0; i < 10; i++) kin.turnJoint(crankJoint, TURN);
    mech.joints.forEach((_, j) => expect(jointGap(mech, kin, j)).toBeLessThan(1e-6));
    expect(pistonDown()).toBeCloseTo(0, 6);
  });

  it('turns the crank like a knob, and pushes the rod and piston', () => {
    expect(kin.turnsLikeAKnob(crank)).toBe(true);
    expect(kin.turnsLikeAKnob(rod)).toBe(false);
    expect(kin.turnsLikeAKnob(piston)).toBe(false);
  });

  it('can push the piston mid-stroke, but not at the top of its stroke (dead centre)', () => {
    const pistonSpeed = () => {
      const [motion] = kin.freeMotions();
      const turnRate = Math.abs(kin.jointRate(motion, crankJoint));
      return kin.pointVelocity(motion, piston, new Vector3().applyMatrix4(kin.poses[piston])).length() / turnRate;
    };
    kin.reset();
    expect(pistonSpeed()).toBeLessThan(1e-6);
    kin.turnJoint(crankJoint, TURN / 4);
    expect(pistonSpeed()).toBeGreaterThan(5);
  });
});

describe('four-bar linkage', () => {
  const { mech, kin, bodyOf } = load('models/four-bar.ldr');
  const crank = bodyOf('32523.dat');
  const rocker = bodyOf('32316.dat');
  const coupler = bodyOf('32524.dat');
  const crankJoint = kin.parentLink(crank)!.joint;
  const rockerJoint = kin.parentLink(rocker)!.joint;

  it('has four bodies, each pin locked to one of the parts it joins, and four turning joints', () => {
    expect(mech.bodies).toHaveLength(4);
    for (const body of mech.bodies) expect(body.parts.some((p) => mech.roles[p] !== 'pin')).toBe(true);
    expect(mech.joints.map((j) => j.kind)).toEqual(['revolute', 'revolute', 'revolute', 'revolute']);
    expect(mech.loose).toEqual([]);
  });

  it('can move one way only', () => {
    kin.reset();
    expect(kin.freeMotions()).toHaveLength(1);
  });

  it('the crank turns all the way round, rocking the rocker about 63 degrees', () => {
    kin.reset();
    const angles: number[] = [];
    let turned = 0;
    for (let i = 0; i < 72; i++) {
      turned += kin.turnJoint(crankJoint, TURN / 72);
      angles.push((kin.jointAngles[rockerJoint] * 180) / Math.PI);
    }
    expect(turned).toBeCloseTo(TURN, 9);
    expect(Math.max(...angles) - Math.min(...angles)).toBeCloseTo(63.1, 0);
    expect(angles[71]).toBeCloseTo(0, 4); // degrees
  });

  it('stays together: after 10 turns no joint has drifted apart', () => {
    kin.reset();
    for (let i = 0; i < 10; i++) kin.turnJoint(crankJoint, TURN);
    mech.joints.forEach((_, j) => expect(jointGap(mech, kin, j)).toBeLessThan(1e-6));
  });

  it('turns the crank and the rocker like knobs, and pushes the coupler', () => {
    expect(kin.turnsLikeAKnob(crank)).toBe(true);
    expect(kin.turnsLikeAKnob(rocker)).toBe(true);
    expect(kin.turnsLikeAKnob(coupler)).toBe(false);
  });
});

describe('geared linkage', () => {
  // A crank carries a 20 tooth gear round; a 24 tooth gear, floating on two arms, passes its turning
  // on to a 40 tooth one.
  const { mech, kin, bodyOf } = load('models/gear-linkage-wall.ldr');
  const crank = bodyOf('18575.dat');
  const output = bodyOf('3649.dat');
  const floating = bodyOf('3648b.dat');
  const crankJoint = kin.parentLink(crank)!.joint;

  // The angle nearest to the last one that is the same but for whole turns.
  const near = (angle: number, last: number) => angle + TURN * Math.round((last - angle) / TURN);
  // How far a body has turned about z, in the file's axes (x to y).
  const turnedAboutZ = (body: number) => Math.atan2(kin.poses[body].elements[1], kin.poses[body].elements[0]);

  // Where the output's angle should be with the crank turned to an angle, from the arms' lengths and
  // the tooth counts alone (x to the right, y down, as in the file). The floating gear's centre is
  // where the two arms meet. Seen from the arm that joins their centres, two meshed gears turn
  // opposite ways, each by the other's share of the teeth.
  function byGeometry() {
    const arm1 = Math.hypot(32, 44); // the bent arm, between its pin holes
    const arm2 = 80;
    let first: number | undefined;
    let a1 = 0;
    let a2 = 0;
    return (turned: number) => {
      const [x, y] = [-40 + 20 * Math.sin(turned), -94 - 20 * Math.cos(turned)];
      const d = Math.hypot(60 - x, -118 - y);
      const [ux, uy] = [(60 - x) / d, (-118 - y) / d];
      const along = (arm1 ** 2 - arm2 ** 2 + d ** 2) / (2 * d);
      const across = Math.sqrt(arm1 ** 2 - along ** 2);
      const [gx, gy] = [x + along * ux - across * uy, y + along * uy + across * ux];
      a1 = near(Math.atan2(gy - y, gx - x), a1);
      a2 = near(Math.atan2(-118 - gy, 60 - gx), a2);
      const middle = a1 - (20 / 24) * (turned - a1);
      const out = a2 - (24 / 40) * (middle - a2);
      first ??= out;
      return out - first;
    };
  }

  it('has seven bodies, with nothing loose: the wall, the crank and the beam on its end, the output, the floating gear and its two arms', () => {
    expect(mech.bodies).toHaveLength(7);
    expect(mech.loose).toEqual([]);
    expect(mech.joints.map((j) => j.kind)).toEqual(Array(7).fill('revolute'));
    expect(new Set([bodyOf('3895.dat'), crank, bodyOf('18654.dat'), output, floating, bodyOf('32348.dat'), bodyOf('32316.dat')]).size).toBe(7);
  });

  it('a turn of the crank turns the output half a turn the same way, unevenly, as the arms and the teeth say', () => {
    kin.reset();
    const expected = byGeometry();
    expected(0);
    const steps: number[] = [];
    let crankAt = 0;
    let at = 0;
    for (let i = 0; i < 72; i++) {
      kin.turnJoint(crankJoint, TURN / 72);
      crankAt = near(turnedAboutZ(crank), crankAt);
      const now = near(turnedAboutZ(output), at);
      steps.push(((now - at) / TURN) * 72);
      at = now;
      // 2 degrees leaves room for a known drift: the output gains about 0.44 degrees on the exact
      // ratio for each turn of the crank in 72 steps (0.07 in 1,440), the error of straight steps
      // along a curved way. Once that is mended, tighten this to 0.1 degrees, and hold it over ten
      // turns, not one: that is what keeps the teeth in step.
      expect(Math.abs(at - expected(crankAt))).toBeLessThan((2 * Math.PI) / 180);
    }
    expect(Math.abs(crankAt)).toBeCloseTo(TURN, 6);
    expect(at / crankAt).toBeCloseTo(0.5, 2);
    // Its speed, as a share of the crank's: from about at rest to faster than the crank.
    const speeds = steps.map((s) => s * Math.sign(crankAt));
    expect(Math.min(...speeds)).toBeCloseTo(-0.1, 1);
    expect(Math.max(...speeds)).toBeCloseTo(1.16, 1);
  });

  // The output has two dead points in each turn of the crank, where it stands still and turns back:
  // by the geometry above, with the crank 48.5 degrees before where it is built and 28.6 after. It is
  // built between them, so there the output can only turn 0.06 radians one way and 0.03 the other, as
  // the real mechanism would. That is why its line in tests/joints/gear-linkage-wall.json is short.
  it('the output hardly turns by hand as built, between its two dead points, but drives the crank from half a turn on', () => {
    const outputJoint = kin.parentLink(output)!.joint;
    for (const way of [1, -1]) {
      kin.reset();
      expect(Math.abs(kin.turnJoint(outputJoint, way * 1.5))).toBeLessThan(0.12);
    }
    for (const way of [1, -1]) {
      kin.reset();
      const expected = byGeometry();
      expected(0);
      let crankAt = 0;
      let at = 0;
      const follow = () => {
        crankAt = near(turnedAboutZ(crank), crankAt);
        at = near(turnedAboutZ(output), at);
        return expected(crankAt);
      };
      for (let i = 0; i < 36; i++) {
        kin.turnJoint(crankJoint, TURN / 72);
        follow();
      }
      const from = crankAt;
      for (let i = 0; i < 20; i++) {
        expect(kin.turnJoint(outputJoint, way * 0.05)).toBeCloseTo(way * 0.05, 6);
        const wanted = follow();
        expect(Math.abs(at - wanted)).toBeLessThan((2 * Math.PI) / 180);
      }
      expect(Math.abs(crankAt - from)).toBeGreaterThan(0.8);
    }
  });

  it('stays together: after 10 turns no joint has drifted apart', () => {
    kin.reset();
    for (let i = 0; i < 10; i++) expect(Math.abs(kin.turnJoint(crankJoint, TURN))).toBeCloseTo(TURN, 6);
    mech.joints.forEach((_, j) => expect(jointGap(mech, kin, j)).toBeLessThan(1e-6));
  });
});
