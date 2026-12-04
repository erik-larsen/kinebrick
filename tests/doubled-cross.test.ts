import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';

// A universal joint's cross drawn once for each end (decision 538): the 8448's steering column,
// two 3326b at each of its two joints, each copy turned so that its arm reaches its own end. The
// copies are one cross: each joint couples its two ends, and the steering rack (32185) is guided
// along the frame, not along a cross. The model needs the LDraw library: without it, skipped.
const FILE = 'models/8448-Super Car.mpd';
if (existsSync(FILE) && existsSync('ldraw/parts/3326b.dat')) {
  describe("the 8448's steering column: two crosses at each joint are one", async () => {
    const { parts, mech } = await loadModel(FILE, false);
    const name = (i: number) => `p${i} ${parts[i].name.replace(/\.dat$/, '')}`;
    it('couples each joint\'s two ends, with every copy of its cross fixed to the first', () => {
      const coupled = mech.connections.filter((c) => c.kind === 'coupling').map((c) => `${name(c.male)} ${name(c.female)}`);
      expect(coupled).toContain('p437 3712 p440 3712');
      expect(coupled).toContain('p312 3712 p442 3712');
      expect(mech.bodyOf[438]).toBe(mech.bodyOf[437]);
      expect(mech.bodyOf[441]).toBe(mech.bodyOf[437]);
      expect(mech.bodyOf[313]).toBe(mech.bodyOf[312]);
      expect(mech.bodyOf[443]).toBe(mech.bodyOf[312]);
    });
    it('guides the rack along the frame, where the pinion\'s axle turns', () => {
      const guide = mech.connections.filter((c) => c.kind === 'slide' && c.male === 345).map((c) => name(c.female));
      expect(guide).toEqual(['p402 2730']);
      expect(mech.bodyOf[402]).toBe(0);
    });
  });
} else describe.skip("the 8448's steering column: two crosses at each joint are one", () => it('needs the LDraw library', () => {}));
