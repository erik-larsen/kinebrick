// The key the pins a press frees are kept under (decision 643; see keptPins.ts and npm run pins):
// the key of the kept pivots (see pivotsKey.ts), which is made from the model's parts as read, what
// Kinebrick knows of each kind of part in it and the rule for stuck actuators, with PINS_RULE.

import type { ConnectionTable } from './connections.ts';
import type { PlacedPart } from './ldr.ts';
import { pivotsKey } from './pivotsKey.ts';

// Made one more whenever what a press frees changes (the helper's search, see pinSearch.ts, or what
// it asks of the solver): every kept file is then stale, and npm run pins makes them again.
export const PINS_RULE = 2; // 2: a point on the part's axis taken off it, copies tested (decision 666)

// A model's kept file (data/pins/<model>.json): for each part a press on which asks for pins, the
// pins the helper frees (see pinsForDrag in pinSearch.ts), and for each set of them, the pins the
// rule for stuck actuators frees besides (see actuatorPivots in mechanism.ts), by freedKey.
export interface KeptPress {
  key: string;
  parts: Record<string, number[]>;
  pivots: Record<string, number[]>;
}

export function pinsKey(parts: PlacedPart[], table: ConnectionTable, roles: Record<string, string>): string {
  return `${pivotsKey(parts, table, roles)}-${PINS_RULE}`;
}

// A set of freed pins as a kept file names it: the part numbers in order.
export const freedKey = (freed: Iterable<number>) => [...freed].sort((a, b) => a - b).join(',');
