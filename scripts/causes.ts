// Why a function doesn't work: one cause from a fixed list, for the function check to write beside
// each result that isn't "works" (see docs/plan.md, phase 1). A cause says where to look, and who
// looks: the function lists, the inference (connections and parts' behaviour), the solver, or the
// check itself.
//
// Most causes are told from the motions the mechanism allows where the control starts (the
// solver's free motions), without dragging anything:
//   - can the control move at all?
//   - can a part that should move, move at all against what it's measured against?
//   - must that part move whenever the control does? If it must, the mechanism is right and the
//     drag fell short. If it needn't, something else may move instead: either nothing ties the two
//     (a connection or mesh is missing), or gears do tie them and the solver chose another motion
//     (a differential's other side, say).

import { Kinematics } from '../src/kinematics.ts';

// Each cause: who looks into it, and what it says, in plain English.
export const CAUSES = {
  'bad-reference': { owner: 'function lists', says: "The function names a part that isn't in the model" },
  'loose-part': { owner: 'inference', says: 'The control, or a part it should move, is loose' },
  // Until the solver gives a second model a frame of its own, it is welded to the main model as
  // loose parts are, so its functions can't count as working either (see Mechanism.frames).
  'control-fixed': { owner: 'inference', says: 'The control is part of the frame, or has no joint to work' },
  'first-failed': { owner: 'check', says: "A control that has to be worked first didn't go" },
  // A function that runs a track (crawler-tracks) whose track isn't read as a loop round the wheel
  // it turns, or a track of the model read round no wheel: its links don't run round with it,
  // whatever the wheel does (the 9391 Crawler Crane's, its links placed by hand, before they were
  // read as a track).
  'track-not-read': { owner: 'inference', says: 'The function runs a track, but no track is read round a wheel it turns, or a track is read round no wheel' },
  'control-jammed': { owner: 'inference', says: "The control has a joint, but nothing lets it move" },
  'part-fixed': { owner: 'inference', says: "A part that should move can't move at all against what it's measured against" },
  'not-driven': { owner: 'inference', says: 'A part that should move can move, but nothing ties it to the control' },
  'other-motion': { owner: 'solver', says: 'Gears tie a part to the control, but the control can also move without it, and did' },
  'stopped-early': { owner: 'solver', says: 'The mechanism is right there, but the drag stopped before half way' },
  // A design whose loop has one link too many for rigid parts (decision 66): the real set moves by
  // the give of its pins and a bending shaft, which is for the dynamics, not this reading.
  'one-link-too-many': { owner: 'solver', says: 'A loop moves only to first order where it was built: rigid parts bind at once, where the real set gives a little at its pins' },
  'too-little': { owner: 'solver', says: 'The control went far enough, but a part it must move hardly moved' },
  // A function worked by a valve's lever whose drive went less than a quarter of a cylinder's
  // stroke at each place, short of its end (the travel rule, decision 584).
  'short-travel': { owner: 'solver', says: "A cylinder the lever's air drives went less than a quarter of its stroke, short of its end" },
  'stay-forced': { owner: 'function lists', says: 'A part that should stay has to move whenever the control does' },
  'stay-chosen': { owner: 'solver', says: 'A part that should stay moved, though the control can move without it' },
  // A wheel, track, engine or shaft (see endless.ts) that a collision stops, where the real part
  // turns without end (decision 279 of 2026-11-21): the parts that met overlap in a motion the real
  // set doesn't make (a leg that swings as the model rolls), or rub where it is built tight. The
  // pair is in the detail, and in collisionStops.
  'stopped-endless': { owner: 'inference', says: 'A part that turns without end is stopped by a collision' },
  // A rigid row (decision 731's order, 2026-12-10): a part the list says stands fixed moved when
  // pushed (see checkRigid in check-functions.ts); the part and the way are in the detail.
  'rigid-moves': { owner: 'inference', says: 'A part the list says stands fixed moves when pushed' },
  'not-sprung': { owner: 'function lists', says: 'A spring row names a part in moves that is on no shock absorber\'s spring' },
  'not-back-sprung': { owner: 'solver', says: 'The springs, let go, did not bring every part back to where it was' },
  'hang-rigid': { owner: 'inference', says: 'The parts a hangs row names cannot move under their weight' },
  'hang-tilts': { owner: 'solver', says: 'A hanging part tilts out of its hang as the control moves what carries it' },
  'hang-unsettled': { owner: 'solver', says: 'The hanging parts are not at rest after their settling' },
  'hang-not-back': { owner: 'solver', says: 'The hanging parts do not come back to where they hung' },
  'hang-carrier-still': { owner: 'function lists', says: 'What carries the hanging parts hardly tilts as the control moves: nothing proved' },
  'shock-on-play': { owner: 'inference', says: 'The loop the shock absorber is in moves only on play' },
  'no-end': { owner: 'function lists', says: 'A slip row whose control meets no end either way' },
  'no-slip': { owner: 'solver', says: 'At the end, the drive stops with the driven side: no clutch slips' },
  'slip-short': { owner: 'solver', says: 'A clutch slips one way only, or slips and does not drive again' },
  // A row that states which way its part goes for which way its control turns (see ways.ts): the way it
  // should go is in the detail.
  'wrong-way': { owner: 'inference', says: 'Everything moves, but a part goes the wrong way for the way its control turns' },
  unknown: { owner: 'check', says: 'None of the above' },
} as const;
export type Cause = keyof typeof CAUSES;
export interface Explained {
  cause: Cause;
  detail?: string; // the part it's about, or what stopped the drag
}

// A radian of turning counts as much as this many LDU of moving (a stud).
const TURN = 20;
// Smaller than this, a row of speeds counts as nothing.
const TINY = 1e-6;

// How body `b` moves against body `a` under each motion: six rows (three of turning, three of
// moving), one column per motion.
function relative(motions: number[][], a: number, b: number): number[][] {
  return [0, 1, 2, 3, 4, 5].map((c) => motions.map((m) => (m[6 * b + c] - m[6 * a + c]) * (c < 3 ? TURN : 1)));
}

// How many of the rows are independent.
function rank(rows: number[][]): number {
  const kept: number[][] = [];
  for (const row of rows) {
    const u = row.slice();
    for (const k of kept) {
      const d = u.reduce((sum, x, i) => sum + x * k[i], 0);
      for (let i = 0; i < u.length; i++) u[i] -= d * k[i];
    }
    const length = Math.hypot(...u);
    if (length > TINY) kept.push(u.map((x) => x / length));
  }
  return kept.length;
}

// A part of a function: its name there, its body, and the body it's measured against.
export interface Listed {
  ref: string;
  body: number;
  against: number;
}

// The cause, for a control that has a joint: `control` is its body and what that turns in, `still`
// the parts that should have moved and didn't, `moved` those that should have stayed and didn't,
// `geared` the bodies gears tie to the control, `far` whether the control went half way, and
// `turned` whether it was turned, not pushed (only a turned control is tried for one link too
// many: a push that sticks is another matter).
// `drag`, if given: what the drag turns the control against (its housing) and about which axis,
// for telling whether a part that should stay could have (see below).
export function causeOf(kin: Kinematics, control: { body: number; parent: number; drag?: { against: number; axis: { x: number; y: number; z: number } } }, still: Listed[], moved: Listed[], geared: Set<number>, far: boolean, turned = true): Explained {
  const early = (): Explained => (turned ? stoppedWhy(kin, control) : { cause: 'stopped-early' });
  const motions = kin.freeMotions();
  const own = relative(motions, control.parent, control.body);
  if (rank(own) === 0) return { cause: 'control-jammed' };
  // Each part's cause, and the worst of them, in this order.
  const order: Cause[] = ['part-fixed', 'not-driven', 'other-motion'];
  let worst: Explained | null = null;
  for (const part of still) {
    const its = relative(motions, part.against, part.body);
    const free = rank(its);
    let cause: Cause | null = null;
    if (free === 0) cause = 'part-fixed';
    else if (rank([...its, ...own]) > free) cause = geared.has(part.body) ? 'other-motion' : 'not-driven';
    if (cause && (!worst || order.indexOf(cause) < order.indexOf(worst.cause))) worst = { cause, detail: part.ref };
  }
  if (worst) return worst;
  if (still.length) return far ? { cause: 'too-little', detail: still[0].ref } : early();
  // Whether the control can turn without the part moving is judged as the drag turns it: against
  // its housing, about its axis, not carried round by what it turns on (the 8838 Shock Cycle's,
  // on a swinging arm: carried round, the control could leave the axle still, but turning, it
  // can't).
  const { drag } = control;
  const turning = drag ? [motions.map((m) => [0, 1, 2].reduce((sum, c) => sum + (m[6 * control.body + c] - m[6 * drag.against + c]) * [drag.axis.x, drag.axis.y, drag.axis.z][c], 0) * TURN)] : own;
  for (const part of moved) {
    const its = relative(motions, part.against, part.body);
    return { cause: rank([...its, ...turning]) > rank(its) ? 'stay-chosen' : 'stay-forced', detail: part.ref };
  }
  return far ? { cause: 'unknown' } : early();
}

// How far apart a loop may be left and still count as closed (the solver's DEAD_POINT_GAP), and
// the two trial steps of the control (radians).
const CLOSED = 1e-3;
const TRIAL = [0.02, 0.01];

// Why a drag that has a way to go stopped before half way: where the control is, it moves, but
// its loops, closed after a step, are left apart by more than CLOSED, a quarter as far for a step
// half as long. They fit only to first order where they were built, as a design with one link
// too many does on rigid parts (the 42060 Roadwork Crew's steering, whose crank turns the track
// rod's middle on a circle the knuckles' arms don't). Else the drag just stopped early.
function stoppedWhy(kin: Kinematics, control: { body: number; parent: number }): Explained {
  const link = kin.parentLink(control.body);
  const motion = link && kin.jointMotion(link.joint);
  if (!link || !motion) return { cause: 'stopped-early' };
  const start = kin.snapshot();
  const gaps = TRIAL.map((step) => {
    const gap = kin.advance(motion, step, link.joint);
    kin.restore(start);
    return gap;
  });
  const ratio = gaps[0] / Math.max(gaps[1], 1e-12);
  return gaps[0] > CLOSED && ratio > 3 && ratio < 5 ? { cause: 'one-link-too-many' } : { cause: 'stopped-early' };
}

// Whether a joint lies on a closed loop of joints: its two bodies are still joined, through
// other joints, without it. Gears, worms, chains and couplings don't count. A control whose
// joint is on such a loop turns one of the loop's links itself (the 9392 Quad Bike's
// handlebars); one whose joint isn't reaches any loop only through them (the 8273's winch knob).
export function onALoop(mech: { joints: { bodyA: number; bodyB: number }[] }, joint: number): boolean {
  const j = mech.joints[joint];
  const seen = new Set([j.bodyA]);
  let front = new Set([j.bodyA]);
  while (front.size) {
    const next = new Set<number>();
    for (let k = 0; k < mech.joints.length; k++) {
      if (k === joint) continue;
      const x = mech.joints[k];
      for (const [from, to] of [[x.bodyA, x.bodyB], [x.bodyB, x.bodyA]]) {
        if (!front.has(from) || seen.has(to)) continue;
        if (to === j.bodyB) return true;
        seen.add(to);
        next.add(to);
      }
    }
    front = next;
  }
  return false;
}
