import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { Kinematics } from '../src/kinematics.ts';
import { Joint, Mechanism } from '../src/mechanism.ts';

// A loose body that only slides hangs on what it slides on, and goes along with it (Kinematics.mounts). Two that slide
// on each other and touch nothing else hung each on the other, round and round, and working out which model they are in
// never ended: the 855's pulley p503 and the axle it is on, which only their string holds, once the pulley is asked to
// slide along it (so too the 8854's p952).
const slide = (bodyA: number, bodyB: number, y = 0): Joint => ({ kind: 'slide', bodyA, bodyB, from: new Vector3(-10, y, 0), to: new Vector3(10, y, 0), stiff: false, turns: true, range: [-30, 30] });
const model = (joints: Joint[], count: number): Mechanism => ({
  roles: Array.from({ length: count }, () => 'structure' as const),
  bodyOf: Array.from({ length: count }, (_, i) => i),
  bodies: Array.from({ length: count }, (_, i) => ({ name: `body ${i}`, parts: [i] })),
  joints,
  connections: [],
  treads: [],
  gears: [],
  meshes: [],
  loose: [],
  couplings: [],
  loops: [],
  strings: [],
  screws: [],
  rests: [],
});

describe('loose bodies that slide on each other', () => {
  it('do not both hang on the other, and the model reads', () => {
    const kin = new Kinematics(model([slide(1, 2)], 3));
    expect(kin.mounts.size).toBe(1);
    expect(kin.unsettledPoses()).toHaveLength(3);
  });

  it('hang on the frame where one of them slides on it, whichever is asked first', () => {
    for (const [near, far] of [[1, 2], [2, 1]]) {
      const kin = new Kinematics(model([slide(1, 2), slide(0, near)], 3));
      expect(kin.mounts.get(near)).toBe(0);
      expect(kin.mounts.get(far)).toBe(near);
      expect(kin.unsettledPoses()).toHaveLength(3);
    }
  });
});
