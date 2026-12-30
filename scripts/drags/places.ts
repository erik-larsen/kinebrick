// How the card's switching test (switch.ts) measures where parts are. Apart from it so that tests can load this
// without a page: placesOf and carrierOf give the text of an expression, which the test has the page work out.
import type { PanelRow } from '../../src/panel-rows.ts';

// Where parts are as the frame sees them, and how far one moved between two readings (as menu.ts counts it).
// Where the part is, not its body's pose: where gears come into mesh the viewer reads the mechanism afresh
// from where it stands (readWhereItIs in main.ts), and every body's pose then starts again from there. By
// the pose, the 952's steering seemed to go back as its harrow was lowered onto its power take-off.
// Each part with the part it is measured against (-1: the frame), as a row's list has them.
export type Seen = [number, number];
export const placesOf = (parts: Seen[]) => `(() => { const k = window.kinebrick; const at = k.matrices(); return ${JSON.stringify(parts)}.map(([p, against]) => (against < 0 ? k.kin.poses[0] : at[against]).clone().invert().multiply(at[p]).elements.slice()); })()`;
export const moved = (a: number[], b: number[]) => Math.max(...a.map((x, k) => Math.abs(x - b[k]) * (k >= 12 ? 1 : 20)));

export const MOVED = 1; // LDU, a turn counted by what it moves a point 20 LDU out (as menu.ts)

// How far each control of a row must go after a switch, from how far the row played alone moves it in the test's
// time (`alone`, the row's first control first): this share of that, and MOVED at least. A motor that turns round at
// both ends of its control's way can always go half the way, wherever the row before had left the control, so a sound
// row comes near a half and not far under it; a tenth less is for the looks, 200 ms apart, that miss its ends. The
// 8245's arm p242 twitches by 0.4 to 2.7 after its row 2, and goes 213 alone (30 December 2026). A control that the row
// alone does not move by MOVED (one of several, that it does not come to in the time) is not asked, but for the first,
// of which MOVED is asked. (One that goes less than twice MOVED alone may miss that from the middle of its way.)
export const LEAST_SHARE = 0.4;
export const leastWays = (alone: number[]): number[] => alone.map((a, i) => (a >= MOVED ? Math.max(MOVED, LEAST_SHARE * a) : i === 0 ? MOVED : 0));

// What a row's motor meets as it plays, noted in the page from here on (window.metAsPlayed): of each of `parts` how far
// it stood at the least and at the greatest, in radians from its place as loaded, counted as the joint turns as built;
// and the pairs of parts that stopped it, each with the least and the greatest place that they refused it (null for one
// of `parts` that was not on its way then). One part twice: the ground. Asked for once more, it starts afresh.
// (Turning the control about once the row is paused is no such note: it chooses afresh what else is to hold still, and the
// 8063, steered hard over, then went round and round where its row's motor turned back at the trailer each time.)
type Ends = [number, number];
export type Played = { ends: Ends[]; met: { pair: [number, number]; at: (Ends | null)[] }[] };
export const noteMet = (parts: number[]) => `(() => {
  const k = window.kinebrick;
  const parts = ${JSON.stringify(parts)};
  const itself = (k.setup.blockedByItself ??= k.setup.blockedBy);
  let mech = null;
  let signs = [];
  const places = () => {
    // (Read afresh after a lever's shift, a joint may count the other way.)
    if (mech !== k.mech) [mech, signs] = [k.mech, parts.map((p) => k.firstSteps.fromAsBuilt?.(k, p, 1) ?? 1)];
    return parts.map((p, i) => signs[i] * k.firstSteps.stepOffset(k, p));
  };
  let stood = places();
  const wide = (ends, at) => (ends ? [Math.min(ends[0], at), Math.max(ends[1], at)] : [at, at]);
  const seen = (window.metAsPlayed = { ends: stood.map((at) => wide(null, at)), met: [] });
  k.setup.blockedBy = () => {
    const pair = itself();
    const now = places();
    if (!pair) {
      stood = now;
      seen.ends = seen.ends.map((ends, i) => wide(ends, now[i]));
      return pair;
    }
    let known = seen.met.find((m) => m.pair[0] === pair[0] && m.pair[1] === pair[1]);
    if (!known) seen.met.push((known = { pair: [pair[0], pair[1]], at: parts.map(() => null) }));
    known.at = known.at.map((ends, i) => (Math.abs(now[i] - stood[i]) > 1e-6 ? wide(ends, now[i]) : ends));
    return pair;
  };
})()`;

// The contacts that stopped control `k` (its place in what noteMet was given) at the two ends of its way, the greater
// first, as the later row played after the earlier one (`after`), each with whether the earlier row `left` it there: played
// `alone`, the control went further that way, and was not stopped by those two parts. Null where it had not a contact at
// both ends, or none that the earlier row left.
const AT_ITS_END = 0.05; // radians: as near the end of its way as a motor's step brings a control that meets something
const NO_FURTHER = 0.02; // radians: how much further a control may go alone that is counted as no further
export function leftInWay(after: Played, alone: Played, k: number): { met: [number, number]; left: boolean }[] | null {
  const key = (pair: [number, number]) => [...pair].sort((a, b) => a - b).join();
  const own = new Set(alone.met.filter((m) => m.at[k]).map((m) => key(m.pair)));
  const stops = [1, 0].flatMap((end) => {
    const sign = end ? 1 : -1;
    const furthest = sign * after.ends[k][end];
    const met = after.met.filter((m) => m.at[k] && sign * m.at[k][end] >= furthest - AT_ITS_END).sort((a, b) => sign * (b.at[k]![end] - a.at[k]![end]))[0];
    return met ? [{ met: met.pair, left: sign * alone.ends[k][end] - furthest > NO_FURTHER && !own.has(key(met.pair)) }] : [];
  });
  return stops.length === 2 && stops.some((s) => s.left) ? stops : null;
}

// The part that `row`'s motor moves (a control of the row, or a part it lists to move) and that carries `part`, the
// nearest first; -1 (the frame) where there is none.
// Play on another row leaves it where the motor brought it (see row-settings.ts), so a control of the row's first
// steps that hangs on it is back at its place once it is back on that part, not on the frame: the 42031's knob p139
// sits on the boom that its row slews, and stood 133 LDU off at gate 762 with its joint back at 0.
//
// With `against`, the parts that the row's list measures its parts against count too, for the row played next: what
// turns under the frame carries it as well. The 8270's frame is its upper works, under which row 1 turns the chassis,
// with the four lock pins of row 5 back in it: 148 to 167 LDU off by the frame (gate 763, 5 then 1).
export const carrierOf = (row: Pick<PanelRow, 'control' | 'controls' | 'moves' | 'first'>, part: number, against = false) => {
  const own = [row.control, ...(row.controls ?? []).map((c) => c.part), ...row.moves.flatMap(([p, a]) => (against && a >= 0 ? [p, a] : [p]))].filter((p) => !(row.first ?? []).some((f) => f.control === p));
  return `(() => { const { kin, mech } = window.kinebrick; for (let l = kin.parentLink(mech.bodyOf[${part}]); l; l = kin.parentLink(l.parent)) { const p = ${JSON.stringify(own)}.find((q) => mech.bodyOf[q] === l.parent); if (p !== undefined) return p; } return -1; })()`;
};

// How far the model's springs stand from rest: the most of any one, in LDU. A row that works a spring lets all of them
// settle (see runSpring in src/interaction.ts), so what an earlier row left pressed on one comes home as it plays,
// and by right (the 42124's rows 5, 6 and 7, gate 763). Steering leaves them within 0.02, pressing one by half its
// travel 0.7 or more.
export const springsOut = `(() => { const { kin, mech } = window.kinebrick; return Math.max(0, ...mech.joints.map((j, i) => (j.spring && j.kind === 'slide' ? Math.abs(kin.slideOffset(i) - j.spring.rest) : 0))); })()`;
export const SPRING_PRESSED = 0.1;

// Which of `parts` a part that `row`'s first steps slide out goes through, asked of the model as loaded. Play on another
// row may turn them back to their places as loaded before that part goes in again (see holesInLineSteps in
// src/first-steps.ts): the 8270's legs, by its lock pins. Only those it goes through itself: the 42078's door, whose lock
// bars go through other parts, is to stay open, and a part that goes home unforeseen fails, and is looked at.
export const lockedBy = (row: Pick<PanelRow, 'first'>, parts: number[]) =>
  `(() => { const { mech } = window.kinebrick; const locks = ${JSON.stringify((row.first ?? []).filter((f) => f.slide).map((f) => f.control))}; return ${JSON.stringify(parts)}.map((p) => mech.connections.some((c) => (c.female === p && locks.includes(c.male)) || (c.male === p && locks.includes(c.female)))); })()`;

// Which of the earlier row's control (the first) and what it moves went home by right, of where each stood in the model as
// loaded and where it stands at the end: one that `may` (see springsOut and lockedBy); and, where the page itself says
// that it turned the control home (`turned`, see turnedHome), the control, and with it what it carries: the 42114's hood,
// which bars its grille. That first steps were put back is not enough: Play that wrongly takes a control home does that
// too, as the 8258's crane once went back to where it was loaded, the row's lever with it (Erik, 18 December 2026).
export const wentHome = (may: boolean[], loaded: number[][], ended: number[][], turned: boolean): boolean[] => {
  const there = may.map((_, k) => moved(loaded[k], ended[k]) < MOVED);
  return may.map((m, k) => there[k] && (m || (turned && there[0])));
};

// The controls that the page turned home before the row now playing, as they barred the way of what a first step set
// (kinebrick.turnedHome, which the page empties as the next putting back begins: see src/first-steps.ts; none on a page
// that keeps no such account).
export const turnedHome = '[...(window.kinebrick.turnedHome ?? [])]';

// A part a row works or lists to move; each control of a row that works several in turn (the 42113's row 1 turns its
// levers p591 and then p594, which row 4's first step sets), and what that control moves, which the card keeps beside it
// and not in the row's `moves` (the 42042's row 11, whose second stick slides the ring p578 that row 5's first step sets).
export const lists = (row: Pick<PanelRow, 'control' | 'moves' | 'controls'>, part: number) =>
  row.control === part || row.moves.some(([p]) => p === part) || !!row.controls?.some((c) => c.part === part || c.shows.some(([p]) => p === part));

// How far a control is from its place as loaded: the least of its ways from its place on the frame and on what carries
// it (its poses then and now, one against each). Either will do: a control held by the frame and by a part that moved
// may be reached through that part (see Kinematics.parentLink), and has then not left its place on the frame.
export const offPlace = (loaded: number[][], now: number[][]) => Math.min(...loaded.map((pose, k) => moved(pose, now[k])));
