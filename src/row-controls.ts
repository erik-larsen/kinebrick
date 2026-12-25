// A row of the Mechanisms card whose function lists several controls worked one at a time (two doors,
// four outriggers, the 8012's twelve leg joints): Play works the first, there and back, then each
// further one that still has something to show, then the first again, and so on until paused (the
// orchestrator's rule of 22 December 2026). A further control is played unless everything it is there to
// show has already been seen to move in this Play: the 42032's second track, which goes round with the
// first, is not played; a second door is.

import type { RowControl } from './panel-rows.ts';

// The smallest motion that counts, in LDU or degrees, as the check's MOVED.
const MOVED = 1;

// One control's turn, there and back: from where it stands to its end one way, to its end the other
// way, and back. `reach`: how far each way (the least, at most 0, and the most, at least 0), in its
// joint's own measure (radians, or LDU for a slide). `at`: where it is, from where it began. `way`: the
// way it went first (1 or -1; 0 until it moves). `leg`: 0, 1, 2, as above; 3 once done. `furthest`: the
// most it has been from where it began.
export type Round = { reach: [number, number]; at: number; way: number; leg: number; furthest: number };
export const newRound = (reach: [number, number]): Round => ({ reach, at: 0, way: 0, leg: 0, furthest: 0 });

// The way it went first, where it has only now moved, by `went`. One that stands at its end as built is
// refused its first leg: it moves in the second, back from the way it was to go. Taken for the first way,
// that made its far end home, and the 8865's row 6 could end 40 LDU out (25 December 2026).
const firstWay = (round: Round, went: number) => (round.way !== 0 || Math.abs(went) <= 1e-9 ? round.way : round.leg === 1 ? -Math.sign(went) : Math.sign(went));

// The way it goes in this leg, and how far it has still to go, that way.
const legWay = (round: Round) => (round.leg === 1 ? -round.way : round.way);
function left(round: Round): number {
  const way = legWay(round);
  const end = round.leg === 2 ? 0 : way > 0 ? round.reach[1] : round.reach[0];
  return way * (end - round.at);
}

// How much of a turn of `angle` this leg has room for.
export function room(round: Round, angle: number): number {
  if (round.way === 0) round.way = Math.sign(angle);
  return Math.sign(angle) * Math.min(Math.abs(angle), Math.max(0, left(round)));
}

// How far this leg has still to go once it has gone `went` further, in its joint's own measure; no end
// is known before it has moved.
export function toEnd(round: Round, went: number): number {
  const way = firstWay(round, went);
  return way === 0 ? Infinity : left({ ...round, way, at: round.at + went });
}

// It went `went`; `met`: it can go no further this way. Whether the leg is over (then it turns back,
// or, with `leg` now 3, it is done).
export function legOver(round: Round, went: number, met: boolean): boolean {
  round.at += went;
  round.furthest = Math.max(round.furthest, Math.abs(round.at));
  round.way = firstWay(round, went);
  if (!met && (round.way === 0 || left(round) > 1e-9)) return false;
  round.leg++;
  return true;
}

// Whether a row's controls are wheels, by their parts' titles. A part its model file brings along may have
// none, or only its number ("13971"): then the others say (the 42057's front wheel).
export function areWheels(titles: string[]): boolean {
  const known = titles.filter((title) => /[a-z]/i.test(title));
  return known.length > 0 && known.every((title) => /^(Wheel|Tyre)\b/.test(title));
}

// The order a row's controls are played in. `apart(part, against)`: where a part is as seen from
// `against` (-1: the frame), and how far one place is from another, in LDU or degrees, whichever is more.
export function controlsInTurn<Place>(controls: RowControl[], placeOf: (part: number, against: number) => Place, far: (a: Place, b: Place) => number) {
  // What the further controls are there to show, where it stood as Play began.
  const watched = controls.slice(1).flatMap((c) => c.shows).map(([part, against]) => ({ part, against, from: placeOf(part, against), seen: false }));
  const allSeen = (c: RowControl) => c.shows.every(([p, a]) => watched.some((w) => w.part === p && w.against === a && w.seen));
  const played = [0]; // the controls that play, by their place in the list
  let now = 0; // the one playing, by its place in `played`
  let rounds = 0; // how many times they have all been played
  const home: [number, number][] = []; // each control played, and how far from where it began it ended
  return {
    // As the parts move: notes what has moved.
    look() {
      if (rounds > 0) return;
      for (const w of watched) if (!w.seen && far(w.from, placeOf(w.part, w.against)) >= MOVED) w.seen = true;
    },
    // Whether the first control shows all there is: it then plays on as a row of one control does.
    firstShowsAll: () => rounds === 0 && played.length === 1 && controls.slice(1).every(allSeen),
    // The one playing is done, `off` from where it began (LDU or degrees): it should be home.
    ended: (off: number) => home.push([controls[played[now]].part, off]),
    // The control to play once the one playing is done.
    next(): RowControl {
      if (rounds === 0) {
        const more = controls.findIndex((c, k) => k > played[now] && !allSeen(c));
        if (more >= 0) played.push(more);
      }
      now++;
      if (now === played.length) {
        now = 0;
        rounds++;
      }
      return controls[played[now]];
    },
    // For the card's note and for tests: the controls played so far, the one playing and the rounds.
    account: () => ({ played: played.map((k) => controls[k].part), now: controls[played[now]].part, rounds, home }),
    place: () => played[now] + 1,
  };
}
export type InTurn = ReturnType<typeof controlsInTurn>;
