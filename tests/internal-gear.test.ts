import { existsSync, readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { libraryConnections } from '../src/connections.ts';
import { findMeshes } from '../src/inference/gears.ts';
import { Kinematics } from '../src/kinematics.ts';
import { parseLdr } from '../src/ldr.ts';
import { Gear, Joint, Mechanism, inferMechanism } from '../src/mechanism.ts';
import { signedGearRates } from '../scripts/gear-rates.ts';
import { loadModel } from '../scripts/load-model.ts';

// A turntable base's inner ring (2856, 48452: 24 teeth facing inward, 30 LDU pitch radius) and a
// gear inside it (decisions 682 and 685): they mesh when the gear's axle is the ring's pitch radius
// less its own from the ring's, and both turn the same way, the gear R/r times as fast.

const TURN = 2 * Math.PI;
const onAxis = (x: number) => [new Vector3(x, 3, 0), new Vector3(x, -3, 0)] as const;
const revolute = (bodyA: number, bodyB: number, [from, to]: readonly [Vector3, Vector3]): Joint => ({ kind: 'revolute', bodyA, bodyB, from, to, stiff: false });
const gear = (part: number, body: number, x: number, radius: number, teeth: number, internal: boolean): Gear => ({ part, body, center: new Vector3(x, 0, 0), axis: new Vector3(0, -1, 0), radius, width: internal ? 20 : 8, teeth, spur: !internal, bevel: '', apex: 0, crown: 0, worm: 0, face: null, length: 0, internal });

// The frame (body 0); the ring (body 1) turning on it about the y axis through the origin; an 8
// tooth gear (body 2) turning on it about a parallel axis 20 LDU out, inside the ring, `along` LDU
// from the ring's middle plane (the 8837's p51 sits 6 LDU along the axis from its p40).
function ringAndPinion(along = 0): Mechanism {
  const gears = [gear(0, 1, 0, 30, 24, true), gear(1, 2, 20, 10, 8, false)];
  gears[1].center.y = along;
  return {
    roles: ['structure', 'structure', 'structure'],
    bodyOf: [1, 2, 0],
    bodies: [0, 1, 2].map((i) => ({ name: i === 0 ? 'frame' : `body ${i}`, parts: [i === 0 ? 2 : i - 1] })),
    joints: [revolute(0, 1, onAxis(0)), revolute(0, 2, onAxis(20))],
    connections: [],
    treads: [],
    gears,
    meshes: findMeshes(gears),
    loose: [],
    couplings: [],
    loops: [],
    strings: [],
    screws: [],
    rests: [],
  };
}

describe("a turntable base's inner ring and a gear inside it", () => {
  it('mesh as an internal pair, the ring first, when the gear is 20 LDU out', () => {
    expect(ringAndPinion().meshes).toEqual([{ gearA: 0, gearB: 1, kind: 'internal' }]);
  });

  it("don't mesh when the gear is out where a spur pair would be (40 LDU), or side by side outside", () => {
    expect(findMeshes([gear(0, 1, 0, 30, 24, true), gear(1, 2, 40, 10, 8, false)])).toEqual([]);
    expect(findMeshes([gear(0, 1, 0, 30, 24, true), gear(1, 2, 60, 10, 8, false)])).toEqual([]);
  });

  it('turn the same way, the ring one turn for three of the gear (24:8)', () => {
    const kin = new Kinematics(ringAndPinion());
    // The gear's joint is joint 1; both joints run the same way (from y 3 to y -3).
    for (let i = 0; i < 60; i++) kin.turnJoint(1, (3 * TURN) / 60);
    expect(kin.jointAngles[1]).toBeCloseTo(3 * TURN, 6);
    expect(kin.jointAngles[0]).toBeCloseTo(TURN, 4);
  });

  it('turn the ring one turn for three of the gear with the gear 6 LDU along the axis', () => {
    // The pitch point lies in the ring's plane at its pitch radius (the solver owner's review):
    // with the axial offset left in, it fell at 28.7 LDU and the ring turned 1/3.29 of the gear.
    const mech = ringAndPinion(6);
    expect(mech.meshes).toEqual([{ gearA: 0, gearB: 1, kind: 'internal' }]);
    const kin = new Kinematics(mech);
    for (let i = 0; i < 60; i++) kin.turnJoint(1, (3 * TURN) / 60);
    expect(kin.jointAngles[1]).toBeCloseTo(3 * TURN, 6);
    expect(kin.jointAngles[0]).toBeCloseTo(TURN, 4);
  });
});

describe("the check's expected rates (gear-rates.ts) for a ring and a gear inside it", () => {
  // Turning the gear (body 2), the ring (body 1) turns a third as fast, the same way round,
  // whichever of the two the mesh names first (the solver owner's review of decision 685).
  for (const ringFirst of [true, false]) {
    it(`give the ring +1/3 of the gear's speed, with the ${ringFirst ? 'ring' : 'gear'} as gearA`, () => {
      const mech = ringAndPinion();
      if (!ringFirst) mech.meshes = [{ gearA: 1, gearB: 0, kind: 'internal' }];
      const kin = new Kinematics(mech);
      const rates = signedGearRates(mech, (b) => kin.parentLink(b), 2);
      expect(rates.get(1)).toBeCloseTo(1 / 3, 9);
    });
  }
});

describe('the inner ring in the library table', () => {
  const library = libraryConnections(JSON.parse(readFileSync('data/library-connections.json', 'utf-8')));
  const roles: Record<string, string> = JSON.parse(readFileSync('data/roles.json', 'utf-8'));
  it('is read for 2856 and 48452, 24 teeth at a 30 LDU pitch radius', () => {
    for (const name of ['2856.dat', '48452.dat']) {
      const mech = inferMechanism(parseLdr(`1 16 0 0 0 1 0 0 0 1 0 0 0 1 ${name}`), library, roles);
      expect(mech.gears.map((g) => [g.teeth, g.radius, g.internal]), name).toEqual([[24, 30, true]]);
    }
  });
});

// The 8837 Pneumatic Excavator: its slewing gear (p51, an 8 tooth gear on a pin under the upper
// body) runs round its turntable base's ring (p40, 2856). Needs omr/ and the library in ldraw/.
describe('the 8837', () => {
  const file = 'omr/8837-1 Pneumatic Excavator.mpd';
  it.skipIf(!existsSync(file) || !existsSync('ldraw/parts'))('reads its slewing gear meshing with its turntable base inside', async () => {
    const { parts, mech } = await loadModel(file, true);
    const ring = mech.gears.findIndex((g) => g.part === 40);
    const pinion = mech.gears.findIndex((g) => g.part === 51);
    expect(parts[40].name).toBe('2856.dat');
    expect(parts[51].name).toBe('3647.dat');
    expect(mech.meshes).toContainEqual({ gearA: ring, gearB: pinion, kind: 'internal' });
  });
});
