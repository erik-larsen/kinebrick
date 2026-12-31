// What a Mechanisms card row sets before its motor runs, and what Play on another row puts back
// (decision 716, as corrected on 18 December 2026 after Erik's report on the 8258: the turntable
// played, then the boom, and the turntable went back to where the model was loaded). Only what the
// earlier row SET is put back: its held parts are let go, its lift is taken off unless the new row
// is lifted too, and each control its first steps set is brought back to its place as loaded,
// unless the new row's own first steps set that control. The friction pins the earlier row freed hold
// again where their parts then stand, unless the new row's list frees them too (`shift`). Everything
// the earlier row's motor moved stays where it is. Reset (the button) still puts the whole model back.

import type { Kinematics } from './kinematics.ts';

// Wheels a row turns together (PanelRow.together) that stand on the ground: the body to turn in their
// place, the drive of the differential between two of them, and how fast for each radian of the wheels
// (see Kinematics.togetherAcross and casingRate). In a corner the differential then lets those two turn
// as they must, and the others roll along on the ground. Turned all at one rate, the 8258's four rear
// wheels could not turn at all once the row before had steered the truck. Null where no two of them
// have a differential between them, or another of them is off the ground.
export function driveOf(kin: Kinematics, wheels: number[]): { body: number; rate: number } | null {
  const onGround = new Set(kin.contactTreads.map((i) => kin.mech.treads[i].body));
  for (const [i, a] of wheels.entries()) {
    for (const b of wheels.slice(i + 1)) {
      if (wheels.some((w) => w !== a && w !== b && !onGround.has(w))) continue;
      const body = kin.togetherAcross(a, [a, b]);
      const rate = body === null ? null : kin.casingRate(a, b, body);
      if (body !== null && rate !== null) return { body, rate };
    }
  }
  return null;
}

// A first step done: its control, and whether it slid on its axle (else it was turned, or a
// driving ring shifted); how far it slid, in LDU along its own axis (not given where it was stopped on
// the way, or where a later step turned it: it is then turned back too). `own`: turned, and the row's motor
// then turned the same control on (see toPutBack); `tell`: writes that row's note; `stood`: where the step left
// it, while its row is the one played; `on`: how far the row's motor has turned it on from there (see leaveSteps).
// `worked` and `held`: the controls its row works and the parts it holds meanwhile (see controlHomeSteps in
// first-steps.ts). `lever`: no first step, but the valve's lever that an air row worked (see noteLever).
export type StepDone = { control: number; slide: boolean; by?: number; own?: boolean; tell?: (text: string, progress?: boolean) => void; stood?: number; on?: number; worked?: number[]; held?: number[]; lever?: true };

// Another row is played: how far the row before turned its own control on, past where its first step had left it, is
// kept with the step. That worked something else than the step had: the 42068's knob p309 raises the boom by 6 radians,
// and with its lever over it then slews it. Row 3 may lower the boom since, and row 8, played again, raises it to where
// it was only by 6 radians and all that it had slewed by (it took the boom as raised until 30 December 2026, and slewed
// it by 2 degrees, between its uprights). `standsAt`: a control's place now, counted as a list counts its steps. The
// row left says that this step is not undone, as no other row undoes it.
export function leaveSteps(steps: StepDone[], standsAt: (control: number) => number) {
  for (const step of steps) {
    if (step.own) step.tell?.('What it moved stays as it is: Reset puts the model back', true);
    if (step.stood === undefined) continue;
    step.on = (step.on ?? 0) + standsAt(step.control) - step.stood;
    delete step.stood;
  }
}

// Where a first step brings its row's own control now, by a list's amount `by`, or null where what it did before still
// stands: past that by what the row's motor has turned it on since. `near`: how near counts as there.
export function ownStep(by: number, before: StepDone | undefined, standsAt: number, near: number): number | null {
  const to = by + (before?.on ?? 0);
  return before?.own && Math.abs(standsAt - to) < near ? null : to;
}

// An air row works its valve's lever, `control`: Play on another row turns it back as it does a first step on a valve,
// and what the row moved stays where it is. Left over, the lever goes on feeding its cylinder, as a set's does: the
// 8862's dipper arm went on to its end beside the boom, or the bucket, that the next row played.
// Only a lever that Play worked: one that a user pushed over by hand is noted nowhere and stays over, as on the set.
export function noteLever(steps: StepDone[], control: number) {
  if (!steps.some((step) => step.control === control)) steps.push({ control, slide: false, lever: true });
}

// What the card has set since the model was last as loaded: the row that set it, whether that row
// lifted the model, the parts it froze, and the first steps done. `pins`: the friction pins rows freed
// that can still turn, each with the row it was freed for last; never one freed by hand (Shift, or
// `free=` in the address), which stays free until Reset.
export type RowSet = { row: number; lifted: boolean; frozen: number[]; steps: StepDone[]; pins?: Map<number, number> };

// What Play on `next` puts back of what an earlier row set: the parts to let go, whether the lift
// comes off, the first steps to undo (the last done first), and the friction pins that hold again.
// Nothing where `next` is the row that set it. A step that turned the row's own control stays: the motor
// turned it on from there, by then for something else. The 42068's knob p309 first raises the boom, then,
// its lever over, slews it: turned back to its angle as loaded, it slewed the boom back, and did not lower it.
export function toPutBack(set: RowSet, next: { n: number; lifted?: boolean; first?: { control: number }[]; shift?: number[] }): { unfreeze: number[]; unlift: boolean; undo: StepDone[]; hold: number[] } {
  if (set.row === next.n) return { unfreeze: [], unlift: false, undo: [], hold: [] };
  const kept = new Set((next.first ?? []).map((f) => f.control));
  const undo: StepDone[] = [];
  for (const step of [...set.steps].reverse()) {
    if (!step.own && !kept.has(step.control) && !undo.some((u) => u.control === step.control)) undo.push(step);
  }
  const hold = [...(set.pins ?? [])].filter(([pin, row]) => row !== next.n && !next.shift?.includes(pin)).map(([pin]) => pin);
  return { unfreeze: [...set.frozen], unlift: set.lifted && !next.lifted, undo, hold };
}

// What a row does before its motor (the earlier row's steps put back, its own first steps, the air they
// set going), while it runs. Play pressed again on the same row meanwhile waits for that same work, and
// does none of its own: it once took the steps for done, as they are marked at their start, freed the
// row's pins and began its motor, with a step still gliding to its place. The 41999's function 7 then had
// 181 bodies, and the glide went on with places for 177 (30 December 2026).
export class RowWait {
  private now: { row: number; undone: number; work: Promise<boolean | string> } | null = null;

  // The work under way for `row`, or null. `undone`: how many times what the card set has been put back
  // (see cardSet in main.ts); work begun before the last of them stops by itself and is no row's.
  of(row: number, undone: number): Promise<boolean | string> | null {
    return this.now && this.now.row === row && this.now.undone === undone ? this.now.work : null;
  }

  // Keeps `work` as the row's until it ends, well or not.
  keep(row: number, undone: number, work: Promise<boolean | string>): Promise<boolean | string> {
    const mine = { row, undone, work };
    const over = () => {
      if (this.now === mine) this.now = null;
    };
    this.now = mine;
    work.then(over, over);
    return work;
  }
}
