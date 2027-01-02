// Moves a mechanism: works out which motions its joints and ground contacts allow, and
// carries them out. See "How it works" in ARCHITECTURE.md, step 7.
//
// How the motion is described
// ---------------------------
// At any instant, each body's motion is a *twist*: an angular velocity ω (how fast it turns,
// about which axis) and a velocity v (how fast the point at the model's origin moves with it).
// Any point p on the body then moves at  v + ω × p.  That's 6 numbers per body, and all the
// bodies' numbers together form one long motion vector.
//
// Joints and ground contacts each say "these points must move together" or "this point must
// not move", which are linear equations on the motion vector. The motions that satisfy all of
// them (the equations' null space) are the motions the user can drive. The car has exactly
// one: rolling along its length.
//
// Positions are kept as one pose per *root* body (the frame) plus an angle per turning joint,
// and every other body's pose is rebuilt from those, following a tree of turning joints out
// from the root. That keeps those joints exactly together however long the model is dragged.
// The joints the tree doesn't follow (one per closed loop of parts, and every slide and ball
// joint) are pulled back together after each step (see closeLoops). A body reached only
// through those, such as a piston, is a root of its own.

import { Matrix4, Quaternion, Vector3 } from 'three';
import { Band, type Coupling, Joint, Mechanism, StringLine } from './mechanism.ts';
import { StringCircle, stringLayout } from './paths.ts';
import { carBodies, carBody, drawbarsOf, trainCars } from './track.ts';
import { links, spinners } from './constraints/balls.ts';
import { couplings, heldByMounts, swingPoint } from './constraints/couplings.ts';
import { drawbars } from './constraints/drawbars.ts';
import type { Slider } from './inference/sliders.ts';
import { BALL_LINE } from './inference/shared.ts';
import { acrossDirections, addPointVelocity, axisOf, type Connection, DOWN, DRIVE_WEIGHT, type Equations, pointOnB, STUD, UP } from './constraints/equations.ts';
import { gears, meshContact } from './constraints/gears.ts';
import { holdRows, holds, stillRows } from './constraints/holds.ts';
import { joints, misalignment } from './constraints/joints.ts';
import { loops } from './constraints/loops.ts';
import { rails } from './constraints/rails.ts';
import { caught } from './constraints/caught.ts';
import { rests, restingOn } from './constraints/rests.ts';
import { screws, threadOpening } from './constraints/screws.ts';
import { headingOf, hungFrom, strings } from './constraints/strings.ts';
import { cables } from './constraints/cables.ts';
import { railLift, tyres } from './constraints/tyres.ts';
import { TRACE, trace, traceJam } from './trace.ts';
import { allFinite, BodyRow, combine, dampedSolution, dot, EPSILON, fromBasis, gramOf, inBasis, leastTurning, mixes, preparedTurning, dotsWith, NotFinite, nullSpace, orthonormalize, rowsTimes, RANK_TOLERANCE, Row, smallestTurning, solveSymmetric, sortedPlaces, supportOf, symmetricEigen, Tier, without, withoutDirections } from './linalg.ts';
import { GROUND_TOLERANCE } from './inference/treads.ts';
import { SPRING_CLASSES, SPRING_REST } from './springs.ts';
import { type Aside, mayStand, meetsHanging, NONE_ASIDE, noteNoWay, type NoWay, noWayHere, type Rested } from './givesWay.ts';
import { hangingJoints, loneJoints, tieGraph } from './lone.ts';
import { throwOn, withCleanUp } from './page-errors.ts';
// The inference (src/inference/racks.ts and rests.ts) imports these from here.
export { acrossDirections, nullSpace };

// Each kind of connection's equations (see src/constraints/), in the order they're written: the
// order of the rows decides which the elimination takes first, and so the motions to the last bit.
const CONNECTIONS: Connection[] = [holds, joints, couplings, spinners, links, drawbars, gears, screws, rests, caught, tyres, rails, loops, strings, cables];

const OTHER_TRAIN_ROLLS = 0.001; // a wheel of another train turning this fast (for each radian of the control's) rolls it (see otherTrainRolls)
const RAIL_TOLERANCE = 4; // on a train layout (see findGround): GROUND_TOLERANCE elsewhere
// How far past the end of its travel a slide may go, in LDU, before it counts as there: closing
// the loops leaves a slide built at its end a hair past it.
const LIMIT_TOLERANCE = 1e-6;
// How far a turn's step may carry a slide past an end of its travel by its first-order motion alone,
// for closing the loops to bring it back (see pushedPastEnds and turnJointPlain): the end is judged on
// the pose with the step's loops closed. The 42112 Concrete Mixer Truck's pistons rise on cams to 9.98
// of their 10 LDU, but a step near a lobe's top passed the end to first order (10.024, closed 9.9999),
// and held at it from there, the rising lobe had no exact motion: the truck's roll stopped (the
// orchestrator's form B of 2026-12-18).
const END_CLOSE = 0.1;
// The same for a turning joint's stop (a valve's lever, see Joint.turnStops), in radians: a lever at
// its stop, held still by a drive, is turned on by closing the loops a few millionths of a radian (the
// 42080's p396 lever, 2e-6 past its stop, refused every step of its cylinder's drive).
const TURN_STOP_TOLERANCE = 1e-4;
// How many times one push step is solved again with more slides held at their ends (see
// pushStepHoldingEnds; decision 517).
const PUSH_END_HOLDS = 4;
// How far out along each of a pushed body's axes its move is measured, for a whole model pushed by its
// frame (see pushStepHoldingEnds), in LDU.
const PUSH_END_REACH = 100;
// How near an end of its travel a slide must rest, in LDU, before a push step, to be held there
// when the step is refused (see pushStepHoldingEnds): the 8862's cylinders, built fully in, rest
// at it, or 1.5e-3 LDU off it after a step; a push step (1 LDU at the grabbed point) moves a slide
// far more.
const PUSH_END_REST = 0.01;
// How far a tyre must roll in a step, in LDU, for that step to set its scrub rate (see
// Kinematics.treadScrubRate): the tiny steps that close a loop or settle the model on the ground
// would make it meaningless.
const MIN_ROLL = 0.01;

// How far a drag stopped where a part meets another is taken again from where it began, to find which of the
// parts the free-parts rule holds would have moved (see turnJointGivingWay), in radians: as far as the function
// check turns most controls. The 8840 Rally Shock n' Roll Racer's p104 shows within 0.07.
const FREER_REACH = 1.5;
// A drag is taken again (see takeAgainLoosened) from between this far back and twice as far, in radians, or from where
// it began if that is nearer (see beginLater).
const TAKEN_AGAIN_REACH = 0.75;

// How far a tyre may scrub sideways, as a fraction of how far it rolls, unless a model says
// otherwise (see Kinematics.scrub and freeMotions): real steering only approximates every
// wheel turning round one centre, and real tyres scrub. Enough for a car whose front wheels
// turn alike (an official fork-lift truck's) to roll with its steering well turned.
export const DEFAULT_SCRUB = 0.1;
// The most a tyre's scrub allowance is raised to, in percent, when a motion needs more than the
// model allows (the viewer's Tyre scrub option, and the check, see raiseScrub there); and how far
// over what the motion needs it's raised.
export const MAX_SCRUB = 30;
// chooseHolds' blocks: the first one's length, and the longest (see there).
const HOLDS_BLOCK = 8;
const HOLDS_BLOCK_MOST = 256;
export const SCRUB_MARGIN = 2;
// How far a tyre may scrub sideways rolling any way but the one that scrubs least, however
// much more scrub is allowed (see freeMotionsApart): else a steered car could also scrub its
// way straight on.
const USUAL_SCRUB = 0.02;
// The longest step of settling (s, see settleStep): a slow frame takes a step no longer than this,
// so that it doesn't jump.
const SETTLE_DT = 1 / 20;
// The joint a settling's working set is marked with (see targetStep): none, so no drag takes it.
const SETTLE_SET = -2;
// A weight step's most (see weightStep): the fastest hanging part moves this far (LDU), and no body
// turns more than this (rad): gravity-fall's TRAVEL / STEPS and ANGLE / STEPS.
const WEIGHT_TRAVEL = 1;
const WEIGHT_TURN = 1 / 16;
// The hanging parts are at rest where a weight step brings their centre of weight down less than this
// (LDU), three steps running, or not at all (see weightSettle).
export const WEIGHT_REST = 0.01;
// How many times as much a drag may turn things with its holds as with nothing held before its
// holds are chosen again (see chooseDragHolds).
const HOLDS_DETOUR = 10;
// How far, as a share of how far the body pushed goes, a drawer may slide out of what carries it before
// the push takes it along (see holdDrawersCarried).
const LEFT_BEHIND = 0.01;
// A push's loop holds that leave it turning the joints more than this many times as much (see
// holdLoops) are let go. Not HOLDS_DETOUR's 10: there a joint drag's holds choose which way round
// its part's gears drive (the 855's boom extension knob, 80 times as far one way as the other); a
// loop hold that rules out only what the push doesn't need leaves its least motion as it was, or
// nearly (the 42070's roll, 63 parts held, 1.008 times; the 42056's 1.015), and one that changes it
// sends it round another way (the 8815's engine, 4.5 times).
const LOOP_DETOUR = 2;
// How far a tyre may rise or sink, as a fraction of how far it moves across the ground. A
// wheel steered on a pivot that leans a little (as real cars' do, and as models are often
// built) rises or sinks a little as it turns; an axle rocking with the car standing still
// would push one tyre into the ground, and isn't allowed.
const LIFT = 0.05;
// How far a steered tyre's contact may be from the upright axis it steers on, and still pivot on
// the ground about it (see steeringPivot): a stud.
const PIVOT_REACH = 20;
// How far above the ground a tyre may hang, once its model has settled onto its footing, and still bear
// as if on it (see bearHangingTyres): a tyre drawn as built, which the real model's play brings down.
const HANGING_BEARS = 20;
// How far behind (or ahead of) the upright joint it turns on a tyre's contact may lie, along the way it
// rolls, before a parked motion that moves it sideways is judged for its scrub (see Slip.far): a nose
// wheel's castor (the 42020's trails 20 LDU), not a towed unit swinging on its hitch (the 42106's
// trailer, 360 LDU) or an articulated frame (60 LDU and more).
const PARKED_REACH = 30;
// How far loop closing may move any joint from where a step's motion had it going, as a
// fraction of the step's largest joint turn, before the step counts as past a dead point (see
// turnJoint). Steps short of one need a few percent at most.
const DEAD_POINT = 0.25;
// How little of the step's largest joint turn a joint is to turn, in the step's own motion, to count as standing still
// in it (see turnJoint): the 9396's idle rotors were to turn 0.002 of it, and what strays at a dead point 0.2 and more.
const STRAY_STILL = 0.01;
// A turn (rad) that is nothing but rounding: a push along a slide turns no joint, and what its joints turned by then,
// 1e-15, is no way they strayed from (the 42036 Street Motorcycle's fork, stuck after 3.5 LDU in steps of 0.25).
const NO_TURN = 1e-9;
// How many times faster than in the step before the fastest joint may turn (for each turn of
// the joint being turned) before a dead point counts as just ahead (see turnJoint). Gears
// keep it steady, and linkages change it gently, except close to a dead point.
const DEAD_POINT_RATE = 1.5;
// How far the fastest joint in a closed loop may have turned in the step before, in radians,
// for a jump in its rate to tell a dead point (see turnJoint). Further, and its rate is sampled
// too coarsely to tell: an engine's connecting rods, geared up from a wheel a motor turns 15
// degrees at a time, swing back and forth faster and slower from one step to the next.
const DEAD_POINT_SAMPLE = (10 * Math.PI) / 180;
// How far apart a joint may be left after closing the loops, in LDU, before the step counts as
// past a dead point (see turnJoint). Models' rounded-off positions leave a hundred-thousandth.
const DEAD_POINT_GAP = 1e-3;
// How much a column on the chains of all of a row's bodies may change the row, as a share of its
// terms, and the row still be read as written between its bodies (see makeWorkingSet): far above
// rounding (1e-16), far below a row that reaches the column (decision 393).
const WS_SHARED = 1e-6;
// How near a step on the working set and the same step in full are, for each radian of the step, to have gone
// the same way (see Kinematics.sameStep): in radians, and in LDU.
const WS_SAME = 1e-3;
// The least a ring column turns (rad, or LDU for a root) to count (see Kinematics.ringTurned). The closing left 3e-10
// in the 42066's universal joints at steps of 2 degrees; the slowest real rate known, 1e-6 of the control (see
// turnedColumns), is 1.7e-8 at a step of 1 degree.
const WS_RING = 1e-9;
// How far a joint may be left from where a step's motion had it going, in radians, and the step
// still be taken on or just after play (see turnJoint): closing loops that play left open turns
// joints off their way, by up to 0.73 radians in twenty sets that go on play (the 8274's, 2026-11-20).
// Further is not play but a linkage flipped: the 9395 Pick-Up Tow Truck's winch, a step after one
// on play, turned a joint 27.7 radians off its way and moved 506 parts up to 140 LDU, and only the
// collision test stopped it there, naming the pair it met first (2026-11-20).
const PLAY_STRAY = Math.PI / 2;
// KINEBRICK_STEP_PART, for the scripts: every step this part of its usual length (0.5, 0.25), and so what a
// step is halved down to. What a control does should not hang on it: the check, run at three lengths,
// says which functions still do (scripts/step-lengths.ts).
export const STEP_PART = Number((typeof process !== 'undefined' && process.env?.KINEBRICK_STEP_PART) || 1);
// Largest turn per step in turnJoint, in radians (about 2 degrees).
const USUAL_TURN_STEP = 0.035;
const MAX_TURN_STEP = USUAL_TURN_STEP * STEP_PART;
// The smallest step a turn is cut down to, a step at a time, to leave a jam ahead (see turnJoint).
export const LEAST_TURN_STEP = MAX_TURN_STEP / 16;
// The air's drive (see Kinematics.driveSlides): how far a driven slide goes in one step at most,
// in LDU, as a push step goes at its grabbed point; and the least step a refused step is halved
// down to before a slide is dropped from the drive.
const MAX_SLIDE_STEP = STEP_PART;
export const LEAST_SLIDE_STEP = MAX_SLIDE_STEP / 64;
// How near an end of its travel a driven slide stops, in LDU: closing the loops after a step that
// takes it to its end leaves it a hair short.
const SLIDE_END_NEAR = 1e-3;
// The joints a drive's motion moves are tried in batches of so many, the fastest first, to be held
// still (see slideDriveMotion).
const DRIVE_STILL_TRIED = 24;
// How far apart a driven cylinder's step on its working set may leave the loops, in LDU, where a step
// in full leaves them closer (see driveSets): far under a joint's play, over what rounding leaves.
const DRIVE_GAP = 1e-6;
// How many times that limit a step on the working set may leave: a good one leaves the same gap again to
// the last digits, and rounding says which side they fall on (2.021502830e-6 LDU against the
// 2.021502801e-6 of the full step before it, on the 8110's boom cylinder).
const DRIVE_GAP_SHARE = 1.001;
// How many times as fast as the joint being turned another joint may turn, if gears don't tie it
// to that joint, before the motion counts as a dead point (see turnJoint). Linkages turn their
// joints a few times as fast at most; past this, the mechanism is near singular as read (the
// 42125's front uprights, turning 41 times as fast as its wishbone and the gears they mesh with
// 312 times), and its steps tear it apart, however small. Gears may turn things far faster, so
// joints geared to the one turned don't count.
const WILD_RATE = 50;
// How far a drag must have moved a spring's slide, in LDU, to count as moving it (see playPastJump): by the
// drag's motion or only by closing the loops after its steps, as the 42122's shock absorbers were moved.
const SPRUNG = 0.01;
// How far off the ground a drag may leave a tyre, in LDU, for the springs' own way home still to be taken (see settleStep).
const TYRES_DOWN = 0.05;
// How much a motion must move the frame for each turn of the joint (radians, and LDU) to count as moving it, where
// that is set against leaving it still (see motionChoices): above what rounding makes of nothing, scaled up.
const FRAME_MOVES = 1e-3;
// How far from level a hinge may lie (its axis along the upright, 1 being upright) for a body with tyres on
// it to count as rocking, not steering (see findSteeringBodies).
const ROCKS_LEVEL = 0.5;
// How fast a steering body's joint may turn, for each turn of the wheel that rolls the car, before the
// steering counts as not held in that roll (see holdSteeringLeftFree).
const STEERING_DRIFT = 1e-3;
// And in a drag that tips the model without rolling it: as good as still (see holdSteeringTipped).
const STEERING_CREEP = 1e-5;
// A settling step with the steering held that moves no spring this far (LDU), while some are not home, has
// stalled: the steering the drag turned goes home with them (see settleStep), as fast as a spring of
// STEERING_TAU seconds, each radian counted as STEERING_REACH LDU of a spring's slide.
const SETTLE_STALL = 0.005;
// And one that moves no spring even this far (LDU) has come to a balance no further step betters.
const SETTLE_STILL = 1e-4;
const STEERING_TAU = 0.1;
const STEERING_REACH = STUD;
const STEERING_FAST = 3; // radians a second: the most the steering turns on its way home
const STEERING_HOME = 2e-3; // radians: steering this near where it stood is home
// The null spaces' cuts (in place of RANK_TOLERANCE), tried in turn, for a drag's turn that ends short with
// nothing refusing it (see turnJointPastLock) and for a settling step where no motion moves some springs
// at all, though others move (see targetMotion). Doubled links side by side, each read a hair off true,
// allow a motion as built and, a little way on, just not: each wheel of the 8880 Super Car hangs on two
// pairs of parallel beams and two shock absorbers, and after one drag step of 0.02 radian its links tied
// the wheel by some 2e-6, after 0.1 radian by more than 1e-5. Its rear arms then stopped, and its springs
// came to rest up to 1.3 LDU out, one wheel locked. What is so chosen counts only where the loops close as
// a drag's do.
const LOCKED_CUTS = [1e-5, 1e-4];
// How many steps running must have been exact for one that would go on play to be tried with those (see motionPastLock).
const EXACT_BEFORE = 3;
// Below what a tier's motions count as costing nothing (in place of TIER_TOLERANCE in linalg.ts, which
// allows for rounding only) where a turn would stop as at a dead point (see calmMotion): a step may leave
// its loops a little open, and a part free to spin then seems to turn others by a hair.
const OPEN_LOOP_TOLERANCE = 1e-8;
// How much faster the joints may turn in a drag's motion without the car moving on its
// suspension than with it, for the motion without to be taken all the same (see jointMotion).
const SUSPENSION_GAIN = 2;
// How much a tyre's scrub counts beside a loop's opening in a motion on play on the suspension (see playSprung).
const SPRUNG_SCRUB = 0.01;
// How many times less the joints and the frame must turn on play, on the suspension, for that to be taken over an exact
// way that is a hair scaled up (see pushStepByTiersWhole): such a way turned them 5 to 5,000 times as much (the 8110,
// the 8810), a sound one at most 2.2 times (the 42107).
const CALMER = 3;
// A joint whose axis lies this near level (the sine of its angle to the level) rocks or tips
// what it carries rather than turning it round (see leastTiers' keepSteering).
const LEVEL_AXIS = 0.1;
// The bodies hanging free on an upright pivot (see leafBodies): `leaves`, each a lone part joined to
// what it turns on and nothing else (decision 475); `groups`, each body of a group that hangs free,
// with the body that carries the group and the group's own part on the pivot (its root).
type Pivots = { leaves: Set<number>; groups: Map<number, { carrier: number; root: number }> };
// The most bodies a group hanging free on an upright pivot may have (see leafBodies): a bound on the search, not a
// rule; the largest found in the stored functions has 35 (the 42062's body 26).
const HANGING_MOST = 400;
// The most bodies a group bridging a level line may have (see levelGroups): a bound on the search; the largest
// found in the stored functions has 8 (the 42095's).
const LEVEL_GROUP_MOST = 12;
// Whether an axis (a direction) is upright for the upright pivot (see leafBodies) and for the count of
// off-balance holds (decision 492): nearer the upright than the level, |axis . DOWN| > √½ (decision 501).
// No angle between is more than a choice: what decides in the real model is the pivot's friction
// against the part's weight, and the viewer has neither. A bound tuned to which cases it keeps is a
// number fitted to the proof, and LEVEL_AXIS, read as a cosine for this (25.8 degrees), was a number
// borrowed for a meaning it never had. The two ways of being wrong aren't alike: a part carried round
// that would in truth swing a little on a tilted pivot looks as if friction held it, a small error;
// a part left standing in the world while what it turns on turns away under it (a blade that doesn't
// go round with its rotor) is a plainly wrong picture. So where it is a choice, the rule carries.
function upright(axis: Vector3): boolean {
  return Math.abs(axis.dot(DOWN)) > Math.SQRT1_2;
}
// Play. Real parts have a little of it, and a loop of rigid parts built to fit only as the model
// was built (an upright on two towballs a hair further apart than the arms it hangs from) turns
// on it. When nothing turns a joint exactly, a motion that opens the loops at most PLAY_RATE (LDU
// per radian of the joint) is taken, and its steps may leave them at most PLAY apart (LDU) (see
// playMotion). A turning row counts as how far it moves a point a stud (STUD, LDU) away, so it
// compares with the rest.
const PLAY_RATE = 1;
// A step on play moves only what it must: a body its motion moves less than this against the frame, as
// a part of the fastest body's, is left still if that opens the loops no further (see playMotion). The
// 9395's gear lever moved the rest of the truck by 1 to 2 parts in 10,000. A part geared far down moves
// more: at 1 in 100, the 42052's cargo doors, behind their worm, were left still.
const PLAY_HAIR = 5e-4;
// And only in a motion that opens the loops by no more than this, in LDU for each radian: the lever's
// opens them by 0.4 to 4. One that opens them by thousands is no play, and is left as it is chosen: the
// 8865 Test Car's rear arms, pushed past where they go, have one of 17,470, and with the least change to
// it the step after flipped two springs.
const QUIET_PLAY = 10;
// A step on a set for play (see Kinematics.makePlaySet) may open the loops this many times as fast as the steps it was made from;
// and a drag whose sets for play have given way so many times makes no more.
const PLAY_SET_OPENS = 1.1;
// The most such a motion opens the loops, in LDU for each radian, for its steps to go on a set. One that opens them by more
// moves much that the motion does not say, as the loops close: the 42100's stick pin p3753, locked and turned by hand
// all the same (126 LDU a radian), leaves its bucket's hinges 15 LDU from where the whole model's steps do.
const PLAY_SET_MOST = 1;
const PLAY_SETS_LEFT = 6;
// A joint that a step on play turned by more than this share of the step belongs to the set too, though its motion doesn't
// move it. Left out, the 8274's pulley shaft p1079, turned as the loops close, ended 1.9 LDU from where it does in full.
const PLAY_SET_TURNS = 0.01;
// How much wider a round of closing may leave the worst gap and be looked past (see Kinematics.closeLoopsHeld).
// The place found past it is kept only where no joint turned further from the place before it than this, in radians.
const PAST_WIDER = 3;
const PAST_TURN = 0.05;
// Nor where it takes back more than this share of the dragged joint's turn in the step.
const PAST_TAKES = 0.1;
// How many times as far leaving them still may open the loops, but for QUIET_LEAST LDU for each radian.
const QUIET_OPENS = 1.001;
const QUIET_LEAST = 1e-4;
// How much a body left still counts in closing loops that can't close, against the loops' own rows (see
// closeQuietly), and how much further than the usual closing that may leave them.
const QUIET_CLOSE = 1000;
// A loop's joint counts as standing open before a drag from this far apart, in LDU (its turn out of line counted
// at a stud away), to its own play (see loopBudgets), or DEAD_POINT_GAP, the most a drag's step may leave without play,
// where that is more (see standingGap): below it is what closing leaves of rounding. And it stands while its axis has
// moved on the frame, on either of its two bodies, no more than STANDING_STILL LDU.
const STANDING_LEAST = 1e-6;
const STANDING_STILL = 1e-3;
// How little of the fastest part's motion moves a part no more than by a hair, so that what stands open beside it still stands (see
// advance): ten times the 9e-5 by which the 8880's rear arms steer its front wheels' links.
const HAIR = 1e-3;
const QUIET_GAP = 1.5;
// How far closing the loops must have moved a body the step left still, against the frame (LDU, or its axes'
// parts), for them to be closed again with those bodies held (see closeQuietly).
const QUIET_STIRRED = 1e-8;
// How many times running closing again may be put back before it is tried less, and then how often.
const QUIET_IDLE = 3;
const QUIET_AGAIN = 8;
const QUIET_FURTHER = 1.1;
// How many poses of a drag on play are kept to go back by (see Kinematics.trail): a motor may run for hours.
const TRAIL_MOST = 1000;
const TRAIL_REST = 1e-6; // radians
const PLAY = 0.1;
// How far open part of the way between two kept poses may leave a loop, in LDU (see springsBackOnTrail): half of
// what a pin has.
const BLEND_GAP = 0.05;
// How far a spring's return may open the loops, in LDU for each LDU the spring slides (see
// Kinematics.returnOnPlay; the orchestrator's ruling of 2026-12-21). It stands in a gap of the 187 set
// files, every sliding spring moved 3 LDU and let home: where only the drawing's hair is in the way the
// loops open by 0.0046 at most (the 42038 Arctic Truck's; the 8880 Super Car's left arms, the case it is
// for, by 0.00004), and where a loop moves on its play alone, by 0.018 and more.
const RETURN_OPENS = 0.01;
// With loopPlay, the clearances of real parts, in LDU (estimates, 2026-11-16, not measured; see
// loopBudgets): a pin or axle turning in a round hole, across it (RADIAL) and along it (AXIAL),
// and a towball in its socket (BALL). KINEBRICK_PLAY_SCALE multiplies them all, to see how much
// a result hangs on them.
const PLAY_SCALE = Number((typeof process !== 'undefined' ? process.env?.KINEBRICK_PLAY_SCALE : undefined) ?? 1);
const RADIAL = 0.1 * PLAY_SCALE;
const AXIAL = 0.25 * PLAY_SCALE;
const BALL = 0.05 * PLAY_SCALE;
// How much the joints' turning counts against the loops' opening in choosing a motion that takes
// up play: only enough to choose between motions that open them alike.
const TIE_BREAK = 0.1;
// How many of a hold choice's null spaces are kept (see Kinematics.nullKept).
const NULL_KEPT = 4;
// A grown null space's singular values (see grownNull): under NULL_STILL a motion the new rows leave
// still, over NULL_MOVED one they rule out, and between the two too near the null space's own
// tolerance (RANK_TOLERANCE, on a row's entries as it is taken apart) to tell which: then the rows
// are taken apart afresh.
const NULL_STILL = 1e-8;
const NULL_MOVED = 1e-4;
type NullSpaces = { motions: number[][]; onSprings: number[][]; parked: number[][] };

// Rows as their places that are not 0, and whether every one of the motions leaves every row still.
const sparse = (rows: number[][]) => rows.map((row) => row.flatMap((x, c) => (x === 0 ? [] : [[c, x] as const])));
const stays = (motions: number[][], rows: (readonly [number, number])[][]) => rows.every((row) => motions.every((z) => Math.abs(row.reduce((sum, [c, x]) => sum + x * z[c], 0)) <= NULL_STILL));

// Whether null spaces taken apart afresh may be grown from (see grownNull): each of their motions
// leaves every row it came from still to within NULL_STILL. One that moves a row by more, though less
// than RANK_TOLERANCE, is a motion the rows barely allow, which the same rows with a few holds more,
// taken apart afresh, may rule out; a grown null space would keep it. The 7745 train's car, 180 LDU
// along its curve: a motion that moved one row by 2.8e-7 was kept through the holds, two bodies more
// (48 and 49) were held on its word, and the car went no further (2026-12-20).
export function cleanNulls(spaces: NullSpaces, rows: number[][], springs: number[][], frameStill: number[][]): boolean {
  const all = sparse(rows);
  const onSprings = spaces.onSprings === spaces.motions && spaces.parked === spaces.motions ? null : sparse(springs);
  if (!stays(spaces.motions, all)) return false;
  if (!onSprings) return true;
  return stays(spaces.onSprings, [...all, ...onSprings]) && stays(spaces.parked, [...all, ...onSprings, ...sparse(frameStill)]);
}

// The motions of `whole` with those of `part` taken out (both orthonormal, and `part` some of whole's motions).
//
// Every motion of whole is of length 1, so what is left of it is its share outside `part`, and is judged as that
// before it is made a unit: up to 1e-6 it is nothing. That alone lets rounding through. Where the two were taken apart
// each from its own rows, `part` lies off whole's span by what the elimination left, and a row its others all but give
// makes that far more than the last digits. In the 9397 Logging Truck's pin search it was 1.4e-6: of 14 motions less
// 7, an eighth was left, over the cut-off and scaled up 700,000 times, one that no row allows. Its actuator slid in it with
// the plough's arms standing, the pin that holds them was not freed, and the motor moved the plough on play only.
//
// The measure is the count: whole's motions less part's are all there can be. Where more are left, one is what `part`
// lies off whole's span by, however large; so `part` is brought into that span first, and what is left then is of whole's
// own motions. Elsewhere nothing is changed, not a digit. Nor where `part` lies off by more than INSIDE, a hundred times
// the cut-off: then the two differ by a motion, and not by rounding.
const INSIDE = 1e-4;
// With KINEBRICK_APART_COUNT=1, for the check's log (see check-functions): how often it was asked, how often `part` lay
// off whole's span within a hundred times the cut-off either way, the motions too many it did away with, how often that took reflections, those it left
// (the two differed by a motion), and the furthest off. Else null, and nothing is worked out for it.
export const apartCount = typeof process !== 'undefined' && process.env?.KINEBRICK_APART_COUNT === '1' ? { asked: 0, near: 0, surplus: 0, byCount: 0, differ: 0, off: 0 } : null;
export function apart(whole: number[][], part: number[][]): number[][] {
  const left = orthonormalize(whole.map((m) => without(m, part)), 1e-6);
  const surplus = left.length - (whole.length - part.length);
  if (apartCount) {
    const off = Math.max(0, ...part.map((m) => Math.hypot(...without(m, whole))));
    apartCount.asked++;
    if (off > 1e-8 && off < INSIDE) apartCount.near++;
    if (surplus > 0) apartCount[off > INSIDE ? 'differ' : 'surplus'] += surplus;
    apartCount.off = Math.max(apartCount.off, off);
  }
  if (surplus <= 0 || part.some((m) => Math.hypot(...without(m, whole)) > INSIDE)) return left;
  const inside = orthonormalize(part.map((m) => { const off = without(m, whole); return m.map((x, i) => x - off[i]); }));
  const right = orthonormalize(whole.map((m) => without(m, inside)), 1e-6);
  if (right.length <= whole.length - part.length) return right;
  // Still too many, with both lists clean to the last digits: then the sum itself let one back in. Where a motion of
  // `part` is all but one of whole's own, what is left of the others comes to slivers, taken one after another; one
  // of 2.2e-6 passed the cut-off, and the rounding it was scaled up with let the next be `part`'s own motion again.
  // The 42080 Forest Machine's roll came back so, among its motions on its suspension, with all its tyres sliding: a
  // push took its front hub for one that can stand still, held the bar p270 to it, and stopped after 11 LDU of 733.
  // So they are taken out by reflections, which leave as many as there are.
  if (apartCount) apartCount.byCount++;
  return withoutDirections(whole, orthonormalize(inside.map((m) => whole.map((w) => dot(w, m)))));
}

// The null space of the rows behind `n` (orthonormal, their null space) and the rows `h` together:
// the motions of n's span that h leaves still. A = (H·N)ᵀ, k by h's count, is taken apart by
// Householder reflections with its largest column first (pivoted QR), each reflection applied to
// n's motions as it is to A's columns: once every column left is under NULL_STILL, the motions
// past the reflections' count are the null space, still orthonormal. 2·r·k·q work for r reflections,
// k motions of q places, where taking the rows apart again was the whole model's. Null where a column
// left lies between NULL_STILL and NULL_MOVED (see there).
function grownNull(n: number[][], h: number[][]): number[][] | null {
  const k = n.length;
  if (k === 0) return [];
  const q = n[0].length;
  const z = n.map((v) => Float64Array.from(v));
  const cols = h.map((row) => Float64Array.from(z, (v) => { let s = 0; for (let c = 0; c < q; c++) s += row[c] * v[c]; return s; }));
  let j = 0;
  for (; j < k; j++) {
    let best = -1;
    let most = 0;
    for (let c = 0; c < cols.length; c++) {
      let s = 0;
      for (let i = j; i < k; i++) s += cols[c][i] * cols[c][i];
      if (s > most) [most, best] = [s, c];
    }
    const norm = Math.sqrt(most);
    if (norm < NULL_STILL) break;
    if (norm < NULL_MOVED) return null;
    // The reflection u that takes the column's part from j on to its first place.
    const a = cols[best];
    const u = new Float64Array(k);
    const alpha = a[j] > 0 ? -norm : norm;
    for (let i = j; i < k; i++) u[i] = a[i];
    u[j] -= alpha;
    let uu = 0;
    for (let i = j; i < k; i++) uu += u[i] * u[i];
    if (uu === 0) continue;
    const apply = (x: Float64Array) => {
      let s = 0;
      for (let i = j; i < k; i++) s += u[i] * x[i];
      const f = (2 * s) / uu;
      for (let i = j; i < k; i++) x[i] -= f * u[i];
    };
    for (const col of cols) apply(col);
    // The same reflection on the motions: each place's k values, as a column.
    const w = new Float64Array(q);
    for (let i = j; i < k; i++) {
      const ui = u[i];
      if (ui === 0) continue;
      const zi = z[i];
      for (let c = 0; c < q; c++) w[c] += ui * zi[c];
    }
    for (let i = j; i < k; i++) {
      const f = (2 * u[i]) / uu;
      if (f === 0) continue;
      const zi = z[i];
      for (let c = 0; c < q; c++) zi[c] -= f * w[c];
    }
  }
  return z.slice(j).map((v) => Array.from(v));
}
// How far apart a loop's joints may drift before closeLoops pulls them back, in LDU (or radians).
const LOOP_TOLERANCE = 1e-11;
// A gap this small (LDU) between rows that rounding alone sets against each other, closed by a motion this many times
// as big, is no gap to close (see drivingSlides).
const ROUNDED_GAP = 1e-7;
const ROUNDED_REACH = 1e5;
// How far apart a rack and its gear may stay where racks alone stood open (LDU; see closeLoops).
const RACK_CLOSED = 1e-8;
// How far off its axle's axis a gear's or tyre's centre may be and still be taken on it (see
// onAxis), in LDU: a part placed a hair off, not one on another axle.
const ON_AXIS = 1;
// The solver's switches. Each Kinematics has its own (see Kinematics.options), which may be
// changed at any time: two settings can be compared on one loaded model.
export interface Options {
  // A drag that turns a joint chooses its motion by least motion, tier by tier (see leastTurning),
  // rather than by holding what it doesn't need (see chooseDragHolds), as pushes still do. ?holds in
  // the viewer, or KINEBRICK_LEAST=0 for the tests and scripts, has it choose holds instead.
  // Closing a step's loops keeps to the tiers too, as one problem with choosing the motion (see
  // docs/one-problem.md). ?passes in the viewer, or KINEBRICK_ONE=0 for the tests and scripts, has
  // it close them by the least motion by size, as before.
  leastMotion: boolean;
  oneProblem: boolean;
  // Least motion: how much keeping still what a step left still counts in closing the loops,
  // against closing them (see advance). Closing them by plain least squares undoes, a hair a step,
  // what the tiers kept still, and over a long drag that adds up: the 956 Auto Chassis, driven
  // round a circle, drifted off it as its steering crept, and its gear lever was carried round with
  // the drive shaft. KINEBRICK_CLOSE_STILL sets it (0 turns it off).
  closeStill: number;
  // Whether the turning tier counts a balanced body's turning against what it turns on rather
  // than the frame (see leastTiers). KINEBRICK_BALANCED=0 turns it off.
  balanced: boolean;
  // Least motion: a body the turning tier leaves turning less than this fraction of the body it
  // turns most is held still, if it can be, and the tier solved again (see leastTurning): static
  // friction holds what would only creep, rather than letting everything give a little. 0.2 does best
  // in the function check, and 0.3 fails one more test. KINEBRICK_STILLNESS sets it (0 turns it off).
  stillness: number;
  // The free-parts rule (decisions 291, 295 and 309): a drag keeps every joint that it doesn't drive
  // as still as it can, before everything else in its choice of motion: as few of them turning as
  // can, as friction holds them (see leastTiers and classifyDrag). 'wheels': for a drag of a wheel
  // on the ground only; 'all': for every drag, a trial; 'off': not at all, and the joints aren't
  // classified. 'wheels' by default (decision 479); KINEBRICK_FREE_PARTS=off (or =all) sets it for
  // the tests and scripts, ?freeparts=off (or =all) in the viewer.
  freeParts: 'off' | 'wheels' | 'all';
  // Least motion: a drag that turns a joint is solved only over the parts it can reach, the rest
  // held where they are on the frame (see outOfReach). It's far quicker on a big model.
  // KINEBRICK_REACH=0 turns it off.
  reach: boolean;
  // A gear's or tyre's centre is taken on the axis of the turning joint the part sits on (see
  // onAxis), not where the part itself is placed, for every kind of gear mesh. Off by default, for now; KINEBRICK_CENTRES=1
  // turns it on.
  centres: boolean;
  // Least motion for a push of a part that hangs on a turning joint (a door, an arm of a
  // linkage): its holds as a drag that turns that joint has them, and each step's motion chosen
  // by the tiers, the point pushed going the way it is pushed (see pushStepByTiers), rather than
  // the least-squares mix of the free motions left by holding all that can be held. On by
  // default; KINEBRICK_LEAST_PUSH=0 turns it off.
  leastPush: boolean;
  // Least motion: a gear that turns on a body carrying a driving ring (a clutch gear on a
  // gearbox's output shaft, which the ring locks to the shaft only when it's shifted into it), and
  // a clutch gear on any other shaft, costs next to nothing for turning against that body: it's
  // made to spin free there (see leastTiers).
  // Counted, a free clutch gear was carried round with its shaft in neutral and drove what it meshes
  // with: the 9397 Logging Truck's p185, on the ring shaft, drove its idle gears into the plough's
  // actuator, which held them, and they were left 1/150 radian round at single steps (its function 1
  // not back by 1.82 and 1.07 degrees). On by default; KINEBRICK_FREE_CLUTCH=0 turns it off.
  freeClutch: boolean;
  // The pins that can only spin in place turn with what they hang on for the length of a drag (see
  // Drag.loosePins and loosePins.ts). On by default; KINEBRICK_LOOSE_PINS=0 lets each turn as before.
  loosePins: boolean;
  // Rolling judged once more with the parked motions in (see freeMotionsApart): of the free
  // motions joined, those in which tyres travel are kept only if they scrub no more than rolling
  // allows. Off by default, for now; KINEBRICK_SCRUB_JOINED=1 turns it on.
  scrubJoined: boolean;
  // Play as an amount, not a rate (see loopBudgets): a pose is allowed while every loop closes
  // within the clearances of its joints, and pushes take play as turns do. Play is the last
  // resort (see jointMotion), and a step on play must still turn the dragged joint as asked (see
  // turnJoint). On by default (decision 121 of 2026-11-16); KINEBRICK_LOOP_PLAY=0 turns it off,
  // and KINEBRICK_PLAY_SCALE scales the clearances.
  loopPlay: boolean;
  // Least motion: a push step that would turn a joint gears don't tie to the pushed part wildly
  // fast stops there as stuck (see pushStepByTiers). On by default; KINEBRICK_PUSH_WILD=0 turns it
  // off.
  pushWild: boolean;
  // A model that stands on the ground lets a suspension's arm or axle, turned or pushed, swing by sinking or rising on
  // its springs (see standsOnSprings). On by default; KINEBRICK_SPRINGS_GIVE=0 turns it off.
  springsGive: boolean;
  // The model lifted off the ground, as held in the hand: no tyre touches the ground, and the
  // frame (the first body) is kept still instead, as for a model with no tyres (see findGround).
  // Its wheels then turn freely, and a differential worked with its drive held turns one wheel
  // back as the other goes forward. Read when the solver is made, so changing it later does
  // nothing. Off unless asked for: the viewer's "Lift off the ground" option (?lifted=1), or a
  // function's `lifted` in the function check.
  lifted: boolean;
  // A turn keeps the motion it found for the step after its last (see turnJoint) for the next turn
  // of the same joint the same way, where nothing has changed since: the viewer turns a step at a
  // time, and would otherwise work out that motion again. On; KINEBRICK_KEEP_AHEAD=0 turns it off,
  // for comparing (decision 174 of 2026-11-17).
  keepAhead: boolean;
  // A drag's steps after its first are worked on its working set, the tree's columns its first
  // step turned and those rows tie to them, every other column fixed (decision 266 of 2026-11-20;
  // see Kinematics.turnJoint). On by default (decision 272); KINEBRICK_WORKING_SET=0 turns it off. The audit: after this many
  // radians of the dragged joint on the set, a turn is worked in full and the set made afresh (0:
  // never; KINEBRICK_WORKING_SET_AUDIT). The compare mode works each turn on the set and in full,
  // and keeps the full one (KINEBRICK_WORKING_SET_COMPARE=1; see wsStats).
  workingSet: boolean;
  workingSetAudit: number;
  workingSetCompare: boolean;
  // A search for a turn's motion from the same state, with the same holds, as the last one takes
  // that one's free motions and the motions its tiers chose (see jointMotionNearOrigin): a drag's
  // first step after its holds were tested from where it starts. The same bits. On;
  // KINEBRICK_REUSE_SEARCH=0 turns it off, for comparing; =check works each such search out
  // afresh too and counts the motions that differ in a bit (see searchStats).
  reuseSearch: boolean;
  reuseSearchCheck: boolean;
  // One problem: whether closing the loops keeps the tiers' correction over rounds while it
  // keeps the tree's basis (see closeLoops); off, it's worked out afresh every round.
  keepCorrection: boolean;
  // Whether a closing where only racks stand open is done the quick way: the answer for one lone open
  // rack kept from step to step, and the end at RACK_CLOSED (see closeLoops).
  quickRacks: boolean;
  // The three null spaces of a model on the ground (see freeMotionsOf) worked one from another: the springs held
  // and then the frame kept still only add rows to what the first was taken apart for, so each is the one before
  // it cut down by its own rows (see grownNull). False: each taken apart afresh, as before.
  nestNulls: boolean;
  // Whether closing the loops ends once a round tried again on a basis worked out afresh still
  // doesn't halve the gaps (see closeLoops); off, it goes on to its last round.
  endRetried: boolean;
  // A working set's ring by the tree path between a row's bodies, not their whole chains, and a
  // step's motion searched on a wider set than the one its loops are closed on (see makeWorkingSet;
  // decisions 393 and 403); off with KINEBRICK_WS_PATHS=0.
  wsPaths: boolean;
  // Whether a model on its tyres needs every frame in the working set (see wsExcluded; decision
  // 393): 'none', no frame clause (the default); 'all', as before (KINEBRICK_WS_FRAME=all).
  // KINEBRICK_WS_PATHS=0 with KINEBRICK_WS_FRAME=all are the rules before decision 393.
  wsFrame: 'all' | 'none';
  // A push's steps after its first two, and its aim, on the drag's working set, as a turn's (see
  // pushStepSet; step 7 of decision 378); off with KINEBRICK_WS_PUSH=0, a push runs in full.
  wsPush: boolean;
  // A drag of a lone joint (see lone.ts) on its working set of one column from the grab, made from the
  // structure, with no holds chosen and no full first step (decision 632: the speed-and-feel plan's
  // stage 2; see Kinematics.loneGrab); off with KINEBRICK_LONE_SET=0.
  loneSet: boolean;
  // A confirmed working set kept for a new drag of the same control (see Kinematics.keptSets;
  // decision 642, B(i)); off with KINEBRICK_KEPT_SETS=0.
  keptSets: boolean;
  // Steps on play go on a working set too, made from two steps on play in full (see Kinematics.makePlaySet).
  // On by default; KINEBRICK_PLAY_SETS=0 works each in full, as before.
  playSets: boolean;
  // The same for a joint in a small closed linkage that hangs on a frame (see hangingJoints; decision
  // 642, A): 'small', a block of joints alone whose far side has HANGING_SMALL bodies or fewer;
  // 'all', every such block; 'off'. 'small' by default: in compare mode its 1,943 steps on 38 joints
  // in 40 sets came out as in full but for one step of the 42110's (a loop outside the block closed
  // 3.1e-4 LDU in full), and no record changed; 'all' changed six sets' verdicts. KINEBRICK_HANGING_SET.
  hangingSet: 'off' | 'small' | 'all';
}

// The switches a new Kinematics starts with, unless it's given others. The viewer sets them from
// its address (?holds, ?passes, see main.ts), and the tests and scripts from KINEBRICK_LEAST=0,
// KINEBRICK_ONE=0, KINEBRICK_CLOSE_STILL, KINEBRICK_BALANCED=0, KINEBRICK_STILLNESS,
// KINEBRICK_REACH=0, KINEBRICK_CENTRES=1, KINEBRICK_LEAST_PUSH=0, KINEBRICK_FREE_CLUTCH=0, KINEBRICK_LOOSE_PINS=0,
// KINEBRICK_SCRUB_JOINED=1, KINEBRICK_KEEP_CORRECTION=0, KINEBRICK_END_RETRIED=0,
// KINEBRICK_WS_PATHS=0, KINEBRICK_WS_FRAME, KINEBRICK_WS_PUSH=0 and KINEBRICK_FREE_PARTS=off or all.
const setting = (name: string) => (typeof process !== 'undefined' ? process.env?.[name] : undefined);
// The free-parts count (see Kinematics.countFree): off unless asked for.
const FREE_COUNT = () => setting('KINEBRICK_FREE_COUNT') === '1';
export const experiments: Options = {
  leastMotion: setting('KINEBRICK_LEAST') !== '0',
  oneProblem: setting('KINEBRICK_ONE') !== '0',
  closeStill: setting('KINEBRICK_CLOSE_STILL') !== undefined ? Number(setting('KINEBRICK_CLOSE_STILL')) : 1e-3,
  balanced: setting('KINEBRICK_BALANCED') !== '0',
  stillness: setting('KINEBRICK_STILLNESS') !== undefined ? Number(setting('KINEBRICK_STILLNESS')) : 0.2,
  freeParts: (['off', 'all'].includes(setting('KINEBRICK_FREE_PARTS') ?? '') ? setting('KINEBRICK_FREE_PARTS') : 'wheels') as Options['freeParts'],
  reach: setting('KINEBRICK_REACH') !== '0',
  centres: setting('KINEBRICK_CENTRES') === '1',
  leastPush: setting('KINEBRICK_LEAST_PUSH') !== '0',
  freeClutch: setting('KINEBRICK_FREE_CLUTCH') !== '0',
  loosePins: setting('KINEBRICK_LOOSE_PINS') !== '0',
  scrubJoined: setting('KINEBRICK_SCRUB_JOINED') === '1',
  loopPlay: setting('KINEBRICK_LOOP_PLAY') !== '0',
  springsGive: setting('KINEBRICK_SPRINGS_GIVE') !== '0',
  pushWild: setting('KINEBRICK_PUSH_WILD') !== '0',
  lifted: false,
  keepAhead: setting('KINEBRICK_KEEP_AHEAD') !== '0',
  workingSet: setting('KINEBRICK_WORKING_SET') !== '0',
  workingSetAudit: Number(setting('KINEBRICK_WORKING_SET_AUDIT') ?? 0),
  workingSetCompare: setting('KINEBRICK_WORKING_SET_COMPARE') === '1',
  reuseSearch: setting('KINEBRICK_REUSE_SEARCH') !== '0',
  reuseSearchCheck: setting('KINEBRICK_REUSE_SEARCH') === 'check',
  keepCorrection: setting('KINEBRICK_KEEP_CORRECTION') !== '0',
  quickRacks: setting('KINEBRICK_QUICK_RACKS') !== '0',
  nestNulls: setting('KINEBRICK_NEST_NULLS') !== '0',
  endRetried: setting('KINEBRICK_END_RETRIED') !== '0',
  wsPaths: setting('KINEBRICK_WS_PATHS') !== '0',
  wsFrame: (setting('KINEBRICK_WS_FRAME') ?? 'none') as Options['wsFrame'],
  wsPush: setting('KINEBRICK_WS_PUSH') !== '0',
  loneSet: setting('KINEBRICK_LONE_SET') !== '0',
  keptSets: setting('KINEBRICK_KEPT_SETS') !== '0',
  playSets: setting('KINEBRICK_PLAY_SETS') !== '0',
  hangingSet: (['off', 'all'].includes(setting('KINEBRICK_HANGING_SET') ?? '') ? setting('KINEBRICK_HANGING_SET') : 'small') as Options['hangingSet'],
};

// The most bodies a 'small' hanging block's far side has (see Options.hangingSet).
const HANGING_SMALL = 10;

// How much a tyre's scrubbing (LDU) counts against joints' turning (radians) in least motion's
// sparse friction tier (see leastTiers).
const SCRUB_WEIGHT = 100;
// What a free clutch gear's turning on its shaft costs, against a body's (see leastTiers' turns, Options.freeClutch).
const FREE_CLUTCH_WEIGHT = 0.01;
// How fast a steering body must turn, for each radian of a control that reaches it through links, for the
// control to work the steering (see linkedToSteering). The 42022's knuckles go 0.57, the 42122's 1; the
// 42077's tilting tail, whose links reach them too, 0.003.
const LINK_STEERS = 0.05;
// Experimental, within least motion: whether its friction tier is sparse (see leastTiers).
// Sparse passes one more of the tests, but loses functions in the function check, and takes
// longer.
const SPARSE_FRICTION = false;
// How near its joint's axis a body's middle must be for it to count as balanced on it, in LDU.
const BALANCE = 2;
// How much each part's turning against the frame (radians) counts against joints' turning in least
// motion's friction tier (see leastTiers).
const TURNING_WEIGHT = 1;



// Everything that says where the mechanism is (see Kinematics.snapshot).
export interface KinematicsState {
  roots: Map<number, Matrix4>;
  jointAngles: number[];
  treadTravel: number[];
  treadScrub: number[];
  // The slides the air holds and where (see Kinematics.airHeld): the air is shut in where the
  // valves' levers stand, and a lever's place is in jointAngles. Absent, a restore leaves them as
  // they are.
  airHeld?: [number, number][];
  aside?: Aside; // the parts that gave way (see mayStand); absent, none
  rested?: Rested | null; // those of them at rest
  openedBy?: number; // the joint whose turn opened the loops here (see Kinematics.openedBy); absent, none
}

// The pose a share `t` of the way from `a` to `b`, two states of one solver a small turn apart.
function between(a: KinematicsState, b: KinematicsState, t: number): KinematicsState {
  const mix = (x: number[], y: number[]) => x.map((v, i) => v + t * (y[i] - v));
  const roots = new Map<number, Matrix4>();
  for (const [root, pose] of a.roots) {
    const [p, q, r] = [new Vector3(), new Quaternion(), new Vector3()];
    const [p2, q2] = [new Vector3(), new Quaternion()];
    pose.decompose(p, q, r);
    b.roots.get(root)!.decompose(p2, q2, new Vector3());
    roots.set(root, new Matrix4().compose(p.lerp(p2, t), q.slerp(q2, t), r));
  }
  return { ...a, roots, jointAngles: mix(a.jointAngles, b.jointAngles), treadTravel: mix(a.treadTravel, b.treadTravel), treadScrub: mix(a.treadScrub, b.treadScrub), openedBy: (a.openedBy ?? -1) >= 0 ? a.openedBy : b.openedBy };
}

// For each tyre on the ground, a row for how fast it scrubs sideways, and one for how fast it
// travels (see Kinematics.freeMotions).
// How far past its axles' holes a plunging shaft must stand to be noted (LDU, see notePlunged): more
// than the hair a built model's parts are out of place.
const PLUNGE_HAIR = 0.1;

// A step of springs' return on play (see Kinematics.returnOnPlay).
interface Return {
  motion: number[];
  opens: number; // how far it opens the loops, for each LDU of the spring that slides furthest
  keep: number; // the slide of the spring that asks most, held while the loops close
  slides: number; // how far the motion slides that one
}

// One shaft of a universal joint (see findCouplings).
export interface Shaft {
  body: number;
  joint: number; // the joint it turns on, or -1 for a shaft that floats between two joints
  mount: number; // the body it turns in (the frame, for a floating shaft)
  axis: Vector3; // its axis at the start (model coordinates)
  away: number; // +1 if its axis points away from the joint's middle, else -1
  near: Vector3; // the point on its axis nearest the joint's middle, at the start
}

// Rows on the bodies' motions as the tyres write them (BodyRow), or on the tree's coordinates.
export interface Slip<R = Row> {
  sideways: R[]; // how fast each tyre scrubs sideways
  travel: R[]; // how fast each tyre's hub travels along the way it rolls
  lift: R[]; // how fast each tyre's contact point rises or sinks
  rise: R[]; // how fast the frame rises or sinks over each tyre's hub, on its suspension
  // For each of `sideways`, whether its tyre is far: in the model that stands still for the parked
  // motions (see freeMotionsApart), on an upright joint whose axis it trails by more than PARKED_REACH.
  far?: boolean[];
}

// What a search for a turn's motion depends on besides the mechanism (see Kinematics.searchInputs).
interface SearchInputs {
  angles: Float64Array;
  poses: Float64Array;
  rest: string;
  drag: Drag;
  ws: object | null;
  searched: Set<number> | null; // the set's columns searched: wide or narrow (see searchNarrow)
}

// What tells a contact a turn only brushes from one that stops it (see Kinematics.brushesPast, Collisions.grazes).
export interface Grazes {
  let(a: number, b: number): void; // two parts are let by, as long as they are no deeper into each other than GRAZE_DEEP
  hold(a: number, b: number): void; // and no longer
  isLet(a: number, b: number): boolean;
  overlap(a: number, b: number): boolean; // whether they overlap where the parts are now
  deeper(by: number, a: number, b: number): boolean; // whether they are more than `by` LDU into each other there
  forgetClear(): void; // those let by that no longer overlap are held again
  stands(): boolean; // whether the parts may stand where they are now, asked by the look past a contact alone: a refusal then is no stop the turn made
}
// A contact that comes clear within this turn of the control (radians) is one it only brushes, looked for in steps of GRAZE_STEP.
const GRAZE_REACH = 0.05;
const GRAZE_STEP = 0.01;
// Two parts that the motion alone takes this far into each other (LDU) in the look's first step are not only brushed:
// half as deep again as GRAZE_DEEP (0.1), as the motion alone is not quite where the step would take them.
const PLAINLY_DEEP = 0.15;

// The loops' joints that stand open (see Kinematics.standingGap), by their number: how far apart, how far out of line, and
// where the joint's axis was (see axisOnFrame), all against the frame.
type StandingGaps = Map<number, { gap: Vector3; twist: Vector3; at: Vector3[] }>;

// A drag's state: what it holds still and what it has found out, made when the drag starts
// (holdWhatTheDragDoesntNeed) and dropped when it ends (letGoAfterDrag). Between drags the solver
// has an empty one, which holds nothing.
export class Drag {
  held = new Set<number>(); // bodies held still for the length of the drag
  // Bodies held against the frame rather than against what they turn on (which the drag turns):
  // an assembly hanging on a driven axle stays level, not carried round.
  heldToFrame = new Set<number>();
  // Roots held (in `held`) on what carries them rather than still in the world, for a push that rolls
  // the model (see holdRootsCarried): each with the body that carries it.
  carried = new Map<number, number>();
  together: number[]; // bodies turned with the grabbed one (see turnTogether)
  loosePins: number[] = []; // the bodies that can only spin in place (see loosePins.ts), each turning with what it hangs on for the length of the drag
  pinsLetGo = false; // whether those turn freely again, the drag having come to go on play (see letPinsGo)
  turning: { grabbed: number; joint: number } | null = null; // the part grabbed and the joint it turns, if the drag turns a joint
  steering: Set<number> | null = null; // the steering bodies, worked out once a drag (see leastTiers)
  needsScrub = false; // whether the roll goes with its steering held only once its tyres may scrub more (see withMoreScrub)
  steeringHeld = new Set<number>(); // the steering bodies a roll holds (see steeringHeldInRoll and steeringOnShafts), let go where they block (see turnJointGivingWay)
  selectorsHeld = new Set<number>(); // the gear selectors a roll holds (see holdSelectors), let go so too
  grip = true; // least motion: whether the drag still prefers, of the motions that leave the frame still, those in which no tyre scrubs (see chooseMotion)
  suspension: boolean | null = null; // least motion: whether the drag's motion uses the suspension, chosen at its first step (see jointMotion)
  choosingHolds = false; // while its holds are chosen (see holdWhatTheDragDoesntNeed and jointMotion)
  plainOnly = false; // while they are, whether its motions may not use the suspension (see chooseDragHolds)
  drivenLast = false; // while they are, whether what its part drives is tried last (see chooseDragHolds)
  outOfReach = new Set<number>(); // the bodies it can't reach, held where they are on the frame (see Options.reach)
  springs = false; // whether the slides that springs hold at rest are held still for it (see chooseDragHolds)
  // The free-parts rule's classification (see Kinematics.classifyDrag), made at the drag's first step.
  free: Set<number> | null = null; // the joints free and not driven
  candidates: number[] = []; // the joints the rule may hold: all but the driven, the wheels on the ground and the control's
  wormJoints = new Set<number>(); // the joints on which worms are held against what carries their gears, in place of held (see Kinematics.wormJoint)
  heldJoints = new Set<number>(); // the joints the rule chose, at the drag's first step, to hold still for the drag (see chooseHeldJoints)
  firstHeld = new Set<number>(); // those joints as first chosen, before any gave way (KINEBRICK_FREE_COUNT's count of them, see countFreeDrag)
  // Where the drag began, for the free-parts rule's turn taken again (see takeAgainLoosened): the step
  // state before its first step, or a place further on (see beginLater), and whether any of heldJoints has been let go since the drag was last
  // taken from there.
  begun: ReturnType<Kinematics['stepState']> | null = null;
  loosened = false;
  later: ReturnType<Kinematics['stepState']> | null = null; // the next such place, further on (see beginLater)
  // How far each way (1, -1) the drag was taken again from where it began without the rule's holds, and moved none
  // of the joints they hold (see turnJointGivingWay): not asked again at an end it comes to again.
  noneFreer = new Map<number, number>();
  // And the two parts that met there: where they still do, no more than a step further on, it is as before.
  noneFreerMet = new Map<number, string>();
  gripsOnPlay = false; // whether its friction pins have been held for a motion on play (see jointMotionNearOrigin)
  // The loops' joints that stood open before the drag's first step (see standingGap). Null until then.
  standing: StandingGaps | null = null;
  // The same of the drag let go before this one, for the springs' way home, whose steps belong to no drag.
  stoodBefore: StandingGaps | null = null;
  quietBack = 0; // the furthest closing as usual had turned a joint where closing the loops again was put back (see closeQuietly)
  quietIdle = 0; // how many times running closing the loops again was put back (see closeQuietly)
  steeredFrom: number[] | null = null; // every joint's angle before the drag's first step (see steeringHome)
  driven: Set<number> | null = null; // the joints whose turning the drag fixes
  cut: number | undefined = undefined; // the free motions' coarser cut, once a turn needed it (see turnJointPastLock)
  pushCut = false; // whether a push's first question set that cut (see passLock): its holds keep it, and its steps close as tightly as ever (see openPastLock)
  pastLock = false; // whether a turn went on with that coarser cut where it had just lost its exact motion (see motionPastLock)
  locked = new Set<number>(); // the ways (1, -1) no coarser cut lets it go on
  jump: number | undefined = undefined; // how fast its fastest joint went, for each turn of the one dragged, before an exact motion that jumped (see playPastJump)
  springsFrom: number[] | null = null; // where the springs' slides stood before its first step (see playPastJump)
  // The closing's answer for one lone open rack, for a gap of 1 LDU in the basis's coordinates, with what it
  // holds for: the joint kept, and the row among how many (see closeLoopsHeld).
  rackAnswer: { keep: number; row: number; rows: number; answer: number[] } | null = null;
  kind: 'wheel' | 'turn' | 'push' = 'turn';
  // KINEBRICK_FREE_COUNT=1: each joint's two bodies against each other where the count last looked,
  // how far each free joint has moved over the drag, and how far the control has.
  counted: { rel: Matrix4[]; moved: number[]; travel: number; grab: Vector3 | null } | null = null;

  constructor(together: number[] = []) {
    this.together = together;
  }

  // The same drag, its sets, maps and lists its own.
  copy(): Drag {
    const copy: any = Object.assign(new Drag(), this);
    for (const [name, value] of Object.entries(copy)) {
      if (value instanceof Set) copy[name] = new Set(value);
      else if (value instanceof Map) copy[name] = new Map(value);
      else if (Array.isArray(value)) copy[name] = [...value];
    }
    return copy;
  }
}

// What a turn's refused first step told, so that it need not be taken again to be refused again.
interface RefusedStep {
  size: number; // how long it was (radians)
  toEnd: number | null; // the share of it that brings what passed an end of its travel to that end (see Kinematics.endPassed)
  hanging: boolean; // whether what it met only hangs (see meetsHanging)
}
// A turn's first step that was refused (see Kinematics.refusedKept): its motion, what finding it set, and what it
// was found for. `endSlack`, `endHeld` and `turnHeld` as they stood for it.
interface FoundStep {
  motion: number[];
  played: boolean;
  stepByTiers: boolean;
  gripped: boolean;
  endHeld: number[];
  endSlack: number;
}
interface RefusedFirst extends FoundStep {
  tried: RefusedStep | null;
  turnHeld: number[];
  joint: number;
  way: number;
  state: KinematicsState;
  drag: Drag;
  lookedAt: string;
}

// A working set's narrow search (see searchNarrow): the columns it takes, and for a push's motion and
// its aim how many times it was asked and when it is next compared with the wide one (null: they differed).
interface NarrowSearch {
  columns: Set<number>;
  push: { steps: number; next: number } | null;
  aim: { steps: number; next: number } | null;
  aimJoint: number; // the joint the aim's count is for
}
const narrowSearch = (ws: { w: Set<number>; ring: Set<number> }): NarrowSearch => ({ columns: new Set([...ws.w, ...ws.ring]), push: { steps: 0, next: 1 }, aim: { steps: 0, next: 1 }, aimJoint: -1 });

// A wanted rate for a row of the model's motion, and how much it counts against the other targets
// (decision 755): the door forces come in by. The row is any rate the motion has: a spring's slide
// toward its rest (stage 1, see springTargets), later a centre of weight's speed along the downward
// line (stage 2). See targetStep.
export interface Target {
  row: BodyRow;
  rate: number;
  weight: number;
  key?: string; // what it is, to tell targets apart from step to step (a spring's joint): a step on a working set asks only for targets the set was made with (see targetStep)
  // A descent (decision 755, stage 2: a weight): in place of `rate`, a rate of descent × the row's
  // own size in the free motions, squared, worked out as the rows are taken apart (see targetMotion).
  // Alone, the step is the row's own way in the free motions times `descent`: a gradient step, which
  // asks for nothing where no free motion moves the row (a load hanging straight under its pin).
  descent?: number;
}

export class Kinematics {
  // Each body's pose: from its starting position (model coordinates) to where it is now.
  poses: Matrix4[] = [];
  // Each joint's angle in radians, measured from the start. Only joints in the tree are used.
  jointAngles: number[] = [];
  // How far each tyre's hub has rolled since the start, in LDU, forwards positive (forwards is
  // the way the tyre rolls when it turns positive about its axis). Rolling without slipping,
  // the tyre turns by this ÷ its radius.
  treadTravel: number[] = [];
  // How far each tyre has scrubbed sideways since the start, in LDU (see freeMotions).
  treadScrub: number[] = [];
  // How fast each tyre scrubbed sideways in the last step that rolled the model, as a fraction of
  // how fast it rolled (0 until it has rolled).
  treadScrubRate: number[] = [];
  // The least scrub rolling would need, as a fraction like `scrub`, when that's more than `scrub`
  // allows, so the model can't roll; else null. Set by freeMotions, for the position it was
  // last asked about.
  scrubNeeded: number | null = null;
  // The ground's height (LDraw y), or null if no tyre touches it.
  groundY: number | null = null;
  // Each model's own ground (LDraw y), by its frame: level with its lowest tyre (see findGround).
  // A model with no tyres of its own has none here.
  frameGrounds = new Map<number, number>();
  // How far a tyre may scrub sideways, as a fraction of how far it rolls (see freeMotions).
  // More lets a car whose steering is further from every wheel turning round one centre (both
  // front wheels turned alike, say) roll at a bigger steering angle; but too much would let a
  // car with no steering at all turn, its tyres scrubbing round.
  scrub = DEFAULT_SCRUB;
  // See PARKED_REACH (for tyres.ts).
  readonly parkedReach = PARKED_REACH;
  // Its switches (see Options): those of experiments when it was made, unless it was given others.
  options: Options;

  // What follows is the solver's own. Some of it isn't private, as the connections in
  // src/constraints/ read it to write their equations; nothing else should.
  mech: Mechanism;
  bodyCount: number;
  // The tree that rebuilds poses: for each body, the joint that connects it to its parent
  // body, or -1 for a root body.
  parentJoint: number[] = [];
  private order: number[] = []; // bodies, parents before children
  private rootPoses = new Map<number, Matrix4>();
  private basis: number[][] | null = null; // the tree's basis at the current poses (see treeBasis)
  // Bodies that only slide or swivel on another (a bumper resting on tiles, a crane's
  // outrigger, a gear lever on its ball), and that other body: the root of a tree of their
  // own, joined by nothing but slides and ball joints to it, with no gears (a rack, which its
  // gear moves, or holds) and no universal joint (a half shaft on a ball in its wheel's hub,
  // which the differential turns).
  mounts = new Map<number, number>();
  private basisOrders = new WeakMap<number[][], number[]>(); // each basis's columns, deepest bodies' first (see leastSquares)
  private basisSmall: number[][] | null = null; // the basis on a working set's columns (see Options.workingSet)
  // The free-parts rule's holds bind a step's motion only (decision 447): closing the loops works on
  // every column, those the rule leaves out included (see closingLoops). These are the two bases so.
  private basisClose: number[][] | null = null;
  private basisCloseSmall: number[][] | null = null;
  // Whether the loops are being closed (see closeLoops): the free-parts rule's holds don't bind then.
  closingLoops = false;
  // The columns of the tree joints the free-parts rule holds (see Drag.heldJoints), left out of the basis:
  // such a joint is held by having no coordinate, as the working set leaves columns out, rather than by a
  // row each (decision 324: 380 rows made a piece of 0.1 rad take 1.4 s on the 9397). Set from the held
  // joints at a step's start (see syncHeldColumns), so a step's basis doesn't change under it.
  private droppedColumns = new Set<number>();
  // The columns of the fast joints (see Joint.fast), which are in no basis, closing the loops or not.
  private fastColumns = new Set<number>();
  // The columns of the loose pins a drag holds (see Drag.loosePins), closing the loops or not.
  private pinColumns = new Set<number>();
  private droppedKey = ' ';
  // The tree's coordinates, in which the solver works (see treeBasis): six for each root body
  // (how it turns and moves), then one for each joint in the tree (how fast it turns).
  private rootColumn = new Map<number, number>(); // a root body's first coordinate
  private jointColumn: number[] = []; // a joint's coordinate, or -1 if it's not in the tree
  private columns = 0; // how many coordinates
  fixedBody = -1; // kept still when the model has no tyres on the ground
  // Each model's frame, the main model's (body 0) first (see Mechanism.frames), and for each
  // body, the frame of the model it is in. Each frame stands on its own tyres, settles on them
  // by itself and is held by itself (see findGround and settle).
  frames: number[] = [0];
  frameOf: number[] = [];
  stillFrames = new Set<number>(); // further frames kept still: no tyres on the ground, or the model lifted
  frozen = new Set<number>(); // bodies the user has frozen (Alt-click)
  // Pawls held on their own joints while a control that carries them is worked: a stepper's pawl
  // pushes its wheel round instead of rolling round it (see src/steps.ts).
  stepHeld = new Set<number>();
  // Each stepper's pawl mesh (by the mesh's index), with its pawl: it counts only while its pawl is
  // held, as the real pawl touches the wheel only while it pushes (see steppedMeshOff).
  readonly pawlMeshes = new Map<number, number>();
  // Each root's pose at the start, where settleFooting tipped its model onto a complete footing
  // (else where it was built), and every body's pose at the start: what the floor test and the
  // viewer take as "as built".
  private settledRoots = new Map<number, Matrix4>();
  private rootModels = new Map<number, number>(); // each root's model, as modelOfRoot worked it out
  startPoses: Matrix4[] = [];
  springsHeld = false; // slides that springs hold at rest held still (see steeringBodies)
  drag = new Drag(); // the drag going on, or an empty one between drags (see Drag)
  private stepByTiers = false; // one problem: whether the last step's motion was chosen by least motion's tiers (see jointMotion)
  // Whether the last motion asked for in a turn was blocked by the slides held at their ends: none
  // with them held, one without (see jointMotion). And whether the last turn ended so, at an end
  // of its travel (see turnJoint), which the check names a limit.
  private blockedByEnds = false;
  // The slack a turn's step gives a slide's end (see END_CLOSE): none while a step is made again for it.
  private endSlack = END_CLOSE;
  endReached = false;
  // Whether what last refused a turn's step was an end of travel, and where a turn stopped at one so: asked on that way
  // with nothing moved since, it stands. The slide is brought right to its end, and the next turn, which begins with it
  // held there, found another way on: the 42115's function 7 stopped at 28.9 degrees and, asked again as the page asks
  // at every frame, went on to 34.6 on play.
  private endRefused = false;
  // The slides at an end of their travel that stopped the last turn asked with a test, and where each stood as it ended:
  // none where something else did, or a lever's stop.
  endSlides: { joint: number; offset: number }[] = [];
  private stoppedBy: number[] | null = null; // the same, as a step finds them
  private endAt: { joint: number; way: number; angles: number[]; frozen: string; slides: { joint: number; offset: number }[] } | null = null;
  // Where a turn last stopped at one (see turnJoint), and whether that turn was hurried (see inFull).
  private deadPoint: { joint: number; way: number; angles: number[]; hurried: boolean } | null = null;
  private couplingBodies: Set<number> | null = null; // the bodies of train couplings' holders (see turnJoint, leastTiers)
  private ringBodies: Set<number> | null = null; // the bodies that carry a driving ring (see leastTiers)
  private pivotLeaves: Pivots | null = null; // the bodies hanging free on an upright pivot as built (see leafBodies, leastTiers)
  private levelGrouped: Set<number> | null = null; // the bodies of groups bridging a level line as built (see levelGroups, leastTiers)
  private built = false; // the constructor done: reset() may then set a layout's cars on the rails (see setOnRails)
  private lastStep: { joint: number; way: number; angles: number[]; ratio: number; played: boolean; rates: number[]; exact: number } | null = null; // the last step a turn took (see turnJoint), how fast each joint went in it, and how many before it running were exact too
  private loopJoints: Set<number> | null = null;
  private turningRows: Int32Array | null = null; // each body's three turning rows of the tree basis, in order (see turningIn) // the joints in closed loops of joints (see inLoop), once worked out
  private pins: Set<number> | null = null; // bodies free to spin on their one axis (see findPins), once worked out
  private framed: Set<number> | null = null; // the bodies that can't move against the frame (see fixedToFrame), once worked out
  contactTreads: number[] = []; // indices into mech.treads
  contactHeights: number[] = []; // for each tyre, where it touched the ground at the start (LDraw y)
  railOffsets: number[] = [];
  private trainWheelBodies?: Set<number>; // on a track, the bodies of its wheels (see turnJoint) // for each train wheel on a track, how far it stood off the rail heads under it at the start
  // The sliders (Mechanism.sliders) that reach the ground as the model is built, on a model that stands on
  // tyres: each keeps the height it stood at, and slides freely. The 42045 Hydroplane Racer stands on two small
  // tyres on one axle and two dishes under its hull: on the tyres alone, a push along the ground tipped it
  // about the axle until its hull met the ground, 10 LDU on.
  slidersDown: (Slider & { height: number })[] = [];
  // Bodies held only by a ball joint at each end (a steering link), and those two joints.
  links: { body: number; balls: [number, number] }[] = [];
  drawbars: { joint: number; hinges: [number, number] }[] = []; // two train cars' magnets whose holders both swing (see drawbarsOf)
  // Bodies held only by a turning joint and a ball on its axis (a towball in a steering rack, its
  // tie rod's socket on the ball), by that turning joint.
  spinners: number[] = [];
  private leastScrub = 0; // the least scrub rolling needed, the last time the free motions were worked out (see freeMotionsApart)
  private played = false;
  // Whether the last turn's last step went on play (see loopPlay): a drag that stops short so is
  // stopped by a jam that play only put off (decision 331), and is offered the pin search.
  get lastTurnPlayed(): boolean {
    return this.played;
  }
  private closingFirmOnly = false; // whether only the rows that take no play are being closed (see closeLoops)
  private turningJointsOf: number[][] | null = null; // each body's turning joints (see onAxis), found when first needed
  traceNames: string[] | null = null; // with TRACE, each row's kind of connection, as buildEquations adds it (see traceJam in trace.ts)
  private traceName = ''; // with TRACE, the kind of connection whose rows buildEquations is adding
  private nearOriginDepth = 0; // how deep in calls that have moved the model to near the origin (see nearOrigin)
  // How far the model is moved across the ground meanwhile, or null: `allowed`, asked there, is told of the
  // model's parts at the origin, and whatever stands beside the model must be put as far along
  // (see Collisions.obstacles). Only a test against something outside the model needs it: the parts of the
  // model meet each other there as anywhere, and the ground is as high. To be read at each question, never kept.
  movedBy: Vector3 | null = null;
  // The joint whose turn opened the loops as they now stand; -1 for none (see standingOpen). It goes with the pose, which a
  // motor may put back, and is told by the loops, not by the kind of step: an exact one left the 42122's steering 0.009 LDU open.
  private openedBy = -1;
  private closingStands: StandingGaps | null = null; // while a step closes the loops: the joints that stood open before the drag and still stand (see standingGap)
  private closingQuietly = false; // the loops are closed again with the bodies a step left still held (see closeQuietly)
  private closingStill: number[] = []; // least motion: the bodies a step left still, kept so as the loops close (see advance)
  private closingFollowers = new Set<number>(); // resting bodies whose support moves in the step: they follow it as the loops close (see advance)
  private gripped = false; // whether the motion last chosen was one of those
  // The slides held at an end of their travel for the step under way, which the motion chosen
  // would otherwise push past it (see jointMotion; decision 192 of 2026-11-18). Each holds as a
  // row: it slides no further (see buildEquations).
  private endHeld = new Set<number>();
  // The pneumatic cylinders' slides that their air holds where they stand (decision 513, B2b's
  // first piece): each slide joint, an index into mech.joints, with the offset it is held at. Set
  // by holdByAir from airDrive's `held` (the valves closed, or pressed both ways). Each
  // holds as a row, as a slide held at its end does (see buildEquations), in every motion, and no
  // drag lets go of it: a cylinder with its air shut in is as stiff as a strut, and only its valve
  // frees it. Empty unless the air is read.
  private airHeld = new Map<number, number>();
  // The slides the air holds as built (see holdByAir, reset); null until the set is given there.
  private airAtStart: number[] | null = null;
  // The way the turn under way turns its joint (1 or -1), or 0 outside a turn (see jointMotion).
  private turnWay = 0;
  // The slides a step of the turn under way left past an end, though the motion didn't push them
  // there (closing the loops did, to second order): held for the rest of the turn (see turnJoint).
  private turnHeld = new Set<number>();
  // The slides held for the push step under way, which a refused try took past an end of their
  // travel (see pushStepHoldingEnds; decisions 517 and 518). Apart from endHeld, which a turn's
  // search sets afresh.
  private pushHeld = new Set<number>();
  // The joint the last turn turned, and which way, if it went its whole length (see turnJoint): a drag
  // under way, whose next step, refused at a collision, closes on what it met (ruling (A) of
  // 2026-12-09). Null once a turn stops short, or the drag is let go.
  private moving: { joint: number; way: number } | null = null;
  // The motion the last turn found for the step after its last, kept for the next turn (see
  // turnJoint): in model coordinates, with what it was found with and where everything was.
  // Whether chooseHolds tries its candidates in blocks (see there); off, one by one, as before
  // (for comparing the two).
  static holdsInBlocks = true;
  // Whether a press keeps its answers (see keptAsking and holdLoops); off, it asks each time, as
  // before (for comparing the two).
  static keptAnswers = true;
  // The pushes whose loop holds were let go for their detour, or that could hold none (see
  // holdLoops), for this reading: for the grabbed body, the parts of loops it would have tried, the
  // frozen bodies, the fixed body and the scrub, as a key, and the state they were found in.
  private loopsLetGo = new Map<number, { key: string; state: KinematicsState; detour: boolean }>();
  // The free motions freeMotionsKept last found, and what they were found for (see there).
  private freeKept: { key: string; state: KinematicsState; drag: Drag; motions: number[][]; found: [number | null, number, number[][]] } | null = null;
  private aheadKept: { joint: number; way: number; motion: number[]; played: boolean; stepByTiers: boolean; gripped: boolean; endHeld: number[]; state: KinematicsState; drag: Drag; frozen: string; fixedBody: number; scrub: number } | null = null;
  // The motion of a turn's first step that was refused, for the next turn that asks for a step from there: closed on by
  // halves, or with another contact let by (see turnPastGrazes, brushesPast), it would be worked out again as it was,
  // which is most of what a stop costs (0.5 s of the 42037's 1.2). One found on the working set, one in full.
  private refusedKept: { set: RefusedFirst | null; full: RefusedFirst | null } = { set: null, full: null };
  private slipRows: number[][] = []; // the tyres' scrubbing and lifting rows, in the tree basis, as freeMotionsApart last found them
  // Universal joints: for each shaft, the joint it turns on (whose axis runs through the joint's
  // middle), which way along that axis points away from the middle (+1 or -1), and the point
  // on that axis nearest the middle (model coordinates, at the start).
  // `hangs`, for a grooved ball on a shaft that hangs on nothing else (see hangingBalls): held at
  // its place in its socket ('point'), or on its socket's axis ('axis').
  // `plunges`, for the end where a shaft slides along itself (see Coupling.plunges).
  couplings: { shafts: Shaft[]; turningOnly: boolean; hangs?: 'point' | 'axis'; plunges?: Coupling['plunges']; heldByMounts?: boolean; swing?: { body: number; at: Vector3 } | null }[] = [];
  // For each string (see Mechanism.strings): its free length at the start, and where its hook
  // hung then, relative to the middle of the two pulleys it hangs from (model coordinates).
  strings: { length: number; hookOffset: Vector3 | null; hookHeading?: number }[] = [];

  // `standing`: made by another solver of the same mechanism to find something as built (see asBuilt). It
  // stands on the ground, and its strings and air are, as that one's, and it is left as built: not settled
  // on its tyres nor set on its rails, which closes the loops and asks for what is to be found.
  constructor(mech: Mechanism, options: Partial<Options> = {}, standing: Kinematics | null = null) {
    this.options = { ...experiments, ...options };
    this.mech = mech;
    this.bodyCount = mech.bodies.length;
    mech.meshes.forEach((m, k) => {
      const parts = [mech.gears[m.gearA].part, mech.gears[m.gearB].part];
      const s = (mech.steppers ?? []).find((x) => parts.includes(x.wheelPart) && parts.includes(x.pawlPart));
      if (s) this.pawlMeshes.set(k, s.pawl);
    });
    this.findLinks();
    this.drawbars = drawbarsOf(mech);
    this.findFrames();
    this.findGround();
    this.buildTree();
    this.groundBodyKnown = this.findGroundBody();
    this.findCouplings();
    this.findMounts();
    this.reset();
    if (standing) {
      [this.contactTreads, this.hangingBears, this.slidersDown, this.strings] = [standing.contactTreads, standing.hangingBears, standing.slidersDown, standing.strings];
      this.airHeld = new Map(standing.airAtStart?.map((j) => [j, 0]));
      return;
    }
    this.settleFooting();
    // The sliders still on the ground once the model has settled, each held at the height it then has.
    this.slidersDown = this.slidersDown.flatMap((s) => {
      const { y } = this.sliderPoint(s);
      return Math.abs(y - this.frameGrounds.get(this.frameOf[s.body])!) < GROUND_TOLERANCE ? [{ ...s, height: y }] : [];
    });
    this.bearHangingTyres();
    this.findBalances();
    // With centres (see onAxis), where each tyre touches the ground at the start is where it
    // touches with its centre on its axle's axis, so that settling doesn't move the car at once.
    if (this.options.centres) {
      this.mech.treads.forEach((_, i) => {
        const p = this.contactPoint(i);
        if (p) this.contactHeights[i] = p.y;
      });
    }
    this.strings = (mech.strings ?? []).map((s) => ({
      length: this.stringNow(s).layout.length,
      hookOffset: s.hook ? this.hookOffset(s) : null,
      // How far what the hook hangs from had turned about the upright at the start (see strings.ts).
      hookHeading: s.hook ? headingOf(this.poses[this.stringNow(s).bodies[s.hook.pulley]]) : undefined,
    }));
    this.built = true;
    this.setOnRails();
    this.startPoses = this.poses.map((p) => p.clone());
  }

  // The track under a train wheel (see Track.under), whose lowest point is `p`, with the track
  // placed by `frame`: under its axle's middle, if it's a wheelset's (both its wheels stand at
  // one place along the track), else under the wheel itself.
  railUnder(tread: number, p: Vector3, frame: Matrix4) {
    const t = this.mech.treads[tread];
    const rider = this.mech.riders?.find((r) => r.body === t.body);
    const pose = this.poses[t.body] ?? new Matrix4();
    const at = rider ? rider.center.clone().applyMatrix4(pose).setY(p.y) : p;
    return this.mech.track?.under(at, frame) ?? null;
  }

  // A train layout's cars set on the rails, coupled: a layout places them by hand, a few LDU off
  // the track's centreline (or a stud or more, on a curve), and its magnets a little apart, so
  // the loops are closed from where it was built, as many times as it takes (closing them once
  // gets most of the way from far off). Without a coupling made later, where two cars met elsewhere
  // (see Joint.onB): it would draw the cars together across the layout.
  // A hinge that no equation asks to turn stays as built meanwhile (see idleHinges).
  settingOnRails = false;
  private setOnRails() {
    if (!this.mech.riders?.length) return;
    this.settingOnRails = true;
    this.drag.heldJoints = this.idleHinges();
    this.syncHeldColumns();
    let gap = Infinity;
    for (let round = 0; round < 6 && gap > LOOP_TOLERANCE; round++) {
      const left = this.closeLoopsHeld(-1);
      if (left >= gap) break;
      gap = left;
    }
    // On a track, where that left them: each train wheel rides at its height above the rail heads
    // as it is now (a train the file stands across where a curve meets a ramp, as 6990's, is
    // drawn onto the line sideways, and can't keep every wheel's height as it was).
    if (this.mech.track && gap > LOOP_TOLERANCE) {
      for (const i of this.contactTreads) {
        const t = this.mech.treads[i];
        const pose = this.poses[t.body];
        const p = lowestPoint(t.center.clone().applyMatrix4(pose), t.axis.clone().transformDirection(pose), t.radius);
        const under = p && this.railUnder(i, p, this.poses[0]);
        const on = this.railPoint(i);
        if (p && under && on) this.railOffsets[i] = on.y - under.y + railLift(t.radius, under.rise);
      }
      this.closeLoopsHeld(-1);
    }
    this.drag.heldJoints = new Set();
    this.syncHeldColumns();
    // Being set on the rails isn't rolling or scrubbing: the readout starts from there.
    this.treadTravel.fill(0);
    this.treadScrub.fill(0);
    this.treadScrubRate.fill(0);
    this.settingOnRails = false;
  }

  // Two cars just coupled, their magnets some LDU apart, drawn together where they stand: the loops
  // closed from there, as setOnRails closes them, by the smallest motion that does it. Whether they
  // closed; where they can't (both cars frozen), everything is put back. Not by a turn of a wheel, however
  // small: with the magnets of the 10194 Emerald Night 1.1 LDU apart on a curve no wheel could turn at all, so
  // its cars stayed apart, and the next turn, let go by a coarser cut (see turnJointPastLock), turned
  // the track instead.
  drawTogether(): boolean {
    const before = this.snapshot();
    const held = this.drag.heldJoints;
    this.drag.heldJoints = this.idleHinges();
    this.syncHeldColumns();
    let gap = Infinity;
    for (let round = 0; round < 6 && gap > LOOP_TOLERANCE; round++) {
      const left = this.closeLoopsHeld(-1);
      if (left >= gap) break;
      gap = left;
    }
    this.drag.heldJoints = held;
    this.syncHeldColumns();
    const closed = this.loopOpening().most <= DEAD_POINT_GAP;
    if (!closed) this.restore(before);
    return closed;
  }

  // The tree's hinges that nothing the loops are closed by needs: no equation is on the body that
  // hangs on the hinge, nor on any that hangs on that one (a wagon's flap, a door). Closing the
  // loops moves the bodies as little as it can, and so turned these too as it turned their car: the
  // 4563's flaps by 0.6 to 0.8 degrees, which put one of them within the collision test's reach of the
  // wagon's end or out of it, as the car went.
  private idleHinges(): Set<number> {
    const asked = new Set<number>();
    for (const row of this.buildEquations([], null, true)) for (const [i, v] of row.entries()) if (v !== 0) asked.add(Math.floor(i / 6));
    const idle = new Set<number>();
    for (const body of [...this.order].reverse()) {
      const link = this.parentLink(body);
      if (!link) continue;
      if (asked.has(body)) asked.add(link.parent);
      else idle.add(link.joint);
    }
    return idle;
  }

  // ---------------------------------------------------------------------------
  // Strings

  // A string where it is now: the circles it goes round (its drum, or where it's tied at its
  // start; its pulleys; where it's tied at its end), each with the body carrying its middle,
  // and its layout (see stringLayout). `moved` gives the bodies' poses to use instead (to see
  // how the layout changes as a body moves). `axis`: what its plane is square to, and `plane` the body
  // that carries it.
  // A string is laid out in one plane, square to its drum's axle. One that leaves what its drum turns in
  // through a hole there (the 8074's, up through its turntable, its drum in the tower below) is laid out
  // from that hole on, in the plane of the first pulley after it: the stretch before never changes its
  // length, and as the crane slews, the drum's plane turns against the crane's.
  stringNow(s: StringLine, poseOf = (body: number) => this.poses[body]): { circles: StringCircle[]; bodies: number[]; axis: Vector3; plane: number; layout: ReturnType<typeof stringLayout> } {
    const circles: StringCircle[] = [];
    const bodies: number[] = [];
    const point = (index: number) => s.path.points[index];
    if (s.drum) {
      const p = point(s.drum.point);
      circles.push({ center: p.center.clone().applyMatrix4(poseOf(s.drum.mount)), radius: p.radius, turn: p.turn });
      bodies.push(s.drum.mount);
    } else {
      circles.push({ center: s.start!.at.clone().applyMatrix4(poseOf(s.start!.body)), radius: 0, turn: 1 });
      bodies.push(s.start!.body);
    }
    for (const w of s.pulleys) {
      const p = point(w.point);
      circles.push({ center: p.center.clone().applyMatrix4(poseOf(w.mount)), radius: p.radius, turn: p.turn });
      bodies.push(w.mount);
    }
    circles.push({ center: s.end.at.clone().applyMatrix4(poseOf(s.end.body)), radius: 0, turn: 1 });
    bodies.push(s.end.body);
    const through = this.lastHole(s);
    for (let i = 0; i < through; i++) circles[i].inside = true;
    const next = through ? s.pulleys.slice(through).find((w) => point(w.point).radius > 0) : undefined;
    const first = next ?? s.drum ?? s.pulleys[0];
    const axis = point(first.point).axis.clone().transformDirection(poseOf(first.mount));
    const built = this.builtSweeps.get(s);
    if (built) circles.forEach((c, i) => (c.near = built[i]));
    const layout = stringLayout(circles, axis);
    if (!built) this.builtSweeps.set(s, layout.sweeps);
    return { circles, bodies, axis, plane: first.mount, layout };
  }

  // How far each string goes round each of its circles as built: from its first layout, and never changed.
  private builtSweeps = new Map<StringLine, number[]>();

  // The last hole a string goes through in what its drum turns in before it leaves that body, counted
  // among its circles (the drum is 0); 0 if there is none, or if no pulley or hole comes after it.
  private lastHole(s: StringLine): number {
    if (!s.drum) return 0;
    let last = 0;
    for (let i = 0; i < s.pulleys.length - 1 && s.pulleys[i].mount === s.drum.mount; i++) {
      if (s.pulleys[i].joint < 0 && s.path.points[s.pulleys[i].point].radius === 0) last = i + 1;
    }
    return last;
  }

  // How much string its drum has paid out since the start, in LDU (0 if it isn't wound on one):
  // as far as the drum's rim has turned, the way the string goes round it.
  payout(s: StringLine): number {
    if (!s.drum) return 0;
    const p = s.path.points[s.drum.point];
    const j = this.mech.joints[s.drum.joint];
    const angle = (j.bodyB === s.drum.body ? 1 : -1) * Math.sign(axisOf(j.from, j.to).dot(p.axis)) * this.jointAngles[s.drum.joint];
    return p.turn * p.radius * angle;
  }

  // Where a string's hook hangs, relative to the middle of the circles either side of its pulley
  // (the pulleys it hangs from), or to the last circle before it, for a hook tied to the string's
  // end.
  private hookOffset(s: StringLine): Vector3 {
    const { circles } = this.stringNow(s);
    const h = s.hook!.pulley + 1; // circles start with the drum (or where it's tied)
    return circles[h].center.clone().sub(hungFrom(circles, h));
  }

  // Rows saying how fast a length worked out from a string's layout (by `measure`) changes as
  // the bodies carrying its circles move: for each circle, the change of the length with its
  // middle (by finite differences), times how fast that middle moves against the body whose axis the string's
  // plane is square to (`plane`). That plane turns with it, and a move of the whole model changes no string's
  // length, so what that body does alone counts for nothing in itself. Counted in the model's coordinates with
  // the plane held still, a turn of the whole model about the upright lengthened the 42082's string by 24 LDU a
  // radian by its row, as its circles lie a little off one plane. With the plane's turning counted beside it, the
  // finite differences left a hair of each whole move (9e-5 LDU for each LDU along the 42042 Crawler Crane's
  // tracks), and closing its strings by such a hair slid the crane: pushed 37 LDU straight ahead, it went 459,
  // and 257 to the side.
  stringRate(s: StringLine, measure: (layout: ReturnType<typeof stringLayout>) => number, n: number): BodyRow {
    const { circles, axis, bodies, plane } = this.stringNow(s);
    const row = new BodyRow(n);
    const base = measure(stringLayout(circles, axis));
    const h = 1e-3;
    circles.forEach((circle, i) => {
      if (bodies[i] === plane) return;
      const g = new Vector3();
      for (let k = 0; k < 3; k++) {
        const moved = circles.map((c, m) => (m === i ? { ...c, center: c.center.clone().setComponent(k, c.center.getComponent(k) + h) } : c));
        g.setComponent(k, (measure(stringLayout(moved, axis)) - base) / h);
      }
      // The middle moves at v + ω × c, so the length changes at g · v + (c × g) · ω.
      const turn = new Vector3().crossVectors(circle.center, g);
      for (let k = 0; k < 3; k++) {
        for (const [body, sign] of [[bodies[i], 1], [plane, -1]]) {
          row.add(6 * body + k, sign * turn.getComponent(k));
          row.add(6 * body + 3 + k, sign * g.getComponent(k));
        }
      }
    });
    return row;
  }

  // A row for how fast a wheel's rim turns relative to what it turns in, about a circle's axis,
  // the way the string goes round it.
  rimRate(body: number, mount: number, point: { axis: Vector3; radius: number; turn: number }, n: number): BodyRow {
    const row = new BodyRow(n);
    const z = point.axis.clone().transformDirection(this.poses[mount]).multiplyScalar(point.turn * point.radius);
    for (let k = 0; k < 3; k++) {
      row.add(6 * body + k, z.getComponent(k));
      row.sub(6 * mount + k, z.getComponent(k));
    }
    return row;
  }

  // Back to the starting position.
  // And the air as built (see holdByAir): each slide its air held at the start held again where it
  // now stands, those it didn't let go. Else a drive's holds stayed, a cylinder held where the drive
  // left it while it stood back where it was built (the 8049's fn6 after its lever functions).
  reset() {
    this.jointAngles = this.mech.joints.map(() => 0);
    this.treadTravel = this.mech.treads.map(() => 0);
    this.treadScrub = this.mech.treads.map(() => 0);
    this.treadScrubRate = this.mech.treads.map(() => 0);
    for (const root of this.rootPoses.keys()) this.rootPoses.set(root, this.settledRoots.get(root)?.clone() ?? new Matrix4());
    this.updatePoses();
    if (this.airAtStart) this.airHeld = new Map(this.airAtStart.map((j) => [j, this.slideOffset(j)]));
    if (this.built) this.setOnRails();
    // A reset starts with no kept working set (see keptSets): what follows it (the next function of
    // the check, or of a visitor's play) is worked as from loading, whatever was dragged before.
    this.keptSets.clear();
    this.driveSets.clear();
    // Nor with the free parts' choice of the last drag, the joints a push took to turning, or where the
    // steering stood before one: the 42063's front wheel, turned again after a reset, left the
    // motorcycle 0.40 LDU from where its first turn did.
    this.lastFreeChoice = null;
    this.pushTurns.clear();
    this.steeringHome.clear();
    this.driveStill.clear();
  }

  // Moves the whole model as one by `pose`, opening no joint: a model worked out afresh where its
  // frame sees it is stood back where the frame is (see main.ts).
  carry(pose: Matrix4) {
    for (const root of this.rootPoses.values()) root.premultiply(pose);
    this.updatePoses();
  }

  // Puts each body where `poses` says (one for each body), turning each turning joint to suit:
  // a model worked out afresh as it was built is posed as the one it replaces was (see main.ts).
  // A joint's angle is kept within half a turn of `near`'s, where that gives one, so a winch's
  // drum keeps the turns it has wound.
  poseAs(poses: Matrix4[], near: (number | undefined)[] = []) {
    for (const root of this.rootPoses.keys()) this.rootPoses.set(root, poses[root].clone());
    this.mech.joints.forEach((joint, j) => {
      if (joint.kind !== 'revolute') return;
      // bodyB as bodyA sees it: turned about the joint's axis (see updatePoses).
      const turn = poses[joint.bodyA].clone().invert().multiply(poses[joint.bodyB]);
      const axis = axisOf(joint.from, joint.to);
      const across = new Vector3(1, 0, 0).cross(axis).lengthSq() > 0.1 ? new Vector3(1, 0, 0).cross(axis).normalize() : new Vector3(0, 1, 0).cross(axis).normalize();
      const turned = across.clone().transformDirection(turn);
      let angle = Math.atan2(new Vector3().crossVectors(across, turned).dot(axis), across.dot(turned));
      const was = near[j];
      if (was !== undefined) angle = was + Math.atan2(Math.sin(angle - was), Math.cos(angle - was));
      this.jointAngles[j] = angle;
    });
    this.updatePoses();
  }

  // Where every body is in `state`, the model left as it is.
  posesIn(state: KinematicsState): Matrix4[] {
    const [roots, angles, poses] = [this.rootPoses, this.jointAngles, this.poses];
    [this.rootPoses, this.jointAngles, this.poses] = [state.roots, state.jointAngles, poses.slice()];
    this.updatePoses();
    const there = this.poses;
    [this.rootPoses, this.jointAngles, this.poses] = [roots, angles, poses];
    this.updatePoses();
    return there;
  }

  // Posed as the model stood when it was read as `was`, which may have had other bodies (pins freed or
  // locked since, a ring slid): each body as the one its parts were in then stood (`poses`), each joint
  // with the turns it had made (`jointAngles`), found by its bodies' parts and its place. `posedAs`: parts
  // whose bodies are posed as another body was, by that body (see readAsBuilt in main.ts).
  poseAsRead(was: Mechanism, poses: Matrix4[], jointAngles: number[], posedAs = new Map<number, number>()) {
    this.poseAs(
      this.mech.bodies.map((_, body) => poses[posedAs.get(this.mech.bodies[body].parts[0]) ?? was.bodyOf[this.mech.bodies[body].parts[0]]]),
      this.jointsAsRead(was).map((j) => (j ? j.sign * jointAngles[j.joint] : undefined)),
    );
  }

  // For each joint, the same joint in another reading of the same parts, or null: between the bodies
  // its bodies' parts were in there, at the same place; `sign` -1 where the two are the other way round.
  private jointsAsRead(was: Mechanism): ({ joint: number; sign: number } | null)[] {
    const key = (a: number, b: number, j: Joint) => `${a},${b},${j.from.toArray().map((x) => x.toFixed(1))}`;
    const there = new Map(was.joints.map((j, k) => [key(j.bodyA, j.bodyB, j), k]));
    const old = (body: number) => was.bodyOf[this.mech.bodies[body].parts[0]];
    return this.mech.joints.map((j) => {
      const same = there.get(key(old(j.bodyA), old(j.bodyB), j));
      if (same !== undefined) return { joint: same, sign: 1 };
      const turned = there.get(key(old(j.bodyB), old(j.bodyA), j));
      return turned === undefined ? null : { joint: turned, sign: -1 };
    });
  }

  // A body joined to the rest only by two ball joints could spin about the line through the
  // balls without moving anything else. Nothing would make it, so equations() doesn't let it,
  // unless gears or a coupling turn it (a half shaft with a constant velocity joint's ball at
  // each end, turning the wheel hub with the differential's output).
  private findLinks() {
    for (let body = 1; body < this.bodyCount; body++) {
      const joints = this.mech.joints.flatMap((j, i) => (j.bodyA === body || j.bodyB === body ? [i] : []));
      const balls = joints.filter((i) => this.mech.joints[i].kind === 'ball');
      const geared = this.mech.gears.some((g) => g.body === body) || this.mech.couplings.some((c) => c.bodyA === body || c.bodyB === body) || this.screwed(body);
      const tyred = this.mech.treads.some((t) => t.body === body);
      // (Not a monorail car hung on its wheel chassis: it doesn't roll on it, see rails.)
      const hung = balls.some((i) => [this.mech.joints[i].bodyA, this.mech.joints[i].bodyB].some((b) => b !== body && this.mech.bodies[b].parts.some((p) => this.mech.roles[p] === 'monorail chassis')));
      if (joints.length === 2 && balls.length === 2 && !geared && !tyred && !hung) this.links.push({ body, balls: [balls[0], balls[1]] });
      // Nor could one joined only by a turning joint and a ball on that joint's axis spin about
      // it (the 8448 Super Car's towballs, in its steering rack): equations() keeps that joint
      // still.
      const turning = joints.filter((i) => this.mech.joints[i].kind === 'revolute');
      if (joints.length === 2 && balls.length === 1 && turning.length === 1 && !geared && !tyred) {
        const j = this.mech.joints[turning[0]];
        const d = axisOf(j.from, j.to);
        const off = new Vector3().subVectors(this.mech.joints[balls[0]].from, j.from);
        if (off.addScaledVector(d, -off.dot(d)).length() < 1) this.spinners.push(turning[0]);
      }
    }
  }

  // For each universal joint, the joint each shaft turns on: the one whose axis passes through
  // the universal joint's middle. A shaft that turns in nothing but the joints at its ends (the
  // middle of a double universal joint) turns about its end's axle hole, against the frame.
  private findCouplings() {
    for (const c of this.mech.couplings ?? []) {
      // Of the joints on its axis, the one it turns in that's nearest the frame: a driveshaft
      // turns in the frame and in its differential's side gear alike, and it's how it turns
      // against the frame that the wheel's hub follows.
      const depth = (body: number): number => {
        const link = this.parentLink(body);
        return link ? 1 + depth(link.parent) : 0;
      };
      const shafts = [c.bodyA, c.bodyB].map((body, side): Shaft => {
        let best = -1;
        let bestDistance = 2; // LDU
        let bestDepth = Infinity;
        this.mech.joints.forEach((j, i) => {
          if (j.kind !== 'revolute' || (j.bodyA !== body && j.bodyB !== body)) return;
          const d = axisOf(j.from, j.to);
          const fromCenter = new Vector3().subVectors(j.from, c.center);
          const distance = fromCenter.clone().addScaledVector(d, -fromCenter.dot(d)).length();
          const mountDepth = depth(j.bodyA === body ? j.bodyB : j.bodyA);
          if (distance < 2 && (mountDepth < bestDepth || (mountDepth === bestDepth && distance < bestDistance))) [best, bestDistance, bestDepth] = [i, distance, mountDepth];
        });
        const end = side === 0 ? c.atA : c.atB;
        if (best < 0) {
          // A floating shaft, against the frame: about the line through the middles of the
          // joints at its two ends (so turning it leaves both where they are), or failing a
          // second joint, about its end's axle hole.
          const other = this.mech.couplings.find((o) => o !== c && (o.bodyA === body || o.bodyB === body));
          const axis = other ? new Vector3().subVectors(other.center, c.center).normalize() : (side === 0 ? c.axisA : c.axisB).clone();
          const away = other ? 1 : new Vector3().subVectors(end, c.center).dot(axis) >= 0 ? 1 : -1;
          return { body, joint: -1, mount: 0, axis, away, near: c.center.clone() };
        }
        const j = this.mech.joints[best];
        const d = axisOf(j.from, j.to);
        // For a plunging end that was a ball joint, the ball's own middle, as that joint held it (the
        // hub's axis may miss it by a hair): so what holds the end is what held it before, less the
        // hold along the shaft.
        const near = c.plunges?.ball ? c.center.clone() : j.from.clone().addScaledVector(d, new Vector3().subVectors(c.center, j.from).dot(d));
        // Which way is away from the joint's middle: towards the end part, or if that's at the
        // middle itself (a grooved ball), towards the joint the shaft turns on.
        let along = new Vector3().subVectors(end, c.center).dot(d);
        if (Math.abs(along) < 1) along = j.from.clone().add(j.to).multiplyScalar(0.5).sub(c.center).dot(d);
        const away = along >= 0 ? 1 : -1;
        return { body, joint: best, mount: j.bodyA === body ? j.bodyB : j.bodyA, axis: d, away, near };
      });
      this.couplings.push({ shafts, turningOnly: c.turningOnly === true, ...(c.plunges ? { plunges: c.plunges } : {}), swing: swingPoint(this.mech.joints, shafts), ...(heldByMounts(this.mech.joints, shafts) ? { heldByMounts: true } : {}) });
    }
    this.hangingBalls();
  }

  // A shaft that hangs on nothing but grooved balls in sockets (a constant velocity joint's ball,
  // 52731, at each end of a drive shaft, in its differential's and its hub's sockets: the 42099
  // 4x4 X-treme Off-Roader's): no joint of its own, its balls tied by their turning only (see
  // Coupling.turningOnly), so nothing would say where it is, and it would turn about wherever
  // least motion has it. Its ball in the socket nearest the frame (the fewest joints from it,
  // then the socket whose body has the lowest part number) is held at its place in that socket;
  // each other ball on its socket's axis, free along it, so suspension can change how far apart
  // the sockets are (the 42000 Grand Prix Racer's). One end held, the shaft can't drift along its
  // own line. A shaft with a joint of its own keeps only the coupling of its turning.
  //
  // And a shaft that hangs on one joint that holds its middle, at one end, and at the other on a
  // grooved ball tied by its turning only: the joint is its held end, and the ball is on its socket's
  // axis (the 8880 Super Car's half shafts, a universal joint at the differential and a ball in the
  // wheel's hub: its outer end stayed behind as the wheel went down, and the suspension ran into it).
  // The joint that holds is a universal joint, or a ball joint at a ball's middle; the shaft may carry
  // the ball or the socket. A shaft with both ends held is none of these (see plungingShafts).
  private hangingBalls() {
    const depth = (body: number): number => {
      const link = this.parentLink(body);
      return link ? 1 + depth(link.parent) : 0;
    };
    const couplings = this.mech.couplings ?? [];
    for (let body = 1; body < this.bodyCount; body++) {
      const ends = couplings.flatMap((c, i) => (c.bodyA === body || c.bodyB === body ? [i] : []));
      if (ends.length === 2 && ends.every((i) => couplings[i].ratio === undefined)) {
        const across = (i: number) => (couplings[i].bodyA === body ? couplings[i].bodyB : couplings[i].bodyA);
        const own = this.mech.joints.filter((j) => j.bodyA === body || j.bodyB === body);
        const ballAt = (i: number) => own.filter((j) => j.kind === 'ball' && (j.bodyA === across(i) || j.bodyB === across(i)) && j.from.distanceTo(couplings[i].center) < BALL_LINE);
        const holds = ends.map((i) => !couplings[i].turningOnly || ballAt(i).length > 0);
        // The body at the held end must itself be held: the frame, or one with a joint of its own that
        // isn't a ball at a shaft's end. Two shafts joined by a universal joint, each with a loose ball
        // at its outer end, would otherwise both count, and the pair could slide along itself.
        const holder = across(ends[holds[0] ? 0 : 1]);
        const placed = holder === 0 || this.mech.joints.some((j) => (j.bodyA === holder || j.bodyB === holder) && !(j.kind === 'ball' && couplings.some((c) => (c.bodyA === holder || c.bodyB === holder) && j.from.distanceTo(c.center) < BALL_LINE)));
        if (holds[0] !== holds[1] && own.length === ends.flatMap(ballAt).length && placed) {
          this.couplings[ends[holds[0] ? 1 : 0]].hangs = 'axis';
          continue;
        }
      }
      if (this.parentLink(body) || this.mech.joints.some((j) => j.bodyA === body || j.bodyB === body)) continue;
      const balls = couplings.flatMap((c, i) => (c.bodyA === body || c.bodyB === body ? [i] : []));
      if (!balls.length || balls.some((i) => couplings[i].bodyA !== body || !couplings[i].turningOnly || couplings[i].ratio !== undefined)) continue;
      const lowest = (b: number) => Math.min(...this.mech.bodies[b].parts);
      const held = balls.reduce((best, i) => {
        const [d, e] = [depth(couplings[i].bodyB), depth(couplings[best].bodyB)];
        return d < e || (d === e && lowest(couplings[i].bodyB) < lowest(couplings[best].bodyB)) ? i : best;
      });
      for (const i of balls) this.couplings[i].hangs = i === held ? 'point' : 'axis';
    }
  }

  // Whether a body is a linear actuator's input or piston, which its screw turns or slides.
  private screwed(body: number): boolean {
    return (this.mech.screws ?? []).some((s) => s.input === body || s.piston === body);
  }

  // Where a plunging end is now (see plunging in constraints/couplings.ts): the shaft's line, the
  // joint's middle on the other shaft, the point of the shaft's line beside it, how far they were
  // built apart across the line (as the other shaft's mount carries it), and how much longer the
  // shaft has become between its joints (less than 0, shorter).
  plungeAt(shafts: Shaft[], body: number) {
    const shaft = shafts.find((sh) => sh.body === body)!;
    const other = shafts.find((sh) => sh !== shaft)!;
    const line = this.shaftAxis(shaft);
    const end = shaft.near.clone().applyMatrix4(this.poses[shaft.body]);
    const middle = other.near.clone().applyMatrix4(this.poses[other.body]);
    const slid = middle.clone().sub(end).dot(line);
    const beside = end.addScaledVector(line, slid);
    const built = other.near.clone().sub(shaft.near);
    const first = built.dot(shaft.axis);
    built.addScaledVector(shaft.axis, -first).applyMatrix4(new Matrix4().extractRotation(this.poses[other.mount]));
    return { shaft, other, line, beside, middle, built, longer: -shaft.away * (slid - first) };
  }

  // For each plunging end, its coupling and how much longer its shaft has become.
  plunged(): { coupling: number; longer: number }[] {
    return this.couplings.flatMap(({ shafts, plunges }, coupling) => (plunges ? [{ coupling, longer: this.plungeAt(shafts, plunges.body).longer }] : []));
  }

  // Puts each plunging shaft that hangs on nothing but its two ends back on them: its held end on its
  // joint's middle, its line through the other's (see plunging in constraints/couplings.ts), turned about
  // itself no more than the step turned it. Where it stands is given by its two ends, and a step puts it
  // there only to first order. Left to the loops' closing, which moves the bodies as little as it can, that
  // error went partly to whatever is free at the plunging end, the same way each step: the 42078's
  // landing gear, whose legs' cross blocks turn freely now that their shafts may slide, came 0.48 LDU
  // out of place each time its trailer was swung there and back.
  private seatShafts() {
    let moved = false;
    this.couplings.forEach(({ shafts, plunges }, i) => {
      if (!plunges) return;
      const { body } = plunges;
      const ends = this.couplings.filter((c) => c.shafts.some((sh) => sh.body === body));
      const held = ends.find((c) => c !== this.couplings[i]);
      if (ends.length !== 2 || !held || held.plunges || held.turningOnly) return;
      if (ends.some((c) => c.shafts.some((sh) => sh.body !== body && sh.joint < 0)) || this.mech.joints.some((j) => j.bodyA === body || j.bodyB === body)) return;
      const root = this.rootPoses.get(body);
      if (!root) return;
      // The held end, less how far it was built from the joint's middle, as the coupling's rows have it.
      const [a, b] = held.shafts.map((sh) => sh.near.clone().applyMatrix4(this.poses[sh.body]));
      const gap = b.clone().sub(a).sub(held.shafts[1].near).add(held.shafts[0].near);
      const first = held.shafts[0].body === body;
      const at = first ? a.clone().add(gap) : b.clone().sub(gap);
      const { line, middle, built } = this.plungeAt(shafts, body);
      const to = middle.sub(built).sub(at).normalize();
      if (to.dot(line) < 0) to.negate();
      const turn = new Quaternion().setFromUnitVectors(line, to);
      if (gap.length() < 1e-12 && Math.abs(turn.w) === 1) return;
      const from = first ? a : b;
      const move = new Matrix4().makeTranslation(at).multiply(new Matrix4().makeRotationFromQuaternion(turn)).multiply(new Matrix4().makeTranslation(from.negate()));
      root.premultiply(move);
      moved = true;
    });
    if (moved) this.updatePoses();
  }

  // The shafts that stand further along themselves than their axles' holes give (see
  // Coupling.plunges), added to `past`: for each end part, the most it is past. Nothing stops them
  // there; the check records it.
  notePlunged(past: Map<number, number>) {
    for (const { coupling, longer } of this.plunged()) {
      const room = this.couplings[coupling].plunges!;
      const over = Math.max(longer - room.longer, -longer - room.shorter);
      if (over > PLUNGE_HAIR) past.set(room.part, Math.max(past.get(room.part) ?? 0, over));
    }
  }

  // A shaft's axis now (the joint it turns on, or for a floating shaft its own axis), in model
  // coordinates.
  shaftAxis(shaft: Shaft): Vector3 {
    if (shaft.joint < 0) return shaft.axis.clone().transformDirection(this.poses[shaft.body]);
    const j = this.mech.joints[shaft.joint];
    return axisOf(j.from, j.to).transformDirection(this.poses[j.bodyA]);
  }

  // Which model each body is in (see frames): a further model's parts' bodies are in its frame,
  // the rest in the main model's.
  private findFrames() {
    this.frames = this.mech.frames ?? [0];
    this.frameOf = new Array(this.bodyCount).fill(0);
    (this.mech.frameParts ?? []).forEach((parts, k) => {
      for (const p of parts) this.frameOf[this.mech.bodyOf[p]] = this.frames[k + 1];
    });
  }

  // Each model's ground is level with its lowest tyre, and its tyres within GROUND_TOLERANCE of
  // it touch it: two models in one file may stand at different heights (the 42062 Container
  // Yard's reach stacker on its base plate). A model with no tyres is kept still instead (the
  // main model's frame as fixedBody, a further one's in stillFrames), and so are all of them
  // with the model lifted (see Options.lifted). groundY, for the viewer, is the main model's
  // ground, or with no tyres on it the lowest of the others'.
  private findGround() {
    if (this.options.lifted) {
      this.fixedBody = 0;
      for (const f of this.frames) if (f !== 0) this.stillFrames.add(f);
      return;
    }
    const lowest = new Map<number, number>();
    for (const t of this.mech.treads) {
      const p = lowestPoint(t.center, t.axis, t.radius);
      const f = this.frameOf[t.body];
      if (p) lowest.set(f, Math.max(lowest.get(f) ?? -Infinity, p.y));
    }
    // A detached assembly (Mechanism.detached) stands on the floor beside the main model, so where
    // one reaches below its tyres the floor is there, and the model comes down onto it (see
    // settleFooting): the 42058 Stunt Bike, drawn mid-jump with its rear tyre on its ramp (Erik,
    // 2026-12-12, decision 433 changed for such an assembly). A box that holds a tread's middle is
    // a tyre's, not a thing apart.
    const detached = new Set(this.mech.detached ?? []);
    if (lowest.has(0)) {
      for (const b of this.mech.looseBoxes ?? []) if (detached.has(b.part) && !this.holdsTread(b)) lowest.set(0, Math.max(lowest.get(0)!, b.lowest ?? b.max.y));
    }
    for (const f of this.frames) {
      if (lowest.has(f)) continue;
      if (f === 0) this.fixedBody = 0;
      else this.stillFrames.add(f);
    }
    if (lowest.size === 0) return;
    // On a train layout the frame is the track, which stays put on the table while the trains
    // run on it (see Rail).
    if (this.mech.rails?.length) this.fixedBody = 0;
    // Its trains' wheels stand on the rail heads, whatever else stands lower on the table.
    const track = this.mech.track;
    const head = track?.head();
    this.groundY = head ?? lowest.get(0) ?? Math.max(...lowest.values());
    this.frameGrounds = lowest;
    // Only train wheels touch it there (a road-rail vehicle's road wheels ride just above it),
    // within RAIL_TOLERANCE of the rail heads: a file may stand a locomotive's wheels a little
    // apart in height, and their rails hold them all.
    const onRails = (part: number) => !track || ['train wheel', 'train motor'].includes(this.mech.roles[part]);
    const tolerance = track ? RAIL_TOLERANCE : GROUND_TOLERANCE;
    this.mech.treads.forEach((t, i) => {
      const p = lowestPoint(t.center, t.axis, t.radius);
      this.contactHeights[i] = p ? p.y : 0;
      // (On a track, the rail heads under the wheel: a monorail's run at more than one height.)
      const under = p && track ? this.railUnder(i, p, new Matrix4()) : null;
      const ground = under?.y ?? head ?? lowest.get(this.frameOf[t.body])!;
      // (A train wheel on its rail, from its centre on its own axis: see railPoint.)
      const from = under && onRails(t.part) ? this.railPoint(i) ?? p : p;
      this.railOffsets[i] = from ? from.y - ground + (under ? railLift(t.radius, under.rise) : 0) : 0;
      if (p && Math.abs(p.y - ground) < tolerance && onRails(t.part)) this.contactTreads.push(i);
    });
    // A model whose contacts are all of one track isn't stood on the ground: kept still, as one with
    // no tyres is (decision 422). One track can't be the whole footing of a built model; the 42021
    // and 8272 Snowmobiles also stand on their skis, which aren't read as contacts yet, so their
    // footing is read only in part. Stood on their one track's line, nothing held their roll: the
    // 42021 rolled further across it with each step until it lay on its side, and the 8272 tipped
    // as its ski arm swung. (That roll growing is a fault of its own, not traced: a motorbike on its
    // two wheels, its whole footing, rolls balanced without it.) The rule goes when skis are read as
    // sliding contacts.
    for (const f of this.frames) {
      const own = this.contactTreads.filter((i) => this.frameOf[this.mech.treads[i].body] === f);
      const track = own.length ? this.mech.treads[own[0]].track : undefined;
      if (track === undefined || !own.every((i) => this.mech.treads[i].track === track)) continue;
      this.contactTreads = this.contactTreads.filter((i) => !own.includes(i));
      lowest.delete(f);
      if (f === 0) this.fixedBody = 0;
      else this.stillFrames.add(f);
    }
    // (A train layout's ground stays the rail heads, as above.)
    this.groundY = head ?? (lowest.size ? (lowest.get(0) ?? Math.max(...lowest.values())) : null);
    // (Not on a train layout, whose cars stand on the rails.)
    this.slidersDown = (track ? [] : this.mech.sliders ?? []).flatMap((s) => {
      const f = this.frameOf[s.body];
      const height = s.center.y + s.radius;
      const stands = this.contactTreads.some((i) => this.frameOf[this.mech.treads[i].body] === f);
      return stands && Math.abs(height - lowest.get(f)!) < GROUND_TOLERANCE ? [{ ...s, height }] : [];
    });
  }

  // For each model that stands on one axle alone (its tyres on the ground all on one line, across the way they
  // roll, and no slider or hanging tyre that bears): one of those tyres. It is kept level as it is drawn, though
  // it would tip onto its tail or its nose, as a bike is kept upright as drawn though it would fall sideways: in
  // both, the hand that holds the real toy is left out. With weight the model would rest on a third point; which
  // way it tips is a matter for the dynamics, not for this. Without the rule a push tipped it about the axle
  // until something met the ground, the 8217 Wasp's tail rotor after 14 LDU.
  balances: number[] = [];
  private findBalances() {
    if (this.mech.track) return; // its rails hold the wheels
    this.balances = this.frames.flatMap((f) => {
      const on = this.contactTreads.filter((i) => this.frameOf[this.mech.treads[i].body] === f);
      if (on.length < 2 || this.slidersDown.some((s) => this.frameOf[s.body] === f)) return [];
      const { axis, center, body } = this.mech.treads[on[0]];
      const [from, along] = [center.clone().applyMatrix4(this.poses[body]), axis.clone().transformDirection(this.poses[body])];
      const onLine = on.every((i) => {
        const t = this.mech.treads[i];
        const off = t.center.clone().applyMatrix4(this.poses[t.body]).sub(from);
        return off.addScaledVector(along, -off.dot(along)).length() < GROUND_TOLERANCE;
      });
      return onLine ? [on[0]] : [];
    });
  }

  // Where a slider touches the ground, or is nearest it: straight below the middle of its round underside.
  sliderPoint(s: Slider): Vector3 {
    return s.center.clone().applyMatrix4(this.poses[s.body]).addScaledVector(DOWN, s.radius);
  }

  // What a model stands on: the tyres among `contacts` and its sliders, each with the height it is held at.
  private footing(f: number, contacts: number[]): { body: number; point: () => Vector3 | null; height: number }[] {
    return [
      ...contacts.map((i) => ({ body: this.mech.treads[i].body, point: () => this.contactPoint(i), height: this.contactHeights[i] })),
      ...this.slidersDown.filter((s) => this.frameOf[s.body] === f).map((s) => ({ body: s.body, point: () => this.sliderPoint(s), height: s.height })),
    ];
  }

  // A model standing on contacts that aren't a complete footing is tipped as one, before anything
  // moves, until they are (decision 430): about the line of its contacts (or the point, for one),
  // the way that brings its next tread down to the floor soonest, until that tread touches (to
  // within GROUND_TOLERANCE); then its footing is asked again. Complete is three contacts not on
  // one line, or, for a model whose treads all roll in one line (a bike), two in that line. A
  // model with no other tread to come down on stays as it stands, and so does one drawn touching
  // another model of its file, its support (see Mechanism.drawnOn). No constant: what touches is
  // what findGround says touches. Without masses, the way the next tread touches soonest stands for
  // the way the model's weight would tip it. A model drawn on one wheel (the 42058 Stunt Bike, in
  // a wheelie) is drawn standing on both, as the built model rests; the 42022 Hot Rod, on one rear
  // tyre (its others drawn 8 and 28 LDU up), tips onto its other rear tyre, then nose down onto
  // its fronts. The pose it settles in is where it starts, and where reset puts it.
  // A tyre that still hangs above the ground once its model has settled onto its footing (see
  // settleFooting), within HANGING_BEARS, on a body that has no complete footing of its own on the
  // tyres it carries, bears as if it were on the ground: it gets a contact at its own lowest point,
  // held at that height as every contact is (see contactHeights), with the rows a ground tyre has, in a
  // drag that rolls the model (see bearsNow).
  // Nothing is moved or drawn differently, and its rolling radius stays its own. The orchestrator's
  // rule of 2026-12-17: the 8063 Tractor's front tyres (45982, radius 102.3) hang 16 LDU because its
  // rear tyres (54120) are 118.4 on axles at the same height, as the booklet builds it, and the real
  // tractor stands nose-down on all four, its hitch's pins taking the slack. Hanging, the tractor
  // stood on its rear axle and the trailer's hitch and turned about the hitch: a ground wheel turned
  // once turned it 60.7 degrees, its trailer's tyres scrubbing 955 LDU (5.7 degrees and 100 LDU
  // bearing). The 42060 Roadwork Crew, standing on its arm's two small wheels with its own four 4 LDU
  // up, and the 42044 Display Team Jet, its nose wheel 1.2 LDU up, tipped over when pushed (42.3 and
  // 145.8 degrees, in Node; straight on, bearing). Only where the body carrying the tyre (the body its
  // own turns on) lacks a complete footing on the tyres it carries: the 42114's rear unit stands on
  // three of its four, the fourth 1.9 LDU up, and bearing too it jammed the unit (its push went 5 of
  // 300 LDU). Not a track (its run's ends hang by design), and whatever settleFooting's bears test
  // says: that test asks whether the model may be tipped onto a tyre, and this moves nothing (the
  // 42044's nose tyre, which it says can't bear, is what stops the tip). Reach as built: 9 tyres of the
  // 8063, 42060, 42044 and 9397 (npx tsx scripts/hanging-tyres.ts).
  private bearHangingTyres() {
    if (this.options.lifted) return;
    const added: number[] = [];
    const carrierOf = (k: number) => this.parentLink(this.mech.treads[k].body)?.parent ?? this.mech.treads[k].body;
    this.mech.treads.forEach((t, i) => {
      if (t.fixed || t.track !== undefined || this.contactTreads.includes(i)) return;
      // (On a track only train wheels and train motors bear, as in findGround.)
      if (this.mech.track && !['train wheel', 'train motor'].includes(this.mech.roles[t.part])) return;
      const ground = this.frameGrounds.get(this.frameOf[t.body]);
      const p = this.contactPoint(i);
      if (ground === undefined || !p) return;
      const gap = ground - p.y; // LDraw's y points down
      if (gap <= 0 || gap > HANGING_BEARS) return;
      const carrier = carrierOf(i);
      const carried = this.mech.treads.map((_, k) => k).filter((k) => carrierOf(k) === carrier);
      const at = carried.filter((k) => this.contactTreads.includes(k) && !added.includes(k)).map((k) => this.contactPoint(k)).filter((q): q is Vector3 => q !== null);
      if (at.length >= 3 && this.footingComplete(carried, at)) return;
      this.contactHeights[i] = p.y;
      this.contactTreads.push(i);
      added.push(i);
    });
    this.hangingBears = added;
  }
  // The treads bearHangingTyres made contacts of.
  hangingBears: number[] = [];

  private settleFooting() {
    if (this.options.lifted) return;
    const built = this.poses.map((pose) => pose.clone());
    for (const f of this.frames) {
      const ground = this.frameGrounds.get(f);
      if (ground === undefined || this.stillFrames.has(f) || (f === 0 && this.fixedBody === 0) || this.mech.drawnOn?.includes(f)) continue;
      const own = this.mech.treads.map((_, i) => i).filter((i) => this.frameOf[this.mech.treads[i].body] === f);
      // A tread whose contact lies, as built, within a loose part's box rests on that part (the 42058
      // Stunt Bike, drawn launching off its ramp, whose 11 parts read as loose): its model stands
      // on it, not on the floor, and is left as drawn (decision 433).
      // A loose part whose box holds the wheel's own middle is its tyre (the 42063's tyres read as
      // loose), not a thing it rests on.
      const within = (p: Vector3, min: Vector3, max: Vector3) => p.x >= min.x - GROUND_TOLERANCE && p.x <= max.x + GROUND_TOLERANCE && p.y >= min.y - GROUND_TOLERANCE && p.y <= max.y + GROUND_TOLERANCE && p.z >= min.z - GROUND_TOLERANCE && p.z <= max.z + GROUND_TOLERANCE;
      // A detached assembly (Mechanism.detached) is never a footing: the model settles on the floor
      // as if it weren't there (Erik, 2026-12-12: "truely detached assemblies"), and rolls.
      const detached = new Set(this.mech.detached ?? []);
      const onLoose = (this.mech.looseBoxes ?? []).filter((b) => !detached.has(b.part)).some(({ min, max }) => own.some((i) => {
        const p = this.contactTreads.includes(i) ? this.contactPoint(i) : null;
        const t = this.mech.treads[i];
        return p !== null && within(p, min, max) && !within(t.center.clone().applyMatrix4(this.poses[t.body]), min, max);
      }));
      if (onLoose) continue;
      // Drawn above the floor, on a detached assembly that reaches below its tyres (see findGround),
      // the model comes straight down onto the floor first; then it tips onto its footing as below.
      const lowestTread = Math.max(...own.map((i) => this.contactPoint(i)?.y ?? -Infinity));
      if (Number.isFinite(lowestTread) && ground - lowestTread > 1e-6) {
        const drop = new Matrix4().makeTranslation(0, ground - lowestTread, 0);
        for (const [root, pose] of this.rootPoses) if (this.modelOfRoot(root) === f) pose.premultiply(drop);
        this.updatePoses();
        // Where each tread now touches, as findGround keeps it: the roll holds each contact at its
        // height (a stale one, 1 LDU above the floor, left every roll of the 42080, 42082, 42094,
        // 42095 and 42121 not back).
        for (const i of own) {
          const p = this.contactPoint(i);
          if (!p) continue;
          this.contactHeights[i] = p.y;
          if (Math.abs(p.y - ground) < GROUND_TOLERANCE && !this.contactTreads.includes(i)) this.contactTreads.push(i);
        }
      }
      for (let round = 0; round < 4; round++) {
        // The footing is the contacts that bear (see bears): one that can't, the model doesn't stand
        // on. A model standing on none that bear (the 42060 Roadwork Crew, drawn on its arm's two
        // small wheels, its own wheels 4 LDU up) stays as it stands.
        const touching = own.filter((i) => this.contactTreads.includes(i) && this.bears(i));
        const at = this.footing(f, touching).map((x) => x.point()).filter((p): p is Vector3 => p !== null);
        if (touching.length === 0 || this.footingComplete(own, at)) break;
        const next = this.nextSupport(own.filter((i) => !this.contactTreads.includes(i) && this.bears(i)), at, ground);
        if (!next) break;
        // Tipped about the axis through `next.through`, a few times over: a tread's lowest point
        // moves round it as it tips, so the first turn leaves it a hair off the floor.
        for (let k = 0; k < 6; k++) {
          const p = this.contactPoint(next.tread);
          if (!p) break;
          const h = ground - p.y; // how far above the floor (LDraw's y points down)
          if (Math.abs(h) < 1e-9) break;
          const off = p.clone().sub(next.through);
          off.addScaledVector(next.axis, -off.dot(next.axis));
          const across = Math.hypot(off.x, off.z);
          if (across < 1e-9) break;
          const angle = Math.atan2(h, across);
          const turn = (sign: number) => new Matrix4().makeTranslation(next.through.x, next.through.y, next.through.z).multiply(new Matrix4().makeRotationAxis(next.axis, sign * angle)).multiply(new Matrix4().makeTranslation(-next.through.x, -next.through.y, -next.through.z));
          // The way that brings it to the floor.
          const [up, down] = [turn(1), turn(-1)];
          const tip = Math.abs(ground - p.clone().applyMatrix4(up).y) < Math.abs(ground - p.clone().applyMatrix4(down).y) ? up : down;
          for (const [root, pose] of this.rootPoses) if (this.modelOfRoot(root) === f) pose.premultiply(tip);
          this.updatePoses();
          // Its lowest tread back on the floor: turned about an axis that isn't their axles, the
          // treads' lowest points move round their circles, and the model sinks or rises a hair.
          const lowest = Math.max(...own.map((i) => this.contactPoint(i)?.y ?? -Infinity));
          if (Number.isFinite(lowest) && lowest !== ground) {
            const lift = new Matrix4().makeTranslation(0, ground - lowest, 0);
            for (const [root, pose] of this.rootPoses) if (this.modelOfRoot(root) === f) pose.premultiply(lift);
            this.updatePoses();
          }
        }
        // What touches now: the treads within GROUND_TOLERANCE of the floor, as posed.
        for (const i of own) {
          const p = this.contactPoint(i);
          if (!p) continue;
          this.contactHeights[i] = p.y;
          const on = Math.abs(p.y - ground) < GROUND_TOLERANCE;
          if (on && !this.contactTreads.includes(i)) this.contactTreads.push(i);
          if (!on) this.contactTreads = this.contactTreads.filter((c) => c !== i);
        }
      }
      this.hangHooks(f, built);
      for (const [root, pose] of this.rootPoses) if (this.modelOfRoot(root) === f) this.settledRoots.set(root, pose.clone());
    }
  }

  // A hook that hangs on a string of model `f` hangs as gravity has it once the model is settled
  // (decision 435): beneath what it hangs from as it hung as built, and as upright, not tipped with
  // the model. Tipped with it, the 9396 Helicopter's hook hung 3.52 degrees off plumb, swung plumb at
  // the first step, and every function counted it 1.61 LDU from where it started. Only a hook that
  // is a root of its own (one hanging on nothing but its string) is moved so; `built` is every
  // body's pose as built.
  private hangHooks(f: number, built: Matrix4[]) {
    for (const s of this.mech.strings ?? []) {
      const hook = s.hook?.body;
      if (hook === undefined || !this.rootPoses.has(hook) || this.frames.includes(hook) || this.modelOfRoot(hook) !== f) continue;
      const h = s.hook!.pulley + 1;
      const then = this.stringNow(s, (body) => built[body]).circles;
      const now = this.stringNow(s).circles;
      const target = hungFrom(now, h).add(then[h].center.clone().sub(hungFrom(then, h)));
      this.rootPoses.set(hook, new Matrix4().makeTranslation(target.sub(then[h].center)).multiply(built[hook]));
    }
    this.updatePoses();
  }

  // The model a root is tipped with (see settleFooting): its own, or, for a root that only slides or
  // swivels on another (see mounts), its mount's. A loose part riding on the 8245's second model,
  // its own root, was tipped with the first, and every function left it 5.43 LDU from where its
  // mount held it.
  // A root that hangs, by its joints and those of other such roots, on one model's bodies alone is
  // tipped with that model: the 8245's loose chain (b20 to b23), counted with the first model,
  // hangs by a ball on the second's b4, and tipped with the first it was 6 LDU from it, which every
  // function's first step closed (p130 strayed 4.63 LDU).
  private modelOfRoot(root: number): number {
    const mount = this.mounts.get(root);
    if (mount !== undefined) return this.modelOfRoot(this.rootOf(mount));
    const known = this.rootModels.get(root);
    if (known !== undefined) return known;
    const models = new Set<number>();
    const seen = new Set<number>([root]);
    const queue = [root];
    while (queue.length) {
      const body = queue.pop()!;
      for (const j of this.mech.joints) {
        const other = j.bodyA === body ? j.bodyB : j.bodyB === body ? j.bodyA : -1;
        if (other < 0 || seen.has(other)) continue;
        seen.add(other);
        const r = this.rootOf(other);
        if (this.frames.includes(r)) models.add(this.frameOf[r]);
        else queue.push(other);
      }
    }
    const [only] = models;
    const model = models.size === 1 && only !== undefined ? only : this.frameOf[root];
    this.rootModels.set(root, model);
    return model;
  }

  // The root of the tree a body turns in (itself, for a root).
  private rootOf(body: number): number {
    for (let link = this.parentLink(body); link; link = this.parentLink(body)) body = link.parent;
    return body;
  }

  // How settleFooting moved model `f` (a frame) onto its footing: the tip and the drop, as one
  // matrix (none if it wasn't moved).
  settlingOf(f: number): Matrix4 {
    for (const [root, pose] of this.settledRoots) if (this.modelOfRoot(root) === f) return pose.clone();
    return new Matrix4();
  }

  // Each body's pose with its model's settling (see settleFooting) taken back: where it would be
  // had its model stood as built, moved as it has since. A model worked out afresh is read from
  // these (the check, after a function's first steps shift a ring), so that it stands as the model
  // file draws it. While the check still took a string's path where the file draws it (until
  // load-model.ts's read moved the paths too, December 2026), read from where they stood settled, the
  // 9396 Helicopter, tipped 3.52 degrees onto its nose wheels, lost its winch's string, and the hook
  // hung fixed.
  unsettledPoses(): Matrix4[] {
    const undo = new Map<number, Matrix4>();
    return this.poses.map((pose, b) => {
      const f = this.modelOfRoot(this.rootOf(b));
      if (!undo.has(f)) {
        const frame = this.poses[f];
        undo.set(f, frame.clone().multiply(this.settlingOf(f).invert()).multiply(frame.clone().invert()));
      }
      return undo.get(f)!.clone().multiply(pose);
    });
  }

  // Whether contacts at `at` are a complete footing for a model with treads `own` (see settleFooting).
  private footingComplete(own: number[], at: Vector3[]): boolean {
    const line = lineFromAbove(at);
    if (!line) return true; // three or more, not on one line
    if (at.length < 2 || line.far <= GROUND_TOLERANCE) return false;
    // Two or more in a line: complete only for a model whose treads all roll in that line.
    const all = own.map((i) => this.contactPoint(i)).filter((p): p is Vector3 => p !== null);
    if (lineFromAbove(all) === null) return false;
    return own.every((i) => {
      const t = this.mech.treads[i];
      const forward = new Vector3().crossVectors(DOWN, t.axis.clone().transformDirection(this.poses[t.body]));
      return forward.lengthSq() > 0.25 && Math.abs(forward.normalize().dot(line.dir)) > Math.SQRT1_2;
    });
  }

  // The tread that the model, tipped about the line of its contacts (or their point), brings down to
  // the floor soonest, and the axis it's tipped about (horizontal, through `through`).
  // Whether a tread can bear its model (decision 435): no motion of the model against its frame
  // raises it while lowering none of the model's other treads, its springs holding their slides
  // and its steering held. A tread that can rise so bears nothing, and is no part of a footing nor
  // a support to settle onto: the 42060's two small wheels hang on a free arm (b20 on j22, on b21
  // on j23), which raises both together; settled onto them, the truck pitched about its front axle
  // as a wheel turned. A pair on a rocking axle bears: rocking raises one and lowers the other (the
  // 42114's rear half, the 8849's front axle). The steering is held as the springs are, each
  // tread's body kept from turning about the upright against its frame: a steered wheel bears
  // through its steering, but turned, a raked fork or a kingpin with caster lifts or lowers its
  // contact. A wheel's height is taken under its spin axis (its centre put on the axis of the
  // joint it turns on), so its spinning, which moves the point at its bottom where its centre sits
  // a hair off that axis, lifts nothing (the 8208's rear wheel). Worked out once for every tread,
  // where the model was built (before it's tipped), with no tread on the ground; a tread rises
  // freely if its rise isn't, to within rounding, a sum of the others' falls (Farkas: then every
  // motion that raises it lowers one of them).
  private bearing: boolean[] | null = null;
  private bears(i: number): boolean {
    if (!this.bearing) {
      const contacts = this.contactTreads;
      this.contactTreads = [];
      const basis = this.treeBasis();
      const slip: Slip<BodyRow> = { sideways: [], travel: [], lift: [], rise: [] };
      // Each tread's body kept from turning about the upright against its frame: its steering.
      const headings = this.mech.treads.map((tread) => {
        const row = new BodyRow(6 * this.bodyCount);
        const frame = this.frameOf[tread.body];
        for (let k = 0; k < 3; k++) {
          row.add(6 * tread.body + k, DOWN.getComponent(k));
          row.sub(6 * frame + k, DOWN.getComponent(k));
        }
        return row;
      });
      const rows = [...this.buildEquations(null, slip, true), ...this.springRows(), ...headings];
      const motions = nullSpace(inBasis(rows, basis), basis[0].length).map((z) => fromBasis(z, basis));
      this.contactTreads = contacts;
      // Where each tread's height is measured: its contact, moved by as much as its centre is off
      // the axis of the joint it turns on.
      const under = this.mech.treads.map((tread, k) => {
        const p = this.contactPoint(k);
        if (!p) return null;
        const link = this.parentLink(tread.body);
        const j = link ? this.mech.joints[link.joint] : null;
        if (!j || j.kind !== 'revolute') return p;
        const from = j.from.clone().applyMatrix4(this.poses[j.bodyA]);
        const dir = axisOf(j.from, j.to).transformDirection(this.poses[j.bodyA]);
        const centre = tread.center.clone().applyMatrix4(this.poses[tread.body]);
        const off = centre.clone().sub(from);
        const onAxis = from.addScaledVector(dir, off.dot(dir));
        return p.clone().add(onAxis.sub(centre));
      });
      // For each frame, its own motions (the frame still), and each tread's rise in each.
      const ownOf = new Map<number, number[][]>();
      const rise = this.mech.treads.map((tread, k) => {
        const frame = this.frameOf[tread.body];
        if (!ownOf.has(frame)) {
          const still = [0, 1, 2, 3, 4, 5].map((c) => motions.map((m) => m[6 * frame + c]));
          ownOf.set(frame, motions.length ? mixes(motions, nullSpace(still, motions.length)) : []);
        }
        const q = under[k];
        return q ? ownOf.get(frame)!.map((m) => -this.pointVelocity(m, tread.body, q).y) : [];
      });
      this.bearing = this.mech.treads.map((tread, k) => {
        const frame = this.frameOf[tread.body];
        const r = rise[k];
        if (tread.body === frame || r.length === 0 || Math.hypot(...r) < 1e-6) return true;
        const others = rise.filter((o, m) => m !== k && o.length === r.length && this.frameOf[this.mech.treads[m].body] === frame);
        return coneMiss(others, r) < 1e-6;
      });
    }
    return this.bearing[i];
  }

  private nextSupport(others: number[], at: Vector3[], ground: number): { tread: number; axis: Vector3; through: Vector3 } | null {
    const line = lineFromAbove(at);
    let best: { tread: number; axis: Vector3; through: Vector3; angle: number } | null = null;
    for (const i of others) {
      const q = this.contactPoint(i);
      if (!q) continue;
      const h = ground - q.y;
      let axis: Vector3;
      let through: Vector3;
      if (line && line.far > GROUND_TOLERANCE) {
        axis = line.dir.clone();
        through = new Vector3(line.a.x, ground, line.a.z);
      } else {
        const p = at[0];
        const d = new Vector3(q.x - p.x, 0, q.z - p.z);
        if (d.lengthSq() < 1e-12) continue;
        axis = new Vector3(-d.z, 0, d.x).normalize();
        through = new Vector3(p.x, ground, p.z);
      }
      const off = q.clone().sub(through);
      off.addScaledVector(axis, -off.dot(axis));
      const across = Math.hypot(off.x, off.z);
      if (across < 1e-9) continue;
      const angle = Math.atan2(h, across);
      if (!best || angle < best.angle) best = { tread: i, axis, through, angle };
    }
    return best;
  }

  private findMounts() {
    const others = new Map<number, number[]>(); // what else each slides on
    for (const root of this.rootPoses.keys()) {
      if (this.frames.includes(root)) continue;
      const own = this.mech.joints.filter((j) => j.bodyA === root || j.bodyB === root);
      const mounts = new Set(own.map((j) => (j.bodyA === root ? j.bodyB : j.bodyA)));
      const geared = this.mech.gears.some((g) => g.body === root) || this.mech.couplings.some((c) => c.bodyA === root || c.bodyB === root) || this.screwed(root);
      if (own.length > 0 && own.every((j) => (j.kind === 'slide' && !j.turns) || j.kind === 'ball') && mounts.size === 1 && !geared) this.mounts.set(root, [...mounts][0]);
      // Or that only slides along one line, turning or not, in the holes of one or more (a loose
      // axle, such as the one through the tops of the 8865 Test Car's cylinder banks), on the
      // first of those: left standing in the world, it would come out of them as the car rolls.
      else if (own.length > 0 && own.every((j) => j.kind === 'slide' && onOneLine(j, own[0])) && !geared) {
        this.mounts.set(root, [...mounts][0]);
        others.set(root, [...mounts].slice(1));
      }
    }
    // Two that slide on each other hang each on the other, round in a circle, and which model they are in could not be
    // told (see modelOfRoot): one of them hangs on something else it slides on, if there is any, or else on nothing. The
    // 855's pulley p503 and its axle, once the pulley is asked to slide along it, are held by nothing but their string.
    const roundFrom = (root: number): number[] => {
      const way: number[] = [];
      let at = root;
      for (; this.mounts.has(at) && !way.includes(at); at = this.rootOf(this.mounts.get(at)!)) way.push(at);
      return this.mounts.has(at) ? way.slice(way.indexOf(at)) : [];
    };
    for (const root of [...this.mounts.keys()]) {
      for (let round = roundFrom(root); round.length; round = roundFrom(root)) {
        const out = round.flatMap((b) => (others.get(b) ?? []).filter((on) => !round.includes(this.rootOf(on))).map((on) => [b, on] as const))[0];
        if (!out) this.mounts.delete(round[0]);
        else {
          this.mounts.set(out[0], out[1]);
          others.set(out[0], others.get(out[0])!.filter((on) => on !== out[1]));
        }
      }
    }
  }

  // A spanning tree over the turning joints, starting from the frame (body 0). Joints that
  // close a loop aren't in the tree, nor are slide and ball joints: closeLoops keeps those
  // together. A group the frame's tree doesn't reach is a tree of its own, and its root is
  // chosen by what holds the group, not by the bodies' numbers: first a body that slides on a
  // body already placed (an outrigger's beam in the chassis, so a drag of it slides it and
  // what hangs from it goes along), then one that hangs by a ball on one, then, held by
  // nothing, a body of what's left with no gear. Of several, the one with the most parts, the group's
  // main piece; only bodies alike in that are taken by number. Rooted at the lowest-numbered
  // body, the 8258 Crane Truck's outrigger had its 7L beam as the root and the bent beam that
  // slides in the chassis hanging from it by a hinge, so a drag of the bent beam spun it on
  // the hinge.
  // On a train layout, of several, a car's own body first (see carBodies in track.ts): the 7817's
  // crane, 1,004 parts of which 942 are its rope's segments, was the root of its car, the wagon
  // hanging from it by the turntable, so a press on the crane could not turn it there but pushed the
  // whole car, and left the hook behind (2026-12-20).
  //
  // The bodies that a freed pin holds together again (see holdAgain) are placed together, the first
  // one reached and then the others on it by their fast joints, before anything else that turns on
  // any of them: so they are one branch, whose first body stands for them all (see whole), and its
  // joints have no column (see makeBasis).
  private buildTree() {
    this.parentJoint = new Array(this.bodyCount).fill(-1);
    const held = this.mech.joints.some((j) => j.fast);
    const visited = new Array(this.bodyCount).fill(false);
    const grow = (start: number) => {
      this.rootPoses.set(start, new Matrix4());
      visited[start] = true;
      const queue: number[] = [];
      const turningOn = (body: number, fast: boolean) => {
        this.mech.joints.forEach((j, index) => {
          if (j.kind !== 'revolute' || !!j.fast !== fast) return;
          const other = j.bodyA === body ? j.bodyB : j.bodyB === body ? j.bodyA : -1;
          if (other >= 0 && !visited[other]) {
            visited[other] = true;
            this.parentJoint[other] = index;
            place(other);
          }
        });
      };
      const place = (body: number) => {
        queue.push(body);
        if (held) turningOn(body, true);
      };
      place(start);
      while (queue.length) {
        const body = queue.shift()!;
        this.order.push(body);
        turningOn(body, false);
      }
    };
    // The bodies not yet placed that a joint of this kind joins to one already placed.
    const heldBy = (kind: Joint['kind']) => {
      const held = new Set<number>();
      for (const j of this.mech.joints) {
        if (j.kind !== kind || visited[j.bodyA] === visited[j.bodyB]) continue;
        held.add(visited[j.bodyA] ? j.bodyB : j.bodyA);
      }
      return [...held];
    };
    const main = (bodies: number[]) => bodies.reduce((best, b) => (this.mech.bodies[b].parts.length > this.mech.bodies[best].parts.length || (this.mech.bodies[b].parts.length === this.mech.bodies[best].parts.length && b < best) ? b : best));
    const cars = this.mech.track ? carBodies(this.mech) : new Map<number, number>();
    const own = new Set(cars.values());
    // A train car that only its magnets couple to a car already placed starts at its own body too, not
    // at the magnet's holder: hung on its holder's hinge, a wagon passed for a part that turns, and a
    // press on its flap no longer asked for the pins that hold it (the 4563's).
    const carOf = cars.size ? trainCars(this.mech) : null;
    const carsOwn = (b: number) => {
      const body = carOf ? cars.get(carOf(b)) : undefined;
      return body === undefined || visited[body] ? b : body;
    };
    const mainOf = (bodies: number[]) => main(bodies.some((b) => own.has(b)) ? bodies.filter((b) => own.has(b)) : bodies);
    if (this.bodyCount > 0) grow(0);
    // Each further model's tree starts at its frame (see frames), as the main model's does.
    for (const f of this.frames) if (!visited[f]) grow(f);
    for (;;) {
      const left = visited.flatMap((v, b) => (v ? [] : [b]));
      if (!left.length) break;
      const slides = heldBy('slide');
      const balls = heldBy('ball').map(carsOwn);
      // Held by nothing (a grab hanging on a crane's string, a knob that only meshes): what
      // the turning parts turn on, a body with no gear, rather than a gear (the 42050 Drag
      // Racer's steering knob, a gear on a pin, turns on the pin).
      const geared = new Set(this.mech.gears.map((g) => g.body));
      const plain = left.filter((b) => !geared.has(b));
      grow(mainOf(slides.length ? slides : balls.length ? balls : plain.length ? plain : left));
    }
    for (const root of this.rootPoses.keys()) {
      this.rootColumn.set(root, this.columns);
      this.columns += 6;
    }
    this.jointColumn = this.mech.joints.map((_, j) => (this.inTree(j) ? this.columns++ : -1));
    this.fastColumns = new Set(this.mech.joints.flatMap((joint, j) => (joint.fast && this.inTree(j) ? [this.jointColumn[j]] : [])));
  }

  // An orthonormal basis for the motions the tree allows, as motion vectors: the rows of the
  // result are the motion vector's places (6 per body), its columns the basis vectors.
  //
  // Every motion that keeps the tree's joints together is the bodies turning and moving as the
  // root bodies and the tree's joint speeds say, so solving for those (one number per joint,
  // rather than six per body) gives the same answers from a far smaller system of equations,
  // with the tree's joints dropped from it. The basis is made orthonormal, so that the
  // smallest motion in its coordinates is the smallest motion of the bodies too.
  //
  // It depends only on where the bodies are, so it's kept until they move (see updatePoses):
  // a drag asks for the free motions many times over at one pose, holding different bodies.
  private treeBasis(): number[][] {
    // Closing the loops: every column, the free-parts rule's held joints' too (see closingLoops).
    if (this.closingLoops && this.droppedColumns.size) {
      if (this.wsActive && this.ws) return (this.basisCloseSmall ??= this.makeBasis(this.ws.columns));
      return (this.basisClose ??= this.makeBasis(null));
    }
    // A drag's working set (see Options.workingSet): only its columns, while a step is worked on it.
    // A search for a step's motion on the set takes the wider columns of ws.search (see makeWorkingSet).
    if (this.wsActive && this.ws && this.wsSearching && this.ws.search) return (this.basisSearch ??= this.makeBasis(this.ws.search));
    if (this.wsActive && this.ws) return (this.basisSmall ??= this.makeBasis(this.ws.columns));
    return (this.basis ??= this.makeBasis(null));
  }

  // The basis of treeBasis, of every column, or (`only`) of those columns alone: the same
  // arithmetic, each column made square to those of the bodies beyond it that are kept. Its
  // columns are kept in order, and the order deepest first (see leastSquares) in basisOrders.
  private makeBasis(only: Set<number> | null): number[][] {
    // Each body's motion, as a list of coordinates and what one unit of each does to it
    // (6 numbers: turning, then the velocity of the origin).
    const chains: { column: number; twist: number[] }[][] = [];
    for (const body of this.order) {
      const j = this.parentJoint[body];
      if (j < 0) {
        const first = this.rootColumn.get(body)!;
        chains[body] = Array.from({ length: 6 }, (_, k) => ({ column: first + k, twist: Array.from({ length: 6 }, (_, i) => (i === k ? 1 : 0)) }));
        continue;
      }
      // Turning about the joint's axis d through point c, at rate 1, bodyB relative to bodyA:
      // turn d, velocity of the origin c × d.
      const joint = this.mech.joints[j];
      const parent = joint.bodyA === body ? joint.bodyB : joint.bodyA;
      const d = axisOf(joint.from, joint.to).transformDirection(this.poses[joint.bodyA]);
      const c = joint.from.clone().applyMatrix4(this.poses[joint.bodyA]);
      const v = new Vector3().crossVectors(c, d);
      const sign = joint.bodyB === body ? 1 : -1;
      const twist = [d.x, d.y, d.z, v.x, v.y, v.z].map((x) => sign * x);
      chains[body] = [...chains[parent], { column: this.jointColumn[j], twist }];
    }
    // The columns of J, which turns coordinates into a motion vector, made orthonormal by
    // Gram-Schmidt, twice over for accuracy (some columns are nearly alike, such as two joints
    // on one axle). A joint's column moves only the bodies beyond the joint (its child body and
    // all that hangs on it), and a root's columns only the bodies of its tree. So, taken from
    // the deepest bodies up, each column need only be made square to the columns of the bodies
    // beyond it, and stays among those bodies: far less work than taking every column against
    // every other, for a basis with the same span. Plain loops: this runs every step.
    const n = 6 * this.bodyCount;
    const kept = (c: number) => (!only || only.has(c)) && !this.fastColumns.has(c) && !this.pinColumns.has(c) && (this.closingLoops || !this.droppedColumns.has(c));
    const columns: (Float64Array | undefined)[] = Array.from({ length: this.columns }, (_, c) => (kept(c) ? new Float64Array(n) : undefined));
    chains.forEach((chain, body) => {
      for (const { column, twist } of chain) {
        const col = columns[column];
        if (col) for (let k = 0; k < 6; k++) col[6 * body + k] = twist[k];
      }
    });
    const children: number[][] = Array.from({ length: this.bodyCount }, () => []);
    for (const body of this.order) {
      const link = this.parentLink(body);
      if (link) children[link.parent].push(body);
    }
    const ownColumns = (body: number): number[] => {
      const j = this.parentJoint[body];
      if (j >= 0) return kept(this.jointColumn[j]) ? [this.jointColumn[j]] : [];
      const first = this.rootColumn.get(body)!;
      return [first, first + 1, first + 2, first + 3, first + 4, first + 5].filter(kept);
    };
    const beyond: number[][] = []; // the bodies beyond each body, itself included
    const done: number[][] = []; // their columns, made orthonormal
    // Each column's places: those of the bodies beyond its own body, the only ones it moves (in
    // the same order as among a body further in's places, so leaving the rest out of a sum
    // leaves out only zeros).
    const placesOf: number[][] = [];
    const order: number[] = [];
    for (const body of [...this.order].reverse()) {
      beyond[body] = [body, ...children[body].flatMap((c) => beyond[c])];
      const places: number[] = [];
      for (const b of beyond[body]) for (let k = 0; k < 6; k++) places.push(6 * b + k);
      const others = children[body].flatMap((c) => done[c]);
      const own: number[] = [];
      for (const c of ownColumns(body)) {
        const u = columns[c]!;
        placesOf[c] = places;
        for (let pass = 0; pass < 2; pass++) {
          for (const b of [...others, ...own]) {
            const e = columns[b]!;
            const along = placesOf[b];
            let d = 0;
            for (const i of along) d += u[i] * e[i];
            for (const i of along) u[i] -= d * e[i];
          }
        }
        let length = 0;
        for (const i of places) length += u[i] * u[i];
        length = Math.sqrt(length);
        for (const i of places) u[i] /= length;
        own.push(c);
        order.push(c);
      }
      done[body] = [...others, ...own];
    }
    // Turned round: a row for each coordinate of the motion vector. Plain loops: the same numbers,
    // without a function call for each (this is worked out afresh in many rounds of a step).
    const list = columns.flatMap((col, c) => (col ? [c] : []));
    const place = new Map(list.map((c, p) => [c, p]));
    const basis: number[][] = [];
    for (let i = 0; i < n; i++) {
      const row = new Array<number>(list.length);
      for (let p = 0; p < list.length; p++) row[p] = columns[list[p]]![i];
      basis.push(row);
    }
    this.basisOrders.set(basis, order.map((c) => place.get(c)!));
    return basis;
  }

  // Works something out with the model moved across the ground (x and z) so that its frame is at
  // the origin, then moves it back. A motion is written as each body's turning and the velocity
  // of the point at the origin, so the further the model is from the origin, the more turning
  // weighs in the solver's sums against everything else, and the motions it picks would depend on
  // where the model is: the 956 Auto Chassis, steered and kept driving, picked a different line
  // round its circle once it had gone a few thousand LDU, and wandered off across the grid.
  // `work` gets functions that turn a motion worked out there into one where the model is, and
  // back. Within it, everything is near the origin, and calls within it work there too.
  private nearOrigin<T>(work: (toModel: (motion: number[]) => number[], fromModel: (motion: number[]) => number[]) => T): T {
    const at = new Vector3().setFromMatrixPosition(this.poses[0]).setY(0);
    if (this.nearOriginDepth > 0 || at.lengthSq() < EPSILON) return work((m) => m, (m) => m);
    const moveBy = (by: Vector3) => {
      const t = new Matrix4().makeTranslation(by.x, 0, by.z);
      for (const pose of this.rootPoses.values()) pose.premultiply(t);
      this.updatePoses();
    };
    // The velocity of the point at the origin, from that of the point `at`, there: v − w × at.
    const shifted = (motion: number[], sign: number) => {
      const out = motion.slice();
      for (let b = 0; b < this.bodyCount; b++) {
        const w = new Vector3(motion[6 * b], motion[6 * b + 1], motion[6 * b + 2]);
        const d = new Vector3().crossVectors(w, at).multiplyScalar(sign);
        out[6 * b + 3] -= d.x;
        out[6 * b + 4] -= d.y;
        out[6 * b + 5] -= d.z;
      }
      return out;
    };
    moveBy(at.clone().negate());
    this.movedBy = at.clone().negate();
    this.nearOriginDepth++;
    return withCleanUp(
      () => work((m) => shifted(m, 1), (m) => shifted(m, -1)),
      () => {
        this.nearOriginDepth--;
        this.movedBy = null;
      },
      () => moveBy(at),
    );
  }

  // Rebuilds every body's pose from the root poses and joint angles.
  updatePoses() {
    this.basis = null;
    this.basisClose = null;
    this.basisSmall = null;
    this.basisCloseSmall = null;
    this.basisSearch = null;
    for (const body of this.order) {
      const j = this.parentJoint[body];
      if (j < 0) {
        this.poses[body] = this.rootPoses.get(body)!.clone();
        continue;
      }
      const joint = this.mech.joints[j];
      const parent = joint.bodyA === body ? joint.bodyB : joint.bodyA;
      // The child turns about the joint axis, as it was at the start, relative to its parent.
      const angle = joint.bodyA === parent ? this.jointAngles[j] : -this.jointAngles[j];
      this.poses[body] = this.poses[parent].clone().multiply(rotationAbout(joint.from, axisOf(joint.from, joint.to), angle));
    }
  }

  // The body this body turns on (its parent in the tree) and the joint between them, or null
  // for a root body such as the frame.
  parentLink(body: number): { parent: number; joint: number } | null {
    const j = this.parentJoint[body];
    if (j < 0) return null;
    const joint = this.mech.joints[j];
    return { parent: joint.bodyA === body ? joint.bodyB : joint.bodyA, joint: j };
  }

  // The body that stands for `body` in a drag: itself, or where friction pins that were freed hold it
  // fast to others again (see holdAgain), the one of them that all of them move with.
  whole(body: number): number {
    for (let link = this.parentLink(body); link && this.mech.joints[link.joint].fast; link = this.parentLink(body)) body = link.parent;
    return body;
  }

  // The upright joint a tyre's wheel steers on, for a tyre on the ground (see tyres.ts): of the
  // turning joints on the tree's path from the tyre's body to its model's frame, the first whose
  // axis is within 45 degrees of upright (a kingpin, a fork's steering head, a swivelling leg),
  // with where its axis is now; null if there's none, or if the tyre's contact, `contact`, is
  // more than PIVOT_REACH ahead of or behind that axis, along `forward`, the way the tyre rolls
  // (its trail). Carried round the axis, the contact rolls along by its distance out to the side
  // of it, which the tyre turning on its axle takes up, and slides sideways by its trail.
  steeringPivot(tread: number, contact: Vector3, forward: Vector3): { joint: number; at: Vector3; axis: Vector3; body: number } | null {
    const upright = this.uprightJoint(tread);
    if (!upright) return null;
    const off = contact.clone().sub(upright.at);
    off.addScaledVector(upright.axis, -off.dot(upright.axis));
    return Math.abs(off.dot(forward)) <= PIVOT_REACH ? upright : null;
  }

  // Of the turning joints on the tree's path from a tread's body to its model's frame, the first
  // whose axis is within 45 degrees of upright, with where its axis is now and the body that turns
  // on it (see steeringPivot); or null if there's none.
  uprightJoint(tread: number): { joint: number; at: Vector3; axis: Vector3; body: number } | null {
    const t = this.mech.treads[tread];
    const frame = this.frameOf[t.body];
    let body = t.body;
    for (let n = 0; n < this.bodyCount && body !== frame; n++) {
      const link = this.parentLink(body);
      if (!link) return null;
      const j = this.mech.joints[link.joint];
      const axis = axisOf(j.from, j.to).transformDirection(this.poses[j.bodyA]);
      if (Math.abs(axis.dot(DOWN)) > Math.SQRT1_2) return { joint: link.joint, at: j.from.clone().applyMatrix4(this.poses[j.bodyA]), axis, body };
      body = link.parent;
    }
    return null;
  }


  // Whether the drag works `joint`, on which `body` turns: turns it, grabs that body, or drives the joint's
  // bodies through gears. A far tyre on that joint (see Slip.far) is then swung by the control, as the
  // function asks, not dragged sideways by a roll: the 42106's and 42060's trailers swung on their hitches,
  // and the 42080's front unit steered on its turntable by its gear, which with their tyres judged far could
  // only roll and stood still (the 42080's function 5 works to no).
  // Whether the drag rolls the model on its tyres: it turns a wheel on the ground, or drives one through
  // gears (a motor, a drive shaft), or turns no joint (a push of the body the model stands on, see
  // holdWhatTheDragDoesntNeed). Far tyres (see Slip.far) are judged only then: there the tyres' rolling is
  // what the drag is about. A drag that rolls nothing (a lever, a knob) and still moves the model on
  // its tyres does so only as least motion's last choice, and the far tyres made that choice a roll: the
  // 42049 Mining Loader's lever, pushed, swung its front unit on its pivot, the front tyres rolling
  // round, which turned the drive shaft through the pivot and the engine with it, 0.73 radian for each
  // LDU pushed, and it didn't come back (6.36 to 12.6 degrees, its crankshaft astray; gate 752).
  dragRolls(): boolean {
    const t = this.drag.turning;
    if (!t) return true;
    if (this.rollsAsked?.drag === this.drag && this.rollsAsked.turning === t) return this.rollsAsked.rolls;
    // The bodies that roll on the ground: a tyre's on it that isn't fixed to what carries it, or a
    // wheel's of a track whose run is on it. Turned or driven, not only carried: the 42044's landing gear
    // crank drives the leg its nose wheel turns on, which rolls nothing, and the 42078's trailer gear
    // turns on a frame whose fixed treads roll nothing either.
    const onGround = new Set(this.contactTreads.flatMap((i) => (this.mech.treads[i].track === undefined ? [] : [this.mech.treads[i].track])));
    const rollers = new Set(this.mech.treads.flatMap((tr, i) => ((this.contactTreads.includes(i) && !tr.fixed) || (tr.track !== undefined && onGround.has(tr.track)) ? [tr.body] : [])));
    // Through a differential too: its casing carries the satellites round, which turn its sides. gearedTo
    // stops at the casing, whose ring gear is driven but which meshes with nothing inside it: the 42114 6x6
    // Volvo Articulated Hauler's motor row (p427) and the 42099 4X4 X-treme Off-Roader's (p878) drive the
    // wheels only so, and were taken for drags that roll nothing.
    const reached = this.gearedTo(t.grabbed, true);
    for (let grew = true; grew; ) {
      grew = false;
      for (const d of this.mech.differentials ?? []) {
        if (!reached.has(d.casing) || d.satellites.every((b) => reached.has(b))) continue;
        for (const b of d.satellites) for (const c of this.gearedTo(b, true)) reached.add(c);
        grew = true;
      }
    }
    const rolls = [...reached].some((b) => rollers.has(b));
    this.rollsAsked = { drag: this.drag, turning: t, rolls };
    return rolls;
  }
  // The last drag dragRolls answered for, and its answer.
  private rollsAsked: { drag: Drag; turning: { grabbed: number; joint: number }; rolls: boolean } | null = null;

  // Whether contact `i` bears: every contact does, but a hanging tyre's (see bearHangingTyres) only in a
  // drag that rolls the model (see dragRolls). In any other drag it hangs as built, as it did before the
  // rule: bearing, it was rolled along the ground by what carries it, and didn't roll back to where it
  // was, the 42044 Display Team Jet's nose wheel (p106) 5.24 degrees round after its landing gear was
  // let down and up again, and the 42060 Roadwork Crew's wheel p200 astray after its arm's turn (gate 752).
  bearsNow(i: number): boolean {
    return !this.hangingBears.includes(i) || this.dragRolls();
  }

  dragWorks(joint: number, body: number): boolean {
    const t = this.drag.turning;
    if (!t) return false;
    if (t.joint === joint || t.grabbed === body) return true;
    const j = this.mech.joints[joint];
    const geared = this.gearedTo(t.grabbed, true);
    geared.delete(t.grabbed);
    return geared.has(j.bodyA) || geared.has(j.bodyB);
  }

  // Whether the drag works the car's steering, or rolls it: the part grabbed is one of its
  // steering bodies (see steeringBodies), or turns one through gears, or carries a tyre. Only then
  // does a steered tyre pivot on the ground (see steeringPivot and tyres.ts): a drag of anything
  // else (a trailer swinging on its hitch, a lever) keeps its tyres' grip as it was, else it may
  // steer the wheels to go where it couldn't (the 8049 Tractor with Log Loader, swung on its
  // hitch, slewed round on its steered front wheels and came back turned half round). Rolled by a
  // wheel, the same tractor and trailer need the front wheels to pivot as they go round (its
  // function 8, 11 LDU off there and back with it, 701 without).
  dragSteers(): boolean {
    const grabbed = this.drag.turning?.grabbed;
    if (grabbed === undefined || this.contactTreads.length === 0) return false;
    const steering = (this.drag.steering ??= this.steeringBodies());
    return steering.has(grabbed) || [...this.gearedTo(grabbed, true)].some((b) => steering.has(b)) || this.mech.treads.some((t) => t.body === grabbed);
  }

  // Whether a drag of `grabbed` works the steering: one of the bodies it turns through gears (see
  // gearedTo) is a steering body, or works one through links (see linkedToSteering). Asked for the steering
  // kept still (see leastTiers) and its input held in a roll (see steeringInput), not for a steered tyre's
  // pivoting on the ground (dragSteers goes by gears alone): pivoting for the 42122 Jeep Wrangler's knob,
  // whose steering goes only on play, its hubs turned 0.21 for each radian of the knob, not 0.95.
  private worksSteering(grabbed: number, steering: Set<number>): boolean {
    return [...this.gearedTo(grabbed, true)].some((b) => b !== grabbed && steering.has(b)) || this.linkedToSteering(grabbed, steering);
  }

  // Whether a body `grabbed` turns through gears works a steering body through links alone, and turning
  // `grabbed` turns the steering when nothing keeps it still. A link: a body with no gear and no tyre,
  // joined to just two others, neither of them a frame. The 42022 Hot Rod's knob turns a short arm through
  // its gears, whose steering link (p61) pushes an arm on the knuckle: taken for a drag that leaves the
  // steering alone, the steering was kept still (see leastTiers), and the arm on the knuckle, free on its
  // pin, swung 4.8 radians for each of the knob's, taking the link into the chassis: the knob's Play stalled
  // on its first frame in 59 starts of 120. The motion is asked because a chain of links alone also joins
  // what steers nothing: the 42004's exhaust stack to its articulated frame, the 8270's outriggers.
  // Not from a wheel, which rolls. Asked once for each body (see linkAsked), lifted or not as this is.
  linkedToSteering(grabbed: number, steering: Set<number>): boolean {
    const known = this.linkAsked.get(grabbed);
    if (known !== undefined) return known;
    const { joints, treads, gears } = this.mech;
    const tyred = new Set(treads.map((t) => t.body));
    const geared = this.gearedTo(grabbed, true);
    const gearOn = new Set(gears.map((g) => g.body));
    const standing = new Set([0, ...this.frames]);
    const joined = (b: number) => new Set(joints.flatMap((j) => (j.bodyA === b ? [j.bodyB] : j.bodyB === b ? [j.bodyA] : [])));
    const link = (b: number) => !geared.has(b) && !steering.has(b) && !standing.has(b) && !tyred.has(b) && !gearOn.has(b) && joined(b).size === 2;
    const chained = () => {
      for (const start of geared) {
        if (standing.has(start) || tyred.has(start)) continue;
        for (const first of joined(start)) {
          let [from, at] = [start, first];
          for (let n = 0; n < this.bodyCount && link(at); n++) [from, at] = [at, [...joined(at)].find((o) => o !== from)!];
          if (from !== start && steering.has(at)) return true;
        }
      }
      return false;
    };
    const turnsIt = () => {
      const joint = this.parentLink(grabbed)?.joint;
      if (joint === undefined) return false;
      const kin = new Kinematics(this.mech, this.options);
      kin.keptSteering = new Set();
      kin.linkAsked.set(grabbed, false);
      kin.holdWhatTheDragDoesntNeed(grabbed, () => kin.jointMotion(joint) !== null, joint);
      const z = kin.jointMotion(joint);
      const turned = z ? Math.abs(kin.jointRate(z, joint)) : 0;
      return turned > 0 && [...steering].some((b) => this.parentJoint[b] >= 0 && Math.abs(kin.jointRate(z!, this.parentJoint[b])) > LINK_STEERS * turned);
    };
    const works = steering.size > 0 && !steering.has(grabbed) && !tyred.has(grabbed) && chained() && turnsIt();
    this.linkAsked.set(grabbed, works);
    return works;
  }
  // What linkedToSteering answered, for each body asked.
  private linkAsked = new Map<number, boolean>();

  // A drag's steps that pivot a steered tyre on the ground about its steering axis (see
  // steeringPivot and tyres.ts): the most its contact was carried sideways and up or down, in LDU
  // for each radian of the dragged joint, and the tyre. The function check stores it with the
  // function's result and sets it back to null, so a result that leaned on the pivot shows it.
  pivoted: { slide: number; rise: number; tread: number } | null = null;
  // How far drags have gone on play (radians, or LDU for a push) since this was last set to 0: a
  // record for the check, as pivoted is.
  onPlay = 0;
  // With loopPlay: each joint that closes a loop, and how far it may open (see loopBudgets).
  private budgets: Map<number, number> | null = null;

  private notePivots(motion: number[]) {
    const joint = this.drag.turning?.joint;
    if (joint === undefined || !this.dragSteers()) return;
    const rate = Math.abs(this.jointRate(motion, joint));
    if (rate < EPSILON) return;
    for (const i of this.contactTreads) {
      const p = this.contactPoint(i);
      if (!p) continue;
      const t = this.mech.treads[i];
      const axis = t.axis.clone().transformDirection(this.poses[t.body]);
      const forward = new Vector3().crossVectors(DOWN, axis).normalize();
      const sideways = new Vector3().crossVectors(forward, DOWN).normalize();
      const pivot = this.steeringPivot(i, p, forward);
      if (!pivot) continue;
      const carried = new Vector3().crossVectors(pivot.axis, p.clone().sub(pivot.at)).multiplyScalar(this.jointRate(motion, pivot.joint) / rate);
      const [slide, rise] = [Math.abs(carried.dot(sideways)), Math.abs(carried.dot(DOWN))];
      if (Math.max(slide, rise) > 1e-3 && (!this.pivoted || Math.max(slide, rise) > Math.max(this.pivoted.slide, this.pivoted.rise))) this.pivoted = { slide, rise, tread: i };
    }
  }

  // What the shaft a body turns on turns in: up the tree from the body, past everything turning
  // on that same line (the shaft, and anything else on it), the first body that doesn't (a
  // differential's axle housing, round its half shafts), or a root (the frame).
  housing(body: number): number {
    const joint = this.mech.joints[this.parentJoint[body]];
    let at = this.whole(this.parentLink(body)!.parent);
    while (this.parentJoint[at] >= 0 && onOneLine(joint, this.mech.joints[this.parentJoint[at]])) at = this.whole(this.parentLink(at)!.parent);
    return at;
  }

  // Whether a joint is in the tree that places the bodies.
  inTree(joint: number): boolean {
    const j = this.mech.joints[joint];
    return this.parentJoint[j.bodyA] === joint || this.parentJoint[j.bodyB] === joint;
  }

  // Whether a joint is part of a closed loop of joints: its two bodies are joined some other
  // way too.
  private inLoop(joint: number): boolean {
    this.loopJoints ??= this.findLoopJoints();
    return this.loopJoints.has(joint);
  }

  // The bodies that are only pins: every joint they have turns on one line, and nothing turns
  // them (no gear, tyre or coupling), so how far they turn on it is anyone's guess (a crank pin
  // in a crankshaft's round holes, carrying connecting rods).
  private findPins(): Set<number> {
    const pins = new Set<number>();
    for (let body = 1; body < this.bodyCount; body++) {
      const joints = this.mech.joints.filter((j) => j.bodyA === body || j.bodyB === body);
      if (joints.length < 2 || joints.some((j) => j.kind !== 'revolute')) continue;
      if (this.mech.gears.some((g) => g.body === body) || this.mech.treads.some((t) => t.body === body) || this.mech.couplings.some((c) => c.bodyA === body || c.bodyB === body) || this.screwed(body)) continue;
      if (joints.every((j) => onOneLine(j, joints[0]))) pins.add(body);
    }
    return pins;
  }

  // The joints in closed loops of joints: all but the bridges, the joints whose bodies nothing
  // else joins. Found in one walk over the joints (Tarjan's): a joint from a body to one first
  // reached through it is a bridge if nothing reached from there leads back to before it. (Asking
  // of each joint whether a search round it gets from one body to the other takes minutes on a
  // model of thousands of bodies, the 42131 Cat D11 Bulldozer.)
  // `without`: joints left out of the walk, as if they weren't there (the slides a drive slides,
  // see slideDriveMotion); they are in no loop then.
  private findLoopJoints(without: Set<number> = new Set()): Set<number> {
    const joints = this.mech.joints;
    const ends: number[][] = Array.from({ length: this.bodyCount }, () => []); // the joints at each body
    joints.forEach((j, index) => {
      if (without.has(index)) return;
      ends[j.bodyA].push(index);
      if (j.bodyB !== j.bodyA) ends[j.bodyB].push(index);
    });
    const reached = new Array(this.bodyCount).fill(-1); // in what order each body was first reached
    const back = new Array(this.bodyCount).fill(-1); // the earliest body reachable from it, without going back the way it came
    const bridges = new Set<number>();
    let count = 0;
    for (let start = 0; start < this.bodyCount; start++) {
      if (reached[start] >= 0) continue;
      reached[start] = back[start] = count++;
      // The walk: each body, the joint it was reached by, and how many of its joints it has tried.
      const stack = [{ body: start, via: -1, next: 0 }];
      while (stack.length) {
        const top = stack[stack.length - 1];
        if (top.next < ends[top.body].length) {
          const index = ends[top.body][top.next++];
          if (index === top.via) continue;
          const j = joints[index];
          const other = j.bodyA === top.body ? j.bodyB : j.bodyA;
          if (reached[other] < 0) {
            reached[other] = back[other] = count++;
            stack.push({ body: other, via: index, next: 0 });
          } else {
            back[top.body] = Math.min(back[top.body], reached[other]);
          }
          continue;
        }
        stack.pop();
        const parent = stack[stack.length - 1];
        if (!parent) continue;
        back[parent.body] = Math.min(back[parent.body], back[top.body]);
        if (back[top.body] > reached[parent.body]) bridges.add(top.via);
      }
    }
    return new Set(joints.flatMap((_, index) => (bridges.has(index) ? [] : [index])));
  }

  // The bodies that can't move against the frame however the mechanism moves, holds and tyres
  // aside: the frame, and any held to it by a loop of joints that can't flex. The 858 V-6
  // engine's block is: its frame, the body with the most structure parts, is one of its
  // cylinder banks, and the block hangs between the two banks, which an axle across their tops
  // holds in a V. Worked out once, from the joints alone.
  private fixedToFrame(): Set<number> {
    if (this.framed) return this.framed;
    const holds = { frozen: this.frozen, fixedBody: this.fixedBody };
    const drag = { held: this.drag.held, heldToFrame: this.drag.heldToFrame, wormJoints: this.drag.wormJoints };
    this.frozen = new Set();
    this.drag.held = new Set();
    this.drag.heldToFrame = new Set();
    this.drag.wormJoints = new Set();
    this.fixedBody = -1;
    const basis = this.treeBasis();
    const slip: Slip<BodyRow> = { sideways: [], travel: [], lift: [], rise: [] }; // tyre rows go here, not into the equations
    const motions = nullSpace(inBasis(this.buildEquations(null, slip, true), basis), basis[0].length).map((z) => fromBasis(z, basis));
    Object.assign(this, holds);
    Object.assign(this.drag, drag);
    this.framed = new Set();
    for (let body = 0; body < this.bodyCount; body++) {
      if (motions.every((m) => [0, 1, 2, 3, 4, 5].every((k) => Math.abs(m[6 * body + k] - m[k]) < RANK_TOLERANCE))) this.framed.add(body);
    }
    return this.framed;
  }

  // Whether a body turns like a knob: on a joint whose axis stays put in what it's mounted on
  // (a gear, a crank, a wheel), rather than turning and travelling at once as part of a loop
  // (a connecting rod, the middle beam of a linkage). Drags turn the first kind and push the rest.
  // A body in a loop turns like a knob if what it's mounted on can't move against the frame (see
  // fixedToFrame). It still does otherwise if all its joints are turning ones on one axis: a
  // shaft held in several places (a crane's winch drum, whose axle also passes through bricks
  // pinned to the cab; the axle at the top of its boom, which drives the boom's luffing), not a
  // link pinned at two (a connecting rod).
  // Whether a body that a drag would push (it hangs on a hinge, but doesn't turn like a knob) can't
  // start a push by any of `points` (on the body as built): its hinge has no exact motion, nothing
  // held (play is a drag's last resort, after friction pins), or turns only by swinging the rest of
  // the model round it, moving none of the points. The check and the viewer both ask this, so that
  // they free pins for the same pushes (decision 141 of 2026-11-17: the 41999 Crawler's body
  // shell, whose hinge swings the model round it until friction pins are freed, and which the
  // viewer pushed nowhere instead).
  hingeStuck(body: number, points: Vector3[]): boolean {
    const link = this.parentLink(body);
    if (link === null || this.mech.joints[link.joint].kind !== 'revolute' || this.turnsLikeAKnob(body)) return false;
    const motion = this.jointMotion(link.joint, false);
    return motion === null || points.every((p) => this.pointVelocity(motion, body, p.clone().applyMatrix4(this.poses[body])).length() < 1e-6);
  }

  // Whether a drag of `body` on its joint, with its holds chosen as a drag's are (see
  // holdWhatTheDragDoesntNeed), has a motion: an exact one, or with `play`, one on play too (see
  // Options.loopPlay) that a step can be taken on. The check and the viewer both ask this, so that they free pins for the same
  // drags (decision 139 of 2026-11-17). The holds are let go after, unless `keep` (the viewer's
  // drag goes on with them).
  dragMoves(body: number, play: boolean, keep = false): boolean {
    const link = this.parentLink(body);
    if (this.frames.includes(body) || !link) return false;
    this.holdWhatTheDragDoesntNeed(body, () => this.jointMotion(link.joint, false) !== null, link.joint);
    let moves = this.jointMotion(link.joint, false) !== null;
    // A motion on play counts only where a step can be taken on it, one way or the other: a play
    // motion that no step can follow moves nothing (decision 155 of 2026-11-17: the 8272
    // Snowmobile's ski, lifted, had one, and a drag of it went nowhere). The step is undone, and
    // with it what a turn leaves behind (where it last stopped at a dead point, its last step).
    if (!moves && play && this.jointMotion(link.joint, true) !== null) {
      moves = this.stepGoes(link.joint, 1) || this.stepGoes(link.joint, -1);
      // The step may have chosen the holds afresh: chosen again as at the start, for a drag that
      // goes on with them.
      this.letGoAfterDrag();
      this.holdWhatTheDragDoesntNeed(body, () => this.jointMotion(link.joint, false) !== null, link.joint);
    }
    if (!keep) this.letGoAfterDrag();
    return moves;
  }

  // Whether one step of a turn of the joint the way `way` (1 or -1) goes at all, with the drag's holds as
  // they are. The step is undone, and with it what a turn leaves behind.
  private stepGoes(joint: number, way: number): boolean {
    const before = this.snapshot();
    const [deadPoint, lastStep, onPlay] = [this.deadPoint, this.lastStep, this.onPlay];
    const went = this.turnJointPlain(joint, way * MAX_TURN_STEP);
    this.restore(before);
    [this.deadPoint, this.lastStep, this.onPlay] = [deadPoint, lastStep, onPlay];
    return Math.abs(went) > 1e-9;
  }

  // Whether the joint takes a step on play, asked by a press that is about to refuse its part as locked. Less
  // than dragMoves asks, to bound the time a refused press takes (dragMoves takes 2.5 s on the 9397's p463):
  // with the holds the drag has, and one way only, the other way only where the first met an end of travel (the
  // 8258's p1221 and p1260 stand at one). So it says no to a part at a dead point that goes the other way,
  // where dragMoves says yes: the 42024's p708, the 42066's p498 and the 42068's p1001.
  // Asked on a copy of the drag, for a step may change what the drag holds and has found, or begin it again.
  stepsOnPlay(joint: number): boolean {
    const { drag, ws } = this;
    const found = this.stepState();
    this.drag = drag.copy();
    if (ws?.drag === drag) this.ws = { ...ws, drag: this.drag };
    return withCleanUp(
      () => this.jointMotion(joint, true) !== null && (this.stepGoes(joint, 1) || (this.endReached && this.stepGoes(joint, -1))),
      () => {
        [this.drag, this.ws, this.lastSearch] = [drag, ws, null];
        this.syncHeldColumns();
      },
      () => this.restoreStepState(found),
    );
  }

  turnsLikeAKnob(body: number): boolean {
    const link = this.parentLink(body);
    if (!link) return false;
    if (this.parentJoint[this.whole(link.parent)] < 0 || !this.inLoop(link.joint) || this.fixedToFrame().has(link.parent)) return true;
    const own = this.mech.joints[link.joint];
    const d = axisOf(own.from, own.to);
    return this.mech.joints.every((j) => {
      if (j.fast || (this.whole(j.bodyA) !== body && this.whole(j.bodyB) !== body)) return true;
      // A slide along the knob's own axis (a knob's shaft that may also slide in its hole) counts as a
      // revolute on that axis does.
      if ((j.kind !== 'revolute' && j.kind !== 'slide') || new Vector3().crossVectors(d, axisOf(j.from, j.to)).length() > 0.01) return false;
      const off = new Vector3().subVectors(j.from, own.from);
      return off.addScaledVector(d, -off.dot(d)).length() < 1;
    });
  }

  // How far a slide joint's bodyB has slid along it, relative to bodyA, since the start, in LDU.
  slideOffset(joint: number): number {
    const j = this.mech.joints[joint];
    const onA = j.from.clone().applyMatrix4(this.poses[j.bodyA]);
    const onB = j.from.clone().applyMatrix4(this.poses[j.bodyB]);
    return onB.sub(onA).dot(axisOf(j.from, j.to).transformDirection(this.poses[j.bodyA]));
  }

  // Two parts that have gone past the end of their travel, or null if none have: a slide
  // joint slid past either end (a plate run off its row of tiles), or a gear run off the end of
  // a rack's teeth.
  // A settling step doesn't count a slide that was past its end before it and is no further now (see pastBefore).
  atLimit(): [number, number] | null {
    for (let j = 0; j < this.mech.joints.length; j++) {
      const { range, sliding, turnStops, stopParts } = this.mech.joints[j];
      // A turning joint past one of its stops (a valve's lever, see leverStops).
      if (turnStops && stopParts) {
        const turn = this.revoluteTurn(j);
        if (turn < turnStops[0] - TURN_STOP_TOLERANCE || turn > turnStops[1] + TURN_STOP_TOLERANCE) return stopParts;
      }
      if (!range || !sliding) continue;
      const offset = this.slideOffset(j);
      if ((offset < range[0] - LIMIT_TOLERANCE || offset > range[1] + LIMIT_TOLERANCE) && !this.noFurther(j)) return sliding;
    }
    // A gear on a rack (or on a row of racks): where it touches must be within the teeth of one of
    // them. But a rack goes on while any gear is still on the teeth of its body: the 8466 4x4
    // Off-Roader's steering rack has four gears side by side, the outer two 70 LDU either side of the
    // middle of its 144 LDU of teeth, and those two stopped it after 2 LDU each way.
    const nearest = new Map<number, { parts: [number, number]; racks: number[]; onTeeth: boolean }>(); // by gear
    const engaged = new Set<number>(); // the bodies with a gear on their teeth
    for (const mesh of this.mech.meshes) {
      if (mesh.kind !== 'rack') continue;
      const contact = meshContact(this, mesh)!;
      const rack = contact.b;
      const middle = rack.center.clone().applyMatrix4(this.poses[rack.body]);
      const along = Math.abs(new Vector3().subVectors(contact.pitchPoint, middle).dot(contact.across));
      const g = nearest.get(mesh.gearA) ?? { parts: [contact.a.part, rack.part], racks: [], onTeeth: false };
      nearest.set(mesh.gearA, g);
      g.racks.push(rack.body);
      if (along > rack.length / 2 + 1e-9) continue;
      g.onTeeth = true;
      engaged.add(rack.body);
    }
    for (const g of nearest.values()) if (!g.onTeeth && !g.racks.some((r) => engaged.has(r))) return g.parts;
    // An arm's end caught between two walls that has gone past the end of one: it no longer pushes them.
    for (const { arm, rods, parts, walls, at, ends } of this.mech.caught ?? []) {
      const past = rods.findIndex((rod) => {
        const gone = at.clone().applyMatrix4(this.poses[arm]).applyMatrix4(this.poses[rod].clone().invert()).sub(at);
        return ends.some(({ dir, from, to }) => gone.dot(dir) < from - LIMIT_TOLERANCE || gone.dot(dir) > to + LIMIT_TOLERANCE);
      });
      if (past >= 0) return [parts[0], walls[past]];
    }
    return null;
  }

  // Asked where a step has gone past an end of travel: gives, once the step is undone, the share of it that brings the
  // first slide or lever it took past an end just to that end. Null where that isn't what atLimit found, or can't be
  // told so (a gear off its rack).
  private endPassed(): (() => number | null) | null {
    const past: { at: () => number; end: number; now: number }[] = [];
    const slides: number[] = [];
    this.mech.joints.forEach(({ range, sliding, turnStops, stopParts }, j) => {
      const look = (at: () => number, [low, high]: [number, number], slack: number) => {
        const now = at();
        if (now < low - slack || now > high + slack) past.push({ at, end: now < low ? low - slack : high + slack, now });
      };
      if (turnStops && stopParts) look(() => this.revoluteTurn(j), turnStops, TURN_STOP_TOLERANCE);
      const before = past.length;
      if (range && sliding && !this.noFurther(j)) look(() => this.slideOffset(j), range, LIMIT_TOLERANCE);
      if (past.length > before) slides.push(j);
    });
    if (!past.length) return null;
    this.stoppedBy = slides.length === past.length ? slides : null;
    return () => {
      const shares = past.map(({ at, end, now }) => (end - at()) / (now - at()));
      return shares.every((x) => x >= 0 && x <= 1) ? Math.min(...shares) : null;
    };
  }

  // The point on a joint's axis nearest to `p`, where the joint is now.
  nearestOnAxis(joint: number, p: Vector3): Vector3 {
    const j = this.mech.joints[joint];
    const pose = this.poses[j.bodyA];
    const from = j.from.clone().applyMatrix4(pose);
    const d = axisOf(j.from, j.to).transformDirection(pose);
    return from.addScaledVector(d, new Vector3().subVectors(p, from).dot(d));
  }

  // A joint's axis where it is now: a point on it and its direction (bodyB turns about it
  // relative to bodyA by the right-hand rule).
  jointAxisNow(joint: number): { point: Vector3; dir: Vector3 } {
    const j = this.mech.joints[joint];
    const pose = this.poses[j.bodyA];
    return { point: j.from.clone().applyMatrix4(pose), dir: axisOf(j.from, j.to).transformDirection(pose) };
  }

  // The ground a body stands over: its own model's (see frameGrounds), or where that model has no
  // tyres, the main model's (groundY); null with no ground at all (a lifted model). Two models in
  // one file may stand at different heights: tested against the main model's ground, the 42055's
  // mine truck, 170 LDU below the excavator's, had its dump body stopped by a floor through it.
  groundOf(body: number): number | null {
    if (this.groundY === null) return null;
    return this.frameGrounds.get(this.frameOf[body]) ?? this.groundY;
  }

  // Whether every tyre the model stands on is still at the ground, to within `by` LDU, as the model is
  // posed: a tyre raised off it (the 851's harrow, on its hitch) still counts as standing, and the first
  // step after would tip the whole model to bring it down again.
  standsOnItsTyres(by: number): boolean {
    return this.contactTreads.every((i) => {
      const p = this.contactPoint(i);
      return !p || Math.abs(p.y - this.contactHeights[i]) <= by;
    });
  }

  // Whether the frame is kept still (the model has no tyres on the ground).
  frameFixed(): boolean {
    return this.fixedBody >= 0;
  }

  // The ground body (decision 717): the body the main model stands on, where that isn't its frame.
  // The frame is the body with the most structure parts; on a machine that slews, that is the
  // superstructure, while the undercarriage rests on the ground under it. Held still, the frame let
  // the undercarriage swing round on the ground as the superstructure slewed (the 42006 Excavator's
  // tracks, the 42053 Volvo EW160E's tyres, scrubbing). The ground body is the body nearest the
  // contacts through which every way, by the joints, from the frame to each tread on the ground
  // passes: a body between them, not a set number, so an articulated machine, whose front and rear
  // stand on wheels on both halves, keeps its frame. Only for a model standing on three or more
  // contacts, and a body with structure parts (not a wheel or an axle, where the footing is read in
  // part). 0, the frame, where there is no such body. Worked out once, as the model is built, from
  // its footing then: asked first during a drag, it was asked while the drag's holds were chosen,
  // with fewer contacts, and came out as the frame for good.
  groundBody(): number {
    return this.groundBodyKnown;
  }
  private groundBodyKnown = 0;
  private findGroundBody(): number {
    const onGround = [...new Set(this.contactTreads.filter((i) => this.frameOf[this.mech.treads[i].body] === 0).map((i) => this.mech.treads[i].body))];
    if (this.contactTreads.filter((i) => this.frameOf[this.mech.treads[i].body] === 0).length < 3 || onGround.includes(0)) return 0;
    // The bodies above each contact in the tree: a body every way passes through is on each of these.
    const chain = (b: number) => {
      const c = [b];
      for (let link = this.parentLink(b); link; link = this.parentLink(link.parent)) c.push(link.parent);
      return c;
    };
    const chains = onGround.map(chain);
    const common = chains[0].filter((b) => b !== 0 && chains.every((c) => c.includes(b)));
    const next = new Map<number, number[]>();
    for (const j of this.mech.joints) {
      next.set(j.bodyA, [...(next.get(j.bodyA) ?? []), j.bodyB]);
      next.set(j.bodyB, [...(next.get(j.bodyB) ?? []), j.bodyA]);
    }
    // Whether, without body `x`, the frame reaches any of the contacts (but `x`, where it is one).
    const reachesWithout = (x: number) => {
      const seen = new Set([0, x]);
      const todo = [0];
      while (todo.length) {
        for (const n of next.get(todo.pop()!) ?? []) {
          if (seen.has(n)) continue;
          if (onGround.includes(n)) return true;
          seen.add(n);
          todo.push(n);
        }
      }
      return false;
    };
    // Nearest the contacts first.
    const ground = common.find((b) => this.mech.bodies[b].parts.some((p) => this.mech.roles[p] === 'structure') && !reachesWithout(b)) ?? 0;
    // Not an articulated machine: one where an upright joint below that body carries two or more of
    // its contacts (the 42080 Forest Machine's rear unit, on its steering turntable), whose two halves
    // both stand on the ground; read as standing on its front half, a wheel rolled and back left it
    // bent. A steering knuckle carries one wheel.
    const upright = (j: number) => Math.abs(this.mech.joints[j].to.clone().sub(this.mech.joints[j].from).normalize().y) > 0.9;
    const carries = new Map<number, number>();
    for (const c of chains) {
      for (let k = 0; k + 1 < c.length && c[k] !== ground; k++) {
        const j = this.parentLink(c[k])!.joint;
        if (this.mech.joints[j].kind === 'revolute' && upright(j)) carries.set(j, (carries.get(j) ?? 0) + 1);
      }
    }
    return [...carries.values()].some((n) => n >= 2) ? 0 : ground;
  }

  // What a body's motions are taken against: its model's frame, or for the main model standing on
  // a ground body (see groundBody), that body.
  standingBody(body: number): number {
    return this.frameOf[body] === 0 ? this.groundBody() : this.frameOf[body];
  }

  // Freezing a body: a body that turns on a joint stops turning on it; a root body (the
  // frame) stops moving altogether. Everything else moves only in ways that allow that.
  toggleFreeze(body: number) {
    if (this.frozen.has(body)) this.frozen.delete(body);
    else this.frozen.add(body);
  }

  isFrozen(body: number): boolean {
    return this.frozen.has(body);
  }

  frozenBodies(): number[] {
    return [...this.frozen];
  }

  unfreezeAll() {
    this.frozen.clear();
  }

  // Before a drag: holds still everything the drag doesn't need to move, so that pushing a
  // car leaves its steering alone and turning its steering wheel leaves the car where it is.
  // Tries holding each body that turns on a joint, those on friction pins first, then the
  // deepest in the mechanism (a planet gear before its differential), and keeps each hold for
  // which `stillPossible` says the drag
  // can still happen. `grabbed` is never held, and nor are wheels with tyres: rolling is their
  // job (holding one front wheel would let the car pivot round it while the steering moves).
  // These holds last only for the drag, and are separate from the bodies the user freezes.
  //
  // Worms lock: a worm gear can't be driven from its gear. So first, any worm the drag would
  // drive from its gear's side is held still. Returns true if that was needed, so the caller
  // can say why a part won't move.
  //
  // A drag that turns a joint passes it as `joint`: then each hold is tried with a quick test
  // (see quickTest), and only the holds it ends up with are checked with `stillPossible`. If
  // they leave the drag impossible after all, as many of them are kept as it allows.
  //
  // While they're chosen, the tyres may scrub only as much as the drag needs with nothing held
  // but the car's steering (and the usual USUAL_SCRUB): a model allowed more scrub would
  // otherwise keep holds it can scrub its way past (the Ackermann car's differential, its tyres
  // scrubbing round a bend rather than its rear wheels turning at different speeds).
  // Holds nothing more where its sums meet a value that is not finite (see refuseNotFinite).
  holdWhatTheDragDoesntNeed(grabbed: number, stillPossible: () => boolean, joint = -1): boolean {
    try {
      return this.holdWhatTheDragDoesntNeedWhole(grabbed, stillPossible, joint);
    } catch (err) {
      if (!(err instanceof NotFinite)) throw err;
      this.refuseNotFinite(err);
      return false;
    }
  }

  private holdWhatTheDragDoesntNeedWhole(grabbed: number, stillPossible: () => boolean, joint: number): boolean {
    // Each loose pin turns with what it hangs on, but one the hand itself has hold of, or one frozen.
    this.drag.loosePins = (this.options.loosePins && !this.drag.pinsLetGo ? this.mech.loosePins ?? [] : []).filter((b) => b !== grabbed && !this.drag.together.includes(b) && !this.frozen.has(b));
    this.syncHeldColumns();
    // Least motion for a push (see Options.leastPush): a push of a part that hangs on a turning
    // joint is held as a drag that turns that joint, and its steps are chosen by the tiers.
    // Not a train car's own body on its track (see carBody in track.ts): the viewer's drag pushes it
    // by the free push (freePushStep in interaction.ts), not by the tiers, and held so it held only
    // worms and what stands alone, leaving its free hinges to tiers that never came: a dangling
    // magnet, a coupling or a hinged seat swung 60 to 100 degrees as the push mixed their swing in,
    // into the car (the 10001's and 4558's front magnet into the motor, the 7722's coupling and
    // seat; the long drag of the train check, 2026-12-12). Held as any other push is, they stay.
    // Not the body a model stands on, on the ground: pushed, it rolls the model (see rollsAlong in
    // push.ts); held as a turn of its hinge, the 8273's chassis turned on it and went 41 LDU of a
    // stroke's 200 (the locomotion gate of 2026-12-14).
    const rolling = this.contactTreads.length > 0 && !this.options.lifted && grabbed === this.standingBody(0);
    if (joint < 0 && this.options.leastPush && this.options.leastMotion && !rolling && !carBody(this.mech, grabbed)) {
      const link = this.parentLink(grabbed);
      if (link && this.mech.joints[link.joint].kind === 'revolute') joint = link.joint;
    }
    // Not within a turn, which chooses holds afresh where it is stuck (see turnJointNearOrigin).
    if (joint >= 0 && !this.wsActive && this.turnWay === 0 && this.loneFor(grabbed, joint)) return this.loneGrab(grabbed, joint, stillPossible);
    this.pushedToRoll = rolling && joint < 0;
    try {
      return this.holdsToday(grabbed, stillPossible, joint);
    } finally {
      this.pushedToRoll = false;
    }
  }

  // Set while a press on the body a model stands on, on the ground, chooses its holds (see
  // holdTrackFrames).
  private pushedToRoll = false;

  // A push that rolls the model holds each track's frame against the model's frame, where the push
  // can still go so: a body whose every tread is the end of a track's run on what carries it (see
  // Tread.roll), on a pivot. Taken for a wheel, it was never held (see chooseHolds), and the 42038's
  // two track units off the ground swung on their pivots as the push went back, till a sprocket met
  // the ground 26 LDU on (the locomotion gate of 2026-12-14). Held as other bodies are, against what
  // they turn on, they turned with it: their pivots are their drive hubs' axles, which turn as the
  // model rolls, and both ways met the ground. Held against the frame, it goes 467 LDU back, 334 on.
  private holdTrackFrames(stillPossible: () => boolean) {
    const runs = new Map<number, boolean>();
    for (const t of this.mech.treads) runs.set(t.body, (runs.get(t.body) ?? true) && t.roll !== undefined);
    for (const [body, all] of runs) {
      if (!all || this.parentJoint[body] < 0 || this.mech.joints[this.parentJoint[body]].fast || this.frozen.has(body) || this.drag.held.has(body) || this.drag.heldToFrame.has(body)) continue;
      this.drag.heldToFrame.add(body);
      if (!stillPossible()) this.drag.heldToFrame.delete(body);
    }
  }

  // And the body pushed, where it isn't its model's frame (a superstructure slewing over it, see
  // groundBody), against the frame, where the push can still go so: neither can be held against its
  // parent as other bodies are (the body pushed is what the drag moves, the frame has no parent),
  // so the turntable between them stayed free, the push's mix of free motions turned it, and the
  // 8270's superstructure went 567 LDU where its chassis went 368 (the locomotion gate of
  // 2026-12-14).
  private holdStandingOnFrame(grabbed: number, stillPossible: () => boolean) {
    if (this.parentJoint[grabbed] < 0 || this.frozen.has(grabbed) || this.drag.held.has(grabbed) || this.drag.heldToFrame.has(grabbed)) return;
    this.drag.heldToFrame.add(grabbed);
    if (!stillPossible()) this.drag.heldToFrame.delete(grabbed);
  }

  // And each root that hangs on nothing but its string, or on nothing, carried with what it hangs
  // from (the body before its pulley on the string) or its model's frame, where the push can still go
  // so: joined to the model by no joint, it had no motion with it, and stayed where it was. The
  // 7817's hook block (body 23, on its crane's string over the jib's pulley) stayed as the wagon was
  // pushed, and the string drew the crane round on its turntable, 1,001 of its parts 210 LDU off;
  // the 42064's two buoys (bodies 102, 103) stayed as the ship went 248 LDU (the locomotion gate of
  // 2026-12-14). Not a loose part, which lies where it lies.
  private holdRootsCarried(stillPossible: () => boolean) {
    for (const root of this.rootPoses.keys()) {
      const by = this.carrierOf(root);
      if (by === null || by === root || this.frozen.has(root) || this.drag.held.has(root)) continue;
      this.drag.held.add(root);
      this.drag.carried.set(root, by);
      if (stillPossible()) continue;
      this.drag.held.delete(root);
      this.drag.carried.delete(root);
    }
  }

  // What carries a root joined to the model by no joint (see holdRootsCarried): a hook, the body it
  // hangs from on its string; else its model's frame. Null for a frame, a mount's rider, a loose part,
  // and a body anything else ties: a joint, a universal joint's coupling (its end turns with its
  // shaft: carried, the 8466's and 42064's drive shafts would be held), a gear, a loop's wheel or a
  // screw.
  private carrierOf(root: number): number | null {
    const m = this.mech;
    if (this.frames.includes(root) || this.mounts.has(root) || m.joints.some((j) => j.bodyA === root || j.bodyB === root)) return null;
    if (m.couplings.some((c) => c.bodyA === root || c.bodyB === root) || m.gears.some((g) => g.body === root)) return null;
    if (m.loops.some((l) => l.wheels.some((w) => w.body === root) || l.carriers.includes(root)) || m.screws.some((x) => x.input === root || x.piston === root)) return null;
    const s = (this.mech.strings ?? []).find((x) => x.hook?.body === root);
    if (s) {
      const h = s.hook!.pulley;
      return (h > 0 ? s.pulleys[h - 1].body : (s.drum?.body ?? s.start?.body)) ?? null;
    }
    if (this.mech.bodies[root].parts.some((p) => this.mech.loose.includes(p))) return null;
    return this.frameOf[root];
  }

  // What a drawer slides on: the one body that a root and all that turns on it touch from outside, by
  // slides or balls alone. Null for any other root, and for a mount (see findMounts, which asks it of the
  // root's own joints, so one with a part turning on it is none).
  private drawerOn(root: number): number | null {
    if (this.frames.includes(root) || this.mounts.has(root)) return null;
    const outside = this.mech.joints.filter((j) => (this.rootOf(j.bodyA) === root) !== (this.rootOf(j.bodyB) === root));
    const on = new Set(outside.map((j) => (this.rootOf(j.bodyA) === root ? j.bodyB : j.bodyA)));
    if (on.size !== 1 || !outside.some((j) => j.kind === 'slide') || !outside.every((j) => (j.kind === 'slide' && !j.turns) || j.kind === 'ball')) return null;
    return [...on][0];
  }

  // And each drawer (see drawerOn) that the push, with all that is held by now, would leave behind, carried
  // with what it slides on, where the push can still go so. The 42069's tray, which slides out of its boot
  // with an air tee turning on it, stayed on the ground as the car was pushed, and met a panel of the boot
  // 16 LDU on; so did the 42043's crane arm's extension, 41 LDU out of the arm in 60, its pinion turning.
  // Only one that would slide by LEFT_BEHIND of what the body pushed goes: held where it goes along anyway,
  // the 8416 Forklift's fork, which its strings lift by 0.000007 LDU for each LDU the truck rolls, turned the
  // truck by that hair, and it was 0.4 radians off its line in 60 LDU.
  private holdDrawersCarried(grabbed: number, stillPossible: () => boolean) {
    const drawers = [...this.rootPoses.keys()].flatMap((root) => {
      const on = this.frozen.has(root) || this.drag.held.has(root) ? null : this.drawerOn(root);
      return on === null ? [] : [{ root, on, slides: this.mech.joints.flatMap((j, i) => (j.kind === 'slide' && (this.rootOf(j.bodyA) === root) !== (this.rootOf(j.bodyB) === root) ? [i] : [])) }];
    });
    if (!drawers.length) return;
    const middle = new Vector3().setFromMatrixPosition(this.poses[grabbed]);
    const left = (d: (typeof drawers)[number], motions: number[][]) =>
      motions.some((m) => d.slides.some((i) => Math.abs(this.anyJointRate(m, i)) > Math.max(1e-9, LEFT_BEHIND * this.pointVelocity(m, grabbed, middle).length())));
    for (const d of drawers) {
      if (!left(d, this.freeMotions())) continue;
      this.drag.held.add(d.root);
      this.drag.carried.set(d.root, d.on);
      if (stillPossible()) continue;
      this.drag.held.delete(d.root);
      this.drag.carried.delete(d.root);
    }
  }

  // The holds for a drag as chosen before decision 632 (see holdWhatTheDragDoesntNeed).
  private holdsToday(grabbed: number, stillPossible: () => boolean, joint: number): boolean {
    return this.nearOrigin(() => {
      const scrub = this.scrub;
      this.dragAgain();
      this.drag.choosingHolds = true;
      try {
        return this.chooseDragHolds(grabbed, stillPossible, joint);
      } finally {
        this.drag.choosingHolds = false;
        this.scrub = scrub;
      }
    });
  }

  // Whether what can't go for its tyres' scrub alone could go with as much as the page may allow it
  // (see MAX_SCRUB): the page and the check then raise the allowance, and the steering stays held. The
  // 9392 Quad Bike, steered 0.2 radians, scrubs 0.123 of its roll so, where 0.1 is allowed: let go, the
  // steering turned on as its engine ran, 0.8 radians each radian, and stopped it at the steering's end.
  private withMoreScrub(possible: () => boolean): boolean {
    const scrub = this.scrub;
    // Nor asked where the least it needs is more than the page may ever allow: what a roll needs does not
    // depend on what is allowed it. The 8110 Unimog's needs 0.61 with its steering's input held.
    if (this.scrubNeeded === null || scrub >= MAX_SCRUB / 100 || this.scrubNeeded > MAX_SCRUB / 100) return false;
    this.scrub = MAX_SCRUB / 100;
    try {
      return possible();
    } finally {
      this.scrub = scrub;
    }
  }

  private chooseDragHolds(grabbed: number, asked: () => boolean, joint: number): boolean {
    const stillPossible = Kinematics.keptAnswers ? this.keptAsking(asked) : asked;
    let worms = this.wormsAgainst(grabbed);
    for (const worm of worms) this.drag.held.add(worm);
    const wormLocked = worms.length > 0;
    this.drag.turning = joint >= 0 ? { grabbed, joint } : null;
    // Held on what they hang on, the worms may leave the joint no exact motion, where held against what
    // carries their gears they leave it one (see wormJoint): then they're held so. The 8273's crane, slewed
    // by hand: its worm stands up through the turntable and hangs on the chassis, its gear is on the crane.
    // Not asked of a wheel: rolling or spinning it moves no crane against its chassis, and the question costs
    // a search (the 8110's drive has such a worm, and its wheel's first step asked it in vain).
    const apart = joint >= 0 && !this.wheelTurned(joint) ? worms.filter((w) => this.wormJoint(w) !== undefined) : [];
    if (apart.length && this.jointMotion(joint, false) === null) {
      for (const w of apart) {
        this.drag.held.delete(w);
        this.drag.wormJoints.add(this.wormJoint(w)!);
      }
      if (this.jointMotion(joint, false) !== null) worms = worms.filter((w) => !apart.includes(w));
      else {
        this.drag.wormJoints.clear();
        for (const w of apart) this.drag.held.add(w);
      }
    }
    // A drag that can go with the slides that springs hold at rest held still (see
    // Joint.springHeld) keeps them so for its whole length, its loops closed with them held too:
    // the car stays at its height while a motor steers it or drives it. Free, the 42124's
    // steering motor slid its front shock absorbers' rods, built at the top of their travel, past
    // it as the loops closed, and stopped at once. Only a drag that needs them (a suspension arm,
    // a shock absorber's rod) lets them slide.
    if (this.mech.joints.some((j) => j.springHeld && j.kind === 'slide')) {
      this.drag.springs = true;
      if (!stillPossible()) this.drag.springs = false;
      // Nor kept so where the way left is a hair scaled up (see WILD_RATE), and there is one that is not with
      // the slides let go: standing on the ground, the 8081 Extreme Cruiser's rear arm swung with its springs
      // held only as its steering's gears turned 232 times as fast, and stopped as at a dead point.
      else if (joint >= 0 && this.standsOnSprings()) {
        const wild = (m: number[]) => this.mech.joints.some((_, j) => j !== joint && Math.abs(this.jointRate(m, j)) > WILD_RATE);
        const kept = this.jointMotion(joint, false);
        if (kept && wild(kept)) {
          this.drag.springs = false;
          const free = this.jointMotion(joint, false);
          if (!free || wild(free)) this.drag.springs = true;
        }
      }
    }
    // Least motion: only worms are held (they lock), and what stands alone on what's still (it
    // can't be needed, and holding it only saves work; held on something that turns, it would
    // be carried round: the 956 Auto Chassis's gear lever, which sits on the drive shaft);
    // jointMotion chooses the rest, tier by tier.
    if (this.options.leastMotion && joint >= 0) {
      for (const body of this.standingAlone(grabbed)) {
        const parent = this.parentLink(body)!.parent;
        if (this.parentJoint[parent] < 0 || this.drag.held.has(parent) || this.frozen.has(parent)) this.drag.held.add(body);
      }
      if (this.options.reach) this.drag.outOfReach = this.outOfReach(grabbed);
      // A drag that rolls the model and keeps its steering (see leastTiers) holds the steering's
      // input still: the user set the steering, and a roll must not turn it back (the orchestrator's
      // ruling of 2026-12-18). Where the drag can't go so, they're let go, as before. See steeringInput.
      if (this.contactTreads.length > 0 && !this.options.lifted && this.dragRolls()) {
        const roots = this.steeringRootsInRoll(grabbed);
        const bodies = new Set([...this.steeringHeldInRoll(grabbed), ...roots]);
        const input = [...this.steeringInput(grabbed), ...bodies].filter((b, i, all) => all.indexOf(b) === i && !this.frozen.has(b) && !this.drag.held.has(b));
        // The search with nothing of the steering held, if that was the last made: put back below, once the
        // steering is let go again (see lastSearch, taken only where everything it depends on is the same).
        const free = this.lastSearch;
        for (const b of input) this.drag.held.add(b);
        for (const b of roots) this.drag.carried.set(b, this.frameOf[b]);
        // And a fork on a loose shaft (see steeringOnShafts), against what the shaft turns in.
        const onShafts = this.steeringOnShaftsInRoll(grabbed).filter((b) => !this.frozen.has(b));
        for (const b of onShafts) this.drag.heldToFrame.add(b);
        const some = input.length + onShafts.length > 0;
        this.drag.needsScrub = some && !stillPossible() && this.withMoreScrub(stillPossible);
        if (this.drag.needsScrub) return wormLocked;
        if (some && !stillPossible()) {
          for (const b of input) this.drag.held.delete(b);
          for (const b of roots) this.drag.carried.delete(b);
          for (const b of onShafts) this.drag.heldToFrame.delete(b);
          this.lastSearch = free;
        }
        else {
          for (const b of input) if (bodies.has(b)) this.drag.steeringHeld.add(b);
          for (const b of onShafts) this.drag.steeringHeld.add(b);
        }
        this.holdSteeringLeftFree(grabbed, joint, stillPossible);
        if (this.drag.needsScrub) return wormLocked;
        this.holdSelectors(grabbed, joint);
      } else if (this.contactTreads.length > 0 && !this.options.lifted) this.holdSteeringTipped(grabbed, joint, stillPossible);
      // A car that can't roll with its steering free (the scrub its steering leaves rules out
      // every way to roll: the 8245's caster fork) has its steering held, as tier 2 would keep
      // it still anyway.
      if (this.contactTreads.length > 0 && !stillPossible()) {
        const steering = [...this.steeringBodies()].filter((b) => b !== grabbed && !this.frozen.has(b) && !this.drag.held.has(b));
        for (const b of steering) this.drag.held.add(b);
        if (!stillPossible()) for (const b of steering) this.drag.held.delete(b);
      }
      if (wormLocked && !stillPossible()) this.holdTrainsEnds(worms, joint);
      return wormLocked;
    }
    // A drag that turns its joint without the car moving on its suspension keeps to that: a hold
    // that left it only the suspension would be let go (on the 42125 Ferrari 488 GTE, holding
    // the driveshaft its front wheels drive, through constant velocity joints, left turning one
    // of them only a lurch of the car on its suspension, which stopped it a step on).
    this.drag.plainOnly = false;
    const [usual] = this.freeMotionsApart();
    if (joint >= 0) {
      const axes = this.jointAxes();
      const basis = this.treeBasis();
      this.drag.plainOnly = usual.some((z) => Math.abs(this.rateIn(this.turningIn(z, basis), axes, joint)) > EPSILON);
    }
    // While the holds are chosen, the tyres may scrub no more than the drag needs with only the
    // car's steering held, as it's held first (see holdWhatTheDragDoesntNeed).
    let least = this.leastScrub;
    if (this.contactTreads.length > 0) {
      const steering = [...this.steeringBodies()].filter((b) => b !== grabbed && !this.frozen.has(b) && !this.drag.held.has(b));
      if (steering.length > 0 && !steering.includes(grabbed)) {
        for (const b of steering) this.drag.held.add(b);
        this.freeMotionsApart();
        least = Math.max(least, this.leastScrub);
        for (const b of steering) this.drag.held.delete(b);
      }
    }
    this.scrub = Math.min(this.scrub, Math.max(USUAL_SCRUB, least * 1.01));
    const quick = joint >= 0 ? this.quickTest(joint) : null;
    if (quick) {
      // Holds that leave the drag turning things far more than it would with nothing held have
      // shut off what turning the part is for, and left it a long way round: chosen again with
      // what the part's gears drive held last. (The 855 Mobile Crane's boom extension knob:
      // holding the pinion on its extension rack, deep in the boom, left the knob turning only
      // by luffing the boom, its gear rolling round the one it drives, the luffing knob spinning
      // 80 times as far.)
      this.drag.drivenLast = false;
      const loose = this.motionSize(joint);
      let order = this.chooseHolds(grabbed, quick);
      const held = this.motionSize(joint);
      if (loose > 0 && held > HOLDS_DETOUR * loose) {
        this.drag.held = new Set(worms);
        this.drag.heldToFrame.clear();
        this.drag.drivenLast = true;
        order = this.chooseHolds(grabbed, quick);
        this.drag.drivenLast = false;
      }
      if (stillPossible()) return wormLocked;
      // Too many: keep as many of them as the drag allows, in the order they were chosen
      // (found by halving), those held against the frame among the rest: at full lock, the 956
      // Auto Chassis's gear lever, held against the frame, is chosen before its drive shaft,
      // which leaves its tyres too much to scrub; listed after it, the lever was let go too, and
      // swung round with the shaft it sits on, into the engine.
      const chosen = order.flatMap((b) => (this.drag.heldToFrame.has(b) ? [{ b, toFrame: true }] : this.drag.held.has(b) && !worms.includes(b) ? [{ b, toFrame: false }] : []));
      const keep = (count: number) => {
        this.drag.held = new Set([...worms, ...chosen.slice(0, count).flatMap((h) => (h.toFrame ? [] : [h.b]))]);
        this.drag.heldToFrame = new Set(chosen.slice(0, count).flatMap((h) => (h.toFrame ? [h.b] : [])));
      };
      keep(0);
      if (!stillPossible()) return wormLocked; // impossible whatever's held
      let [lo, hi] = [0, chosen.length]; // keeping lo is possible, hi isn't
      while (hi - lo > 1) {
        const mid = Math.floor((lo + hi) / 2);
        keep(mid);
        if (stillPossible()) lo = mid;
        else hi = mid;
      }
      keep(lo);
      return wormLocked;
    }
    this.chooseHolds(grabbed, stillPossible);
    if (this.pushedToRoll) {
      this.holdSteeringPushed(grabbed, stillPossible);
      this.holdTrackFrames(stillPossible);
      this.holdStandingOnFrame(grabbed, stillPossible);
      this.holdRootsCarried(stillPossible);
      this.holdDrawersCarried(grabbed, stillPossible);
    }
    return wormLocked;
  }

  // The steering's input, for a drag of `grabbed` that keeps the steering (see leastTiers: its gears
  // reach no steering body): the bodies tied by gears, universal joints or chains to a steering body
  // (see steeringBodies) or to a body one joint from one (a rack hung on a knuckle, a tie rod's rack),
  // and the input of a linear actuator whose piston is one of those. Not a steering body itself (the
  // tiers keep those), not a body with a tyre, not a frame, and nothing tied to `grabbed`'s own gears.
  // The 8849 Tractor's front axle rocks on its steering shaft (b11), whose pinions slide the rack on
  // its tie rod: the shaft turning with the axle is a steering motion that moves neither knuckle against
  // the axle, so the tiers, which keep the knuckles, didn't see it; least scrub took it into the roll,
  // and the steering, set to 1.5, went back to 0.66 over 150 steps of a rear wheel.
  // The steering bodies themselves, held with the steering's input in a roll that keeps the steering
  // (see steeringInput): the tiers keep them still, but least scrub comes first and chooses the roll's
  // mix before them, and where no gears tie the steering to an input there is nothing else to hold.
  // The 9392 Quad Bike's handlebar and fork (b30, b47) have no gears: steered 6 degrees with the model
  // lifted, set down and rolled, the steering went back to 3.55 over 241 degrees of wheel, and steered
  // -6 or 12 degrees, to 0. Held only where the steering has no input to hold (the orchestrator's
  // ruling of 2026-12-21: 157 ground controls in 39 sets hold other bodies so; 'always', with an input
  // too, 391 in 85; 'off', none). Not one with a tyre (holding it would hold the tyre's roll) and not
  // one `grabbed`'s gears drive (the drag works the steering). Let go with the input where the roll
  // can't go so, and more scrub would not mend it (see withMoreScrub).
  static steeringBodiesHeld: 'always' | 'noInput' | 'off' = 'noInput';
  steeringHeldInRoll(grabbed: number, withInput = false): number[] {
    // Not on a layout: the rails steer a train's bogies (the 10001 Metroliner's, held, stopped in its
    // first curve).
    if (Kinematics.steeringBodiesHeld === 'off' || this.mech.rails?.length) return [];
    const steering = this.steeringBodies();
    if (steering.size === 0 || steering.has(grabbed)) return [];
    const driven = this.gearedTo(grabbed, true);
    if ([...driven].some((b) => b !== grabbed && steering.has(b))) return [];
    if (!withInput && Kinematics.steeringBodiesHeld === 'noInput' && this.steeringInput(grabbed).length > 0) return [];
    const tyred = new Set(this.mech.treads.map((t) => t.body));
    const rolled = this.rolledBodies();
    // Nor one that hangs in the tree on a body the roll turns: held against it, it would hold the roll, or go
    // round with it (the 42120's fan housings, on the upright shafts that spin the fans). What links it to the
    // rest of the steering keeps it.
    return [...steering].filter((b) => !tyred.has(b) && !rolled.has(b) && this.parentJoint[b] >= 0 && !rolled.has(this.parentLink(b)!.parent));
  }

  // What turns with a wheel on the ground, through gears: what a roll must turn, so nothing to hold in one.
  // A differential with both its sides so turned turns its casing too, and what is geared to that: the 42093
  // Corvette's drive shaft, on which its steering's idler gear turns loose, was taken for the steering's input,
  // and rolled by a front wheel with it held the car could only steer.
  private rolledBodies(): Set<number> {
    const rolled = new Set(this.contactTreads.flatMap((i) => [...this.gearedTo(this.mech.treads[i].body, true)]));
    let grew = true;
    while (grew) {
      grew = false;
      for (const d of this.mech.differentials ?? []) {
        if (rolled.has(d.casing) || !d.sides.every((s) => rolled.has(s))) continue;
        for (const b of [...d.satellites, ...this.gearedTo(d.casing, true)]) rolled.add(b);
        rolled.add(d.casing);
        grew = true;
      }
    }
    return rolled;
  }

  // And the steering bodies, where the input held does not hold them: the roll found with it held still
  // turns one. The 42080 Forest Harvester's input, found by its gears, is a shaft (p586) that leaves its
  // steering free: steered 23 degrees and rolled by a wheel, its steering knob (p574) turned 0.42 of the
  // wheel's turn, straightening the wheels one way and, the other, steering them on to their end in ten
  // seconds, one tyre then 8.75 LDU off the ground (2026-12-22). With the steering held it rolls round the
  // curve it is set to, its tyres scrubbing 0.052 of their roll. Let go where the roll can't go so, and more scrub would not mend it (see withMoreScrub).
  private holdSteeringLeftFree(grabbed: number, joint: number, stillPossible: () => boolean) {
    if (Kinematics.steeringBodiesHeld !== 'noInput' || !this.steeringInput(grabbed).length) return;
    const steering = this.steeringHeldInRoll(grabbed, true).filter((b) => !this.frozen.has(b) && !this.drag.held.has(b));
    if (!steering.length) return;
    const motion = this.jointMotion(joint);
    const rate = motion ? Math.abs(this.jointRate(motion, joint)) : 0;
    if (!motion || !steering.some((b) => Math.abs(this.anyJointRate(motion, this.parentJoint[b])) > STEERING_DRIFT * rate)) return;
    for (const b of steering) this.drag.held.add(b);
    if (stillPossible() || (this.drag.needsScrub = this.withMoreScrub(stillPossible))) for (const b of steering) this.drag.steeringHeld.add(b);
    else for (const b of steering) this.drag.held.delete(b);
  }

  // And in a drag that rolls nothing, where it moves the model on its tyres and so turns the steering: the
  // 42081 Concept Wheel Loader ZEUX's back, lifted (its function 4), tips the frame over four tyres on leaning
  // pivots. Steered half over, that turned the steering on by 0.006 radian for each radian (at 0.9 of its way
  // 0.011): of the ways to go, the one of least scrub comes first, the steering's keeping still after it (see
  // leastTiers). Held from the start it goes as far, its tyres within the same limits, and the loops close.
  // All that a roll holds: its input, its bodies, its roots and a fork on a loose shaft. Let go for the
  // rest of the drag where they block (see turnJointGivingWay), and not held where the drag can't go so.
  private holdSteeringTipped(grabbed: number, joint: number, stillPossible: () => boolean) {
    if (this.steeringBodies().has(grabbed) || this.worksSteering(grabbed, this.steeringBodies())) return;
    const roots = this.steeringRootsInRoll(grabbed);
    const onShafts = this.steeringOnShaftsInRoll(grabbed).filter((b) => !this.frozen.has(b));
    const steering = [...new Set([...this.steeringHeldInRoll(grabbed, true), ...this.steeringInput(grabbed), ...roots])].filter((b) => b !== grabbed && !this.frozen.has(b) && !this.drag.held.has(b));
    if (!steering.length && !onShafts.length) return;
    const motion = this.jointMotion(joint, false);
    if (!motion) return;
    const least = STEERING_CREEP * Math.abs(this.jointRate(motion, joint));
    const moves = (b: number) => motion.slice(6 * b, 6 * b + 6).some((x) => Math.abs(x) > least);
    const turns = (b: number) => (this.parentJoint[b] >= 0 ? Math.abs(this.anyJointRate(motion, this.parentJoint[b])) > least : moves(b));
    if (!this.frames.some(moves) || ![...steering, ...onShafts].some(turns)) return;
    const free = this.lastSearch;
    for (const b of steering) this.drag.held.add(b);
    for (const b of roots) this.drag.carried.set(b, this.frameOf[b]);
    for (const b of onShafts) this.drag.heldToFrame.add(b);
    if (stillPossible()) {
      for (const b of [...steering, ...onShafts]) this.drag.steeringHeld.add(b);
      return;
    }
    for (const b of steering) this.drag.held.delete(b);
    for (const b of roots) this.drag.carried.delete(b);
    for (const b of onShafts) this.drag.heldToFrame.delete(b);
    this.lastSearch = free;
  }

  // The steering of a model pushed along: each steering body the push left free is held, where the model can
  // still roll so. chooseHolds tries them, but one in a loop (a tie rod's) only with the rest of its loop,
  // and one whose hold would turn what it hangs on not at all. Left free, the steering is a way of its own
  // for the push, whose mix of ways follows the pointer: the 8840 Rally Shock n' Roll Racer, pushed straight
  // along, steered itself till a knuckle met the frame 547 LDU on, and 47 LDU back; the 42037 Formula
  // Off-Roader curved to its steering's stop (gate 758's locomotion).
  private holdSteeringPushed(grabbed: number, stillPossible: () => boolean) {
    for (const b of this.steeringBodies()) {
      if (b === grabbed || this.parentJoint[b] < 0 || this.frozen.has(b) || this.drag.held.has(b) || this.drag.heldToFrame.has(b)) continue;
      this.drag.held.add(b);
      if (!stillPossible()) this.drag.held.delete(b);
    }
  }

  // A roll keeps the gear selector where the user set it, as it keeps the steering: each body that carries a
  // changeover catch (Mechanism.selectors) that the roll's motion turns is held, where the roll has an exact
  // motion so. The 42107 Ducati's selector drum turns on the gearbox's own shaft: rolled by its wheel, the
  // bike took the drum along, 0.76 of the wheel's turn. It shifted a ring 51 degrees on, and at 176 an arm on
  // the drum met a gear, and the motor turned back (gate 758's locomotion). Not in a drag of the selector.
  private holdSelectors(grabbed: number, joint: number) {
    const bodies = [...new Set((this.mech.selectors ?? []).map((p) => this.mech.bodyOf[p]))].filter((b) => b !== grabbed && this.parentJoint[b] >= 0 && !this.frozen.has(b) && !this.drag.held.has(b));
    if (!bodies.length) return;
    const motion = this.jointMotion(joint, false);
    if (!motion) return;
    const rate = Math.abs(this.jointRate(motion, joint));
    for (const b of bodies) {
      if (Math.abs(this.anyJointRate(motion, this.parentJoint[b])) <= STEERING_DRIFT * rate) continue;
      this.drag.held.add(b);
      if (this.jointMotion(joint, false) !== null) this.drag.selectorsHeld.add(b);
      else this.drag.held.delete(b);
    }
  }

  // And the steering's roots (see steeringRoots), each held whole against its model's frame, where the
  // model has no steering body and no input to hold: the 42063 BMW R 1200 GS's fork (b38, b40), steered
  // 17.7 degrees with the bike lifted, set down and rolled, went back to 5.8 (0.1 of scrub) in five
  // frames, though held it rolls round the curve it is set to. Not where the drag works them.
  steeringRootsInRoll(grabbed: number): number[] {
    if (Kinematics.steeringBodiesHeld === 'off' || this.mech.rails?.length || this.steeringBodies().size > 0) return [];
    const roots = this.steeringRoots();
    if (!roots.length) return [];
    const driven = this.gearedTo(grabbed, true);
    return roots.some((b) => b === grabbed || driven.has(b)) ? [] : roots;
  }

  // And a fork on a loose shaft (see steeringOnShafts), held against what its shaft turns in, where the model
  // has nothing else that steers. Not where the drag works it.
  private steeringOnShaftsInRoll(grabbed: number): number[] {
    if (Kinematics.steeringBodiesHeld === 'off' || this.mech.rails?.length || this.steeringBodies().size > 0 || this.steeringRoots().length > 0) return [];
    const forks = this.steeringOnShafts();
    if (!forks.length) return [];
    const driven = this.gearedTo(grabbed, true);
    return forks.some((b) => b === grabbed || driven.has(b)) ? [] : forks;
  }

  steeringInput(grabbed: number): number[] {
    const steering = this.steeringBodies();
    const driven = this.gearedTo(grabbed, true);
    if (this.worksSteering(grabbed, steering)) return [];
    const tyred = new Set(this.mech.treads.map((t) => t.body));
    // Nor what a wheel on the ground turns as the model rolls: held, the model couldn't roll. The 42120
    // Rescue Hovercraft's fans stand on the pivots its steering turns, and the hidden wheels under its hull
    // spin them: with that drive held, a front wheel could only turn by steering, on play, and ended 93
    // degrees out.
    const rolled = this.rolledBodies();
    const out = (b: number) => b === grabbed || steering.has(b) || tyred.has(b) || this.frames.includes(b) || b === 0 || driven.has(b) || rolled.has(b);
    const seeds = new Set(steering);
    for (const j of this.mech.joints) {
      if (steering.has(j.bodyA) && !out(j.bodyB)) seeds.add(j.bodyB);
      if (steering.has(j.bodyB) && !out(j.bodyA)) seeds.add(j.bodyA);
    }
    const input = new Set<number>();
    const tie = (b: number) => {
      const tied = this.gearedTo(b, true);
      if (tied.size > 1) for (const t of tied) if (!out(t)) input.add(t);
    };
    for (const b of seeds) tie(b);
    for (const screw of this.mech.screws ?? []) if (seeds.has(screw.piston) && !out(screw.input)) {
      input.add(screw.input);
      tie(screw.input);
    }
    return [...input].filter((b) => this.parentJoint[b] >= 0);
  }

  // A press's question (see holdWhatTheDragDoesntNeed), its answers kept for the press: asked again
  // with the same holds, the same springs held and the same scrub, it is answered as before without
  // the search. Nothing else a question depends on changes while the holds are chosen (the model
  // stands where it is, see nearOrigin). The press on the 8110's frame asked 1,025 questions, each a
  // search of the whole model's motions of about 200 ms, and 215 of them with holds it had asked
  // with before: a block's shafts held and let go, then a body of it asked with the same holds
  // (2026-12-12; the holds the same, 810 questions).
  private keptAsking(asked: () => boolean): () => boolean {
    const answers = new Map<string, boolean>();
    const order = (s: Set<number>) => [...s].sort((a, b) => a - b).join(',');
    return () => {
      const key = `${this.scrub}|${this.drag.springs}|${this.drag.plainOnly}|${order(this.drag.held)}|${order(this.drag.heldToFrame)}|${order(this.drag.wormJoints)}`;
      const kept = answers.get(key);
      if (kept !== undefined) return kept;
      const answer = asked();
      answers.set(key, answer);
      return answer;
    };
  }

  // The bodies joined to their parent in the tree and nothing else: no joint to another body, no
  // gear, coupling or rest of their own, nothing hung from them (a door, a basket, a rotor blade on
  // its pin), whose joint to the parent is a pivot upright as built (see leastTiers). Found once,
  // with every joint at 0 and every root where it was built, as the steering bodies are (see
  // steeringBodies): upright where the model stands now, the 8002's blasters, on pivots 23 degrees
  // off the upright, counted against their arms while the arms swung out, and against the frame
  // once the pivots had tipped past the bound then taken (25.8 degrees), and the arms' way back
  // turned them into the arms. Upright: see upright.
  private leafBodies(): Pivots {
    const now = this.snapshot();
    this.jointAngles = this.mech.joints.map(() => 0);
    for (const root of this.rootPoses.keys()) this.rootPoses.set(root, new Matrix4());
    this.updatePoses();
    return withCleanUp(() => this.findLeafBodies(), () => this.restore(now));
  }

  // The bodies of the groups that bridge a level line as built: bodies joined among themselves, and to the
  // rest of the model only by turning joints on one level line (a wheel's axle line), to two or more bodies
  // that turn on it (both hubs of an axle), with a body balanced on its joint to one of them (a long pin in a
  // hub: see leastTiers); none of them tied (a gear, a coupling, a rest, a tread, an air part: what sets its
  // motion otherwise), none the frame, at most LEVEL_GROUP_MOST. The 42024 Container Truck's beams on long
  // pins across each rear axle. The end of a track's run on the ground is a tread too, on what carries the run
  // (see Tread.roll), but ties nothing: that body doesn't turn with the track, so its tread doesn't set how it
  // moves. The 42069's track frames hang on their drive wheels' shafts; left out as tied, the two rear ones
  // swung a third of the way round with their wheels, lifted, till they met the chassis. Found once, as
  // built, as leafBodies are.
  private levelGroups(): Set<number> {
    const now = this.snapshot();
    this.jointAngles = this.mech.joints.map(() => 0);
    for (const root of this.rootPoses.keys()) this.rootPoses.set(root, new Matrix4());
    this.updatePoses();
    return withCleanUp(() => this.findLevelGroups(), () => this.restore(now));
  }

  private findLevelGroups(): Set<number> {
    const mech = this.mech;
    const out = new Set<number>();
    if (!mech.centers) return out;
    const tied = new Set<number>([0]);
    mech.roles.forEach((r, i) => {
      if (r === 'air valve' || r === 'air cylinder' || r === 'air pump' || r === 'air junction') tied.add(mech.bodyOf[i]);
    });
    for (const g of mech.gears) tied.add(g.body);
    for (const c of mech.couplings) for (const b of [c.bodyA, c.bodyB]) tied.add(b);
    for (const r of mech.rests ?? []) tied.add(r.body);
    for (const c of mech.caught ?? []) for (const b of [c.arm, ...c.rods]) tied.add(b);
    for (const t of mech.treads) if (t.roll === undefined) tied.add(t.body);
    const next = new Map<number, number[]>();
    mech.joints.forEach((j, k) => {
      next.set(j.bodyA, [...(next.get(j.bodyA) ?? []), k]);
      next.set(j.bodyB, [...(next.get(j.bodyB) ?? []), k]);
    });
    const lineOf = (j: Joint) => ({ at: j.from.clone().applyMatrix4(this.poses[j.bodyA]), d: axisOf(j.from, j.to).transformDirection(this.poses[j.bodyA]) });
    const onLine = (l: { at: Vector3; d: Vector3 }, j: Joint) => {
      if (j.kind !== 'revolute') return false;
      const o = lineOf(j);
      if (Math.abs(o.d.dot(l.d)) < 0.99) return false;
      const off = o.at.sub(l.at);
      return off.sub(l.d.clone().multiplyScalar(off.dot(l.d))).length() < 1;
    };
    const balanced = (b: number, k: number) => {
      const j = mech.joints[k];
      const { at, d } = lineOf(j);
      const off = mech.centers![b].clone().applyMatrix4(this.poses[b]).sub(at);
      return off.sub(d.multiplyScalar(off.dot(d))).length() < BALANCE;
    };
    mech.joints.forEach((joint) => {
      if (joint.kind !== 'revolute') return;
      const line = lineOf(joint);
      if (upright(line.d)) return;
      for (const start of [joint.bodyA, joint.bodyB]) {
        if (tied.has(start) || out.has(start)) continue;
        const members = new Set([start]);
        const todo = [start];
        const outer: number[] = [];
        let free = true;
        while (todo.length && free) {
          const x = todo.pop()!;
          for (const k of next.get(x) ?? []) {
            const j = mech.joints[k];
            const y = j.bodyA === x ? j.bodyB : j.bodyA;
            if (members.has(y)) continue;
            if (onLine(line, j)) {
              outer.push(k);
              continue;
            }
            if (tied.has(y) || members.size >= LEVEL_GROUP_MOST) {
              free = false;
              break;
            }
            members.add(y);
            todo.push(y);
          }
        }
        if (!free || members.size < 2) continue;
        const outside = new Set(outer.map((k) => (members.has(mech.joints[k].bodyA) ? mech.joints[k].bodyB : mech.joints[k].bodyA)));
        if (outside.size < 2) continue;
        if (!outer.some((k) => { const m = members.has(mech.joints[k].bodyA) ? mech.joints[k].bodyA : mech.joints[k].bodyB; return balanced(m, k); })) continue;
        // And a member off the line that spans two others of the group, as the 42024's beam spans its two
        // pins: a part hanging from one member only (a round plate on a pin's end, as on the 9395's and
        // the 9397's hinge pins) is the group's own decoration, carried as its member turns. Without this,
        // the 9397's tipper, its hinge pin and three plates weighed against the frame, played at half its
        // frame rate (14 frames a second where 29), and the 9395's winch came back further out of place.
        const spans = [...members].some((m) => {
          const c = mech.centers![m].clone().applyMatrix4(this.poses[m]).sub(line.at);
          if (c.sub(line.d.clone().multiplyScalar(c.dot(line.d))).length() < BALANCE) return false;
          const others = new Set((next.get(m) ?? []).map((k) => (mech.joints[k].bodyA === m ? mech.joints[k].bodyB : mech.joints[k].bodyA)).filter((y) => y !== m && members.has(y)));
          return others.size >= 2;
        });
        if (!spans) continue;
        for (const m of members) out.add(m);
      }
    });
    return out;
  }

  private findLeafBodies(): Pivots {
    // A body with a pneumatic part with a port (a valve, cylinder, pump or junction) is tied by its hoses
    // to the rest of the air system, whatever its joints say. Counted as free, the 42053 Volvo EW160E's
    // T-piece and its hoses on the cab knob's upright shaft turned round with the shaft into the upper
    // body, and stopped the knob at 0.47 rad one way. What this stands for is a hose from the body to
    // another body; an air line (Mechanism.airLines) that reaches a port on another body would be the
    // better test, but lines are read only in a model with a valve, and the 42053 has none: its hoses'
    // ends lie 55 to 57 LDU off the T-piece's ports, near misses that make no line. So the part's kind
    // stands in for the tie. Not a body with a flexible section drawn along a path alone: a string,
    // cable or flexible axle is often on the body alone, and ties nothing (16 sets have such leaves,
    // the 8012's and 42125's among the carried ones).
    const tied = new Set<number>();
    this.mech.roles.forEach((r, i) => {
      if (r === 'air valve' || r === 'air cylinder' || r === 'air pump' || r === 'air junction') tied.add(this.mech.bodyOf[i]);
    });
    // Nor a body whose motion something else sets: one with a gear, a coupling or a rest.
    for (const g of this.mech.gears) tied.add(g.body);
    for (const c of this.mech.couplings) for (const b of [c.bodyA, c.bodyB]) tied.add(b);
    for (const r of this.mech.rests ?? []) tied.add(r.body);
    for (const c of this.mech.caught ?? []) for (const b of [c.arm, ...c.rods]) tied.add(b);
    const treads = new Set(this.mech.treads.map((tr) => tr.body));
    const next = new Map<number, [number, number][]>();
    this.mech.joints.forEach((j, k) => {
      next.set(j.bodyA, [...(next.get(j.bodyA) ?? []), [j.bodyB, k]]);
      next.set(j.bodyB, [...(next.get(j.bodyB) ?? []), [j.bodyA, k]]);
    });
    // A free part on an upright pivot: everything that hangs from it (all it reaches by joints but
    // through its pivot to what carries it) joins nothing else, and none of it is tied (decision 475,
    // from a lone part to a hanging group). The 42082's changeover catch p2534 hangs on the
    // superstructure with a 1L beam on it: taken as tied by the beam's joint, it was kept at its
    // heading as the superstructure slewed, swung past its shift angle at each end of travel, and the
    // motor shifted its ring and read the model again, most of a 29 s freeze. Each group with the
    // body that carries it; a body in more than one group goes with the largest.
    const groups: { members: number[]; carrier: number; root: number }[] = [];
    for (let b = 1; b < this.bodyCount; b++) {
      const link = this.parentLink(b);
      if (!link) continue;
      const j = this.mech.joints[link.joint];
      if (j.kind !== 'revolute' || tied.has(b) || !upright(axisOf(j.from, j.to).transformDirection(this.poses[j.bodyA]))) continue;
      const members = new Set([b]);
      const todo = [b];
      let free = true;
      while (todo.length && free) {
        const x = todo.pop()!;
        for (const [y] of next.get(x) ?? []) {
          // The pivot itself (and any other joint of the free part's to its carrier, as a hinge has two).
          if (x === b && y === link.parent) continue;
          if (y === link.parent || y === 0 || tied.has(y) || members.size >= HANGING_MOST) {
            free = false;
            break;
          }
          if (!members.has(y)) {
            members.add(y);
            todo.push(y);
          }
        }
      }
      // Not a group that stands on the ground by a tyre of its own: the ground holds it, not its pivot
      // (the 42062's semi-trailer, which hangs on its coupling pin and rolls on its wheels, would have
      // swung round with the pin). A lone part is judged as before.
      if (free && members.size > 1 && [...members].some((m) => treads.has(m))) free = false;
      // Nor a group on the frame: against the frame is how each of its bodies counts already, but for
      // one balanced on its own joint (see leastTiers), which it would hold still. A lone part on the
      // frame is a leaf as before.
      if (free && members.size > 1 && link.parent === 0) free = false;
      if (free) groups.push({ members: [...members], carrier: link.parent, root: b });
    }
    const out: Pivots = { leaves: new Set(groups.filter((g) => g.members.length === 1).map((g) => g.root)), groups: new Map() };
    for (const g of groups.sort((a, b) => b.members.length - a.members.length)) for (const m of g.members) if (!out.groups.has(m)) out.groups.set(m, { carrier: g.carrier, root: g.root });
    return out;
  }

  // The steering bodies (see findSteeringBodies), found once, on the model as built, and kept for
  // every drag (decision 428): which bodies steer is the mechanism's, not the pose's. Found afresh
  // for each drag, where the model now stands, they came back empty once the steering had gone on
  // play (no exact motion left to find them by): the 42084's and the 42120's drags back then
  // weren't steering drags, their tyres had no pivot, and a play step could steer the wheels only by
  // moving the whole truck. A mechanism read afresh from the model moved (a shift, a pin freed) is
  // handed the old one's, by their parts (see steeringParts and keepSteeringParts).
  private keptSteering: Set<number> | null = null;
  steeringBodies(): Set<number> {
    // The hanging tyres (see bearHangingTyres) count only in a drag where they bear (see bearsNow).
    if (this.hangingBears.length && !this.dragRolls()) {
      if (!this.keptSteeringHung) {
        const built = this.asBuilt();
        built.contactTreads = built.contactTreads.filter((i) => !built.hangingBears.includes(i));
        this.keptSteeringHung = built.findSteeringBodies();
      }
      return this.keptSteeringHung;
    }
    return (this.keptSteering ??= this.asBuilt().findSteeringBodies());
  }
  private keptSteeringHung: Set<number> | null = null;
  // The model as built, in a solver of its own that no drag has touched: every joint at 0, nothing held
  // but the loose pins, no working set. What is found once and kept for good is found in it, as it is the
  // mechanism's, whatever first asks. Found in this solver, in the middle of the drag that asked first, it
  // was that drag's: the 8859 Tractor's steering wheel sits on a loose mounting, its drag asked from within
  // a working set of a few bodies, no steering was found, and none was held in any later drag.
  // The loose pins (see loosePins.ts) are held as every drag holds them: free, their spin hides the
  // steering of what hangs on them (the 8110 Unimog's and the 42082 crane's steering knuckles).
  private asBuilt(): Kinematics {
    const built = new Kinematics(this.mech, this.options, this);
    if (this.options.loosePins) built.drag.loosePins = this.mech.loosePins ?? [];
    built.syncHeldColumns();
    return built;
  }

  // The bodies that steer and turn on no joint of the tree: a fork hung on ball joints alone (the
  // 42063's, a ball at the frame and one on its suspension arm, its two halves sliding in each other).
  // findSteeringBodies goes by each body's own joint, so it finds none of them. A root that a ball joint
  // joins to the rest, no frame, mount or tyre, whose every turn against its frame is down to the tyres'
  // turning about the upright. Found once, on the model as built, as the steering bodies are.
  private keptSteeringRoots: number[] | null = null;
  steeringRoots(): number[] {
    if (!this.keptSteeringRoots) {
      const tyred = new Set(this.mech.treads.map((t) => t.body));
      const balls = new Set(this.mech.joints.flatMap((j) => (j.kind === 'ball' ? [j.bodyA, j.bodyB] : [])));
      const roots = [...this.rootPoses.keys()].filter((b) => balls.has(b) && this.parentJoint[b] < 0 && !this.frames.includes(b) && !this.mounts.has(b) && !tyred.has(b));
      this.keptSteeringRoots = roots.length ? this.asBuilt().findSteeringRoots(roots) : [];
    }
    return this.keptSteeringRoots;
  }
  private findSteeringRoots(roots: number[]): number[] {
    const { motions, headings } = this.headingMotions();
    if (!headings.length) return [];
    const most = Math.max(...motions.map((w) => w.reduce((m, x) => Math.max(m, Math.abs(x)), 0)));
    return roots.filter((b) => {
      const f = this.frameOf[b];
      const rows = [0, 1, 2].map((k) => motions.map((w) => w[3 * b + k] - w[3 * f + k]));
      const size = Math.hypot(...rows.flat());
      return size > 1e-6 * most && Math.hypot(...rows.flatMap((row) => beyond(row, headings))) < 1e-6 * size;
    });
  }

  // And a fork on a loose shaft: the 8838 Shock Cycle's bars and fork (b13) turn on an axle that itself
  // turns freely in the frame. findSteeringBodies goes by each body's turn on its own joint, here against
  // that axle, whose own spin steers nothing, so it found none; nothing held the fork, and a turn of the
  // rear wheel swung it from 20 degrees to 175. The 8810 Cafe Racer's and the 8826 ATX Sport Cycle's hang
  // so too. Such a body steers if its whole turning against the frame is down to the tyres' turning about
  // the upright, and a wheel's axle passes its line within the tyre's diameter (0 to 40 LDU on these three): a trailer
  // turns so on its king pin (the 42078's, on its fifth wheel), but its axles pass far behind, and it must
  // follow. Found once, on the model as built, as the steering bodies are.
  private keptSteeringOnShafts: number[] | null = null;
  steeringOnShafts(): number[] {
    if (!this.keptSteeringOnShafts) {
      const tyred = new Set(this.mech.treads.map((t) => t.body));
      const forks = this.order.filter((b) => {
        const link = this.parentLink(b);
        if (!link || tyred.has(b) || this.mech.joints[link.joint].kind !== 'revolute') return false;
        // The shaft it is on turns in the frame, on the same line.
        return link.parent !== this.frameOf[b] && this.housing(b) === this.frameOf[b];
      });
      const built = forks.length ? this.asBuilt() : null;
      this.keptSteeringOnShafts = built ? built.wheeledAtLine(built.findSteeringRoots(forks)) : [];
    }
    return this.keptSteeringOnShafts;
  }
  // Of `bodies`, those a tyre on the ground turns with about the upright, its axle passing within the tyre's
  // diameter of the line the body turns on.
  private wheeledAtLine(bodies: number[]): number[] {
    if (!bodies.length) return bodies;
    const { motions } = this.headingMotions();
    const heading = (b: number) => {
      const f = this.frameOf[b];
      return motions.map((w) => DOWN.x * (w[3 * b] - w[3 * f]) + DOWN.y * (w[3 * b + 1] - w[3 * f + 1]) + DOWN.z * (w[3 * b + 2] - w[3 * f + 2]));
    };
    return bodies.filter((b) => {
      const joint = this.mech.joints[this.parentJoint[b]];
      const line = axisOf(joint.from, joint.to);
      const turns = heading(b);
      return this.contactTreads.some((i) => {
        const { body, center, axis, radius } = this.mech.treads[i];
        const across = new Vector3().crossVectors(line, axis);
        if (across.length() < 0.1 || Math.abs(new Vector3().subVectors(center, joint.from).dot(across.normalize())) >= 2 * radius) return false;
        const tyre = heading(body);
        return Math.hypot(...tyre.map((x, k) => x - turns[k])) < 0.1 * Math.hypot(...turns);
      });
    });
  }

  // The kept steering bodies' parts, to hand to a solver of the mechanism read afresh.
  steeringParts(): number[] {
    return [...this.steeringBodies()].flatMap((b) => this.mech.bodies[b].parts);
  }

  // Keeps as the steering bodies those `parts` (another solver's steeringParts) are now in, but
  // for a body that turns on no joint (it can't steer).
  keepSteeringParts(parts: number[]) {
    this.keptSteering = new Set(parts.map((p) => this.mech.bodyOf[p]).filter((b) => this.parentJoint[b] >= 0));
  }

  // The bodies that steer a car: those that turn when, and only when, its wheels turn about
  // upright axes (a steering wheel, and the gears and shafts down to its rack). Found with the
  // tyres it stands on lifted off the ground and not turning on their axles, so that steering
  // doesn't roll them. A model lifted (see Options.lifted) stands on none: its steering is what
  // turns any of its tyres so, as held in the hand.
  // The free motions with each tyre held on what carries it, off the ground and on the springs (each
  // body's turning), and how fast each tyre turns about the upright against its frame in them, made
  // orthonormal: what steers does so in these alone.
  private headingMotions(): { treads: number[]; motions: Float64Array[]; headings: number[][] } {
    const standing = this.options.lifted ? this.mech.treads.map((_, i) => i) : this.contactTreads;
    const treads = [...new Set(standing.map((i) => this.mech.treads[i].body))];
    const [contact, held, toFrame, wormJoints] = [this.contactTreads, this.drag.held, this.drag.heldToFrame, this.drag.wormJoints];
    // What working out the free motions sets, as it was (this works them out for a car that isn't there).
    const [scrubNeeded, leastScrub, slipRows] = [this.scrubNeeded, this.leastScrub, this.slipRows];
    this.contactTreads = [];
    this.drag.held = new Set(treads);
    this.drag.heldToFrame = new Set();
    this.drag.wormJoints = new Set();
    // And the car on its springs (see Joint.springHeld): free, each suspension arm's swing turns
    // its tyre a little about the upright too, which the steering doesn't, so nothing counted as
    // steering (the 8880 Super Car, on sliding shock absorbers), and its steering crept.
    this.springsHeld = true;
    // The motions' bodies' turning only (see turningIn): that's all this needs of them.
    let motions: Float64Array[];
    try {
      const basis = this.treeBasis();
      motions = this.freeMotionsInBasis().map((z) => this.turningIn(z, basis));
    } finally {
      [this.contactTreads, this.drag.held, this.drag.heldToFrame, this.drag.wormJoints] = [contact, held, toFrame, wormJoints];
      [this.scrubNeeded, this.leastScrub, this.slipRows] = [scrubNeeded, leastScrub, slipRows];
      this.springsHeld = false;
    }
    // How fast each tyre turns about the upright against the frame, in each motion; those rows
    // made orthonormal.
    const heading = treads.map((b) => motions.map((w) => { const f = this.frameOf[b]; return DOWN.x * (w[3 * b] - w[3 * f]) + DOWN.y * (w[3 * b + 1] - w[3 * f + 1]) + DOWN.z * (w[3 * b + 2] - w[3 * f + 2]); }));
    // With the free-parts rule on (see Options.freeParts): a tyre's turning about the upright counts as
    // a heading only above rounding, against the motions' own size, as the tests below are: where it was
    // 1e-8 (the 8844 Helicopter after a turn of 0.01 rad, 0 at its built pose), orthonormalize made it a
    // whole heading, and five free bodies counted as steering from a drag's second step on.
    const most = Math.max(0, ...motions.map((w) => w.reduce((m, x) => Math.max(m, Math.abs(x)), 0)));
    const headings = orthonormalize(this.options.freeParts === 'off' ? heading : heading.filter((r) => Math.hypot(...r) > 1e-6 * most));
    return { treads, motions, headings };
  }

  // Whether a body carries tyres on the ground and turns on a level hinge, as built: an axle unit that rocks,
  // or the car's body on one. With every tyre held on what carries it (see headingMotions) the drive
  // between the axles is locked, and its rocking then turns the steered wheels as steering does. The 42099
  // 4X4 X-treme Off-Roader's body (b1, 533 parts), hinged lengthwise on its front axle, counted as steering
  // so, and with it the shafts to its rear wheels as the steering's input (see steeringInput): held still
  // for a roll by a front wheel, they left the car no way to roll, and the wheel swung round its hub's balls
  // instead, steering the car 11 to 21 degrees in 0.1 radian, and stopped. It may still be the steering's
  // input: the 8849 Tractor's front axle rocks on its steering shaft, which so carries the tyres.
  private rocks(body: number): boolean {
    const joint = this.parentJoint[body];
    if (joint < 0) return false;
    const j = this.mech.joints[joint];
    if (j.kind !== 'revolute' || Math.abs(axisOf(j.from, j.to).dot(DOWN)) > ROCKS_LEVEL) return false;
    return this.contactTreads.some((i) => {
      for (let b = this.mech.treads[i].body; b >= 0; b = this.parentLink(b)?.parent ?? -1) if (b === body) return true;
      return false;
    });
  }

  private findSteeringBodies(): Set<number> {
    const { treads, motions, headings } = this.headingMotions();
    const axes = this.jointAxes();
    const steering = new Set<number>();
    if (headings.length === 0) return steering;
    for (const body of this.order) {
      const j = this.parentJoint[body];
      if (j < 0 || treads.includes(body)) continue;
      // How fast it turns in each motion: steering if that's all down to the tyres turning.
      const rates = motions.map((w) => this.rateIn(w, axes, j));
      const size = Math.hypot(...rates);
      if (size < 1e-6) continue;
      if (Math.hypot(...beyond(rates, headings)) < 1e-6 * size) steering.add(body);
    }
    // Not a body that rocks (see rocks).
    for (const body of [...steering]) if (this.rocks(body)) steering.delete(body);
    // Not a gear that only idles on the steering: riding on a steering body and carrying none of
    // its own, it turns against its shaft just as the steering does, with the tyres held, but
    // it doesn't steer. Counted, its spin was kept as small as the steering's, so a drive
    // running through it turned the steering shaft along (the 8285 Tow Truck's 16 tooth gear
    // idling on its steering shaft, in the drive to its engine: rolling the truck steered it;
    // decision 90 of 2026-11-15). Only if no tyre's heading depends on it: held still against the
    // frame, such a gear stops no motion, since its mesh already holds it. A gear that is itself
    // the steering turns against the frame as the tyres do, and stays in, though the tyres it
    // steers hang on a linkage rather than under it (the 42080 Forest Machine's turntable).
    for (const body of [...steering]) {
      const link = this.parentLink(body);
      const carries = [...steering].some((c) => this.parentLink(c)?.parent === body);
      if (!link || !steering.has(link.parent) || carries || !this.mech.gears.some((g) => g.body === body)) continue;
      const j = link.joint;
      const d = axes[j];
      const f = this.frameOf[body];
      const own = motions.map((w) => this.rateIn(w, axes, j));
      const against = motions.map((w) => d.x * (w[3 * body] - w[3 * f]) + d.y * (w[3 * body + 1] - w[3 * f + 1]) + d.z * (w[3 * body + 2] - w[3 * f + 2]));
      if (Math.hypot(...against) < 1e-6 * Math.hypot(...own)) steering.delete(body);
    }
    return steering;
  }

  // The bodies that turn on a joint and carry the axis of a gear that meshes with a gear neither on them nor turning on
  // them (see chooseHolds). Only in the drive of a wheel on the ground: the gears that mesh with its gear, theirs,
  // and so on.
  private gearArms(): Set<number> {
    const { gears, meshes, treads } = this.mech;
    const driven = new Set(this.contactTreads.map((t) => treads[t].body));
    for (let before = -1; before !== driven.size; ) {
      before = driven.size;
      for (const { gearA, gearB } of meshes) {
        const [a, b] = [gears[gearA].body, gears[gearB].body];
        if (driven.has(a) || driven.has(b)) driven.add(a).add(b);
      }
    }
    const on = (gear: number) => this.parentLink(gears[gear].body)?.parent ?? -1;
    const arms = new Set<number>();
    for (const { gearA, gearB } of meshes) {
      if (!driven.has(gears[gearA].body)) continue;
      for (const [gear, other] of [[gearA, gearB], [gearB, gearA]]) {
        const arm = on(gear);
        if (arm > 0 && this.parentJoint[arm] >= 0 && gears[other].body !== arm && on(other) !== arm) arms.add(arm);
      }
    }
    return arms;
  }

  // The holds for a drag (see holdWhatTheDragDoesntNeed), on top of any already there. Returns
  // the bodies it tried, in the order it tried them.
  private chooseHolds(grabbed: number, stillPossible: () => boolean): number[] {
    const depth = (body: number): number => {
      const link = this.parentLink(body);
      return link ? 1 + depth(link.parent) : 0;
    };
    const wheels = new Set(this.mech.treads.map((t) => t.body));
    // A car stays where it is unless the drag needs it to move: pushing it, or turning a wheel
    // it stands on (which drives it). Steering doesn't, nor does turning a wheel off the ground
    // (the 8880 Super Car's steering knob, a small tyre on its back).
    // Each model in the file stands so by itself (see frames): working a part of one doesn't
    // drive off another.
    const onGround = new Set(this.contactTreads.map((i) => this.mech.treads[i].body));
    for (const f of this.frames) {
      if (grabbed === f || onGround.has(grabbed) || !this.contactTreads.some((i) => this.frameOf[this.mech.treads[i].body] === f)) continue;
      this.drag.held.add(f);
      if (!stillPossible()) this.drag.held.delete(f);
    }
    // Nor does what only slides on the car (a bumper resting on tiles) slide along it, nor what
    // swivels on a ball in it (a gear lever) swivel. But a resting body (see Rest) isn't held:
    // it moves as what it rests on does, and whether it has to can't be told from this instant
    // alone (a push rod stands still on a camshaft until a pin comes round under it).
    const resting = new Set((this.mech.rests ?? []).map((r) => r.body));
    for (const body of this.mounts.keys()) {
      if (body === grabbed || this.frozen.has(body) || resting.has(body)) continue;
      this.drag.held.add(body);
      if (!stillPossible()) this.drag.held.delete(body);
    }
    // A string's pulleys aren't held either: they turn as it runs round them.
    const pulleys = new Set((this.mech.strings ?? []).flatMap((s) => s.pulleys.flatMap((w) => (w.joint >= 0 ? [w.body] : []))));
    // A push that rolls the model doesn't hold a differential, as the reading names it
    // (Mechanism.differentials): its planet gears, its side gears or its casing. With a bent
    // universal joint in a closed drive line, the two shafts don't turn at the same rate at each
    // instant, and the differentials must take that up (decision 746). The 8110's front shaft,
    // joined by its erratum, closed the line from front wheels to rear through three differentials;
    // its push held their three planet gears (p8, p970, p591) and stuck after 74 LDU, with no motion
    // left; free, it rolls 800 LDU each way. Its planets alone left free, the search held a casing
    // instead in 8 of the 43 sets it reached, or a casing and both side gears (the 42125's), each
    // locking its differential as well. Only the rolling push: a hand on a single part keeps "a
    // planet gear before its differential".
    const planets = this.pushedToRoll ? new Set((this.mech.differentials ?? []).flatMap((d) => [d.casing, ...d.sides, ...d.satellites])) : new Set<number>();
    const candidates = this.order.filter((b) => b !== grabbed && this.parentJoint[b] >= 0 && !this.mech.joints[this.parentJoint[b]].fast && !this.frozen.has(b) && !wheels.has(b) && !pulleys.has(b) && !resting.has(b) && !planets.has(b));
    // On a car standing on its tyres, what steers it first: turning a wheel rolls the car,
    // rather than steering it (a steered wheel turns, too, as it swings round its pivot). Then
    // friction pins, then the deepest parts; but with drivenLast (see chooseDragHolds), what a
    // part a drag turns drives through its gears comes last.
    const steering = this.contactTreads.length > 0 ? this.steeringBodies() : new Set<number>();
    const steers = (body: number) => (steering.has(body) ? 1 : 0);
    const stiff = (body: number) => (this.mech.joints[this.parentJoint[body]].stiff ? 1 : 0);
    const driven = this.drag.drivenLast && this.drag.turning ? this.gearedTo(grabbed) : new Set<number>();
    const free = (body: number) => (driven.has(body) ? 0 : 1);
    // In a push that rolls the model, an arm that carries a gear meshing with gears that aren't on it comes before
    // them: with the arm held the gear passes the drive on, with the arm free it rolls round the one that is held
    // and takes the arm along. The 8202's arm (p45) carries the gear between its rear axle's and its reel's; the reel
    // came first, by its number, and the arm walked round it into the frame after 33 LDU of the push.
    const arms = this.pushedToRoll ? this.gearArms() : new Set<number>();
    const arm = (body: number) => (arms.has(body) ? 1 : 0);
    candidates.sort((a, b) => steers(b) - steers(a) || stiff(b) - stiff(a) || free(b) - free(a) || arm(b) - arm(a) || depth(b) - depth(a) || a - b);
    const alone = this.standingAlone(grabbed);
    // A body standing alone on what's still is held without asking: it can't be needed.
    const aloneOnStill = (body: number) => {
      const parent = this.parentLink(body)!.parent;
      return alone.has(body) && (this.parentJoint[parent] < 0 || this.drag.held.has(parent) || this.frozen.has(parent));
    };
    // The candidates in blocks (the orchestrator's mend (2) of 2026-12-10): a block whose bodies can
    // all be held at once, with the shafts they turn on held too, is held whole with one question;
    // one that can't is split in halves, down to one body, which is tried as below. Holding more only
    // rules motions out, so where the drag is possible with the whole block and its shafts held, each
    // body's own questions below (its shaft, then itself, then its shaft again) would all have said
    // yes, and the holds are the same as one by one. The press on the 42129's frame asked about 290
    // bodies one by one, each a search of the whole model's motions: 2.4 of its 2.6 s.
    // The blocks are taken in the candidates' order, each twice as long as the last where that held
    // whole, and half as long where it didn't, down to one: where most candidates can't be held (the
    // 8110's frame, 669 bodies), halving from long blocks asked more than one by one (1,538 questions
    // against 887). Returns whether the block was held whole with one question, or for a block of
    // one, whether no question about it said no: counted as not held, a block of one never grew
    // again, and once the first blocks had failed, the rest were asked one by one, three questions a
    // body, nearly all yes (the 42110's roll: 57 bodies so, most of a press of 1.9 s).
    // The shafts found unable to stay still (see couldStayStill), with the holds as they were then:
    // the holds only grow while they're chosen, and holding more only rules motions out, so such a
    // shaft can't stay still for the rest of the choice either. Rolled, a car's drive shafts must
    // turn; each part on one asked it again (the 42069's press, 153 questions, a third of them this),
    // and a block holding one can only fail. Asked afresh, one by one, without the blocks.
    const turnsAnyway = new Set<number>();
    const shaftCouldStayStill = (shaft: number): boolean => {
      if (Kinematics.holdsInBlocks && turnsAnyway.has(shaft)) return false;
      const could = this.couldStayStill(shaft, stillPossible);
      if (!could && Kinematics.holdsInBlocks) turnsAnyway.add(shaft);
      return could;
    };
    const tryBlock = (block: number[]): boolean => {
      if (block.length === 1 || !Kinematics.holdsInBlocks) {
        let yes = true;
        for (const body of block) yes = tryOne(body) && yes;
        return Kinematics.holdsInBlocks && yes;
      }
      const before = [...this.drag.held];
      const shafts: number[] = [];
      for (const body of block) {
        if (this.drag.held.has(body)) continue;
        if (aloneOnStill(body)) {
          this.drag.held.add(body);
          continue;
        }
        const link = this.parentLink(body)!;
        shafts.push(link.parent);
        if (this.inLoop(link.joint) && !this.mech.joints[link.joint].motor) continue;
        this.drag.held.add(body);
      }
      const extra = shafts.filter((b) => this.parentJoint[b] >= 0 && !this.drag.held.has(b) && !this.drag.heldToFrame.has(b) && !this.frozen.has(b));
      for (const b of extra) this.drag.held.add(b);
      const possible = !extra.some((b) => turnsAnyway.has(b)) && stillPossible();
      for (const b of extra) this.drag.held.delete(b);
      if (possible) return true;
      this.drag.held.clear();
      for (const b of before) this.drag.held.add(b);
      const half = Math.ceil(block.length / 2);
      tryBlock(block.slice(0, half));
      tryBlock(block.slice(half));
      return false;
    };
    // Whether no question about the body said no.
    const tryOne = (body: number): boolean => {
      if (this.drag.held.has(body)) return true;
      if (aloneOnStill(body)) {
        this.drag.held.add(body);
        return true;
      }
      // A hold mustn't carry along what the body turns on, if that could have stayed still:
      // locking a gear that freewheels on a shaft would turn the shaft.
      const link = this.parentLink(body)!;
      const shaft = link.parent;
      const shaftCouldStay = shaftCouldStayStill(shaft);
      // Nor carry the body round with the shaft it turns on, if that shaft has to turn (an
      // assembly hanging on a driven axle): hold it against the frame instead, if the drag
      // allows.
      if (!shaftCouldStay && this.sharesAxisWithShaft(body)) {
        this.drag.heldToFrame.add(body);
        if (stillPossible()) return false;
        this.drag.heldToFrame.delete(body);
      }
      // Parts of a closed loop aren't held: whether one is needed can't be told from this
      // instant alone (a steering tie rod doesn't turn at all at straight ahead, but must as
      // soon as the wheels do). But a motor's output is, if the drag allows: its axis stays put
      // in the motor, and its gearbox holds it (the 42129 Mercedes-Benz Zetros's two motors,
      // their axles through one beam, drive its centre differential's housing, which turns the
      // rear axles against the front ones only with the motors held).
      if (this.inLoop(link.joint) && !this.mech.joints[link.joint].motor) return shaftCouldStay;
      this.drag.held.add(body);
      const kept = stillPossible() && (!shaftCouldStay || this.couldStayStill(shaft, stillPossible));
      if (!kept) this.drag.held.delete(body);
      return kept && shaftCouldStay;
    };
    const looped = () => candidates.filter((b) => !steering.has(b) && this.inLoop(this.parentJoint[b]) && !this.mech.joints[this.parentJoint[b]].motor && !this.drag.held.has(b) && !this.drag.heldToFrame.has(b));
    // A push that rolls the model holds the parts of closed loops first, where it still rolls (see
    // holdAllThatRoll below), and the rest after: with the differentials left free, a part held
    // before them can leave a loop unable to be held. The 42070's drive shaft on its swing arm (body
    // 74) was held first; its rear walking beams (bodies 84 and 85) then couldn't be, swung 29
    // degrees in the push and met a beam (p503 against p506) after 23 LDU, where it rolled 2,457
    // with its planets held. Held first, the loops leave the shaft to turn, as a rolled car's must;
    // the 42070 rolls 2,457 again, and the 42124, whose tie rods met the frame, 2,184 (2026-12-15).
    // Not where those holds turn the joints far more for each LDU than the push would without them,
    // measured as holdLoops measures its own (see LOOP_DETOUR): they're let go, and the push goes on
    // as before (the 8815's engine, its rod and crank held first, stuck after 1 LDU of its 300).
    // Nor a part that turns on the line of a shaft that must turn as the model rolls (an axle, a
    // differential's side gear): held on it, it turned with it, where the parts after hold it against
    // the frame (see tryOne). The 42049's beam p237 on its axle, the 8274's p178 on a side gear and
    // the 42024's four long pins p281 to p284, with its beam p279, turned 11 to 19 degrees in 20 LDU, and the push stopped
    // after 8 to 12 LDU where each met the model (decision 746's gate, 2026-12-16).
    if (this.pushedToRoll && !this.drag.turning) {
      const free = this.freeMotions();
      const tried = this.turnedByAMotion(looped()).filter((b) => !this.sharesAxisWithShaft(b) || shaftCouldStayStill(this.parentLink(b)!.parent));
      const before = new Set(this.drag.held);
      this.holdAllThatRoll(tried, stillPossible);
      const taken = tried.filter((b) => this.drag.held.has(b) && !before.has(b));
      if (taken.length && this.loopHoldsDetour(free, grabbed, taken)) for (const b of taken) this.drag.held.delete(b);
    }
    for (let i = 0, size = HOLDS_BLOCK; i < candidates.length; ) {
      const block = candidates.slice(i, i + size);
      i += block.length;
      size = tryBlock(block) ? Math.min(2 * size, HOLDS_BLOCK_MOST) : Math.max(1, Math.floor(size / 2));
    }
    // A push holds the parts of closed loops it doesn't need too (the orchestrator's ruling of
    // 2026-12-11), tried as the rest are, in blocks, after them. Above, a part of a loop isn't held,
    // since whether it's needed can't be told from this instant alone, and so a push left every
    // linkage free, and its steps carried them along in the mix of the free motions (the 42070's
    // crane-function lever, its beam and its changeover catch p1068 swung 7 degrees in a roll of 300
    // LDU, and stopped the roll at the slew ring). That instant is a steering part's (a tie rod, which
    // doesn't turn at straight ahead but must as soon as the wheels do), which isn't held here, nor
    // what the push can't hold above (a tyre, a pulley, a resting part). Loops held whole as one were
    // tried: the 42070's are one group of 120 bodies by their shared pins, with its steering in it.
    if (!this.drag.turning) this.holdLoops(grabbed, looped(), stillPossible);
    // A push that rolls the model holds those holdLoops left free where it still rolls: holdLoops
    // keeps a hold only where the grabbed body keeps every way it had, as a push of a part needs, but
    // a push that rolls the model needs only the roll, and a way of the grabbed body's own (the
    // 8110's cab, its frame, tilting on its four hinges, bodies 376, 377, 406, 418) was left free, the
    // push's mix of free motions tipped it, and the push stopped at once, the cab against the chassis
    // (p1685 against p1446; the locomotion gate of 2026-12-14). Tried whole, then in halves. Not
    // where holdLoops let its holds go for their detour (the 9396's, ruled 2026-12-12). Only a part
    // whose joint some free motion turns (see turnedByAMotion): a joint none turns is held for nothing
    // at this instant, and its loop may still need it the moment the model has moved (the 8841's
    // axle p25, joint 3: held, the push stuck after its first step of 2 LDU; free, it turns 0.07
    // radians in 40 LDU).
    if (this.pushedToRoll && !this.drag.turning && !this.loopsLetGoNow) this.holdAllThatRoll(this.turnedByAMotion(looped()), stillPossible);
    return [0, ...this.mounts.keys(), ...candidates];
  }

  // Whether the last holdLoops let its holds go for their detour (see holdLoops).
  private loopsLetGoNow = false;

  // Whether holding `bodies` (parts of closed loops) has a push of `grabbed` turn the model's joints
  // more than LOOP_DETOUR times as much for each LDU as without them, in the free motions `free`
  // (see holdLoops, whose measure this is).
  private loopHoldsDetour(free: number[][], grabbed: number, bodies: number[]): boolean {
    const ruledOut: number[][] = [];
    for (const b of bodies) {
      for (const row of holdRows(this, new Set([b]), new Set())) {
        const entries = row.entries();
        const u = free.map((m) => entries.reduce((sum, [i, v]) => sum + v * m[i], 0));
        const size = Math.sqrt(dot(u, u));
        for (let pass = 0; pass < 2; pass++) {
          for (const e of ruledOut) {
            const x = dot(u, e);
            for (let i = 0; i < u.length; i++) u[i] -= x * e[i];
          }
        }
        const left = Math.sqrt(dot(u, u));
        if (size < EPSILON || left < RANK_TOLERANCE * size) continue;
        ruledOut.push(u.map((x) => x / left));
      }
    }
    if (ruledOut.length === 0) return false;
    const [loose, held] = this.pushSizes(free, grabbed, ruledOut);
    return loose > 0 && held > LOOP_DETOUR * loose;
  }

  // Of `bodies`, those whose hold some free motion breaks: one whose parent joint none of them turns
  // (its hold's rows, against every free motion, under EPSILON) is left out.
  private turnedByAMotion(bodies: number[]): number[] {
    if (bodies.length === 0) return bodies;
    const free = this.freeMotions();
    return bodies.filter((b) => {
      for (const row of holdRows(this, new Set([b]), new Set())) {
        const entries = row.entries();
        for (const m of free) if (Math.abs(entries.reduce((sum, [i, v]) => sum + v * m[i], 0)) >= EPSILON) return true;
      }
      return false;
    });
  }

  // Holds `bodies` where the drag is still possible with them held: all at once, else each half so.
  private holdAllThatRoll(bodies: number[], stillPossible: () => boolean) {
    if (bodies.length === 0) return;
    for (const b of bodies) this.drag.held.add(b);
    if (stillPossible()) return;
    for (const b of bodies) this.drag.held.delete(b);
    if (bodies.length === 1) return;
    const half = Math.ceil(bodies.length / 2);
    this.holdAllThatRoll(bodies.slice(0, half), stillPossible);
    this.holdAllThatRoll(bodies.slice(half), stillPossible);
  }

  // The parts of closed loops a push holds (see chooseHolds), `looped` in the order to try them. Only
  // a hold that rules out some motion: a part whose joint is already still, with the parts held
  // before it, isn't held too, nor asked about. Held as well, every joint of a closed loop is held
  // more than once over, which is no more than the loop's own rows at the instant the holds are
  // chosen, but as the model moves the rows fight, the held parts and the loop's closing giving way
  // alike (see holds): the 42079's push, every part of its linkages held, turned away from the way
  // it was pushed, 96 LDU in 300 steps of 1 LDU, where with any one of them let go it went 383.
  //
  // Worked out in the free motions with the holds chosen before (worked out once), in which each
  // hold is a row (how fast its joint turns in each of them), kept as the directions the holds
  // taken here rule out, made orthonormal; a part is held where its rows add a direction and the
  // ways the grabbed body itself can go (its six speeds, which a point on it can't go more ways
  // than) are as many as before. Only the holds it ends up with are checked with `stillPossible`;
  // where they leave the push impossible after all, the parts are tried as the rest of the holds
  // are, asking each block, as before (the roll's press, 42110: 77 questions without the loop
  // holds, 153 with them asked, 2026-12-11).
  //
  // And where the loop holds leave the push turning the model's joints far more for each LDU than
  // it would without them, they're let go, as a joint drag's holds are (see HOLDS_DETOUR), with
  // the same measure (see LOOP_DETOUR for the number): the sum of the squares of every turning joint's rate, for the
  // grabbed body going at a unit speed (the least of it, of the ways that do so, as a free part
  // turning as it pleases isn't the push's doing). The 8815's engine: its connecting rod and the
  // part p22 held, the crank and the axle p38 swung the other way round their loop, 18 degrees in
  // the first LDU, and the roll stuck at 168 LDU, where without them it went 300.
  private holdLoops(grabbed: number, looped: number[], stillPossible: () => boolean) {
    Kinematics.lastLoopDetour = null;
    this.loopsLetGoNow = false;
    if (looped.length === 0) return;
    // A push whose loop holds were let go for their detour before, in this reading, with the same
    // parts to try, lets them go again without working them out (the orchestrator's ruling of
    // 2026-12-12: the 9396's cost paid once, not at every press); so too one that could hold none.
    // Only with everything where it was then (see sameState), as turnJointPlain keeps its next
    // motion: both depend on where the model stands (a linkage near a dead point against a step away
    // from it), and a press after the model has moved works them out afresh.
    const key = [looped.join(), [...this.frozen].join(), this.fixedBody, this.scrub].join('|');
    const letGo = this.loopsLetGo.get(grabbed);
    if (Kinematics.keptAnswers && letGo && letGo.key === key && Kinematics.sameState(letGo.state, this.snapshot())) {
      this.loopsLetGoNow = letGo.detour;
      return;
    }
    const state = this.snapshot();
    const free = this.freeMotions();
    const ruledOut: number[][] = [];
    const takeOut = (u: number[], basis: number[][]) => {
      for (let pass = 0; pass < 2; pass++) {
        for (const e of basis) {
          const x = dot(u, e);
          for (let i = 0; i < u.length; i++) u[i] -= x * e[i];
        }
      }
    };
    const newDirections = (b: number, taken: number[][]): number[][] => {
      const out: number[][] = [];
      for (const row of holdRows(this, new Set([b]), new Set())) {
        const entries = row.entries();
        const u = free.map((m) => entries.reduce((sum, [i, v]) => sum + v * m[i], 0));
        const size = Math.sqrt(dot(u, u));
        takeOut(u, taken);
        takeOut(u, out);
        const left = Math.sqrt(dot(u, u));
        if (size < EPSILON || left < RANK_TOLERANCE * size) continue;
        out.push(u.map((x) => x / left));
      }
      return out;
    };
    // The grabbed body's six speeds, with what the holds taken rule out taken out: how many ways it
    // can still go.
    const speeds = [0, 1, 2, 3, 4, 5].map((c) => free.map((m) => m[6 * grabbed + c]));
    const scale = Math.max(EPSILON, ...speeds.map((r) => Math.sqrt(dot(r, r))));
    const ways = (rows: number[][]): number => {
      const kept: number[][] = [];
      for (const r of rows) {
        const u = r.slice();
        takeOut(u, kept);
        const left = Math.sqrt(dot(u, u));
        if (left > RANK_TOLERANCE * scale) kept.push(u.map((x) => x / left));
      }
      return kept.length;
    };
    let speedsLeft = speeds;
    const waysBefore = ways(speeds);
    const chosen: number[] = [];
    for (const b of looped) {
      const more = newDirections(b, ruledOut);
      if (more.length === 0) continue;
      const left = speedsLeft.map((r) => {
        const u = r.slice();
        takeOut(u, more);
        return u;
      });
      if (ways(left) !== waysBefore) continue;
      speedsLeft = left;
      ruledOut.push(...more);
      chosen.push(b);
      this.drag.held.add(b);
    }
    // The detour first: where it lets the holds go, the push is as with none of them, and needn't be
    // asked about.
    const detoured = () => {
      const [loose, held] = this.pushSizes(free, grabbed, ruledOut);
      Kinematics.lastLoopDetour = { loose, held, chosen: chosen.length };
      if (!(loose > 0 && held > LOOP_DETOUR * loose)) return false;
      for (const b of chosen) this.drag.held.delete(b);
      this.loopsLetGo.set(grabbed, { key, state, detour: true });
      this.loopsLetGoNow = true;
      return true;
    };
    if (chosen.length === 0 || detoured() || stillPossible()) return;
    for (const b of chosen) this.drag.held.delete(b);
    chosen.length = 0;
    ruledOut.length = 0;
    Kinematics.lastLoopDetour = null;
    const holdBlock = (all: number[]): boolean => {
      const block: number[] = [];
      const adds: number[][] = [];
      for (const b of all) {
        const more = newDirections(b, [...ruledOut, ...adds]);
        if (more.length === 0) continue;
        block.push(b);
        adds.push(...more);
      }
      if (block.length === 0) return true;
      for (const b of block) this.drag.held.add(b);
      if (stillPossible()) {
        ruledOut.push(...adds);
        chosen.push(...block);
        return true;
      }
      for (const b of block) this.drag.held.delete(b);
      if (block.length > 1) {
        const half = Math.ceil(block.length / 2);
        holdBlock(block.slice(0, half));
        holdBlock(block.slice(half));
      }
      return false;
    };
    for (let i = 0, size = HOLDS_BLOCK; i < looped.length; ) {
      const block = looped.slice(i, i + size);
      i += block.length;
      size = holdBlock(block) ? Math.min(2 * size, HOLDS_BLOCK_MOST) : Math.max(1, Math.floor(size / 2));
    }
    // Where no block could be held, that is kept as a detour is: the 8110's frame, 576 parts of loops,
    // none of which it can push with held, asked 138 questions for that at each press.
    if (chosen.length > 0) detoured();
    else this.loopsLetGo.set(grabbed, { key, state, detour: false });
  }

  // For probes: the last push's loop holds (see holdLoops), their measure without and with them;
  // null where it held none.
  static lastLoopDetour: { loose: number; held: number; chosen: number } | null = null;

  // How much a push turns the model's joints (see motionSize), without and with the directions
  // `ruledOut` (orthonormal, in the coordinates of `free`, the free motions) ruled out: the square
  // root of the sum of the squares of every turning joint's rate, for the grabbed body's origin
  // going at a unit speed, in each of the ways it can go, of the motions that do so the one that
  // turns them least.
  private pushSizes(free: number[][], grabbed: number, ruledOut: number[][]): [number, number] {
    const k = free.length;
    if (k === 0) return [0, 0];
    const m = Array.from({ length: k }, () => new Array<number>(k).fill(0));
    this.mech.joints.forEach((j, n) => {
      if (j.kind !== 'revolute') return;
      const r = free.map((z) => this.jointRate(z, n));
      for (let a = 0; a < k; a++) {
        if (r[a] === 0) continue;
        for (let b = 0; b < k; b++) m[a][b] += r[a] * r[b];
      }
    });
    let trace = 0;
    for (let a = 0; a < k; a++) trace += m[a][a];
    const unit = Math.max(trace / k, EPSILON);
    // Every motion a little dear, so that one that turns no joint (the car on its suspension) still
    // has a price.
    for (let a = 0; a < k; a++) m[a][a] += 1e-9 * unit;
    const origin = new Vector3().setFromMatrixPosition(this.poses[grabbed]);
    const p = free.map((z) => this.pointVelocity(z, grabbed, origin));
    const rows = [0, 1, 2].map((c) => p.map((v) => v.getComponent(c)));
    const size = (matrix: number[][]): number => {
      const eigen = symmetricEigen(matrix);
      const x = rows.map((r) => {
        const out = new Array<number>(k).fill(0);
        eigen.vectors.forEach((v, e) => {
          if (eigen.values[e] <= 0) return;
          const amount = dot(v, r) / eigen.values[e];
          for (let i = 0; i < k; i++) out[i] += amount * v[i];
        });
        return out;
      });
      const { values } = symmetricEigen(rows.map((r) => x.map((y) => dot(r, y))));
      const most = Math.max(...values);
      if (!(most > 0)) return 0;
      return Math.sqrt(values.reduce((sum, v) => (v > 1e-9 * most ? sum + 1 / v : sum), 0));
    };
    const loose = size(m);
    // Ruled out: far dearer than any turning.
    for (const e of ruledOut) for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) m[a][b] += 1e6 * unit * e[a] * e[b];
    return [loose, size(m)];
  }

  // A quick stand-in for asking whether a drag that turns `joint` is still possible, for trying
  // holds one by one: the motions the model allows, its tyres' scrub aside, are worked out once,
  // in the tree's coordinates (see treeBasis), and each try only adds rows for what's been held
  // since. Scrub only rules motions out, so this may say yes where the full answer
  // (jointMotion) is no, but never the other way round; the holds it chooses are checked with
  // the full answer. Null for a joint that doesn't turn.
  //
  // In those motions' coordinates, the drag is possible if the way that turns the joint (its
  // rates) isn't all in the directions the holds rule out (the span of their rows). Those
  // directions are kept made orthonormal, with what's left of the rates once they're taken out.
  // Holds are tried one at a time, each kept or let go again, so each try starts from a recent
  // one whose holds it still has, and only takes out the rows of those it adds: on a model of
  // thousands of bodies (the 42131 Cat D11 Bulldozer), working out every hold's rows afresh for
  // each try took hours a drag.
  private quickTest(joint: number): (() => boolean) | null {
    const j = this.mech.joints[joint];
    if (j.kind !== 'revolute') return null;
    const basis = this.treeBasis();
    const dot = (a: number[], b: number[]) => {
      let sum = 0;
      for (let i = 0; i < a.length; i++) sum += a[i] * b[i];
      return sum;
    };
    const slip: Slip<BodyRow> = { sideways: [], travel: [], lift: [], rise: [] };
    const free = orthonormalize(nullSpace(inBasis(this.buildEquations(null, slip, true), basis), basis[0].length));
    // How fast each free motion turns the joint (see jointRate).
    const d = axisOf(j.from, j.to).transformDirection(this.poses[j.bodyA]);
    const row = new BodyRow(6 * this.bodyCount);
    for (let k = 0; k < 3; k++) {
      row.add(6 * j.bodyB + k, d.getComponent(k));
      row.sub(6 * j.bodyA + k, d.getComponent(k));
    }
    const rate = inBasis([row], basis)[0];
    const rates = free.map((z) => dot(z, rate));
    const heldBefore = new Set(this.drag.held);
    const toFrameBefore = new Set(this.drag.heldToFrame);
    // Each hold's rows in the free motions' coordinates, by "held 12" or "to frame 12".
    const holdRowsOf = new Map<string, number[][]>();
    const rowsOf = (hold: string): number[][] => {
      let rows = holdRowsOf.get(hold);
      if (!rows) {
        const body = Number(hold.slice(hold.lastIndexOf(' ') + 1));
        const toFrame = hold.startsWith('to frame');
        rows = inBasis(holdRows(this, toFrame ? new Set() : new Set([body]), toFrame ? new Set([body]) : new Set()), basis).map((r) => free.map((z) => dot(r, z)));
        holdRowsOf.set(hold, rows);
      }
      return rows;
    };
    // A try: its holds, the directions they rule out that the try it started from didn't, and
    // what's left of the rates.
    interface Try {
      holds: Set<string>;
      from: Try | null;
      directions: number[][];
      left: number[];
    }
    const start: Try = { holds: new Set(), from: null, directions: [], left: rates };
    let recent: Try[] = [];
    return () => {
      const holds = new Set([...[...this.drag.held].filter((b) => !heldBefore.has(b)).map((b) => `held ${b}`), ...[...this.drag.heldToFrame].filter((b) => !toFrameBefore.has(b)).map((b) => `to frame ${b}`)]);
      // Of the recent tries with no holds this one hasn't, the one with the most.
      let from = start;
      for (const t of recent) if (t.holds.size > from.holds.size && [...t.holds].every((h) => holds.has(h))) from = t;
      const next: Try = { holds, from, directions: [], left: from.left.slice() };
      const before: number[][] = [];
      for (let t: Try | null = from; t; t = t.from) before.push(...t.directions);
      for (const hold of holds) {
        if (from.holds.has(hold)) continue;
        for (const r of rowsOf(hold)) {
          const u = r.slice();
          for (let pass = 0; pass < 2; pass++) {
            for (const e of before) {
              const x = dot(u, e);
              for (let i = 0; i < u.length; i++) u[i] -= x * e[i];
            }
          }
          const length = Math.sqrt(dot(u, u));
          if (length < RANK_TOLERANCE) continue;
          for (let i = 0; i < u.length; i++) u[i] /= length;
          before.push(u);
          next.directions.push(u);
          const x = dot(next.left, u);
          for (let i = 0; i < u.length; i++) next.left[i] -= x * u[i];
        }
      }
      recent = [next, ...recent.filter((t) => t !== from).slice(0, 6), ...(from === start ? [] : [from])];
      return dot(next.left, next.left) >= EPSILON;
    };
  }

  // The bodies a drag of `grabbed` can't reach, the frame held (see Options.reach): those no
  // chain of connections joins to it, or to a tyre on the ground, but through the frame. A tyre
  // on the ground is in reach, as the frame may move (rolling, or on its suspension) and its tyres
  // must keep to the ground. The rest only move as the frame does: the crane, the winch and the
  // stabiliser legs, for a truck's steering wheel.
  private outOfReach(grabbed: number): Set<number> {
    const mech = this.mech;
    const next: number[][] = Array.from({ length: this.bodyCount }, () => []);
    const tie = (bodies: number[]) => {
      const list = bodies.filter((b) => b !== 0);
      for (const b of list) for (const c of list) if (b !== c) next[b].push(c);
    };
    for (const j of mech.joints) tie([j.bodyA, j.bodyB]);
    for (const m of mech.meshes) tie([mech.gears[m.gearA].body, mech.gears[m.gearB].body]);
    for (const { shafts } of this.couplings) tie(shafts.flatMap((sh) => [sh.body, sh.mount]));
    for (const loop of mech.loops ?? []) tie([...loop.wheels.flatMap((w) => [w.body, w.mount]), ...(loop.hooks ?? []).flatMap((h) => [mech.joints[h.joint].bodyA, mech.joints[h.joint].bodyB])]);
    for (const s of mech.strings ?? []) tie([...[s.drum, ...s.pulleys].flatMap((w) => (w ? [w.body, w.mount] : [])), ...(s.start ? [s.start.body] : []), s.end.body, ...(s.hook ? [s.hook.body] : [])]);
    for (const { ends } of mech.cables ?? []) tie(ends.flatMap((e) => [e.body, e.mount]));
    for (const screw of mech.screws ?? []) tie([screw.input, screw.piston]);
    for (const rest of mech.rests ?? []) tie([rest.body, ...rest.on.map((o) => o.body)]);
    for (const { arm, rods } of mech.caught ?? []) tie([arm, ...rods]);
    const reached = new Set<number>([grabbed, ...this.drag.together, ...this.contactTreads.map((i) => mech.treads[i].body)]);
    const queue = [...reached];
    while (queue.length) {
      const b = queue.pop()!;
      for (const c of next[b]) {
        if (reached.has(c)) continue;
        reached.add(c);
        queue.push(c);
      }
    }
    const out = new Set<number>();
    for (let b = 1; b < this.bodyCount; b++) if (!reached.has(b) && !this.frozen.has(b)) out.add(b);
    return out;
  }

  // A body with everything that hangs on it: its descendants in the tree.
  private subtrees(): (body: number) => Set<number> {
    const children = new Map<number, number[]>();
    for (const body of this.order) {
      const link = this.parentLink(body);
      if (link) children.set(link.parent, [...(children.get(link.parent) ?? []), body]);
    }
    return (body) => {
      const all = new Set([body]);
      for (const b of all) for (const c of children.get(b) ?? []) all.add(c);
      return all;
    };
  }

  // The groups of bodies that something other than a joint of the tree ties together.
  private ties(): number[][] {
    const ties: number[][] = [];
    // Joints outside the tree, too: a body whose own joint is a bridge may still be joined to
    // the rest by others (the 8466 Off-Roader's steering arm, on ball joints to its tie rods, and
    // with the front axle, a body of its own, hanging on it).
    this.mech.joints.forEach((j, i) => {
      if (!this.inTree(i)) ties.push([j.bodyA, j.bodyB]);
    });
    for (const m of this.mech.meshes) ties.push([this.mech.gears[m.gearA].body, this.mech.gears[m.gearB].body]);
    for (const { shafts } of this.couplings) ties.push(shafts.flatMap((sh) => [sh.body, sh.mount]));
    for (const { ends } of this.mech.cables ?? []) ties.push(ends.flatMap((e) => [e.body, e.mount]));
    for (const screw of this.mech.screws ?? []) ties.push([screw.input, screw.piston]);
    for (const rest of this.mech.rests ?? []) ties.push([rest.body, ...rest.on.map((c) => c.body)]);
    for (const { arm, rods } of this.mech.caught ?? []) ties.push([arm, ...rods]);
    for (const loop of this.mech.loops ?? []) ties.push([...loop.wheels.flatMap((w) => [w.body, w.mount]), ...(loop.hooks ?? []).map((h) => this.mech.joints[h.joint].bodyB)]);
    for (const st of this.mech.strings ?? []) {
      const wheels = [...(st.drum ? [st.drum] : []), ...st.pulleys];
      ties.push([...wheels.flatMap((w) => [w.body, w.mount]), ...(st.start ? [st.start.body] : []), st.end.body, ...(st.hook ? [st.hook.body] : [])]);
    }
    return ties;
  }

  // The bodies that rock with the ground (see rocks) and are joined to the rest by nothing but their
  // hinge: each with that hinge and all that hangs on it (see settleRocking). Not a wheel or an axle with
  // its wheels, whose turning rolls them and lifts no tyre: the tyres are on bodies that hang on it.
  private rockers(): { joint: number; tree: Set<number> }[] {
    const key = this.contactTreads.join(',');
    if (this.rockersKept?.key === key) return this.rockersKept.found;
    const subtree = this.subtrees();
    const ties = [...this.ties(), ...(this.mech.bands ?? []).map((b) => [b.bodyA, b.bodyB])];
    const rolls = new Set(this.mech.treads.map((t) => t.body));
    const found = this.order.filter((b) => !rolls.has(b) && this.rocks(b)).map((b) => ({ joint: this.parentJoint[b], tree: subtree(b) }))
      .filter(({ joint, tree }) => !this.inLoop(joint) && !ties.some((tie) => tie.some((b) => tree.has(b)) && tie.some((b) => !tree.has(b))));
    this.rockersKept = { key, found };
    return found;
  }
  private rockersKept: { key: string; found: { joint: number; tree: Set<number> }[] } | null = null;

  // The bodies that stand alone: each with everything that hangs on it (its descendants in the
  // tree), joined to the rest of the model by nothing but its own joint. No other joint, gear
  // mesh, universal joint, chain, string or tyre on the ground ties them to anything else, and
  // none of them is frozen or grabbed. Holding one still on its joint can't stop anything else
  // moving (a half pin spinning in a hole, a fan on its axle), so a drag needn't ask whether it
  // can: it saves working out the free motions over again for each of them.
  private standingAlone(grabbed: number): Set<number> {
    const subtree = this.subtrees();
    const ties = this.ties();
    const anchored = new Set([grabbed, this.fixedBody, ...this.frozen, ...this.drag.heldToFrame, ...this.mech.treads.map((t) => t.body)]);
    const alone = new Set<number>();
    for (const body of this.order) {
      const j = this.parentJoint[body];
      if (j < 0 || this.inLoop(j)) continue;
      const tree = subtree(body);
      if ([...tree].some((b) => anchored.has(b))) continue;
      if (ties.some((tie) => tie.some((b) => tree.has(b)) && tie.some((b) => !tree.has(b)))) continue;
      alone.add(body);
    }
    return alone;
  }

  // Whether a body turns on the same axis as the shaft it turns on turns on its own (an
  // assembly on a wheel's axle), so turning the shaft would carry the body round.
  private sharesAxisWithShaft(body: number): boolean {
    const link = this.parentLink(body)!;
    const shaftJoint = this.parentJoint[link.parent];
    return shaftJoint >= 0 && onOneLine(this.mech.joints[link.joint], this.mech.joints[shaftJoint]);
  }

  // Whether the drag could still happen with `body` not turning on its joint.
  private couldStayStill(body: number, stillPossible: () => boolean): boolean {
    if (this.parentJoint[body] < 0 || this.drag.held.has(body) || this.drag.heldToFrame.has(body) || this.frozen.has(body)) return true;
    this.drag.held.add(body);
    const possible = stillPossible();
    this.drag.held.delete(body);
    return possible;
  }

  // Whether, with a drag's holds in place (see holdWhatTheDragDoesntNeed), its joint can't turn
  // only because it would drive a worm from its gear's side: it could if those worms were let go.
  // (A drag holds every such worm in the model, wherever it is, so that a worm is held tells
  // nothing about this drag.)
  againstWorm(grabbed: number, joint: number): boolean {
    if (this.jointMotion(joint) !== null) return false;
    const worms = this.wormsAgainst(grabbed);
    if (worms.length === 0) return false;
    const { held, wormJoints } = this.drag;
    this.drag.held = new Set([...held].filter((b) => !worms.includes(b)));
    this.drag.wormJoints = new Set();
    try {
      return this.jointMotion(joint) !== null;
    } finally {
      this.drag.held = held;
      this.drag.wormJoints = wormJoints;
    }
  }

  // The joint a worm turns on in what carries its gear, where it hangs on something else (else undefined).
  // A worm locks its gear against what carries both. Where its shaft turns in two bodies, one above the
  // other (up through a turntable, the 8273's), it may hang on the one that doesn't carry the gear. Only
  // where all its worm meshes agree on the joint. Worked out once, from the joints and meshes alone.
  private wormJoints: Map<number, number> | null = null;
  wormJoint(worm: number): number | undefined {
    if (!this.wormJoints) {
      this.wormJoints = new Map();
      const { joints, meshes, gears } = this.mech;
      // The bodies a body turns in, or that turn on it, each with the joint.
      const turnsIn = (b: number) => {
        const found = new Map<number, number>();
        joints.forEach((j, i) => {
          if (j.kind === 'revolute' && (j.bodyA === b || j.bodyB === b)) found.set(j.bodyA === b ? j.bodyB : j.bodyA, i);
        });
        return found;
      };
      const joint = (body: number, gear: number): number => {
        const parent = this.parentLink(body)?.parent;
        const carriers = turnsIn(gear);
        if (parent === undefined || parent === gear || carriers.has(parent)) return -1;
        for (const [other, j] of turnsIn(body)) if (carriers.has(other)) return j;
        return -1;
      };
      const worms = meshes.filter((m) => m.kind === 'worm').map((m) => ({ body: gears[m.gearA].body, gear: gears[m.gearB].body }));
      for (const body of new Set(worms.map((w) => w.body))) {
        const found = new Set(worms.filter((w) => w.body === body).map((w) => joint(body, w.gear)));
        const [only] = found;
        if (found.size === 1 && only >= 0) this.wormJoints.set(body, only);
      }
    }
    return this.wormJoints.get(worm);
  }

  // The worms that a drag of `grabbed` would drive from the gear side. The worm's side is
  // everything that turns the worm without going through its worm mesh, through gears,
  // universal joints or chains (a crank geared to the worm's axle, say, or a knob that turns it
  // through two universal joints: the 42049 Mine Loader's claw); a drag from anywhere else can
  // only reach the worm through its gear. A linear actuator's screw locks the same way: its
  // piston can't drive its input, which is held still unless the drag turns it.
  private wormsAgainst(grabbed: number): number[] {
    const worms: number[] = [];
    for (const mesh of this.mech.meshes) {
      if (mesh.kind !== 'worm') continue;
      const wormBody = this.mech.gears[mesh.gearA].body;
      if (!this.gearedTo(wormBody, true).has(grabbed)) worms.push(wormBody);
    }
    for (const screw of this.mech.screws ?? []) if (!this.gearedTo(screw.input, true).has(grabbed)) worms.push(screw.input);
    return worms;
  }

  // Where a drag has no exact motion with these worms (see wormsAgainst) held against what they turn in,
  // holds the far end of the gears that drive each instead, if the loops then open clearly less (see playMotion).
  // A worm that locks isn't turned by its gear, but it is by its own drive: where its mount swings round
  // the gear that drives it, that gear stands still and the worm turns in its mount. The 42100's bucket
  // actuators hang on the boom, each driven by a bevel gear on the axis its housing swings on, and swing
  // as the stick goes: their inputs held in their housings, the two bevels had to turn opposite ways,
  // which the gears between them don't let them, and the stick's own screws gave way instead, 0.40 LDU
  // for each radian of its motor. With the bevels' drive held, the bucket's rods are 0.003 LDU off.
  // (Not simply let go: the stick then goes exactly, and the bucket's drive spins 5.5 radians for one.)
  private holdTrainsEnds(worms: number[], joint: number) {
    const asWorms = this.drag.held;
    const inputs = new Set(worms);
    const held = new Set(asWorms);
    for (const worm of worms) {
      const train = [...this.gearedTo(worm, true)]; // the nearest first
      const mount = this.parentLink(worm)?.parent;
      // Only a mount that can move swings round its drive. A worm that turns in the frame stays held: the 42131's
      // ladder worm, let go, had the gear on the turning shaft held in its place, and the ladder moved as the blade rose.
      if (mount === undefined || this.parentJoint[mount] < 0) continue;
      const elsewhere = train.filter((b) => !inputs.has(b) && this.parentJoint[b] >= 0 && this.parentLink(b)!.parent !== mount);
      if (!elsewhere.length) continue;
      held.delete(worm);
      if (!elsewhere.some((b) => held.has(b))) held.add(elsewhere[elsewhere.length - 1]);
    }
    if (worms.every((worm) => held.has(worm))) return;
    const opened = (): number => {
      const { rate, size } = this.measures(joint, this.treeBasis());
      return this.playMotion(rate, size, [this.mech.joints[joint].bodyA, this.mech.joints[joint].bodyB]) ? this.playOpened : Infinity;
    };
    const before = opened();
    this.drag.held = held;
    const after = opened();
    if (!(after < 0.9 * before)) this.drag.held = asWorms; // a tie keeps the worms held
  }

  // What a drag of `grabbed` would drive from the wrong end, if anything (see wormsAgainst): a worm
  // gear from its gear, or failing that, a linear actuator from its piston.
  lockedBy(grabbed: number): 'worm' | 'actuator' | null {
    if (this.mech.meshes.some((m) => m.kind === 'worm' && !this.gearedTo(this.mech.gears[m.gearA].body, true).has(grabbed))) return 'worm';
    return (this.mech.screws ?? []).some((screw) => !this.gearedTo(screw.input, true).has(grabbed)) ? 'actuator' : null;
  }

  // Bodies connected to `body` through gear meshes other than worm meshes, and with `turning`,
  // through universal joints and chains too (a linear actuator's input, on a shaft a universal
  // joint turns).
  gearedTo(body: number, turning = false): Set<number> {
    const ties: [number, number][] = this.mech.meshes.filter((m) => m.kind !== 'worm').map((m) => [this.mech.gears[m.gearA].body, this.mech.gears[m.gearB].body]);
    if (turning) {
      for (const c of this.mech.couplings) ties.push([c.bodyA, c.bodyB]);
      for (const loop of this.mech.loops ?? []) for (const w of loop.wheels.slice(1)) ties.push([loop.wheels[0].body, w.body]);
    }
    const found = new Set([body]);
    const queue = [body];
    while (queue.length) {
      const b = queue.shift()!;
      for (const [x, y] of ties) {
        const other = x === b ? y : y === b ? x : -1;
        if (other >= 0 && !found.has(other)) {
          found.add(other);
          queue.push(other);
        }
      }
    }
    return found;
  }

  // How much a drag turning `joint` turns things, with what's held now: the length of the
  // joints' rates, for each radian of the joint (0 if it can't turn).
  private motionSize(joint: number): number {
    const motion = this.jointMotion(joint);
    if (!motion) return 0;
    let sum = 0;
    this.mech.joints.forEach((j, k) => {
      if (j.kind === 'revolute') sum += this.jointRate(motion, k) ** 2;
    });
    return Math.sqrt(sum);
  }

  // For the next drag of `grabbed`'s joint, `bodies` turn with it, each about the same axis and
  // as fast, against what its shaft turns in (see housing): a vehicle's wheels, as pushing it
  // along turns them, though nothing stands it on the ground (the 8258 Crane Truck, built
  // without its wheels, whose rear differential would otherwise turn one half shaft back as the
  // other turned). Until letGoAfterDrag.
  turnTogether(grabbed: number, bodies: number[]) {
    this.drag.together = [grabbed, ...bodies.filter((b) => b !== grabbed)];
  }

  // Where `grabbed` and the one other body of `bodies` are wheels geared to the two sides of one
  // differential (each reaching its own side by gears, universal joints or chains, the differential's
  // satellites and casing left out of the search, as they tie the sides together), the body to turn in
  // their place: the casing, where it turns on its housing, else the one body geared to it (its drive's
  // pinion, not a satellite) that does. Else null. Turned together, such wheels each turn at the
  // grabbed one's rate, which is right only straight ahead: in a corner the differential lets them
  // differ, and held equal, the 8448 Super Car's rear wheels steered it back (90 degrees of steering to
  // 45.4) to roll as one. Their sum turned instead, the casing, the car rolls on as steered (see
  // casingRate, check-functions and main.ts).
  togetherAcross(grabbed: number, bodies: number[]): number | null {
    const others = bodies.filter((b) => b !== grabbed);
    if (others.length !== 1) return null;
    // Not with either wheel held still (frozen, or held by the function's list): their sum can't turn
    // as both would, only at half the rate, the held wheel dragged along the ground.
    if ([grabbed, others[0]].some((b) => this.frozen.has(b))) return null;
    const onHousing = (b: number) => {
      const link = this.parentLink(b);
      return link !== null && link.parent === this.housing(b) ? b : null;
    };
    for (const d of this.mech.differentials ?? []) {
      const skip = new Set([d.casing, ...d.satellites]);
      const ties: [number, number][] = this.mech.meshes.filter((m) => m.kind !== 'worm').map((m) => [this.mech.gears[m.gearA].body, this.mech.gears[m.gearB].body]);
      for (const c of this.mech.couplings) ties.push([c.bodyA, c.bodyB]);
      for (const loop of this.mech.loops ?? []) for (const w of loop.wheels.slice(1)) ties.push([loop.wheels[0].body, w.body]);
      const reach = (from: number) => {
        const found = new Set([from]);
        const queue = [from];
        while (queue.length) {
          const b = queue.shift()!;
          for (const [x, y] of ties) {
            const o = x === b ? y : y === b ? x : -1;
            if (o >= 0 && !skip.has(o) && !found.has(o)) {
              found.add(o);
              queue.push(o);
            }
          }
        }
        return found;
      };
      const [a, b] = [reach(grabbed), reach(others[0])];
      const [s1, s2] = d.sides;
      if (!((a.has(s1) && b.has(s2) && !a.has(s2) && !b.has(s1)) || (a.has(s2) && b.has(s1) && !a.has(s1) && !b.has(s2)))) continue;
      const own = onHousing(d.casing);
      if (own !== null) return own;
      const pinions = [...new Set(ties.flatMap(([x, y]) => (x === d.casing ? [y] : y === d.casing ? [x] : [])))].filter((p) => !skip.has(p) && !d.sides.includes(p));
      const drive = pinions.map(onHousing).filter((p): p is number => p !== null);
      return drive.length === 1 ? drive[0] : null;
    }
    return null;
  }

  // How fast `drive` (see togetherAcross) turns on its joint for each radian `grabbed` turns on its own,
  // with `grabbed` and `other` turned together (each as fast, see turnTogether): turning `drive` by r
  // times an amount turns each wheel that amount, straight ahead. Lifted, with nothing held, as nothing
  // bears there; null if no motion turns them.
  casingRate(grabbed: number, other: number, drive: number): number | null {
    const kin = new Kinematics(this.mech, { ...this.options, lifted: true });
    kin.poseAs(this.poses, this.jointAngles);
    const joint = kin.parentLink(grabbed)?.joint;
    const dj = kin.parentLink(drive)?.joint;
    if (joint === undefined || dj === undefined) return null;
    kin.turnTogether(grabbed, [other]);
    kin.drag.turning = { grabbed, joint };
    const z = kin.jointMotion(joint);
    kin.letGoAfterDrag();
    if (!z) return null;
    const r = kin.jointRate(z, dj) / kin.jointRate(z, joint);
    return Number.isFinite(r) && Math.abs(r) > 1e-9 ? r : null;
  }

  // A drag ends: what it held and found is dropped.
  letGoAfterDrag() {
    this.moving = null;
    this.contactsHeld.clear();
    if (FREE_COUNT()) this.countFreeDrag();
    // The free-parts rule's choice as the drag left it, given way where it had to, for the next drag
    // of the same control (see lastFreeChoice).
    if (this.drag.free && this.drag.turning) this.lastFreeChoice = { joint: this.drag.turning.joint, held: new Set(this.drag.heldJoints) };
    this.noteSteeringHome();
    const stood = this.drag.standing ?? this.drag.stoodBefore;
    this.drag = new Drag();
    this.drag.stoodBefore = stood;
    this.syncHeldColumns();
  }

  // Where the steering's joints stood before a drag of the suspension turned them, until the springs are
  // home (see settleStep). A drag of the steering itself, or of a wheel that rolls the model, leaves the
  // steering where the hand put it.
  private steeringHome = new Map<number, number>();
  private steeringReturns = false; // a settling step brings the steering home too (see settleStep)
  private noteSteeringHome() {
    const { turning, steeredFrom } = this.drag;
    if (!turning || !steeredFrom || !this.mech.joints.some((j) => j.spring)) return;
    const steering = this.drag.steering ?? this.steeringBodies();
    const grabbed = turning.grabbed;
    if (steering.has(grabbed) || this.worksSteering(grabbed, steering) || this.mech.treads.some((t) => t.body === grabbed)) {
      this.steeringHome.clear();
      return;
    }
    for (const b of steering) {
      const j = this.parentJoint[b];
      if (j < 0 || this.mech.joints[j].kind !== 'revolute' || this.steeringHome.has(j)) continue;
      if (Math.abs(this.jointAngles[j] - steeredFrom[j]) > STEERING_HOME) this.steeringHome.set(j, steeredFrom[j]);
    }
  }

  // The basis's columns left out for the free-parts rule's held tree joints (see droppedColumns), set
  // afresh from the drag's held joints; the basis is made again where they changed. Called where a
  // step's motion is sought (jointMotion, freeMotions) and where a drag ends: the step that chose the
  // joints keeps its basis, and holds them by rows (see holds.ts).
  private syncHeldColumns() {
    const tree = [...this.drag.heldJoints].filter((j) => this.inTree(j)).sort((a, b) => a - b);
    const pins = this.drag.loosePins.map((b) => this.parentJoint[b]).filter((j) => j >= 0);
    const key = `${tree.join(',')} ${pins.join(',')}`;
    if (key === this.droppedKey) return;
    this.droppedKey = key;
    this.pinColumns = new Set(pins.map((j) => this.jointColumn[j]));
    this.droppedColumns = new Set(tree.map((j) => this.jointColumn[j]));
    this.basis = null;
    this.basisClose = null;
    this.basisSmall = null;
    this.basisCloseSmall = null;
    this.basisSearch = null;
    this.lastSearch = null;
  }

  // Before a drag's step is sought on play, its loose pins turn freely again, for the rest of the drag.
  // Such a step opens the loops wide before they are closed, and which pins may turn as they close then
  // decides whether they do: the 42037 Formula Off-Roader's arm p0, its loops 6 LDU open after 0.02 radian,
  // closed them with its pin p131 free and left them 1.1 LDU open with it held. Whether any was held.
  private letPinsGo(): boolean {
    if (!this.drag.loosePins.length) return false;
    this.drag.loosePins = [];
    this.drag.pinsLetGo = true;
    this.syncHeldColumns();
    return true;
  }

  // Whether a held joint is held by its column left out (see droppedColumns), so needs no row.
  heldByColumn(j: number): boolean {
    return this.jointColumn[j] >= 0 && this.droppedColumns.has(this.jointColumn[j]);
  }

  // The free-parts rule's classification (decision 295, step one: it changes no motion). At a drag's
  // first step, from the motions the model allows the drag (its holds and the tyres on the ground as
  // they are, the frame free), each joint of the mechanism, the tree's and those that close loops
  // alike, by its rate in each motion against the control's (`control`: the joint's rate for a turn,
  // the grabbed point's speed along the push for a push):
  //   driven: its rate is the same multiple of the control's in every motion (it turns as the
  //     control does, and only so);
  //   free and not driven: it turns in some motion that leaves the control still, so some motion
  //     turns the control and leaves it still;
  //   neither: it turns in no motion.
  // "The same" and "turns" are to 1e-6 of the fastest joint in any of the motions. A track holds to
  // the ground as a tyre does: each wheel in it is a tread (see trackTreads).
  classifyDrag(control: (m: number[]) => number, kind: Drag['kind'], found?: { basis: number[][]; motions: number[][]; slipRows: number[][] }) {
    const d = this.drag;
    const kept = [this.scrubNeeded, this.leastScrub, this.slipRows] as const;
    // Worked out where the model is, not moved to the origin as freeMotions does: that rounds the
    // frame's place in its last bits, and this must change nothing.
    // The motions the drag's own steps choose from (the free motions, the tyres scrubbing and lifting
    // within what's allowed): a joint that moves only as a tyre scrubs or lifts (a plate swinging as the
    // model rolls, the 8856) is a candidate too. The wheels on the ground are left out below.
    let motions: number[][];
    try {
      const basis = found ? found.basis : this.treeBasis();
      const inBasisAll = found ? found.motions : this.freeMotionsInBasis();
      // A motion that is one coordinate of the basis alone (a free hub spinning: on the 9397 Logging
      // Truck, most of them) is that coordinate's column, read off; the same numbers fromBasis gives.
      const toMotion = (z: number[]) => {
        let only = -1;
        for (let c = 0; c < z.length; c++) {
          if (z[c] === 0) continue;
          if (only >= 0) return fromBasis(z, basis);
          only = c;
        }
        return only < 0 ? fromBasis(z, basis) : basis.map((row) => row[only] * z[only]);
      };
      const all = inBasisAll.map(toMotion);
      motions = all;
    } finally {
      [this.scrubNeeded, this.leastScrub, this.slipRows] = kept;
    }
    const c = motions.map(control);
    const cc = c.reduce((sum, x) => sum + x * x, 0);
    // Each joint's axis (and a slide's point) where the model is, once: its rate in a motion is then
    // a few sums (see anyJointRate, which this works out the same way).
    const axes = this.mech.joints.map((joint) => ({ d: axisOf(joint.from, joint.to).transformDirection(this.poses[joint.bodyA]), p: joint.from.clone().applyMatrix4(this.poses[joint.bodyA]) }));
    const rates = this.mech.joints.map((joint, j) => {
      const { d, p } = axes[j];
      const [a, b] = [6 * joint.bodyA, 6 * joint.bodyB];
      return motions.map((m) => {
        if (joint.kind !== 'slide') return (m[b] - m[a]) * d.x + (m[b + 1] - m[a + 1]) * d.y + (m[b + 2] - m[a + 2]) * d.z;
        // A point's velocity on a body: the body's velocity at the origin plus its turning × the point.
        const v = (o: number) => [m[o + 3] + m[o + 1] * p.z - m[o + 2] * p.y, m[o + 4] + m[o + 2] * p.x - m[o] * p.z, m[o + 5] + m[o] * p.y - m[o + 1] * p.x];
        const [vb, va] = [v(b), v(a)];
        return (vb[0] - va[0]) * d.x + (vb[1] - va[1]) * d.y + (vb[2] - va[2]) * d.z;
      });
    });
    const size = (r: number[]) => Math.sqrt(r.reduce((sum, x) => sum + x * x, 0));
    const scale = Math.max(0, ...rates.map(size));
    const free = new Set<number>();
    const driven = new Set<number>();
    // A wheel on the ground (a tyre, or a track's wheel) is no free part: it rolls as the model goes.
    // Its joint is left out, neither free nor driven.
    const rolling = new Set(this.contactTreads.map((i) => this.mech.treads[i].body));
    // Each joint that turns in some motion that leaves the control still could, alone, stay still
    // while the control turns; together they may not (a steering linkage's joints, each of which some
    // motion keeps still, but not all at once). So: the motion that turns the control and keeps those
    // joints, all together, as still as it can (the least sum of their rates squared, as the rule's
    // tier would): the ones it keeps still are free and not driven; the ones it must move are driven,
    // with those whose rate is the control's in every motion.
    const candidates: number[] = [];
    rates.forEach((r, j) => {
      const { bodyA, bodyB } = this.mech.joints[j];
      if (rolling.has(bodyA) || rolling.has(bodyB)) return;
      if (size(r) <= 1e-6 * scale) return;
      const along = cc > 0 ? r.reduce((sum, x, i) => sum + x * c[i], 0) / cc : 0;
      const rest = size(r.map((x, i) => x - along * c[i]));
      if (rest <= 1e-6 * scale) driven.add(j);
      else candidates.push(j);
    });
    // A motion that turns one candidate alone and not the control can always undo that joint's turning
    // in any mix, touching nothing else: that joint is free, and it and the motion are left out of the
    // least squares (the same answer for the rest, from a far smaller problem: on the 9397, most).
    const tol = 1e-6 * scale;
    const privateOf = new Map<number, number>(); // candidate's place -> its motion
    const usedMotion = new Set<number>();
    for (let m = 0; m < motions.length; m++) {
      if (Math.abs(c[m]) > tol) continue;
      let only = -1;
      for (let k = 0; k < candidates.length; k++) {
        if (Math.abs(rates[candidates[k]][m]) <= tol) continue;
        if (only >= 0) { only = -2; break; }
        only = k;
      }
      if (only >= 0 && !privateOf.has(only)) { privateOf.set(only, m); usedMotion.add(m); }
    }
    const keepMotions = motions.map((_, m) => m).filter((m) => !usedMotion.has(m));
    const rest = candidates.map((_, k) => k).filter((k) => !privateOf.has(k));
    // First the cheap question, by the sparse null space: does some motion turn the control and leave
    // every one of them still? Then all are free. Only where none does, the least squares.
    const restRows = rest.map((k) => keepMotions.map((m) => rates[candidates[k]][m]));
    const keptC = keepMotions.map((m) => c[m]);
    let solved: number[] | null = null;
    if (cc > 0) {
      const none = restRows.length ? nullSpace(restRows, keepMotions.length) : keepMotions.map((_, i) => keepMotions.map((__, k) => (k === i ? 1 : 0)));
      const turns = none.some((v) => Math.abs(v.reduce((sum, x, i) => sum + x * keptC[i], 0)) > 1e-9 * Math.sqrt(v.reduce((sum, x) => sum + x * x, 0) * cc));
      solved = turns ? rest.map(() => 0) : this.stillestMix(restRows, keptC);
    }
    const still = solved ? candidates.map((_, k) => (privateOf.has(k) ? 0 : solved[rest.indexOf(k)])) : null;
    // The rule keeps still every joint the drag doesn't drive, not only those that move in the step's
    // first-order motions: closing the loops moves others (the 8856's plate, still in every free motion
    // but swung as the loops close).
    d.candidates = this.mech.joints.flatMap((joint, j) => (driven.has(j) || rolling.has(joint.bodyA) || rolling.has(joint.bodyB) || (this.drag.turning && j === this.drag.turning.joint) ? [] : [j]));
    for (const [k, j] of candidates.entries()) {
      if (!still) free.add(j);
      else if (Math.abs(still[k]) <= 1e-6) free.add(j);
      else driven.add(j);
    }
    d.free = free;
    d.driven = driven;
    d.kind = kind;
    if (setting('KINEBRICK_FREE_DEBUG')) console.error(`free parts, ${kind}: ${motions.length} motions; driven ${[...driven].join(' ')}; candidates ${candidates.join(' ')}; free ${[...free].join(' ')}; on ${this.freeRuleOn()}`);
  }

  // Of the mixes a of the motions with sum a·c = 1 (the control turning at rate 1), the one that keeps
  // the joints' rates (each row of `rows`, a joint's rate in each motion) least, summed squared; their
  // rates in it. Where some mix keeps them all still and turns the control, one of those.
  private stillestMix(rows: number[][], c: number[]): number[] {
    const k = c.length;
    const gram = Array.from({ length: k }, (_, a) => Array.from({ length: k }, (_, b) => rows.reduce((sum, r) => sum + r[a] * r[b], 0)));
    const { values, vectors } = symmetricEigen(gram);
    const top = Math.max(0, ...values);
    const tiny = 1e-12 * (top || 1);
    const onto = (v: number[]) => v.reduce((sum, x, i) => sum + x * c[i], 0);
    const nothing = vectors.filter((_, e) => values[e] <= tiny);
    const turnsNothing = nothing.reduce((sum, v) => sum + onto(v) ** 2, 0);
    let mix: number[];
    if (turnsNothing > 1e-12 * c.reduce((sum, x) => sum + x * x, 0)) {
      mix = new Array(k).fill(0);
      for (const v of nothing) v.forEach((x, i) => (mix[i] += (x * onto(v)) / turnsNothing));
    } else {
      const g = new Array(k).fill(0);
      vectors.forEach((v, e) => {
        if (values[e] <= tiny) return;
        v.forEach((x, i) => (g[i] += (x * onto(v)) / values[e]));
      });
      const cg = onto(g);
      mix = g.map((x) => x / cg);
    }
    return rows.map((r) => r.reduce((sum, x, i) => sum + x * mix[i], 0));
  }

  // The free-parts rule's choice (decisions 291, 295 and 309), made once, at a drag's first step, and kept
  // for the drag as its holds are: of the candidates (every joint the drag doesn't drive, but the wheels on
  // the ground and the control's), those that the motion turning the control with as few of them turning as
  // can (the least sum of their sizes, as static friction holds as many joints as it can), after the tiers
  // that come before turning, leaves still. Each weighs by the parts on its two bodies: of two equal answers,
  // the joint that carries fewer parts turns (an idle gear slips on its shaft rather than run a train of gears
  // and axles). Kept, the choice can't jump between equal answers from one step to the next.
  private chooseHeldJoints(joint: number, basis: number[][], motions: number[][]): number[] {
    const cands = this.drag.candidates;
    if (!cands.length || !motions.length) return [];
    const zs = orthonormalize(motions);
    const { turning, rateOf, rate, size } = this.measures(joint, basis);
    const partsOn = (this.bodyParts ??= this.mech.bodyOf.reduce((n, b) => ((n[b] = (n[b] ?? 0) + 1), n), new Array(this.bodyCount).fill(0)));
    const weight = cands.map((j) => partsOn[this.mech.joints[j].bodyA] + partsOn[this.mech.joints[j].bodyB]);
    const tier: Tier = { cost: (z) => cands.map((j, k) => weight[k] * this.basisJointRate(z, j, basis, rateOf)), sparse: true };
    // Before that, the tiers that come before turning in the drag's own choice (see leastTiers): what's mounted
    // on the car, its steering, friction pins, the housing, a car on two tyres kept from turning, and a ground
    // body kept from turning (see groundBody), and, in a ground wheel's drag, the tracks' twist. The rule takes
    // the place of the turning tiers only: else the 42123 McLaren Senna GTR, on two of its tyres, slid and swung
    // round on them, its drive train held, where rolling straight would turn it. Without the twist, the 42094
    // Tracked Loader's sprocket drag held its other track's road wheel axle (p1204), which turns as that track
    // rolls, and so turned on the spot about that track.
    const first = this.leastTiers(joint, turning, rateOf, size, basis).slice(0, 9);
    const z = leastTurning(zs, rate, [...first, tier, { cost: size, joints: true }]);
    if (!z) return [];
    const c = Math.abs(rate(z));
    if (!(c > 0)) return [];
    const rates = new Map(cands.map((j) => [j, Math.abs(this.basisJointRate(z, j, basis, rateOf)) / c]));
    let held = cands.filter((j) => rates.get(j)! <= 1e-6);
    // The choice is a least-squares answer, so a joint it leaves still to rounding may still have to turn a
    // hair for the control to turn at all: held, it leaves no motion that turns it. Then the held joints that
    // the choice turns most are let go, the most first, until a motion turns the control (the 8880 Super Car,
    // rolled back from where it was rolled to: the choice kept its engine still to 2.6e-7 of the wheel's turn,
    // and held so, the car could only roll on play, and stopped at once with the engine left turned).
    const reach = Math.max(0, ...zs.map((m) => Math.abs(rate(m))));
    const turnsControl = (js: number[]) => {
      if (!js.length) return true;
      const rows = js.map((j) => zs.map((m) => this.basisJointRate(m, j, basis, rateOf)));
      const left = mixes(zs, nullSpace(rows, zs.length));
      return left.some((m) => Math.abs(rate(m)) > 1e-6 * reach * Math.hypot(...m));
    };
    while (held.length && !turnsControl(held)) {
      const most = Math.max(...held.map((j) => rates.get(j)!));
      held = most > 0 ? held.filter((j) => rates.get(j)! < most / 10) : [];
    }
    return held;
  }
  private bodyParts: number[] | null = null;
  // The joints of the wheels tracks and chains run round that their links alone keep off balance: each link lies
  // no farther from the axle than the loop runs, so the body's middle no farther than their share of it.
  private linkedWheels(): Set<number> {
    const { loops, centers } = this.mech;
    const linksOn = new Map<number, number>();
    for (const l of loops ?? []) for (const p of l.links) linksOn.set(this.mech.bodyOf[p], (linksOn.get(this.mech.bodyOf[p]) ?? 0) + 1);
    return new Set((loops ?? []).flatMap((l) => l.wheels.flatMap((w) => {
      const j = this.mech.joints[w.joint];
      if (!centers || j.kind !== 'revolute' || this.parentJoint[w.body] !== w.joint) return [];
      const d = axisOf(j.from, j.to);
      const off = centers[w.body].clone().sub(j.from);
      const share = (linksOn.get(w.body) ?? 0) / this.mech.bodies[w.body].parts.length;
      return off.addScaledVector(d, -off.dot(d)).length() <= share * (l.path.points[w.point].radius ?? 0) + BALANCE ? [w.joint] : [];
    })));
  }
  private loopWheels: Set<number> | null = null;

  // A joint's rate in a motion in the tree basis's coordinates: a turning joint's turning (rateOf), a
  // slide's sliding along its axis.
  private basisJointRate(z: number[], j: number, basis: number[][], rateOf: (z: number[], i: number) => number): number {
    const joint = this.mech.joints[j];
    if (joint.kind !== 'slide') return rateOf(z, j);
    const p = joint.from.clone().applyMatrix4(this.poses[joint.bodyA]);
    const d = axisOf(joint.from, joint.to).transformDirection(this.poses[joint.bodyA]);
    const twist = (b: number) => [0, 1, 2, 3, 4, 5].map((k) => dot(basis[6 * b + k], z));
    const at = (t: number[]) => new Vector3(t[3], t[4], t[5]).add(new Vector3(t[0], t[1], t[2]).cross(p));
    return at(twist(joint.bodyB)).sub(at(twist(joint.bodyA))).dot(d);
  }

  // The row that holds a joint still (see Drag.heldJoints and holds.ts): a turning joint's turning about
  // its axis, a slide's sliding.
  heldJointRow(j: number): BodyRow {
    const joint = this.mech.joints[j];
    if (joint.kind === 'slide') return this.slideRow(joint);
    const d = axisOf(joint.from, joint.to).transformDirection(this.poses[joint.bodyA]);
    const row = new BodyRow(6 * this.bodyCount);
    for (let k = 0; k < 3; k++) {
      row.add(6 * joint.bodyB + k, d.getComponent(k));
      row.sub(6 * joint.bodyA + k, d.getComponent(k));
    }
    return row;
  }

  // Whether the free-parts rule holds for this drag (see Options.freeParts): 'all', or 'wheels' and a
  // wheel on the ground.
  freeRuleOn(): boolean {
    const f = this.options.freeParts;
    return this.drag.free !== null && (f === 'all' || (f === 'wheels' && this.drag.kind === 'wheel'));
  }

  // The free-parts rule for a push that doesn't go by the tiers (see push.ts): of `motions` (motion
  // vectors), the mixes that leave every candidate joint still, if any; else `motions` as they are.
  // The push's first step chooses (all the candidates, if some motion leaves them all still, else none),
  // and the choice is kept for the push as holds (Drag.heldJoints): its later steps' motions have the rows.
  freeStill(motions: number[][]): number[][] {
    if (!this.freeRuleOn() || !this.drag.candidates.length || !motions.length) return motions;
    if (this.drag.heldJoints.size) return motions;
    const rows = this.drag.candidates.map((j) => motions.map((m) => this.anyJointRate(m, j)));
    const mix = nullSpace(rows, motions.length);
    if (!mix.length) return motions;
    this.drag.heldJoints = new Set(this.drag.candidates);
    return orthonormalize(mix.map((a) => combine(motions, a)));
  }

  // A joint's rate in a motion: a turning joint's turning about its axis, a slide's sliding along it.
  private anyJointRate(motion: number[], j: number): number {
    const joint = this.mech.joints[j];
    if (joint.kind !== 'slide') return this.jointRate(motion, j);
    const d = axisOf(joint.from, joint.to).transformDirection(this.poses[joint.bodyA]);
    const p = joint.from.clone().applyMatrix4(this.poses[joint.bodyA]);
    return this.pointVelocity(motion, joint.bodyB, p).sub(this.pointVelocity(motion, joint.bodyA, p)).dot(d);
  }

  // Whether a joint turns a wheel on the ground (a drag of it is a wheel drag for the free-parts rule):
  // one of its bodies carries a tread that touches the ground (a tyre, or a track's wheel), or is a wheel
  // of a track that does (a sprocket above the ground, driving a track whose run is on it).
  private wheelTurned(joint: number): boolean {
    const { bodyA, bodyB } = this.mech.joints[joint];
    const bodies = [bodyA, bodyB];
    if (this.contactTreads.some((i) => bodies.includes(this.mech.treads[i].body))) return true;
    const onGround = new Set(this.contactTreads.flatMap((i) => (this.mech.treads[i].track === undefined ? [] : [this.mech.treads[i].track])));
    return this.mech.treads.some((t) => t.track !== undefined && onGround.has(t.track) && bodies.includes(t.body));
  }

  // KINEBRICK_FREE_COUNT=1: how far each joint has moved since the count last looked (the turn
  // between its two bodies, or the slide), added up over the drag, and how far the control has.
  // Counted over every joint, the free ones picked out at the drag's end.
  // `start`: the drag's first step is about to be taken (before its classification is made).
  countFree(grabPoint: Vector3 | null = null, start = false) {
    const d = this.drag;
    if (!d.free && !start) return;
    const rel = this.mech.joints.map((j) => this.poses[j.bodyA].clone().invert().multiply(this.poses[j.bodyB]));
    if (!d.counted) {
      d.counted = { rel, moved: rel.map(() => 0), travel: 0, grab: grabPoint };
      return;
    }
    const q = new Quaternion();
    this.mech.joints.forEach((j, i) => {
      const step = d.counted!.rel[i].clone().invert().multiply(rel[i]);
      if (j.kind === 'slide') d.counted!.moved[i] += new Vector3().setFromMatrixPosition(step).length();
      else d.counted!.moved[i] += 2 * Math.acos(Math.min(1, Math.abs(q.setFromRotationMatrix(step).w)));
    });
    if (d.turning) d.counted.travel = d.counted.moved[d.turning.joint];
    else if (grabPoint && d.counted.grab) d.counted.travel += grabPoint.distanceTo(d.counted.grab);
    d.counted.rel = rel;
    if (grabPoint) d.counted.grab = grabPoint;
  }

  static freeCounts: { kind: Drag['kind']; free: number; driven: number; travel: number; most: number; mostJoint: number; over: number }[] = [];
  private countFreeDrag() {
    const d = this.drag;
    if (!d.free || !d.counted || !(d.counted.travel > 0)) return;
    let most = 0;
    let mostJoint = -1;
    let over = 0;
    for (const j of d.free) {
      const m = d.counted.moved[j];
      if (m > most) [most, mostJoint] = [m, j];
      if (m > 1e-6 * d.counted.travel) over++;
    }
    const moving = this.mech.joints.map((_, j) => [j, d.counted!.moved[j]] as [number, number]).filter(([, m]) => m > 1e-6 * d.counted!.travel).sort((x, y) => y[1] - x[1]);
    const cands = new Set(d.candidates);
    const topMoving = moving.slice(0, 8).map(([j, m]) => `${j}${cands.has(j) ? 'c' : d.driven!.has(j) ? 'd' : ''}:${m.toFixed(3)}`).join(' ');
    // The held revolutes whose child is off balance (its middle BALANCE or more off the axis, as
    // leastTiers has it) about an axis that isn't upright, while what it turns on turns in the drag
    // (some joint on its path to the frame moved): parts that weight would hang, held to their
    // carrier (decision 487's count, the 8859's brick on its drive shaft). Of the joints as first
    // chosen, each as joint:part:offset, with a ~ where it had given way by the drag's end.
    const counted = d.counted;
    const offBalance = this.mech.centers ? [...d.firstHeld].flatMap((j) => {
      const joint = this.mech.joints[j];
      if (joint.kind !== 'revolute') return [];
      const child = this.parentLink(joint.bodyB)?.joint === j ? joint.bodyB : this.parentLink(joint.bodyA)?.joint === j ? joint.bodyA : -1;
      if (child < 0) return [];
      const carrier = child === joint.bodyB ? joint.bodyA : joint.bodyB;
      const from = joint.from.clone().applyMatrix4(this.poses[joint.bodyA]);
      const axis = axisOf(joint.from, joint.to).transformDirection(this.poses[joint.bodyA]);
      if (upright(axis)) return [];
      const off = this.mech.centers![child].clone().applyMatrix4(this.poses[child]).sub(from);
      const offAxis = off.sub(axis.clone().multiplyScalar(off.dot(axis))).length();
      if (offAxis < BALANCE) return [];
      let turned = 0;
      for (let b = carrier, l = this.parentLink(b); l; b = l.parent, l = this.parentLink(b)) turned += counted.moved[l.joint] ?? 0;
      return turned > 1e-6 * counted.travel ? [`${d.heldJoints.has(j) ? '' : '~'}${j}:p${this.mech.bodies[child].parts[0]}:${offAxis.toFixed(0)}`] : [];
    }) : [];
    Kinematics.freeCounts.push({ kind: d.kind, free: d.free.size, driven: d.driven!.size, candidates: d.candidates.length, held: d.heldJoints.size, travel: d.counted.travel, most, mostJoint, over, topMoving, offBalance } as never);
  }

  // ---------------------------------------------------------------------------
  // The equations

  private equations(): BodyRow[] {
    return this.buildEquations(null, null);
  }

  // The equations, as rows: each kind of connection's in turn (see CONNECTIONS). If `gaps` is given, it also gets, for each row, the value its
  // motion should take to close the gap in a joint the tree doesn't follow (how far the joint
  // has come apart), or 0 for every other row (see closeLoops).
  // If `slip` is given, it gets, for each tyre on the ground, a row for how fast it scrubs
  // sideways and one for how fast it travels.
  // With `skipTree`, the tree's joints are left out, for solving in the tree's coordinates
  // (see treeBasis), which keep them together anyway.
  // `weights`, if given, gets how much each row counts in closing loops (see DRIVE_WEIGHT).
  // `play`, if given, gets for each row of a joint that closes a loop how much it counts in
  // taking up play (1, or STUD for a turning row), and 0 for every other row (see playMotion).
  // `racks`, if given, gets the rows of the gears that mesh with a rack.
  private buildEquations(gaps: number[] | null, slip: Slip<BodyRow> | null, skipTree = false, weights: number[] | null = null, play: number[] | null = null, racks: Set<BodyRow> | null = null): BodyRow[] {
    const rows: BodyRow[] = [];
    // What a drag can't reach is held where it is on the frame (see holds), so a row on nothing
    // but those bodies and the frame has nothing left to say, but its rounding: left out, so that
    // can't hold back what the drag moves. (The 855 Mobile Crane's hook block hangs from the boom
    // on a string whose rows are a hundred-thousandth out when the whole crane moves as one. Held
    // with the boom, it turned the car a little as it rolled, until the rolling stopped.) Only
    // tyres touch the ground, and they're always in reach.
    const held = this.drag.outOfReach;
    let all = true; // whether every row is kept: the holds' own always are
    // (Over the row's places in order, passing 0s and the frame's, as it went over every number.)
    const onlyHeld = (row: BodyRow) => {
      let touches = false;
      for (const [i, x] of row.entries()) {
        const b = Math.floor(i / 6);
        if (b < 1 || x === 0) continue;
        if (!held.has(b)) return false;
        touches = true;
      }
      return touches;
    };
    const eq: Equations = {
      n: 6 * this.bodyCount,
      gaps: gaps !== null,
      skipTree,
      racks,
      slip,
      add: (row: BodyRow, gap = 0, weight = 1, playScale = 0) => {
        if (!all && onlyHeld(row)) return;
        rows.push(row);
        this.traceNames?.push(this.traceName);
        gaps?.push(gap);
        weights?.push(weight);
        play?.push(playScale);
      },
    };
    for (const connection of CONNECTIONS) {
      if (this.traceNames) this.traceName = connection.name;
      all = connection === holds || held.size === 0;
      connection(this, eq);
    }
    // A slide held at an end of its travel slides no further (see endHeld). Closing the loops, one
    // past its end is brought back to it: a step's second-order drift may push it on (the 9397's
    // plough, 3.5×10⁻⁴ LDU). One within LIMIT_TOLERANCE of its end is left where it is: brought
    // back too, the 42079 Heavy Duty Forklift's mast, tilted on play, stopped at 0.07 radians of the
    // 0.21 asked (tests/keep-ahead.test.ts); why is not traced.
    all = true;
    if (this.traceNames) this.traceName = 'slide ends';
    for (const j of new Set([...this.endHeld, ...this.pushHeld])) {
      const joint = this.mech.joints[j];
      const offset = this.slideOffset(j);
      let gap = 0;
      if (gaps && joint.range && offset > joint.range[1] + LIMIT_TOLERANCE) gap = joint.range[1] - offset;
      if (gaps && joint.range && offset < joint.range[0] - LIMIT_TOLERANCE) gap = joint.range[0] - offset;
      eq.add(this.slideRow(joint), gap);
    }
    // A cylinder's slide that its air holds (see airHeld): it slides no further, and closing the
    // loops brings it back to where it is held.
    if (this.traceNames) this.traceName = 'air held';
    for (const [j, at] of this.airHeld) eq.add(this.slideRow(this.mech.joints[j]), gaps ? at - this.slideOffset(j) : 0);
    return rows;
  }

  // The cylinders' slides that their air holds from now on, each where it stands (see airHeld):
  // airDrive's `held`, for the valves' places. Replaces the set held before; an empty list lets
  // them all go. Only slides.
  // Given with the model where it starts (every joint and tread as at the start, see reset), the
  // set is also the air as built, which reset puts back.
  holdByAir(joints: number[]) {
    this.airHeld = new Map(joints.filter((j) => this.mech.joints[j]?.kind === 'slide').map((j) => [j, this.slideOffset(j)]));
    if (this.jointAngles.every((a) => a === 0) && this.treadTravel.every((t) => t === 0)) this.airAtStart = [...this.airHeld.keys()];
  }

  // How far a turning joint has turned since the model was built: bodyB against bodyA, about the
  // joint's axis from -> to (radians, -π to π), read from where the bodies are, so for a joint in a
  // loop as for one in the tree (see Joint.turnStops).
  revoluteTurn(joint: number): number {
    const j = this.mech.joints[joint];
    const relative = (poses: Matrix4[]) => poses[j.bodyA].clone().invert().multiply(poses[j.bodyB]);
    const start = this.startPoses.length ? this.startPoses : this.poses.map(() => new Matrix4());
    const turn = relative(this.poses).multiply(relative(start).invert());
    const q = new Quaternion().setFromRotationMatrix(turn);
    const axis = axisOf(j.from, j.to);
    return 2 * Math.atan2(q.x * axis.x + q.y * axis.y + q.z * axis.z, q.w);
  }

  // A turning joint with places (see Joint.turnPlaces: a valve's lever) turned to the nearest of
  // them, as a lever let go clicks into its place. `allowed` as for turnJoint. Returns how far it
  // turned.
  snapToPlace(joint: number, allowed?: () => boolean): number {
    const places = this.mech.joints[joint].turnPlaces;
    if (!places?.length) return 0;
    const turn = this.revoluteTurn(joint);
    const nearest = places.reduce((a, b) => (Math.abs(b - turn) < Math.abs(a - turn) ? b : a));
    if (Math.abs(nearest - turn) < 1e-9) return 0;
    // Not a drag asked on: a lever that a turn left a tenth of a degree before its stop still clicks into the place there.
    this.endAt = null;
    return this.turnJoint(joint, nearest - turn, allowed);
  }

  // The slides the air holds now (see holdByAir).
  airHeldSlides(): number[] {
    return [...this.airHeld.keys()];
  }

  // A slide the air holds from now on where it stands, beside those held already (see airHeld): a
  // driven slide dropped from the drive (see driveSlides), its air still pressing it to where it
  // stopped.
  private holdOneByAir(joint: number) {
    this.airHeld.set(joint, this.slideOffset(joint));
  }

  // The motion that slides each of `drives` its way at once, each at the same rate (1 LDU for each
  // unit of motion), the rest of the mechanism moving as little as it can: of the free motions (with
  // everything held as it is now: a drag's holds, the air-held slides, the tyres on the ground), the
  // mix of least size whose driven slides go so. Null where the free motions can't slide them all
  // so (one of them can't move, or two are tied so that one can't go as fast as the other), or where
  // there are none. What driveSlides takes each step, and what a caller asks when it chooses holds
  // as for a drag (see holdWhatTheDragDoesntNeed).
  // As a motor's turn does (the least-motion tiers' first), the frames stand still where some such
  // mix drives the slides: else the 8049's boom-top cylinder, driven out, carried the whole tractor
  // (503 of its 508 parts moved). Only where none does may a frame move.
  // And as a drag holds what it doesn't need (see holdWhatTheDragDoesntNeed), the joints that the
  // least-size motion moves besides the driven slides are held still, one by one from the slowest,
  // wherever the drive still goes with them held: a valve's lever on its hinge (the 42080's, moved
  // a hair past its stop by each step, so every step was refused), a slide that rests at its end
  // (the 8285's), a free part that swings (the 8868's claw head). The joints so held are kept for the
  // next step of the same drive while it still goes with them (see driveStill).
  slideDriveMotion(drives: { joint: number; way: 1 | -1 }[]): number[] | null {
    if (!drives.length) return null;
    const all = this.freeStill(this.freeMotions());
    if (!all.length) return null;
    const frameRows = this.frames.flatMap((f) => [0, 1, 2, 3, 4, 5].map((k) => all.map((m) => m[6 * f + k])));
    const still = frameRows.length ? mixes(all, nullSpace(frameRows, all.length)) : all;
    const key = `${drives.map((d) => `${d.joint}:${d.way}`).join(',')}|${[...this.airHeld.keys()].join(',')}`;
    const driven = new Set(drives.map((d) => d.joint));
    // Not the wheels a string runs over: they turn as it runs, though each only hangs on its axle. Held,
    // the 8854's boom couldn't go up with its hook on its rope, and its crane was slewed 0.9 radians for
    // each LDU of the cylinders instead.
    const runs = new Set((this.mech.strings ?? []).flatMap((s) => s.pulleys.map((w) => w.joint).filter((j) => j >= 0)));
    for (const space of [still.length ? orthonormalize(still) : [], all]) {
      if (!space.length) continue;
      // Each joint's rate in each motion of the space, worked out once for the step.
      const rows = new Map<number, number[]>();
      const row = (j: number) => {
        let r = rows.get(j);
        if (!r) rows.set(j, (r = space.map((m) => this.anyJointRate(m, j))));
        return r;
      };
      const solve = (held: number[]) => this.slideDriveIn(space, drives, held, row);
      const motion = solve([]);
      if (!motion) continue;
      // The joints a motion moves besides the driven slides, by more than a thousandth of its
      // fastest joint: smaller rates are the loops' own, not a part that swings.
      const rate = (m: number[], j: number) => Math.abs(this.anyJointRate(m, j));
      const movingIn = (m: number[], skip: number[]) => {
        const rates = this.mech.joints.map((J, j) => (J.kind === 'ball' || driven.has(j) ? 0 : rate(m, j)));
        const fastest = Math.max(...rates);
        return rates.flatMap((r, j) => (r > 1e-3 * fastest && !skip.includes(j) && !runs.has(j) ? [j] : []));
      };
      // The joints held at the last step of the same drive first, where they still let it go and
      // nothing new starts to move; else those and the joints the motion now moves, from the
      // fastest: each step, as the mechanism turns, more may move (the 8868's claw head, held at the
      // first step only, swung 11.6 degrees over the stroke), and the needless motion that is
      // largest goes first (tried from the slowest, a joint that moved most could no longer be held).
      // All at once, in batches of DRIVE_STILL_TRIED: one batch a step, the 8110's crane took six
      // steps to find the hundred it holds, and until then moved the rest for nothing.
      // What moved at the last step and could not be held (`movers`: the crane's own arm, as its cylinder
      // lifts it) moves again. Asked that nothing at all move but what is held, no step of a cylinder
      // that moves anything was taken so, and every step searched afresh: 122 solves of up to 117 holds a
      // step on the 8110 Unimog's crane, 1.3 s for each LDU of its stroke.
      const last = this.driveStill.get(key) ?? null;
      const kept = last?.joints ?? [];
      if (last) {
        const found = kept.length ? solve(kept) : motion;
        if (found && movingIn(found, kept).every((j) => last.movers.has(j))) return found;
      }
      // On the drive's working set, no search: the step is worked in full, which makes the set afresh.
      if (this.wsActive) return null;
      const byRate = (m: number[], skip: number[]) => {
        const rates = new Map(movingIn(m, skip).map((j) => [j, rate(m, j)]));
        return [...rates.keys()].sort((x, y) => rates.get(y)! - rates.get(x)! || x - y);
      };
      // A joint that only hangs (in no closed loop of joints but those through the driven slides:
      // what is beyond it hangs on it alone, the drive aside) first, after the last step's: gravity
      // keeps it still. Tried with the faster joints, the 8868's claw head (j116, on its arm, in a
      // loop only through the claw's own driven cylinder) couldn't be held once five of them were,
      // though it could alone, and swung up into the arm.
      const loops = this.findLoopJoints(driven);
      const hold = this.holdable(drives.map((d) => row(d.joint).map((x) => d.way * x)), row);
      const tried = new Set(kept);
      const chosen = hold(kept).held;
      let best = motion;
      for (let more = byRate(motion, kept); more.length; ) {
        for (let i = 0; i < more.length; i += DRIVE_STILL_TRIED) {
          const some = more.slice(i, i + DRIVE_STILL_TRIED);
          for (const j of some) tried.add(j);
          chosen.push(...hold([...some.filter((j) => !loops.has(j)), ...some.filter((j) => loops.has(j))]).held);
        }
        if (!chosen.length) break;
        best = combine(space, hold([]).mix);
        // Held, those leave another motion, which may move a joint that stood next to still in the first: asked too, till
        // none is new. The 8868's loose claw finger (j123) moved by less than a thousandth in it where its claw stood
        // 10.1 or 2.5 LDU from closed, was never asked, and then turned 0.043 radian for each LDU (found 1 January 2027).
        more = byRate(best, [...tried]);
      }
      // What moves all the same is the next step's `movers`.
      if (this.driveStill.size >= 8 && !last) this.driveStill.clear();
      this.driveStill.set(key, { joints: chosen, movers: new Set(movingIn(best, chosen)) });
      return best;
    }
    return null;
  }

  // The joints a drive holds still (see slideDriveMotion), by its slides, their ways and the slides the air
  // holds: kept from stroke to stroke, as the drives' working sets are (see driveSets). Kept for the last one
  // only, a valve's lever put over to and fro had each stroke of the 8110 Unimog's crane search the whole
  // truck twice again, 5 to 6 s, though it had gone that way two strokes before.
  private driveStill = new Map<string, { joints: number[]; movers: Set<number> }>();

  // Tells which of the joints asked, taken in turn, can be held still while the drive goes on, each beside
  // those before it, in this call and in those before: `drives` the driven slides' rows (each to go at rate 1), `row` a joint's rate in each
  // free motion. What solving for each in turn says (see slideDriveIn), from one basis of the rows
  // held so far: a joint whose row is not in their span can be held, and the least-size mix changes by
  // its own part of that row; one in their span can be if the mix leaves it still already. Solved afresh
  // for each, a stroke's search took the cube of what it held for every joint it tried. Gives them,
  // and that mix of the free motions.
  private holdable(drives: number[][], row: (j: number) => number[]): (asked: number[]) => { held: number[]; mix: number[] } {
    const basis: number[][] = [];
    let mix: number[] = new Array(drives[0]?.length ?? 0).fill(0);
    let largest = 0;
    // Adds a row the mix is to meet at `rate`: false where the rows before it already say otherwise.
    const add = (r: number[], rate: number): boolean => {
      const size = dot(r, r);
      let own = r;
      for (let pass = 0; pass < 2; pass++) for (const q of basis) {
        const along = dot(own, q);
        own = own.map((x, i) => x - along * q[i]);
      }
      const rest = dot(own, own);
      const off = rate - dot(r, mix);
      if (!(rest > 1e-9 * Math.max(largest, size))) return Math.abs(off) < 1e-3;
      largest = Math.max(largest, size);
      mix = mix.map((x, i) => x + (off / rest) * own[i]);
      const length = Math.sqrt(rest);
      basis.push(own.map((x) => x / length));
      return true;
    };
    for (const r of drives) add(r, 1);
    return (asked) => ({ held: asked.filter((j) => add(row(j), 0)), mix });
  }

  // slideDriveMotion among `free` (orthonormal motions), with `held` joints still: the least-size
  // mix c of them whose driven slides go their ways at rate 1 and whose held joints don't turn or
  // slide, one small system (a row for each, `row` giving a joint's rate in each motion) of the
  // size of the drives and holds, not of the motions. Null where no mix does so.
  private slideDriveIn(free: number[][], drives: { joint: number; way: 1 | -1 }[], held: number[] = [], row: (j: number) => number[] = (j) => free.map((m) => this.anyJointRate(m, j))): number[] | null {
    if (!free.length) return null;
    const a = [...drives.map((d) => row(d.joint).map((x) => d.way * x)), ...held.map((j) => row(j))];
    const target = [...drives.map(() => 1), ...held.map(() => 0)];
    // The least-size mix c with a·c = target: c = aᵀ y, (a aᵀ) y = target.
    const gram = a.map((r) => a.map((q) => dot(r, q)));
    const largest = Math.max(...gram.map((r, i) => r[i]));
    if (!(largest > 1e-12)) return null;
    const y = solveSymmetric(gram, target, 1e-9 * largest);
    const c = free.map((_, i) => a.reduce((sum, r, k) => sum + r[i] * y[k], 0));
    // Each driven slide its way at the rate asked, to a part in a thousand, and each held joint
    // still, to a thousandth of that.
    const at = a.map((r) => dot(r, c));
    if (!drives.every((_, k) => Math.abs(at[k] - 1) < 1e-3) || !held.every((_, k) => Math.abs(at[drives.length + k]) < 1e-3)) return null;
    return combine(free, c);
  }

  // Whether the air drives slides now. Its steps close the loops with no tier to choose among free motions, and a
  // round that chases the last of a gap that is only rounding moves what is nearly free at random: the 8862 Backhoe's
  // arm, its loops closed to 1.2e-9 LDU, was swung on its slew by up to 6e-4 radian in each step, 0.0135 in all.
  private drivingSlides = false;

  // The air's drive (decision 513, B2b's second piece): slides each of `drives` (airDrive's, a
  // slide joint and its way) up to `step` LDU its way, together and at the same rate, the rest of
  // the mechanism following as little as it can (see slideDriveMotion), in steps of MAX_SLIDE_STEP
  // at most. `allowed` (given) says whether a step may stand: two parts passing through each other,
  // say; the slides' own ends and every other slide's are the drive's, not `allowed`'s. A slide that
  // reaches an end of its travel stops there; one whose step `allowed` refuses at the least step,
  // where holding it lets the others go on, stops where it is; either way it is dropped from the
  // drive and held by its air (see airHeld), and the others go on. A step refused otherwise is
  // halved, down to LEAST_SLIDE_STEP; the drive stops where none is left that can go. Returns how
  // far each of `drives` went (LDU, its way), and why each that stopped did: 'end' (its travel's),
  // 'blocked' (`allowed` refused it), 'stuck' (no motion slides it, or the others with it).
  driveSlides(drives: { joint: number; way: 1 | -1 }[], step: number, allowed: () => boolean = () => true): { went: number[]; stopped: { joint: number; why: 'end' | 'blocked' | 'stuck' }[] } {
    const went = drives.map(() => 0);
    const stopped: { joint: number; why: 'end' | 'blocked' | 'stuck' }[] = [];
    let active = drives.map((_, i) => i);
    const drop = (i: number, why: 'end' | 'blocked' | 'stuck') => {
      active = active.filter((k) => k !== i);
      stopped.push({ joint: drives[i].joint, why });
      this.holdOneByAir(drives[i].joint);
    };
    // How far a driven slide may still go its way before its travel's end (Infinity with no range).
    const room = (i: number) => {
      const { joint, way } = drives[i];
      const range = this.mech.joints[joint].range;
      if (!range) return Infinity;
      return Math.max(0, way > 0 ? range[1] - this.slideOffset(joint) : this.slideOffset(joint) - range[0]);
    };
    // Every other slide within its travel (see atLimit), the driven ones too.
    const withinEnds = () => this.atLimit() === null;
    // The valve feeds the driven slides: their air no longer holds them.
    for (const d of drives) this.airHeld.delete(d.joint);
    let most = MAX_SLIDE_STEP;
    let left = step;
    let before: KinematicsState | null = null;
    // Slides that a step left past an end of their travel though the drive's motion didn't push them
    // there (closing the loops did, to second order) are held at that end for the rest of the drive,
    // as a turn holds them (see turnHeld; decision 192), and the step taken again. Left free, the
    // 8285's slide j249 (p2270 in p2273), resting at its end while the air drives the wheel-lift
    // arm, was carried a hair past it by each step and brought back to the limit's tolerance, where
    // each step's limit test came out either way by rounding: the steps were refused and halved in
    // a pattern rounding chose, and the drive stopped 17.4, 17.93 or 20.06 LDU out by the path its
    // lever had turned on (decision 641).
    const endWas = this.endHeld;
    this.endHeld = new Set(endWas);
    const driven = new Set(drives.map((d) => d.joint));
    // A step that the working set couldn't take (see DriveSet) is worked again in full.
    let inFull = false;
    this.drivingSlides = true;
    try {
      while (left > 1e-9 && active.length) {
        // A slide at its end already stops there.
        for (const i of [...active]) if (room(i) <= SLIDE_END_NEAR) drop(i, 'end');
        if (!active.length) break;
        const key = this.driveSetKey(active.map((i) => drives[i]));
        const set = inFull ? null : this.driveSetFor(key);
        const on = <T>(work: () => T): T => (set ? this.onDriveSet(set, work) : work());
        let motion = on(() => this.slideDriveMotion(active.map((i) => drives[i])));
        if (!motion && set) {
          this.wsStats.airBack.motion = (this.wsStats.airBack.motion ?? 0) + 1;
          inFull = true;
          continue;
        }
        if (!motion) {
          // Stuck together: the slide that, dropped, lets the others go is dropped; else all stop.
          const alone = active.find((i) => this.slideDriveMotion(active.filter((k) => k !== i).map((k) => drives[k])) !== null);
          if (alone === undefined || active.length === 1) {
            for (const i of [...active]) drop(i, 'stuck');
            break;
          }
          drop(alone, 'stuck');
          continue;
        }
        // To the nearest end of a driven slide's travel at most: that slide stops there.
        const ends = Math.min(...active.map(room));
        const amount = Math.min(left, most, ends);
        before = this.snapshot();
        const from = active.map((i) => this.slideOffset(drives[i].joint));
        const gap = on(() => this.advance(motion!, amount));
        // Each driven slide gone its way, by half the step to half as much again: closing the loops
        // may keep less of a step than its first order says (the 42080's boom pair kept 72% of each
        // step, at any size, with the loops closed to 1e-12: four of the seven free motions that
        // slide its cylinder keep that share of it), and the slides go on so. A slide that goes the
        // other way, or hardly at all, is off its way: a dead point, or a motion the loops refuse.
        const share = (i: number, k: number) => (drives[i].way * (this.slideOffset(drives[i].joint) - from[k])) / amount;
        const onWay = active.every((i, k) => share(i, k) >= 0.5 && share(i, k) <= 1.5);
        const back = !set ? null : !onWay ? 'way' : gap > DRIVE_GAP_SHARE * set.gap ? 'gap' : null;
        if (back) {
          this.wsStats.airBack[back] = (this.wsStats.airBack[back] ?? 0) + 1;
          this.restore(before);
          before = null;
          inFull = true;
          continue;
        }
        const past = onWay ? this.slidesPastEnds().filter((j) => !driven.has(j) && !this.endHeld.has(j) && !this.pushedPastEnds(motion!, 1, 0).includes(j)) : [];
        if (past.length) {
          this.restore(before);
          before = null;
          for (const j of past) this.endHeld.add(j);
          continue;
        }
        if (onWay && withinEnds() && allowed()) {
          active.forEach((i, k) => (went[i] += drives[i].way * (this.slideOffset(drives[i].joint) - from[k])));
          left -= amount;
          most = Math.min(MAX_SLIDE_STEP, most * 2);
          if (set) this.wsStats.airSmall++;
          else {
            this.wsStats.airFull++;
            this.learnDriveSet(key, motion, gap);
          }
          inFull = false;
          before = null;
          continue;
        }
        this.restore(before);
        before = null;
        if (most > LEAST_SLIDE_STEP && amount > LEAST_SLIDE_STEP) {
          most = Math.max(LEAST_SLIDE_STEP, Math.min(most, amount) / 2);
          continue;
        }
        // Refused at the least step on the working set: only the step in full says so for good.
        if (set) {
          this.wsStats.airBack.refused = (this.wsStats.airBack.refused ?? 0) + 1;
          inFull = true;
          continue;
        }
        // Refused at the least step: the slide whose hold lets the others take it stops; else all.
        // Only where the step was refused, not where the slides left their way: the 42080's pair,
        // off its way at every size, had one slide named blocked and the other then stuck.
        const blocked = onWay && active.length > 1 ? active.find((i) => {
          const rest = active.filter((k) => k !== i);
          const m = this.slideDriveMotion(rest.map((k) => drives[k]));
          if (!m) return false;
          const b = this.snapshot();
          const at = this.airHeld.get(drives[i].joint);
          this.holdOneByAir(drives[i].joint);
          const was = rest.map((k) => this.slideOffset(drives[k].joint));
          this.advance(m, LEAST_SLIDE_STEP);
          // The others gone their way (as onWay asks), and the step allowed.
          const ok = rest.every((k, n) => {
            const s = (drives[k].way * (this.slideOffset(drives[k].joint) - was[n])) / LEAST_SLIDE_STEP;
            return s >= 0.5 && s <= 1.5;
          }) && withinEnds() && allowed();
          this.restore(b);
          if (at === undefined) this.airHeld.delete(drives[i].joint);
          else this.airHeld.set(drives[i].joint, at);
          return ok;
        }) : undefined;
        if (blocked === undefined) {
          // A slide within the least step of its end has reached it (the 42080's boom pair, whose
          // steps keep 72% of themselves, came within 0.013 LDU of the end and no step was left).
          for (const i of [...active]) drop(i, room(i) <= LEAST_SLIDE_STEP ? 'end' : onWay ? 'blocked' : 'stuck');
          break;
        }
        drop(blocked, 'blocked');
        most = MAX_SLIDE_STEP;
      }
    } catch (err) {
      if (!(err instanceof NotFinite)) throw err;
      if (before) this.restore(before);
      this.refuseNotFinite(err);
      for (const i of [...active]) drop(i, 'stuck');
    } finally {
      this.drivingSlides = false;
      this.endHeld = endWas;
    }
    return { went, stopped };
  }

  // A drive's working sets (see driveSlides), as a drag's (see ws): the first two steps of a cylinder are
  // worked in full, and those after them on the columns of the tree that the motions of those two moved, every
  // other held where it is. What its motion moves, not what the step did: closing the loops of the
  // whole model spreads a hair over it all (of the 8110 Unimog's 728 columns the crane's motion moves 30 and
  // a step moved 604, a joint of the truck's bed by 6.5e-4 of the stroke, step after step), and nothing
  // else needs to move: every joint that can stand still is held as it is (see slideDriveMotion). By all
  // that a step depends on besides where the mechanism stands (see driveSetKey), and kept from frame to
  // frame. A step on the set that finds no motion without a new search for what to hold (see
  // driveStill), leaves its way, leaves the loops further open than a step in full does (`gap`), or is
  // refused at the least step, is worked again in full, and the set made afresh.
  private driveSets = new Map<string, NonNullable<Kinematics['ws']> & { gap: number }>();

  private driveSetKey(drives: { joint: number; way: 1 | -1 }[]): string {
    return `${drives.map((d) => `${d.joint}:${d.way}`).join(',')}|${[...this.endHeld].sort((a, b) => a - b).join(',')}|${this.keptSetKey(-1)}`;
  }

  private driveSetFor(key: string) {
    if (!this.options.workingSet) return null;
    const set = this.driveSets.get(key);
    return set?.confirmed && !this.wsExcluded(set) ? set : null;
  }

  // The set for `key` from a step in full: its motion, and how far apart it left the loops.
  private learnDriveSet(key: string, motion: number[], gap: number) {
    if (!this.options.workingSet) return;
    const w = this.columnsMovedBy(motion);
    const was = this.driveSets.get(key);
    const first = was && !was.confirmed ? was : null;
    if (first) for (const c of first.w) w.add(c);
    // Few keys are met in a drive (its slides dropped one by one, a slide held at its end).
    if (this.driveSets.size >= 8 && !was) this.driveSets.clear();
    this.driveSets.set(key, { drag: this.drag, joint: -1, columns: w, ring: new Set(), turned: 0, confirmed: first !== null, w, search: null, gap: Math.max(DRIVE_GAP, gap, first?.gap ?? 0) });
  }

  // The tree's columns a motion moves, by more than EPSILON of its fastest: a joint's turning or
  // sliding, a root's all six if it moves at all.
  private columnsMovedBy(motion: number[]): Set<number> {
    const rates = new Map<number, number>();
    this.mech.joints.forEach((_, j) => {
      if (this.jointColumn[j] >= 0) rates.set(this.jointColumn[j], Math.abs(this.anyJointRate(motion, j)));
    });
    for (const [root, first] of this.rootColumn) for (let k = 0; k < 6; k++) rates.set(first + k, Math.max(...motion.slice(6 * root, 6 * root + 6).map(Math.abs)));
    const fastest = Math.max(...rates.values());
    return new Set([...rates].flatMap(([c, r]) => (r > EPSILON * fastest ? [c] : [])));
  }

  // `work` done on a drive's working set; the drag's own set, if there is one, is put back after it.
  private onDriveSet<T>(set: NonNullable<Kinematics['ws']>, work: () => T): T {
    const own = this.ws;
    const fresh = () => {
      this.basisSmall = null;
      this.basisCloseSmall = null;
      this.basisSearch = null;
    };
    this.ws = set;
    this.wsActive = true;
    fresh();
    try {
      return work();
    } finally {
      this.ws = own;
      this.wsActive = false;
      fresh();
    }
  }

  // Why a drag that can't move can't (see lockedBy): the slides the air holds that keep it still.
  // `moves` says whether the drag can move, as things are held. Empty if the air holds nothing, or
  // if the drag can't move with every air-held slide let go either (it is held by something else).
  // Else a smallest set of them to let go: every one let go, then each held again, in turn, where
  // the drag still moves without it (the 8862's stick, dragged, named the boom's, the stick's and
  // the bucket's cylinders where it needs only its own). Each held slide is held again as it was.
  airWhy(moves: () => boolean): number[] {
    if (!this.airHeld.size) return [];
    const held = this.airHeld;
    try {
      this.airHeld = new Map();
      if (!moves()) return [];
      const kept = new Map<number, number>();
      const needed: number[] = [];
      for (const [j, at] of held) {
        this.airHeld = new Map([...kept, [j, at]]);
        if (moves()) kept.set(j, at);
        else needed.push(j);
      }
      return needed;
    } finally {
      this.airHeld = held;
    }
  }

  // A string's layout where it is now, for drawing it (see stringLayout), and whether all its runs are straight.
  stringPoints(string: number): Vector3[] {
    return this.stringDrawn(string).points;
  }

  stringDrawn(string: number): { points: Vector3[]; straight: boolean } {
    const s = this.mech.strings[string];
    const { circles, layout } = this.stringNow(s);
    const through = circles.findIndex((c) => !c.inside);
    if (through <= 0) return { points: [...(s.before ?? []).map((p) => p.clone().applyMatrix4(this.poses[s.start!.body])), ...layout.points], straight: layout.straight };
    // The stretch from the drum to the hole the layout begins at, in the drum's own plane.
    const axis = s.path.points[s.drum!.point].axis.clone().transformDirection(this.poses[s.drum!.mount]);
    const before = circles.slice(0, through + 1).map((c) => ({ ...c, inside: false, near: undefined }));
    const first = stringLayout(before, axis);
    return { points: [...first.points, ...layout.points], straight: first.straight && layout.straight };
  }

  // How far a loop (a chain or track, an index into Mechanism.loops) has moved round since the
  // start, in LDU, the way its path goes: as far as its first wheel's rim has turned.
  loopTravel(loop: number): number {
    const { path, wheels } = this.mech.loops[loop];
    return wheels[0] ? this.wheelTravel(path.points[wheels[0].point], wheels[0]) : 0;
  }

  // How far a wheel's rim has turned in what it turns in since the start, in LDU, the way a
  // path goes round its circle `point`.
  wheelTravel(point: { axis: Vector3; radius: number; turn: number }, w: { body: number; joint: number }): number {
    const j = this.mech.joints[w.joint];
    // The joint turns bodyB relative to bodyA about its own axis; the wheel turns about the
    // circle's.
    const angle = (j.bodyB === w.body ? 1 : -1) * Math.sign(axisOf(j.from, j.to).dot(point.axis)) * this.jointAngles[w.joint];
    return point.turn * point.radius * angle;
  }

  // After a step: pulls the joints the tree doesn't follow (one per closed loop, and every
  // slide and ball joint) back together. Small steps let them drift apart; this moves every
  // body by the smallest motion that closes the gaps while keeping every other equation, and
  // without turning `keep` (the joint a drag is turning, so it turns by exactly what the drag
  // asked). A few rounds, since each is only exact for small gaps; it stops early once a round
  // no longer halves the biggest gap (a model whose positions are rounded off, as LDraw files
  // are, can't always close its loops quite exactly), undoing that round if it made the gap
  // bigger.
  // Returns how far apart the joints still are (the largest gap, as at the start of the
  // last round): next to nothing, unless they can't come together (see turnJoint).
  // The free-parts rule's holds bind a step's closing only as far as they let the loops close (decision
  // 447): friction keeps a part still, it doesn't keep a loop from closing. The loops are closed with the
  // rule's holds first; where that leaves them further apart than a step may be (the step would be
  // refused, see turnJoint), they're closed again from the same place with the holds let go (see
  // closingLoops). Held in every closing, the 42093's front wheel had every step refused, its loops
  // 0.0022 LDU apart with no column left to close them; let go in every closing, held joints crept by
  // the second order each step and the wheel came back with parts 1.5 LDU out.
  // And where an exact step leaves them open past DEAD_POINT_GAP, though within their play, if they close
  // with the holds let go. The rule holds what doesn't move as the drag starts, and as built the 42063 BMW's
  // two pistons stand at dead centre: held for the drag, they stayed behind the crank as its rear wheel turned,
  // their rods up to 1.1 LDU open, no exact motion went on from there, and with its fork turned the
  // motorbike leaned 1 radian for each of the wheel on that play, 8 degrees in five steps, and stood up in the next.
  private closeLoops(keep: number): number {
    this.seatShafts();
    const held = this.drag.heldJoints.size > 0 && !this.closingLoops;
    const before = held ? this.snapshot() : null;
    const last = this.closeLoopsHeld(keep);
    if (!before) return last;
    const far = this.options.loopPlay ? !this.withinPlay() : last > DEAD_POINT_GAP;
    if (!far && (this.played || last <= DEAD_POINT_GAP)) return last;
    const heldOpen = far ? null : this.snapshot();
    this.restore(before);
    const rel = () => this.mech.joints.map((j) => this.poses[j.bodyA].clone().invert().multiply(this.poses[j.bodyB]));
    const was = rel();
    let closed: number;
    this.closingLoops = true;
    try {
      closed = this.closeLoopsHeld(keep);
    } finally {
      this.closingLoops = false;
    }
    if (heldOpen && closed > DEAD_POINT_GAP) {
      this.restore(heldOpen);
      return last;
    }
    // The held joints that closing had to move block the loops, as decision 319's holds that block the
    // motion do: they give way for the rest of the drag, so that the steps' motions take them in, and
    // they don't creep by the closing's second order step after step.
    const now = rel();
    const moved = [...this.drag.heldJoints].filter((j) => was[j].elements.some((x, k) => Math.abs(x - now[j].elements[k]) > 1e-9));
    if (moved.length) {
      for (const j of moved) this.drag.heldJoints.delete(j);
      this.drag.loosened = true;
      this.syncHeldColumns();
      this.aheadKept = null;
      if (setting('KINEBRICK_FREE_DEBUG')) console.error(`free parts: ${moved.length} held joints give way to close the loops: ${moved.join(' ')}`);
    }
    return closed;
  }

  // Where a step's loops can't close (`gap` LDU is left, taken up as play), they are closed again from
  // where the step left them (`moved`) with every body the step leaves still held still, and left so if
  // that leaves them about as close, within their play, and turns no joint further from where the step left it. Closed as usual, what can't close is shared out over the whole model:
  // the 9395 Pick-Up Tow Truck's gear lever turns only on play, and setting it moved 195 other bodies by
  // up to 0.002 LDU, so every shaft in the truck stood that far out of line with its holes. The winch's
  // own motion was then allowed or not by the last digits; where it wasn't, the truck rolled 1,585 LDU
  // for each radian of the winch instead, or the winch stopped (December 2026).
  // Not where closing as usual stirred none of them (QUIET_STIRRED) and turned no joint from where the step
  // left it. Where it stirred none but turned some, closing again may still leave them nearer: the 42060
  // Roadwork Crew's first control went 0.23 radian each way with it and 0.14 without. Where it stirred none
  // and closing again was put back QUIET_IDLE times running in this drag, it is tried only each QUIET_AGAIN'th
  // time, unless closing as usual turned a joint further (QUIET_FURTHER) than wherever it was put back: that
  // is where it helps. In the 42113 Osprey's tilt it was put back wherever that had turned a joint by 0.6
  // radian or less and taken where by 0.93 to 0.98; those left out, the flaps came back 0.73 degrees out, not 0.39.
  // Turning the 42100 Excavator's bucket motor on play it is nearly always put back, and took a quarter
  // of each step's time.
  private closeQuietly(keep: number, moved: KinematicsState, gap: number): number {
    const calm = !this.stirred(moved);
    const usual = this.snapshot();
    // How far closing has turned any joint from where the step left it.
    const strayed = () => this.jointAngles.reduce((most, a, k) => Math.max(most, Math.abs(a - moved.jointAngles[k])), 0);
    const most = strayed();
    if (calm && most < 1e-9) return gap;
    if (calm && this.drag.quietIdle >= QUIET_IDLE && most <= QUIET_FURTHER * this.drag.quietBack && ++this.drag.quietIdle % QUIET_AGAIN !== 0) return gap;
    this.restore(moved);
    this.closingQuietly = true;
    try {
      this.seatShafts();
      const quiet = this.closeLoopsHeld(keep);
      const taken = quiet <= gap * QUIET_GAP && strayed() <= most + 1e-6 && this.withinPlay();
      if (calm) this.drag.quietIdle = taken ? 0 : this.drag.quietIdle + (this.drag.quietIdle < QUIET_IDLE ? 1 : 0);
      if (taken) return quiet;
      if (calm) this.drag.quietBack = Math.max(this.drag.quietBack, most);
    } finally {
      this.closingQuietly = false;
    }
    this.restore(usual);
    return gap;
  }

  // How far a loop's joint may stand open while a drag's step closes the loops, or null: as far as it stood
  // before the drag, while the drag leaves it where it is on the frame. A drag may leave its own linkage a hair
  // open, where that nearly locks (the 8880 Super Car's rear arm p113, 0.0003 LDU). Dragging a front arm next,
  // whose loops the rear arm has no part in, closing shut that gap as well, which only the rear arm's moving can
  // do: by 0.7 LDU, and its half shaft by 1.6. Or it leaves it open on play: the 42124 Off-Road Buggy's steering, over
  // to one side, stands up to 0.8 LDU open. The first step of its drive closed that, which turned the steering back by
  // 0.2 rad; that is no way for parts the step was to leave still, so the step was refused, however small, and Play
  // stopped, "it's jammed" (pushing the front springs: "no push of these parts moves anything"). And the springs, on
  // their way home after a push, put the steering straight. Measured from before the drag, not from each step, so that what
  // closing leaves doesn't add up; and a drag that moves the joint closes it as any other. Which stand is
  // settled where the step left them, for the whole closing: so near its lock, the first round's rounding alone
  // moved an arm by 0.001 LDU and more, and the next round, taking it for moved, closed its gap by 0.3.
  standingGap(index: number): { gap: Vector3; twist: Vector3 } | null {
    const stood = this.closingStands?.get(index);
    if (!stood) return null;
    const turned = (v: Vector3) => v.clone().applyMatrix4(new Matrix4().extractRotation(this.poses[0]));
    return { gap: turned(stood.gap), twist: turned(stood.twist) };
  }

  // Those of the joints that stood open that are still where they stood (see standingGap).
  private stillStanding(standing: StandingGaps, still = STANDING_STILL): StandingGaps {
    return new Map([...standing].filter(([j, stood]) => this.axisOnFrame(j).every((p, i) => p.distanceTo(stood.at[i]) <= still)));
  }

  // How far the drag has opened the loops (see loopOpening): those that stood open before it and stand so still are not
  // its doing. Counted in, the 8865 Test Car's front wheels, which go by a coarser cut alone (see passLock), had no way
  // to go, "it's jammed", where the row before was stopped as its springs came home, 0.003 to 0.008 LDU open.
  private openedMost(): number {
    const { standing } = this.drag;
    return this.loopOpening(standing ? new Set(this.stillStanding(standing).keys()) : undefined).most;
  }

  // Two points of a joint's axis a stud apart, or a ball's centre, against the frame: as its first body carries it, then as
  // its second does. Either may be the frame itself, and the other move: the 42124's steered beam slides on the
  // frame, and by the frame's side alone its gap stood all the way back to the middle.
  private axisOnFrame(index: number): Vector3[] {
    const j = this.mech.joints[index];
    const onFrame = this.poses[0].clone().invert();
    const carried = (body: number, from: Vector3) => {
      const at = onFrame.clone().multiply(this.poses[body]);
      const points = j.kind === 'ball' ? [from.clone()] : [from.clone(), from.clone().addScaledVector(axisOf(j.from, j.to), STUD)];
      return points.map((p) => p.applyMatrix4(at));
    };
    return [...carried(j.bodyA, j.from), ...carried(j.bodyB, pointOnB(j))];
  }

  // Notes whose doing the loops' opening is after a turn of `joint` (see openedBy); `before`: how far they were open before it.
  private noteOpener(joint: number, before: number, played = false) {
    if (this.loopOpening().most <= DEAD_POINT_GAP) this.openedBy = -1;
    else if (played || before <= DEAD_POINT_GAP) this.openedBy = joint;
  }

  // The loops' joints that stand open where the model is now, within their play (see standingGap): none where this same
  // control opened them (see openedBy). Its gaps are that play spread over its own loops, and go as it goes
  // back: kept, the 9396 Helicopter's lever p253, 0.1 rad out on play, came back with a part 0.86 LDU off for 0.015.
  private standingOpen(): StandingGaps {
    const { open, most } = this.openGaps();
    return most > DEAD_POINT_GAP && this.openedBy >= 0 && this.openedBy === this.drag.turning?.joint ? new Map() : open;
  }

  // Every one of them, whoever opened them, and how far the furthest joint of the loops is open.
  private openGaps(): { open: StandingGaps; most: number } {
    const open: StandingGaps = new Map();
    const back = new Matrix4().extractRotation(this.poses[0]).transpose();
    let most = 0;
    this.mech.joints.forEach((j, index) => {
      if (this.inTree(index) || j.fast) return;
      const from = j.from.clone().applyMatrix4(this.poses[j.bodyA]);
      const gap = pointOnB(j).clone().applyMatrix4(this.poses[j.bodyB]).sub(from);
      if (j.kind === 'slide') {
        const d = axisOf(j.from, j.to).transformDirection(this.poses[j.bodyA]);
        gap.addScaledVector(d, -gap.dot(d));
      }
      const twist = misalignment(this, j);
      const apart = gap.length() + twist.length() * STUD;
      most = Math.max(most, apart);
      if (apart < STANDING_LEAST || apart > Math.max(DEAD_POINT_GAP, this.loopBudgets().get(index) ?? 0)) return;
      open.set(index, { gap: gap.applyMatrix4(back), twist: twist.applyMatrix4(back), at: this.axisOnFrame(index) });
    });
    return { open, most };
  }

  // Whether closing the loops moved a body the step left still (closingStill), from where the step left them.
  private stirred(moved: KinematicsState): boolean {
    const at = () => {
      const frame = this.poses[0].clone().invert();
      return this.closingStill.map((b) => frame.clone().multiply(this.poses[b]).elements);
    };
    const usual = this.snapshot();
    const now = at();
    this.restore(moved);
    const was = at();
    this.restore(usual);
    return now.some((e, i) => e.some((x, k) => Math.abs(x - was[i][k]) > QUIET_STIRRED));
  }

  private closingTurn = 0; // how far the step being closed turned the dragged joint (see closeLoopsHeld)

  // The rounds that close the loops (see closeLoops). With loopPlay, a first round that leaves the worst gap up to
  // PAST_WIDER times as wide is looked past once: near a dead point the worst can't close before the others have.
  // The 42100 Excavator's stick motor, turned back on play: the first round closed one joint from 0.021 to 0.004 LDU
  // and the worst went from 0.0641 to 0.0653; undone each time, the loops stood 0.16 LDU open after 0.8 radian,
  // where the rounds after it close them to 0.005. The 8274 Combine Harvester's header, lowered, whose first round
  // overshoots to 1.6 to 2.2 times the gap, closes exactly from 1.15 radians on; it stood up to 0.53 LDU open until
  // 1.47. The nearer of the two is kept, but not one that turned a joint further than PAST_TURN: that flips a
  // linkage rather than closing it. The 42122 Jeep Wrangler's steering closed so 0.1 radian away and stopped at 0.07
  // radian for 1.13, and the 9395 Pick-Up Tow Truck's winch, 0.3 radian away, came home 11.9 LDU off. Nor one that
  // takes back the dragged joint's turn (PAST_TAKES): the 8285 Tow Truck's part p824, whose loops open 1.2 LDU in
  // 0.05 radian on play, went nowhere, its turn closed away. Where it isn't kept, the loops are closed again from
  // the start without looking past, by the other ways the rounds have: the 8002 Destroyer Droid's back leg, a
  // linkage flipped by 1.8 radians past the wider round, closes so, and stood still without.
  private closeLoopsHeld(keep: number): number {
    const past = { state: null as KinematicsState | null, gap: Infinity, off: false };
    const from = keep >= 0 && this.options.loopPlay && !this.closingFirmOnly && !this.closingQuietly ? this.snapshot() : null;
    const gap = this.closeLoopsRounds(keep, past);
    if (!past.state || !from) return gap;
    const strayed = (k: number) => Math.abs(this.jointAngles[k] - past.state!.jointAngles[k]);
    const kept = strayed(keep) <= PAST_TAKES * Math.abs(this.closingTurn);
    if (gap <= past.gap && kept && this.jointAngles.every((_, k) => strayed(k) <= PAST_TURN)) return gap;
    this.restore(from);
    return this.closeLoopsRounds(keep, { state: null, gap: Infinity, off: true });
  }

  private closeLoopsRounds(keep: number, past: { state: KinematicsState | null; gap: number; off: boolean }): number {
    if (this.mech.joints.every((_, j) => this.inTree(j)) && !this.mech.rests?.length && !this.mech.riders?.length && !this.mech.cables?.length) return 0;
    let last = 0;
    let previous = Infinity;
    let before: KinematicsState | null = null;
    // The tree's basis is kept from round to round while the gaps at least halve each round:
    // the bodies move only a little, and working it out afresh each round is most of the time
    // a big model's step takes. When they don't, it's worked out afresh where the bodies are,
    // and the round tried again.
    let basis = this.treeBasis();
    let fresh = true;
    // One problem: whether the last round mixed in the free motions the tiers chose, on a basis
    // worked out afresh, and whether the rest go without them (see below).
    let mixedFresh = false;
    let plain = false;
    // One problem: the tiers' correction (the free motions, the tiers' costs of them and their
    // eigen-solves, see preparedTurning), kept from round to round as the basis is, and worked out
    // afresh with it: working it out afresh each round was most of a long step's closing
    // (decision 378). The free motions are free only to first order where they were worked out,
    // so it isn't kept from the first round, where the step left the loops apart: kept from there,
    // the springs test's arm, its loops 0.01 LDU apart, closed only about by half each round, ran
    // out of rounds and was refused its step. Worked out again in the second round, it closes them
    // as fast as worked out every round.
    let correction: ((offset: number[]) => number[] | null) | null = null;
    let madeIn = -1; // the round it was worked out in
    // Whether the basis was worked out afresh because a round didn't halve the gaps, and whether the
    // last round moved the bodies on such a basis: if the round after it doesn't halve them
    // either, they're as close as they'll come, and the closing ends (see below).
    let retrying = false;
    let movedRetrying = false;
    let opened = Infinity; // how far apart the step left them
    let nearest = Infinity; // and the nearest a round brought them
    // Racks alone standing open (Options.quickRacks). A rack's gap is only what a step left by its second
    // order, and steps after one another leave the same one, so its answer, for a gap of 1, is kept for the
    // drag (Drag.rackAnswer) and only scaled; the next round measures what it left, and one that didn't close the
    // gap to a tenth is worked out afresh. And the closing ends at RACK_CLOSED: from there to LOOP_TOLERANCE
    // is one more round, worked out in full. Together they halve the closing of the 57 rows of controls
    // that racks slowed (the 9397 Logging Truck's row 4, 69 ms a closing to 34).
    // Only where nothing but racks stood open as the closing began: ended at RACK_CLOSED, the 42000
    // Grand Prix Racer's third function, which goes its last 1.7 radians on a ball joint's play, stopped 0.33 radians
    // sooner, as so small a difference tips where that play runs out.
    let racksAlone = false;
    let scaledFrom = 0; // the gap the kept answer was used on in the last round, or 0
    for (let round = 0; round < 12; round++) {
      let gaps: number[] = [];
      let weights: number[] = [];
      const play: number[] = [];
      const racks: Set<BodyRow> | null = this.options.quickRacks && keep >= 0 && (round === 0 || racksAlone) ? new Set<BodyRow>() : null;
      let rows = this.buildEquations(gaps, null, true, weights, play, racks);
      // The second closing after a step on play (see turnJoint): only the rows that take no play
      // (gears, universal joints, tyres, holds), the loops left as the first closing left them.
      if (this.closingFirmOnly) {
        const firm = play.map((p) => !p);
        rows = rows.filter((_, i) => firm[i]);
        gaps = gaps.filter((_, i) => firm[i]);
        weights = weights.filter((_, i) => firm[i]);
      }
      const biggest = gaps.reduce((max, g) => Math.max(max, Math.abs(g)), 0);
      last = biggest;
      if (round === 0) {
        opened = biggest;
        if (this.wsActive && biggest > this.wsOpening) this.wsOpening = biggest;
      }
      if (biggest < LOOP_TOLERANCE) return last;
      // In a motor's frame (see triesLeft), loops that three rounds have not brought to half of what the step left
      // are no step to take: it will be tried smaller.
      nearest = Math.min(nearest, biggest);
      if (round >= 3 && this.hurried() && keep >= 0 && nearest > opened / 2 && nearest > DEAD_POINT_GAP) {
        this.gaveUp = true;
        return last;
      }
      // One problem: a step that opened the loops more than a stud is no step to take, and is left
      // for turnJoint to refuse. The tiers' mix can close
      // what plain closing can't, and a wild step, closed so, kept what's free to go anywhere
      // (the 8448 Super Street Sensation's front wheels, spun 3.5 radians on their hubs by a step
      // that opened the loops 1,200 LDU, as the suspension took up its play).
      if (round === 0 && this.options.oneProblem && keep >= 0 && this.drag.turning?.joint === keep && this.stepByTiers && biggest > STUD) return last;
      let lone = -1; // the row of the one rack that stands open, if no other row does
      if (racks) {
        const open = gaps.flatMap((g, i) => (Math.abs(g) > RACK_CLOSED ? [i] : []));
        if (round === 0) racksAlone = open.length > 0 && open.every((i) => racks.has(rows[i]));
        if (racksAlone) {
          if (scaledFrom && biggest > scaledFrom / 10) this.drag.rackAnswer = null;
          scaledFrom = 0;
          if (!open.length) return last;
          if (open.length === 1 && racks.has(rows[open[0]])) lone = open[0];
        }
      }
      if (biggest > previous / 2) {
        // A round that opened the gaps up, rather than closing them, is undone.
        if (before && biggest > previous && !past.state && !past.off && keep >= 0 && this.options.loopPlay && !this.closingFirmOnly && !this.closingQuietly && previous > DEAD_POINT_GAP && biggest <= previous * PAST_WIDER) {
          past.state = before;
          past.gap = previous;
          basis = this.treeBasis();
          fresh = true;
          retrying = false;
          movedRetrying = false;
          previous = Infinity;
          before = null;
          continue;
        }
        if (before && biggest > previous) {
          this.restore(before);
          last = previous;
          // One problem: the free motions are free only to first order, and a mix of them may
          // open the gaps again even from a basis worked out afresh, round after round (the 8002
          // Destroyer Droid's back leg, which never moved): if that leaves them too far apart for
          // the step (see turnJoint), the rest of the rounds close them without it. Only then: a
          // step it leaves close enough goes as it is (the 8865 Test Car's crankshaft, whose
          // steps, closed without it, stopped it short of a turn). And only for a step that
          // opened them no more than a step moves a point a stud from a joint (the 42043
          // Mercedes-Benz Arocs 3245's rear wheels, 0.11 LDU): one that opened them far is no
          // step to take (the 42037 Formula Off-Roader's rear hub, whose first step back slid
          // the car 2,948 LDU, and closed without the mix, went).
          if (mixedFresh && last > DEAD_POINT_GAP && opened <= STUD * MAX_TURN_STEP) {
            plain = true;
            previous = Infinity;
            before = null;
            continue;
          }
        }
        // The round tried again on a basis worked out afresh, and the gaps still not halved: they're
        // as close as the model's rounded-off positions let them come. Without this, a big model's
        // closing went on to its last round, the gaps going between 3 and 12 × 10⁻¹¹ LDU and the
        // basis worked out afresh every other round (the 8110 Unimog U400's wheel, every step;
        // decision 378). `fresh` alone never ended it: it's cleared as the round moves the bodies.
        if (fresh || (movedRetrying && this.options.endRetried)) return last;
        basis = this.treeBasis();
        fresh = true;
        retrying = true;
        previous = Infinity;
        before = null;
        continue;
      }
      previous = biggest;
      before = this.snapshot();
      // One problem (see docs/one-problem.md): the loops are closed as the tiers would have it,
      // by the gaps' least-squares closing plus the mix of free motions (which keep every
      // equation, and the dragged joint where it is) the tiers choose, rather than with what the
      // step left still weighted to stay so.
      const one = this.options.oneProblem && keep >= 0 && this.drag.turning?.joint === keep && this.stepByTiers && !this.closingQuietly;
      let keepRow: BodyRow | null = null;
      if (keep >= 0) {
        const row = new BodyRow(6 * this.bodyCount);
        keepRow = row;
        const j = this.mech.joints[keep];
        const d = axisOf(j.from, j.to).transformDirection(this.poses[j.bodyA]);
        // With one problem, the part grabbed is kept where the step left it against what its
        // shaft turns in (see housing), as the step's motion turned it: kept only on what it turns
        // on, a pin free to spin in its holes could turn it all the same (the 9394 Airliner's
        // control stick, on a long pin, and with it the tailplanes, left 2 LDU off there and back).
        const grabbed = this.drag.turning?.grabbed ?? -1;
        const [on, under] = one && grabbed >= 0 && this.parentJoint[grabbed] === keep ? [grabbed, this.housing(grabbed)] : [j.bodyB, j.bodyA];
        for (let k = 0; k < 3; k++) {
          row.add(6 * on + k, d.getComponent(k));
          row.sub(6 * under + k, d.getComponent(k));
        }
        rows.push(row);
        gaps.push(0);
        weights.push(this.closingQuietly ? QUIET_CLOSE : 1);
      }
      if (!one) for (const b of this.closingStill) {
        for (let k = 0; k < 6; k++) {
          const row = new BodyRow(6 * this.bodyCount);
          row.set(6 * b + k, 1);
          row.sub(k, 1);
          rows.push(row);
          gaps.push(0);
          weights.push(this.closingQuietly ? QUIET_CLOSE : this.options.closeStill);
        }
      }
      if (!one || plain || this.closingRollsLeast) lone = -1;
      const kept = this.drag.rackAnswer;
      if (lone >= 0 && kept?.keep === keep && kept.row === lone && kept.rows === rows.length && kept.answer.length === basis[0].length) {
        scaledFrom = Math.abs(gaps[lone]);
        this.move(fromBasis(kept.answer.map((x) => x * gaps[lone]), basis), 1);
        previous = Infinity; // what it left is judged above, not by halves
        fresh = false;
        continue;
      }
      let solution = dampedSolution(inBasis(rows, basis), gaps, this.basisOrders.get(basis), weights);
      if (!solution) return last;
      if (this.drivingSlides && keep < 0 && biggest < ROUNDED_GAP && solution.some((x) => Math.abs(x) > ROUNDED_REACH * biggest)) return last;
      mixedFresh = one && !plain && fresh;
      if (one && !plain && (fresh || !correction || madeIn === 0 || !this.options.keepCorrection)) {
        madeIn = round;
        const { turning, rateOf, size } = this.measures(keep, basis);
        const tiers = this.leastTiers(keep, turning, rateOf, size, basis);
        // The free motions where the bodies are now: the step's own, from where it started, are
        // free only to first order here, and a mix of them can open the gaps again (the 42062
        // Container Yard's spreader, whose linkage fits only as it lies). Tyres may scrub and
        // lift a hair, as in choosing the step (see freeMotionsApart): kept on the ground
        // exactly, they couldn't steer back what closing the loops turned (the 956 Auto Chassis,
        // driven round a circle, drifting off it).
        const slip: Slip<BodyRow> = { sideways: [], travel: [], lift: [], rise: [] };
        const firm = this.buildEquations(null, slip, true);
        if (keepRow) firm.push(keepRow);
        const motions = orthonormalize(nullSpace(inBasis(firm, basis), basis[0].length));
        // A tyre scrubbing or lifting counts in the turning tier, each LDU as much as a body
        // turning a radian: else that tier, keeping bodies from turning, slid the whole model on
        // its tyres instead, which nothing after it costs (the 42029 Customized Pick up Truck,
        // pushed along by a rear wheel, went a quarter further than the wheel rolled). And its
        // bodies that turn only a little aren't held still first (see Options.stillness): in a
        // correction, all of them turn only a little, and held still, they slid it all the same.
        const slid = inBasis([...slip.sideways, ...slip.lift], basis);
        const corrections = tiers.map((t) => (t.bodies ? { cost: (z: number[]) => [...t.cost(z), ...slid.map((row) => dot(row, z))] } : t));
        // Before them all, what the step left still is kept as still as it can be: stillness
        // (see Options.stillness) held it for the step, but a correction's bodies all turn only a little,
        // so it doesn't hold them here, and the free motions it held were stirred, differently
        // there and back (the 42021 Snowmobile's steering, whose arm swivels as its skis toe in
        // or out, came back 2.5 LDU off). Only the bodies' coordinates some free motion moves
        // count: on a big model, the rest are most of them, and cost the tiers' time for nothing.
        if (this.closingStill.length && motions.length) {
          const coordinates = this.closingStill.flatMap((b) => [0, 1, 2, 3, 4, 5].map((k) => 6 * b + k));
          // The frame's six worked out once for each z, not again for each coordinate (the same sums:
          // the frame's rows reach every coordinate, and this was most of a step of the 9397 Logging
          // Truck rolled, 2026-11-20).
          // Each coordinate's row times z over z's places that are not 0 where they're fewer (see
          // rowsTimes): the same sums.
          const still = (list: number[], z: number[]) => {
            const frame = rowsTimes(basis, [0, 1, 2, 3, 4, 5], z);
            return rowsTimes(basis, list, z).map((x, l) => x - frame[list[l] % 6]);
          };
          const moved = motions.map((m) => still(coordinates, m));
          const most = moved.reduce((max, v) => v.reduce((m, x) => Math.max(m, Math.abs(x)), max), 0);
          const touched = coordinates.filter((_, r) => moved.some((v) => Math.abs(v[r]) > 1e-9 * most));
          if (touched.length) corrections.unshift({ cost: (z: number[]) => still(touched, z) });
        }
        // Or before even that, the model rolled and slid on its tyres no further than closing the loops needs,
        // where a step closed the usual way was refused (see turnJointNearOrigin).
        if (this.closingRollsLeast && slip.travel.length) {
          const rolled = [...slid, ...inBasis(slip.travel, basis)];
          corrections.unshift({ cost: (z: number[]) => rolled.map((row) => dot(row, z)) });
        }
        const rate = (z: number[]) => rateOf(z, keep);
        correction = !motions.length ? () => null : (preparedTurning(motions, rate, corrections) ?? ((offset) => leastTurning(motions, rate, corrections, offset, 0)));
      }
      if (one && !plain) solution = correction!(solution) ?? solution;
      if (lone >= 0 && Math.abs(gaps[lone]) > 10 * RACK_CLOSED) this.drag.rackAnswer = { keep, row: lone, rows: rows.length, answer: solution.map((x) => x / gaps[lone]) };
      this.move(fromBasis(solution, basis), 1);
      fresh = false;
      movedRetrying = retrying;
      retrying = false;
    }
    const gaps: number[] = [];
    this.buildEquations(gaps, null, true);
    return gaps.reduce((max, g) => Math.max(max, Math.abs(g)), 0);
  }

  // Where a tyre touches the ground now.
  // Where the track's centreline passes nearest a point (see Rail), with the track where the
  // frame now is: the direction along it there (`t`, level, either way along), the direction
  // across it to the left of `t` (`n`), how far the point is off it along `n` (`offset`) and how
  // sharply it bends there, turning towards `n` (`curvature`, 1 over the radius, 0 on a
  // straight). Null if the model has no track.
  nearestRail(point: Vector3, rider?: number): { t: Vector3; n: Vector3; offset: number; curvature: number } | null {
    // A track with switches and crossings: each wheelset keeps to its line (see src/track.ts).
    if (this.mech.track && rider !== undefined) return this.mech.track.near(point, this.poses[0], rider);
    let best: { t: Vector3; n: Vector3; offset: number; curvature: number; distance: number } | null = null;
    const frame = this.poses[0];
    for (const rail of this.mech.rails ?? []) {
      const from = rail.from.clone().applyMatrix4(frame);
      const to = rail.to.clone().applyMatrix4(frame);
      let t: Vector3;
      let q: Vector3;
      let curvature = 0;
      if (rail.center === undefined) {
        const d = new Vector3().subVectors(to, from);
        const length = d.length();
        d.divideScalar(length);
        const s = Math.max(0, Math.min(length, new Vector3().subVectors(point, from).dot(d)));
        q = from.clone().addScaledVector(d, s);
        t = d;
      } else {
        const center = rail.center.clone().applyMatrix4(frame);
        const level = (v: Vector3) => v.clone().addScaledVector(UP, -v.dot(UP));
        const r = level(new Vector3().subVectors(point, center));
        const a = level(new Vector3().subVectors(from, center));
        const b = level(new Vector3().subVectors(to, center));
        // Which way the arc turns about UP from `from` to `to`, and whether the point lies within
        // its sweep (else its nearer end stands in).
        const turn = Math.sign(new Vector3().crossVectors(a, b).dot(UP)) || 1;
        const angle = (u: Vector3, v: Vector3) => Math.atan2(new Vector3().crossVectors(u, v).dot(UP) * turn, u.dot(v));
        const sweep = angle(a, b);
        const at = angle(a, r);
        const radial = (at >= 0 && at <= sweep ? r : point.distanceTo(from) <= point.distanceTo(to) ? a : b).clone().normalize();
        q = center.clone().addScaledVector(radial, rail.radius!);
        q.y = from.y;
        t = new Vector3().crossVectors(UP, radial).multiplyScalar(turn).normalize();
        curvature = turn / rail.radius!;
      }
      const n = new Vector3().crossVectors(UP, t).normalize();
      // Measured level: the point may be above the rail heads (an axle's middle).
      const off = new Vector3().subVectors(point, q);
      off.addScaledVector(UP, -off.dot(UP));
      const distance = off.length();
      if (!best || distance < best.distance) best = { t, n, offset: off.dot(n), curvature, distance };
    }
    return best;
  }

  // A train wheel's lowest point on its rail, its centre taken on the axis of the joint it turns
  // on (within ON_AXIS), whatever the centres option: a wheel a file draws a hair off its pin,
  // turning, would otherwise lift and sink on the rail, and the rail row that holds it there
  // would hold the train still (the 4541's, 0.25 LDU off, and the 4546's, 0.01; decision 482).
  // As built (no poses yet, while the ground is found), or as it stands now.
  railPoint(treadIndex: number): Vector3 | null {
    const t = this.mech.treads[treadIndex];
    const poseOf = (b: number) => this.poses[b] ?? new Matrix4();
    const pose = poseOf(t.body);
    const axis = t.axis.clone().transformDirection(pose);
    const c = t.center.clone().applyMatrix4(pose);
    let best = c;
    let nearest = ON_AXIS;
    for (const j of this.mech.joints) {
      if (j.kind !== 'revolute' || (j.bodyA !== t.body && j.bodyB !== t.body)) continue;
      const d = axisOf(j.from, j.to).transformDirection(poseOf(j.bodyA));
      if (Math.abs(d.dot(axis)) < 0.999) continue;
      const from = j.from.clone().applyMatrix4(poseOf(j.bodyA));
      const on = from.addScaledVector(d, new Vector3().subVectors(c, from).dot(d));
      if (on.distanceTo(c) < nearest) [nearest, best] = [on.distanceTo(c), on];
    }
    return lowestPoint(best, axis, t.radius);
  }

  // Whether a loose part's box (as built) holds a tread's middle (as built): it is that tyre's.
  private holdsTread({ min, max }: { min: Vector3; max: Vector3 }): boolean {
    return this.mech.treads.some(({ center: c }) => c.x >= min.x && c.x <= max.x && c.y >= min.y && c.y <= max.y && c.z >= min.z && c.z <= max.z);
  }

  contactPoint(treadIndex: number): Vector3 | null {
    const t = this.mech.treads[treadIndex];
    const pose = this.poses[t.body];
    const axis = t.axis.clone().transformDirection(pose);
    return lowestPoint(this.onAxis(t.body, t.center.clone().applyMatrix4(pose), axis), axis, t.radius);
  }

  // With the centres option: a round part's centre (`c`, where it is now, a gear's or a tyre's
  // turning about `axis`) taken on the axis of the turning joint the part itself sits on: of its
  // body's turning joints along that axis, the one whose axis runs nearest `c`, if that is within
  // ON_AXIS LDU. A joint's axis comes from the axle and its hole, and the gear or tyre is a part of
  // its own, which may be placed a hair off it (a model's positions are rounded off). Off it, the
  // gear's teeth would be taken to go round a little faster on one side and slower on the other,
  // so two gears no longer turn in the ratio of their teeth, and a gear train that closes on itself
  // jams (the 858 Auto Engines' gears, every part nudged by up to 0.05 LDU). Not the joint the body
  // turns on in the tree: a body may turn on one axle and carry a gear on another (the 42066's spur
  // gear, 97 LDU from it). Without the option (unless `always`), or with no such joint, `c` as it is.
  onAxis(body: number, c: Vector3, axis: Vector3, always = false): Vector3 {
    if (!this.options.centres && !always) return c;
    if (!this.turningJointsOf) {
      this.turningJointsOf = Array.from({ length: this.bodyCount }, () => [] as number[]);
      this.mech.joints.forEach((j, i) => {
        if (j.kind !== 'revolute') return;
        this.turningJointsOf![j.bodyA].push(i);
        if (j.bodyB !== j.bodyA) this.turningJointsOf![j.bodyB].push(i);
      });
    }
    let best: Vector3 | null = null;
    let nearest = ON_AXIS;
    for (const i of this.turningJointsOf[body]) {
      const j = this.mech.joints[i];
      const d = axisOf(j.from, j.to).transformDirection(this.poses[j.bodyA]);
      if (Math.abs(d.dot(axis)) < 0.999) continue;
      const from = j.from.clone().applyMatrix4(this.poses[j.bodyA]);
      const on = from.addScaledVector(d, new Vector3().subVectors(c, from).dot(d));
      const off = on.distanceTo(c);
      if (off < nearest) {
        nearest = off;
        best = on;
      }
    }
    return best ?? c;
  }

  // ---------------------------------------------------------------------------
  // Motions

  // The motions the mechanism allows right now, as motion vectors (6 numbers per body).
  // An empty list means it's jammed.
  // They're made orthonormal, so that mixing them by least squares gives the smallest overall
  // motion (turning the steering wheel shouldn't also roll the car).
  //
  // Tyres on the ground may scrub sideways a little: of the motions the equations allow, the
  // ones kept are those where the tyres scrub sideways by at most `scrub` of how fast they
  // travel (rolling straight, steering on its own, and a steered car turning round the centre
  // that needs the least scrub), and not, say, sliding the car across its length. Motions that
  // leave the frame where it is are kept however much the tyres scrub: steering a parked car
  // whose wheels sit off their pivots drags its tyres round, as on a real car.
  //
  // A tyre's contact point may also rise or sink, very little: by at most LIFT of how far it
  // moves across the ground, so a wheel steered on a leaning pivot can turn. Rolling the car
  // counts that against the scrub allowance; a parked car's motions (steering) have only it
  // to keep to.
  //
  // A car moving on its suspension (its frame rising, sinking or tipping over its tyres, which
  // rolling and steering hardly do, and sliding the car across doesn't at all) drags its tyres
  // sideways, as its suspension arms swing its wheels out and in, and as its frame tips: they
  // may scrub sideways as far as the frame rises or sinks over them, but not lift. At the moment
  // its arms swing its wheels straight up and down (as a model is often built) it needn't scrub
  // at all, but a step further on it does, the more the further: counted against how far the
  // tyres roll, next to nothing, its suspension locked after one step (the 42000 Grand Prix
  // Racer's wishbones).
  // Of `motions` (see freeMotions), those in which the frame of `body`'s model stays still: the
  // body's own motions against the model, not the whole model's. None if no such motion moves
  // `point` (on the body, where it is now), or if the body is that frame. A hand on a door opens
  // the door; the model rolls only where the part has no motion of its own (decision 155 of
  // 2026-11-17). A wheel of a car on the ground has none: its tyre can't turn in place while the
  // car stands still, so pushing it rolls the car.
  // Where the model stands on a ground body (see groundBody), its own motions are those that leave
  // that body where it is (decision 717): a slewing machine's boom, pushed sideways, slews the
  // superstructure, the frame, over the undercarriage; a push on the undercarriage moves the whole
  // machine, as a car's frame does.
  ownMotions(motions: number[][], body: number, point: Vector3): number[][] {
    const frame = this.standingBody(body);
    if (frame === body || motions.length === 0) return [];
    const rows = [0, 1, 2, 3, 4, 5].map((k) => motions.map((m) => m[6 * frame + k]));
    const own = mixes(motions, nullSpace(rows, motions.length));
    return own.some((m) => this.pointVelocity(m, body, point).length() > 1e-9) ? own : [];
  }

  // The free motions (see freeMotions), kept for the state they were found in, for the viewer's push:
  // its arrow is pointed by the free motions where the step left the model, and the push's next step,
  // a frame later, works them out again for the same state (the push of the 42129's frame: 8 of the
  // 62 ms of each frame, the orchestrator's mend (1) of 2026-12-10). Kept while the drag, its holds,
  // the frozen bodies, the fixed body, the scrub, the working set and every joint, root and tread are
  // as they were (as turnJointPlain keeps its next motion); with them, what working them out leaves
  // behind (scrubNeeded, leastScrub, the slip rows), put back as it was. Anything else, and they are
  // worked out afresh. The arrays are shared: not to be changed by the caller.
  freeMotionsKept(): number[][] {
    const d = this.drag;
    const key = [[...this.frozen].join(), this.fixedBody, this.scrub, [...d.held].join(), [...d.heldToFrame].join(), [...d.heldJoints].join(), [...d.wormJoints].join(), d.springs, this.wsActive].join('|');
    const state = this.snapshot();
    const k = this.freeKept;
    if (k && k.drag === d && k.key === key && Kinematics.sameState(k.state, state)) {
      [this.scrubNeeded, this.leastScrub, this.slipRows] = k.found;
      return k.motions;
    }
    const motions = this.freeMotions();
    this.freeKept = { key, state, drag: d, motions, found: [this.scrubNeeded, this.leastScrub, this.slipRows] };
    return motions;
  }

  freeMotions(): number[][] {
    this.syncHeldColumns();
    return this.nearOrigin((toModel) => {
      const basis = this.treeBasis();
      return this.freeMotionsInBasis().map((z) => toModel(fromBasis(z, basis)));
    });
  }

  // The free motions (as freeMotions: the same ones, in the same order), each as `body`'s six entries
  // alone: what a point on it does under each, without each whole motion vector made from the tree
  // basis (fromBasis). The sums are fromBasis's own, in its order, so the entries are the same to
  // the last digit. A press asks this of the grabbed body for each hold it tries (see pointDirections):
  // made whole, the 8110 Unimog's 646 motions of 669 bodies took 40 of a frame press's 75 s.
  freeMotionsOfBody(body: number): number[][] {
    this.syncHeldColumns();
    return this.nearOrigin((toModel) => {
      const basis = this.treeBasis();
      const support = supportOf(basis);
      const n = 6 * this.bodyCount;
      return this.freeMotionsInBasis().map((z) => {
        const whole = new Array(n).fill(0);
        for (let k = 0; k < 6; k++) {
          const r = 6 * body + k;
          let sum = 0;
          for (const c of support[r]) sum += basis[r][c] * z[c];
          whole[r] = sum;
        }
        const out = toModel(whole);
        return out.slice(6 * body, 6 * body + 6);
      });
    });
  }

  // The free motions, in the tree basis's coordinates (see treeBasis), far fewer than a motion
  // vector's: the basis is orthonormal, so lengths and angles there are the motions' own, and
  // only the motions a caller ends up with need turning back into motion vectors.
  private freeMotionsInBasis(): number[][] {
    const [usual, suspension] = this.freeMotionsApart();
    return orthonormalize([...usual, ...suspension]);
  }

  // Each slide that a spring holds at rest (see Joint.springHeld) as a row: how fast it slides,
  // in LDU.
  // `weighed`: each scaled by the square root of its spring's class weight (see SPRING_CLASSES), for a
  // least squares that counts a hard spring's sliding as the weight times a soft one's.
  springRows(weighed = false): BodyRow[] {
    return this.mech.joints.flatMap((j) => {
      if (!j.springHeld || j.kind !== 'slide') return [];
      const row = this.slideRow(j);
      const w = weighed && j.spring ? SPRING_CLASSES[j.spring.cls].weight : 1;
      return [w === 1 ? row : BodyRow.elementwise(row.n, [row], ([v]) => v * Math.sqrt(w))];
    });
  }

  // How fast a slide slides (LDU), as a row.
  slideRow(j: Joint): BodyRow {
    const p = j.from.clone().applyMatrix4(this.poses[j.bodyA]);
    const d = axisOf(j.from, j.to).transformDirection(this.poses[j.bodyA]);
    const row = new BodyRow(6 * this.bodyCount);
    for (let k = 0; k < 3; k++) {
      addPointVelocity(row, j.bodyB, p, k, d.getComponent(k));
      addPointVelocity(row, j.bodyA, p, k, -d.getComponent(k));
    }
    return row;
  }

  // The free motions (see freeMotionsInBasis) in two lots: the car moving on its suspension,
  // and all the others, orthogonal to those.
  // Worked out on the coordinates some row ties (decision 241 of 2026-11-19): a coordinate of the
  // tree basis that no row ties, every row's entry for it below RANK_TOLERANCE as the null space
  // has it, is free on its own whatever the rest do. Every lot below keeps it whole, as its own
  // motion, the rows (the equations, the tyres' slip, the springs, the frame kept still) being
  // nothing there, so the work is done without it and it is put back after, unchanged. On the
  // 9397 Logging Truck, 192 of 451 coordinates are such (free-spinning hubs, pins, hinges): the
  // work on the rest is a fraction, and the motions are the same, in another orthonormal basis of
  // the same space.
  private freeMotionsApart(): [number[][], number[][]] {
    const slip: Slip<BodyRow> = { sideways: [], travel: [], lift: [], rise: [] };
    const n = 6 * this.bodyCount;
    const basis = this.treeBasis();
    const q = basis[0].length;
    const equations = this.buildEquations(null, slip, true);
    this.scrubNeeded = null;
    this.leastScrub = 0;
    this.slipRows = [];
    const [sideways, travel, lift, rise] = [slip.sideways, slip.travel, slip.lift, slip.rise].map((r) => inBasis(r, basis));
    const far = sideways.filter((_, i) => slip.far?.[i]);
    // Whether anything stands on the ground with slip: every tread on the ground, tyre or track, has a
    // row for its lift, where a tyre has one for scrubbing sideways and a track one for its middle's
    // (see tyres). Asked of the sideways rows, when a track's were its average kept exactly, a model
    // on tracks alone had none, so its motions were taken unjudged, and its tracks could sink into the ground or rise off
    // it as freely as roll (the 42021 Snowmobile, on one track wheel, sank 23.6 LDU as it rolled).
    const grounded = lift.length > 0;
    if (grounded) this.slipRows = [...sideways, ...lift];
    this.travelRows = travel;
    this.rocking = null;
    // Parked: the frame kept where it is, or where the model stands on a ground body (see
    // groundBody), that body, since a motion that leaves it where it is moves no tyre: a slew is
    // parked, and the 8837's superstructure slews (judged as rolling, it found no way to go).
    const parkedBody = this.groundBody();
    const frameStill = inBasis(
      Array.from({ length: 6 }, (_, k) => {
        const row = new BodyRow(n);
        row.set(6 * parkedBody + k, 1);
        return row;
      }),
      basis,
    );
    const springs = grounded ? inBasis(this.springRows(), basis) : [];
    // While a drag's holds are chosen, a question that holds more than one asked before is worked
    // from that one's null spaces (see nullKept, grownNull), on the coordinates some row ties: the
    // kept answer's and those its holds' rows since tie, as no other row changes while they are chosen
    // (the whole model's rows are then neither turned into the tree basis nor looked over).
    const keep = this.drag.choosingHolds && Kinematics.holdNull;
    const key = keep ? this.nullKey() : '';
    const grown = keep ? this.nullGrown(key, basis, q) : null;
    let rows: number[][] = [];
    let tied: number[];
    if (grown) tied = grown.tied;
    else {
      rows = inBasis(equations, basis);
      const every = grounded ? [...rows, ...sideways, ...travel, ...lift, ...rise, ...springs, ...frameStill] : rows;
      tied = [];
      for (let c = 0; c < q; c++) if (every.some((row) => Math.abs(row[c]) >= RANK_TOLERANCE)) tied.push(c);
    }
    const tiedSet = new Set(tied);
    const free: number[] = [];
    for (let c = 0; c < q; c++) if (!tiedSet.has(c)) free.push(c);
    const known = grown ? grown.spaces : null;
    if (grown && Kinematics.nullCheck) {
      const on = (list: number[][]) => list.map((row) => tied.map((c) => row[c]));
      this.nullCompare(grown.spaces, on(inBasis(equations, basis)), on(springs), on(frameStill), grounded, tied.length);
    }
    const raw: Partial<NullSpaces> = {};
    // What keeps bodies still, once more: see freeMotionsOf.
    const still = (this.rankCut ?? this.drag.cut) === undefined || known ? [] : inBasis(stillRows(this), basis);
    if (free.length === 0) {
      const out = this.freeMotionsOf(rows, sideways, travel, lift, rise, springs, frameStill, q, known, raw, far, still);
      if (keep && (known || cleanNulls(raw as NullSpaces, rows, springs, frameStill))) this.nullKeep(key, tied, raw as NullSpaces, !!known);
      return out;
    }
    const on = (list: number[][]) => list.map((row) => tied.map((c) => row[c]));
    const [usual, suspension] = this.freeMotionsOf(on(rows), on(sideways), on(travel), on(lift), on(rise), on(springs), on(frameStill), tied.length, known, raw, on(far), on(still));
    if (keep && (known || cleanNulls(raw as NullSpaces, on(rows), on(springs), on(frameStill)))) this.nullKeep(key, tied, raw as NullSpaces, !!known);
    const back = (z: number[]) => {
      const out = new Array(q).fill(0);
      tied.forEach((c, i) => (out[c] = z[i]));
      return out;
    };
    const units = free.map((c) => {
      const u = new Array(q).fill(0);
      u[c] = 1;
      return u;
    });
    const rocking = this.rocking as (() => number[][]) | null;
    if (rocking) this.rocking = () => rocking().map(back);
    return [[...usual.map(back), ...units], suspension.map(back)];
  }

  // The null spaces worked out while a drag's holds are chosen (the orchestrator's ruling of
  // 2026-12-13): each with the holds it was worked for, and the rest of what the rows turn on
  // (nullKey). A hold only adds rows, so the null space with more holds is the old one's part that
  // the new rows leave still: N·null(H·N), from k motions against a few rows, where the whole
  // model's rows were taken apart again for each question (the 8110's frame press, 669 bodies
  // asked about, 316 s in Node, nearly all of it in nullSpace). Kept for the last few questions,
  // as a question that says no takes its hold back off.
  private nullKept: ({ key: string; held: Set<number>; toFrame: Set<number>; tied: number[] } & NullSpaces)[] = [];
  // Off: every question takes the rows apart afresh, as before.
  static holdNull = true;
  // How many questions were worked from a kept answer, taken apart afresh, or taken apart afresh
  // because a rank there was too near the tolerance to tell (see grownNull); with nullCheck, the
  // most a grown null space was off the one taken apart afresh (its motions' distance from it).
  static nullCounts = { grown: 0, nested: 0, rebuilt: 0, unclear: 0, checked: 0, off: 0, dimension: 0 };
  static nullCheck = false;

  // What a question's rows turn on besides the drag's holds: the drag, what is frozen or held some
  // other way, and the options (the poses don't move while holds are chosen, see nearOrigin).
  private nullKey(): string {
    const d = this.drag;
    const list = (x: Iterable<number>) => [...x].sort((a, b) => a - b).join(',');
    if (this.nullDrag !== d) {
      this.nullDrag = d;
      this.nullKept = [];
    }
    return [list(this.frozen), this.fixedBody, list(this.stillFrames), list(this.stepHeld), this.springsHeld, d.springs, list(d.outOfReach), d.together.join(','), list(d.heldJoints), list(d.wormJoints), list(this.airHeld.keys()), list(this.endHeld), list(this.pushHeld), this.contactTreads.join(','), this.bodyCount].join('|');
  }
  private nullDrag: Drag | null = null;

  private nullKeep(key: string, tied: number[], spaces: NullSpaces, grown: boolean) {
    this.nullStore(key, tied, spaces);
    if (grown) Kinematics.nullCounts.grown++;
    else Kinematics.nullCounts.rebuilt++;
  }

  // Keeps a question's null spaces, first: the answers with only holds it has too (the next question
  // adds to these, or takes its own hold back off and adds another), then the latest others, NULL_KEPT
  // in all. Kept by recency alone, the answer a refused hold was added to was soon pushed out, and
  // each later question was taken apart afresh (the 8110's frame press: 4 grown, 548 afresh).
  private nullStore(key: string, tied: number[], spaces: NullSpaces) {
    const held = new Set(this.drag.held);
    const toFrame = new Set(this.drag.heldToFrame);
    const within = (e: { key: string; held: Set<number>; toFrame: Set<number> }) => e.key === key && [...e.held].every((b) => held.has(b)) && [...e.toFrame].every((b) => toFrame.has(b));
    const entry = { key, held, toFrame, tied, ...spaces };
    const bases = this.nullKept.filter(within);
    const others = this.nullKept.filter((e) => !within(e));
    this.nullKept = [entry, ...bases, ...others].slice(0, NULL_KEPT);
  }

  // The three null spaces (see freeMotionsOf) and the coordinates some row ties, from the kept answer
  // with the most of these holds and none other: its tied coordinates and those its holds' rows since
  // tie; its null spaces taken onto these (a coordinate tied only now, free till then, joins as its
  // own motion), and grown by those rows (see grownNull). Null where none is kept, or a rank there is
  // unclear (then the rows are taken apart afresh).
  private nullGrown(key: string, basis: number[][], q: number): { tied: number[]; spaces: NullSpaces } | null {
    const held = this.drag.held;
    const toFrame = this.drag.heldToFrame;
    const within = (a: Set<number>, b: Set<number>) => [...a].every((x) => b.has(x));
    const base = this.nullKept.filter((e) => e.key === key && within(e.held, held) && within(e.toFrame, toFrame)).sort((a, b) => b.held.size + b.toFrame.size - a.held.size - a.toFrame.size)[0];
    if (!base) return null;
    const added = new Set([...held].filter((b) => !base.held.has(b)));
    const addedToFrame = new Set([...toFrame].filter((b) => !base.toFrame.has(b)));
    const hFull = inBasis(holdRows(this, added, addedToFrame), basis);
    const was = new Set(base.tied);
    const fresh: number[] = [];
    for (let c = 0; c < q; c++) if (!was.has(c) && hFull.some((row) => Math.abs(row[c]) >= RANK_TOLERANCE)) fresh.push(c);
    const tied = [...base.tied, ...fresh].sort((a, b) => a - b);
    const at = new Map(tied.map((c, i) => [c, i]));
    const h = hFull.map((row) => tied.map((c) => row[c]));
    // Its motions onto these coordinates, and a unit motion for each coordinate tied only now.
    const onto = (list: number[][]) => [
      ...list.map((z) => {
        const out = new Array(tied.length).fill(0);
        base.tied.forEach((c, i) => (out[at.get(c)!] = z[i]));
        return out;
      }),
      ...fresh.map((c) => {
        const u = new Array(tied.length).fill(0);
        u[at.get(c)!] = 1;
        return u;
      }),
    ];
    const grow = (list: number[][]) => (h.length ? grownNull(onto(list), h) : onto(list));
    const motions = grow(base.motions);
    const onSprings = base.onSprings === base.motions ? motions : grow(base.onSprings);
    const parked = base.parked === base.motions ? motions : grow(base.parked);
    if (!motions || !onSprings || !parked) {
      Kinematics.nullCounts.unclear++;
      return null;
    }
    return { tied, spaces: { motions, onSprings, parked } };
  }

  // With nullCheck: each grown null space against the one taken apart afresh, their dimensions and
  // the most any grown motion lies off the afresh one's span.
  private nullCompare(spaces: NullSpaces, rows: number[][], springs: number[][], frameStill: number[][], grounded: boolean, q: number) {
    const pairs: [number[][], number[][]][] = [[spaces.motions, orthonormalize(nullSpace(rows, q))]];
    if (grounded) {
      pairs.push([spaces.onSprings, springs.length ? orthonormalize(nullSpace([...rows, ...springs], q)) : pairs[0][1]]);
      pairs.push([spaces.parked, orthonormalize(nullSpace([...rows, ...springs, ...frameStill], q))]);
    }
    const c = Kinematics.nullCounts;
    c.checked++;
    for (const [grown, afresh] of pairs) {
      if (grown.length !== afresh.length) c.dimension++;
      for (const z of grown) c.off = Math.max(c.off, Math.hypot(...without(z, afresh)));
    }
  }

  // freeMotionsApart's work, on the coordinates given (`q` of them): the rows, the tyres' slip,
  // the springs and the frame kept still, in those coordinates.
  // `known`: the three null spaces below, worked out already (see grownNull); `raw` is given them as
  // used, for nullKept.
  // `still`: with a cut coarser than usual (see LOCKED_CUTS), the rows of the bodies kept still, the frames and
  // the frozen parts. They are among `rows`, and the coarse cut can drop them there as it drops a loop drawn a
  // hair off true: the 10001 Metroliner's frame, which has no way to roll, turned about the upright, and the
  // 10194 Emerald Night's by 5 radians as a wheel was turned. So they are applied once more, at the usual cut, to
  // every motion found: no turn, push or spring moves a body kept still.
  private freeMotionsOf(rows: number[][], sideways: number[][], travel: number[][], lift: number[][], rise: number[][], springs: number[][], frameStill: number[][], q: number, known: NullSpaces | null = null, raw: Partial<NullSpaces> = {}, far: number[][] = [], still: number[][] = []): [number[][], number[][]] {
    const cut = this.rankCut ?? this.drag.cut;
    const space = (list: number[][]) => {
      const found = orthonormalize(nullSpace(list, q, cut));
      return still.length && found.length ? orthonormalize(mixes(found, nullSpace(dotsWith(still, found), found.length))) : found;
    };
    const motions = known ? known.motions : space(rows);
    raw.motions = motions;
    raw.onSprings = raw.parked = motions;
    if (lift.length === 0 || motions.length === 0) return [motions, []]; // nothing on the ground (see grounded)
    // Parked and rolling, the car is on its springs (see Joint.springHeld): rolling is chosen as
    // the motion that scrubs least, and with its suspension free it mixed in the car sinking and
    // tipping to scrub a hair less (the 8880 Super Car, pushed along on sliding shock absorbers,
    // didn't come back). Moving on its suspension is left to the suspension's own motions, below.
    // Each of the two is the one before it with a few rows more, and is worked from it (see grownNull), where
    // that one may be grown from (see cleanNulls) and no rank is unclear; else from all its rows, as with a
    // coarser cut (the null spaces were 47 in 100 of the 8110 Unimog U400's turns, these two most of the search's).
    const nests = this.options.nestNulls && !known && cut === undefined && still.length === 0 && stays(motions, sparse(rows));
    const further = (from: number[][], more: number[][], all: () => number[][]) => {
      const grown = nests ? grownNull(from, more) : null;
      if (nests) Kinematics.nullCounts[grown ? 'nested' : 'unclear']++;
      return grown ?? space(all());
    };
    const onSprings = known ? known.onSprings : springs.length ? further(motions, springs, () => [...rows, ...springs]) : motions;
    const parked = known ? known.parked : further(onSprings, frameStill, () => [...rows, ...springs, ...frameStill]);
    raw.onSprings = onSprings;
    raw.parked = parked;
    if (nests && Kinematics.nullCheck) this.nullCompare({ motions, onSprings, parked }, rows, springs, frameStill, true, q);
    const judgedLift = parked.length ? orthonormalize(leastScrub(parked, { sideways: lift, travel: [...travel, ...sideways], lift: [], rise: [] }, LIFT)) : [];
    // Of those it drops, the ones that lift no tyre by more than the cut-off are put back, however
    // little their tyres travel. Judged by its share alone, such a motion was kept while its travel
    // was under the cut-off and dropped once over it: the 8466's track rod rolls on its ball joints,
    // which steers the wheels a hair, more the further they are steered already. From 0.25 rad of its
    // knob that roll was dropped, the whole car rolled to and fro with its steering, and it did not
    // come back. Put back after the judging, not taken out before it: where none is dropped, every
    // motion stays as it is to the last bit.
    const dropped = orthonormalize(parked.map((m) => without(m, judgedLift)), 1e-6);
    const unlifted = dropped.length ? mixes(dropped, leftStill(dotsWith(lift, dropped), dropped.length)) : [];
    const keptLift = unlifted.length ? [...judgedLift, ...orthonormalize(unlifted)] : judgedLift;
    // And of those, exactly the ones that move no far tyre sideways (see Slip.far): a parked car is
    // steered about its kingpins, its contacts carried round them, but a trailer swinging on its hitch
    // while the truck stands drags its tyres sideways, which their grip doesn't let it do. Kept, it
    // joined the truck's roll (see the joined motions below), and the least motion took the swing to
    // keep the hitch still: the 42106's towed unit, drawn at 30 degrees, was dragged rigidly behind
    // the truck, its tyres scrubbing 107 LDU sideways over a wheel's turn and the truck turning 5
    // degrees; the 8063's trailer, its tractor turning 60.7 degrees and its tyres scrubbing 955 LDU;
    // the 42080's push stopped at 270 of 300 LDU. Left out, the swing is judged with the roll, as
    // rolling is: the trailer follows its hitch as it rolls, and none of them scrubs.
    const keptParked = far.length && keptLift.length
      ? orthonormalize(nullSpace(far.map((row) => keptLift.map((m) => row.reduce((sum, x, i) => sum + x * m[i], 0))), keptLift.length).map((y) => combine(keptLift, y)))
      : keptLift;
    // The rest of the motions, with the parked ones taken out, judged as rolling. Taking them
    // out first keeps the two sets apart: joined afterwards, a rolling motion that's nearly a
    // parked one would leave a sliver that, scaled up, is a bogus motion (lifting the car).
    const rest = apart(onSprings, keptParked);
    // Lift counts as scrub, LIFT of it as much as the usual allowance (however much more scrub
    // the model allows: that's for scrubbing sideways, not rising or sinking).
    const usual = Math.min(this.scrub, USUAL_SCRUB);
    const liftAsScrub = lift.map((row) => row.map((x) => (x * usual) / LIFT));
    const needs = { least: 0 };
    const scrubbing: Slip = { sideways: [...sideways, ...liftAsScrub], travel, lift: [], rise: [] };
    // First of the motions that lift no tyre, and only where none of those rolls, of those that lift one
    // a little (see LIFT): fixed wheels rolling over level ground never need to. Judged together, a
    // lift was traded for scrub: in a corner the 8261 Rally Truck's front axle rocked against its frame
    // as steadily as it rolled, at half the lift allowed. Nothing brings such a twist back (settling
    // moves the whole model as one), and the axle's rocking steers its wheels through their bevel gear,
    // the knob standing still: over 6 rad of a wheel its tyres stood up to 45 LDU off the ground and its
    // wheels steered by 48 degrees (2026-12-22). The 851, 8081, 8273 and 42037 twisted so too.
    const rolls = (list: number[][]) => dotsWith(travel, list).some((row) => row.some((x) => Math.abs(x) > 1e-6));
    const level = rest.length ? orthonormalize(mixes(rest, nullSpace(dotsWith(lift, rest), rest.length))) : [];
    let rolling = level.length ? leastScrub(level, scrubbing, this.scrub, usual, needs) : [];
    if (!rolls(rolling)) {
      needs.least = 0;
      rolling = rest.length ? leastScrub(rest, scrubbing, this.scrub, usual, needs) : [];
    }
    // And of the rest of them (with those taken out, as the parked ones were), the car moving
    // on its suspension: those whose tyres rise or sink no more for how far they roll than
    // rolling allows (so not at all, if they don't roll), and of those, the ones whose tyres
    // scrub sideways no further than the frame rises or sinks over them (or than rolling
    // allows, for how far they roll).
    // (With springs held, `rest` left out the suspension; the rest of every motion, here.)
    const unparked = springs.length ? apart(motions, keptParked) : rest;
    const kept = orthonormalize([...keptParked, ...rolling]);
    const left = apart(unparked, rolling);
    const grounded = left.length ? leastScrub(left, { sideways: lift, travel, lift: [], rise: [] }, LIFT * Math.max(1, this.scrub / usual)) : [];
    const riseAsTravel = rise.map((row) => row.map((x) => x / usual));
    const judge = (list: number[][]) => (list.length ? leastScrub(list, { ...scrubbing, travel: [...travel, ...riseAsTravel] }, this.scrub, usual, { least: 0 }, needs.least * needs.least) : []);
    const sprung = judge(grounded);
    // Where some mix of them is the model rolling rather than moving on its suspension (see notRolling), the
    // suspension without that may be asked for (see rocksInstead): only the motions that aren't rolling are then
    // judged, if any of those passes. All the rest is as found here, so it is only the last of this search that is done again.
    this.rocking = notRolling(sprung, travel, rise).length < sprung.length
      ? () => {
          const moves = judge(notRolling(grounded, travel, rise));
          return withAside(moves.length ? moves : sprung);
        }
      : null;
    // The motions a spring's slide makes that leave the car and every tyre where they are (a door on
    // a shock absorber used as a gas spring) are kept whole. Judged with the rest they lost a sliver
    // of what they share with the steering and the rolling, so the door alone was no longer quite
    // free, and a drag of one of the 8466's doors, which holds the steering, took the other along.
    // They are judged with the rest all the same, and put in afterwards: with them taken out first,
    // the 42122 could slide sideways on its tyres, let off for the rise of a lean already free.
    // The 8448's rear deck, on its shock absorber, could else tip only with the front suspension mixed
    // in, and with the car steered to its end the front hubs (p365, p381) turned 3.5 degrees; and with
    // these taken out first, no motion of the 42063's handlebars was left.
    const tyreRows = [...frameStill, ...sideways, ...travel, ...lift, ...rise];
    const aside = springs.length && motions.length ? orthonormalize(mixes(motions, nullSpace(dotsWith(tyreRows, motions), motions.length)).map((m) => without(m, kept)), 1e-6) : [];
    const withAside = (moves: number[][]) => (aside.length ? [...aside, ...orthonormalize(moves.map((m) => without(m, aside)), ASIDE_SLIVER)] : moves);
    const suspension = withAside(sprung);
    this.leastScrub = needs.least;
    if (this.wsActive && needs.least <= this.scrub) this.wsScrub = Math.max(this.wsScrub, needs.least);
    if (needs.least > this.scrub) this.scrubNeeded = needs.least;
    // Joined again, the rolling motions are judged once more with the parked ones in. A parked
    // motion may scrub (a car steered where it stands), so a rolling one, judged with the parked
    // ones taken out, could leave its scrub in them, and the two joined could scrub far more than
    // rolling allows: the 42081 Volvo wheel loader's chassis may slide sideways under its rear
    // body (the frame), and its lead screw ties that slide to the chassis going fore and aft, so
    // rolling a wheel slid the whole loader sideways, its tyres scrubbing 290 times as far as they
    // rolled. So of the joined motions, every one in which no tyre travels is kept, as before; of
    // those in which tyres travel, only those whose scrub, with the best of the others mixed in,
    // is within what rolling allows. Behind a switch, for now (see Options.scrubJoined).
    if (!this.options.scrubJoined) return [kept, suspension];
    return [leastScrub(kept, scrubbing, this.scrub, usual, { least: 0 }, needs.least * needs.least, true), suspension];
  }

  // How fast each body turns (3 numbers per body) under a motion in the tree basis's coordinates
  // (see freeMotionsInBasis), read off the basis's rows without making the whole motion vector.
  private turningIn(z: number[], basis: number[][]): Float64Array {
    // Each body's three turning rows, over z's places that are not 0 where they're fewer (see
    // rowsTimes).
    const rows = this.turningRows ??= Int32Array.from({ length: 3 * this.bodyCount }, (_, r) => 6 * Math.floor(r / 3) + (r % 3));
    return Float64Array.from(rowsTimes(basis, rows, z));
  }

  // How fast every joint that turns goes under a motion in the tree basis's coordinates; 0 for a slide.
  private goesIn(z: number[], basis: number[][]): number[] {
    const w = this.turningIn(z, basis);
    const axes = this.jointAxes();
    return this.mech.joints.map((j, k) => (j.kind === 'revolute' ? this.rateIn(w, axes, k) : 0));
  }

  // How fast a joint turns, given how fast each body turns (see turningIn) and the joints' axes
  // where they are now (see jointAxes).
  private rateIn(w: Float64Array, axes: Vector3[], joint: number): number {
    const j = this.mech.joints[joint];
    const d = axes[joint];
    const [a, b] = [3 * j.bodyA, 3 * j.bodyB];
    return (w[b] - w[a]) * d.x + (w[b + 1] - w[a + 1]) * d.y + (w[b + 2] - w[a + 2]) * d.z;
  }

  // Each joint's axis where it is now.
  private jointAxes(): Vector3[] {
    return this.mech.joints.map((j) => axisOf(j.from, j.to).transformDirection(this.poses[j.bodyA]));
  }

  // How fast a point on a body moves under a motion vector.
  pointVelocity(motion: number[], body: number, point: Vector3): Vector3 {
    const w = new Vector3(motion[6 * body], motion[6 * body + 1], motion[6 * body + 2]);
    const v = new Vector3(motion[6 * body + 3], motion[6 * body + 4], motion[6 * body + 5]);
    return v.add(w.cross(point));
  }

  // How fast a joint turns under a motion vector: how much faster bodyB turns than bodyA
  // about the joint's axis.
  jointRate(motion: number[], joint: number): number {
    const j = this.mech.joints[joint];
    const d = axisOf(j.from, j.to).transformDirection(this.poses[j.bodyA]);
    const wA = new Vector3(motion[6 * j.bodyA], motion[6 * j.bodyA + 1], motion[6 * j.bodyA + 2]);
    const wB = new Vector3(motion[6 * j.bodyB], motion[6 * j.bodyB + 1], motion[6 * j.bodyB + 2]);
    return wB.sub(wA).dot(d);
  }

  // Whether a motion turns a screw (a linear actuator's, or a worm's along a rack): its input against its piston.
  turnsAScrew(motion: number[]): boolean {
    const most = Math.max(...motion.map(Math.abs));
    return (this.mech.screws ?? []).some(({ input, piston }) => [0, 1, 2].some((k) => Math.abs(motion[6 * input + k] - motion[6 * piston + k]) > 1e-6 * most));
  }

  // How far each hook that a drum winds up hangs below what it hangs from (LDU): from 0 it can be wound up no further.
  hookDrops(): number[] {
    return (this.mech.strings ?? []).filter((s) => s.drum && s.hook).map((s) => {
      const { circles } = this.stringNow(s);
      const h = s.hook!.pulley + 1;
      return circles[h].center.y - hungFrom(circles, h).y; // y is down
    });
  }

  // Turns a joint by `angle` radians (bodyB relative to bodyA), letting the rest of the
  // mechanism follow, in steps of at most `maxStep` (MAX_TURN_STEP unless given). Returns how
  // far it actually turned, which is less if the joint can't turn (jammed) or comes to a dead
  // point.
  //
  // If `allowed` is given, it's asked after each step whether the mechanism may be where it
  // now is (no parts passing through each other); if not, that step is undone and the turn
  // stops there.
  //
  // A dead point: a linkage at the end of its reach (a steering arm whose tie rod has come
  // into line with it, so the rack can't push it further round). A step past one can't be
  // followed: the loops can't be closed again (with gear teeth kept in mesh, a joint is left
  // apart), or closing them would wrench the joints far from where the step's motion had them
  // going, or flip the linkage over. Close to one, the linkage's joints turn faster and faster
  // for each turn of the joint being turned. So a step for which the fastest joint would turn
  // more than DEAD_POINT_RATE times as fast as in the step before (if it turned at most
  // DEAD_POINT_SAMPLE then) isn't taken; and a step after which a joint is left more than
  // DEAD_POINT_GAP apart, or any joint has turned more than DEAD_POINT of the step's largest
  // joint turn away from where its motion had it going, is undone (a step bigger than the usual
  // MAX_TURN_STEP, a motor's, is taken again in usual steps first), and the turn stops there,
  // short of the dead point, and won't turn further that way from there. (Creeping on in ever
  // smaller steps, it would slip across; and stopped right at the dead point, it couldn't turn
  // back.)
  // A drag's working set (Options.workingSet, decision 266 of 2026-11-20): the tree's columns a
  // full step of the drag turned (W) and those some row ties directly to them (the ring), for the
  // steps after it to be worked on alone, every other column fixed. Made from a full turn; kept
  // for the drag (the same Drag) and joint that made it.
  // A set is made from the drag's first two full turns (`confirmed` after the second): a part a
  // drag starts to move only to second order (a linkage at a dead point, whose rate is 0 where
  // the drag starts and grows with its turn) is still under the bound in the first, but not in the
  // second (the 42083 Bugatti Chiron's steering moves its body 159 so).
  // A lone joint's set (see loneGrab) has `lone`: its far side, what the drag grabbed and its test,
  // the model as the set was made (the tyres on the ground and the slides the air holds), and
  // whether the drag's holds were chosen as today's (in compare mode, or once the set gave way).
  ws: { drag: Drag; joint: number; columns: Set<number>; ring: Set<number>; turned: number; confirmed: boolean; w: Set<number>; search: Set<number> | null; lone?: { far: Set<number>; grabbed: number; stillPossible: () => boolean; model: string; holds: boolean }; kept?: boolean; scrubs?: boolean; plays?: number; gap?: number; narrow?: NarrowSearch } | null = null;
  // The last push step's motion, and how far apart it left the loops; null where it went on play or in
  // pieces. A push's set is made from it (see setFromPush), and has `gap`, how far apart a step on it may
  // leave them, and `narrow` (see searchNarrow).
  private pushed: { motion: number[]; gap: number } | null = null;
  private wsActive = false;
  private stepping = 0; // within a turn, a push step or a push's aim (see jointMotion)
  // Confirmed working sets kept for a new drag of the same control (decision 642, B(i)), by joint:
  // the set's columns, with the key of all it depends on (see keptSetKey). A drag whose key comes
  // out the same goes on the kept set from its first step, where it would work two steps in full to
  // make and confirm it; its fall-backs are those of any set. Kept by this Kinematics only: a
  // reading of the model afresh (a pin freed, a shift of a selector, clutch or switch, a slide
  // asked, the model lifted or set down) makes a new one, with none kept.
  private keptSets = new Map<number, { key: string; columns: Set<number>; ring: Set<number>; w: Set<number>; search: Set<number> | null; gap?: number; narrow?: NarrowSearch }>();
  private wsSearching = false; // in a search for a step's motion (see jointMotion), on ws.search
  private basisSearch: number[][] | null = null; // the basis of the set's search columns
  // The most scrub that rolling was let in with, in a step on the set (see leastScrub). Over USUAL_SCRUB, a motion is let
  // in only because no better one was found, and a set holds only the columns some drag needed: a better one
  // may turn others (see wsLeeway).
  private wsScrub = 0;
  private wsOpening = 0; // the most a step's closings found the loops open, in a turn on the set (compare mode)
  // A long call worked as pieces of one step each (see turnInPieces): how big a step may be, as it
  // was halved in the pieces so far, and the slides held for the turn (see turnHeld), carried from
  // piece to piece as one call carries them from step to step.
  private piece: { most: number; turnHeld: Set<number> } | null = null;
  // A drag none of whose later turns tries the set: one of its turns on the set moved on play and
  // was worked again in full (decision 378, b).
  private wsNoSet: Drag | null = null;
  // The last step's motion, and how far it opens the loops for each radian where it was on play (else 0): a
  // set for steps on play is made from it (see makePlaySet).
  private stepped: { motion: number[]; opens: number } | null = null;
  private playSetsLeft: { drag: Drag; times: number } | null = null; // how often this drag's sets for play gave way
  // The shadow mode (KINEBRICK_WORKING_SET_SHADOW=1): the same drag worked in full, beside the drag on
  // the set, from its own last state; and a number for each drag.
  private wsShadow: { drag: Drag; state: ReturnType<Kinematics['stepState']>; turned: number; id: number } | null = null;
  private static wsDrags = 0;
  // What the working set did, for the compare mode and the reports: turns worked on the set, and
  // those worked again in full, by why; and, in the compare mode, each turn both ways.
  // Kept for every Kinematics alike (a function check makes it afresh as the mechanism is read
  // again), and reset by whoever reads it (see check-functions.ts).
  get wsStats() {
    return Kinematics.wsShared;
  }
  static wsShared = {
    small: 0,
    made: 0,
    kept: 0, // drags that took a set kept from an earlier drag of the same control (see keptSets)
    lone: 0, // lone sets made at a grab (see loneGrab), and those given way to today's path
    hanging: 0, // of the lone sets, those of a hanging block (see hangingJoints)
    loneLeft: 0,
    fallback: { short: 0, ring: 0, played: 0, holds: 0, scrub: 0, opened: 0, audit: 0 } as Record<string, number>,
    excluded: 0,
    // The rows of two bodies or more tested by their numbers as a set was made (see
    // makeWorkingSet), those that tied their whole chains, and the most a shared column reached.
    rowsTested: 0,
    wholeRows: 0,
    pushSmall: 0, // push steps on the set (see pushStepSet), and in full
    pushFull: 0,
    pushBack: {} as Record<string, number>, // push steps on the set worked again in full, by why
    airSmall: 0, // a driven cylinder's steps on the set (see driveSlides), and in full
    airFull: 0,
    airBack: {} as Record<string, number>, // those on the set worked again in full, by why
    mostShared: 0,
    compared: [] as { joint: number; angle: number; small: number; full: number; pose: number; angle2: number; small_ok: boolean }[],
    // The shadow mode: after each turn of a drag, how far the drag on the set and the same drag in
    // full have come apart (see turnJoint).
    shadow: [] as { drag: number; at: number; ldu: number; rad: number; small: number; full: number; body?: number; radBody?: number }[],
  };

  // Stage 2 (decision 755): the parts that hang by their weight (a function's `hangs`), each with its
  // weight and where it acts, on its body as built (see weigh in src/weigh.ts); and the joints that
  // friction holds against weight besides the stiff ones (unreadFrictionJoints). Set by the check or
  // the viewer, which have the parts' shapes; empty, nothing weighs.
  weights = new Map<number, { weight: number; at: Vector3 }>();
  weightFriction: number[] = [];

  // The bodies the hanging parts move with: theirs, and every body the tree carries on them.
  weightBodies(): Set<number> {
    const group = new Set([...this.weights.keys()].map((p) => this.mech.bodyOf[p]).filter((b) => b >= 0));
    for (const b of this.order) {
      const link = this.parentLink(b);
      if (link && group.has(link.parent)) group.add(b);
    }
    return group;
  }

  // How deep the hanging parts' centre of weight is now (LDU, down positive: LDraw's y points down),
  // and how fast a motion takes it down, as a row.
  weightDepth(): number {
    let sum = 0;
    let all = 0;
    for (const [p, { weight, at }] of this.weights) {
      sum += weight * DOWN.dot(at.clone().applyMatrix4(this.poses[this.mech.bodyOf[p]]));
      all += weight;
    }
    return all > 0 ? sum / all : 0;
  }
  weightRow(): BodyRow {
    const row = new BodyRow(6 * this.bodyCount);
    const all = [...this.weights.values()].reduce((sum, w) => sum + w.weight, 0);
    if (!(all > 0)) return row;
    for (const [p, { weight, at }] of this.weights) {
      const b = this.mech.bodyOf[p];
      for (let k = 0; k < 3; k++) addPointVelocity(row, b, at.clone().applyMatrix4(this.poses[b]), k, (weight / all) * DOWN.getComponent(k));
    }
    return row;
  }

  // One step of the hanging parts down under their weight (decision 755, stage 2): of the motions
  // that move only them (every other body held, the frame too), the way their centre of weight goes
  // down fastest (a descent target, see Target.descent), the fastest hanging part moved at most
  // WEIGHT_TRAVEL LDU and no body turned more than WEIGHT_TURN rad. Kept only where the centre of
  // weight comes down and `allowed` and the slides' ends let it; else halved, at most six times.
  // Friction holds: no stiff joint (a friction pin, a clip, a motor's gearbox) and none of the
  // unread friction pins (weightFriction) turns, as a friction pin's purpose in a model is to hold a
  // part against its weight. (A spring may turn one: see settleStep.) How far the centre of weight
  // came down (LDU); 0 where it can't: at its lowest place, on a stop, or held.
  // Worked with the drag going on put aside (see withDragAside): what a drag holds, a hanging part on what
  // carries it among it, holds for the drag's own steps, not against a weight.
  weightStep(allowed?: () => boolean): number {
    return this.weights.size === 0 ? 0 : this.withDragAside(() => this.weightStepAlone(allowed));
  }

  // Steps of weight until the hanging parts are at rest (see WEIGHT_REST), at most `most`: how many
  // there were, how far the centre of weight came down (LDU), and whether it came to rest. The
  // check's settling, and the viewer's where it settles at once (as loaded, and at Reset).
  weightSettle(most: number, allowed?: () => boolean): { steps: number; drop: number; rest: boolean } {
    let steps = 0;
    let quiet = 0;
    let drop = 0;
    while (steps < most) {
      const d = this.weightStep(allowed);
      steps++;
      drop += d;
      quiet = d < WEIGHT_REST ? quiet + 1 : 0;
      if (d === 0 || quiet >= 3) return { steps, drop, rest: true };
    }
    return { steps, drop, rest: false };
  }

  // Works something out with the drag going on put aside: its holds, its working set and what its
  // last step found, all put back after. The motion kept for the drag's next step is dropped, as
  // where the model stands has changed.
  private withDragAside<T>(work: () => T): T {
    const { drag, ws, settleKeys, moving } = this;
    const found = this.stepState();
    this.drag = new Drag();
    this.syncHeldColumns();
    return withCleanUp(work, () => {
      this.drag = drag;
      [this.ws, this.settleKeys, this.lastSearch] = [ws, settleKeys, null];
      this.syncHeldColumns();
    }, () => {
      [this.deadPoint, this.lastStep, this.onPlay, this.played, this.gripped, this.stepByTiers, this.endReached] = [found.deadPoint, found.lastStep, found.onPlay, found.played, found.gripped, found.stepByTiers, found.endReached];
      [this.scrubNeeded, this.leastScrub, this.slipRows] = found.scrub;
      this.aheadKept = null;
      this.moving = moving; // a turn under way goes on: only the hanging parts moved
    });
  }

  private weightStepAlone(allowed?: () => boolean): number {
    const group = this.weightBodies();
    const held = new Set(this.drag.held);
    for (let b = 0; b < this.bodyCount; b++) if (!group.has(b)) this.drag.held.add(b);
    for (const b of this.weightHolds(group)) this.drag.held.add(b);
    try {
      const motion = this.targetMotion([{ row: this.weightRow(), rate: 0, weight: 1, descent: 1, key: 'weight' }]);
      if (!motion) return 0;
      let fastest = 0;
      for (const [p, { at }] of this.weights) {
        const b = this.mech.bodyOf[p];
        fastest = Math.max(fastest, this.pointVelocity(motion, b, at.clone().applyMatrix4(this.poses[b])).length());
      }
      let turning = 0;
      for (let b = 0; b < this.bodyCount; b++) turning = Math.max(turning, Math.hypot(motion[6 * b], motion[6 * b + 1], motion[6 * b + 2]));
      if (!(fastest > 1e-12)) return 0;
      const from = this.weightDepth();
      let share = Math.min(WEIGHT_TRAVEL / fastest, turning > 1e-12 ? WEIGHT_TURN / turning : Infinity);
      for (let tries = 0; tries < 7; tries++, share /= 2) {
        const state = this.snapshot();
        this.advance(motion, share);
        const drop = this.weightDepth() - from;
        if (drop > 1e-9 && this.atLimit() === null && (!allowed || allowed())) return drop;
        this.restore(state);
      }
      return 0;
    } finally {
      this.drag.held = held;
    }
  }

  // The bodies of `group` that a weight step holds on their joints, as the gravity trial holds them
  // (scripts/gravity-fall.ts): on a stiff joint (a friction pin, a clip, a motor's gearbox) or one of
  // the unread friction pins (weightFriction), as a friction pin's purpose in a model is to hold a
  // part against its weight; on a slide a spring holds (the frame's weight on its springs is a later
  // step), a lever's joint with places, a selector's catch's joint, a pneumatic cylinder's slide; a
  // worm and a linear actuator's input, which a load can't drive back; a string's drum.
  private weightHolds(group: Set<number>): number[] {
    const out = new Set<number>();
    const friction = new Set(this.weightFriction);
    const onJoint = (i: number) => {
      for (const b of [this.mech.joints[i].bodyA, this.mech.joints[i].bodyB]) if (group.has(b) && this.parentJoint[b] === i) out.add(b);
    };
    const catches = new Set(this.mech.roles.flatMap((role, p) => (role === 'changeover catch' ? [this.mech.bodyOf[p]] : [])));
    const air = new Set((this.mech.airCylinders ?? []).flatMap((c) => [this.mech.bodyOf[c.cylinder], this.mech.bodyOf[c.piston]]));
    this.mech.joints.forEach((j, i) => {
      if (j.stiff || j.motor || friction.has(i) || j.turnPlaces || (j.springHeld && j.kind === 'slide') || catches.has(j.bodyA) || catches.has(j.bodyB) || (j.kind === 'slide' && air.has(j.bodyA) && air.has(j.bodyB))) onJoint(i);
    });
    for (const m of this.mech.meshes) if (m.kind === 'worm') { const b = this.mech.gears[m.gearA].body; if (group.has(b)) out.add(b); }
    for (const sc of this.mech.screws ?? []) if (group.has(sc.input)) out.add(sc.input);
    for (const st of this.mech.strings ?? []) if (st.drum && st.drum.joint >= 0) onJoint(st.drum.joint);
    return [...out];
  }

  // Whether the hanging parts can move under their weight at all, every other body and the friction
  // holds held as weightStep holds them: some free motion moves one of them against what carries it.
  weightCanMove(): boolean {
    if (this.weights.size === 0) return false;
    const group = this.weightBodies();
    const held = new Set(this.drag.held);
    for (let b = 0; b < this.bodyCount; b++) if (!group.has(b)) this.drag.held.add(b);
    for (const b of this.weightHolds(group)) this.drag.held.add(b);
    try {
      return this.freeMotions().some((m) => [...group].some((b) => [0, 1, 2, 3, 4, 5].some((k) => Math.abs(m[6 * b + k]) > 1e-9)));
    } finally {
      this.drag.held = held;
    }
  }

  // The springs' targets for a settling step of `dt` seconds (decision 755, stage 1): each slide with
  // a spring (see Joint.spring) that stands off its rest by more than SPRING_REST asks to close
  // 1 - e^(-dt/tau) of that offset in the step, counted by its class's weight (see SPRING_CLASSES).
  // Empty where every spring is at rest. While one isn't, those almost at rest are asked too, from a tenth of
  // SPRING_REST: not asked, they were pushed out as the others came home, in turns and without end (the 8110
  // Unimog's four, its axle arm p1096 let go, 0.012 to 0.02 LDU out after 300 steps, a second each).
  springTargets(dt: number): Target[] {
    const out: Target[] = [];
    const least = this.springsOut() > SPRING_REST ? SPRING_REST / 10 : SPRING_REST;
    this.mech.joints.forEach((j, i) => {
      if (!j.spring || j.kind !== 'slide') return;
      const off = this.slideOffset(i) - j.spring.rest;
      if (Math.abs(off) <= least) return;
      const { weight, tau } = SPRING_CLASSES[j.spring.cls];
      out.push({ row: this.slideRow(j), rate: -(1 - Math.exp(-dt / tau)) * off, weight, key: `j${i}` });
    });
    // And each rubber band stretched past its rest (see Band): tension only.
    (this.mech.bands ?? []).forEach((band, i) => {
      const off = this.bandLength(band) - band.rest;
      if (off <= least) return;
      const { weight, tau } = SPRING_CLASSES[band.cls];
      out.push({ row: this.bandRow(band), rate: -(1 - Math.exp(-dt / tau)) * off, weight, key: `band${i}` });
    });
    return out;
  }

  // A rubber band's length now (LDU), and how fast a motion lengthens it, as a row.
  bandLength(band: Band): number {
    return band.a.clone().applyMatrix4(this.poses[band.bodyA]).distanceTo(band.b.clone().applyMatrix4(this.poses[band.bodyB]));
  }
  bandRow(band: Band): BodyRow {
    const pa = band.a.clone().applyMatrix4(this.poses[band.bodyA]);
    const pb = band.b.clone().applyMatrix4(this.poses[band.bodyB]);
    const d = pb.clone().sub(pa).normalize();
    const row = new BodyRow(6 * this.bodyCount);
    for (let k = 0; k < 3; k++) {
      addPointVelocity(row, band.bodyB, pb, k, d.getComponent(k));
      addPointVelocity(row, band.bodyA, pa, k, -d.getComponent(k));
    }
    return row;
  }

  // One step of settling, `dt` seconds of it (at most SETTLE_DT): the springs the hand let go come
  // back toward rest (decision 755, stage 1; see springTargets and targetStep). Only the springs: a
  // part that friction holds stays where the hand left it, as nothing targets it, and the tiers keep
  // it still. A friction pin in a spring's own loop turns: the target comes before the tiers, as a
  // shock absorber's spring is far stronger than a friction pin's hold (a suspension arm on friction
  // pins comes back). How far the springs went, in LDU, the most of any one: 0 where every spring is
  // at rest or nothing lets them move (an end, a contact `allowed` refuses).
  settleStep(dt: number, allowed?: () => boolean): number {
    const targets = this.springTargets(Math.min(dt, SETTLE_DT));
    if (targets.length === 0) {
      this.steeringHome.clear();
      return 0;
    }
    // Before their own way where the drag left its loops open: an exact motion found there holds only for
    // loops that are closed. The 8466 4 X 4 Off-Roader's rear arm p1057, on the ground, let go with its loops 0.33
    // LDU open: the other springs crept home by such motions, its own stayed 12.65 LDU out. Nor does one put back
    // tyres the drag left off the ground: the 8110 Unimog's axle arm p1094, one step of it, leaves two 1.76 LDU up
    // and two as far down, crosswise, which setting the truck down whole can't mend (see settleFrame), and its
    // springs stayed 0.90 LDU out.
    if (this.trail?.homing || (this.trail && (this.loopOpening().most > DEAD_POINT_GAP || !this.standsOnItsTyres(TYRES_DOWN)))) {
      const back = this.springsBackOnTrail(Math.min(dt, SETTLE_DT), allowed);
      if (back > 0) return back;
    }
    const sprung = this.mech.joints.flatMap((j, i) => (j.spring ? [i] : []));
    const bands = this.mech.bands ?? [];
    const before = [...sprung.map((i) => this.slideOffset(i)), ...bands.map((b) => this.bandLength(b))];
    // The steering held, as friction in the steering holds it in the hand (decision 90; see leastTiers'
    // steered tier): free, the 9392 Quad Bike's handlebar turned with its front wheels' bump steer, a
    // step at a time, and stood 1 degree off once the front shock absorber was back. Let go where
    // the springs can't move with it held.
    const steering = [...this.steeringBodies()].filter((b) => !this.frozen.has(b) && !this.drag.held.has(b) && this.parentJoint[b] >= 0);
    for (const b of steering) this.drag.held.add(b);
    const { trail } = this;
    const fromTrail = trail && (this.atTrailEnd(this.snapshot()) || this.settledFromTrail());
    const [stood, out] = fromTrail ? [this.stepState(), this.springsOut()] : [null, 0];
    let went: boolean;
    try {
      went = this.targetStep(targets, allowed);
    } finally {
      for (const b of steering) this.drag.held.delete(b);
    }
    const moved = () => {
      const now = [...sprung.map((i) => this.slideOffset(i)), ...bands.map((b) => this.bandLength(b))];
      return Math.max(0, ...now.map((x, k) => Math.abs(x - before[k])));
    };
    // Stalled short of home with the steering held where the drag of the suspension turned it: it goes back
    // to where it stood before the drag, and the springs with it. The 42037 Formula Off-Roader's front arm
    // (p0), lifted, steers the wheels a little, and let go, its springs stood up to 0.46 LDU out. Not
    // steering the drag didn't turn, nor past where it stood: let go freely, the 8845 Dune Buggy's
    // steering turned 27 degrees as its springs came home.
    if (this.steeringHome.size && (!went || moved() < SETTLE_STALL)) {
      const share = 1 - Math.exp(-Math.min(dt, SETTLE_DT) / STEERING_TAU);
      const most = STEERING_FAST * Math.min(dt, SETTLE_DT);
      const home = [...this.steeringHome].map(([j, at]) => ({ j, off: this.jointAngles[j] - at })).filter(({ off }) => Math.abs(off) > STEERING_HOME);
      const goes = new Set([...this.steeringHome.keys()].map((j) => this.mech.joints[j]).flatMap((j) => [j.bodyA, j.bodyB]));
      const still = steering.filter((b) => !goes.has(b));
      const angles = home.map(({ j }) => this.jointAngles[j]);
      const from = this.snapshot();
      const farther = () => [...this.steeringHome].some(([j, at], k) => Math.abs(this.jointAngles[j] - at) > away[k] + STEERING_HOME);
      const away = [...this.steeringHome].map(([j, at]) => Math.abs(this.jointAngles[j] - at));
      for (const b of still) this.drag.held.add(b);
      this.steeringReturns = true;
      try {
        const returns = home.map(({ j, off }) => ({ row: this.heldJointRow(j), rate: -Math.sign(off) * Math.min(share * Math.abs(off), most), weight: STEERING_REACH * STEERING_REACH, key: `s${j}` }));
        if (home.length && this.targetStep([...targets, ...returns], allowed)) {
          // Never away from it, as the springs would pull it: the 9392 Quad Bike's went from 3.1 degrees to 7.6.
          if (farther()) this.restore(from);
          else return Math.max(moved(), ...home.map(({ j }, k) => STEERING_REACH * Math.abs(this.jointAngles[j] - angles[k])));
        }
      } finally {
        this.steeringReturns = false;
        for (const b of still) this.drag.held.delete(b);
      }
    }
    if (!went && steering.length) went = this.targetStep(targets, allowed);
    if (!went) return this.springsBackOnTrail(Math.min(dt, SETTLE_DT), allowed);
    // Nor their own way where it takes them further out and the kept poses lead home: the 42124 Off-Road Buggy's,
    // its arm p983 dragged back 0.02 radian, went from 0.69 LDU out to 0.91, and came home by turns of its front
    // and its rear, its front link 0.11 radian off.
    if (stood && this.springsOut() > out + SPRING_REST) {
      const own = this.stepState();
      this.restoreStepState(stood);
      const back = this.springsBackOnTrail(Math.min(dt, SETTLE_DT), allowed);
      if (back > 0) return back;
      this.restoreStepState(own);
    }
    if (fromTrail && this.trail === trail) this.trail.settled = this.snapshot();
    // Balanced short of rest (the 8110 Unimog's four springs, crosswise, 0.008 to 0.019 LDU out): the kept
    // poses lead home, or else this is where they rest.
    const far = moved();
    return far < SETTLE_STILL ? this.springsBackOnTrail(Math.min(dt, SETTLE_DT), allowed) : far;
  }

  // How far the springs stand from rest, the most of any one, in LDU.
  springsOut(): number {
    const slides = this.mech.joints.map((j, i) => (j.spring && j.kind === 'slide' ? Math.abs(this.slideOffset(i) - j.spring.rest) : 0));
    return Math.max(0, ...slides, ...(this.mech.bands ?? []).map((band) => this.bandLength(band) - band.rest));
  }

  // A settling step back along the poses the drag kept (see Kinematics.trail), where the springs find no way of
  // their own and everything stands where the drag left it: as far as brings the spring furthest out nearer to
  // rest by what one step of `dt` seconds brings it, and no further than to the pose that has it nearest. Then
  // the rest of the way too (`homing`). Where it goes out further first, as the drag took it over a hump, a pose
  // a step (the 8466's p1124: 1.19, 2.38 and 2.01 LDU out as it was dragged). A drag on play goes on through poses
  // the pins' play allows, and a step of the springs from there, exact or on play, may be refused: the 8466 4 X 4
  // Off-Roader's rear arm p1057, 14 LDU of its shock absorber out, never moved once let go. How far the springs
  // went, in LDU, 0 where there's no such way.
  private springsBackOnTrail(dt: number, allowed?: () => boolean): number {
    const trail = this.keepsPoses ? this.trail : null;
    if (!trail || trail.poses.length < 2) return 0;
    const here = this.snapshot();
    const onTrail = this.atTrailEnd(here);
    if (!onTrail && !this.settledFromTrail()) return 0;
    const from = this.stepState();
    const out = this.springsOut();
    const aim = out * Math.exp(-dt / Math.max(...Object.values(SPRING_CLASSES).map((c) => c.tau)));
    const poses = trail.poses.slice();
    const outs = poses.map(({ state }) => {
      this.restore(state);
      return this.springsOut();
    });
    // The pose that has them nearest, the last of equals: as far back as there is any use going.
    const nearest = outs.lastIndexOf(Math.min(...outs));
    if (nearest === poses.length - 1) {
      this.restoreStepState(from);
      return 0;
    }
    let now = out;
    // A few steps of their own way from the trail's end, and stopped there: on from the last pose that has them
    // nearer than they stand (the 42124 Off-Road Buggy's p983 dragged back: 0.69 LDU out, 0.39 where it stopped).
    if (!onTrail) {
      while (poses.length - 1 > nearest && outs[poses.length - 1] >= now) poses.pop();
      now = outs[poses.length - 1];
      if (now >= out) {
        this.restoreStepState(from);
        return 0;
      }
    }
    while (poses.length - 1 > nearest && now > aim) {
      const last = poses.pop()!;
      const next = outs[poses.length - 1];
      if (next >= now) {
        now = next;
        break;
      }
      if (next < aim) {
        // Part of the way between the two.
        const before = poses.at(-1)!;
        const part = (aim - next) / (now - next);
        const firm = Math.max(DEAD_POINT_GAP, ...[last, before].map(({ state }) => (this.restore(state), this.firmOpening())));
        this.restore(between(before.state, last.state, part));
        now = this.springsOut();
        // Not where that opens the loops: what turned far between the two, by a gear or a crank, doesn't go straight
        // from one to the other. The 42124 Off-Road Buggy's loops stood up to 9 LDU open on the way home of its p983,
        // and 0.49 for good, as the springs were at rest there. Nor where it leaves a gear, a coupling
        // or a string further off than a step may, and than the two poses have it, which the loops' joints don't
        // show: the 42096 Porsche 911 RSR's couplings stood 0.049 LDU off on the way home of its p59. The pose itself then.
        const apart = () => this.loopOpening().most > BLEND_GAP || this.firmOpening() > firm;
        // Closed first, where the loops stand as they may: straight to the pose, 36 of 521 arms came home in 1 to 8
        // steps, not the 20 to 37 their springs take.
        if (this.loopOpening().most <= BLEND_GAP && apart()) {
          this.closeLoops(-1);
          now = this.springsOut();
        }
        if (apart() || now >= out) {
          now = next;
          break;
        }
        poses.push({ at: before.at + part * (last.at - before.at), state: this.snapshot(), played: last.played * part });
        break;
      }
      now = next;
    }
    // The springs all but home: the rest of the way too, as nothing moves once they are at rest, and what the drag
    // turned besides would stay where it is (the 8865 Test Car's steering, 17 degrees off).
    if (now - outs[nearest] <= SPRING_REST) {
      poses.length = Math.min(poses.length, nearest + 1);
      now = outs[nearest];
    }
    this.restore(poses.at(-1)!.state);
    // A slide's end doesn't stop it: the drag went through here, and part of the way between two poses that stand
    // at the end of an axle's play lies a hair past it (the 42037's front arms). Parts that touch do.
    this.pastBefore = new Map(this.mech.joints.flatMap((j, i) => (j.range ? [[i, Infinity] as const] : [])));
    let may: boolean;
    try {
      may = !allowed || allowed();
    } finally {
      this.pastBefore = null;
    }
    if (!may) {
      this.restoreStepState(from);
      this.trail = null;
      return 0;
    }
    [this.deadPoint, this.lastStep, this.aheadKept] = [null, null, null];
    this.springsHomeKept += Math.max(0, out - now);
    this.trail = { ...trail, poses, homing: true };
    return Math.max(SPRING_REST, Math.abs(out - now));
  }
  // How far springs have come home through kept poses so far, in LDU (see springsBackOnTrail).
  springsHomeKept = 0;

  // The drag just worked is let go and its springs settle, at most `steps` steps of a thirtieth of a second, as the
  // viewer has them: how far out they are left (`left`), and how much further open than the drag left them any step
  // on the way had the loops (`opened`), in LDU. Where they went home through the poses the drag kept, `own` is how
  // far out the solver's own way alone leaves them; else null. Null where no spring is out. All is put back as it
  // stood. The check keeps them beside each other: springs at rest say nothing of a model torn on the way.
  springsHomeAsLetGo(steps: number, allowed?: () => boolean): { left: number; opened: number; own: number | null } | null {
    if (!this.springTargets(1 / 30).length) return null;
    const there = this.snapshot();
    const carried = this.carriedOver();
    const { drag } = this;
    const steering = new Map(this.steeringHome);
    const open = this.loopOpening().most;
    const byPoses = this.springsHomeKept;
    this.letGoAfterDrag();
    const home = new Map(this.steeringHome);
    const settle = () => {
      let opened = 0;
      for (let n = 0; n < steps && this.springTargets(1 / 30).length && this.settleStep(1 / 30, allowed) > 0; n++) opened = Math.max(opened, this.loopOpening().most - open);
      return { left: this.springsOut(), opened };
    };
    const again = () => {
      this.restore(there);
      this.carryOver(carried);
    };
    return withCleanUp(() => {
      const went = settle();
      if (this.springsHomeKept === byPoses) return { ...went, own: null };
      again();
      this.steeringHome = home;
      this.drag = new Drag();
      this.syncHeldColumns();
      this.keepsPoses = false;
      return { ...went, own: settle().left };
    }, () => {
      this.keepsPoses = true;
      again();
    }, () => {
      this.steeringHome = steering;
      this.drag = drag;
      this.syncHeldColumns();
    });
  }

  // A step that targets ask for (decision 755): of the motions the joints, holds, ends and frames
  // allow (see freeMotionsApart), the one nearest the targets' rates, each counted by its weight
  // (least squares, least norm); of those, the one the least-motion tiers choose for what the targets
  // don't see (see leastTiers, with no joint grabbed). Taken and its loops closed as a drag's step
  // is (see advance). Where it goes past a slide's end or `allowed` refuses it, it is undone and
  // taken again at half the size, three times. Whether it went.
  // On a working set, as a drag's steps are (see turnJointSet; the orchestrator's word of 2026-12-21):
  // the first two steps in full make and confirm the set (the columns they moved, and the ring tied to
  // those, see makeWorkingSet), and the steps after are worked on it, the tree's basis, the free
  // motions and the loops' closing on its columns alone. A step on the set that doesn't go, turns a
  // column of the ring, or asks for a target the set wasn't made with, is undone and taken in full,
  // which makes the set afresh. The set is marked with SETTLE_SET for its joint, which no drag has,
  // and holds for this drag (Kinematics.drag) only.
  targetStep(targets: Target[], allowed?: () => boolean): boolean {
    if (!this.options.workingSet) return this.targetStepWhole(targets, allowed);
    const keys = targets.map((t) => t.key ?? '');
    const ws = this.ws;
    const ours = ws !== null && ws.drag === this.drag && ws.joint === SETTLE_SET && this.settleKeys !== null;
    if (ours && ws!.confirmed && !this.wsExcluded(ws!) && keys.every((k) => k !== '' && this.settleKeys!.has(k))) {
      const saved = this.stepState();
      let went = false;
      try {
        went = this.onSet(() => this.targetStepWhole(targets, allowed));
      } catch (err) {
        if (!(err instanceof NotFinite)) throw err;
        went = false;
      }
      if (went && !this.ringTurned(ws!, saved.state, 1)) {
        this.wsStats.small++;
        return true;
      }
      this.restoreStepState(saved);
    }
    const before = this.snapshot();
    const went = this.targetStepWhole(targets, allowed);
    if (!went) return false;
    this.ws = this.makeWorkingSet(SETTLE_SET, before, 1, ours && !ws!.confirmed ? ws!.w : null);
    this.settleKeys = new Set(keys.filter((k) => k !== ''));
    return true;
  }
  // The targets (by key) the settling's working set was made with (see targetStep).
  private settleKeys: Set<string> | null = null;

  // A slide a step carries past its end is held there, as a drag holds it (see endHeld), and the step
  // chosen again; where none is left so, the step goes as far as the slide lets it. Refused for it, the
  // 42037 Formula Off-Roader on the ground stood with its front springs a third of their way out: the
  // axles its front arms turn on have 1 LDU of end play, and the springs' way home took one past it. A
  // slide past its end already (a spring the drag drew out a hair too far) stops only a step that takes
  // it further: any step was refused before, also the one that brought it back.
  private targetStepWhole(targets: Target[], allowed?: () => boolean): boolean {
    const driven = new Set(targets.map((t) => (t.key?.startsWith('j') ? Number(t.key.slice(1)) : -1)));
    const heldWas = this.endHeld;
    this.endHeld = new Set();
    this.pastBefore = new Map(this.slidesPastEnds().map((j) => [j, this.pastEnd(j)]));
    try {
      let first: { exact: number[] | null; play: Return | null } | null = null;
      for (;;) {
        const exact = this.targetMotion(targets);
        const play = exact ? null : this.returnOnPlay(targets);
        if (!exact && !play) break;
        first ??= { exact, play };
        const past = this.targetShares(exact, play, 1, allowed);
        if (past === true) return true;
        // Refused on the coarser cut's motion: the rest of this drag's settling goes without it.
        if (this.coarseTargets) {
          this.lockedFor = this.drag;
          first = null;
          continue;
        }
        const out = past.filter((j) => !driven.has(j) && !this.endHeld.has(j));
        if (!out.length) return this.targetShares(exact, play, 4, allowed, 0.5) === true;
        for (const j of out) this.endHeld.add(j);
      }
      this.endHeld = new Set();
      return first !== null && this.targetShares(first.exact, first.play, 4, allowed, 0.5) === true;
    } finally {
      this.endHeld = heldWas;
      this.pastBefore = null;
    }
  }
  // Each slide past its end as the settling's step began, and by how far (see targetStepWhole).
  private pastBefore: Map<number, number> | null = null;
  // How far a slide is past the nearer end of its travel, in LDU (negative within it).
  private pastEnd(joint: number): number {
    const [from, to] = this.mech.joints[joint].range!;
    const offset = this.slideOffset(joint);
    return Math.max(from - offset, offset - to);
  }
  // Whether a slide past its end was so as the settling's step began, and is no further past it now.
  private noFurther(joint: number): boolean {
    const was = this.pastBefore?.get(joint);
    return was !== undefined && this.pastEnd(joint) <= was + LIMIT_TOLERANCE;
  }

  // A target's motion taken whole or in smaller shares, from `share` halved until `tries` are done (the
  // whole one counts as the first): true where one went, else the slides the last took past their ends.
  private targetShares(exact: number[] | null, play: Return | null, tries: number, allowed?: () => boolean, share = 1): true | number[] {
    let past: number[] = [];
    // With the coarser cut, or the steering on its way home, a step counts only where its loops close as a
    // drag's do.
    const strict = this.coarseTargets || this.steeringReturns;
    const stood = !this.options.loopPlay || this.withinPlay();
    for (let n = share === 1 ? 0 : 1; n < tries; n++, share /= 2) {
      const state = this.snapshot();
      const gap = play ? 0 : this.advance(exact!, share);
      // An exact step from where a drag on play left the loops open may throw them apart as it closes them (the
      // 8466's rear arm p1057, let go 12.65 LDU out: 190 LDU). One that leaves them past their play is refused,
      // unless they stood so before it.
      const went = play ? this.stepOnPlay(play, share) : gap <= DEAD_POINT_GAP || (!strict && (!this.options.loopPlay || this.withinPlay() || !stood));
      past = this.slidesPastEnds().filter((j) => !this.noFurther(j));
      if (went && this.atLimit() === null && (!allowed || allowed())) {
        if (play) this.returnOpened = Math.max(this.returnOpened, play.opens);
        return true;
      }
      this.restore(state);
    }
    return past;
  }

  // A step of a spring's return on play (see returnOnPlay): whether it went, every loop within its play.
  // The loops are left a hair open, and closing them may carry the spring along (the 42037 Formula
  // Off-Roader's rear went 1.52 LDU in a step that asked 0.65): it is held while they close, as a drag's
  // step on play holds its own joint. And it must have slid what the step asked, within a joint's play
  // (PLAY): a loop that can stand only as it was built, or not at all, is no loop to come back through.
  // The 42037's front springs were in such a one before gate 757 lined up its joints: every step along it closed back to the built place,
  // 0.57 LDU further than asked, and a drag that forced them 1 LDU out saw them jump home in one frame.
  private stepOnPlay(play: Return, share: number): boolean {
    const from = this.slideOffset(play.keep);
    this.advance(play.motion, share, play.keep);
    this.closeFirmRows(play.keep);
    return Math.abs(this.slideOffset(play.keep) - from - play.slides * share) <= PLAY && this.withinPlay();
  }

  // The furthest a spring's return on play has opened the loops, in LDU for each LDU of slide (see
  // returnOnPlay): 0 where every step was exact. For whoever settles to read and set back to 0.
  returnOpened = 0;

  // The motion that brings springs back where no exact one does: a drawing's hair in a loop. The 8880
  // Super Car's two left suspension arms are drawn 0.031 LDU off the mirror image of the right ones, so
  // past 0.01 rad no motion keeps their loops to the solver's tolerance, and let go, they stayed 8.8 LDU
  // out. The hand's drag takes up such a hair as play (see playMotion), and so does the return, if the
  // loops open by at most RETURN_OPENS for each LDU of slide. More than that is a loop that moves only
  // on its play, and play doesn't retrace: such a spring stays where it is (the check's shock-on-play).
  // The targets must all be springs' slides.
  private returnOnPlay(targets: Target[]): Return | null {
    const slides = targets.map((t) => (t.key?.startsWith('j') ? Number(t.key.slice(1)) : -1));
    if (!this.options.loopPlay || !targets.length || slides.includes(-1)) return null;
    return this.nearOrigin((toModel) => {
      const basis = this.treeBasis();
      const rows = inBasis(targets.map((t) => t.row), basis);
      const pull = (z: number[]) => rows.reduce((sum, row, k) => sum + targets[k].weight * targets[k].rate * dot(row, z), 0);
      const { size } = this.measures(-1, basis);
      const z = this.playMotion(pull, size, slides.flatMap((j) => [this.mech.joints[j].bodyA, this.mech.joints[j].bodyB]));
      if (!z) return null;
      const along = rows.map((row) => dot(row, z));
      const opens = this.loopsOpenBy(z, basis) / Math.max(...along.map(Math.abs));
      if (!(opens <= RETURN_OPENS)) return null;
      // As far as the springs ask, by least squares.
      const share = pull(z) / along.reduce((sum, x, k) => sum + targets[k].weight * x * x, 0);
      const asks = targets.map((t) => t.weight * Math.abs(t.rate));
      const k = asks.indexOf(Math.max(...asks));
      return { motion: toModel(fromBasis(z.map((x) => x * share), basis)), opens, keep: slides[k], slides: along[k] * share };
    });
  }

  // How fast a motion opens the loops: the length of the loops' rows applied to it, as playMotion counts it.
  private loopsOpenBy(z: number[], basis: number[][]): number {
    const play: number[] = [];
    const rows = inBasis(this.buildEquations(null, { sideways: [], travel: [], lift: [], rise: [] }, true, null, play), basis);
    return Math.hypot(...rows.map((row, i) => (play[i] ? play[i] * dot(row, z) : 0)));
  }

  // The motion that slides springs: an exact one, or failing that one their return may take, if a step
  // of it goes (see stepOnPlay; the step is put back). Which shock absorbers a push works is asked with it.
  springMotion(targets: Target[]): number[] | null {
    const exact = this.targetMotion(targets);
    if (exact) return exact;
    const play = this.returnOnPlay(targets);
    if (!play) return null;
    const state = this.snapshot();
    return withCleanUp(() => {
      for (let share = 1, tries = 0; tries < 4; tries++, share /= 2) {
        if (this.stepOnPlay(play, share)) return play.motion;
        this.restore(state);
      }
      return null;
    }, () => {
      this.restore(state);
    });
  }

  private rankCut: number | undefined = undefined; // the null spaces' cut in place of RANK_TOLERANCE (see LOCKED_CUTS)
  private coarseTargets = false; // targetMotion's last motion was found with one of LOCKED_CUTS
  private lockedFor: Drag | null = null; // the drag whose locked targets the coarser cut doesn't free, or whose step it chose was refused

  // The motion targetStep takes, or null where none moves a target.
  targetMotion(targets: Target[]): number[] | null {
    return this.nearOrigin((toModel) => {
      const basis = this.treeBasis();
      const free = () => {
        const [usual, suspension] = this.freeMotionsApart();
        return orthonormalize([...usual, ...suspension]);
      };
      let motions = free();
      const rows = inBasis(targets.map((t) => t.row), basis);
      // A target no motion moves at all, where some move others: asked again with a coarser cut (see
      // LOCKED_CUTS), and that taken where it moves more of them. Where none moves any, they return on play
      // (see returnOnPlay).
      const locked = (list: number[][]) => rows.filter((row) => list.every((m) => Math.abs(dot(row, m)) < RANK_TOLERANCE)).length;
      this.coarseTargets = false;
      const stuck = this.lockedFor === this.drag ? 0 : locked(motions);
      if (stuck && stuck < rows.length) {
        let left = stuck;
        try {
          for (const cut of LOCKED_CUTS) {
            this.rankCut = cut;
            const coarse = free();
            const still = locked(coarse);
            if (still >= left) continue;
            motions = coarse;
            left = still;
            this.coarseTargets = true;
            if (!left) break;
          }
          if (!this.coarseTargets) this.lockedFor = this.drag;
        } finally {
          this.rankCut = undefined;
        }
      }
      if (motions.length === 0) return null;
      const roots = targets.map((t) => Math.sqrt(t.weight));
      // A c = b: each target's row on each motion, and its rate, both times the root of its weight.
      const a = rows.map((row, k) => motions.map((m) => roots[k] * dot(row, m)));
      const b = targets.map((t, k) => roots[k] * (t.descent === undefined ? t.rate : t.descent * a[k].reduce((sum, x) => sum + (x / roots[k]) ** 2, 0)));
      const gram = a.map((x) => a.map((y) => dot(x, y)));
      const scale = Math.max(...gram.map((row, i) => row[i]));
      if (!(scale > EPSILON)) return null;
      const y = solveSymmetric(gram, b, EPSILON * scale);
      const c = motions.map((_, i) => a.reduce((sum, row, k) => sum + row[i] * y[k], 0));
      const asked = combine(motions, c);
      // What the targets don't see, chosen by the tiers, as a drag's free motions are.
      let z = asked;
      if (this.options.leastMotion) {
        const left = orthonormalize(mixes(motions, nullSpace(a, motions.length)));
        if (left.length) {
          const { turning, rateOf, size } = this.measures(-1, basis);
          z = leastTurning(left, () => 0, this.leastTiers(-1, turning, rateOf, size, basis), asked, 0) ?? asked;
        }
      }
      return toModel(fromBasis(z, basis));
    });
  }

  // Turns a joint by `angle` (see turnJointPlain), on the drag's working set where it has one and
  // may use it, else in full. A turn on the set that doesn't go its whole way, plays, chooses the
  // holds afresh, or turns a column of the ring, is undone and worked again in full: the set must
  // never end, or bend, a motion the whole mechanism would make. A turn worked in full makes the
  // set afresh from what it turned.
  // A turn whose sums meet a value that is not finite (see NotFinite) is refused: undone, with
  // nothing turned (see refuseNotFinite).
  turnJoint(joint: number, angle: number, allowed?: () => boolean, maxStep = MAX_TURN_STEP): number {
    const back = this.turnBackOnTrail(joint, angle, allowed);
    // What rounding leaves of a turn back to the trail's start isn't worked out as a turn.
    if (back !== 0 && Math.abs(angle - back) <= TRAIL_REST) return angle;
    const way = Math.sign(angle - back);
    const end = this.endAt;
    if (allowed && end && end.joint === joint && end.way === way && end.frozen === [...this.frozen].join() && this.jointAngles.every((a, k) => a === end.angles[k])) {
      this.endReached = true;
      this.endSlides = end.slides;
      return back;
    }
    const from = this.snapshot();
    const onPlay = this.onPlay;
    this.endRefused = false;
    this.stoppedBy = null;
    const turned = this.turnPastGrazes(joint, angle - back, allowed, maxStep);
    const by = this.stoppedBy as number[] | null;
    this.endSlides = by && (this.endRefused || this.endReached) ? by.map((j) => ({ joint: j, offset: this.slideOffset(j) })) : [];
    this.noteTrail(joint, turned, from, this.onPlay - onPlay);
    if (allowed && this.endRefused && Math.abs(angle - back - turned) > 1e-9) this.endAt = { joint, way, angles: this.jointAngles.slice(), frozen: [...this.frozen].join(), slides: this.endSlides };
    return back + turned;
  }

  // The poses a drag passed on play, to go back by. A step on play is one of many the pins' play allows,
  // each found from the pose before it, so turned back the model found another way: the 42114 Articulated
  // Hauler's motor bends it at its hitch through two links that fit exactly only as built, and turned back
  // its rear half lagged, caught up in a jump and rolled in the hitch, 303 LDU out at the far end. Each
  // turn's end is kept, and once one went on play (`onPlay`), a turn the other way of the same joint, everything still
  // where the last one left it, goes back through them, part of a turn between two of them. `at`: how far
  // the turns took it, as turnJoint tells it; the joint itself may stand a little short of that on play.
  private trail: { joint: number; way: number; frozen: string; onPlay: boolean; homing?: boolean; settled?: KinematicsState; poses: { at: number; state: KinematicsState; played: number }[] } | null = null;

  // Whether a turn back goes through the kept poses (off only while the check measures the solver's own way back),
  // and how far turns have gone back through them so far, in radians.
  keepsPoses = true;
  wentBackKept = 0;

  // What the solver carries from one drag to the next besides where everything is: put back with a snapshot, the
  // same drag can be worked again from there, another way. The check does so to measure a way back twice.
  carriedOver() {
    return { trail: this.trail, choice: this.lastFreeChoice, deadPoint: this.deadPoint, lastStep: this.lastStep, aheadKept: this.aheadKept, scrub: this.scrub, onPlay: this.onPlay };
  }
  carryOver(c: ReturnType<Kinematics['carriedOver']>) {
    [this.trail, this.lastFreeChoice, this.deadPoint, this.lastStep, this.aheadKept, this.scrub, this.onPlay] = [c.trail, c.choice, c.deadPoint, c.lastStep, c.aheadKept, c.scrub, c.onPlay];
  }

  private noteTrail(joint: number, turned: number, from: KinematicsState, played: number) {
    if (!this.keepsPoses) return;
    if (this.drag.turning?.joint !== joint || Math.abs(turned) < 1e-12) return;
    const way = Math.sign(turned);
    const on = this.trail && this.trail.joint === joint && this.trail.way === way && this.atTrailEnd(from);
    if (!on) this.trail = { joint, way, frozen: [...this.frozen].join(), onPlay: false, poses: [{ at: 0, state: from, played: 0 }] };
    if (played > 0 || this.drag.pastLock) this.trail!.onPlay = true;
    this.trail!.poses.push({ at: this.trail!.poses.at(-1)!.at + turned, state: this.snapshot(), played });
    if (this.trail!.poses.length > TRAIL_MOST) this.trail!.poses.shift();
  }

  // A push's step past a lock (see passLock), from `from` to here, kept as a turn's is: the springs go home by
  // these poses (see springsBackOnTrail). Of their own way, the 8865 Test Car's front arm, let go 11 LDU of its
  // shock absorbers out, took no step: its loops, a hair off true, closed on none.
  notePush(from: KinematicsState) {
    const { pushCut, turning } = this.drag;
    if (!pushCut || !turning) return;
    const turned = this.jointAngles[turning.joint] - from.jointAngles[turning.joint];
    const trail = this.keepsPoses && this.trail?.joint === turning.joint ? this.trail : null;
    // Where the step began: at the trail's end, or at a pose before it, where a step tried since was taken back
    // (a first step too long, see src/first-steps.ts).
    const began = trail ? trail.poses.map(({ state }) => this.standsAt(state, from)).lastIndexOf(true) : -1;
    if (began < 0) return this.noteTrail(turning.joint, turned, from, 0);
    // Pushed back, the poses it came back past are dropped, and those that lead home kept; past the first of
    // them, that one starts the way on the other side.
    const poses = trail!.poses.slice(0, began + 1);
    const at = poses.at(-1)!.at + turned;
    if (turned * trail!.way < 0) while (poses.length > 1 && trail!.way * (poses.at(-1)!.at - at) >= 0) poses.pop();
    const way = Math.sign(at - poses[0].at) || trail!.way;
    poses.push({ at, state: this.snapshot(), played: 0 });
    if (poses.length > TRAIL_MOST) poses.shift();
    this.trail = { ...trail!, way, poses };
  }

  // Whether everything stands where the springs, on their own way from the trail's end, last brought it.
  private settledFromTrail(): boolean {
    return this.standsAt(this.trail?.settled, this.snapshot());
  }

  private atTrailEnd(now: KinematicsState): boolean {
    return this.standsAt(this.trail?.poses.at(-1)?.state, now);
  }

  private standsAt(end: KinematicsState | undefined, now: KinematicsState): boolean {
    if (!end) return false;
    const same = (a: number[], b: number[]) => a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) < 1e-12);
    return (
      Kinematics.madeBy.get(end) === this && this.trail!.frozen === [...this.frozen].join() && same(end.jointAngles, now.jointAngles) && same(end.treadTravel, now.treadTravel) &&
      now.aside === end.aside && [...now.roots].every(([b, m]) => !!end.roots.get(b) && same(m.elements, end.roots.get(b)!.elements))
    );
  }

  // As much of a turn as goes back along the trail (0 where there is none, or it no longer holds).
  private turnBackOnTrail(joint: number, angle: number, allowed?: () => boolean): number {
    const trail = this.keepsPoses ? this.trail : null;
    if (!trail?.onPlay || trail.joint !== joint || this.drag.turning?.joint !== joint || Math.sign(angle) !== -trail.way || !this.atTrailEnd(this.snapshot())) return 0;
    const from = this.stepState();
    const openBefore = this.loopOpening().most;
    const poses = trail.poses.slice();
    const start = poses.at(-1)!.at;
    let to = trail.way > 0 ? Math.max(start + angle, poses[0].at) : Math.min(start + angle, poses[0].at);
    let last = poses.pop()!;
    while (poses.length > 1 && trail.way * (poses.at(-1)!.at - to) >= 0) last = poses.pop()!;
    // None before the last: the one pose left where the springs came all the way home (see springsBackOnTrail). There is no
    // way back from there, and a turn the other way is a turn of its own. (Without this the next line threw.)
    const before = poses.at(-1);
    if (!before) return 0;
    let part = Math.abs(last.at - before.at) < 1e-12 ? 0 : (to - before.at) / (last.at - before.at);
    if (part === 0 || part === 1) this.restore(part ? last.state : before.state);
    else {
      const standing = this.openGaps().open;
      const places = () => {
        const back = this.poses[0].clone().invert();
        return this.poses.map((p) => new Vector3().setFromMatrixPosition(back.clone().multiply(p)));
      };
      const were = places();
      const ends = [last, before].map(({ state }) => (this.restore(state), [this.loopOpening().most, this.firmOpening()]));
      const [open, firm] = [0, 1].map((i) => Math.max(...ends.map((end) => end[i])));
      const apart = () => this.loopOpening().most > open + BLEND_GAP || this.firmOpening() > Math.max(firm, DEAD_POINT_GAP);
      this.restore(between(before.state, last.state, part));
      // Part of the way between two poses the loops may stand open (see springsBackOnTrail): closed again as after
      // any step, with the control where it was asked. The 8865 Test Car's arm p37, turned back, had them 1.8 LDU
      // open. Where they don't close, or closed stand where they may not (the 42037 Formula Off-Roader's p0, a hair
      // past a slide's end), the pose before, a step's length further back at most.
      // What stood open as the turn back began and is still where it stood is left so, as in any step (see standingGap).
      // The 8880 Super Car's front arm p105, worked before, stood 0.0003 LDU open near its lock: closed shut as the rear
      // arm turned back, it jumped by up to 1.9 LDU in a frame, and ended up to 8 off (found 1 January 2027).
      if (apart()) {
        // (And what stood open as the drag began, as wide as then, where the turn back moved it by no more than a hair of what
        // it moves most, as in a step: see HAIR.)
        const furthest = Math.max(...places().map((p, b) => p.distanceTo(were[b])));
        const hardly = this.stillStanding(standing, HAIR * furthest);
        this.closingStands = new Map([...this.stillStanding(standing), ...[...(this.drag.standing ?? [])].filter(([j]) => hardly.has(j))]);
        try {
          this.closeLoops(joint);
        } finally {
          this.closingStands = null;
        }
        if (apart() || (allowed && !allowed())) {
          this.restore(before.state);
          [part, to] = [0, before.at];
        }
      }
    }
    if (allowed && !allowed()) {
      this.restoreStepState(from);
      this.trail = null;
      return 0;
    }
    this.noteOpener(joint, openBefore);
    if (part > 0) poses.push({ at: to, state: this.snapshot(), played: last.played * part });
    [this.deadPoint, this.lastStep, this.aheadKept] = [null, null, null];
    if (last.played > 0) this.onPlay += Math.abs(to - start);
    this.wentBackKept += Math.abs(to - start);
    this.trail = poses.length > 1 ? { ...trail, poses } : null;
    return to - start;
  }

  // A turn (see turnJointAsked) that goes on past the contacts it only brushes (see brushesPast).
  private turnPastGrazes(joint: number, angle: number, allowed: (() => boolean) | undefined, maxStep: number): number {
    if (!allowed) return this.turnJointAsked(joint, angle, allowed, maxStep);
    let stop: [number, number] | null = null;
    let refused = false;
    let stopAt = 0; // where the control stood in the step last refused, or where in it the two met
    const asked = () => {
      if (allowed()) return true;
      stop = this.met?.() ?? null;
      stopAt = this.hitAt ?? this.jointAngles[joint];
      refused = true;
      return false;
    };
    const tries = this.triesLeft;
    // Refused its very first step though nothing gave way: closed on by halves as a later step is, and never past the
    // step that was refused, before it is asked whether that is a contact the turn only brushes, which can be told
    // only from right beside it. So too the first step of a turn that goes on from the last, where a turn on the
    // working set fell back to the full one and gave nothing. (A motor's frame looks for its end in its own way.)
    const goOn = (far: number) => {
      refused = false;
      const went = this.turnJointAsked(joint, far, asked, maxStep);
      if (went !== 0 || !refused || this.triesLeft !== null) return went;
      this.closesFirst = this.skipsSet = true;
      try {
        return this.turnJointAsked(joint, far / Math.ceil(Math.abs(far) / maxStep), asked, maxStep);
      } finally {
        this.closesFirst = this.skipsSet = false;
      }
    };
    let turned = goOn(angle);
    // A motor's frame out of its tries (see triesLeft) may have ended further from the contact than the look's first
    // step goes, which would then find the two clear before it came to them: the next frame, nearer, looks. So may one
    // whose big step was refused with tries left: the 8275 Motorized Bulldozer's blade, its motor at 60 turns a
    // minute, was stopped at 158.54 rad by p2542 on p2786, the end of its travel, and looked from 158.43.
    const near = () => this.triesLeft === null || (Math.abs(stopAt - this.jointAngles[joint]) <= GRAZE_STEP + 1e-9 && (this.triesLeft >= 0 || this.triesEndedAt <= GRAZE_STEP));
    while (this.grazes && stop && near() && Math.sign(angle) * (angle - turned) > 1e-9 && this.brushesPast(this.grazes, joint, Math.sign(angle), stop, stopAt)) {
      stop = null;
      this.triesLeft = tries; // no end, so what follows has its tries again: else the motor would look for one here
      this.grazesPast++;
      turned += goOn(angle - turned);
    }
    this.grazes?.forgetClear();
    return turned;
  }

  // Where the last step of a turn began: for who asks whether the parts may stand after it, and may want to know what
  // they pass through on the way there. The pose they last stood in need not be it, as the solver may have undone that.
  // Null where no step of a turn is under way: as a turn goes back on its kept trail, as weight or springs move the
  // model, and in a push, the pose alone is asked about.
  // And, told by them, where the control stood in that step as two parts met, if that was before its end.
  stepFrom: { joint: number; angle: number; state: KinematicsState; movedBy: Vector3 | null } | null = null;
  hitAt: number | null = null;

  // Whether a turn's first step, refused, is closed on by halves (see turnPastGrazes and turnJointGivingWay), and
  // whether a turn is only a look past a contact (see brushesPast), which asks nothing of the kind.
  private closesFirst = false;
  // Whether each refused step of a turn has looked for how a hanging part may give way, some 40 tests of all the
  // contacts (see turnJointGivingWay): then the least step is tried right after the whole one, and those after it are each
  // twice the last, until one is refused. By halves, a lever that gives way only at first took five searches to say so.
  private searchesWay = false;
  private looksPast = false;
  // Told of a first step that was refused before, and is not taken again to be refused again (see turnJointNearOrigin).
  private sayRefused: ((hanging: boolean) => void) | null = null;
  // Whether a turn is worked in full at once, no working set tried first: closed on by halves it ends short, and so does
  // a look's step refused again, and what falls short on the set is thrown away and worked in full (see turnJointSet).
  private skipsSet = false;

  // Whether the contact that stopped a turn is one it only brushes: turned on, neither part goes more than
  // GRAZE_DEEP into the other, and within GRAZE_REACH they are clear of each other again (Erik's rule for the
  // 42112 Concrete Mixer Truck's function 5 and the 8859 Tractor's 4, which a corner 0.05 and 0.02 LDU deep stopped,
  // or not, by where the steps fell). It is found by turning there, in steps of GRAZE_STEP, and all of that is
  // undone: brushed, the two are let by until they are clear, and the turn goes on as it was asked to. A
  // contact at the end of the travel never comes clear: it gets deeper, or the turn ends before it does. A
  // look at one costs a step or two, as most are deeper by the first, and is not repeated until the control
  // is let go. Other contacts met on the look are let by for the look alone, as far as they are no deeper than that
  // either, and all must be clear together: the 42077 Rally Car's function 7 meets the next pair of the same two gears
  // before the first is clear, and ended there or went on by where its steps fell. `stopAt`: where the control stood in the step refused. Not
  // yet past there, two parts that are clear have not come to each other.
  private brushesPast(grazes: Grazes, joint: number, way: number, [a, b]: [number, number], stopAt: number): boolean {
    if (a === b || this.mech.joints[joint].kind !== 'revolute') return false;
    const key = [joint, way, a, b].join();
    const at = this.jointAngles[joint];
    const held = this.contactsHeld.get(key);
    if (held !== undefined && Math.abs(held - at) < GRAZE_REACH) return false;
    let clear = false;
    const looked: string[] = []; // for the trace
    const others: [number, number][] = [];
    const wasLet = grazes.isLet(a, b);
    // Let by already, and it stopped the turn all the same: it is deeper here than it was when looked at.
    if (!wasLet) {
      const [before, ws, met, given, noWay, tries, refusedAt] = [this.stepState(), this.ws, this.met, this.stopsGivenWay, this.noWay, this.triesLeft, this.refusedAt];
      // The whole drag, as what gives way on the look (see turnJointGivingWay) is to be held again.
      const drag = Object.fromEntries(Object.entries(this.drag).map(([k, v]) => [k, v instanceof Set ? new Set(v) : v instanceof Map ? new Map(v) : v]));
      grazes.let(a, b);
      this.noWay = null; // what could not give way here may, with these two let by
      this.triesLeft = null; // judged as the function check does, in a motor's frame too
      this.stepping++;
      this.looksPast = true;
      const back = () => {
        for (const other of others) grazes.hold(...other);
        this.stepping--;
        this.looksPast = this.skipsSet = false;
        Object.assign(this.drag, drag);
        this.restoreStepState(before);
        this.syncHeldColumns();
        [this.ws, this.met, this.stopsGivenWay, this.noWay, this.triesLeft, this.refusedAt] = [ws, met, given, clear ? null : noWay, tries, refusedAt];
        this.lastSearch = null;
      };
      let threw = false;
      try {
        // A real stop most often shows without the look, whose first step may cost all of the mechanism's work anew
        // (half a second on the 42115, 1.8 s on the 9396's fifth function): moved on by the motion that ran
        // into it, with no loop closed, the two are deep in each other already.
        const last = this.refusedMotion;
        if (last?.joint === joint && last.way === way) this.move(last.motion, way * GRAZE_STEP);
        const deep = last !== null && grazes.deeper(PLAINLY_DEEP, a, b);
        this.restoreStepState(before);
        looked.push(deep ? 'deep' : 'not deep');
        for (let went = 0; !deep && went < GRAZE_REACH - 1e-9 && !clear; went += GRAZE_STEP) {
          this.moving = null; // a step refused ends the look: how near it could come (see turnJoint's halving) is not asked
          // (Another contact is let by within the step that meets it: with the step taken again for each, a look 5
          // steps on at the end of the 42108's boom took 14.)
          const stands = () => {
            while (!grazes.stands()) {
              const other = this.met?.() ?? null;
              if (!other || other[0] === other[1] || grazes.isLet(...other)) return false;
              grazes.let(...other);
              others.push(other);
              looked.push(`and ${other.join()}`);
            }
            return true;
          };
          if (Math.abs(this.turnJointGivingWay(joint, way * GRAZE_STEP, stands)) < GRAZE_STEP - 1e-9) break;
          clear = way * (this.jointAngles[joint] - stopAt) >= -1e-9 && [[a, b], ...others].every(([p, q]) => !grazes.overlap(p, q));
          looked.push(clear ? 'clear' : 'in');
        }
      } catch (err) {
        threw = true;
        throwOn(err, back);
      } finally {
        if (!threw) back();
      }
    }
    if (TRACE) trace({ event: clear ? 'brushed' : 'not brushed', joint, at, a, b, let: grazes.isLet(a, b), looked });
    if (clear) return true;
    // Let by before and still in each other, they stay let by until they are clear (see Grazes.forgetClear), no
    // deeper than GRAZE_DEEP: held here, every step was refused, the way back too, and the 8275's blade stopped at
    // its top, "both ways".
    if (!wasLet) grazes.hold(a, b);
    this.contactsHeld.set(key, at);
    return false;
  }

  private turnJointAsked(joint: number, angle: number, allowed?: () => boolean, maxStep = MAX_TURN_STEP): number {
    // The classification is made in the first step's own search for a motion (see jointMotionNearOrigin),
    // from the free motions it works out or reuses; here only if that search didn't run.
    const classify = this.drag.turning?.joint === joint && !this.drag.free && (FREE_COUNT() || this.options.freeParts === 'all' || (this.options.freeParts === 'wheels' && this.wheelTurned(joint)));
    if (classify) {
      this.classifyPending = joint;
      if (FREE_COUNT()) this.countFree(null, true);
      this.drag.begun = this.stepState();
    }
    if (this.drag.turning?.joint === joint && !this.drag.steeredFrom) {
      this.drag.steeredFrom = this.jointAngles.slice();
      if (this.steeringHome.size && !this.springTargets(SETTLE_DT).length) this.steeringHome.clear();
    }
    this.stepping++;
    return withCleanUp(() => this.turnJointClassified(joint, angle, allowed, maxStep), () => {
      this.stepping--;
    }, () => {
      if (classify && this.classifyPending === joint) {
        this.classifyPending = -1;
        this.classifyDrag((m) => this.jointRate(m, joint), this.wheelTurned(joint) ? 'wheel' : 'turn');
      }
    });
  }

  // The joint whose drag's first step is to classify the drag's joints (see classifyDrag), or -1.
  private classifyPending = -1;
  // The free-parts rule's choice of joints to hold, as the last drag left it (see letGoAfterDrag): a
  // drag of the same control keeps it, so that the choice, only ever loosened within a drag (decision
  // 319), isn't made afresh between there and back either. Made afresh at the far end, the 8110
  // Unimog's wheel held again, on its way back, four joints that had given way on the way out; the turn
  // back then found another way through the drive train, and its shaft p11 came back 73 degrees round.
  private lastFreeChoice: { joint: number; held: Set<number> } | null = null;
  // How many times the free-parts rule's holds have given way where `allowed` stopped a turn, and the
  // turn then went on (see turnJointGivingWay): a stop the turn got past, which the check doesn't note.
  stopsGivenWay = 0;
  // How many more steps of a turn under way may be refused before it ends where it is, or null for as many as
  // it takes. A motor's frame sets it (see MOTOR_TRIES in interaction.ts): each refused step costs as much as
  // several that go, and the finer search for an end is the check's. Only once the motor has moved that way: a
  // turn that starts against something may need every way there is to go on.
  triesLeft: number | null = null;
  // Whether such a turn asks for its way on nearly as any other turn does, but for the count of its refused steps: its
  // loops closed however slowly they come (see closeLoopsRounds), the whole mechanism asked in steps of the usual size
  // where the working set ends short, a refused step tried at half its size and not a quarter, and its steps growing
  // again as it goes on. Set for the one frame that asks whether a place where nothing was met is an end at all.
  // In four places a motor's turn still does less, in such a frame too, as they ask triesLeft alone: loops more than
  // PLAY open are not closed on their firm rows (closeFirmRows); loops that stand open are not closed again with the
  // model rolled least; after a smaller step the strayed joints are not held; and a hold that leaves the motion as it
  // was is not tried. Look there first where a motor still turns back with nothing met.
  inFull = false;
  // Whether a hurried turn has given up closing its loops, as they came too slowly (see closeLoopsRounds), since this
  // was cleared: wherever the same turn in full was seen to go on, it had.
  gaveUp = false;
  private hurried(): boolean {
    return this.triesLeft !== null && !this.inFull;
  }
  // The size of the step that was refused as they ran out (radians): how far on, at most, a finer search looks.
  triesEndedAt = 0;
  // The size of the last step refused, or taken again at half its size (radians): 0 if none was since it was cleared.
  refusedAt = 0;
  private outOfTries(step: number): boolean {
    if (this.triesLeft === null || --this.triesLeft >= 0) return false;
    this.triesEndedAt = Math.abs(step);
    return true;
  }
  // The two parts that the last `allowed` found meeting, or null: set by whoever tests the collisions (the
  // viewer, the function check). Without it nothing gives way (see mayStand).
  met: (() => [number, number] | null) | null = null;
  // Lets two parts by that a turn only brushes past (see brushesPast): set by whoever tests the collisions, with
  // `met`. Without it every contact stops a turn.
  grazes: Grazes | null = null;
  // The motion of the last step that `allowed` refused (see brushesPast).
  private refusedMotion: { joint: number; way: number; motion: number[] } | null = null;
  grazesPast = 0; // how many contacts turns have brushed past
  // Where a turn has looked past a contact and found it holds, by the joint, the way and the pair: not looked past again there.
  private contactsHeld = new Map<string, number>();
  // The parts that gave way where something met them, and how far aside they stand now.
  aside: Aside = NONE_ASIDE;
  noWay: NoWay | null = null; // where nothing could give way last (see noWayHere)
  rested: Rested | null = null; // the parts that gave way in this drag, and rest on what they met (see mayStand)
  stood: number[] | null = null; // the joints' angles where the model last stood, before the step under way
  private hangingKept: Map<number, number> | null = null;
  // The bodies that only hang: on one revolute joint that turns freely (not stiff, no places it clicks
  // into), and tied to nothing else (see tieGraph). Each with that joint.
  hangingParts(): Map<number, number> {
    if (this.hangingKept) return this.hangingKept;
    const { from, to, jointOf } = tieGraph(this.mech, this.frames, this.mech.treads.map((t) => t.body));
    const ties = this.mech.bodies.map(() => 0);
    for (const b of [...from, ...to]) if (b < ties.length) ties[b]++;
    const out = new Map<number, number>();
    this.mech.joints.forEach((j, k) => {
      const free = j.kind === 'revolute' && !j.stiff && !j.turnPlaces && jointOf.includes(k);
      const body = this.parentLink(j.bodyB)?.joint === k ? j.bodyB : this.parentLink(j.bodyA)?.joint === k ? j.bodyA : -1;
      if (free && body > 0 && ties[body] === 1) out.set(body, k);
    });
    return (this.hangingKept = out);
  }
  // How many times the free-parts rule has taken a drag again from where it began (see takeAgainOnce).
  retakes = 0;
  // Told each time the model is put back where it was (see restore): a step undone (halved, wild ahead,
  // past a slide's end, stopped), a drag taken again from where it began, a probe step put back. For a
  // measure that adds up motion over a turn's steps from its `allowed` (the viewer sweep's): a step
  // taken from a pose put back replaces the steps taken since the model was last there, which aren't
  // motion the model made. Changes no motion.
  onRestore: (() => void) | null = null;
  // Set where a step's search chose the free-parts rule's holds (see jointMotion).
  private heldChosenNow = false;

  private turnJointClassified(joint: number, angle: number, allowed?: () => boolean, maxStep = MAX_TURN_STEP): number {
    try {
      return this.turnJointPastLock(joint, angle, allowed, maxStep);
    } finally {
      if (FREE_COUNT()) this.countFree();
    }
  }

  // A turn (see turnJointGivingWay) that ends short with nothing refusing it, tried again with a coarser
  // cut for the free motions (LOCKED_CUTS): doubled links read a hair off true tie a part a little way
  // into its travel. A rear arm of the 8880 Super Car, dragged on the ground, stopped after 0.02 radian,
  // where its front arms go 0.72. The turn so tried counts only if it leaves every loop closed to
  // DEAD_POINT_GAP (see openedMost), which no truly locked mechanism does; the cut that lets it go stays for the rest of
  // the drag.
  private turnJointPastLock(joint: number, angle: number, allowed?: () => boolean, maxStep = MAX_TURN_STEP): number {
    let refused = false;
    const asked = allowed ? () => allowed() || ((refused = true), false) : undefined;
    let turned = this.turnJointGivingWay(joint, angle, asked, maxStep);
    const way = Math.sign(angle);
    const drag = this.drag;
    // How many ways everything can move where the turn ended.
    const ways = () => this.freeMotionsApart().reduce((sum, motions) => sum + motions.length, 0);
    for (const cut of LOCKED_CUTS) {
      // Only a drag's turn, as for play (see jointMotion).
      if (refused || drag.turning?.joint !== joint || drag.locked.has(way) || Math.abs(turned - angle) <= 1e-12 || way * (angle - turned) <= 0) return turned;
      const was = drag.cut;
      if (cut <= (was ?? RANK_TOLERANCE)) continue;
      const state = this.stepState();
      // What was found with the finer cut is found again: the motion kept from the step before too.
      const recut = (to: number | undefined) => {
        drag.cut = to;
        this.ws = null;
        this.lastSearch = null;
        this.aheadKept = null;
        this.deadPoint = null;
      };
      const free = ways();
      recut(cut);
      // Where the coarser cut finds no way to move that the finer doesn't, the turn would end the same.
      if (ways() === free) {
        recut(was);
        this.restoreStepState(state);
        continue;
      }
      const more = this.turnJointGivingWay(joint, angle - turned, asked, maxStep);
      if (way * more > 1e-9 && this.openedMost() <= DEAD_POINT_GAP) turned += more;
      else {
        // The cut first: it clears what was found, and the dead point the turn ended at is put back.
        recut(was);
        this.restoreStepState(state);
      }
    }
    if (!refused && way * (angle - turned) > 1e-12) drag.locked.add(way);
    return turned;
  }

  // A push of a point that no motion moves, asked again with a coarser cut, as a turn that ends short is
  // (see turnJointPastLock): `goes` says whether the point can go. The first of LOCKED_CUTS with which it
  // can is kept for the push, its holds and its steps, till the drag ends (see letGoAfterDrag); where none
  // helps, all is left as it was. The 8865 Test Car's front wheels each hang on two arms joined twice, by
  // the hub and by a brick between them, with one pin drawn 0.002 LDU off: read to the usual cut, the
  // arms can't move. The cut only finds the way: see openPastLock. Asked by pushDirections (src/push.ts).
  passLock(goes: () => boolean): boolean {
    if (goes()) return true;
    const drag = this.drag;
    const was = { cut: drag.cut, ws: this.ws, lastSearch: this.lastSearch, state: this.stepState() };
    const recut = (to: number | undefined) => {
      drag.cut = to;
      this.ws = null;
      this.lastSearch = null;
      this.aheadKept = null;
      this.deadPoint = null;
    };
    for (const cut of LOCKED_CUTS) {
      if (cut <= (was.cut ?? RANK_TOLERANCE)) continue;
      recut(cut);
      if (!goes()) continue;
      recut(cut); // what `goes` found on the way is dropped: it may have tried a step, in a drag of its own (see goesPastLock in src/push.ts)
      drag.pushCut = true;
      return true;
    }
    // The cut first: it clears what was found, which is put back after it.
    recut(was.cut);
    this.restoreStepState(was.state);
    this.ws = was.ws;
    this.lastSearch = was.lastSearch;
    return false;
  }

  // Whether a step of a push that goes by a coarser cut (see passLock) is not to be taken, also where it goes
  // on play or began open: it has opened its loops by more than any exact step may. What is kept still
  // no motion moves, however coarse the cut (see freeMotionsOf).
  openPastLock(): boolean {
    return this.drag.pushCut && this.openedMost() > DEAD_POINT_GAP;
  }

  // The drag begun again, its holds to be chosen afresh: what it held and found before is dropped, but for
  // what turns with its part (see turnTogether) and the cut its push goes by (see passLock).
  private dragAgain() {
    const was = this.drag;
    this.drag = new Drag(was.together);
    [this.drag.loosePins, this.drag.pinsLetGo] = [was.loosePins, was.pinsLetGo];
    if (was.pushCut) [this.drag.cut, this.drag.pushCut] = [was.cut, true];
  }

  // The free-parts rule's holds give way where they block (decision 319): a free part stays where it is
  // until the motion comes to need it, and then moves, as friction lets it. So where a turn ends short
  // with the rule's holds on, and not because `allowed` said no (a collision, an end of travel), the
  // held joints that the motion without the rule's holds turns are let go for the rest of the drag, and
  // the rest of the turn is taken again; and so on while any is let go. The choice made at the drag's
  // first step is only ever loosened, never made afresh, so it can't jump back. (The 9397 Logging
  // Truck, rolled by a rear wheel: its engine's pistons stand at their dead centres as built, still to
  // first order, so the choice held them; after 0.25 rad the wheels drove them, and held, they stopped
  // the truck at a dead point.)
  private turnJointGivingWay(joint: number, angle: number, allowed?: () => boolean, maxStep = MAX_TURN_STEP): number {
    let refused = false;
    this.creeps = 'no';
    let hangingMet = false;
    const from = this.jointAngles[joint];
    this.beginLater(joint);
    const refuse = () => {
      refused = true;
      hangingMet ||= meetsHanging(this);
      return false;
    };
    const asked = allowed ? () => mayStand(this, allowed, joint, from, false) || refuse() : undefined;
    this.sayRefused = (hanging) => {
      refused = true;
      hangingMet ||= hanging;
    };
    let turned = this.turnJointGuarded(joint, angle, asked, maxStep);
    this.sayRefused = null;
    // The steering bodies a roll holds (see steeringHeldInRoll) give way where they block, and not
    // because `allowed` said no: let go for the rest of the drag, and the rest of the turn taken
    // again. The 8448 Super Car steered 196 degrees has a motion with its steering held, but its loops
    // don't close on it (0.066 LDU apart), and the roll went nowhere.
    // The gear selectors a roll holds (see holdSelectors) first, and by themselves.
    for (const given of [this.drag.selectorsHeld, this.drag.steeringHeld]) {
      if (refused || this.drag.needsScrub || !given.size || Math.abs(turned - angle) <= 1e-12 || Math.sign(angle) * (angle - turned) <= 0) continue;
      for (const b of given) {
        this.drag.held.delete(b);
        this.drag.heldToFrame.delete(b);
      }
      given.clear();
      this.lastSearch = null;
      this.aheadKept = null;
      this.deadPoint = null;
      turned += this.turnJointGuarded(joint, angle - turned, asked, maxStep);
    }
    // (Not in a motor's frame whose tries are spent: the next one looks on, see triesLeft.)
    while (this.drag.heldJoints.size && Math.abs(turned - angle) > 1e-12 && Math.sign(angle) * (angle - turned) > 0 && !(this.triesLeft !== null && this.triesLeft < 0)) {
      // Stopped by `allowed` (a collision, the floor): a part the rule holds may be what meets, turned
      // with what it hangs on where, free, it would stay (the 956 Auto Chassis's gear lever shaft, held
      // on the driven shaft it hangs on, met the engine's parts at 0.07 rad). Held only by friction, it
      // gives way to what it meets: the held joints the motion without the rule's holds turns are let go
      // and the turn tried again; if that gains nothing, they are held again.
      const stopped = refused;
      const loosened = this.drag.loosened;
      refused = false;
      const state = this.stepState();
      // The trials here ask what moves with nothing held, so they hold no friction pins for a motion on
      // play either (see gripsOnPlay); what the drag has done of that is put back after each.
      const grips = this.drag.gripsOnPlay;
      const held = [...this.drag.heldJoints];
      const holdAgain = () => {
        if (!stopped) return;
        this.drag.heldJoints = new Set(held);
        this.drag.loosened = loosened;
        this.aheadKept = null;
      };
      this.drag.heldJoints = new Set();
      this.drag.gripsOnPlay = true;
      this.lastSearch = null;
      const m = this.jointMotion(joint);
      this.restoreStepState(state);
      this.drag.gripsOnPlay = grips;
      this.lastSearch = null;
      if (!m) {
        if (setting('KINEBRICK_FREE_DEBUG')) console.error(`free parts: no give-way at ${turned.toFixed(4)}${stopped ? ' (stopped)' : ''}: no motion`);
        holdAgain();
        break;
      }
      const c = this.anyJointRate(m, joint);
      let blocking = held.filter((j) => Math.abs(this.anyJointRate(m, j)) > 1e-6 * Math.abs(c));
      if (!blocking.length) {
        // None turns to first order: a part at a dead centre (a piston at the top of its stroke), which
        // the step needs to move only to second order, as the loops close. A step without the rule's
        // holds, from here, says which: those held joints that it moved (the turn between a joint's two
        // bodies, or the slide).
        const rel = () => this.mech.joints.map((j) => this.poses[j.bodyA].clone().invert().multiply(this.poses[j.bodyB]));
        let was = rel();
        const q = new Quaternion();
        const moved = (j: number) => {
          const d = was[j].clone().invert().multiply(now[j]);
          return this.mech.joints[j].kind === 'slide' ? new Vector3().setFromMatrixPosition(d).length() : 2 * Math.acos(Math.min(1, Math.abs(q.setFromRotationMatrix(d).w)));
        };
        const turnedWith = () => held.filter((j) => moved(j) > 1e-6 * Math.abs(went));
        let tookAgain = 0; // how far the drag was taken again from where it began
        let stopsFree = false; // whether it stopped there so too
        const step = Math.sign(angle - turned) * Math.min(Math.abs(angle - turned), maxStep);
        this.drag.heldJoints = new Set();
        this.drag.gripsOnPlay = true;
        this.deadPoint = null;
        let went = this.turnJointGuarded(joint, step, asked, maxStep);
        let now = rel();
        this.restoreStepState(state);
        this.drag.gripsOnPlay = grips;
        this.lastSearch = null;
        // Stopped, and no step without the holds either: the holds may have brought a part where it meets
        // on the way here (the 8840 Safari's p104, at 0.033 rad where free it meets at 0.07). The drag so
        // far without the holds, from where it began, says which held joints the motion turns.
        // No further than FREER_REACH, and once each way: a motor at 200 turns a minute brings the 856 Bulldozer's
        // loader arms to their end 51.7 rad on, and taking all of that again, up to three times, froze the page for 4 seconds.
        const whole = this.drag.begun ? this.jointAngles[joint] - this.drag.begun.state.jointAngles[joint] : 0;
        const far = Math.sign(whole) * Math.min(Math.abs(whole), FREER_REACH);
        // Nor again for the same two parts a hair further on: the halves that close on a contact asked it at each, four times
        // in one frame (the 42032's function 1, 42062's 10).
        const meets = stopped ? (this.met?.()?.join('-') ?? '') : '';
        const none = this.drag.noneFreer.get(Math.sign(far)) ?? 0;
        const asBefore = Math.abs(far) <= none + (none > 0 && meets && meets === this.drag.noneFreerMet.get(Math.sign(far)) ? MAX_TURN_STEP : 1e-12);
        const inVain = (from: number, by: number) => {
          this.drag.noneFreer.set(from, Math.max(this.drag.noneFreer.get(from) ?? 0, by));
          this.drag.noneFreerMet.set(from, meets);
        };
        if (Math.abs(went) < 1e-12 && stopped && this.drag.begun && Math.abs(far) > 1e-12 && !asBefore) {
          tookAgain = far;
          this.restoreStepState(this.drag.begun);
          this.drag.gripsOnPlay = true;
          this.drag.heldJoints = new Set();
          this.lastSearch = null;
          this.deadPoint = null;
          was = rel();
          went = this.wayAgain(joint, far, undefined, maxStep);
          now = rel();
          // Stopped there with nothing held at all: no part held is what stops it, and the way is not taken again with
          // some of them let go. (The 8245's front wheel, whose tyre meets the frame: each way again takes 0.3 seconds.)
          stopsFree = Math.abs(went - far) < 1e-9 && turnedWith().length > 0 && Math.abs(this.turnJointGuarded(joint, step, asked, maxStep)) < 1e-12;
          this.restoreStepState(state);
          this.drag.gripsOnPlay = grips;
          this.lastSearch = null;
          refused = false;
        }
        if (Math.abs(went) < 1e-12 || stopsFree) {
          if (stopsFree) inVain(Math.sign(tookAgain), Math.abs(tookAgain));
          if (setting('KINEBRICK_FREE_DEBUG')) console.error(`free parts: no give-way at ${turned.toFixed(4)}${stopped ? ' (stopped)' : ''}: ${stopsFree ? 'stopped with nothing held too' : 'no step without the holds'}`);
          holdAgain();
          break;
        }
        blocking = turnedWith();
        if (!blocking.length) {
          if (tookAgain) inVain(Math.sign(tookAgain), Math.abs(tookAgain));
          if (setting('KINEBRICK_FREE_DEBUG')) console.error(`free parts: no give-way at ${turned.toFixed(4)}${stopped ? ' (stopped)' : ''}: the step without the holds moves no held joint (went ${went.toFixed(4)})`);
          holdAgain();
          break;
        }
      }
      this.drag.heldJoints = new Set(held.filter((j) => !blocking.includes(j)));
      this.drag.loosened = true;
      this.deadPoint = null;
      this.aheadKept = null;
      if (setting('KINEBRICK_FREE_DEBUG')) console.error(`free parts: ${blocking.length} held joints give way at ${turned.toFixed(4)} of ${angle}${stopped ? ' (stopped)' : ''}: ${blocking.join(' ')}`);
      let more = this.turnJointGuarded(joint, angle - turned, asked, maxStep);
      // Let go where the turn stopped, a part may already stand where it meets (the 9393 Tow Truck's
      // fast free gears, held still with their shafts, stood in each other's way 0.033 rad out): the
      // drag so far is taken again from where it began with them let go, and the rest tried from there.
      // If that still gains nothing, the holds stay let go: the drag so far went that way.
      let retaken = false;
      if (Math.abs(more) < 1e-12 && stopped && this.drag.begun && this.takeAgainOnce(joint, asked, maxStep)) {
        retaken = true;
        refused = false;
        more = this.turnJointGuarded(joint, angle - turned, asked, maxStep);
      }
      turned += more;
      if (Math.abs(more) < 1e-12) {
        if (setting('KINEBRICK_FREE_DEBUG')) console.error(`free parts: no give-way at ${turned.toFixed(4)}${stopped ? ' (stopped)' : ''}: nothing gained${retaken ? ' (taken again)' : ''}`);
        if (!retaken) holdAgain();
        else {
          // The way of the drag so far was taken again in vain: it is not taken yet again, without any of the holds, to
          // ask which others it turned. The 8245's front wheel, rolled by Play until its tyre meets the frame at 2.84
          // radians, took its last 1.32 radians so twice within one frame, 0.7 to 1.3 seconds.
          const whole = this.jointAngles[joint] - this.drag.begun!.state.jointAngles[joint];
          this.drag.noneFreer.set(Math.sign(whole), Math.max(this.drag.noneFreer.get(Math.sign(whole)) ?? 0, Math.min(Math.abs(whole), FREER_REACH)));
          this.drag.noneFreerMet.set(Math.sign(whole), this.met?.()?.join('-') ?? '');
        }
        break;
      }
      if (stopped) this.stopsGivenWay++;
    }
    // Refused its very first step though nothing more gives way: tried in smaller ones, last of all (see `creeps`).
    if (turned === 0 && !refused && (this.creeps as string) === 'asked') {
      this.creeps = 'may';
      this.deadPoint = null;
      this.aheadKept = null;
      try {
        turned = this.turnJointGuarded(joint, angle, asked, maxStep);
      } finally {
        this.creeps = 'no';
      }
    }
    // Taken again so, with nothing refusing the turn, the rest of it is tried from there. A turn that ended
    // short on play, its loops standing open, may have found no step without the holds where the drag taken
    // again finds one: the 10194 Emerald Night coupled again, whose end truck's pivot, held all along a
    // curve, must turn where the truck's wheels come off it. The rest may let holds go too, and then the
    // drag is taken again once more, so that no turn ends with parts let go and the way there not taken
    // with them free. (`refused` may stand from a step tried and put back, or from one that a shorter step
    // got past: the rest is not tried then either.) No Technic set's functions or tests come here with a
    // rest to turn (counted on 25 December 2026: 47 retakes in 13 sets' functions, each whole), so the
    // 10194's own test, among the trains, is the one that holds this.
    for (let tries = 0; this.takeAgainLoosened(joint, asked, maxStep) && !refused && Math.sign(angle) * (angle - turned) > 1e-12 && tries < 4; tries++) {
      turned += this.turnJointGuarded(joint, angle - turned, asked, maxStep);
    }
    // Still stopped by what it meets: what only hangs gives way there (see mayStand).
    // Asked by the length of its steps: where a whole one finds no way, a shorter one may (the 8012's function 3).
    const inSteps = (angle - turned) / Math.ceil(Math.abs(angle - turned) / maxStep);
    if (allowed && hangingMet && Math.sign(angle) * (angle - turned) > 1e-12 && !noWayHere(this, joint, [inSteps])) {
      // Closed on by halves too, or how far it goes hung on whether a whole step finds a way (the 42079's
      // function 2: 0.10 radian, and 0.13 in steps half as long).
      const closes = this.closesFirst;
      this.closesFirst = !this.looksPast && this.triesLeft === null;
      this.searchesWay = this.closesFirst;
      let more = 0;
      try {
        more = this.turnJointGuarded(joint, angle - turned, () => mayStand(this, allowed, joint, from), maxStep);
      } finally {
        [this.closesFirst, this.searchesWay] = [closes, false];
      }
      if (Math.abs(more) < 1e-12) noteNoWay(this, joint, [inSteps]);
      turned += more;
    }
    return turned;
  }

  // Whether a turn's first step, refused from closed loops, may be tried smaller (see turnJointNearOrigin). Only
  // once the held parts that block it were let go (turnJointGivingWay): tried smaller before that, the step went
  // with them held, and the way back, without, was another (the 42049 Mining Loader, rolled: 0.67 LDU out).
  // 'asked': a first step was refused so in this turn, and not tried smaller.
  private creeps: 'no' | 'asked' | 'may' = 'no';

  // Where the free-parts rule's holds were let go during a drag (a give-way, or the loops closed without
  // them), the drag so far is taken again from where it began, with the holds as they now are: the parts
  // let go move as if they had never been held, and the drag back, which keeps the choice as this one
  // leaves it (see lastFreeChoice), takes them the same way back. Taken from where they were let go, the
  // way there and the way back differed: the 42049 Mining Loader's rear wheel came back with a part a
  // step (0.1 rad) round, held still for the drag's first three steps and turned with the wheel after.
  // If the drag can't be taken again as far (a collision on the way), it stays as it was. True if it was
  // taken again at least once, and so stands where that took it (a later try that fails is put back).
  private takeAgainLoosened(joint: number, allowed: (() => boolean) | undefined, maxStep: number): boolean {
    let taken = false;
    for (let tries = 0; this.drag.loosened && this.drag.begun && tries < 4; tries++) {
      if (!this.takeAgainOnce(joint, allowed, maxStep)) break;
      taken = true;
    }
    return taken;
  }

  // A long drag is taken again from a place on its way, not from where it began: a part held until now stood still up
  // to where the motion came to need it, held or not, so there is no more to take again than the last stretch. The
  // 10233 Horizon Express, kept running by the viewer's motor, let the pivots of its cars go one after another as they came to the curves, and
  // each time all of its run since Play was taken again within one frame, up to 80 radians and 2.1 s. From here it
  // takes 0.1 s, and the train stands where it did, to 0.001 LDU over 20 seconds.
  // What was taken again in vain (drag.noneFreer) stays noted: forgotten with each new place, the 8275's blade, turned
  // 158.53 radians to its end, was taken again in vain at nearly every step: ten minutes instead of one.
  private beginLater(joint: number) {
    const { drag } = this;
    if (!drag.begun || drag.loosened) return;
    if (Math.abs(this.jointAngles[joint] - (drag.later ?? drag.begun).state.jointAngles[joint]) < TAKEN_AGAIN_REACH) return;
    if (drag.later) drag.begun = drag.later;
    drag.later = this.stepState();
  }

  // The drag so far taken again from where it began, with the holds as they now are; true if it got as
  // far, else the state is left as it was.
  private takeAgainOnce(joint: number, allowed: (() => boolean) | undefined, maxStep: number): boolean {
    const begun = this.drag.begun;
    if (!begun) return false;
    this.drag.loosened = false;
    const now = this.stepState();
    const held = new Set(this.drag.heldJoints);
    const far = this.jointAngles[joint] - begun.state.jointAngles[joint];
    this.restoreStepState(begun);
    this.retakes++;
    this.drag.heldJoints = held;
    this.lastSearch = null;
    this.aheadKept = null;
    this.deadPoint = null;
    if (setting('KINEBRICK_FREE_DEBUG')) console.error(`free parts: the drag taken again to ${far.toFixed(4)} with ${held.size} held`);
    const got = Math.abs(far) < 1e-12 ? 0 : this.wayAgain(joint, far, allowed, maxStep);
    if (Math.abs(got - far) > 1e-9) {
      this.restoreStepState(now);
      this.drag.heldJoints = held;
      this.drag.loosened = false;
      this.lastSearch = null;
      this.aheadKept = null;
      if (setting('KINEBRICK_FREE_DEBUG')) console.error(`free parts: taken again only to ${got.toFixed(4)}; left as it was`);
      return false;
    }
    return true;
  }


  // The way of the drag so far, turned again, in usual steps at least: a motor's frame at an end turns in the least
  // steps there are, and all the way there taken in those was 1,200 steps and 54 s of one frame (the 42112 Concrete
  // Mixer Truck's drum, turned by its engine). With tries of its own, where the turn has only so many (see triesLeft):
  // what is refused on the way says nothing of the end the motor looks for, which else began its look again each frame.
  private wayAgain(joint: number, far: number, allowed: (() => boolean) | undefined, maxStep: number): number {
    const { triesLeft, triesEndedAt, refusedAt } = this;
    if (triesLeft !== null) this.triesLeft = 1;
    try {
      return this.turnJointGuarded(joint, far, allowed, Math.max(maxStep, MAX_TURN_STEP));
    } finally {
      Object.assign(this, { triesLeft, triesEndedAt, refusedAt });
    }
  }

  private turnJointGuarded(joint: number, angle: number, allowed?: () => boolean, maxStep = MAX_TURN_STEP): number {
    const before = this.stepState();
    try {
      return this.turnJointWhole(joint, angle, allowed, maxStep);
    } catch (err) {
      if (!(err instanceof NotFinite)) throw err;
      this.restoreStepState(before);
      this.aheadKept = null;
      this.refuseNotFinite(err);
      return 0;
    }
  }

  private turnJointWhole(joint: number, angle: number, allowed?: () => boolean, maxStep = MAX_TURN_STEP): number {
    if (!this.options.workingSet) return this.turnJointPlain(joint, angle, allowed, maxStep);
    if (setting('KINEBRICK_WORKING_SET_SHADOW') !== '1') return this.turnJointSet(joint, angle, allowed, maxStep);
    // The shadow: the same turn in full from the full drag's own state (or from here, at a drag's
    // start), then the turn on the set from here, kept; and how far apart they now are. The collision
    // test is asked in both: a stop it makes in one is a stop the other may not make.
    const mine = this.stepState();
    const fresh = !this.wsShadow || this.wsShadow.drag !== this.drag;
    if (!fresh) this.restoreStepState(this.wsShadow!.state);
    const full = this.turnJointPlain(joint, angle, allowed, maxStep);
    const shadow = { drag: this.drag, state: this.stepState(), turned: (fresh ? 0 : this.wsShadow!.turned) + full, id: fresh ? ++Kinematics.wsDrags : this.wsShadow!.id };
    this.restoreStepState(mine);
    const turned = this.turnJointSet(joint, angle, allowed, maxStep);
    this.wsShadow = shadow;
    const [ldu, rad, body, radBody] = this.apartFrom(shadow.state.state);
    this.wsStats.shadow.push({ drag: shadow.id, at: shadow.turned, ldu, rad, small: turned, full, body, radBody });
    return turned;
  }

  // How far each body is from where another state has it: the most any joint's point on it is apart
  // (LDU), and the most it is turned against it (rad).
  private apartFrom(other: KinematicsState): [number, number, number, number] {
    const here = this.poses.map((m) => m.clone());
    const now = this.snapshot();
    this.restore(other);
    const there = this.poses.map((m) => m.clone());
    this.restore(now);
    let ldu = 0;
    let rad = 0;
    let body = -1;
    let radBody = -1;
    const points: Vector3[][] = this.mech.bodies.map(() => []);
    for (const j of this.mech.joints) for (const b of [j.bodyA, j.bodyB]) points[b].push(j.from, j.to);
    here.forEach((m, b) => {
      for (const p of points[b]) { const d = p.clone().applyMatrix4(m).distanceTo(p.clone().applyMatrix4(there[b])); if (d > ldu) [ldu, body] = [d, b]; }
      const q = new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(there[b]).invert().multiply(new Matrix4().extractRotation(m)));
      const r = 2 * Math.acos(Math.min(1, Math.abs(q.w)));
      if (r > rad) [rad, radBody] = [r, b];
    });
    return [ldu, rad, body, radBody];
  }

  private turnJointSet(joint: number, angle: number, allowed?: () => boolean, maxStep = MAX_TURN_STEP): number {
    // A drag whose turn on the set moved on play: in full from then on, with no set made (the 42100's
    // function 7 had 79 of its 81 turns on the set thrown away so, and the set made again for each).
    if (this.wsNoSet === this.drag) {
      this.ws = null;
      return this.turnJointPlain(joint, angle, allowed, maxStep);
    }
    // A lone set that the model no longer allows: the drag goes on as before.
    const was = this.ws;
    const lone = was?.lone && was.drag === this.drag && was.joint === joint ? was.lone : undefined;
    if (lone && this.wsExcluded(was!)) this.leaveLone(was!);
    if (was?.gap !== undefined) this.ws = null; // a push's (see setFromPush)
    // A drag with no set yet: the set kept from an earlier drag of the same control, where all it
    // depends on is the same (see keptSets).
    if (!(this.ws && this.ws.drag === this.drag && this.ws.joint === joint)) this.takeKeptSet(joint);
    const ws = this.ws;
    const ours = ws !== null && ws.drag === this.drag && ws.joint === joint;
    // A call of more than one step, with no set yet confirmed for it, in pieces of one step (see
    // turnInPieces): the set is confirmed by the drag's first two steps, not its first two calls.
    if (!this.piece && Math.ceil(Math.abs(angle) / maxStep) > 1 && !(ours && ws!.confirmed)) return this.turnInPieces(joint, angle, allowed, maxStep);
    const usable = ours && ws!.confirmed && !this.wsExcluded(ws!) && !(this.skipsSet && !ws!.lone);
    if (ours && ws!.confirmed && !usable) this.wsStats.excluded++;
    const audit = usable && this.options.workingSetAudit > 0 && ws!.turned + Math.abs(angle) > this.options.workingSetAudit;
    if (usable && audit) this.wsStats.fallback.audit++;
    let compared: { turned: number; state: KinematicsState; opening: number } | null = null;
    let leeway: KinematicsState | null = null; // where a step on the set went by more scrub than usual
    const tries = this.triesLeft; // worked again in full, a turn has the tries it began with (see triesLeft)
    if (usable && !audit) {
      const saved = this.stepState();
      // The motion the last turn kept for its next step (see turnJointPlain) is taken as the plain
      // path takes it, whether that turn was on the set or in full, and its own checks decide (decision
      // 278 of 2026-11-21). Worked out afresh instead, it could differ from the kept one at the same
      // state, and where a drag's motion turns on a near choice (the 42020 Twin-rotor Helicopter's
      // wheels, rolling and scrubbing, up to 3.4 apart in the motion vector), the drag went
      // elsewhere and came back out of place: 0.97 LDU against 0.26 in full.
      this.wsActive = true;
      this.basisSmall = null;
    this.basisCloseSmall = null;
      this.basisSearch = null;
      this.wsOpening = 0;
      this.wsScrub = 0;
      let turned = 0;
      try {
        turned = this.turnJointPlain(joint, angle, allowed, maxStep);
      } finally {
        this.wsActive = false;
        this.basisSmall = null;
    this.basisCloseSmall = null;
        this.basisSearch = null;
      }
      const why = Math.abs(turned - angle) > 1e-12 ? 'short' : ws!.plays !== undefined ? (!this.sameHolds(saved.drag) ? 'holds' : !this.onPlaySet(ws!) ? 'opened' : this.wsLeeway(ws!) ? 'scrub' : null) : this.onPlay > saved.onPlay ? 'played' : !this.sameHolds(saved.drag) ? 'holds' : this.ringTurned(ws!, saved.state, turned) ? 'ring' : this.wsLeeway(ws!) ? 'scrub' : null;
      if (why === 'scrub') leeway = this.snapshot();
      if (!why && !this.options.workingSetCompare) {
        ws!.turned += Math.abs(angle);
        this.wsStats.small++;
        return turned;
      }
      if (why) this.wsStats.fallback[why]++;
      else compared = { turned, state: this.snapshot(), opening: this.wsOpening };
      if (why === 'played') this.wsNoSet = this.drag;
      // A motor's turn that ended short on the set, with only so many tries (see triesLeft). Where they are spent,
      // the next frame looks on from there, on the set, whose steps cost a fraction of the whole mechanism's.
      // Only where the set goes no further in the least steps is the whole mechanism asked, from there, whether
      // it does. If so, the next frame goes on.
      if (why === 'short' && this.hurried() && !ws!.lone && ws!.plays === undefined) {
        if (this.triesLeft! < 0) return turned;
        if (Math.abs(turned) <= 1e-12) this.restoreStepState(saved);
        this.ws = null;
        this.triesLeft = 0;
        const size = Math.max(LEAST_TURN_STEP, Math.min(maxStep, this.refusedAt || maxStep));
        const rest = angle - turned;
        const some = Math.sign(rest) * Math.min(Math.abs(rest), 4 * size);
        const went = this.turnJointPlain(joint, some, allowed, size);
        if (Math.abs(went - some) <= 1e-12 && Math.abs(some) < Math.abs(rest) - 1e-12) [this.triesLeft, this.triesEndedAt] = [-1, 8 * size];
        return turned + went;
      }
      if (why && ws!.plays !== undefined) this.playSetLeft();
      this.restoreStepState(saved);
      if (why && ws!.lone) {
        this.leaveLone(ws!);
        if (why === 'played') this.wsNoSet = this.drag;
      }
    }
    this.triesLeft = tries;
    const before = this.snapshot();
    const onPlayBefore = this.onPlay;
    const turned = this.turnJointPlain(joint, angle, allowed, maxStep);
    if (lone && this.wsNoSet !== this.drag && !compared && this.backToLone(lone, joint)) return turned;
    if (leeway && this.sameStep(leeway, turned)) {
      ws!.scrubs = true;
      ws!.turned += Math.abs(angle);
      return turned;
    }
    const playedOn = this.options.playSets && !compared && this.stepped !== null && this.stepped.opens <= PLAY_SET_MOST && this.onPlay > onPlayBefore && Math.abs(turned - angle) <= 1e-12 && (this.playSetsLeft?.drag !== this.drag || this.playSetsLeft.times < PLAY_SETS_LEFT);
    if (playedOn) {
      this.wsNoSet = null;
      this.ws = this.makePlaySet(joint, before, turned, ours && ws!.plays !== undefined && !ws!.confirmed ? ws! : null);
      return turned;
    }
    if (this.wsNoSet === this.drag) {
      this.ws = null;
      return turned;
    }
    if (compared) {
      // Compare mode: the turn on the set against the turn in full, from the same state; the full
      // one is kept, and the set too, as the set would have gone on.
      this.wsCompared(ws!, before, compared, { joint, angle, small: compared.turned, full: turned });
      ws!.turned += Math.abs(angle);
      this.wsStats.small++;
      return turned;
    }
    this.ws = this.makeWorkingSet(joint, before, turned, ours && !ws!.confirmed && ws!.plays === undefined ? ws!.w : null);
    this.keepSet();
    return turned;
  }

  // A set for steps on play (Options.playSets): made from the last step's motion, as a push's is (see
  // setFromPush), since closing the loops on play spreads a hair over the whole model; and the joints the step
  // turned by more than a hair of its own turn (PLAY_SET_TURNS), which closing turned.
  private makePlaySet(joint: number, before: KinematicsState, turned: number, first: NonNullable<Kinematics['ws']> | null): Kinematics['ws'] {
    if (!this.stepped) return null;
    const w = this.columnsMovedBy(this.stepped.motion);
    this.jointColumn.forEach((c, j) => {
      if (c >= 0 && Math.abs(this.jointAngles[j] - before.jointAngles[j]) > PLAY_SET_TURNS * Math.abs(turned)) w.add(c);
    });
    const ws = this.makeWorkingSet(joint, before, turned, first ? first.w : null, w);
    if (ws) ws.plays = Math.max(first?.plays ?? 0, this.stepped.opens);
    return ws;
  }

  // Whether the step just taken on a set for play went as the set was made for: it moved none but its
  // columns, and opens the loops no faster.
  private onPlaySet(ws: NonNullable<Kinematics['ws']>): boolean {
    const s = this.stepped;
    return s !== null && s.opens <= ws.plays! * PLAY_SET_OPENS + 1e-6 && [...this.columnsMovedBy(s.motion)].every((c) => ws.w.has(c));
  }

  private playSetLeft() {
    if (this.playSetsLeft?.drag !== this.drag) this.playSetsLeft = { drag: this.drag, times: 0 };
    this.playSetsLeft.times++;
  }

  // What a working set depends on besides the mechanism (see keptSets): the joint, the frozen bodies,
  // the body kept still, the tyres on the ground, the slides the air holds, the drag's holds and
  // what it turns together, the scrub allowed and the options (the model lifted among them).
  private keptSetKey(joint: number): string {
    const d = this.drag;
    const list = (s: Iterable<number>) => [...s].sort((a, b) => a - b).join(',');
    return [joint, list(this.frozen), this.fixedBody, this.contactTreads.join(','), list(this.airHeld.keys()), list(d.held), list(d.heldToFrame), list(d.outOfReach), list(d.heldJoints), list(d.wormJoints), d.together.join(','), d.turning ? `${d.turning.grabbed},${d.turning.joint}` : '', d.springs, d.grip, d.cut, this.scrub, JSON.stringify(this.options)].join('|');
  }

  // A confirmed set just made: kept for the next drag of its joint.
  private keepSet() {
    const ws = this.ws;
    if (!this.options.keptSets || !ws || !ws.confirmed || ws.drag !== this.drag) return;
    this.keptSets.set(ws.joint, { key: this.keptSetKey(ws.joint), columns: new Set(ws.columns), ring: new Set(ws.ring), w: new Set(ws.w), search: ws.search ? new Set(ws.search) : null, gap: ws.gap, narrow: ws.narrow });
  }

  // The kept set for `joint`, made the drag's own where its key is the same.
  private takeKeptSet(joint: number, push = false) {
    const kept = this.options.keptSets ? this.keptSets.get(joint) : undefined;
    if (!kept || kept.key !== this.keptSetKey(joint) || (kept.gap !== undefined && !push)) return;
    this.ws = { drag: this.drag, joint, columns: new Set(kept.columns), ring: new Set(kept.ring), turned: 0, confirmed: true, w: new Set(kept.w), search: kept.search ? new Set(kept.search) : null, kept: true, ...(kept.gap === undefined ? {} : { gap: kept.gap, narrow: kept.narrow }) };
    this.wsStats.kept++;
  }

  // Compare mode (see Options.workingSetCompare): a step on the set (`set`, the state it left and how
  // far it opened the loops) against the same step in full, from `before`, which is where the model
  // now is: the most any root's pose and any joint's angle differ, and the most the full step moved
  // a column outside the set (decision 393): a joint (radians) and a root (LDU, at its origin).
  private wsCompared(ws: NonNullable<Kinematics['ws']>, before: KinematicsState, set: { state: KinematicsState; opening: number }, entry: Record<string, unknown>) {
    const now = this.snapshot();
    let pose = 0;
    let where = '';
    for (const [root, m] of now.roots) m.elements.forEach((x, i) => { const d = Math.abs(x - set.state.roots.get(root)!.elements[i]); if (d > pose) [pose, where] = [d, `root ${root} element ${i}: full moved it ${(x - before.roots.get(root)!.elements[i]).toExponential(2)}, the set ${(set.state.roots.get(root)!.elements[i] - before.roots.get(root)!.elements[i]).toExponential(2)}, in the set ${ws.columns.has(this.rootColumn.get(root)!)}`]; });
    let angle2 = 0;
    let which = -1;
    now.jointAngles.forEach((a, j) => { const d = Math.abs(a - set.state.jointAngles[j]); if (d > angle2) [angle2, which] = [d, j]; });
    let outsideRad = 0;
    let outsideLdu = 0;
    this.mech.joints.forEach((_, j) => {
      const c = this.jointColumn[j];
      if (c >= 0 && !ws.columns.has(c)) outsideRad = Math.max(outsideRad, Math.abs(now.jointAngles[j] - before.jointAngles[j]));
    });
    for (const [root, m] of now.roots) {
      if (ws.columns.has(this.rootColumn.get(root)!)) continue;
      const was = before.roots.get(root)!;
      outsideLdu = Math.max(outsideLdu, Math.hypot(m.elements[12] - was.elements[12], m.elements[13] - was.elements[13], m.elements[14] - was.elements[14]));
    }
    this.wsStats.compared.push({ ...entry, pose, angle2, small_ok: true, where, which, outsideRad, outsideLdu, opening: set.opening, lone: ws.lone ? (this.loneFound?.joints.has(ws.joint) ? 'lone' : 'hanging') : undefined , kept: ws.kept === true } as never);
  }

  // A call of more than one step, worked as one call of each step, so that the drag's working set,
  // confirmed by its first two turns (see ws), is confirmed by its first two steps and used for the
  // rest (decision 378, a: the check turns each control back in one call, the 9397's knob 20 rad in
  // one call of 84 seconds on the whole model, where its set has 14 columns). Each piece is the
  // plain path's own step (the call's angle over its count of steps), and what the plain path keeps
  // from step to step within a call (how big a step may be, the slides held for the turn) is
  // carried from piece to piece. Stopped short, it stops there. The pieces are all worked with the
  // model moved near the origin once, as one call is (see nearOrigin): moved there and back for each
  // piece, its poses were rounded each time, and the 8110 Unimog U400's functions 9 and 10 came
  // back 45.66 LDU off where they were 0.56. The motion the last call kept for this one (see
  // turnJointPlain) is taken up where the model is, as turnJointPlain takes it up, and put in
  // the coordinates near the origin for the first piece: compared with the state there instead,
  // it was never taken up, and the call's first step was worked out afresh. And each piece is
  // worked where this call put the model (see turnJointPlain), not moved near the origin again
  // as the frame rolls away from it: a call that starts with the frame at the origin isn't moved
  // at all, and its steps are worked where the model is; its pieces, moved again once the car had
  // rolled 0.0074 LDU, worked the same motion in another frame, and the 8110's function 1 came
  // back 47.56 LDU off where one call brought it back 41.12.
  // The motion kept for the next call is put in model coordinates at the end, as turnJointPlain
  // puts it.
  private turnInPieces(joint: number, angle: number, allowed: (() => boolean) | undefined, maxStep: number): number {
    const steps = Math.ceil(Math.abs(angle) / maxStep);
    const each = angle / steps;
    this.piece = { most: Math.abs(each), turnHeld: new Set() };
    let toModel: (motion: number[]) => number[] = (m) => m;
    let turned = 0;
    const entry = this.aheadKept && Kinematics.sameState(this.aheadKept.state, this.snapshot()) ? this.aheadKept : null;
    try {
      turned = this.nearOrigin((to, from) => {
        toModel = to;
        if (entry && this.aheadKept === entry) this.aheadKept = { ...entry, motion: from(entry.motion), state: this.snapshot() };
        let sum = 0;
        for (let k = 0; k < steps; k++) {
          const ask = k === steps - 1 ? angle - sum : each;
          const went = this.turnJointSet(joint, ask, allowed, maxStep);
          sum += went;
          if (Math.abs(went - ask) > 1e-12) break;
        }
        return sum;
      });
    } finally {
      this.piece = null;
      if (this.aheadKept) this.aheadKept = { ...this.aheadKept, motion: toModel(this.aheadKept.motion), state: this.snapshot() };
    }
    return turned;
  }

  // A step whose sums met a value that is not finite (NaN or ±∞, see NotFinite) is refused as a step
  // that can't be taken is: undone, the drag going no further (decision 280 of 2026-11-21). No sum
  // makes sense of such a value, and on a NaN the null space never ended. Told in one line, once a drag.
  private notFiniteDrag: Drag | null = null;
  refuseNotFinite(err: NotFinite) {
    if (this.notFiniteDrag === this.drag) return;
    this.notFiniteDrag = this.drag;
    console.warn(`kinebrick: a step was refused: ${err.message}`);
  }

  // The state a turn changes, to undo a turn on the working set.
  private stepState() {
    const d = this.drag;
    return {
      state: this.snapshot(),
      deadPoint: this.deadPoint,
      lastStep: this.lastStep,
      onPlay: this.onPlay,
      aheadKept: this.aheadKept,
      played: this.played,
      gripped: this.gripped,
      stepByTiers: this.stepByTiers,
      endReached: this.endReached,
      endRefused: this.endRefused,
      moving: this.moving,
      scrub: [this.scrubNeeded, this.leastScrub, this.slipRows] as const,
      drag: { held: new Set(d.held), heldToFrame: new Set(d.heldToFrame), wormJoints: new Set(d.wormJoints), grip: d.grip, suspension: d.suspension, steering: d.steering, outOfReach: d.outOfReach, springs: d.springs, plainOnly: d.plainOnly, drivenLast: d.drivenLast, turning: d.turning },
      piece: this.piece ? { most: this.piece.most, turnHeld: new Set(this.piece.turnHeld) } : null,
    };
  }

  private restoreStepState(s: ReturnType<Kinematics['stepState']>) {
    this.restore(s.state);
    [this.deadPoint, this.lastStep, this.onPlay, this.aheadKept, this.played, this.gripped, this.stepByTiers, this.endReached] = [s.deadPoint, s.lastStep, s.onPlay, s.aheadKept, s.played, s.gripped, s.stepByTiers, s.endReached];
    this.endRefused = s.endRefused;
    // The drag is as much under way as it was (restore clears it): a turn taken again from here closes
    // in on a contact within its first step.
    this.moving = s.moving;
    [this.scrubNeeded, this.leastScrub, this.slipRows] = s.scrub;
    Object.assign(this.drag, { ...s.drag, held: new Set(s.drag.held), heldToFrame: new Set(s.drag.heldToFrame), wormJoints: new Set(s.drag.wormJoints) });
    if (this.piece && s.piece) this.piece = { most: s.piece.most, turnHeld: new Set(s.piece.turnHeld) };
  }

  private sameHolds(d: { held: Set<number>; heldToFrame: Set<number>; wormJoints: Set<number> }): boolean {
    const same = (a: Set<number>, b: Set<number>) => a.size === b.size && [...a].every((x) => b.has(x));
    return same(d.held, this.drag.held) && same(d.heldToFrame, this.drag.heldToFrame) && same(d.wormJoints, this.drag.wormJoints);
  }

  // Each body's columns from its root down: a root's six and the column of every joint on the way.
  private chainColumns(body: number): number[] {
    const out: number[] = [];
    for (let b = body; ; ) {
      const j = this.parentJoint[b];
      if (j < 0) {
        const first = this.rootColumn.get(b)!;
        out.push(first, first + 1, first + 2, first + 3, first + 4, first + 5);
        return out;
      }
      out.push(this.jointColumn[j]);
      const joint = this.mech.joints[j];
      b = joint.bodyA === b ? joint.bodyB : joint.bodyA;
    }
  }

  // The tree's columns a turn changed by more than EPSILON of its own turn: a joint's angle, a
  // root's pose (all six, if it moved at all). EPSILON is the solver's "counts as zero": the full
  // calculation's noise is about 1e-15 of a step, and the smallest real rate in the stored records
  // about 1e-6 (the 9395's winch drives p431 at 9.5e-7 of the control).
  private turnedColumns(before: KinematicsState, turned: number, least = 0): Set<number> {
    const bound = Math.max(least, EPSILON * Math.abs(turned));
    const out = new Set<number>();
    this.mech.joints.forEach((_, j) => {
      if (this.jointColumn[j] >= 0 && Math.abs(this.jointAngles[j] - before.jointAngles[j]) > bound) out.add(this.jointColumn[j]);
    });
    for (const [root, pose] of this.rootPoses) {
      const was = before.roots.get(root)!;
      if (pose.elements.some((x, i) => Math.abs(x - was.elements[i]) > bound)) {
        const first = this.rootColumn.get(root)!;
        for (let k = 0; k < 6; k++) out.add(first + k);
      }
    }
    return out;
  }

  // The working set a full turn makes: W, the columns it turned, and the ring, every column some
  // row ties to one of them. Rows: the equations without the tree's joints, the tyres' rows and the
  // springs. Null if the turn went nowhere.
  // A row ties the columns on the tree path between its bodies: those on some of their chains but
  // not on all of them (decision 393). A column on every body's chain moves them all as one, and a
  // row between bodies (a joint, a gear mesh, a hold to the frame) doesn't change under that. A row
  // on one body (a tyre on the ground) ties its whole chain. Tied by whole chains, as it was, a
  // model that rolled tied every row to the frame's root, on every chain: the 9397 Logging Truck's
  // rear wheel, rolled, had a set of 424 of its 451 columns, and its steps on the set took as long
  // as in full (31 to 37 seconds for 1.5 radians); by tree paths, 65 columns and 4.5 to 4.9 s.
  // Each row of two bodies or more is tested by its own numbers: one that a shared column changes
  // by more than WS_SHARED of its terms (see sharedReach) ties its whole chains, as before, and is
  // counted (wsStats.wholeRows).
  // A step's motion is searched on a wider set (ws.search; decision 403): W and every column a row
  // touching W ties by whole chains, as the ring was before the tree paths. The loops are still
  // closed on the set. The tiers' choice of motion depends on columns that end up not moving: on
  // the 42004 Mini Backhoe Loader's wheels, searched on the set (W and a ring of one joint), the
  // rear wheels turned at -1.0 to the front where the full calculation rolls them at -1.106,
  // though its motion moves no column outside the set; no one of the 33 joints of the whole-chain
  // ring restores that choice, all of them do. Of 32 functions that the check turns on a set,
  // searched on the set, 22 came further from the full calculation than under the rules before
  // decision 393; searched wide, 5, by 0.01 to 0.46 more.
  private makeWorkingSet(joint: number, before: KinematicsState, turned: number, first: Set<number> | null, moved: Set<number> | null = null): Kinematics['ws'] {
    if (Math.abs(turned) < 1e-12) return null;
    const w = moved ?? this.turnedColumns(before, turned);
    if (first) for (const c of first) w.add(c);
    const slip: Slip<BodyRow> = { sideways: [], travel: [], lift: [], rise: [] };
    const rows = [...this.buildEquations(null, slip, true), ...slip.sideways, ...slip.travel, ...slip.lift, ...slip.rise, ...this.springRows()];
    const ring = new Set<number>();
    const chains = new Map<number, number[]>();
    const chainOf = (b: number) => {
      let c = chains.get(b);
      if (!c) chains.set(b, (c = this.chainColumns(b)));
      return c;
    };
    const twists = new Map<number, number[]>();
    const twistOf = (c: number) => {
      let t = twists.get(c);
      if (!t) twists.set(c, (t = this.columnTwist(c)));
      return t;
    };
    const tiedOf = rows.map((row) => {
      const bodies = [...new Set(row.entries().flatMap(([i, x]) => (x !== 0 ? [Math.floor(i / 6)] : [])))];
      const all = [...new Set(bodies.flatMap(chainOf))];
      if (!this.options.wsPaths || bodies.length < 2) return all;
      const others = bodies.slice(1).map((b) => new Set(chainOf(b)));
      const shared = new Set(chainOf(bodies[0]).filter((c) => others.every((chain) => chain.has(c))));
      this.wsStats.rowsTested++;
      for (const c of shared) {
        const reach = Kinematics.sharedReach(row, twistOf(c));
        if (reach > this.wsStats.mostShared) this.wsStats.mostShared = reach;
        if (reach > WS_SHARED) {
          this.wsStats.wholeRows++;
          return all;
        }
      }
      return all.filter((c) => !shared.has(c));
    });
    const wide = this.options.wsPaths ? rows.map((row) => [...new Set(row.entries().flatMap(([i, x]) => (x !== 0 ? chainOf(Math.floor(i / 6)) : [])))]) : null;
    // KINEBRICK_WORKING_SET_RINGS rings (1 unless set): each ring the columns tied to the last.
    const inner = new Set(w);
    const rings = Number(setting('KINEBRICK_WORKING_SET_RINGS') ?? 1);
    for (let r = 0; r < rings; r++) {
      const next: number[] = [];
      for (const tied of tiedOf) if (tied.some((c) => inner.has(c))) for (const c of tied) if (!inner.has(c) && !ring.has(c)) next.push(c);
      for (const c of next) ring.add(c);
      if (r + 1 < rings) for (const c of next) inner.add(c);
    }
    this.wsStats.made++;
    let search: Set<number> | null = null;
    if (wide) {
      search = new Set(w);
      for (const tied of wide) if (tied.some((c) => w.has(c))) for (const c of tied) search.add(c);
      for (const c of ring) search.add(c);
    }
    return { drag: this.drag, joint, columns: new Set([...w, ...ring]), ring, turned: 0, confirmed: first !== null, w, search };
  }

  // Lone joints (see lone.ts) as the model now stands, by its frames and the tyres on the ground,
  // found again where those change: each with its far side. And the joints of small closed linkages
  // that hang on a frame (see hangingJoints; decision 642, A), as Options.hangingSet allows them.
  private loneFound: { key: string; joints: Map<number, number[]>; hanging: ReturnType<typeof hangingJoints> } | null = null;
  private loneFarSide(joint: number): number[] | null {
    const treads = this.contactTreads.map((i) => this.mech.treads[i].body);
    const key = `${this.frames.join()}|${treads.join()}`;
    if (this.loneFound?.key !== key) this.loneFound = { key, joints: loneJoints(this.mech, this.frames, treads), hanging: hangingJoints(this.mech, this.frames, treads) };
    const lone = this.loneFound.joints.get(joint);
    if (lone) return lone;
    const hanging = this.loneFound.hanging.get(joint);
    const allowed = this.options.hangingSet === 'all' || (this.options.hangingSet === 'small' && hanging?.jointsOnly && hanging.far.length <= HANGING_SMALL);
    return hanging && allowed ? hanging.far : null;
  }

  // What a lone set depends on beyond the structure: the tyres on the ground and the slides the air
  // holds (see holdByAir).
  private loneModel(): string {
    return `${this.contactTreads.join()}|${[...this.airHeld.keys()].sort((a, b) => a - b).join()}`;
  }

  // Whether a drag of `joint` that grabs `grabbed` goes on a lone set (see loneGrab): the joint is
  // lone, the grabbed body on its far side, which is the joint's child in the tree, and nothing
  // there is frozen or kept still. Not a slide the springs hold, nor a drag the free-parts rule
  // classifies from the whole model's free motions (see turnJoint).
  private loneFor(grabbed: number, joint: number): boolean {
    const o = this.options;
    if (!o.workingSet || !o.loneSet || !o.leastMotion) return false;
    const j = this.mech.joints[joint];
    if (j.springHeld || this.jointColumn[joint] < 0) return false;
    if (FREE_COUNT() || o.freeParts === 'all' || (o.freeParts === 'wheels' && this.wheelTurned(joint))) return false;
    const far = this.loneFarSide(joint);
    if (!far || !far.includes(grabbed)) return false;
    // The joint's child in the tree, on the far side (in a hanging block, both its bodies may be).
    if (![j.bodyA, j.bodyB].some((b) => far.includes(b) && this.parentJoint[b] === joint)) return false;
    return !far.some((b) => this.frozen.has(b) || b === this.fixedBody);
  }

  // The grab of a drag of a lone joint (decision 632: the speed-and-feel plan's stage 2): its working
  // set made at once from the structure, the far side's columns (see makeLoneSet), with no ring (no
  // row ties a column of the far side to one outside it: see lone.ts), so each step moves the far
  // side alone, with the step's size, its halving, the ends of travel and the collision test as on
  // any set. A far side of one body is the joint's own column, turned with no rows. No holds are chosen and no step is worked in full first: the drag holds only the worms
  // against it and the slides the springs hold, as any drag does. Where the set gives way (see
  // turnJointSet), the holds are chosen as before and the drag goes on as before. In compare mode
  // they are chosen as before at once, so that each step's twin in full is the step as before.
  private loneGrab(grabbed: number, joint: number, stillPossible: () => boolean): boolean {
    let wormLocked: boolean;
    const compare = this.options.workingSetCompare;
    if (compare) wormLocked = this.holdsToday(grabbed, stillPossible, joint);
    else {
      this.dragAgain();
      const worms = this.wormsAgainst(grabbed);
      for (const worm of worms) this.drag.held.add(worm);
      wormLocked = worms.length > 0;
      this.drag.turning = { grabbed, joint };
      if (this.mech.joints.some((j) => j.springHeld && j.kind === 'slide')) this.drag.springs = true;
      // No tyre moves on the set: none needs any scrub.
      [this.scrubNeeded, this.leastScrub, this.slipRows] = [null, 0, []];
    }
    this.makeLoneSet(grabbed, joint, stillPossible, compare);
    this.wsStats.lone++;
    if (!this.loneFound?.joints.has(joint)) this.wsStats.hanging++;
    // A set on which the joint has no motion is left at once, and the holds chosen as today's: the
    // set holds the slides the springs hold, where today's holds let a spring give as nothing else
    // can move. Asked here, at the grab, so that every press's test and every first step finds the
    // drag as today's: the viewer's push tests its press by the ways the grab point can go, not by
    // the joint's motion, and on the set the 8820's swinging arm (two shock absorbers) went nowhere
    // in its strokes (decision 684).
    if (this.onSet(() => this.jointMotionAll(joint, false)) === null) {
      this.wsStats.loneLeft++;
      this.ws = null;
      return compare ? wormLocked : this.holdsToday(grabbed, stillPossible, joint);
    }
    return wormLocked;
  }

  // The set's columns: the far side's joints in the tree, the lone joint's own among them. Each other
  // joint there may turn as the step's motion chooses (the 8001's legs, which hang free on its hips
  // and are kept still as the hips turn); no row ties any of them to a column outside (see lone.ts).
  private makeLoneSet(grabbed: number, joint: number, stillPossible: () => boolean, holds: boolean) {
    const far = new Set(this.loneFarSide(joint)!);
    // A far body that is a root of the tree (one on a slide, which the tree doesn't take: a
    // piston in a linkage) brings its six: without them it stood still on the set, and the 42057's
    // linkage, two of whose bodies slide, could not move at all (decision 642, A).
    const columns = new Set([...far].flatMap((b) => {
      const j = this.parentJoint[b];
      if (j >= 0) return this.jointColumn[j] >= 0 ? [this.jointColumn[j]] : [];
      const first = this.rootColumn.get(b);
      return first === undefined ? [] : [0, 1, 2, 3, 4, 5].map((k) => first + k);
    }));
    this.ws = { drag: this.drag, joint, columns, ring: new Set(), turned: 0, confirmed: true, w: new Set(columns), search: new Set(columns), lone: { far, grabbed, stillPossible, model: this.loneModel(), holds } };
  }

  // A lone set that gives way: dropped, and the drag's holds chosen as before, if they weren't.
  private leaveLone(ws: NonNullable<Kinematics['ws']>) {
    this.wsStats.loneLeft++;
    this.ws = null;
    if (!ws.lone!.holds) this.holdsToday(ws.lone!.grabbed, ws.lone!.stillPossible, ws.joint);
  }

  // After a step in full that a lone set gave way to: the set again, with the drag's holds as they now
  // are, where the joint is still lone.
  private backToLone(lone: NonNullable<NonNullable<Kinematics['ws']>['lone']>, joint: number): boolean {
    if (!this.loneFor(lone.grabbed, joint)) return false;
    this.makeLoneSet(lone.grabbed, joint, lone.stillPossible, true);
    return true;
  }

  // How much a column that moves every body of a row as one (its twist `t`, the same for each)
  // changes the row: the row's sum against `t`, over the sum of its terms' sizes. 0 for a row
  // written between its bodies, but for rounding; 0 if the row has no terms there.
  private static sharedReach(row: BodyRow, t: number[]): number {
    let sum = 0;
    let size = 0;
    for (const [i, x] of row.entries()) {
      const term = x * t[i % 6];
      sum += term;
      size += Math.abs(term);
    }
    return size > 0 ? Math.abs(sum) / size : 0;
  }

  // A column's own twist (as makeBasis has it, before it makes the columns orthonormal): what one
  // unit of it does to every body it moves, as 6 numbers, turning then the velocity of the origin.
  private columnTwist(column: number): number[] {
    for (const first of this.rootColumn.values()) if (column >= first && column < first + 6) return [0, 1, 2, 3, 4, 5].map((k) => (k === column - first ? 1 : 0));
    const j = this.jointColumn.indexOf(column);
    const joint = this.mech.joints[j];
    const d = axisOf(joint.from, joint.to).transformDirection(this.poses[joint.bodyA]);
    const c = joint.from.clone().applyMatrix4(this.poses[joint.bodyA]);
    const v = new Vector3().crossVectors(c, d);
    return [d.x, d.y, d.z, v.x, v.y, v.z];
  }

  // Whether a turn on the set turned a column of its ring (see turnedColumns): its neighbours may
  // have had to move too, so it is worked again in full. Not by less than WS_RING, what closing the
  // loops leaves in a joint: steps of 1 or 2 degrees counted that as turned and made the set afresh midway.
  private ringTurned(ws: NonNullable<Kinematics['ws']>, before: KinematicsState, turned: number): boolean {
    for (const c of this.turnedColumns(before, turned, WS_RING)) if (ws.ring.has(c)) return true;
    return false;
  }

  // Whether a step on the set went by scrub beyond the usual, which the whole model has not been asked about
  // for this set. Rolling that scrubs least is let in up to the model's own allowance where nothing scrubs
  // less (see leastScrub), so a set without the columns of a better motion takes a worse one, and turns no
  // ring column in doing so. The 42066's landing gear, folded, lifts its tyres off the ground by 0.052 of what
  // they travel until it is 0.09 radian up, over LIFT, so the plane rolls on it; after that by less, and the plane stands.
  // A set made after that and kept for the next drag had no column of the plane's, and let the lift in from
  // the start: the plane stood still where it had moved 0.30 LDU. Asked in full once: where the
  // whole model goes the same way, the set goes on (`scrubs`); where not, it is made afresh.
  private wsLeeway(ws: NonNullable<Kinematics['ws']>): boolean {
    return !ws.scrubs && !ws.lone && this.wsScrub > Math.min(this.scrub, USUAL_SCRUB);
  }

  // Whether the model, stepped in full, came to where a step on the set had it, to within
  // WS_SAME of the step.
  private sameStep(onSet: KinematicsState, turned: number): boolean {
    const near = WS_SAME * Math.abs(turned);
    const now = this.snapshot();
    if (now.jointAngles.some((a, j) => Math.abs(a - onSet.jointAngles[j]) > near)) return false;
    return [...now.roots].every(([root, m]) => m.elements.every((x, i) => Math.abs(x - onSet.roots.get(root)!.elements[i]) <= near));
  }

  // Not on the working set (decision 266, iii): tyres near what they may scrub (a car that might
  // roll rather than scrub), or a car on the ground whose frame isn't in the set (wsFrame 'all',
  // as before decision 393). By default (wsFrame 'none') the frame clause
  // is left out: a tyre on the ground ties its whole chain, the frame's root with it, to the set's
  // ring (see makeWorkingSet), and a step on the set that would roll the car turns the ring. Its
  // proof (decision 393): in compare mode on 30 functions of nine sets that steer or turn a wheel on
  // the ground, no full turn moved a column outside the set by more than 9.7e-6 rad or 5.4e-5 LDU
  // (the 42083 Bugatti Chiron's steering), the size of the closing's correction, against steps of
  // 0.035 to 0.1 rad that opened the loops up to 1e-3 to 1e-1 LDU.
  private wsExcluded(ws: NonNullable<Kinematics['ws']>): boolean {
    // A lone set: the tyres on the ground or the slides the air holds changed, or a body on the far
    // side frozen or kept still, since it was made.
    if (ws.lone && (ws.lone.model !== this.loneModel() || [...ws.lone.far].some((b) => this.frozen.has(b) || b === this.fixedBody))) return true;
    if (this.scrubNeeded !== null || this.leastScrub > 0.9 * this.scrub) return true;
    if (this.options.wsFrame === 'none') return false;
    if (this.contactTreads.length > 0) {
      for (const f of this.frames) {
        const first = this.rootColumn.get(f);
        if (first !== undefined && !ws.columns.has(first)) return true;
      }
    }
    return false;
  }

  // Whether two states are the same to the last bit (see snapshot).
  static sameState(a: KinematicsState, b: KinematicsState): boolean {
    return a.jointAngles.length === b.jointAngles.length && a.jointAngles.every((x, i) => x === b.jointAngles[i]) && a.treadTravel.every((x, i) => x === b.treadTravel[i]) && a.treadScrub.every((x, i) => x === b.treadScrub[i]) && a.roots.size === b.roots.size && [...a.roots].every(([root, pose]) => b.roots.get(root)?.equals(pose) === true) && JSON.stringify(a.airHeld ?? []) === JSON.stringify(b.airHeld ?? []);
  }

  private turnJointPlain(joint: number, angle: number, allowed?: () => boolean, maxStep = MAX_TURN_STEP): number {
    // The motion the last turn found for its next step, if this turn takes that step: the same
    // joint the same way, with everything where that turn left it, and the same holds, frozen
    // bodies and scrub. Anything else (a hold changed, a pin freed, a shift, the model read again)
    // and it's worked out afresh. A motion is kept in model coordinates (see nearOrigin).
    const k = this.aheadKept;
    this.aheadKept = null;
    const kept = k && k.joint === joint && k.way === Math.sign(angle) && k.drag === this.drag && k.frozen === [...this.frozen].join() && k.fixedBody === this.fixedBody && k.scrub === this.scrub && Kinematics.sameState(k.state, this.snapshot()) ? k : null;
    const found: { ahead: { motion: number[]; played: boolean; stepByTiers: boolean; gripped: boolean; endHeld: number[] } | null } = { ahead: null };
    const slot = this.wsActive ? 'set' : 'full';
    const start = this.snapshot();
    // What the search looks at besides where everything is: what a working set hangs on, and on one its columns too.
    const lookedAt = () => [this.keptSetKey(joint), this.hurried(), [...(this.piece?.turnHeld ?? [])].join(), this.wsActive ? [this.ws!.plays, ...[...this.ws!.w].sort((a, b) => a - b)].join() : ''].join(';');
    const r = kept ? null : this.refusedKept[slot];
    const refused = r && r.joint === joint && r.way === Math.sign(angle) && r.drag === this.drag && Kinematics.sameState(r.state, start) && r.lookedAt === lookedAt() ? r : null;
    this.refusedKept[slot] = null;
    this.turnWay = Math.sign(angle);
    this.turnHeld = new Set([...(this.piece?.turnHeld ?? []), ...(refused?.turnHeld ?? [])]);
    this.endReached = false;
    this.endSlack = refused?.endSlack ?? END_CLOSE;
    // A kept motion was chosen with the slides it held at their ends: they hold for its step too.
    const first = kept ?? refused;
    this.endHeld = new Set(first?.endHeld ?? []);
    let turned: number;
    const outer = this.stepFrom; // a turn asked for within another's step hands that step back
    // A piece of a long call (see turnInPieces) is worked where that call put the model: moved
    // near the origin, or not, once for the whole call, as one call's steps are.
    const where = <T>(work: (toModel: (motion: number[]) => number[], fromModel: (motion: number[]) => number[]) => T): T => (this.piece ? work((m) => m, (m) => m) : this.nearOrigin(work));
    try {
      turned = where((toModel, fromModel) =>
        this.turnJointNearOrigin(joint, angle, allowed, maxStep, first ? { ...first, motion: fromModel(first.motion) } : null, (ahead) => {
          found.ahead = { motion: toModel(ahead), played: this.played, stepByTiers: this.stepByTiers, gripped: this.gripped, endHeld: [...this.endHeld] };
        }, (step, tried) => {
          this.refusedKept[slot] = { ...step, tried, motion: toModel(step.motion), turnHeld: [...this.turnHeld], joint, way: Math.sign(angle), state: start, drag: this.drag, lookedAt: lookedAt() };
        }),
      );
    } finally {
      if (this.piece) this.piece.turnHeld = new Set(this.turnHeld);
      this.stepFrom = outer;
      this.turnWay = 0;
      this.endHeld = new Set();
      this.turnHeld = new Set();
    }
    this.moving = Math.abs(angle - turned) <= 1e-12 ? { joint, way: Math.sign(angle) } : null;
    if (found.ahead && this.options.keepAhead) this.aheadKept = { ...found.ahead, joint, way: Math.sign(angle), state: this.snapshot(), drag: this.drag, frozen: [...this.frozen].join(), fixedBody: this.fixedBody, scrub: this.scrub };
    return turned;
  }

  // The motion for a step of a turn that carries the model about on the ground though no wheel is turned: as
  // it is halfway through the step, where the step's own motion is the one at its start. Taken from the
  // start, a step out and the step back over it are not each other's mirror, and the model doesn't come
  // back to where it was: the 8826 ATX Sport Cycle, whose raked handlebars roll it as they turn, stood
  // 0.54 LDU on and its wheels up to 0.8 degrees round after 0.8 radian out and back. A model held still
  // while it is steered has no such error, and one with loops takes some of it out as they close: neither
  // is worked so. Where the slip passes from one wheel to another in the step (as few parts move as can,
  // see leastTiers), the halfway motion is of the same side both ways too. Null where there is none, or a
  // joint runs wild in it.
  private motionHalfway(joint: number, motion: number[], step: number): number[] | null {
    if (this.contactTreads.length === 0 || this.options.lifted || this.drag.turning?.joint !== joint || this.wheelTurned(joint) || !this.mech.joints.every((_, j) => this.inTree(j))) return null;
    if (this.frames.every((f) => this.drag.held.has(f) || motion.slice(6 * f, 6 * f + 6).every((x) => Math.abs(x * step) <= 1e-9))) return null;
    const state = this.stepState();
    const flags = [this.played, this.stepByTiers, this.gripped] as const;
    return withCleanUp(() => {
      this.advance(motion, step / 2, joint);
      const wild = (m: number[]) => this.mech.joints.some((_, j) => j !== joint && Math.abs(this.jointRate(m, j)) > WILD_RATE);
      let half = this.jointMotion(joint);
      if (half && wild(half)) half = this.calmMotion(joint, wild, -1);
      if (!half || this.played) return null;
      const now = this.mech.joints.map((_, j) => this.jointRate(half, j));
      // Those joint rates, and the roots' motion, on the bodies where the step starts.
      this.restoreStepState(state);
      const out = new Array(motion.length).fill(0);
      for (const body of this.order) {
        const link = this.parentLink(body);
        if (!link) {
          for (let c = 0; c < 6; c++) out[6 * body + c] = half[6 * body + c];
          continue;
        }
        const j = this.mech.joints[link.joint];
        const pose = this.poses[link.parent];
        const w = axisOf(j.from, j.to).transformDirection(pose).multiplyScalar(j.bodyA === link.parent ? now[link.joint] : -now[link.joint]);
        const v = j.from.clone().applyMatrix4(pose).cross(w);
        [w.x, w.y, w.z, v.x, v.y, v.z].forEach((x, c) => (out[6 * body + c] = out[6 * link.parent + c] + x));
      }
      return out;
    }, () => {
      this.restoreStepState(state);
    }, () => {
      [this.played, this.stepByTiers, this.gripped] = flags;
    });
  }

  // `kept`: the motion the last turn found for this one's first step (see turnJoint); `keep` hears
  // the motion found for the step after this turn's last, if it ends with one; `refused` the one of its first step,
  // where that was refused and the turn ends there.
  private turnJointNearOrigin(joint: number, angle: number, allowed: (() => boolean) | undefined, maxStep: number, kept: { motion: number[]; played: boolean; stepByTiers: boolean; gripped: boolean; tried?: RefusedStep | null } | null = null, keep: (ahead: number[]) => void = () => {}, refused: (step: FoundStep, tried: RefusedStep | null) => void = () => {}): number {
    // Stopped at a dead point already, and nothing has moved since: no further that way. Not by a hurried turn's word
    // where this one is not hurried: the 42113's motor, asked again in full from where a hurried turn had stopped, got
    // that answer both ways, and stopped as jammed where either way was free.
    const dead = this.deadPoint;
    if (dead && (!dead.hurried || this.hurried()) && dead.joint === joint && dead.way === Math.sign(angle) && this.jointAngles.every((a, k) => a === dead.angles[k])) return 0;
    const stop = (turned: number) => {
      this.deadPoint = { joint, way: Math.sign(angle), angles: this.jointAngles.slice(), hurried: this.hurried() };
      return turned;
    };
    this.drag.springsFrom ??= this.springsAt();
    let turned = 0;
    // The bodies gears tie to the joint being turned (see WILD_RATE).
    const turnedBody = this.parentJoint[this.mech.joints[joint].bodyB] === joint ? this.mech.joints[joint].bodyB : this.mech.joints[joint].bodyA;
    const geared = this.gearedTo(turnedBody, true);
    const steps = Math.ceil(Math.abs(angle) / maxStep);
    const full = angle / steps;
    // The motion found where the last step ended (see below), for the next step to take: for the
    // first step, the one the last turn found, if kept (see turnJoint), with what finding it set.
    let ahead: number[] | null = kept?.motion ?? null;
    if (kept) [this.played, this.stepByTiers, this.gripped] = [kept.played, kept.stepByTiers, kept.gripped];
    // How big a step may be: halved for each step undone (see below), down to LEAST_TURN_STEP.
    let most = this.piece ? Math.min(Math.abs(full), this.piece.most) : Math.abs(full);
    // What a step shortened by a refusal grows back to (see `smaller`): this call's, and the piece's own, which
    // may be bigger, a motor's step taken here in usual ones.
    const [mostAtFirst, pieceAtFirst] = [most, this.piece?.most ?? 0];
    // Closing on what a step met (see the collision's halving below): each step after it is half the
    // last, so the turn ends inside the step that was refused.
    let closing = false;
    // Or, where each refused step costs a search (see searchesWay), in steps that grow from the least until one is
    // refused: where the refused step began and how long it was, while that goes on.
    let grows = null as { from: number; size: number; least: number } | null;
    // Or in one step that brings a slide to the end it passed (see endPassed), where the turn ends: gone on from
    // there with the slide held at its end, the 42037's arm went on another way, a small step at a time.
    let toItsEnd = false;
    const closeOn = (size: number, toEnd: number | null) => {
      const least = size / 2 ** Math.ceil(Math.log2(size / LEAST_TURN_STEP) - 1e-6);
      toItsEnd = toEnd !== null;
      grows = !closing && !toItsEnd && this.searchesWay ? { from: turned, size, least } : null;
      most = toEnd !== null ? Math.max(1, Math.floor((toEnd * size) / least + 1e-6)) * least : grows ? least : most / 2;
      closing = true;
    };
    // The motion found for the step under way, before any halving of it.
    let step1: FoundStep | null = null;
    let halved = false;
    // The whole step was refused from right here a moment ago, for the same turn not yet closed on: it is again.
    const tried = this.closesFirst && !this.searchesWay ? kept?.tried : null;
    if (tried && ahead && Math.abs(tried.size - most) <= 1e-12 && most > LEAST_TURN_STEP * (1 + 1e-6)) {
      step1 = { motion: ahead, played: this.played, stepByTiers: this.stepByTiers, gripped: this.gripped, endHeld: [...this.endHeld], endSlack: this.endSlack };
      this.refusedAt = tried.size;
      this.sayRefused?.(tried.hanging);
      this.endRefused = tried.toEnd !== null;
      closeOn(tried.size, tried.toEnd);
      halved = true;
    }
    // Refused, an exact step is tried smaller (see below), and each step after it is up to twice the last:
    // whether steps are so shortened, whether a refused one began it, and the bodies held for that one.
    let smaller = false;
    let afterRefusal = false;
    let strayHeld: number[] = [];
    let onAfter = 0; // steps gone since, in a motor's frame (see triesLeft)
    // Whether the drag was under way as this turn began (see moving), read here: undoing a step
    // (restore) clears it.
    const underWay = this.moving !== null && this.moving.joint === joint && this.moving.way === Math.sign(angle);
    // Whether slides held at an end of their travel are all that keeps the joint from an exact motion.
    const heldAtAnEnd = () => {
      if (!this.endHeld.size) return false;
      const held = this.endHeld;
      this.endHeld = new Set();
      const free = this.jointMotionNearOrigin(joint, false) !== null;
      this.endHeld = held;
      if (free) this.stoppedBy = [...held];
      return free;
    };
    while (Math.abs(angle - turned) > 1e-12) {
      let motion = ahead;
      ahead = null;
      if (!motion) {
        this.gripped = false;
        motion = this.jointMotion(joint);
      }
      // Held at the end of its travel by its slides: the turn ends there. Not with holds chosen
      // afresh, which let the joint go on by moving something else (the 42108 Mobile Crane's
      // knob, stopped at once before decision 192, turned 2.5 radians so and didn't come back).
      if (!motion && this.blockedByEnds) {
        this.endReached = true;
        this.stoppedBy = this.endHeld.size ? [...this.endHeld] : null;
        break;
      }
      // Holds chosen where a drag started may not suit it further on (as a steered car's
      // wheels turn, they turn by more and more different angles, and its differential has to
      // turn a little too): stuck, the drag chooses them afresh where it now is.
      if (!motion && this.drag.turning?.joint === joint) {
        this.holdWhatTheDragDoesntNeed(this.drag.turning.grabbed, () => this.jointMotion(joint) !== null, joint);
        motion = this.jointMotion(joint);
      }
      if (!motion) {
        if (TRACE) trace({ event: 'stopped', joint, turned, why: 'no motion' });
        break;
      }
      // On play only after exact steps were refused here: the end of the linkage's reach, not play in its parts.
      // Nor is a jump in the rates passed on play there (below).
      if (this.played && afterRefusal) {
        if (TRACE) trace({ event: 'stopped', joint, turned, why: 'play past a refused step' });
        return stop(turned);
      }
      // Nor, in a motor's frame, on play where all that keeps the joint from an exact motion is a slide at the end of its
      // travel: that is where the travel ends. The 42037's rear arm went from 2.1 to 3.6 degrees so, its loops 0.33 LDU
      // open, and refused such steps took it four long frames at each return. The end is kept, so that the frame's other
      // turns are not asked again.
      if (this.played && this.triesLeft !== null && heldAtAnEnd()) {
        this.endReached = this.endRefused = true;
        break;
      }
      // What a resting body rests on (see Rest) may change in a step (a pin coming round under a push
      // rod), and with it how fast it goes, as a dead point wouldn't.
      const resting = new Set((this.mech.rests ?? []).map((r) => r.body));
      // Nor does a pin (see findPins) count: it turns as it may, which needn't be as predicted.
      const pins = this.pins ??= this.findPins();
      // Nor a train coupling's swivel (see magnetCouplings): it turns as the magnets' meeting
      // asks, which closing the loops settles, not the step's first order.
      const couplings = this.couplingBodies ??= new Set(this.mech.roles.flatMap((r, i) => (r === 'coupling' ? [this.mech.bodyOf[i]] : [])));
      // Nor, on a track, a wheel's: a train wheel turns as far as its train goes, which closing
      // the loops settles (a monorail's cars, on ball joints, go a little faster or slower, from
      // step to step, than the step's first order has it, over a ramp's crest). Nor anything
      // there outside a closed loop, which no dead point stops (a road vehicle a train carries:
      // its wheels touch nothing, and spin as they may).
      const wheels = this.trainWheelBodies ??= new Set(this.mech.track ? this.mech.treads.map((t) => t.body) : []);
      const inLoop = (k: number) => !this.mech.track || (this.loopJoints ??= this.findLoopJoints()).has(k);
      const checked = (j: Joint, k: number) => j.kind === 'revolute' && !resting.has(j.bodyA) && !resting.has(j.bodyB) && !pins.has(j.bodyA) && !pins.has(j.bodyB) && !couplings.has(j.bodyA) && !couplings.has(j.bodyB) && !wheels.has(j.bodyA) && !wheels.has(j.bodyB) && inLoop(k);
      // A joint that gears don't tie to this one, turning more than WILD_RATE times as fast: a dead
      // point (the mechanism is near singular as read).
      const wild = (m: number[]) => this.mech.joints.some((j, k) => k !== joint && checked(j, k) && !geared.has(j.bodyA) && !geared.has(j.bodyB) && Math.abs(this.jointRate(m, k)) > WILD_RATE);
      // Whether what turns so fast is one part alone, spinning in what carries it (see calmMotion): every
      // joint that fast is one of its. More than one part is a dead point of the mechanism's own: where
      // the 42042 Crawler Crane's boom cables come taut, its boom and its pulley block turn 405 and 213
      // times as fast as the lever's gear.
      // `over`: how fast counts, where it is a jump in the rates that stops the turn, not a wild one.
      // The body that spins, or -1 for the wheels the model stands on, all rolling wildly: the model rolled
      // to and fro to undo what is only rounding.
      // Rolling the 8826 ATX Sport Cycle with its raked handlebars turned seemed to rock its rear beam by
      // 1.4e-5 of the wheels' turn, a hair of lift that scrubs less, and so it was rolled 16,000 times as
      // fast as the handlebars to keep the beam still: a dead point at 0.55 radian, where they turn on.
      const spinsAlone = (m: number[], over = WILD_RATE) => {
        const fast = this.mech.joints.filter((j, k) => j.kind === 'revolute' && !geared.has(j.bodyA) && !geared.has(j.bodyB) && Math.abs(this.jointRate(m, k)) > over);
        if (!fast.length) return null;
        const alone = [fast[0].bodyA, fast[0].bodyB].find((b) => fast.every((j) => j.bodyA === b || j.bodyB === b));
        const rolls = (b: number) => this.contactTreads.some((i) => this.mech.treads[i].body === b);
        return alone ?? (over === WILD_RATE && fast.every((j) => rolls(j.bodyA) || rolls(j.bodyB)) ? -1 : null);
      };
      const step = Math.abs(angle - turned) < most ? angle - turned : Math.sign(angle) * most;
      // How fast the fastest joint in a closed loop turns, for each turn of this one (at least
      // 1: this one). Dead points are linkages', and other joints' rates may change from step
      // to step for other reasons (a steered tractor's front wheels, as it rolls and scrubs).
      const loops = this.loopJoints ??= this.findLoopJoints();
      // Not a train coupling's swivel either (see magnetCouplings): its rate changes as the
      // cars' headings do, from step to step as a bogie crosses from a straight to a curve.
      const counted = [...loops].map((k) => ({ j: this.mech.joints[k], k })).filter(({ j }) => j.kind === 'revolute' && ![resting, couplings].some((s) => s.has(j.bodyA) || s.has(j.bodyB)));
      const ratioOf = (m: number[]) => Math.max(1, ...counted.map(({ k }) => Math.abs(this.jointRate(m, k))));
      // Why a motion is taken for a dead point's, if it is: wild, or its joints' rates grown too much
      // since the last step.
      // Not where this step or the last is on play (with loopPlay): a play motion is the one that
      // opens the loops least, and its rates, which change as the loops open, tell nothing of a
      // dead point (the 42079 Heavy Duty Forklift's mast tilt, stopped after one step).
      const last = this.lastStep;
      const onPlay = this.options.loopPlay && (this.played || last?.played === true);
      const compared = last && !onPlay && last.joint === joint && last.way === Math.sign(angle) && last.ratio * Math.abs(step) <= DEAD_POINT_SAMPLE && this.jointAngles.every((a, k) => a === last.angles[k]);
      const deadBy = (m: number[]) => (wild(m) ? 'wild' : compared && ratioOf(m) > DEAD_POINT_RATE * last.ratio ? 'rate' : null);
      // On play only since this step, the last having been exact: doubled links may have just come to tie it (see
      // LOCKED_CUTS), and the exact motion be there with a coarser cut, going on as the last step went.
      // Not where it was exact only as built, lost a step on: the 42115 Sián's pushrods, so turned, stood 10 LDU out
      // after a turn there and back, and on play 0.
      if (this.played && last && !last.played && last.exact >= EXACT_BEFORE && last.joint === joint && last.way === Math.sign(angle) && this.jointAngles.every((a, k) => a === last.angles[k]))
        motion = this.motionPastLock(joint, (m) => !wild(m) && [...loops].every((k) => Math.abs(this.jointRate(m, k) - last.rates[k]) <= DEAD_POINT * last.ratio)) ?? motion;
      const why = deadBy(motion);
      // An exact motion that jumped once in this drag is there still a step on: play again, if it goes on.
      const jump = this.drag.jump;
      if (!why && !this.played && !afterRefusal && jump !== undefined && ratioOf(motion) > DEAD_POINT_RATE * jump) motion = this.playPastJump(joint, (m) => !wild(m) && ratioOf(m) <= DEAD_POINT_RATE * jump) ?? motion;
      if (why) {
        const spun = spinsAlone(motion, why === 'rate' ? Math.min(WILD_RATE, DEAD_POINT_RATE * last!.ratio) : WILD_RATE);
        motion = spun !== null ? this.calmMotion(joint, (m) => deadBy(m) !== null, spun) : null;
        if (!motion && why === 'rate' && !afterRefusal) {
          motion = this.playPastJump(joint, (m) => !wild(m) && ratioOf(m) <= DEAD_POINT_RATE * last!.ratio);
          if (motion) this.drag.jump = last!.ratio;
        }
        if (!motion) {
          if (TRACE) trace({ event: 'stopped', joint, turned, why });
          return stop(turned);
        }
      }
      const ratio = ratioOf(motion);
      const played = this.played;
      const opens = played ? this.playOpened : 0;
      const before = this.snapshot();
      const openBefore = this.loopOpening().most;
      this.stepFrom = { joint, angle: this.jointAngles[joint], state: before, movedBy: this.movedBy };
      const hasMoved = Math.abs(turned) > 1e-12 || underWay;
      const wasClosed = !played && openBefore <= DEAD_POINT_GAP;
      const asFound = motion;
      if (!halved) step1 = { motion, played, stepByTiers: this.stepByTiers, gripped: this.gripped, endHeld: [...this.endHeld], endSlack: this.endSlack };
      halved = false;
      if (!played) motion = this.motionHalfway(joint, motion, step) ?? motion;
      // How far each joint should turn in the step, and how far it has. Not a resting body's.
      const predicted = this.mech.joints.map((j, k) => (j.kind === 'revolute' && !resting.has(j.bodyA) && !resting.has(j.bodyB) ? this.jointRate(motion, k) * step : 0));
      const largest = Math.max(...predicted.map(Math.abs));
      const taken = motion;
      const take = () => {
        const gap = this.advance(taken, step, joint);
        // So too after an exact motion whose loops, within their play, leave those rows further off than they may
        // be: the 8258 Crane Truck's upper boom hangs on two beams whose pins lie half an LDU apart, and what the
        // two couldn't close, 0.008 LDU, was shared out into the hook's string, until it stopped the boom at a fifth
        // of the way.
        if (this.options.loopPlay && !(this.triesLeft !== null && gap > PLAY) && (played || this.firmOpening() > DEAD_POINT_GAP)) this.closeFirmRows(joint);
        const off = this.mech.joints.flatMap((j, k) => (checked(j, k) && Math.abs(this.jointAngles[k] - before.jointAngles[k] - predicted[k]) > DEAD_POINT * largest ? [k] : []));
        // From right beside a linkage's furthest reach, its links slow down within the least step there is: all
        // that stray fall short of their way, and none turns against it. That is no flip, if the loops close.
        const slowed = wasClosed && Math.abs(step) / 2 < LEAST_TURN_STEP && gap <= DEAD_POINT_GAP && off.every((k) => {
          const went = this.jointAngles[k] - before.jointAngles[k];
          return went * predicted[k] >= 0 && Math.abs(went) <= Math.abs(predicted[k]);
        });
        const strayed = slowed ? [] : off;
        // With loopPlay, a step taken on play is judged by the budgets, and other joints may stray:
        // its motion keeps the loops only to first order by design, so closing them always turns
        // some joints off where it had them going, and a linkage that flips opens its loops far past
        // any budget. But the dragged joint itself must turn at least half the step the way it's
        // turned: closing the loops may undo its turn, and then nothing turned (the 8272
        // Snowmobile's ski, whose joint turned 1e-14 radians a step while the loops closed exactly
        // and six other joints moved). Turned further than asked, it went, as near a dead point (a
        // parallelogram with a link too long, coming back from as far as its play took it).
        // So too a step from where the last step on play left the loops open: closing them turns
        // joints off where it had them going too (the 956 Auto Chassis's steering, taken a step
        // past its dead point on play, couldn't come back).
        const ownTurnLost = checked(this.mech.joints[joint], joint) && (this.jointAngles[joint] - before.jointAngles[joint]) * Math.sign(step) < Math.abs(step) / 2;
        // The last step counts only where it ended where this one starts: a drag before this one,
        // ended on play, says nothing of the loops here.
        const fromPlay = this.options.loopPlay && (played || (last?.played === true && last.angles.every((x, k) => x === before.jointAngles[k])));
        // But not a joint left more than PLAY_STRAY off its way: a linkage flipped, not play.
        const flipped = strayed.some((k) => Math.abs(this.jointAngles[k] - before.jointAngles[k] - predicted[k]) > PLAY_STRAY);
        const refused = (this.options.loopPlay ? !this.withinPlay() : gap > (played ? PLAY : DEAD_POINT_GAP)) || (strayed.length > 0 && !(fromPlay && !ownTurnLost && !flipped));
        return { gap, strayed, ownTurnLost, refused };
      };
      let took = take();
      // Closing the loops may roll the model for a hair, to keep two springs a hair stiller: the 42115
      // Lamborghini Sián by 1 LDU to mend a gap of 3e-4 LDU as its rear arm p860 turned by 0.0075 radian, and its
      // drive shafts, 0.036 radian off their way, had the step refused. So a step refused is closed again with
      // the model rolled and slid as little as it can be, unless it turns a wheel on the ground. Not closed so
      // at once: it turned the 42069 Extreme Adventure's sprockets as its knob steered them where it stands,
      // and stopped the 8880 Super Car's arm p113 at 0.14 of 0.2 radian.
      const onWheel = this.contactTreads.some((i) => [this.mech.joints[joint].bodyA, this.mech.joints[joint].bodyB].includes(this.mech.treads[i].body));
      // Nor in a motor's frame (see triesLeft) where the loops stand open: rolling closes no loop.
      const rolled = this.triesLeft === null || took.gap <= DEAD_POINT_GAP;
      if (took.refused && rolled && !played && !onWheel && this.contactTreads.length && Math.abs(step) <= MAX_TURN_STEP + 1e-12) {
        this.restore(before);
        this.closingRollsLeast = true;
        try {
          const again = take();
          if (TRACE) trace({ event: 'closed again', joint, turned, refused: again.refused });
          if (!again.refused) took = again;
        } finally {
          this.closingRollsLeast = false;
        }
      }
      const { gap, strayed, ownTurnLost } = took;
      // An exact step from closed loops that leaves them open may have gone past the furthest a linkage
      // reaches. A smaller one that leaves them closed is taken for it, so the turn ends at that reach, not a
      // step past it: the 42076 Hovercraft's ramp, its links stretched out at 3.566 radians, jumped 4 LDU to
      // 3.578 in steps of 1 degree, and in one of 21 degrees went on to 3.699, its loops 0.11 LDU apart. Where
      // none does, the parts don't quite fit, and the step stands. Not before the drag has moved, as for a
      // collision (below): begun with a shorter step, the 42124 Off-Road Buggy's steering, which meets a part in
      // its first whole one, crept 0.11 radian past it and came back 3.9 LDU out.
      const overreached = !took.refused && wasClosed && this.loopOpening().most > DEAD_POINT_GAP;
      if (overreached && hasMoved && Math.abs(step) <= MAX_TURN_STEP + 1e-12) {
        const after = this.stepState();
        let fits = 0;
        for (let s = Math.abs(step) / 2; !fits && s >= LEAST_TURN_STEP; s /= 2) {
          this.restore(before);
          this.advance(taken, Math.sign(step) * s, joint);
          if (this.loopOpening().most <= DEAD_POINT_GAP) fits = s;
        }
        // Come this near by smaller steps, the least one stands.
        if (!fits && smaller && Math.abs(step) > LEAST_TURN_STEP + 1e-12) fits = LEAST_TURN_STEP;
        if (fits) {
          if (TRACE) trace({ event: 'undone', joint, turned, why: 'past its reach', fits });
          this.restore(before);
          ahead = motion;
          most = fits;
          smaller = true;
          if (this.piece) this.piece.most = most;
          continue;
        }
        this.restoreStepState(after);
      }
      if (took.refused || (overreached && Math.abs(step) > MAX_TURN_STEP + 1e-12)) {
        if (TRACE) trace({ event: 'refused', joint, turned, played, gap, strayed: strayed.length, ownTurnLost });
        this.restore(before);
        this.refusedAt = Math.abs(step);
        // Said to be a dead point only in the least steps there are, or the second time, when the motor has asked
        // again with fresh holds: until then the next frame looks on.
        if (this.outOfTries(step)) return this.triesLeft! < -1 || Math.abs(step) <= LEAST_TURN_STEP * (1 + 1e-6) ? stop(turned) : turned;
        if (smaller) afterRefusal = true;
        // A bigger step than usual (a motor's) may just be too big to follow: taken in the usual
        // steps, it may go. Only those can tell a dead point, and only those say anything by the
        // joints that stray, so it is taken so before the rules below. Taken after them, a motor's
        // frame that spanned the dead point of the 851's three-point hitch strayed, the strayed
        // joints' bodies (4, 5 and 6) were held for the rest of its Play, and the hitch went on past
        // the dead point another way, swinging p245 and p309, which stay (27 and 122 LDU; one Play in
        // two with frames of uneven length, 2026-12-17).
        if (Math.abs(step) > MAX_TURN_STEP + 1e-12) {
          const done = this.turnJointPlain(joint, step, allowed, MAX_TURN_STEP);
          turned += done;
          if (Math.abs(done - step) > 1e-12) return turned;
          continue;
        }
        // Each strayed joint in the tree is held by holding the body it carries.
        const strays = () => {
          const carried = (k: number) => (this.parentJoint[this.mech.joints[k].bodyB] === k ? this.mech.joints[k].bodyB : this.mech.joints[k].bodyA);
          return strayed.filter((k) => k !== joint && this.inTree(k)).map(carried).filter((b) => !this.drag.held.has(b) && b !== this.drag.turning!.grabbed);
        };
        // In a motor's frame (see triesLeft), where every joint that strayed was to stand still, it was closing the
        // loops that turned them, and a smaller step is refused for it too: they are held, for that as well, before the
        // frame's one more try goes on anything else. The 9396's rotors, loose in their gears while its lever p253 tilts
        // the blades, were turned by up to 45 degrees in every step from some angles of the main rotor, both ways, and
        // Play stopped there, "it's jammed" (gate 764). A drag, with all the tries it takes, comes to that below.
        if (this.triesLeft !== null && this.options.leastMotion && this.drag.turning?.joint === joint && !played && strayed.length && strayed.every((k) => Math.abs(predicted[k]) <= STRAY_STILL * largest)) {
          const bodies = strays();
          for (const b of bodies) this.drag.held.add(b);
          if (bodies.length && this.jointMotion(joint, false)) {
            strayHeld.push(...bodies);
            continue;
          }
          for (const b of bodies) this.drag.held.delete(b);
        }
        // Least motion: a step that kept the tyres from scrubbing (see chooseMotion) may have
        // held only to first order (the 42037 Formula Off-Roader's front tyre, neither rolling
        // nor scrubbing); the drag goes on without that preference.
        if (this.options.leastMotion && this.drag.turning?.joint === joint && this.gripped && this.drag.grip) {
          this.drag.grip = false;
          if (this.jointMotion(joint)) continue;
        }
        // Least motion: joints that strayed from where the step had them going may have moved
        // only to first order, in a linkage that fits only as it is (the 42062 Container Yard's
        // spreader, whose linkage the turning tier would turn back, to keep it level, though it
        // lies flat). Held for the rest of the drag, the drag may go on another way; if it
        // can't, they're let go, and it's a dead point after all.
        if (this.options.leastMotion && this.drag.turning?.joint === joint && !played && !(smaller && this.triesLeft !== null)) {
          const bodies = strays();
          for (const b of bodies) this.drag.held.add(b);
          // An exact motion only: else play took the turn on past the dead point (the 956 Auto
          // Chassis's steering, a step past where its linkage nearly locks, then couldn't come back).
          // In a motor's frame (see triesLeft), not where the holds leave the motion as it was: the same step is
          // refused again, at the same cost (the 8258's winch, each step eight times in a frame).
          const next = bodies.length ? this.jointMotion(joint, false) : null;
          if (next && (this.triesLeft === null || next.some((x, k) => Math.abs(x - asFound[k]) > 1e-6))) {
            strayHeld.push(...bodies);
            continue;
          }
          for (const b of bodies) this.drag.held.delete(b);
        }
        // Refused from closed loops, an exact step may only be too big: near a linkage's furthest reach its
        // links turn ever faster, and a whole step's way bends off the one its start gives, back as well as on.
        // Tried again at half the size. The same ramp, turned to its end, could not be turned back at all.
        // Before the drag has moved, only where the refused step's loops closed (see `overreached`), and only
        // once nothing else let it go (see `creeps`).
        const first = wasClosed && !hasMoved && gap <= DEAD_POINT_GAP;
        if (first && this.creeps === 'no') this.creeps = 'asked';
        if (wasClosed && most / 2 >= LEAST_TURN_STEP && (hasMoved || (first && this.creeps === 'may'))) {
          for (const b of strayHeld) this.drag.held.delete(b);
          strayHeld = [];
          // In a motor's frame a quarter: each refused step costs as much as several that go.
          most = !this.hurried() ? Math.min(most, Math.abs(step)) / 2 : Math.max(Math.min(most, Math.abs(step)) / 4, LEAST_TURN_STEP);
          smaller = afterRefusal = true;
          if (this.piece) this.piece.most = most;
          continue;
        }
        // A step on play refused with slides held at their ends, where without them the joint
        // has an exact motion: they hold it at the end of its travel, not at a dead point (the
        // 42124 Off-Road Buggy's front suspension, its shock absorber at an end).
        if (played && heldAtAnEnd()) {
          this.endReached = true;
          break;
        }
        return stop(turned);
      }
      // A step that left a slide past an end of its travel that its motion didn't push past it
      // (closing the loops did, to second order: the 9397's plough, 3.5×10⁻⁴ LDU): undone, the
      // slide held for the rest of the turn, and the step taken again (decision 192). A slide held
      // and still past its end stops the turn, as any end of travel does.
      // Only slides the step's own motion didn't push out: a slide it pushes past an end has
      // reached the end of its travel, and the step is refused below as any end is (atLimit, by
      // `allowed`). Held instead, the step was taken again with it held, and the joint went on by
      // another motion: eight suspensions whose shock absorbers had stopped them at an end turned
      // on to a dead point or a jam, and the 42037 Formula Off-Roader's came back 62 LDU off.
      const pushedOut = (j: number) => {
        const { range } = this.mech.joints[j];
        const row = this.slideRow(this.mech.joints[j]);
        let rate = row.dotDense(motion);
        rate *= Math.sign(step);
        const offset = this.slideOffset(j);
        return (offset > range![1] && rate > EPSILON) || (offset < range![0] && rate < -EPSILON);
      };
      // A slide the step's motion carried past an end within END_CLOSE, which closing the loops left past
      // it all the same: the end holds as it would have without the slack, the step undone and made
      // again with the slide held at its end (see pushedPastEnds).
      const overEnd = this.endSlack > 0 ? this.slidesPastEnds().filter((j) => !this.endHeld.has(j) && pushedOut(j)) : [];
      if (overEnd.length) {
        if (TRACE) trace({ event: 'undone', joint, turned, why: 'slide past its end, closed' });
        this.restore(before);
        this.endSlack = 0;
        ahead = null;
        continue;
      }
      const past = this.slidesPastEnds().filter((j) => !this.endHeld.has(j) && !pushedOut(j));
      if (past.length) {
        if (TRACE) trace({ event: 'undone', joint, turned, why: 'slide past its end' });
        this.restore(before);
        for (const j of past) this.turnHeld.add(j);
        ahead = null;
        continue;
      }
      // Nor past the end of a train's track (see src/track.ts): a buffer is a dead point, so
      // a motor turns back there.
      const notAllowed = allowed !== undefined && !allowed();
      if (notAllowed || this.pastBuffer()) {
        if (notAllowed) this.refusedMotion = { joint, way: Math.sign(angle), motion };
        // A step refused by `allowed`, once the drag has moved, closes on what it met or on the end of
        // its travel: undone and tried again at half the size, then half that (see `closing`), down to
        // LEAST_TURN_STEP or less, whatever the step's own size, so that a part stops at what it meets and not up to a step short of it (a
        // door closing onto its frame, a motor turning to its stop). The smallest step refused ends the
        // turn. Before the drag has moved only last of all (see turnPastGrazes), and then too by halves
        // that stay inside the step refused: halved from 0 and gone on with in small steps, five ways crept
        // out by a path the way back, in whole steps, did not retrace (the 42124's steering, 0.08 rad out
        // and 9.74 LDU off; the orchestrator's ruling (A) of 2026-12-09, which decision 772 replaces).
        // The step's own motion takes the smaller step: put back where that motion was found, with
        // nothing else changed, the search would find it again (the 8110's steering met its stop in
        // 9 tries of about 1.3 s each).
        const moved = Math.abs(turned) > 1e-12 || underWay;
        // (Not in a motor's frame, which goes on from an end where the control has an exact way on, with the slide held:
        // the 42037's rear arm, past 2 degrees down, to the contact at 8.5. See below for the way on it has not.)
        const passed = !notAllowed || this.triesLeft !== null ? null : this.endPassed();
        this.endRefused = passed !== null;
        const hanging = notAllowed && turned === 0 && meetsHanging(this);
        if (notAllowed && (moved || this.closesFirst) && most > LEAST_TURN_STEP * (1 + 1e-6) && !this.outOfTries(step)) {
          if (TRACE) trace({ event: 'undone', joint, turned, step, why: 'not allowed', met: this.met?.() ?? this.atLimit() });
          this.restore(before);
          this.refusedAt = Math.abs(step);
          // On a working set, not: closed on, the turn ends short, and is worked in full (see turnJointSet).
          if (this.wsActive && this.triesLeft === null) break;
          ahead = motion;
          closeOn(Math.abs(step), passed?.() ?? null);
          halved = true;
          if (this.piece) this.piece.most = most;
          continue;
        }
        // Otherwise, as before: a step after which another joint would turn wild is undone and
        // halved, as below, before a collision may end the turn (decision 442): its motion went where
        // the drag's holds didn't mean it to go, and a smaller step, with the strayed bodies held, may
        // go as the turn meant. On the 42022 Hot Rod, standing on a front tyre since it settles, the
        // first step of each way swung the knuckle's free arm (j28) and carried the steering link p61
        // 13.65 LDU into p200; stopped there, the steering turned 0 one way and could not come back the
        // other, where a smaller step held the arm and steered.
        // An exact motion only: one found on play here is the play's, not the step's (the 8261's
        // trailing arm, whose motion past its stop is all play, went a hair further on play and
        // came back 1.34 LDU out).
        this.gripped = false;
        const next = notAllowed ? this.jointMotion(joint, false) : null;
        if (next && wild(next) && most / 2 >= LEAST_TURN_STEP && !(this.triesLeft !== null && this.triesLeft < 0)) {
          if (TRACE) trace({ event: 'undone', joint, turned, why: 'wild ahead, met' });
          this.restore(before);
          ahead = null;
          most /= 2;
          if (this.piece) this.piece.most = most;
          continue;
        }
        if (TRACE) trace({ event: 'stopped', joint, turned, step, why: notAllowed ? 'not allowed' : 'past a buffer', met: this.met?.() ?? this.atLimit() });
        this.restore(before);
        if (!notAllowed) this.deadPoint = { joint, way: Math.sign(angle), angles: this.jointAngles.slice(), hurried: false };
        else if (turned === 0) refused(step1!, closing || this.triesLeft !== null ? null : { size: Math.abs(step), toEnd: passed?.() ?? null, hanging });
        break;
      }
      if (TRACE && played) trace({ event: 'played', joint });
      if (played) this.onPlay += Math.abs(step);
      this.stepped = { motion, opens };
      turned += step;
      strayHeld = [];
      this.endSlack = END_CLOSE;
      const lastStep = this.lastStep;
      const ran = lastStep && !lastStep.played && lastStep.joint === joint && lastStep.way === Math.sign(angle) && before.jointAngles.every((a, k) => a === lastStep.angles[k]) ? lastStep.exact + 1 : 1;
      this.lastStep = { joint, way: Math.sign(angle), angles: this.jointAngles.slice(), ratio, played, exact: played ? 0 : ran, rates: this.mech.joints.map((_, k) => this.jointRate(motion!, k)) };
      this.noteOpener(joint, openBefore, played);
      // A step after which the joint has no motion, or another joint would turn wild, has gone
      // into a jam that no step can leave, back the way it came or on: those stops are the same
      // both ways. It is undone, and the drag stops before it, as a hand on the real model never
      // ends in a pose it can't leave (the 8826 ATX Sport Cycle's steering went one step, then
      // couldn't be turned back; decision 84 of 2026-11-15). The motion found is the next step's.
      this.gripped = false;
      ahead = this.jointMotion(joint, !toItsEnd);
      // Brought to a slide's end, where the turn ends whatever goes on from there: with the slide held at it and no exact
      // way on, it stands, and a way on by play is not looked for (90 to 230 ms on the 42000 and the 42077).
      if (!ahead && toItsEnd) {
        if (this.endHeld.size) {
          this.endReached = true;
          break;
        }
        this.gripped = false;
        ahead = this.jointMotion(joint);
      }
      // The step reached the end of the joint's travel (see blockedByEnds): it stands, and the
      // turn ends there.
      if (!ahead && this.blockedByEnds) {
        this.endReached = true;
        break;
      }
      if (!ahead && this.drag.turning?.joint === joint) {
        this.holdWhatTheDragDoesntNeed(this.drag.turning.grabbed, () => this.jointMotion(joint) !== null, joint);
        this.gripped = false;
        ahead = this.jointMotion(joint);
      }
      const found = ahead !== null;
      if (ahead && wild(ahead)) {
        const spun = spinsAlone(ahead);
        ahead = spun !== null ? this.calmMotion(joint, wild, spun) : null;
      }
      if (!ahead) {
        if (TRACE) trace({ event: 'undone', joint, turned, why: found ? 'wild ahead' : 'no motion ahead' });
        this.restore(before);
        this.lastStep = lastStep;
        turned -= step;
        ahead = null;
        // A smaller step may leave it a way to go on (the 42082's steering, whose first whole
        // step from where it was built jammed).
        if (most / 2 >= LEAST_TURN_STEP && !this.outOfTries(step)) {
          most /= 2;
          if (this.piece) this.piece.most = most;
          continue;
        }
        return stop(turned);
      }
      // Closing on a contact: a step taken is followed by one half its size, down to the least, and
      // the turn ends there, inside the step that was refused, at what it met. Not on in steps of
      // the smaller size: they may pass where the refused step met something by another path, one the
      // way back in whole steps does not take (as a push did, halved the same way: the 8002's back
      // leg went on 0.15 rad past its stop, a free axle turned 122 degrees and was left there).
      if (closing) {
        const left = grows ? grows.size - Math.abs(turned - grows.from) : most; // to where the step was refused
        if (toItsEnd || left <= (grows?.least ?? LEAST_TURN_STEP) * (1 + 1e-6)) {
          if (TRACE) trace({ event: 'stopped', joint, turned, why: 'met' });
          break;
        }
        most = grows ? Math.min(2 * most, left - grows.least) : most / 2;
        if (this.piece) this.piece.most = most;
      } else if (smaller && this.hurried()) {
        // A motor's frame goes a few steps on after a refused one, no bigger; the next frame looks on.
        if (++onAfter >= 4 && Math.abs(angle - turned) > 1e-12) {
          [this.triesLeft, this.triesEndedAt] = [-1, 8 * most];
          break;
        }
      } else if (smaller) {
        most = Math.min(mostAtFirst, 2 * most);
        smaller = most < mostAtFirst;
        afterRefusal &&= smaller;
        if (this.piece) this.piece.most = smaller ? most : pieceAtFirst;
      }
    }
    if (ahead) keep(ahead);
    return turned;
  }

  // Whether a train has gone past the end of its track (see src/track.ts).
  pastBuffer(): boolean {
    return this.mech.track?.pastBuffer(this.mech.riders!.map((r, i) => [i, r.center.clone().applyMatrix4(this.poses[r.body])]), this.poses[0]) ?? false;
  }

  // Where the motion found to turn `joint` is a dead point's (`dead`: see turnJointNearOrigin) because
  // one part spins wildly, alone, or the model rolls wildly on its wheels (see spinsAlone), another
  // chosen with the coarser cut (see OPEN_LOOP_TOLERANCE), or null if that is a dead point's too. The 42004
  // Mini Backhoe's boom has a long pin (p165) free to spin in its three holes. Its spin seemed to turn
  // other pins by 1.4e-4 of its own turn, most likely as the loops stood up to 4.7e-4 LDU open, and so
  // it was spun 46,000 times as fast as the knob to undo what the knob must turn there: a dead point,
  // both ways, where the real boom swings on.
  // Where the coarser cut doesn't leave the spin out, `spun`, the part that spins (-1: none), is held still in what
  // carries it and the motion chosen again. The 42113 Osprey's nacelle and its link hang on a small
  // connector (p1559) whose two hinges are a hair out of line. Spun 3,664 times as fast as the motor, it
  // shifted them enough for a friction pin to stand still, and the nacelles stopped 1.3 degrees up. On
  // the way back its twin was spun 10 times as fast, a jump in the rates, and they stopped again.
  private calmMotion(joint: number, dead: (motion: number[]) => boolean, spun: number): number[] | null {
    // On play there is no exact motion, and one not chosen by the tiers has no cut.
    if (this.played || !this.stepByTiers) return null;
    const search = this.lastSearch;
    this.openLoopCut = true;
    this.gripped = false;
    try {
      const motion = this.jointMotion(joint, false);
      if (motion && !dead(motion)) return motion;
      if (spun < 0) return null; // the model's wheels
      const carried = this.parentJoint[spun];
      if (carried < 0 || carried === joint) return null;
      this.openLoopCut = false;
      this.gripped = false;
      this.spinHeld = carried;
      const still = this.jointMotion(joint, false);
      return still && !dead(still) ? still : null;
    } finally {
      // Never taken for the usual search's answer.
      this.openLoopCut = false;
      this.spinHeld = -1;
      this.lastSearch = search;
    }
  }
  // An exact motion that turns the joint with a coarser cut for the free motions (LOCKED_CUTS), or null; one
  // found, the cut stays for the rest of the drag. For a step that would go on play where the last was exact:
  // the 8258 Crane Truck's upper boom hangs on two L-beams side by side, read half an LDU apart, and past a
  // fifth of its way up they tied it. On play the boom went down as the motor drove it up, and two shafts in
  // the truck came 1 LDU apart.
  private motionPastLock(joint: number, goesOn: (motion: number[]) => boolean): number[] | null {
    if (this.drag.turning?.joint !== joint || this.drag.choosingHolds) return null;
    const flags = [this.played, this.stepByTiers, this.gripped, this.lastSearch] as const;
    const was = this.drag.cut;
    for (const cut of LOCKED_CUTS) {
      if (cut <= (was ?? RANK_TOLERANCE)) continue;
      this.drag.cut = cut;
      this.lastSearch = null;
      this.gripped = false;
      const motion = this.jointMotion(joint, false);
      if (motion && goesOn(motion)) {
        this.drag.pastLock = true;
        return motion;
      }
    }
    this.drag.cut = was;
    [this.played, this.stepByTiers, this.gripped, this.lastSearch] = flags;
    return null;
  }
  // Where the exact motion found to turn a joint jumps to other joints (a jump in the rates, see deadBy in
  // turnJointNearOrigin), one on play that goes on as the last step went, or null. The 42122 Jeep Wrangler's
  // steering linkage fits exactly only as built: a step of 0.02 radian or less left its own motion just
  // blocked, and the only exact one swung the front axle's hinges 6.5 times as fast as the gear. Dragged so
  // slowly it stopped after one step, where in steps of 0.03, that motion lost too, it steers on play.
  // Not once the drag has moved a spring: a suspension arm so taken on is somewhere its springs don't bring it
  // back from. The same Jeep's shock absorber p198, dragged and let go, stayed 4.80 LDU out, where it had
  // stopped at 0.12 and come home.
  private playPastJump(joint: number, goesOn: (motion: number[]) => boolean): number[] | null {
    if (!this.options.loopPlay || this.drag.turning?.joint !== joint) return null;
    const from = this.drag.springsFrom;
    if (from && this.springsAt().some((x, i) => Math.abs(x - from[i]) > SPRUNG)) return null;
    const flags = [this.played, this.stepByTiers, this.gripped] as const;
    this.playFirst = true;
    try {
      const motion = this.jointMotion(joint);
      if (motion && this.played && goesOn(motion)) return motion;
    } finally {
      this.playFirst = false;
    }
    [this.played, this.stepByTiers, this.gripped] = flags;
    return null;
  }
  // How far along its travel each spring's slide stands, in LDU.
  private springsAt(): number[] {
    return this.mech.joints.flatMap((j, i) => (j.kind === 'slide' && j.spring ? [this.slideOffset(i)] : []));
  }
  private playFirst = false; // a motion on play is looked for though there is an exact one (see playPastJump)
  private openLoopCut = false;
  private closingRollsLeast = false; // closing the loops rolls the model as little as it can, first of all (see turnJointNearOrigin)
  // Where the suspension's motions freeMotionsApart last found hold a mix that is the model rolling (see notRolling):
  // its suspension's motions without that (see rocksInstead), else null.
  private rocking: (() => number[][]) | null = null;
  private travelRows: number[][] = []; // the tyres' travel, in the tree basis, as freeMotionsApart last found it
  private spinHeld = -1; // the joint a part that spun wildly turns on, held still as a motion is chosen again (see calmMotion)

  // Whether the last turn of `joint` stopped at a dead point (see turnJoint), and nothing has
  // moved since.
  atDeadPoint(joint: number): boolean {
    const dead = this.deadPoint;
    return dead !== null && dead.joint === joint && this.jointAngles.every((a, k) => a === dead.angles[k]);
  }

  // Where everything is, so it can be put back (to undo a step).
  snapshot(): KinematicsState {
    const roots = new Map<number, Matrix4>();
    for (const [root, pose] of this.rootPoses) roots.set(root, pose.clone());
    const state = { roots, jointAngles: this.jointAngles.slice(), treadTravel: this.treadTravel.slice(), treadScrub: this.treadScrub.slice(), airHeld: [...this.airHeld], aside: this.aside, openedBy: this.openedBy, rested: this.rested };
    Kinematics.madeBy.set(state, this);
    return state;
  }
  // Which solver each state was taken from (see restore).
  private static madeBy = new WeakMap<KinematicsState, Kinematics>();

  // Everything where it was in `state`, the air-held slides too: a drive drops a slide at its end
  // and holds it there (see driveSlides), and a restore that kept that hold, the slide back where
  // it was, closed every later step's loops towards the end (the 8049's lever, turned back after
  // a drive and a restore, turned 0 of -0.52 rad). A state taken from another reading of the same
  // parts (before a pin or a clutch was freed, or a ring slid) has that reading's bodies and joints,
  // numbered otherwise: it is taken by the parts (see poseAsRead). By its numbers, a joint the other
  // reading didn't have came out as NaN (the 42052's motor by hand, once its clutch gear had slipped).
  restore(state: KinematicsState) {
    // Put back, the model is no longer where a turn under way left it (see moving).
    this.moving = null;
    const from = Kinematics.madeBy.get(state);
    if (from && from.mech !== this.mech && from.mech.bodyOf.length === this.mech.bodyOf.length) {
      this.poseAsRead(from.mech, from.posesIn(state), state.jointAngles);
      this.openedBy = -1;
      const was = new Map(from.mech.treads.map((t, i) => [t.part, i]));
      this.mech.treads.forEach((t, i) => {
        this.treadTravel[i] = state.treadTravel[was.get(t.part) ?? -1] ?? 0;
        this.treadScrub[i] = state.treadScrub[was.get(t.part) ?? -1] ?? 0;
      });
      if (state.airHeld) {
        const held = new Map(state.airHeld);
        this.airHeld = new Map(this.jointsAsRead(from.mech).flatMap((j, k): [number, number][] => (j && held.has(j.joint) ? [[k, j.sign * held.get(j.joint)!]] : [])));
      }
      this.onRestore?.();
      return;
    }
    for (const [root, pose] of state.roots) this.rootPoses.set(root, pose.clone());
    this.jointAngles = state.jointAngles.slice();
    this.treadTravel = state.treadTravel.slice();
    this.treadScrub = state.treadScrub.slice();
    if (state.airHeld) this.airHeld = new Map(state.airHeld);
    this.aside = state.aside ?? NONE_ASIDE;
    this.openedBy = state.openedBy ?? -1;
    this.rested = state.rested ?? null;
    this.stood = state.jointAngles;
    this.updatePoses();
    this.onRestore?.();
  }

  // Whether a push of `body` goes by least motion (see Options.leastPush): its holds were
  // chosen as a drag that turns the joint it hangs on (see holdWhatTheDragDoesntNeed).
  pushesByTiers(body: number): boolean {
    return this.options.leastPush && this.options.leastMotion && this.drag.turning?.grabbed === body && this.parentLink(body)?.joint === this.drag.turning.joint;
  }

  // One step of a push by least motion (see Options.leastPush, and pushStep in push.ts for the
  // other way): moves the mechanism so that the point `grab` of `body` (given on the body as
  // built) goes `step` LDU the way `dir` points, by the motion the tiers choose (see leastTiers),
  // with how fast the point goes sideways of `dir` a tier of its own before them, so it goes the
  // way it's pushed where it can. Then `dir` is turned to the way the point went, so steps one
  // after another follow a curve. The step is taken as a drag's step is (see turnJoint): its loops
  // closed by the tiers, and undone if that leaves the joints more than DEAD_POINT_GAP apart or
  // turned well off where the step had them going. Returns 'stuck', with nothing moved, if the
  // point has nowhere to go, or only well off `dir`, or the step was undone; and 'blocked', with
  // the step undone, if `allowed` says no to where it left the model.
  pushStepByTiers(body: number, grab: Vector3, dir: Vector3, step: number, allowed: () => boolean = () => true): 'moved' | 'stuck' | 'blocked' {
    this.stepping++;
    try {
      if (!this.options.workingSet || !this.options.wsPush) return this.pushStepByTiersWhole(body, grab, dir, step, allowed);
      return this.pushStepSet(body, grab, dir, step, allowed);
    } finally {
      this.stepping--;
    }
  }

  // A push step on the drag's working set, as a turn's step (see turnJointSet; step 7 of decision
  // 378, Options.wsPush): the set is made from the push's first two steps in full (the columns they
  // moved, and the ring by tree paths), and the steps after them go on it. A step on the set that
  // doesn't move, plays, changes the holds, or turns a ring column is undone (with the way it aimed)
  // and worked again in full, and the set made afresh. Its aim (see wayOnJoint in push.ts) goes on
  // the set too (see jointMotionForAim). Its motion is searched on the set's wider columns and its
  // loops closed on the set, as a turn's (decision 403). On the 90 functions that push a control,
  // the check took 1,160 seconds and on the set 639 (the 8110 Unimog U400's stabiliser legs 233 to
  // 65, the 42082's cab door 234 to 89, the 42110's function 10 127 to 50); every result the same,
  // 72 records to the last figure, 17 apart only in a rate (at most 2.4e-7), and the 42080's
  // pump, whose push ends five steps later at the end of its travel.
  private pushStepSet(body: number, grab: Vector3, dir: Vector3, step: number, allowed: () => boolean): 'moved' | 'stuck' | 'blocked' {
    const joint = this.drag.turning!.joint;
    // A lone set that the model no longer allows: the push goes on as before.
    const was = this.ws;
    const lone = was?.lone && was.drag === this.drag && was.joint === joint ? was.lone : undefined;
    if (lone && this.wsExcluded(was!)) this.leaveLone(was!);
    // A drag with no set yet: the set kept from an earlier drag of the same control (see keptSets).
    if (!(this.ws && this.ws.drag === this.drag && this.ws.joint === joint)) this.takeKeptSet(joint, true);
    const ws = this.ws;
    const ours = ws !== null && ws.drag === this.drag && ws.joint === joint;
    let leeway: KinematicsState | null = null; // as in turnJointSet
    if (ours && ws!.confirmed && !this.wsExcluded(ws!)) {
      const saved = this.stepState();
      const way = dir.clone();
      this.wsActive = true;
      this.basisSmall = null;
    this.basisCloseSmall = null;
      this.basisSearch = null;
      this.wsOpening = 0;
      this.wsScrub = 0;
      let how: 'moved' | 'stuck' | 'blocked' = 'stuck';
      try {
        how = this.pushStepByTiersWhole(body, grab, dir, step, allowed);
      } finally {
        this.wsActive = false;
        this.basisSmall = null;
    this.basisCloseSmall = null;
        this.basisSearch = null;
      }
      const turned = this.jointAngles[joint] - saved.state.jointAngles[joint];
      const why = how !== 'moved' ? 'short' : this.onPlay > saved.onPlay ? 'played' : !this.sameHolds(saved.drag) ? 'holds' : ws!.gap !== undefined ? (!this.pushed || this.pushed.gap > ws!.gap ? 'gap' : null) : this.ringTurned(ws!, saved.state, Math.max(Math.abs(turned), EPSILON)) ? 'ring' : this.wsLeeway(ws!) ? 'scrub' : null;
      if (why === 'scrub') leeway = this.snapshot();
      if (!why && !this.options.workingSetCompare) {
        this.wsStats.small++;
        this.wsStats.pushSmall++;
        return how;
      }
      if (why) {
        this.wsStats.fallback[why]++;
        this.wsStats.pushBack[why] = (this.wsStats.pushBack[why] ?? 0) + 1;
      }
      const onSet = why ? null : { state: this.snapshot(), opening: this.wsOpening, dir: dir.clone() };
      this.restoreStepState(saved);
      dir.copy(way);
      if (why && ws!.lone) this.leaveLone(ws!);
      if (onSet) {
        // Compare mode: the step in full from the same state is kept, and the set as it was.
        const full = this.pushStepByTiersWhole(body, grab, dir, step, allowed);
        this.wsCompared(ws!, saved.state, onSet, { joint, angle: step, push: true, small: 1, full: full === 'moved' ? 1 : 0, aimApart: onSet.dir.angleTo(dir) });
        this.wsStats.small++;
        this.wsStats.pushSmall++;
        return full;
      }
    }
    const before = this.snapshot();
    const how = this.pushStepByTiersWhole(body, grab, dir, step, allowed);
    this.wsStats.pushFull++;
    if (lone && this.backToLone(lone, joint)) return how;
    if (how === 'moved') {
      const turned = this.jointAngles[joint] - before.jointAngles[joint];
      if (leeway && this.sameStep(leeway, turned)) {
        ws!.scrubs = true;
        return how;
      }
      this.ws = this.setFromPush(this.makeWorkingSet(joint, before, Math.max(Math.abs(turned), EPSILON), ours && !ws!.confirmed ? ws!.w : null, this.pushed && this.columnsMovedBy((this.pushed as { motion: number[] }).motion)));
      this.keepSet();
    }
    return how;
  }

  // A push's set, made from the last step's motion (`pushed`): what that moved, not what the step did.
  // Closing the loops of the whole model spreads a hair over all of it: of the 8110 Unimog's 728 columns
  // a push on an axle moves some 40 and the set held 720, so its steps on the set took 3 s, as in
  // full. The loops are closed on what the motion moves alone; the ring, which nothing on the set moves then,
  // says no more whether its neighbours had to: how far apart the step leaves the loops does (`gap`).
  private setFromPush(ws: Kinematics['ws']): Kinematics['ws'] {
    if (!ws || !this.pushed) return ws;
    ws.columns = new Set(ws.w);
    ws.gap = Math.max(DRIVE_GAP, this.pushed.gap);
    if (ws.confirmed) ws.narrow = narrowSearch(ws);
    return ws;
  }

  // A push step's motion on its set: `search` on the set's wide columns (ws.search; decision 403, as the
  // tiers' choice can depend on columns that end up not moving), or on W and its ring alone (`narrow`)
  // where that has chosen the same. Both are asked at the set's 1st, 2nd, 4th, 8th step and so on, and
  // the wide one's motion taken; once they differ, the wide one is asked at every step. Of the 8110's
  // columns the wide search takes 682 to 689, and was most of a step. A push's aim (see
  // jointMotionForAim) is searched so too, with a count of its own. A kept set (see keptSets) keeps both.
  private searchNarrow(what: 'push' | 'aim', search: () => number[] | null): number[] | null {
    const ws = this.wsActive ? this.ws : null;
    if (!ws?.narrow || !ws.search) return search();
    return this.askNarrow(ws.narrow, what, () => this.onNarrow(ws, search), search);
  }

  // A search on the working set's narrow columns.
  private onNarrow(ws: NonNullable<Kinematics['ws']>, search: () => number[] | null): number[] | null {
    const wide = ws.search;
    ws.search = ws.narrow!.columns;
    this.basisSearch = null;
    try {
      return search();
    } finally {
      ws.search = wide;
      this.basisSearch = null;
    }
  }

  // The narrow search's motion, or the wide one's: where it is due to be compared, where the two differed
  // before, or where the narrow one finds none.
  private askNarrow(narrow: NarrowSearch, what: 'push' | 'aim', onNarrow: () => number[] | null, onWide: () => number[] | null): number[] | null {
    const asked = narrow[what];
    if (!asked) return onWide();
    asked.steps++;
    if (asked.steps < asked.next) return onNarrow() ?? onWide();
    asked.next *= 2;
    const small = onNarrow();
    const motion = onWide();
    const most = motion ? Math.max(...motion.map(Math.abs)) : 0;
    if (!motion || !small || motion.some((x, i) => Math.abs(x - small[i]) > 1e-6 * most)) narrow[what] = null;
    return motion;
  }

  // A push step taken with its loops closed on the columns its motion moves (see setFromPush), or on
  // the whole model where that leaves them open. On a set, as the set has it.
  private advanceOnMoved(motion: number[], step: number, joint: number): number {
    if (this.wsActive || !this.options.workingSet || !this.options.wsPush) return this.advance(motion, step, joint);
    const before = this.stepState();
    const w = this.columnsMovedBy(motion);
    const gap = this.onDriveSet({ drag: this.drag, joint, columns: w, ring: new Set(), turned: 0, confirmed: true, w, search: null }, () => this.advance(motion, step, joint));
    if (gap <= DRIVE_GAP) return gap;
    this.restoreStepState(before);
    return this.advance(motion, step, joint);
  }

  // A push step that found an exact motion no step can follow, or only one that goes off the way pushed:
  // the part is turned on its own joint by what takes the point as far, and that takes play where a turn
  // does. The 42076 Hovercraft's roof gear stands on a column with a crank at its foot, so it is pushed,
  // and its linkage moves on its pins' play only: turned, it went half a radian, and pushed, nowhere.
  // A joint that has gone so once is turned by every push after it (`pushTurns`): further out, the exact
  // motion (the truck swinging on its hinge) goes the way pushed again, and, taken in turns with this,
  // left the truck 26 LDU out of place.
  // Not where the step was refused as joints strayed from where it had them going (a dead point): turned
  // on there, the 42049 Mine Loader's yellow lever went 15.7 LDU in a step of 1 and came home 56 out. Nor
  // is a turn kept that takes the point more than twice as far as the push asked.
  private pushTurns = new Set<number>();
  private pushByTurning(body: number, grab: Vector3, dir: Vector3, step: number, allowed: () => boolean, against = false): 'moved' | 'stuck' | 'blocked' {
    const joint = this.drag.turning!.joint;
    if (!this.options.loopPlay || this.mech.joints[joint].kind !== 'revolute') return 'stuck';
    // How far the point goes the way pushed for each radian of the joint.
    const at = grab.clone().applyMatrix4(this.poses[body]);
    const j = this.mech.joints[joint];
    const lever = at.clone().sub(this.nearestOnAxis(joint, at));
    const round = axisOf(j.from, j.to).transformDirection(this.poses[j.bodyA]).cross(lever).multiplyScalar(this.whole(j.bodyB) === this.whole(body) ? 1 : -1);
    const along = round.dot(dir);
    if (lever.length() < 1e-6 || Math.abs(along) < round.length() / 2) return 'stuck';
    const angle = step / along;
    const before = this.snapshot();
    const carried = at.clone().applyMatrix4(this.poses[0].clone().invert());
    let refused = false; // the turn's last step was refused by `allowed`
    const went = this.turnJointPlain(joint, angle, () => {
      refused = !allowed();
      return !refused;
    });
    // Against the frame, where that sinks or rises instead.
    const from = against ? carried.applyMatrix4(this.poses[0]) : at;
    const moved = grab.clone().applyMatrix4(this.poses[body]).sub(from);
    if (TRACE) trace({ event: 'push turned', body, angle, went, along: moved.dot(dir), moved: moved.length() });
    if (Math.abs(went) < Math.abs(angle) / 2 || moved.dot(dir) * Math.sign(step) < moved.length() / 2 || moved.length() > 2 * Math.abs(step)) {
      this.restore(before);
      return refused ? 'blocked' : 'stuck';
    }
    dir.copy(moved.multiplyScalar(Math.sign(step)).normalize());
    if (!against) this.pushTurns.add(joint);
    this.pushed = null;
    return 'moved';
  }

  // `calmly`: a standing model's step on its suspension, on play where that opens next to nothing (see `spare` below).
  private pushStepByTiersWhole(body: number, grab: Vector3, dir: Vector3, step: number, allowed: () => boolean = () => true, calmly = false): 'moved' | 'stuck' | 'blocked' {
    const joint = this.drag.turning!.joint;
    if (this.pushTurns.has(joint)) return this.pushByTurning(body, grab, dir, step, allowed);
    const g = grab.clone().applyMatrix4(this.poses[body]);
    let played = false;
    let offTheWay = false; // the motion found goes off the way pushed
    // A push that moves a standing model on its suspension is measured against the frame, not the ground: pushed up,
    // an arm's end by its wheel stays where it is and the frame sinks, and that counted as off the way pushed, or
    // as spinning the joints wildly for next to no way (the 8448's, 42077's and 42125's arms).
    const sprung = !this.drag.springs && body !== 0 && this.frameOf[body] === 0 && this.standsOnSprings();
    let against = false;
    let spare = false; // such a way on play is there, and the exact one was taken
    let again = false; // the loose pins were let go for a motion on play: it is sought again
    // On a working set, the step's motion is searched on the set's wider columns, and its loops
    // closed on the set (decision 403; see makeWorkingSet).
    const searching = this.wsSearching;
    this.wsSearching = true;
    let motion: number[] | null = null;
    try {
      motion = this.searchNarrow('push', () => this.nearOrigin((toModel) => {
        // The aim's search of the same joint, just before, worked out the same free motions (see lastSearch).
        const inputs = this.options.reuseSearch ? this.searchInputs(joint, false) : null;
        const last = inputs && !this.options.reuseSearchCheck && this.lastSearch && Kinematics.sameInputs(this.lastSearch.on, inputs) ? this.lastSearch : null;
        if (last) {
          [this.scrubNeeded, this.leastScrub, this.slipRows] = last.scrub;
          Kinematics.searchShared.pushed++;
        }
        const basis = last ? last.basis : this.treeBasis();
        const [usual, suspension] = last ? [last.usual, last.suspension] : this.freeMotionsApart();
        const { turning, rateOf, size } = this.measures(joint, basis);
        // How fast the point goes: three rows, one for each way.
        const here = grab.clone().applyMatrix4(this.poses[body]);
        const n = 6 * this.bodyCount;
        const speed = inBasis(
          [0, 1, 2].map((k) => {
            const row = new BodyRow(n);
            addPointVelocity(row, body, here, k, 1);
            return row;
          }),
          basis,
        );
        // And against the frame.
        const under = !sprung ? [] : inBasis(
          [0, 1, 2].map((k) => {
            const row = new BodyRow(n);
            addPointVelocity(row, body, here, k, 1);
            addPointVelocity(row, 0, here, k, -1);
            return row;
          }),
          basis,
        );
        const velocity = (z: number[]) => {
          const [x, y, w] = against ? under : speed;
          return new Vector3(dot(x, z), dot(y, z), dot(w, z));
        };
        const along = (z: number[]) => velocity(z).dot(dir);
        const across = new Vector3(1, 0, 0).cross(dir).lengthSq() > 0.1 ? new Vector3(1, 0, 0).cross(dir).normalize() : new Vector3(0, 1, 0).cross(dir).normalize();
        const across2 = new Vector3().crossVectors(dir, across);
        const sideways: Tier = { cost: (z: number[]) => [velocity(z).dot(across), velocity(z).dot(across2)] };
        const tiers = [sideways, ...this.leastTiers(joint, turning, rateOf, size, basis)];
        const plain = this.chooseMotion(joint, usual, along, size, tiers);
        against = sprung;
        const any = suspension.length ? this.chooseMotion(joint, orthonormalize([...usual, ...suspension]), along, size, tiers) : plain;
        const length = (z: number[]) => Math.hypot(...size(z));
        let z = plain && (!any || length(plain) < SUSPENSION_GAIN * length(any)) ? plain : any;
        // One that began on the suspension goes on so, as a turn does (see jointMotion): the 9392's, taken in turns
        // with rolling the quad bike, went back against its frame.
        if (sprung && this.drag.suspension && any && any !== plain) z = any;
        against &&= z !== plain && suspension.length > 0;
        // chooseMotion keeps the frame still, and the tyres from scrubbing, if any motion that does
        // turns the joint, before the tiers choose: for a push, that may leave the point going well
        // off the way it's pushed (the 8049 Tractor's steering knob, a quarter of the way). Then
        // the tiers choose from every motion.
        const off = (m: number[] | null) => !m || velocity(m).length() < 1e-9 || velocity(m).normalize().dot(dir) < 0.5;
        if (off(z)) z = leastTurning(orthonormalize([...usual, ...suspension]), along, tiers) ?? z;
        // On its suspension, a way that leaves the point where it is against the frame is none: it goes on play.
        if (against && z) this.drag.suspension = true;
        if (sprung && this.drag.suspension && z && off(z)) z = null;
        // Links that fit to a millionth of an LDU leave an exact way that is a hair scaled up: it goes on play where
        // that opens next to nothing and is calmer. The 8810 Cafe Racer's rear arm, pushed on the ground, rolled the
        // motorcycle 31 LDU a step of half an LDU from its third step on; its links open 0.000003 for each LDU without.
        if (sprung && this.drag.suspension && z && this.options.loopPlay) {
          // The frame's turning counts too (see playSprung).
          const turns = (m: number[]) => Math.hypot(length(m), ...turning(m).slice(0, 3));
          const calm = this.playSprung(along, size);
          spare = calm !== null && this.playOpened < DEAD_POINT_GAP;
          if (calm && spare && (calmly || turns(calm) * CALMER < turns(z))) {
            spare = false;
            z = calm;
            against = true;
            played = true;
          }
        }
        // With loopPlay, a push takes play where nothing else goes, as a turn does (see jointMotion).
        if (!z && this.options.loopPlay && !(this.drag.needsScrub && this.scrubNeeded !== null)) {
          if (this.letPinsGo()) {
            again = true;
            return null;
          }
          against = sprung && !!this.drag.suspension;
          z = this.playMotion(along, size, [body]);
          played = z !== null;
        }
        if (!z) {
          if (TRACE) trace({ event: 'push stuck', body, byTiers: true, why: 'no motion' });
          return null;
        }
        // Nowhere to go but well off the way it's pushed.
        const v = velocity(z);
        if (v.length() < 1e-9 || v.clone().normalize().dot(dir) < 0.5) {
          offTheWay = true;
          if (TRACE) trace({ event: 'push stuck', body, byTiers: true, why: 'off the way', along: v.length() > 1e-9 ? v.clone().normalize().dot(dir) : 0, motions: usual.length + suspension.length });
          return null;
        }
        return toModel(fromBasis(z, basis));
      }));
    } finally {
      this.wsSearching = searching;
    }
    if (again) return this.pushStepByTiersWhole(body, grab, dir, step, allowed);
    if (!motion) return offTheWay ? this.pushByTurning(body, grab, dir, step, allowed, against) : 'stuck';
    // One problem: the step's loops are closed by the tiers too (see closeLoops).
    this.stepByTiers = this.options.oneProblem;
    this.played = false;
    const before = this.snapshot();
    const onFrame = g.clone().applyMatrix4(this.poses[0].clone().invert());
    const start = () => (against ? onFrame.clone().applyMatrix4(this.poses[0]) : g); // where the point would be, had it not gone
    const resting = new Set((this.mech.rests ?? []).map((r) => r.body));
    const pins = this.pins ??= this.findPins();
    const couplings = this.couplingBodies ??= new Set(this.mech.roles.flatMap((r, i) => (r === 'coupling' ? [this.mech.bodyOf[i]] : [])));
    const checked = (j: Joint) => j.kind === 'revolute' && !resting.has(j.bodyA) && !resting.has(j.bodyB) && !pins.has(j.bodyA) && !pins.has(j.bodyB) && !couplings.has(j.bodyA) && !couplings.has(j.bodyB);
    const predicted = this.mech.joints.map((j, k) => (j.kind === 'revolute' && !resting.has(j.bodyA) && !resting.has(j.bodyB) ? this.jointRate(motion, k) * step : 0));
    const largest = Math.max(...predicted.map(Math.abs));
    // A joint that gears don't tie to the part pushed, turning more than WILD_RATE drag steps for
    // each LDU of the push: the point pushed hardly moves in the motion chosen (the mechanism is
    // near singular as read), so it stops there, as a drag's step does (see turnJoint). Taken in
    // pieces small enough for a drag's step instead, a push of the 42125 Ferrari 488 GTE's rear
    // wheels, with its suspension's friction pins free, cut one step into 256,000.
    const geared = this.gearedTo(body, true);
    if (this.options.pushWild && this.mech.joints.some((j, k) => k !== joint && checked(j) && !geared.has(j.bodyA) && !geared.has(j.bodyB) && Math.abs(predicted[k]) > WILD_RATE * USUAL_TURN_STEP * Math.abs(step))) {
      if (TRACE) trace({ event: 'push stuck', body, byTiers: true, why: 'wild' });
      return 'stuck';
    }
    // With loopPlay, an exact push step from where the loops are closed is judged as without play:
    // closed again as tightly. Judged by the budgets, the 42032 Front Loader's levers, pushed,
    // let an axle slide 130 LDU out of place. Only a step on play, or one from where play left
    // the loops open, is judged by the budgets.
    const openBefore = this.options.loopPlay && !played && this.loopsOpen();
    const gap = played ? this.advance(motion, step, joint) : this.advanceOnMoved(motion, step, joint);
    this.pushed = played ? null : { motion, gap };
    if (this.options.loopPlay && played) this.closeFirmRows(joint);
    const strayed = this.mech.joints.flatMap((j, k) => (checked(j) && Math.abs(this.jointAngles[k] - before.jointAngles[k] - predicted[k]) > Math.max(DEAD_POINT * largest, NO_TURN) ? [k] : []));
    // A step on play must still move the point pushed at least half the step the way pushed, as a
    // turn's must turn its joint (see turnJoint): closing the loops can undo it, and then nothing
    // the hand pushed moved (the 42055 Bucket Wheel Excavator's battery switch, whose pushes on
    // play left it where it was and moved the model round it 254 LDU).
    const pushLost = played && grab.clone().applyMatrix4(this.poses[body]).sub(start()).dot(dir) * Math.sign(step) < Math.abs(step) / 2;
    if ((this.options.loopPlay && (played || openBefore) ? !this.withinPlay() : gap > DEAD_POINT_GAP) || (strayed.length && !played) || pushLost) {
      if (TRACE) trace({ event: 'push refused', body, gap, strayed: strayed.length });
      this.restore(before);
      // A step that turned a joint more than a drag's step does (MAX_TURN_STEP: a short lever
      // pushed a stud) may just be too big to follow: taken in pieces that don't, each chosen
      // afresh, it may go. All undone if one can't be taken.
      // But first a standing model's on its suspension, on play: links that fit to a millionth of an LDU close again exactly
      // only as the whole model leans. The 8110 Unimog's rear axle, pushed, laid the truck over by 0.4 radian in the
      // closing, and that was refused.
      if (largest <= MAX_TURN_STEP + 1e-12 && spare) return this.pushStepByTiersWhole(body, grab, dir, step, allowed, true);
      if (largest <= MAX_TURN_STEP + 1e-12) return played || strayed.length ? 'stuck' : this.pushByTurning(body, grab, dir, step, allowed, against);
      const pieces = Math.ceil(largest / MAX_TURN_STEP);
      const way = dir.clone();
      for (let i = 0; i < pieces; i++) {
        const how = this.pushStepByTiersWhole(body, grab, dir, step / pieces, allowed);
        if (how !== 'moved') {
          this.restore(before);
          dir.copy(way);
          return how;
        }
      }
      this.pushed = null;
      return 'moved';
    }
    if (!allowed()) {
      this.restore(before);
      return 'blocked';
    }
    const now = grab.clone().applyMatrix4(this.poses[body]).sub(start());
    if (now.length() > 1e-9) dir.copy(now.normalize());
    if (played) this.onPlay += Math.abs(step);
    return 'moved';
  }

  // The motion vector that turns a joint at rate 1 (one radian per unit), with the rest of
  // the mechanism following. If the joint can turn with the frame standing still, it does
  // (turning a steering wheel turns the front axle without rolling the car); otherwise the
  // frame moves too. A tyre on the ground turning on its axle rolls the car, though, rather than,
  // where the suspension lets it, steering its wheel round it with the car standing still (the
  // 8448 Super Car's front wheels, whose steering arms swing on their suspension, there being no
  // springs yet): if it could do that, that way is taken out of the motions it chooses from. Only
  // if that leaves none does it turn with the car standing still, as it may at a moment a steered
  // car can't roll on; and not at all while a drag's holds are being chosen, so that nothing the
  // car needs to roll gets held. Among the motions that qualify, it picks the smallest, measured by how
  // fast the joints turn, and nothing else: measured by how fast the bodies move, it would nudge
  // a linkage nobody asked to move (a bulldozer's bucket arm) against the way the whole model
  // turns, to make that a little smaller, and step after step the linkage would drift; and a
  // body with a position of its own (a crane's hook) moves only as it must, rather than other
  // joints turning (the crane slewing) to spare it. The pulleys a string turns don't count
  // either, for the same reason. Every joint's turning counts, a ball joint's (each way) and a
  // part's turning as it slides on an axle too: otherwise a part free to spin without moving
  // anything else (a steering rack in its round guide, its tie rods on their ball joints) would
  // cost nothing, and could be mixed in any amount, wrecking the loops over a step (the 8448
  // Super Car's steering, once its tyres stood on the ground). Null if the joint can't turn.
  // With `play` false, and with loopPlay, only an exact motion: for a test of whether a control
  // can move at all, before friction pins are freed for it (see playMotion).
  // Null too where its sums meet a value that is not finite (see refuseNotFinite).
  // On a working set, the search is on the set's wider columns (ws.search, see makeWorkingSet).
  jointMotion(joint: number, play = true): number[] | null {
    // Outside a step, a drag on a lone set (see loneGrab) is asked on its set: the press's test of
    // whether the part can move at all.
    // Where the set has no motion for it, the set is left, the drag's holds chosen as today's, and it
    // is asked in full: the set holds what today's holds let give where nothing else can move (the
    // 8810's and 8820's swinging arms, whose shock absorbers the springs held, as a lone grab holds
    // them: on the set the arm could not move, and the push stopped with "no motion").
    const ws = this.ws;
    if (ws?.lone && !this.wsActive && this.stepping === 0 && ws.drag === this.drag && ws.joint === joint && !this.wsExcluded(ws)) {
      const onSet = this.onSet(() => this.jointMotionAll(joint, play));
      if (onSet !== null) return onSet;
      this.leaveLone(ws);
    }
    return this.jointMotionAll(joint, play);
  }

  // Whether each of the joints has an exact motion at all: jointMotion(joint, false) !== null, without
  // choosing one, which is most of that call, and with the free motions worked out once for them all. With
  // nothing dragged or held and no tyre on the ground, what is chosen among the free motions can't be
  // refused: the smallest mix that turns the joint is there wherever some free motion turns it (judged as
  // smallestTurning judges it). Anything else is asked in full.
  turnExactly(joints: number[]): boolean[] {
    const inFull = () => joints.map((j) => this.jointMotion(j, false) !== null);
    const d = this.drag;
    if (!joints.length || d.turning || d.held.size || d.heldToFrame.size || d.heldJoints.size || d.wormJoints.size || d.choosingHolds || this.contactTreads.length || this.turnWay !== 0 || this.spinHeld >= 0) return inFull();
    try {
      return this.nearOrigin(() => {
        const basis = this.treeBasis();
        const [usual, suspension] = this.freeMotionsApart();
        const all = orthonormalize([...usual, ...suspension]);
        return joints.map((joint) => {
          const { rate, size } = this.measures(joint, basis);
          const scale = Math.max(0, ...all.map((z) => size(z).reduce((sum, x) => sum + x * x, 0)));
          return scale > 0 && all.reduce((sum, z) => sum + rate(z) ** 2, 0) >= EPSILON * scale;
        });
      });
    } catch (err) {
      if (!(err instanceof NotFinite)) throw err;
      return inFull();
    }
  }

  private jointMotionAll(joint: number, play: boolean): number[] | null {
    this.syncHeldColumns();
    const searching = this.wsSearching;
    this.wsSearching = true;
    try {
      let motion = this.jointMotionWhole(joint, play);
      if (this.heldChosenNow) {
        this.heldChosenNow = false;
        this.syncHeldColumns();
        motion = this.jointMotionWhole(joint, play);
      }
      return this.letGoForScrub(joint, play, motion);
    } catch (err) {
      if (!(err instanceof NotFinite)) throw err;
      this.refuseNotFinite(err);
      return null;
    } finally {
      this.wsSearching = searching;
    }
  }

  // The free-parts rule (decision 480): a step whose held joints leave the tyres no way to roll but by
  // scrubbing more than they may, where the same step with no joint held needs no scrub, lets go those
  // of the held joints that step moves that the scrub needs (see below), and is sought again. The choice holds what the drag's first step
  // leaves still, and a joint still there to first order may have to move a step later: the 9397
  // Logging Truck's rear wheel, rolled, held four slides of its shock absorbers that rolling moves 0.5
  // to 0.86 LDU a radian from its second step, and from then on scrubbed (1.38 needed, 0.1 allowed),
  // its working set refused and its free pins turning in the scrubbing motion: 387 columns where 65
  // do without the rule, and 2.5 times as long. Tried once for each held set of a drag (a step that
  // scrubs with nothing held too is left as it is). Only ever loosened, as the choice is (decision 319).
  private letGoForScrub(joint: number, play: boolean, motion: number[] | null): number[] | null {
    if (motion === null || this.scrubNeeded === null || this.wsActive || !this.freeRuleOn() || !this.drag.heldJoints.size) return motion;
    const held = this.drag.heldJoints;
    const key = [...held].sort((a, b) => a - b).join(',');
    if (this.scrubTried?.drag === this.drag && this.scrubTried.key === key) return motion;
    this.scrubTried = { drag: this.drag, key };
    const kept = [this.scrubNeeded, this.leastScrub, this.slipRows] as const;
    // Friction pins that a trial holds for a motion on play go with the trial's own set (see gripsOnPlay).
    const grips = this.drag.gripsOnPlay;
    this.drag.heldJoints = new Set();
    this.syncHeldColumns();
    this.scrubTrial = true;
    const free = this.jointMotionWhole(joint, play);
    const rate = free ? Math.abs(this.anyJointRate(free, joint)) : 0;
    let moved = free && this.scrubNeeded === null && rate > 0 ? [...held].filter((j) => Math.abs(this.anyJointRate(free, j)) > 1e-9 * rate) : [];
    // Of those, only the ones the scrub needs are let go (decision 487): each in turn is held again,
    // and stays held where the step still needs no scrub. The free step moves a free part too where
    // nothing then keeps it (the 8859 Tractor's brick on its drive shaft, which the least turning
    // keeps still in the world once its joint is free): let go with its engine's pistons a step into
    // the way, the brick stopped there, a step's turn round from where the way out began, and stayed
    // so the way back (3.82 degrees, where it comes back to 0 with the rule off).
    for (const j of moved.length > 1 ? [...moved] : []) {
      const trial = moved.filter((x) => x !== j);
      this.drag.gripsOnPlay = grips;
      this.drag.heldJoints = new Set([...held].filter((x) => !trial.includes(x)));
      this.syncHeldColumns();
      const m = this.jointMotionWhole(joint, play);
      if (m && this.scrubNeeded === null && Math.abs(this.anyJointRate(m, joint)) > 0) moved = trial;
    }
    this.scrubTrial = false;
    this.drag.heldJoints = new Set([...held].filter((j) => !moved.includes(j)));
    this.drag.gripsOnPlay = grips;
    this.syncHeldColumns();
    if (setting('KINEBRICK_FREE_DEBUG')) console.error(`free parts: a held step scrubs ${kept[0]}; ${moved.length ? `let go ${moved.join(' ')}` : 'the free step scrubs too, nothing let go'}`);
    if (!moved.length) {
      [this.scrubNeeded, this.leastScrub, this.slipRows] = kept;
      return motion;
    }
    this.scrubTried = { drag: this.drag, key: [...this.drag.heldJoints].sort((a, b) => a - b).join(',') };
    return this.jointMotionWhole(joint, play);
  }
  private scrubTrial = false; // whether a step is sought only to see if it needs more scrub than there is (see letGoForScrub)
  private scrubTried: { drag: Drag; key: string } | null = null;

  // A joint's exact motion, worked on the drag's working set for that joint where it has a confirmed
  // one it may use (Options.wsPush), else in full: a push's aim at each step (see wayOnJoint in
  // push.ts), which in full was a fifth to a quarter of a pushed control's check. A push may be aimed
  // by another joint than the one it turns (the 8110's front axle, by the pivot it swings about):
  // that too goes on a push's set, on its narrow columns, compared with the search in full, as the
  // set wasn't made for that joint (see searchNarrow).
  jointMotionForAim(joint: number): number[] | null {
    const ws = this.ws;
    const confirmed = this.options.wsPush && this.options.workingSet && ws !== null && ws.drag === this.drag && ws.confirmed && !this.wsExcluded(ws);
    const usable = confirmed && ws.joint === joint;
    this.stepping++;
    try {
      if (confirmed && !usable && ws.narrow && ws.search) {
        const { narrow } = ws;
        if (narrow.aimJoint !== joint) [narrow.aimJoint, narrow.aim] = [joint, { steps: 0, next: 1 }];
        const search = () => this.jointMotion(joint, false);
        return this.askNarrow(narrow, 'aim', () => this.onSet(() => this.onNarrow(ws, search)), search);
      }
      if (usable && ws.narrow && ws.narrow.aimJoint !== joint) [ws.narrow.aimJoint, ws.narrow.aim] = [joint, { steps: 0, next: 1 }];
      return usable ? this.onSet(() => this.searchNarrow('aim', () => this.jointMotion(joint, false))) : this.jointMotion(joint, false);
    } finally {
      this.stepping--;
    }
  }

  // `work` on the drag's working set (see turnJointSet).
  private onSet<T>(work: () => T): T {
    this.wsActive = true;
    this.basisSmall = null;
    this.basisCloseSmall = null;
    this.basisSearch = null;
    try {
      return work();
    } finally {
      this.wsActive = false;
      this.basisSmall = null;
    this.basisCloseSmall = null;
      this.basisSearch = null;
    }
  }

  private jointMotionWhole(joint: number, play: boolean): number[] | null {
    return this.nearOrigin((toModel) => {
      this.endHeld = new Set(this.turnHeld);
      this.blockedByEnds = false;
      let motion = this.jointMotionNearOrigin(joint, play);
      // In a turn: a slide standing at an end of its travel, which the motion would push past it,
      // is held there and the motion chosen again, until none is pushed out (an active set; decision
      // 192 of 2026-11-18). Without it, the step went past the end and was undone (see atLimit), and
      // the turn stopped, though another motion would have turned the joint and left the slide at its
      // end (the 9397's plough, whose play pushed a slide on). A slide pulled back from its end isn't
      // held: the holds are found afresh for each motion. If the joint can't turn with them, that is
      // the end of the turn's travel.
      // One exception (decision 208): a screw's own slide (a linear actuator's piston in its body)
      // that its screw pushes on, turning, is the end of the turn's travel. A real actuator's clutch
      // slips there and nothing else moves; the solver has no clutch, and with the piston held it
      // found another motion the real model can't make (the 42055's crank turned 3.1 radians with
      // the boom still, the 42108's boom rose on play in the actuator's mounts).
      let screwEnd = false;
      while (motion && this.turnWay !== 0) {
        const out = this.pushedPastEnds(motion, this.turnWay, LEAST_TURN_STEP, this.endSlack).filter((j) => !this.endHeld.has(j));
        if (out.length === 0) break;
        if (out.some((j) => this.screwTurns(j, motion!))) {
          screwEnd = true;
          motion = null;
          break;
        }
        for (const j of out) this.endHeld.add(j);
        motion = this.jointMotionNearOrigin(joint, play);
      }
      if (screwEnd) this.blockedByEnds = true;
      // No motion with the slides held, but one without them: they hold the joint at the end of
      // its travel (an end, not a jam).
      else if (!motion && this.turnWay !== 0 && this.endHeld.size) {
        const held = this.endHeld;
        this.endHeld = new Set();
        this.blockedByEnds = this.jointMotionNearOrigin(joint, play) !== null;
        this.endHeld = held;
      }
      return motion && toModel(motion);
    });
  }

  // One step of a push of `body`, with each end of a slide's travel one-sided (decisions 517 and
  // 518). `take` takes the step, asking `allowed` (given) whether it may stand, as the push's own
  // test, and moves nothing unless the step stands (`stood` says whether it did). Where the step is
  // refused and slides that rested at an end of their travel (within PUSH_END_REST) are past it,
  // they are held at it for the step and the step taken again, up to PUSH_END_HOLDS times; a later
  // step may take them off their end the allowed way. A slide the step carried past its end from
  // further along its travel is not held: that is the push's own stop, as before. Held where it
  // was, it froze the 8832's shock absorber 1 LDU short of its end, and the swing arm's push went
  // on by moving the frame round the frozen shock; the way back stuck, 23 LDU off. A try with slides held stands only if
  // it turns the joint the part hangs on the way the refused try did, at least half as far: holding
  // takes a stray share of the mix out, and doesn't send the push elsewhere (the 8862's stick,
  // pushed into its own cylinder's end, swung the whole boom, and the way back left it 203 LDU off).
  // So a slide the push itself drives to its end still stops it, as before: held, the part's own
  // joint can't go on, and the first refusal is the answer. It stops a step short of the end, or
  // less, as before; nothing brings it to the exact end. For a part that hangs on no joint (a whole
  // model pushed by its frame), the try with slides held stands only if it moves the part the way the
  // refused try did, at least half as far (its body's move at its middle and a reach out along each
  // of its axes): the rule was not tried for one, and a slide resting at its end as built refused
  // every step, so the model never rolled (the 42029's slide 178, the 8820's 25: the locomotion
  // gate of 2026-12-12). And for one, a slide the step carried past its end from further along its
  // travel is held too: a whole model's push moves the model, and its suspension's share in the mix
  // is stray (the 42052's axle p666 in p669, built at its end, 0.01 LDU inside the range's margin,
  // and the 42036's shock p228 in p227, built 1 LDU short of its end, refused every step).
  // A real share of a loop in the push's least-squares mix, not rounding: the 8862 Backhoe's boom,
  // pushed up, turned the stick's cylinder, built fully in, in by 1.6e-3 LDU (B2a), and every step
  // was refused, so the boom never moved; pushed back down in the check, it brought the stick's
  // cylinder in to 1.5e-3 LDU off its end, the next step was refused, and the boom came back 3.6
  // LDU short. The same as a turn does for a slide its motion pushes out (see jointMotionWhole;
  // decision 192), but only after a refusal, so a push that stands is as it was.
  pushStepHoldingEnds<R>(body: number, take: (allowed: () => boolean) => R, allowed: () => boolean, stood: (result: R) => boolean): R {
    const link = this.parentLink(body);
    // How far the step has gone: the turn of the joint the part hangs on, or for a part on no joint,
    // its body's move (see above); a later try goes the first's way, at least half as far.
    const own = link ? link.joint : -1;
    const from = own >= 0 ? this.jointAngles[own] : 0;
    const reach = [new Vector3(), new Vector3(PUSH_END_REACH, 0, 0), new Vector3(0, PUSH_END_REACH, 0), new Vector3(0, 0, PUSH_END_REACH)];
    const startPose = this.poses[body].clone();
    const went = (): number[] =>
      own >= 0 ? [this.jointAngles[own] - from] : reach.flatMap((p) => p.clone().applyMatrix4(this.poses[body]).sub(p.clone().applyMatrix4(startPose)).toArray());
    const dot = (a: number[], b: number[]) => a.reduce((sum, x, i) => sum + x * b[i], 0);
    let turned: number[] = [];
    const held: number[] = [];
    let first: R | null = null;
    // A whole model pushed: the joints its refused step turned that no tyre or track turns on (a
    // steering link spun about its own line, which moves the grabbed point not at all, but has a share
    // in the push's least-squares mix), held for the next try, as a pushed model only rolls. Not
    // where the try then fails: that answer is the first's.
    const angles = own < 0 ? this.jointAngles.slice() : [];
    const wheels = new Set(this.mech.treads.map((t) => t.body));
    let strays: number[] = [];
    // The bodies held for a stray share, taken off again after; nothing else of the drag's holds is
    // touched (a step may choose them afresh: see tests/push-rehold).
    const added: number[] = [];
    try {
      for (let tries = 0; ; tries++) {
        let past: number[] = [];
        const resting = this.slidesNearEnds(PUSH_END_REST);
        const opened = tries > 0 ? this.loopOpening().most : 0;
        const result = take(() => {
          const now = went();
          // Nor does a try with slides held stand that opens the loops: the 8838's swing arm, pushed on 0.0003 radian short
          // of its shock absorbers' end, went 0.012 past it with its loops 0.78 LDU open, and nothing took it back from there.
          if (tries > 0 && this.loopOpening().most > opened + DEAD_POINT_GAP) {
            past = [];
            return false;
          }
          if (tries > 0 && !(dot(now, turned) > 0 && dot(now, turned) >= dot(turned, turned) / 2)) {
            past = [];
            return false;
          }
          const ok = allowed();
          if (tries === 0) turned = now;
          if (tries === 0 && !ok && own < 0)
            strays = this.mech.joints.flatMap((j, i) => (Math.abs(this.jointAngles[i] - angles[i]) > 1e-6 && this.parentLink(j.bodyB)?.joint === i && !wheels.has(j.bodyB) && !this.drag.held.has(j.bodyB) ? [j.bodyB] : []));
          // A whole model pushed: any slide the step carried past an end is a stray share of the mix
          // (the push moves the model, not its suspension), resting there or not.
          past = ok ? [] : this.slidesPastEnds().filter((j) => !held.includes(j) && (own < 0 || resting.includes(j)));
          return ok;
        });
        if (stood(result)) return result;
        first ??= result;
        if ((past.length === 0 && strays.length === 0) || tries >= PUSH_END_HOLDS) return first;
        held.push(...past);
        this.pushHeld = new Set(held);
        for (const b of strays) if (!this.drag.held.has(b)) {
          this.drag.held.add(b);
          added.push(b);
        }
        strays = [];
      }
    } finally {
      this.pushHeld = new Set();
      for (const b of added) this.drag.held.delete(b);
    }
  }

  // The slides within `near` LDU of an end of their travel, or past it.
  private slidesNearEnds(near: number): number[] {
    const out: number[] = [];
    this.mech.joints.forEach((j, i) => {
      if (j.kind !== 'slide' || !j.range || !j.sliding) return;
      const offset = this.slideOffset(i);
      if (offset < j.range[0] + near || offset > j.range[1] - near) out.push(i);
    });
    return out;
  }

  // The slides past an end of their travel (see atLimit).
  private slidesPastEnds(): number[] {
    const out: number[] = [];
    this.mech.joints.forEach((j, i) => {
      if (j.kind !== 'slide' || !j.range || !j.sliding) return;
      const offset = this.slideOffset(i);
      if (offset < j.range[0] - LIMIT_TOLERANCE || offset > j.range[1] + LIMIT_TOLERANCE) out.push(i);
    });
    return out;
  }

  // The slides with an end of their travel that `motion`, turning its joint `way`, would push them
  // past in the smallest step a turn takes (LEAST_TURN_STEP; see turnJoint): those it can't move at
  // all without passing the end. Further from the end than that, a step that passes it is undone
  // and taken smaller, as for any other stop, until the slide is that close. And those standing at
  // an end that the motion doesn't pull back from it.
  // Whether `joint` is a screw's own slide (its piston's, see Mechanism.screws) and `motion` turns
  // that screw's input against its piston (see jointMotion, decision 208).
  private screwTurns(joint: number, motion: number[]): boolean {
    const { bodyA, bodyB, kind } = this.mech.joints[joint];
    if (kind !== 'slide') return false;
    return (this.mech.screws ?? []).some((screw) => {
      if (screw.piston !== bodyA && screw.piston !== bodyB) return false;
      const axis = screw.axis.clone().transformDirection(this.poses[screw.input]);
      let rate = 0;
      for (let k = 0; k < 3; k++) rate += (motion[6 * screw.input + k] - motion[6 * screw.piston + k]) * axis.getComponent(k);
      return Math.abs(rate) > EPSILON;
    });
  }

  // `least`: the step within which a slide about to pass its end counts as pushed out (a turn's
  // smallest); 0 for one past its end already.
  // `slack`: how far past the end the smallest step may carry it before it counts (see END_CLOSE).
  private pushedPastEnds(motion: number[], way: number, least = LEAST_TURN_STEP, slack = 0): number[] {
    const out: number[] = [];
    this.mech.joints.forEach((j, i) => {
      if (j.kind !== 'slide' || !j.range || !j.sliding) return;
      const row = this.slideRow(j);
      let rate = row.dotDense(motion);
      rate *= way;
      const offset = this.slideOffset(i);
      // Pushed out: past the end within the smallest step, or standing at the end (within
      // LIMIT_TOLERANCE). Only by the motion's own rate: a slide it doesn't move isn't held, though it
      // stands at an end (an axle built against its stop, in a connector it may slide in); held, it
      // changed which of two near-equal motions was chosen (the 9397's plough came back 68 degrees
      // off). A slide that closing the loops pushes on to second order, with no first-order rate (the
      // 9397's plough, on play), is caught after the step and held for the turn (see turnHeld).
      const atTop = offset >= j.range[1] - LIMIT_TOLERANCE;
      const atBottom = offset <= j.range[0] + LIMIT_TOLERANCE;
      if (rate > EPSILON && (atTop || offset + least * rate > j.range[1] + LIMIT_TOLERANCE + slack)) out.push(i);
      else if (rate < -EPSILON && (atBottom || offset + least * rate < j.range[0] - LIMIT_TOLERANCE - slack)) out.push(i);
    });
    return out;
  }

  // What a motion does, in the tree basis's coordinates (see freeMotionsInBasis), for choosing
  // the motion of a drag turning `joint`: each body's turning, a joint's rate, how fast the drag
  // turns its part (`rate`), and every joint's turning (`size`).
  private measures(joint: number, basis: number[][]) {
    const turnings = new WeakMap<number[], Float64Array>();
    const turning = (z: number[]) => {
      let w = turnings.get(z);
      if (!w) turnings.set(z, (w = this.turningIn(z, basis)));
      return w;
    };
    const axes = this.jointAxes();
    const rateOf = (z: number[], i: number) => this.rateIn(turning(z), axes, i);
    // Least motion: a part grabbed turns against what its shaft turns in (see housing), not
    // just against what it turns on, which a pin free to spin in its holes would be: the turn
    // would be taken by spinning the pin back under it, leaving the part where it was (the 9394
    // Airliner's control stick, on a long pin).
    const grabbed = this.options.leastMotion && this.drag.turning?.joint === joint ? this.drag.turning.grabbed : -1;
    const housing = grabbed >= 0 && this.parentJoint[grabbed] === joint ? this.housing(grabbed) : -1;
    const rate = (z: number[]) => {
      if (housing < 0) return rateOf(z, joint);
      const w = turning(z);
      const d = axes[joint];
      const way = this.mech.joints[joint].bodyB === grabbed ? 1 : -1;
      const [g, h] = [3 * grabbed, 3 * housing];
      return way * ((w[g] - w[h]) * d.x + (w[g + 1] - w[h + 1]) * d.y + (w[g + 2] - w[h + 2]) * d.z);
    };
    const pulleys = new Set((this.mech.strings ?? []).flatMap((s) => s.pulleys.flatMap((w) => (w.joint >= 0 ? [w.joint] : []))));
    const size = (z: number[]) =>
      this.mech.joints.flatMap((j, i) => {
        if (pulleys.has(i)) return [];
        if (j.kind === 'revolute' || (j.kind === 'slide' && j.turns)) return [rateOf(z, i)];
        if (j.kind !== 'ball') return [];
        const w = turning(z);
        const [a, b] = [3 * j.bodyA, 3 * j.bodyB];
        return [w[b] - w[a], w[b + 1] - w[a + 1], w[b + 2] - w[a + 2]];
      });
    return { turning, rateOf, rate, size };
  }

  // The last search for a turn's motion (see jointMotionNearOrigin and Options.reuseSearch): what
  // it depended on, and what it found. A drag tests its holds from where it starts (jointMotion,
  // through stillPossible), then its first step searches again from the same place with the same
  // holds: on the 9397 Logging Truck's steering, two searches of about 200 ms each for one answer.
  private lastSearch: {
    on: SearchInputs;
    play: boolean; // whether that search allowed play (not in its inputs: see jointMotionNearOrigin)
    basis: number[][];
    usual: number[][];
    suspension: number[][];
    plain: { motion: number[] | null; parked: number[] | null };
    any: { motion: number[] | null; parked: number[] | null };
    scrub: [number | null, number, number[][]];
    gripped: boolean;
  } | null = null;
  // How often a search was reused, worked out, and (with reuseSearchCheck) found to differ in a bit
  // from the one reused.
  searchStats = { reused: 0, worked: 0, differ: 0 };
  // The same, summed over every Kinematics (a function check reads the model afresh, with a new one),
  // reset by whoever reads it (see check-functions.ts, with KINEBRICK_REUSE_SEARCH=check).
  // `played`: the searches reused, or compared, across a change of `play` alone (decision 642, D), and
  // of those, how many differ in a bit. `pushed`: the push steps that took their aim's free motions.
  static searchShared = { reused: 0, worked: 0, differ: 0, played: 0, playedDiffer: 0, pushed: 0 };

  // What a search for joint's motion depends on besides the mechanism: the state (where every body
  // is, and the tyres' travel and scrub; see snapshot), the drag's holds and what it has found, the slides held at their ends and by their air (see airHeld: without them, a search made with the air held was taken again with it let go, and airWhy found nothing), the tyres on the ground, the
  // scrub allowed, the working set in use, and the options. Compared exactly (see sameInputs).
  private searchInputs(joint: number, play: boolean): SearchInputs {
    const poses = new Float64Array(16 * this.poses.length);
    this.poses.forEach((m, b) => poses.set(m.elements, 16 * b));
    const d = this.drag;
    const list = (s: Iterable<number>) => [...s].sort((a, b) => a - b).join(',');
    return {
      angles: Float64Array.from([...this.jointAngles, ...this.treadTravel, ...this.treadScrub]),
      poses,
      rest: [joint, this.scrub, list(d.held), list(d.heldToFrame), list(d.outOfReach), list(d.heldJoints), list(d.wormJoints), d.together.join(','), d.turning ? `${d.turning.grabbed},${d.turning.joint}` : '', d.springs, d.grip, list(this.frozen), list(this.endHeld), list(this.turnHeld), list(this.pushHeld), list(this.airHeld.keys()), this.contactTreads.join(','), this.springsHeld, this.wsActive, this.openLoopCut, this.spinHeld, this.rankCut ?? d.cut, JSON.stringify(this.options)].join('|'),
      drag: d,
      ws: this.ws,
      searched: this.wsActive && this.ws ? this.ws.search : null,
    };
  }

  private static sameInputs(a: SearchInputs, b: SearchInputs): boolean {
    if (a.drag !== b.drag || a.ws !== b.ws || a.searched !== b.searched || a.rest !== b.rest || a.angles.length !== b.angles.length || a.poses.length !== b.poses.length) return false;
    for (let i = 0; i < a.angles.length; i++) if (!Object.is(a.angles[i], b.angles[i])) return false;
    for (let i = 0; i < a.poses.length; i++) if (!Object.is(a.poses[i], b.poses[i])) return false;
    return true;
  }

  // On a track, whether a motion that turns `joint` rolls a train, or cars left standing, that no chain
  // of joints links to it: then the bodies not linked to it, else null. Nothing here lets one train
  // drive another, so no such motion is real. Where the train nearly jams on its own rails, the free
  // motions hold a false one: the other train rolling, which costs nothing, with a hair of this
  // train's own motion in it; scaled up until the joint turns as asked, it sent the test layout's
  // standing cars 115 LDU along their track in one step, 167 times as fast as the train that came
  // round to them. (The check for wild rates leaves a track's wheels out: see trainWheelBodies.)
  private otherTrainRolls(motion: number[], joint: number, basis: number[][], rateOf: (z: number[], i: number) => number): number[] | null {
    if (!this.mech.track || !this.mech.riders?.length) return null;
    const lead = (this.jointGroups ??= this.groupsByJoints());
    const { bodyA, bodyB } = this.mech.joints[joint];
    const own = lead[bodyA === 0 ? bodyB : bodyA];
    const rolls = this.mech.riders.some((r) => {
      const wheel = lead[r.body] === own ? -1 : this.mech.joints.findIndex((j) => j.kind === 'revolute' && (j.bodyA === r.body || j.bodyB === r.body));
      return wheel >= 0 && Math.abs(this.basisJointRate(motion, wheel, basis, rateOf)) > OTHER_TRAIN_ROLLS;
    });
    return rolls ? lead.flatMap((g, b) => (b > 0 && g !== own ? [b] : [])) : null;
  }
  // How often a motion was chosen again so, over every Kinematics: a check sets it to 0 as a function
  // begins and keeps it in the function's record (see `keptStill` in scripts/train-checks.ts).
  static othersKeptStill = 0;
  private groupsByJoints(): number[] {
    const lead = this.mech.bodies.map((_, i) => i);
    const find = (i: number): number => (lead[i] === i ? i : (lead[i] = find(lead[i])));
    for (const j of this.mech.joints) if (j.bodyA !== 0 && j.bodyB !== 0) lead[find(j.bodyA)] = find(j.bodyB);
    return lead.map((_, i) => find(i));
  }
  private jointGroups?: number[]; // for each body, the lead of the bodies joints link it to (see otherTrainRolls)

  // The joints of the parts that sit loose and off balance, tied to nothing else (see hangingParts), on a level
  // axle that this drag turns. The free-parts rule holds a part to what it is on, as friction would; but
  // weight beats friction on a part whose middle is off its axle, and such a part doesn't go round with it. So
  // these are left free, and the tiers keep them where they are in the world. Right for one that hangs below its
  // axle. One that stands above it (decision 492) would lean until something stops it, which nothing here can
  // say, and it stands still rather than go round: held, the 956 Auto Chassis's gear lever, standing on a shaft of
  // the engine's drive, swung 5.5 degrees with it in the first three frames, until it met the frame, and was put
  // back.
  private looseOnTurning(): Set<number> {
    const out = new Set<number>();
    const { centers, joints } = this.mech;
    const driven = this.drag.driven;
    if (!centers || !driven) return out;
    for (const [b, j] of this.hangingParts()) {
      const joint = joints[j];
      const from = joint.from.clone().applyMatrix4(this.poses[joint.bodyA]);
      const axis = axisOf(joint.from, joint.to).transformDirection(this.poses[joint.bodyA]);
      if (upright(axis)) continue;
      const off = centers[b].clone().applyMatrix4(this.poses[b]).sub(from);
      off.addScaledVector(axis, -off.dot(axis));
      if (off.length() < BALANCE) continue;
      let on = joint.bodyA === b ? joint.bodyB : joint.bodyA;
      for (let link = this.parentLink(on); link; on = link.parent, link = this.parentLink(on)) {
        if (!driven.has(link.joint) && this.drag.turning?.joint !== link.joint) continue;
        out.add(j);
        break;
      }
    }
    return out;
  }

  // The least motion for a drag, `choices.any`, or where that rolls the model much further than it moves it on
  // its springs, one found without the motions that are the model rolling with a hair of rocking on its
  // suspension (see notRolling), if that rolls it less than half as far. The least motion looks at the springs
  // before it looks at the roll, so to slide the springs a hair less it took any amount of such a roll. The
  // 42115 Lamborghini Sián's rear arm p860, turned back 0.01 radian on the ground, was then to go on by rolling the car 1.2 million LDU for
  // each radian, two of its springs sliding less, and it stopped as at a dead point, at once or after 0.3 radian
  // by the size of its steps. Not left out of every search: the 8110 Unimog's axle arm p1094 turns with one of
  // them, rolling the truck 280 LDU for each radian as its springs slide 1,000, and without it hardly turned.
  // Nor where the drag turns a wheel on the ground, or something that rolls the model as far without its suspension.
  private rocksInstead(joint: number, basis: number[][], turning: (z: number[]) => Float64Array, usual: number[][], moves: () => number[][], choices: { plain: { motion: number[] | null; parked: number[] | null }; any: { motion: number[] | null; parked: number[] | null } }, choose: (motions: number[][]) => { motion: number[] | null; parked: number[] | null }): { motion: number[] | null; parked: number[] | null } {
    const { any, plain } = choices;
    const z = this.chosen(any);
    const { bodyA, bodyB } = this.mech.joints[joint];
    if (this.contactTreads.some((i) => [bodyA, bodyB].includes(this.mech.treads[i].body))) return any;
    const length = (rows: number[][], m: number[]) => Math.hypot(...rows.map((row) => row.reduce((sum, x, i) => sum + x * m[i], 0)));
    const travel = this.travelRows;
    // With none found, the roll the motion would need was too far for one.
    const rolls = z ? length(travel, z) : Infinity;
    if (z && rolls <= ROLLS_FAR * length(inBasis(this.springRows(true), basis), z)) return any;
    const without = this.chosen(plain);
    if (without && (!z || length(travel, without) <= rolls)) return any;
    const suspension = moves();
    const rocking = suspension.length ? choose(orthonormalize([...usual, ...suspension])) : any;
    const y = this.chosen(rocking);
    if (TRACE) trace({ event: 'rocks instead', joint, rolls, instead: y && length(travel, y) });
    if (!y || !(length(travel, y) < rolls / 2)) return any;
    // Nor one that spins a body wildly, a joint or not: the 8466 Off-Roader's steering rack p696 on its
    // rods' ball ends, 200 times as fast as its arm p1146, opened the loops 119 LDU in one step.
    const w = turning(y);
    for (let b = 1; b < this.bodyCount; b++) if (Math.hypot(w[3 * b] - w[0], w[3 * b + 1] - w[1], w[3 * b + 2] - w[2]) > WILD_RATE) return any;
    return rocking;
  }

  private jointMotionNearOrigin(joint: number, play: boolean): number[] | null {
    // Chosen in the tree basis's coordinates (see freeMotionsInBasis), each motion's bodies'
    // turning read off the basis's rows as they're needed, and only the motion chosen turned
    // back into a motion vector: a big model has many free motions, most of them left out.
    // The free motions and the motions the tiers choose, from the last search if it was made from
    // the same inputs (see lastSearch), else worked out: with what working them out sets.
    const inputs = this.options.reuseSearch ? this.searchInputs(joint, play) : null;
    const last = inputs && this.lastSearch && Kinematics.sameInputs(this.lastSearch.on, inputs) ? this.lastSearch : null;
    const reuse = last !== null && !this.options.reuseSearchCheck;
    if (last && last.play !== play) Kinematics.searchShared.played++;
    if (reuse) {
      this.searchStats.reused++;
      Kinematics.searchShared.reused++;
      [this.scrubNeeded, this.leastScrub, this.slipRows] = last.scrub;
      if (last.gripped) this.gripped = true;
    }
    const basis = reuse ? last.basis : this.treeBasis();
    let [usual, suspension] = reuse ? [last.usual, last.suspension] : this.freeMotionsApart();
    const rocking = reuse ? null : this.rocking;
    // Whether the free-parts rule chose its holds in this search (the motions then kept are those that
    // hold them, so the choice among them is worked out afresh, not taken from the search before).
    let heldHere = false;
    // A drag's first step classifies its joints from these (see classifyDrag), where the model is now
    // (moved to the origin, as these were worked out).
    if (this.classifyPending === joint && !this.drag.choosingHolds) {
      this.classifyPending = -1;
      this.classifyDrag((m) => this.jointRate(m, joint), this.wheelTurned(joint) ? 'wheel' : 'turn', { basis, motions: orthonormalize([...usual, ...suspension]), slipRows: this.slipRows });
      // The free-parts rule: which of the candidates to hold for the drag, chosen here, once; and this
      // step's motions those that hold them (the later steps' have their rows).
      if (this.freeRuleOn()) {
        const last = this.lastFreeChoice;
        const chosen = last && last.joint === joint ? [...last.held].filter((j) => this.drag.candidates.includes(j)) : this.chooseHeldJoints(joint, basis, [...usual, ...suspension]);
        const loose = this.looseOnTurning();
        const held = chosen.filter((j) => !loose.has(j));
        if (held.length) {
          this.drag.heldJoints = new Set(held);
          this.drag.firstHeld = new Set(held);
          heldHere = true;
          this.heldChosenNow = true;
          const { rateOf } = this.measures(joint, basis);
          const keep = (motions: number[][]) => {
            if (!motions.length) return motions;
            const rows = held.map((j) => motions.map((z) => this.basisJointRate(z, j, basis, rateOf)));
            return orthonormalize(mixes(motions, nullSpace(rows, motions.length)));
          };
          [usual, suspension] = [keep(usual), keep(suspension)];
        }
      }
    }
    const { turning, rateOf, rate, size } = this.measures(joint, basis);
    if (this.spinHeld >= 0) {
      const still = (motions: number[][]) => (motions.length ? orthonormalize(mixes(motions, nullSpace([motions.map((z) => rateOf(z, this.spinHeld))], motions.length))) : motions);
      [usual, suspension] = [still(usual), still(suspension)];
    }
    // The car moves on its suspension only if nothing else turns the joint without turning the
    // joints SUSPENSION_GAIN times as fast or more (where the only way is a hair of rolling, scaled
    // up, as for the arm a wheel hangs on): rolling, it would mix in a little of its suspension
    // to turn the other joints a little less, a motion that, closing the loops, can jump far from
    // where it had them going (the 41999 Crawler's portal hubs, stopped as at a dead point).
    const tiers = this.options.leastMotion && this.drag.turning?.joint === joint ? this.leastTiers(joint, turning, rateOf, size) : undefined;
    let choices: { plain: { motion: number[] | null; parked: number[] | null }; any: { motion: number[] | null; parked: number[] | null } };
    if (reuse && !heldHere) choices = { plain: last.plain, any: last.any };
    else {
      const gripped = this.gripped;
      this.gripped = false;
      const choose = (motions: number[][]) => {
        const chosen = this.motionChoices(joint, motions, rate, size, tiers);
        const others = chosen.motion ? this.otherTrainRolls(chosen.motion, joint, basis, rateOf) : null;
        if (!others) return chosen;
        Kinematics.othersKeptStill++;
        const rows = others.map((b) => basis.slice(6 * b, 6 * b + 6)).flat();
        return this.motionChoices(joint, orthonormalize(mixes(motions, nullSpace(dotsWith(rows, motions), motions.length))), rate, size, tiers);
      };
      const plainChoices = choose(usual);
      choices = { plain: plainChoices, any: suspension.length ? choose(orthonormalize([...usual, ...suspension])) : plainChoices };
      if (rocking && tiers && suspension.length && !heldHere && this.spinHeld < 0) choices.any = this.rocksInstead(joint, basis, turning, usual, rocking, choices, choose);
      const found = { scrub: [this.scrubNeeded, this.leastScrub, this.slipRows] as [number | null, number, number[][]], gripped: this.gripped };
      this.gripped = gripped || found.gripped;
      // Compared only where a reuse would have taken the search (see above): one that chose the
      // free-parts rule's holds in this very call keeps none of the last, and its choices differ by
      // the holds, not by anything the key misses (decision 649).
      if (last && !heldHere) {
        const same = (a: number[] | null, b: number[] | null) => (a === null || b === null ? a === b : a.length === b.length && a.every((x, i) => Object.is(x, b[i])));
        const sameChoice = (a: { motion: number[] | null; parked: number[] | null }, b: { motion: number[] | null; parked: number[] | null }) => same(a.motion, b.motion) && same(a.parked, b.parked);
        if (!sameChoice(last.plain, choices.plain) || !sameChoice(last.any, choices.any) || last.gripped !== found.gripped || !Object.is(last.scrub[0], found.scrub[0]) || !Object.is(last.scrub[1], found.scrub[1])) {
          this.searchStats.differ++;
          Kinematics.searchShared.differ++;
          if (last.play !== play) Kinematics.searchShared.playedDiffer++;
        }
      }
      if (inputs) {
        this.searchStats.worked++;
        Kinematics.searchShared.worked++;
        this.lastSearch = { on: inputs, play, basis, usual, suspension, plain: choices.plain, any: choices.any, ...found };
      }
    }
    const plain = this.chosen(choices.plain);
    const any = this.chosen(choices.any);
    const length = (z: number[]) => Math.hypot(...size(z));
    let z = this.drag.choosingHolds && this.drag.plainOnly ? plain : plain && (!any || length(plain) < SUSPENSION_GAIN * length(any)) ? plain : any;
    // Least motion: a drag keeps to the choice its first step made, while it can, rather than
    // switching as the two come close: the 42056's rear suspension arm, at a third of its drag,
    // switched to rolling the car, swinging its front linkage fast enough to count as a dead
    // point. But a drag that chose the plain motion takes the suspension once the plain one
    // turns the joints SUSPENSION_GAIN² times as much, as it does where it held only to first
    // order (the 42096 Porsche 911 RSR's rear suspension arm, whose plain motion grew from 1.5 times
    // the suspension's to 90 times in two steps).
    if (tiers && !this.drag.choosingHolds && suspension.length) {
      if (this.drag.suspension === null) this.drag.suspension = z === any && z !== plain;
      else if (!this.drag.suspension && plain && any && length(plain) >= SUSPENSION_GAIN * SUSPENSION_GAIN * length(any)) this.drag.suspension = true;
      if (this.drag.suspension ? any : plain) z = this.drag.suspension ? any : plain;
    }
    // One problem: a step chosen by the tiers has its loops closed by them too (see closeLoops).
    this.stepByTiers = tiers !== undefined && this.options.oneProblem && z !== null;
    this.played = false;
    if (z && !this.playFirst) return fromBasis(z, basis);
    // Play only lets a drag go where nothing else would, not choose what it holds: a hold that
    // left the drag only play would be kept, and the drag would turn a joint it needn't (the
    // 42112 Concrete Mixer Truck's wheels, which stopped partway round).
    if (this.drag.choosingHolds) return null;
    // With loopPlay, play is the last resort (decision 121 of 2026-11-16): an exact motion first,
    // then friction pins freed for a control with none, and play only where neither gives a
    // motion. So only a drag of this very joint takes play, never a test of whether it can move
    // at all: a play motion found there would keep the pins (the 8081 Extreme Cruiser's bonnet,
    // which then went 5 radians on play and never lifted, where freeing two pins lifts it).
    // Nor where the roll waits for more scrub (see withMoreScrub): on play, the 9392's wheels turned on
    // the spot, and the page was not asked for it.
    if (this.options.loopPlay && (!play || this.drag.turning?.joint !== joint || (this.drag.needsScrub && this.scrubNeeded !== null))) return null;
    // Nor in a trial of which held joints to let go for the scrub (see letGoForScrub): a step that needs more
    // scrub than there is has failed it, whatever play would find.
    if (this.scrubTrial && this.scrubNeeded !== null) return null;
    if (this.letPinsGo()) return this.jointMotionNearOrigin(joint, play);
    if (TRACE) traceJam(this, joint, rate);
    const played = this.playMotion(rate, size, [this.mech.joints[joint].bodyA, this.mech.joints[joint].bodyB]);
    if (TRACE) trace({ event: 'play', joint, found: played !== null });
    this.played = played !== null;
    if (!played) return null;
    const motion = fromBasis(played, basis);
    // On play too, a friction pin holds until the motion needs it. The motion on play is the one that
    // opens the loops least, whatever it turns: the 42040's joystick, tilted sideways for the ailerons,
    // turned the friction pin (p331) in the elevators' linkage as well, though the loops open as little
    // with it held, and the elevators came back 2 LDU out. So the drag's stiff joints are held for it, as
    // the free-parts rule holds a joint, where there is a motion with them held that opens the loops no
    // further; they give way later where the loops can't close otherwise (see closeLoops). One that opens
    // them further forces the parts: the 42036's handlebars, which turn on the pin freed for them, with it
    // held opened the loops a tenth further, and came back 0.34 LDU out. What is held goes on to the next
    // drag of the same control (see lastFreeChoice), whose exact steps begin with it. A push on play
    // doesn't come through here, and knows no friction; and with the free-parts rule off, a pin that costs
    // scrub stays held (see letGoForScrub). Not in a call that has just chosen the rule's holds, whose basis
    // was made before them: it is made again after (see jointMotionAll), and the pins are held then.
    // Asked once in a drag, at its first motion on play, for one search and one motion on play more; a
    // pin that comes to open the loops further later on stays held until they can't close.
    if (!this.options.loopPlay || heldHere || this.drag.gripsOnPlay) return motion;
    this.drag.gripsOnPlay = true;
    const pins = this.stiffBesides(joint).filter((j) => !this.drag.heldJoints.has(j));
    if (!pins.length) return motion;
    const opened = this.playOpened;
    const scrub = [this.scrubNeeded, this.leastScrub, this.slipRows] as const;
    const found = [this.gripped, this.stepByTiers] as const;
    for (const j of pins) this.drag.heldJoints.add(j);
    this.syncHeldColumns();
    const held = this.jointMotionNearOrigin(joint, play);
    // Where the motion with them held is an exact one, playOpened is still the plain motion's, and it is
    // taken: an exact motion opens nothing.
    if (held && this.playOpened <= opened * QUIET_OPENS + QUIET_LEAST) return held;
    // Let go again: what the search with them held found isn't this one's.
    [this.scrubNeeded, this.leastScrub, this.slipRows] = scrub;
    [this.gripped, this.stepByTiers] = found;
    this.played = true;
    for (const j of pins) this.drag.heldJoints.delete(j);
    this.syncHeldColumns();
    return motion;
  }

  // The stiff turning joints (friction pins, clips, click hinges) but those between the two bodies `joint` joins.
  private stiffBesides(joint: number): number[] {
    const own = [this.mech.joints[joint].bodyA, this.mech.joints[joint].bodyB];
    return this.mech.joints.flatMap((j, i) => (j.stiff && j.kind === 'revolute' && !(own.includes(j.bodyA) && own.includes(j.bodyB)) ? [i] : []));
  }

  // With loopPlay: how far each joint that closes a loop may open, in LDU. A loop may open as far
  // as its joints' clearances add up to, all round it: the joint that closes it and the tree's
  // joints between its two bodies. A turning joint (a pin or axle in a round hole) gives RADIAL
  // and AXIAL, a slide RADIAL, a ball BALL; gears, tyres, universal joints and holds none (they
  // aren't joints, or stay firm). Worked out once: the tree doesn't change.
  private loopBudgets(): Map<number, number> {
    if (this.budgets) return this.budgets;
    const clearance = (j: number) => {
      const kind = this.mech.joints[j].kind;
      return kind === 'revolute' ? RADIAL + AXIAL : kind === 'slide' ? RADIAL : kind === 'ball' ? BALL : 0;
    };
    // The joints from a body up the tree to the root, in order.
    const up = (body: number) => {
      const path: number[] = [];
      for (let link = this.parentLink(body); link; link = this.parentLink(link.parent)) path.push(link.joint);
      return path;
    };
    const rootOf = (body: number) => {
      let at = body;
      for (let link = this.parentLink(at); link; link = this.parentLink(at)) at = link.parent;
      return at;
    };
    const on: number[][] = Array.from({ length: this.bodyCount }, () => []);
    this.mech.joints.forEach((joint, j) => {
      on[joint.bodyA].push(j);
      on[joint.bodyB].push(j);
    });
    // The joints of the shortest way from one of joint `j`'s bodies to the other but by it; none if there's none.
    const round = (j: number): number[] => {
      const { bodyA, bodyB } = this.mech.joints[j];
      const by = new Map<number, number>([[bodyA, -1]]);
      const queue = [bodyA];
      for (const body of queue) {
        if (body === bodyB) break;
        for (const k of on[body]) {
          if (k === j) continue;
          const next = this.mech.joints[k].bodyA === body ? this.mech.joints[k].bodyB : this.mech.joints[k].bodyA;
          if (!by.has(next)) {
            by.set(next, k);
            queue.push(next);
          }
        }
      }
      const path: number[] = [];
      for (let body = bodyB; by.has(body) && by.get(body)! >= 0; ) {
        const k = by.get(body)!;
        path.push(k);
        body = this.mech.joints[k].bodyA === body ? this.mech.joints[k].bodyB : this.mech.joints[k].bodyA;
      }
      return path;
    };
    this.budgets = new Map();
    this.mech.joints.forEach((joint, j) => {
      if (this.inTree(j) || clearance(j) === 0) return;
      // Two bodies in no one tree (a link or a knuckle held by its balls alone hangs in none): the joints of
      // the shortest way round the loop through the others. Taken as none, the 8466 4 X 4 Off-Roader's track
      // links had one ball's clearance for a loop of two arms, two pins and four balls.
      const allRound = rootOf(joint.bodyA) === rootOf(joint.bodyB) ? [] : round(j);
      const a = up(joint.bodyA);
      const b = new Set(up(joint.bodyB));
      // The joints on one path and not the other: those between the two bodies.
      const between = [...a.filter((k) => !b.has(k)), ...[...b].filter((k) => !a.includes(k))];
      // The wider of the two: with the way round alone, some joints had less than before (a ball of the 8110
      // Unimog, 0.05 LDU, which opened 0.051), and its axle arm p1146 stopped at once in steps of 0.02 radian.
      const widest = (way: number[]) => way.reduce((sum, k) => sum + clearance(k), 0);
      this.budgets!.set(j, clearance(j) + Math.max(widest(between), widest(allRound)));
    });
    return this.budgets;
  }

  // With loopPlay, after a step on play and the loops closed as far as they go: the rows that take
  // no play closed again on their own, the loops left as they are. Closed only with the loops,
  // which a step on play leaves open by design, what the loops can't close was shared out into
  // those rows, step after step (the 42079 Heavy Duty Forklift's mast drive, whose universal
  // joints came 0.0004 LDU further apart with each step on play, until the drive stopped).
  // Closing those rows alone, without closing the loops first, left the loops past their budgets
  // within a step (the 42037 Formula Off-Roader's rear suspension, which then never moved).
  private closeFirmRows(keep: number) {
    this.closingFirmOnly = true;
    try {
      this.closeLoops(keep);
    } finally {
      this.closingFirmOnly = false;
    }
  }

  // Whether the model stands on the ground with slides that springs hold at rest (see Joint.springHeld): one that can
  // sink and rise on them.
  standsOnSprings(): boolean {
    return this.options.springsGive && this.contactTreads.length > 0 && !this.options.lifted && this.groundBody() === 0 && this.mech.joints.some((j) => j.springHeld && j.kind === 'slide');
  }

  // Whether a push of `body` under way moves the model on its suspension, on play: held afresh there, where no exact
  // motion shows that way any more, it would hold the springs (see holdForPush).
  pushedOnSprings(body: number): boolean {
    return this.drag.suspension === true && this.drag.turning?.grabbed === body && !this.drag.springs && this.standsOnSprings() && this.loopsOpen();
  }

  // Whether any equation is further apart than DEAD_POINT_GAP where the bodies are now: the loops
  // a step on play left open.
  private loopsOpen(): boolean {
    const gaps: number[] = [];
    this.buildEquations(gaps, null, true);
    return gaps.some((g) => Math.abs(g) > DEAD_POINT_GAP);
  }

  // With loopPlay: whether every loop is closed within its budget (see loopBudgets), and every
  // other equation (gears, tyres, holds) as closely as without play (DEAD_POINT_GAP). How far a
  // joint has opened: how far apart its two halves are at its point (a slide's across its axis,
  // and along it how far an actuator's rod stands off its thread), and how far it's turned out of line, counted at a stud away.
  // How far the loops are open now, against their play (see withinPlay): of the joints that close a
  // loop, but for those in `but`, the most any is apart (LDU, its turn out of line counted at a stud away), and which; -1
  // if none.
  loopOpening(but?: Set<number>): { most: number; joint: number } {
    let most = 0;
    let joint = -1;
    for (const [j] of this.loopBudgets()) {
      if (but?.has(j)) continue;
      const jt = this.mech.joints[j];
      const pA = jt.from.clone().applyMatrix4(this.poses[jt.bodyA]);
      const apart = pointOnB(jt).clone().applyMatrix4(this.poses[jt.bodyB]).sub(pA);
      const d = axisOf(jt.from, jt.to).transformDirection(this.poses[jt.bodyA]);
      if (jt.kind === 'slide') apart.sub(d.clone().multiplyScalar(apart.dot(d) - threadOpening(this, j)));
      let out = 0;
      if (jt.kind === 'revolute' || jt.kind === 'slide') out = new Vector3().crossVectors(axisOf(jt.from, jt.to).transformDirection(this.poses[jt.bodyB]), d).length() * STUD;
      if (apart.length() + out > most) [most, joint] = [apart.length() + out, j];
    }
    return { most, joint };
  }

  // The motion that moves a target's row at rate 1 on play (playMotion, a drag's last resort), or
  // null; for a spring's target (its key "j<joint>") the joint's two bodies count as what's driven.
  targetPlayMotion(t: Target): number[] | null {
    if (!this.options.loopPlay) return null;
    return this.nearOrigin((toModel) => {
      const basis = this.treeBasis();
      const [row] = inBasis([t.row], basis);
      const { size } = this.measures(-1, basis);
      const j = t.key?.startsWith('j') ? this.mech.joints[Number(t.key.slice(1))] : undefined;
      const z = this.playMotion((m) => dot(row, m), size, j ? [j.bodyA, j.bodyB] : []);
      return z ? toModel(fromBasis(z, basis)) : null;
    });
  }

  // A spring's slide (its target, key "j<joint>") moved `by` LDU on play and put back: how far it went
  // and how far that opened the loops (loopOpening), or null where no motion moves it on play. The
  // step is taken as a drag's on play is (advance keeping the slide, then closeFirmRows). For the
  // check's spring row, which names a shock absorber its push moves only on play (shock-on-play).
  playProbe(t: Target, by: number): { moved: number; opening: number; joint: number } | null {
    const motion = this.targetPlayMotion(t);
    if (!motion) return null;
    const j = Number(t.key!.slice(1));
    const state = this.snapshot();
    const from = this.slideOffset(j);
    return withCleanUp(() => {
      this.advance(motion, by, j);
      this.closeFirmRows(j);
      const { most, joint } = this.loopOpening();
      return { moved: this.slideOffset(j) - from, opening: most, joint };
    }, () => {
      this.restore(state);
    });
  }

  // How far off the most of the rules that take no play stands, in LDU: gears, couplings, strings, tyres and
  // holds. (The joints that close loops take play, see loopOpening.)
  firmOpening(): number {
    const gaps: number[] = [];
    const play: number[] = [];
    this.buildEquations(gaps, null, true, null, play);
    return gaps.reduce((most, g, i) => (play[i] ? most : Math.max(most, Math.abs(g))), 0);
  }

  private withinPlay(): boolean {
    if (this.firmOpening() > DEAD_POINT_GAP) return false;
    for (const [j, budget] of this.loopBudgets()) {
      const joint = this.mech.joints[j];
      const pA = joint.from.clone().applyMatrix4(this.poses[joint.bodyA]);
      const apart = pointOnB(joint).clone().applyMatrix4(this.poses[joint.bodyB]).sub(pA);
      const d = axisOf(joint.from, joint.to).transformDirection(this.poses[joint.bodyA]);
      if (joint.kind === 'slide') apart.sub(d.clone().multiplyScalar(apart.dot(d) - threadOpening(this, j)));
      let out = 0;
      if (joint.kind === 'revolute' || joint.kind === 'slide') {
        const dB = axisOf(joint.from, joint.to).transformDirection(this.poses[joint.bodyB]);
        out = new Vector3().crossVectors(dB, d).length() * STUD;
      }
      if (apart.length() + out > budget) return false;
    }
    return true;
  }

  // A motion that turns the joint (at rate 1, by `rate`) when none does exactly, taking up play
  // (see PLAY_RATE): of those that keep every other rule exactly (gears, tyres rolling and, more
  // strictly than usual, neither scrubbing nor lifting, holds, universal joints), the one that opens the loops least (by the length of the loops' rows
  // applied to it), the smallest (by `size`) only breaking ties, and taken only if it opens them
  // at most PLAY_RATE. Null if there's none. (A loop that fits only as built moves exactly for a
  // step, to first order, and not after: its rows, which repeat each other there, don't a hair
  // further on.)
  private playOpened = 0; // how far the last motion on play opens the loops, in LDU for each radian of the joint
  private playMotion(rate: (z: number[]) => number, size: (z: number[]) => number[], driven: number[]): number[] | null {
    const flat = this.playFlat(rate, size, driven);
    if (!this.drag.suspension || !this.standsOnSprings()) return flat;
    const opened = this.playOpened;
    const sprung = this.playSprung(rate, size);
    if (sprung && (!flat || this.playOpened * SUSPENSION_GAIN < opened)) return sprung;
    this.playOpened = opened;
    return flat;
  }

  // A drag that moves the model on its suspension (see Drag.suspension) goes on so on play: of the motions that
  // keep every rule but the loops and lift no tyre, the one that opens the loops least, its tyres scrubbing no
  // further than the frame rises or sinks over them, as an exact one may (see freeMotionsOf). With the tyres kept
  // from scrubbing at all and the frame still, as every other motion on play has them, the 42039's rear arm, whose
  // links fit to 0.00002 LDU after its first 0.01 radian, went on alone and opened them 48 LDU a radian.
  // How fast the frame turns counts as a joint's turning does. Left out, a motorcycle's leaning over its two tyres cost
  // nothing and spared its joints a little: pushed 5 LDU, the 42107 Ducati's rear arm laid it down by 0.7 radian.
  private playSprung(rate: (z: number[]) => number, size: (z: number[]) => number[]): number[] | null {
    const slip: Slip<BodyRow> = { sideways: [], travel: [], lift: [], rise: [] };
    const play: number[] = [];
    const basis = this.treeBasis();
    const rows = inBasis(this.buildEquations(null, slip, true, null, play), basis);
    const [sideways, lift, rise] = [slip.sideways, slip.lift, slip.rise].map((r) => inBasis(r, basis));
    const loops = rows.flatMap((row, i) => (play[i] ? [row.map((x) => x * play[i])] : []));
    if (!loops.length) return null;
    const motions = orthonormalize(nullSpace([...rows.filter((_, i) => !play[i]), ...lift], basis[0].length));
    const rates = motions.map(rate);
    if (!rates.some((r) => Math.abs(r) > EPSILON)) return null;
    const cost = motions.map((m) => [...loops.map((r) => dot(r, m)), ...sideways.map((r) => dot(r, m) * SPRUNG_SCRUB), ...[...size(m), ...basis.slice(0, 3).map((r) => dot(r, m))].map((x) => x * TIE_BREAK)]);
    const mix = solveSymmetric(gramOf(cost, cost), rates, 1e-12);
    const turns = mix.reduce((sum, a, k) => sum + a * rates[k], 0);
    if (Math.abs(turns) < EPSILON) return null;
    const z = combine(motions, mix.map((a) => a / turns));
    const far = (list: number[][]) => Math.hypot(...list.map((r) => dot(r, z)));
    if (far(sideways) > far(rise)) return null;
    this.playOpened = far(loops);
    return this.options.loopPlay || this.playOpened <= PLAY_RATE ? z : null;
  }

  // The motion on play of a drag that isn't on the model's suspension (see playMotion).
  private playFlat(rate: (z: number[]) => number, size: (z: number[]) => number[], driven: number[]): number[] | null {
    const slip: Slip<BodyRow> = { sideways: [], travel: [], lift: [], rise: [] };
    const play: number[] = [];
    const basis = this.treeBasis();
    const rows = inBasis(this.buildEquations(null, slip, true, null, play), basis);
    const loops = rows.flatMap((row, i) => (play[i] ? [row.map((x) => x * play[i])] : []));
    if (loops.length === 0) return null;
    // Each loop row's places that may not be 0, in order (see sortedPlaces): applied to a motion over
    // those only, the same sums to the last bit. Gone over whole, the 8110 Unimog's 2,196 loop rows on
    // 734 places took half of each play motion's 2.8 s, for its 653 motions.
    const loopPlaces = rows.flatMap((row, i) => (play[i] ? [sortedPlaces(row)] : []));
    // Tyres on the ground neither scrub nor lift here, so taking up play never stands in for
    // scrubbing more than allowed (a steered car that can't roll).
    const firm = [...rows.filter((_, i) => !play[i]), ...inBasis([...slip.sideways, ...slip.lift], basis)];
    const apply = (z: number[]) => {
      if (!allFinite(z)) return loops.map((row) => dot(row, z));
      return loops.map((row, l) => {
        const at = loopPlaces[l];
        if (!at) return dot(row, z);
        let sum = 0;
        for (let p = 0; p < at.length; p++) sum += row[at[p]] * z[at[p]];
        return sum;
      });
    };
    const free = orthonormalize(nullSpace(firm, basis[0].length));
    if (free.length === 0) return null;
    // The frame kept still if it can be, as in motionChoices: of the motions, those with no frame
    // part, if any of them turns the joint. Else a model standing on the ground rolled and tipped to
    // open its loops a hair less: the 42100 Excavator's bucket motor, all on play, rolled the truck
    // 0.97 LDU for each radian and swung a pin in its undercarriage round until two parts met; the
    // 8272 Snowmobile, on its one track's line, tipped as its ski arm swung, and didn't come back.
    // But not where what's driven (the joint's two bodies, or the part pushed) carries a tyre on the
    // ground, as in motionChoices too: turning it rolls the model, and kept still, the 42078 Mack
    // Anthem's front wheel went on turning in place on play for 0.4 rad, and the truck came back 25
    // LDU short.
    const rolls = this.contactTreads.some((i) => driven.includes(this.mech.treads[i].body));
    const still = rolls ? [] : orthonormalize(mixes(free, nullSpace(dotsWith(basis.slice(0, 6), free), free.length)));
    const motions = still.some((m) => Math.abs(rate(m)) > EPSILON) ? still : free;
    // The mix a of the motions with Σ a_k rate_k = 1 that makes aᵀ G a least, G holding how much
    // each pair of them opens the loops together, and turns the joints together times TIE_BREAK²:
    // a = G⁻¹ rates / (ratesᵀ G⁻¹ rates). (Not smallestTurning, which leaves out as no motion at
    // all a way to move that costs next to nothing, as a loop that all but fits does.)
    // The motions are first scaled to cost the same. What is counted as rounding (1e-12 of the dearest) is
    // then no motion that is only cheap beside another: among 309 that cost from 1e-8 to 4e5, the 42131's
    // blade tilt lost the one it has, which opens the loops by 0.022 LDU for each radian of the motor, and
    // was given one that opens them by 0.145 (or, before its rods had play, by 937).
    const least = (motions: number[][]): number[] | null => {
      const costOf = (m: number[]) => [...apply(m), ...size(m).map((x) => x * TIE_BREAK)];
      const even = motions.flatMap((m) => {
        const whole = Math.hypot(...costOf(m));
        return whole > 0 ? [m.map((x) => x / whole)] : [];
      });
      if (!even.length) return null;
      const cost = even.map(costOf);
      const rates = even.map(rate);
      const mix = solveSymmetric(gramOf(cost, cost), rates, 1e-12);
      const turns = mix.reduce((sum, a, k) => sum + a * rates[k], 0);
      return Math.abs(turns) < EPSILON ? null : combine(even, mix.map((a) => a / turns));
    };
    const shared = least(motions);
    if (!shared) return null;
    // Spread so, the least opening moves the whole model by a hair (the 9395's gear lever: 278 of 283
    // bodies). The bodies it moves by no more than that (PLAY_HAIR) are left still, where the rest can
    // move without them and open the loops no further.
    const against = (z: number[], b: number) => [0, 1, 2, 3, 4, 5].map((k) => dot(basis[6 * b + k], z) - dot(basis[k], z));
    const opens = (m: number[]) => Math.hypot(...apply(m)) / Math.abs(rate(m));
    const speeds = opens(shared) > QUIET_PLAY ? [] : Array.from({ length: this.bodyCount }, (_, b) => Math.max(...against(shared, b).map(Math.abs)));
    const most = Math.max(...speeds);
    const hairs = speeds.flatMap((v, b) => (b > 0 && v < PLAY_HAIR * most ? [b] : []));
    let z = shared;
    if (hairs.length) {
      const rows = hairs.flatMap((b) => [0, 1, 2, 3, 4, 5].map((k) => basis[6 * b + k].map((x, c) => x - basis[k][c])));
      const quiet = orthonormalize(mixes(motions, nullSpace(dotsWith(rows, motions), motions.length)));
      const own = quiet.length ? least(quiet) : null;
      if (own && opens(own) <= opens(shared) * QUIET_OPENS + QUIET_LEAST) z = own;
    }
    // With loopPlay, at any rate: how far the loops may open is the budgets' to say (see
    // withinPlay), a step at a time.
    this.playOpened = opens(z);
    return this.options.loopPlay || Math.hypot(...apply(z)) <= PLAY_RATE * Math.abs(rate(z)) ? z : null;
  }

  // The motion jointMotion chooses from these (orthonormal, in the tree basis's coordinates), by
  // how fast each turns the joint (`rate`) and all the joints (`size`).
  // With `tiers` (least motion, see leastTiers), the motion is chosen by them rather than by
  // `size` alone.
  private chooseMotion(joint: number, all: number[][], rate: (z: number[]) => number, size: (z: number[]) => number[], tiers?: Tier[]): number[] | null {
    return this.chosen(this.motionChoices(joint, all, rate, size, tiers));
  }

  // chooseMotion's answer from motionChoices': while a drag's holds are chosen, a rolling tyre's
  // motion that only parks the car doesn't count (see the end of motionChoices).
  private chosen(c: { motion: number[] | null; parked: number[] | null }): number[] | null {
    return c.motion ?? (this.drag.choosingHolds ? null : c.parked);
  }

  // chooseMotion's work: the motion chosen, and, where only a motion that parks a rolling tyre's
  // car was found (the last line), that one as `parked`, for chosen to take or not. Kept apart so
  // that a search can be reused whether or not holds are being chosen (see jointMotionNearOrigin).
  private motionChoices(joint: number, all: number[][], rate: (z: number[]) => number, size: (z: number[]) => number[], tiers?: Tier[]): { motion: number[] | null; parked: number[] | null } {
    const basis = this.treeBasis();
    // Asked to turn the joint at a rate of 1, one that doesn't is none: where every motion left turns it
    // only by rounding (4e-17), scaled up by as much it came out as no motion at all, zeros, taken for a
    // way to go. The step then moved nothing, its joints counted as strayed and were held for the drag,
    // and what holds the joint was never asked to give way (the 42063 BMW's pistons, at the top dead
    // centre they are built at, with its fork steered: see turnJointGivingWay).
    const thatTurns = (z: number[] | null) => (z && Math.abs(rate(z)) > 0.5 ? z : null);
    const smallest = (motions: number[][]) => thatTurns(tiers ? leastTurning(motions, rate, tiers, null, 1, this.openLoopCut ? OPEN_LOOP_TOLERANCE : undefined) : smallestTurning(motions, rate, size));
    // The motions that leave the frame (body 0) where it is: the mixes with no frame part. Where the
    // model stands on a ground body (see groundBody), that body too: what turns neither (a boom, the
    // steering) is parked; what can only slew the superstructure or swing the undercarriage round
    // under it (a slew), or move the whole machine (a drive), is left to the tiers, the last of which
    // keeps the ground body from turning (see leastTiers). Parked on the ground body alone, a drive
    // through the turntable's middle slewed the superstructure rather than drive the tracks (the
    // 42042 Crawler Crane), and the 8837's steering knob, whose gear crosses the turntable, slewed it.
    const ground = this.groundBody();
    const frameRows = ground > 0 ? dotsWith([...basis.slice(0, 6), ...basis.slice(6 * ground, 6 * ground + 6)], all) : dotsWith(basis.slice(0, 6), all);
    const still = all.length ? orthonormalize(mixes(all, nullSpace(frameRows, all.length))) : [];
    // Least motion: of those, the ones in which no tyre on the ground scrubs or lifts, if any
    // turns the joint, as the frame is kept still if it can be: all or nothing. A motion that
    // leaves the frame still may still drag the tyres across the ground, and nothing in the
    // tiers costs that (see leastScrub): the 8837 Pneumatic Excavator, whose frame is its upper
    // body, slewed its chassis round under it, all four tyres scrubbing, rather than steer.
    let gripped: number[] | null = null;
    if (tiers && this.drag.grip && this.slipRows.length && still.length) {
      const slips = dotsWith(this.slipRows, still);
      const grip = orthonormalize(mixes(still, nullSpace(slips, still.length)));
      if (grip.length) gripped = smallest(grip);
    }
    if (gripped) this.gripped = true;
    const parked = gripped ?? smallest(still);
    if (!parked) return { motion: smallest(all), parked: null };
    // A way that leaves the frame where it is, but only by a hair scaled up, is no way to turn the joint: what
    // spins hundreds of times as fast as it does in the best of all the motions. The 8466's track rod rolls on
    // its ball joints, which turns the steering wheel a hair, more the further it is steered. From 0.48 radian,
    // with its rear link joined, that hair counted: the rod was spun 1,900 times as fast as the wheel so that
    // the car stood still, and the wheel stopped as at a dead point; the car sliding 0.8 LDU a radian, as it did
    // until there, turns it on. Only where that best way does move the frame: one that turns it by 1e-8 is itself a
    // way that leaves it, out of rounding. Where the 42042 Crawler Crane's boom cables come taut, its boom and
    // pulley block go hundreds of times as fast as its lever's gear, a dead point of its own; by such a way, its
    // frame turning 3e-8, the gear went 0.03 radian further, and its parts came back 4.29 LDU off.
    if (tiers) {
      const fastest = (z: number[]) => {
        const w = this.turningIn(z, basis);
        let most = 0;
        for (let b = 3; b < w.length; b += 3) most = Math.max(most, Math.hypot(w[b] - w[0], w[b + 1] - w[1], w[b + 2] - w[2]));
        return most;
      };
      const spin = fastest(parked);
      if (spin > WILD_RATE) {
        let moving = smallest(all);
        // Where that spins as wildly, the best of those that keep what spins so still (the 8081's steering, as
        // its rear arm swings and the car sinks on its springs).
        if (moving && fastest(moving) > WILD_RATE && this.standsOnSprings()) {
          const goes = this.goesIn(moving, basis);
          const wild = goes.flatMap((v, j) => (j !== joint && Math.abs(v) > WILD_RATE ? [j] : []));
          const rates = all.map((z) => this.goesIn(z, basis));
          moving = smallest(orthonormalize(mixes(all, nullSpace(wild.map((j) => rates.map((r) => r[j])), all.length))));
        }
        const frame = moving ? Math.hypot(...basis.slice(0, 6).map((row) => row.reduce((sum, x, k) => sum + x * moving[k], 0))) : 0;
        if (moving && frame > FRAME_MOVES && fastest(moving) * WILD_RATE < spin) return { motion: moving, parked: null };
      }
    }
    const { bodyA, bodyB } = this.mech.joints[joint];
    if (!this.contactTreads.some((i) => [bodyA, bodyB].includes(this.mech.treads[i].body))) return { motion: parked, parked: null };
    // Least motion: the tyre's turning rolls the car, the tiers (what steers it among them) kept
    // still as they can be; taking the way that leaves the frame where it is out first, as below,
    // would leave the rest a hair of steering in each, and the tiers no way to keep it still.
    if (tiers) return { motion: smallest(all), parked: null };
    // The tyre's: of the motions that leave the frame where it is, the one way among them that
    // turns it is taken out (they're orthonormal, so that's the mix of them in proportion to how
    // fast each turns it), and the smallest of the rest that turns it, which rolls the car.
    const rates = still.map(rate);
    const turns = orthonormalize([combine(still, rates)]);
    const rest = orthonormalize(
      all.map((m) => {
        const u = m.slice();
        for (const g of turns) {
          let d = 0;
          for (let i = 0; i < u.length; i++) d += u[i] * g[i];
          for (let i = 0; i < u.length; i++) u[i] -= d * g[i];
        }
        return u;
      }),
      1e-6,
    );
    return { motion: smallest(rest), parked };
  }

  // Least motion's tiers, most important first, each saying how much a motion (in the tree
  // basis's coordinates) moves what it's about. A drag moves the first tier's as little as it
  // can, then of the motions that do that, the next tier's, and so on (see leastTurning): just as
  // holding things still keeps them still where the drag allows, but all of a tier at once, so
  // the order within it doesn't matter, and afresh each step, so nothing needs choosing again as
  // the model moves. (Before these, chooseMotion keeps the frame where it is, if it can be.)
  //   1. what slides or swivels on the car (a bumper on tiles, a gear lever on its ball)
  //   2. on a car on the ground, what steers it
  //   3. joints on friction pins, then what the grabbed part turns against
  //   4. every body's turning against the frame, but pulleys' (which a string turns): a gear
  //      freewheeling on a shaft turns on it rather than turning the shaft, and an assembly
  //      hanging on a turning axle stays level. Not the tyres' scrubbing, which the scrub rule
  //      already keeps within what's allowed (see leastScrub): weighed here too, a car would
  //      roll and swing round rather than let a tyre scrub a little (the 42037 Formula Off-Roader,
  //      rolling 41 LDU for each radian a suspension arm was raised)
  //   5. every joint's turning (`size`), which settles what's left
  //   6. every body's moving against the frame, for what no joint's turning settles
  // With SPARSE_FRICTION, tier 4 is friction instead, and sparse (see leastTurning: as few
  // things move as can, as static friction holds as many joints as it can rather than letting
  // each slip a little): every joint's turning; every body's turning against the frame, counted
  // by its parts, TURNING_WEIGHT as much (an assembly hanging on a turning axle, heavier than the
  // gears that would turn instead, stays level); and the tyres scrubbing sideways or lifting,
  // SCRUB_WEIGHT as much.
  private leastTiers(joint: number, turning: (z: number[]) => Float64Array, rateOf: (z: number[], i: number) => number, size: (z: number[]) => number[], basis = this.treeBasis()): Tier[] {
    // With no joint (joint < 0): a step that targets ask for (see targetStep), nothing grabbed.
    const grabbed = joint < 0 ? -1 : this.drag.turning?.joint === joint ? this.drag.turning.grabbed : this.mech.joints[joint].bodyB;
    const dot = (row: number[], z: number[]) => {
      let sum = 0;
      for (let c = 0; c < z.length; c++) sum += row[c] * z[c];
      return sum;
    };
    // A resting body on something other than what it's mounted on (a push rod on its cam) goes as
    // that moves it, not as a mount: kept still on its mount, it would keep the cam still too, and
    // the drag would go another way (the 42112 Concrete Mixer Truck's front wheel, rolled, turned its
    // steering instead once a lobe began to lift a rod).
    const riding = new Set((this.mech.rests ?? []).flatMap((r) => { const on = restingOn(this, r); return on && on.body !== this.mounts.get(r.body) ? [r.body] : []; }));
    const mounts = [...this.mounts].filter(([b]) => b !== grabbed && !this.frozen.has(b) && !this.drag.held.has(b) && !this.closingFollowers.has(b) && !riding.has(b));
    const mounted = (z: number[]) => mounts.flatMap(([b, m]) => [0, 1, 2, 3, 4, 5].map((k) => dot(basis[6 * b + k], z) - dot(basis[6 * m + k], z)));
    // The steering is kept still on a car on its tyres, and lifted too: in the hand, nothing turns a
    // knuckle against its chassis but friction in the steering, which holds it there (the 42053
    // Volvo EW160E, slewed in the hand, steered its front wheels; decision 90 of 2026-11-15).
    const steers = this.contactTreads.length > 0 || (this.options.lifted && this.mech.treads.length > 0);
    if (steers && !this.drag.steering) this.drag.steering = this.steeringBodies();
    // A drag that drives the steering through its gears (a steering knob) is meant to steer, so
    // the steering isn't kept still for it: kept still, the 8837 Pneumatic Excavator's knob,
    // whose gear crosses the turntable, slewed the excavator round instead. Nor, lifted, for a
    // drag that rocks a body counted as steering, about a level axis: the 8849 Tractor's front
    // axle, rocking on its steering shaft, turns the steering gear in it a little, so it counts;
    // with the steering kept still, its steering shaft turned as the axle rocked, where the
    // function has it stay. A drag about the upright (the 42053's slewing, which turns all its
    // tyres round together) still keeps it.
    const rocks = steers && this.options.lifted && this.drag.steering!.has(grabbed) && Math.abs(axisOf(this.mech.joints[joint].from, this.mech.joints[joint].to).transformDirection(this.poses[this.mech.joints[joint].bodyA]).dot(DOWN)) < LEVEL_AXIS;
    const keepSteering = steers && !rocks && (grabbed < 0 || !this.worksSteering(grabbed, this.drag.steering!));
    const steeringBodies = keepSteering ? [...this.drag.steering!].filter((b) => b !== grabbed && this.parentJoint[b] >= 0) : [];
    // Each by its joint's turning, but a body that turns on a shaft, on the shaft's own line, by its
    // own turning about that line against what the shaft turns in (its housing): as the hand holds
    // the steering against the chassis, not against the shaft. Counted by its joint, the 8110's
    // steering column connector on a drive axle (it rides on the axle, which the drive spins), turned
    // as the model rolled straight, so a drag of a ground wheel steered rather than roll straight,
    // till the left front leg met the axle frame (with its left front universal joint, which locks
    // the drive with the tyres held, so the connector counts as steering). Against its frame rather
    // than its housing, steering slewed with the 42053's upper body, which is the frame there (the
    // model is placed from it) while the chassis stands, and the 42080's cab didn't come back
    // (gate 749).
    const steeringAxes = steeringBodies.map((b) => {
      const link = this.parentLink(b)!;
      const housing = this.housing(b);
      if (this.drag.steering!.has(link.parent) || housing === link.parent) return null;
      const j = this.mech.joints[link.joint];
      return { axis: axisOf(j.from, j.to).transformDirection(this.poses[j.bodyA]), housing };
    });
    const steered = (z: number[]) => {
      const w = steeringAxes.some((d) => d) ? turning(z) : null;
      return steeringBodies.map((b, i) => {
        const a = steeringAxes[i];
        if (!a || !w) return rateOf(z, this.parentJoint[b]);
        const { axis: d, housing: h } = a;
        return d.x * (w[3 * b] - w[3 * h]) + d.y * (w[3 * b + 1] - w[3 * h + 1]) + d.z * (w[3 * b + 2] - w[3 * h + 2]);
      });
    };
    // Friction pins, and motors' outputs, which their gearboxes hold (see chooseHolds).
    const stiff = this.mech.joints.flatMap((j, i) => ((j.stiff || j.motor) && j.kind === 'revolute' && i !== joint ? [i] : []));
    // And slides that springs hold at rest (see Joint.springHeld), by how fast they slide: given
    // only where nothing else can move, as a friction pin gives.
    // A spring counts by its class's weight (decision 755: a soft one gives way before a hard one).
    const springs = inBasis(this.springRows(true), basis);
    const pins = (z: number[]) => [...stiff.map((j) => rateOf(z, j)), ...springs.map((row) => dot(row, z))];
    const pulleys = new Set((this.mech.strings ?? []).flatMap((s) => s.pulleys.map((w) => w.body)));
    const bodies = Array.from({ length: this.bodyCount }, (_, b) => b).filter((b) => b > 0 && b !== grabbed && !pulleys.has(b) && !this.closingFollowers.has(b));
    // With SPARSE_FRICTION, each body counts by how many parts it has: heavier.
    const mass = new Array(this.bodyCount).fill(SPARSE_FRICTION ? 0 : 1);
    if (SPARSE_FRICTION) for (const b of this.mech.bodyOf) if (b >= 0) mass[b]++;
    // A body balanced on the joint it turns on (its middle on the joint's axis: an
    // axle, a gear, a propeller) has its turning count against what it turns on (its parent in
    // the tree), which comes to how fast the joint turns, rather than against the frame: weight
    // keeps a part that hangs off its axle (a lever, a hook's block) level, but can't keep a
    // balanced one still, and what it turns on carries it round. The 855 Mobile Crane's boom
    // shafts, kept as still as they could be as the cab slewed, moved its boom extension out.
    // So does a train coupling's holder, which swivels about the upright: nothing keeps its
    // heading as its car rounds a curve, and its pin's friction carries it round.
    // So does any body that turns on an upright joint (nearer the model's up than the level as built;
    // see upright and leafBodies), balanced or not, on a layout or not, with the free-parts rule or
    // without (decision 475): gravity gives no torque about an upright axis, and less than about a
    // level one near it, so the pivot's friction carries the part round with what it turns on (where
    // it is a choice, see upright). Kept at its heading
    // against the frame, the 42031 and 42088 Cherry Pickers' baskets stood still in the world as
    // their booms' mounts slewed, the 8844 Helicopter's blades as its rotor turned, and a train
    // door, as its car rounded a curve, swung into the window beside it (the 7735, decision 446).
    // Only a free part, though, joined to what it turns on and nothing else (see leafBodies): what
    // else a body is joined to (a knuckle's tie rod, a link's other pin) sets its heading. Counted
    // against their parents, the 9395's steering links and knuckles chose otherwise, and its winch
    // stopped early.
    const centers = this.mech.centers;
    const couplings = this.couplingBodies ??= new Set(this.mech.roles.flatMap((r, i) => (r === 'coupling' ? [this.mech.bodyOf[i]] : [])));
    const leaves = this.pivotLeaves ??= this.leafBodies();
    const grabbedGroup = leaves.groups.get(grabbed)?.root ?? -1;
    const level = this.levelGrouped ??= this.levelGroups();
    // A wheel a track or a chain runs round (see Loop) is balanced on its axle, whatever links lie on it as
    // built: a link is a part of the wheel it was read with, but runs on round the loop. Taken for weight that
    // hangs off the axle, the links kept the 8851 Excavator's idlers from turning, and the beam the two are in
    // rocked on its pin to turn them less, till it met the beam below after 0.12 radian of the sprocket.
    // Not a wheel with more hanging off it than its links could put it off the axle by: the 42060's arm that
    // two of its chain's wheels turn on, or the 42094's idler with a stack of bricks read as part of it.
    const looped = this.loopWheels ??= this.linkedWheels();
    const against = bodies.map((b) => {
      const link = this.options.balanced && centers ? this.parentLink(b) : null;
      if (!link) return 0;
      // A body of a group hanging free on an upright pivot, against what carries the group (see
      // leafBodies): the whole group rides round with it, not only the part on the pivot. Not where
      // the drag turns a part of that group: its own joints then move, and counted against the
      // carrier, the group's other joints turned back against the drag (the 8012's leg, whose ankle
      // turned 0.4 rad with the knee 0.37 back, and didn't come home); there a lone part on its
      // pivot counts as it did before groups (see leaves).
      const group = leaves.groups.get(b);
      if (group && group.root !== grabbedGroup) return group.carrier;
      // A body of a group bridging a level line (see levelGroups), against the frame, all of it: what the
      // group is joined to turns on that line under it, and the group's own weight keeps it level. Its
      // pins, balanced on the line, counted against what they turn in, and the beam between them against
      // the frame, so the least turning swung the beam two thirds of the way round with the wheels: the
      // 42024 Container Truck's long pins in its rear hubs, a beam across them, swung into the chassis
      // beam p2 as the wheels turned, and its wheel and motor ways stopped.
      if (level.has(b)) return 0;
      const j = this.mech.joints[link.joint];
      if (j.kind !== 'revolute') return 0;
      if (couplings.has(b) || looped.has(link.joint)) return link.parent;
      const from = j.from.clone().applyMatrix4(this.poses[j.bodyA]);
      if (leaves.leaves.has(b)) return link.parent;
      const d = axisOf(j.from, j.to).transformDirection(this.poses[j.bodyA]);
      const off = centers![b].clone().applyMatrix4(this.poses[b]).sub(from);
      return off.sub(d.multiplyScalar(off.dot(d))).length() < BALANCE ? link.parent : 0;
    });
    // A gear turning on a body that carries a driving ring (see Options.freeClutch), a clutch gear,
    // costs FREE_CLUTCH_WEIGHT of a body: it's made to spin free on its shaft, which is what a
    // gearbox in neutral is. Counted, it and the other clutch gear on the shaft, each driven round
    // at its own rate, carried the free shaft round with them, two joints against one: the gearbox
    // model's output turned 0.44 radian for each radian of its input in neutral. Not nothing: at
    // nothing, what it drives could be turned at no cost in any tier where nothing else of it
    // counted, and a step took it in any amount: the 9395 Pick-Up Tow Truck's winch knob, its
    // free clutch gear p62 meshing on to the engine, spun the engine 31.6 times as fast as itself
    // and rolled the truck 58.7 LDU in a step of a thirtieth of a radian, flipping two long pins
    // in their holes; the winch then wound on, and came back 70.55 LDU and 151.3 degrees out.
    // The same for a clutch gear on a shaft that carries no ring, where it only idles between two
    // others: counted, its shaft turning round with it cost just what the shaft standing still did,
    // and the free clutch gear on the ring's shaft tipped it (the 9396 Helicopter's idler p1072 on
    // its winch's axle p570: the winch ran in neutral, and as the gears and the ramp were worked).
    const rings = this.ringBodies ??= new Set(this.mech.roles.flatMap((r, i) => (r === 'driving ring' ? [this.mech.bodyOf[i]] : [])));
    const free = bodies.map((b, i) => this.options.freeClutch && against[i] > 0 && !rings.has(b) && this.mech.gears.some((g) => g.body === b && (g.clutch || rings.has(against[i]))));
    const turns = (z: number[]) => {
      const w = turning(z);
      return bodies.flatMap((b, i) => {
        const a = 3 * against[i];
        const m = free[i] ? FREE_CLUTCH_WEIGHT * mass[b] : mass[b];
        return [m * (w[3 * b] - w[a]), m * (w[3 * b + 1] - w[a + 1]), m * (w[3 * b + 2] - w[a + 2])];
      });
    };
    const slipRows = this.slipRows;
    const scrubs = (z: number[]) => slipRows.map((row) => SCRUB_WEIGHT * dot(row, z));
    // What the grabbed part turns against (see housing) is kept as still as it can be against
    // the frame: a drag turns the part, as a hand holding the model by its frame would, rather
    // than swinging what it turns on the other way round it (the 8862 Backhoe's dipper, whose
    // cylinder drag swung the boom and carried the dipper round level, every body on it costing
    // nothing more for turning that way). Before the turning tier, which would choose that.
    const housing = this.drag.turning?.joint === joint && this.parentJoint[grabbed] === joint ? this.housing(grabbed) : 0;
    const housed = (z: number[]) => {
      if (housing === 0) return [];
      const w = turning(z);
      return [0, 1, 2].map((d) => w[3 * housing + d] - w[d]);
    };
    const turning4 = SPARSE_FRICTION
      ? { cost: (z: number[]) => [...size(z), ...turns(z).map((x) => TURNING_WEIGHT * x), ...scrubs(z)], sparse: true }
      : { cost: turns, bodies: bodies.length, stillness: this.options.stillness };
    // Each body's moving against the frame, at a point in its middle (the middle of its joints):
    // what's still free once no joint turns any more than it must is a body moving without
    // turning anything (a piston on a connecting rod that reaches no crank, sliding in its
    // cylinder), which is kept still rather than left any amount, as it would run off its end.
    const middles = bodies.map((b) => {
      const at = new Vector3();
      let n = 0;
      for (const j of this.mech.joints) {
        if (j.bodyA !== b && j.bodyB !== b) continue;
        at.add(j.from.clone().applyMatrix4(this.poses[j.bodyA])).add(j.to.clone().applyMatrix4(this.poses[j.bodyA]));
        n += 2;
      }
      return n ? at.multiplyScalar(1 / n) : null;
    });
    const moves = (z: number[]) => {
      const twist = (b: number) => [0, 1, 2, 3, 4, 5].map((k) => dot(basis[6 * b + k], z));
      const frame = twist(0);
      return bodies.flatMap((b, i) => {
        const c = middles[i];
        if (!c) return [];
        const t = twist(b).map((x, k) => x - frame[k]);
        const w = new Vector3(t[0], t[1], t[2]);
        const v = new Vector3(t[3], t[4], t[5]).add(w.cross(c));
        return [v.x, v.y, v.z];
      });
    };
    // A car on fewer than three tyres, which don't stand it up, has its own turning kept as
    // still as it can be, as its weight would: else nothing costs it, every tier being measured
    // against it, and turning a rear wheel of the 8865 Test Car, its front tyres built clear of
    // the ground, swung it round the other rear wheel and tipped it forward. Its sliders don't count: they keep
    // it from tipping, but slide any way, and rolled along by its one axle the 42045 Hydroplane Racer went 22 LDU
    // sideways in 57 and turned 4 degrees.
    const tipping = this.contactTreads.length > 0 && this.contactTreads.length < 3;
    const frameTurning = (z: number[]) => (tipping ? [0, 1, 2].map((k) => dot(basis[k], z)) : []);
    // A resting body following its support as the loops close (see advance): its joints' turning costs
    // nothing either.
    const followed = this.closingFollowers;
    const pulleyJoints = new Set((this.mech.strings ?? []).flatMap((s) => s.pulleys.flatMap((w) => (w.joint >= 0 ? [w.joint] : []))));
    const sizeHere = followed.size
      ? (z: number[]) =>
          this.mech.joints.flatMap((j, i) => {
            if (pulleyJoints.has(i) || followed.has(j.bodyA) || followed.has(j.bodyB)) return [];
            if (j.kind === 'revolute' || (j.kind === 'slide' && j.turns)) return [rateOf(z, i)];
            if (j.kind !== 'ball') return [];
            const w = turning(z);
            const [a, b] = [3 * j.bodyA, 3 * j.bodyB];
            return [w[b] - w[a], w[b + 1] - w[a + 1], w[b + 2] - w[a + 2]];
          })
      : size;
    // Where the model stands on a ground body (see groundBody), that body kept from turning in the
    // world, before anything is weighed for turning against the frame: every tier is measured against
    // the frame, so a slew could turn the superstructure or swing the undercarriage round on the
    // ground under it, and free-running tracks let the 42006 Excavator's turn on the spot at less
    // cost. Its turning only, not its moving: a drive through the turntable's middle (the 42042
    // Crawler Crane's) rolls the machine, which moves that body without turning it, rather than slew.
    // Not for a drag of a wheel on the ground itself, whose roll may turn the machine as it always
    // could: kept from turning, the 42080 Forest Machine, a wheel rolled and back, bent at its middle.
    const ground = this.groundBody();
    const { bodyA: dragA, bodyB: dragB } = joint < 0 ? { bodyA: -1, bodyB: -1 } : this.mech.joints[joint];
    const rolls = this.contactTreads.some((i) => this.mech.treads[i].body === dragA || this.mech.treads[i].body === dragB);
    const groundTurning = (z: number[]) => (ground > 0 && !rolls ? [0, 1, 2].map((k) => dot(basis[6 * ground + k], z)) : []);
    // In that drag, each track's twist on the ground: its contacts' sideways speeds, less their
    // average, which is the track's middle's scrub (see tyres). A track skids sideways freely so that a
    // model can turn on its tracks, and its middle's scrub is the only row that costs it; so turning on
    // the spot about one track's middle cost nothing, where rolling the other, free track turned its
    // sprocket and idlers against the frame (tier 4): the 42094 Tracked Loader, one sprocket turned two
    // turns, turned 128 degrees on the spot and went 311 LDU, where it should roll straight. Its own
    // tier, before tier 4, so that the drag rolls the free track rather than skid both round.
    const twists = rolls ? this.trackTwistRows(basis) : [];
    const twisting = (z: number[]) => twists.flatMap((rows) => {
      const speeds = rows.map((row) => dot(row, z));
      const mean = speeds.reduce((a, b) => a + b, 0) / speeds.length;
      return speeds.map((v) => v - mean);
    });
    // Two gears in mesh keep their distance, as their teeth do: pressed together they stop, and nothing else
    // here costs what parts them. The 8202 Bungee Chopper's idler, on an arm free to swing between two gears,
    // rolled round the one a wheel turned, its arm swinging into the frame, as that turned the arm a little
    // rather than the idler all the way.
    const partings = this.partingRows(basis);
    const parting = (z: number[]) => partings.map((row) => dot(row, z));
    // First, every other model in the file kept where it stands: one the drag isn't joined to doesn't move
    // with it (each frame is a model of its own, see frames). Measured against the frame, as the tiers
    // below are, a model rolled along with the dragged one at no cost: the 42062 Container Yard's second
    // vehicle, its wheels across the truck's, was carried 36.7 of the truck's 38 LDU, sliding sideways.
    const ownFrame = joint < 0 ? -1 : this.frameOf[this.mech.joints[joint].bodyA];
    const others = this.frames.filter((f) => f !== ownFrame);
    const otherFrames = (z: number[]) => others.flatMap((f) => [0, 1, 2, 3, 4, 5].map((k) => dot(basis[6 * f + k], z)));
    return [{ cost: otherFrames }, { cost: mounted }, { cost: steered }, { cost: pins }, { cost: housed }, { cost: frameTurning }, { cost: groundTurning }, { cost: twisting }, { cost: parting }, turning4, { cost: sizeHere, joints: true }, { cost: moves }];
  }

  // For each two spur gears in mesh whose middles can come apart, how fast they do, as a row in the tree
  // basis's coordinates, in radians (see below). See leastTiers' parting.
  private partingRows(basis: number[][]): number[][] {
    const n = 6 * this.bodyCount;
    // Up the tree from a gear's body, the bodies its middle stands still on: each joint about its own axis.
    const stillOn = (gear: { body: number; center: Vector3 }) => {
      const on = [gear.body];
      for (let link = this.parentLink(gear.body); link; link = this.parentLink(link.parent)) {
        const j = this.mech.joints[link.joint];
        const off = gear.center.clone().sub(j.from);
        const d = axisOf(j.from, j.to);
        if (j.kind !== 'revolute' || off.addScaledVector(d, -off.dot(d)).length() > 0.5) break;
        on.push(link.parent);
      }
      return on;
    };
    this.partingMeshes ??= this.mech.meshes.filter((m) => {
      if (m.kind !== 'spur') return false;
      const b = stillOn(this.mech.gears[m.gearB]);
      return !stillOn(this.mech.gears[m.gearA]).some((x) => b.includes(x));
    });
    if (!this.partingMeshes.length) return [];
    return inBasis(this.partingMeshes.map((m) => {
      const [a, b] = [this.mech.gears[m.gearA], this.mech.gears[m.gearB]];
      const [p, q] = [a, b].map((g) => g.center.clone().applyMatrix4(this.poses[g.body]));
      const d = q.clone().sub(p);
      // Across their axles alone: a clutch gear slid along its axle parts from nothing (the 9395's gearbox).
      const along = a.axis.clone().transformDirection(this.poses[a.body]);
      d.addScaledVector(along, -d.dot(along));
      // Over their distance, so an angle, as what tells a tier's cost from rounding is (NOISE in linalg.ts). In
      // LDU the rounding of gears far from the origin counted as parting them: closing the loops, the 9395
      // Pick-Up Tow Truck's boom went 0.003 to 0.08 LDU a step where its worm takes it 0.022, and came back
      // 0.35 LDU out.
      d.divideScalar(d.lengthSq() || 1);
      const row = new BodyRow(n);
      for (let k = 0; k < 3; k++) {
        addPointVelocity(row, b.body, q, k, d.getComponent(k));
        addPointVelocity(row, a.body, p, k, -d.getComponent(k));
      }
      return row;
    }), basis);
  }
  private partingMeshes: Mechanism['meshes'] | null = null;

  // For each track with two or more contacts on the ground, each contact's sideways speed as a row in
  // the tree basis's coordinates (sideways as tyres takes it, the track's first contact's axis setting
  // the sign). See leastTiers' twisting.
  private trackTwistRows(basis: number[][]): number[][][] {
    const n = 6 * this.bodyCount;
    const tracks = new Map<number, { axis: Vector3; rows: BodyRow[] }>();
    for (const i of this.contactTreads) {
      const tread = this.mech.treads[i];
      if (tread.track === undefined) continue;
      const p = this.contactPoint(i);
      if (!p) continue;
      const axis = tread.axis.clone().transformDirection(this.poses[tread.body]);
      const first = tracks.get(tread.track)?.axis;
      if (first && axis.dot(first) < 0) axis.negate();
      const sideways = new Vector3().crossVectors(new Vector3().crossVectors(DOWN, axis).normalize(), DOWN).normalize();
      const row = new BodyRow(n);
      for (let k = 0; k < 3; k++) addPointVelocity(row, tread.body, p, k, sideways.getComponent(k));
      if (!tracks.has(tread.track)) tracks.set(tread.track, { axis, rows: [] });
      tracks.get(tread.track)!.rows.push(row);
    }
    return [...tracks.values()].filter((t) => t.rows.length > 1).map((t) => inBasis(t.rows, basis));
  }

  // The radius of the circle the frame's origin is driving round right now, Infinity when
  // it's driving straight, or null if the frame can't move. (Only steering and rolling move a
  // car's frame, so this takes the free motion that moves the frame, if there's one.) It leaves
  // what working out the free motions sets as it was: the viewer's readout asks this between a
  // drag's steps, and the next step, or what the drag says when stuck, must not hear of it.
  frameTurningRadius(): number | null {
    const [scrubNeeded, leastScrub, slipRows] = [this.scrubNeeded, this.leastScrub, this.slipRows];
    try {
      return this.nearOrigin(() => this.frameTurningRadiusNearOrigin());
    } finally {
      [this.scrubNeeded, this.leastScrub, this.slipRows] = [scrubNeeded, leastScrub, slipRows];
    }
  }

  private frameTurningRadiusNearOrigin(): number | null {
    const all = this.freeMotions();
    const still = this.frameStill(all);
    let best: number[] | null = null;
    let bestSpeed = EPSILON;
    for (const m of all) {
      // Take out any part of it that leaves the frame where it is.
      const moving = m.slice();
      for (const b of still) {
        const d = moving.reduce((sum, x, i) => sum + x * b[i], 0);
        for (let i = 0; i < moving.length; i++) moving[i] -= d * b[i];
      }
      const speed = this.pointVelocity(moving, 0, new Vector3().applyMatrix4(this.poses[0])).length();
      if (speed > bestSpeed) {
        best = moving;
        bestSpeed = speed;
      }
    }
    if (!best) return null;
    const turnRate = new Vector3(best[0], best[1], best[2]).length();
    return turnRate < EPSILON ? Infinity : bestSpeed / turnRate;
  }

  // The free motions that leave the frame (body 0) where it is, made orthonormal.
  private frameStill(motions: number[][]): number[][] {
    if (motions.length === 0) return [];
    // Mixes a of the motions with  Σ a_k · (frame part of m_k) = 0.
    const rows: number[][] = [];
    for (let c = 0; c < 6; c++) rows.push(motions.map((m) => m[c]));
    const mixes = nullSpace(rows, motions.length);
    const combined = mixes.map((a) => {
      const v = new Array(motions[0].length).fill(0);
      a.forEach((ak, k) => motions[k].forEach((x, i) => (v[i] += ak * x)));
      return v;
    });
    return orthonormalize(combined);
  }

  // Moves the mechanism along a motion vector, scaled by `amount`, then closes any loops
  // (without turning the joint `keep`, if given). Keep steps small (a few LDU, a few
  // degrees): the motion is only exact at the start of the step.
  // Returns how far apart the joints are left (see closeLoops).
  advance(motion: number[], amount: number, keep = -1): number {
    this.notePivots(motion);
    // Least motion: a step that leaves the car where it is (steering it) keeps it there while the
    // loops are closed, and doesn't set it down again, as a car held still for a drag (see settle).
    // (Each model in the file by itself: see frames.)
    const parked = this.options.leastMotion && this.drag.turning !== null ? this.frames.filter((f) => !this.drag.held.has(f) && motion.slice(6 * f, 6 * f + 6).every((x) => Math.abs(x * amount) <= 1e-9)) : [];
    for (const f of parked) this.drag.held.add(f);
    try {
      return this.nearOrigin((_, fromModel) => {
        const m = fromModel(motion);
        // Least motion: the bodies the step leaves still against the frame are kept as still as
        // they can be while the loops are closed (see closeLoops). Not a body standing on its own
        // (a root other than the frame) that rests on nothing, held only by the loops: still in
        // the step only to first order, it's for closing them to move (the 8063 Tractor's
        // pistons, at top dead centre: kept still, closing the loops turned the crank back,
        // through the differential). A resting one is still kept still: the 858 Auto Engines'
        // crank jams a turn short if its push rods and rockers aren't.
        if (this.options.leastMotion && this.drag.turning !== null && this.options.closeStill > 0) {
          const most = Math.max(...m.map(Math.abs));
          const resting = new Set((this.mech.rests ?? []).map((r) => r.body));
          // A resting body follows what it stands on (decisions 317, 319 and 324): where the support it rests
          // on now moves in the step (a camshaft's lobe turning under a push rod at its top, still to
          // first order there), it isn't kept still, nor costs anything in closing's tiers (see
          // leastTiers), so closing the loops sets it on its support rather than turning the support
          // back (the 42112's camshaft, turned back through the open rear differentials until the step
          // was refused). Kept still, still, where its support is still too (the 858's push rods on
          // their plate, whose crank jams a turn short otherwise).
          const moving = (b: number) => [0, 1, 2, 3, 4, 5].some((k) => Math.abs(m[6 * b + k] - m[k]) > 1e-9 * most);
          this.closingFollowers = new Set((this.mech.rests ?? []).flatMap((r) => { const on = restingOn(this, r); return on && moving(on.body) ? [r.body] : []; }));
          this.closingStill = Array.from({ length: this.bodyCount }, (_, b) => b).filter((b) => b > 0 && (!this.rootPoses.has(b) || resting.has(b)) && !this.closingFollowers.has(b) && !moving(b));
        }
        // Least motion: what slides or swivels on the car (see findMounts) and the step leaves
        // still on it is held there while the loops are closed, as tier 1 kept it, but for
        // rounding (the 8865 Test Car's top axle, built at its end stop, slid a hair past it).
        // Not a resting body, which closing the loops sets down on what it rests on.
        const resting = new Set((this.mech.rests ?? []).map((r) => r.body));
        const scale = Math.max(1, ...m.map(Math.abs));
        const mountsHeld = this.options.leastMotion && !this.options.oneProblem && this.drag.turning !== null ? [...this.mounts].filter(([b, on]) => !resting.has(b) && !this.drag.held.has(b) && b !== this.drag.turning!.grabbed && [0, 1, 2, 3, 4, 5].every((k) => Math.abs(m[6 * b + k] - m[6 * on + k]) <= 1e-9 * scale)).map(([b]) => b) : [];
        for (const b of mountsHeld) this.drag.held.add(b);
        if (this.options.leastMotion && this.drag.turning?.joint === keep) this.drag.standing ??= this.standingOpen();
        const stood = keep >= 0 ? this.jointAngles[keep] : 0;
        // What stood open as the drag began, between two bodies that this step leaves still or moves by no more than a hair
        // (HAIR of the fastest), is not for the step to close, however many such hairs have moved it since. Kept only where
        // it still stood to a thousandth of an LDU (see stillStanding), a linkage left near its lock was let go after a few
        // of them: the rear arms of the 8880 Super Car steer its front wheels' links as they swing, by 9e-5 of their own
        // motion, and its front arm p105, left with its loops 0.002 LDU open, jumped by up to 1 LDU at the third step of
        // them, and sank 1.3 to 7 in a play. And kept as wide as it was then, not as wide as the last step left it: what
        // each closing leaves would add up (the 8466's loops, 5e-5 LDU open after p979 went 1.2 rad out and back) (1 January 2027).
        const began = this.drag.turning !== null && this.drag.turning.joint === keep ? this.drag.standing : null;
        const most = began?.size ? Math.max(...m.map(Math.abs)) : 0;
        const hardly = (b: number) => [0, 1, 2, 3, 4, 5].every((k) => Math.abs(m[6 * b + k] - m[k]) <= HAIR * most);
        const untouched = [...(began ?? [])].filter(([j]) => hardly(this.mech.joints[j].bodyA) && hardly(this.mech.joints[j].bodyB));
        this.move(m, amount);
        this.closingTurn = keep >= 0 ? this.jointAngles[keep] - stood : 0;
        // A support that arrives under a resting body in the step (a lobe coming round under a push
        // rod's foot that stood on the plate): where it rests on now, after the move, counts too.
        if (this.closingFollowers.size || this.mech.rests?.length) {
          const most = Math.max(...m.map(Math.abs));
          const moving = (b: number) => [0, 1, 2, 3, 4, 5].some((k) => Math.abs(m[6 * b + k] - m[k]) > 1e-9 * most);
          for (const r of this.mech.rests ?? []) {
            const on = restingOn(this, r);
            if (on && moving(on.body)) this.closingFollowers.add(r.body);
          }
          this.closingStill = this.closingStill.filter((b) => !this.closingFollowers.has(b));
        }
        let gap: number;
        try {
          const moved = this.options.loopPlay && this.closingStill.length ? this.snapshot() : null;
          // (In a step of no drag, the springs on their way home, what stood open before the drag that pressed them.)
          const standing = this.drag.turning === null ? this.drag.stoodBefore : this.drag.turning.joint === keep ? this.drag.standing : null;
          if (standing) this.closingStands = this.stillStanding(standing);
          if (untouched.length) this.closingStands = new Map([...(this.closingStands ?? []), ...untouched]);
          gap = this.closeLoops(keep);
          if (moved && gap > DEAD_POINT_GAP) gap = this.closeQuietly(keep, moved, gap);
        } finally {
          this.closingTurn = 0;
          this.closingStands = null;
          this.closingStill = [];
          this.closingFollowers = new Set();
          for (const b of mountsHeld) this.drag.held.delete(b);
        }
        this.settle();
        return gap;
      });
    } finally {
      for (const f of parked) this.drag.held.delete(f);
    }
  }

  // Sets the model back down on its tyres. The solver lets a tyre rise or sink a very little
  // (see freeMotions), and a car's rolling makes use of that to scrub less; step after step,
  // that would add up, and a car driving round in circles would slowly tip over. So after each
  // step, the whole model is moved as one, up or down and tipped about level directions,
  // as little as puts its tyres on the ground back where they touched it at the start (least
  // squares, since four tyres on a frame that can't twist may not all fit). Moving it all as
  // one opens no joint. A car held still (steering it, or frozen) isn't moved.
  //
  // A hook on a string is not tipped with it: it goes with what it hangs from, and hangs plumb there, on
  // as much string as before (see strings.ts). Tipped with the model, the 8258's hook stood 0.066 LDU
  // out of plumb after a step of 0.05 rad round a curve, where a step may leave 0.001, so the step was
  // refused: with its steering turned 1.2 rad or more, the truck could not roll at all.
  // It stands until the model's weight carries the hook. The sets with a hook on a string, 22 December
  // 2026: 855, 8258, 8270, 8273, 8285, 8856, 9391, 9396, 42038, 42042, 42052, 42069, 42075, 42092, 42108.
  private settle() {
    const hooks = (this.mech.strings ?? []).flatMap((s, i) => (s.hook && this.strings[i]?.hookOffset && this.rootPoses.has(s.hook.body) ? [{ s, h: s.hook.pulley + 1, body: s.hook.body }] : []));
    const hanging = ({ s, h }: (typeof hooks)[number]) => {
      const { circles, bodies, layout } = this.stringNow(s);
      return { from: hungFrom(circles, h), center: circles[h].center.clone(), heading: headingOf(this.poses[bodies[h - 1]]), length: layout.length };
    };
    const before = hooks.map((k) => ({ ...hanging(k), pose: this.rootPoses.get(k.body)!.clone() }));
    for (const f of this.frames) this.settleFrame(f);
    hooks.forEach((k, i) => {
      const was = before[i];
      const pose = this.rootPoses.get(k.body)!;
      if (pose.equals(was.pose)) return; // not settled
      const now = hanging(k);
      const turn = new Matrix4().makeRotationY(now.heading - was.heading);
      const center = was.center.clone().sub(was.from).applyMatrix4(turn).add(now.from);
      pose.copy(was.pose).premultiply(new Matrix4().makeTranslation(-was.center.x, -was.center.y, -was.center.z)).premultiply(turn).premultiply(new Matrix4().makeTranslation(center.x, center.y, center.z));
      this.updatePoses();
      // Up or down to the string's length: by how much it lengthens for a small way down.
      for (let round = 0; round < 3; round++) {
        const off = hanging(k).length - was.length;
        if (Math.abs(off) < LOOP_TOLERANCE) break;
        const small = 1e-3;
        pose.premultiply(new Matrix4().makeTranslation(0, small, 0));
        this.updatePoses();
        const rate = (hanging(k).length - was.length - off) / small;
        pose.premultiply(new Matrix4().makeTranslation(0, (Math.abs(rate) > 0.1 ? -off / rate : 0) - small, 0));
        this.updatePoses();
      }
    });
  }

  // Settles one model on its own tyres (see settle and frames), moving only the roots in it.
  private settleFrame(f: number) {
    const tyres = this.contactTreads.filter((i) => this.frameOf[this.mech.treads[i].body] === f && this.bearsNow(i));
    const contacts = tyres.length ? this.footing(f, tyres) : [];
    if (contacts.length < 2 || this.fixedBody === f || this.stillFrames.has(f) || this.frozen.has(f) || this.drag.held.has(f)) return;
    if (contacts.length === 2) return this.settleOnTwo(f, contacts);
    for (let round = 0; round < 3; round++) {
      // For each tyre, how its contact point would rise or sink (LDraw y) for each of: the
      // model moving down, turning about x, turning about z (about the origin); and how far it
      // has to go.
      const rows: number[][] = [];
      const wanted: number[] = [];
      for (const { point, height } of contacts) {
        const p = point();
        if (!p) continue;
        rows.push([1, -p.z, p.x]);
        wanted.push(height - p.y);
      }
      if (Math.max(...wanted.map(Math.abs)) < LOOP_TOLERANCE) return;
      const gram = [0, 1, 2].map((a) => [0, 1, 2].map((b) => rows.reduce((sum, r) => sum + r[a] * r[b], 0)));
      const [down, tipX, tipZ] = solveSymmetric(gram, [0, 1, 2].map((a) => rows.reduce((sum, r, k) => sum + r[a] * wanted[k], 0)), EPSILON);
      const tip = screwMotion(new Vector3(tipX, 0, tipZ), new Vector3(0, down, 0));
      for (const [root, pose] of this.rootPoses) if (this.frameOf[root] === f) pose.premultiply(tip);
      this.updatePoses();
    }
    this.settleRocking(f, contacts);
  }

  // A model on two tyres (a bike): up or down and pitched along the line between where they touch, never
  // leaned, which its tyres don't say. The 8838 Shock Cycle, its bars turned 68.7 degrees while lifted, was
  // set down with its front tyre 3.58 LDU in the ground, its fork being raked, and rolled on so, leaning over
  // until its stand touched.
  private settleOnTwo(f: number, contacts: ReturnType<Kinematics['footing']>) {
    for (let round = 0; round < 3; round++) {
      const [a, b] = contacts.map((c) => c.point());
      if (!a || !b) return;
      const [downA, downB] = contacts.map((c, k) => c.height - [a, b][k].y);
      if (Math.max(Math.abs(downA), Math.abs(downB)) < LOOP_TOLERANCE) return;
      const along = b.clone().sub(a).setY(0);
      const apart = along.length();
      if (apart < 1) return;
      // About the level line through a, square to the way to b, the way that takes b down.
      const across = new Vector3().crossVectors(along.divideScalar(apart), new Vector3(0, 1, 0));
      const settled = new Matrix4().makeTranslation(0, downA, 0).multiply(rotationAbout(a, across, Math.atan2(downB - downA, apart)));
      for (const [root, at] of this.rootPoses) if (this.frameOf[root] === f) at.premultiply(settled);
      this.updatePoses();
    }
  }

  // What setting a model down whole leaves (see settleFrame): four tyres on a frame that twists, one pair
  // on a beam that rocks on its hinge, may each stand off the ground by a little, and only the beam's
  // rocking puts them back. The 8826 ATX Sport Cycle's handlebars, turned 0.8 radian and back, left its
  // rear beam rocked 0.18 degrees and its tyres up to 0.16 LDU off the ground.
  // Not the hinge being dragged, nor one held or frozen, nor where everything already stands.
  private settleRocking(f: number, contacts: ReturnType<Kinematics['footing']>) {
    const still = (b: number) => this.frozen.has(b) || this.drag.held.has(b) || this.drag.heldToFrame.has(b);
    const rockers = this.rockers().filter(({ joint, tree }) => this.frameOf[this.mech.joints[joint].bodyA] === f && joint !== this.drag.turning?.joint && !this.drag.heldJoints.has(joint) && ![...tree].some(still));
    if (!rockers.length) return;
    for (let round = 0; round < 3; round++) {
      const rows: number[][] = [];
      const wanted: number[] = [];
      for (const { body, point, height } of contacts) {
        const p = point();
        if (!p) continue;
        const rocking = rockers.map(({ joint, tree }) => {
          if (!tree.has(body)) return 0;
          const j = this.mech.joints[joint];
          const pose = this.poses[j.bodyA];
          // The tree side turns with the joint's angle as its body B, against it as its body A (see updatePoses).
          const sign = tree.has(j.bodyB) ? 1 : -1;
          const arm = p.clone().sub(j.from.clone().applyMatrix4(pose));
          return sign * new Vector3().crossVectors(axisOf(j.from, j.to).transformDirection(pose), arm).y;
        });
        rows.push([1, -p.z, p.x, ...rocking]);
        wanted.push(height - p.y);
      }
      if (Math.max(...wanted.map(Math.abs)) < LOOP_TOLERANCE) return;
      const columns = rows[0].map((_, a) => a);
      const gram = columns.map((a) => columns.map((b) => rows.reduce((sum, r) => sum + r[a] * r[b], 0)));
      const [down, tipX, tipZ, ...rock] = solveSymmetric(gram, columns.map((a) => rows.reduce((sum, r, k) => sum + r[a] * wanted[k], 0)), EPSILON);
      const tip = screwMotion(new Vector3(tipX, 0, tipZ), new Vector3(0, down, 0));
      for (const [root, pose] of this.rootPoses) if (this.frameOf[root] === f) pose.premultiply(tip);
      rockers.forEach(({ joint }, k) => (this.jointAngles[joint] += rock[k]));
      this.updatePoses();
    }
  }

  private move(motion: number[], amount: number) {
    // Whether the model goes anywhere: steering a parked car drags its tyres round, but that
    // isn't rolling, and doesn't count towards their scrub rate (see freeMotions).
    const rolls = motion.slice(0, 6).some((x) => Math.abs(x * amount) > 1e-9);
    this.mech.treads.forEach((t, i) => {
      const pose = this.poses[t.body];
      const hub = t.center.clone().applyMatrix4(pose);
      // Turning positive about the axis a, with the ground below, carries the hub along down × a.
      const forward = new Vector3().crossVectors(DOWN, t.axis.clone().transformDirection(pose)).normalize();
      const rolled = this.pointVelocity(motion, t.body, hub).dot(forward) * amount;
      this.treadTravel[i] += rolled;
      const contact = this.contactTreads.includes(i) ? this.contactPoint(i) : null;
      if (contact) {
        const sideways = new Vector3().crossVectors(forward, DOWN).normalize();
        const scrubbed = Math.abs(this.pointVelocity(motion, t.body, contact).dot(sideways) * amount);
        this.treadScrub[i] += scrubbed;
        if (rolls && Math.abs(rolled) > MIN_ROLL) this.treadScrubRate[i] = scrubbed / Math.abs(rolled);
      }
    });
    this.mech.joints.forEach((joint, j) => {
      if (joint.kind === 'revolute') this.jointAngles[j] += this.jointRate(motion, j) * amount;
    });
    for (const [root, pose] of this.rootPoses) {
      const w = new Vector3(motion[6 * root], motion[6 * root + 1], motion[6 * root + 2]).multiplyScalar(amount);
      const v = new Vector3(motion[6 * root + 3], motion[6 * root + 4], motion[6 * root + 5]).multiplyScalar(amount);
      pose.premultiply(screwMotion(w, v));
    }
    this.updatePoses();
  }
}

// ---------------------------------------------------------------------------
// Helpers


// What is left of a row beyond what the orthonormal rows `of` reach.
function beyond(row: number[], of: number[][]): number[] {
  const left = row.slice();
  for (const h of of) {
    const d = left.reduce((sum, x, i) => sum + x * h[i], 0);
    for (let i = 0; i < left.length; i++) left[i] -= d * h[i];
  }
  return left;
}

// Whether two joints turn about one line (to within half a degree and an LDU, as built).
function onOneLine(a: Joint, b: Joint): boolean {
  const da = axisOf(a.from, a.to);
  const db = axisOf(b.from, b.to);
  if (new Vector3().crossVectors(da, db).length() > 0.01) return false;
  const offset = new Vector3().subVectors(b.from, a.from);
  return offset.addScaledVector(da, -offset.dot(da)).length() < 1;
}

// The lowest point of a circle (a tyre's tread at its middle), or null if the circle lies flat.
function lowestPoint(center: Vector3, axis: Vector3, radius: number): Vector3 | null {
  const down = DOWN.clone().addScaledVector(axis, -DOWN.dot(axis));
  if (down.length() < 0.01) return null;
  return center.clone().addScaledVector(down.normalize(), radius);
}



// Rotation by `angle` about the line through `point` along unit vector `axis`.
function rotationAbout(point: Vector3, axis: Vector3, angle: number): Matrix4 {
  const toOrigin = new Matrix4().makeTranslation(-point.x, -point.y, -point.z);
  const rotate = new Matrix4().makeRotationAxis(axis, angle);
  const back = new Matrix4().makeTranslation(point.x, point.y, point.z);
  return back.multiply(rotate).multiply(toOrigin);
}

// The rigid motion produced by keeping a twist (turn w, velocity v of the origin) for one
// unit of time: a turn about the twist's axis plus a slide along it.
function screwMotion(w: Vector3, v: Vector3): Matrix4 {
  const angle = w.length();
  if (angle === 0) return new Matrix4().makeTranslation(v.x, v.y, v.z);
  // A tiny turn: its axis can't be found accurately, but turning about the origin then moving
  // by v is the same to within angle². (Leaving out the turn would move a body far from the
  // origin by as much as angle × its distance, which closeLoops couldn't then close.)
  if (angle < EPSILON) return new Matrix4().makeTranslation(v.x, v.y, v.z).multiply(new Matrix4().makeRotationAxis(w.clone().divideScalar(angle), angle));
  const axis = w.clone().divideScalar(angle);
  const pointOnAxis = new Vector3().crossVectors(w, v).divideScalar(angle * angle);
  const slide = axis.clone().multiplyScalar(v.dot(axis));
  return new Matrix4().makeTranslation(slide.x, slide.y, slide.z).multiply(rotationAbout(pointOnAxis, axis, angle));
}

// The line points lie on, seen from above (their x and z), to within GROUND_TOLERANCE of it: its
// first point, its direction (horizontal) and how far apart its farthest two points are; or null
// where they don't all lie on one (see settleFooting).
function lineFromAbove(points: Vector3[]): { a: Vector3; dir: Vector3; far: number } | null {
  let [a, b, far] = [points[0], points[0], 0];
  for (const p of points) for (const q of points) {
    const d = Math.hypot(p.x - q.x, p.z - q.z);
    if (d > far) [a, b, far] = [p, q, d];
  }
  if (far <= GROUND_TOLERANCE) return { a, dir: new Vector3(1, 0, 0), far };
  const dir = new Vector3(b.x - a.x, 0, b.z - a.z).normalize();
  return points.every((p) => Math.abs((p.x - a.x) * dir.z - (p.z - a.z) * dir.x) <= GROUND_TOLERANCE) ? { a, dir, far } : null;
}

// How much of a motion (of size 1) may be left once those kept whole are taken out of it, and still
// be only the sliver that judging it lost of them (see freeMotionsOf). Of the 17 sets with such motions
// standing, slivers are 2.4e-5 at most (the 8466's doors), and what is left of any other is 0.33 or more.
const ASIDE_SLIVER = 1e-3;

// What counts as no travel, scrub or lift of a tyre, squared, for a motion of size 1 (see leastScrub):
// 3.2e-5 LDU.
const NO_SLIP = 1e-9;

// How many times as far as its springs slide a drag's motion must roll the model to be looked for again
// without rolling (see Kinematics.rocksInstead).
const ROLLS_FAR = 2;

// How far the tyres must rise or sink, for how far they travel, for a motion to count as the model moving
// on its suspension (see notRolling).
const RISES = 1;

// Of orthonormal motions of the model, the mixes in which its tyres rise or sink by at least RISES of how far
// they travel (or do neither). The others are the model rolling, with a hair of rocking on its suspension in
// some: a hair is all their scrub allows, as a tyre may scrub a share of what it travels, so with such a one
// among the free motions any rocking could be had for enough rolling (see Kinematics.rocksInstead). The false
// roll of the 42115 Lamborghini Sián rises 0.05 to 0.31 of its travel, its suspension's own motion 3.7 to 7.7 times its travel.
// Told apart by rise and travel before their scrub is judged, not after: the false roll's share of rocking
// grows as the suspension comes to scrub less, over any limit.
function notRolling(motions: number[][], travel: number[][], rise: number[][]): number[][] {
  const k = motions.length;
  if (!k) return motions;
  const [t, r] = [dotsWith(travel, motions), dotsWith(rise, motions)];
  const form = Array.from({ length: k }, (_, i) => Array.from({ length: k }, (_, j) => r.reduce((sum, row) => sum + row[i] * row[j], 0) - RISES * RISES * t.reduce((sum, row) => sum + row[i] * row[j], 0)));
  const { values, vectors } = symmetricEigen(form);
  if (values.every((x) => x >= -NO_SLIP)) return motions;
  return vectors.filter((_, e) => values[e] >= -NO_SLIP).map((y) => combine(motions, y));
}

// The mixes of `k` orthonormal motions that these rows (each its product with every motion) leave
// still, to within NO_SLIP.
function leftStill(dots: number[][], k: number): number[][] {
  const gram = Array.from({ length: k }, (_, i) => Array.from({ length: k }, (_, j) => dots.reduce((sum, r) => sum + r[i] * r[j], 0)));
  const { values, vectors } = symmetricEigen(gram);
  return vectors.filter((_, e) => values[e] <= NO_SLIP);
}

// Of orthonormal motions, the mixes in which the tyres scrub sideways by at most `limit` of how
// far they travel, as orthonormal motions. Worked out in the motions' own coordinates:
//   - mixes in which no tyre travels are kept only if no tyre scrubs (steering on its own);
//   - mixes in which tyres travel may add any of those, to scrub as little as they can; then
//     the directions whose scrub per unit of travel is at most `usual` are kept (rolling
//     straight, and a steered car turning round the centre that needs the least scrub). If
//     none is, but the one that scrubs least is within `limit`, that one alone is kept: a model
//     may allow its tyres more scrub (`limit`, more than `usual`) so that it can roll where it
//     otherwise couldn't, but not so that it may also roll in other ways that scrub more than
//     needed (a steered car scrubbing straight on, rather than following its steering).
// `needs.least` gets the least scrub any of them needs, as a fraction like `limit` (0 if none travels).
// Given `rolling`, the least scrub (squared) rolling needs, worked out already, that decides
// instead what's within `limit` (with the frame rising or sinking counted as travel, see
// freeMotions, a car moving on its suspension needs none): if rolling needs more, the
// directions within `usual` are kept all the same. With `keepStill`, the mixes in which no tyre
// travels are all kept, whether they scrub or not (a car steered where it stands, see
// freeMotionsApart).
function leastScrub(motions: number[][], slip: Slip, limit: number, usual = limit, needs = { least: 0 }, rolling?: number, keepStill = false): number[][] {
  const k = motions.length;
  const dot = (a: number[], b: number[]) => a.reduce((sum, x, i) => sum + x * b[i], 0);
  // Each row applied to each motion: rows × k.
  const scrub = slip.sideways.map((row) => motions.map((m) => dot(row, m)));
  const travel = slip.travel.map((row) => motions.map((m) => dot(row, m)));
  const gram = (a: number[][]) => Array.from({ length: k }, (_, i) => Array.from({ length: k }, (_, j) => a.reduce((sum, row) => sum + row[i] * row[j], 0)));
  const travelGram = gram(travel);
  // What counts as none, of travel or of scrub: a hair of the most travel any motion gives
  // (decision 520). Not of the most scrub as well: a car that can tip on its tyres has a direction
  // whose lift, counted as scrub (see freeMotionsOf), is huge for its size (2.6e5 on the 8020 Building
  // Set's car), and a tolerance taken from it was 2.6e-4, as much as rolling's travel (6.6e-4): part of
  // the roll was taken for a direction with no travel, and milder tips for directions that don't scrub.
  // Its road wheel, turned, tipped or pitched the car, which slid 690 LDU sideways for 0.166 rad where
  // rolling goes 5 LDU, and came back 3,692 LDU off, a working function on a false roll.
  const scale = Math.max(1, ...travelGram.map((row, i) => row[i]));
  const tiny = NO_SLIP * scale;

  // Directions (in the motions' coordinates) with no travel, Z, and with unit travel, C.
  const { values: tv, vectors: tvecs } = symmetricEigen(travelGram);
  const still = tvecs.filter((_, e) => tv[e] <= tiny);
  const moving = tvecs.flatMap((v, e) => (tv[e] > tiny ? [v.map((x) => x / Math.sqrt(tv[e]))] : []));
  // How much each tyre scrubs under a direction (in the motions' coordinates).
  const scrubOf = (d: number[]) => scrub.map((row) => dot(row, d));
  const kept: number[][] = [];

  // Still directions that don't scrub.
  const stillScrub = still.map(scrubOf);
  const stillGram = still.map((_, i) => still.map((_, j) => dot(stillScrub[i], stillScrub[j])));
  const { values: sv, vectors: svecs } = symmetricEigen(stillGram);
  svecs.forEach((y, e) => {
    if (keepStill || sv[e] <= tiny) kept.push(combine(still, y));
  });

  // Moving directions, each with the still mix that cancels most of its scrub: z = -(YᵀY)⁻¹ Yᵀ x.
  const best = moving.map((c) => {
    if (still.length === 0) return c;
    const x = scrubOf(c);
    const z = combine(still, solveSymmetric(stillGram, still.map((_, i) => -dot(stillScrub[i], x)), tiny));
    return c.map((value, i) => value + z[i]);
  });
  const left = best.map(scrubOf);
  const leftGram = best.map((_, i) => best.map((_, j) => dot(left[i], left[j])));
  const { values: mv, vectors: mvecs } = symmetricEigen(leftGram);
  const least = Math.min(...mv);
  if (mv.length) needs.least = Math.sqrt(Math.max(0, least));
  const needed = rolling ?? least;
  const threshold = needed <= limit * limit ? Math.max(usual * usual, needed) : rolling === undefined ? -Infinity : usual * usual;
  mvecs.forEach((y, e) => {
    if (mv[e] <= threshold) kept.push(combine(best, y));
  });
  // With keepStill (the second pick, see freeMotionsApart), a direction that scrubs more than
  // that is dropped only for the travel a mix of the kept ones gives with less scrub: what's left
  // of it, once such a mix with the same travel is taken off, is kept if its tyres scrub no more
  // than `limit` for the travel that only it gives. Front wheels steered about their kingpins
  // travel a little, one forward and one back, which rolling can't give, and scrub a little for
  // it (the 8081 Extreme Cruiser); a chassis sliding sideways as it goes fore and aft travels
  // much as rolling does, and scrubs hundreds of times as far as the little travel only it gives
  // (the 42081 wheel loader).
  if (keepStill) {
    const travelOf = (d: number[]) => travel.map((row) => dot(row, d));
    const keptMoving = mvecs.filter((_, e) => mv[e] <= threshold).map((y) => combine(best, y));
    const over = mvecs.map((y, e) => ({ y, e })).filter(({ e }) => mv[e] > threshold).sort((a, b) => mv[a.e] - mv[b.e]);
    for (const { y } of over) {
      const c = combine(best, y);
      const tc = travelOf(c);
      const tk = keptMoving.map(travelOf);
      const a = tk.length ? solveSymmetric(tk.map((t) => tk.map((u) => dot(t, u))), tk.map((t) => dot(t, tc)), tiny) : [];
      const rest = c.map((x, i) => x - keptMoving.reduce((sum, d, j) => sum + a[j] * d[i], 0));
      const tr = travelOf(rest);
      const sr = scrubOf(rest);
      if (dot(tr, tr) > tiny && dot(sr, sr) <= limit * limit * dot(tr, tr)) {
        keptMoving.push(rest);
        kept.push(rest);
      }
    }
  }

  return orthonormalize(mixes(motions, kept));
}

// How far `b` is from the cone of `columns`' falls: the least |Σ y_j columns_j + b| over y_j ≥ 0
// (non-negative least squares, Lawson and Hanson's way). 0 where b's rise is a sum of their falls.
function coneMiss(columns: number[][], b: number[]): number {
  const n = columns.length;
  const target = b.map((x) => -x);
  const x = new Array(n).fill(0);
  const passive = new Set<number>();
  const residual = () => target.map((t, r) => t - columns.reduce((sum, c, j) => sum + c[r] * x[j], 0));
  const solveOn = (set: number[]) => {
    const a = set.map((p) => set.map((q) => dot(columns[p], columns[q])));
    return solveSymmetric(a, set.map((p) => dot(columns[p], target)), 1e-12);
  };
  for (let round = 0; round < 3 * n + 3; round++) {
    const res = residual();
    const w = columns.map((c) => dot(c, res));
    let t = -1;
    for (let j = 0; j < n; j++) if (!passive.has(j) && w[j] > 1e-12 && (t < 0 || w[j] > w[t])) t = j;
    if (t < 0) break;
    passive.add(t);
    for (let inner = 0; inner < 3 * n + 3; inner++) {
      const set = [...passive];
      const z = solveOn(set);
      if (z.every((v) => v > 0)) {
        set.forEach((p, k) => (x[p] = z[k]));
        break;
      }
      let alpha = Infinity;
      set.forEach((p, k) => {
        if (z[k] <= 0) alpha = Math.min(alpha, x[p] / (x[p] - z[k]));
      });
      set.forEach((p, k) => (x[p] += alpha * (z[k] - x[p])));
      for (const p of set) if (x[p] <= 1e-15) {
        x[p] = 0;
        passive.delete(p);
      }
    }
  }
  return Math.hypot(...residual());
}
