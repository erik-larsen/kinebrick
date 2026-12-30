// Ropes drawn with no wind round a drum (decision 466, R1): an LDCad rope whose path has no circle
// point, its end lying on a winch's drum and its other end at the hook. findStrings reads a string
// from a circle at its start (see strings.ts); for these the circle is worked out here, from where
// the end lies on the drum, and the rope is handed on as a string like any other.
//
// What is a rope: an open path whose skin has the role "rope" (data/roles.json), or whose submodel calls it one. Its radius is its
// own: the segments LDCad draws it with are 4-4cyli.dat scaled across by the rope's radius.
//
// Joins: two rope paths whose ends meet, within the rope's diameter, are one rope (the 8270's, in
// two paths over its boom tip). An end where three or more meet is a knot: the rope ends there.
// Where they meet, the rope runs through something (R1b): a join lies at a guide when it lies
// within a part's own connection point: its distance from the point's axis, between the point's
// ends, at most the point's radius plus the rope's radius plus ALIGN_TOLERANCE. The 8270's runs
// through the hole of the cross block at its boom tip, its join 2.5 off the hole's axis and 2.7
// past its mouth, where the rope comes out. The string runs over it as over findStrings's other
// guides, keeping its length across it as over a pulley; a join at nothing leaves the rope out.
//
// "Lies at" a drum: an end lies at a drum when its distance from a turning body's axle is at most
// the drum's own largest round radius in the slice across the axle at the end, plus the rope's
// radius, plus ALIGN_TOLERANCE. The drum's own parts are the parts of that body with a connection
// point of their own on the axle, and round about it in the slice (see PartShapes.round): a beam
// or a liftarm on the axle isn't round, and the frame is never a drum. The slice is the rope's
// diameter wide, and round means that the part's farthest points in each of SECTORS sectors round
// the axle are within the rope's diameter of each other. No reach of its own: the shapes say it.

import { Box3, Matrix4, Vector3 } from 'three';
import { backwards, type PlacedPart, type PlacedPath, type PathPoint } from '../ldr.ts';
import type { Joint } from '../mechanism.ts';
import { ALIGN_TOLERANCE, type WorldCylinder } from './shared.ts';

// How many sectors round the axle a drum's roundness is sampled in. A sampling choice, not a
// threshold: the drums found in the sets are the same with half and with twice as many (see the
// branch's report, decision 466).
export const SECTORS = 8;

// The parts' shapes, for the questions the ropes ask of them, each part placed by the matrix given
// (see shapesFrom in collisions.ts).
export interface PartShapes {
  // The part's box, placed by `matrix`; null for a part with no shape.
  box(part: number, matrix: Matrix4): Box3 | null;
  // The part's largest radius about the line through `from` along `dir` (a unit vector), in the
  // slice `half` either side of `along` (along the line from `from`), if the part is round there:
  // its farthest points in each of `sectors` sectors round the line, each reached, within `spread`
  // of each other. Null if it isn't, or has nothing in the slice.
  round(part: number, matrix: Matrix4, from: Vector3, dir: Vector3, along: number, half: number, sectors: number, spread: number): number | null;
}

// A rope: its path, joined from the pieces drawn (in order, the first piece's start first), and its
// radius.
export interface Rope {
  path: PlacedPath;
  pieces: PlacedPath[];
  radius: number;
  joins: number[]; // where the pieces meet: indices into path.points
}

// Whether a path is a rope: its skin's role says so, or its submodel's keywords do (see pathOf in ldr.ts).
export function isRope(path: PlacedPath, roleList: Record<string, string>): boolean {
  return path.rope === true || roleList[path.skin.replace(/^.* - /, '').toLowerCase()] === 'rope';
}

// The ropes among a model's paths: open, with a rope skin, and with no circle point (a rope with
// one is read as before). Joined where their ends meet.
export function ropesOf(paths: PlacedPath[], roleList: Record<string, string>): Rope[] {
  const candidates = paths.filter((p) => !p.looped && p.points.length >= 2 && isRope(p, roleList) && !p.points.some((q) => q.circle));
  // Each piece's radius: its own segments' (see pathOf in ldr.ts).
  const radiusOf = (path: PlacedPath) => path.radius ?? null;
  const pieces = candidates.flatMap((path) => {
    const radius = radiusOf(path);
    return radius ? [{ path, radius }] : [];
  });
  // The pieces' ends, and which other ends meet each.
  const ends = pieces.flatMap((p, k) => [
    { piece: k, start: true, at: p.path.points[0].center },
    { piece: k, start: false, at: p.path.points[p.path.points.length - 1].center },
  ]);
  const meets = ends.map((e) => ends.filter((o) => o !== e && o.piece !== e.piece && o.at.distanceTo(e.at) <= 2 * pieces[e.piece].radius));
  // A join: an end met by exactly one other end, itself met by that end only.
  const joinOf = (i: number) => (meets[i].length === 1 && meets[ends.indexOf(meets[i][0])].length === 1 ? ends.indexOf(meets[i][0]) : -1);
  const used = new Set<number>();
  const ropes: Rope[] = [];
  pieces.forEach((_, k) => {
    if (used.has(k)) return;
    // Walk back from this piece's start to the chain's first piece, then forward.
    let first = 2 * k; // the end the chain starts from
    const seen = new Set([k]);
    for (let j = joinOf(first); j >= 0; ) {
      const piece = ends[j].piece;
      if (seen.has(piece)) return; // round in a loop: not a rope with two ends
      seen.add(piece);
      first = ends[j].start ? 2 * piece + 1 : 2 * piece; // its other end
      j = joinOf(first);
    }
    const chain: { piece: number; forward: boolean }[] = [];
    for (let e = first; ; ) {
      const piece = ends[e].piece;
      const forward = ends[e].start;
      chain.push({ piece, forward });
      used.add(piece);
      const far = forward ? 2 * piece + 1 : 2 * piece;
      const j = joinOf(far);
      if (j < 0 || used.has(ends[j].piece)) break;
      e = j;
    }
    const points: PathPoint[] = [];
    const joins: number[] = [];
    chain.forEach(({ piece, forward }, n) => {
      const own = forward ? pieces[piece].path.points : backwards(pieces[piece].path.points);
      // Where two pieces meet, one point: the meeting.
      if (n) joins.push(points.length - 1);
      points.push(...(n ? own.slice(1) : own).map((q) => ({ ...q, center: q.center.clone(), axis: q.axis.clone() })));
    });
    const first0 = pieces[chain[0].piece];
    ropes.push({ path: { ...first0.path, points }, pieces: chain.map((c) => pieces[c.piece].path), radius: Math.max(...chain.map((c) => pieces[c.piece].radius)), joins });
  });
  return ropes;
}

// A drum a rope is wound on: its body, the joint it turns on and what carries it, its own round
// radius where the rope's end lies, and the circle the rope would be wound round there.
export interface Drum {
  body: number;
  joint: number;
  mount: number;
  rim: number;
  circle: PathPoint;
}

// The drum an end of a rope lies at, if one: of the turning joints, the body turning on it (not
// the frame) whose own round parts reach the end (see the file's head). With the circle the rope
// would be wound round there: on the axle at the end, as far out as the end, about the axle the
// way the rope leaves it (towards `next`). Null if none does, or if more than one body does. Not a
// body in `hung` (what hangs on a rope, a hook block's sheave say, doesn't wind it).
export function drumAt(end: Vector3, next: Vector3, rope: Rope, parts: PlacedPart[], bodyOf: number[], joints: Joint[], cyls: WorldCylinder[], shapes: PartShapes, hung: Set<number>, sectors = SECTORS): Drum | null {
  const found: Drum[] = [];
  // The parts near the end, whichever body they are of.
  const near = parts.flatMap((part, i) => {
    const box = part.path || bodyOf[i] === 0 || hung.has(bodyOf[i]) ? null : shapes.box(i, part.matrix);
    return box && box.distanceToPoint(end) <= rope.radius + ALIGN_TOLERANCE ? [i] : [];
  });
  joints.forEach((j, ji) => {
    if (j.kind !== 'revolute') return;
    const dir = new Vector3().subVectors(j.to, j.from).normalize();
    const o = new Vector3().subVectors(end, j.from);
    const along = o.dot(dir);
    const off = o.clone().addScaledVector(dir, -along).length();
    for (const [body, mount] of [[j.bodyA, j.bodyB], [j.bodyB, j.bodyA]]) {
      if (body === 0 || hung.has(body) || found.some((f) => f.body === body)) continue;
      let R = -1;
      for (const i of near) {
        if (bodyOf[i] !== body) continue;
        const onAxle = cyls.some((c) => c.part === i && Math.abs(Math.abs(c.dir.dot(dir)) - 1) < 0.01 && new Vector3().subVectors(c.start, j.from).addScaledVector(dir, -new Vector3().subVectors(c.start, j.from).dot(dir)).length() < ALIGN_TOLERANCE);
        if (!onAxle) continue;
        const r = shapes.round(i, parts[i].matrix, j.from, dir, along, rope.radius, sectors, 2 * rope.radius);
        if (r !== null && r > R) R = r;
      }
      if (R < 0 || off > R + rope.radius + ALIGN_TOLERANCE) continue;
      const center = j.from.clone().addScaledVector(dir, along);
      const radial = new Vector3().subVectors(end, center);
      const leaving = new Vector3().subVectors(next, end);
      const turn = Math.sign(dir.dot(radial.clone().cross(leaving))) || 1;
      found.push({ body, joint: ji, mount, rim: R, circle: { circle: true, center, axis: dir.clone(), radius: off, turn } });
    }
  });
  return found.length === 1 ? found[0] : null;
}

// How much farther from the drum's axle than the farthest point wound on it before, in LDU, a rope's
// next point may lie and still be wound on it. Of the sets' ropes drawn with points on their drums, a
// wound point lies at most 7.7 farther (the 42108's knot; a layer of rope adds 3 or less), and the
// first point off the drum 12.6 or more (the 42094's).
const WOUND_ON = 10;

// How far points go round a circle's axis, one after the other, in radians, whichever way each step
// goes (a rope may be drawn to and fro across its drum, half a turn a step).
export function wayRound(points: PathPoint[], circle: PathPoint): number {
  const out = points.map((p) => {
    const off = new Vector3().subVectors(p.center, circle.center);
    return off.addScaledVector(circle.axis, -off.dot(circle.axis));
  });
  let sum = 0;
  for (let k = 1; k < out.length; k++) sum += out[k - 1].angleTo(out[k]);
  return sum;
}

// How many of a rope's points, from its drum on, are its turns round the drum, and the circle it
// leaves the drum by.
// The wound points: the plain points from the end on, each no more than WOUND_ON farther from the
// drum's axle than the farthest before it, up to the rope's first circle. The first after the very end
// may lie twice as far out as the end, or twice the drum's rim: a knot can lie on the axle, which says
// nothing of how far out the turns are. (Twice as far for every point would take the 8285's first two
// points on their way, 32 and 54 LDU out, for turns: its last turn is 17 out.) The 42042's twenty
// turns all lie 15 LDU out, and its first pulley's circle comes next. The 42108 Mobile
// Crane's rope is tied on its drum with a knot that reaches 24 LDU out, then wound in four
// layers, 10.5, 13.5, 16.5 and 19.5 LDU out (170 points); the point after them, on its way
// to the boom, lies 88 LDU out. The 42070 Tow Truck's end lies in its reel, 5 LDU off the axle, its
// turns 16 LDU out round the reel's rim of 10. The rope leaves the drum at the last of them.
// The circle: on the axle beside the last wound point, as far out as that point, about the axle the
// way the rope leaves it there (as drumAt has it). The very end can't say which way it is wound (the
// last turn's chord crosses the axle).
export function leavesDrum(points: PathPoint[], { circle, rim }: Drum): { turns: number; circle: PathPoint } {
  const { axis } = circle;
  const off = (q: PathPoint) => {
    const o = q.center.clone().sub(circle.center);
    return o.addScaledVector(axis, -o.dot(axis)).length();
  };
  let turns = 1;
  let farthest = off(points[0]);
  // How far out the next point may lie and still be wound on the drum.
  const reach = () => (turns === 1 ? 2 * Math.max(farthest, rim) : farthest + WOUND_ON);
  while (turns < points.length - 1 && !points[turns].circle && off(points[turns]) <= reach()) farthest = Math.max(farthest, off(points[turns++]));
  const leave = points[turns - 1].center;
  const center = circle.center.clone().addScaledVector(axis, leave.clone().sub(circle.center).dot(axis));
  const radial = leave.clone().sub(center);
  const leaving = points[turns].center.clone().sub(leave);
  // Which way it is wound: the file's own curve says it at the last turn, where the file gives one. The
  // 8285's string goes half a turn more round the back of its drum before it leaves: a straight line from
  // its last point says the other way.
  const way = points[turns - 1].along ?? leaving;
  const turn = Math.sign(axis.dot(radial.clone().cross(way))) || 1;
  return { turns, circle: { circle: true, center, axis: axis.clone(), radius: radial.length(), turn } };
}

// The guides a rope runs through (decision 471): each of its points, between its ends, that lies
// within a part's own connection point (its distance from the point's axis, between the point's
// ends, at most the point's radius plus the rope's radius plus ALIGN_TOLERANCE), the part on a
// body `skip` doesn't refuse (what hangs on the rope, what's loose, the drum), and not on the drum's
// winding (within the drum's circle's radius plus the rope's diameter plus ALIGN_TOLERANCE of its
// axle), nor at a gear's teeth (a G point): by the point's index:
// the part. A boom tip a rope runs over is one, drawn as a join of two pieces (the 8270's) or as a
// bend of one (the 8285's, the 8856's). Null if a join lies at nothing: the rope is left out.
export function guidesOf(rope: Rope, cyls: WorldCylinder[], skip: (part: number) => boolean = () => false, drum: PathPoint | null = null): Map<number, number> | null {
  const out = new Map<number, number>();
  const pts = rope.path.points;
  // A point on the drum's winding (the rope wound round it, a layer out at most) is no guide.
  const wound = (p: Vector3) => {
    if (!drum) return false;
    const o = new Vector3().subVectors(p, drum.center);
    return o.addScaledVector(drum.axis, -o.dot(drum.axis)).length() <= drum.radius + 2 * rope.radius + ALIGN_TOLERANCE;
  };
  for (let k = 1; k < pts.length - 1; k++) {
    const p = pts[k].center;
    if (wound(p)) {
      if (rope.joins.includes(k)) return null;
      continue;
    }
    const c = cyls.find((c) => {
      if (skip(c.part) || c.secs.some((x) => x.shape === 'G')) return false;
      const length = c.secs.reduce((sum, x) => sum + x.length, 0);
      const along = Math.max(0, Math.min(length, new Vector3().subVectors(p, c.start).dot(c.dir)));
      const radius = Math.max(...c.secs.map((x) => x.radius));
      return p.distanceTo(c.start.clone().addScaledVector(c.dir, along)) <= radius + rope.radius + ALIGN_TOLERANCE;
    });
    if (c) out.set(k, c.part);
    else if (rope.joins.includes(k)) return null;
  }
  return out;
}

// Whether a hook hangs on a rope (decision 471): the straight line from the rope's last fixed point
// before it (its last guide, else the drum's end) to the hook's end is within 30 degrees of straight
// down. The whole free stretch decides; 30 degrees is hangingParts' own, for a string.
export function hangsFrom(fixed: Vector3, hook: Vector3): boolean {
  const v = new Vector3().subVectors(hook, fixed);
  return v.length() > 0 && v.y / v.length() >= Math.cos(Math.PI / 6);
}

// Where a rope that goes round a circle leaves it for the point `to`, by the way it goes round (as
// its turn has it); null for a plain point, or if `to` lies inside the circle.
export function leavesCircle({ circle, center, axis, radius, turn }: PathPoint, to: Vector3): Vector3 | null {
  const d = new Vector3().subVectors(to, center);
  d.addScaledVector(axis, -d.dot(axis));
  if (!circle || !(radius > 0) || d.length() <= radius) return null;
  const between = Math.acos(radius / d.length());
  return center.clone().add(d.normalize().applyAxisAngle(axis, -turn * between).multiplyScalar(radius));
}

// The smallest round a rope goes round as a pulley, in LDU: a pin or an axle is 6 at most.
const LEAST_RIM = 8;

// The pulleys a rope goes round, told by the parts' shapes: each of its points between its ends that
// lies on the rim of a part `ask` allows, by the point's index: the part, the circle the rope
// goes round there, and how far the point is off the rim. guidesOf finds the points inside a part's connection point; a rope drawn round
// a pulley lies outside of it, in its groove. On the rim: the part is round about an axis of one of
// its own connection points, at least LEAST_RIM, the rope runs across that axis there, and the
// point lies no farther out than the rim, the rope and `reach`, nor less than half as far. Of
// several parts, the one whose rim is nearest.
export function rimsOf(rope: Rope, parts: PlacedPart[], cyls: WorldCylinder[], shapes: PartShapes, ask: (part: number) => boolean, reach = ALIGN_TOLERANCE): Map<number, { part: number; circle: PathPoint; off: number }> {
  const out = new Map<number, { part: number; circle: PathPoint; off: number }>();
  const pts = rope.path.points;
  const allowed = cyls.filter((c) => ask(c.part));
  const boxes = new Map([...new Set(allowed.map((c) => c.part))].map((part) => [part, shapes.box(part, parts[part].matrix)]));
  for (let k = 1; k < pts.length - 1; k++) {
    const p = pts[k].center;
    const run = new Vector3().subVectors(pts[k + 1].center, pts[k - 1].center).normalize();
    const near = new Map<number, boolean>();
    const isNear = (part: number) => {
      if (!near.has(part)) {
        const box = boxes.get(part)!;
        near.set(part, box !== null && box.distanceToPoint(p) <= rope.radius + reach);
      }
      return near.get(part)!;
    };
    let nearest = Infinity;
    for (const c of allowed) {
      if (Math.abs(c.dir.dot(run)) > 0.5 || !isNear(c.part)) continue;
      const o = new Vector3().subVectors(p, c.start);
      const along = o.dot(c.dir);
      const center = c.start.clone().addScaledVector(c.dir, along);
      const radial = new Vector3().subVectors(p, center);
      const off = radial.length();
      const rim = shapes.round(c.part, parts[c.part].matrix, c.start, c.dir, along, rope.radius, SECTORS, 2 * rope.radius);
      if (rim === null || rim < LEAST_RIM || off > rim + rope.radius + reach || off < rim / 2 || Math.abs(off - rim) >= nearest) continue;
      nearest = Math.abs(off - rim);
      const turn = Math.sign(c.dir.dot(radial.clone().cross(run))) || 1;
      out.set(k, { part: c.part, off: nearest, circle: { circle: true, center, axis: c.dir.clone(), radius: off, turn } });
    }
  }
  return out;
}
