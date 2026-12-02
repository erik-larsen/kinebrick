import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';

// Decision 417: for a drag that steers, a track on a steered unit may slide along its run by the
// steering's carry (see tyres.ts). The 42069 Extreme Adventure steers its front track units 80
// LDU inboard of their tracks, with Ackermann, and its drive line is closed through the engine to
// the rear tracks; standing, rolling exactly, its steering stopped at 0.63 rad with the units
// pitching on their terrain pivots. Its knob is turned as a drag does, the drag's holds chosen.
describe("the 42069 Extreme Adventure's front track units, steered where it stands", () => {
  const model = 'omr/42069-1 Extreme Adventure.mpd';
  it.skipIf(!existsSync(model))('steer 1.5 rad of the knob each way, without pitching, lifting or turning their sprockets', async () => {
    for (const way of [1, -1]) {
      const { mech, kin } = await loadModel(model, true);
      const knob = mech.bodyOf[639];
      const joint = kin.parentLink(knob)!.joint;
      const start = [...kin.jointAngles];
      const heights = new Map(kin.contactTreads.map((i) => [i, kin.contactPoint(i)!.y]));
      expect(heights.size).toBe(8);
      kin.holdWhatTheDragDoesntNeed(knob, () => kin.jointMotion(joint) !== null, joint);
      let went = 0;
      for (let n = 0; n < 15; n++) went += kin.turnJoint(joint, way * 0.1);
      kin.letGoAfterDrag();
      expect(went).toBeCloseTo(way * 1.5, 6);
      const turned = (j: number) => kin.jointAngles[j] - start[j];
      // The steering pins (j284, j278) turn the units; their terrain pivots (j283, j277) and the
      // sprockets' axles (j271, j276) don't.
      expect(Math.abs(turned(284))).toBeGreaterThan(0.25);
      expect(Math.abs(turned(278))).toBeGreaterThan(0.25);
      for (const j of [283, 277, 271, 276]) expect(Math.abs(turned(j))).toBeLessThan(1e-6);
      for (const [i, y] of heights) expect(Math.abs(kin.contactPoint(i)!.y - y)).toBeLessThan(1e-6);
    }
  });
});
