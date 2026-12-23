// Slip clutches (decision 755, stage 4; the orchestrator's rule of 2026-12-21): a clutch gear turns
// on while what it drives stands at a stop. A rule, no force. The clutch is rigid until a drive meets
// its stop (an end or a collision): then the clutches on the drive's path are freed (the model read
// afresh with their parts in `freed`: a clutch gear turns on its axle, see clutchGears, and a slip
// clutch's halves on each other, see slipClutches), the driven side is held where it stands, and
// the drive turns on.

import type { Kinematics } from './kinematics.ts';
import type { Mechanism } from './mechanism.ts';
import { CLUTCH_GEARS, SHAFT_JOINER, SHAFT_JOINER_PIN } from './inference/pins.ts';

// The clutches on the path of a drive of `body`, as the parts to free: each clutch gear (a 76019)
// in a body its gears reach, and each slip clutch (46834 and 46835, role "slip clutch") there, by
// its male half, as slipClutches frees it. One freed already is named too (a slip clutch's halves
// turn on each other only then). And each shaft joiner held by two friction pins (see
// shaftJoiners), by one of its pins only, the one freed already if there is one: it slips at one end, and
// the joiner stays with the other end's shaft. `names`: the parts' library names.
export function slipClutchParts(kin: Kinematics, mech: Mechanism, names: string[], body: number): number[] {
  const reached = kin.gearedTo(body, true);
  const out: number[] = [];
  const joiners = new Map<number, number>();
  for (const c of mech.connections) {
    if (!reached.has(mech.bodyOf[c.female]) && !reached.has(mech.bodyOf[c.male])) continue;
    if (CLUTCH_GEARS.has(names[c.female]) && (c.kind === 'rigid' || c.kind === 'revolute')) out.push(c.female);
    else if (((c.kind === 'rigid' && c.held) || c.kind === 'revolute') && mech.roles[c.male] === 'slip clutch' && mech.roles[c.female] === 'slip clutch') out.push(c.male);
    else if (names[c.female] === SHAFT_JOINER && names[c.male] === SHAFT_JOINER_PIN && ((c.kind === 'rigid' && c.held) || (c.kind === 'revolute' && c.stiff))) {
      if (!joiners.has(c.female) || c.kind === 'revolute') joiners.set(c.female, c.male);
    }
  }
  return [...new Set([...out, ...joiners.values()])];
}

// Of a freed clutch (`part`, as slipClutchParts names it), the body it drives on the side away
// from `body` (the drive): the one of its two bodies that `body`'s gears don't reach. Null where
// both or neither are reached (not freed, or not on the drive's path).
export function drivenSide(kin: Kinematics, mech: Mechanism, part: number, body: number): number | null {
  const c = mech.connections.find((x) => x.kind === 'revolute' && (x.female === part || x.male === part) && mech.bodyOf[x.male] !== mech.bodyOf[x.female]);
  if (!c) return null;
  const reached = kin.gearedTo(body, true);
  const [a, b] = [mech.bodyOf[c.male], mech.bodyOf[c.female]];
  if (reached.has(a) === reached.has(b)) return null;
  return reached.has(a) ? b : a;
}

// A slip of the part a hand keeps turning (Ctrl-click, not a card's row; decision 755, stage 4): at an
// end, the clutches on its path slip and it turns on, what they drive held where it met its stop.
// The clutches stay freed, as freed friction pins do, until Reset: a freed clutch turns stiffly, only
// where nothing else can, so turned back it drives again. Bound again by reading the model afresh, the
// gear would jump back on its axle by what it slipped. The hold ends when the part turns back, stops,
// or is started again.
//
// The model read afresh with a clutch freed took 2.5 s in one frame on the 42054. So it is asked for as
// the part starts (`ahead`), read beside the page, and an end met before it has come is waited at.
export class HandSlip {
  private clutches: number[] = [];
  private askedOf: Mechanism | null = null;
  // Whether an end was met whose reading had not come yet.
  waiting = false;

  get slipping(): boolean {
    return this.clutches.length > 0;
  }

  // Asks for the reading a slip of `body`'s drive would need (`ask`), once for each mechanism.
  ahead(kin: Kinematics, mech: Mechanism, names: string[], body: number, ask: (parts: number[]) => void) {
    if (this.askedOf === mech) return;
    this.askedOf = mech;
    const bound = slipClutchParts(kin, mech, names, body).filter((part) => !clutchFreed(mech, part));
    if (bound.length) ask(bound);
  }

  // The drive of `body` met an end: whether it now slips, or waits to (`reading`: the reading asked for
  // hasn't come; the caller tries again once it has). Clutches not freed yet are freed by `free`,
  // which reads the model afresh; those freed at an earlier end only need the hold (see hold): the
  // 42054 took 3.2 s to read, at every end of its cab motor.
  meets(kin: Kinematics, mech: Mechanism, names: string[], body: number, free: (parts: number[]) => void, reading = false): boolean {
    if (this.slipping) return false;
    const clutches = slipClutchParts(kin, mech, names, body);
    const bound = clutches.filter((part) => !clutchFreed(mech, part));
    this.waiting = bound.length > 0 && reading;
    if (this.waiting) return true;
    this.clutches = clutches;
    if (bound.length) free(bound);
    return this.slipping;
  }

  // Holds what each slipping clutch drives, once the drag's own holds are chosen (see drivenSide).
  hold(kin: Kinematics, mech: Mechanism, body: number) {
    for (const part of this.clutches) {
      const driven = drivenSide(kin, mech, part, body);
      if (driven !== null) kin.drag.heldToFrame.add(driven);
    }
  }

  // The slip is over; whether there was one, and so the drag's holds are to be chosen afresh.
  end(): boolean {
    const was = this.slipping;
    this.clutches = [];
    this.waiting = false;
    return was;
  }
}

// Whether a clutch (`part`, as slipClutchParts names it) is read as free to slip.
function clutchFreed(mech: Mechanism, part: number): boolean {
  return mech.connections.some((c) => c.kind === 'revolute' && (c.female === part || c.male === part) && mech.bodyOf[c.male] !== mech.bodyOf[c.female]);
}
