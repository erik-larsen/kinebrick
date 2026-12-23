import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';

// A crane's inner boom slides in its outer boom (squareRodsInBores in src/inference/pistons.ts), held
// where it was built by friction: in as far as the outer boom's closed end, and out as long as a
// stud's width of it stays in. The two cranes have it built at different lengths.
describe("a crane's inner boom", () => {
  for (const [file, inner, outer, out, into] of [
    ['omr/8270-1 Rough Terrain Crane.mpd', 55, 30, 140, 100],
    ['omr/9391-1 Crawler Crane (Tracked Crane).mpd', 115, 102, 210, 30],
  ] as const) {
    it.skipIf(!existsSync(file))(`slides in its outer boom: ${file}`, async () => {
      const { mech } = await loadModel(file, true);
      const [a, b] = [mech.bodyOf[inner], mech.bodyOf[outer]];
      const joints = mech.joints.filter((j) => (j.bodyA === a && j.bodyB === b) || (j.bodyA === b && j.bodyB === a));
      expect(joints.map((j) => j.kind)).toEqual(['slide']);
      expect(joints[0].springHeld).toBe(true);
      const range = joints[0].range!.map(Math.abs).sort((x, y) => x - y);
      expect(Math.abs(range[0] - Math.min(out, into))).toBeLessThan(1.2);
      expect(Math.abs(range[1] - Math.max(out, into))).toBeLessThan(1.2);
    }, 60_000);
  }
});
