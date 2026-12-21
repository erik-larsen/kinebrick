// What a part weighs (decision 755, stage 2; the gravity trial's measure, scripts/gravity-fall.ts):
// the volume of the box round its collision shape, at that box's middle, one density for all. A part
// with no shape weighs nothing. Good enough for the named groups that hang (a bucket, a grab, a
// stretcher), where only where the weight acts and which part is heavier matter. Not good enough for
// the frame's weight on its springs: a wheel or a hollow part weighs far less than its box, and that
// step's page must say how they weigh (the orchestrator's ruling of 2026-12-21).

import { Box3, type Matrix4, Vector3 } from 'three';
import type { MeshBVH } from 'three-mesh-bvh';
import { Collisions, connectedPairs, pairNumber, type PartMesh } from './collisions.ts';
import type { Kinematics } from './kinematics.ts';
import type { Mechanism } from './mechanism.ts';

// The most steps of settling the hanging parts are given as released (the check's, and the viewer's as
// loaded and at Reset): see Kinematics.weightSettle.
export const HANG_RELEASE = 300;

// One part's weight, where it acts (model coordinates as built), and how far it reaches from there.
export function weigh(parts: { matrix: Matrix4 }[], shapes: PartMesh[][] | null): { weight: number; at: Vector3; reach: number }[] {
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


// Pins with friction that the reading takes as turning freely: the axle pins with friction (the
// 43093's role was tried and left out, with the 32054's: see docs/plan.md, the entries on "the
// 43093's role"), their long forms, the half pin, and the two connectors with four friction pins.
// Here they hold, as on the built model; `holds` counts them, so the report can say how many.
export const UNREAD_FRICTION = ['43093', '11214', '18651', '89678', '32054', '65304', '55615', '48989'];

// The joints of those pins (see UNREAD_FRICTION): each a revolute joint, not stiff, between a pin's
// body and what it turns in. `names`: the parts' names as placed.
export function unreadFrictionJoints(mech: Mechanism, names: string[]): number[] {
  const unread = new Set(UNREAD_FRICTION);
  const plain = (name: string) => name.replace(/^.* - /, '').replace(/\.dat$/, '');
  const out = new Set<number>();
  for (const c of mech.connections) {
    const [a, b] = [mech.bodyOf[c.male], mech.bodyOf[c.female]];
    if (a === b || c.kind !== 'revolute' || c.stiff || !unread.has(plain(names[c.male]))) continue;
    const j = mech.joints.findIndex((x) => x.kind === 'revolute' && !x.stiff && ((x.bodyA === a && x.bodyB === b) || (x.bodyA === b && x.bodyB === a)));
    if (j >= 0) out.add(j);
  }
  return [...out];
}

// Whether two parts' collision shapes overlap, b placed relative to a as `bToA` says: the collision
// test's own question (Collisions.overlap), asked here of pairs it does not watch.
export function overlaps(a: PartMesh[], b: PartMesh[], bToA: Matrix4): boolean {
  for (const ma of a) {
    const aMeshInverse = ma.matrix.clone().invert();
    for (const mb of b) {
      const toA = aMeshInverse.clone().multiply(bToA).multiply(mb.matrix);
      if ((ma.geometry.boundsTree as MeshBVH).intersectsGeometry(mb.geometry, toA)) return true;
    }
  }
  return false;
}


// Gives a solver the parts that hang by their weight (Kinematics.weights) and what friction holds them:
// `hanging`, the parts by number; `parts`, each as placed when the solver was made; `shapes`, their
// collision shapes. None hanging, and nothing weighs.
export function hangOn(kin: Kinematics, parts: { name: string; matrix: Matrix4 }[], shapes: PartMesh[][] | null, hanging: number[]) {
  const mech = kin.mech;
  const weights = hanging.length ? weigh(parts, shapes) : [];
  kin.weights = new Map(hanging.filter((p) => mech.bodyOf[p] >= 0).map((p) => [p, { weight: weights[p].weight, at: weights[p].at }]));
  kin.weightFriction = hanging.length ? unreadFrictionJoints(mech, parts.map((p) => p.name)) : [];
}

// What stops a weight step (decision 755, stage 2), as the gravity trial asks it (gravityFalls): the
// collision test as the check makes it, and the pairs of parts that touch as built, which that test
// leaves out and a weight asks too (a part built resting on another would fall through it at the first
// step). `built`: each part placed as built; `near`: the pairs that touch as built, from the model's
// kept collision file, if it has one (else they are found); `loose`: parts that stop nothing. The
// test given the parts placed now and the hanging parts: the first pair that meets, or null.
// `only`: the hanging bodies, where nothing else moves while the test is used (the viewer settling at
// once, as loaded and at Reset): the rest is then taken as one body, so that only pairs with a hanging
// part are looked at, which is quick with no kept file too.
export function weightStop(mech: Mechanism, parts: { matrix: Matrix4 }[], meshes: PartMesh[][], built: Matrix4[], near: [number, number][] | null, loose: Set<number>, only?: Set<number>): (now: Matrix4[], group: number[]) => [number, number] | null {
  const connected = connectedPairs(mech);
  const rest = only ? mech.bodies.findIndex((_, b) => !only.has(b)) : -1;
  const bodyOf = only ? mech.bodyOf.map((b) => (only.has(b) ? b : rest)) : mech.bodyOf;
  const collisions = new Collisions(meshes, bodyOf, connected, built, true);
  for (const key of collisions.faceToFace(mech, parts.map((p) => p.matrix)).keys()) connected.add(key);
  const tested = collisions.candidates(bodyOf, connected, built);
  const kept = near ? new Set(near.map(([a, b]) => pairNumber(a, b, parts.length))) : null;
  const touch = new Set(tested.filter(([a, b]) => (kept ? kept.has(pairNumber(a, b, parts.length)) : collisions.nearNow(a, b, built))).map(([a, b]) => pairNumber(a, b, parts.length)));
  collisions.watch(bodyOf, connected, built);
  collisions.setNear(tested, touch, built);
  collisions.ignored = loose;
  const touching = restingPairs(tested.filter(([a, b]) => touch.has(pairNumber(a, b, parts.length)) && !loose.has(a) && !loose.has(b)), meshes, built);
  return (now, group) => collisions.check(now) ?? restingStop(touching, meshes, now, group);
}

// Of the pairs of parts that touch as built, those whose shapes do not overlap there: for each part of
// one, the parts it touches. The collision test leaves such pairs out; a weight must not take one part
// through the other.
export function restingPairs(touch: [number, number][], meshes: PartMesh[][], built: Matrix4[]): Map<number, number[]> {
  const out = new Map<number, number[]>();
  for (const [a, b] of touch) {
    if (overlaps(meshes[a], meshes[b], built[a].clone().invert().multiply(built[b]))) continue;
    out.set(a, [...(out.get(a) ?? []), b]);
    out.set(b, [...(out.get(b) ?? []), a]);
  }
  return out;
}

// The first of those pairs, with a part of `group` in it, that overlaps with the parts placed `now`.
export function restingStop(pairs: Map<number, number[]>, meshes: PartMesh[][], now: Matrix4[], group: number[]): [number, number] | null {
  for (const a of group) for (const b of pairs.get(a) ?? []) if (overlaps(meshes[a], meshes[b], now[a].clone().invert().multiply(now[b]))) return [a, b];
  return null;
}
