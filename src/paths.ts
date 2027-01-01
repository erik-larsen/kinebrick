// Where a chain's or track's links go as it moves round its wheels (see Loop in mechanism.ts).
//
// A loop's path goes round the circle of each wheel it wraps, in turn, and along the straight
// runs between them, each run leaving one circle and meeting the next at a tangent. A link
// moved along the path by a distance keeps its place relative to the path: it's carried from
// where the path was at its start to where the path is that far on, turned with it.

import { Matrix4, Vector2, Vector3 } from 'three';
import { PathPoint, type PlacedPath } from './ldr.ts';

// One piece of the path: an arc round a circle, or a straight run.
interface Piece {
  length: number;
  // For an arc: its circle's middle, radius, which way it goes round (1 or -1, about the
  // path's axis) and the angle it starts at. For a straight run: where it starts and its
  // direction.
  center?: Vector2;
  radius?: number;
  turn?: number;
  start?: number;
  from?: Vector2;
  dir?: Vector2;
  // How far along the path's axis it lies, as it starts and as it ends: 0 but where the path leans.
  out: [number, number];
}

// How far (LDU) two circles of a loop may overlap and still be taken as touching (see LoopPath).
const TOUCH = 2;
// How far (LDU) a loop's circles may lie out of the first one's plane: for a path that is drawn in that plane, and for the
// links of a chain or track, whose path leans with them (see loopLinks).
const IN_PLANE = 1;
const LEAN = 5;

export class LoopPath {
  readonly length: number;
  private pieces: Piece[];
  private origin: Vector3; // the plane the path lies in: a point on it, and two directions in it
  private u: Vector3;
  private v: Vector3;
  private axis: Vector3;

  // The path round circles (all with parallel axes, in one plane), or throws if they aren't. With `leans`, each circle
  // keeps its own place along the axis, and each straight run goes evenly from one's to the next's;
  // and a point that is no circle is gone through (LDCad gives it a radius too, 20 mostly, which its curve has no use for).
  constructor(points: PathPoint[], leans = false) {
    this.axis = points[0].axis.clone().normalize();
    this.origin = points[0].center.clone();
    this.u = new Vector3(1, 0, 0).cross(this.axis);
    if (this.u.length() < 0.1) this.u = new Vector3(0, 1, 0).cross(this.axis);
    this.u.normalize();
    this.v = new Vector3().crossVectors(this.axis, this.u);
    const circles = points.map((p) => {
      const d = p.center.clone().sub(this.origin);
      const out = d.dot(this.axis);
      if (Math.abs(out) > (leans ? LEAN : IN_PLANE) || Math.abs(Math.abs(p.axis.dot(this.axis)) - 1) > 1e-3) throw new Error('A loop whose circles are not in one plane');
      // Which way the path goes round, about the path's axis rather than the circle's own.
      return { c: new Vector2(d.dot(this.u), d.dot(this.v)), r: leans && !p.circle ? 0 : p.radius, turn: p.turn * Math.sign(p.axis.dot(this.axis)), out: leans ? out : 0 };
    });
    // The straight run from each circle to the next: its direction t, leaving circle 1 at
    // c1 + turn1 r1 m and meeting circle 2 at c2 + turn2 r2 m, where m is t turned a right angle
    // clockwise (a point going round anticlockwise has its direction a right angle anticlockwise
    // of where it is from the middle).
    const runs = circles.map((a, i) => {
      const b = circles[(i + 1) % circles.length];
      const d = b.c.clone().sub(a.c);
      const k = a.turn * a.r - b.turn * b.r;
      const theta = Math.atan2(d.y, d.x);
      const spread = Math.acos(Math.max(-1, Math.min(1, k / d.length())));
      // Two circles the path crosses between that touch (or overlap by up to TOUCH) have a run of
      // no length, square to the line between their middles: the path goes straight from one onto
      // the other. The circles that fit a track placed by hand can (the 8275 Bulldozer's: its
      // rollers' circles overlap the wide circle between them by 1.16 LDU, which rounding let
      // through in node and not in the viewer, so the viewer drew its links on their bodies).
      const touching = Math.abs(k) >= d.length() && Math.abs(k) - d.length() <= TOUCH;
      for (const phi of [theta + spread, theta - spread]) {
        const m = new Vector2(Math.cos(phi), Math.sin(phi));
        const t = new Vector2(-m.y, m.x);
        if (d.dot(t) > 0 || touching) return { from: a.c.clone().addScaledVector(m, a.turn * a.r), to: b.c.clone().addScaledVector(m, b.turn * b.r), t };
      }
      throw new Error('No straight run between two circles of a loop');
    });
    this.pieces = [];
    circles.forEach((circle, i) => {
      const arrive = runs[(i + circles.length - 1) % circles.length].to;
      const leave = runs[i].from;
      const start = Math.atan2(arrive.y - circle.c.y, arrive.x - circle.c.x);
      const end = Math.atan2(leave.y - circle.c.y, leave.x - circle.c.x);
      let sweep = circle.turn * (end - start);
      while (sweep < 0) sweep += 2 * Math.PI;
      while (sweep >= 2 * Math.PI) sweep -= 2 * Math.PI;
      this.pieces.push({ length: sweep * circle.r, center: circle.c, radius: circle.r, turn: circle.turn, start, out: [circle.out, circle.out] });
      const run = runs[i];
      this.pieces.push({ length: run.to.distanceTo(run.from), from: run.from, dir: run.t, out: [circle.out, circles[(i + 1) % circles.length].out] });
    });
    this.length = this.pieces.reduce((sum, p) => sum + p.length, 0);
  }

  // Where the path is `s` LDU along (round and round), as a placement: its origin on the path,
  // its x along the path, its z along the path's axis.
  frameAt(s: number): Matrix4 {
    let rest = ((s % this.length) + this.length) % this.length;
    let piece = this.pieces[0];
    for (piece of this.pieces) {
      if (piece.length && rest <= piece.length) break; // (a point that is no circle has no length to stand on)
      rest -= piece.length;
    }
    let at: Vector2;
    let dir: Vector2;
    if (piece.center) {
      const angle = piece.start! + (piece.turn! * rest) / piece.radius!;
      const out = new Vector2(Math.cos(angle), Math.sin(angle));
      at = piece.center.clone().addScaledVector(out, piece.radius!);
      dir = new Vector2(-out.y, out.x).multiplyScalar(piece.turn!);
    } else {
      at = piece.from!.clone().addScaledVector(piece.dir!, rest);
      dir = piece.dir!.clone();
    }
    const x = this.u.clone().multiplyScalar(dir.x).addScaledVector(this.v, dir.y);
    const y = new Vector3().crossVectors(this.axis, x);
    const [from, to] = piece.out;
    const out = piece.length ? from + ((to - from) * rest) / piece.length : from;
    const p = this.origin.clone().addScaledVector(this.u, at.x).addScaledVector(this.v, at.y).addScaledVector(this.axis, out);
    return new Matrix4().makeBasis(x, y, this.axis).setPosition(p);
  }

  // Where on `other`, a path of as many circles, the place `s` LDU along this one is: as far through the same piece of it.
  placeOn(other: LoopPath, s: number): number {
    let rest = ((s % this.length) + this.length) % this.length;
    let before = 0;
    for (let i = 0; i < this.pieces.length; i++) {
      const [mine, its] = [this.pieces[i].length, other.pieces[i].length];
      if (rest <= mine) return before + (mine ? (rest / mine) * its : 0);
      rest -= mine;
      before += its;
    }
    return before;
  }

  // How long it is but for its last run: the chain's own length, where that run is the gap of one that doesn't close up (see openPath).
  get chainLength(): number {
    return this.length - this.pieces[this.pieces.length - 1].length;
  }

  // The straight run `s` LDU along the path is on, or null if it's going round a circle: how far
  // the run reaches back from there and on from there, and the circles (indices into the path's
  // points) it runs from and to.
  runAt(s: number): { back: number; on: number; from: number; to: number } | null {
    let rest = ((s % this.length) + this.length) % this.length;
    for (let i = 0; i < this.pieces.length; i++) {
      const piece = this.pieces[i];
      if (rest <= piece.length) {
        if (piece.center) return null;
        const circles = this.pieces.length / 2;
        return { back: rest, on: piece.length - rest, from: (i - 1) / 2, to: ((i + 1) / 2) % circles };
      }
      rest -= piece.length;
    }
    return null;
  }

  // How far along the path the point nearest `p` is (to within a quarter of an LDU).
  nearest(p: Vector3): number {
    let best = 0;
    let bestDistance = Infinity;
    for (let s = 0; s < this.length; s += 0.25) {
      const distance = new Vector3().setFromMatrixPosition(this.frameAt(s)).distanceToSquared(p);
      if (distance < bestDistance) [best, bestDistance] = [s, distance];
    }
    return best;
  }
}

// A loop's links, and where each goes as the loop moves round: loopLinks(path, links)(travel) gives each link's placement
// (link -> model coordinates, as the model was loaded) once the loop has moved `travel` LDU along its path.
//
// Each link moves on to where the file has the next one. The links as built need not be on the path that the circles make: a
// chain sags or bulges between its wheels (the 8838's by 9 LDU, the 8259's tracks by 12), a track placed link by link is only
// roughly on its wheels, and one that doesn't quite close has a seam. All that belongs to the place, not to the link that is
// there now. Kept with the links, a bulge would go round with them and open their joints on the bends (the 8838's by 10 LDU).
//
// And a link is hinged to the next one, so it lies along the line from its own point to the point one link further on, or
// back, as its part is made, and tilts as it goes round a bend. With the tilt it was built with, the 42055's crawlers ran
// with links askew on the straight, up to 29 degrees, their joints up to 18.5 LDU open (found 31 December 2026).
//
// A chain whose file lacks a link (see PlacedPath's ends) goes round by its travel alone, and its gap with it (the 42021's track).
// Where something hooked to both ends closes it (`hooked`, see Loop's hooks), it has a path of its own, from one end round the wheels to the other, drawn
// afresh as it moves: its ends go straight on with what closes it, and it runs taut between them and the wheels, its links
// spread evenly along it. The 8835's leans out 16 LDU from its sprockets to its fork carriage, which goes on past both of
// them. On the wheels' path, with that lean kept at its place, the chain came 12 LDU off the carriage as the forks rose 100; with it
// kept with each link, the links went round the sprocket 12 LDU off it (found 1 January 2027).
// The path leans with its circles: a loop need not lie in one plane (the 42055's belt goes 2 LDU sideways over its 900, the
// 42107's chain 4 over its 200, and neither had a path). Throws where the circles make no path (see loop-links.ts).
export function loopLinks(path: Pick<PlacedPath, 'points' | 'middle' | 'ends'>, links: Matrix4[], hooked = false): (travel: number) => Matrix4[] {
  const pathAt = hooked && path.ends ? openPath(path.points, path.ends) : null;
  const line = pathAt?.(0) ?? new LoopPath(path.points, true);
  const n = links.length;
  const points = links.map((m) => (path.middle ?? new Vector3()).clone().applyMatrix4(m));
  const along = points.map((p) => line.nearest(p));
  // The links in their order round the loop: how far along the path each is, and how far off it, in the path's coordinates there.
  const order = links.map((_, i) => i).sort((a, b) => along[a] - along[b]);
  const at = order.map((i) => along[i]);
  const off = order.map((i) => points[i].clone().applyMatrix4(line.frameAt(along[i]).invert()));
  const next = (k: number) => (k + 1 < n ? at[k + 1] : at[0] + line.length);
  const wrap = (x: number, round: number) => ((x % round) + round) % round;
  // The line that the links were built on, `s` LDU along the path `now`: for a chain that doesn't close up, as it has moved on.
  const pointAt = (s: number, now: LoopPath) => {
    const from = at[0] + wrap((now === line ? s : now.placeOn(line, s)) - at[0], line.length);
    let k = n - 1;
    while (k > 0 && at[k] > from) k--;
    const share = next(k) > at[k] ? (from - at[k]) / (next(k) - at[k]) : 0;
    return off[k].clone().lerp(off[(k + 1) % n], share).applyMatrix4(now.frameAt(s));
  };
  // A link's own point there, turned along the line to (`reach` below 0: from) the point `reach` LDU further on; 0: along the path.
  const lies = (s: number, reach: number, now = line): Matrix4 => {
    const frame = now.frameAt(s);
    const here = pointAt(s, now);
    if (!reach) return frame.setPosition(here);
    const axis = new Vector3().setFromMatrixColumn(frame, 2);
    const x = pointAt(s + reach, now).sub(here).multiplyScalar(Math.sign(reach));
    x.addScaledVector(axis, -x.dot(axis)).normalize();
    return new Matrix4().makeBasis(x, new Vector3().crossVectors(axis, x), axis).setPosition(here);
  };
  const reach = linkReach(line.length, at, links, (i, r) => lies(along[i], r));
  const relative = links.map((m, i) => lies(along[i], reach).invert().multiply(m));
  const rank = links.map((_, i) => order.indexOf(i));
  // Where the place number `u` is, between the links' places as built where it is no whole number.
  const placeOf = (u: number) => {
    const k = Math.min(n - 1, Math.floor(wrap(u, n)));
    return at[k] + (next(k) - at[k]) * (wrap(u, n) - k);
  };
  if (pathAt) {
    return (travel) => {
      const now = pathAt(travel);
      const stretch = now.chainLength / line.chainLength;
      return relative.map((rel, i) => lies(along[i] * stretch, reach, now).multiply(rel));
    };
  }
  return (travel) => relative.map((rel, i) => lies(path.ends ? along[i] + travel : placeOf(rank[i] + (travel * n) / line.length), reach).multiply(rel));
}

// The path of a chain with something hooked to its two ends, once it has moved on by `travel`: from its one end round the wheels to its other, and
// back over the gap. Null where its gap is not on a straight run between two wheels, or no such path goes round them.
function openPath(points: PathPoint[], ends: [Vector3, Vector3]): ((travel: number) => LoopPath) | null {
  try {
    const wheels = new LoopPath(points, true);
    const middle = wheels.nearest(ends[0].clone().lerp(ends[1], 0.5));
    const gap = wheels.runAt(middle);
    if (!gap) return null;
    const way = new Vector3().setFromMatrixColumn(wheels.frameAt(middle), 0);
    // The chain goes on from the end past the gap, as the path goes, round to the one before it.
    const [before, after] = ends[1].clone().sub(ends[0]).dot(way) > 0 ? ends : [ends[1], ends[0]];
    const end = (at: Vector3, travel: number): PathPoint => ({ ...points[0], center: at.clone().addScaledVector(way, travel), radius: 0, circle: false });
    const round = points.map((_, i) => points[(gap.to + i) % points.length]);
    const pathAt = (travel: number) => new LoopPath([end(after, travel), ...round, end(before, travel)], true);
    pathAt(0);
    return pathAt;
  } catch {
    return null;
  }
}

// How much more alike the links must lie along the line to a neighbour than along the path itself to be laid by it: all are
// as alike where no link was built on a bend.
const MORE_ALIKE = 1e-4;

// How far along the path from a link's own point its other hinge is: one link on (+), one back (-), or 0 where it lies along
// the path itself (a rubber tread's segment, held at its middle). Told by the links as built, for any part: whichever way
// they lie most alike against. 1 for links that all lie the same, less the more they differ. `at`: how far along each link is,
// in order; `lies`: how link i would lie with such a reach.
function linkReach(length: number, at: number[], links: Matrix4[], lies: (i: number, reach: number) => Matrix4): number {
  const gaps = at.map((s, k) => (k ? s - at[k - 1] : s + length - at[at.length - 1])).filter((gap) => gap > 1).sort((a, b) => a - b);
  const pitch = gaps[gaps.length >> 1] ?? 0;
  if (!pitch || pitch > length / 4) return 0;
  const alike = (reach: number) => {
    const sum = new Array<number>(16).fill(0);
    links.forEach((m, i) => lies(i, reach).invert().multiply(m).elements.forEach((x, k) => (sum[k] += x)));
    return Math.hypot(...[0, 1, 2, 4, 5, 6, 8, 9, 10].map((k) => sum[k])) / (Math.sqrt(3) * links.length);
  };
  const [on, back] = [alike(pitch), alike(-pitch)];
  if (Math.max(on, back) < alike(0) + MORE_ALIKE) return 0;
  return on > back ? pitch : -pitch;
}

// How far past a pulley's edge a string may stand as built, in radians of the way round it, and count as
// just off the pulley, not as gone round it almost whole. It decides only how the string is drawn, with
// a loop round the pulley or none: its length is compared with what it was as built.
const JUST_OFF = 0.5;

// A circle a string goes round (or, with radius 0, a point it's tied to), where it is now.
export interface StringCircle {
  center: Vector3;
  radius: number;
  turn: number; // which way the string goes round, about `axis` (see PathPoint)
  near?: number; // how far round it the string goes as built, in radians: a later layout's is taken within half a turn of it
  inside?: boolean; // before the hole the string leaves its drum's own body by: not laid out (see stringNow)
}

// A string's shape (see Mechanism.strings): from where it leaves the first circle (the drum it
// winds on), round each circle after in turn, and straight between them, to the last (where
// it's tied, radius 0). All in one plane, the one `axis` (the circles' shared axis) is square
// to. Its free length, from the drum, and the length up to where it meets each circle.
// Circles marked `inside` are left out: the layout begins at the first after them, and they are at 0.
// `sweeps`: how far it goes round each circle, in radians (0 at its ends). A string that comes off a pulley
// goes a hair below 0 round it, not almost a whole turn: the 8074's touches one over 0.04 radian only,
// and as its crane's arm swung, that fell to 0 and then read as 6.28, 46 LDU of string more. So each is
// taken within half a turn of what it was as built (see StringCircle.near). Its limit: a string off its
// pulley still turns it and is drawn a little crooked, which is fine for a few tenths of a radian.
// `straight`: false where no straight run fits between two circles that overlap: it goes from middle to middle there, or stands at a point.
export function stringLayout(circles: StringCircle[], axis: Vector3): { points: Vector3[]; length: number; upTo: number[]; sweeps: number[]; straight: boolean } {
  const from = circles.findIndex((c) => !c.inside);
  if (from > 0) {
    const rest = stringLayout(circles.slice(from), axis);
    const none = circles.slice(0, from).map(() => 0);
    return { ...rest, upTo: [...none, ...rest.upTo], sweeps: [...none, ...rest.sweeps] };
  }
  const z = axis.clone().normalize();
  const origin = circles[0].center;
  let u = new Vector3(1, 0, 0).cross(z);
  if (u.length() < 0.1) u = new Vector3(0, 1, 0).cross(z);
  u.normalize();
  const v = new Vector3().crossVectors(z, u);
  const flat = circles.map((c) => {
    const d = c.center.clone().sub(origin);
    return { c: new Vector2(d.dot(u), d.dot(v)), r: c.radius, turn: c.turn };
  });
  const lift = (p: Vector2) => origin.clone().addScaledVector(u, p.x).addScaledVector(v, p.y);
  // The straight run from each circle to the next (as for a loop, see LoopPath).
  let straight = true;
  const runs = flat.slice(0, -1).map((a, i) => {
    const b = flat[i + 1];
    const d = b.c.clone().sub(a.c);
    const k = a.turn * a.r - b.turn * b.r;
    // (By the sizes: d.dot(t) below is then 0 but for rounding, above it or below by the way the circles lie.)
    if (Math.abs(k) > d.length()) straight = false;
    const theta = Math.atan2(d.y, d.x);
    const spread = Math.acos(Math.max(-1, Math.min(1, k / Math.max(d.length(), 1e-9))));
    for (const phi of [theta + spread, theta - spread]) {
      const m = new Vector2(Math.cos(phi), Math.sin(phi));
      const t = new Vector2(-m.y, m.x);
      if (d.dot(t) > 0) return { from: a.c.clone().addScaledVector(m, a.turn * a.r), to: b.c.clone().addScaledVector(m, b.turn * b.r) };
    }
    straight = false;
    return { from: a.c.clone(), to: b.c.clone() };
  });
  const points: Vector3[] = [lift(runs[0].from)];
  const upTo = [0];
  const sweeps = [0];
  let length = 0;
  runs.forEach((run, i) => {
    length += run.to.distanceTo(run.from);
    points.push(lift(run.to));
    upTo.push(length);
    const next = runs[i + 1];
    if (!next) return;
    // Round circle i + 1, from where this run meets it to where the next run leaves it.
    const circle = flat[i + 1];
    const start = Math.atan2(run.to.y - circle.c.y, run.to.x - circle.c.x);
    const end = Math.atan2(next.from.y - circle.c.y, next.from.x - circle.c.x);
    let sweep = circle.turn * (end - start);
    while (sweep < 0) sweep += 2 * Math.PI;
    while (sweep >= 2 * Math.PI) sweep -= 2 * Math.PI;
    const { near } = circles[i + 1];
    if (near !== undefined) sweep = near + Math.atan2(Math.sin(sweep - near), Math.cos(sweep - near));
    else if (sweep > 2 * Math.PI - JUST_OFF) sweep -= 2 * Math.PI;
    sweeps.push(sweep);
    length += sweep * circle.r;
    const steps = Math.max(1, Math.ceil(Math.abs(sweep) / 0.2));
    for (let s = 1; s <= steps; s++) {
      const angle = start + (circle.turn * sweep * s) / steps;
      points.push(lift(circle.c.clone().add(new Vector2(Math.cos(angle), Math.sin(angle)).multiplyScalar(circle.r))));
    }
  });
  sweeps.push(0);
  return { points, length, upTo, sweeps, straight };
}
