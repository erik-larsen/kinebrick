// The way free to a model before what stands in its way (its set's list's `obstacles`, see
// src/obstacles.ts), for the locomotion test: a model that is stopped there can't go its whole turn of a
// wheel, and one that goes on past it went through. Measured from the boxes round the parts as they
// stand before the stroke, never written down.
import { Vector3 } from 'three';

// A part's box as it stands: its eight corners, in LDU.
export type Corners = [number, number, number][];

// How far the model goes along `dir` (level) until the first box of one of its parts reaches the first of
// the obstacle's: among the pairs that meet across the way and in height, and whose obstacle isn't
// behind. Null if none is in the way. 0 or less: they overlap from the start, which says nothing, as a box is
// larger than its part.
export function freeWay(model: Corners[], obstacle: Corners[], dir: [number, number, number]): number | null {
  const along = new Vector3(dir[0], 0, dir[2]).normalize();
  const across = new Vector3(-along.z, 0, along.x);
  const spans = (box: Corners) => {
    const over = (v: (c: [number, number, number]) => number) => [Math.min(...box.map(v)), Math.max(...box.map(v))];
    return { along: over((c) => c[0] * along.x + c[2] * along.z), across: over((c) => c[0] * across.x + c[2] * across.z), height: over((c) => c[1]) };
  };
  const meet = (a: number[], b: number[]) => a[0] < b[1] && b[0] < a[1];
  const ahead = obstacle.map(spans);
  let least: number | null = null;
  for (const m of model.map(spans)) {
    for (const o of ahead) {
      if (!meet(m.across, o.across) || !meet(m.height, o.height) || o.along[1] <= m.along[0]) continue;
      const gap = o.along[0] - m.along[1];
      if (least === null || gap < least) least = gap;
    }
  }
  return least;
}

// How far short of that a model may stop, in LDU. A stop is found by the parts' own shapes, inside their
// boxes, so the 42082 Rough Terrain Crane goes 48 to 52 LDU further than its free way of 295 (its wall frames
// stand askew; in Node, 25 December 2026). Only two flat faces square to the way would stop it at
// the boxes, and then short of them by what is left of the last step.
export const FREE_WAY_SHORT = 1;

// The verdict on a way (a push or a wheel's turn) that asks for `least` LDU, where a list names obstacles.
// `free`: see freeWay. `stopped`: the last two parts that refused a step, or null. `isObstacle`: whether a part
// is named. `leftBehind`: whether a part was. Null: no obstacle within `least`, judged as every other model.
export function atObstacle(w: { free: number | null; least: number; travel: number; stopped: [number, number] | null; leftBehind: boolean }, isObstacle: (part: number) => boolean): { passes: boolean; why?: string } | null {
  if (w.free === null || w.free >= w.least) return null;
  const say = (why: string) => ({ passes: false, why });
  if (w.free <= 0) return say(`its box overlaps the obstacle's from the start (${w.free.toFixed(1)} LDU): its free way can't be measured`);
  if (w.travel >= w.least) return say(`went ${w.travel.toFixed(1)} LDU, through the obstacle ${w.free.toFixed(1)} LDU ahead`);
  if (!w.stopped || isObstacle(w.stopped[0]) === isObstacle(w.stopped[1])) return say(`stopped, but not by the obstacle ${w.free.toFixed(1)} LDU ahead`);
  if (w.travel < w.free - FREE_WAY_SHORT) return say(`stopped after ${w.travel.toFixed(1)} LDU, short of the obstacle ${w.free.toFixed(1)} LDU ahead`);
  return w.leftBehind ? say('left parts behind') : { passes: true };
}
