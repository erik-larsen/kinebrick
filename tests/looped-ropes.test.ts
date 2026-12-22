import { existsSync } from 'node:fs';
import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { type Drum, leavesDrum } from '../src/inference/ropes.ts';
import { Kinematics } from '../src/kinematics.ts';
import type { PathPoint } from '../src/ldr.ts';

describe('where a rope leaves its drum (leavesDrum)', () => {
  const plain = (x: number, y: number): PathPoint => ({ circle: false, center: new Vector3(x, y, 0), axis: new Vector3(1, 0, 0), radius: 0, turn: 1 });
  const drum = (rim: number): Drum => ({ body: 1, joint: 0, mount: 0, rim, circle: { circle: true, center: new Vector3(0, 0, 0), axis: new Vector3(0, 0, 1), radius: 5, turn: 1 } });
  // An end 5 LDU off the axle, two turns 16 out, and away.
  const rope = [plain(5, 0), plain(0, 16), plain(0, -16), plain(100, -16), plain(200, 0)];

  it('counts the turns round it, though the end lies nearer the axle', () => {
    const { turns, circle } = leavesDrum(rope, drum(10));
    expect(turns).toBe(3);
    expect(circle.radius).toBeCloseTo(16);
    // From the drum's underside (y -16) the rope goes off towards +x: about +z.
    expect(circle.turn).toBe(1);
  });
  it('takes no point for a turn that lies far off the drum', () => {
    expect(leavesDrum([rope[0], rope[3], rope[4]], drum(10)).turns).toBe(1);
  });
});

// A rope wound on a drum at one end and tied to the boom at the other, with a hook block hanging in
// a loop of it (loopedRope in src/inference/strings.ts).
describe('a hook block in a loop of a rope', () => {
  // The drum's reel, the hook block's wheel, the part the rope's far end is tied to, and a part of
  // the block.
  const sets = [
    { set: '42082', file: 'omr/42082-1 Rough Terrain Crane.mpd', drum: 2870, wheel: 3383, far: 3343, block: 3371 },
    { set: '42070', file: 'omr/42070-1 6x6 All Terrain Tow Truck.mpd', drum: 2152, wheel: 2221, far: 2215, block: 2217 },
  ];
  for (const { set, file, drum, wheel, far, block } of sets) {
    it.skipIf(!existsSync(file) || !existsSync('ldraw/parts'))(`goes up half as fast as the ${set}'s drum winds, and back`, async () => {
      const { mech, parts } = await loadModel(file, true);
      expect(mech.strings).toHaveLength(1);
      const [s] = mech.strings;
      expect(s.drum!.body).toBe(mech.bodyOf[drum]);
      expect(s.end.body).toBe(mech.bodyOf[far]);
      expect(s.pulleys[s.hook!.pulley].body).toBe(mech.bodyOf[wheel]);
      expect(mech.loose).not.toContain(block);

      const kin = new Kinematics(mech);
      const at = new Vector3().setFromMatrixPosition(parts[block].matrix);
      const height = () => at.clone().applyMatrix4(kin.poses[mech.bodyOf[block]]).y;
      const turn = (angle: number) => {
        for (let k = 0; k < 10; k++) kin.turnJoint(s.drum!.joint, angle / 10);
      };
      kin.turnJoint(s.drum!.joint, 0.001); // the model settles on its wheels
      const start = height();
      turn(1);
      // Two falls carry the block; they run nearly plumb.
      expect(Math.abs(height() - start) / (s.path.points[0].radius / 2)).toBeCloseTo(1, 1);
      turn(-1);
      expect(height()).toBeCloseTo(start, 2);
    }, 120_000);
  }

  const tow = 'omr/42070-1 6x6 All Terrain Tow Truck.mpd';
  it.skipIf(!existsSync(tow) || !existsSync('ldraw/parts'))('leaves such a rope out where no block hangs in it, as it would hold the drum still', async () => {
    const { parts, read } = await loadModel(tow, true);
    // The block's wheel taken a thousand LDU away.
    const without = parts.map((p, i) => (i === 2221 ? { ...p, matrix: p.matrix.clone().premultiply(new Matrix4().makeTranslation(1000, 0, 0)) } : p));
    expect(read(without, new Set(), new Set()).mech.strings).toEqual([]);
  }, 120_000);
});
