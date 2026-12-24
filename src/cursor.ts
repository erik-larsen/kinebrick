// The pointer's look over the 3D view, in three states (Erik, 7 December; decision 632):
//   'default'   over nothing, or over a part a drag would not move
//   'grab'      an open hand, over a part a drag would move (with the piece it carries)
//   'grabbing'  a closed hand, while a drag is going on
//
// Whether a part is movable is told from the mechanism as read, at no cost on hover: no solve,
// no holds, no search for friction pins. A part is movable if:
//   - it is a link of a track or chain (a drag of it turns the loop's wheel); or
//   - it clicks into set places (a gearbox's driving ring, a gear lever's stick or its knob); or
//   - its body is a frame that is not held still (a drag on the chassis rolls the model); or
//   - its body is not a frame and has a joint to move on, and isn't frozen (Alt-click).
// Not movable, so the normal pointer: a frame held still (a model with no tyres on the ground,
// or lifted), a frozen body, and a body with no joint at all. A part held to its neighbour only
// by friction pins is part of that neighbour's body until its pins are freed (Shift, or the
// search a drag starts), so it shows what that body shows: on a model's frame, the open hand
// where the model can roll and the normal pointer where it can't.

import type { Mechanism } from './mechanism.ts';

export type Cursor = 'default' | 'grab' | 'grabbing';

// What the rule needs to know beyond the mechanism as read: what the viewer keeps of the moment.
export interface Movability {
  frameHeld: (body: number) => boolean; // a frame (a root body) kept still: no tyres on the ground, or the model lifted
  frozen: (body: number) => boolean; // frozen with Alt-click
  whole?: (body: number) => number; // the body a drag moves for it (see Kinematics.whole)
  clicks: (part: number) => boolean; // a part that clicks into set places (a slider's ring or rider, a stick)
}

// The bodies with a joint, for each mechanism read: worked out once, then a look-up on hover.
const jointed = new WeakMap<Mechanism, Set<number>>();
function bodiesWithJoints(mech: Mechanism): Set<number> {
  let bodies = jointed.get(mech);
  if (!bodies) {
    bodies = new Set();
    for (const j of mech.joints) bodies.add(j.bodyA).add(j.bodyB);
    jointed.set(mech, bodies);
  }
  return bodies;
}

// Links of the mechanism's loops, likewise.
const linked = new WeakMap<Mechanism, Set<number>>();
function loopLinks(mech: Mechanism): Set<number> {
  let links = linked.get(mech);
  if (!links) {
    links = new Set(mech.loops.flatMap((loop) => loop.links));
    linked.set(mech, links);
  }
  return links;
}

// Whether a drag of this part would move something (see the rule above). -1 is no part.
export function movable(mech: Mechanism, part: number, now: Movability): boolean {
  if (part < 0) return false;
  if (loopLinks(mech).has(part) || now.clicks(part)) return true;
  const body = now.whole ? now.whole(mech.bodyOf[part]) : mech.bodyOf[part];
  if (now.frozen(body)) return false;
  const frames = mech.frames ?? [0];
  if (body === 0 || frames.includes(body)) return !now.frameHeld(body);
  return bodiesWithJoints(mech).has(body);
}

// The pointer's look: the closed hand while dragging, else the open hand over a movable part.
// A drag tried on a part that can't move keeps the normal pointer (Erik, 2026-12-10): the hand
// never closes on a part it didn't open over. `part` is then the part that was pressed; -1 is a
// drag with no part named, which keeps the closed hand.
export function cursorFor(dragging: boolean, mech: Mechanism, part: number, now: Movability): Cursor {
  if (dragging) return part < 0 || movable(mech, part, now) ? 'grabbing' : 'default';
  return movable(mech, part, now) ? 'grab' : 'default';
}
