// The gravity trial (Erik's proposal of 2026-12-10, the first step of the dynamics phase): which
// bodies of a model, as it is read and as it stands, would fall from their built position under
// their own weight. Read only: it changes nothing in the mechanism, and writes no physics of its
// own. The motions are the solver's own free motions (Kinematics.freeMotions), the stop is the
// collision test's own triangle test (src/collisions.ts).
//
// How it asks:
// 1. The model stands as the check stands it: a Kinematics made as the check makes one says which
//    treads touch the ground and how the model was tipped onto them (settleFooting). The motions
//    come from a second one, lifted, whose frames are held and whose tyres have no ground rules.
// 2. Held still, on top of the mechanism's own equations (its gears, strings, screws, rests):
//    every body of a tread on the ground; every stiff joint (a friction pin, a motor); every slide a
//    spring holds; every pneumatic cylinder's slide; every worm and every linear actuator's screw
//    (not back-drivable); every string's drum; every slide a chain's hook carries; every lever with
//    places (a valve's); every gearbox selector's catch, which sits in its driving ring's groove.
//    And two things the reading leaves open on purpose: the pins with friction
//    that it reads as turning freely (UNREAD_FRICTION), and the middle of a universal joint, where
//    the reading ties only the two shafts' turning (a shaft between two such joints is otherwise
//    held nowhere, and would drop out of the model).
// 3. The bodies that can still move are sorted into groups that can only move together (joined by a
//    joint, a gear mesh, a coupling, a string, a loop, a screw or a rest). For each group, the
//    motion that brings its centre of weight down fastest is worked out. A group falls where that
//    motion brings its centre of weight down at RATE or more of the speed of its fastest part.
// 4. The group is then moved along that motion in small steps, and after each step the collision
//    test is asked, also of the pairs of parts that touch as built (which the viewer's test leaves
//    out), and the ground. A group stopped within REST of travel lies on something: it is held.
//    A hook block that only swings under its string is not listed either, nor is a small body
//    on one joint that a string's end is tied to.
// 5. A group that falls only while a rubber band or a hose is taken as slack, or only by turning a
//    gear train, goes in a list of its own.
// 6. Last, the model as a whole: in 1 to 5 the frame is held, so a model drawn with some tyres above
//    the ground cannot come down onto them. Where the model stands on treads, the frame is let go
//    (the treads on the ground stay held, and so does every group found in 3 to 5, on the frame),
//    and the same question is asked of the frame's group: "the model settles", with how far it
//    comes down and what stops it (the ground under a tyre, or two parts).
//
// Weight: no table of part weights is used. A part weighs the volume of the box round its collision
// shape, at the middle of that box; a part with no shape weighs nothing, nor does a piece of a
// string, a chain, a hose or any other path. Without shapes (a model
// made by hand in a test), every part weighs 1 at its origin.

import { Box3, Matrix4, Vector3 } from 'three';
import type { MeshBVH } from 'three-mesh-bvh';
import { Collisions, connectedPairs, pairNumber, type PartMesh } from '../src/collisions.ts';
import { Kinematics, nullSpace } from '../src/kinematics.ts';
import { mixes, orthonormalize } from '../src/linalg.ts';
import type { Mechanism } from '../src/mechanism.ts';

// A group falls where its centre of weight comes down at this share, or more, of its fastest
// part's speed: under it, the group is a wheel a little off balance, which the real model's
// friction holds.
export const RATE = 0.05;
// How far the fastest part of a group is moved, in LDU, and the most any of its bodies is turned,
// in radians, in STEPS steps.
export const TRAVEL = 8;
export const ANGLE = 0.5;
export const STEPS = 8;
// A group stopped by a collision within this much travel of its fastest part lies on something as
// built (LDU): the collision shapes are shrunk by 0.25 LDU at each face, so two parts built
// touching meet only once one has moved about half an LDU into the other.
export const REST = 2;
// A lone body that stands balanced on one hinge, its centre of weight above the axis: it tips
// where a turn of TIP_TURN radians brings that centre down by TIP_DROP LDU or more.
export const TIP_TURN = 0.1;
export const TIP_DROP = 0.02;

// Pins with friction that the reading takes as turning freely: the axle pins with friction (the
// 43093's role was tried and left out, with the 32054's: see docs/plan.md, the entries on "the
// 43093's role"), their long forms, the half pin, and the two connectors with four friction pins.
// Here they hold, as on the built model; `holds` counts them, so the report can say how many.
export const UNREAD_FRICTION = ['43093', '11214', '18651', '89678', '32054', '65304', '55615', '48989'];

export type Kind = 'falls' | 'settles' | 'tips' | 'geared' | 'band or hose' | 'the model settles';

export interface Fall {
  kind: Kind;
  bodies: number[]; // the bodies that move, heaviest first
  parts: number[]; // their parts
  // The joint the group falls on: of the joints between a body of the group and a body that stays,
  // the one that carries the group's heaviest body. Null for a group joined to nothing that stays.
  joint: { index: number; kind: string; part: number; on: number } | null; // part: a part of the group at the joint; on: the part it turns or slides on
  way: [number, number, number]; // the way its centre of weight goes as it starts, in the standing model (x, y, z; LDraw's y points down)
  rate: number; // how fast its centre of weight comes down, as a share of its fastest part's speed
  travel: number; // how far its fastest part went, in LDU, before a stop or the end of the trial
  drop: number; // how far its centre of weight came down over that travel, in LDU
  turned: number; // how far the joint turned (degrees) or slid (LDU) over that travel
  asOne: number; // how many of its bodies move exactly as its heaviest body does, as one rigid piece: all of them for a model tipping on its footing, few for a frame that folds
  stopped: { after: number; by: [number, number] | 'ground'; part?: number } | null; // where the trial was stopped, and by which two parts, or by the ground under which part
}

export interface Falls {
  falls: Fall[];
  counts: Record<string, number>; // the falls of each kind, and the groups not listed: lying on something ("rests"), off balance by less than RATE ("slight"), loose parts ("loose"), a hook block on its string
  holds: Record<string, number>; // how many of each kind of hold were set
  bodies: number;
  // The groups that can move down and are not listed, each with why (as in `counts`), for a closer
  // look (scripts/probes/gravity-treads.ts); not kept in a set's record.
  unlisted: { why: string; bodies: number[]; rate?: number; stopped?: Fall['stopped'] }[];
}

type Row = (motion: number[]) => number;

// One part's weight, where it acts (model coordinates as built), and how far it reaches from there.
function weigh(parts: { matrix: Matrix4 }[], shapes: PartMesh[][] | null): { weight: number; at: Vector3; reach: number }[] {
  return parts.map((p, i) => {
    if (!shapes) return { weight: 1, at: new Vector3().setFromMatrixPosition(p.matrix), reach: 10 };
    const box = new Box3();
    for (const m of shapes[i] ?? []) {
      m.geometry.computeBoundingBox();
      box.union(m.geometry.boundingBox!.clone().applyMatrix4(m.matrix));
    }
    if (box.isEmpty()) return { weight: 0, at: new Vector3().setFromMatrixPosition(p.matrix), reach: 0 };
    const size = box.getSize(new Vector3());
    return { weight: size.x * size.y * size.z, at: box.getCenter(new Vector3()).applyMatrix4(p.matrix), reach: size.length() / 2 };
  });
}

// A body moved for a time `s` at a steady turning rate `w` and a steady speed `v` of the point at
// the origin (a motion vector's six numbers for it): a turn about a line, with a slide along it.
function moved(w: Vector3, v: Vector3, s: number): Matrix4 {
  const rate = w.length();
  if (rate < 1e-12) return new Matrix4().makeTranslation(v.x * s, v.y * s, v.z * s);
  const u = w.clone().divideScalar(rate);
  const c = w.clone().cross(v).divideScalar(rate * rate); // a point on the line
  const along = u.clone().multiplyScalar(u.dot(v) * s);
  return new Matrix4()
    .makeTranslation(c.x + along.x, c.y + along.y, c.z + along.z)
    .multiply(new Matrix4().makeRotationAxis(u, rate * s))
    .multiply(new Matrix4().makeTranslation(-c.x, -c.y, -c.z));
}

// Whether two parts' collision shapes overlap, b placed relative to a as `bToA` says: the collision
// test's own question (Collisions.overlap), asked here of pairs it does not watch.
function overlaps(a: PartMesh[], b: PartMesh[], bToA: Matrix4): boolean {
  for (const ma of a) {
    const aMeshInverse = ma.matrix.clone().invert();
    for (const mb of b) {
      const toA = aMeshInverse.clone().multiply(bToA).multiply(mb.matrix);
      if ((ma.geometry.boundsTree as MeshBVH).intersectsGeometry(mb.geometry, toA)) return true;
    }
  }
  return false;
}

// The bodies of `mech` that would fall. `parts` are its parts as placed; `shapes` each part's
// collision meshes (null: no collision test, and every part weighs 1); `near` the pairs of parts
// that touch as built, from the model's kept collision file, if it has one (else they are found).
// `asRead`: without the hold on the pins of UNREAD_FRICTION, to count what that hold keeps off the list.
export function gravityFalls(mech: Mechanism, parts: { name: string; matrix: Matrix4; path?: unknown; flexible?: boolean }[], shapes: PartMesh[][] | null, near: [number, number][] | null = null, asRead = false): Falls {
  const standing = new Kinematics(mech);
  const kin = new Kinematics(mech, { lifted: true });
  const n = mech.bodies.length;
  const bodyOf = mech.bodyOf;

  // Each body's weight and centre of weight (model coordinates, as built), and the way down for it:
  // the model was tipped onto its footing (see Kinematics.settleFooting), so down, in the model's
  // coordinates as built, is the standing model's down turned back.
  // A path's part, a flexible part and a pneumatic hose weigh nothing: they have no collision
  // shape either (see `meshes` below), and a string's or a hose's pieces must not fall as bodies.
  const soft = (i: number) => !!parts[i].path || !!parts[i].flexible || mech.roles[i] === 'air hose';
  const meshes = shapes ? parts.map((_, i) => (soft(i) ? [] : shapes[i])) : [];
  const weights = weigh(parts, shapes && meshes);
  const weight = new Array<number>(n).fill(0);
  const centre = Array.from({ length: n }, () => new Vector3());
  weights.forEach((w, i) => {
    weight[bodyOf[i]] += w.weight;
    centre[bodyOf[i]].addScaledVector(w.at, w.weight);
  });
  for (let b = 0; b < n; b++) if (weight[b] > 0) centre[b].divideScalar(weight[b]);
  const down = standing.startPoses.map((pose) => new Vector3(0, 1, 0).transformDirection(pose.clone().invert()));
  const loose = new Set(mech.loose);

  // The holds (see the top), each a row: a number that a motion must leave at 0.
  const still = (b: number): Row[] => [0, 1, 2, 3, 4, 5].map((k) => (m) => m[6 * b + k]);
  const weld = (a: number, b: number): Row[] => [0, 1, 2, 3, 4, 5].map((k) => (m) => m[6 * a + k] - m[6 * b + k]);
  const axisNow = (j: number) => {
    const joint = mech.joints[j];
    return { at: joint.from.clone().applyMatrix4(kin.poses[joint.bodyA]), dir: joint.to.clone().sub(joint.from).normalize().transformDirection(kin.poses[joint.bodyA]) };
  };
  const turning = (j: number): Row => (m) => kin.jointRate(m, j);
  const sliding = (j: number): Row => {
    const { bodyA, bodyB } = mech.joints[j];
    const { at, dir } = axisNow(j);
    return (m) => kin.pointVelocity(m, bodyB, at).sub(kin.pointVelocity(m, bodyA, at)).dot(dir);
  };
  const holdJoint = (j: number): Row[] => {
    const joint = mech.joints[j];
    if (joint.kind === 'revolute') return [turning(j)];
    if (joint.kind === 'slide') return joint.turns ? [sliding(j), turning(j)] : [sliding(j)];
    return [0, 1, 2].map((k) => (m: number[]) => m[6 * joint.bodyB + k] - m[6 * joint.bodyA + k]);
  };
  // A body's turning about a line, against each body it turns on about a parallel line.
  const holdTurning = (body: number, axis: Vector3): Row[] =>
    mech.joints.flatMap((j, k) => (j.kind !== 'slide' && (j.bodyA === body || j.bodyB === body) && Math.abs(axisNow(k).dir.dot(axis)) > 0.99 ? holdJoint(k) : []));
  const jointBetween = (a: number, b: number, kind: string) => mech.joints.findIndex((j) => j.kind === kind && ((j.bodyA === a && j.bodyB === b) || (j.bodyA === b && j.bodyB === a)));

  const holds: Record<string, number> = {};
  const rows: Row[] = [];
  const hold = (what: string, add: Row[]) => {
    if (!add.length) return;
    holds[what] = (holds[what] ?? 0) + 1;
    rows.push(...add);
  };
  for (const b of new Set(standing.contactTreads.map((t) => mech.treads[t].body))) hold('tread on the ground', still(b));
  mech.joints.forEach((j, k) => {
    if (j.stiff) hold(j.motor ? 'motor' : 'stiff joint', holdJoint(k));
    else if (j.springHeld && j.kind === 'slide') hold('spring', [sliding(k)]);
    else if (j.turnPlaces) hold('lever with places', holdJoint(k));
  });
  for (const b of new Set(mech.roles.flatMap((role, i) => (role === 'changeover catch' ? [bodyOf[i]] : [])))) {
    hold("selector's catch", mech.joints.flatMap((j, k) => (j.bodyA === b || j.bodyB === b ? holdJoint(k) : [])));
  }
  for (const c of mech.airCylinders ?? []) {
    const j = jointBetween(bodyOf[c.cylinder], bodyOf[c.piston], 'slide');
    if (j >= 0) hold('air cylinder', [sliding(j)]);
  }
  for (const m of mech.meshes) if (m.kind === 'worm') hold('worm', holdTurning(mech.gears[m.gearA].body, mech.gears[m.gearA].axis.clone().transformDirection(kin.poses[mech.gears[m.gearA].body])));
  for (const s of mech.screws) {
    const axis = s.axis.clone().transformDirection(kin.poses[s.input]);
    hold('screw', [(m) => axis.x * (m[6 * s.input] - m[6 * s.piston]) + axis.y * (m[6 * s.input + 1] - m[6 * s.piston + 1]) + axis.z * (m[6 * s.input + 2] - m[6 * s.piston + 2])]);
  }
  for (const s of mech.strings) if (s.drum && s.drum.joint >= 0) hold("string's drum", holdJoint(s.drum.joint));
  // By the part's own name: a copy the model's file embeds is named "<set> - <part>.dat".
  const unread = new Set(UNREAD_FRICTION);
  const plain = (name: string) => name.replace(/^.* - /, '').replace(/\.dat$/, '');
  const heldAlready = new Set<number>();
  for (const c of mech.connections) {
    if (bodyOf[c.male] === bodyOf[c.female]) continue;
    if (c.kind === 'coupling') {
      // The two shafts stay together at the joint's middle.
      const at = c.from.clone().applyMatrix4(kin.poses[bodyOf[c.male]]);
      hold("universal joint's middle", [0, 1, 2].map((k) => (m: number[]) => kin.pointVelocity(m, bodyOf[c.male], at).sub(kin.pointVelocity(m, bodyOf[c.female], at)).getComponent(k)));
    } else if (!asRead && c.kind === 'revolute' && !c.stiff && unread.has(plain(parts[c.male].name))) {
      const j = jointBetween(bodyOf[c.male], bodyOf[c.female], 'revolute');
      if (j < 0 || mech.joints[j].stiff || heldAlready.has(j)) continue;
      heldAlready.add(j);
      hold('pin with friction read as free', holdJoint(j));
    }
  }
  for (const l of mech.loops) for (const h of l.hooks ?? []) hold("chain's hook", holdJoint(h.joint));

  // The same for every coupling the reading made (a universal joint, a grooved ball in a wheel hub's
  // socket, whose turning alone it ties): the two shafts stay together at its middle. A half shaft
  // between two of them is otherwise held nowhere, or by one end only.
  for (const c of mech.couplings) {
    if (c.bodyA === c.bodyB) continue;
    const at = c.center.clone().applyMatrix4(kin.poses[c.bodyA]);
    hold("coupling's middle", [0, 1, 2].map((k) => (m: number[]) => kin.pointVelocity(m, c.bodyA, at).sub(kin.pointVelocity(m, c.bodyB, at)).getComponent(k)));
  }

  // Taken as slack at first, then held: each rubber band's bodies welded to each other, and the
  // bodies each hose (a flexible part, a pneumatic hose, a path that is neither loop nor string)
  // joins. A group that falls only until these hold goes in the list "band or hose".
  const ties: Row[] = [];
  for (const l of mech.loops) {
    if (l.links.length || l.depth !== null) continue;
    const on = [...new Set([...l.carriers, ...l.wheels.map((w) => w.body)])];
    for (let k = 1; k < on.length; k++) ties.push(...weld(on[0], on[k]));
  }
  const stringPaths = new Set<unknown>(mech.strings.flatMap((s) => [s.path, ...(s.pieces ?? [])]));
  const loopPaths = new Set<unknown>(mech.loops.map((l) => l.path));
  const hoses = new Map<unknown, Set<number>>(); // each hose (its path, or its one part): the bodies it joins
  parts.forEach((p, i) => {
    const hose = p.path && !stringPaths.has(p.path) && !loopPaths.has(p.path) ? p.path : p.flexible || mech.roles[i] === 'air hose' ? i : null;
    if (hose === null) return;
    const joined = hoses.get(hose) ?? new Set<number>();
    joined.add(bodyOf[i]);
    for (const c of mech.connections) if (c.male === i || c.female === i) joined.add(bodyOf[c.male]).add(bodyOf[c.female]);
    hoses.set(hose, joined);
  });
  for (const joined of hoses.values()) {
    const on = [...joined];
    for (let k = 1; k < on.length; k++) ties.push(...weld(on[0], on[k]));
  }
  // Then every gear in mesh held from turning, and every rack in mesh from sliding: a group that
  // falls only until these hold falls by turning a gear train ("geared").
  const gearRows: Row[] = [];
  for (const g of new Set(mech.meshes.flatMap((m) => [m.gearA, m.gearB]))) {
    const gear = mech.gears[g];
    if (gear.face) mech.joints.forEach((j, k) => j.kind === 'slide' && (j.bodyA === gear.body || j.bodyB === gear.body) && gearRows.push(sliding(k)));
    else gearRows.push(...holdTurning(gear.body, gear.axis.clone().transformDirection(kin.poses[gear.body])));
  }

  // The motions of `motions` that leave every row at 0.
  const restrict = (motions: number[][], held: Row[]): number[][] => {
    if (!motions.length || !held.length) return motions;
    return orthonormalize(mixes(motions, nullSpace(held.map((row) => motions.map(row)), motions.length)));
  };
  const level0 = restrict(kin.freeMotions(), rows);
  const level1 = restrict(level0, ties);
  const level2 = restrict(level1, gearRows);

  // What ties two bodies so that one cannot move without the other.
  const tied: [number, number][] = [];
  for (const j of mech.joints) tied.push([j.bodyA, j.bodyB]);
  for (const m of mech.meshes) tied.push([mech.gears[m.gearA].body, mech.gears[m.gearB].body]);
  for (const c of mech.couplings) tied.push([c.bodyA, c.bodyB]);
  for (const s of mech.screws) tied.push([s.input, s.piston]);
  for (const r of mech.rests) for (const c of r.on) tied.push([r.body, c.body]);
  for (const c of mech.caught ?? []) for (const rod of c.rods) tied.push([c.arm, rod]);
  for (const l of mech.loops) for (const w of l.wheels) tied.push([l.wheels[0].body, w.body]);
  for (const s of mech.strings) {
    const on = [s.drum?.body, s.start?.body, s.end.body, s.hook?.body, ...s.pulleys.map((p) => p.body)].filter((b): b is number => b !== undefined);
    for (const b of on) tied.push([on[0], b]);
  }

  // The collision test, as the check makes it (see collisionsNow in check-functions.ts), and the
  // pairs it leaves out because they touch as built, which are asked here too.
  const built = parts.map((p, i) => kin.poses[bodyOf[i]].clone().multiply(p.matrix));
  const world = (i: number, matrix: Matrix4) => standing.startPoses[bodyOf[i]].clone().multiply(matrix);
  let collisions: Collisions | null = null;
  const touching = new Map<number, number[]>(); // each part's partners of other bodies, not connected, that touch as built
  if (shapes) {
    const connected = connectedPairs(mech);
    collisions = new Collisions(meshes, bodyOf, connected, built, true);
    for (const key of collisions.faceToFace(mech, parts.map((p) => p.matrix)).keys()) connected.add(key);
    const tested = collisions.candidates(bodyOf, connected, built);
    const kept = near ? new Set(near.map(([a, b]) => pairNumber(a, b, parts.length))) : null;
    const touch = new Set(tested.filter(([a, b]) => (kept ? kept.has(pairNumber(a, b, parts.length)) : collisions!.nearNow(a, b, built))).map(([a, b]) => pairNumber(a, b, parts.length)));
    collisions.watch(bodyOf, connected, built);
    collisions.setNear(tested, touch, built);
    collisions.ignored = loose;
    for (const [a, b] of tested) {
      if (!touch.has(pairNumber(a, b, parts.length)) || loose.has(a) || loose.has(b)) continue;
      // A pair that overlaps as built says nothing about a step.
      if (overlaps(meshes[a], meshes[b], built[a].clone().invert().multiply(built[b]))) continue;
      touching.set(a, [...(touching.get(a) ?? []), b]);
      touching.set(b, [...(touching.get(b) ?? []), a]);
    }
  }
  // What stops the model placed as `now` says, with `group`'s parts moved: the collision test's
  // first pair, else a pair that touched as built and now overlaps, else the ground.
  const stopOf = (now: Matrix4[], group: number[]): { by: [number, number] | 'ground'; part?: number } | null => {
    if (!collisions) return null;
    const hit = collisions.check(now);
    if (hit) return { by: hit };
    for (const a of group) for (const b of touching.get(a) ?? []) if (overlaps(meshes[a], meshes[b], now[a].clone().invert().multiply(now[b]))) return { by: [a, b] };
    for (const a of group) {
      const ground = standing.groundOf(bodyOf[a]);
      if (ground !== null && !loose.has(a) && collisions.belowBy(a, world(a, now[a]), ground) > collisions.belowBy(a, world(a, built[a]), ground) + 0.05) return { by: 'ground', part: a };
    }
    return null;
  };

  // What hangs on a string: each string's hook, and every body joined to nothing but such bodies
  // (the rest of a hook block). A group of these alone only swings to plumb under its pulley: the
  // string carries it, so it is not listed.
  // And the body a string's end is tied to, where that is a small body of its own on one joint (the
  // cross block at the 8258's boom tip): the string's pull holds it.
  const jointsOf = (b: number) => mech.joints.filter((j) => j.bodyA === b || j.bodyB === b).length;
  const tiedTo = mech.strings.flatMap((s) => [s.end.body, ...(s.start ? [s.start.body] : [])]).filter((b) => !kin.frames.includes(b) && jointsOf(b) === 1);
  const hanging = new Set([...mech.strings.flatMap((s) => (s.hook ? [s.hook.body] : [])), ...tiedTo]);
  for (let grew = hanging.size > 0; grew; ) {
    grew = false;
    for (let b = 1; b < n; b++) {
      const others = mech.joints.flatMap((j) => (j.bodyA === b ? [j.bodyB] : j.bodyB === b ? [j.bodyA] : []));
      if (hanging.has(b) || !others.length || !others.every((o) => hanging.has(o))) continue;
      hanging.add(b);
      grew = true;
    }
  }

  const counts: Record<string, number> = {};
  const unlisted: Falls['unlisted'] = [];
  const count = (what: string, left?: Falls['unlisted'][number]) => {
    counts[what] = (counts[what] ?? 0) + 1;
    if (left) unlisted.push(left);
  };
  const partsOf = (bodies: number[]) => bodies.flatMap((b) => mech.bodies[b].parts);
  const height = (b: number, p: Vector3) => p.clone().applyMatrix4(standing.startPoses[b]).y;

  // The groups of `motions` that fall, each tried against the collision test.
  // `only`: nothing but the group that holds this body (the frame, for the model as a whole).
  const fallsOf = (motions: number[][], kind: Kind, already: Set<number>, only?: number): Fall[] => {
    const movable: number[] = [];
    for (let b = 0; b < n; b++) if (motions.some((m) => [0, 1, 2, 3, 4, 5].some((k) => Math.abs(m[6 * b + k]) > 1e-7))) movable.push(b);
    const leader = new Map(movable.map((b) => [b, b]));
    const find = (b: number): number => (leader.get(b) === b ? b : find(leader.get(b)!));
    for (const [a, b] of tied) if (leader.has(a) && leader.has(b)) leader.set(find(a), find(b));
    const groups = new Map<number, number[]>();
    for (const b of movable) groups.set(find(b), [...(groups.get(find(b)) ?? []), b]);
    const out: Fall[] = [];
    for (const group of groups.values()) {
      if (group.some((b) => already.has(b)) || (only !== undefined && !group.includes(only))) continue;
      if (partsOf(group).every((i) => loose.has(i))) {
        count('loose', { why: 'loose', bodies: group });
        continue;
      }
      // The group's own motions, each body's six numbers scaled so that lengths are speeds weighed
      // by weight: three for its turning (times its size), three for its centre's speed. The
      // steepest way down is then the motion gravity starts, near enough, whatever point the
      // model's coordinates are counted from.
      const size = (b: number) => Math.max(10, ...mech.bodies[b].parts.map((i) => weights[i].at.distanceTo(centre[b])));
      const heavy = (b: number) => Math.sqrt(Math.max(weight[b], 1e-6));
      const scaled = (m: number[]) => group.flatMap((b) => {
        const w = new Vector3(m[6 * b], m[6 * b + 1], m[6 * b + 2]);
        const v = kin.pointVelocity(m, b, centre[b]);
        return [...w.multiplyScalar(size(b) * heavy(b)).toArray(), ...v.multiplyScalar(heavy(b)).toArray()];
      });
      const own = orthonormalize(motions.map(scaled), 1e-9);
      if (!own.length) continue;
      const pull = group.flatMap((b) => [0, 0, 0, ...down[b].clone().multiplyScalar(heavy(b)).toArray()]);
      const steepest = new Array<number>(6 * group.length).fill(0);
      for (const m of own) {
        const power = m.reduce((sum, x, k) => sum + x * pull[k], 0);
        m.forEach((x, k) => (steepest[k] += power * x));
      }
      // Back to each body's turning rate and the speed of the point at the origin.
      const twist = (from: number[], k: number) => {
        const b = group[k];
        const w = new Vector3(from[6 * k], from[6 * k + 1], from[6 * k + 2]).divideScalar(size(b) * heavy(b));
        const v = new Vector3(from[6 * k + 3], from[6 * k + 4], from[6 * k + 5]).divideScalar(heavy(b)).sub(w.clone().cross(centre[b]));
        return { b, w, v };
      };
      const speedOf = (t: { w: Vector3; v: Vector3 }, p: Vector3) => t.v.clone().add(t.w.clone().cross(p));
      let twists = group.map((_, k) => twist(steepest, k));
      // How fast a body's fastest part goes: each part's middle, and its reach as it turns.
      const speed = (t: { b: number; w: Vector3; v: Vector3 }) => Math.max(0, ...mech.bodies[t.b].parts.map((i) => speedOf(t, weights[i].at).length() + t.w.length() * weights[i].reach));
      const fastest = (ts: typeof twists) => Math.max(0, ...ts.map(speed));
      let top = fastest(twists);
      let tips = false;
      const rateOf = (ts: typeof twists) => {
        const moving = ts.filter((t) => speed(t) > 1e-3 * top);
        const total = moving.reduce((sum, t) => sum + weight[t.b], 0);
        return total > 0 ? moving.reduce((sum, t) => sum + weight[t.b] * speedOf(t, centre[t.b]).dot(down[t.b]), 0) / total / top : 0;
      };
      let rate = top > 1e-9 ? rateOf(twists) : 0;
      if (rate < RATE && group.length === 1 && own.length === 1 && weight[group[0]] > 0) {
        // A lone body on one hinge, in balance: does it stand above its axis?
        const b = group[0];
        const t = twist(own[0], 0);
        const turn = t.w.length();
        const fell = [1, -1].map((way) => (turn < 1e-9 ? 0 : height(b, centre[b].clone().applyMatrix4(moved(t.w, t.v, (way * TIP_TURN) / turn))) - height(b, centre[b])));
        // Above its axis, either way round brings it down: the two drops' mean is the part of them
        // that a centre beside the axis does not make.
        if ((fell[0] + fell[1]) / 2 >= TIP_DROP) {
          const way = fell[0] >= fell[1] ? 1 : -1;
          twists = [{ b, w: t.w.multiplyScalar(way), v: t.v.multiplyScalar(way) }];
          top = fastest(twists);
          tips = true;
        }
      }
      if (!tips && rate < RATE) {
        if (rate > 1e-3) count('slight', { why: 'slight', bodies: group, rate });
        continue;
      }
      // Scaled so that the fastest part goes 1 LDU for each unit of time; only the bodies that move.
      twists = twists.map((t) => ({ b: t.b, w: t.w.divideScalar(top), v: t.v.divideScalar(top) })).filter((t) => speed(t) > 1e-3);
      if (!tips) rate = Math.min(1, rate);
      twists.sort((x, y) => weight[y.b] - weight[x.b]);
      const bodies = twists.map((t) => t.b);
      if (bodies.every((b) => hanging.has(b))) {
        count('hangs on a string', { why: 'hangs on a string', bodies });
        continue;
      }
      const moving = partsOf(bodies);
      const total = bodies.reduce((sum, b) => sum + weight[b], 0);
      const low = (at: (t: (typeof twists)[number]) => Vector3) => twists.reduce((sum, t) => sum + weight[t.b] * height(t.b, at(t)), 0) / total;
      // The trial: up to STEPS steps, to TRAVEL of the fastest part or ANGLE of the fastest turn.
      const end = Math.min(TRAVEL, ANGLE / Math.max(1e-9, ...twists.map((t) => t.w.length())));
      let travel = 0;
      let stopped: Fall['stopped'] = null;
      for (let k = 1; k <= STEPS && !stopped; k++) {
        const s = (end * k) / STEPS;
        const now = built.slice();
        for (const t of twists) {
          const by = moved(t.w, t.v, s);
          for (const i of mech.bodies[t.b].parts) now[i] = by.clone().multiply(built[i]);
        }
        const stop = stopOf(now, moving);
        if (stop) stopped = { after: s, ...stop };
        else travel = s;
      }
      // The model as a whole is listed however little it comes down, if it comes down at all.
      if (stopped && (only !== undefined ? travel === 0 : stopped.after <= REST)) {
        count('rests', { why: 'rests', bodies, rate, stopped });
        continue;
      }
      const drop = low((t) => centre[t.b].clone().applyMatrix4(moved(t.w, t.v, travel))) - low((t) => centre[t.b]);
      // The joint it falls on.
      const inGroup = new Set(bodies);
      const edge = mech.joints.flatMap((j, k) => (inGroup.has(j.bodyA) !== inGroup.has(j.bodyB) ? [k] : []));
      const moverOf = (k: number) => (inGroup.has(mech.joints[k].bodyA) ? mech.joints[k].bodyA : mech.joints[k].bodyB);
      edge.sort((x, y) => weight[moverOf(y)] - weight[moverOf(x)]);
      let joint: Fall['joint'] = null;
      let turned = 0;
      if (edge.length) {
        const k = edge[0];
        const j = mech.joints[k];
        const mover = moverOf(k);
        const other = j.bodyA === mover ? j.bodyB : j.bodyA;
        const c = mech.connections.find((x) => x.kind !== 'rigid' && x.kind !== 'stud' && ((bodyOf[x.male] === mover && bodyOf[x.female] === other) || (bodyOf[x.male] === other && bodyOf[x.female] === mover)));
        const [part, on] = c ? (bodyOf[c.male] === mover ? [c.male, c.female] : [c.female, c.male]) : [mech.bodies[mover].parts[0], mech.bodies[other].parts[0]];
        joint = { index: k, kind: j.kind, part, on };
        const t = twists.find((x) => x.b === mover)!;
        const { at, dir } = axisNow(k);
        turned = j.kind === 'slide' ? Math.abs(speedOf(t, at).dot(dir)) * travel : (Math.abs(t.w.dot(dir)) * travel * 180) / Math.PI;
      }
      const way = twists.reduce((sum, t) => sum.addScaledVector(speedOf(t, centre[t.b]).transformDirection(standing.startPoses[t.b]), weight[t.b]), new Vector3()).normalize();
      const round = (x: number, digits = 2) => Number(x.toFixed(digits)) + 0;
      out.push({
        kind: only !== undefined ? kind : tips ? 'tips' : kind === 'falls' && stopped ? 'settles' : kind,
        bodies,
        parts: moving,
        joint,
        way: [round(way.x), round(way.y), round(way.z)],
        rate: round(rate),
        travel: round(travel),
        drop: round(drop),
        turned: round(turned, 1),
        asOne: twists.filter((t) => t.w.distanceTo(twists[0].w) < 1e-6 && t.v.distanceTo(twists[0].v) < 1e-4).length,
        stopped: stopped ? { ...stopped, after: round(stopped.after) } : null,
      });
    }
    return out;
  };

  // First what falls with every band, hose and gear train held; then, of the rest, what falls by
  // turning a gear train; then what falls only with the bands and hoses slack.
  const falls: Fall[] = [];
  const already = new Set<number>();
  for (const [motions, kind] of [[level2, 'falls'], [level1, 'geared'], [level0, 'band or hose']] as [number[][], Kind][]) {
    const before = unlisted.length;
    const found = fallsOf(motions, kind, already);
    for (const f of found) for (const b of f.bodies) already.add(b);
    // What was left off for a reason that holds at every level is not asked again, nor counted twice.
    for (const u of unlisted.slice(before)) if (u.why !== 'slight') for (const b of u.bodies) already.add(b);
    falls.push(...found);
  }
  // The model as a whole (see 6 at the top). Every group with a way down of its own, listed or
  // not, is held on the frame: what is left is what needs the frame to move.
  if (standing.contactTreads.length) {
    const whole = new Kinematics(mech, { lifted: true });
    whole.fixedBody = -1;
    const own = new Set([...already, ...unlisted.flatMap((u) => u.bodies)]);
    const motions = restrict(whole.freeMotions(), [...rows, ...ties, ...gearRows, ...[...own].flatMap((b) => weld(b, 0))]);
    falls.push(...fallsOf(motions, 'the model settles', new Set(), 0));
  }
  for (const f of falls) count(f.kind);
  return { falls, counts, holds, bodies: n, unlisted };
}
