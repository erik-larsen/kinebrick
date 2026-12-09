// The cylinders' slides that their air holds with each valve's lever where it stands (decision
// 513, B2b's first piece): airDrive's `held` for the levers' places as `parts` has them. What
// Kinematics.holdByAir takes. A model with no pneumatic cylinders holds none.

import { airDrive } from './airDrive.ts';
import { type AirPairing, pairTraces } from './inference/air.ts';
import type { PlacedPart } from './ldr.ts';
import type { Mechanism } from './mechanism.ts';
import { builtPlace, valveLevers } from './valves.ts';

// `pairings`: the set's pairings of ports with no hose in the file (see pairTraces).
export function airHeldAsBuilt(mech: Mechanism, parts: PlacedPart[], pairings: AirPairing[] = []): number[] {
  if (!mech.airCylinders?.length) return [];
  const places = new Map(valveLevers(parts).map((v) => [v.casing, builtPlace(v)]));
  return airDrive(mech, parts, pairTraces(mech.airTraces ?? [], pairings, parts), places).held.map((h) => h.joint);
}
