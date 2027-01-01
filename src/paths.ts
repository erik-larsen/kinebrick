// Where a chain's or track's links go as it moves round its wheels (see Loop in mechanism.ts).
//
// A loop's path goes round the circle of each wheel it wraps, in turn, and along the straight
// runs between them, each run leaving one circle and meeting the next at a tangent. A link
// moved along the path by a distance keeps its place relative to the path: it's carried from
// where the path was at its start to where the path is that far on, turned with it.

import { Matrix4, Vector2, Vector3 } from 'three';
import { PathPoint } from './ldr.ts';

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
  // keeps its own place along the axis, and each straight run goes evenly from one's to the next's.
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
      return { c: new Vector2(d.dot(this.u), d.dot(this.v)), r: p.radius, turn: p.turn * Math.sign(p.axis.dot(this.axis)), out: leans ? out : 0 };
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
      if (rest <= piece.length) break;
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

  // As frameAt, but turned to lie along the line to (or, with `reach` below 0, from) the path's point `reach` LDU further on.
  frameAlong(s: number, reach: number): Matrix4 {
    const frame = this.frameAt(s);
    if (!reach) return frame;
    const at = new Vector3().setFromMatrixPosition(frame);
    const x = new Vector3().setFromMatrixPosition(this.frameAt(s + reach)).sub(at).multiplyScalar(Math.sign(reach));
    x.addScaledVector(this.axis, -x.dot(this.axis)).normalize();
    return new Matrix4().makeBasis(x, new Vector3().crossVectors(this.axis, x), this.axis).setPosition(at);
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

// A loop's links, and where each goes as the loop moves round: placeLinks(travel) gives each
// link's placement (link -> model coordinates, as the model was loaded) once the loop has moved
// `travel` LDU along its path.
//
// With `evenly` (a track placed link by link, see PlacedPath's byHand), the links are laid on the
// path a share of its length apart, in their order round it from the first, each turned on the
// path as it was where it was placed: a track placed by hand isn't quite on the path its circles
// make once they are on their wheels, and each link kept where it was against the path would
// open gaps as the links go round (the 9391 Crawler Crane's, nearly 8 LDU). `middle`: the point of
// each link that is on the path, in the link's coordinates (see PlacedPath's middle).
// The path leans with its circles: a track placed link by link need not lie in one plane (the 42055's belt goes 2 LDU
// sideways over its 900, which put its circles 1.3 out of the plane of the axis that fits its links, and it had no path).
// A link is hinged to the next one, so it lies along the line from its own point on the path to the point one link further
// on, or back, as its part is made: it tilts as it goes round a bend. Turned on the path at its own point only, each
// would keep the tilt it was built with: the 42055's crawlers ran with the links of a bend askew on the straight, up to 29
// degrees, and with flat ones round the bend, their joints up to 18.5 LDU open (found 31 December 2026).
// Throws where the circles make no path (see loop-links.ts).
export function loopLinks(points: PathPoint[], links: Matrix4[], evenly = false, middle = new Vector3()): (travel: number) => Matrix4[] {
  const path = new LoopPath(points, true);
  const along = links.map((m) => path.nearest(middle.clone().applyMatrix4(m)));
  const reach = linkReach(path, along, links);
  const lies = (s: number) => path.frameAlong(s, reach);
  if (evenly) {
    const order = links.map((_, i) => i).sort((a, b) => along[a] - along[b]);
    const turned = links.map((m, i) => lies(along[i]).invert().multiply(m).setPosition(0, 0, 0).multiply(new Matrix4().makeTranslation(-middle.x, -middle.y, -middle.z)));
    const start = along[order[0]];
    order.forEach((i, k) => (along[i] = start + (k * path.length) / links.length));
    return (travel) => turned.map((rel, i) => lies(along[i] + travel).multiply(rel));
  }
  // Each link relative to the path where it starts.
  const relative = links.map((m, i) => lies(along[i]).invert().multiply(m));
  return (travel) => relative.map((rel, i) => lies(along[i] + travel).multiply(rel));
}

// How much more alike the links must lie along the line to a neighbour than along the path itself to be laid by it: all are
// as alike where no link was built on a bend.
const MORE_ALIKE = 1e-4;

// How far along the path from a link's own point its other hinge is: one link on (+), one back (-), or 0 where it lies along
// the path itself (a rubber tread's segment, held at its middle). Told by the links as built, for any part: whichever way
// they lie most alike against. 1 for links that all lie the same, less the more they differ.
function linkReach(path: LoopPath, along: number[], links: Matrix4[]): number {
  const sorted = [...along].sort((a, b) => a - b);
  const gaps = sorted.map((s, k) => (k ? s - sorted[k - 1] : s + path.length - sorted[sorted.length - 1])).filter((gap) => gap > 1).sort((a, b) => a - b);
  const pitch = gaps[gaps.length >> 1] ?? 0;
  if (!pitch || pitch > path.length / 4) return 0;
  const alike = (reach: number) => {
    const sum = new Array<number>(16).fill(0);
    links.forEach((m, i) => path.frameAlong(along[i], reach).setPosition(0, 0, 0).invert().multiply(m).elements.forEach((x, k) => (sum[k] += x)));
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
// `straight`: false where no straight run fits between two circles that overlap: it goes from middle to middle there.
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
