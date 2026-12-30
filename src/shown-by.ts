// How a function was shown to work in the viewer, by the records of the sweep and of the Play test. The one rule
// for all who ask: the card (panel-rows.ts), the rule for green (scripts/green.ts), the gate's close
// (scripts/gate-close.ts) and the status page.
//
// Shown is what a person sees the way they work it (the orchestrator, 30 December 2026). Where the control is a knob or
// a lever, that way is the hand, and Play alone shows nothing. Where it is a motor, or the axle in one, that way
// is Play: the hand's turn of the axle should work too, but does not decide. Such a function has a signed mark in its
// list, `byMotor`: the part's role does not tell it, as the control of the 42131's function 6 is an axle.
export type Shown = 'by hand' | 'by Play' | null;
export function shownBy(fn: { byMotor?: unknown } | undefined, swept: string | undefined, played: string | undefined): Shown {
  if (swept === 'shown') return 'by hand';
  return fn?.byMotor && played?.startsWith('plays') ? 'by Play' : null;
}
