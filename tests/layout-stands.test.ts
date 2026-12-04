// On a train layout only the track and the trains stand on their own (decision 555): the largest group
// of parts doesn't. The 4543's tractor, standing on its flatbed with no joint to it, was the largest
// group, stood still as the flatbed ran on, and stopped the train at 10 LDU; now it is loose, and
// rides as a load with what it stands on (see loads in trains.ts).
import { existsSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { findLooseParts } from '../src/inference/shared.ts';
import type { Connection } from '../src/mechanism.ts';

describe('on a train layout, only the track and the trains stand on their own', () => {
  // Parts 0 to 2 joined (the largest group, a tractor), 3 and 4 joined (a car, with a train wheel, an anchor).
  const joined: Connection[] = [
    { male: 0, female: 1, kind: 'rigid', from: new Vector3(), to: new Vector3() },
    { male: 1, female: 2, kind: 'rigid', from: new Vector3(), to: new Vector3() },
    { male: 3, female: 4, kind: 'rigid', from: new Vector3(), to: new Vector3() },
  ];
  it('the largest group stands, as before, unless told otherwise', () => {
    expect(findLooseParts(5, joined, new Set([4]))).toEqual([]);
  });
  it("on a layout it doesn't: it is loose, and rides with what it stands on", () => {
    expect(findLooseParts(5, joined, new Set([4]), false)).toEqual([0, 1, 2]);
  });
  it('with no anchors at all, the largest group stands still', () => {
    expect(findLooseParts(5, joined, new Set(), false)).toEqual([3, 4]);
  });

  const layout = 'models/trains/4543-Railroad Tractor Flatbed.mpd';
  it.skipIf(!existsSync('ldraw'))("the 4543's tractor rides with its flatbed, and the trailer hitched to it", async () => {
    const { parts, mech } = await loadModel(layout, true);
    const flatbed = parts.findIndex((p) => p.submodel === '4543 - train car.ldr' && p.name === '2873.dat');
    // Most of the tractor's parts (all but its wheels and what turns) share the flatbed's body.
    const tractorParts = parts.flatMap((p, i) => (p.submodel === '4543 - tractor.ldr' ? [i] : []));
    const onFlatbed = tractorParts.filter((i) => mech.bodyOf[i] === mech.bodyOf[flatbed]).length;
    expect(onFlatbed).toBeGreaterThan(tractorParts.length / 2);
    // And its trailer, hitched on a ball joint and standing on the same flatbed on wheels of its own (decision 561).
    const trailerParts = parts.flatMap((p, i) => (p.submodel === '4543 - trailer.ldr' ? [i] : []));
    expect(trailerParts.filter((i) => mech.bodyOf[i] === mech.bodyOf[flatbed]).length).toBeGreaterThan(trailerParts.length / 2);
  });
});
