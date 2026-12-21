// Springs (decision 755, dynamics stage 1): a shock absorber's spring holds its slide at a rest
// place and brings it back there when the hand lets go (see Kinematics.settleStep).

import table from '../data/springs.json' with { type: 'json' };

export type SpringClass = 'soft' | 'hard';

// A spring: its slide's offset at rest (LDU, 0 as built) and its class.
export interface Spring {
  rest: number;
  cls: SpringClass;
}

// What a spring's class does, all in one place. First numbers, for the look in the viewer (the
// orchestrator's word of 2026-12-21); stage 6 (momentum) wants real ones.
// - weight: how much the spring counts against another where one motion moves both, in the hand's
//   drag and in settling. A hard spring gives way a quarter as much as a soft one.
// - tau: the time (s) in which a spring let go closes 1 - 1/e of its offset from rest: heavy damping,
//   first order, no momentum, so no overshoot. A 20 LDU offset comes back within SPRING_REST in
//   about 1.1 s soft and 0.5 s hard.
export const SPRING_CLASSES: Record<SpringClass, { weight: number; tau: number }> = {
  soft: { weight: 1, tau: 0.15 },
  hard: { weight: 4, tau: 0.06 },
};

// How near its rest a spring is at rest (LDU).
export const SPRING_REST = 0.01;

// The class of a shock absorber by its cylinder's part (data/springs.json): soft unless listed.
export function springClass(cylinder: string): SpringClass {
  return (table.classes as Record<string, string>)[cylinder] === 'hard' ? 'hard' : 'soft';
}
