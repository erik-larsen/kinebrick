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

// A shock absorber's spring, from data/springs.json (the worker's table, kept by hand): null where
// its cylinder has no spring there (a pneumatic pump's base, which a crank works both ways) or isn't
// listed. Its class, looked for in this order (the table's own order): the spring part beside it
// (`beside`: the parts' names on its axis; a complete part is read in its pieces, so its spring part
// is one of them), the name of the LDCad template its submodel is made from (`submodels`: the
// submodels the cylinder is in), else the cylinder's default. Rest: as built (decision 755, stage 1).
type ShockEntry = { spring?: boolean; default?: string; same?: string };
const shocks = table.shocks as unknown as Record<string, ShockEntry>;
const springParts = table.springs as unknown as Record<string, { class?: string }>;
const templates = Object.entries(table.templates as Record<string, string>).filter(([k]) => k !== 'about');
const asClass = (c: string | undefined): SpringClass | null => (c === 'hard' || c === 'soft' ? c : null);
export function isSpringPart(name: string): boolean {
  return asClass(springParts[name]?.class) !== null;
}
// Whether data/springs.json says that a cylinder has no spring (a pneumatic pump's base). One that
// isn't listed is not known to have none.
export function hasNoSpring(cylinder: string): boolean {
  let entry = shocks[cylinder];
  if (entry?.same) entry = { ...shocks[entry.same], ...entry };
  return entry?.spring === false;
}
export function springOf(cylinder: string, beside: string[], submodels: string[]): Spring | null {
  let entry = shocks[cylinder];
  if (entry?.same) entry = { ...shocks[entry.same], ...entry };
  if (!entry?.spring) return null;
  for (const name of beside) {
    const cls = asClass(springParts[name]?.class);
    if (cls) return { rest: 0, cls };
  }
  for (const sub of submodels) {
    const found = templates.find(([key]) => sub.toLowerCase().startsWith(key));
    const cls = found ? asClass(found[1]) : null;
    if (cls) return { rest: 0, cls };
  }
  return { rest: 0, cls: asClass(entry.default) ?? 'soft' };
}
