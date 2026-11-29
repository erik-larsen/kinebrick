// Where each part is now: its body's pose times where the part was when the mechanism was read.
// Worked out again only for the parts of bodies whose pose changed since the last call, with the
// same values as working out every part (decision 379's step 4: on the 42043's first function a
// quarter of the check's time went to placing all the model's parts at each step). A part's
// placement is a new matrix whenever it changes, never changed in place, so a list returned
// earlier keeps the placements it had.

import type { Matrix4 } from 'three';

export function placements(): (poses: Matrix4[], bodyOf: number[], starts: Matrix4[]) => Matrix4[] {
  let placed: Matrix4[] = [];
  let startsSeen: Matrix4[] = [];
  let bodyOfSeen: number[] = [];
  // Each body's pose when its parts were last placed.
  let posesSeen: (number[] | undefined)[] = [];
  return (poses, bodyOf, starts) => {
    // Another reading (or other parts): every part is placed afresh.
    let fresh = bodyOf !== bodyOfSeen || starts.length !== startsSeen.length;
    for (let i = 0; !fresh && i < starts.length; i++) fresh = starts[i] !== startsSeen[i];
    if (fresh) {
      placed = [];
      posesSeen = [];
      bodyOfSeen = bodyOf;
      startsSeen = starts.slice();
    }
    const moved = poses.map((pose, b) => {
      const seen = posesSeen[b];
      const e = pose.elements;
      if (seen && seen.every((x, k) => x === e[k])) return false;
      posesSeen[b] = [...e];
      return true;
    });
    for (let i = 0; i < starts.length; i++) if (fresh || moved[bodyOf[i]]) placed[i] = poses[bodyOf[i]].clone().multiply(starts[i]);
    // The compare run (scripts/perf/compare.ts) checks each answer against placing every part.
    (globalThis as { kinebrickPlaced?: (...args: unknown[]) => void }).kinebrickPlaced?.(poses, bodyOf, starts, placed);
    return placed.slice();
  };
}
