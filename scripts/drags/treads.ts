// What a ground wheel's or track's tread did between two looks, for the locomotion test (locomote.ts).
import { Matrix4, Quaternion, Vector3 } from 'three';

// A row passes where the body its tread stands on goes at least ROW_SHARE of what the tread rolled (the
// solver's own figure), at the point over the tread's middle: a tyre's goes all of it, a track's 1.12 to
// 1.18 (its end wheel further from where a one-track drive pivots the model than its run on the ground),
// in Node on the ten rows of 2026-12-15.
export const ROW_SHARE = 0.75;
// A ground tread counts as rolled by a row from this far (LDU, the solver's figure); another tread is
// noted as slipping where its rolled length and its body's travel over its middle differ by more than
// ROW_SLIP of what it rolled (the orchestrator's ruling of 2026-12-16).
const ROW_ROLLED = 1;
const ROW_SLIP = 0.25;
// A tread counts as turned about its own axle where it rolled at least this many times as far as its middle
// was carried, along its way there, as seen from the body it stands on (the orchestrator's ruling of
// 26 December 2026: by what moves, not by a word in the list). Landing gear that folds under a plane carries
// its wheels, and they roll a little as it sinks: the 42066's rolled 9 LDU and were carried about 44. The
// 42020's castor, swung round and round, rolls as far as it is carried, and is never far from where it
// began: so the way counts, not how far off it came. A wheel on a spring is carried a little and rolls on.
const OWN_AXLE = 2;

const dist = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const round = (x: number) => Math.round(x * 10) / 10;

// Each ground tread as the solver has it now, by a part of its body and which of that part's treads it is
// (found again after the parts are read afresh; a track's run has a tread at each end, both on the part that
// carries the run: the 42069's, 180 LDU apart): how far the solver has rolled it (Kinematics.treadTravel), its middle, the body it
// stands on (a part of it, and that body's place), the radius it rolls at, and what shows it turning
// on the screen: its part's place, or for a track's wheel a link's.
export type Tread = { part: number; nth: number; rolled: number; center: number[]; standPart: number; stand: number[]; radius: number; shown: number[]; track: boolean };

// What is kept of each tread, by its part and which of its treads (treadKey), over every look at it: whether it turned on the screen (after
// exactly a whole turn it stands as it stood: the 8245's motor way), the furthest it rolled, and how
// far its middle was carried in all, up to where it was at the last look (`at`).
export const treadKey = (t: Tread) => `${t.part}.${t.nth}`;
export type Kept = Map<string, { part: number; seen: boolean; rolled: number; carried: number; at: Vector3 }>;

// Whether no tread rolled because the wheels were carried about, or left the ground.
export const wasCarried = (before: Tread[], kept: Kept) => before.some((b) => !kept.has(treadKey(b)) || kept.get(treadKey(b))!.carried >= ROW_ROLLED);

// A row's measure (the orchestrator's rulings of 2026-12-15 and 2026-12-16): each ground tread the
// row rolled (by the solver's own figure, at least ROW_ROLLED LDU), how far the body it stands on went
// at the point over its middle, and whether it turned on the screen (its part's turn, or for a track
// a link's move). The row is judged on the largest of them (rolling radius) that rolled at least half
// a turn, the one rolled furthest of equal ones; none such, the largest that rolled, as not judged. A
// small roller the solver turns faster than the ground goes is a fault of its own, not a failure of
// the model to go with its drive: judged on the furthest, the 42094's Crawler tracks row read 0.58 on
// its roller p1142 in two runs of three, 1.17 on its sprocket p1345 in the third. Each other tread is
// noted as slipping where its rolled length and that travel differ by more than ROW_SLIP of it.
function treadMeasure(b: Tread, t: Tread, kept: Kept) {
  const rolled = Math.abs(t.rolled - b.rolled);
  const over = new Vector3(...(b.center as [number, number, number])).applyMatrix4(new Matrix4().fromArray(b.stand).invert()).applyMatrix4(new Matrix4().fromArray(t.stand));
  const travel = over.distanceTo(new Vector3(...(b.center as [number, number, number])));
  const q = (e: number[]) => new Quaternion().setFromRotationMatrix(new Matrix4().fromArray(e));
  const turned = t.track ? dist(b.shown.slice(12, 15), t.shown.slice(12, 15)) > 0.5 : q(b.shown).angleTo(q(t.shown)) > 0.01;
  const from = (x: Tread) => new Vector3(...(x.center as [number, number, number])).applyMatrix4(new Matrix4().fromArray(x.stand).invert());
  const was = kept.get(treadKey(t));
  const seen = turned || !!was?.seen;
  const at = from(t);
  const carried = (was?.carried ?? 0) + at.distanceTo(was?.at ?? from(b));
  kept.set(treadKey(t), { part: t.part, seen, rolled: Math.max(was?.rolled ?? 0, rolled), carried, at });
  return { part: t.part, carried, standPart: t.standPart, radius: t.radius, rolled, halfTurn: Math.PI * t.radius, travel, share: rolled > 1e-6 ? travel / rolled : 0, seen, standBefore: b.stand, standAfter: t.stand };
}
export function rowMeasure(before: Tread[], now: Tread[], kept: Kept) {
  const all = now.flatMap((t) => { const b = before.find((x) => treadKey(x) === treadKey(t)); return b ? [treadMeasure(b, t, kept)] : []; }).filter((m) => m.rolled >= ROW_ROLLED && m.rolled >= OWN_AXLE * m.carried);
  if (!all.length) return null;
  // Largest first (radii equal to a tenth of an LDU), then furthest rolled.
  const order = (x: { radius: number; rolled: number }, y: { radius: number; rolled: number }) => Math.round(y.radius * 10) - Math.round(x.radius * 10) || y.rolled - x.rolled;
  const eligible = all.filter((m) => m.rolled >= m.halfTurn).sort(order);
  const chosen = eligible[0] ?? [...all].sort(order)[0];
  // Done once the largest tread rolling has rolled half a turn (a small roller gets there first).
  const done = chosen.rolled >= chosen.halfTurn && Math.round(chosen.radius * 10) >= Math.round(Math.max(...all.map((m) => m.radius)) * 10);
  const slips = all.filter((m) => m !== chosen && Math.abs(m.rolled - m.travel) > ROW_SLIP * m.rolled).map((m) => ({ part: m.part, rolled: round(m.rolled), travel: round(m.travel) }));
  return { ...chosen, done, slips };
}
