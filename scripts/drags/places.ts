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

// What stops a control each way, asked of the page: its joint is turned one way and the other from where it stands, as the
// page turns it, and put back. For each way the two parts that meet there (one part twice: the ground; null: no contact)
// and where the joint then stands, in radians from its place as loaded; or null for a way that it goes `far` or more (as
// `moved` counts it) or once round, or where it has no joint that turns.
export type Stop = { met: [number, number] | null; at: number | null };
export const stopsOf = (part: number, far: number) => `(() => {
  const k = window.kinebrick;
  const body = k.firstSteps.stepBody(k, ${part});
  const link = k.kin.parentLink(body);
  if (!link || k.mech.joints[link.joint].kind !== 'revolute') return [null, null];
  const was = k.kin.snapshot();
  const place = () => k.kin.poses[0].clone().invert().multiply(k.matrices()[${part}]).elements.slice();
  const from = place();
  const went = () => Math.max(...place().map((x, i) => Math.abs(x - from[i]) * (i >= 12 ? 1 : 20)));
  // The first way is towards a greater angle as built: read afresh after a lever's shift, the joint may count the other way.
  const sign = k.firstSteps.fromAsBuilt?.(k, ${part}, 1) ?? 1;
  return [sign, -sign].map((way) => {
    k.kin.holdWhatTheDragDoesntNeed(body, () => k.kin.jointMotion(link.joint) !== null, link.joint);
    try {
      for (let round = 0; round <= 2 * Math.PI; round += 0.025) {
        // (A step is cut short to where nothing meets, so the pair that cut it is kept.)
        let met = null;
        const turned = k.kin.turnJoint(link.joint, way * 0.025, () => {
          const pair = k.setup.blockedBy();
          if (pair) met = pair;
          return pair === null;
        });
        if (went() >= ${far}) return null;
        if (Math.abs(turned - way * 0.025) > 1e-9) return { met, at: sign * k.firstSteps.stepOffset(k, ${part}) };
      }
      return null;
    } finally {
      k.kin.letGoAfterDrag();
      k.kin.restore(was);
    }
  });
})()`;

// Which of the contacts that stop a control now (`stops`, each way) the earlier row left, of those and of what stops it in
// the model as loaded: one that does not stop it there, on a way that goes further there. Null where it is not stopped by
// a contact both ways, or by none that the earlier row left. (As loaded it is asked without what the later row does before
// its motor: its first steps, freed pins, lift and held parts. A control that a pin holds until then goes no way there
// that says anything, and any contact counts as left: to be thought of in reading scripts/gate-close.ts's list.)
const NO_FURTHER = 0.02; // radians: how much further a control may go as loaded that is counted as no further
export function leftInWay(stops: (Stop | null)[], asLoaded: (Stop | null)[]): boolean[] | null {
  const same = (a: Stop | null, b: Stop) => !!a?.met && !!b.met && Math.min(...a.met) === Math.min(...b.met) && Math.max(...a.met) === Math.max(...b.met);
  // (The first way is towards a greater angle, the second towards a lesser one: see stopsOf.)
  const asFar = (s: Stop, way: number) => s.at !== null && !!asLoaded[way] && (asLoaded[way].at! - s.at) * (way ? -1 : 1) <= NO_FURTHER;
  if (!stops.every((s) => s?.met)) return null;
  const left = stops.map((s, way) => !asFar(s!, way) && !asLoaded.some((l) => same(l, s!)));
  return left.includes(true) ? left : null;
}

// The controls that the card itself says ran into something both ways, each with the two pairs of parts, first the way
// it went first (see cardTurn in src/main.ts). Of a row of one control it says none; nor of one that swung a
// tenth or more of its way: for those the test asks stopsOf.
export const cardStops = '(window.kinebrick.cardTurn?.()?.blocked ?? []).map(({ part, met }) => ({ part, stops: met.map((pair) => ({ met: pair, at: null })) }))';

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

// The controls that the page has turned home since this was last asked, as they barred the way of what a first step set
// (kinebrick.turnedHome, see src/first-steps.ts; none on a page that keeps no such account).
export const turnedHome = '(() => { const all = [...(window.kinebrick.turnedHome ?? [])]; window.kinebrick.turnedHome?.clear(); return all; })()';

// How far a control is from its place as loaded: the least of its ways from its place on the frame and on what carries
// it (its poses then and now, one against each). Either will do: a control held by the frame and by a part that moved
// may be reached through that part (see Kinematics.parentLink), and has then not left its place on the frame.
export const offPlace = (loaded: number[][], now: number[][]) => Math.min(...loaded.map((pose, k) => moved(pose, now[k])));
