// Stops parts passing through each other. After each small step of a drag, checks whether
// any two parts have started to overlap; if so, the step is undone and the drag stops there.
//
// Which pairs of parts are checked: parts on different bodies (parts on one body never move
// against each other) that aren't directly connected (an axle in a hole, a tyre on its rim
// and meshing gear teeth all touch legitimately; the caller counts any two gears as connected)
// and don't already touch, or nearly touch, when the model loads (a rim pressed against a
// brick; a bush built flush against a brick, which on the real model just rubs past it as the
// wheel steers).
//
// The shapes are the parts' own LDraw meshes, tested with three-mesh-bvh, a library that
// sorts each mesh's triangles into a tree of boxes so two meshes can be tested quickly. Pairs
// are grouped by the two bodies they're on: parts on two bodies that haven't moved against each
// other since last found clear can't have started to overlap, so the whole group is skipped.
// Cheap box checks (around each body's parts, then each part) skip pairs that aren't near
// each other. Each shape is shrunk a
// little towards its middle (by INSET at each face of its box), so parts that only touch,
// face to face, don't count.

import { Box3, BufferAttribute, BufferGeometry, Matrix4, Mesh, Object3D, Quaternion, Vector3 } from 'three';
import type { Grazes } from './kinematics.ts';
import type { Joint, Mechanism } from './mechanism.ts';
import type { PartShapes } from './inference/ropes.ts';

// How far each part's shape is pulled in at each face of its box for collision checks, in
// LDU. Faces that merely touch (a beam sliding across the flush head of a pin) then don't
// count as overlapping; anything that really passes through still does.
export const INSET = 0.25;
// On a train layout, by more: its scenery is placed by hand, to a LDU or two, and a train's
// cars swing out a little on a curve, so a car that grazes a platform or a pillar by that much
// goes by, as on the real layout (6990's monorail car, its long base cutting in on the end
// curve, grazes the gate's foot by under 2 LDU).
export const LAYOUT_INSET = 2;
// Parts this close when the model loads, in LDU (after INSET), aren't checked against each
// other: real models are built tight, and parts that rub on the real thing don't stop it.
export const NEAR = 1;
// On a train layout, wider: a train's own cars and bogies are built a few LDU apart, and swing
// against each other on a curve where the real parts have room that the drawn shapes and the
// pivots as read don't give. The widest it needs is a monorail car's base (2687) and the wheel
// chassis (2686) that swivels under it: 5.68 LDU apart as built on the 6399, 5.82 on the 6990;
// the 7722's buffer and the next car's base, and the 6991's motor clip and motor box, need less.
// What it costs: scenery and a train within 6.5 LDU of each other as built aren't watched either
// (a platform's plate and a car's tile on the 6990), which a stricter rule would watch.
export const LAYOUT_NEAR = 6.5;
// How deep (LDU) a part may go into another that a turn only brushes past: with the shapes drawn in by
// INSET, a corner that passes 0.1 deep is one that real parts, with their play, pass (see Kinematics.brushesPast).
export const GRAZE_DEEP = 0.1;
// Two parts no more than this far into each other (LDU) lie flush: they are not in contact. Whether two faces in one
// plane cross is told by the last digits of where they stand: the 8859 Tractor's p116 and p149 lie within 0.00001 LDU
// of each other over 0.14 radian of its hitch lever's turn, which ended at -0.60 on one machine and at -0.69 on another.
const FLUSH = 0.001;
// How deep (LDU) a part that touches one of two like parts may go into either as they turn round under it
// (see Collisions.goesRound). It stands in a wide gap of the 187 set files: of the 23 pairs
// that touch at every angle and overlap at some, the two of the 42112 Concrete Mixer Truck's drum go 0.12 deep at
// most, and the other 21, solid parts through each other, 8 and more (looked at every 4 degrees).
export const ROUND_DEEP = 0.4;
// How finely that turn is looked at, in radians: 4 degrees.
const ROUND_STEP = Math.PI / 45;

// A copy of a mesh's geometry for collision checks: its positions and its index.
export function collisionGeometry(source: BufferGeometry): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(source.getAttribute('position').array), 3));
  if (source.index) geometry.setIndex(source.index.clone());
  return geometry;
}

// A part's meshes for collision checks, each a copy of its geometry (collisionGeometry) with its
// place in the part: the product of the local matrices from the part down to the mesh, from the
// identity, in the order three's own updateMatrixWorld takes them. The viewer (main.ts) and the
// check (scripts/part-shapes.ts) both make a part's list with this, so their shapes are the same to
// the last bit (decision 672): the check reads each part placed at the identity, where its world
// matrices are this product exactly; the viewer reads a part where it stands, where the part's
// inverse placement times a mesh's world matrix gives it only to rounding. Depth first, a mesh
// before what it holds, as Object3D.traverse.
export function partMeshes(part: Object3D): PartMesh[] {
  const list: PartMesh[] = [];
  const walk = (node: Object3D, at: Matrix4) => {
    for (const child of node.children) {
      const here = at.clone().multiply(child.matrix);
      if ((child as Mesh).isMesh) list.push({ geometry: collisionGeometry((child as Mesh).geometry), matrix: here });
      walk(child, here);
    }
  };
  walk(part, new Matrix4());
  return list;
}

// The pairs of parts that may touch, as "a,b" (the lower first), so aren't checked: those directly
// connected, or on the same pin or axle (two beams on one pin lie face to face), and gears.
export function connectedPairs(mech: Mechanism): Set<string> {
  const connected = new Set<string>();
  const pairKey = (a: number, b: number) => (a < b ? `${a},${b}` : `${b},${a}`);
  for (const c of mech.connections) connected.add(pairKey(c.male, c.female));
  // But on an axle asked to slide (see slidesAsked), what the axle carries and the holes it
  // slides in are watched: there a slide stops (the 42078's lock bar, lifted until its
  // connector meets the door's pin it slides in). Each connection is paired only with those on
  // the same pin or axle, found by its male part, in the connections' own order: the pairs come
  // out as every connection paired with every other would give them, in the same order, without
  // the 135 million pairs of the 42100's 11,611 connections (decision 670).
  const pairable = (c: Mechanism['connections'][number]) => !c.asked && c.kind !== 'stud';
  const onMale = new Map<number, Mechanism['connections']>();
  for (const c of mech.connections) {
    if (!pairable(c)) continue;
    const list = onMale.get(c.male);
    if (list) list.push(c);
    else onMale.set(c.male, [c]);
  }
  for (const a of mech.connections) {
    if (!pairable(a)) continue;
    for (const b of onMale.get(a.male)!) if (a.female !== b.female) connected.add(pairKey(a.female, b.female));
  }
  for (const m of mech.meshes) connected.add(pairKey(mech.gears[m.gearA].part, mech.gears[m.gearB].part));
  // Nor an arm's end and the two walls it is caught between, which it touches as it pushes them.
  for (const { parts, walls } of mech.caught ?? []) for (const part of parts) for (const wall of walls) connected.add(pairKey(part, wall));
  // Nor are any two gears: Kinebrick doesn't know where each gear's teeth are round it, so two
  // gears coming into mesh would seem to run into each other tip to tip, short of it (the 952
  // Tractor's harrow, lowered onto its power take-off, stopped 3 LDU short).
  for (const a of mech.gears) for (const b of mech.gears) if (a.part !== b.part) connected.add(pairKey(a.part, b.part));
  // Nor a train's wheels and the track's rails: the wheels run on them, and reach each piece
  // of track in turn. Nor what turns with a wheel's tyre (its rim, its hub): a road-rail
  // vehicle's road wheels run on the rail heads. Nor the wheels and what's studded or fixed to
  // the rails: a 12 V track's sleepers (4166), which a flange passes just over.
  const rails = mech.roles.flatMap((r, i) => (r === 'rail' ? [i] : []));
  const railSet = new Set(rails);
  const under = mech.connections.flatMap((c) => (['stud', 'rigid'].includes(c.kind) && railSet.has(c.male) !== railSet.has(c.female) ? [railSet.has(c.male) ? c.female : c.male] : []));
  const wheelBodies = new Set(mech.treads.map((t) => t.body).filter((b) => b !== 0));
  const onWheels = mech.bodyOf.flatMap((b, i) => (wheelBodies.has(b) ? [i] : []));
  for (const w of new Set([...mech.treads.map((t) => t.part), ...onWheels])) for (const r of [...rails, ...under]) connected.add(pairKey(w, r));
  // Nor a road-rail vehicle's road wheels (a tyre's, not a train wheel's) and what stands with
  // the track: they'd roll over a level crossing's road, where Kinebrick keeps the vehicle on its
  // rail wheels (10128's car, its road tyres 14 LDU below the crossing's top).
  const roadWheels = new Set(mech.treads.filter((t) => t.body !== 0 && mech.roles[t.part] !== 'train wheel').map((t) => t.body));
  const withTrack = mech.bodyOf.flatMap((b, i) => (b === 0 ? [i] : []));
  if (rails.length) for (const w of mech.bodyOf.flatMap((b, i) => (roadWheels.has(b) ? [i] : []))) for (const g of withTrack) connected.add(pairKey(w, g));
  // Nor two train wheels: a 4.5 V wheel block's wheels, each on its own pin, stand close to the
  // next block's, and their spokes, turning, aren't round.
  const wheels = mech.roles.flatMap((r, i) => (r === 'train wheel' ? [i] : []));
  for (const a of wheels) for (const b of wheels) if (a < b) connected.add(pairKey(a, b));
  // Nor a monorail's wheel chassis, motor and the motor's clips and the rails, or the plates
  // studded to the rails' sides that join one piece to the next: they wrap round the rail beam,
  // close to its sides (on a curve or a ramp, a straight chassis meets them); nor the motor's
  // drive gear, which runs in the rack between them; nor the motor's switch, which a stop/go
  // switch's lever on the track flips to stop the train (Kinebrick doesn't: the lever is set
  // to go); nor a car's base (2687), just over the beam: on a ramp's bends, the straight car
  // meets it; nor the connector (2697) that joins two cars' chassis round the beam.
  const drives = mech.roles.flatMap((r, i) => (['monorail chassis', 'monorail motor', 'monorail clip', 'monorail drive gear', 'monorail motor switch', 'monorail base', 'monorail coupling'].includes(r) ? [i] : []));
  const joining = mech.connections.flatMap((c) => (c.kind === 'stud' && railSet.has(c.male) && !railSet.has(c.female) ? [c.female] : []));
  for (const d of drives) for (const r of [...rails, ...joining]) connected.add(pairKey(d, r));
  // Nor a wheel that runs round on a ring built of pieces, and the ring's pieces: it reaches each of
  // them in turn (see onRings).
  for (const [part, piece] of onRings(mech)) connected.add(pairKey(part, piece));
  // Nor the parts of train couplings with each other: two cars' magnets, casings and holders
  // meet face to face, and with one holder of each coupling fixed (see magnetCouplings) they
  // run into each other a little as the cars take a curve, where the real ones swivel clear.
  const couplings = mech.roles.flatMap((r, i) => (r === 'coupling' || r === 'magnet' ? [i] : []));
  for (const a of couplings) for (const b of couplings) if (a !== b) connected.add(pairKey(a, b));
  return connected;
}

// The lists of meshes shrunk already (see shrink): a list several parts share (every copy of one
// part, see part-shapes.ts), or one a second Collisions is given, is shrunk once only.
// (Each with the inset it was shrunk by.)
const shrunk = new WeakMap<PartMesh[], number>();
// The box round each such list as it was read, before it was shrunk (see boxAsRead).
const asRead = new WeakMap<PartMesh[], Box3>();

// The box round a part's meshes as they were read, in its own coordinates, the same whether or not a
// collision test has shrunk them since (see shrink, which moves them where they lie): what a part
// weighs is measured from it (see weigh in weigh.ts). Measured from the shapes as they lay, the 8273
// Off-Road Truck's fork weighed 9 % less once any collision test had been made, and the check's
// function 7 came back 0.22 LDU out after the set's other functions, and 0.06 alone.
export function boxAsRead(list: PartMesh[]): Box3 {
  let box = asRead.get(list);
  if (box) return box;
  box = new Box3();
  for (const m of list) {
    m.geometry.computeBoundingBox();
    box.union(m.geometry.boundingBox!.clone().applyMatrix4(m.matrix));
  }
  asRead.set(list, box);
  return box;
}

// On a train layout, the pairs of parts compared as the layout's (LAYOUT_INSET and LAYOUT_NEAR)
// rather than as a model's (INSET and NEAR): a pair on two cars, or of a car and what stands with
// the track (the scenery, the track itself); and a pair with either part on a car's running gear,
// which swings on a curve where the drawn shapes and the pivots as read give it less room than
// the real parts have (a monorail car's base and the wheel chassis under it, 5.7 LDU apart as
// built). A pair inside one car, neither part on its running gear (a crane on a wagon and its
// deck, a coach's door and its frame), and a pair of two parts of the scenery (a level crossing's
// barrier and its post), is compared as a model's, as a Technic set's mechanism is.
//
// A car: bodies joined by joints other than a ball (a coupling's magnets, a monorail's clips, the
// joints between cars, are balls). What stands with the track is body 0 and what turns on it.
// Running gear: the bodies of a train's wheels (by their treads; see findTreads) and the bodies
// one joint from them (the bogie its wheelset turns in, the 4.5V wheel block's brick and car,
// a 9V motor's covers), and parts with a coupling's or a monorail's running gear's role.
// So a 4.5V or 12V car, whose wheels turn on pins in its own brick, is running gear whole: a
// mechanism on such a car (a tipper, a crane) is compared as the layout's, not as a model's.
// Functions on the trains (gap 8 of decision 453) must look at that.
// A minifig's part (role "figure") counts with them (decision 465): a figure riding on a car is
// no mechanism, and one sat on a car's turning part (the 4543's driver) moves with it as built.
const RUNNING_ROLES = new Set(['coupling', 'magnet', 'monorail chassis', 'monorail motor', 'monorail clip', 'monorail drive gear', 'monorail motor switch', 'monorail base', 'monorail coupling', 'train motor', 'figure']);
export function layoutPairs(mech: Mechanism): (a: number, b: number) => boolean {
  const lead = mech.bodies.map((_, i) => i);
  const find = (i: number): number => (lead[i] === i ? i : (lead[i] = find(lead[i])));
  for (const j of mech.joints) if (j.kind !== 'ball') lead[find(j.bodyA)] = find(j.bodyB);
  const wheels = new Set(mech.treads.filter((t) => t.body !== 0 && ['train wheel', 'train motor'].includes(mech.roles[t.part])).map((t) => t.body));
  const running = new Set(wheels);
  for (const j of mech.joints) {
    if (wheels.has(j.bodyA) && j.bodyB !== 0) running.add(j.bodyB);
    if (wheels.has(j.bodyB) && j.bodyA !== 0) running.add(j.bodyA);
  }
  const onGear = (p: number) => running.has(mech.bodyOf[p]) || RUNNING_ROLES.has(mech.roles[p]);
  return (a, b) => find(mech.bodyOf[a]) !== find(mech.bodyOf[b]) || onGear(a) || onGear(b);
}

// Pulls a part's meshes in towards the middle of their box, by `inset` at each face. It depends on
// the part's own meshes alone, not on where the part is, so copies of a part may share one list.
function shrink(list: PartMesh[], inset: number) {
  if (shrunk.has(list)) return;
  const box = boxAsRead(list);
  shrunk.set(list, inset);
  const middle = box.getCenter(new Vector3());
  const size = box.getSize(new Vector3());
  const scale = new Vector3(1, 1, 1);
  for (let k = 0; k < 3; k++) {
    if (size.getComponent(k) > 4 * inset) scale.setComponent(k, 1 - (2 * inset) / size.getComponent(k));
  }
  for (const m of list) {
    const toMesh = m.matrix.clone().invert();
    const position = m.geometry.getAttribute('position');
    const v = new Vector3();
    for (let i = 0; i < position.count; i++) {
      v.fromBufferAttribute(position, i).applyMatrix4(m.matrix).sub(middle).multiply(scale).add(middle).applyMatrix4(toMesh);
      position.setXYZ(i, v.x, v.y, v.z);
    }
  }
}
import { ExtendedTriangle, MeshBVH } from 'three-mesh-bvh';

// Two triangles that lie in one plane do not cross (decision 246 of 2026-11-20). three-mesh-bvh's
// triangle test (ExtendedTriangle.intersectsTriangle, which MeshBVH.intersectsGeometry and the
// distance routines use) takes two triangles as lying in one plane only where each corner is off
// the other's plane by less than 1e-15, whatever the size of the coordinates. Two faces in one
// plane of a model a few hundred LDU across are off it by the rounding of those coordinates, a
// few 1e-15; the test then works out where two planes cross from two parallel normals, and may
// answer that the faces meet: the 42075 First Responder's crankshaft against its engine, faces in
// one plane 11 LDU apart in it, a hit or not by rounding (decision 245). So where the library
// says two triangles meet, and they lie in one plane within the rounding their own coordinates
// carry (see inOnePlane), they don't: apart in the plane, they don't meet; lying on each other,
// they touch, and nothing passes through anything there (a crossing of the parts shows in their
// other faces). Set once here, so the check, the viewer and the collision worker all have it.
export const libraryIntersects = ExtendedTriangle.prototype.intersectsTriangle;
// The two triangles last found to cross, as the library handed them over (see Collisions.overlap).
let lastCrossed: [ExtendedTriangle, ExtendedTriangle] | null = null;
ExtendedTriangle.prototype.intersectsTriangle = function (this: ExtendedTriangle, other: ExtendedTriangle, target?: unknown, suppressLog?: boolean) {
  const hit = (libraryIntersects as (this: ExtendedTriangle, o: ExtendedTriangle, t?: unknown, s?: boolean) => boolean).call(this, other, target, suppressLog);
  if (!hit || inOnePlane(this, other)) return false;
  lastCrossed = [this, other];
  return true;
} as typeof ExtendedTriangle.prototype.intersectsTriangle;

// How many rounded operations the distance of a corner from a triangle's plane takes, at most: the
// two edges (3 subtractions each) and their cross product (2 products and a subtraction a
// component), the corner's offset from the triangle (a subtraction), and the dot product (3
// products and 2 additions). Each rounds by at most half an ulp of a number no bigger than the
// coordinates' size squared or so; counted generously, the distance is good to PLANE_OPS ulps of
// the coordinates' size.
const PLANE_OPS = 16;

// Whether two triangles lie in one plane: every corner of each is off the other's plane by no
// more than the rounding its coordinates carry, PLANE_OPS ulps of their size (the largest of their
// coordinates). A triangle with no area has no plane: not in one.
export function inOnePlane(t1: { a: Vector3; b: Vector3; c: Vector3 }, t2: { a: Vector3; b: Vector3; c: Vector3 }): boolean {
  const corners = [t1.a, t1.b, t1.c, t2.a, t2.b, t2.c];
  const size = Math.max(...corners.map((p) => Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z))));
  const tolerance = PLANE_OPS * Number.EPSILON * Math.max(size, Number.MIN_VALUE);
  const off = (t: { a: Vector3; b: Vector3; c: Vector3 }, points: Vector3[]) => {
    const normal = new Vector3().subVectors(t.b, t.a).cross(new Vector3().subVectors(t.c, t.a));
    const length = normal.length();
    if (!(length > 0)) return null;
    normal.multiplyScalar(1 / length);
    return Math.max(...points.map((p) => Math.abs(normal.dot(new Vector3().subVectors(p, t.a)))));
  };
  const one = off(t1, [t2.a, t2.b, t2.c]);
  const two = off(t2, [t1.a, t1.b, t1.c]);
  return one !== null && two !== null && one <= tolerance && two <= tolerance;
}

// One mesh of a part, in the part's own coordinates.
export interface PartMesh {
  geometry: BufferGeometry; // from collisionGeometry; the BVH reorders the index
  matrix: Matrix4; // mesh -> part
}

interface Shape {
  meshes: { geometry: BufferGeometry; bvh: MeshBVH; matrix: Matrix4 }[];
  box: Box3; // in the part's own coordinates
}

// The watched pairs of parts on two bodies: every part in `onA` with every part in `onB` that comes
// after it, but those near at the start or connected (see Collisions.skip). They aren't listed one
// by one: on the 42100, with 7,283 parts, 22 million pairs are watched, and as a list they took
// 1.6 GB, made afresh each time the mechanism was (decision 235 of 2026-11-19).
interface Group {
  onA: number[]; // the parts in those pairs on each body, each in order
  onB: number[];
  count: number; // how many pairs
  // A part on each body, and how the second sat relative to the first when the group was last
  // found clear. If that hasn't changed, no pair in the group can have started to overlap.
  a: number;
  b: number;
  lastClear: Matrix4 | null;
}

// The groups of watched pairs, from the parts' bodies and the pairs not watched (`skip`, numbered
// as pairNumber numbers them), without going through every pair of parts (decision 379's step 4:
// on the 42100, 26.5 million pairs and 1.1 s a call, at each gear shift and each pin freed). The
// same groups, in the same order, as that loop made: for each two bodies X and Y, the pairs of a
// part a on X and a part b on Y with a < b; the group's first pair is the least of them (by a,
// then b), and the groups come in the order of their first pairs.
export function groupsOf(bodyOf: number[], skip: Set<number>, n: number): Group[] {
  const partsOf = new Map<number, number[]>();
  for (let i = 0; i < n; i++) {
    const list = partsOf.get(bodyOf[i]);
    if (list) list.push(i);
    else partsOf.set(bodyOf[i], [i]);
  }
  // The pairs not watched, by the two bodies (as "X Y", the lower part's body first).
  const skipped = new Map<string, [number, number][]>();
  for (const key of skip) {
    const a = Math.floor(key / n);
    const b = key % n;
    if (bodyOf[a] === bodyOf[b]) continue;
    const k = `${bodyOf[a]} ${bodyOf[b]}`;
    const list = skipped.get(k);
    if (list) list.push([a, b]);
    else skipped.set(k, [[a, b]]);
  }
  const made: (Group & { first: number })[] = [];
  const bodies = [...partsOf.keys()];
  for (const x of bodies) {
    const onX = partsOf.get(x)!;
    for (const y of bodies) {
      if (x === y) continue;
      const onY = partsOf.get(y)!;
      if (onX[0] > onY[onY.length - 1]) continue; // no part on x comes before any on y
      const left = skipped.get(`${x} ${y}`) ?? [];
      const leftOfA = new Map<number, number>();
      const leftOfB = new Map<number, number>();
      const leftPairs = new Set<number>();
      for (const [a, b] of left) {
        leftOfA.set(a, (leftOfA.get(a) ?? 0) + 1);
        leftOfB.set(b, (leftOfB.get(b) ?? 0) + 1);
        leftPairs.add(a * n + b);
      }
      // For each a on x, how many parts on y come after it; for each b on y, how many on x before.
      const onA: number[] = [];
      let count = 0;
      let k = 0;
      for (const a of onX) {
        while (k < onY.length && onY[k] <= a) k++;
        const after = onY.length - k;
        count += after;
        if (after - (leftOfA.get(a) ?? 0) > 0) onA.push(a);
      }
      count -= left.length;
      if (count <= 0) continue;
      const onB: number[] = [];
      k = 0;
      for (const b of onY) {
        while (k < onX.length && onX[k] < b) k++;
        if (k - (leftOfB.get(b) ?? 0) > 0) onB.push(b);
      }
      // The first pair: the least a with a pair left, and its least b.
      const a = onA[0];
      let b = -1;
      for (const c of onY) if (c > a && !leftPairs.has(a * n + c)) { b = c; break; }
      made.push({ onA, onB, count, a, b, lastClear: null, first: a * n + b });
    }
  }
  made.sort((g, h) => g.first - h.first);
  return made.map(({ first, ...g }) => g);
}

// A body as the search of Collisions.check sees it, in the body's own frame: the box round all its parts, and a
// tree of their boxes. One for each body, whatever others it is watched against: a tree for each group, of the
// parts watched in it, was the same tree over and over (on the 42100 78,107 trees of 2.7 million boxes, 1.3 s to
// build, for 388 bodies of 7,289 parts).
interface Side {
  parts: number[];
  box: Box3;
  tree: BoxTree | null; // built when first searched, or ahead (see Collisions.prepare)
}

// A tree of boxes, each a part's (by its number), for finding the boxes that meet a given box.
class BoxTree {
  private min: Float64Array;
  private max: Float64Array;
  private left: Int32Array; // a node's children, or -1 for a leaf
  private right: Int32Array;
  private start: Int32Array; // a leaf's items, in `items`
  private end: Int32Array;
  private items: Int32Array;
  private nodes = 0;
  constructor(private ids: number[], private boxes: Box3[]) {
    const count = Math.max(1, 2 * ids.length);
    this.min = new Float64Array(3 * count);
    this.max = new Float64Array(3 * count);
    this.left = new Int32Array(count);
    this.right = new Int32Array(count);
    this.start = new Int32Array(count);
    this.end = new Int32Array(count);
    this.items = Int32Array.from(ids.map((_, i) => i));
    if (ids.length) this.build(0, ids.length);
  }
  private build(from: number, to: number): number {
    const node = this.nodes++;
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    for (let i = from; i < to; i++) {
      const box = this.boxes[this.items[i]];
      for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k], box.min.getComponent(k));
        hi[k] = Math.max(hi[k], box.max.getComponent(k));
      }
    }
    for (let k = 0; k < 3; k++) {
      this.min[3 * node + k] = lo[k];
      this.max[3 * node + k] = hi[k];
    }
    if (to - from <= 4) {
      this.left[node] = this.right[node] = -1;
      this.start[node] = from;
      this.end[node] = to;
      return node;
    }
    // Split at the middle item along the longest side, by the boxes' centres.
    const axis = [0, 1, 2].reduce((best, k) => (hi[k] - lo[k] > hi[best] - lo[best] ? k : best), 0);
    const centre = (i: number) => this.boxes[i].min.getComponent(axis) + this.boxes[i].max.getComponent(axis);
    const part = Array.from(this.items.subarray(from, to)).sort((i, j) => centre(i) - centre(j));
    this.items.set(part, from);
    const mid = (from + to) >> 1;
    this.left[node] = this.build(from, mid);
    this.right[node] = this.build(mid, to);
    return node;
  }
  // The parts whose boxes meet `box`, added to `out`.
  query(box: Box3, out: number[]) {
    if (!this.ids.length) return;
    const stack = [0];
    while (stack.length) {
      const node = stack.pop()!;
      if (box.max.x < this.min[3 * node] || box.min.x > this.max[3 * node] || box.max.y < this.min[3 * node + 1] || box.min.y > this.max[3 * node + 1] || box.max.z < this.min[3 * node + 2] || box.min.z > this.max[3 * node + 2]) continue;
      if (this.left[node] < 0) {
        for (let i = this.start[node]; i < this.end[node]; i++) if (box.intersectsBox(this.boxes[this.items[i]])) out.push(this.ids[this.items[i]]);
      } else stack.push(this.left[node], this.right[node]);
    }
  }
}

// How much a part's box in its body's frame is grown, in LDU, for the search of check: the frame is
// worked out from the parts' placements, and two parts of one body placed apart may sit relative to
// each other a rounding off from where they sat (a few 1e-12 LDU on a model hundreds of LDU across).
// The search only narrows what is tested, so a box a little too large changes no answer.
const FRAME_SLACK = 1e-3;

// How many placements of a pair its nearness is remembered for (see Collisions.known).
const NEAR_KEPT = 4;

// A pair of parts as one number, the lower first (see Collisions).
export const pairNumber = (a: number, b: number, count: number) => (a < b ? a * count + b : b * count + a);

// Whether a mesh's tree of boxes is one box with all its triangles in it.
const oneBox = (bvh: MeshBVH) => {
  let one = false;
  bvh.traverse((_depth: number, isLeaf: boolean) => {
    one = isLeaf;
    return true; // no further than the first
  });
  return one;
};

// A mesh's search tree as plain numbers, for apartAtLeast: each node's box (6 numbers: its least x, y, z,
// its greatest), a node's first child coming right after it, and the place of its second, or -1 for a
// node with none. Read once a tree, through the library's own walk of it.
interface PlainTree { boxes: Float64Array; second: Int32Array }
const plainTrees = new WeakMap<MeshBVH, PlainTree>();
export function plainTree(bvh: MeshBVH): PlainTree {
  const known = plainTrees.get(bvh);
  if (known) return known;
  // (The library gives a mesh drawn in several groups a tree for each, and walks the first: no part's
  // meshes here are, and of one that was nothing would be known. See apartAtLeast.)
  if (bvh.geometry.groups.length > 1) {
    const open = { boxes: Float64Array.from([-1e9, -1e9, -1e9, 1e9, 1e9, 1e9]), second: Int32Array.of(-1) };
    plainTrees.set(bvh, open);
    return open;
  }
  const boxes: number[] = [];
  const second: number[] = [];
  // The nodes above the one the walk is at, each with how deep it lies.
  const above: { node: number; depth: number }[] = [];
  bvh.traverse((depth: number, isLeaf: boolean, box: Float32Array) => {
    const node = second.length;
    while (above.length && above[above.length - 1].depth >= depth) above.pop();
    const parent = above[above.length - 1];
    if (parent && node !== parent.node + 1) second[parent.node] = node;
    second.push(-1);
    for (let k = 0; k < 6; k++) boxes.push(box[k]);
    if (!isLeaf) above.push({ node, depth });
  });
  const tree = { boxes: Float64Array.from(boxes), second: Int32Array.from(second) };
  plainTrees.set(bvh, tree);
  return tree;
}

// How far apart two meshes are at least, b placed in a's coordinates by `bToA` (a matrix's 16 numbers):
// the least gap between a box that holds triangles of one and a box that holds triangles of the other,
// b's boxes taken into a's coordinates (each as the box round it there). `most` where all are further
// apart than that; 0 where two such boxes come within CLOSE of each other, whatever the meshes in them do.
//
// This is not how far apart they are: three-mesh-bvh's search for the nearest points gives that
// (closestPointToGeometry), at 4.5 to 6 ms a pair on the 8448 and the 42100, where its test of whether the
// two meet takes 0.01 to 0.03; this takes 0.005 to 0.035. Nor does it ask that search anything, so its
// fault with a mesh of one box (see shapesNear) doesn't come into it.
const CLOSE = 0.25;
let bInA = new Float64Array(0);
let bInAFor = new Int32Array(0);
let asked = 0;
const waiting = new Int32Array(2048);
export function apartAtLeast(a: PlainTree, b: PlainTree, bToA: ArrayLike<number>, most: number): number {
  if (bInAFor.length < b.second.length) {
    bInAFor = new Int32Array(2 * b.second.length);
    bInA = new Float64Array(12 * b.second.length);
    asked = 0;
  }
  asked++;
  const e = bToA;
  const gapSq = (i: number, j: number) => {
    const p = 6 * i;
    const q = 6 * j;
    if (bInAFor[j] !== asked) {
      bInAFor[j] = asked;
      const x = (b.boxes[q] + b.boxes[q + 3]) / 2, y = (b.boxes[q + 1] + b.boxes[q + 4]) / 2, z = (b.boxes[q + 2] + b.boxes[q + 5]) / 2;
      const hx = b.boxes[q + 3] - x, hy = b.boxes[q + 4] - y, hz = b.boxes[q + 5] - z;
      for (let k = 0; k < 3; k++) {
        const middle = e[k] * x + e[4 + k] * y + e[8 + k] * z + e[12 + k];
        const half = Math.abs(e[k]) * hx + Math.abs(e[4 + k]) * hy + Math.abs(e[8 + k]) * hz;
        bInA[q + k] = middle - half;
        bInA[q + 3 + k] = middle + half;
      }
    }
    let sum = 0;
    for (let k = 0; k < 3; k++) {
      const gap = Math.max(a.boxes[p + k] - bInA[q + 3 + k], bInA[q + k] - a.boxes[p + 3 + k]);
      if (gap > 0) sum += gap * gap;
    }
    return sum;
  };
  const size = (boxes: Float64Array, q: number) => Math.max(boxes[q + 3] - boxes[q], boxes[q + 4] - boxes[q + 1], boxes[q + 5] - boxes[q + 2]);
  let least = most * most;
  let top = 0;
  waiting[top++] = 0;
  waiting[top++] = 0;
  while (top) {
    const j = waiting[--top];
    const i = waiting[--top];
    const gap = gapSq(i, j);
    if (gap >= least) continue;
    const [endA, endB] = [a.second[i] < 0, b.second[j] < 0];
    if (endA && endB) {
      least = gap;
      if (least <= CLOSE * CLOSE) return 0;
      continue;
    }
    if (top + 4 > waiting.length) return 0; // a tree deeper than any part's: nothing known
    // The larger of the two boxes opened, and the nearer half looked at first.
    const openA = endB || (!endA && size(a.boxes, 6 * i) >= size(b.boxes, 6 * j));
    const [i1, j1, i2, j2] = openA ? [i + 1, j, a.second[i], j] : [i, j + 1, i, b.second[j]];
    const firstNearer = gapSq(i1, j1) < gapSq(i2, j2);
    waiting[top++] = firstNearer ? i2 : i1;
    waiting[top++] = firstNearer ? j2 : j1;
    waiting[top++] = firstNearer ? i1 : i2;
    waiting[top++] = firstNearer ? j1 : j2;
  }
  return Math.sqrt(least);
}

// How much longer a length is made by a placement, at the least: 1 for one that only moves and turns;
// 0, nothing known, for one that leaves the axes askew.
function leastStretch({ elements: e }: Matrix4): number {
  const askew = [[0, 4], [0, 8], [4, 8]].some(([c, d]) => !(Math.abs(e[c] * e[d] + e[c + 1] * e[d + 1] + e[c + 2] * e[d + 2]) < 1e-6));
  return askew ? 0 : Math.min(...[0, 4, 8].map((c) => Math.hypot(e[c], e[c + 1], e[c + 2])));
}

// The most that any point of a box (its middle and half its size, 6 numbers from `at` on) is moved by one
// placement against another, both given as a matrix's 16 numbers: how far its middle goes, and each
// axis's change times half the box's size along it (a shift, and a turn times its reach).
export function mostMoved(from: ArrayLike<number>, to: ArrayLike<number>, box: ArrayLike<number>, at: number): number {
  let x = to[12] - from[12], y = to[13] - from[13], z = to[14] - from[14];
  let turned = 0;
  for (let c = 0; c < 3; c++) {
    const dx = to[4 * c] - from[4 * c], dy = to[4 * c + 1] - from[4 * c + 1], dz = to[4 * c + 2] - from[4 * c + 2];
    const m = box[at + c];
    x += dx * m;
    y += dy * m;
    z += dz * m;
    turned += Math.sqrt(dx * dx + dy * dy + dz * dz) * box[at + 3 + c];
  }
  return Math.sqrt(x * x + y * y + z * z) + turned;
}
// A box so given.
export const middleAndHalf = (box: Box3) => [...box.getCenter(new Vector3()).toArray(), ...box.getSize(new Vector3()).multiplyScalar(0.5).toArray()];

// Whether two parts' shapes (their shrunken meshes and trees of boxes) are within `near` of each
// other, b placed relative to a as `bToA` says. Used on the page and beside it (collisionWorker.ts).
export function shapesNear(a: { meshes: { geometry: BufferGeometry; bvh: MeshBVH; matrix: Matrix4 }[] }, b: { meshes: { geometry: BufferGeometry; bvh: MeshBVH; matrix: Matrix4 }[] }, bToA: Matrix4, near = NEAR): boolean {
  const hit = () => ({ point: new Vector3(), distance: 0, faceIndex: 0 });
  for (const ma of a.meshes) {
    const aMeshInverse = ma.matrix.clone().invert();
    for (const mb of b.meshes) {
      const toA = aMeshInverse.clone().multiply(bToA).multiply(mb.matrix);
      if (ma.bvh.intersectsGeometry(mb.geometry, toA)) return true;
      // Asked of the mesh whose tree has more than one box, if either has. The library (0.9.16, and
      // still 0.10.1, whose closestPointToGeometry is the same) skips the other mesh's boxes by their
      // distance from the box it is in, but sets that box only on its way down the tree: in a tree of
      // one box it still holds the box of whatever was asked before. So a pair could be near or not by
      // what was tested before it (the 10001's 5306 and 3817, 0.5 LDU apart). Where both have one
      // box, nothing is skipped.
      const turned = oneBox(ma.bvh);
      // The closest points found, if any: the search skips boxes further than `near`, but within a
      // box it keeps the closest triangles it meets, however far (on the 8838, two parts 5.3 LDU
      // apart, or not, by which boxes it happened to enter). So the distance is what says. The first
      // `near` is where it stops: at the first two triangles nearer than that the answer is yes,
      // however near the nearest two are.
      const closest = turned ? mb.bvh.closestPointToGeometry(ma.geometry, toA.clone().invert(), hit(), hit(), near, near) : ma.bvh.closestPointToGeometry(mb.geometry, toA, hit(), hit(), near, near);
      if (closest && closest.distance <= near) return true;
    }
  }
  return false;
}

// A part's extent, the box of its shape's meshes in the part's own coordinates.
export function extentOf(meshes: PartMesh[]): Box3 {
  const box = new Box3();
  for (const m of meshes) {
    m.geometry.computeBoundingBox();
    box.union(m.geometry.boundingBox!.clone().applyMatrix4(m.matrix));
  }
  return box;
}

// Whether a point (in a part's own coordinates) lies under or over that part: within its extent
// along and across the ground (its x and z), at whatever height (a monorail's stop lever under its
// motor: see Track.stopReached).
export function underIt(extent: Box3, p: Vector3): boolean {
  return !extent.isEmpty() && p.x >= extent.min.x && p.x <= extent.max.x && p.z >= extent.min.z && p.z <= extent.max.z;
}

// The pairs of parts whose boxes, placed as `partMatrices` says, come within `near` of each other,
// found by sorting the boxes along x rather than by trying every pair (8.9 million on the 42114,
// of which 1,842 meet). `keep` says which of them are wanted.
export function meetingPairs(boxes: Box3[], partMatrices: Matrix4[], keep: (a: number, b: number) => boolean, near = NEAR): [number, number][] {
  const placed = boxes.map((box, i) => (box.isEmpty() ? null : box.clone().applyMatrix4(partMatrices[i])));
  const order = placed.map((_, i) => i).filter((i) => placed[i]).sort((i, j) => placed[i]!.min.x - placed[j]!.min.x);
  const pairs: [number, number][] = [];
  for (let k = 0; k < order.length; k++) {
    const a = order[k];
    const boxA = placed[a]!.clone().expandByScalar(near);
    for (let l = k + 1; l < order.length; l++) {
      const b = order[l];
      if (placed[b]!.min.x > boxA.max.x) break;
      if (!boxA.intersectsBox(placed[b]!)) continue;
      const pair: [number, number] = a < b ? [a, b] : [b, a];
      if (keep(pair[0], pair[1])) pairs.push(pair);
    }
  }
  return pairs;
}

// The key a kept result of the first pass is filed under (see nearPairsOf, data/collisions/):
// what the result depends on, and nothing of the reading. The model's parts as the viewer has
// them, in their order (each part's name, its placement to a hundredth of an LDU, and whether an
// erratum removed it): so a change in the model's file, its errata, or how a part is cut into
// pieces (roles.json's "pieces" and "split") changes the key, and the kept file goes stale. Which
// parts have no collision shape too: those on a path, and the flexible ones, by the connection
// table's list (markFlexible comes first). Part by part and not the list itself, so that a change to
// the list makes only the models with such parts stale. (Until 24 December 2026 the key left this
// out: when a hose's loose pieces became flexible, six kept files stood stale with keys that
// matched.) And the parts library's release (LDConfig.ldr's update line, which a release changes; a part
// changed between releases isn't caught), the inset and the near distance (INSET and NEAR, or
// LAYOUT_INSET and LAYOUT_NEAR on a train layout), and PASS (below). A SHA-256 in hex.

// The test of the first pass, by number: raised whenever what makes two parts near changes, so
// that the files kept by an older test go stale. 2 since decision 246 of 2026-11-20 (faces in one
// plane don't cross), which the files kept before it on 2026-11-18 didn't know: the 9397's had 3
// near pairs fewer than the test finds now. 3 since 23 December 2026 (the distance between two boxes
// mended: three-mesh-bvh 0.9.16 had it too large for some, and about 1 near pair in 100 was left
// out; right in the library itself since 0.9.17). Still 3
// with a mesh of one box asked the other way round (24 December 2026, see shapesNear): all 190 kept
// files were made again with it, and not one pair changed.
export const PASS = 3;
export async function collisionKey(parts: { name: string; matrix: Matrix4; removed?: boolean; path?: unknown; flexible?: boolean }[], libraryRelease: string, inset = INSET, near = NEAR): Promise<string> {
  const placement = (m: Matrix4) => [0, 1, 2, 4, 5, 6, 8, 9, 10, 12, 13, 14].map((k) => Math.round(m.elements[k] * 100) / 100 || 0).join(' ');
  const lines = parts.map((p) => `${p.name} ${placement(p.matrix)}${p.removed ? ' removed' : ''}${p.path || p.flexible ? ' no shape' : ''}`);
  const bytes = new TextEncoder().encode(JSON.stringify([lines, libraryRelease, inset, near, PASS]));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// The kept file's name for a model (see keptPairs.ts): the model file's name, without .mpd or
// .ldr, with any sign but letters, digits, spaces and . _ ( ) - made _, since the viewer loads
// the file by its address, where a # or a ? would cut it short (the 42125 Ferrari 488 GTE AF
// CORSE #51).
export const keptFileName = (model: string) =>
  model
    .replace(/^.*[\\/]/, '')
    .replace(/\.(ldr|mpd|io)$/i, '')
    .replace(/[^A-Za-z0-9 ._()-]/g, '_');

// The packed file's name for the model `model` (see scripts/pack-models.ts): the model's own, but for a
// # ? % or &, made _. The site's build takes what follows a # or a ? in a file's name for no part of it,
// and stopped at the 42125 Ferrari 488 GTE AF CORSE #51. An & is taken for the start of a query's next
// part once the viewer asks for the file with "?url": with the 42106 Stunt Show Truck & Bike packed, no
// model opened at all (gate 762's close). The model itself keeps its name.
export const packedFileName = (model: string) => model.replace(/[#?%&]/g, '_');

// The parts library's release, from LDConfig.ldr's text: its "!LDRAW_ORG ... UPDATE" line.
export function libraryRelease(ldconfig: string): string {
  return /^0 !LDRAW_ORG .*$/m.exec(ldconfig)?.[0].trim() ?? '';
}

// A copy of a part's meshes for a train layout's pairs (see layoutPairs), to be pulled in by
// LAYOUT_INSET, while the list itself is pulled in by INSET for the pairs inside a car. Copies of
// a part share one copy, as they share the list. Made from the list as it was drawn: a list shrunk
// already is copied as it is and pulled in by what's left of LAYOUT_INSET.
const wideCopies = new WeakMap<PartMesh[], PartMesh[]>();
export function wideCopy(list: PartMesh[]): PartMesh[] {
  let copy = wideCopies.get(list);
  if (!copy) {
    copy = list.map((m) => ({ geometry: collisionGeometry(m.geometry), matrix: m.matrix.clone() }));
    shrink(copy, LAYOUT_INSET - (shrunk.get(list) ?? 0));
    wideCopies.set(list, copy);
  }
  return copy;
}

// A part's shape for collision tests, from its meshes: shrunk (see shrink), each mesh with its
// tree, and the box round them all, in the part's own coordinates. A list several parts share
// (see part-shapes.ts) makes one shape, its tree built once; a tree built before is kept.
const shapesMade = new WeakMap<PartMesh[], Shape>();
function shapeOf(list: PartMesh[], inset = INSET): Shape {
  const known = shapesMade.get(list);
  if (known) return known;
  const box = boxOf(list, inset);
  const built = list.map((m) => {
    const bvh = m.geometry.boundsTree instanceof MeshBVH ? m.geometry.boundsTree : new MeshBVH(m.geometry);
    m.geometry.boundsTree = bvh;
    return { geometry: m.geometry, bvh, matrix: m.matrix };
  });
  const shape = { meshes: built, box };
  shapesMade.set(list, shape);
  return shape;
}

// The box round a part's shrunk meshes, in its own coordinates (the box of shapeOf), without
// building their trees.
const boxesMade = new WeakMap<PartMesh[], Box3>();
function boxOf(list: PartMesh[], inset = INSET): Box3 {
  const known = boxesMade.get(list);
  if (known) return known;
  shrink(list, inset);
  const box = new Box3();
  for (const m of list) {
    m.geometry.computeBoundingBox();
    box.union(m.geometry.boundingBox!.clone().applyMatrix4(m.matrix));
  }
  boxesMade.set(list, box);
  return box;
}

// What each of some parts touches as built, by the first pass's own test (see nearPairsOf): their
// boxes within NEAR of each other, then their shrunk shapes within NEAR (shapesNear). For the
// inference, which asks it for its loose parts (decision 259 of 2026-11-20: a loose part rides
// with a part it touches as built; see rideAlong). `meshes` are each part's, as the collision pass
// is given them (the viewer's from its loader, the scripts' from partShapes).
//
// As built: the parts placed as `built` says, or else as the first question places them (every
// caller's first reading is of the model as built). A later question's placement is not looked
// at: the mechanism is read again after a shift and for each trial of pins, and what a loose part
// rides with must not change with where the mechanism stands (decision 274 of 2026-11-21).
//
// It is asked at every build of the mechanism, three or more for one reading, and it is the
// slow part of a reading (28 s a time for the 42078 Mack Anthem, whose trailer is 1,100 loose
// parts until it is read as a second model). So what it works out is kept: the pairs whose boxes
// meet, found once, and each pair's answer once tested. And a pair of two parts both asked about
// is left out unless `all`: both are loose, and the rule looks only at the parts a loose part
// touches that aren't loose. The page gives `all` to its helper (pinWorker.ts), which keeps each
// part's answer for builds whose loose parts differ.
//
// It may carry the parts' shapes too (`shapes`, see shapesFrom), for the ropes a model draws with
// no wind round a drum (decision 466, see ropes.ts): where they're missing, those ropes are read
// as before, as nothing.
//
// And it may be worked out ahead in slices (`prepare`): tests the pairs an answer to `which` with
// `all` needs, for `budget` ms at most (one pair at least), and says whether all are known; asked
// then, it answers from what is kept. The page answers its helper so (20 December 2026): in one go
// the pairs of a train layout's parts, which have no kept file, froze the page as the helper
// started, 4.4 s on the 4565 and 1.4 s on the 10128. Missing where nothing need be tested.
export type Touching = ((partMatrices: Matrix4[], which: number[], all?: boolean) => Map<number, number[]>) & { shapes?: PartShapes; prepare?: (partMatrices: Matrix4[], which: number[], budget: number) => boolean };
// On a train layout (`layout`, see isLayout in track.ts) the shapes are pulled in and compared as
// the layout's pairs are (LAYOUT_INSET and LAYOUT_NEAR, on wide copies: see wideCopy).
export function touchingFrom(meshes: PartMesh[][], built?: Matrix4[], layout = false): Touching {
  const inset = layout ? LAYOUT_INSET : INSET;
  const near = layout ? LAYOUT_NEAR : NEAR;
  if (layout) meshes = meshes.map((list) => (list ? wideCopy(list) : list));
  let placed: Matrix4[] | null = built ? built.map((m) => m.clone()) : null;
  let meeting: [number, number][] | null = null;
  const nearBy = new Map<number, boolean>();
  // Where the parts stand as built, and the pairs whose boxes meet there.
  const begun = (partMatrices: Matrix4[]): [Matrix4[], [number, number][]] => {
    placed ??= partMatrices.map((m) => m.clone());
    const at = placed;
    // The parts only: a script's list of meshes goes on with the shapes submodels draw.
    meeting ??= meetingPairs(at.map((_, i) => boxOf(meshes[i] ?? [], inset)), at, () => true, near);
    return [at, meeting];
  };
  const isNear = (at: Matrix4[], a: number, b: number): boolean => {
    const pair = a * at.length + b;
    let is = nearBy.get(pair);
    if (is === undefined) nearBy.set(pair, (is = shapesNear(shapeOf(meshes[a], inset), shapeOf(meshes[b], inset), at[a].clone().invert().multiply(at[b]), near)));
    return is;
  };
  const touching: Touching = (partMatrices, which, all = false) => {
    const [at, pairs] = begun(partMatrices);
    const wanted = new Set(which);
    const out = new Map(which.map((i) => [i, [] as number[]]));
    for (const [a, b] of pairs) {
      if (!wanted.has(a) && !wanted.has(b)) continue;
      if (!all && wanted.has(a) && wanted.has(b)) continue;
      if (!isNear(at, a, b)) continue;
      if (wanted.has(a)) out.get(a)!.push(b);
      if (wanted.has(b)) out.get(b)!.push(a);
    }
    return out;
  };
  touching.prepare = (partMatrices, which, budget) => {
    const end = performance.now() + budget;
    const [at, pairs] = begun(partMatrices);
    const wanted = new Set(which);
    let tested = false;
    for (const [a, b] of pairs) {
      if ((!wanted.has(a) && !wanted.has(b)) || nearBy.has(a * at.length + b)) continue;
      if (tested && performance.now() > end) return false;
      isNear(at, a, b);
      tested = true;
    }
    return true;
  };
  return touching;
}

// What some parts touch as built, from a model's kept first pass (data/collisions/, see
// nearPairsOf): its near pairs are the pairs touchingFrom finds, by the same test of the same
// shrunk shapes, a path's parts (a chain's links) given none in both (decision 274's open point, 2026-11-21), so a model with a kept file whose
// key matches asks nothing of the shapes, and its first reading costs no contact test. As
// touchingFrom: a pair of two parts both asked about is left out unless `all`.
export function keptTouching(near: [number, number][]): Touching {
  const touches = new Map<number, number[]>();
  for (const [a, b] of near) {
    if (!touches.has(a)) touches.set(a, []);
    if (!touches.has(b)) touches.set(b, []);
    touches.get(a)!.push(b);
    touches.get(b)!.push(a);
  }
  return (_partMatrices, which, all = false) => {
    const wanted = new Set(which);
    return new Map(which.map((i) => [i, (touches.get(i) ?? []).filter((j) => all || !wanted.has(j))]));
  };
}

// The parts' shapes, for the questions a rope asks of them (see PartShapes in ropes.ts): each
// part's meshes, in its own coordinates, read as placed by the matrix a question gives.
export function shapesFrom(meshes: PartMesh[][]): PartShapes {
  // Each part's triangles, in its own coordinates, three corners each.
  const triangles = new Map<number, Vector3[]>();
  const trianglesOf = (part: number) => {
    let out = triangles.get(part);
    if (!out) {
      out = [];
      for (const m of meshes[part] ?? []) {
        const pos = m.geometry.getAttribute('position');
        const index = m.geometry.getIndex();
        const count = index ? index.count : pos.count;
        const corner = (k: number) => {
          const v = index ? index.getX(k) : k;
          return new Vector3(pos.getX(v), pos.getY(v), pos.getZ(v)).applyMatrix4(m.matrix);
        };
        for (let k = 0; k + 2 < count; k += 3) out.push(corner(k), corner(k + 1), corner(k + 2));
      }
      triangles.set(part, out);
    }
    return out;
  };
  const boxes = new Map<number, Box3 | null>();
  // The answers of `round`, by what was asked, in the part's own coordinates: a model's reading builds
  // its mechanism up to a few times over, and asks the same each time.
  const rounds = new Map<string, number | null>();
  return {
    box(part, matrix) {
      if (!boxes.has(part)) {
        const own = trianglesOf(part);
        boxes.set(part, own.length ? new Box3().setFromPoints(own) : null);
      }
      const b = boxes.get(part);
      return b ? b.clone().applyMatrix4(matrix) : null;
    },
    round(part, matrix, from, dir, along, half, sectors, spread) {
      // The line in the part's own coordinates.
      const inverse = matrix.clone().invert();
      const o = from.clone().applyMatrix4(inverse);
      const d = dir.clone().transformDirection(inverse);
      const asked = [part, ...o.toArray(), ...d.toArray(), along, half, sectors, spread].join();
      const known = rounds.get(asked);
      if (known !== undefined) return known;
      if (rounds.size > 10000) rounds.clear();
      const across1 = Math.abs(d.x) < 0.9 ? new Vector3(1, 0, 0).cross(d).normalize() : new Vector3(0, 1, 0).cross(d).normalize();
      const across2 = d.clone().cross(across1);
      const far = new Array<number>(sectors).fill(-1);
      const note = (p: Vector3) => {
        const w = p.clone().sub(o);
        w.addScaledVector(d, -w.dot(d));
        const k = Math.floor(((Math.atan2(w.dot(across2), w.dot(across1)) + Math.PI) / (2 * Math.PI)) * sectors) % sectors;
        far[k] = Math.max(far[k], w.length());
      };
      // Each triangle clipped to the slice, its clipped corners noted: the surface itself in the
      // slice, not only the corners that happen to fall in it.
      const lo = along - half;
      const hi = along + half;
      const clip = (poly: Vector3[], keep: (a: number) => boolean, edge: number) => {
        const out: Vector3[] = [];
        poly.forEach((p, k) => {
          const q = poly[(k + 1) % poly.length];
          const ap = p.clone().sub(o).dot(d);
          const aq = q.clone().sub(o).dot(d);
          if (keep(ap)) out.push(p);
          if (keep(ap) !== keep(aq)) out.push(p.clone().lerp(q, (edge - ap) / (aq - ap)));
        });
        return out;
      };
      const all = trianglesOf(part);
      const w0 = new Vector3();
      for (let k = 0; k + 2 < all.length; k += 3) {
        let poly = [all[k], all[k + 1], all[k + 2]];
        const at = poly.map((p) => w0.copy(p).sub(o).dot(d));
        if (at.every((a) => a < lo) || at.every((a) => a > hi)) continue; // beside the slice
        poly = clip(poly, (a) => a >= lo, lo);
        if (poly.length) poly = clip(poly, (a) => a <= hi, hi);
        for (const p of poly) note(p);
      }
      const round = !far.some((r) => r < 0) && Math.max(...far) - Math.min(...far) <= spread ? Math.max(...far) : null;
      rounds.set(asked, round);
      return round;
    },
  };
}

// The first pass's whole result, kept per model (see data/collisions/): every pair of parts
// whose boxes meet as built, whatever bodies they're on, and which of them are near. It doesn't
// depend on how the model is read, so a change to the inference never makes it stale.
export function nearPairsOf(meshes: PartMesh[][], partMatrices: Matrix4[]): { tested: [number, number][]; near: [number, number][] } {
  const c = new Collisions(meshes, meshes.map((_, i) => i), new Set(), partMatrices, true);
  const tested = meetingPairs(c.shapeBoxes(), partMatrices, () => true);
  return { tested, near: tested.filter(([a, b]) => c.nearNow(a, b, partMatrices)) };
}

// How far a wheel's axle, where it holds the wheel, may be from the ring's pitch circle, in LDU: across the
// ring's axis (a stud), and along it (half the ring's width and the wheel's radius: 10 and 10, and a little).
const RING_ACROSS = 20;
const RING_ALONG = 24;

// The wheels that run round on a ring built of pieces, each with each of the ring's pieces, as pairs of
// parts. A ring: internal gears on one body about one center (four quarters 24121). A wheel on it: a body
// joined to one other and no more, on which it turns about an axis that meets the ring's own at a right
// angle, held there at the ring's pitch circle. As built it touches one or two of the pieces, and those pairs aren't watched (see
// Collisions); the next piece, as like as the one before, it would seem to run into: the 42082 Rough
// Terrain Crane's upper body, on eight small wheels (50254) between two such rings, stopped 43 degrees
// round either way as the wheel p1627 came from the quarter p1682 onto p1679.
export function onRings(mech: Mechanism): [number, number][] {
  const rings: Mechanism['gears'][] = [];
  for (const g of mech.gears) {
    if (!g.internal) continue;
    const ring = rings.find(([f]) => f.body === g.body && f.center.distanceTo(g.center) < 0.5 && Math.abs(f.axis.dot(g.axis)) > 0.9999 && Math.abs(f.radius - g.radius) < 0.5);
    if (ring) ring.push(g);
    else rings.push([g]);
  }
  if (!rings.length) return [];
  const joined = mech.bodies.map(() => 0);
  for (const j of mech.joints) for (const b of [j.bodyA, j.bodyB]) joined[b]++;
  const out: [number, number][] = [];
  for (const ring of rings) {
    if (new Set(ring.map((g) => g.part)).size < 2) continue;
    const { body, center, axis, radius } = ring[0];
    for (const j of mech.joints) {
      if (j.kind !== 'revolute' || j.bodyA === body || j.bodyB === body) continue;
      const along = j.to.clone().sub(j.from).normalize();
      const across = new Vector3().crossVectors(along, axis);
      if (Math.abs(along.dot(axis)) > 0.01 || Math.abs(center.clone().sub(j.from).dot(across)) > 0.5) continue;
      // How far out along its axis the joint begins and ends, and where along the ring's axis it lies.
      const [r1, r2] = [j.from, j.to].map((p) => Math.abs(p.clone().sub(center).dot(along)));
      if (Math.min(r1, r2) > radius + RING_ACROSS || Math.max(r1, r2) < radius - RING_ACROSS || Math.abs(j.from.clone().sub(center).dot(axis)) > RING_ALONG) continue;
      for (const b of [j.bodyA, j.bodyB]) if (joined[b] === 1) for (const part of mech.bodies[b].parts) for (const g of ring) out.push([part, g.part]);
    }
  }
  return out;
}

export class Collisions {
  private shapes: Shape[];
  private groups: Group[] = [];
  // For check's search (see bodyBox): each part's body, each body's frame (the number of its first
  // part), the placements the frames were taken from, and each part's box in its body's frame.
  private bodyOf: number[] = [];
  private frameOf = new Map<number, number>();
  private framed: Matrix4[] = [];
  private inFrame: (Box3 | undefined)[] = [];
  // Each body's box and search tree since the last watch, made when first asked for (see sideOf).
  private sides = new Map<number, Side>();
  private partsOn = new Map<number, number[]>(); // each body's parts, in order
  // The pairs, by number (see pairNumber), not watched though on two bodies: near at the start, or
  // connected (see watch).
  private skip = new Set<number>();
  // The pairs near as the model was loaded, and whether they are left unwatched too where the mechanism
  // was read afresh from where parts then stood: parts built touching, which parted since, may touch
  // again as they go back. The 952 Tractor's hitch lever, lowered and read afresh there, stopped 0.08
  // radians short of its place as loaded, where its brick p234 meets the frame's pin p231 as built.
  private nearAsLoaded: Set<number> | null = null;
  keepNearAsLoaded = false;
  // The pairs left out as the mechanism was last read, before any click (see watchAgain).
  private skipAsRead = new Set<number>();
  // What was tested until the mechanism is read afresh: the body each part moved with, and the parts that
  // stopped nothing (see watch's `shifted`).
  private wholeBefore: number[] | null = null;
  private ignoredBefore = new Set<number>();
  // For each pair tested for nearness, whether it was near, and how the second part sat relative
  // to the first when tested: a pair that hasn't moved against itself needn't be tested again
  // (after a shift, only the parts the shift moved are). `wide`: compared as a train layout's (see
  // isLoose); a pair that a fresh reading compares the other way is tested again. The last few
  // answers are kept, the newest first: a train's bogies are set on the track a little otherwise with
  // two of its cars coupled than with them apart, and coupling them again finds how they sat before.
  private known = new Map<number, { near: boolean; relative: Matrix4; wide: boolean }[]>();
  // Whether the page is waiting for the pairs near at the start, found beside it (see the
  // constructor's `later` and collisionWorker.ts): meanwhile nothing is watched, and `check` finds
  // nothing. `last` is the mechanism to watch for once they come.
  waiting = false;
  private last: { bodyOf: number[]; connected: Set<string>; partMatrices: Matrix4[]; whole: number[] } | null = null;
  // How close two parts may be as built and not be watched (NEAR, or LAYOUT_NEAR on a layout).
  readonly near: number;
  // On a train layout (see layoutPairs): which pairs are compared as the layout's, and each
  // part's shape for them (pulled in by LAYOUT_INSET, see wideCopy). Null on a model.
  private loose: ((a: number, b: number) => boolean) | null = null;
  private wide: Shape[] | null = null;
  // Parts that never stop a motion: the model's loose parts (Mechanism.loose) and those that ride on
  // a part hanging on a string (Mechanism.riding; see neverStops in mechanism.ts). Where a loose part
  // sits against the mechanism is a guess (it rides along with what's nearest), so its meeting
  // another part, or the ground, is never evidence of a stop (decision 151 of 2026-11-17: the
  // 42083 Bugatti Chiron's start key, lying beside the car, rode on a rear wheel and stopped the
  // car rolling by going below the ground). Set by whoever reads the mechanism.
  ignored = new Set<number>();
  // The parts that turn with a wheel, each with the wheel's axle in the part's own coordinates (see
  // turnsWithAWheel in mechanism.ts): the ground looks at them over a whole turn (see belowGround).
  private axles = new Map<number, { at: Vector3; way: Vector3 }>();
  get turning() {
    return this.axles;
  }
  set turning(axles: Map<number, { at: Vector3; way: Vector3 }>) {
    this.axles = axles;
    this.rounds.clear();
  }
  // Each such part's points as they go round: how far along the axle and how far from it.
  private rounds = new Map<number, [number, number][]>();
  // The parts of things that stand in the model's way, each with where it was built (LDraw
  // coordinates): only what the set's list names (its `obstacles`, see obstacles.ts), on Erik's word of
  // 25 December 2026, "name the wall". They are loose parts, so in `ignored` too, and the ground
  // leaves them out; but whatever of the model isn't ignored is stopped by them. For this test they are
  // one body of their own, which stays as built wherever the mechanism has them: of the 120 parts of
  // the 42082 Rough Terrain Crane's wall frames, 54 are read as riding on the crane's own chassis,
  // and would have gone along with it. So every method here that is told where the parts are puts these
  // where they stand first. None for any other model, and then nothing here differs.
  private obstacles: Map<number, Matrix4>;
  // The pairs, by number, let by for now, though they overlap, as long as neither is more than GRAZE_DEEP
  // into the other: a turn only brushes past them (see grazes, and Kinematics.brushesPast).
  private letBy = new Set<number>();
  // Which parts are the same part, by name, the lines the joints turn on, and where the parts stood, all as
  // loaded (see likeParts in mechanism.ts): for goesRound, which finds nothing without them. Set once, by
  // whoever loads the model.
  like: { names: string[]; lines: { at: Vector3; way: Vector3 }[]; built: Matrix4[] } | null = null;
  // What goesRound found, by pair: asked once for each.
  private round = new Map<number, boolean>();

  // Where the parts stand as built: as they were given first, unless whoever made this says otherwise.
  asBuilt: Matrix4[];

  // `meshes[i]` are part i's meshes; `bodyOf[i]` its body; `connected` holds "i,j" (i < j)
  // for parts that are directly connected; `partMatrices` gives each part's current
  // placement (part -> model coordinates). With `later`, the pairs near at the start aren't
  // found here: `nearPairs` then says which they are (see setNear), and the page goes on
  // meanwhile. `obstacles`: the parts that stand in the model's way (see above). `inset`, how far each part's shape is pulled in; `near`, how close two parts may
  // be as built and not be watched (INSET and NEAR). On a train layout, `loose` says which pairs
  // are compared with LAYOUT_INSET and LAYOUT_NEAR instead (see layoutPairs).
  constructor(meshes: PartMesh[][], bodyOf: number[], connected: Set<string>, partMatrices: Matrix4[], later = false, obstacles: Map<number, Matrix4> = new Map(), inset = INSET, near = NEAR, loose?: (a: number, b: number) => boolean) {
    this.obstacles = obstacles;
    this.near = near;
    this.asBuilt = partMatrices;
    if (loose) {
      this.loose = loose;
      // (Copied before the lists are shrunk below, so that each copy is pulled in from its shape as drawn.)
      this.wide = meshes.map((list) => shapeOf(wideCopy(list), LAYOUT_INSET));
    }
    this.shapes = meshes.map((list) => shapeOf(list, inset));
    this.waiting = later;
    this.watch(bodyOf, connected, partMatrices);
  }

  // Each part's box, in its own coordinates.
  shapeBoxes(): Box3[] {
    return this.shapes.map((s) => s.box);
  }

  // The parts' placements and bodies as this test has them: the obstacles where they were built, on a
  // body of their own (see obstacles). `movedBy`: how far the solver has the model moved as it asks
  // (see Kinematics.movedBy), and the obstacles with it.
  private stood(partMatrices: Matrix4[], movedBy: Vector3 | null = null): Matrix4[] {
    if (!this.obstacles.size) return partMatrices;
    const by = movedBy && new Matrix4().makeTranslation(movedBy);
    return partMatrices.map((m, i) => {
      const built = this.obstacles.get(i);
      return built ? (by ? by.clone().multiply(built) : built) : m;
    });
  }
  private apart(bodyOf: number[]): number[] {
    return this.obstacles.size ? bodyOf.map((b, i) => (this.obstacles.has(i) ? OBSTACLE : b)) : bodyOf;
  }

  // The pairs to test for nearness: on different bodies, not connected, their boxes meeting. An obstacle
  // is connected to nothing of the model: what the callers list goes by the mechanism's bodies, which may
  // have it on the chassis (see faceToFace, whose pairs are listed as connected).
  // (On a layout, within the wider of the two distances, of the plain shapes, which are larger.)
  candidates(bodyOf: number[], connected: Set<string>, partMatrices: Matrix4[], whole = bodyOf): [number, number][] {
    partMatrices = this.stood(partMatrices);
    whole = this.apart(whole);
    return meetingPairs(
      this.shapes.map((s) => s.box),
      partMatrices,
      (a, b) => whole[a] !== whole[b] && (this.atObstacle(a, b) || !connected.has(`${a},${b}`)),
      this.loose ? Math.max(this.near, LAYOUT_NEAR) : this.near,
    );
  }
  private atObstacle(a: number, b: number): boolean {
    return this.obstacles.has(a) || this.obstacles.has(b);
  }

  // Lets the parts of the model that overlap an obstacle where they now stand pass it, until the pairs are
  // next worked out: the stop must never trap the model. For whoever read the mechanism afresh, once the
  // model is posed again: `watch` comes before that (see readWhereItIs and poseAsBefore in main.ts), and
  // asked there, a crane far off could count as standing in the wall, which would then be open to it.
  passWhereItOverlaps(partMatrices: Matrix4[]) {
    if (!this.obstacles.size || this.waiting) return;
    const n = this.shapes.length;
    const now = this.stood(partMatrices);
    for (const [a, b] of meetingPairs(this.shapeBoxes(), now, (a, b) => this.obstacles.has(a) !== this.obstacles.has(b))) {
      if (this.standsIn(a, b, now)) this.skip.add(pairNumber(a, b, n));
    }
  }

  // A train layout's mechanism worked out afresh (after a shift, or two cars coupled): which pairs
  // are compared as the layout's now. What was found before stands where a pair is compared as it was
  // (see known). All of it forgotten, those tests were 410 of the 432 ms that two cars coupling held the
  // page for on the 4563.
  setLoose(loose: (a: number, b: number) => boolean) {
    if (this.wide) this.loose = loose;
  }

  // Whether a pair is compared as a train layout's (see layoutPairs).
  isLoose(a: number, b: number): boolean {
    return this.loose !== null && this.loose(a, b);
  }

  // The two parts' shapes a pair is compared with, and how close counts as near.
  private pair(a: number, b: number): [Shape, Shape, number] {
    return this.wide && this.loose!(a, b) ? [this.wide[a], this.wide[b], LAYOUT_NEAR] : [this.shapes[a], this.shapes[b], this.near];
  }

  // The answer to `candidates`, found elsewhere: which of `tested` (placed as `partMatrices`
  // said) are near. Then the pairs to watch are worked out, for the mechanism last given, placed
  // as `now` says: a drag or a motor may have moved the model while the answer was being found,
  // even passing a part through another, and the stop must never trap it, so the pose it comes in
  // is taken as the start (a pair that moved is tested again there, and one that overlaps then
  // isn't watched, as if built touching).
  setNear(tested: [number, number][], near: Set<number>, partMatrices: Matrix4[], now = partMatrices) {
    const n = this.shapes.length;
    partMatrices = this.stood(partMatrices);
    for (const [a, b] of tested) this.known.set(pairNumber(a, b, n), [{ near: near.has(pairNumber(a, b, n)), relative: partMatrices[a].clone().invert().multiply(partMatrices[b]), wide: this.isLoose(a, b) }]);
    this.waiting = false;
    this.nearAsLoaded = near;
    if (this.last) this.watch(this.last.bodyOf, this.last.connected, now, this.last.whole);
    this.passWhereItOverlaps(now);
  }

  // The shapes, as plain arrays, for finding the near pairs beside the page (collisionWorker.ts).
  // Only the parts in `only` get their meshes; the rest come empty, keeping their numbers. With
  // `wide`, the shapes a train layout's pairs are compared with (see isLoose).
  shapeArrays(only: Set<number>, wide = false): { meshes: { position: Float32Array; index: Uint32Array | Uint16Array | null; matrix: number[] }[] }[] {
    return (wide && this.wide ? this.wide : this.shapes).map((s, i) => ({
      meshes: !only.has(i) ? [] : s.meshes.map((m) => ({
        position: new Float32Array(m.geometry.getAttribute('position').array as ArrayLike<number>),
        index: m.geometry.index ? (m.geometry.index.array.slice() as Uint32Array | Uint16Array) : null,
        matrix: m.matrix.toArray(),
      })),
    }));
  }

  // Whether a and b are near, placed as `partMatrices` says, tested here (where the page can't
  // use a helper beside it).
  nearNow(a: number, b: number, partMatrices: Matrix4[]): boolean {
    const [sa, sb, near] = this.pair(a, b);
    return shapesNear(sa, sb, partMatrices[a].clone().invert().multiply(partMatrices[b]), near);
  }

  // Whether a and b are near, placed as `partMatrices` says: as found before if they haven't moved
  // against each other since, else tested now.
  private isNear(a: number, b: number, partMatrices: Matrix4[]): boolean {
    const key = pairNumber(a, b, this.shapes.length);
    const relative = partMatrices[a].clone().invert().multiply(partMatrices[b]);
    const wide = this.isLoose(a, b);
    const known = this.known.get(key) ?? [];
    const was = known.find((k) => k.wide === wide && sameMatrix(k.relative, relative));
    if (was) return was.near;
    const [sa, sb, within] = this.pair(a, b);
    const near = shapesNear(sa, sb, relative, within);
    this.known.set(key, [{ near, relative, wide }, ...known.slice(0, NEAR_KEPT - 1)]);
    return near;
  }

  // Works out which pairs of parts to watch, for a mechanism worked out afresh (after a shift).
  // Same arguments as the constructor. Until the near pairs are known (see setNear), it only
  // remembers them. `whole`, where given: the body each part moves with, where friction pins that
  // were freed hold bodies fast to each other again (see Kinematics.whole): not tested against each
  // other.
  // `only`: just the pairs of these parts, the others left out as they were (see watchAgain).
  // `shifted`, where a model in use is read afresh: the parts a shift slid. A pair tested until now that
  // touches is a control at its stop, and stays tested; left out as near, the stop was gone (the 8416's
  // steering knob p670 went 0.25 radians on through it). Not a pair of the shifted parts, nor one that
  // overlaps: the stop must never trap the model.
  // `geared`: the meshes that came or went, as meshedOtherwise gives them. Nor a gear of one of these with a part
  // of the other gear's body: the 8466's outer steering gear p716, out of its rack at the lock, stands still from then on,
  // and tested against the rack's pin p703 it held the wheel fast.
  watch(bodyOf: number[], connected: Set<string>, partMatrices: Matrix4[], whole = bodyOf, only: Set<number> | null = null, shifted: Set<number> | null = null, geared: [number, Set<number>][] = []) {
    this.last = { bodyOf, connected, partMatrices, whole };
    if (this.waiting) return;
    partMatrices = this.stood(partMatrices);
    bodyOf = this.apart(bodyOf);
    whole = this.apart(whole);
    const n = this.shapes.length;
    const joined = new Set([...connected].map((key) => key.split(',').map(Number)).filter(([a, b]) => !this.atObstacle(a, b)).map(([a, b]) => pairNumber(a, b, n)));
    // A part of the model near an obstacle is still stopped by it, unless they were near as loaded: the
    // model may stand at the obstacle where the mechanism is read afresh (a pin freed, a gear shifted),
    // and would go through it from there (see passWhereItOverlaps too).
    const leftOut = (a: number, b: number) => (this.nearAsLoaded && this.atObstacle(a, b) ? this.nearAsLoaded.has(pairNumber(a, b, n)) : this.isNear(a, b, partMatrices));
    const asked = (a: number, b: number) => !only || only.has(a) || only.has(b);
    const [was, skipped, passed] = [this.wholeBefore, this.skip, this.ignoredBefore];
    const gearedPair = (a: number, b: number) => geared.some(([gear, others]) => (gear === a && others.has(b)) || (gear === b && others.has(a)));
    const atItsStop = (a: number, b: number) => shifted !== null && was !== null && !shifted.has(a) && !shifted.has(b) && !gearedPair(a, b)
      && was[a] !== was[b] && !skipped.has(pairNumber(a, b, n)) && !passed.has(a) && !passed.has(b) && !this.standsIn(a, b, partMatrices);
    const near = new Set(this.candidates(bodyOf, connected, partMatrices, whole).filter(([a, b]) => asked(a, b) && leftOut(a, b) && !atItsStop(a, b)).map(([a, b]) => pairNumber(a, b, n)));
    this.nearAsLoaded ??= near;
    if (!only) this.skipAsRead = new Set([...near, ...joined, ...(this.keepNearAsLoaded ? this.nearAsLoaded : [])]);
    this.skip = only ? new Set([...this.skipAsRead, ...near]) : this.skipAsRead;
    this.groups = groupsOf(bodyOf, this.skip, n).filter((g) => whole[g.a] !== whole[g.b]);
    this.clearAt = null; // other groups may stand in contact there
    [this.wholeBefore, this.ignoredBefore] = [whole, this.ignored];
    // Each body's frame for check's search: the placement of its first part, as now.
    this.bodyOf = bodyOf;
    this.frameOf = new Map();
    for (let i = n - 1; i >= 0; i--) this.frameOf.set(bodyOf[i], i);
    this.framed = partMatrices;
    this.inFrame = [];
    this.sides.clear();
    this.partsOn.clear();
    bodyOf.forEach((body, i) => {
      const parts = this.partsOn.get(body);
      if (parts) parts.push(i);
      else this.partsOn.set(body, [i]);
    });
    this.forgetDistances();
  }

  // After a paddle has clicked a pin wheel a step on: the pairs of the wheel's parts (`wheel`) that touch where
  // they now stand are left out too. The wheel's four pins stand in each other's places, and where
  // one touched the beam beside the wheel as built, the next one now does: tested, that pair held the 42083's
  // paddle fast after one click. The wheel's alone: with every pair worked out again, whatever else stood at its
  // stop as the paddle clicked went on through it (the 42083's drive lever p1257, 0.51 radians and then 0.73).
  watchAgain(wheel: Set<number>, partMatrices: Matrix4[]) {
    if (this.last) this.watch(this.last.bodyOf, this.last.connected, partMatrices, this.last.whole, wheel);
  }

  // The pairs of parts that turn face to face on one joint, as "a,b" (the lower first), so aren't
  // tested (decision 371 of 2026-11-25): parts on two bodies whose only joint is one revolute, which
  // can't slide along its axis. A turn about that axis leaves each part's extent along it as it was,
  // so where the two parts' shrunk shapes overlap along the axis by no more than NEAR, turning can
  // never press them further into each other along it than a pair built that close, which isn't
  // tested either (see watch). The 42038 Arctic Truck's track units rock on their hubs: hub and
  // block, face to face across the axis, overlap 0.5 LDU along it once shrunk; clear as built, they
  // met once rocked, and stopped each unit at +0.30 / -0.06 rad. `matrices` place the parts as the
  // mechanism was worked out from (its joints' axes are given there). Only pairs whose boxes come
  // within NEAR of each other are listed: others can't meet. Each with its overlap along the axis.
  //
  // And a turning part with what one of its twins, or itself, is near as built (see `asBuilt`;
  // its twins: see alikeRound). The twin's own pair with that other part isn't tested, as no pair that close
  // is (see watch); the turn brings this part to where the twin stood, no nearer to the other part than
  // the twin was, so its pair with that same part isn't tested either. The 8856 Whirlwind Rescue's rotor has
  // four blades alike; as built one is over the rod that tilts the rotor, 0.3 LDU into it once shrunk,
  // and each of the others stopped the rotor there. Only that is excused: a part that no twin was
  // near as built still stops each of them, also where a twin stands against it as the mechanism is
  // worked out afresh, which is where a drag left it and not how the set is built. But, as for the
  // twin's own pair, it is the pair that isn't tested, wherever the two meet, not one place alone. These
  // with an overlap of 0.
  faceToFace(mech: { joints: Joint[]; bodyOf: number[] }, matrices: Matrix4[]): Map<string, number> {
    const bodyKey = (x: number, y: number) => (x < y ? `${x},${y}` : `${y},${x}`);
    const between = new Map<string, Joint[]>();
    for (const j of mech.joints) {
      if (j.bodyA === j.bodyB) continue;
      const key = bodyKey(j.bodyA, j.bodyB);
      between.set(key, [...(between.get(key) ?? []), j]);
    }
    const one = new Map<string, Joint>();
    for (const [key, list] of between) if (list.length === 1 && list[0].kind === 'revolute') one.set(key, list[0]);
    const pairs = new Map<string, number>();
    const alike = alikeRound(mech, matrices, this.shapeBoxes());
    if (alike.size) {
      for (const [a, b] of meetingPairs(this.shapeBoxes(), this.asBuilt, (a, b) => mech.bodyOf[a] !== mech.bodyOf[b] && (alike.has(a) || alike.has(b)))) {
        if (!this.nearNow(a, b, this.asBuilt)) continue;
        for (const [turning, other] of [[a, b], [b, a]]) for (const like of alike.has(turning) ? [turning, ...alike.get(turning)!] : []) pairs.set(like < other ? `${like},${other}` : `${other},${like}`, 0);
      }
    }
    if (!one.size) return pairs;
    // Each part's extent along a joint's axis, from its shrunk meshes.
    const extents = new Map<string, [number, number]>();
    const extent = (p: number, j: Joint): [number, number] => {
      const key = `${p} ${j.from.x},${j.from.y},${j.from.z} ${j.to.x},${j.to.y},${j.to.z}`;
      const known = extents.get(key);
      if (known) return known;
      const u = j.to.clone().sub(j.from).normalize();
      let low = Infinity;
      let high = -Infinity;
      for (const m of this.shapes[p].meshes) {
        const e = matrices[p].clone().multiply(m.matrix).elements;
        const position = m.geometry.getAttribute('position');
        for (let k = 0; k < position.count; k++) {
          const x = position.getX(k), y = position.getY(k), z = position.getZ(k);
          const d = (e[0] * x + e[4] * y + e[8] * z + e[12]) * u.x + (e[1] * x + e[5] * y + e[9] * z + e[13]) * u.y + (e[2] * x + e[6] * y + e[10] * z + e[14]) * u.z;
          if (d < low) low = d;
          if (d > high) high = d;
        }
      }
      extents.set(key, [low, high]);
      return [low, high];
    };
    const joint = (a: number, b: number) => one.get(bodyKey(mech.bodyOf[a], mech.bodyOf[b]));
    for (const [a, b] of meetingPairs(this.shapeBoxes(), matrices, (a, b) => mech.bodyOf[a] !== mech.bodyOf[b] && joint(a, b) !== undefined)) {
      const j = joint(a, b)!;
      const [lowA, highA] = extent(a, j);
      const [lowB, highB] = extent(b, j);
      const overlap = Math.min(highA, highB) - Math.max(lowA, lowB);
      if (overlap <= NEAR) pairs.set(`${a},${b}`, overlap);
    }
    return pairs;
  }

  // How many pairs of parts are being watched.
  get watchedPairs(): number {
    return this.groups.reduce((sum, g) => sum + g.count, 0);
  }

  // A part that has gone below the ground, as a pair of it with itself, or null if none has: a
  // crane's hook let down too far. `groundOf(i)` is part i's ground (LDraw y, which points down):
  // its own model's, where a file has models standing at different heights (decision 419), or
  // null for none. Parts that reach to within NEAR of their ground at `start` (tyres, outrigger
  // pads) aren't checked (by the box round each part as it was built).
  // A part that turns with a wheel (see `turning`) is judged by the lowest it comes over a whole turn, so
  // that whether the model stops does not hang on how the wheel happens to stand: the 8218 Trike's front
  // axle p64 reached the ground as the fork came to its end, and went up and down 0.18 LDU as the wheel
  // rolled; steered to that end, the trike went 5 to 19 LDU where it goes 260. Now its steering ends at
  // 0.838 radians however the wheel stands (0.838 to 0.848 before), and it rolls on from there.
  belowGround(partMatrices: Matrix4[], groundOf: (part: number) => number | null, start: Matrix4[]): [number, number] | null {
    for (let i = 0; i < this.shapes.length; i++) {
      const box = this.ground[i].box;
      const ground = groundOf(i);
      if (ground === null || this.ignored.has(i) || box.isEmpty() || box.clone().applyMatrix4(start[i]).max.y > ground - NEAR) continue;
      const axle = this.turning.get(i);
      if (axle) {
        if (this.lowestTurned(i, start[i], axle) > ground - NEAR) continue;
        if (this.lowestTurned(i, partMatrices[i], axle) > ground) return [i, i];
        continue;
      }
      // A box turned with its part reaches further than the part (a big wheel's rim, turned an
      // eighth of a turn, would reach below its tyre): so where it does, the part's own shape
      // is looked at.
      if (box.clone().applyMatrix4(partMatrices[i]).max.y > ground && this.lowest(i, partMatrices[i]) > ground) return [i, i];
    }
    return null;
  }

  // The table a train layout stands on: as low as any part reaches at `start`. (Its trains'
  // ground is the rail heads, but a monorail's chassis wraps its beam below them.)
  table(start: Matrix4[]): number {
    if (this.tableY === null) this.tableY = Math.max(...this.ground.map((s, i) => (s.box.isEmpty() ? -Infinity : s.box.clone().applyMatrix4(start[i]).max.y)));
    return this.tableY;
  }
  private tableY: number | null = null;

  // Whether a part's shape, placed as `matrix` says, meets the ground (LDraw y `ground`): reaches
  // to within NEAR of it, as belowGround leaves out the parts that do at the start.
  meetsGround(part: number, matrix: Matrix4, ground: number): boolean {
    const box = this.ground[part].box;
    if (box.isEmpty() || box.clone().applyMatrix4(matrix).max.y <= ground - NEAR) return false;
    return this.lowest(part, matrix) > ground - NEAR;
  }

  // How far a part's shape reaches below the ground (LDraw y `ground`), placed as `matrix` says: 0
  // if it doesn't.
  belowBy(part: number, matrix: Matrix4, ground: number): number {
    return Math.max(0, this.lowest(part, matrix) - ground);
  }

  // How low a part's shape reaches (its greatest LDraw y), placed as `matrix` says.
  private lowest(part: number, matrix: Matrix4): number {
    let low = -Infinity;
    for (const m of this.ground[part].meshes) {
      const e = matrix.clone().multiply(m.matrix).elements;
      const position = m.geometry.getAttribute('position');
      for (let k = 0; k < position.count; k++) {
        const y = e[1] * position.getX(k) + e[5] * position.getY(k) + e[9] * position.getZ(k) + e[13];
        if (y > low) low = y;
      }
    }
    return low;
  }

  // The shapes the ground is tested with: on a train layout, those its pairs with the track are
  // (see layoutPairs), as the table is a part of what stands with the track.
  private get ground(): Shape[] {
    return this.wide ?? this.shapes;
  }

  // How low a part comes as it turns once round `axle` (a point and a way, in the part's own coordinates),
  // placed as `matrix` says: each of its points goes round at its own distance from the axle.
  private lowestTurned(part: number, matrix: Matrix4, axle: { at: Vector3; way: Vector3 }): number {
    let rounds = this.rounds.get(part);
    if (!rounds) {
      const seen = new Map<string, [number, number]>();
      const v = new Vector3();
      for (const m of this.ground[part].meshes) {
        const position = m.geometry.getAttribute('position');
        for (let k = 0; k < position.count; k++) {
          v.fromBufferAttribute(position, k).applyMatrix4(m.matrix).sub(axle.at);
          const along = v.dot(axle.way);
          const off = Math.sqrt(Math.max(0, v.lengthSq() - along * along));
          const key = along.toFixed(3);
          if (off > (seen.get(key)?.[1] ?? -1)) seen.set(key, [along, off]);
        }
      }
      this.rounds.set(part, (rounds = [...seen.values()]));
    }
    const at = axle.at.clone().applyMatrix4(matrix).y;
    const lean = axle.way.clone().transformDirection(matrix).y;
    const across = Math.sqrt(Math.max(0, 1 - lean * lean));
    let low = -Infinity;
    for (const [along, off] of rounds) low = Math.max(low, at + along * lean + off * across);
    return low;
  }

  // Part i's box in its body's frame (see watch), grown by FRAME_SLACK.
  private bodyBox(i: number): Box3 {
    let box = this.inFrame[i];
    if (!box) {
      const frame = this.framed[this.frameOf.get(this.bodyOf[i])!];
      box = this.shapes[i].box.clone().applyMatrix4(frame.clone().invert().multiply(this.framed[i]));
      if (!box.isEmpty()) box.expandByScalar(FRAME_SLACK);
      this.inFrame[i] = box;
    }
    return box;
  }

  // The first pair of watched parts that now overlap, or null if none do: of the groups in order,
  // the first pair, by its first part and then its second, whose boxes meet and whose meshes
  // overlap. A group whose bodies haven't moved against each other since it was last found clear
  // is passed over. The pairs worth testing are found through one body's tree of boxes in its
  // own frame (made once, see Side), the other body's boxes moved into that frame, so that
  // no box is made anew for a part that can't meet the other body (decision 379's step 4: on the
  // 42100 the boxes and pairs took over half a function's check, the meshes' own test 2%). A pair
  // the search leaves out has boxes apart in that frame, so its meshes can't overlap: the answer is
  // the one every pair tested in order gives. (A body's tree holds parts whose pair with the one asked
  // for isn't watched: those are left out by `skip`, as the parts that come before it are.)
  // A body's box, from its parts' boxes in its frame as watch took them (so the same whenever it is made).
  private sideOf(body: number): Side {
    let side = this.sides.get(body);
    if (!side) {
      side = { parts: this.partsOn.get(body)!, box: new Box3(), tree: null };
      for (const i of side.parts) side.box.union(this.bodyBox(i));
      this.sides.set(body, side);
    }
    return side;
  }
  private treeOf(side: Side): BoxTree {
    return (side.tree ??= new BoxTree(side.parts, side.parts.map((i) => this.bodyBox(i))));
  }

  // Builds what check builds when first asked (each body's box and search tree, see sideOf), for up to
  // `budget` ms: whether all is built. The page calls it in its idle time once the pairs to watch are
  // known, so that the first drag's first step does not pay for it (decision 640). Nothing it builds
  // differs from what check would build. `first`: a body built before the others (the one under the
  // pointer, which the press most likely to come will drag).
  prepare(budget: number, first = -1): boolean {
    if (this.waiting) return false;
    const end = performance.now() + budget;
    const bodies = [...this.partsOn.keys()];
    let some = false; // at least one is built each time, however little the budget
    for (const body of this.partsOn.has(first) ? [first, ...bodies] : bodies) {
      if (this.sides.get(body)?.tree) continue;
      if (some && performance.now() > end) return false;
      this.treeOf(this.sideOf(body));
      some = true;
    }
    return true;
  }

  // Where each body stood (its frame's part, see frameOf) when a check last found nothing in contact,
  // turned round; and how many groups' relative places checks have worked out.
  private clearAt: Map<number, Matrix4> | null = null;
  placed = 0;

  // The clear distances kept (Erik's word of 26 December 2026, after a look at Kinebrick Studio's code):
  // what a check finds apart is passed over until it may have moved that far.
  //
  // For a group, how far apart its two sides' boxes were. Until its two bodies may have gone that far
  // against each other no part of one can meet a part of the other, and passing it over takes two sums and
  // a comparison; working out how the two sit to each other and testing their boxes was three quarters of
  // a check (on the 42100 with a track spinning, 6,275 groups a step, the boxes of 71 of them meeting).
  // How far a body has gone (`went`, in LDU, by its place in `bodies`): at each check that finds nothing
  // in contact, the most that any point of its parts can have moved since the one before is added (see
  // goneSince). It is measured against the motion that most bodies made, which changes no distance between
  // them: a car's chassis rolling along uses nothing up. Two bodies' distance shrinks by no more than
  // their two sums grow. `until`: the two sums together at which a group must be looked at again, by its
  // place in `groups`; -Infinity where its boxes met.
  //
  // For two parts whose boxes meet, how far apart their shapes were at least (see apartAtLeast), and how
  // the second sat to the first then (`clear`, by the pair's number): while no point of the second can
  // have moved that far from where it was then, the first's coordinates being held, the shapes don't meet.
  //
  // The answers are those of a check that passes nothing over (tests/clear-distance.test.ts, and
  // scripts/perf/clear-distance.ts over the sets' functions). `keepDistances` false leaves both out, for
  // that comparison.
  keepDistances = true;
  private bodies: number[] = [];
  private went = new Float64Array(0);
  private until = new Float64Array(0);
  // Each group's two bodies, by their places in `bodies`.
  private sideOfA = new Int32Array(0);
  private sideOfB = new Int32Array(0);
  // The box round all of each body's parts, in its frame (see middleAndHalf), NaN for a body with no
  // shape; and its frame's leastStretch.
  private reach = new Float64Array(0);
  private stretch = new Float64Array(0);
  // Where each body stood at the last check that found nothing in contact (see clearAt, its inverse).
  private stoodClear: Matrix4[] = [];
  private clear = new Map<number, { apart: number; sat: ArrayLike<number> }>();
  // Each part's box (see middleAndHalf) once asked for.
  private boxNumbers: (number[] | undefined)[] = [];

  // Makes what is kept for the groups afresh, for those just worked out (see watch): nothing known yet.
  // (Two parts' shapes are as far apart however the mechanism is read, so what is kept of them stays.)
  private forgetDistances() {
    this.bodies = [...this.frameOf.keys()];
    const at = new Map(this.bodies.map((b, k) => [b, k]));
    this.went = new Float64Array(this.bodies.length);
    this.until = new Float64Array(this.groups.length).fill(-Infinity);
    this.sideOfA = Int32Array.from(this.groups, (g) => at.get(this.bodyOf[g.a])!);
    this.sideOfB = Int32Array.from(this.groups, (g) => at.get(this.bodyOf[g.b])!);
    this.reach = new Float64Array(0);
    this.stoodClear = [];
  }

  private measureReach() {
    const boxes = this.bodies.map(() => new Box3());
    const at = new Map(this.bodies.map((b, k) => [b, k]));
    for (let i = 0; i < this.shapes.length; i++) boxes[at.get(this.bodyOf[i])!].union(this.bodyBox(i));
    this.reach = Float64Array.from(boxes.flatMap((box) => (box.isEmpty() ? new Array<number>(6).fill(NaN) : middleAndHalf(box))));
    this.stretch = Float64Array.from(this.bodies, (b) => leastStretch(this.framed[this.frameOf.get(b)!]));
  }

  // How far each body has gone in all, were `partMatrices` a check that found nothing in contact: what
  // it had gone by the last such check, and the most any point of its parts can have moved since against
  // the motion most bodies made.
  private goneSince(partMatrices: Matrix4[], together: Map<number, number>): Float64Array<ArrayBuffer> {
    if (!this.reach.length) this.measureReach();
    const counts: number[] = [];
    for (const k of together.values()) counts[k] = (counts[k] ?? 0) + 1;
    let most = 0;
    for (let k = 1; k < counts.length; k++) if (counts[k] > counts[most]) most = k;
    const one = this.bodies.findIndex((b) => together.get(b) === most);
    const shared = partMatrices[this.frameOf.get(this.bodies[one])!].clone().multiply(this.clearAt!.get(this.bodies[one])!);
    const carried = new Matrix4();
    const gone = this.went.slice();
    for (let k = 0; k < gone.length; k++) {
      if (k === one || Number.isNaN(this.reach[6 * k])) continue;
      gone[k] += mostMoved(carried.multiplyMatrices(shared, this.stoodClear[k]).elements, partMatrices[this.frameOf.get(this.bodies[k])!].elements, this.reach, 6 * k);
    }
    return gone;
  }

  // Whether two parts' shapes can't meet, by how far apart they were and how little the second has moved
  // against the first since, or by how far apart they are now, kept then; `bToA`: how the second sits.
  private standApart(a: number, b: number, key: number, bToA: Matrix4): boolean {
    const kept = this.clear.get(key);
    const box = (this.boxNumbers[b] ??= middleAndHalf(this.shapes[b].box));
    if (kept && mostMoved(kept.sat, bToA.elements, box, 0) < kept.apart) return true;
    let apart = LOOK;
    for (const ma of this.shapes[a].meshes) {
      const stretch = leastStretch(ma.matrix);
      if (!stretch) return false;
      const toMesh = ma.matrix.clone().invert().multiply(bToA);
      for (const mb of this.shapes[b].meshes) {
        apart = Math.min(apart, stretch * apartAtLeast(plainTree(ma.bvh), plainTree(mb.bvh), toMesh.clone().multiply(mb.matrix).elements, apart / stretch));
        if (!apart) {
          this.clear.delete(key);
          return false;
        }
      }
    }
    this.clear.set(key, { apart: apart - APART_SLACK, sat: bToA.elements });
    return apart > APART_SLACK;
  }

  // Which bodies have moved together since a check last found nothing in contact: a number for each,
  // the same for two that made the same movement (to TOGETHER). How such two sit to each other hasn't
  // changed. Null before the first such check.
  private movedTogether(partMatrices: Matrix4[]): Map<number, number> | null {
    if (!this.clearAt) return null;
    const movements: Matrix4[] = [];
    const of = new Map<number, number>();
    for (const [body, was] of this.clearAt) {
      const moved = partMatrices[this.frameOf.get(body)!].clone().multiply(was);
      let k = movements.findIndex((m) => sameMatrix(m, moved, TOGETHER));
      if (k < 0) k = movements.push(moved) - 1;
      of.set(body, k);
    }
    return of;
  }

  // The first pair of watched parts that overlap, placed as `partMatrices` says, or null. Two bodies
  // that moved together since a check last found nothing are passed over without working out how
  // they sit to each other: a drag moves few of a big model's bodies apart (a push on the 8110's axle,
  // some 40 joints of 728), and working that out for all its 231,000 pairs was most of a check.
  // `movedBy`: see stood.
  check(partMatrices: Matrix4[], movedBy: Vector3 | null = null): [number, number] | null {
    partMatrices = this.stood(partMatrices, movedBy);
    const passes = (i: number) => this.ignored.has(i) && !this.obstacles.has(i);
    const together = this.movedTogether(partMatrices);
    const gone = this.keepDistances && together && this.groups.length ? this.goneSince(partMatrices, together) : null;
    const { until, sideOfA, sideOfB } = this;
    // The groups found with their boxes apart here, and by how much.
    const parted: number[] = [];
    const by: number[] = [];
    // Each part's box in model coordinates, worked out when first needed.
    const boxes: (Box3 | undefined)[] = [];
    const boxOf = (i: number) => (boxes[i] ??= this.shapes[i].box.clone().applyMatrix4(partMatrices[i]));
    const inverses: (Matrix4 | undefined)[] = [];
    const inverseOf = (i: number) => (inverses[i] ??= partMatrices[i].clone().invert());
    const n = this.shapes.length;
    const found: number[] = [];
    let hit: [number, number] | null = null;
    search: for (let g = 0; g < this.groups.length; g++) {
      if (gone && gone[sideOfA[g]] + gone[sideOfB[g]] < until[g]) continue;
      const group = this.groups[g];
      if (together && group.lastClear && together.get(this.bodyOf[group.a]) === together.get(this.bodyOf[group.b])) continue;
      this.placed++;
      let brushed = false; // whether a pair let by overlaps here
      const relative = partMatrices[group.a].clone().invert().multiply(partMatrices[group.b]);
      if (group.lastClear && sameMatrix(group.lastClear, relative)) continue;
      const [onA, onB] = [this.sideOf(this.bodyOf[group.a]), this.sideOf(this.bodyOf[group.b])];
      // B's frame -> A's frame, from the two bodies' frames as placed now.
      const frameA = partMatrices[this.frameOf.get(this.bodyOf[group.a])!];
      const frameB = partMatrices[this.frameOf.get(this.bodyOf[group.b])!];
      const bToA = frameA.clone().invert().multiply(frameB);
      const sideB = onB.box.clone().applyMatrix4(bToA);
      if (!sideB.intersectsBox(onA.box)) {
        parted.push(g);
        by.push(boxesApart(sideB, onA.box));
      } else {
        until[g] = -Infinity;
        // The pairs whose boxes meet in the tree's frame, as numbers a * n + b.
        found.length = 0;
        // The larger side's tree is asked for each part watched on the other.
        const treeOnA = group.onA.length >= group.onB.length;
        const tree = this.treeOf(treeOnA ? onA : onB);
        const toTree = treeOnA ? bToA : bToA.clone().invert();
        const met: number[] = [];
        for (const q of treeOnA ? group.onB : group.onA) {
          const box = this.bodyBox(q);
          if (box.isEmpty()) continue;
          met.length = 0;
          tree.query(box.clone().applyMatrix4(toTree), met);
          for (const t of met) {
            const [a, b] = treeOnA ? [t, q] : [q, t];
            if (b <= a || this.skip.has(a * n + b) || this.round.get(a * n + b) || passes(a) || passes(b)) continue;
            found.push(a * n + b);
          }
        }
        found.sort((x, y) => x - y);
        for (const key of found) {
          const a = Math.floor(key / n);
          const b = key % n;
          if (!boxOf(a).intersectsBox(boxOf(b))) continue;
          if (this.keepDistances && this.standApart(a, b, key, inverseOf(a).clone().multiply(partMatrices[b]))) continue;
          if (!this.overlap(a, b, partMatrices)) continue;
          // Flush, they touch as good as anywhere near here, so the bodies are not taken for clear of each other.
          if (!this.deeperThan(this.letBy.has(key) ? GRAZE_DEEP : FLUSH, a, b, partMatrices)) brushed = true;
          else if (!this.goesRound(a, b)) {
            hit = [a, b];
            break search;
          }
        }
      }
      group.lastClear = brushed ? null : relative;
    }
    if (!hit) {
      // (A body that hasn't moved since the last keeps what was worked out for it.)
      const [was, stood] = [this.clearAt, this.stoodClear];
      this.clearAt = new Map();
      this.stoodClear = [];
      let k = 0;
      for (const [body, part] of this.frameOf) {
        const now = partMatrices[part];
        const still = was !== null && stood[k] !== undefined && stood[k].equals(now);
        this.clearAt.set(body, still ? was.get(body)! : now.clone().invert());
        this.stoodClear.push(still ? stood[k] : now.clone());
        k++;
      }
      if (gone) this.went = gone;
    }
    if (this.keepDistances) this.keepApart(parted, by, hit ? gone : this.went, hit !== null);
    return hit;
  }

  // Keeps how far apart the boxes of these groups are, as the sum at which each must be looked at again
  // (see until). `gone`: how far each body had gone where they were found so. After a check that found a
  // contact, what the bodies have gone is next measured from where they stood before it, so what they had
  // gone from there comes off twice: once as gone, and once for the way back.
  private keepApart(groups: number[], by: number[], gone: Float64Array<ArrayBuffer> | null, turnedBack: boolean) {
    if (!gone || !groups.length) return; // no check has found the model clear yet: nothing to measure from
    if (!this.reach.length) this.measureReach();
    groups.forEach((g, k) => {
      const [a, b] = [this.sideOfA[g], this.sideOfB[g]];
      const at = gone[a] + gone[b];
      const left = by[k] * this.stretch[a] - APART_SLACK;
      const until = turnedBack ? 2 * (this.went[a] + this.went[b]) - at + left : at + left;
      this.until[g] = Number.isNaN(until) ? -Infinity : until;
    });
  }

  // What a turn asks to tell a contact it only brushes from one that stops it (see Kinematics.brushesPast):
  // lets a pair by or holds it again, says whether the two overlap where the parts are now, and forgets those
  // let by that have come clear. `now` places the parts, `movedBy` as in check.
  grazes(now: () => Matrix4[], movedBy: () => Vector3 | null): Omit<Grazes, 'stands'> {
    const n = this.shapes.length;
    const overlaps = (a: number, b: number, at: Matrix4[]) => this.shapes[a].box.clone().applyMatrix4(at[a]).intersectsBox(this.shapes[b].box.clone().applyMatrix4(at[b])) && this.overlap(a, b, at) && this.deeperThan(FLUSH, a, b, at);
    return {
      let: (a, b) => void this.letBy.add(pairNumber(a, b, n)),
      hold: (a, b) => void this.letBy.delete(pairNumber(a, b, n)),
      isLet: (a, b) => this.letBy.has(pairNumber(a, b, n)),
      overlap: (a, b) => overlaps(a, b, this.stood(now(), movedBy())),
      deeper: (by, a, b) => {
        const at = this.stood(now(), movedBy());
        return overlaps(a, b, at) && this.deeperThan(by, a, b, at);
      },
      forgetClear: () => {
        if (!this.letBy.size) return;
        const at = this.stood(now(), movedBy());
        for (const key of this.letBy) if (!overlaps(Math.floor(key / n), key % n, at)) this.letBy.delete(key);
      },
    };
  }

  // Whether two parts that overlap touch as a ring in pieces turns under what runs on it: one of them touches,
  // as built, a part like the other, a turn about a joint's line brings that one to where the other is, and at
  // every angle between the contact holds, never more than ROUND_DEEP deep. Then the other may be touched as
  // well as the one that was built there. The 42112 Concrete Mixer Truck's drum runs on four rollers, and
  // its ring is two like halves: each roller touches one as built, and stopped the drum where the other came
  // round, a hair further in. Both conditions are needed. A blade or a tooth comes round to the same place with
  // nothing touched on the way, and solid beams may go through each other all the way. Asked only of a
  // contact that would stop a turn, and once: the answer is about the parts as built.
  private goesRound(a: number, b: number): boolean {
    const key = pairNumber(a, b, this.shapes.length);
    let known = this.round.get(key);
    if (known === undefined) this.round.set(key, (known = !this.atObstacle(a, b) && (this.runsOn(a, b) || this.runsOn(b, a))));
    return known;
  }
  private runsOn(a: number, c: number): boolean {
    if (!this.like || !this.nearAsLoaded) return false;
    const { names, lines, built } = this.like;
    for (let b = 0; b < names.length; b++) {
      if (b === a || b === c || names[b] !== names[c] || !this.nearAsLoaded.has(pairNumber(a, b, names.length))) continue;
      const turn = built[c].clone().multiply(built[b].clone().invert());
      if (turn.determinant() < 0) continue;
      const q = new Quaternion().setFromRotationMatrix(turn);
      const angle = 2 * Math.acos(Math.min(1, Math.abs(q.w)));
      if (angle < ROUND_STEP) continue;
      const way = new Vector3(q.x, q.y, q.z).normalize().multiplyScalar(q.w < 0 ? -1 : 1);
      const line = lines.find((l) => Math.abs(l.way.dot(way)) > 0.9998 && l.at.clone().applyMatrix4(turn).distanceTo(l.at) < 0.5);
      if (!line) continue;
      // Turned back until c stands where b was built, or on the other way round to there.
      const back = -angle * Math.sign(line.way.dot(way));
      if (this.holdsAlong(a, [b, c], line, back) || this.holdsAlong(a, [b, c], line, back - Math.sign(back) * 2 * Math.PI)) return true;
    }
    return false;
  }
  // Whether part a touches one of `like` at every angle as they turn `by` radians about `line` from as built,
  // and is never more than ROUND_DEEP into either.
  private holdsAlong(a: number, like: number[], line: { at: Vector3; way: Vector3 }, by: number): boolean {
    const { built } = this.like!;
    const steps = Math.ceil(Math.abs(by) / ROUND_STEP);
    const there = new Matrix4().makeTranslation(line.at);
    const back = new Matrix4().makeTranslation(line.at.clone().negate());
    for (let k = 0; k <= steps; k++) {
      const turned = there.clone().multiply(new Matrix4().makeRotationAxis(line.way, (by * k) / steps)).multiply(back);
      const at = built.slice();
      for (const x of like) at[x] = turned.clone().multiply(built[x]);
      let touches = false;
      for (const x of like) {
        if (this.overlap(a, x, at)) {
          if (this.deeperThan(ROUND_DEEP, a, x, at)) return false;
          touches = true;
        } else touches ||= this.nearNow(a, x, at);
      }
      if (!touches) return false;
    }
    return true;
  }

  // Whether two parts that overlap are more than `by` LDU into each other: whether they still overlap with the
  // second moved that far along either part's own axes, either way. The two triangles last found to cross are
  // tried first: where they still do, the parts overlap there too, and need not be searched (each search 30 to
  // 60 microseconds, twelve for each contact that stops a step).
  private deeperThan(by: number, a: number, b: number, partMatrices: Matrix4[]): boolean {
    const [placeA, placeB] = [partMatrices[a], partMatrices[b]];
    const known = this.crossing?.placeA === placeA && this.crossing.placeB === placeB ? [this.crossing] : [];
    for (const m of [placeA, placeB]) {
      for (let k = 0; k < 3; k++) {
        const along = new Vector3().setFromMatrixColumn(m, k).setLength(by);
        for (const d of [along, along.clone().negate()]) {
          if (known.some((c) => this.crossesMoved(c, d))) continue;
          const moved = partMatrices.slice();
          moved[b] = new Matrix4().makeTranslation(d).multiply(placeB);
          if (!this.overlap(a, b, moved)) return false;
          const found = this.crossing!;
          const back = found.toMesh(d).negate();
          for (const corner of found.ofB) corner.add(back);
          known.push(found);
        }
      }
    }
    return true;
  }

  // Whether two parts stand in each other, so that the stop would trap the model there if they were watched. Not where
  // they only lie flush: check lets those go on, so a control may end so at its stop, and read afresh there and left
  // out, the pair stopped it no more (the 8841's steering gear p683 went 0.28 radian on, 6 times of 120, the 8416's
  // knob p670 0.25, 4 times).
  private standsIn(a: number, b: number, partMatrices: Matrix4[]): boolean {
    return this.overlap(a, b, partMatrices) && this.deeperThan(FLUSH, a, b, partMatrices);
  }

  // The two triangles that the last overlap was found by.
  private crossing: Crossing | null = null;
  private triangles = [new ExtendedTriangle(), new ExtendedTriangle()];
  // Whether two such triangles cross with the second part moved by `d`.
  private crossesMoved(crossing: Crossing, d: Vector3): boolean {
    const by = crossing.toMesh(d);
    const [ofB, ofA] = this.triangles;
    (['a', 'b', 'c'] as const).forEach((corner, i) => {
      ofB[corner].addVectors(crossing.ofB[i], by);
      ofA[corner].copy(crossing.ofA[i]);
    });
    ofB.needsUpdate = ofA.needsUpdate = true;
    return ofB.intersectsTriangle(ofA);
  }

  // Whether two parts' meshes overlap, placed as `partMatrices` says.
  // (The caller has already checked their boxes meet.)
  private overlap(a: number, b: number, partMatrices: Matrix4[]): boolean {
    // b's coordinates -> a's coordinates
    const bToA = partMatrices[a].clone().invert().multiply(partMatrices[b]);
    const [sa, sb] = this.pair(a, b);
    for (const ma of sa.meshes) {
      const aMeshInverse = ma.matrix.clone().invert();
      for (const mb of sb.meshes) {
        // mb's mesh -> b's part -> a's part -> ma's mesh
        const toA = aMeshInverse.clone().multiply(bToA).multiply(mb.matrix);
        if (!ma.bvh.intersectsGeometry(mb.geometry, toA)) continue;
        // (Each mesh has its tree, so the library hands b's triangle over first, in the frame of a's mesh.)
        const [ofB, ofA] = lastCrossed!.map((t) => [t.a.clone(), t.b.clone(), t.c.clone()]);
        const turned = new Matrix4().multiplyMatrices(partMatrices[a], ma.matrix).setPosition(0, 0, 0).invert();
        this.crossing = { placeA: partMatrices[a], placeB: partMatrices[b], ofA, ofB, toMesh: (d) => d.clone().applyMatrix4(turned) };
        return true;
      }
    }
    return false;
  }
}

// Two triangles of two parts that cross (see Collisions.overlap): their corners in the frame of the first part's
// mesh, where the two parts were, and a shift of the model's frame in that frame.
interface Crossing {
  placeA: Matrix4;
  placeB: Matrix4;
  ofA: Vector3[];
  ofB: Vector3[];
  toMesh: (d: Vector3) => Vector3;
}

// How far out two shapes' distance is looked for (see standApart), in LDU, and how much is taken off every
// distance kept for the rounding of what it is worked out from.
const LOOK = 20;
const APART_SLACK = 1e-3;

// How far apart two boxes that don't meet are.
function boxesApart(a: Box3, b: Box3): number {
  const x = Math.max(0, a.min.x - b.max.x, b.min.x - a.max.x);
  const y = Math.max(0, a.min.y - b.max.y, b.min.y - a.max.y);
  const z = Math.max(0, a.min.z - b.max.z, b.min.z - a.max.z);
  return Math.sqrt(x * x + y * y + z * z);
}

// For each part of a body that turns on one joint only: the other parts of that body that a turn about
// the joint's axis brings to where it is, being the same shape (the same box round them).
function alikeRound(mech: { joints: Joint[]; bodyOf: number[] }, matrices: Matrix4[], boxes: Box3[]): Map<number, number[]> {
  const alike = new Map<number, number[]>();
  const jointsOf = new Map<number, Joint[]>();
  for (const j of mech.joints) for (const b of [j.bodyA, j.bodyB]) jointsOf.set(b, [...(jointsOf.get(b) ?? []), j]);
  const partsOf = new Map<number, number[]>();
  mech.bodyOf.forEach((b, p) => {
    if (b !== 0 && jointsOf.get(b)?.length === 1 && jointsOf.get(b)![0].kind === 'revolute' && !boxes[p].isEmpty()) partsOf.set(b, [...(partsOf.get(b) ?? []), p]);
  });
  const close = (a: Vector3, b: Vector3, by: number) => a.distanceTo(b) < by;
  for (const [body, parts] of partsOf) {
    const { from, to } = jointsOf.get(body)![0];
    const along = to.clone().sub(from).normalize();
    for (const a of parts) {
      const back = matrices[a].clone().invert();
      for (const b of parts) {
        if (a === b || !close(boxes[a].min, boxes[b].min, 0.01) || !close(boxes[a].max, boxes[b].max, 0.01)) continue;
        // What brings a to b is a turn about the axis if it leaves the axis where it is.
        const turn = matrices[b].clone().multiply(back);
        if (!close(from.clone().applyMatrix4(turn), from, 0.2) || !close(along.clone().transformDirection(turn), along, 0.01)) continue;
        alike.set(a, [...(alike.get(a) ?? []), b]);
      }
    }
  }
  return alike;
}

// The number of the obstacles' own body (see Collisions.obstacles): no body of a mechanism has it.
const OBSTACLE = -1;

// How alike the movements of two bodies are that moved together (see Collisions.movedTogether). Finer
// than sameMatrix's own measure, as each check without contact starts from where the last one ended.
const TOGETHER = 1e-10;

function sameMatrix(a: Matrix4, b: Matrix4, by = 1e-9): boolean {
  for (let i = 0; i < 16; i++) if (Math.abs(a.elements[i] - b.elements[i]) > by) return false;
  return true;
}
