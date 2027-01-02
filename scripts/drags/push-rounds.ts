// How the Play test judges a row whose control is pushed (the orchestrator's ruling of 29 December 2026). In
// PLAY_S seconds such a row seldom came to its end twice, so one that jammed after some rounds read "plays": the
// 42056's wing, and the 9393's tedder arms, which turned back at 0.68 of their 1.52 radians in most rounds.
//
// So each pushed control that has ends plays ROUNDS rounds (to one end, to the other, home), and a run fails if
//   1. an end is short of where the check came to (`turned` in the set's record) by more than SHORT of the
//      control's whole way, or SHORT_LEAST radians where that is more;
//   2. the same end comes at places more than SPREAD radians apart; or
//   3. the motor stops (panel.ts tells: the row is no longer playing).
// A row still going as its time runs out (ROUNDS_MS in panel.ts) is judged by the ends it came to. Where they show no
// fault it is not finished, which is no verdict of the row but of the machine's pace (the 42110's doors on an iMac, 5 ends
// of 6 in 120 s, and 44 s for all of them on a faster one): see roundsLeft. But one that came to fewer than two ends in
// NEVER_S seconds of its own turn never turned back, and fails: it rocks or creeps, and would do so on any machine.
// Not for an endless control nor a spring row: they have no such ends.
import type { PanelRow } from '../../src/panel-rows.ts';

export const ROUNDS = 3;
const SHORT = 0.2;
const SHORT_LEAST = 0.05;
const SPREAD = 0.15;
// Seconds. The slowest controls take about 20 to an end, the 42110's doors on an iMac.
const NEVER_S = 60;

// `reach`: how far the check turned it each way, the least (0 or less) and the most (0 or more), in radians.
export type PushedControl = { part: number; reach: [number, number] };

// A row's pushed controls that have ends. `turned`: the check's record of the row's function, for each control.
export function pushedControls(row: PanelRow, turned: [number, number][] | undefined): PushedControl[] {
  if (row.spring) return [];
  const all = row.controls ?? [{ part: row.control, pushed: row.pushed, endless: row.endless, reach: [Math.min(0, ...(turned?.[0] ?? [])), Math.max(0, ...(turned?.[0] ?? []))] as [number, number] }];
  return all.filter((c) => c.pushed && !c.endless && c.reach[1] > c.reach[0]).map(({ part, reach }) => ({ part, reach }));
}

// How far back a control must come for the page to count an end (see each-frame.ts).
export const turnsBack = ({ reach }: PushedControl) => Math.max(0.02 * (reach[1] - reach[0]), 0.005);

const round = (x: number) => Math.round(x * 100) / 100;

// Why its rounds fail, or null. `ends`: where it turned back, in radians from where it began, one way and the other
// in turn; the page's sign of a turn need not be the check's, so the one that fits better is taken. `going`: it was
// still at it as its time ran out, so that the ends it has not come to are no fault. `atIt`: for how many seconds it had been
// at the turn it was at then, 0 for a control of several that was not the one playing.
export function whyRoundsFail({ part, reach }: PushedControl, ends: number[], going = false, atIt = 0): string | null {
  const seen = ends.slice(0, 2 * ROUNDS);
  if (seen.length < 2 * ROUNDS && !going) return `p${part} came to ${seen.length} ends of ${2 * ROUNDS}`;
  // (Without the seconds: a row's two runs are to give the same reason.)
  if (seen.length < 2 && atIt >= NEVER_S) return `p${part} never turned back in its time (${seen.length} ends of ${2 * ROUNDS})`;
  if (seen.length < 2) return null; // one end alone tells neither which side it is nor whether it comes there again
  const sides = [seen.filter((_, k) => k % 2 === 0), seen.filter((_, k) => k % 2 === 1)].sort((a, b) => a[0] - b[0]);
  const shortBy = ([least, most]: [number, number]) => [Math.max(...sides[0]) - least, most - Math.min(...sides[1])];
  const short = Math.min(Math.max(...shortBy(reach)), Math.max(...shortBy([-reach[1], -reach[0]])));
  const whole = reach[1] - reach[0];
  if (short > Math.max(SHORT * whole, SHORT_LEAST)) return `p${part} ended ${round(short)} rad short of the check, of ${round(whole)}`;
  for (const side of sides) {
    const [least, most] = [Math.min(...side), Math.max(...side)];
    if (most - least > SPREAD) return `p${part} came to the same end at ${round(least)} and at ${round(most)} rad`;
  }
  return null;
}

// How many ends each control came to, for a row still at its rounds as its time ran out, or null where each came to all.
export const roundsLeft = (all: [PushedControl, number[]][]): string | null =>
  all.some(([, ends]) => ends.length < 2 * ROUNDS) ? all.map(([{ part }, ends]) => `p${part} came to ${Math.min(ends.length, 2 * ROUNDS)} ends of ${2 * ROUNDS}`).join(', ') : null;
