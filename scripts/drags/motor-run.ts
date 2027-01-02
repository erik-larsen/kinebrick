// What a reading of the sweep (sweep.ts) is worth: a place that is no number, and a motor that was cut off.

// How far each part came at the most, in LDU and in degrees, by its name. A place that is no number is no reading: it is
// kept apart, and the function is then not decided, as the largest of a number and no number is no number.
export class Furthest {
  most = new Map<string, [number, number]>();
  noNumber = new Set<string>();
  note(ref: string, ldu: number, degrees: number) {
    if (!Number.isFinite(ldu) || !Number.isFinite(degrees)) return void this.noNumber.add(ref);
    const was = this.most.get(ref) ?? [0, 0];
    const round = (x: number) => Math.round(x * 100) / 100;
    this.most.set(ref, [Math.max(was[0], round(ldu)), Math.max(was[1], round(degrees))]);
  }
}
// The same for part A, which has one reading of each part (LDU, degrees): the parts without a number, by their names.
// `inTurn`: whether a part was without one at some step of the turn, where its figure is the sum over the steps.
export const noNumberIn = (refs: string[], moved: [number, number][], inTurn: boolean[] = []) => refs.filter((_, i) => inTurn[i] || !moved[i].every(Number.isFinite));
export const noNumberWords = (refs: string[]) => (refs.length ? [`not decided: the place of ${refs.join(', ')} was no number`] : []);

// Why what the motor moved counts for nothing, or null where it counts. `over`: it came as far as the check turned it
// (`asked`, radians), to its ends, or it stopped; else the last guard ended the run after `seconds`.
export function motorGuardOf(run: { over: boolean; ran: boolean; furthest: number; asked: number; seconds: number; said: string }): string | null {
  if (run.over || run.furthest >= run.asked) return null;
  if (!run.ran) return `the motor did not start${run.said ? `: "${run.said}"` : ''}`;
  const degrees = (x: number) => Math.round((x * 180) / Math.PI);
  return `cut off still turning after ${run.seconds} s, at ${degrees(run.furthest)} of ${degrees(run.asked)} degrees`;
}

// A function's verdict: a part without a number decides before all else, whatever the others show.
export const sweptVerdict = (r: { noNumber: number; a: boolean; b: boolean; firstShort: boolean }) => (r.noNumber ? 'not decided' : r.a && r.b && !r.firstShort ? 'shown' : 'not shown');

// What part B's run of a control shows by hand: the parts that moved, and whether the control did. Nothing where its motor was cut off.
export const shownByHand = (run: { guard: string | null; moved: string[]; controlMoved: boolean }) => (run.guard ? { moved: [], controlMoved: false } : { moved: run.moved, controlMoved: run.controlMoved });
