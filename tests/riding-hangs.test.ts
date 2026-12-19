import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { neverStops } from '../src/mechanism.ts';

// A loose group that rides on a part hanging on a string hangs with it, and isn't counted loose
// (buildMechanism in src/mechanism.ts). Both helicopters thread a small steering wheel on the winch's
// string and tie the hook under it; the file's rope ends at the wheel, and nothing joins the hook to it.
describe('a loose part that rides on a part hanging on a string', () => {
  const cases: [string, string, number, number[]][] = [
    ["the 42092 Rescue Helicopter's hook", 'omr/42092-1 Rescue Helicopter.mpd', 310, [311]],
    ["the 42052 Heavy Lift Helicopter's hook and the part beside it", 'omr/42052-1 Heavy Lift Helicopter.mpd', 214, [215, 1242]],
  ];
  for (const [what, model, wheel, riders] of cases)
    it.skipIf(!existsSync(model))(`hangs with it: ${what}`, async () => {
      const { mech } = await loadModel(model, true);
      const string = mech.strings.find((s) => s.hook?.body === mech.bodyOf[wheel]);
      expect(string).toBeDefined();
      for (const part of riders) {
        expect([part, mech.bodyOf[part]]).toEqual([part, mech.bodyOf[wheel]]);
        expect([part, mech.loose.includes(part)]).toEqual([part, false]);
      }
      expect(mech.loose.includes(wheel)).toBe(false);
      // Kept apart, as parts that still never stop a motion (a load on a string is pushed aside).
      for (const part of riders) expect([part, mech.riding?.includes(part)]).toEqual([part, true]);
      expect(mech.riding?.includes(wheel)).toBe(false);
      for (const part of riders) expect(neverStops(mech).has(part)).toBe(true);
      expect(neverStops(mech).has(wheel)).toBe(false);
    });
});
