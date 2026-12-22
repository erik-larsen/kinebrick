// Strings: a crane's rope wound on a drum, over pulleys, and what hangs on it.

import { Vector3 } from 'three';
import { PathPoint, PlacedPart, PlacedPath } from '../ldr.ts';
import type { Connection, Joint, LoopWheel, StringLine } from '../mechanism.ts';
import { findWheel } from './loops.ts';
import { drumAt, guidesOf, hangsFrom, type PartShapes, rimsOf, type Rope } from './ropes.ts';
import { ALIGN_TOLERANCE, type WorldCylinder } from './shared.ts';

// How far beyond a string's circle the middle of the part it goes round may be, in LDU (see
// findStrings): LSynth runs a crane's rope round the edge of a cross block 12 LDU from its middle.
const GUIDE_REACH = 15;

// A string (a path that isn't looped, as LDCad draws a crane's rope): wound on a drum at its
// start, if its first point is a circle on a wheel; over the pulleys after that (its other
// circles on wheels, in order; any other point it passes is left out); and tied at its last
// point to the part nearest there. Its circles on no wheel are guides it slides over, if
// something is there to go round. A pulley whose parts are attached to nothing else (a
// crane's hook block) hangs on the string: its `hook`. So do parts attached to nothing else
// tied to its end (a hook on a single rope, as LSynth draws a crane's), if no pulley hangs on
// it. A string that goes round no wheel at all moves nothing, and is left out.
//
// A rope drawn with no circle (see ropes.ts, decision 466) is a string too, where one of its ends
// lies at a drum (drumAt) and the other hangs what's there (hangingParts): it's turned to start at
// its drum, with the circle it's wound round there, and goes straight to its hook. One with a drum
// at both ends, or tied at its other end to anything not hanging on it, is left out: tied to the
// boom, it would hold the drum still. One with a drum at neither end is a string only where it is
// tied at both and goes over a pulley (see tiedRope).
export function findStrings(parts: PlacedPart[], roles: string[], bodyOf: number[], joints: Joint[], paths: PlacedPath[], hanging: Set<number>, loose: number[], ropes: Rope[] = [], cyls: WorldCylinder[] = [], shapes: PartShapes | null = null): StringLine[] {
  const at = parts.map((p) => new Vector3().setFromMatrixPosition(p.matrix));
  const nearestTo = (p: Vector3) => parts.reduce((best, _, i) => (roles[i] !== 'path' && (best < 0 || at[i].distanceTo(p) < at[best].distanceTo(p)) ? i : best), -1);
  const hungBodies = new Set([...hanging].map((i) => bodyOf[i]));
  // The bodies a joint joins: a body with none is a hook block's at most (see blockAt).
  const jointed = new Set(joints.flatMap((j) => [j.bodyA, j.bodyB]));
  const wound = shapes
    ? ropes.flatMap((rope): StringLine[] => {
        const pts = rope.path.points;
        const ends = [
          drumAt(pts[0].center, pts[1].center, rope, parts, bodyOf, joints, cyls, shapes, hungBodies),
          drumAt(pts[pts.length - 1].center, pts[pts.length - 2].center, rope, parts, bodyOf, joints, cyls, shapes, hungBodies),
        ];
        if (!ends[0] && !ends[1]) return tiedRope(rope, [nearestTo(pts[0].center), nearestTo(pts[pts.length - 1].center)], parts, bodyOf, joints, loose, hanging, cyls, shapes) ?? [];
        if (ends[0] && ends[1]) return [];
        const drum = (ends[0] ?? ends[1])!;
        const looseSet = new Set(loose);
        const guides = guidesOf(rope, cyls, (part) => looseSet.has(part) || hungBodies.has(bodyOf[part]) || bodyOf[part] === drum.body, drum.circle);
        if (!guides) return [];
        const index = (k: number) => (ends[0] ? k : pts.length - 1 - k);
        const points = ends[0] ? [...pts] : [...pts].reverse();
        points[0] = drum.circle;
        // Each guide a point the string runs through, on its part's body (joint -1).
        const pulleys = [...guides].map(([k, part]) => ({ body: bodyOf[part], joint: -1, mount: bodyOf[part], point: index(k) })).sort((a, b) => a.point - b.point);
        for (const w of pulleys) points[w.point] = { ...points[w.point], circle: true, radius: 0, turn: 1 };
        const last = points[points.length - 1].center;
        const tied = nearestTo(last);
        if (tied < 0 || !hanging.has(tied)) return [];
        const path = { ...rope.path, points };
        return [{ path, drum: { body: drum.body, joint: drum.joint, mount: drum.mount, point: 0 }, start: null, pulleys, end: { body: bodyOf[tied], at: last.clone() }, hook: { body: bodyOf[tied], pulley: pulleys.length }, pieces: rope.pieces }];
      })
    : [];
  return [...paths
    .filter((path) => !path.looped && path.points.some((p) => p.circle))
    .flatMap((drawn) => {
      // Read with its drum looked for at its far end too (`farDrum`, see below), or as before.
      const read = (farDrum: boolean): StringLine[] => {
        let path = drawn;
        const nearest = (p: Vector3, hung = false) =>
          parts.reduce((best, _, i) => (roles[i] !== 'path' && (hung || !hanging.has(i)) && (best < 0 || at[i].distanceTo(p) < at[best].distanceTo(p)) ? i : best), -1);
        // Its drum: at its first point, or else at its first circle on a wheel, if the points before
        // that lie on the wheel's own body (decision 601): LSynth starts a rope with its end tied on
        // its reel and a small bend there, its turns round the reel only after (the 8258 Crane
        // Truck's: a point and a circle of 1.5 on the reel p3960, then the reel's own circle of
        // 12.7). The points before it are the rope's tied end, and are left out.
        let drum = findWheel(path.points[0], 0, parts, roles, bodyOf, joints, undefined, undefined, true, true);
        let from = 0;
        if (!drum) {
          const k = path.points.findIndex((q, n) => n > 0 && n < path.points.length - 1 && q.circle && findWheel(q, n, parts, roles, bodyOf, joints, undefined, undefined, true));
          const wheel = k > 0 ? findWheel(path.points[k], k, parts, roles, bodyOf, joints, undefined, undefined, true) : null;
          if (wheel && path.points.slice(0, k).every((q) => bodyOf[nearest(q.center)] === wheel.body)) {
            drum = wheel;
            from = k;
          }
        }
        // A rope with circles (its pulleys) and no drum so found may be wound on its drum by points
        // (the orchestrator's order of 18 December 2026): LDCad draws the 42042 Crawler Crane's two ropes
        // from their far end, over their pulleys' circles, to twenty turns round the winch's shaft
        // drawn as plain points to and fro across it, 15 LDU out, with no circle. Such a rope (a path
        // with a rope's radius, see pathOf in ldr.ts) is asked at both ends as a rope with no circle
        // is (drumAt in ropes.ts, from the parts' shapes). A drum at one end only is its drum: the
        // path is taken from there, and the points wound on the drum (see below) give way to one
        // circle, where the rope leaves the drum for its first pulley. The very end can't say which way it is wound
        // (the last turn's chord crosses the axle), so the circle is worked out at the last wound
        // point, towards the point after it. The drawn path is kept as the string's piece, for
        // whoever draws it.
        let pieces: PlacedPath[] | undefined;
        if (farDrum && !drum && shapes && drawn.radius) {
          const rope: Rope = { path: drawn, pieces: [drawn], radius: drawn.radius, joins: [] };
          const pts = drawn.points;
          const ends = [
            drumAt(pts[0].center, pts[1].center, rope, parts, bodyOf, joints, cyls, shapes, hungBodies),
            drumAt(pts[pts.length - 1].center, pts[pts.length - 2].center, rope, parts, bodyOf, joints, cyls, shapes, hungBodies),
          ];
          if (!ends[0] !== !ends[1]) {
            const end = (ends[0] ?? ends[1])!;
            // Taken from its other end, the rope goes round each of its circles the other way.
            const ordered = ends[0] ? [...pts] : [...pts].reverse().map((q) => (q.circle ? { ...q, turn: -q.turn } : q));
            const off = (q: PathPoint) => {
              const o = q.center.clone().sub(end.circle.center);
              return o.addScaledVector(end.circle.axis, -o.dot(end.circle.axis)).length();
            };
            // The wound points: the plain points from the end on, each no farther from the drum's axle
            // than twice the farthest before it, up to the rope's first circle. The 42042's twenty
            // turns all lie 15 LDU out, and its first pulley's circle comes next. The 42108 Mobile
            // Crane's rope is tied on its drum with a knot that reaches 24 LDU out, then wound in four
            // layers, 10.5, 13.5, 16.5 and 19.5 LDU out (170 points); the point after them, on its way
            // to the boom, lies 88 LDU out. The rope leaves the drum at the last of them.
            let turns = 1;
            let farthest = off(ordered[0]);
            while (turns < ordered.length - 1 && !ordered[turns].circle && off(ordered[turns]) <= 2 * farthest) farthest = Math.max(farthest, off(ordered[turns++]));
            // The circle the rope is wound round: on the axle beside the last wound point, as far out
            // as that point, about the axle the way the rope leaves it there (as drumAt has it).
            const leave = ordered[turns - 1].center;
            const axis = end.circle.axis;
            const center = end.circle.center.clone().addScaledVector(axis, leave.clone().sub(end.circle.center).dot(axis));
            const radial = leave.clone().sub(center);
            const leaving = ordered[turns].center.clone().sub(leave);
            const turn = Math.sign(axis.dot(radial.clone().cross(leaving))) || 1;
            path = { ...drawn, points: [{ circle: true, center, axis: axis.clone(), radius: radial.length(), turn }, ...ordered.slice(turns)] };
            drum = { body: end.body, joint: end.joint, mount: end.mount, point: 0 };
            pieces = [drawn];
          }
        }
        // A circle on no wheel, round something attached near its middle (not the drum: LSynth
        // bends a rope a little as it leaves its drum), is a guide the string slides over (a cross
        // block a crane's rope runs over at its boom tip): its joint is -1.
        const guide = (point: PathPoint, index: number): LoopWheel | null => {
          if (!point.circle) return null;
          const i = nearest(point.center);
          if (i < 0 || at[i].distanceTo(point.center) >= point.radius + GUIDE_REACH || bodyOf[i] === drum?.body) return null;
          return { body: bodyOf[i], joint: -1, mount: bodyOf[i], point: index };
        };
        // A circle a body with no joint goes round (decision 618): a hook block the string is reeved
        // through, which hangs in a loop of it (the 7817 Crane Wagon's, its rope down round the
        // block's pin connector p83 and back up). "Goes round": a connection point of the body runs
        // along the circle's axis, its axis within the circle's radius and GUIDE_REACH of the middle
        // (the 7817's, 12.6 LDU off a circle of 11.3). Not the frame's.
        const hookBlocks = new Set<number>();
        const blockAt = (point: PathPoint, index: number): LoopWheel | null => {
          if (!point.circle) return null;
          let best: { body: number; off: number } | null = null;
          for (const c of cyls) {
            const body = bodyOf[c.part];
            if (body === 0 || jointed.has(body) || roles[c.part] === 'path' || Math.abs(c.dir.dot(point.axis)) < 0.95) continue;
            const o = point.center.clone().sub(c.start);
            const off = o.addScaledVector(c.dir, -o.dot(c.dir)).length();
            if (off <= point.radius + GUIDE_REACH && (!best || off < best.off)) best = { body, off };
          }
          if (!best) return null;
          hookBlocks.add(index);
          return { body: best.body, joint: -1, mount: best.body, point: index };
        };
        const pulleys = path.points.slice(from + 1, -1).flatMap((point, k) => findWheel(point, from + k + 1, parts, roles, bodyOf, joints, undefined, undefined, true) ?? guide(point, from + k + 1) ?? blockAt(point, from + k + 1) ?? []);
        if (!drum && !pulleys.some((w) => w.joint >= 0)) return [];
        const last = path.points[path.points.length - 1].center;
        const start = drum ? null : { body: bodyOf[nearest(path.points[0].center)], at: path.points[0].center.clone() };
        const hungLoose = pulleys.findIndex((w) => parts.some((_, i) => hanging.has(i) && (bodyOf[i] === w.body || bodyOf[i] === w.mount)));
        // Else a hook block it is reeved through (see blockAt).
        const hung = hungLoose >= 0 ? hungLoose : pulleys.findIndex((w) => hookBlocks.has(w.point));
        const tied = nearest(last, hung < 0);
        // Tied to something attached to nothing that doesn't hang on it (a tow truck's hook, run out
        // level), it's left out: what it's tied to rides along with what's near it, and would hold
        // the drum still.
        if (loose.includes(tied) && !hanging.has(tied)) return [];
        const end = { body: bodyOf[tied], at: last.clone() };
        const hook = hung >= 0 ? { body: pulleys[hung].mount, pulley: hung } : hanging.has(tied) ? { body: end.body, pulley: pulleys.length } : null;
        return [{ path, drum, start, pulleys, end, hook, ...(pieces ? { pieces } : {}) }];
      };
      // A drum found at the far end counts only where something hangs on the string. A rope with
      // nothing hanging on it (the 42042's boom rope, a tackle that pulls the boom up through a
      // block on links) moves nothing as the solver takes strings today, and with a drum the
      // 42042's function 4 only tore (8.8 LDU where 0.3): it is read as before.
      const found = read(true);
      return found.some((line) => line.pieces && !line.hook) ? read(false) : found;
    }), ...wound];
}

// The studs at the ends of a string (LDraw has them as a part, "String End Stud").
const STRING_ENDS = ['572a.dat'];

// A rope tied at both ends, by its studs, to two different bodies, that goes round a pulley on a
// third: a string with no drum. Where the third moves, the string's length moves one end against
// the other: the 8416 Forklift's two, from its outer mast over pulleys at the top of its inner mast
// to the fork carriage, which the crank so raises twice as fast as the inner mast. `tied` is the
// part nearest each end. Null if it isn't one: if an end lies on no stud, or on a loose part (the
// 42081's, between two parts of its drone), or both are on one body (the 42064's), or it goes round
// no pulley on a third.
//
// Its limit: a real string only pulls. The solver keeps the string's length, so read this way it
// also pushes: the carriage comes down with the mast even where something would hold it up.
function tiedRope(rope: Rope, tied: number[], parts: PlacedPart[], bodyOf: number[], joints: Joint[], loose: number[], hanging: Set<number>, cyls: WorldCylinder[], shapes: PartShapes): StringLine[] | null {
  if (tied.some((i) => i < 0 || !STRING_ENDS.includes(parts[i].name.replace(/^.* - /, '')) || loose.includes(i) || hanging.has(i))) return null;
  const ends = tied.map((i) => bodyOf[i]);
  if (ends[0] === ends[1]) return null;
  const isLoose = new Set(loose);
  const rims = rimsOf(rope, parts, cyls, shapes, (part) => !isLoose.has(part) && !ends.includes(bodyOf[part]));
  const pts = rope.path.points;
  const points: PathPoint[] = [pts[0]];
  const pulleys: LoopWheel[] = [];
  let last = -1; // the part the point before lies on
  for (const [k, { part, circle }] of rims) {
    // One pulley, drawn with several points round it, is one circle.
    if (part === last && rims.has(k - 1)) continue;
    last = part;
    const body = bodyOf[part];
    const joint = joints.findIndex((j) => {
      if (j.kind !== 'revolute' || (j.bodyA !== body && j.bodyB !== body)) return false;
      const dir = new Vector3().subVectors(j.to, j.from).normalize();
      const off = new Vector3().subVectors(circle.center, j.from);
      return Math.abs(dir.dot(circle.axis)) > 0.99 && off.addScaledVector(dir, -off.dot(dir)).length() < ALIGN_TOLERANCE;
    });
    // One that turns in nothing is a guide, that the string slides round.
    const mount = joint < 0 ? body : joints[joint].bodyA === body ? joints[joint].bodyB : joints[joint].bodyA;
    pulleys.push({ body, joint, mount, point: points.length });
    points.push(circle);
  }
  if (!pulleys.some((w) => !ends.includes(w.mount))) return null;
  points.push(pts[pts.length - 1]);
  return [{ path: { ...rope.path, points }, drum: null, start: { body: ends[0], at: pts[0].center.clone() }, pulleys, end: { body: ends[1], at: pts[pts.length - 1].center.clone() }, hook: null, pieces: rope.pieces }];
}

// A part that clasps a beam stands where it is by friction (see onBeams), unless a string tied at
// both ends says where it stands: one end on the one body, a pulley on the other. Then its slide is
// held no longer. (Held too, the 8416's crank could not move at all.)
export function letGoOnStrings(strings: StringLine[], clasps: Connection[], bodyOf: number[], joints: Joint[]) {
  for (const { male, female } of clasps) {
    const [a, b] = [bodyOf[male], bodyOf[female]];
    const says = (s: StringLine) => [[a, b], [b, a]].some(([end, carrier]) => (s.start!.body === end || s.end.body === end) && s.pulleys.some((w) => w.mount === carrier));
    if (!strings.some((s) => s.start && !s.hook && says(s))) continue;
    for (const j of joints) if (j.kind === 'slide' && j.springHeld && [j.bodyA, j.bodyB].includes(a) && [j.bodyA, j.bodyB].includes(b)) delete j.springHeld;
  }
}

// The loose parts that hang on a string: each group of loose parts attached to each other, one
// of whose parts is inside a circle the string goes round (a crane's hook block, with its
// pulley), or is the part nearest where it ends, if it hangs down there (a hook tied to it).
//
// And a rope drawn with no circle (see ropes.ts): the loose group nearest where one of its ends is
// (by origin, as above), if its other end lies at a drum (`atDrum`, see drumAt, by the bodies so
// far) and the group hangs on it, as hangsFrom has it: the straight line from the rope's last
// guide (see guidesOf), else its drum end, within 30 degrees of plumb.
export function hangingParts(parts: PlacedPart[], connections: Connection[], loose: number[], paths: PlacedPath[], ropes: Rope[] = [], shapes: PartShapes | null = null, atDrum: (end: Vector3, next: Vector3, rope: Rope) => { body: number; circle: PathPoint } | null = () => null, cyls: WorldCylinder[] = [], drumParts: (body: number) => Set<number> = () => new Set()): Set<number> {
  const strings = paths.filter((p) => !p.looped && p.points.some((q) => q.circle));
  // Not the circles of a knot at its end (LSynth ties a rope to its hook so).
  const circles = strings.flatMap((p) => p.points.slice(1, -1).filter((q) => q.circle && q.center.distanceTo(p.points[p.points.length - 1].center) >= 20));
  const at = parts.map((p) => new Vector3().setFromMatrixPosition(p.matrix));
  // The part nearest each string's end, if the string hangs down to it (within 30 degrees of
  // straight down, from 20 LDU before its end): a hook tied to a crane's rope. A tow truck's
  // cable, run out level to its hook, holds up nothing.
  const ends = strings.map((p) => {
    const last = p.points[p.points.length - 1].center;
    const before = [...p.points].reverse().find((q) => q.center.distanceTo(last) >= 20);
    if (!before || last.clone().sub(before.center).normalize().y < Math.cos(Math.PI / 6)) return -1;
    return parts.reduce((best, part, i) => (!part.path && (best < 0 || at[i].distanceTo(last) < at[best].distanceTo(last)) ? i : best), -1);
  });
  const isLoose = new Set(loose);
  const leader = new Map(loose.map((i) => [i, i]));
  const find = (i: number): number => {
    while (leader.get(i) !== i) i = leader.get(i)!;
    return i;
  };
  for (const c of connections) if (isLoose.has(c.male) && isLoose.has(c.female)) leader.set(find(c.male), find(c.female));
  const groups = new Set(loose.filter((i) => ends.includes(i) || circles.some((q) => at[i].distanceTo(q.center) < q.radius)).map(find));
  if (shapes) {
    const nearestPart = (p: Vector3) => parts.reduce((best, part, i) => (!part.path && (best < 0 || at[i].distanceTo(p) < at[best].distanceTo(p)) ? i : best), -1);
    for (const rope of ropes) {
      const pts = rope.path.points;
      for (const [hookEnd, drumEnd] of [[pts.length - 1, 0], [0, pts.length - 1]]) {
        const hook = nearestPart(pts[hookEnd].center);
        if (hook < 0 || !isLoose.has(hook)) continue;
        const drum = atDrum(pts[drumEnd].center, pts[drumEnd ? drumEnd - 1 : 1].center, rope);
        if (drum === null) continue;
        // Its guides: on no loose part (the hook and what hangs with it among them), nor the drum,
        // nor its winding.
        const guides = guidesOf(rope, cyls, (part) => isLoose.has(part) || drumParts(drum.body).has(part), drum.circle);
        if (!guides) continue;
        const fixed = [...guides.keys()].reduce((m, k) => (hookEnd ? Math.max(m, k) : Math.min(m, k)), drumEnd);
        if (hangsFrom(pts[fixed].center, pts[hookEnd].center)) groups.add(find(hook));
      }
    }
  }
  return new Set(loose.filter((i) => groups.has(find(i))));
}
