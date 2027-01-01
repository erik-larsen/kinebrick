// Where the viewer draws the links of a chain or track (see Loop in mechanism.ts). A file of its own, as the reading of the
// mechanism uses paths.ts.

import type { Matrix4 } from 'three';
import { stepsFromFrame } from './inference/loops.ts';
import type { Mechanism } from './mechanism.ts';
import { loopLinks } from './paths.ts';

// Where a loop's links are drawn: `body` carries them, each at its place in `at(travel)`. `starts`: where each part was as the
// mechanism was read. Where they can't run round (no wheel was found for the loop, or its circles make no path), they stand
// still together, and `why` says so. Left each on the body it was read with, those on a wheel turned with it and the
// rest stood still: the 42055's belt of 66 links came up to 134 LDU apart (found 31 December 2026).
export function linksOf(mech: Mechanism, loop: number, starts: Matrix4[]): { body: number; at: (travel: number) => Matrix4[]; why: string | null } {
  const { path, wheels, links } = mech.loops[loop];
  const built = links.map((i) => starts[i].clone());
  let why = 'no wheel was found for it';
  if (wheels.length) {
    try {
      return { body: wheels[0].mount, at: loopLinks(path.points, built, path.byHand && path.halfWidth !== undefined, path.middle), why: null };
    } catch (err) {
      why = (err as Error).message;
    }
  }
  // With no wheel known, on the body nearest the frame of those its links were read with.
  const steps = stepsFromFrame(mech.joints);
  const far = (b: number) => steps[b] ?? Infinity;
  const body = wheels[0]?.mount ?? links.map((i) => mech.bodyOf[i]).reduce((best, b) => (far(b) < far(best) ? b : best));
  return { body, at: () => built, why };
}
