import { existsSync, readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { modelSettings } from '../src/ldr.ts';
import { findSliders, positionToward, sliderMovedTo } from '../src/shift.ts';

// A selector set by place (decision 623): a driving ring's click-in place named by the clutch gear
// it stands against (see positionToward). The 42082's gate column ring p2727 between its gears p2711
// and p2732. Read from the OMR file, which a checkout on GitHub does not have.
const d = JSON.parse(readFileSync('data/sets/42082-1.json', 'utf-8'));
describe.skipIf(!existsSync(d.curated.model))('a ring set by the gear it locks', () => {
  it('goes to opposite places for its two gears, each nearer its own gear', async () => {
    const { parts, mech, table, text } = await loadModel(d.curated.model, true) as any;
    const ring = findSliders(parts, mech, table, modelSettings(text).slides).find((s) => s.part === 2727)!;
    const at = (i: number) => new Vector3().setFromMatrixPosition(parts[i].matrix);
    const place = (gear: number) => positionToward(parts, table, ring, gear);
    expect(place(2711)).toBe(-place(2732));
    expect(Math.abs(place(2711))).toBe(10);
    for (const gear of [2711, 2732]) {
      const near = new Vector3().setFromMatrixPosition(sliderMovedTo(parts, table, ring, place(gear))).distanceTo(at(gear));
      const far = new Vector3().setFromMatrixPosition(sliderMovedTo(parts, table, ring, -place(gear))).distanceTo(at(gear));
      expect(near).toBeLessThan(far);
    }
  }, 300_000);
});
