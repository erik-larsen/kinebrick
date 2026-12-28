// The way free to a model before what stands in its way (its set's list's `obstacles`, see
// src/obstacles.ts), for the locomotion test: a model that is stopped there can't go its whole turn of a
// wheel, and one that goes on past it went through. Measured from the boxes round the parts as they
// stand before the stroke, never written down.
import { Matrix4, Vector3 } from 'three';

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

// The part that a folding trailer is followed by: one of the body that holds the most of the towed parts. Not one
// of the hitch's body, which may be the loose ball or pin between the two, turning as it likes (the 42106's p321).
export function trailerPart(towed: number[], bodyOf: number[]): number {
  const held = new Map<number, number[]>();
  for (const part of towed) held.set(bodyOf[part], [...(held.get(bodyOf[part]) ?? []), part]);
  return [...held.values()].sort((a, b) => b.length - a.length)[0][0];
}

// The towed parts that a folding trailer left behind: those more than `bar` LDU off where the trailer's own body
// carried them (`carry`, its move from before to after). Not by how far each went: a trailer that folds as one
// piece turns round its hitch, and its wheels go less than half its truck's way (the 42106's: 133 to 151 LDU of 304).
export function leftByTrailer(towed: number[], before: number[][], after: number[][], carry: Matrix4, bar: number): number[] {
  return towed.filter((i) => new Vector3().fromArray(before[i]).applyMatrix4(carry).distanceTo(new Vector3().fromArray(after[i])) > bar);
}

// A trailer on its hitch: the hitch's point and the middle of the trailer's ground wheels, in LDU.
export type Hitch = { at: [number, number, number]; wheels: [number, number, number] };

// How finely the fold is looked through, in radians (half a degree).
const FOLD_STEP = Math.PI / 360;

// How far a model goes along `dir` (level) until the trailer it pushes before it has folded against it, at the
// box `trailer` of one of the trailer's parts and the box `model` of one of its own. A trailer that stands askew
// to the way turns further round its hitch, as a real one does: the 42106 Stunt Show Truck's, drawn at 30
// degrees, meets its truck at 64. Its wheels don't slip sideways, so at an angle a to the way it turns by
// sin(a) / length for each LDU, and from a to b takes length * ln(tan(b / 2) / tan(a / 2)): 303 LDU for the
// 42106, which the solver stops at 304. b is where the two boxes meet as the trailer turns. Null if it is pulled, or stands
// straight before the way (nothing folds it then), or the two meet from the start or never.
export function foldWay(model: Corners, trailer: Corners, hitch: Hitch, dir: [number, number, number]): number | null {
  const [ux, uz] = [hitch.wheels[0] - hitch.at[0], hitch.wheels[2] - hitch.at[2]];
  // The trailer's angle to the way, within half a turn either side.
  const off = Math.atan2(uz, ux) - Math.atan2(dir[2], dir[0]);
  const askew = Math.atan2(Math.sin(off), Math.cos(off));
  const a = Math.abs(askew);
  if (a < FOLD_STEP || a >= Math.PI / 2) return null;
  // A box as seen from above, turned round the hitch by an angle: its corners, and the directions square to its edges.
  const seen = (box: Corners, by: number) => {
    const at = box.map((c) => {
      const [x, z] = [c[0] - hitch.at[0], c[2] - hitch.at[2]];
      return [x * Math.cos(by) - z * Math.sin(by), x * Math.sin(by) + z * Math.cos(by)];
    });
    return { at, across: [1, 2, 4].map((n) => [at[0][1] - at[n][1], at[n][0] - at[0][0]]).filter((v) => Math.hypot(v[0], v[1]) > 1e-6) };
  };
  const span = (xs: number[]) => [Math.min(...xs), Math.max(...xs)];
  const overlap = (p: number[], q: number[]) => p[0] < q[1] && q[0] < p[1];
  const heights = (box: Corners) => span(box.map((c) => c[1]));
  if (!overlap(heights(model), heights(trailer))) return null;
  // Two boxes meet unless they lie apart along a direction square to one of their edges.
  const still = seen(model, 0);
  const meet = (by: number) => {
    const turned = seen(trailer, by);
    return [...still.across, ...turned.across].every((v) => overlap(span(still.at.map((c) => c[0] * v[0] + c[1] * v[1])), span(turned.at.map((c) => c[0] * v[0] + c[1] * v[1]))));
  };
  if (meet(0)) return null;
  for (let b = a + FOLD_STEP; b < Math.PI; b += FOLD_STEP) {
    if (meet(Math.sign(askew) * (b - a))) return Math.hypot(ux, uz) * Math.log(Math.tan((b - FOLD_STEP) / 2) / Math.tan(a / 2));
  }
  return null;
}

// How far short of that a model may stop, in LDU. A stop is found by the parts' own shapes, inside their
// boxes, so the 42082 Rough Terrain Crane goes 48 to 52 LDU further than its free way of 295 (its wall frames
// stand askew; in Node, 25 December 2026). Only two flat faces square to the way would stop it at
// the boxes, and then short of them by what is left of the last step.
export const FREE_WAY_SHORT = 1;

// The verdict on a way (a push or a wheel's turn) that asks for `least` LDU, where a list names obstacles.
// `free`: see freeWay, or foldWay. `stopped`: the last two parts that refused a step, or null. `isObstacle`: whether a part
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
