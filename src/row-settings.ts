// What a Mechanisms card row sets before its motor runs, and what Play on another row puts back
// (decision 716, as corrected on 18 December 2026 after Erik's report on the 8258: the turntable
// played, then the boom, and the turntable went back to where the model was loaded). Only what the
// earlier row SET is put back: its held parts are let go, its lift is taken off unless the new row
// is lifted too, and each control its first steps set is brought back to its place as loaded,
// unless the new row's own first steps set that control. Everything the earlier row's motor moved
// stays where it is. Reset (the button) still puts the whole model back.

// A first step done: its control, and whether it slid on its axle (else it was turned, or a
// driving ring shifted).
export type StepDone = { control: number; slide: boolean };

// What the card has set since the model was last as loaded: the row that set it, whether that row
// lifted the model, the parts it froze, and the first steps done.
export type RowSet = { row: number; lifted: boolean; frozen: number[]; steps: StepDone[] };

// What Play on `next` puts back of what an earlier row set: the parts to let go, whether the lift
// comes off, and the first steps to undo (the last done first). Nothing where `next` is the row
// that set it.
export function toPutBack(set: RowSet, next: { n: number; lifted?: boolean; first?: { control: number }[] }): { unfreeze: number[]; unlift: boolean; undo: StepDone[] } {
  if (set.row === next.n) return { unfreeze: [], unlift: false, undo: [] };
  const kept = new Set((next.first ?? []).map((f) => f.control));
  const undo: StepDone[] = [];
  for (const step of [...set.steps].reverse()) {
    if (!kept.has(step.control) && !undo.some((u) => u.control === step.control)) undo.push(step);
  }
  return { unfreeze: [...set.frozen], unlift: set.lifted && !next.lifted, undo };
}
