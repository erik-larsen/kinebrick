// The frame figure of a row in the Play test (panel.ts), from its plays from Reset.
//
// It was the better of two plays, as load only slows a frame. That hid what is not load (31 December 2026, in gate
// 764's records of 1,008 rows): 24 rows were under the bar in their first play alone, so they stood on one play, the
// second; and a row that falls only in some plays passed in most tests (the 8275's function 5, whose motor creeps on
// for 21 to 42 frames in 18 plays of 32, passed in 7 tests of 10).
//
// So the first play is kept apart (`firstPlay`): shown beside the figure, and no part of it (see FIRST_PLAY_COUNTS in
// green.ts). The figure comes from the plays after it:
//   - one, the second play, where the first is at BAR_FPS or more and the second at AGAIN_FPS or more;
//   - else three, and the middle one is the figure;
//   - and where those three lie on both sides of the bar, or a stored record says that the row's nine did, nine: with
//     UNDER_MOST or more of them under the bar the row is under it. The figure is then the third lowest, which is
//     under the bar in just that case, so that whatever reads a figure needs no rule of its own.
// `plays` on the figure says how many plays it is from, and how many of those were under the bar. Load is judged as
// ever, by the figure's own (noProof in green.ts).
import { MOST_LOAD } from '../green.ts';
import { AGAIN_FPS, BAR_FPS, type FrameFigures } from './drag.ts';

const SOME = 3;
export const MANY = 9;
export const UNDER_MOST = 3;

export type RowFigure = FrameFigures & { plays: { of: number; under: number } };

const under = (f: { worst: number }) => f.worst < BAR_FPS;
const mixed = (all: { worst: number }[]) => all.some(under) && !all.every(under);

// Whether a stored figure is one of nine plays on both sides of the bar: its row is played nine times at once.
export const wasMixed = (fps?: { plays?: { of: number; under: number } }): boolean => fps?.plays?.of === MANY && fps.plays.under > 0 && fps.plays.under < MANY;

// How many plays after the first a row needs, from the figures it has: `first`, and those after it, `later`.
export function playsNeeded(first: { worst: number }, later: { worst: number }[], known = false): number {
  if (known) return MANY;
  if (!later.length || (!under(first) && later[0].worst >= AGAIN_FPS)) return 1;
  return later.length >= SOME && mixed(later.slice(0, SOME)) ? MANY : SOME;
}

// The row's figure from the plays after its first (null: none). Of an even number, as where a play was cut off, the lower middle.
export function rowFigure(later: FrameFigures[]): RowFigure | null {
  if (!later.length) return null;
  const sorted = [...later].sort((a, b) => a.worst - b.worst);
  const at = later.length >= MANY ? UNDER_MOST - 1 : Math.floor((sorted.length - 1) / 2);
  return { ...sorted[at], plays: { of: later.length, under: later.filter(under).length } };
}

// The plays that a row's first play is judged by, each in the model opened afresh for it (KB_PANEL_OPENED in panel.ts; the
// orchestrator, 31 December 2026): the first alone where it is at AGAIN_FPS or more, else three, of which the middle one
// counts (rowFigure): the 42055's function 6 gave 10, 9 and 10. One under AGAIN_FPS at a load over MOST_LOAD is no proof
// and is left out, and the three are all from a quiet machine. Null: another play is needed.
export function openedPlays<T extends { worst: number; load: number }>(plays: T[]): T[] | null {
  const quiet = (f: T) => f.load <= MOST_LOAD;
  const first = plays.find((f) => f.worst >= AGAIN_FPS || quiet(f));
  if (!first) return null;
  if (first.worst >= AGAIN_FPS) return [first];
  const three = plays.filter(quiet).slice(0, SOME);
  return three.length === SOME ? three : null;
}
// The most plays a row gets for that, those left out for the load counted too.
export const OPENED_MOST = 6;
