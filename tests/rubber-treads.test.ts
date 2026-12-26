import { existsSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { LINK_FIT, treadSegment } from '../src/ldr.ts';
import { loopLinks } from '../src/paths.ts';

const excavator = 'omr/8419-1 Excavator.mpd';
const strikers = 'omr/8257-1 Cyber Strikers.mpd';

// How far apart a tread's neighbouring segments' ends are at most, each end to the nearest of another's.
function widestGap(parts: any[], loop: any, travel: number): number {
  const placed = loopLinks(loop.path.points, loop.links.map((i: number) => parts[i].matrix), true, loop.path.middle)!(travel);
  const ends = placed.map((m, k) => treadSegment(parts[loop.links[k]].name)!.ends.map((e) => e.clone().applyMatrix4(m)));
  return Math.max(...ends.flatMap((own, k) => own.map((e) => Math.min(...ends.flatMap((other, n) => (n === k ? [] : other.map((o) => o.distanceTo(e))))))));
}

// A rubber tread (71372) is read as a track: told by its name and the segments LDraw draws it of,
// not by its shape (see treadPaths in src/ldr.ts).
describe('a rubber tread', () => {
  it('is no tyre, and a tyre no tread', () => {
    expect(treadSegment('71372k03.dat')?.curved).toBe(true);
    expect(treadSegment('682.dat')?.curved).toBe(true); // its earlier number
    expect(treadSegment('6595.dat')).toBeNull();
    expect(treadSegment('3873.dat')).toBeNull();
  });

  it.skipIf(!existsSync(excavator))("drawn as one part (the 8419's two), runs round both its sprocket wheels, and the undercarriage is what stands on the ground", async () => {
    const { mech, kin, parts } = await loadModel(excavator, true);
    expect(mech.loops).toHaveLength(2);
    expect(mech.loops.map((l) => l.links.length)).toEqual([34, 34]);
    expect(mech.loops.flatMap((l) => l.wheels.map((w) => w.body)).sort()).toEqual([16, 19, 41, 44].map((p) => mech.bodyOf[p]).sort());
    // The parts of the rest of the model keep their numbers: the segments but the first come after them.
    expect(parts[284].name).toBe('2950.dat');
    expect(kin.groundBody()).toBe(mech.bodyOf[0]);
    expect(mech.bodyOf[212]).toBe(0);
  });

  it.skipIf(!existsSync(strikers))("placed as its segments (the 8257's two), runs round its three sprocket wheels, all at one speed", async () => {
    const { mech, kin } = await loadModel(strikers, true);
    expect(mech.loops).toHaveLength(2);
    for (const loop of mech.loops) {
      expect(loop.wheels).toHaveLength(3);
      kin.turnJoint(loop.wheels[0].joint, 1);
      const turned = loop.wheels.map((w) => (mech.joints[w.joint].bodyB === w.body ? 1 : -1) * kin.jointAngles[w.joint]);
      for (const t of turned) expect(t / turned[0]).toBeCloseTo(1, 6);
    }
  });

  it.skipIf(!existsSync(excavator) || !existsSync(strikers))('stays closed as it runs round', async () => {
    for (const file of [excavator, strikers]) {
      const { mech, parts } = await loadModel(file, true);
      for (const loop of mech.loops) for (const travel of [0, 7, 10, 133, 340]) expect(widestGap(parts, loop, travel)).toBeLessThan(LINK_FIT);
      const placed = loopLinks(mech.loops[0].path.points, mech.loops[0].links.map((i) => parts[i].matrix), true, mech.loops[0].path.middle)!(0);
      placed.forEach((m, k) => expect(new Vector3().setFromMatrixPosition(m).distanceTo(new Vector3().setFromMatrixPosition(parts[mech.loops[0].links[k]].matrix))).toBeLessThan(LINK_FIT));
    }
  });
});
