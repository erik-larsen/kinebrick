// A part that only hangs gives way where another part meets it (decisions 726 and 727).

import type { Kinematics } from './kinematics.ts';

// The turns tried to clear a contact (rad): fine near where the part is, coarser further off. A drag's
// step takes a part 5 LDU at most, 100 LDU from what it turns on; met 20 LDU from its own pin, the part
// must turn 0.25 rad to be clear of that.
const TURNS = [0.01, 0.02, 0.03, 0.04, 0.05, 0.06, 0.07, 0.08, 0.1, 0.12, 0.14, 0.16, 0.18, 0.2, 0.22, 0.24, 0.26, 0.28, 0.3];
const MOST = TURNS[TURNS.length - 1];

// How far a part that stands aside comes back in one step, and how much at a time (rad).
const COMES_BACK = 0.08;
const FINE = 0.01;

// How far aside from where they would hang the parts that gave way stand now (joint -> rad), and the way
// they went there: for each angle of the joint dragged, how far aside they stood. A new one for each step
// that changes it, so a snapshot can keep it as it is.
export interface Aside {
  turns: Map<number, number>;
  dragged: number; // the joint dragged on that way
  way: { at: number; turns: Map<number, number> }[]; // from where nothing had given way yet, in order
}

export const NONE_ASIDE: Aside = { turns: new Map(), dragged: -1, way: [] };

// The parts that gave way in this drag, as its joint `dragged` turned `way` (1, -1), by their joints: each rests on what it
// met. `held`: the joints the free-parts rule held when that was found (see Drag.heldJoints). Replaced, never changed.
export interface Rested {
  drag: object;
  dragged: number;
  way: number;
  held: Set<number>;
  joints: Set<number>;
}

// The way kept is this long at most: a motor that turns on and on has no way back.
const LONGEST = 2000;

// Whether a step of a drag may stand, as `allowed` says, a part that only hangs giving way where it is
// what stops it. `dragged` is the joint dragged, or the one that tells how far a push has gone (-1: none, see
// pushMayStand), and `from` its angle before the step.
//
// - A step that meets a part that hangs freely on one joint: that part is turned aside on its own joint,
//   the least that clears the contact, and the step stands. Each angle tried is asked of `allowed`, the
//   whole test, so the part is never put into a third part: where nothing within reach is clear, the
//   step is refused as before.
// - A step after that: what stands aside comes back towards where it would hang, as far as it's clear.
// - The way back: the parts go back the way they came. Pushed over the top of what it met, a part hangs
//   on its other side, and coming back the drag would push it round the wrong way (the 8848's lever,
//   0.76 rad out when the drag was back where it began).
//
// - A part that gave way rests on what it met: a step on, it is carried along at the angle where it stood, and nothing else is
//   asked where that is clear. The solver holds a part that hangs level, so each step turned it into what it rests on again,
//   and each time the holds were asked whether they are in the way, in vain, with up to 1.5 radians of the drag taken again
//   (the 8275's blade, up to 42 frames of 110 to 200 ms). Forgotten where the drag turns round, and asked once more
//   where other joints are held than when it came to rest.
//
// Else nothing gives way with `gives` false: a turn first tries what it had before this rule, the holds of
// free parts let go (see turnJointGivingWay), so that a part only held too fast is not pushed aside (the
// 956's gear lever, met by its own engine where it was held on the shaft it hangs on).
//
// `own`: the joint of what is dragged or pushed itself, which never gives way.
export function mayStand(kin: Kinematics, allowed: () => boolean, dragged: number, from: number, gives = true, own = dragged): boolean {
  if (!kin.hangingParts().size) return allowed();
  const at = kin.jointAngles[dragged] ?? 0;
  const way = Math.sign(at - from);
  if (kin.rested && (kin.rested.drag !== kin.drag || kin.rested.dragged !== dragged || (way !== 0 && way !== kin.rested.way))) kin.rested = null;
  if (kin.aside.way.length && kin.aside.dragged === dragged && goneBack(kin, allowed, at)) return true;
  let gave: number[] | null = null;
  const stands = allowed() ? comeBack(kin, allowed) : (gave = gives ? giveWay(kin, allowed, own) : atRest(kin, allowed, own)) !== null;
  if (stands) {
    if (gives && gave && way !== 0) kin.rested = { drag: kin.drag, dragged, way, held: new Set(kin.drag.heldJoints), joints: new Set([...(sameHeld(kin) ? kin.rested!.joints : []), ...gave]) };
    // What has weight is brought down by that (Kinematics.weightStep), so it isn't kept as standing aside: both would bring it back.
    if (kin.weights.size) kin.aside = { ...kin.aside, turns: new Map([...kin.aside.turns].filter(([joint]) => ![...kin.weightBodies()].some((b) => kin.hangingParts().get(b) === joint))) };
    note(kin, dragged, from, at);
    kin.stood = kin.jointAngles.slice();
  }
  return stands;
}

// How far a push on a body has gone is told
// by a joint's angle: the body's own joint, or where the step hardly turned that one, the joint further up
// towards the frame that it turned most. A body that moves on its joints always turns one of them, but not always
// its own: the 42065 Tracked Racer's body hangs on an axle that turns with it, so by its own joint it stood where it
// was through a whole tilt of 21.6 degrees, and none of the 95 steps home followed the way kept, where 92 do. Not
// by the body's own turn: one carried in parallel, on two arms, has none.
// The joint that the way kept is told by stays the one for as long as it turns at all: with another the way
// begins anew, at a place where parts stand aside already, and on the way home they are taken to hang there.
const HARDLY = 0.1; // of the most any of those joints turned, for a way that begins
const AT_ALL = 0.001; // the same, for the joint that the way kept is told by
// `up`: the joints from the body up to the frame (jointsUp), its own first; `turned`: how far the step turned
// each; `kept`: the joint that a way kept is told by, if any. -1 where there is none.
export function whichTells(up: number[], turned: (joint: number) => number, kept = -1): number {
  const own = up[0] ?? -1;
  const most = Math.max(0, ...up.map(turned));
  if (up.includes(kept) && turned(kept) >= AT_ALL * most) return kept;
  return own < 0 || turned(own) >= HARDLY * most ? own : up.find((j) => turned(j) === most)!;
}

export function jointsUp(kin: Kinematics, body: number): number[] {
  const up: number[] = [];
  for (let link = kin.parentLink(body); link; link = kin.parentLink(link.parent)) up.push(link.joint);
  return up;
}

// mayStand for a step that pushes `body`; made before the step, asked after it.
export function pushMayStand(kin: Kinematics, body: number, allowed: () => boolean): (gives: boolean) => boolean {
  const before = kin.jointAngles.slice();
  const up = jointsUp(kin, body);
  return (gives) => {
    const { way, dragged } = kin.aside;
    const joint = whichTells(up, (j) => Math.abs(kin.jointAngles[j] - before[j]), way.length ? dragged : -1);
    return mayStand(kin, allowed, joint, before[joint] ?? 0, gives, up[0] ?? -1);
  };
}

// Whether what the last step met is a part that only hangs. Where it isn't, no turn is tried again.
export function meetsHanging(kin: Kinematics): boolean {
  const met = kin.met?.();
  return !!met && met.some((part) => kin.hangingParts().has(kin.mech.bodyOf[part]));
}

// Where nothing could give way: the drag, what was dragged (a joint turned or a body pushed), which way,
// and the joints' angles there. A hand that holds the drag at that stop asks again at each frame, and the
// search is some tens of collision tests (60 ms on the 42054 Claas Xerion), so it isn't made twice.
export interface NoWay {
  drag: object;
  what: number;
  way: number[];
  angles: number[];
}

// Whether nothing gave way here already in this drag, for a step the same way and no shorter.
export function noWayHere(kin: Kinematics, what: number, way: number[]): boolean {
  const was = kin.noWay;
  if (!was || was.drag !== kin.drag || was.what !== what) return false;
  const [long, wasLong] = [Math.hypot(...way), Math.hypot(...was.way)];
  const along = way.reduce((sum, x, i) => sum + x * was.way[i], 0);
  return long > 0.999 * wasLong && along > 0.99 * long * wasLong && was.angles.every((a, j) => Math.abs(a - kin.jointAngles[j]) < 1e-9);
}

export function noteNoWay(kin: Kinematics, what: number, way: number[]) {
  kin.noWay = { drag: kin.drag, what, way, angles: kin.jointAngles.slice() };
}

// Turns the parts that stand aside so that they stand `turns` aside.
function setAside(kin: Kinematics, turns: Map<number, number>) {
  for (const joint of new Set([...kin.aside.turns.keys(), ...turns.keys()])) kin.jointAngles[joint] += (turns.get(joint) ?? 0) - (kin.aside.turns.get(joint) ?? 0);
  kin.aside = { ...kin.aside, turns };
  kin.updatePoses();
}

// A step back along the way kept: what stands aside goes back to where it stood when the joint dragged was
// here, or between the two places either side of here. False if this is no step back, or none is clear.
function goneBack(kin: Kinematics, allowed: () => boolean, at: number): boolean {
  const was = kin.aside;
  const { way } = was;
  const onward = Math.sign(way[way.length - 1].at - way[0].at);
  if (onward * (at - way[way.length - 1].at) > -1e-12) return false;
  const next = way.findIndex((w) => onward * (w.at - at) > 1e-12);
  if (next <= 0) {
    // Back where nothing had given way.
    setAside(kin, way[0].turns);
    if (allowed()) {
      kin.aside = { ...kin.aside, way: [] };
      return true;
    }
  } else {
    const [a, b] = [way[next - 1], way[next]];
    const part = (at - a.at) / (b.at - a.at);
    const between = new Map([...new Set([...a.turns.keys(), ...b.turns.keys()])].map((j) => [j, (a.turns.get(j) ?? 0) * (1 - part) + (b.turns.get(j) ?? 0) * part]));
    for (const turns of [between, a.turns, b.turns]) {
      setAside(kin, turns);
      if (!allowed()) continue;
      kin.aside = { ...kin.aside, way: [...way.slice(0, next), { at, turns }] };
      return true;
    }
  }
  setAside(kin, was.turns);
  kin.aside = { ...was, way: way.slice(0, Math.max(next, 1)) };
  return false;
}

// The parts that stand aside turned back towards where they would hang, a little at a time, while it's clear.
function comeBack(kin: Kinematics, allowed: () => boolean): boolean {
  for (const joint of kin.aside.turns.keys()) {
    for (let turned = 0; turned < COMES_BACK - 1e-9 && kin.aside.turns.has(joint); turned += FINE) {
      const was = kin.aside.turns;
      const left = was.get(joint)!;
      const turns = new Map(was);
      if (Math.abs(left) <= FINE) turns.delete(joint);
      else turns.set(joint, left - Math.sign(left) * FINE);
      setAside(kin, turns);
      if (allowed()) continue;
      setAside(kin, was);
      break;
    }
  }
  return true;
}

// How many parts may give way in one step: a model built alike on both sides meets one on each.
const TOGETHER = 4;

// The step met something: if either part of it only hangs, that part is turned the least that clears it:
// carried along at the angle it had before the step, or else aside, the way it stands aside already
// first. Where that brings up a contact of another part that only hangs, that one gives way too. The joints that gave way;
// null, and nothing turned, if that can't be. `own`: see mayStand; `rested`: only these, and only carried along (see atRest);
// `gave`: the joints that gave way in this step already.
function giveWay(kin: Kinematics, allowed: () => boolean, own: number, rested: Set<number> | null = null, gave: number[] = []): number[] | null {
  const met = kin.met?.();
  if (!met || gave.length === TOGETHER) return null;
  // A pawl on a pin wheel's lobe is what steps the wheel (see pawlStrike in steps.ts): the pull ends there.
  if (met.some((part) => (kin.mech.pinWheels ?? []).some((w) => w.lobeBodies.includes(kin.mech.bodyOf[part])))) return null;
  const was = kin.aside.turns;
  // (A part that meets the ground is given twice, and searched for once: the 8859's cultivator, three tines deep, asked 532
  // times where 114 tell the same, twice as its lever met its stop, and the page stood for a quarter of a second.)
  for (const part of new Set(met)) {
    const body = kin.mech.bodyOf[part];
    const joint = kin.hangingParts().get(body);
    if (joint === undefined || (rested && !rested.has(joint)) || joint === own || gave.includes(joint) || kin.drag.together.includes(body) || kin.drag.turning?.grabbed === body) continue;
    const already = was.get(joint) ?? 0;
    const first = already < 0 ? -1 : 1;
    const tries = [];
    const carried = kin.stood ? kin.stood[joint] - kin.jointAngles[joint] : 0;
    if (Math.abs(carried) > 1e-12 && Math.abs(carried) < MOST) tries.push(carried);
    if (!rested) for (const turn of TURNS) tries.push(first * turn, -first * turn);
    let next = true; // whether another contact may still be gone on to: once, or the tries multiply
    for (const turn of tries) {
      setAside(kin, new Map(was).set(joint, already + turn));
      if (allowed()) {
        kin.stopsGivenWay++;
        return [...gave, joint];
      }
      const other = kin.met?.();
      if (!next || !other || other.some((p) => kin.mech.bodyOf[p] === body)) continue;
      next = false;
      const all = giveWay(kin, allowed, own, rested, [...gave, joint]);
      if (all) return all;
    }
    setAside(kin, was);
  }
  return null;
}

// The parts at rest (see mayStand) carried along where they are what is met.
function atRest(kin: Kinematics, allowed: () => boolean, own: number): number[] | null {
  return sameHeld(kin) ? giveWay(kin, allowed, own, kin.rested!.joints) : null;
}

// Whether there are parts at rest, and the joints held are those that were held when they came to rest.
function sameHeld(kin: Kinematics): boolean {
  const [then, now] = [kin.rested?.held, kin.drag.heldJoints];
  return !!then && then.size === now.size && [...now].every((j) => then.has(j));
}

// Adds where the parts stand now to the way they came, begun at the place before the first gave way.
function note(kin: Kinematics, dragged: number, from: number, at: number) {
  const { turns, way } = kin.aside;
  const begun = way.length && kin.aside.dragged === dragged ? way : turns.size ? [{ at: from, turns: new Map<number, number>() }] : [];
  if (!begun.length || Math.abs(at - begun[begun.length - 1].at) < 1e-12) {
    kin.aside = { turns, dragged, way: begun.length > 1 ? [...begun.slice(0, -1), { at, turns }] : [] };
    return;
  }
  kin.aside = { turns, dragged, way: [...begun, { at, turns }].slice(-LONGEST) };
}
