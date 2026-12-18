// The mechanisms kept from readings after a shift (src/readings.ts, decision 739's order): a reading
// used again equals one made afresh. Every click-in position of each slider of three sets is
// visited twice, as the viewer reads a shift (readAsBuilt, at rest: the ring and its riders moved,
// the rest as built); the second visit takes the kept mechanism, which is compared whole (bodies,
// joints, connections, gears, meshes, couplings, loops: every field, numbers to 6 decimals) with a
// fresh reading. Between visits each kept mechanism is used, a Kinematics made on it and its first
// joint that moves turned, so that nothing the solver does to it goes unseen.
import { existsSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';
import type { PlacedPart } from '../src/ldr.ts';
import type { Mechanism } from '../src/mechanism.ts';
import { KeptReadings, readingKey } from '../src/readings.ts';
import { findSliders, sliderMovedTo } from '../src/shift.ts';

const SETS = ['42029-1', '42094-1', '8258-1'];
const fileOf = (set: string) => (existsSync('omr') ? readdirSync('omr').find((f) => f.startsWith(`${set} `) && f.endsWith('.mpd')) : undefined);

// The mechanism as JSON, numbers to 6 decimals, its loose parts' boxes left out (the viewer works
// them out at each reading, see main.ts's read).
const whole = (mech: Mechanism) => JSON.stringify({ ...mech, looseBoxes: undefined }, (_, v) => (typeof v === 'number' ? Math.round(v * 1e6) / 1e6 || 0 : v));

// The OMR files are not in the repository: on GitHub the test is skipped.
if (SETS.every(fileOf)) {
  describe('mechanisms kept from readings after a shift', () => {
    for (const set of SETS) {
      it(`equal fresh ones at every slider position of the ${set}, visited twice`, async () => {
        const model = await loadModel(`omr/${fileOf(set)}`, true);
        const sliders = findSliders(model.parts, model.mech, model.table, model.slides);
        expect(sliders.length).toBeGreaterThan(0);
        // The model with one slider moved to `position`, as readAsBuilt places it.
        const placedAt = (slider: (typeof sliders)[number], position: number): PlacedPart[] => {
          const by = sliderMovedTo(model.parts, model.table, slider, position).multiply(model.parts[slider.part].matrix.clone().invert());
          const moved = new Set(slider.riders ?? [slider.part]);
          return model.parts.map((p, i) => (moved.has(i) ? { ...p, matrix: by.clone().multiply(p.matrix) } : p));
        };
        const visits = sliders.flatMap((slider) => slider.positions.map((position) => placedAt(slider, position)));
        const kept = new KeptReadings(visits.length);
        const keyOf = (placed: PlacedPart[]) => readingKey(placed, [], new Set(), new Set());
        for (const placed of visits) {
          const mech = kept.mechanism(keyOf(placed), () => model.read(placed).mech);
          const kin = new Kinematics(mech);
          const j = mech.joints.findIndex((_, k) => kin.jointMotion(k) !== null);
          if (j >= 0) kin.turnJoint(j, 0.3);
        }
        for (const placed of visits) {
          const key = keyOf(placed);
          expect(kept.has(key)).toBe(true);
          expect(whole(kept.mechanism(key, () => { throw new Error('not kept'); }))).toBe(whole(model.read(placed).mech));
        }
      }, 240_000);
    }
  });
} else describe.skip('mechanisms kept from readings after a shift', () => it('needs the OMR files', () => {}));

describe('the kept readings', () => {
  it('keep the newest, at most their limit, and hand back the one asked for', () => {
    const kept = new KeptReadings(2);
    const mech = (n: number) => ({ n }) as unknown as Mechanism;
    kept.mechanism('a', () => mech(1));
    kept.mechanism('b', () => mech(2));
    expect(kept.mechanism('a', () => mech(9))).toEqual(mech(1)); // 'a' is the newest now
    kept.mechanism('c', () => mech(3));
    expect([kept.has('a'), kept.has('b'), kept.has('c')]).toEqual([true, false, true]);
    kept.clear();
    expect(kept.size).toBe(0);
  });
});
