import { existsSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { Connection } from '../src/mechanism.ts';
import { slidingOnAxles } from '../src/inference/axleSlides.ts';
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
  it.skipIf(!existsSync(plane) && !existsSync('omr/8855-1 Prop Plane.mpd'))("the 8855's elevator link slides on the stick's shaft", async () => {
    const { parts, mech } = existsSync(plane) ? await loadModel(plane, false) : await loadModel('omr/8855-1 Prop Plane.mpd', true);
    expect([parts[165].name, parts[26].name]).toEqual(['3706.dat', '3651.dat']);
    const between = mech.joints.filter((j) => [j.bodyA, j.bodyB].includes(mech.bodyOf[165]) && [j.bodyA, j.bodyB].includes(mech.bodyOf[26]));
    expect(between.map((j) => [j.kind, j.turns])).toEqual([['slide', true]]);
  }, 240000);
});
