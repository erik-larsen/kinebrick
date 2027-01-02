// Why a row of the Mechanisms card does not pass its Play (see panel.ts).
import { type LoopMoved, loopWords } from '../loop-joints.ts';
import { type Heard, thrownIn } from './page-errors.ts';

export const MOVED = 1; // LDU or degrees, as the check's MOVED
// The most a row of several controls plays: each of the 8012's twelve leg joints goes on until it stops, or
// once round, there and back: about 100 radians in all, 65 s at TURNS_RPM (panel.ts).
export const TURNS_MS = 120_000;
// The most a pushed row plays for its ROUNDS rounds (push-rounds.ts): the slowest, the 42065's function 5, takes 65 s.
export const ROUNDS_MS = 120_000;

// A control of a row of several that was played. `offHome`: how far from home it ended its first turn, which only one whose
// turn was over has.
export type ControlPlayed = { part: number; moved: number; shows: [number, number][]; offHome?: number };

// What the reason is read from: a run's record, without the rest of it.
export interface Played {
  noNumber?: number[]; // the parts whose place was no number in any reading: what the others show is then no proof
  air?: { reached: string[]; timedOut: boolean };
  controlMoved: number;
  kept: boolean;
  rounds?: { why: string | null; left?: string };
  moves: [number, number][];
  controls?: { all: boolean; played: ControlPlayed[] };
  stays: [number, number][];
  errors?: Heard[];
  loops?: LoopMoved[];
  paused: number;
  alone: boolean;
}

// The parts that the page watches at each frame, each with the part it is measured against: first those listed to stay and the
// controls of a row of several with what they show, whose figures panel.ts reads by their place in this list; then the
// parts listed to move and the control, which are there only so that a frame without a place is seen.
export const eachFrameOf = (row: { stays: [number, number][]; moves: [number, number][] }, byFrame: [number, number][], control: [number, number]) => [...row.stays, ...byFrame, ...row.moves, control];

// The parts of `parts` that had a frame in which their place was no number, by what the page kept of each at every frame
// (EACH_FRAME's stop()): its figures leave such a frame out.
export const noNumberIn = (parts: number[], each: number[][] | null) => parts.filter((_, i) => (each?.[i]?.[4] ?? 0) > 0);

// The controls of a row of several that are judged by what they moved: all of them once all had played, and where the time ran
// out before that, those whose turn was over. The one still at its turn may not have moved yet: see notFinished.
const judged = (r: Played) => (r.controls?.played ?? []).filter((c) => r.controls!.all || c.offHome !== undefined);
const still = (controls: ControlPlayed[]) => controls.filter((c) => c.moved < MOVED).map((c) => `p${c.part}`);
const showsNothing = (controls: ControlPlayed[]) => controls.flatMap((c) => c.shows.filter(([, m]) => m < MOVED).map(([p]) => `p${c.part}: p${p}`));

// Why a run fails, the first that holds, or null where it passes, or where it is only not finished (see notFinished).
export const reasonOf = (r: Played) =>
  r.noNumber?.length ? `the place of ${r.noNumber.map((p) => `p${p}`).join(', ')} was no number`
  : r.air?.timedOut ? 'the air did not finish'
  : r.air && !(r.air.reached.includes('down') && r.air.reached.includes('up')) ? `the valve did not reach a place (${['down', 'up'].filter((p) => !r.air!.reached.includes(p)).join(', ')})`
  : r.controlMoved < MOVED ? 'the control did not move'
  : !r.kept ? 'it stopped at an end without turning back'
  : r.rounds?.why ? r.rounds.why
  : r.moves.some(([, m]) => m < MOVED) ? `a listed part did not move (${r.moves.filter(([, m]) => m < MOVED).map(([p]) => `p${p}`).join(', ')})`
  : still(judged(r)).length ? `a further control did not move (${still(judged(r)).join(', ')})`
  : showsNothing(judged(r)).length ? `a further control did not move its parts (${showsNothing(judged(r)).join(', ')})`
  : r.stays.some(([, m]) => m >= MOVED) ? `a part listed to stay moved (${r.stays.filter(([, m]) => m >= MOVED).map(([p, m]) => `p${p} by ${m}`).join(', ')})`
  : thrownIn(r.errors ?? []).length ? thrownIn(r.errors!).join(', ')
  : loopWords(r.loops ?? []).length ? loopWords(r.loops!).join(', ')
  : r.paused >= MOVED ? 'it moved while paused'
  : !r.alone ? 'another row went on playing'
  : null;

// What a run that shows no fault had still to do as its time ran out, or null where it was done. It tells how fast the
// machine is and not whether the row plays, so it is no reason against the row (the orchestrator, 2 January 2027).
// It names the control whose turn was not over where that has not moved yet, and how many ends each pushed control came to.
export const notFinished = (r: Played): string | null => {
  const at = still((r.controls?.played ?? []).filter((c) => !judged(r).includes(c)));
  const left = [r.rounds?.left, at.length ? `${at.join(', ')} did not move yet` : null].filter(Boolean).join('; ');
  return r.controls && !r.controls.all ? `not every control had played within ${TURNS_MS / 1000} s, and it was still going${left ? ` (${left})` : ''}`
    : r.rounds?.left ? `${r.rounds.left} within ${ROUNDS_MS / 1000} s, and it was still going`
    : null;
};

// For how many seconds the control now playing has been at its turn: since the row's motor `started`, or since the page said
// that another turn was over. `turn`: the page's account (cardTurn in main.ts), null where one control plays on alone.
export const turnClock = (started: number) => {
  let [over, since] = [0, started];
  return (turn: { home: unknown[] } | null, now = Date.now()): number => {
    if (turn && turn.home.length !== over) [over, since] = [turn.home.length, now];
    return (now - since) / 1000;
  };
};

// What a row's runs make of it: it plays where every one passes; it is not finished where none shows a fault and one or
// more were still going as their time ran out; else it does not play. The first two are its two runs from the model as
// loaded, those after them the runs after a stage 2 row. Null where there is no run: nothing was seen to play.
export type Verdict = 'plays' | 'does not play' | 'not finished';
export function verdictOf(runs: { reason: string | null; unfinished?: string }[]): { verdict: Verdict; reason: string | null } | null {
  if (!runs.length) return null;
  const [first, second] = runs;
  const bad = runs.slice(0, 2).filter((r) => r.reason);
  const twice =
    bad.length === 0 ? null
    : runs.length === 1 || (bad.length === 2 && first.reason === second.reason) ? first.reason
    : bad.length === 1 ? `unsteady: one of two runs failed (${bad[0].reason})`
    : `${first.reason}; then ${second.reason}`;
  const reason = twice ?? runs.slice(2).find((r) => r.reason)?.reason ?? null;
  if (reason) return { verdict: 'does not play', reason };
  const left = [...new Set(runs.flatMap((r) => r.unfinished ?? []))];
  return left.length ? { verdict: 'not finished', reason: left.join('; then ') } : { verdict: 'plays', reason: null };
}
