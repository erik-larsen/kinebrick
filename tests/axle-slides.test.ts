import { existsSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { Connection } from '../src/mechanism.ts';
import { slidingOnAxles, slidingOnParallelAxles } from '../src/inference/axleSlides.ts';
import type { WorldCylinder } from '../src/inference/shared.ts';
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
    slidingOnAxles(roles, order, connections, bodyOf);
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
