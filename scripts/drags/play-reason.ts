// Why a row of the Mechanisms card does not pass its Play (see panel.ts).
import { type LoopMoved, loopWords } from '../loop-joints.ts';
import { type Heard, thrownIn } from './page-errors.ts';

export const MOVED = 1; // LDU or degrees, as the check's MOVED
// The most a row of several controls plays: each of the 8012's twelve leg joints goes on until it stops, or
// once round, there and back: about 100 radians in all, 65 s at TURNS_RPM (panel.ts).
export const TURNS_MS = 120_000;

// What the reason is read from: a run's record, without the rest of it.
export interface Played {
  noNumber?: number[]; // the parts whose place was no number in any reading: what the others show is then no proof
  air?: { reached: string[]; timedOut: boolean };
  controlMoved: number;
  kept: boolean;
  rounds?: { why: string | null };
  moves: [number, number][];
  controls?: { all: boolean; played: { part: number; moved: number; shows: [number, number][] }[] };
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

// Why a run fails, the first that holds, or null where it passes.
export const reasonOf = (r: Played) =>
  r.noNumber?.length ? `the place of ${r.noNumber.map((p) => `p${p}`).join(', ')} was no number`
  : r.air?.timedOut ? 'the air did not finish'
  : r.air && !(r.air.reached.includes('down') && r.air.reached.includes('up')) ? `the valve did not reach a place (${['down', 'up'].filter((p) => !r.air!.reached.includes(p)).join(', ')})`
  : r.controlMoved < MOVED ? 'the control did not move'
  : !r.kept ? 'it stopped at an end without turning back'
  : r.rounds?.why ? r.rounds.why
  : r.moves.some(([, m]) => m < MOVED) ? `a listed part did not move (${r.moves.filter(([, m]) => m < MOVED).map(([p]) => `p${p}`).join(', ')})`
  : r.controls && !r.controls.all ? `not every control had played within ${TURNS_MS / 1000} s`
  : r.controls?.played.some((c) => c.moved < MOVED) ? `a further control did not move (${r.controls.played.filter((c) => c.moved < MOVED).map((c) => `p${c.part}`).join(', ')})`
  : r.controls?.played.some((c) => c.shows.some(([, m]) => m < MOVED)) ? `a further control did not move its parts (${r.controls.played.flatMap((c) => c.shows.filter(([, m]) => m < MOVED).map(([p]) => `p${c.part}: p${p}`)).join(', ')})`
  : r.stays.some(([, m]) => m >= MOVED) ? `a part listed to stay moved (${r.stays.filter(([, m]) => m >= MOVED).map(([p, m]) => `p${p} by ${m}`).join(', ')})`
  : thrownIn(r.errors ?? []).length ? thrownIn(r.errors!).join(', ')
  : loopWords(r.loops ?? []).length ? loopWords(r.loops!).join(', ')
  : r.paused >= MOVED ? 'it moved while paused'
  : !r.alone ? 'another row went on playing'
  : null;
