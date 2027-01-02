// How a function was shown to work in the viewer, by the records of the sweep and of the Play test. The one rule
// for all who ask: the card (panel-rows.ts), the rule for green (scripts/green.ts), the gate's close
// (scripts/gate-close.ts) and the status page.
//
// Shown is what a person sees the way they work it (the orchestrator, 30 December 2026). Where the control is a knob or
// a lever, that way is the hand, and Play alone shows nothing. Where it is a motor, or the axle in one, that way
// is Play: the hand's turn of the axle should work too, but does not decide.
//
// Such a function has a mark in its list, `byMotor`. It means that this row may count as shown by Play where the hand
// does not show it. It does not mean that a hand can't work a motor's row: the 42131's functions 7, 8 and 9 have the same
// axle for a control as its function 6, are shown by hand and have no mark. A mark that the hand makes needless is
// reported at the gate's close. The part's role does not tell a motor's row, as that control is an axle.
//
// The session that writes a mark proposes it, and it counts for nothing until it is signed off, as an erratum does.
export interface MotorMark {
  proposed: { by: string; date: string; words: string };
  signedOff?: { by: string; date: string; words: string };
}
export const byItsMotor = (fn: { byMotor?: MotorMark } | undefined): boolean => !!fn?.byMotor?.signedOff;

export type Shown = 'by hand' | 'by Play' | null;
export function shownBy(fn: { byMotor?: MotorMark } | undefined, swept: string | undefined, played: string | undefined): Shown {
  if (swept === 'shown') return 'by hand';
  return byItsMotor(fn) && played?.startsWith('plays') ? 'by Play' : null;
}
