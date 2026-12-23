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
// its male half, as slipClutches frees it. And each shaft joiner held by two friction pins (see
// shaftJoiners), by one of its pins only, the one freed already if there is one: it slips at one end, and
// the joiner stays with the other end's shaft. `names`: the parts' library names.
export function slipClutchParts(kin: Kinematics, mech: Mechanism, names: string[], body: number): number[] {
  const reached = kin.gearedTo(body, true);
  const out: number[] = [];
  const joiners = new Map<number, number>();
  for (const c of mech.connections) {
    if (!reached.has(mech.bodyOf[c.female]) && !reached.has(mech.bodyOf[c.male])) continue;
    if (CLUTCH_GEARS.has(names[c.female]) && (c.kind === 'rigid' || c.kind === 'revolute')) out.push(c.female);
    else if (c.kind === 'rigid' && c.held && mech.roles[c.male] === 'slip clutch' && mech.roles[c.female] === 'slip clutch') out.push(c.male);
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
