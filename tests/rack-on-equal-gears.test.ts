// A steering rack that goes from one of two equal gears on a shaft to the other is driven as before, so the model is not read afresh
// for it (see meshedOtherwise): the 8845 Dune Buggy's rack p59, on the 8 tooth gears p74 (as built) and p73 beside it.

import { existsSync } from 'node:fs';
import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { connectedPairs } from '../src/collisions.ts';
import { meshedOtherwise, meshNames, type Mechanism } from '../src/mechanism.ts';

const FILE = 'models/8845-Dune Buggy.mpd';
const [RACK, BUILT, BESIDE] = [59, 74, 73];

describe.skipIf(!existsSync('ldraw/parts'))('a rack on two equal gears of one shaft', () => {
  // The parts named as moved otherwise, with the rack gone so many LDU along the shaft.
  const moved = (mech: Mechanism, along: number) => {
    const [rack, shaft] = [RACK, BUILT].map((part) => mech.gears.find((g) => g.part === part)!);
    const poses = mech.bodies.map((_, body) => new Matrix4().setPosition(body === rack.body ? shaft.axis.clone().multiplyScalar(along) : new Vector3()));
    return meshedOtherwise(mech, poses, meshNames(mech.gears, mech.meshes)).map(([part]) => part).sort((a, b) => a - b);
  };

  it('counts neither the going over nor the way there, and counts the rack that has left both', async () => {
    const { mech } = await loadModel(FILE, false);
    for (const along of [0, 6, 10, 14, 20, 30]) expect(moved(mech, along)).toEqual([]);
    for (const along of [-20, 40]) expect(moved(mech, along)).toEqual([RACK, BUILT]);
  });

  it('counts it where the gears are not one on a shaft, or not of one size', async () => {
    const { mech } = await loadModel(FILE, false);
    const beside = mech.gears.find((g) => g.part === BESIDE)!;
    for (const other of [{ ...beside, body: 0 }, { ...beside, radius: beside.radius + 0.2 }]) {
      expect(moved({ ...mech, gears: mech.gears.map((g) => (g === beside ? other : g)) }, 20)).toEqual([RACK, RACK, BESIDE, BUILT]);
    }
  });

  it('tests neither gear against the rack', async () => {
    const { mech } = await loadModel(FILE, false);
    for (const gear of [BUILT, BESIDE]) expect(connectedPairs(mech).has(`${RACK},${gear}`)).toBe(true);
  });
});
