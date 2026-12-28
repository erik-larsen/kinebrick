// Strings: a crane's rope wound on a drum, over pulleys, and what hangs on it.

import { Vector3 } from 'three';
import { PathPoint, PlacedPart, PlacedPath } from '../ldr.ts';
import type { Connection, Joint, LoopWheel, StringLine } from '../mechanism.ts';
import { findWheel } from './loops.ts';
import { type Drum, drumAt, guidesOf, hangsFrom, leavesCircle, leavesDrum, type PartShapes, rimsOf, type Rope, wayRound } from './ropes.ts';
import { ALIGN_TOLERANCE, type WorldCylinder } from './shared.ts';
import { stringLayout } from '../paths.ts';

// How far beyond a string's circle the middle of the part it goes round may be, in LDU (see
// findStrings): LSynth runs a crane's rope round the edge of a cross block 12 LDU from its middle.
const GUIDE_REACH = 15;

// The most bodies a hook block by itself is of: its pulley, its hook, and one more.
const HOOK_BLOCK = 3;

// How thick a string is taken to be, its radius in LDU, where its file doesn't say (LDCad's strings are 1.5).
const STRING_THICK = 1.5;

// How far a point lies from the line through two others.
function offLine(p: Vector3, from: Vector3, to: Vector3): number {
  const d = new Vector3().subVectors(to, from).normalize();
  const o = new Vector3().subVectors(p, from);
  return o.addScaledVector(d, -o.dot(d)).length();
}

const sameLine = (a: Joint, b: Joint) => offLine(a.from, b.from, b.to) < ALIGN_TOLERANCE && offLine(a.to, b.from, b.to) < ALIGN_TOLERANCE;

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
// at both ends is left out. So is one tied at its other end to anything not hanging on it (tied to
// the boom, it would hold the drum still), unless a hook hangs in a loop of it on the way (see
// loopedRope). One with a drum at neither end is a string only where it is tied at both and goes over
// a pulley (see tiedRope).
export function findStrings(parts: PlacedPart[], roles: string[], bodyOf: number[], joints: Joint[], paths: PlacedPath[], hanging: Set<number>, loose: number[], ropes: Rope[] = [], cyls: WorldCylinder[] = [], shapes: PartShapes | null = null): StringLine[] {
  const at = parts.map((p) => new Vector3().setFromMatrixPosition(p.matrix));
  const nearestTo = (p: Vector3) => parts.reduce((best, _, i) => (roles[i] !== 'path' && (best < 0 || at[i].distanceTo(p) < at[best].distanceTo(p)) ? i : best), -1);
  const hungBodies = new Set([...hanging].map((i) => bodyOf[i]));
  // The bodies a joint joins: a body with none is a hook block's at most (see blockAt).
  const jointed = new Set(joints.flatMap((j) => [j.bodyA, j.bodyB]));
  // Whether a body and what it is joined to are a hook block by themselves: a pulley that turns in its
  // hook, the two joined to nothing else (the 8074's). Not where the string's own end is tied to it (`end`,
  // the body there): the 8258's ends in a small loop round its hook's eye, and taken for a pulley's circle,
  // that loop hung the hook on two lengths, and the reel raised it half as fast.
  const blockAlone = (body: number, drum: LoopWheel | null, end: number): boolean => {
    const group = new Set([body]);
    // Given up as soon as they are too many, else a whole truck is gone through.
    for (const b of group) {
      for (const j of joints) if (j.bodyA === b || j.bodyB === b) group.add(j.bodyA).add(j.bodyB);
      if (group.size > HOOK_BLOCK) return false;
    }
    return !group.has(0) && !group.has(end) && !(drum && group.has(drum.body));
  };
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
        const far = nearestTo(pts[ends[0] ? pts.length - 1 : 0].center);
        if (far >= 0 && !hanging.has(far) && !looseSet.has(far)) return loopedRope(rope, drum, !ends[0], far, parts, bodyOf, joints, looseSet, hanging, cyls, shapes) ?? [];
        const guides = guidesOf(rope, cyls, (part) => looseSet.has(part) || hungBodies.has(bodyOf[part]) || bodyOf[part] === drum.body, drum.circle);
        if (!guides) return [];
        const index = (k: number) => (ends[0] ? k : pts.length - 1 - k);
        const ordered = ends[0] ? pts : [...pts].reverse();
        // It leaves the drum from its last turn, not from the knot at its end: that says which side of
        // the drum it hangs from, so which way the hook goes, and how far out (the 42038's, the
        // 42052's and the 8285's hooks went the wrong way until 24 December 2026).
        const { turns, circle } = leavesDrum(ordered, drum);
        const points = [circle, ...ordered.slice(turns)];
        // Each guide a point the string runs through, on its part's body (joint -1).
        const pulleys = [...guides].map(([k, part]) => ({ body: bodyOf[part], joint: -1, mount: bodyOf[part], point: index(k) - turns + 1 })).filter((w) => w.point > 0).sort((a, b) => a.point - b.point);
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
      const read = (): StringLine[] => {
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
        // path is taken from there, and the points wound on the drum give way to one circle, where
        // the rope leaves the drum for its first pulley (see leavesDrum). The drawn path is kept as
        // the string's piece, for whoever draws it.
        let pieces: PlacedPath[] | undefined;
        if (!drum && shapes && drawn.radius) {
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
            const { turns, circle } = leavesDrum(ordered, end);
            // A rope wound on its drum is drawn at least once round it. The 42079 Forklift's rope only ends
            // at such a part: two points where it is tied to the mast's beam, which turns on a pin 14 LDU
            // off. Taken as a drum, that beam held the mast (functions 1 and 2, works, then did not).
            if (wayRound(ordered.slice(0, turns), circle) >= 2 * Math.PI) {
              path = { ...drawn, points: [circle, ...ordered.slice(turns)] };
              drum = { body: end.body, joint: end.joint, mount: end.mount, point: 0 };
              pieces = [drawn];
            }
          }
        }
        // A circle on no wheel, round something attached near its middle (not the drum: LSynth
        // bends a rope a little as it leaves its drum), is a guide the string slides over (a cross
        // block a crane's rope runs over at its boom tip): its joint is -1.
        const guide = (point: PathPoint, index: number): LoopWheel | null => {
          if (!point.circle) return null;
          const i = nearest(point.center);
          if (i < 0 || at[i].distanceTo(point.center) >= point.radius + GUIDE_REACH || bodyOf[i] === drum?.body) return null;
          // Not a guide but a wheel, if it turns on one joint and nothing else, round an axis through the
          // circle, though the circle is drawn farther off that axis than findWheel allows (the 42042's two
          // pulleys on its A-frame, 2.1 LDU). Taken as its own mount, its circle rode round on the wheel, and
          // the wheels' turning took up the rope the boom's drum wound in.
          const own = jointsOf(bodyOf[i]);
          if (own.length === 1 && turnsRound(joints[own[0]], point)) return { body: bodyOf[i], joint: own[0], mount: other(joints[own[0]], bodyOf[i]), point: index };
          return { body: bodyOf[i], joint: -1, mount: bodyOf[i], point: index };
        };
        const jointsOf = (body: number) => joints.flatMap((j, n) => (j.bodyA === body || j.bodyB === body ? [n] : []));
        // Whether a joint's axis runs along the circle's, within the circle's radius of its middle.
        const turnsRound = (j: Joint, point: PathPoint): boolean => {
          const d = new Vector3().subVectors(j.to, j.from).normalize();
          const o = new Vector3().subVectors(point.center, j.from);
          return j.kind === 'revolute' && Math.abs(d.dot(point.axis)) > 0.99 && o.addScaledVector(d, -o.dot(d)).length() <= point.radius;
        };
        const other = (j: Joint, body: number) => (j.bodyA === body ? j.bodyB : j.bodyA);
        // A pulley found the wrong way round is put right: what was found as the wheel is joined to other
        // bodies too, and what it was found to turn in turns on it alone. So the first is a block, and the
        // wheel is the one, of those that turn on it alone, nearest the circle along the axis (the 42042's
        // block at the end of its boom's links, with two pulleys side by side).
        const rightWay = (found: LoopWheel | null, point: PathPoint): LoopWheel | null => {
          if (!found || found.joint < 0 || jointsOf(found.body).length === 1 || jointsOf(found.mount).length > 1) return found;
          let best = found;
          let nearestSo = Infinity;
          for (const n of jointsOf(found.body)) {
            const wheel = other(joints[n], found.body);
            if (!turnsRound(joints[n], point) || jointsOf(wheel).length > 1) continue;
            parts.forEach((_, i) => {
              const along = Math.abs(at[i].clone().sub(point.center).dot(point.axis));
              if (bodyOf[i] !== wheel || along >= nearestSo) return;
              nearestSo = along;
              best = { body: wheel, joint: n, mount: found.body, point: found.point };
            });
          }
          return best;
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
          const endBody = bodyOf[nearest(path.points[path.points.length - 1].center, true)];
          for (const c of cyls) {
            const body = bodyOf[c.part];
            if (body === 0 || roles[c.part] === 'path' || Math.abs(c.dir.dot(point.axis)) < 0.95) continue;
            const o = point.center.clone().sub(c.start);
            const off = o.addScaledVector(c.dir, -o.dot(c.dir)).length();
            if (off > point.radius + GUIDE_REACH || (best && off >= best.off)) continue;
            // Asked last, of the few points there: asked of every connection point of the 8258 Crane Truck, it took
            // 5 of the 5.6 seconds its mechanism took to read, and to read again as each lever of it was set.
            if (!jointed.has(body) || blockAlone(body, drum, endBody)) best = { body, off };
          }
          if (!best) return null;
          hookBlocks.add(index);
          // A pulley that turns in its hook: the hook is what hangs.
          const { body } = best;
          const joint = joints.findIndex((j) => j.kind === 'revolute' && (j.bodyA === body || j.bodyB === body) && Math.abs(new Vector3().subVectors(j.to, j.from).normalize().dot(point.axis)) > 0.95);
          if (joint < 0) return { body, joint, mount: body, point: index };
          return { body, joint, mount: joints[joint].bodyA === body ? joints[joint].bodyB : joints[joint].bodyA, point: index };
        };
        // The plain points of a string wound on a drum that lie in a hole of a part (see guidesOf): the
        // string runs through there. Where it runs along the hole, it is taken through the hole's
        // middle: the 8074's is drawn 4 LDU beside its turntable's axis, and there it would slew the crane.
        const holes = shapes && drum ? guidesOf({ path, pieces: [path], radius: path.radius ?? STRING_THICK, joins: [] }, cyls, (part) => loose.includes(part) || hanging.has(part) || bodyOf[part] === drum!.body, path.points[from]) : null;
        const hole = (index: number): LoopWheel | null => {
          const part = path.points[index].circle ? undefined : holes?.get(index);
          if (part === undefined) return null;
          if (!pieces) {
            pieces = [drawn];
            path = { ...path, points: [...path.points] };
          }
          const { center } = path.points[index];
          const way = path.points[index + 1].center.clone().sub(path.points[index - 1].center).normalize();
          const beside = (c: WorldCylinder) => {
            const o = center.clone().sub(c.start);
            return o.addScaledVector(c.dir, -o.dot(c.dir));
          };
          const along = cyls.find((c) => c.part === part && Math.abs(c.dir.dot(way)) > 0.7 && beside(c).length() <= Math.max(...c.secs.map((x) => x.radius)));
          path.points[index] = { ...path.points[index], center: along ? center.clone().sub(beside(along)) : center, circle: true, radius: 0, turn: 1 };
          return { body: bodyOf[part], joint: -1, mount: bodyOf[part], point: index };
        };
        const pulleys = path.points.slice(from + 1, -1).flatMap((point, k) => hole(from + k + 1) ?? rightWay(findWheel(point, from + k + 1, parts, roles, bodyOf, joints, undefined, undefined, true), point) ?? guide(point, from + k + 1) ?? blockAt(point, from + k + 1) ?? []);
        if (!drum && !pulleys.some((w) => w.joint >= 0)) return [];
        // An axle that holds more than its pulley (joined to another body than the one it turns in) is not
        // turned by the string, which slides over it: the 8074's runs over the pivot axle of its jib.
        // Not what hangs on the string.
        for (const w of pulleys) {
          if (w.joint < 0 || hookBlocks.has(w.point) || hungBodies.has(w.body) || hungBodies.has(w.mount)) continue;
          if (joints.some((j) => (j.bodyA === w.body && j.bodyB !== w.mount) || (j.bodyB === w.body && j.bodyA !== w.mount))) w.joint = -1;
        }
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
        // Wound on a drum and going nowhere but to what the drum turns in, with no hook, it can move
        // nothing, and it would hold the drum still (the 41999's front winch, its cable tied to its bumper).
        // Nor does a roller there that it runs over (that winch's too): it turns about its own middle, and
        // so takes the cable's point nowhere. `line` is the axis all that carries the roller turns about.
        const standsOn = (body: number, line: Joint, from: number[] = []): boolean =>
          body === drum!.mount || jointsOf(body).some((n) => joints[n].kind === 'revolute' && sameLine(joints[n], line) && !from.includes(other(joints[n], body)) && standsOn(other(joints[n], body), line, [...from, body]));
        const stands = (w: LoopWheel): boolean =>
          w.mount === drum!.mount ||
          jointsOf(w.mount).some((n) => {
            const { from, to } = joints[n];
            const rim = Math.max(0, ...cyls.filter((c) => bodyOf[c.part] === w.mount && offLine(c.start, from, to) < ALIGN_TOLERANCE && Math.abs(c.dir.dot(new Vector3().subVectors(to, from).normalize())) > 0.99).flatMap((c) => c.secs.map((x) => x.radius)));
            return rim > 0 && offLine(path.points[w.point].center, from, to) <= rim + STRING_THICK + ALIGN_TOLERANCE && standsOn(w.mount, joints[n]);
          });
        if (drum && !hook && end.body === drum.mount && pulleys.every(stands)) return [];
        return [{ path, drum, start, pulleys, end, hook, ...(pieces ? { pieces } : {}) }];
      };
      return read();
    }), ...wound];
}

// The strings of a model some of whose parts were asked to slide (see slidesAsked). A pulley's joint is
// then a slide that turns, and findStrings, which knows a pulley and a drum by the joint they turn on,
// lost them: the 42108's rope ran over 12 pulleys for 13 with one of them pulled, so its hook stayed
// where it was as the boom rose; and with its winch's axle pulled the 8258's rope was gone. So they are
// found with the joints as they were before (`find` is findStrings, given the joints to read by): the
// joints stand in the same order, and a slid pulley still turns on its own.
//
// A slid drum winds nothing until it is put back: its joint counts no turns (see Kinematics.poseAs), so
// what it wound would be taken back at the next step. Its string is tied where it leaves the drum, or, where
// it goes on through holes of what the drum turns in (the 8074's, up through its turntable), at the last
// of those: up to there its length can't change. It keeps its length, and its hook hangs as it hung.
export function stringsWithSlides(joints: Joint[], find: (joints: Joint[]) => StringLine[]): StringLine[] {
  const slid = (j: Joint) => j.kind === 'slide' && j.asked === true && j.turns === true;
  if (!joints.some(slid)) return find(joints);
  return find(joints.map((j) => (slid(j) ? { ...j, kind: 'revolute' as const } : j))).map((s) => {
    const { drum, pulleys, path } = s;
    if (!drum || !slid(joints[drum.joint])) return s;
    let holes = 0;
    while (holes < pulleys.length && pulleys[holes].joint < 0 && pulleys[holes].mount === drum.mount && path.points[pulleys[holes].point].radius === 0) holes++;
    const drumPoint = path.points[drum.point];
    const next = pulleys[0] ? path.points[pulleys[0].point] : path.points[path.points.length - 1];
    const leaves = holes ? path.points[pulleys[holes - 1].point].center : (leavesCircle(drumPoint, next.center) ?? drumPoint.center);
    const start = { body: drum.mount, at: leaves.clone() };
    // The stretch from the drum to that hole goes on being drawn, in the drum's own plane.
    const before = holes ? stringLayout([drumPoint, ...pulleys.slice(0, holes).map((w) => path.points[w.point])], drumPoint.axis).points : undefined;
    if (pulleys.length > holes) return { ...s, drum: null, start, ...(before && { before }), pulleys: pulleys.slice(holes), hook: s.hook && { ...s.hook, pulley: s.hook.pulley - holes } };
    // Straight from its drum to its end (the 8273's): a string is laid out square to a pulley's axis, so
    // where it leaves the drum is a guide, and it is tied at the drum's middle.
    const points = [...path.points];
    points[drum.point] = { ...drumPoint, center: leaves.clone(), radius: 0 };
    const guide: LoopWheel = { body: drum.mount, joint: -1, mount: drum.mount, point: drum.point };
    return { ...s, path: { ...path, points }, pieces: s.pieces ?? [path], drum: null, start: { body: drum.mount, at: drumPoint.center.clone() }, pulleys: [guide], hook: s.hook && { ...s.hook, pulley: 1 } };
  });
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
    pulleys.push(pulleyOn(bodyOf[part], circle, joints, points.length));
    points.push(circle);
  }
  if (!pulleys.some((w) => !ends.includes(w.mount))) return null;
  points.push(pts[pts.length - 1]);
  return [{ path: { ...rope.path, points }, drum: null, start: { body: ends[0], at: pts[0].center.clone() }, pulleys, end: { body: ends[1], at: pts[pts.length - 1].center.clone() }, hook: null, pieces: rope.pieces }];
}

// The pulley a string goes round by a circle on a body, as the string's point `point`: the joint the
// body turns on about the circle's middle. One that turns in nothing is a guide, that the string
// slides round (joint -1).
function pulleyOn(body: number, circle: PathPoint, joints: Joint[], point: number): LoopWheel {
  const joint = joints.findIndex((j) => {
    if (j.kind !== 'revolute' || (j.bodyA !== body && j.bodyB !== body)) return false;
    const dir = new Vector3().subVectors(j.to, j.from).normalize();
    const off = new Vector3().subVectors(circle.center, j.from);
    return Math.abs(dir.dot(circle.axis)) > 0.99 && off.addScaledVector(dir, -off.dot(dir)).length() < ALIGN_TOLERANCE;
  });
  const mount = joint < 0 ? body : joints[joint].bodyA === body ? joints[joint].bodyB : joints[joint].bodyA;
  return { body, joint, mount, point };
}

// A rope wound on a drum at one end and tied at the other to something that doesn't hang on it, with
// a hook block hanging in a loop of it on the way (its wheel among `hanging`, see hangingParts): the
// 42082 Rough Terrain Crane's, from its winch over the boom's tip, down round the block's wheel and
// back up to a pin on the boom, and the 42070 Tow Truck's. The block goes up half as fast as the
// drum winds. `far` is the part it is tied to; `reversed`, that the drum is at the path's last
// point. Null if nothing hangs in it: it would hold the drum still.
//
// Its way: the pulleys on whose rims it lies (rimsOf, to GUIDE_REACH: LDCad's points are what its
// curve is drawn through or by, up to 12 LDU off the rim in these two), and the points inside a
// connection point (guidesOf). Of the block's wheel, drawn with several points, the one nearest its
// rim.
//
// Its limit: a real rope only pulls. The solver keeps the rope's length, so read this way it also
// pushes: the hook goes down with the rope even where something would hold it up.
function loopedRope(drawn: Rope, drum: Drum, reversed: boolean, far: number, parts: PlacedPart[], bodyOf: number[], joints: Joint[], loose: Set<number>, hanging: Set<number>, cyls: WorldCylinder[], shapes: PartShapes): StringLine[] | null {
  const pts = reversed ? [...drawn.path.points].reverse() : drawn.path.points;
  const rope: Rope = { ...drawn, path: { ...drawn.path, points: pts }, joins: reversed ? drawn.joins.map((k) => pts.length - 1 - k) : drawn.joins };
  const { turns, circle: wound } = leavesDrum(pts, drum);
  const rims = rimsOf(rope, parts, cyls, shapes, (part) => bodyOf[part] !== drum.body && (hanging.has(part) || !loose.has(part)), GUIDE_REACH);
  const guides = guidesOf(rope, cyls, (part) => loose.has(part) || hanging.has(part) || bodyOf[part] === drum.body, drum.circle);
  if (!guides) return null;
  const points: PathPoint[] = [wound];
  const pulleys: LoopWheel[] = [];
  let hung = -1; // the block's pulley
  let last = -1; // the part the point before lies on
  let off = 0; // and how far off its rim
  for (let k = turns; k < pts.length - 1; k++) {
    const rim = rims.get(k);
    const part = rim?.part ?? guides.get(k) ?? -1;
    const again = part === last;
    last = part;
    if (part < 0) continue;
    if (rim && again) {
      // The same wheel: one circle, by the point nearest its rim.
      if (rim.off < off) [points[points.length - 1], off] = [rim.circle, rim.off];
      continue;
    }
    if (hanging.has(part)) {
      if (hung >= 0) return null; // through two blocks, or twice through one: not read
      hung = pulleys.length;
    }
    off = rim?.off ?? 0;
    const circle = rim?.circle ?? { ...pts[k], circle: true, radius: 0, turn: 1 };
    pulleys.push(rim ? pulleyOn(bodyOf[part], circle, joints, points.length) : { body: bodyOf[part], joint: -1, mount: bodyOf[part], point: points.length });
    points.push(circle);
  }
  if (hung < 0) return null;
  const end = pts[pts.length - 1];
  points.push(end);
  return [{ path: { ...drawn.path, points }, drum: { body: drum.body, joint: drum.joint, mount: drum.mount, point: 0 }, start: null, pulleys, end: { body: bodyOf[far], at: end.center.clone() }, hook: { body: pulleys[hung].mount, pulley: hung }, pieces: drawn.pieces }];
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
// Or, where that other end is tied to something not loose, the loose group with a wheel the rope goes
// round on its way (see loopedRope), if the rope runs down to it on both sides, as plumb.
export function hangingParts(parts: PlacedPart[], connections: Connection[], loose: number[], paths: PlacedPath[], ropes: Rope[] = [], shapes: PartShapes | null = null, atDrum: (end: Vector3, next: Vector3, rope: Rope) => Drum | null = () => null, cyls: WorldCylinder[] = [], drumParts: (body: number) => Set<number> = () => new Set()): Set<number> {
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
    if (!before) return -1;
    // Plumb from the point before, or, where that is a circle, from where the rope leaves it: the 9390's
    // boom tip bends its string round 27 LDU, so its hook hangs plumb below the circle's side and 45
    // degrees off plumb from its middle.
    const plumb = (from: Vector3) => hangsFrom(from, last);
    const leaves = leavesCircle(before, last);
    if (!plumb(before.center) && !(leaves && plumb(leaves))) return -1;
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
        if (hook < 0) continue;
        const drum = atDrum(pts[drumEnd].center, pts[drumEnd ? drumEnd - 1 : 1].center, rope);
        if (drum === null) continue;
        if (!isLoose.has(hook)) {
          const { turns } = leavesDrum(drumEnd ? [...pts].reverse() : pts, drum);
          const block = [...rimsOf(rope, parts, cyls, shapes, (part) => isLoose.has(part), GUIDE_REACH)].filter(([k]) => (drumEnd ? pts.length - 1 - k : k) >= turns);
          if (!block.length) continue;
          const [first, last] = [block[0][0], block[block.length - 1][0]];
          if (hangsFrom(pts[first - 1].center, pts[first].center) && hangsFrom(pts[last + 1].center, pts[last].center)) for (const [, { part }] of block) groups.add(find(part));
          continue;
        }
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
