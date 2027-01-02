// Pointer interaction in the 3D view (see "Viewer" in the README):
//   hover    highlight the part under the pointer, tint its body, label it
//            (a link of a track or chain stands for its whole loop: see linkOnWheel)
//   press    show how the grabbed point can move: an arrow (push) or an arc (turn), with Tech Hints
//            on (Appearance.hints, decision 695); with Tech Hints off, neither is drawn
//   drag     move the mechanism so the grabbed point follows the pointer
//   release  leave the model where it is
//   Alt-click   freeze a part, or unfreeze it
//   Ctrl-click  keep a part that spins on an axle turning on its own (a motor), or any other
//               part moving as a push would; again, the other way; again, stop it
// Dragging on empty space turns the camera instead.
//
// There are three kinds of drag:
//   push  for parts that don't spin on an axle (the frame): the grabbed point follows the
//         pointer along whatever straight-line motion the mechanism allows.
//   turn  for parts that spin on an axle (gears, cranks, tyres): the part turns about its
//         axle, relative to whatever the axle is mounted in, to follow the pointer around.
//   shift  for parts that slide into set positions (a gearbox's driving ring): the part jumps
//          to the position nearest the pointer along its slide, and the mechanism is worked
//          out afresh.

import { HandSlip } from './slip.ts';
import { MotorEnds } from './motorEnds.ts';
import type { Stepper } from './inference/steppers.ts';
import { endSteps, endStrike, holdPawls, pawlStrike, settleKicks, stepsWorked } from './steps.ts';
import {
  Box3,
  Camera,
  ConeGeometry,
  CylinderGeometry,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  Ray,
  Quaternion, Raycaster,
  Sphere,
  TorusGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { acceleratedRaycast, MeshBVH } from 'three-mesh-bvh';
import { Appearance } from './appearance.ts';
import { Kinematics, type KinematicsState, LEAST_SLIDE_STEP, LEAST_TURN_STEP, WEIGHT_REST } from './kinematics.ts';
import { Mechanism, motorRunPart } from './mechanism.ts';
import { goesNear, rollStraight, rollsAlong, rollsStraight, sparingDirections, aimJoint, dragJoint, grabOffAxle, grabRoundOrigin, holdForPush, jointsToStanding, leastSquares, ownSlide, pointDirections as directionsOf, pushAsFarAs, pushOn, turnRound, pushDirections, waysOnFrame, beforeStep, shareToEnd, stepToEnd } from './push.ts';
import { letGoOwnSlides } from './slide.ts';
import { carBody, trainOnTrack } from './track.ts';
import { runSteps, turnFar } from './pieces.ts';
import { noteNoWay, noWayHere, pushMayStand } from './givesWay.ts';
import { carriedAlong } from './carriedAlong.ts';
import { heldBack, type HeldPair, stepHoldingBack } from './heldBack.ts';
import { AIR_WAIT_MS } from './airPlay.ts';
import { legOver, newRound, room, toEnd, type Round, type Stops } from './row-controls.ts';
import { mixes, nullSpace } from './linalg.ts';
import { knobTurn } from './turn.ts';
import { cursorFor } from './cursor.ts';
import type { PanelRow } from './panel-rows.ts';
import { type Doing, noteThrown, throwOn, type UnderWay } from './page-errors.ts';
import { Carried, RowAsker, type RowsAt, wentAlong } from './hint.ts';
import { coastKind, coasts, coastStep, ENDLESS_ROLES, pullShare, rampSpeed, releaseSpeed, restFloor, REST_TIME } from './feel.ts';

const HANDLE_COLOUR = 0x1d6fe0;
const ARROW_LENGTH = 40; // LDU, each way
const ARC_ANGLE = 1.8; // radians covered by the turning arc (about 100 degrees)
const MIN_ARC_RADIUS = 10; // LDU, so an arc grabbed near the axle is still visible
// Largest distance the grabbed point moves in one push step, in LDU. Smaller is more exact.
const MAX_STEP = 1;
// The shortest step of a push that ends where a control's round turns back or is home (LDU).
const ROUND_END_STEP = 0.01;
// A push that goes with nothing in its way takes longer steps, up to this (LDU), so the model keeps up
// with the pointer (the orchestrator's mend (3) of 2026-12-10: the 42129, pushed along the ground at
// one step of MAX_STEP a frame, rolled 16 LDU a second and trailed a 2 s stroke by 24 s). A plate's
// height: no part passes through another between two collision tests. See pushTowards.
const PUSH_STEP_MOST = 8;
// How far a longer push step's point may land from where its motion aimed it (LDU; see take in
// pushTowards).
const LONG_STEP_OFF = 0.01;
// Most push steps towards one pointer position.
const MAX_STEPS = 60;

// How much nearer the pointer (pixels) a hand's step must promise to bring the point, for it to be tried again shorter
// after it went past the nearest place (see nearestShare). Less, and the part rests.
const NEARER_LEAST = 0.02;
// Largest turn a drag makes in one go, in radians (as Kinematics.turnJoint's steps).
const TURN_STEP = 0.035;
// Most time spent moving the mechanism in one frame of a drag, in milliseconds. Pointer
// movements are gathered up and worked through a frame at a time, so a big model on a slow
// computer still redraws; what's left is done in the next frame.
const FRAME_BUDGET = 25;
// The label at the pointer: how far it stays from the window's edges, and from the pointer.
const LABEL_EDGE = 4;
const LABEL_GAP = 14;

// Where the label goes: below the pointer and to its right; on the other side where it would leave the window
// there; and where it fits on neither side, against the window's edge.
export function labelPlace(x: number, y: number, width: number, height: number, windowWidth: number, windowHeight: number): { left: number; top: number } {
  const along = (at: number, long: number, end: number) => {
    if (at + LABEL_GAP + long <= end - LABEL_EDGE) return at + LABEL_GAP;
    if (at - LABEL_GAP - long >= LABEL_EDGE) return at - LABEL_GAP - long;
    return Math.max(LABEL_EDGE, end - LABEL_EDGE - long);
  };
  return { left: along(x, width, windowWidth), top: along(y, height, windowHeight) };
}

// A message in the label (such as "Froze gear 1") stays up this long, in milliseconds, unless
// the pointer moves this far away, in pixels. (A click nearly always moves the pointer a
// little, so a message that went at the first move would hardly be seen.)
const MESSAGE_TIME = 2000;
const MESSAGE_MOVE = 40;
// A press that moves less than this (pixels) before it is let go is a click (see magnetPress).
const CLICK_MOVE = 4;
// What is said where a step of the solver throws (see watched).
export const WENT_WRONG = 'Something went wrong in this motion, and it was put back';
// Said where a press or a row asked which friction pins hold a part, and the helper that finds them failed.
export const NO_HELPER = 'The helper that finds the friction pins holding a part failed: try again';
// How fast a part driven by Ctrl-click turns, relative to what its axle is mounted in.
// How fast a part kept turning turns at first, in revolutions per minute (a quarter turn a second).
export const DEFAULT_RPM = 15;
// Largest step a part kept turning takes, in radians (15 degrees): one frame's turn up to
// 150 rpm at 60 frames a second, with room to spare at 100 rpm when a frame runs long. Bigger
// than a drag's steps, to keep up on big models; it's just as exact, except where it runs into
// something, so it creeps up to that in a drag's steps.
const MOTOR_MAX_STEP = (15 * Math.PI) / 180;
// Once its frames are timed, a frame's turn is one step, of up to MOTOR_BIG_STEP: a solve has a part
// that doesn't go by the step's size, and the 8258's boom and the 42054's, in 15 degree steps from
// 2026-12-11 to 2026-12-12, took two solves for a turn the frame before had taken in one, at half
// the turn in 6 s and two thirds of the frames (decision 739's gate).
const MOTOR_BIG_STEP = (45 * Math.PI) / 180;
// A HOLD, to go when the solver closes a screw after a step (24 December 2026, the orchestrator's
// ruling): a motor that turns a linear actuator's screw takes steps of 9 degrees at most, the most a
// frame turns at DEFAULT_RPM. The solver ties the speeds of a screw and its rod, not where they are, so
// a long step leaves the rod beside its place: the 42081's bucket (function 3, p553 turned back to its
// end, about 20 LDU of rod) 0.0412 LDU short in steps of 9 degrees, 0.2144 in steps of 45, and too far
// the other way. At a row's own speed (PanelRow.rpm) a frame would ask up to 45. Such a row falls behind
// its speed where a step is slow; without the hold it keeps it. To take it off: this, motorBigStep,
// motorSteps's `big`, and Kinematics.turnsAScrew.
const SCREW_STEP = (9 * Math.PI) / 180;
// The most a part kept turning turns in one piece of a frame (6 degrees, a frame's turn at 60 rpm and
// 60 frames a second): a frame that asks more (a fast motor, a slow frame, what a frame owes after a
// rest or a shift) is taken in pieces of this size, each a frame of its own (see runMotor), so that
// a slow frame ends where a row of fast frames would. In Node, on the 42039's selector lever p716
// (18 December 2026): frames of 6 degrees turned back at its two stops, 24 and -36 degrees; one frame
// of 13 degrees carried it past the first stop to 39; a frame of 36 that met a stop was undone whole
// and the motor turned back from where that frame began, between 7 and -12 degrees; in pieces of 6
// every frame length turned back within a piece of the two stops.
// Only for a part that has an end to meet (the orchestrator's ruling of 18 December 2026): a wheel
// or a shaft that turns without end has no stop to pass, and in a heavy model a piece a frame would
// turn it at a sixth of its speed. So a Mechanisms card row whose check found no end for its control
// (PanelRow.endless), or a part kept turning by hand whose body holds a part that turns without end
// (ENDLESS_ROLES, as its coast is judged), takes the frame whole, in one step of up to
// MOTOR_BIG_STEP, until it meets something or turns back in this run; from then on, in pieces.
// Contacts are tested where a piece ends, not between, and need not be (measured on 26 December 2026, on 987
// stored functions, each turned both ways in pieces of this size): in one piece some part moves more than 5 LDU
// on 683 of them, more than 40 on 48 and more than 80 on 9, but only the 41999 Crawler's body shell, 184 LDU
// a piece, jumps a contact so (its function 7: from 0.003 to 0.031 radian). A test with the parts placed halfway
// by calculation also found contacts that smaller steps don't meet, on functions that work.
const MOTOR_PIECE = (6 * Math.PI) / 180;
const HOOK_MARGIN = 3; // (see runMotor)
const HOOK_PIECE = (2 * Math.PI) / 180; // the least a piece turns where a winch's hook is nearly up (see runMotor)

// How long a piece of a frame of `all` seconds is, for a part kept turning at `speed` radians a
// second: the whole frame where it takes its frames whole, else what turns MOTOR_PIECE.
export function motorPiece(all: number, speed: number, whole: boolean): number {
  return whole ? all : Math.min(all, MOTOR_PIECE / speed);
}
// How fast a card row's push goes, in LDU a second, so that its part turns `turn` radians a second: `each`, how far it
// turned for each LDU of the step before (none, or not known yet: at `usual`, the speed of a push by hand, which is
// that of DEFAULT_RPM).
export function pushSpeed(usual: number, turn: number, each: number | undefined): number {
  const pace = turn / ((DEFAULT_RPM / 60) * 2 * Math.PI);
  return each ? Math.min(Math.max(turn / each, pace * usual * PUSH_SLOWEST), pace * usual * PUSH_FASTEST) : pace * usual;
}
// Steps are full solves, and a frame's turn may need more than one. On a big model (the 6990
// monorail, 36 ms a step) that makes the frame longer, so the next frame's turn bigger, so more
// steps: down to 10 frames a second, the part jumping (Erik saw it above 70 rpm). So a frame turns
// only as far as fits in MOTOR_FRAME_BUDGET, at what its turns have been costing (see motorSteps),
// and at least MOTOR_LEAST_TURN: the part runs slower than asked. A frame's turn costs a part
// that goes by its angle (a solve's pieces, the collision tests, the search for a contact at an
// end) and a part that doesn't (the 8258's boom, 33 ms a frame at any angle), read from the frames
// before (see motorSteps). Where the angle's part is most of it, larger steps save nothing:
// with them (fewer, up to 45 degrees, until 2026-12-11) the 9392's steering swung end to end each
// frame, 25 degrees in 240 ms, and the 42000's 7.5 degrees in 450 to 560 ms, at 2 to 4 frames a
// second on Play against 38 to 55 by hand (decision 738).
const MOTOR_FRAME_BUDGET = 30; // ms
const MOTOR_LEAST_TURN = (0.5 * Math.PI) / 180;
// The frame deadline (ruled 2026-12-09): a frame whose turn has taken MOTOR_FRAME_DEADLINE leaves
// a shift then due (a catch turned past its shift angle, see runMotor) to the next frame, which
// does only that, so a turn and the mechanism worked out afresh are never one task; and after a
// frame that took longer than MOTOR_SLOW_FRAME the motor rests MOTOR_REST, doing nothing, so the
// page draws and answers a click in between. The time it rests, and a frame that only shifts,
// is added to its next turn, up to MOTOR_MOST_SECONDS, the most a frame gives it (main.ts's
// animation loop), so each turn is as large as it would have been without them. On the 42070's selector (function 4) each pass
// shifted a ring in the frame of its turn: frames of 1.5 to 4.9 s one after another, and a click
// on Reset waited 30 s for the frames a browser needs to take it. The rest also lets a reading
// in after a long frame: the 42115's steering (function 4) swings its rack to 9 LDU either way in
// its long frames and back near 0 in short ones, and with no rest the card test's readings got in
// only after the short ones and read 0.5 (a listed part did not move); with it they read 9.
const MOTOR_FRAME_DEADLINE = 100; // ms
// How many times a motor's turn that is under way may be refused in one frame, and go on (see Kinematics.triesLeft).
// Where that is not enough to find an end, the next frame goes on looking from there, in steps a half
// or a quarter of the last one refused, and so on down to the least step there is (LEAST_TURN_STEP), as a turn that looks for it
// all at once does: the part comes to its end slowing down over a few frames, and not in one long one. A
// count and not a time, so that where a row ends does not depend on the machine.
const MOTOR_TRIES = 1;
const SEARCH_STEPS = 4;
const MOTOR_CLOSED = 0.01; // LDU: how far open the loops may stand, at most, where the motor goes on past a place with nothing met
const MOTOR_SLOW_FRAME = 1000; // ms
const MOTOR_REST = 200; // ms
const MOTOR_MOST_SECONDS = 0.1;

// How much further than its pull went (radians) a paddle played on the card is asked what stops it, and how
// long it rests at its stop, and again after its click: the 42083's pull is 3.4 degrees, two frames long.
const PADDLE_REACH = 0.02;
const PADDLE_REST = 400; // ms

// The air on the Mechanisms card (stage 3, ruled 2026-12-09): Play on an air row works its valve
// as a hand does. It turns the row's control till the valve's lever stands at `down`, waits for the
// air to stop driving (AirPlay), turns it to `up`, waits again, and so on while it plays: Erik's
// card cycles the mechanism through its range. The control turns a frame at a time at the motor's
// speed (with the motor's frame deadline), the lever's angle followed through the control's ratio
// to it (see Valve). A wait that runs past AIR_WAIT_MS (src/airPlay.ts) stops the row: the air did
// not finish.
// Near enough to its place, the lever is at it (radians).
const AIR_AT = (1 * Math.PI) / 180;
// A valve a control works (found by main.ts, see airValveOf): the lever's angle now, its places'
// angles, and how far it turns for each radian of the control's joint.
export interface Valve {
  angle: () => number;
  places: { down: number; middle: number; up: number };
  ratio: number;
}

// What the motor's frames have cost: the time a frame takes at any turn (`fixed`, ms, null till
// measured; see motorSteps), and the time each radian of turn adds to it (`perRadian`, null till
// measured), both smoothed, and how many frames were timed, on one Kinematics. A frame's time is its
// turns', its holds left out. The first frame's is no measure: it held the 42054's boom 262 ms for
// 30 degrees, against 45 ms for 10 after it, and the turns after it stayed small for seconds.
export type MotorCost = { fixed: number | null; perRadian: number | null; frames: number };
// Every MOTOR_PROBE_EVERY frames, the second one first, a frame turns only MOTOR_LEAST_TURN, so its
// time is the fixed part.
const MOTOR_PROBE_EVERY = 16;

// The cost after one more frame's turn (radians) and time (ms).
export function costWith(cost: MotorCost | null, turn: number, ms: number): MotorCost {
  if (!cost) return { fixed: null, perRadian: null, frames: 1 };
  const frames = cost.frames + 1;
  if (cost.frames % MOTOR_PROBE_EVERY === 1) return { ...cost, fixed: cost.fixed === null ? ms : 0.7 * cost.fixed + 0.3 * ms, frames };
  const each = Math.max(ms - (cost.fixed ?? 0), 0) / Math.max(Math.abs(turn), MOTOR_LEAST_TURN);
  return { ...cost, perRadian: cost.perRadian === null ? each : 0.7 * cost.perRadian + 0.3 * each, frames };
}

// A frame's turn for the part kept turning, `angle` (radians), split into steps: as far as it
// turns this frame and the largest step it takes (MOTOR_MAX_STEP before any frame is timed, then
// the turn itself, up to `big`). The rule: every
// MOTOR_PROBE_EVERY frames one turns only MOTOR_LEAST_TURN, which measures what a frame costs at any
// turn (the fixed part); the others turn as far as fits in MOTOR_FRAME_BUDGET, or in 1.5 times the
// fixed part where that is longer, at what each degree beyond the fixed part has cost. The first
// frame turns all of it, and so does the first after the measure. The part runs slower than asked where it doesn't fit, rather than
// chopping, and what it fell short of isn't made up later.
// Why the fixed part is measured: frames timed one after another can't tell a cost by the frame from
// a cost by the angle. Taken for one, a cost by the frame shrank the turn to the least: the 8258's
// boom (33 ms a frame at any angle) and the 42054's (20 or 45 ms) went half a degree a frame, the
// 42054's boom hardly moving in the card test; taken for the other, a cost by the angle swung the
// 9392's steering end to end each frame, 25 degrees in 240 ms, at 2 to 4 frames a second on Play
// against 38 to 55 by hand (decisions 738 and 739).
export function motorSteps(angle: number, cost: MotorCost | null, big = MOTOR_BIG_STEP): { angle: number; maxStep: number } {
  if (cost === null) return { angle: Math.sign(angle) * Math.min(Math.abs(angle), MOTOR_BIG_STEP), maxStep: Math.min(MOTOR_MAX_STEP, big) };
  if (cost.frames % MOTOR_PROBE_EVERY === 1) return { angle: Math.sign(angle) * Math.min(Math.abs(angle), MOTOR_LEAST_TURN), maxStep: MOTOR_BIG_STEP };
  const fixed = cost.fixed ?? 0;
  const budget = Math.max(MOTOR_FRAME_BUDGET, 1.5 * fixed);
  const fit = cost.perRadian !== null && cost.perRadian > 0 ? Math.max((budget - fixed) / cost.perRadian, MOTOR_LEAST_TURN) : Infinity;
  // As many steps as fit in the budget at what one costs, and one where a step alone is over it: at
  // 200 rpm a frame of a tenth of a second asks 120 degrees, three steps of 126 ms on the 42082.
  const most = Math.max(1, Math.floor(MOTOR_FRAME_BUDGET / Math.max(fixed, 1e-9))) * big;
  const turn = Math.min(Math.abs(angle), fit, most);
  return { angle: Math.sign(angle) * turn, maxStep: Math.min(Math.max(turn, MOTOR_MAX_STEP), big) * (1 + 1e-9) };
}

// How fast a part kept moving (Ctrl-click on a part that's pushed) moves: this much of the
// model's size along the way it moves, per second.
const MOVE_SPEED = 0.1;
// A Mechanisms card row's push of a part on a joint that turns goes at the speed of a turn instead (see pushSpeed): at
// a tenth of the model's size a second the 42111's front (function 9) took 9.8 seconds there and back, 3.3 at 15 rpm,
// and the 42106's legs (function 4) a seventh of a second, a flutter. It is the turn of the part's own joint or of the
// part, whichever is more. In six rows of 57 the joint stands (the 42066's p994, function 7, swings on one above it);
// and by the joint alone the 42111's rear axle (function 6), which turns twice as far as its joint, turned round short
// of its ends in some rounds and jammed. But within these bounds, times MOVE_SPEED's: where the point that is pushed
// stands nearly still as the part turns, it would creep, and where the part hardly turns, race. (The 42021's suspension
// arms, function 2, need 15 times.)
const PUSH_SLOWEST = 0.1;
const PUSH_FASTEST = 20;
// How long a frame goes on with weight steps, once it has done one (ms; see weighFrame).
const WEIGH_FRAME_MS = 4;
// A spring row's push (see startSpring): its step (LDU, one a frame), and the most it pushes a control.
const SPRING_PUSH_STEP = 1;
const SPRING_PUSH_MOST = 200;

// Whether a part kept turning by hand slips the clutches on its path at an end (decision 755, stage 4).
// Off in gate 757, whose sweep found three faults of this path (the 42052's motor functions, the 42129's
// differential lock and the 42054's cab), and on again with their mends (see HandSlip in slip.ts and
// restore in kinematics.ts; tests/hand-slip.test.ts). The check's slip (checkSlip) and the card's rows
// don't come here.
const SLIP_BY_HAND = true;

// A part's name as the clutch rules know it: an OMR model's own copy of a part ("42100 - 46834.dat")
// by the library part it copies.
const clutchName = (name: string) => name.replace(/^.* - /, '').toLowerCase();

export interface InteractionSetup {
  renderer: WebGLRenderer;
  camera: Camera;
  controls: OrbitControls;
  ldrawSpace: Object3D; // the group in LDraw coordinates
  model: Object3D;
  partNames: string[];
  places?: () => Matrix4[]; // where each part now stands (see turnFar in pieces.ts)
  mech: Mechanism;
  kin: Kinematics;
  appearance: Appearance;
  partTitle: (name: string) => Promise<string>;
  rowsAt?: RowsAt; // which of the Mechanisms card's rows move a part (see src/hint.ts); none where the model has no card
  onMoved: () => void; // called after the mechanism moves
  onFreezeChanged: () => void; // called after a part is frozen or unfrozen
  rowPlayed?: () => number | null; // the Mechanisms card's row that plays now, by its number, for the page's list of errors
  onMotorChanged: () => void; // called after a part starts or stops being kept turning
  onHandMotor?: () => void; // called before a part is set turning by hand (Ctrl-click)
  onTurned: (part: number, angle: number) => void; // called after a drag turns a part like a knob, by `angle` radians about its joint
  onDragEnded: (firstStep?: boolean, stays?: number) => void; // called after any drag; `firstStep` after a control turned as a function's first step (see first-steps.ts); `stays`, a part a first step slid that no longer slides from there (else -1)
  // A paddle has clicked a pin wheel a step on (see endStrike in steps.ts).
  onClicked?: () => void;
  shiftDue?: () => boolean; // whether a changeover catch now holds its driving ring at another click-in place than the one it's in (then onDragEnded shifts it)
  shiftReads?: () => boolean; // whether that shift's reading of the mechanism is still being made beside the page: a motor waits for it
  onMotionStarted: () => void; // called as a drag that moves the mechanism, or a part kept turning or moving, starts
  allowScrub: (needed: number) => number | null; // lets the tyres scrub `needed` (a fraction of how far they roll) and a little over, if that's within the Tyre scrub option's limit: the new allowance in percent, or null if it isn't
  scrubLimit: number; // the most the Tyre scrub option allows, in percent
  blockedBy: () => [number, number] | null; // two parts now passing through each other, or slid to the end of their travel, if any
  longStep?: boolean; // a push's longer step is being tried (see PUSH_STEP_MOST): what it meets stops nothing, and the sweep counts no stop for it
  slideOf: (part: number) => Slide | null; // how a part slides, if it does
  stickOf: (part: number) => { ends: Vector3[]; position: number } | null; // where a gear lever's stick ends in each of its gate positions (LDraw coordinates), and which it's in, if it's one
  shiftStick: (part: number, position: number) => void; // clicks a gear lever into one of its gate positions
  shift: (part: number, position: number) => void; // slides a part to one of its positions
  flipSwitch?: (part: number) => string | null; // flips a train track's switch, saying so, if the part is one (see trains.ts)
  magnetHint?: (part: number) => string | null; // what a click on a train's magnet would do, for its label, or null if the part is none (see couplings.ts)
  coupleWhatMet?: () => string | null; // couples two of a train's free magnets that have met, saying so (the mechanism and solver are then new); null where none have
  say?: (text: string) => void; // a line of text on the summary line for a few seconds
  clickMagnet?: (part: number) => string | null; // a train's magnet clicked: lets go or couples, saying so; null if the part is none
  pinsToFree: (part: number, search?: boolean, at?: Vector3, exact?: boolean) => Promise<number[]>; // the friction pins not yet free that hold a part still, if freeing them lets it move (none if they wouldn't, or can't be found); with `search` false, not by the trial search; with `exact`, only if they give it an exact motion
  againstWorm?: (part: number) => boolean; // whether a part goes only by turning a worm from its gear's side, which locks (see onlyAgainstWorm)
  pinsToShift: (part: number) => Promise<{ pins: number[]; why: 'more' | 'joints' | 'helper' | null }>; // the friction pins a press with Shift frees (see pinsForShift), and if none, why
  freePins: (pins: number[], forMotor?: boolean) => void; // frees those pins, working the mechanism out afresh as a shift does; `forMotor`: for a motor that starts, not by a hand's press
  inView?: () => boolean; // true in a view of the Views card other than Default (see views.ts): parts aren't hovered, picked or dragged then
  freeClutches?: (parts: number[]) => void; // frees those clutches to slip, as friction pins are freed (see src/slip.ts)
  readAhead?: (clutches: number[]) => void; // has the model read beside the page with those clutches freed too, for a slip to come (see HandSlip)
  readingAhead?: () => boolean; // whether such a reading is still to come
  slideOnAxle?: (part: number, pull?: boolean) => boolean; // asks for a part to slide on its axle (decision 206 of 2026-11-18, see slidesAsked), or with `pull` for a pin to be pulled: whether it can
  slidOut?: () => void; // reads the model afresh with the parts asked to slide where they now stand (a first step's slide at a hole's end, see slideFirstSteps)
  unslideOnAxle?: (part: number) => boolean; // takes back a slide asked for, so the part turns again (decision 305): whether it was asked
  springs?: () => boolean; // whether a drag let go has the springs bring the shock absorbers back (decision 755; option=springs or the Springs tick, see settleOn)
  weight?: () => (() => boolean) | null; // with the Weight option on and parts that hang by their weight (Kinematics.weights), what lets a weight step stand (see weighFrame); else null
  feel?: boolean; // the feel of decision 632 (on unless option=plain or the browser's reduced motion; decision 695): the pull's lag, the coast on release, the motor's ramp (see src/feel.ts)
  airDriving?: () => boolean; // whether the air is still driving a cylinder (see AirPlay.driving)
  startHintHelper?: () => Worker; // starts the helper that finds what the card's rows move (see src/hint.ts); without it, a row is known by its list and by what it has moved
  builtAt?: (part: number) => Vector3; // where a part is as built, for the helper
  steeringGiven?: () => number[] | null; // the steering bodies' parts the solver was given, for the helper's (see HintQuestion)
  clicks?: (part: number) => boolean; // whether a part clicks into set places (a slider's ring or rider, a gear lever's stick): a look-up, for the pointer's look on hover (see cursorFor)
}

// A part that slides into set positions, as it is now (LDraw coordinates, LDU).
export interface Slide {
  at: Vector3; // where the part is
  dir: Vector3; // the way it slides
  position: number; // how far along its slide it is
  built?: number; // how far along it was in the model as loaded (a row's first step is counted from there: see first-steps.ts)
  positions: number[]; // where it can click in
}

// Shifting a sliding part.
interface Shift {
  pointerId: number;
  part: number;
  startX: number; // where the pointer was pressed
  startY: number;
  startPosition: number; // where the part was then
  lever: boolean; // a gear lever clicking between its gate positions, rather than a part sliding
}

// A push's closing on what stopped it, begun in one frame and gone on with in the next (see pushTowards): the halves still to
// come, as measured where it began; where the pointer was then, and the hand's way there; and where everything stood last.
interface Closing {
  goOn: (deadline: number, whole: boolean) => boolean; // whether it is through; else what is left is kept on the drag again
  target: Vector2;
  way: Vector2;
  state: KinematicsState;
}
// Whether a closing goes on: nothing has moved since, and the hand still pulls that way (as noWayHere tells it). Pulled
// another way, a whole step is tried afresh.
function goesOnClosing(kin: Kinematics, closing: Closing, target: Vector2, from: Vector2): boolean {
  if (!Kinematics.sameState(closing.state, kin.snapshot())) return false;
  if (target.equals(closing.target)) return true;
  const way = target.clone().sub(from);
  return way.dot(closing.way) > 0.99 * way.length() * closing.way.length();
}
interface Drag {
  pointerId: number;
  part: number; // the part grabbed
  body: number;
  grabStart: Vector3; // the grabbed point, in the body's starting position
  joint: number; // the joint the body turns on (turn), or -1 (push)
  startAngle: number; // how far that joint had turned when the drag started (turn only)
  arc: Group | null; // turn only
  lastX: number; // the pointer's previous position (turn only)
  lastY: number;
  failed?: boolean; // a step of it threw, and that was said
  owed: number; // how far the joint has still to turn to catch up with the pointer (turn only)
  sideOn: boolean; // its plane of turning is seen edge-on, so it's turned by pushing its near side (turn only)
  rayShift?: Vector3; // a drag begun on a link of a loop's run: from where the pointer took it to where its run meets the wheel (see linkOnWheel)
  putSlidesBack: () => void; // puts back the friction on the slides the drag let go (see letGoOwnSlides)
  steps: { steppers: Stepper[]; from: number }; // the steppers whose pawls the drag carries, and its body's joint angle at the start (see src/steps.ts)
  reheld?: boolean; // a train's push held afresh where it stands, since its last step that moved (see pushTowards)
  struck: [number, number] | null; // the two parts that stopped the drag's last step, if a collision did and nothing has moved since (see pawlStrike)
  target: Vector2 | null; // where the pointer is, if the grabbed point hasn't got there (push only)
  pushSteps: number; // steps taken towards the target so far (push only)
  pushMost: number; // the push's next step at most, in LDU: MAX_STEP, or more where its steps have gone (see pushTowards)
  closing: Closing | null; // what is left of closing on what a push met, for the next frame (push only; see pushTowards)
  heldBack: HeldPair[]; // the parts that swung into the push and are held back (push only; see heldBack.ts)
  pinsAsked: boolean; // whether this drag, stopped on play, has asked for pins (see turnOwed)
  endedWay: number; // the way (1 or -1) a step of this drag was cut by a limit or a stop, else 0 (see turnOwed)
  endState: ReturnType<Kinematics['snapshot']> | null; // where everything stood when a turn of the drag last met something (a stop, a limit), until anything moves (see turnOwed)
  startState: ReturnType<Kinematics['snapshot']>; // where everything was as the drag began
  turnedYet: boolean; // whether a step of this drag has turned its joint at all (see turnOwed)
  still: number[] | null; // the joints the push-still rule keeps still, once worked out (push only; see stillCandidates)
  rolls: boolean; // whether it rolls the model: it pushes the body the model stands on, on tyres or tracks, a way they roll (push only; see rollsAlong and carriedAlong.ts)
  straight: boolean; // whether it pushes the body the model stands on, which can roll straight (push only; see rollsStraight)
  tow: Vector2 | null; // the point the pointer tows, on screen, from the push's first step (push only; see towedBy)
  stillMode: boolean | null; // whether this push keeps them still, decided at its first step (push only; see freePushStep)
  // With the feel on (see src/feel.ts): where the drag has been, for its speed at release: the
  // joint's angle (turn) or the grabbed point on screen (push), each with its time in seconds.
  samples: { t: number; at: number; y?: number }[];
  wormLocked: boolean; // a worm or screw the drag holds locked (no coast on release)
  lastWork: number; // when the drag was last worked, ms (for the pull's lag)
  startPoses: Matrix4[] | null; // with the feel on, every body's pose as the drag began, until its first step has told what it carries (see Carried in hint.ts)
}

// Pixels a second below which a pushed part's coast is at rest, whatever it began at (a turn's is
// REST_SPEED, in radians a second).
const PUSH_REST_SPEED = 2;

// The push-still rule (decision 505): a free push of a part that hangs on a joint (a part that
// doesn't turn like a knob, so the hand pushes it rather than turning it; see pushTowards) moves
// first what that joint's own motion moves, and keeps still, as friction holds them, the joints
// that motion doesn't need: the pivots the part's arm hangs from, and what they carry. Without it
// the least squares of a push took, from such a pivot, the part of the pointer's path the part's own
// joint can't follow: pushed along its travel, the 42004 Wheel Loader's bucket gear turned the
// loader's turntable 2.67 degrees, and its steering and front wheels with it. On by default;
// ?pushstill=off in the viewer turns it off.
const PUSH_STILL = typeof location === 'undefined' || new URLSearchParams(location.search).get('pushstill') !== 'off';
// The push-ends rule (decisions 517 and 518; see Kinematics.pushStepHoldingEnds): each end of a
// slide's travel is one-sided for a push step. On unless the address says pushends=off, for comparing.
const PUSH_ENDS = typeof location === 'undefined' || new URLSearchParams(location.search).get('pushends') !== 'off';

// The joints the push-still rule keeps still in a push of `body` (see PUSH_STILL): the pivots on its
// path to the root, past the joint it hangs on, that the exact motion of that joint (jointMotion)
// leaves still. Only those: a joint off that path may be the push's own way of working (the 42056
// Porsche's gear lever, pushed, turns its selector's joints a quarter turn, which that exact motion
// leaves still). None if it hangs on nothing, or that joint has no exact motion. Worked out once a
// drag, under the drag's holds. With `aim` (see aimJoint in push.ts), for a part whose own joint has
// no exact motion: the pivots past that joint instead, that its exact motion leaves still, so that
// the push goes first the way the aim joint carries the part (decision 712).
export function stillCandidates(kin: Kinematics, body: number, aim = -1): number[] {
  // The pivots between the joint and what the model stands on (see jointsToStanding): where that is
  // a ground body (decision 717), down to it, so that a slewing machine's boom pushed along its
  // travel keeps its turntable still.
  const joint = aim >= 0 ? aim : (kin.parentLink(body)?.joint ?? -1);
  const turn = joint >= 0 ? kin.jointMotion(joint, false) : null;
  if (!turn) return [];
  const all = jointsToStanding(kin, body);
  const path = aim >= 0 ? all.slice(all.indexOf(aim) + 1) : all;
  return path.filter((i) => kin.mech.joints[i].kind !== 'ball' && Math.abs(kin.jointRate(turn, i)) < 1e-9);
}

// How far a body may turn for each LDU of the point, in radians, in a step taken whole (see freePushStep).
// Pushed along by the body they stand on, the models turn a body by at most 0.28 (the 42042).
const TURNS_MOST = 0.5;
// How far a mix of motions takes the grabbed point (`speeds`: the motions' at it), and how far it turns the
// body it turns most, in radians.
const pace = (speeds: Vector3[], amounts: number[]) => speeds.reduce((sum, v, i) => sum.addScaledVector(v, amounts[i]), new Vector3()).length();
const turnOf = (motions: number[][], amounts: number[]) => {
  let most = 0;
  const at = (k: number) => motions.reduce((sum, m, i) => sum + m[k] * amounts[i], 0);
  for (let k = 0; k < motions[0].length; k += 6) most = Math.max(most, Math.hypot(at(k), at(k + 1), at(k + 2)));
  return most;
};

// One step of a free push (see pushTowards): of the motions `all` (the part's own, or the whole
// model's), those that move the point `g` on `body`, mixed by least squares to close `gap` on screen
// (`screenSpeed`: how fast a velocity of the point moves it on screen). With the push-still rule
// (`still`, see stillCandidates), the mixes of `all` that keep those joints still are used as
// `mode` says: 'try' (a drag's first step) uses them where the point then goes the pointer's way,
// within 60 degrees of `gap` on screen (as a push by the tiers must: see Kinematics.pushStepByTiers),
// else every motion, so that a crane's boom pushed sideways still slews the crane; 'still' uses them
// only (the drag began the part's own way: it stays on its arc to the end, as a turn does, and where
// they no longer move the point it goes no further); 'all' uses every motion, as without the rule.
// Decided once a drag (see pushTowards): decided at each step, the pivots took the last of every
// stroke, where what is left of the gap lies across the part's arc. The mixes are taken from `all`,
// before those that don't move the point are dropped: a joint's own turn is often partly in those (6
// of 9 pushes on the 8273, 8849 and 8862 found no still mix that moves the point from the filtered ones).
// The body the model stands on rolls straight where that goes the pointer's way (see rollStraight in
// push.ts): `heading` is where the pointer is going, on screen as `gap` is (see towedBy).
// Returns the motion vector, the point moved at most `most` LDU (MAX_STEP unless given), and whether
// the still mixes gave it; or null if none moves the point. `sized`: whether the step is taken whole where
// its motion moves the point little for its size, which `whole` = false forbids (see takePushStep).
export function freePushStep(kin: Kinematics, body: number, g: Vector3, all: number[][], gap: Vector2 | Vector3, screenSpeed: (v: Vector3) => Vector2 | Vector3, still: number[] = [], mode: 'try' | 'still' | 'all' = 'try', most = MAX_STEP, whole = true, heading: Vector2 | Vector3 = gap): { motion: number[]; still: boolean; ways: number; sized: boolean; nears: number } | null {
  const target = gap.toArray();
  // Damped relative to its motions' size (see leastSquares) for a longer step, and for every step of
  // a train car's own body pushed along its track (see carBody in track.ts): the motion that moves
  // a train is mostly the turning of its many wheels, so a unit of it moves the car little (the
  // 10233's, 0.0029 LDU, 0.0003 px on the screen), and damped outright a step that should close a
  // 20 px gap went 0.019 LDU where it may go 1: sixty steps a pointer move, and the drag crept, the
  // 10233's and the 6990's at under 1.2 LDU a move (the orchestrator's ruling of 2026-12-12).
  const relative = most > MAX_STEP || carBody(kin.mech, body);
  const choose = (motions: number[][]) => {
    const moving = motions.filter((m) => kin.pointVelocity(m, body, g).length() > 1e-9);
    if (moving.length === 0) return null;
    const speeds = moving.map((m) => kin.pointVelocity(m, body, g));
    const onScreen = speeds.map((v) => screenSpeed(v).toArray());
    const columns = onScreen.map((v) => (v.length === 2 ? new Vector2(v[0], v[1]) : new Vector3(v[0], v[1], v[2])));
    let amounts = leastSquares(columns, gap, true);
    // A step of MAX_STEP is damped outright (see leastSquares), so that its motions are mixed as they always
    // were: but not where one motion alone moves the point, nor where the body the model stands on is pushed.
    // The 42042's roll moves the grabbed point so little for its size that its steps of 1 LDU went 0.15, and
    // a stroke of 188 LDU ended at 89; the 42131's went 0.14. Nor is it let go of the damping where the motion
    // is mostly another part's: a body that turns over TURNS_MOST for each LDU of the point. (A slide that
    // runs far for each LDU isn't looked at; no model is known where one does.)
    const small = Math.max(...onScreen.map((v) => Math.hypot(...v))) < 1;
    const sized = most <= MAX_STEP && small && whole && !!amounts && (moving.length === 1 || body === kin.standingBody(0)) && turnOf(moving, amounts) <= TURNS_MOST * pace(speeds, amounts);
    if (!relative && !sized) amounts = leastSquares(columns, gap);
    if (!amounts) return null;
    const move = new Vector3();
    amounts.forEach((a, i) => move.addScaledVector(speeds[i], a));
    const shown = target.map((_, k) => amounts.reduce((sum, a, i) => sum + a * onScreen[i][k], 0));
    return { moving, amounts, move, shown, sized };
  };
  let chosen: ReturnType<typeof choose> = null;
  const useStill = still.length > 0 && all.length > 0 && mode !== 'all';
  if (useStill) {
    const rows = still.map((j) => all.map((m) => kin.jointRate(m, j)));
    const held = choose(mixes(all, nullSpace(rows, all.length)));
    if (held && (mode === 'still' || goesNear(held.shown, target))) chosen = held;
    else if (mode === 'still') return null;
  }
  const byStill = chosen !== null;
  if (!chosen) {
    const rolled = rollStraight(kin, body, g, all, choose, target, heading.toArray(), (v) => screenSpeed(v).toArray());
    if (rolled === 'there') return null;
    chosen = rolled;
  }
  chosen ??= choose(all);
  if (!chosen || chosen.move.length() < 1e-6) return null;
  // Limit how far the point moves in one step.
  const scale = Math.min(1, most / chosen.move.length());
  const combined = new Array(all[0].length).fill(0);
  chosen.moving.forEach((m, i) => m.forEach((x, k) => (combined[k] += x * chosen!.amounts[i] * scale)));
  // How much nearer the target it comes, by the speeds here.
  const nears = Math.hypot(...target) - Math.hypot(...target.map((x, k) => x - chosen!.shown[k] * scale));
  return { motion: combined, still: byStill, ways: chosen.moving.length, sized: chosen.sized, nears };
}

// The test of one step of a hand's push on `body`, made before the step is taken: whether it may stand, a
// part that only hangs giving way where it is what the step meets (see mayStand), as the function check's
// push asks (pushStep). Without it the 8285's bonnet stopped by hand at its own hanging grille, 9 degrees
// open, where the check tilted it over the engine. `way` is the way the pointer pulls (its length 1): where
// nothing gave way to such a step (noteNoWay), nothing is tried again while the hand holds the drag there.
// A longer trial step (`long`) puts nothing aside: the step of MAX_STEP after it does.
export function handStands(kin: Kinematics, body: number, way: number[], allowed: () => boolean): (long: boolean) => boolean {
  const gives = !noWayHere(kin, body, way);
  const stands = pushMayStand(kin, body, allowed);
  return (long) => stands(gives && !long);
}

// Where the pointer has been going: `tow` is a point it draws behind it on a line of TOW_LENGTH pixels, so
// the way from there to the pointer is that of its last stretch, whatever its last move was.
const TOW_LENGTH = 40;
export function towedBy(tow: Vector2, pointer: Vector2): Vector2 {
  const line = pointer.clone().sub(tow);
  if (line.length() > TOW_LENGTH) tow.copy(pointer).addScaledVector(line, -TOW_LENGTH / line.length());
  return pointer.clone().sub(tow);
}

// A hand's step that ends farther from the pointer than it began has gone past the nearest place on the point's way: the
// share of it that ends there, or null where that is no nearer to speak of, and the part rests. `aimed` is how much
// nearer the step was to come by the speeds it started with, `came` how much nearer it came (below 0), and the way
// between is taken for a parabola. At a linkage's still point a step of 1 LDU of the point is a wide swing: pulled on
// past there, the 42056's wing jumped to and fro by up to half a radian at every move of the pointer.
export function nearestShare(aimed: number, came: number): number | null {
  if (!(aimed > 0)) return null;
  const share = aimed / (2 * (aimed - came));
  return (aimed * share) / 2 < NEARER_LEAST ? null : share;
}

// Takes the step that `stepOf` works out for the point `grab`. One taken whole where its motion moves the
// point little (`sized`, see freePushStep) goes straight, and near a linkage's dead point the point's way
// curves within it: where the point lands off, or the push goes by a coarser cut and may not take the step
// (see Kinematics.openPastLock), the step is taken again as short as the damping makes it.
export function takePushStep(kin: Kinematics, body: number, grab: () => Vector3, stepOf: (whole: boolean) => ReturnType<typeof freePushStep>): ReturnType<typeof freePushStep> {
  const step = stepOf(true);
  if (!step) return null;
  const before = step.sized ? kin.snapshot() : null;
  const want = grab().add(kin.pointVelocity(step.motion, body, grab()));
  kin.advance(step.motion, 1, -1, { body, point: grab() });
  if (!before || (grab().distanceTo(want) <= LONG_STEP_OFF && !kin.openPastLock())) return step;
  kin.restore(before);
  const short = stepOf(false);
  if (short) kin.advance(short.motion, 1, -1, { body, point: grab() });
  return short;
}

export function setUpInteraction(s: InteractionSetup) {
  const canvas = s.renderer.domElement;
  const label = document.getElementById('label')!;
  const raycaster = new Raycaster();
  // The parts' own objects, whether or not a batch draws them (see instancing.ts).
  raycaster.layers.enableAll();
  // What the pointer can hit (hitAt): the parts' meshes, not their edge lines, and not the shapes
  // drawn on them (a sticker, which hitAt went through to the part beneath). Each is tested
  // through a search tree of its shape (three-mesh-bvh), built the first time a ray comes near
  // it, and gives its nearest hit only (firstHitOnly): a ray against 7,000 parts was a test of
  // every triangle of every part whose bounding sphere it met, and of every edge line besides.
  const pickable: Mesh[] = [];
  s.model.traverse((o) => {
    if (!(o as Mesh).isMesh) return;
    let part: Object3D | null = o;
    while (part && part.userData.partIndex === undefined) part = part.parent;
    if (!part) return;
    (o as Mesh).raycast = pickRaycast;
    pickable.push(o as Mesh);
  });
  raycaster.firstHitOnly = true;

  const arrow = makeDoubleArrow();
  arrow.visible = false;
  s.ldrawSpace.add(arrow);

  let drag: Drag | null = null;
  let shifting: Shift | null = null;
  // The pointer whose press took a part, while its button is down, and where it is now: the camera
  // stays off until it is let go, even where the drag ends before then (a press whose friction pins
  // are freed while the button is down, see freeIfHeld), so the rest of the stroke doesn't turn it.
  let pressing: number | null = null;
  const pressAt = new Vector2();
  // A train's magnet pressed: a click on it if it is let go there, else a drag of its car; `moved` is
  // done as soon as it is a drag (see freeIfHeld).
  let magnetPress: { pointerId: number; part: number; x: number; y: number; moved?: () => void } | null = null;
  // A drag let go that coasts on (see src/feel.ts): it keeps the drag's holds until it rests, and
  // ends then. While it coasts `drag` is still that drag, released.
  let coasting: { speed: number; restTime: number; floor: number; dir?: Vector2; last: number } | null = null;
  // Settling after a drag (see settleOn): when the frame before was, and how many frames in a row
  // moved nothing. And, for the frame measure (scripts/drags/settle-frames.ts): how many settlings
  // there were, their steps in all, and the last one's longest step (ms).
  let settling: { last: number; idle: number } | null = null;
  const settled = { runs: 0, steps: 0, most: 0 };
  // The hanging parts' weight (see weighFrame): where they and what carries them stood when they came to
  // rest (null: not at rest), how many steps in a row brought them down less than WEIGHT_REST; and, for
  // the frame measure, the steps so far, the frames that had one, and the longest such frame's part (ms).
  let hungAt: { kin: Kinematics; poses: Map<number, number[]> } | null = null;
  let hangQuiet = 0;
  const weighed = { steps: 0, frames: 0, most: 0 };
  // The body a press on `part` takes: its own, or where a friction pin that was freed holds it fast
  // again, the one it moves with (see Kinematics.whole).
  const bodyAt = (part: number) => s.kin.whole(s.mech.bodyOf[part]);
  // What a drag of each body carries (decision 632, the glow), kept so that a second hover shows it
  // at once: with the feel on, the bodies a drag's first step moved.
  const carried = new Carried();
  // Finds what the card's rows move, for the names at the pointer.
  const rowsAt = s.rowsAt;
  const asker = rowsAt && s.startHintHelper
    ? new RowAsker(rowsAt.rows, s.startHintHelper, () => {
        const moving = drag || shifting || movingView || (motorPart >= 0 && !motorPaused);
        return moving ? null : { kin: s.kin, steering: s.steeringGiven?.() ?? null, at: s.builtAt! };
      }, (row, parts) => {
        rowsAt.add(row, parts);
        if (!drag && !showingMessage) nameHovered();
      })
    : null;
  // What a drag of `part` carries, if it is known: for a link of a loop, a drag of any of
  // its wheels (a press on a link turns one, see linkOnWheel).
  function carriedOf(part: number): Set<number> | null {
    if (part < 0) return null;
    const known = carried.of(s.kin);
    const loop = s.mech.loops[loopOfLink(part)];
    if (loop) return loop.wheels.map((w) => known.get(w.body)).find((c) => c) ?? null;
    return known.get(bodyAt(part)) ?? null;
  }
  // Parts whose friction pins a press freed: their coast is a short one (see coastKind).
  const freedFor = new Set<number>();
  // The motor's ramp (see rampSpeed): how much of its speed it runs at, 0 to 1, and whether it's
  // running down to a stop.
  let motorPace = 1;
  let motorStopping = false;
  let motorPart = -1; // the part kept turning (Ctrl-click), or -1
  // Whether the part kept turning is kept turning by hand (Ctrl-click), not by a card's row: then a slip
  // clutch on its path slips at an end, and it turns on (see HandSlip in slip.ts; a row turns back).
  let motorSlips = false;
  const handSlip = new HandSlip();
  const endSlip = () => {
    if (handSlip.end()) motorHeldIn = null;
  };
  // The bodies turned with the motor's, each about the same axis and as fast (a function whose
  // controls are worked together, played from the Mechanisms card; see Kinematics.turnTogether).
  let motorTogether: number[] = [];
  // Which way the part kept turning turns about its joint's axis (jointAxisNow): 1 or -1. It
  // starts counter-clockwise as seen from the camera; a second Ctrl-click reverses it.
  let motorDirection = 1;
  let motorReversed = false; // whether it's been reversed since it started (a third Ctrl-click stops it)
  let motorMoved = false; // whether it's turned at all since it started or last turned back
  let motorTriedBack = false; // it has turned back since it last moved, or since it started: it is stuck both ways, not one (see runMotorFrame)
  let motorTurnedBack = false; // it is on its way back from an end it got to, and has not moved yet
  let motorInPieces = false; // within a frame taken in pieces (see runMotor): the poses are shown once, after the last
  let motorWhole = false; // it takes its frames whole, not in pieces: nothing gives it an end, and it has met none in this run (see MOTOR_PIECE)
  let motorBigStep = MOTOR_BIG_STEP; // the most one of its steps turns (see SCREW_STEP)
  let motorHooks: { kin: Kinematics; drops: number[]; at: number } | null = null; // where the frame before began (see hookRoom)
  // Where the motor's last frame that turned all it was asked began, and the kinematics it was in:
  // from a dead point met since, the turn back may find no motion (see runMotorFrame).
  // The ends the part kept turning has found (see MotorEnds).
  const motorEnds = new MotorEnds();
  // The end it is looking for: how big its steps are now (radians), which way, and in which kinematics (see
  // MOTOR_TRIES).
  // `from`: where the frame that began to look for it stood, `asked` how far that frame was to turn, and `gone` how far it
  // has turned since. `met`: whether it has met something on the way. `end`: where it came to with nothing met, which the
  // next frame asks about (see Kinematics.inFull).
  let motorSearch: { kin: Kinematics; way: number; size: number; from: KinematicsState; asked: number; gone: number; met: boolean; end?: KinematicsState } | null = null;
  let motorGoodStart: { state: KinematicsState; kin: Kinematics; at: number } | null = null;
  let motorPaused = false; // the part kept turning waits (the pause button): it's still the one chosen
  let motorSpeed = (DEFAULT_RPM / 60) * 2 * Math.PI; // radians per second
  // A part kept moving rather than turning: the point moved (in its body's starting position),
  // the way it's going now (LDraw coordinates, a unit vector), and how fast, in LDU per second; in a
  // round, how far its joint went for each LDU of its last step. `row`: a card row whose check pushed its
  // control, which may be grabbed elsewhere once (see grabAgain). `alongSlide`: it goes along its own
  // slide, a spring's or not, so no spring is held still for it (see ownSlide).
  let motorPush: { grabStart: Vector3; dir: Vector3; motion?: number[]; speed: number; row: boolean; alongSlide: boolean; triedBack?: boolean; aim?: number; jointEach?: number; turnEach?: number } | null = null;
  // The kinematics the motor's holds were worked out for, or null if they need working out
  // again (after a drag, a freeze, a shift).
  let motorHeldIn: Kinematics | null = null;
  // What the motor's frames have cost, and the kinematics they were timed in (see motorSteps).
  let motorStepTime: MotorCost | null = null;
  let motorTimedIn: Kinematics | null = null;
  // The frame deadline (see MOTOR_FRAME_DEADLINE): until when the motor rests, and whether a shift
  // waits for the next frame.
  let motorRestUntil = 0;
  let motorShiftWaits = false;
  // Counts the starts asked for (each press of Play or Ctrl-click) and the stops (Reset): a start
  // that waits for something (the friction pins that hold a motor's output being looked for) goes
  // on only where nothing has been asked since. Else Reset's motor came up after Reset, the panel's
  // Play then paused it and its Pause set it going (the 42109's steering and bonnet, unsteady:
  // Play on the row before had asked for them).
  let motorAsks = 0;
  let motorOwed = 0; // seconds rested or spent shifting, added to the next turn
  // The air row playing (see AIR_WAIT_MS): its valve, the place it goes to, since when it has waited
  // for the air, and what it has done; `lastAir` keeps the last one's account after it stops.
  type AirRun = { valve: Valve; target: 'down' | 'up'; waitingSince: number | null; reached: string[]; strokes: number[]; timedOut: boolean };
  type SpringRun = { controls: number[]; shocks: { part: number; joint: number; way: number; length: number; rest: number; end: number; most: number }[]; k: number; phase: 'push' | 'settle'; push: { grab: Vector3; dir: Vector3; mine: number[] } | null; pushed: number; idle: number; rounds: number; settled: number; moved: boolean; once: boolean };
  // A control turned there and back, once (see Round in row-controls.ts), and what is called when it is back.
  // `ranInto`: whether something stood in its way, for what is said where it never moved. `paddle`: its check found
  // that it steps a wheel (see letGoPaddle). `stops`: what ended its first two legs.
  type MotorRound = { round: Round; done: (stops: Stops) => void; stops: Stops; ranInto?: boolean; paddle?: boolean };
  let motorRound: MotorRound | null = null;
  let motorOnCard = false; // the part kept moving is a Mechanisms card row's, not one set going by hand
  // How far a card row's part turned on its joint has gone from where it began, where it has no round; and the
  // click a paddle rests at its stop for, in the kinematics it was pulled in (see letGoPaddle).
  let motorAt = 0;
  let motorMetLobe = false; // whether it has met a lobe of a pin wheel since it was set going (see letGoPaddle)
  let motorCarriesPawl: boolean | null = null; // whether it carries a stepper's pawl, as last asked (see holdStepper)
  let motorClick: { kin: Kinematics; click: () => void } | null = null;
  let motorAir: AirRun | null = null;
  // A spring row being played (see startSpring), and the last one's account, for the panel test.
  let motorSpring: SpringRun | null = null;
  let lastSpring: SpringRun | null = null;
  let lastAir: AirRun | null = null;
  let ctrlHeld = false; // the Ctrl key is down (see the contextmenu handler)
  let ctrlClickHandled = false; // a press already handled the Ctrl-click a context menu follows
  // True while the label shows a message (such as "Froze ...") rather than the
  // hovered part's name; when and where it was shown.
  let showingMessage = false;
  let messageTime = 0;
  let messageX = 0;
  let messageY = 0;

  // ---------------------------------------------------------------------------
  // Coordinates

  // A point in LDraw coordinates -> pixels in the window.
  function toScreen(p: Vector3): Vector2 {
    const ndc = s.ldrawSpace.localToWorld(p.clone()).project(s.camera);
    return new Vector2(((ndc.x + 1) / 2) * window.innerWidth, ((1 - ndc.y) / 2) * window.innerHeight);
  }

  // The ray from the camera through a pixel, in LDraw coordinates.
  function rayAt(clientX: number, clientY: number): Ray {
    const ndc = new Vector2((clientX / window.innerWidth) * 2 - 1, -(clientY / window.innerHeight) * 2 + 1);
    raycaster.setFromCamera(ndc, s.camera);
    const toLdraw = new Matrix4().copy(s.ldrawSpace.matrixWorld).invert();
    return raycaster.ray.clone().applyMatrix4(toLdraw);
  }

  // The part under the pointer and where the pointer touches it (LDraw coordinates), if any.
  function hitAt(clientX: number, clientY: number): { part: number; point: Vector3 } | null {
    const ndc = new Vector2((clientX / window.innerWidth) * 2 - 1, -(clientY / window.innerHeight) * 2 + 1);
    raycaster.setFromCamera(ndc, s.camera);
    for (const hit of raycaster.intersectObjects(pickable, false)) {
      let obj: Object3D | null = hit.object;
      while (obj && obj.userData.partIndex === undefined) obj = obj.parent;
      if (obj) return { part: obj.userData.partIndex, point: s.ldrawSpace.worldToLocal(hit.point.clone()) };
    }
    return null;
  }

  // The grabbed point where it is now.
  function grabPoint(d: Drag): Vector3 {
    return d.grabStart.clone().applyMatrix4(s.kin.poses[d.body]);
  }

  // The loop (an index into mech.loops) a part is a link of, or -1: a track's or a chain's.
  function loopOfLink(part: number): number {
    return s.mech.loops.findIndex((loop) => loop.links.includes(part));
  }

  // A link of a track or chain stands for its loop: a press on it acts on the loop's wheel
  // nearest the pointer, so that any link turns, freezes or keeps turning the whole track, and
  // not the body the link happens to be filed under (the one nearest it: on the 856 Bulldozer
  // the links of a track's two runs are filed under the chassis, so a drag of one pushed the
  // model). Returns the part of that wheel to act on, where the wheel is grabbed, and how far that
  // is from where the pointer is. A link on the wheel is grabbed where it is. A link on a run
  // between two wheels is grabbed where its run meets the wheel (the point where the straight
  // line through it touches the wheel's circle, on the side that leads on to the next wheel), and
  // the drag's pointer is taken as being there (Drag.rayShift): the run moves as fast as the
  // wheel's rim does at that point, so the link follows the pointer along its run. Null for
  // any other part, or a loop round no wheel.
  function linkOnWheel(part: number, point: Vector3): { part: number; grab: Vector3; shift: Vector3 } | null {
    const loop = s.mech.loops[loopOfLink(part)];
    if (!loop || loop.wheels.length === 0) return null;
    // Each wheel's middle, on its axle, level with the pointer along the axle.
    const wheels = loop.wheels.map((w) => {
      const { point: on, dir } = s.kin.jointAxisNow(w.joint);
      const hub = on.clone().addScaledVector(dir, new Vector3().subVectors(point, on).dot(dir));
      return { w, dir, hub, away: hub.distanceTo(point) };
    });
    wheels.sort((a, b) => a.away - b.away);
    const [near, next] = wheels;
    const wheelPart = s.mech.bodyOf.findIndex((b, i) => b === near.w.body && s.mech.roles[i] !== 'path');
    if (wheelPart < 0) return null;
    const radius = loop.path.points[near.w.point].radius;
    const out = new Vector3().subVectors(point, near.hub);
    const grab = point.clone();
    // Beyond the wheel (a quarter of its radius allows for the links' own depth): on a run.
    if (next && out.length() > radius * 1.25) {
      const turn = Math.acos(radius / out.length());
      const touches = [turn, -turn].map((angle) => near.hub.clone().add(out.clone().setLength(radius).applyAxisAngle(near.dir, angle)));
      const onward = new Vector3().subVectors(next.hub, near.hub);
      const lead = (touch: Vector3) => new Vector3().subVectors(point, touch).dot(onward);
      grab.copy(lead(touches[0]) >= lead(touches[1]) ? touches[0] : touches[1]);
    }
    return { part: wheelPart, grab, shift: new Vector3().subVectors(grab, point) };
  }

  // Where on screen (pixels) a drag that starts at this pixel turns its part about, if the part
  // there turns like a knob: its axle level with the point grabbed, where turnTowards measures
  // the pointer's sweep from. The part's middle is not that, seen at a slant: a hand (or a test)
  // that circles the middle, having grabbed the part off it, first sweeps an angle about this
  // point the same way whichever way it then goes round (the 42038's steering gear p170, grabbed
  // on its top face, turned one way only). Null where no such part is there.
  function turnCentre(clientX: number, clientY: number): [number, number] | null {
    const hit = hitAt(clientX, clientY);
    if (!hit) return null;
    const body = bodyAt(hit.part);
    const link = body >= 0 ? s.kin.parentLink(body) : null;
    if (!link || !s.kin.turnsLikeAKnob(body)) return null;
    const { point, dir } = s.kin.jointAxisNow(link.joint);
    const hub = toScreen(point.addScaledVector(dir, new Vector3().subVectors(hit.point, point).dot(dir)));
    return [hub.x, hub.y];
  }

  // For a turn: the axle's direction (the way the body turns positive about it, relative to
  // its parent) and the point on the axle level with the grabbed point.
  function turnAxis(d: Drag): { hub: Vector3; dir: Vector3 } {
    const { point, dir } = s.kin.jointAxisNow(d.joint);
    if (s.mech.joints[d.joint].bodyA === d.body) dir.negate();
    const g = grabPoint(d);
    const hub = point.addScaledVector(dir, new Vector3().subVectors(g, point).dot(dir));
    return { hub, dir };
  }

  // ---------------------------------------------------------------------------
  // Label

  // What the label holds, and its size: written and measured only when that changes, not at each move of the
  // pointer, as a measure makes the page lay itself out.
  let written = '';
  let size = { width: 0, height: 0 };

  // Shows the label by the pointer: the names of the card's rows, a line each, then a line of text.
  function showLabel(text: string, clientX: number, clientY: number, rows: string[] = []) {
    label.style.display = 'block';
    const now = JSON.stringify([rows, text, window.innerWidth, window.innerHeight]);
    if (now !== written) {
      written = now;
      const line = (className: string, words: string) => Object.assign(document.createElement('div'), { className, textContent: words });
      if (rows.length) label.replaceChildren(...rows.map((name) => line('name', name)), ...(text ? [line('own', text)] : []));
      else label.textContent = text;
      // A line wraps only where it is wider than the window.
      label.style.maxWidth = `${window.innerWidth - 2 * LABEL_EDGE}px`;
      size = { width: label.offsetWidth, height: label.offsetHeight };
    }
    const { left, top } = labelPlace(clientX, clientY, size.width, size.height, window.innerWidth, window.innerHeight);
    label.style.left = `${left}px`;
    label.style.top = `${top}px`;
  }

  // A message in the label, kept for MESSAGE_TIME or until the pointer moves MESSAGE_MOVE away.
  function showMessage(text: string, clientX: number, clientY: number) {
    written = ''; // (a message is written afresh each time it is said)
    showLabel(text, clientX, clientY);
    showingMessage = true;
    messageTime = performance.now();
    messageX = clientX;
    messageY = clientY;
  }

  // Why the model can't move the way asked: its tyres would scrub sideways more than Tyre scrub
  // can allow (see Kinematics.scrubNeeded, and raiseScrub), or it's jammed.
  function whyStuck(): string {
    const needed = s.kin.scrubNeeded;
    if (needed === null) return "it's jammed";
    if (needed * 100 > s.scrubLimit) return `its tyres would scrub ${asPercent(needed)}, more than the ${s.scrubLimit}% Tyre scrub can allow`;
    return `its tyres would scrub ${asPercent(needed)}, over the ${asPercent(s.kin.scrub)} allowed`;
  }

  function asPercent(x: number): string {
    return `${Math.round(x * 100)}%`;
  }

  // A motion the tyres' scrub allowance rules out (see whyStuck) has the allowance raised to
  // what the motion needs and a little over, if that's within the Tyre scrub option's limit,
  // and a message says so: the motion can then go on, with its holds worked out afresh (the
  // option's change lets a motor's go). Returns whether it was raised. A jam stays a jam.
  function raiseScrub(clientX: number, clientY: number): boolean {
    const needed = s.kin.scrubNeeded;
    if (needed === null) return false;
    const allowed = s.allowScrub(needed);
    if (allowed === null) return false;
    showMessage(`Tyre scrub raised to ${allowed}%: its tyres scrub ${asPercent(needed)}`, clientX, clientY);
    return true;
  }

  // Whether `step` (which tries a motion, and says whether it's possible) comes out possible,
  // raising the tyres' scrub allowance (see raiseScrub) as often as it needs and can be.
  function possibleWithScrub(step: () => boolean, clientX: number, clientY: number): boolean {
    for (;;) {
      if (step()) return true;
      if (!raiseScrub(clientX, clientY)) return false;
    }
  }

  // The part last refused as locked by a worm or screw, no step on play turning it, and what that hung on:
  // pressed again with nothing changed since, it is refused at once.
  let refusedAsLocked: { kin: Kinematics; body: number; state: KinematicsState; frozen: string; scrub: number } | null = null;
  function refusedBefore(body: number): boolean {
    const r = refusedAsLocked;
    return r !== null && r.kin === s.kin && r.body === body && r.frozen === [...s.kin.frozen].join() && r.scrub === s.kin.scrub && Kinematics.sameState(r.state, s.kin.snapshot());
  }

  // Whether a worm the drag's holds keep still (see Kinematics.holdWhatTheDragDoesntNeed) is what
  // stops a part that can't move: it could move by `moves` without the drag's holds. A worm held is
  // not always the cause: the 42038 Arctic Truck's steering gear, which friction pins hold, has its
  // crane's two linear actuators held too, and a press of it said nothing, freed nothing and turned
  // nothing, a held worm having counted as a motion. The holds are kept as they were.
  function wormIsWhy(moves: () => boolean): boolean {
    const holds = s.kin.drag;
    s.kin.letGoAfterDrag();
    try {
      return moves();
    } finally {
      s.kin.drag = holds;
    }
  }

  // Whether what stops a motion while a worm is held still is the tyres' scrub, and not the worm: with as
  // much scrub as can be allowed it goes, the worm still held. `goes` tries it, its holds chosen afresh.
  // Most models with a worm have it held in every drag. The 8049's worm works its log loader: once its
  // tractor was steered or swung on the hitch, a wheel needed 11 to 14% scrub to turn, and was said to be
  // driving that worm from the wrong end.
  function scrubIsWhy(goes: () => boolean): boolean {
    const { drag, scrub, scrubNeeded } = s.kin;
    if (scrubNeeded === null || scrubNeeded * 100 > s.scrubLimit) return false;
    s.kin.letGoAfterDrag();
    s.kin.scrub = s.scrubLimit / 100;
    const letGo = () => s.kin.letGoAfterDrag();
    const back = () => ([s.kin.drag, s.kin.scrub, s.kin.scrubNeeded] = [drag, scrub, scrubNeeded]);
    let went: boolean;
    try {
      went = goes();
    } catch (err) {
      throwOn(err, letGo, back);
    }
    letGo();
    back();
    return went;
  }

  // Where a part is on the screen, in client coordinates.
  function onScreen(part: number): { x: number; y: number } {
    const p = new Vector3().setFromMatrixPosition(s.model.children[part].matrixWorld).project(s.camera);
    const box = s.renderer.domElement.getBoundingClientRect();
    return { x: box.left + ((p.x + 1) / 2) * box.width, y: box.top + ((1 - p.y) / 2) * box.height };
  }

  function hideLabel() {
    label.style.display = 'none';
  }

  // ---------------------------------------------------------------------------
  // Hover

  // While the view is being turned, panned or zoomed, nothing is highlighted: parts sweeping
  // under a still pointer would flicker yellow, and their labels with them.
  let movingView = false;
  s.controls.addEventListener('start', () => {
    movingView = true;
    setCursor(-1);
    if (s.appearance.hoveredPart >= 0) {
      s.appearance.hoveredPart = -1;
      if (s.appearance.hints) s.appearance.update();
    }
    if (!showingMessage) hideLabel();
  });
  s.controls.addEventListener('end', () => (movingView = false));

  // The pointer's look (see src/cursor.ts): the open hand over a part a drag would move, the
  // closed hand while dragging, else the normal pointer.
  function setCursor(part: number) {
    const look = cursorFor((!!drag && !coasting) || !!shifting, s.mech, part, {
      frameHeld: (body) => (body === 0 ? s.kin.frameFixed() : s.kin.stillFrames.has(body)),
      frozen: (body) => s.kin.isFrozen(body),
      whole: (body) => s.kin.whole(body),
      clicks: (p) => s.clicks?.(p) ?? false,
    });
    if (canvas.style.cursor !== look) canvas.style.cursor = look;
  }

  // How long the pointer rests on a part before what the card's rows move is asked for, in ms.
  const REST_MS = 120;
  let resting: { part: number; timer: ReturnType<typeof setTimeout> } | null = null;

  // With Play Hints on: finds, beside the page, what the card's rows move, from the first time the pointer
  // rests on a part (see RowAsker). A question waits for the next rest while something moves.
  function askSoon(part: number) {
    if (resting?.part === part && s.appearance.hovering) return;
    clearTimeout(resting?.timer);
    resting = null;
    if (part < 0 || !s.appearance.playHints || !s.appearance.hovering) return;
    resting = { part, timer: setTimeout(() => asker?.ask(), REST_MS) };
  }

  function hover(e: PointerEvent) {
    if (movingView) return;
    const { clientX, clientY } = e;
    const hit = hitAt(clientX, clientY);
    const part = hit ? hit.part : -1;
    setCursor(part);
    // Nothing hovers on a touch screen, nor while a button is pressed (see Appearance.hovering).
    const hovering = e.pointerType !== 'touch' && e.buttons === 0;
    s.appearance.hovering = hovering;
    if (part !== s.appearance.hoveredPart) {
      s.appearance.hoveredPart = part;
      if (s.feel) s.appearance.carried = carriedOf(part);
      if (s.appearance.hints) s.appearance.update();
    }
    hoverAt = { x: clientX, y: clientY };
    askSoon(part);
    if (showingMessage) {
      const recent = performance.now() - messageTime < MESSAGE_TIME;
      const near = Math.hypot(clientX - messageX, clientY - messageY) < MESSAGE_MOVE;
      if (recent && near) return; // leave the message up
      showingMessage = false;
    }
    nameHovered();
  }

  // The label at the pointer: with Play Hints on, the names of the card's rows that move the part, as the
  // card shows them, but never cut (Erik, 26 December 2026: "the same brief line", no sentence), while the hints show (see Appearance.hovering and playing); with Tech Hints on, the
  // part's own number, name, role and body. With both, one label holds them, the rows above and the
  // part's own line below, so that neither covers the other. With neither, none.
  let hoverAt = { x: 0, y: 0 };
  const titles = new Map<string, string>(); // the parts' titles known, by name: such a part's line is written once
  function nameHovered() {
    const part = s.appearance.hoveredPart;
    const showing = s.appearance.playHints && s.appearance.hovering && !s.appearance.playing;
    const rows = part >= 0 && showing && rowsAt ? rowsAt.of(s.kin, part).map((row) => row.name) : [];
    const show = (own: string[]) => (rows.length + own.length ? showLabel(own.join('\n'), hoverAt.x, hoverAt.y, rows) : hideLabel());
    // What a click on a train's magnet would do is said with Tech Hints off too.
    const click = part >= 0 ? s.magnetHint?.(part) : null;
    if (part < 0 || !s.appearance.hints) return show(click ? [click] : []);
    const name = s.partNames[part];
    const number = name.replace(/\.dat$/, '');
    const role = s.mech.roles[part];
    // A link of a track or chain is named by its loop, not by the body it is filed under.
    const loop = s.mech.loops[loopOfLink(part)];
    const body = loop ? `${loop.depth !== null ? 'track' : 'chain'} of ${loop.links.length} links` : s.mech.bodies[s.mech.bodyOf[part]].name;
    const hint = click ? ` · ${click}` : '';
    const line = () => [`${[number, titles.get(name)].filter(Boolean).join(' ')} · ${role} · ${body}${hint}`];
    show(line());
    if (titles.has(name)) return;
    s.partTitle(name).then((title) => {
      titles.set(name, title);
      if (s.appearance.hoveredPart === part && s.appearance.hints && !drag && !showingMessage) show(line());
    });
  }

  // ---------------------------------------------------------------------------
  // Push: arrow and drag

  // Points the arrow along the way the grabbed point moves fastest, of the motions the
  // mechanism allows (pushing a car's frame rolls it, rather than steering, which leaves the
  // frame where it is): the part's own motions, if it has any (see Kinematics.ownMotions).
  // Returns false if the point can't move.
  function updateArrow(d: Drag): boolean {
    const g = grabPoint(d);
    let direction = new Vector3();
    // Kept for the push's next step, which starts from here (see Kinematics.freeMotionsKept).
    const free = s.kin.freeMotionsKept();
    const own = s.kin.ownMotions(free, d.body, g);
    for (const m of own.length ? own : free) {
      const v = s.kin.pointVelocity(m, d.body, g);
      if (v.length() > direction.length()) direction = v;
    }
    if (direction.length() < 1e-9) {
      arrow.visible = false;
      return false;
    }
    arrow.position.copy(g);
    arrow.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), direction.normalize()); // built along y
    arrow.visible = s.appearance.hints;
    return true;
  }

  // Moves the mechanism, in small steps, so the grabbed point gets as close as it can to the
  // pointer on screen, by the part's own motions if it has any, else the whole model's. Each step works out, for every allowed motion, how far the grabbed
  // point would move on screen, and picks the mix of motions that best closes the gap
  // (least squares). Returns false if it ran out of time (`deadline`, from performance.now())
  // before getting there, else true (there, or as near as it can get).
  // With `whole`, a closing on what stops it is finished whatever it takes (the last movement, at release).
  function pushTowards(d: Drag, target: Vector2, deadline: number, quiet = false, whole = false): boolean {
    d.tow ??= toScreen(grabPoint(d));
    const heading = towedBy(d.tow, target);
    for (; d.pushSteps < MAX_STEPS; d.pushSteps++) {
      if (performance.now() > deadline) return false;
      coupledOnTheWay(d);
      const kept = d.closing;
      d.closing = null;
      if (kept && goesOnClosing(s.kin, kept, target, toScreen(grabPoint(d)))) {
        if (!kept.goOn(deadline, whole)) return false;
        if (d.struck && !quiet) s.appearance.flashBlocked(d.struck);
        if (d.struck && target.equals(kept.target)) return true;
        continue; // the pointer has gone on meanwhile
      }
      const g = grabPoint(d);
      // The part's own motions first (see Kinematics.ownMotions); the whole model only if none.
      // Those the arrow found where the last step left the model, if nothing has changed since.
      const free = s.kin.freeMotionsKept();
      const own = s.kin.ownMotions(free, d.body, g);
      // Only those that move the grabbed point count (see freePushStep): one that doesn't has no speed
      // on screen to weigh, and many of a part's own motions are other parts' (a model's every free hinge).
      const all = own.length ? own : free;
      // A car of a train on its track that can go no way, held as it was where the drag began, is
      // held afresh where it stands, once, and tried again, as a push kept moving is (runPush): the
      // holds chosen on one stretch of track hold its bogies on the curve it comes to (the 7740's
      // motor car, dragged, stopped where its curve began, both ways; Erik, 2026-12-11).
      const reheld = () => {
        if (d.reheld || !trainOnTrack(s.mech)) return false;
        d.reheld = true;
        holdForPush(s.kin, d.body, d.grabStart);
        return true;
      };
      if (!all.some((m) => s.kin.pointVelocity(m, d.body, g).length() > 1e-9)) {
        if (reheld()) continue;
        return true;
      }
      const gScreen = toScreen(g);
      const gap = target.clone().sub(gScreen);
      if (gap.length() < 0.5) return true;
      d.still ??= PUSH_STILL ? stillCandidates(s.kin, d.body) : [];
      // How fast a velocity of the point moves it on screen, by a nudge that moves it 1 LDU.
      const screenSpeed = (v: Vector3) => {
        const h = 1 / Math.max(v.length(), 1e-9);
        return toScreen(g.clone().addScaledVector(v, h)).sub(gScreen).divideScalar(h);
      };
      // The step, with each end of a slide's travel one-sided (decisions 517 and 518): a step refused
      // for taking a slide past an end is taken again with it held. The motions are
      // found afresh for each try after the first, as holding a slide changes them.
      // If no try stands, the first is the answer: its pair is the one shown, and its mode kept.
      const mode = d.stillMode === null ? 'try' : d.stillMode ? 'still' : 'all';
      const way = gap.clone().normalize().toArray();
      const pairs: ([number, number] | null)[] = [];
      const stills: boolean[] = [];
      // The parts this try holds back, and whether it must hold one (see stepHoldingBack).
      let back: number[] = [];
      let mustHold = false;
      // The two parts this try met first, before anything that hangs was turned out of the way (see mayStand).
      let met: [number, number] | null = null;
      // The share of the step refused last that brings a slide to the end it went past (0: that isn't why; see stepToEnd).
      const start = beforeStep(s.kin);
      let toEnd = 0;
      const take = (allowed: () => boolean, most = MAX_STEP) => {
        const stands = handStands(s.kin, d.body, way, allowed);
        let motions = all;
        if (stills.length > 0) {
          const freeNow = s.kin.freeMotions();
          const ownNow = s.kin.ownMotions(freeNow, d.body, g);
          motions = ownNow.length ? ownNow : freeNow;
        }
        let size = most;
        const stepOf = (whole: boolean) => {
          const step = freePushStep(s.kin, d.body, g, motions, gap, screenSpeed, d.still!, mode, size, whole, heading);
          if (step && d.rolls) step.motion = carriedAlong(s.kin, d.body, step.motion, motions);
          if (!step || !back.length) return step;
          const motion = heldBack(s.kin, d.body, step.motion, motions, back);
          return motion ? { ...step, motion } : mustHold ? null : step;
        };
        const before = s.kin.snapshot();
        let step: ReturnType<typeof freePushStep>;
        let want: Vector3 | null = null;
        if (most > MAX_STEP) {
          step = stepOf(true);
          // A longer step only where one motion moves the point: where more do, the push's way among
          // them turns on the steps' length, and longer steps met other pairs (the 8285's function 14).
          if (step && step.ways > 1) {
            d.pushMost = MAX_STEP;
            return 'blocked';
          }
          if (step) {
            want = g.clone().add(s.kin.pointVelocity(step.motion, d.body, g));
            s.kin.advance(step.motion, 1, -1, { body: d.body, point: g });
          }
        } else {
          for (;;) {
            step = takePushStep(s.kin, d.body, () => grabPoint(d), stepOf);
            const came = gap.length() - target.distanceTo(toScreen(grabPoint(d)));
            if (!step || came > -1e-6) break;
            // Past the place nearest the pointer: undone, and taken as far as that place.
            s.kin.restore(before);
            const share = nearestShare(step.nears, came);
            if (share === null) return 'none';
            size *= share;
          }
        }
        if (!step) return 'none';
        stills.push(step.still);
        // A push by a coarser cut whose step may not be taken ends here (see Kinematics.openPastLock); a longer
        // step is tried again half as long.
        if (s.kin.openPastLock()) {
          s.kin.restore(before);
          return most > MAX_STEP ? 'blocked' : 'none';
        }
        // A longer step whose point lands off where its motion aimed it (a linkage's curve, which
        // the step, straight, leaves and the loop's closing puts right otherwise) is refused as if
        // something were in the way: on the curve's 1 LDU steps the push meets its stop where it
        // always did (the 42094's function 5 and the 42111's 9 ended 3.5 and 7.7 LDU short).
        if (want && grabPoint(d).distanceTo(want) > LONG_STEP_OFF) {
          s.kin.restore(before);
          return 'blocked';
        }
        if (stands(most > MAX_STEP)) {
          s.kin.notePush(before);
          return 'moved';
        }
        s.kin.restore(before);
        return 'blocked';
      };
      const allowed = () => {
        const pair = s.blockedBy();
        const here = s.kin.met?.() ?? null;
        // (The ground is met by one part, given twice: nothing there is held back.)
        if (here && here[0] !== here[1]) met ??= here;
        toEnd = pair && !here ? shareToEnd(s.kin, start) ?? 0 : 0;
        pairs.push(pair);
        return pair === null;
      };
      // A longer step (see PUSH_STEP_MOST), where the steps before it went: tried as it is, with no
      // slide held at an end. Refused in any way, nothing is kept of it (no pair shown, no stop, no
      // mode decided) and the next try is half as long, down to MAX_STEP, which meets what is in the
      // way as every push step did before: so a contact, an end or the ground is still met within
      // MAX_STEP, by the same pair. Gone, the next may be twice as long.
      if (d.pushMost > MAX_STEP) {
        s.longStep = true;
        let tried: ReturnType<typeof take>;
        try {
          tried = stepHoldingBack(s.kin, d.body, () => grabPoint(d), d.heldBack, (parts) => ((back = parts), take(allowed, d.pushMost)), () => null, false);
        } finally {
          s.longStep = false;
        }
        if (tried === 'none') {
          if (reheld()) continue;
          return true;
        }
        if (tried === 'moved') {
          d.reheld = false;
          if (stills.length) d.stillMode ??= stills[stills.length - 1];
          d.struck = null;
          d.pushMost = Math.min(PUSH_STEP_MOST, 2 * d.pushMost);
        } else {
          // Not a step towards MAX_STEPS: a stroke's last pointer place has as many steps as before
          // the longer ones (the 42094's function 5 and the 42111's 9, whose refused tries took half
          // of them, ended 3.5 and 7.7 LDU short of the stop). Halving ends at MAX_STEP.
          d.pushMost = Math.max(MAX_STEP, d.pushMost / 2);
          d.pushSteps--;
        }
        continue;
      }
      // A step refused because two parts met is tried again with those that only swung there held back, but not where
      // that found nothing already (noWayHere: this drag, this way, every joint as it stood). There the same step
      // would meet the same two parts, and the hand that rests at a stop asks at every frame: on the 8110's axles
      // one search is 0.4 s. It is asked again as soon as a joint has moved or the hand pulls another way.
      const askedHere = noWayHere(s.kin, d.body, way);
      const step = (most: number, search: boolean) => stepHoldingBack(s.kin, d.body, () => grabPoint(d), d.heldBack, (parts, must) => {
        [back, mustHold, met] = [parts, must, null];
        return PUSH_ENDS ? s.kin.pushStepHoldingEnds(d.body, (ok) => take(ok, most), allowed, (h) => h === 'moved') : take(allowed, most);
      }, () => met, search);
      let how = step(MAX_STEP, !askedHere);
      // Refused by the end of a slide's travel alone (no spring's, and no push of the whole model): as far as that end,
      // and the next step goes on from there, as the function check's push does (pushAsFarAs in push.ts).
      let short = false;
      if (PUSH_ENDS && how === 'blocked' && toEnd > 0 && !askedHere) {
        short = stepToEnd(toEnd, (share) => {
          toEnd = 0;
          return step(share * MAX_STEP, false) === 'moved' ? null : toEnd;
        });
        if (short) how = 'moved';
      }
      if (stills.length) d.stillMode ??= how === 'moved' ? stills[stills.length - 1] : stills[0];
      if (how === 'none') {
        if (reheld()) continue;
        return true;
      }
      if (how === 'moved') {
        d.reheld = false;
        if (!short) d.pushMost = Math.min(PUSH_STEP_MOST, 2 * MAX_STEP);
      }
      // Refused otherwise: closed on by halves, as pushAsFarAs does, so that the part ends at what it meets and not
      // up to a step short of it. Not again while the hand rests there (askedHere). Each half is a push of its own, 20 to
      // 40 ms on a model like the 8110: where the frame's time is up the next frame goes on with the next half, at least
      // one a frame, and the part creeps the last bit. All in one frame, the page stood for up to a quarter of a second.
      // The halves are measured from where the step was refused, all of them: worked out afresh in each frame, the
      // 8110's axle p608 ended up to 11 LDU from where it does in one frame.
      if (how === 'blocked' && !askedHere) {
        const first = pairs[0];
        let share = 0.5;
        const goOn = (deadline: number, whole: boolean, due = true): boolean => {
          for (; share * MAX_STEP >= LEAST_SLIDE_STEP; share /= 2) {
            if (!due && !whole && performance.now() > deadline) {
              d.closing = { goOn, target: target.clone(), way: gap.clone(), state: s.kin.snapshot() };
              return false;
            }
            step(share * MAX_STEP, false);
            due = false;
          }
          noteNoWay(s.kin, d.body, way);
          d.struck = first;
          return true;
        };
        if (!goOn(deadline, whole, false)) return false;
        pairs[0] = first;
      } else if (how === 'blocked') noteNoWay(s.kin, d.body, way);
      const pair = how === 'moved' ? null : pairs[0];
      d.struck = pair;
      if (pair) {
        if (!quiet) s.appearance.flashBlocked(pair);
        return true;
      }
    }
    return true;
  }

  // ---------------------------------------------------------------------------
  // Turn: arc and drag

  // Places the arc around the axle, centred on the grabbed point, so it turns with the part
  // and travels with whatever the axle is mounted in.
  function updateArc(d: Drag) {
    if (!d.arc) return; // the part can't turn, so there's no arc
    const { hub, dir } = turnAxis(d);
    const outward = new Vector3().subVectors(grabPoint(d), hub);
    if (outward.length() < 1e-6) outward.copy(perpendicularTo(dir));
    outward.normalize();
    const side = new Vector3().crossVectors(dir, outward);
    d.arc.position.copy(hub);
    d.arc.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(outward, side, dir)); // arc built in its x-y plane
    d.arc.visible = s.appearance.hints;
  }

  // Owes the part a turn about its axle like a knob, by the angle the pointer swept around the
  // axle since its last position (see turn.ts). Seen side-on, where that doesn't work, it
  // instead owes it how far the pointer moved along the way the part's side nearest the camera
  // turns on screen, as if pushing that side. Not the grabbed point's way: seen side-on, that
  // reverses as the turn carries the grabbed point past the near side, and the part would turn
  // back and forth. Once side-on, a drag stays so, rather than switching to and fro as the
  // pointer crosses where it becomes side-on. (turnOwed makes the turn.)
  function turnTowards(d: Drag, clientX: number, clientY: number) {
    const { hub, dir } = turnAxis(d);
    const outward = new Vector3().subVectors(grabPoint(d), hub);
    const minRadius = Math.max(outward.length() / 2, 1);
    // A drag begun on a link of a run is turned from where its run meets the wheel (see linkOnWheel).
    const ray = (x: number, y: number) => {
      const r = rayAt(x, y);
      if (d.rayShift) r.origin.add(d.rayShift);
      return r;
    };
    let angle = d.sideOn ? null : knobTurn({ hub, dir, from: ray(d.lastX, d.lastY), to: ray(clientX, clientY), minRadius });
    if (angle === null) {
      d.sideOn = true;
      // The side nearest the camera, and where it would move per radian, turning about a still axle.
      const radius = Math.max(outward.length(), MIN_ARC_RADIUS);
      const toCamera = s.ldrawSpace.worldToLocal(s.camera.position.clone()).sub(hub);
      const near = toCamera.addScaledVector(dir, -toCamera.dot(dir));
      if (near.lengthSq() < 1e-9) return; // looking along the axle: not side-on at all
      near.setLength(radius);
      const nearPoint = hub.clone().add(near);
      const perRadian = new Vector3().crossVectors(dir, near);
      const screenPerRadian = toScreen(nearPoint.clone().add(perRadian)).sub(toScreen(nearPoint));
      if (screenPerRadian.lengthSq() < 1e-6) return;
      const moved = new Vector2(clientX - d.lastX, clientY - d.lastY);
      angle = Math.max(-0.5, Math.min(0.5, moved.dot(screenPerRadian) / screenPerRadian.lengthSq()));
    }
    // The joint's angle grows as bodyB turns about its axis, seen from bodyA, and as bodyA turns about that axis the other
    // way round, which is the direction that turnAxis gives for bodyA: no sign to change here.
    d.owed += angle;
  }

  // Two of a train's magnets that a step of the drag has brought together couple by themselves (see
  // Couplings.meets), and the drag goes on, with the cars it met: held afresh in the new solver, and
  // with nothing kept of the ends it had met. Whether any did.
  function coupledOnTheWay(d: Drag): boolean {
    const said = s.coupleWhatMet?.();
    if (!said) return false;
    if (d.joint >= 0) s.kin.holdWhatTheDragDoesntNeed(d.body, () => s.kin.jointMotion(d.joint) !== null, d.joint);
    else holdForPush(s.kin, d.body, d.grabStart);
    [d.endedWay, d.endState, d.struck, d.closing, d.still, d.stillMode, d.startState] = [0, null, null, null, null, null, s.kin.snapshot()];
    showMessage(said, d.lastX, d.lastY);
    return true;
  }

  // Turns the part by what it's owed, a step at a time, until `deadline` (from
  // performance.now()). If it runs into something, it stops there and is owed nothing more.
  // Returns whether a step was cut short. `quiet` (a coast): a stop is not flashed, and no friction
  // pins are asked for.
  function turnOwed(d: Drag, deadline: number, quiet = false): boolean {
    let stopped = false;
    let cut = false;
    let first = false; // the drag's first step under way: what stops it is shown once it is known to stop it (see below)
    const allowed = () => {
      const pair = s.blockedBy();
      if (pair && !quiet && !first) s.appearance.flashBlocked(pair);
      if (pair) stopped = true;
      if (pair) d.struck = pair;
      return !pair;
    };
    while (d.owed !== 0 && performance.now() < deadline) {
      const step = Math.sign(d.owed) * Math.min(Math.abs(d.owed), TURN_STEP);
      // An end met in this drag stays an end (decision 420): while nothing has moved since a step
      // this way was cut there, a further turn that way is owed nothing and tries no step, where a
      // step would be refused again after halving four times (see Kinematics.turnJoint).
      if (d.endedWay === Math.sign(step) && d.endState && Kinematics.sameState(d.endState, s.kin.snapshot())) {
        if (d.struck && !quiet) s.appearance.flashBlocked(d.struck);
        d.owed = 0;
        cut = true;
        break;
      }
      stopped = false;
      const from = s.kin.snapshot();
      const carried = s.kin.carriedOver();
      first = !d.turnedYet;
      let turned = s.kin.turnJoint(d.joint, step, allowed);
      // The drag's first step refused at a contact: tried again in two halves, to the same place. A whole step leaves
      // the parts a little off their way, and may meet there what they pass by: the 42022's steering knob, let go at
      // -0.90 radian on the floor and pulled back, met p61 on p200 a step on, closed on it and stood at -0.87 for good.
      // Not where the first half was refused already (it came less far): a drag begun at a stop costs no more. Where the
      // second is refused, what the step came to stands. The first by the drag's own mark, not by where everything stands:
      // each question to the solver moves the whole model to the origin and back, and may leave a loose part a rounding off.
      if (stopped && Math.abs(turned - step) > 1e-12 && Math.abs(turned) >= Math.abs(step) / 2 - 1e-12 && first) {
        const [came, left, struck] = [s.kin.snapshot(), s.kin.carriedOver(), d.struck];
        s.kin.restore(from);
        s.kin.carryOver(carried);
        stopped = false;
        const halves = s.kin.turnJoint(d.joint, step / 2, allowed) + s.kin.turnJoint(d.joint, step / 2, allowed);
        if (Math.abs(halves - step) <= 1e-12) turned = halves;
        else {
          stopped = true;
          s.kin.restore(came);
          s.kin.carryOver(left);
          d.struck = struck;
        }
      }
      if (turned !== 0) d.turnedYet = true;
      if (coupledOnTheWay(d)) {
        d.owed -= turned;
        if (Math.abs(d.owed) < 1e-12) d.owed = 0;
        continue;
      }
      const short = Math.abs(turned - step) > 1e-12;
      if (short && first && stopped && d.struck && !quiet) s.appearance.flashBlocked(d.struck);
      first = false;
      if (short) cut = true;
      else d.struck = null;
      // A step cut by a limit or a stop is an end of the drag's travel that way (decision 420).
      if (short && stopped) [d.endedWay, d.endState] = [Math.sign(step), s.kin.snapshot()];
      // Stopped short on play, not by a collision: a jam that play only put off is a jam, and the
      // friction pins that make it are asked for, as for a drag that can't move at all (decision
      // 331: the 42004's knob, held by a pin in the boom it raises, turned 0.3 rad on play and
      // stopped, and nothing offered the pin). Once a drag. Only pins that give it an exact motion
      // count: where it would still move only on play, it keeps what it turned and nothing is
      // freed (see pinsForDrag; the 8272 Snowmobile's ski arm).
      // Not where this drag has already met an end this way (decision 420): a short step after it
      // is that end, met again on play, and not a jam. The 8261's rear trailing arm swung 0.27 rad
      // to its shock absorber's end of travel, crept back inside it on play, and was taken for
      // jammed: friction pin p2 was freed and the drag put back to its start. Within one drag
      // only, so that a jam met in a later drag is still asked about.
      if (short && !quiet && !d.pinsAsked && d.endedWay !== Math.sign(step) && s.kin.lastTurnPlayed && !s.blockedBy()) {
        d.pinsAsked = true;
        showMessage('Finding the pins that hold it…', d.lastX, d.lastY);
        waitingForPins = d;
        freeIfHeld(d.part, d.lastX, d.lastY, "It can't go further this way: the mechanism is jammed", undefined, true, d.grabStart, () => {
          s.kin.restore(d.startState);
          s.onMoved();
        }, true);
      }
      d.owed = short ? 0 : d.owed - step;
      if (Math.abs(d.owed) < 1e-12) d.owed = 0;
    }
    return cut;
  }

  // Works through the drag's pointer movements for up to FRAME_BUDGET, once a frame, as long
  // as there's some left.
  let working = false;
  function workSoon() {
    if (working) return;
    working = true;
    requestAnimationFrame(() => {
      working = false;
      if (!drag) return;
      work(drag);
      if (drag.owed !== 0 || drag.target) workSoon();
    });
  }

  // `all`: the whole turn owed, with no lag (the last movement, at release).
  // Where a step throws nothing more is owed: kept, the turn owed threw again at every move of the pointer, and the drag
  // never was worked off. Said once a drag.
  function work(d: Drag, all = false) {
    watched(d.joint >= 0 ? 'drag' : 'push', { part: d.part, joint: d.joint, owed: d.owed }, () => workOff(d, all), () => {
      [d.owed, d.target, d.closing] = [0, null, null];
      if (!d.failed) showMessage(WENT_WRONG, d.lastX, d.lastY);
      d.failed = true;
    });
  }
  function workOff(d: Drag, all: boolean) {
    const now = performance.now();
    const deadline = now + FRAME_BUDGET;
    if (d.joint >= 0) {
      if (s.feel && !all) {
        // The pull (see pullShare): this frame's share of the turn owed; the rest is owed still,
        // unless the step was cut short, which ends what's owed as it always has.
        const share = pullShare(d.owed, Math.min((now - d.lastWork) / 1000, 0.1));
        const rest = d.owed - share;
        d.owed = share;
        const cut = turnOwed(d, deadline);
        d.owed = cut ? 0 : d.owed + rest;
        if (Math.abs(d.owed) < 1e-12) d.owed = 0;
      } else turnOwed(d, deadline);
      updateArc(d);
    } else if (d.target) {
      if (pushTowards(d, d.target, deadline, false, all)) d.target = null;
      updateArrow(d);
    }
    d.lastWork = now;
    if (s.feel) sample(d, now);
    if (d.startPoses) learnCarried(d);
    s.onMoved();
  }

  // Once the drag has moved: the bodies it moved, kept as what a drag of its body carries, and
  // glowing from now on (see carried); not the whole model where it rolls (see goesAlong).
  function learnCarried(d: Drag) {
    const moved = wentAlong(s.kin, d.body, d.startPoses!, 1e-7);
    if (!moved.size) return;
    d.startPoses = null;
    carried.of(s.kin).set(d.body, moved);
    s.appearance.carried = moved;
    s.appearance.update();
  }

  // Where the drag is now, kept for its speed at release (see releaseSpeed): the last
  // RELEASE_WINDOW and a little over.
  function sample(d: Drag, now: number) {
    const t = now / 1000;
    if (d.joint >= 0) d.samples.push({ t, at: s.kin.jointAngles[d.joint] });
    else {
      const g = toScreen(grabPoint(d));
      d.samples.push({ t, at: g.x, y: g.y });
    }
    while (d.samples.length && d.samples[0].t < t - 0.3) d.samples.shift();
  }

  // ---------------------------------------------------------------------------
  // The coast (see src/feel.ts)

  // Whether a drag let go now coasts on, and if so starts it: not where a release already means
  // something (a lever with places, a stepper or pawl, a shift, a worm or screw held locked, an end
  // met that way), nor a drag still waiting to hear about pins, nor one with nothing to show for it.
  function coastOn(d: Drag): boolean {
    if (!s.feel || d !== drag || waitingForPins === d) return false;
    const now = performance.now();
    sample(d, now);
    const t = now / 1000;
    const link = s.kin.parentLink(d.body);
    let speed: number;
    let dir: Vector2 | undefined;
    if (d.joint >= 0) {
      if (!d.arc) return false;
      speed = releaseSpeed(d.samples, t);
    } else {
      const vx = releaseSpeed(d.samples, t);
      const vy = releaseSpeed(d.samples.map((p) => ({ t: p.t, at: p.y ?? 0 })), t);
      speed = Math.hypot(vx, vy);
      if (speed < PUSH_REST_SPEED) return false;
      dir = new Vector2(vx, vy).divideScalar(speed);
    }
    const floor = d.joint >= 0 ? restFloor(speed) : restFloor(speed, PUSH_REST_SPEED);
    if (Math.abs(speed) < floor) return false;
    const release = {
      places: !!(link && s.mech.joints[link.joint].turnPlaces),
      steps: d.steps.steppers.length > 0 || d.struck !== null,
      shifts: s.shiftDue?.() ?? false,
      locks: d.wormLocked,
      atEnd: d.endedWay !== 0 && (d.joint < 0 || d.endedWay === Math.sign(speed)),
    };
    if (!coasts(release)) return false;
    // Geared: a joint other than the dragged one turned, or the model moved (a wheel that rolls it).
    const start = d.startState;
    const geared = s.kin.jointAngles.some((a, j) => j !== d.joint && Math.abs(a - start.jointAngles[j]) > 1e-6) || [...start.roots].some(([root, pose]) => !pose.equals(s.kin.poses[root]));
    const endless = s.mech.bodies[d.body].parts.some((p) => ENDLESS_ROLES.has(s.mech.roles[p]));
    const kind = coastKind({ freed: freedFor.has(d.part), geared, endless });
    coasting = { speed, restTime: REST_TIME[kind], floor, dir, last: now };
    // Let go: the pointer, the camera and the handles; the drag's holds stay until it rests.
    if (canvas.hasPointerCapture(d.pointerId)) canvas.releasePointerCapture(d.pointerId);
    s.controls.enabled = true;
    if (d.arc) d.arc.visible = false;
    arrow.visible = false;
    d.owed = 0;
    d.target = null;
    requestAnimationFrame(coastFrame);
    return true;
  }

  // One frame of the coast: on by the decayed speed, in the solver's own steps, until it rests,
  // runs into something (quietly: a soft stop, no flash), or a frame's steps can't keep up. A step that throws ends it too.
  function coastFrame() {
    if (drag && coasting) watched('coast', { part: drag.part, joint: drag.joint }, coastOneFrame, endCoast);
  }
  function coastOneFrame() {
    const d = drag;
    const c = coasting;
    if (!d || !c) return;
    const now = performance.now();
    const { turn, speed } = coastStep(c.speed, Math.min((now - c.last) / 1000, 0.1), c.restTime, c.floor);
    c.speed = speed;
    c.last = now;
    if (turn === 0) return endCoast();
    const deadline = now + FRAME_BUDGET;
    let goOn: boolean;
    if (d.joint >= 0) {
      d.owed = turn;
      const cut = turnOwed(d, deadline, true);
      goOn = !cut && d.owed === 0; // a stop, or steps that couldn't keep up, end it
      d.owed = 0;
    } else {
      const from = toScreen(grabPoint(d));
      const to = from.clone().addScaledVector(c.dir!, turn);
      d.pushSteps = 0;
      d.struck = null;
      const reached = pushTowards(d, to, deadline, true);
      const went = toScreen(grabPoint(d)).distanceTo(from);
      goOn = d.closing !== null || (reached && !d.struck && went > 0.25 * Math.abs(turn));
    }
    s.onMoved();
    if (!goOn || speed === 0) return endCoast();
    requestAnimationFrame(coastFrame);
  }

  function endCoast() {
    if (!coasting) return;
    coasting = null;
    endDrag();
  }

  // ---------------------------------------------------------------------------
  // Shift: arrow and drag

  // Points the arrow along the way the part slides.
  function showSlideArrow(slide: Slide) {
    arrow.position.copy(slide.at);
    arrow.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), slide.dir); // built along y
    arrow.visible = s.appearance.hints;
  }

  // Slides the part to the position nearest to where the pointer has dragged it, if that's
  // not where it is.
  function shiftTowards(sh: Shift, clientX: number, clientY: number) {
    const slide = s.slideOf(sh.part)!;
    // How far the part's middle moves on screen per LDU of slide.
    const atScreen = toScreen(slide.at);
    const perLdu = toScreen(slide.at.clone().add(slide.dir)).sub(atScreen);
    if (perLdu.lengthSq() < 1e-6) return; // sliding straight towards the camera
    const moved = new Vector2(clientX - sh.startX, clientY - sh.startY);
    const wanted = sh.startPosition + moved.dot(perLdu) / perLdu.lengthSq();
    const nearest = slide.positions.reduce((best, p) => (Math.abs(p - wanted) < Math.abs(best - wanted) ? p : best));
    if (Math.abs(nearest - slide.position) < 1e-6) return;
    s.shift(sh.part, nearest);
    showSlideArrow(s.slideOf(sh.part)!);
  }

  // Clicks a gear lever into the gate position where its stick's end is nearest the pointer
  // on screen, if that's not where it is.
  function leverTowards(sh: Shift, clientX: number, clientY: number) {
    const stick = s.stickOf(sh.part);
    if (!stick) return;
    const pointer = new Vector2(clientX, clientY);
    const distances = stick.ends.map((end) => toScreen(end).distanceTo(pointer));
    const nearest = distances.indexOf(Math.min(...distances));
    if (nearest !== stick.position) s.shiftStick(sh.part, nearest);
  }

  // ---------------------------------------------------------------------------
  // Freezing parts

  function toggleFreeze(body: number, clientX: number, clientY: number) {
    const name = s.mech.bodies[body].name;
    if ((body === 0 && s.kin.frameFixed()) || s.kin.stillFrames.has(body)) {
      showMessage(`The ${name} already stays put: the model has no means of locomotion`, clientX, clientY);
      return;
    }
    s.kin.toggleFreeze(body);
    motorHeldIn = null; // the motor's holds need working out again
    s.onFreezeChanged();
    const text = s.kin.isFrozen(body) ? `Froze ${name} · Alt-click again to unfreeze` : `Unfroze ${name}`;
    showMessage(text, clientX, clientY);
  }

  // ---------------------------------------------------------------------------
  // A step that throws

  // Works `run`, in which the solver moves the model. Where it throws, the model is put back where it stood before, `over`
  // leaves nothing under way that would throw again, and the error goes on: nothing here hides it, not where putting back or
  // `over` throws too, and the page hears it as one that nobody caught, with what was under way (see page-errors.ts).
  function watched(doing: Doing, was: Partial<UnderWay>, run: () => void, ...over: (() => void)[]) {
    const { kin } = s;
    const stood = kin.snapshot();
    try {
      run();
    } catch (err) {
      const joint = was.joint !== undefined && was.joint !== null && was.joint >= 0 ? was.joint : null;
      noteThrown(err, { ...was, doing, joint, angle: joint === null ? null : stood.jointAngles[joint], row: s.rowPlayed?.() ?? null });
      const back = () => s.kin === kin && kin.restore(stood); // not where it was read afresh meanwhile
      throwOn(err, back, ...over);
    }
  }

  // ---------------------------------------------------------------------------
  // Motor: a part kept turning

  // Why the part kept moving stopped by itself; null while one moves, or where it was stopped by hand.
  let motorEnded: string | null = null;
  // Stops it by itself, with its reason, which a row of the Mechanisms card shows under its name (a
  // row that ended without a word looked as if Play had done nothing, 22 December 2026).
  function endMotor(why: string) {
    motorEnded = why;
    setMotor(-1);
  }

  function setMotor(part: number) {
    if (part >= 0) motorEnded = null;
    // With the feel on, a part set turning comes up to speed (see rampSpeed).
    motorPace = s.feel && part >= 0 ? 0 : 1;
    motorStopping = false;
    motorRestUntil = 0;
    motorShiftWaits = false;
    motorOwed = 0;
    motorAir = null;
    const pushesSpring = !!motorSpring?.push;
    motorSpring = null;
    if (motorOnCard && s.mech.steppers?.length) s.kin.stepHeld = new Set();
    motorRound = null;
    motorOnCard = false;
    motorAt = 0;
    motorMetLobe = false;
    motorCarriesPawl = null;
    motorClick = null;
    if (part >= 0) lastAir = null;
    // (A springs row's push too, which keeps its holds in the drag alone: stopped in one, it left them to the next row.)
    if (motorHeldIn === s.kin || pushesSpring) s.kin.letGoAfterDrag();
    motorHeldIn = null;
    // Started again on the same part too: held still, what a clutch drives stood the other way as well (the 42129).
    endSlip();
    if (part < 0) motorPush = null;
    if (part < 0 || part !== motorPart) motorTogether = [];
    motorPart = part;
    motorPaused = false;
    s.appearance.drivenPart = part;
    s.appearance.update();
    s.onMotorChanged();
  }

  // Ctrl-click: starts the part turning; on a part already turning, turns it the other way;
  // on one already turned round, stops it.
  function cycleMotor(part: number, clientX: number, clientY: number) {
    const pressed = part; // an electric motor, or the part it runs (see runBy)
    part = runBy(part);
    const body = bodyAt(part);
    const name = s.mech.bodies[body].name;
    if (motorPart >= 0 && bodyAt(motorPart) === body) {
      if (motorPaused) {
        pauseMotor(false);
        showMessage(`${motorPush ? 'Moving' : 'Turning'} ${name} again`, clientX, clientY);
        return;
      }
      if (!motorReversed) {
        reverseMotor();
        showMessage(`${motorPush ? 'Moving' : 'Turning'} ${name} the other way · Ctrl-click again to stop`, clientX, clientY);
      } else {
        // With the feel on, it runs down to a stop (see runMotor).
        if (s.feel) motorStopping = true;
        else setMotor(-1);
        showMessage(`Stopped ${name}`, clientX, clientY);
      }
      return;
    }
    const scrubBefore = s.kin.scrub;
    s.onHandMotor?.();
    const why = startMotor(pressed, s.camera.position, false, (text) => showMessage(text, clientX, clientY));
    const raised = s.kin.scrub > scrubBefore ? ` · Tyre scrub raised to ${asPercent(s.kin.scrub)}` : '';
    showMessage(why ?? `${motorPush ? 'Moving' : 'Turning'} ${name} · Ctrl-click again to reverse${raised}`, clientX, clientY);
  }

  // Keeps a part turning, counter-clockwise (or clockwise) as seen from `seenFrom` (world
  // coordinates). Returns why it can't, if it can't. Where friction pins hold an electric motor's
  // output still, they're freed once, as it starts, and it starts then: `tell` hears how that went.
  // A part that doesn't spin on an axle is kept moving instead (see startPush), away from
  // `seenFrom`, or with `clockwise`, towards it.
  // Why a drag of `body` can't drive what it would drive from the wrong end (see lockedBy).
  function lockedWhy(body: number): string {
    return s.kin.lockedBy(body) === 'actuator' ? 'a linear actuator can only be worked from its input' : 'a worm gear can only be turned from the worm';
  }

  // Why a drag can't move where the air in pneumatic cylinders holds it (see Kinematics.airWhy):
  // `slides`, the held cylinders' slides, each named by its cylinder's part number and place in the
  // model's part list (as "2793c03 p232"), or its slide's first body where no cylinder is found.
  function airHeldWhy(slides: number[]): string {
    const names = slides.map((j) => {
      const { bodyA, bodyB } = s.mech.joints[j];
      const c = (s.mech.airCylinders ?? []).find((a) => [bodyA, bodyB].includes(s.mech.bodyOf[a.cylinder]));
      return c ? `${s.partNames[c.cylinder].replace(/\.dat$/, '')} p${c.cylinder}` : s.mech.bodies[bodyA].name;
    });
    return `the air in ${names.length === 1 ? 'the cylinder' : 'the cylinders'} ${names.join(', ')} holds it: a valve's lever lets ${names.length === 1 ? 'it' : 'them'} move`;
  }

  // The part a spin of `part` keeps turning: an electric motor's output (see motorRunPart).
  const runBy = (part: number) => motorRunPart(s.mech, part);

  // `way` (1 or -1), if given, is the way its joint turns first (the Mechanisms card's, for a
  // control built at one end of its travel), in place of counter-clockwise or clockwise.
  // `together`: other controls turned with it at once, each about its own axis as fast (see motorTogether).
  // `once`: it goes there and back, once, as far as `reach` each way (see Round), and then `done` is called.
  function startMotor(part: number, seenFrom: Vector3, clockwise: boolean, tell?: (text: string) => void, pinsAsked = false, way?: number, together: number[] = [], pushed = false, endless?: boolean, once?: { reach: [number, number]; home?: () => boolean; done: (stops: Stops) => void; paddle?: boolean }): string | null {
    if (!pinsAsked) motorAsks++;
    const motor = s.mech.roles[part] === 'motor';
    if (runBy(part) !== part) way = undefined; // a motor's output: another joint
    part = runBy(part);
    const body = bodyAt(part);
    const link = s.kin.parentLink(body);
    if (s.slideOf(part) || s.stickOf(part)) return "A part that clicks into set positions can't be kept moving: drag it";
    // A part that doesn't turn like a knob (a lever: a gear on one body with a leg's arm) is pushed,
    // as the pointer would push it; but a Mechanisms card row whose check turned this joint one way
    // (`way`) turns the joint, as the check does (ruled 2026-12-10: the 8110's stabiliser legs,
    // gear p2102 on the leg's arm, pushed, went 1.4 degrees in 150 s, a push step costing 38 s there),
    // unless the check pushed it (`pushed`): then the row pushes it too (the 8832's swing arm).
    if (!link || (!s.kin.turnsLikeAKnob(body) && (way === undefined || pushed))) return startPush(part, seenFrom, clockwise, pushed, once, endless !== undefined);
    const at = onScreen(part);
    let wormLocked = false;
    let canTurn = false;
    const togetherBodies = together.map((p) => bodyAt(p)).filter((b) => b !== body);
    const turns = () => {
      if (togetherBodies.length) s.kin.turnTogether(body, togetherBodies);
      wormLocked = s.kin.holdWhatTheDragDoesntNeed(body, () => s.kin.jointMotion(link.joint) !== null, link.joint);
      const motion = s.kin.jointMotion(link.joint);
      motorBigStep = motion && s.kin.turnsAScrew(motion) ? SCREW_STEP : MOTOR_BIG_STEP;
      return motion !== null;
    };
    // A worm held stops raising the scrub, where that wouldn't free it (see scrubIsWhy), but isn't a motion.
    possibleWithScrub(
      () => {
        canTurn = turns();
        s.kin.letGoAfterDrag();
        if (!canTurn && wormLocked) wormLocked = !scrubIsWhy(turns);
        // Held still by a worm only where it would move without the holds, turned with the same others:
        // else it may be the tyres' scrub, raised below. Asked after the scrub was given up, and without
        // the others, the 8258's V8 row said "a worm gear can only be turned from the worm" of its four
        // wheels once the truck was steered.
        if (!canTurn && wormLocked) {
          if (togetherBodies.length) s.kin.turnTogether(body, togetherBodies);
          wormLocked = s.kin.jointMotion(link.joint) !== null;
          s.kin.letGoAfterDrag();
        }
        return canTurn || wormLocked;
      },
      at.x,
      at.y,
    );
    if (!canTurn) {
      // Held by the air in a cylinder: the valve frees it, never a friction pin.
      const air = wormLocked ? [] : s.kin.airWhy(() => s.kin.jointMotion(link.joint) !== null);
      if (air.length) return `This part can't turn: ${airHeldWhy(air)}`;
      const why = `This part can't turn: ${wormLocked ? lockedWhy(body) : whyStuck()}`;
      // An electric motor's output held still, perhaps by friction pins: the motor's drive forces
      // them as a hand would, so they're freed (see freeIfHeld), once, as the motor starts, and
      // the motor starts then (decision 155 of 2026-11-17). Never the motor's own output joint: it
      // turns stiffly in the motor's gearbox, not on a pin (see pinsToFree). Nor any pin for a
      // part that only fails to follow the output: nothing forces it. Behind a worm, only where it
      // could turn nothing but the worm from its gear's side (see pinsBehindWorm).
      if (!motor || (wormLocked && !s.againstWorm?.(part)) || pinsAsked) return why;
      const ask = motorAsks;
      s.pinsToFree(part).then((pins) => {
        if (ask !== motorAsks) return;
        if (!pins.length) return tell?.(why);
        s.freePins(pins, true);
        const again = startMotor(part, seenFrom, clockwise, tell, true, way, together, pushed, endless, once); // `part` is the output now
        const name = s.mech.bodies[s.mech.bodyOf[part]].name;
        tell?.(again ?? `${pins.length} friction pin${pins.length === 1 ? '' : 's'} that held it freed · Turning ${name} · Ctrl-click again to reverse`);
      });
      return "Finding the pins that hold the motor's output…";
    }
    // `way` is the joint's own sense, as the check records it; the motor's direction is the part's about
    // its joint, the other way round where the part is the joint's first body (see runMotorFrame). Taken as
    // the part's, it started four bonnets and lids into the stop they stand at (the 42056's p2132).
    motorDirection = way === undefined ? counterClockwiseFrom(part, seenFrom) * (clockwise ? -1 : 1) : way * (s.mech.joints[link.joint].bodyB === body ? 1 : -1);
    motorReversed = false;
    motorMoved = false;
    motorTriedBack = false;
    motorTurnedBack = false;
    motorGoodStart = null; // (a start kept from the motor before: another run's)
    // `endless`: what the card's row says (see PanelRow.endless); by hand, the body's own parts say.
    motorWhole = endless ?? s.mech.bodies[body].parts.some((p) => ENDLESS_ROLES.has(s.mech.roles[p]));
    motorHooks = null;
    motorPush = null;
    setMotor(part);
    motorRound = once ? { round: newRound(once.reach, once.home), done: once.done, stops: [], paddle: once.paddle } : null;
    motorOnCard = endless !== undefined;
    motorSlips = SLIP_BY_HAND && !motorOnCard;
    motorTogether = togetherBodies;
    s.onMotionStarted();
    return null;
  }

  // Plays an air row (see AIR_WAIT_MS): its control `part` works `valve`. Returns why it can't, if
  // it can't.
  // A spring row (decision 755, stage 1; see PanelRow.spring): each control in turn pushed, as the
  // check's spring row pushes it (checkSpring in scripts/check-functions.ts), the way its grab point
  // goes as its own shock absorbers (those of `shockParts` a motion of its push slides, see
  // Kinematics.springMotion) slide
  // away from rest, each the way it has more room, until each has gone half its travel or met its end,
  // or the push stops; then let go, and the springs bring it back, a settling step a frame
  // (Kinematics.settleStep) until every spring is at rest or three frames move nothing; then the next
  // control, and round again, until stopped, or until a round moves nothing.
  function startSpring(controls: number[], shockParts: number[], once = false): string | null {
    const shocks = shockParts.flatMap((p) => {
      const b = s.mech.bodyOf[p];
      const joint = s.mech.joints.findIndex((j) => !!j.spring && j.kind === 'slide' && (j.bodyA === b || j.bodyB === b));
      if (joint < 0) return [];
      const { range, spring } = s.mech.joints[joint];
      const [lo, hi] = range ?? [0, 0];
      const way = hi - spring!.rest >= spring!.rest - lo ? 1 : -1;
      return [{ part: p, joint, way, length: hi - lo, rest: spring!.rest, end: way > 0 ? hi : lo, most: 0 }];
    });
    if (!shocks.length) return 'This row names no shock absorber with a spring';
    setMotor(controls[0]);
    motorSpring = lastSpring = { controls, shocks, k: 0, phase: 'push', push: null, pushed: 0, idle: 0, rounds: 0, settled: 0, moved: false, once };
    s.onMotionStarted();
    return null;
  }

  // A spring row's frame (see startSpring).
  function runSpring(run: SpringRun, seconds: number) {
    const kin = s.kin;
    const offset = (sh: SpringRun['shocks'][number]) => kin.slideOffset(sh.joint) - sh.rest;
    const far = (sh: SpringRun['shocks'][number]) => Math.abs(offset(sh)) >= sh.length / 2 - 1e-6 || Math.abs(kin.slideOffset(sh.joint) - sh.end) <= 0.05;
    const allowed = () => {
      const pair = s.blockedBy();
      if (pair) s.appearance.flashBlocked(pair);
      return !pair;
    };
    const next = () => {
      run.k = (run.k + 1) % run.controls.length;
      if (run.k === 0) run.rounds++;
      // `once` (the sweep's judge): stopped as the round ends, every spring let settle.
      if (run.k === 0 && run.once) return setMotor(-1);
      // A round in which neither a push nor the springs moved anything: the next would be the same (the 42124's front
      // suspension, once its steering was turned, went round so for ever, marked as playing).
      if (run.k === 0 && !run.moved) return endMotor(`Stopped: no push of ${run.controls.length > 1 ? 'these parts' : 'this part'} moves anything`);
      if (run.k === 0) run.moved = false;
      run.phase = 'push';
      run.push = null;
      run.pushed = 0;
    };
    if (run.phase === 'settle') {
      const went = kin.settleStep(Math.min(seconds, 1 / 20), allowed);
      run.settled++;
      if (went > 0) {
        if (run.pushed === 0) run.moved = true; // else it may only give back what a push short of a step took
        s.onMoved();
      }
      run.idle = went > 0 ? 0 : run.idle + 1;
      if (kin.springTargets(1 / 30).length === 0 || run.idle >= 3) next();
      return;
    }
    const part = run.controls[run.k];
    const body = bodyAt(part);
    if (!run.push) {
      // The push's start: its holds, its grab point, its own shock absorbers and the way it goes.
      // By the middle of the part, as the viewer's push of a row grabs it (see startPush), on its body as built.
      const middle = s.ldrawSpace.worldToLocal(new Box3().setFromObject(s.model.children[part]).getCenter(new Vector3()));
      const grab = middle.applyMatrix4(kin.poses[body].clone().invert());
      holdForPush(kin, body, grab);
      const g = grab.clone().applyMatrix4(kin.poses[body]);
      const target = (sh: SpringRun['shocks'][number]) => ({ row: kin.slideRow(s.mech.joints[sh.joint]), rate: sh.way, weight: 1, key: `j${sh.joint}` });
      const mine = run.shocks.filter((sh) => {
        const m = kin.springMotion([target(sh)]);
        return !!m && kin.pointVelocity(m, body, g).length() > 1e-6;
      });
      const m = mine.length ? kin.springMotion(mine.map(target)) : null;
      const dir = m ? kin.pointVelocity(m, body, g) : new Vector3();
      if (dir.length() < 1e-6) {
        kin.letGoAfterDrag();
        if (run.controls.length === 1) return endMotor('Stopped: no push of this part moves its shock absorber');
        return next();
      }
      run.push = { grab, dir: dir.normalize(), mine: mine.map((sh) => run.shocks.indexOf(sh)) };
    }
    const push = run.push;
    const mine = push.mine.map((i) => run.shocks[i]);
    const { how, went } = mine.every(far) || run.pushed >= SPRING_PUSH_MOST ? { how: 'done', went: 0 } : pushAsFarAs(kin, body, push.grab, push.dir, SPRING_PUSH_STEP, allowed);
    if (went > 0) {
      run.pushed += went;
      // Less than a step is none: a push that something bars goes on by a hair, up to it (see pushAsFarAs).
      if (run.pushed > SPRING_PUSH_STEP * (1 - 1e-6)) run.moved = true;
      for (const sh of mine) sh.most = Math.max(sh.most, Math.abs(offset(sh)) / sh.length);
      s.onMoved();
      if (how === 'moved' && !mine.every(far)) return;
    }
    kin.letGoAfterDrag();
    motorHeldIn = null;
    run.phase = 'settle';
    run.idle = 0;
  }

  function startAir(part: number, valve: Valve): string | null {
    const link = s.kin.parentLink(bodyAt(part));
    if (!link) return "This valve's control has no joint to turn";
    setMotor(part);
    motorAir = lastAir = { valve, target: 'down', waitingSince: null, reached: [], strokes: [], timedOut: false };
    s.onMotionStarted();
    return null;
  }

  // An air row's frame: the control turned towards the lever's place, or, at it, the air waited for.
  function runAir(air: AirRun, seconds: number) {
    const now = performance.now();
    if (air.waitingSince !== null) {
      if (s.airDriving?.()) {
        if (now - air.waitingSince <= AIR_WAIT_MS) return;
        air.timedOut = true;
        endMotor(`Stopped: the air had not finished its work after ${AIR_WAIT_MS / 1000} seconds`);
        return;
      }
      air.strokes.push(Math.round(now - air.waitingSince));
      air.target = air.target === 'down' ? 'up' : 'down';
      air.waitingSince = null;
      return;
    }
    const body = bodyAt(motorPart);
    const link = s.kin.parentLink(body);
    if (!link) return endMotor("Stopped: this valve's control has no joint to turn now");
    const off = air.valve.places[air.target] - air.valve.angle();
    // At its place, or stopped short of it at its casing: the lever's holds let go so the air can
    // drive what they held, and the air waited for.
    const atPlace = () => {
      if (!air.reached.includes(air.target)) air.reached.push(air.target);
      air.waitingSince = performance.now();
      if (motorHeldIn === s.kin) s.kin.letGoAfterDrag();
      motorHeldIn = null;
    };
    if (Math.abs(off) < AIR_AT) return atPlace();
    const want = off / air.valve.ratio;
    const step = Math.sign(want) * Math.min(Math.abs(want), motorSpeed * seconds);
    if (motorHeldIn !== s.kin) {
      s.kin.holdWhatTheDragDoesntNeed(body, () => s.kin.jointMotion(link.joint) !== null, link.joint);
      motorHeldIn = s.kin;
    }
    const went = s.kin.turnJoint(link.joint, step, () => {
      const pair = s.blockedBy();
      if (pair) s.appearance.flashBlocked(pair);
      return !pair;
    });
    s.onMoved();
    if (Math.abs(went - step) > 1e-9) {
      // Stopped short: at its place as the valve reads it (its casing stops it), it waits for the air;
      // else it goes back the other way, as the motor does at an end.
      if (placeOf(air.valve) === air.target) atPlace();
      else air.target = air.target === 'down' ? 'up' : 'down';
    }
  }

  // The valve's place now: the nearest of its places to the lever's angle.
  function placeOf(valve: Valve): 'down' | 'middle' | 'up' {
    const a = valve.angle();
    return (['down', 'middle', 'up'] as const).reduce((best, p) => (Math.abs(valve.places[p] - a) < Math.abs(valve.places[best] - a) ? p : best), 'middle');
  }

  // Keeps a part moving as a push would move its middle: of the ways it can go, the one nearest
  // straight away from `seenFrom` (world coordinates), or with `back`, towards it, at MOVE_SPEED
  // of the model's size that way per second. Returns why it can't, if it can't.
  // `row`: a Mechanisms card row whose check pushed its control: where the part's middle is no place
  // to push it from (a wheel's, on its own axle), it is grabbed off its middle and pushed the way
  // its joint carries that point, as the check does (see grabOffAxle). So too a part whose own joint
  // is a motor's, set going by hand: the 42080's motor output, pushed at its middle 1 LDU off its
  // axle, rolled the whole machine and stood still itself (function 1, gate 760).
  // `onFrame`: any Mechanisms card row: of the ways the part goes against what the model stands on, where it
  // has one (see waysOnFrame), so that the 855's outrigger slides and the crane stands. By hand a push may
  // take the model along, as the pointer's does. One that slides is pushed along its slide, as the check
  // pushes it (see ownSlide): the 8838's p225, half a front shock absorber, pushed away from the camera with
  // the shocks held still, steered the fork 68 degrees and never slid (function 2, gate 761).
  function startPush(part: number, seenFrom: Vector3, back: boolean, row = false, once?: { reach: [number, number]; home?: () => boolean; done: (stops: Stops) => void }, onFrame = false): string | null {
    const body = bodyAt(part);
    const g = s.ldrawSpace.worldToLocal(new Box3().setFromObject(s.model.children[part]).getCenter(new Vector3()));
    let rowWay: Vector3 | null = null;
    const link = s.kin.parentLink(body);
    if (row || (link && s.mech.joints[link.joint].motor)) {
      const off = grabOffAxle(s.kin, body, g, partAxes(part));
      if (off) {
        g.copy(off.grab);
        rowWay = off.dir;
      }
    }
    const slide = onFrame ? ownSlide(s.kin, body) : -1;
    const at = onScreen(part);
    let directions = 0;
    let wormLocked = false;
    let speeds: Vector3[] = [];
    let ways: Vector3[] = [];
    const goes = () => {
      directions = slide >= 0 ? pushDirections(s.kin, body, g) : sparingDirections(s.kin, body, g);
      wormLocked = directions > 0 && s.kin.holdWhatTheDragDoesntNeed(body, () => pointDirections(body, g) === directions);
      speeds = s.kin.freeMotions().map((m) => s.kin.pointVelocity(m, body, g));
      ways = onFrame ? waysOnFrame(s.kin, body, g) : [];
      return directions > 0 && speeds.some((v) => v.length() >= 1e-9);
    };
    const canMove = possibleWithScrub(
      () => {
        const can = goes();
        s.kin.letGoAfterDrag();
        if (!can && wormLocked) wormLocked = !scrubIsWhy(goes);
        return can || wormLocked;
      },
      at.x,
      at.y,
    ) && directions > 0 && speeds.some((v) => v.length() >= 1e-9);
    if (!canMove) {
      const air = wormLocked ? [] : s.kin.airWhy(() => s.kin.freeMotions().some((m) => s.kin.pointVelocity(m, body, g).length() >= 1e-9));
      const why = wormLocked ? lockedWhy(body) : air.length ? airHeldWhy(air) : s.kin.frameFixed() && body === 0 ? 'the model has no means of locomotion' : whyStuck();
      return `This part can't move: ${why}`;
    }
    const away = g.clone().sub(s.ldrawSpace.worldToLocal(seenFrom.clone())).normalize();
    if (!ways.length) ways = speeds;
    const amounts = leastSquares(ways, away);
    const dir = new Vector3();
    if (amounts) amounts.forEach((a, i) => dir.addScaledVector(ways[i], a));
    if (dir.length() < 1e-6) dir.copy(ways.reduce((a, b) => (b.length() > a.length() ? b : a)));
    if (rowWay) dir.copy(rowWay);
    if (slide >= 0) {
      const along = s.kin.jointAxisNow(slide).dir;
      dir.copy(along.dot(dir) >= 0 ? along : along.clone().negate());
    }
    dir.normalize();
    // The model's size along that way.
    const size = new Box3().setFromObject(s.model).getSize(new Vector3());
    const extent = Math.abs(dir.x) * size.x + Math.abs(dir.y) * size.y + Math.abs(dir.z) * size.z;
    motorDirection = back ? -1 : 1;
    if (back) dir.negate();
    motorReversed = false;
    motorMoved = false;
    motorPush = { grabStart: g.applyMatrix4(s.kin.poses[body].clone().invert()), dir, speed: MOVE_SPEED * extent, row, alongSlide: slide >= 0 };
    setMotor(part);
    motorOnCard = onFrame;
    motorRound = once ? { round: newRound(once.reach, once.home), done: once.done, stops: [] } : null;
    s.onMotionStarted();
    return null;
  }

  // A part's own axes as it now stands, in the model's coordinates.
  function partAxes(part: number): Vector3[] {
    const placed = s.ldrawSpace.matrixWorld.clone().invert().multiply(s.model.children[part].matrixWorld);
    return [0, 1, 2].map((k) => new Vector3().setFromMatrixColumn(placed, k).normalize());
  }

  // A card row's push that moved nothing, either way, is tried once more from where the check grabs its
  // control (see grabRoundOrigin). Whether there is such a place.
  function grabAgain(push: NonNullable<typeof motorPush>): boolean {
    if (!push.row) return false;
    push.row = false;
    const body = bodyAt(motorPart);
    s.kin.letGoAfterDrag();
    motorHeldIn = null;
    const origin = s.ldrawSpace.worldToLocal(new Vector3().setFromMatrixPosition(s.model.children[motorPart].matrixWorld));
    const found = grabRoundOrigin(s.kin, body, origin, partAxes(motorPart));
    if (!found) return false;
    push.grabStart = found.grab.applyMatrix4(s.kin.poses[body].clone().invert());
    push.dir = found.dir;
    push.motion = undefined; // the way its joint went from the old grab doesn't say which way this one goes
    return true;
  }

  // The motor direction that turns a part counter-clockwise as seen from `seenFrom` (world
  // coordinates): about its joint's axis pointing towards there, where the joint is now, or with
  // `atStart`, where it was when the model loaded. (The part turns at motorDirection about its
  // joint's axis, relative to what it's mounted in.) Only for a part with a joint to a parent.
  function counterClockwiseFrom(part: number, seenFrom: Vector3, atStart = false): number {
    const link = s.kin.parentLink(bodyAt(part))!;
    const j = s.mech.joints[link.joint];
    const { point, dir } = atStart ? { point: j.from.clone(), dir: j.to.clone().sub(j.from).normalize() } : s.kin.jointAxisNow(link.joint);
    const toCamera = s.ldrawSpace.worldToLocal(seenFrom.clone()).sub(point);
    return dir.dot(toCamera) < 0 ? -1 : 1;
  }

  // Which way a part turns counter-clockwise as seen from `seenFrom` (world coordinates), with
  // the model as it was when it loaded, about its joint: 1 if that's the way its joint's angle
  // grows, -1 if not, or null if it doesn't turn like a knob.
  function turnSense(part: number, seenFrom: Vector3): number | null {
    const body = bodyAt(part);
    const link = s.kin.parentLink(body);
    if (!link || !s.kin.turnsLikeAKnob(body)) return null;
    const sign = s.mech.joints[link.joint].bodyB === body ? 1 : -1;
    return sign * counterClockwiseFrom(part, seenFrom, true);
  }

  // Turns a part like a knob by `angle` radians, counter-clockwise as seen from `seenFrom`
  // (world coordinates), with the model as it was when it loaded, as a drag would: holding what
  // that doesn't need, and stopping where parts would run into each other. Returns how far it
  // turned.
  function turnPart(part: number, angle: number, seenFrom: Vector3): number {
    return runSteps(turnPartSteps(part, angle, seenFrom, Infinity));
  }

  // turnPart in pieces of at most `slice` radians, pausing (a yield) after each but the last, for
  // the Mechanisms card's first steps (see src/first-steps.ts); its holds let go however it ends.
  function* turnPartSteps(part: number, angle: number, seenFrom: Vector3, slice: number): Generator<void, number> {
    const body = bodyAt(part);
    const link = s.kin.parentLink(body);
    // A stepper's driver (a paddle's lever, in a loop of links) is turned on its joint as the check
    // turns it, though a drag would push it (decision 449: autospin and the sweep turn it).
    const steppers = link ? stepsWorked(s.kin, body) : [];
    if (!link || (!s.kin.turnsLikeAKnob(body) && !steppers.length)) return 0;
    const sign = s.mech.joints[link.joint].bodyB === body ? 1 : -1;
    const way = sign * counterClockwiseFrom(part, seenFrom, true);
    // A stepper's pawl it carries pushes the wheel round, as a drag's does (see src/steps.ts).
    const from = s.kin.jointAngles[link.joint];
    holdPawls(s.kin, steppers);
    s.kin.holdWhatTheDragDoesntNeed(body, () => s.kin.jointMotion(link.joint) !== null, link.joint);
    let struck: [number, number] | null = null;
    const allowed = () => {
      const pair = s.blockedBy();
      if (pair) struck = pair;
      return pair === null;
    };
    const letGo = () => s.kin.letGoAfterDrag();
    let turned: number;
    let threw = false;
    try {
      turned = yield* turnFar(s.kin, link.joint, way * angle, allowed, slice, s.places);
    } catch (err) {
      threw = true;
      throwOn(err, letGo);
    } finally {
      if (!threw) letGo(); // also where the steps are cut off from outside (return(), at a Reset during them): no catch hears that
    }
    const strike = steppers.length || Math.abs(turned - way * angle) < 1e-12 ? null : pawlStrike(s.kin, body, struck, Math.sign(turned));
    if (steppers.length) endSteps(s.kin, steppers, body, from);
    else if (strike) {
      endStrike(s.kin, strike, body, from);
      s.onClicked?.();
    } else settleKicks(s.kin);
    motorHeldIn = null;
    s.onMoved();
    return turned * way;
  }

  function reverseMotor() {
    endSlip();
    motorDirection = -motorDirection;
    if (motorPush) turnRound(motorPush);
    motorReversed = !motorReversed;
    s.onMotorChanged();
  }

  // Makes the part kept turning wait, or go on. Waiting, it's still the part chosen, with its
  // direction, so it goes on as it was.
  function pauseMotor(paused: boolean) {
    if (motorPart < 0) return;
    motorPaused = paused;
    if (motorHeldIn === s.kin) s.kin.letGoAfterDrag();
    motorHeldIn = null;
    s.onMotorChanged();
  }

  // Turns the driven part on by however far it goes in `seconds`, as a turn drag would but in
  // steps of up to MOTOR_MAX_STEP. Waits while the user drags something else. Stops for good if
  // it can't turn (it's run into something, or a frozen part jams it). Its holds are worked out
  // once and kept while it runs (working them out takes longer than the step itself on a big
  // model), and again if a step fails with them, before giving up.
  // A step that throws stops it, with its reason.
  function runMotor(seconds: number) {
    if (motorPart < 0 || drag || motorPaused) return;
    watched('motor', { part: motorPart, joint: s.kin.parentLink(bodyAt(motorPart))?.joint }, () => runMotorOn(seconds),
      () => endMotor(`Stopped: ${WENT_WRONG.toLowerCase()}`),
      () => (motorPart = -1), // also where the stopping throws: kept, it would throw again each frame
      () => s.onMoved());
  }
  function runMotorOn(seconds: number) {
    const begun = performance.now();
    if (begun < motorRestUntil) {
      motorOwed += seconds;
      return;
    }
    // A shift left from the frame before (see MOTOR_FRAME_DEADLINE): this frame does only that.
    if (motorShiftWaits) {
      // Its reading is still being made beside the page: the motor waits, and the page stays live. Read in this frame,
      // it held the whole page for as long (1.4 s on the 42055's lever).
      if (s.shiftReads?.()) return;
      motorOwed += seconds;
      motorShiftWaits = false;
      if (s.shiftDue?.()) s.onDragEnded();
      s.onMoved();
      restIfSlow(begun);
      return;
    }
    const all = Math.max(seconds, Math.min(seconds + motorOwed, MOTOR_MOST_SECONDS));
    motorOwed = 0;
    // A part kept turning that has an end to meet (see MOTOR_PIECE) takes the frame in pieces of at
    // most MOTOR_PIECE, each tested and ended as a frame of its own: the frame ends at the first piece
    // that did not turn all it asked (an end met, a turn back, a stop), at a shift, or once
    // MOTOR_FRAME_BUDGET is spent (it then runs slower than asked, as a frame that doesn't fit does).
    // A part pushed or worked by air has its own steps.
    // A winch's hook nearly up: in pieces too, and shorter as it comes near, so that none takes it past (in pieces of 6
    // degrees one run of 48 still did). It comes up faster near its end than the frame before says: hence HOOK_MARGIN.
    // In pieces all the way, a heavy model's winch turns at down to half its speed (the 42108's).
    let hookLeft = hookRoom();
    if (motorPush || motorAir || (motorWhole && hookLeft > HOOK_MARGIN * motorSpeed * all)) runMotorFrame(all, begun);
    else {
      const most = motorPiece(all, motorSpeed, false);
      motorInPieces = true;
      try {
        for (let left = all, piece = most; left > 1e-9; left -= piece, hookLeft -= piece * motorSpeed) {
          piece = Math.min(most, Math.max(hookLeft / 2, HOOK_PIECE) / motorSpeed);
          if (!runMotorFrame(Math.min(left, piece), begun) || performance.now() - begun > MOTOR_FRAME_BUDGET) break;
        }
      } finally {
        motorInPieces = false;
      }
      s.onMoved();
    }
    restIfSlow(begun);
  }

  // How much further (radians) the part kept turning can turn before it has wound a hook up to what it hangs from, going
  // by how the hook came up over the frame before; Infinity where it winds none up, 0 where that is not known yet. There
  // the turn has its end, though the check turned the winch less far and its row says it has none. The 8258's winch was
  // carried over its dead point at 9.80 radians to 10.0 by one step of a long frame, in one Play of four, and took over
  // a second to come back from there, or rocked there for good.
  function hookRoom(): number {
    const drops = s.kin.hookDrops();
    const link = drops.length ? s.kin.parentLink(bodyAt(motorPart)) : null;
    if (!link) return Infinity;
    const before = motorHooks;
    const at = s.kin.jointAngles[link.joint];
    motorHooks = { kin: s.kin, drops, at };
    if (before?.kin !== s.kin || at === before.at) return 0;
    return Math.min(...drops.map((d, i) => (before.drops[i] - d > 1e-9 ? (Math.max(d, 0) * Math.abs(at - before.at)) / (before.drops[i] - d) : Infinity)));
  }

  // After a slow frame, the motor rests (see MOTOR_FRAME_DEADLINE).
  function restIfSlow(begun: number) {
    const now = performance.now();
    if (now - begun > MOTOR_SLOW_FRAME) motorRestUntil = now + MOTOR_REST;
  }

  // Whether the part kept turning turned all the frame asked, with no shift and no end met: the
  // frame's next piece may follow (see runMotor).
  function runMotorFrame(seconds: number, begun: number): boolean {
    // The ramp (see rampSpeed): up to speed as it starts, down to a stop when Ctrl-clicked to stop.
    if (s.feel) {
      motorPace = rampSpeed(motorPace, motorStopping ? 0 : 1, seconds, 1);
      if (motorStopping && motorPace === 0) {
        setMotor(-1);
        return false;
      }
      seconds *= motorPace;
    }
    if (motorClick) {
      const { kin, click } = motorClick;
      motorClick = null;
      if (kin === s.kin) click();
      s.onMoved();
      return false;
    }
    if (motorPush) {
      runPush(motorPush, seconds);
      return false;
    }
    if (motorSpring) {
      runSpring(motorSpring, seconds);
      return false;
    }
    if (motorAir) {
      runAir(motorAir, seconds);
      return false;
    }
    // At an end where a clutch is to slip, until the reading that needs has come (see HandSlip).
    if (handSlip.waiting && s.readingAhead?.()) return false;
    const body = bodyAt(motorPart);
    const link = s.kin.parentLink(body);
    if (!link) {
      endMotor('Stopped: this part has no joint to turn now');
      return false;
    }
    const sign = s.mech.joints[link.joint].bodyB === body ? 1 : -1;
    if (motorTimedIn !== s.kin) [motorStepTime, motorTimedIn] = [null, s.kin];
    const steps = motorSteps(sign * motorDirection * motorSpeed * seconds, motorStepTime, motorBigStep);
    const asked = motorRound ? room(motorRound.round, steps.angle) : steps.angle;
    // An end found before, within this frame: it turns that far and no further, without looking for it again.
    // Only once it has moved this way: one that starts at an end looks for a way on.
    const known = motorMoved ? motorEnds.before(s.kin, link.joint, asked) : null;
    // On its way back from an end, before it has moved: it looks for how it can go as a frame that comes to an end does.
    const turnsBack = !motorMoved && motorTurnedBack;
    if (motorSearch && (motorSearch.kin !== s.kin || motorSearch.way !== Math.sign(asked) || !(motorMoved || turnsBack))) motorSearch = null;
    const search = motorSearch;
    // Looking for an end, a few steps of the size it has come to.
    // Or, from where that began, all of it again (see below).
    const again = search?.end ? search : null;
    if (again) {
      s.kin.restore(again.from);
      if (motorRound) motorRound.round.at -= again.gone;
      else motorAt -= again.gone;
    }
    const some = again ? again.asked : search ? Math.sign(asked) * Math.min(Math.abs(asked), SEARCH_STEPS * search.size) : asked;
    const angle = !again && known !== null && Math.abs(known) <= Math.abs(some) ? known : some;
    const largest = search && !again ? search.size * (1 + 1e-9) : steps.maxStep;
    let turned = 0;
    let blocked = false;
    let met: [number, number] | null = null; // the parts that met, shown once the frame is done
    // Whether it met the ground (a part against itself: see Collisions.belowGround), where the model may roll:
    // no end to remember.
    let grounded = false;
    const allowed = () => {
      const pair = s.blockedBy();
      if (pair) noteLobe(pair);
      if (pair && pair[0] === pair[1]) grounded = true;
      // Ran into something: fresh holds won't help. Kept once set, for the rest of the frame: a
      // turn that closes on what it met by halves (see Kinematics.turnJoint) ends on a step that
      // was allowed, and read from the last call alone, the motor took the end it reached for being
      // stuck both ways, and stopped where it should have turned back (the 8854's steering, worm
      // and stabiliser feet, and a fifth of the panel's rows, once contact halving came in).
      if (pair) [blocked, met] = [true, pair];
      return !pair;
    };
    // The frame's time in turns, the creep's with it and its holds' left out (worked out once, see
    // runMotor), against how far it went (see costWith: the 42000's creep up to an end took 200 to
    // 500 ms for 2 to 6 degrees).
    let turning = 0;
    s.kin.gaveUp = false;
    const start = s.kin.snapshot();
    const brushed = s.kin.grazesPast;
    // (Read again wherever the frame chooses its holds afresh, below.)
    let heldAtStart = new Set(s.kin.drag.held);
    // The frame's tries (see MOTOR_TRIES), all its turns together, once the part has moved this way, or on its way
    // back from an end: the 8258's winch, which some frames carry past its dead point, took up to 98 closings, 4 s, to
    // turn back from there. One just started may be at an end and look for a way on, with as many as it takes.
    let tries = motorMoved || turnsBack ? MOTOR_TRIES : null;
    const spent = () => tries !== null && tries < 0;
    const timedTurn = (by: number, maxStep?: number) => {
      const t0 = performance.now();
      s.kin.triesLeft = tries;
      s.kin.inFull = again !== null;
      try {
        return s.kin.turnJoint(link.joint, by, allowed, maxStep);
      } finally {
        tries = s.kin.triesLeft;
        s.kin.triesLeft = null;
        s.kin.inFull = false;
        turning += performance.now() - t0;
      }
    };
    const freshHolds = () => {
      holdStepper();
      if (motorTogether.length) s.kin.turnTogether(body, motorTogether);
      s.kin.holdWhatTheDragDoesntNeed(body, () => s.kin.jointMotion(link.joint) !== null, link.joint);
      handSlip.hold(s.kin, s.mech, body);
      if (motorSlips && s.readAhead) handSlip.ahead(s.kin, s.mech, s.partNames.map(clutchName), body, s.readAhead);
      motorHeldIn = s.kin;
      heldAtStart = new Set(s.kin.drag.held);
    };
    for (let attempt = 0; attempt < 2 && !blocked && Math.abs(turned - angle) > 1e-9; attempt++) {
      if (motorHeldIn !== s.kin || attempt > 0) freshHolds();
      // (Not once its tries are spent: the next frame goes on.)
      if (spent()) break;
      // With fresh holds, a few steps of the size last refused.
      if (attempt > 0 && tries !== null && s.kin.refusedAt > 0) {
        const size = Math.max(LEAST_TURN_STEP, Math.min(largest, s.kin.refusedAt));
        const rest = angle - turned;
        const some = Math.sign(rest) * Math.min(Math.abs(rest), SEARCH_STEPS * size);
        const went = timedTurn(some, size);
        turned += went;
        if (Math.abs(went - some) <= 1e-9 && Math.abs(some) < Math.abs(rest) - 1e-9) [tries, s.kin.triesEndedAt] = [-1, 8 * size];
        break;
      }
      s.kin.refusedAt = 0;
      turned += timedTurn(angle - turned, largest);
    }
    // A big step that ran into something: creep up to it in a drag's small steps, so the
    // motor gets as far as a drag would.
    // One that was moving may have closed on it by halves already (not at a slide's end): a few of the least steps, then.
    // So too where it looks for an end and met something in its smaller steps: refused in one of the usual size, the
    // search would begin again at the size it had, until a frame happened to be short (a door of the 8466 stood at its
    // end for nine frames, 6.6 s).
    if (blocked && !spent()) {
      const rest = angle - turned;
      if (tries === null || (s.kin.refusedAt === 0 && !search)) turned += timedTurn(rest);
      else if (Math.abs(rest) > 1e-9) turned += timedTurn(Math.sign(rest) * Math.min(Math.abs(rest), SEARCH_STEPS * LEAST_TURN_STEP), LEAST_TURN_STEP);
    }
    // Nothing turned, and no end or dead point to say why: the motor would stop here. Never by the limit alone: it
    // asks once more, with fresh holds and as many tries as it takes (the 8081's steering, on its way back from its
    // lock, stopped, saying that its tyres would scrub).
    if (tries !== null && !blocked && !s.kin.endReached && Math.abs(turned) <= 1e-9 && !(spent() && s.kin.triesEndedAt > LEAST_TURN_STEP * (1 + 1e-6)) && !s.kin.atDeadPoint(link.joint) && s.kin.scrubNeeded !== null) {
      tries = null;
      freshHolds();
      turned += timedTurn(angle, largest);
    }
    // Two of a train's magnets come together couple by themselves (see Couplings.meets), and the motor
    // goes on the way it went, with the cars it met: their buffers touching is no end of its travel.
    const said = s.coupleWhatMet?.();
    if (said) {
      motorMoved = true;
      motorGoodStart = null;
      motorSearch = null;
      s.say?.(said);
      if (!motorInPieces) s.onMoved();
      return false;
    }
    if (met) s.appearance.flashBlocked(met);
    // Refused as often as a frame may be, and not yet in the least steps there are: it looks on in the next one. Not where
    // it has just looked in those and has not moved: it would look there for good.
    const least = LEAST_TURN_STEP * (1 + 1e-6);
    const lookedAll = search !== null && !again && search.size <= least && Math.abs(turned) <= 1e-9;
    const unfinished = spent() && s.kin.triesEndedAt > least && !lookedAll;
    // It fell short with nothing met, and has looked for the end down to the least steps: not yet an end by that, where
    // its loops are closed. Its hurried steps (see Kinematics.inFull) stop at places that a turn's usual ones go past: a crank
    // and its rod in line (the 858's camshaft turned back a twelfth of a turn on, both ways, and rocked there for good;
    // the 8270's knob and the 42113's gearbox stopped so too, on their way back from an end). So the next frame turns on
    // once more from where the search began, in full. Not where the search met something on its way (the 851's hitch,
    // whose dead point lies beside a contact: asked again, it went past both and could not come back). Nor where its
    // loops stand open: it came there on play, and would go on past its end on more of it (the 8081's steering, 0.25
    // LDU open there and 0.57 a step on, where it could not turn back).
    // Nor where no hurried step of this frame gave up closing the loops: every turn seen to go on in full had one that
    // did, and the others gave the same answer at the cost of another long frame (the 42115's scissor doors, at both
    // their ends).
    // Nor at an end of travel by the solver's own word (see Kinematics.endReached).
    if (!again && s.kin.gaveUp && !s.kin.endReached && tries !== null && !blocked && !search?.met && Math.abs(turned - angle) > 1e-9 && !unfinished && s.kin.loopOpening().most <= MOTOR_CLOSED) {
      motorSearch = { kin: s.kin, way: Math.sign(asked), size: LEAST_TURN_STEP, from: search?.from ?? start, asked: search?.asked ?? asked, gone: (search?.gone ?? 0) + turned, met: false, end: s.kin.snapshot() };
      if (motorRound) motorRound.round.at += turned;
      else motorAt += turned;
      if (Math.abs(turned) > 1e-9) [motorMoved, motorTriedBack, motorTurnedBack] = [true, false, false];
      motorHeldIn = null;
      if (!motorInPieces) s.onMoved();
      return false;
    }
    // No further so either: it is an end, where the search came to it.
    const ended = again && !blocked && Math.abs(turned - angle) > 1e-9;
    if (ended) {
      s.kin.restore(again.end!);
      turned = again.gone;
    }
    const looksOn = !ended && unfinished;
    // (An end of travel is one too, by the solver's word: it names neither a contact nor a dead point there, and would
    // else be taken for the tyres' scrub, or for a place the part is stuck at.)
    const atDeadPoint = () => ended || s.kin.endReached || s.kin.atDeadPoint(link.joint);
    // A contact it only brushed (see Kinematics.brushesPast), and turned all it was asked: it ran into nothing.
    if (blocked && s.kin.grazesPast > brushed && Math.abs(turned - angle) <= 1e-9) blocked = false;
    // A frame that ran into something and, on its way, held more of the model to go on another way
    // (a step's strayed joints, held for the rest of the drag: see Kinematics.turnJoint) is undone,
    // and those holds let go: it is at the end of its travel, and turns back from where the frame
    // began. A motor's drag lasts the whole Play, and with them held the 952's hitch went on at its
    // end by swinging p251, a part that stays, and swung it with the hitch from then on (one run in
    // three to ten once frames ended at other angles, decision 739's gate). Only where it has moved
    // since it started or last turned back, so that turning back is a way to go: a bonnet or a door
    // that starts against its stop needs those holds to open at all (the 42109's bonnet and four
    // of the 42110's rows did not move).
    const heldMore = [...s.kin.drag.held].filter((b) => !heldAtStart.has(b));
    if (blocked && heldMore.length && motorMoved) {
      s.kin.restore(start);
      for (const b of heldMore) s.kin.drag.held.delete(b);
      turned = 0;
    }
    motorStepTime = costWith(motorStepTime, turned, turning);
    // At an end it found before, if everything stands as it did then.
    const atKnown = known !== null && Math.abs(turned - angle) <= 1e-9 && motorEnds.arrived(s.kin, link.joint, Math.sign(asked));
    // It met something, or came to an end: from here on its frames are taken in pieces.
    if (blocked || atKnown || Math.abs(turned - angle) > 1e-9) motorWhole = false;
    if (Math.abs(turned) > 1e-9) [motorMoved, motorTriedBack, motorTurnedBack] = [true, false, false];
    // A linkage's dead point can leave the motor on a pose where the solver finds no motion either
    // way: a frame that closes on it by halves (see Kinematics.turnJoint) can stop on the dead point
    // itself, and a frame that turns all it was asked can end a hair past it. The 851's three-point
    // hitch did both: its motor turned back there and then stopped, stuck both ways (in 4 runs of 6
    // once frames ended at other angles, decision 739's gate; and, with frames of uneven length, in
    // 2 Plays of 3 within 2,500 frames, each after a frame that ended at -2.8 degrees having turned
    // all of its 6.5 or 7.1, 2026-12-17). Turning back from a dead point and getting nowhere, it goes
    // back to where the last frame that turned all it was asked began, which is the way it now
    // turns, and goes on from there. Once: if it cannot turn from there either, it is stuck. Also
    // where the turn back met something: from a pose a hair past the dead point the hitch's way back
    // ran into a part (p102 into p106, once in 90 s of Play). And so at an end that is no dead point,
    // where the creep up to what a frame met ends between two places that meet: the 42054's cab
    // motor (function 3) crept to -651.1 degrees, where p302 and p1354 meet both 0.2 degrees on and 0.5 degrees
    // back, and stopped there (3 Plays of 11 within 4,000 frames, before this rule and without the
    // rest of this change). Not where the tyres' scrub is what stops it: that is raised, below.
    const goodStart = motorGoodStart?.kin === s.kin ? motorGoodStart : null;
    // (Nor a frame that looks for an end: it begins right beside it.)
    if (!search && Math.abs(turned) > 1e-9 && Math.abs(turned - angle) <= 1e-9) motorGoodStart = { state: start, kin: s.kin, at: motorRound?.round.at ?? motorAt };
    if (goodStart && !atKnown && !looksOn && Math.abs(turned) <= 1e-9 && !motorMoved && (blocked || atDeadPoint())) {
      s.kin.restore(goodStart.state);
      if (motorRound) motorRound.round.at = goodStart.at;
      else motorAt = goodStart.at;
      motorGoodStart = null;
      motorHeldIn = null;
      if (!motorInPieces) s.onMoved();
      return false;
    }
    if (looksOn) motorSearch = { kin: s.kin, way: Math.sign(asked), size: Math.max(s.kin.triesEndedAt / 4, LEAST_TURN_STEP), from: search && !again ? search.from : start, asked: search && !again ? search.asked : asked, gone: (search && !again ? search.gone : 0) + turned, met: blocked || (search?.met ?? false) };
    // All it was asked while it looked: nothing there, and it goes on in bigger steps.
    else if (search) motorSearch = !again && Math.abs(turned - angle) <= 1e-9 && !atKnown && 2 * search.size < MOTOR_PIECE ? { ...search, size: 2 * search.size, gone: search.gone + turned } : null;
    const short = atKnown || ended || Math.abs(turned - angle) > 1e-9;
    const way = Math.sign(asked);
    // An end found now, on the way there: remembered, but only where something says that it is one (it met something, or
    // came to a dead point).
    const remember = () => {
      if (atKnown || !motorMoved || grounded || !(blocked || atDeadPoint())) return;
      motorEnds.note(s.kin, link.joint, way);
      motorEnds.known(s.kin, link.joint, way)!.met = blocked ? met : null;
    };
    let done: (() => void) | null = null;
    if (motorRound && blocked) motorRound.ranInto = true;
    if (!motorRound) motorAt += turned;
    if (motorRound && legOver(motorRound.round, turned, short && !looksOn && (atKnown || blocked || atDeadPoint() || s.kin.scrubNeeded === null))) {
      if (short) remember();
      done = roundTurns(motorRound, short, atKnown ? (motorEnds.known(s.kin, link.joint, way)?.met ?? null) : blocked && short ? met : null);
    } else if (short && !looksOn) {
      // At the end of its travel (it ran into something, a slide or rack ran out, or a linkage
      // came to a dead point), it turns back, as long as it got somewhere since it last did:
      // else it's stuck both ways, and stops. If it can't turn at all, it stops. An end the
      // solver gives no reason for, with no scrub to raise, is an end too: in small turns a frame
      // the 42000's rear pushrods came to one (no turn, nothing met, no dead point) and the motor
      // stopped there, where frames that each asked past the whole travel had always ended on
      // what they met (decision 738).
      // By hand, a slip clutch on the path slips at the end, and the part turns on (see motorSlips). Not
      // where only the tyres' scrub holds it: that is raised, below.
      const atEnd = atKnown || blocked || atDeadPoint() || s.kin.scrubNeeded === null;
      if (atEnd && motorSlips && s.freeClutches && handSlip.meets(s.kin, s.mech, s.partNames.map(clutchName), body, s.freeClutches, s.readingAhead?.())) {
        motorHeldIn = null;
        motorWhole = false;
        if (!motorInPieces) s.onMoved();
        return false;
      }
      // One that starts at an end, turning on into it, has tried one way only: it turns back too, once, as
      // a pushed part does (see runPush). The 42043's motor, left at its end by row 3, stopped at once when
      // row 1 played, saying "both ways", where the other way was free (gate 758).
      if (atEnd && (motorMoved || !motorTriedBack)) {
        endSlip();
        remember();
        if (letGoPaddle(motorAt, true)) motorAt = 0;
        // What it held on its way into that end is no hold for the way back: chosen afresh.
        if (!motorMoved) motorHeldIn = null;
        motorDirection = -motorDirection;
        motorTurnedBack = motorMoved;
        motorMoved = false;
        motorTriedBack = true;
        s.onMotorChanged();
      } else {
        // Stuck both ways, or it can't turn at all. If that's because its tyres would have to
        // scrub too much, the allowance is raised if it can be (see raiseScrub), and it goes on;
        // else it stops, and says so.
        const at = onScreen(motorPart);
        if (blocked || !raiseScrub(at.x, at.y)) {
          const why = `Stopped: ${blocked ? 'it ran into something, both ways' : whyStuck()}`;
          endMotor(why);
          showMessage(why, at.x, at.y);
        }
      }
    }
    // A catch the motor has turned past its shift angle shifts its ring now, as a drag's end
    // would, and the motor goes on (decision 152): its holds are worked out afresh on the next
    // step, the mechanism having been worked out afresh with the ring slid.
    // Past the frame deadline, the shift waits for the next frame (see MOTOR_FRAME_DEADLINE).
    let shifted = false;
    if (Math.abs(turned) > 1e-9 && s.shiftDue?.()) {
      shifted = true;
      if (performance.now() - begun > MOTOR_FRAME_DEADLINE || s.shiftReads?.()) motorShiftWaits = true;
      else s.onDragEnded();
    }
    if (!motorInPieces || done) s.onMoved();
    if (done) {
      done();
      return false;
    }
    return !shifted && motorPart >= 0 && !motorClick && Math.abs(turned - angle) <= 1e-9;
  }

  // A card row's control that carries a stepper's pawl pushes the wheel round with it, as a drag does.
  function holdStepper() {
    if (!motorOnCard || !s.mech.steppers?.length) return;
    const worked = stepsWorked(s.kin, bodyAt(motorPart));
    motorCarriesPawl = worked.length > 0;
    holdPawls(s.kin, worked);
  }

  // Remembers that the part kept moving met a lobe of a pin wheel (see letGoPaddle).
  function noteLobe(pair: [number, number]) {
    if (s.mech.pinWheels?.some((w) => pair.some((part) => w.lobeBodies.includes(s.mech.bodyOf[part])))) motorMetLobe = true;
  }

  // Where a card row's paddle has been pulled as far as it goes, `at` radians from where it began, it is let go,
  // as at the end of a drag (see src/steps.ts): its wheel clicks a step on and the paddle springs home, from
  // where the row goes on. Turned back at its stop instead, the paddles of the 42056, the 42083 and the 42115
  // shifted no gear when played. It rests at its stop first, so that the pull is seen. What stops it is asked
  // afresh, a little further on: the pull may have ended a hair before it. False where it is no paddle.
  // `stopped`: it could go no further. A paddle carries a pawl, or its stop is a lobe of its wheel (see pawlStrike), so
  // one stopped that carries none and has met no lobe since it was set going is none, and is not asked: that costs a
  // step and the choice of the holds once more (at each end of the 42115's steering, 13 motions asked for where 9 do).
  // One that has gone just as far as its round's leg goes has met nothing yet, a paddle neither: it is asked only where
  // the record of its check says that it is one (the 42083's front suspension was, for a quarter of its time).
  function letGoPaddle(at: number, stopped: boolean): boolean {
    const { steppers, pinWheels } = s.mech;
    if (!motorOnCard || (!steppers?.length && !pinWheels?.length) || Math.abs(at) <= 1e-6) return false;
    if (!motorMetLobe && (!steppers?.length || motorCarriesPawl === false) && (stopped || !motorRound?.paddle)) return false;
    const body = bodyAt(motorPart);
    const joint = s.kin.parentLink(body)?.joint;
    if (joint === undefined) return false;
    const home = s.kin.jointAngles[joint] - at;
    const way = Math.sign(at);
    s.kin.letGoAfterDrag();
    motorHeldIn = null;
    const worked = stepsWorked(s.kin, body);
    let strike: ReturnType<typeof pawlStrike> = null;
    if (!worked.length) {
      let pair: [number, number] | null = null;
      const here = s.kin.snapshot();
      s.kin.holdWhatTheDragDoesntNeed(body, () => s.kin.jointMotion(joint) !== null, joint);
      s.kin.turnJoint(joint, way * PADDLE_REACH, () => !(pair = s.blockedBy()));
      s.kin.letGoAfterDrag();
      s.kin.restore(here);
      strike = pawlStrike(s.kin, body, pair, way);
      if (!strike) return false;
    }
    const click = () => {
      if (strike) {
        endStrike(s.kin, strike, body, home);
        s.onClicked?.();
      } else endSteps(s.kin, worked, body, home);
      motorRestUntil = performance.now() + PADDLE_REST;
      // The catches the wheel turned shift their rings before the row goes on.
      if (s.shiftDue?.()) motorShiftWaits = true;
    };
    motorClick = { kin: s.kin, click };
    motorRestUntil = performance.now() + PADDLE_REST;
    // The pose before the pull ended is no pose to go back to: the wheel stood a step behind.
    motorGoodStart = null;
    return true;
  }

  // A leg of a control's round is over (see Round): it turns back for the next one, or, back where it
  // began, what is to be called then. One that could not move at all stops, and says why.
  // `stopped`: it could go no further, and had not just gone as far as its leg goes. `met`: the parts that met.
  // One that ran into something both ways is done too, moved or not: its row says so, and goes on.
  function roundTurns({ round, done, stops, ranInto }: MotorRound, stopped: boolean, met: [number, number] | null): (() => void) | null {
    if (round.leg < 3) {
      stops[round.leg - 1] = { at: round.at, met };
      if (letGoPaddle(round.at, stopped)) round.at = 0;
      reverseMotor();
      motorReversed = false;
      motorMoved = false;
      motorTurnedBack = true;
      return null;
    }
    if ((round.way !== 0 && round.furthest > 1e-6) || (stops[0]?.met && stops[1]?.met)) return () => done(stops);
    endMotor(`Stopped: ${ranInto ? 'it ran into something, both ways' : whyStuck()}`);
    return null;
  }

  // Moves the part kept moving on by however far it goes in `seconds`, in steps of up to
  // MAX_STEP as a push drag would, each the mix of the ways it can go nearest the way it was
  // going, so it follows a curve (a steered car rolling round). Where it can go no further that
  // way (it runs into something, or a slide runs out), it turns back, as long as it got
  // somewhere since it last did; else it stops.
  function runPush(push: NonNullable<typeof motorPush>, seconds: number) {
    const body = bodyAt(motorPart);
    // Where its joint is, for a control that goes there and back (see Round). One that hangs on no joint
    // is measured along its slide, as the check measures it (the 855's outriggers, 20 LDU each way).
    // One whose own joint can't turn under the push's holds is measured on the joint that carries it, and
    // follows that round, as the check does (see aimJoint): the 42069's track units (p1799, p1834) turn on
    // a joint above them, and measured on their own, which never turned, were said to be jammed.
    if (motorRound && motorHeldIn !== s.kin) {
      holdStepper();
      holdForPush(s.kin, body, push.grabStart, !push.alongSlide);
      motorHeldIn = s.kin;
      const own = s.kin.parentLink(body);
      push.aim = own && s.kin.jointMotion(own.joint, false) === null ? aimJoint(s.kin, body, push.grabStart.clone().applyMatrix4(s.kin.poses[body])) : -1;
    }
    const aim = motorRound && push.aim !== undefined && push.aim >= 0 ? push.aim : undefined;
    const joint = aim ?? s.kin.parentLink(body)?.joint ?? s.mech.joints.findIndex((j) => j.kind === 'slide' && (j.bodyA === body || j.bodyB === body));
    const slides = s.mech.joints[joint]?.kind === 'slide';
    const jointAt = () => (joint < 0 ? 0 : slides ? s.kin.slideOffset(joint) * (s.mech.joints[joint].bodyB === body ? 1 : -1) : s.kin.jointAngles[joint]);
    const facing = () => new Quaternion().setFromRotationMatrix(s.kin.poses[0].clone().invert().multiply(s.kin.poses[body]));
    const from = jointAt();
    const distance = (motorOnCard && joint >= 0 && !slides ? pushSpeed(push.speed, motorSpeed, push.turnEach) : push.speed) * seconds;
    let moved = 0;
    // A round's push ends where its leg does, however long the frame was: after a slow frame the next asks
    // for up to MOTOR_MOST_SECONDS, and the 42069's track unit (p1799) went 8 LDU past home (gate 760).
    let legDone = false;
    let stuck = false;
    let ranInto = false;
    let met: [number, number] | null = null; // the parts it ran into something with
    // As a drag's frame (FRAME_BUDGET): its steps stop once MOTOR_FRAME_BUDGET is spent, at least
    // one taken, and the part runs slower than asked (the 42037's engine, 24 ms a push step, took
    // three or four a frame, at 4 frames a second; decision 738).
    const started = performance.now();
    for (let attempt = 0; attempt < 2 && !legDone && moved < distance - 1e-9 && (moved === 0 || performance.now() - started < MOTOR_FRAME_BUDGET); attempt++) {
      if (motorHeldIn !== s.kin || attempt > 0) {
        // Held afresh where it stands now, the holds it had let go first (see holdForPush).
        holdForPush(s.kin, body, push.grabStart, !push.alongSlide);
        motorHeldIn = s.kin;
      }
      stuck = false;
      while (moved < distance - 1e-9 && (moved === 0 || performance.now() - started < MOTOR_FRAME_BUDGET)) {
        // A part on a joint of its own (a door, a lid) is kept moving the way its joint now
        // carries the point, round its hinge, rather than along the line it first went, which
        // the push would keep it to by moving other parts (see goOnJoint and pushOn).
        // As far as its leg goes, by how far its joint went for each LDU of the step before.
        const [jointWas, facedWas] = [jointAt(), facing()];
        const toGo = motorRound && push.jointEach ? toEnd(motorRound.round, jointWas - from) / push.jointEach : Infinity;
        const step = Math.min(MAX_STEP, distance - moved, Math.max(toGo, ROUND_END_STEP));
        const { how, went } = pushOn(s.kin, body, push.grabStart, push, step, () => {
          const pair = s.blockedBy();
          if (pair) s.appearance.flashBlocked(pair);
          if (pair) noteLobe((met = pair));
          return !pair;
        }, aim);
        moved += went;
        if (how !== 'moved') {
          stuck = true;
          if (how === 'blocked') {
            ranInto = true;
            attempt = 2; // ran into something: fresh holds won't help
          }
          break;
        }
        motorMoved = true;
        push.triedBack = false;
        push.jointEach = Math.abs(jointAt() - jointWas) / went;
        push.turnEach = Math.max(push.jointEach, facing().angleTo(facedWas) / went);
        legDone = !!motorRound && toEnd(motorRound.round, jointAt() - from) <= 1e-9;
        // Two of a train's magnets it has brought together couple (see Couplings.meets): on with both.
        const said = s.coupleWhatMet?.();
        if (said) {
          s.say?.(said);
          holdForPush(s.kin, body, push.grabStart, true);
          motorHeldIn = s.kin;
        }
        if (legDone) break;
      }
    }
    // With no round to say so: one that has moved, or met something, is not grabbed elsewhere (see grabAgain).
    if (!motorRound && (moved > 0 || ranInto)) push.row = false;
    let done: (() => void) | null = null;
    if (motorRound && ranInto) motorRound.ranInto = true;
    if (motorRound && legOver(motorRound.round, jointAt() - from, stuck && (ranInto || s.kin.scrubNeeded === null))) {
      const { round } = motorRound;
      if (round.leg === 3 && round.furthest <= 1e-6 && !motorRound.ranInto && grabAgain(push)) motorRound.round = newRound(round.reach, round.home);
      else done = roundTurns(motorRound, stuck, stuck && ranInto ? met : null);
    } else if (stuck) {
      if (motorMoved) {
        reverseMotor();
        motorReversed = false;
        motorMoved = false;
      } else {
        // As in runMotor: stopped by scrub, it goes on with more if it can. Else it stops, and
        // says why, whatever stopped it.
        const at = onScreen(motorPart);
        if (ranInto || !raiseScrub(at.x, at.y)) {
          // Not before it has tried the other way too: a part that starts at an end, pushed on into it,
          // stopped there where its first step was a whole one, refused (a first frame of 25 ms or more),
          // and played where it was shorter and still allowed (the 8810's swinging arm, its row steady
          // or not by the frame's length alone; gate 757).
          if (!push.triedBack) {
            reverseMotor();
            motorReversed = false;
            push.triedBack = true;
            s.onMoved();
            return;
          }
          if (grabAgain(push)) {
            push.triedBack = false;
            return;
          }
          const why = `Stopped: ${ranInto ? 'it ran into something, both ways' : whyStuck()}`;
          endMotor(why);
          showMessage(why, at.x, at.y);
        }
      }
    }
    s.onMoved();
    done?.();
  }

  // ---------------------------------------------------------------------------
  // Press, move, release

  // In how many independent directions the grabbed point can move.
  function grabDirections(d: Drag): number {
    return pointDirections(d.body, grabPoint(d));
  }

  // In how many independent directions a point on a body can move.
  function pointDirections(body: number, g: Vector3): number {
    return directionsOf(s.kin, body, g);
  }

  function endDrag() {
    motorHeldIn = null; // the drag replaced the motor's holds with its own
    if (shifting) {
      if (canvas.hasPointerCapture(shifting.pointerId)) canvas.releasePointerCapture(shifting.pointerId);
      shifting = null;
      arrow.visible = false;
      s.controls.enabled = pressing === null;
    }
    if (!drag) return;
    const d = drag;
    // Out of the hand, and the camera the pointer's again, whatever the solver threw.
    const out = () => {
      drag = null;
      arrow.visible = false;
      s.controls.enabled = pressing === null;
      if (canvas.hasPointerCapture(d.pointerId)) canvas.releasePointerCapture(d.pointerId);
      if (d.arc) {
        s.ldrawSpace.remove(d.arc);
        d.arc.traverse((o) => (o as Mesh).geometry?.dispose());
      }
    };
    try {
      letGoOf(d);
    } catch (err) {
      noteThrown(err, { doing: 'let go', part: d.part, joint: d.joint >= 0 ? d.joint : null });
      throwOn(err, out, () => showMessage('Something went wrong as this was let go', d.lastX, d.lastY));
    }
    out();
    const turned = d.joint >= 0 ? s.kin.jointAngles[d.joint] - d.startAngle : 0;
    if (Math.abs(turned) > 1e-9) s.onTurned(d.part, turned);
    s.onDragEnded();
    settleOn();
  }

  // What the solver does as a drag ends: its holds let go, and what it worked put in its place.
  function letGoOf(drag: Drag) {
    s.kin.letGoAfterDrag();
    drag.putSlidesBack();
    // The wheels a stepper's pawl pushed go to their nearest step, the control back; or a pin wheel
    // a pawl struck a step on, the control back; the kicks settled either way (see src/steps.ts).
    const link = s.kin.parentLink(drag.body);
    const strike = drag.steps.steppers.length || !link ? null : pawlStrike(s.kin, drag.body, drag.struck, Math.sign(s.kin.jointAngles[link.joint] - drag.steps.from));
    if (drag.steps.steppers.length) endSteps(s.kin, drag.steps.steppers, drag.body, drag.steps.from);
    else if (strike) {
      endStrike(s.kin, strike, drag.body, drag.steps.from);
      s.onClicked?.();
    } else settleKicks(s.kin);
    // A valve's lever let go clicks into its nearest place (see Kinematics.snapToPlace).
    if (link && s.mech.joints[link.joint].turnPlaces) s.kin.snapToPlace(link.joint, () => s.blockedBy() === null);
  }

  // Let go, the springs bring the shock absorbers back (decision 755, stage 1): a step of settling
  // each frame (Kinematics.settleStep, as long as the frame took, at most 1/20 s), until every spring
  // is at rest, or three frames in a row move nothing (an end, a part it meets), or a part is
  // grabbed or kept turning. Only with the Springs option (see InteractionSetup.springs).
  function settleOn() {
    if (!s.springs?.() || settling || s.kin.springTargets(1 / 30).length === 0) return;
    settling = { last: performance.now(), idle: 0 };
    settled.runs++;
    settled.most = 0;
    requestAnimationFrame(settleFrame);
  }

  function settleFrame() {
    if (settling) watched('springs', {}, settleOneFrame, () => (settling = null));
  }
  function settleOneFrame() {
    const c = settling;
    if (!c) return;
    if (drag || motorPart >= 0 || !s.springs?.()) {
      settling = null;
      return;
    }
    const now = performance.now();
    const dt = Math.min((now - c.last) / 1000, 1 / 20);
    c.last = now;
    const went = s.kin.settleStep(dt, () => s.blockedBy() === null);
    const took = performance.now() - now;
    settled.steps++;
    settled.most = Math.max(settled.most, took);
    if (went > 0) s.onMoved();
    c.idle = went > 0 ? 0 : c.idle + 1;
    if (c.idle >= 3 || s.kin.springTargets(1 / 30).length === 0) {
      settling = null;
      return;
    }
    requestAnimationFrame(settleFrame);
  }

  // The parts that hang by their weight come down to where they hang (decision 755, stage 2), each frame,
  // whatever moved what carries them (a drag, the motor, the air, a shift): a weight step
  // (Kinematics.weightStep), and more while the frame has spent under WEIGH_FRAME_MS on them, until they
  // are at rest. At rest, with them and what carries them where they were, it costs nothing. Not while
  // the hand or the motor has one of them.
  function weighFrame() {
    const allowed = s.weight?.() ?? null;
    if (!allowed) {
      hungAt = null;
      return;
    }
    const kin = s.kin;
    const group = kin.weightBodies();
    const part = drag ? drag.part : motorPart >= 0 && !motorPaused ? motorPart : -1;
    if (part >= 0 && group.has(s.mech.bodyOf[part])) {
      hungAt = null;
      return;
    }
    const carried = new Set(group);
    for (const b of group) carried.add(kin.parentLink(b)?.parent ?? b);
    if (hungAt?.kin === kin && hungAt.poses.size === carried.size && [...carried].every((b) => hungAt!.poses.get(b)?.every((x, k) => Math.abs(x - kin.poses[b].elements[k]) < 1e-9))) return;
    if (hungAt) hangQuiet = 0;
    hungAt = null;
    const begun = performance.now();
    let went = 0;
    const atRest = () => {
      hungAt = { kin, poses: new Map([...carried].map((b) => [b, [...kin.poses[b].elements]])) };
      hangQuiet = 0;
    };
    // (Where a step throws they count as at rest where they stood, until something else moves them.)
    watched('weight', {}, () => {
      do {
        const drop = kin.weightStep(allowed);
        weighed.steps++;
        went += drop;
        hangQuiet = drop < WEIGHT_REST ? hangQuiet + 1 : 0;
        if (drop === 0 || hangQuiet >= 3) atRest();
      } while (!hungAt && performance.now() - begun < WEIGH_FRAME_MS);
    }, atRest);
    weighed.frames++;
    weighed.most = Math.max(weighed.most, performance.now() - begun);
    if (went > 0) s.onMoved();
  }

  // Frees the friction pins that hold a part still, if freeing them lets it move (see
  // pinsToFree): the drag going on ends, and the mechanism is worked out afresh. If none would,
  // shows `why`.
  // With `otherwise`, which says whether the part can go some other way after all, that is
  // tried first where no pins hold it.
  // `search` false: only the pins pinsToFree names, not the trial search (see pinWorker.ts), for a
  // part that moves on play (decision 139 of 2026-11-17).
  // The drag that waits to hear which pins hold its part (see freeIfHeld), if one does.
  let waitingForPins: Drag | null = null;
  // How many clicks on a train's magnet there have been. A press that turns out to be one wants no pins
  // freed (the 7740's magnet can't be dragged by itself, and a click on it freed four pins of its car as
  // well): what its search answers is kept back while it may still be a click (see magnetPress), and
  // dropped once it was.
  let magnetClicks = 0;
  // `rewind`, if given, puts the model back before the pins are freed (a drag that went on play
  // leaves its loops open, and the mechanism is worked out afresh from the parts where they are).
  // `exact`: only pins that give the part an exact motion (see pinsForDrag).
  // `pointerId`, for a press's own drag (decision 655): if that press is still down when the pins
  // are freed, the drag goes on in it, the part under the pointer taken again where the pointer
  // now is (see takePart); only a press already let go is asked to drag again.
  function freeIfHeld(part: number, x: number, y: number, why: string, otherwise?: () => boolean, search = true, at?: Vector3, rewind?: () => void, exact = false, pointerId?: number) {
    const clicksBefore = magnetClicks;
    const answered = (pins: number[]) => {
      if (clicksBefore !== magnetClicks) return;
      waitingForPins = null;
      if (!pins.length) return otherwise?.() ? undefined : showMessage(why, x, y);
      endDrag();
      rewind?.();
      freedFor.add(part);
      s.freePins(pins);
      if (pointerId !== undefined && pressing === pointerId && takeAgain(pointerId, part, at)) return;
      showMessage(`${pins.length} friction pin${pins.length === 1 ? '' : 's'} that held it can now turn: drag it again`, x, y);
    };
    s.pinsToFree(part, search, at, exact).then((pins) => {
      if (magnetPress && magnetPress.pointerId === pointerId) magnetPress.moved = () => answered(pins);
      else answered(pins);
    });
  }

  // The way a model rolls, level (a unit vector, at right angles to its first ground tyre's axle), where
  // `body` is the body it stands on and it stands on tyres or tracks, not lifted; else null.
  function rollingWay(body: number): Vector3 | null {
    if (!s.kin.contactTreads.length || s.kin.options.lifted || body !== s.kin.standingBody(0)) return null;
    const tread = s.mech.treads[s.kin.contactTreads[0]];
    const axis = tread.axis.clone().transformDirection(s.kin.poses[tread.body]);
    const forward = new Vector3(0, 1, 0).cross(axis);
    return forward.length() > 1e-6 ? forward.normalize() : null;
  }

  // Takes the part under a press that is still down again, where the pointer now is, with the
  // mechanism as it now stands: whether there was a part to take. Where the part first pressed and
  // the point grabbed on it (`part`, `grab`, as built) are given, that part at that point, where it
  // now is: the pointer has gone on while the pins were asked for, and may be off the model by then
  // (the 42038's roll: its push waited for the search, the stroke went on, and when the pins
  // answered, nothing of the model was under the pointer, so the roll ended there).
  function takeAgain(pointerId: number, part?: number, grab?: Vector3) {
    const body = part !== undefined ? bodyAt(part) : -1;
    const pressed = grab && body >= 0 ? { part: part!, point: grab.clone().applyMatrix4(s.kin.poses[body]) } : hitAt(pressAt.x, pressAt.y);
    if (!pressed) return false;
    showingMessage = false;
    hideLabel();
    const onWheel = linkOnWheel(pressed.part, pressed.point);
    takePart(onWheel ? { part: onWheel.part, point: onWheel.grab } : pressed, onWheel, pressAt.x, pressAt.y, pointerId);
    return true;
  }

  // Where no friction pins hold a part pressed with Shift, it may slide on its axle (a lock bar,
  // a pin to pull): asks for that, and says so if it can.
  function slidesOnAxle(part: number, x: number, y: number) {
    if (!s.slideOnAxle?.(part)) return false;
    showMessage('It can slide along its axle: drag it. Shift again lets it turn as before', x, y);
    return true;
  }

  // Takes the pressed part (`hit`, or the wheel a pressed link stands for, `onWheel`) for a drag
  // from where the pointer is, (x, y): the camera off, the pointer captured, and the part turned or
  // pushed as it can be. From a press, or again within it, once the friction pins that held the
  // part are freed (see freeIfHeld).
  function takePart(hit: { part: number; point: Vector3 }, onWheel: ReturnType<typeof linkOnWheel>, x: number, y: number, pointerId: number) {
    pressing = pointerId;
    pressAt.set(x, y);
    s.controls.enabled = false;
    // Keep receiving moves when the pointer leaves the canvas. (Can fail for synthetic events.)
    try {
      canvas.setPointerCapture(pointerId);
    } catch {}

    const stick = s.stickOf(hit.part);
    if (stick) {
      shifting = { pointerId, part: hit.part, startX: x, startY: y, startPosition: stick.position, lever: true };
      setCursor(hit.part);
      hideLabel();
      return;
    }
    const slide = s.slideOf(hit.part);
    if (slide) {
      shifting = { pointerId, part: hit.part, startX: x, startY: y, startPosition: slide.position, lever: false };
      setCursor(hit.part);
      hideLabel();
      showSlideArrow(slide);
      return;
    }

    const body = bodyAt(hit.part);
    const grabStart = hit.point.clone().applyMatrix4(s.kin.poses[body].clone().invert());
    // Turned like a knob, or pushed (see dragJoint).
    const link = s.kin.parentLink(body);
    // But the body a model stands on, on the ground, is pushed where it can roll (see rollsAlong): an
    // undercarriage on its turntable turned like a knob, so the 42006's, 8270's or 8837's tracks could
    // not be pushed along at all (the locomotion gate, 2026-12-14).
    const rollWay = rollingWay(body);
    const pushedToRoll = rollWay !== null && rollsAlong(s.kin, body, hit.point.clone(), rollWay);
    const joint = pushedToRoll ? -1 : dragJoint(s.kin, body);
    // A part asked to slide on its axle (Shift, see slidesOnAxle) is pushed with its own slides
    // let go, for the length of the drag, as a hand overcomes the friction on its axle (see
    // letGoOwnSlides): held, the 42078's lock bar could not be lifted, where the check lifts it.
    drag = { pointerId, part: hit.part, body, grabStart, joint, startAngle: joint >= 0 ? s.kin.jointAngles[joint] : 0, arc: null, lastX: x, lastY: y, owed: 0, target: null, pushSteps: 0, pushMost: MAX_STEP, closing: null, heldBack: [], pinsAsked: false, endedWay: 0, endState: null, startState: s.kin.snapshot(), turnedYet: false, still: null, stillMode: null, rolls: false, straight: false, tow: null, sideOn: false, putSlidesBack: letGoOwnSlides(s.mech, body), steps: { steppers: stepsWorked(s.kin, body), from: link ? s.kin.jointAngles[link.joint] : 0 }, struck: null, samples: [], wormLocked: false, lastWork: performance.now(), startPoses: s.feel ? s.kin.poses.map((p) => p.clone()) : null };
    if (onWheel && joint >= 0) drag.rayShift = onWheel.shift;
    setCursor(hit.part);
    // A stepper's pawl the drag carries pushes its wheel round (see src/steps.ts).
    holdPawls(s.kin, drag.steps.steppers);
    hideLabel();
    s.onMotionStarted();

    // Hold still whatever this drag doesn't need to move; a drag the tyres' scrub rules out
    // gets more (see raiseScrub) if it can.
    const d = drag;
    let wormLocked = false;
    // A part that hangs on a hinge whose hinge has no exact motion can't start a push where it
    // hangs: it's held, perhaps by friction pins, as the check has it (see Kinematics.hingeStuck).
    // Not the body a model stands on, where it can roll (see rollsAlong): pressed, it rolls the
    // model, whatever hinge it hangs on. Taken for stuck on its hinge, the 8273's chassis waited for
    // a search for pins, and a push in the meantime went nowhere (the locomotion gate, 2026-12-14).
    const forwardNow = rollingWay(body);
    const rolls = forwardNow !== null && rollsAlong(s.kin, body, grabPoint(d), forwardNow);
    const hingeStuck = d.joint < 0 && !rolls && s.kin.hingeStuck(body, [grabStart]);
    // An exact motion only: play is the last resort, after friction pins (see below).
    const moves = () => (d.joint >= 0 ? s.kin.jointMotion(d.joint, false) !== null : grabDirections(d) > 0);
    let canMove = false;
    const goes = () => {
      if (d.joint >= 0) {
        wormLocked = s.kin.holdWhatTheDragDoesntNeed(body, () => s.kin.jointMotion(d.joint) !== null, d.joint);
      } else {
        const directions = pushDirections(s.kin, body, grabPoint(d));
        // The body a model stands on, pushed while it stands on tyres or tracks: each hold that leaves
        // it a way to roll is kept (see rollsAlong), so its suspension, its steering and what swings
        // on it are held, as a pushed car only rolls; kept only where every direction of the grabbed
        // point stayed, they were free, a share of each step's mix of free motions turned them, and
        // over a stroke they drifted till two parts met (the locomotion gate of 2026-12-14: the
        // 42050's steering knuckle 0.41 rad, the 42029's and 42000's suspension, 36 sets).
        const forward = rollingWay(body);
        const g = grabPoint(d);
        // A hold that leaves it only a curve, where it can roll straight, is not kept (see rollsStraight).
        d.straight = directions > 0 && forward !== null && rollsStraight(s.kin, body, g, forward);
        d.rolls = directions > 0 && forward !== null && rollsAlong(s.kin, body, g, forward);
        if (d.rolls && forward) wormLocked = s.kin.holdWhatTheDragDoesntNeed(body, () => (d.straight ? rollsStraight : rollsAlong)(s.kin, body, grabPoint(d), forward));
        else if (directions > 0) wormLocked = s.kin.holdWhatTheDragDoesntNeed(body, () => grabDirections(d) === directions);
      }
      return moves();
    };
    // A worm held stops raising the scrub, where that wouldn't free it (see scrubIsWhy), but isn't a motion.
    if (!hingeStuck) possibleWithScrub(
      () => {
        canMove = goes();
        if (!canMove && wormLocked) wormLocked = !scrubIsWhy(goes);
        return canMove || wormLocked;
      },
      x,
      y,
    );
    // Held still by a worm only where, without the drag's holds, it would move: else it may be
    // friction pins that hold it, asked for below.
    if (!canMove && wormLocked) wormLocked = wormIsWhy(moves);
    // Nor where a turning drag can take a step on play, as the check's does: the 42100's bucket hangs on
    // two linear actuators, a loop with no exact motion, and its parts were called locked by one of them
    // (functions 6 and 7, gate 760). Only one step is tried (see Kinematics.stepsOnPlay), and a no is
    // kept for the next press on the part (see refusedAsLocked). Where it goes, the holds it goes on with
    // are chosen below, as any drag's on play (see movesOnPlay).
    if (!canMove && wormLocked && d.joint >= 0 && !refusedBefore(body)) {
      if (s.kin.stepsOnPlay(d.joint)) wormLocked = false;
      else refusedAsLocked = { kin: s.kin, body, state: s.kin.snapshot(), frozen: [...s.kin.frozen].join(), scrub: s.kin.scrub };
    }
    // Held still by a worm or screw it would drive the wrong way: a release means nothing more.
    // A worm elsewhere that the holds lock (most models with one) is not this drag's.
    d.wormLocked = !canMove && wormLocked;
    if (s.feel) sample(d, performance.now());
    // Held by the air in a cylinder (see Kinematics.airWhy): only its valve frees it, so no
    // friction pins are asked for (decision 513). Asked as the drag's start asks it: a push of a
    // part on a hinge that has no exact motion doesn't start (the 8862's boom, whose cylinder
    // holds it, still moves with the whole arm on its turntable).
    const starts = () => (d.joint >= 0 || !s.kin.hingeStuck(body, [grabStart])) && (moves() || wormIsWhy(moves));
    const airHeld = !canMove && !wormLocked ? s.kin.airWhy(starts) : [];

    // The arc a turning drag shows, from the hub to where the part was grabbed.
    const showArc = () => {
      const { hub } = turnAxis(d);
      const radius = Math.max(hit.point.distanceTo(hub), MIN_ARC_RADIUS);
      d.arc = makeArc(radius);
      s.ldrawSpace.add(d.arc);
      updateArc(d);
    };
    if (!canMove && wormLocked) {
      const why = `This part can't move: ${lockedWhy(body)}`;
      // Friction pins may hold what would go with the worm still: the 8289's side gear p794, and its ladder's folding links.
      if (s.againstWorm?.(hit.part)) {
        showMessage('Finding the pins that hold it…', x, y);
        waitingForPins = d;
        freeIfHeld(hit.part, x, y, why, undefined, true, grabStart, undefined, false, pointerId);
      } else showMessage(why, x, y);
    } else if (!canMove && airHeld.length) {
      showMessage(`This part can't move: ${airHeldWhy(airHeld)}`, x, y);
    } else if (!canMove) {
      // Held still, perhaps by friction pins (a door on its hinges): ask which pins to free so
      // it can move. If none would, a turning drag may still go on play (see Kinematics.loopPlay),
      // as the check's does: play is the last resort, after the pins. Else it can't move.
      const why =
        s.kin.freeMotions().length === 0
          ? "Can't move: the mechanism is jammed"
          : `This part can't move: ${s.kin.frameFixed() && body === 0 ? 'the model has no means of locomotion' : whyStuck()}`;
      showMessage('Finding the pins that hold it…', x, y);
      const onPlay = () => d.joint >= 0 && drag === d && s.kin.jointMotion(d.joint) !== null;
      // The trial search for pins only for a part that can't move even on play: where play moves
      // it, freeing a pin elsewhere could let a part swing away (decision 139 of 2026-11-17). The
      // same test as the check's (see Kinematics.dragMoves); the drag keeps its holds.
      const movesOnPlay = d.joint >= 0 && s.kin.dragMoves(body, true, true);
      waitingForPins = d;
      freeIfHeld(hit.part, x, y, why, () => {
        waitingForPins = null;
        // A push whose hinge is stuck, where no pins would free it: pushed first the way its aim
        // joint carries it, the nearest pivot above it that moves the point (decision 712; see
        // aimJoint and stillCandidates), as the check pushes it; where the pointer goes another
        // way, or it has none, as before, which may carry the model (see updateArrow).
        if (hingeStuck && drag === d && pushDirections(s.kin, body, grabPoint(d)) > 0) {
          showingMessage = false;
          hideLabel();
          if (PUSH_STILL) d.still = stillCandidates(s.kin, body, aimJoint(s.kin, body, grabPoint(d)));
          return updateArrow(d);
        }
        if (!onPlay()) return false;
        showingMessage = false;
        hideLabel();
        showArc();
        return true;
      }, !movesOnPlay, grabStart, undefined, false, pointerId);
    } else if (s.kin.freeMotions().length === 0) {
      showMessage("Can't move: the mechanism is jammed", x, y);
    } else if (drag.joint >= 0) {
      showArc();
    } else if (!updateArrow(drag)) {
      const why = s.kin.frameFixed() ? 'the model has no means of locomotion' : whyStuck();
      showMessage(`This part can't move: ${why}`, x, y);
    }
  }

  // Runs before the camera controls see the press (capture phase), so a press on a part
  // can switch the camera off before it starts turning.
  canvas.addEventListener(
    'pointerdown',
    (e) => {
      if (coasting) endCoast(); // a press stops a part coasting, where it is
      if (drag || shifting) return; // already dragging with another finger or pointer
      if (s.inView?.()) return; // in a view, a drag looks round (see views.ts)
      ctrlClickHandled = false;
      hover(e);
      const pressed = hitAt(e.clientX, e.clientY);
      if (!pressed) return; // empty space: let the camera turn
      // A link of a track or chain stands for its loop's wheel (see linkOnWheel).
      const onWheel = linkOnWheel(pressed.part, pressed.point);
      const hit = onWheel ? { part: onWheel.part, point: onWheel.grab } : pressed;
      if (e.altKey) {
        // Alt-click: freeze the part's body, or unfreeze it. Keep the camera from turning.
        e.stopImmediatePropagation();
        toggleFreeze(bodyAt(hit.part), e.clientX, e.clientY);
        return;
      }
      if (e.ctrlKey || ctrlHeld) {
        // Ctrl-click: keep the part turning, turn it the other way, or stop it. Keep the camera
        // from moving.
        e.stopImmediatePropagation();
        ctrlClickHandled = true;
        cycleMotor(hit.part, e.clientX, e.clientY);
        return;
      }
      const flipped = s.flipSwitch?.(hit.part);
      if (flipped) {
        e.stopImmediatePropagation();
        showMessage(flipped, e.clientX, e.clientY);
        return;
      }
      if (e.shiftKey && s.mech.slid?.includes(hit.part) && s.unslideOnAxle?.(hit.part)) {
        // Shift on a part asked to slide on its axle takes that back: it turns again as before.
        e.stopImmediatePropagation();
        showMessage('It turns on its axle again', e.clientX, e.clientY);
        return;
      }
      if (e.shiftKey && bodyAt(hit.part) === 0) {
        // Shift held: a part of the frame (which a drag would push, a car rolling) may be held to
        // it only by friction pins (a door on its hinges): free them, so it can move. Keep the
        // camera from moving.
        e.stopImmediatePropagation();
        showMessage('Finding the pins that hold it…', e.clientX, e.clientY);
        const [x, y] = [e.clientX, e.clientY];
        freeIfHeld(hit.part, x, y, 'This part is held by more than friction pins', () => slidesOnAxle(hit.part, x, y));
        return;
      }
      if (e.shiftKey) {
        // Shift held on any other part: friction pins may hold it in a bigger body, which a drag
        // turns whole (the 42082's cab door, fused to the cab, so a drag of it slews the cab):
        // free those that hold it in its body, so it can move on its own (decision 173 of
        // 2026-11-17). A plain drag is as it was.
        e.stopImmediatePropagation();
        const [x, y] = [e.clientX, e.clientY];
        showMessage('Finding the pins that hold it…', x, y);
        s.pinsToShift(hit.part).then(({ pins, why }) => {
          if (!pins.length) return slidesOnAxle(hit.part, x, y) ? undefined : showMessage(why === 'joints' ? 'No friction pins hold this part: drag it' : why === 'helper' ? NO_HELPER : 'This part is held by more than friction pins', x, y);
          freedFor.add(hit.part);
          s.freePins(pins);
          showMessage(`${pins.length} friction pin${pins.length === 1 ? '' : 's'} that held it can now turn: drag it again`, x, y);
        });
        return;
      }
      magnetPress = e.button === 0 && s.magnetHint?.(hit.part) ? { pointerId: e.pointerId, part: hit.part, x: e.clientX, y: e.clientY } : null;
      takePart(hit, onWheel, e.clientX, e.clientY, e.pointerId);
    },
    { capture: true },
  );

  // On a Mac, Ctrl-click is the system's right click, and browsers report it in different
  // ways: as a right-button press, sometimes without the Ctrl flag, or mainly as a context
  // menu event. So the Ctrl key is also tracked on its own, and a Ctrl context menu event on a
  // part counts as a Ctrl-click if no press already did.
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Control') ctrlHeld = true;
  });
  window.addEventListener('keyup', (e) => {
    if (e.key === 'Control') ctrlHeld = false;
  });
  window.addEventListener('blur', () => (ctrlHeld = false));
  canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (s.inView?.()) return;
    if (ctrlClickHandled || !(e.ctrlKey || ctrlHeld)) {
      ctrlClickHandled = false;
      return;
    }
    const hit = hitAt(e.clientX, e.clientY);
    if (hit) cycleMotor(hit.part, e.clientX, e.clientY);
  });

  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId === pressing) pressAt.set(e.clientX, e.clientY);
    // (Moved off and back, it was a drag all the same.)
    if (magnetPress?.pointerId === e.pointerId && Math.hypot(e.clientX - magnetPress.x, e.clientY - magnetPress.y) >= CLICK_MOVE) {
      const { moved } = magnetPress;
      magnetPress = null;
      moved?.();
    }
    if (shifting) {
      if (e.pointerId !== shifting.pointerId) return;
      const { part } = shifting;
      try {
        (shifting.lever ? leverTowards : shiftTowards)(shifting, e.clientX, e.clientY);
      } catch (err) {
        noteThrown(err, { doing: 'shift', part });
        throw err;
      }
      return;
    }
    if (!drag || coasting) {
      // In a view, nothing is hovered: what was, isn't any more.
      if (s.inView?.()) {
        if (s.appearance.hoveredPart !== -1) {
          s.appearance.hoveredPart = -1;
          s.appearance.update();
          hideLabel();
        }
        return;
      }
      hover(e);
      return;
    }
    if (e.pointerId !== drag.pointerId) return; // another finger or pointer
    if (drag.joint >= 0) {
      // A turning drag with no arc can't turn, or waits to hear whether pins hold it (see
      // freeIfHeld): it doesn't go on play in the meantime.
      if (drag.arc) turnTowards(drag, e.clientX, e.clientY);
      drag.lastX = e.clientX;
      drag.lastY = e.clientY;
    } else if (drag !== waitingForPins) {
      // A push waiting to hear whether pins hold it (see freeIfHeld) doesn't go meanwhile.
      drag.target = new Vector2(e.clientX, e.clientY);
      drag.pushSteps = 0;
    }
    workSoon();
  });

  canvas.addEventListener('pointerup', (e) => {
    const magnet = magnetPress?.pointerId === e.pointerId ? magnetPress : null;
    magnetPress = null;
    letGo(e.pointerId);
    // A magnet pressed and let go where it was pressed is clicked (see couplings.ts).
    if (magnet) {
      endDrag();
      magnetClicks++;
      waitingForPins = null;
      const said = s.clickMagnet?.(magnet.part);
      hover(e);
      if (said) showMessage(said, e.clientX, e.clientY);
      return;
    }
    // A last movement not yet worked through (let go within a frame of it) is, first.
    if (coasting) return; // a drag already let go
    const held = () => e.pointerId === drag?.pointerId || e.pointerId === shifting?.pointerId;
    try {
      if (e.pointerId === drag?.pointerId && (drag.owed !== 0 || drag.target)) work(drag, true);
    } catch (err) {
      // The part is let go all the same, and does not coast.
      if (held()) throwOn(err, endDrag, () => hover(e));
      throw err;
    }
    if (held()) {
      if (!(drag && e.pointerId === drag.pointerId && coastOn(drag))) endDrag();
      hover(e); // the open hand again, or the normal pointer
    }
  });
  canvas.addEventListener('pointercancel', (e) => {
    magnetPress = null;
    letGo(e.pointerId);
    if (coasting) return;
    if (e.pointerId === drag?.pointerId || e.pointerId === shifting?.pointerId) {
      endDrag();
      setCursor(-1);
    }
  });
  // A press let go: the camera is the pointer's again, unless a drag or shift still has it (its end
  // gives it back).
  function letGo(pointerId: number) {
    if (pointerId !== pressing) return;
    pressing = null;
    if (!drag && !shifting) s.controls.enabled = true;
  }
  // Let go anywhere: a press whose drag ended before it let go has no pointer capture (see endDrag).
  window.addEventListener('pointerup', (e) => letGo(e.pointerId));
  window.addEventListener('pointercancel', (e) => letGo(e.pointerId));
  canvas.addEventListener('pointerleave', () => {
    if ((drag && !coasting) || shifting) return;
    setCursor(-1);
    s.appearance.hoveredPart = -1;
    if (s.appearance.hints) s.appearance.update();
    askSoon(-1);
    hideLabel();
  });

  return {
    // Settling after drags (see settleOn): whether one is under way, and how many there were, their
    // steps and the longest step (ms), for the sweep's frame measure.
    settling: () => settling !== null,
    settleStats: () => ({ ...settled }),
    settle: () => settleOn(), // starts settling, as a drag let go does (for scripts/drags/settle-frames.ts)
    runMotor, // call every frame with the seconds since the last
    weighFrame, // call every frame, after what else moves the model in it
    // The hanging parts' weight: whether they are at rest, and the steps, frames and longest frame's part
    // (ms) so far, for the frame measure.
    hanging: () => hungAt !== null,
    weighStats: () => ({ ...weighed }),
    // Reset: the last air row's account goes too (a row stopped by its air keeps it, see runAir).
    stopMotor: () => {
      motorAsks++;
      lastAir = null;
      setMotor(-1);
    },
    reverseMotor,
    pauseMotor, // (paused): see pauseMotor
    motorPaused: () => motorPaused,
    // A start asked for (see motorAsks): what it is asked as, and whether nothing was asked since.
    askMotor: () => ++motorAsks,
    stillAsked: (ask: number) => ask === motorAsks,
    lastAsked: () => motorAsks,
    startMotor, // (part, seenFrom, clockwise): see startMotor
    motorPart: () => motorPart,
    startAir, // (part, valve): see startAir
    // Whether the part kept turning goes there and back once (see Round), and to have it go on without end.
    turningOnce: () => motorRound !== null,
    dropRound: () => {
      if (motorRound) motorAt = motorRound.round.at;
      motorRound = null;
    },
    // Whether the row playing is an air row; and the last air row's account: the places its lever
    // reached, each wait for the air (ms), and whether a wait ran past AIR_WAIT_MS.
    airRow: () => motorAir !== null,
    // The last spring row's account (see startSpring): its rounds, its settling steps, and for each shock
    // absorber the most share of its travel it was pushed.
    springAccount: () => (lastSpring ? { rounds: lastSpring.rounds, settled: lastSpring.settled, shocks: lastSpring.shocks.map((sh) => ({ part: sh.part, most: sh.most })) } : null),
    startSpring,
    airAccount: () => (lastAir ? { reached: [...lastAir.reached], strokes: [...lastAir.strokes], timedOut: lastAir.timedOut } : null),
    turnSense, // (part, seenFrom): see turnSense
    turnPart, // (part, angle, seenFrom): see turnPart
    turnPartSteps, // (part, angle, seenFrom, slice): see turnPartSteps
    // Whether the part kept turning turns clockwise as seen from `seenFrom` (world coordinates),
    // with the model as it was when it loaded.
    // A part kept moving, rather than turning: whether it's going the other way from how it started.
    // A part with no joint to a parent has no way round: a spring row may push one (the 8838's shock
    // absorber p225, which slides in the arm and stands at the root of its own tree).
    motorClockwiseFrom: (seenFrom: Vector3) => {
      if (motorPart < 0) return false;
      if (motorPush) return motorDirection < 0;
      if (!s.kin.parentLink(bodyAt(motorPart))) return false;
      return motorDirection !== counterClockwiseFrom(motorPart, seenFrom, true);
    },
    setMotorRpm: (rpm: number) => (motorSpeed = (rpm / 60) * 2 * Math.PI),
    // The ways the mechanism can move have changed (tyres may scrub more or less), so the
    // motor's holds need working out again.
    motionsChanged: () => {
      if (motorHeldIn === s.kin) s.kin.letGoAfterDrag();
      motorHeldIn = null;
    },
    motorRunning: () => motorPart >= 0,
    // Why the part kept moving stopped by itself, else null (see endMotor).
    motorEnded: () => motorEnded,
    turnCentre, // (clientX, clientY): see turnCentre
    // Whether a drag has pointer movements not yet worked through (see workSoon): a turn still owed,
    // or a push's target not reached. The viewer sweep waits on it after each move (decision 506).
    dragBusy: () => !!drag && (drag.owed !== 0 || !!drag.target || !!coasting),
    // The drag going on, for measures (scripts/perf/drag-frames.ts): its joint, how far it has still
    // to turn to catch up with the pointer (the lag, radians), and the joint's angle where it began.
    dragState: () => (drag ? { joint: drag.joint, owed: drag.owed, startAngle: drag.startAngle, part: drag.part } : null),
    hitAt, // (clientX, clientY): the part under that pixel and the point hit, LDraw coordinates (see hitAt)
  };
}

// ---------------------------------------------------------------------------
// Handles

const handleMaterial = new MeshBasicMaterial({ color: HANDLE_COLOUR, depthTest: false, transparent: true, opacity: 0.9 });

// A part's mesh hit by a ray, as three's own Mesh.raycast does it (its bounding sphere first, then
// its triangles, each face as its material's side says), but through a search tree of its shape,
// made when a ray first meets that sphere. The tree is "indirect": it leaves the shape's own
// triangles in their order, as they are drawn.
const pickSphere = new Sphere();
export function pickRaycast(this: Mesh, raycaster: Raycaster, intersects: Parameters<Mesh['raycast']>[1]) {
  const geometry = this.geometry;
  if (this.material === undefined) return;
  if (!geometry.boundingSphere) geometry.computeBoundingSphere();
  pickSphere.copy(geometry.boundingSphere!).applyMatrix4(this.matrixWorld);
  if (!raycaster.ray.intersectsSphere(pickSphere)) return;
  if (!geometry.boundsTree) geometry.boundsTree = new MeshBVH(geometry, { indirect: true });
  acceleratedRaycast.call(this, raycaster, intersects);
}

// A two-headed arrow through the origin along y, drawn on top of the parts.
function makeDoubleArrow(): Group {
  const headLength = 10;
  const shaft = new Mesh(new CylinderGeometry(1.5, 1.5, 2 * (ARROW_LENGTH - headLength), 12), handleMaterial);
  const tip = new Mesh(new ConeGeometry(5, headLength, 16), handleMaterial);
  tip.position.y = ARROW_LENGTH - headLength / 2;
  const tail = new Mesh(new ConeGeometry(5, headLength, 16), handleMaterial);
  tail.position.y = -(ARROW_LENGTH - headLength / 2);
  tail.rotation.x = Math.PI; // point the other way
  return onTop(new Group().add(shaft, tip, tail));
}

// An arc of a circle around the origin in the x-y plane, centred on the +x axis, with an
// arrowhead at each end pointing on around the circle.
function makeArc(radius: number): Group {
  const ring = new Mesh(new TorusGeometry(radius, 1.5, 8, 48, ARC_ANGLE), handleMaterial);
  ring.rotation.z = -ARC_ANGLE / 2; // the torus starts at +x; centre it there
  const group = new Group().add(ring);
  for (const end of [1, -1]) {
    const angle = (end * ARC_ANGLE) / 2;
    const head = new Mesh(new ConeGeometry(5, 10, 16), handleMaterial);
    head.position.set(radius * Math.cos(angle), radius * Math.sin(angle), 0);
    // The cone points along +y; turn it to point along the circle, away from the arc.
    head.rotation.z = angle + (end > 0 ? 0 : Math.PI);
    group.add(head);
  }
  return onTop(group);
}

// Draws a handle after the parts, through them.
function onTop(group: Group): Group {
  group.traverse((o) => (o.renderOrder = 20));
  return group;
}

// Any unit vector at right angles to `d`.
function perpendicularTo(d: Vector3): Vector3 {
  const helper = Math.abs(d.x) < 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0);
  return new Vector3().crossVectors(d, helper).normalize();
}
