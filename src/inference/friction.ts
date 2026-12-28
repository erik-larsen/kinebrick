// Friction pins freed on demand. A model is built with its friction pins held rigid, unless they
// are the only way it can move (see inferMechanism). Where that leaves a control, or a part the
// user grabs, with no motion at all, the pins that hold it are freed: the fewest of those that
// turn in the motions that move it in a build of the model with every friction pin free.

import type { Vector3 } from 'three';
import { Kinematics } from '../kinematics.ts';
import { mixes, nullSpace } from '../linalg.ts';
import { pinOf } from './pins.ts';
import { type Mechanism, motorOutput } from '../mechanism.ts';

// Whether the check frees the friction pins of controls with no motion (on; off with
// KINEBRICK_FREE_PINS=0, for measuring).
export const FREE_PINS = typeof process === 'undefined' || process.env?.KINEBRICK_FREE_PINS !== '0';

// How much two bodies' speeds may differ in a motion (scaled so its largest speed is 1) and still
// count as moving together.
const TOGETHER = 1e-6;
// How near two friction pins' axes may pass and count as one line, one hinge (see pinsFor), in
// LDU: a pin's axis as read is its hole's, to well under this.
const LINE_NEAR = 0.5;

// The friction pins to free so that `part` can move. In `allFree` (the model built with every
// friction pin free), the motions that move the part against what it turns in are found; then
// the pins that turn in them are held again one by one, those farthest from the part (in joints)
// first, each kept held if the part can still move. The pins left are those it can't move
// without: a motion that moves the part and turns them, and no other friction pin. A motor named
// as the part is taken by its output, as the check works it. Pins are parts, as fixPins knows
// them (a connection's male part); none if no motion moves the part even with every pin free.
// The parts `heldStill` stand still meanwhile, so no motion that moves them counts. Nor, where there
// is another, does one that turns a worm from its gear's side, which locks (see wormsLocked): the 8289's
// side gear, asked without that, raised no ladder but slewed it, and no pin was named for it.
export function pinsToFree(allFree: Mechanism, part: number, heldStill: number[] = []): number[] {
  const kin = new Kinematics(allFree);
  kin.frozen = new Set(heldStill.map((p) => allFree.bodyOf[p]));
  const body = bodyToMove(allFree, part);
  const link = kin.parentLink(body);
  if (!freeWithEveryPin(allFree, part) || !link) return [];
  const against = pastHeadPins(allFree, kin, body, link.parent);
  return pinsFor(allFree, kin, body, (m) => apart(m, body, against), wormsLocked(allFree, kin, body));
}

// Whether `part` moves only by turning a worm from its gear's side, which locks: with every such worm
// still, no motion of the model as `kin` has it moves the part against what it turns in.
export function onlyAgainstWorm(mech: Mechanism, kin: Kinematics, part: number): boolean {
  const body = bodyToMove(mech, part);
  const parent = kin.parentLink(body)?.parent;
  if (parent === undefined) return false;
  const worms = wormsLocked(mech, kin, body);
  if (!worms.length) return false;
  const motions = kin.freeMotions().map(scaled);
  return motions.some((m) => apart(m, body, parent)) && !wormsStill(motions, worms).some((m) => apart(m, body, parent));
}

// The motions, among mixes of `motions`, in which these worms stand still.
function wormsStill(motions: number[][], worms: [number, number][]): number[][] {
  const rows = worms.flatMap(([a, b]) => [0, 1, 2, 3, 4, 5].map((k) => motions.map((m) => m[6 * a + k] - m[6 * b + k])));
  return mixes(motions, nullSpace(rows, motions.length)).map(scaled);
}

// For each worm that a drag of `body` could only turn from its gear's side, which locks (see
// Kinematics.wormsAgainst): the worm, and what it is held still against.
function wormsLocked(mech: Mechanism, kin: Kinematics, body: number): [number, number][] {
  const locked: [number, number][] = [];
  for (const mesh of mech.meshes) {
    if (mesh.kind !== 'worm') continue;
    const worm = mech.gears[mesh.gearA].body;
    const joint = kin.wormJoint(worm) ?? kin.parentLink(worm)?.joint;
    if (joint === undefined || kin.gearedTo(worm, true).has(body)) continue;
    locked.push([mech.joints[joint].bodyA, mech.joints[joint].bodyB]);
  }
  return locked;
}

// What `body` is to move against: `parent`, but where it is held still against that by way of a
// friction pin with a hole across its head, the first body further up that it can move against. Such
// a pin (see fixPins) is a body of its own in `allFree`, between the part it is pushed into and the
// pin or axle through its head. The 42109's bonnet hangs on two of them and swings with both, on the
// line through their heads, still against each; a beam of the 42123's door is held to it by a pin and
// by one of them, and swings with the door.
function pastHeadPins(mech: Mechanism, kin: Kinematics, body: number, parent: number): number {
  const onlyPin = (b: number) => b !== 0 && mech.bodies[b].parts.every((p) => mech.roles[p] === 'friction pin');
  if (!mech.joints.some((j) => (j.bodyA === body && onlyPin(j.bodyB)) || (j.bodyB === body && onlyPin(j.bodyA)))) return parent;
  const motions = kin.freeMotions().map(scaled);
  for (let b = parent; ; ) {
    if (motions.some((m) => apart(m, body, b))) return b;
    const up = kin.parentLink(b);
    if (!up) return parent;
    b = up.parent;
  }
}

// Whether `part` has a joint to turn on in `allFree` (the model built with every friction pin
// free): it isn't in the frame there. Where it has none, no friction pin is freed for it, by
// pinsToFree or by trying pins in the model as read (see pinsByTrial): with every pin free it
// still sits in the frame, so a pin that let it move could only let a larger body, with the part
// in it, swing on that pin, and the part would never move against what it sits in (the 42080
// Forest Machine's two knobs: the pin found, p348, joins the machine's two halves). Decision 166
// of 2026-11-17. A motor is taken by its output, as pinsToFree takes it.
export function freeWithEveryPin(allFree: Mechanism, part: number): boolean {
  const body = bodyToMove(allFree, part);
  return body !== 0 && new Kinematics(allFree).parentLink(body) !== null;
}

const bodyToMove = (mech: Mechanism, part: number) => (mech.roles[part] === 'motor' ? motorOutput(mech, part) : mech.bodyOf[part]);

// The friction pins to free so that a slide can slide: a linear actuator's piston in its
// housing, a shock absorber's rod in its cylinder (see inferMechanism). As pinsToFree, but the
// motions wanted are those in which the two parts slide apart along the slide's axis (`axis`, at
// `at`), not any in which the part moves.
export function pinsToSlide(allFree: Mechanism, partA: number, partB: number, at: Vector3, axis: Vector3): number[] {
  const kin = new Kinematics(allFree);
  const [a, b] = [allFree.bodyOf[partA], allFree.bodyOf[partB]];
  if (a === b) return [];
  return pinsFor(allFree, kin, a, (m) => Math.abs(kin.pointVelocity(m, a, at).sub(kin.pointVelocity(m, b, at)).dot(axis)) > TOGETHER);
}

// A motion scaled so that its largest speed is 1.
const scaled = (m: number[]) => {
  const most = Math.max(...m.map(Math.abs));
  return most > 0 ? m.map((x) => x / most) : m;
};

const apart = (m: number[], a: number, b: number) => [0, 1, 2, 3, 4, 5].some((k) => Math.abs(m[6 * a + k] - m[6 * b + k]) > TOGETHER);

// The fewest friction pins, among those turning in the motions in which `moves` holds, without
// which it holds in none; `body` is where the motion is wanted, from which pins are counted near
// or far (see pinsToFree).
function pinsFor(allFree: Mechanism, kin: Kinematics, body: number, movesPart: (m: number[]) => boolean, worms: [number, number][] = []): number[] {
  let motions = kin.freeMotions().map(scaled);
  if (!motions.some(movesPart)) return [];
  // Only the motions in which these worms stand still, if any of those moves the part.
  if (worms.length) {
    const still = wormsStill(motions, worms);
    if (still.some(movesPart)) motions = still;
  }

  // Each friction pin, with the pairs of bodies it joins (a pin may sit in more than one hole).
  // A fit is named by the part that frees it, as the reading has it (see pinOf): a friction pin's
  // own part, and for a bar in a clip the clip's part. Named by the bar's part, a clip fit was
  // never freed: the reading looks for the clip's (a coach door on two clips got its two bars'
  // parts, which freed nothing, and stood until the search by trial found the clips).
  // A motor's output turns stiffly too, but it is the motor's gearbox that holds it, not a pin
  // to free: freeing it would let the drag turn the motor (the 42109's steering).
  const pins = new Map<number, [number, number][]>();
  for (const c of allFree.connections) {
    if (!c.stiff || c.motor) continue;
    const [a, b] = [allFree.bodyOf[c.male], allFree.bodyOf[c.female]];
    if (a === b) continue;
    const pin = pinOf(c);
    if (!pins.has(pin)) pins.set(pin, []);
    pins.get(pin)!.push([a, b]);
  }
  const turns = (m: number[], pin: number) => pins.get(pin)!.some(([a, b]) => apart(m, a, b));
  const turning = [...pins.keys()].filter((p) => motions.some((m) => movesPart(m) && turns(m, p)));

  // How many joints each body is from the part's.
  const hops = new Map<number, number>([[body, 0]]);
  for (let front = [body]; front.length; ) {
    const next: number[] = [];
    for (const j of allFree.joints) {
      for (const [from, to] of [[j.bodyA, j.bodyB], [j.bodyB, j.bodyA]]) {
        if (front.includes(from) && !hops.has(to)) {
          hops.set(to, hops.get(from)! + 1);
          next.push(to);
        }
      }
    }
    front = next;
  }
  const away = (pin: number) => Math.min(...pins.get(pin)!.flat().map((b) => hops.get(b) ?? Infinity));
  const order = [...turning].sort((x, y) => away(y) - away(x) || y - x);

  // Friction pins on one axis line are one hinge (the two sides of a pivot): they are held again, or
  // left free, together. One at a time, holding either of two such pins let the slide go on through
  // the other, so whichever came first was held, and which that was turned on unrelated parts: the
  // 8258's upper boom pivot (p2193 and p2203, at x -139, y -851) kept p2193 free and held p2203 as
  // read with its hidden lines, and the other way with any one of them left out; with p2203 held,
  // the part beside it (p2205) was fused to the boom and its motor's drive jammed.
  const lineOf = new Map<number, { at: Vector3; way: Vector3 }>();
  for (const c of allFree.connections) {
    if (!c.stiff || c.motor || !pins.has(c.male) || lineOf.has(c.male) || c.from.distanceTo(c.to) < 1e-6) continue;
    // Friction pins only: a valve's lever turns stiffly on its casing too (see holdLevers), on the
    // line of the valve's rotor, and is not a pin to free with it (the 42080's boom knob).
    if (allFree.roles[c.male] !== 'friction pin') continue;
    lineOf.set(c.male, { at: c.from.clone(), way: c.to.clone().sub(c.from).normalize() });
  }
  const sameLine = (p: number, q: number) => {
    const [a, b] = [lineOf.get(p), lineOf.get(q)];
    if (!a || !b || Math.abs(Math.abs(a.way.dot(b.way)) - 1) > 1e-6) return false;
    const off = b.at.clone().sub(a.at);
    return off.addScaledVector(a.way, -off.dot(a.way)).length() < LINE_NEAR;
  };
  const grouped = new Set<number>();
  const groups: number[][] = [];
  for (const pin of order) {
    if (grouped.has(pin)) continue;
    const group = order.filter((q) => q === pin || (!grouped.has(q) && sameLine(pin, q)));
    for (const q of group) grouped.add(q);
    groups.push(group);
  }

  // Hold each pin again, with those on its line (keep only the motions in which they don't turn),
  // if the part still moves.
  for (const group of groups) {
    const rows = group.flatMap((pin) => pins.get(pin)!.flatMap(([a, b]) => [0, 1, 2, 3, 4, 5].map((k) => motions.map((m) => m[6 * a + k] - m[6 * b + k]))));
    const held = mixes(motions, nullSpace(rows, motions.length)).map(scaled);
    if (held.some(movesPart)) motions = held;
  }
  return turning.filter((p) => motions.some((m) => movesPart(m) && turns(m, p))).sort((x, y) => x - y);
}

// How many held pins the search tries at most, the nearest (see pinsByTrial): with 1, 2, 4 and so
// on to 64 tried in turn, at most seven builds to find a set that lets the part move. The pins
// that hold a mast to the frame lie 32 to 64 pins from the knob that tilts it, counted along
// the connections (the 42079 Heavy Duty Forklift's); 16 missed them.
const NEAREST = 64;

// The friction pins held in a build as read (`read`), nearest `part` first: those a connection
// marks held (see fixPins), by how many connections apart they are from the part. First come
// those that join the part's own body (`own` says how many), then the rest, NEAREST in all; none
// of those in `freed`.
export function heldPins(read: Mechanism, part: number, freed: Set<number> = new Set()): { pins: number[]; own: number } {
  const held = new Set(read.connections.filter((c) => c.held && !freed.has(pinOf(c))).map(pinOf));
  const next = new Map<number, number[]>();
  const link = (a: number, b: number) => next.set(a, [...(next.get(a) ?? []), b]);
  for (const c of read.connections) {
    link(c.male, c.female);
    link(c.female, c.male);
  }
  const hops = new Map<number, number>([[part, 0]]);
  for (let front = [part]; front.length; ) {
    const ahead: number[] = [];
    for (const p of front) for (const q of next.get(p) ?? []) if (!hops.has(q)) hops.set(q, hops.get(p)! + 1), ahead.push(q);
    front = ahead;
  }
  const body = read.bodyOf[part];
  const touches = (pin: number) => read.connections.some((c) => c.held && pinOf(c) === pin && (read.bodyOf[c.female] === body || read.bodyOf[c.male] === body));
  const sorted = [...held].sort((x, y) => Number(touches(y)) - Number(touches(x)) || (hops.get(x) ?? Infinity) - (hops.get(y) ?? Infinity) || x - y);
  return { pins: sorted.slice(0, NEAREST), own: Math.min(NEAREST, sorted.filter(touches).length) };
}

// The friction pins to free so that a part can move, found by trying them (decision 126 of
// 2026-11-16), where pinsToFree's reading of the build with every pin free names none that help:
// that build may differ from the one as read in more than the pins it frees (a held axle pin
// joins a motor's axle to the frame as read, and with every pin free that axle is still jammed,
// the 42080 Mobile Crane MK II's). `candidates` are the pins that may be freed, nearest the part
// first (see heldPins); `moves` says whether the part can move with a set of pins freed, building
// the model with them freed (each try is a build). Freeing more pins can jam a part that fewer
// let move (as with every pin free), so the pins are taken nearest first, 1, 2, 4 and so on, until
// the part can move; none if it can't with all of them. Then that set is cut down: of its two
// halves, one alone if it will do, else what each needs with the other freed.
export function pinsByTrial({ pins: candidates, own }: { pins: number[]; own: number }, moves: (freed: Set<number>) => boolean): number[] {
  let found: number[] | null = null;
  // The pins on the part's own body first, in one build: most often they're the ones.
  if (own > 0 && moves(new Set(candidates.slice(0, own)))) found = candidates.slice(0, own);
  for (let n = 1; !found && candidates.length; n = Math.min(2 * n, candidates.length)) {
    const nearest = candidates.slice(0, n);
    if (moves(new Set(nearest))) {
      found = nearest;
      break;
    }
    if (n === candidates.length) break;
  }
  if (!found) return [];
  // The fewest of `pins` that, with `kept` freed too, let the part move (`kept` alone doesn't).
  const fewest = (kept: number[], pins: number[]): number[] => {
    if (pins.length <= 1) return pins;
    const half = Math.ceil(pins.length / 2);
    const near = pins.slice(0, half);
    const far = pins.slice(half);
    if (moves(new Set([...kept, ...near]))) return fewest(kept, near);
    if (moves(new Set([...kept, ...far]))) return fewest(kept, far);
    const fromNear = fewest([...kept, ...far], near);
    return [...fromNear, ...(moves(new Set([...kept, ...fromNear])) ? [] : fewest([...kept, ...fromNear], far))];
  };
  return fewest([], found).sort((x, y) => x - y);
}
