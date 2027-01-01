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

// How far each control of a row goes as the row plays, and what its motor meets, noted in the page from here on
// (window.asPlayed), each control against what it is measured against (see Seen). Looked at on every frame drawn: how far
// it `went` from where it stood, as `moved` counts it, and the `ends` of its way, in radians from its place as loaded,
// counted as its joint turns as built. (Looked at every 200 ms, the 42096's push of 0.1 radian there and back was seen
// as 0.1 to 0.4 LDU after row 2, and as 1.6 alone.) And the pairs of parts that stopped the motor, each with
// the least and the greatest place that they refused each control (null for one that was not on its way then). One part
// twice: the ground. On every frame on which `before` still holds (asked in the page: the row is at its first steps, which
// are not its motor's doing) it starts afresh, and so it does where it is asked for once more.
// Of the `others`, parts that are not the row's controls, only how far they went is noted, after the controls'.
// (Turning the control about once the row is paused is no such note: it chooses afresh what else is to hold still, and the
// 8063, steered hard over, then went round and round where its row's motor turned back at the trailer each time.)
//
// And when each frame was drawn, in ms (window.frameTimes, afresh with the rest): a motor turns further in a longer
// frame, and may then get past what stops it in short ones. The 8245's arm p242 stands after row 2 in frames of 17 ms and
// swings in frames of 33 (30 December 2026).
type Ends = [number, number];
export type Played = { went: number[]; ends: Ends[]; met: { pair: [number, number]; at: (Ends | null)[] }[] };
export const notePlayed = (controls: Seen[], before = 'false', others: Seen[] = []) => `(() => {
  const k = window.kinebrick;
  const parts = ${JSON.stringify(controls.map(([p]) => p))};
  const itself = (k.setup.blockedByItself ??= k.setup.blockedBy);
  let mech = null;
  let signs = [];
  const places = () => {
    // (Read afresh after a lever's shift, a joint may count the other way.)
    if (mech !== k.mech) [mech, signs] = [k.mech, parts.map((p) => k.firstSteps.fromAsBuilt?.(k, p, 1) ?? 1)];
    return parts.map((p, i) => signs[i] * k.firstSteps.stepOffset(k, p));
  };
  const poses = () => ${placesOf([...controls, ...others])};
  let from = poses();
  let stood = places();
  const wide = (ends, at) => (ends ? [Math.min(ends[0], at), Math.max(ends[1], at)] : [at, at]);
  const seen = (window.asPlayed = { went: from.map(() => 0), ends: stood.map((at) => wide(null, at)), met: [] });
  const times = (window.frameTimes = []);
  const look = (time) => {
    if (window.asPlayed !== seen) return;
    times.push(time);
    stood = places();
    const now = poses();
    if (${before}) {
      from = now;
      times.length = 0;
      Object.assign(seen, { went: from.map(() => 0), ends: stood.map((at) => wide(null, at)), met: [] });
    } else {
      seen.ends = seen.ends.map((ends, i) => wide(ends, stood[i]));
      now.forEach((at, i) => (seen.went[i] = Math.max(seen.went[i], (${moved})(from[i], at))));
    }
    requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
  k.setup.blockedBy = () => {
    const pair = itself();
    if (!pair) return pair;
    const now = places();
    let known = seen.met.find((m) => m.pair[0] === pair[0] && m.pair[1] === pair[1]);
    if (!known) seen.met.push((known = { pair: [pair[0], pair[1]], at: parts.map(() => null) }));
    known.at = known.at.map((ends, i) => (Math.abs(now[i] - stood[i]) > 1e-6 ? wide(ends, now[i]) : ends));
    return pair;
  };
})()`;

// The middle length of a frame, in ms, of when each was drawn; NaN for fewer than two.
export function middleFrame(times: number[]): number {
  const lengths = times.slice(1).map((t, k) => t - times[k]).sort((a, b) => a - b);
  return lengths.length ? lengths[lengths.length >> 1] : NaN;
}

// What stopped control `k` (its place in what notePlayed was given) at the two ends of its way, the greater first, as the
// later row played after the earlier one (`after`), by how far it goes and what it meets played `alone`. A contact is
// 'left' by the earlier row where the control goes further that way alone, and does not meet those two parts there then;
// its 'own' where alone too it is stopped by them at an end of its way; and 'unseen' where it does not come so far
// alone, so that nobody saw whether it would meet them. One that it meets at that place alone too, but got past, is
// none of these: whether it gets past is the control's own matter (the 8081's door does so in some plays only), and
// the pair is judged as any other. Nothing met (null) is an end too where alone it goes just as far that way: a row that
// pushes its control one way and lets it come back asks no more of it (the 42125's wheels). Null where an end is
// none of these, or where the earlier row left none of them.
const AT_ITS_END = 0.002; // radians: a place that a contact refused lies past the end of the way, or short of it by no more
const NO_FURTHER = 0.02; // radians: how much further a control may go alone that is counted as no further, and how near two places are one
export type Stop = { met: [number, number] | null; why: 'left' | 'own' | 'unseen' };
export function leftInWay(after: Played, alone: Played, k: number): Stop[] | null {
  const key = (pair: [number, number]) => [...pair].sort((a, b) => a - b).join();
  // Whether a contact refused control `k` a place past that end of its way, or short of it by next to nothing.
  const atEnd = (played: Played, m: Played['met'][number], end: number) => !!m.at[k] && (end ? 1 : -1) * (m.at[k][end] - played.ends[k][end]) >= -AT_ITS_END;
  const own = new Set(alone.met.filter((m) => atEnd(alone, m, 0) || atEnd(alone, m, 1)).map((m) => key(m.pair)));
  const stops = [1, 0].flatMap((end): Stop[] => {
    const sign = end ? 1 : -1;
    const furthest = sign * after.ends[k][end];
    const more = sign * alone.ends[k][end] - furthest;
    const met = after.met.filter((m) => atEnd(after, m, end)).sort((a, b) => sign * (b.at[k]![end] - a.at[k]![end]))[0];
    if (!met) return Math.abs(more) <= NO_FURTHER ? [{ met: null, why: 'own' }] : [];
    const there = met.at[k]![end];
    const passed = more > NO_FURTHER && alone.met.some((m) => key(m.pair) === key(met.pair) && !!m.at[k] && there >= m.at[k]![0] - NO_FURTHER && there <= m.at[k]![1] + NO_FURTHER);
    if (passed && !own.has(key(met.pair))) return [];
    return [{ met: met.pair, why: own.has(key(met.pair)) ? 'own' : more > NO_FURTHER ? 'left' : 'unseen' }];
  });
  return stops.length === 2 && stops.some((s) => s.why === 'left') ? stops : null;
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

// The controls that the page turned to make room for a first step of the earlier row, each with how far, in radians
// (kinebrick.madeRoom, set once the turn is done and emptied with turnedHome; none on a page that keeps no such account).
export const madeRoom = '[...(window.kinebrick.madeRoom ?? [])]';

// How far parts go from where they stood (see moved), the furthest of all looks. Begun afresh (`again`) where the page
// itself moved them by right: what follows counts from there, and it tells how far they had gone till then.
export class Followed {
  most: number[];
  constructor(private from: number[][]) {
    this.most = from.map(() => 0);
  }
  see(now: number[][]) {
    this.most = this.most.map((by, k) => Math.max(by, moved(this.from[k], now[k])));
  }
  again(now: number[][]): number {
    this.see(now);
    const gone = Math.max(0, ...this.most);
    this.from = now;
    this.most = now.map(() => 0);
    return gone;
  }
}

// A part a row works or lists to move; each control of a row that works several in turn (the 42113's row 1 turns its
// levers p591 and then p594, which row 4's first step sets), and what that control moves, which the card keeps beside it
// and not in the row's `moves` (the 42042's row 11, whose second stick slides the ring p578 that row 5's first step sets).
export const lists = (row: Pick<PanelRow, 'control' | 'moves' | 'controls'>, part: number) =>
  row.control === part || row.moves.some(([p]) => p === part) || !!row.controls?.some((c) => c.part === part || c.shows.some(([p]) => p === part));

// The parts that must stand where the earlier row of a switch left them: up to four of those it lists to move, its
// control, what a first step of either row sets and what the new row lists left out. After an air row too: Play on
// another row turns its valve's lever home before that row's motor starts (noteLever in src/row-settings.ts), so the
// next row's pump no longer works its cylinder. They are measured from that moment, and the switch is made while a
// cylinder is going (see switchTo and airWorks in switch.ts). Until 31 December 2026 air rows were left out here, for
// the 8851's stick, which went on moving after its valve's row: that was the fault itself.
type Shown = Pick<PanelRow, 'control' | 'moves' | 'controls' | 'first'>;
export const leftStanding = (from: Shown, to: Shown): Seen[] => {
  const set = (row: Shown, part: number) => (row.first ?? []).some((f) => f.control === part);
  return from.moves.filter(([p]) => p !== from.control && !set(from, p) && !set(to, p) && !lists(to, p)).slice(0, 4);
};

// How far a control is from its place as loaded: the least of its ways from its place on the frame and on what carries
// it (its poses then and now, one against each). Either will do: a control held by the frame and by a part that moved
// may be reached through that part (see Kinematics.parentLink), and has then not left its place on the frame.
export const offPlace = (loaded: number[][], now: number[][]) => Math.min(...loaded.map((pose, k) => moved(pose, now[k])));
