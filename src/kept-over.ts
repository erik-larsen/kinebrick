// What the viewer keeps of a model over a fresh reading of its mechanism, whose bodies and joints are
// numbered anew: the parts frozen, and how it stood when a Mechanisms card row lifted it. By part,
// since a part keeps its number.

import type { Matrix4 } from 'three';
import type { Kinematics } from './kinematics.ts';
import type { PlacedPart } from './ldr.ts';
import type { Mechanism } from './mechanism.ts';
import { turnedBefore } from './turned-before.ts';

type Read = { mech: Mechanism; kin: Kinematics };

// Freezes in the mechanism read afresh (`now`) what was frozen in the one it replaces (`was`): a
// frozen body belongs to the solver it was frozen in, so any pin freed, gear shifted or part slid
// let every frozen part go. Where a pin freed splits a frozen body, the side with the part a row
// froze it by (`rowHeld`: the 8273's knob p187, held while its function 5 tilts the arm) stays
// frozen, else the side with its first part. Where a pin that holds again makes it one with the body
// it turned on, it is not frozen: the pin holds it there, and frozen as one with that body it would
// hold that still too (a lever on the frame: the whole car).
export function keepFrozen(was: Read, now: Read, rowHeld: number[] = []) {
  const bodyAt = (r: Read, part: number) => r.kin.whole(r.mech.bodyOf[part]);
  for (const body of was.kin.frozenBodies()) {
    const held = rowHeld.filter((part) => bodyAt(was, part) === body);
    const turnedOn = was.kin.parentLink(body)?.parent;
    for (const part of held.length ? held : [was.mech.bodies[body].parts[0]]) {
      const next = bodyAt(now, part);
      if (turnedOn !== undefined && bodyAt(now, was.mech.bodies[turnedOn].parts[0]) === next) continue;
      if (!now.kin.isFrozen(next)) now.kin.toggleFreeze(next);
    }
  }
}

// What is frozen, by part: those a row holds (`rowHeld`) in a body it holds, else one part of the body, as
// keepFrozen takes them. For the pin helper, which reads the model by itself (see pinsForDrag).
export function frozenParts(now: Read, rowHeld: number[] = []): number[] {
  return now.kin.frozenBodies().flatMap((body) => {
    const held = rowHeld.filter((part) => now.kin.whole(now.mech.bodyOf[part]) === body);
    return held.length ? held : [now.mech.bodies[body].parts[0]];
  });
}

// How a model stood: its bodies' poses, its joints' angles, and the turns the joints had made before
// that mechanism was read (see turned-before.ts).
export type Stood = { mech: Mechanism; poses: Matrix4[]; angles: number[]; before: number[] };

// `stood`, as the mechanism read afresh from where the parts now stand (`mech`, its parts `parts`, its
// joints' turns from before it `before`) sees it. A pose says how far a body is from where its
// mechanism was read, so poses kept from before such a reading (gears that came into mesh while a
// Mechanisms card row had the model lifted) set its parts wrong by as far as they had moved: the 851
// Tractor's by up to 19 LDU, its hitch lever p232 turned 0.05 rad. `partsBefore`: the parts as the
// reading that `mech` replaces had them.
export function stoodOver(stood: Stood, partsBefore: PlacedPart[], mech: Mechanism, parts: PlacedPart[], before: number[]): Stood {
  const moved = (part: number) => parts[part].matrix.clone().multiply(partsBefore[part].matrix.clone().invert());
  const turns = turnedBefore(mech, stood.mech, stood.angles.map((a, j) => a + (stood.before[j] ?? 0)), (body) => moved(stood.mech.bodies[body].parts[0]));
  return {
    mech,
    poses: mech.bodies.map(({ parts: [part] }) => stood.poses[stood.mech.bodyOf[part]].clone().multiply(moved(part).invert())),
    angles: turns.map((t, j) => t - (before[j] ?? 0)),
    before: [...before],
  };
}
