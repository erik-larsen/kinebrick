// Which friction pins to free so that a part a drag holds can move: the viewer's answer (see
// pinWorker.ts), in a function of its own so that a test can ask it as the viewer does.

import { motorOutput, pinsToFree, type Mechanism } from './mechanism.ts';
import { freeWithEveryPin, heldPins, pinsByTrial } from './inference/friction.ts';
import { Kinematics } from './kinematics.ts';
import { Vector3 } from 'three';

// Whether `part` can move in `mech`: it isn't part of a frame, and the joint it turns on has a
// motion, exact or, as a drag holds it, on play (see Kinematics.dragMoves); a part a drag would
// push, by the point `at` (on it as built), unless its hinge is stuck there (see
// Kinematics.hingeStuck). With the model lifted off the ground if `lifted` (as the function, or the
// viewer's option, has it). A motor is taken by its output, as pinsToFree takes it. With `exact`,
// only an exact motion counts (see pinsForDrag). `air`, where the page reads the air (see
// airHeldAsBuilt): the cylinders' slides its air holds in that build, held so (see
// Kinematics.holdByAir), as the page holds them: a pin that frees a part only where the air would
// let it go frees nothing (the 8049's arm, two pins freed one by one and still held by its post's
// cylinder).
export function canMove(mech: Mechanism, part: number, at: Vector3, lifted = false, exact = false, air?: (mech: Mechanism) => number[]): boolean {
  const kin = new Kinematics(mech, { lifted });
  if (air) kin.holdByAir(air(mech));
  const body = mech.roles[part] === 'motor' ? motorOutput(mech, part) : mech.bodyOf[part];
  const link = kin.parentLink(body);
  if (kin.frames.includes(body) || !link || kin.hingeStuck(body, [offAxis(mech, kin, link.joint, at)])) return false;
  return kin.jointMotion(link.joint, false) !== null || kin.dragMoves(body, !exact);
}

// A point of the part off its own joint's axis: `at`, or where `at` lies on that axis (within
// ON_AXIS), `at` moved OFF_AXIS across it. A point on the axis never moves as the part turns, so
// the hinge counted as stuck there whatever held it, and no pins were found: asked at the part's
// middle (npm run pins, the Shift press), which on a gear or an axle lies on its axis, the 42106's
// p2085 got none, where a press on its teeth gets p2093 (decision 666). As a press grabs the part's
// surface, off the axis.
const ON_AXIS = 0.01;
const OFF_AXIS = 4;
function offAxis(mech: Mechanism, kin: Kinematics, joint: number, at: Vector3): Vector3 {
  const j = mech.joints[joint];
  if (j.kind !== 'revolute') return at;
  const from = j.from.clone().applyMatrix4(kin.poses[j.bodyA]);
  const axis = j.to.clone().applyMatrix4(kin.poses[j.bodyA]).sub(from).normalize();
  const out = at.clone().sub(from);
  if (out.sub(axis.clone().multiplyScalar(out.dot(axis))).length() > ON_AXIS) return at;
  const least = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)].reduce((a, b) => (Math.abs(b.dot(axis)) < Math.abs(a.dot(axis)) ? b : a));
  return at.clone().addScaledVector(least.cross(axis).normalize(), OFF_AXIS);
}

// The pins to free, besides `freed`, so that `part` can move, grabbed at `at` (on it as built): those pinsToFree names in `allFree`
// (the model built with every friction pin free), or where they don't let it move, and `search`
// says so, those the trial search finds (see pinsByTrial) in the model as read. `build` builds
// the model as read with a set of pins freed. None if freeing pins wouldn't let it move, or if the
// part sits in the frame even with every pin free (see freeWithEveryPin).
// With `exact`, for a drag that went on play and stopped short (see the viewer's turnOwed), only
// pins that give it an exact motion count, tried as the others are, the trial search too if
// `search`: freeing pins after which it still moves only on play gains it nothing, and the drag
// keeps what it turned (the 8272 Snowmobile's ski arm, turned 0.28 rad on play, its shock near the
// end of its travel: each drag freed one more pin, went back to its start, and ended there).
export function pinsForDrag(build: (freed: Set<number>) => Mechanism, allFree: Mechanism, part: number, at: Vector3, freed: Set<number>, search: boolean, lifted = false, exact = false, air?: (mech: Mechanism) => number[]): number[] {
  if (!freeWithEveryPin(allFree, part)) return [];
  const pins = pinsToFree(allFree, part).filter((p) => !freed.has(p));
  if (!search && !exact) return pins;
  if (pins.length && canMove(build(new Set([...freed, ...pins])), part, at, lifted, exact, air)) return pins;
  if (!search) return [];
  return pinsByTrial(heldPins(build(freed), part, freed), (more) => canMove(build(new Set([...freed, ...more])), part, at, lifted, exact, air));
}

// The friction pins a press with Shift frees (decision 173 of 2026-11-17): those that hold `part`
// in its body as read (`read`), where that body comes apart with every friction pin free
// (`allFree`): pinsToFree's, from that build. The 42082 Rough Terrain Crane's cab door: friction
// pins fuse it to the cab, so a drag of it slews the whole superstructure; with every pin free it's
// a body of its own on its hinge, and its two hinge pins are named. With `why`, and no pins, what
// holds it instead: 'more' if it sits in the frame even with every pin free, or no pin would let it
// move (see freeWithEveryPin); 'joints' if nothing but its joints holds it in its body (the body is
// the same with every pin free). A motor is taken by its output, as pinsToFree takes it.
export function pinsForShift(read: Mechanism, allFree: Mechanism, part: number): { pins: number[]; why: 'more' | 'joints' | null } {
  if (!freeWithEveryPin(allFree, part)) return { pins: [], why: 'more' };
  if (!heldInBodyByPins(read, allFree, part)) return { pins: [], why: 'joints' };
  const pins = pinsToFree(allFree, part);
  return { pins, why: pins.length ? null : 'more' };
}

// Whether friction pins hold `part` in its body as read: some part of that body is on another body
// with every friction pin free (see pinsForShift).
export function heldInBodyByPins(read: Mechanism, allFree: Mechanism, part: number): boolean {
  const body = read.roles[part] === 'motor' ? motorOutput(read, part) : read.bodyOf[part];
  const free = allFree.roles[part] === 'motor' ? motorOutput(allFree, part) : allFree.bodyOf[part];
  return read.bodyOf.some((b, i) => b === body && allFree.bodyOf[i] !== free);
}
