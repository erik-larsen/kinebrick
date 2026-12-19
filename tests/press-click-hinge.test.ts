import { existsSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { pinsToFree } from '../src/mechanism.ts';
import { partToFreeFor, pinsForDrag } from '../src/pinSearch.ts';

// A press on a limb that hangs on a click hinge frees the hinge's bend, not the limb's twist about
// its own length (partToFreeFor in src/pinSearch.ts; the ruling of 17 December 2026). Each part is
// pressed at its middle as built, as the viewer's pin helper is asked (see viewer-pins.test.ts).
describe("the press's choice between a click hinge's bend and twist", () => {
  const ask = async (model: string, parts: number[]) => {
    const loaded = await loadModel(model, true);
    const allFree = loaded.allFree(loaded.parts);
    const build = (freed: Set<number>) => loaded.read(loaded.parts, freed).mech;
    return parts.map((part) => {
      const at = new Vector3().setFromMatrixPosition(loaded.parts[part].matrix);
      return { part, pins: pinsForDrag(build, allFree, part, at, new Set(), false), own: pinsToFree(allFree, part), for: partToFreeFor(allFree, part, at) };
    });
  };
  const droid = 'omr/8012-1 Super Battle Droid.mpd';
  // Each thigh, shin and foot (a toothed socket, 41681), with the toothed ring (41680) its pin
  // twists in and the two hinge halves (41679) the ring bends between.
  const limbs = [
    { part: 2378, ring: 2387, halves: [2386, 2388] },
    { part: 2363, ring: 2369, halves: [2370, 2371] },
    { part: 2012, ring: 2352, halves: [2353, 2354] },
    { part: 2431, ring: 2440, halves: [2439, 2441] },
    { part: 2416, ring: 2422, halves: [2423, 2424] },
    { part: 2396, ring: 2405, halves: [2406, 2407] },
  ];
  it.skipIf(!existsSync(droid))("frees the two hinge halves, the bend, for each of the 8012 Super Battle Droid's six limbs, whose own joint is the twist", async () => {
    const got = await ask(droid, limbs.map((l) => l.part));
    limbs.forEach((l, i) => {
      expect([l.part, got[i].own]).toEqual([l.part, [l.ring]]); // the joint the limb hangs on: its pin in the ring's socket
      expect([l.part, got[i].for]).toEqual([l.part, l.ring]);
      expect([l.part, [...got[i].pins].sort()]).toEqual([l.part, l.halves]);
    });
  });
  // The forearms hang on the bend already, with the twist above: the press is as it was.
  it.skipIf(!existsSync(droid))("frees the hinge halves for the 8012's two forearms, as before", async () => {
    const got = await ask(droid, [3083, 3481]);
    expect(got.map((g) => [...g.pins].sort())).toEqual([[3455, 3457], [3846, 3848]]);
    for (const g of got) expect([g.part, g.for, g.pins]).toEqual([g.part, g.part, g.own]);
  });
  // Two crossing stiff joints in a row without a click joint (friction pins) are left alone: three
  // of the 18 such places outside the 8012.
  const others: [string, string, number[]][] = [
    ["the 42109 Top Gear Rally Car's panels", 'omr/42109-1 App-Controlled Top Gear Rally Car.mpd', [916, 922]],
    ["the 42043 Arocs's stick", 'omr/42043-1 Mercedes-Benz Arocs 3245.mpd', [7052]],
    ["the 9393 Tractor's rocker", 'omr/9393-1 Tractor.mpd', [229]],
  ];
  for (const [what, model, parts] of others)
    it.skipIf(!existsSync(model))(`leaves the press on ${what} as it was: no click joint there`, async () => {
      for (const g of await ask(model, parts)) expect([g.part, g.for, g.pins]).toEqual([g.part, g.part, g.own]);
    });
});
