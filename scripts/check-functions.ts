// Checks each real LEGO set's functions (curated.functions in data/sets/<set>.json, what each
// control is supposed to do) against what Kinebrick does with the set's model, and writes what it
// found into the set's generated section, afresh each time. Each function's control is worked
// both ways from where the model was loaded (after its `first` controls), as a drag on it would
// (holding what a drag holds): a turn of REACH radians, or a push of PUSH LDU for a slide. A way
// works if the control goes at least half that far (turning against what its shaft turns
// in, not just on its joint, which a shaft spinning back under it could make up), every part in `moves` moves and no part in
// `stays` does, each against the frame or the part it names. A function works if one way works
// for each of its controls; it partly works if something moves; otherwise it doesn't. Controls
// marked `together` are worked as one instead, all turning at once, as pushing a vehicle along
// turns its wheels: the first is worked, and the others turn with it (see turnTogether).
// Several controls not worked together each drive their own share of the parts (the 42070's
// four motors, each driving one wheel): such a function works if each control, worked by
// itself, goes far enough, moves at least one part in `moves` and none in `stays`, and every
// part in `moves` is moved by at least one of them. `movedBy` says which control moved which
// parts.
//
// A control the viewer would push, not turn, is pushed (see isPushed and pushMeasuring; `pushed`
// in its results says so): a part that hangs on a hinge but doesn't spin on it like a knob (a
// door, an arm of a linkage, a gear on a shaft that also slides). It is grabbed by a point on it
// and pushed the way its hinge carries that point, by the viewer's own steps (src/push.ts),
// until it has turned REACH or can go no further, and pushed back the same length. Until
// 2026-11-12 such a control was turned on its joint, as no drag in the viewer does.
//
// How much, too. For each part in `moves` and `stays`, it writes how far the part turned
// (radians) and slid (LDU) for each radian the control turned, adding up every step of the way
// it went (`rates`). Where tooth counts alone say how fast a part should turn (see gearRates:
// through differentials too, where controls turned together give both sides), it writes that
// (`expected`), and lists the parts more than RATE_OFF off it (`wrong`). A piston in `moves`
// should slide in its cylinder as far as its crank's turn says, whatever turned the crank (see
// sliderCranks): its `expected` is that, for each radian the control turned, and it's `wrong` if
// it slid more than RATE_OFF and STROKE_OFF off it (its `rates` are against the frame, as for any
// other part). And each
// way is worked back again, as a new drag: everything should come back to where it started
// (`back`: the furthest any part is left from it, LDU and degrees, but for a turn about a line
// it is free on, see furthest; `strayed`: parts left more than BACK away). Beside it, `torn`: the furthest any part is left against its frame. A model
// that comes back whole but stands somewhere else (rolled away, or tipped over) is far out by
// `back`, but not by `torn`.
//
// A steering function that is checked with the model lifted is run on the floor too, and the run
// says and stores what came out there (`floor`; see on-floor.ts). Only a report: no result reads it.
//
//   npm run functions                 every set with functions, but for the slowest (SLOW_OVER)
//   npm run functions -- --slow       only the slowest sets, left out of the plain run: hours,
//                                     before a merge to main
//   npm run functions -- 855 8880-1   only these sets: a name with a "-" is a set's whole name
//                                     (855-1, not 8855-1), one without is a set's number in full
//                                     (855: 855-1, 855-2, …)
//   npm run functions -- --jobs 4     how many sets to check at once (default: half the cores)
//   npm run functions -- --limit 20   stop a process (a set, or one function of a slow set) that
//                                     takes more than this many minutes (default 60), marking
//                                     the set as timed out
//   npm run functions -- --lock       steering's stops too (see LOCK), for now only reported
//   npm run functions -- --stops      where the viewer's collision stop would end each way (see
//                                     stopsReport), only reported
//   npm run functions -- --causes     no drags: only works out afresh why each function that
//                                     doesn't work doesn't (see causes.ts), from the results
//                                     already written, and writes each one's `cause`
//   npm run functions -- 855 --alone  every function that shares its set's process checked in one of its
//                                     own too, and compared (see alsoAlone), not one in twenty;
//                                     KINEBRICK_ALONE=1 asks the same, for a test runner
//   npm run functions -- --quick      only the quick sets (QUICK): a couple of minutes, for every
//                                     change; the whole check takes about an hour
//
// A set whose process fails (it runs out of memory, say) keeps its file as it was, and the run
// names it at the end and exits with 1: a file with no results must not be committed.
//
// Each set's results are compared with what it had before, and each function that comes out
// better or worse is listed as the run goes.
//
// Each function is checked on a model read anew for it alone (its shapes, mechanism and solver), so that
// nothing an earlier function left behind changes how it comes out. A set that took long the last time, or
// much memory, is checked a function to a process (see SPLIT_OVER): the whole check then takes about as long
// as its work shared out over the jobs, not as long as its slowest set. generated has the commit it was checked at (and
// "uncommitted": true if src/ or data/ had changes not yet committed, and "holds": true if checked
// with KINEBRICK_LEAST=0), the free-parts rule's mode (`freeParts`, see Options.freeParts), the date, how many functions came out each way, the model's loose
// parts, and one entry per function, in the same order as curated.functions: its result, how long
// it took (`seconds`), how far
// each control went each way, and the parts that didn't do what they should ("still": in `moves`
// but didn't move; "moved": in `stays` but did).

import { execFileSync, execSync, spawn } from 'node:child_process';
import { appendFileSync, closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { availableParallelism, homedir, loadavg, tmpdir } from 'node:os';
import { gunzipSync, gzipSync } from 'node:zlib';
import { basename, join } from 'node:path';
import { Line3, Matrix4, Quaternion, Vector3 } from 'three';
import { runSteps, turnFar } from '../src/pieces.ts';
import { apartCount, experiments, type Grazes, Kinematics, MAX_SCRUB, SCRUB_MARGIN, STEP_PART } from '../src/kinematics.ts';
import { PlacedPart } from '../src/ldr.ts';
import { rodApart } from '../src/inference/pistons.ts';
import { Joint, jointLeftOpen, libraryName, likeParts, Mechanism, meshedOtherwise, meshesChanged, meshNames, motorOutput, neverStops, turnsWithAWheel } from '../src/mechanism.ts';
import { type Obstacle, obstacleParts } from '../src/obstacles.ts';
import { airHeldAsBuilt } from '../src/airHeld.ts';
import { airDrive } from '../src/airDrive.ts';
import { AirPlay } from '../src/airPlay.ts';
import { leverAngleNow, type Place, placeAt, type ValveLever, valveLevers } from '../src/valves.ts';
import { type AirPairing, type AirTrace, pairTraces } from '../src/inference/air.ts';
import { canMove, heldInBodyByPins, pinsForDrag, pinsForShift } from '../src/pinSearch.ts';
import { aimJoint, goesByPushOnly, type Going, holdForPush, pointDirections, pushDirections, pushAsFarAs, pushOn, pushGoes, pushStep, turnRound } from '../src/push.ts';
import { HANG_RELEASE, hangOn, weightStop } from '../src/weigh.ts';
import { drivenSide, slipClutchParts } from '../src/slip.ts';
import { slidePart, staysWhereSlid } from '../src/slide.ts';
import { placements } from '../src/placed.ts';
import { collisionKey, Collisions, connectedPairs, keptFileName, pairNumber, PartMesh } from '../src/collisions.ts';
import { PUSH_FAR, pushLength } from './push-length.ts';
import { Cause, causeOf, CAUSES, Explained, Listed, onALoop } from './causes.ts';
import { type Goes, inWords, NO_WAY, statedWay, wentWay } from './ways.ts';
import { endSteps, endStrike, holdPawls, pawlStrike, settleKicks, stepsWorked } from '../src/steps.ts';
import { slidInstead } from './slid-control.ts';
import { Catch, catchShifts, findCatches, findSliders, inLastPlace, nearestPosition, positionToward, Slider, sliderMovedTo, sliderPosition } from '../src/shift.ts';
import { gearRates, line } from './gear-rates.ts';
import { turnOffAxis } from './back.ts';
import { loadModel, readParts } from './load-model.ts';
import { modelsOf, unreadTracks } from './unread-tracks.ts';
import { applyHolds, foundOf, readHolds } from './holds.ts';
import { alsoOnFloor, floorLine, floorRow, keepOnFloor, type OnFloor } from './on-floor.ts';
import { endlessKinds, endlessPart } from './endless.ts';
import { normalizePartName } from '../src/connections.ts';
import { BUDGET_MB, estimateMb, partCounts, peakMb, Pool, poolDir } from './check-pool.ts';
import { combine, solveSymmetric } from '../src/linalg.ts';
import { FREE_PINS, freeWithEveryPin, heldPins, onlyAgainstWorm, pinsByTrial, pinsToFree } from '../src/inference/friction.ts';
import { partShapes } from './part-shapes.ts';
import { pistonAt, sliderCranks } from './slider-cranks.ts';
import { digestOf } from './value-digest.ts';
import { keepReadings, type ListSays, listedInputs, type Reading, sameReadings } from './readings.ts';
import { type Standing, standingOf, standsWorse, standsWrong } from './standing.ts';

const SETS_DIR = join('data', 'sets');
// How far a control is turned each way (radians), or pushed (LDU) if it slides.
const REACH = 1.5;
// How far a control is turned each way, at most, when its parts would move too little at REACH:
// three turns, enough for a part beyond a worm or a linear actuator (the 42100 Liebherr R 9800's
// boom, through its actuators, goes 0.25 LDU at REACH and 3 at this).
const LONG_REACH = 6 * Math.PI;
const PUSH = 20;
// A part counts as moved if it went at least this far (LDU) or turned at least this much (degrees).
const MOVED = 1;
// A part counts as moving at all if it went at least this far (LDU) or turned this much (degrees).
const STIRRED = 0.01;
const LIMIT_MINUTES = 60;
// A drag is measured in pieces of this many radians (or LDU, for a slide), adding up how far each
// part went in each: a part geared up turns further than half a turn, which its pose alone can't
// tell.
const PIECE = 0.1;
// A control the viewer would push, not turn (see pushMeasuring), is pushed in steps of up to this
// many LDU, as the viewer's are (MAX_STEP in src/interaction.ts), or the part of it that KINEBRICK_STEP_PART asks.
const PUSH_STEP = STEP_PART;
// Pushed back, a control stops within BACK_ANGLE (radians) of where its joint began, and the
// last steps that shorten to get there are at least PUSH_LEAST (LDU).
const BACK_ANGLE = 1e-4;
const PUSH_LEAST = 1e-3;
// Such a control is grabbed by its part's middle, or a point this many LDU from it (see grabOf).
const GRAB = 10;
// How slow a part's middle may go, against the point GRAB off it, and count as on its hinge (see offHinge).
const ON_HINGE = 0.01;
// A part counts as moving by the wrong amount if its rate is more than this share off what its
// gears say.
const RATE_OFF = 0.03;
// A piston counts as sliding by the wrong amount if it's this far (LDU) off what its crank's turn
// says, besides RATE_OFF of it.
const STROKE_OFF = 0.1;
// After there and back, a part counts as having strayed if it's this far (LDU) or this much
// (degrees) from where it started.
const BACK = 0.5;
// Putting a torn model back by hand (see freeBack): at most this many steps, each moving no part
// more than FREE_BACK_STEP LDU against its frame, each step's loops closed within FREE_BACK_GAP
// (Kinematics' DEAD_POINT_GAP).
const FREE_BACK_STEPS = 40;
const FREE_BACK_STEP = 5;
const FREE_BACK_GAP = 1e-3;
// Steering's stops: with --lock, a steering function's control is also turned each way until it
// stops, or as far as this (radians: a steering wheel geared down may take turns from lock to
// lock), and how far it steered is written (`lock`: for each control, each way, the most any
// steered part turned, in degrees; how far the control turned; and whether a limit stopped it,
// it stuck, or it went the whole way). The steered parts are those in `moves` (not on the
// control's body): a wheel, turning on an axle within LEVEL of level, by how far its axle's
// heading turned against the frame, seen from above; and a knuckle, turning on a joint within
// LEVEL of upright on something that doesn't (the frame, a suspension arm), by how far it turned
// against the frame. The turn stops, as in the viewer, where parts meet (see collisions.ts) or at
// a limit.
const LOCK = 4 * Math.PI;
const LEVEL = Math.PI / 6;
// A track's links (LDraw's Technic Chain Tread parts), by a path's skin (see trackRead), placed in
// a set's file as their own part ("42069 - 88323.dat") too.
const TRACK_SKIN = /(^|[ \/])(3873|15379|57518(c\d+)?|88323(c\d+)?|69900|69910|71372k0\d|68[012])\.dat$/;
const STEERING = ['rack-steering', 'linkage-steering', 'multi-axle-steering', 'fork-steering', 'articulated-steering', 'swivel-axle-steering'];
const locks = process.env.KINEBRICK_CHECK_LOCK === '1';
// With --stops, each way of each control also notes where the viewer's collision stop would first
// have ended it (see Collisions.check): the pair of parts that met, and how far the control had
// turned then (radians, or LDU for a slide), against how far the check turned it. Only reported:
// it changes no result (decision 166 of 2026-11-17, to measure whether the check should stop
// where the viewer does).
const stopsReport = process.env.KINEBRICK_CHECK_STOPS === '1';
// The check stops where the viewer stops: a turn or push that would bring two parts to push into
// each other is stopped there (see Collisions.check), and the way is judged as one stopped at a
// limit (decision 186 of 2026-11-18): far enough once the control turned more than 0.001, working
// if every listed part moved MOVED and no part to stay did. On by default; KINEBRICK_COLLIDE=0
// turns it off, for comparing. Each stop is noted in `collisionStops`, as with --stops.
const collide = process.env.KINEBRICK_COLLIDE !== '0';
// KINEBRICK_GROUND_COUNT=1: each turn's would-be ground stop (see bothWays), printed for each function.
const groundCounts: Record<string, unknown>[] = [];
// Where the friction pins pinsToFree names (from the build with every pin free) don't let a
// control move, or a listed part held fast come loose, the pins are found by trying them in the
// build as read (see pinsByTrial; decision 126 of 2026-11-16). On by default;
// KINEBRICK_PIN_TRIAL=0 turns it off.
const pinTrial = process.env.KINEBRICK_PIN_TRIAL !== '0';
// A way counts toward a result only if its control moved: turned at least 0.01 (radians, or LDU
// for a slide), or, pushed, went 0.01 LDU. A listed part's motion with the control at rest counts
// for nothing (decision 121 of 2026-11-16: the 8272 Snowmobile's ski came out partly on parts
// that moved while its control stood still). On by default; KINEBRICK_CONTROL_MOVED=0 turns it off.
const controlMovedRule = process.env.KINEBRICK_CONTROL_MOVED !== '0';
// A part left still that the control does move, at a rate that isn't zero (more than SLOW_RATE:
// below it, a rate is rounding), has moved too little, not been held fast: its cause is too-little, not part-fixed,
// and the longer turn is tried (decision 121 of 2026-11-16: the 42052 Heavy Lift Helicopter's
// doors, which a worm and a toggle move 0.001 radians for each radian of the control, read as
// fixed). So too where its cause is not-driven: a part the control moves at a rate is driven,
// however slowly (the 8258 Crane Truck's function 5, whose linear actuator's piston slides 0.2 LDU
// for each radian of the control). And for a function whose controls share out its parts, the
// longer turn is tried when the cause the controls come to together is too-little (the 42081
// Volvo Concept Wheel Loader's function 2, whose piston slides 0.6 LDU for each radian). So too
// where its cause is control-jammed, the cause of a control that goes only on play, and the control
// went its whole reach all the same: it isn't jammed (the 42131 Cat D11's ripper, whose two
// actuators need 3.6 radians). On by default; KINEBRICK_SLOW_PARTS=0 turns it off.
const slowPartsRule = process.env.KINEBRICK_SLOW_PARTS !== '0';
const SLOW_RATE = 1e-6;
// With --lock, each model's part shapes (see partShapes), read before it's checked.
const shapesOf = new Map<string, { name: string; shape: PartMesh[]; empty?: string }[]>();
// With --stops, the pairs of each model's parts that touch as built, from its kept file (see
// collision-pairs.ts), as the viewer takes them; null where the kept file's key doesn't match.
const keptNearOf = new Map<string, [number, number][] | null>();
// The quick sets: between them, every kind of mechanism the check can work (in the mechanism
// catalog), but two only the slow 42054 and 42055 have, chosen for the least time the check
// takes: about 6 minutes of one core's time in all, at 0.850.
// A set that took more than this many seconds the last time, or more than this much memory in MB, is checked a
// function to a process. The memory, as a process that reads a large model again and again grows with each (the
// 42115's to 5.7 GB, where no function of it alone takes over 3.4), though it keeps nothing of the ones before.
// A set that took more than this many seconds the last time is checked a function to a process.
const PIECES_TRIED = process.env.KINEBRICK_PIECES; // (see piecesTried)
const SPLIT_OVER = 300;
const SPLIT_OVER_MB = 1500;
// Of the functions that share a process, one in this many is checked in a process of its own too, and must
// come out the same digit for digit (see alsoAlone).
const ALSO_ALONE = 20;
// A set that took more than this many seconds of work the last time is left out of the plain run,
// which is run whenever it's wanted, and checked by `--slow` (or when named), before a merge to
// main: 2 hours. Only the 8110 Unimog does (5 to 6 hours of work; 2 hours side by side, as long
// as its slowest function). Its results stay as its last check left them, with their commit and
// date.
const SLOW_OVER = 7200;
// How long a process may take in the slow check, in minutes, where --limit doesn't say.
const SLOW_LIMIT_MINUTES = 240;
const QUICK = ['8270', '42107', '8849', '42061', '42109', '8001', '8204', '8245', '8851', '8856', '8208', '8448', '8824', '8202', '42084', '42074', '42071', '8845', '8837', '858', '8074', '42063', '42057', '42065', '956', '8081', '8049', '8416', '42112', '42129', '9394', '42000', '42114'];

type Stop = 'meets' | 'limit' | 'stuck' | 'free';
// What stopped a drag short of its reach: the end of a slide's or rack's travel, a dead point,
// no motion left that turns the joint, or a step that couldn't be taken. Or the end of a
// linkage's travel: a dead point reached once a part the function lists to move has turned far
// enough (see farEnough). Or a push that has gone as far as a push goes (see pushLength), nothing having
// stopped it: it carries the control along, hardly turning it.
type Halt = 'limit' | 'dead point' | 'end of travel' | 'no motion' | 'stuck' | 'push ran out';
// With --causes, nothing is dragged: each failing function's cause is worked out afresh.
const causesOnly = process.env.KINEBRICK_CAUSES === '1';
// Whether a turn that stops at a dead point can be at its end of travel (see farEnough; decisions
// 104, 106 and 115). On; off with KINEBRICK_DEAD_POINT_TRAVEL=0, for measuring.
const DEAD_POINT_TRAVEL = process.env.KINEBRICK_DEAD_POINT_TRAVEL !== '0';
// The air (decision 513; on by default since decision 574): each pneumatic cylinder that its air
// holds with the valves' levers as built is held so (see airHeldAsBuilt, Kinematics.holdByAir), in
// every reading of the model, and a function whose control is a valve's lever is worked by its
// places, the air's drive run at each (see checkByLever). KINEBRICK_AIR_HELD=off turns it off.
const AIR_HELD = process.env.KINEBRICK_AIR_HELD !== 'off' && process.env.KINEBRICK_AIR_HELD !== '0';
// Whether a part the function lists to move counts as moved if it got MOVED or more from where
// it started at any step on the way, not only by where it ends (decision 116): a piston, a crank
// pin or a rocker that goes round ends near its start when the turn happens to end near a whole
// turn (the 42075's pistons, their crank turned 5.8 radians). The farthest it got, not the path
// it went, so that small jitter over many steps can't add up. On; off with
// KINEBRICK_MOVED_ON_THE_WAY=0, for measuring.
const ON_THE_WAY = process.env.KINEBRICK_MOVED_ON_THE_WAY !== '0';
type Result = 'works' | 'partly' | 'no' | 'skipped' | 'not checked' | 'error';
interface Checked {
  result: Result;
  seconds?: number; // how long the function took to check
  scrub?: number; // the tyres' scrub allowance the function was raised to, percent, where a motion needed more than the model's (see raiseScrub)
  peak?: number; // the most memory its process took, in MB (see check-pool.ts)
  turned?: [number, number][]; // each control's turn against what its shaft turns in (or push), each way
  stepAsked?: [number, number][]; // each control's, each way: what the check asked where the pull ended on a stop that stepped a wheel (a strike, a stepper's end), else 0 (decision 449)
  still?: string[];
  moved?: string[];
  rates?: Record<string, [number, number]>[]; // for each control, in the way taken, each listed part's turning and sliding for each radian it turned
  hookUp?: Record<string, number>[]; // for each control, in the way taken, how far each listed part that hangs on a string goes up for each radian the control turns the positive way (LDU; below 0, down; see hookUpOf)
  goes?: (number | null)[]; // for each way the row states (see Fn.goes), how far its part goes that way for each radian the control turns as stated (LDU; below 0, it goes the wrong way); null where the control didn't turn
  expected?: Record<string, number>[]; // for each control, what its gears say for the parts that have a say
  wrong?: string[];
  back?: [number, number][][]; // for each control, each way: the furthest a part is left after there and back (LDU, degrees)
  ownBack?: ([number, number] | null)[][]; // the ways whose way back went through the poses the drag had kept (see Kinematics.trail), null for the others: how far out the solver's own way back ends, without them. A person meets it where the poses no longer hold: another control worked in between, or anything moved. It doesn't decide the result
  springsHome?: ([number, number] | null)[][]; // for each control, each way: let go at the way's end, its springs came home through the poses the drag had kept (see Kinematics.springsBackOnTrail): how far out they are left (LDU), and how far by the solver's own way alone; null for the others. It doesn't decide the result
  homeOpen?: (number | null)[][]; // for each control, each way: the springs let go at the way's end, how much further open than the turn left them any step of their way home had the loops (LDU); null where no spring was out. Not there: no way left a spring out, or it was not measured. It doesn't decide the result
  torn?: [number, number][][]; // `back` again, against the part's frame: how far the model came back torn, wherever it stands
  freeTurned?: boolean; // torn, but only where the model moves freely with the control held: put back by hand, every part is back (see freeBack)
  lock?: [number, number, Stop][][]; // for each steering control, each way: its steered parts' most turn (degrees), its own turn (radians), and what stopped it (see LOCK)
  strayed?: string[];
  why?: string[];
  stop?: (Halt | null)[][]; // for each control, each way: what stopped it short of its reach, if anything did
  pushed?: boolean[]; // for each control: whether it was worked by a push, as the viewer would, not a turn (see isPushed)
  springs?: Record<string, number>; // a spring row (see checkSpring): for each shock absorber in `moves`, the share of its travel it went from rest
  hung?: { drop: number; settled: number; tilt: number; tiltAt: number; unsettled: number; carried: number; stop?: boolean[] }; // a hangs row (see checkHangs): how far the hanging parts' centre of weight came down as released (LDU) and in how many steps, the most any named part tilted from its place of rest (degrees) and at which of the control's steps, how many steps were not at rest after their settling, the most what carries them turned (degrees), and which ways ended at a stop
  returnOpens?: number; // a spring row: how far the springs' return on play opened the loops at most, in LDU for each LDU of slide (Kinematics.returnOnPlay); absent where every step was exact
  onPlayLoop?: { shock: string; opening: number; joint: string }[]; // a spring row: each named shock absorber no control's exact motion slides but a control's drag on play does (shock-on-play), how far that drag leaves its loop open (LDU), and the two parts of the joint most open
  settled?: number; // a spring row: the steps of settling (1/30 s each) until every spring was at rest, or SETTLE_STEPS where one was not
  slipped?: { way: number; end: boolean; said?: string; to?: number; on?: number; stood?: number; again?: boolean; clutch?: string[] }[]; // a slip row (see checkSlip): for each way, whether it met an end (`said`: that it met none within the limit, and so isn't judged), how far the control turned to it (rad), how far on past it (rad), how far the driven side moved meanwhile (LDU or degrees, the more), whether turned back it drove again, and the clutches freed
  movedBy?: string[][]; // for a function with several controls not worked together: for each control, the parts in `moves` it moved
  collisionStops?: [number, number, number, number, number, number][]; // with --stops: for each way a collision would have stopped, its control (by place), way (1 or -1), the two parts that met, how far the control had turned then, and how far in all (see stopsReport)
  shiftPressed?: number[]; // the friction pins a press with Shift freed for the control, where the function came out better so than as read (see pinsForShift)
  wrongBy?: string[][]; // for a function with several controls not worked together, if any moved a part in `stays`: for each control, those it moved
  judged?: number[]; // for a function that doesn't work: for each control, which way (0 or 1, as in `turned`) its cause was judged from, so that --causes judges it so too
  freed?: number; // how many friction pins were freed for its control, which had no motion (see pinsToFree)
  freedFor?: { pin: string; for: string }[]; // each pin freed, and the part it was freed for: the control, a part in `moves`, or the control after its first steps (decision 304)
  onPlay?: number; // how far its drags went on play, all ways together (radians, or LDU for a push; see Kinematics.onPlay): a record, read beside `turned`
  pivoted?: { slide: number; rise: number; tyre: string }; // a steered tyre on the ground pivoted about its steering axis, sliding and rising this much at most (LDU for each radian of the control; see Kinematics.pivoted): used, not needed, so read beside the result
  plungedPast?: Record<string, number>; // each drive shaft's sliding end that went further along than its axles' holes give, and by how much at most (LDU; see Kinematics.notePlunged): a record, nothing stops it there
  cause?: Cause; // for a function that doesn't work: why (see causes.ts)
  detail?: string; // the part the cause is about
  floor?: OnFloor; // a lifted steering row, run on the floor too (see on-floor.ts): only a report
  air?: { place: 'down' | 'up'; drove: Record<string, number>; stopped: Record<string, string>; movedParts: string[] }[]; // a function worked by a valve's lever (see checkByLever): for each place, how far each driven cylinder went (LDU, + out, - in), why each stopped, and the listed parts it moved
  way?: WayShare & { why: string[]; freed: number }; // (internal) with --way: that control's share, its notes and freed pins, for the process that put it to work (see combineWays)
}
interface Fn {
  control?: string | string[];
  mechanisms?: string[];
  moves?: string[];
  stays?: string[];
  // Worked before the control, in order: a driving ring slid `by` LDU to its nearest click-in
  // place, or with `place` to the click-in place at which it stands against that part (the clutch
  // gear it locks: "p2726 18946"; decision 623, a selector set by place, see positionToward); with
  // `slide`, a part slid along its axle `by` LDU, the sign along the part's own axis that runs that
  // way, as far as it goes before something stops it (see slideFirst); else the control's joint
  // turned `by`.
  first?: { control: string; by?: number; place?: string; slide?: boolean }[];
  // A pneumatic function, its control a valve's lever (decision 559's form, decision 574): the
  // function the pump is (it is not asked for: pressure is not modelled), and for each cylinder the
  // way its place drives it, with the page that says so, "by the valve rule, no page", or "no
  // page" (then only that the two places drive it opposite ways).
  air?: string;
  ways?: Record<string, { down?: 'extend' | 'retract'; up?: 'extend' | 'retract'; source: string }>;
  together?: boolean; // the controls are worked as one, turning together (see turnTogether)
  // Parts whose bodies are frozen while the control is worked, as the viewer's Alt-click freezes
  // them: what the function's text says is held (the 8464's drive, for its differentials). Or,
  // by control, the parts each one's working holds (the 42000's "turning one rear wheel with the
  // other held": each rear wheel holds the other).
  held?: string[] | Record<string, string[]>;
  // The model lifted off the ground while the control is worked, as the viewer's "Lift off the
  // ground" option has it (see Options.lifted in kinematics.ts): what the function's text says is
  // done with the model in the hand (a differential worked with its drive held).
  lifted?: boolean;
  // A spring row (decision 755, the orchestrator's rule of 2026-12-21): the control is the sprung part
  // a hand pushes (a hub, an axle's carrier), `moves` names the shock absorbers, and the springs bring
  // it back when let go (see checkSpring). Set by the function's list, so that a suspension function
  // checked by hand there and back keeps its rule until its list is rewritten.
  springBack?: boolean;
  // A hangs row (decision 755, stage 2, the orchestrator's rule of 2026-12-21): the parts that hang by
  // their weight (a bucket on its hanger, a grab on its pivots), kept hanging as the control moves what
  // carries them (see checkHangs).
  hangs?: string[];
  // A slip row (decision 755, stage 4, the orchestrator's rule of 2026-12-21): the function says its
  // clutch slips at an end; the control is run to its stop and on past it (see checkSlip). Set by the
  // function's list, so that a function with a slip clutch on its path keeps its rule until then.
  slips?: boolean;
  // The function that the same hand works on the same part when it moves it the other way, by its place in the
  // list (from 1): one stick for two things. In the sweep by hand alone (see OTHER_WAY in drags/by-hand.ts) a part
  // in `stays` that the other lists in `moves` may go along a little. The check asks `stays` as before. Each is signed.
  otherWay?: { function: number; signedOff: { by: string; date: string; words: string } };
  // Which way a part goes for which way the control turns, where a booklet's page shows both or the row's
  // text says them (see ways.ts): checked beside the rest, and a part that goes the other way, or no way,
  // is not "works" but "partly", with the cause wrong-way.
  goes?: Goes | Goes[];
  skip?: string;
  model?: string; // its own model, for a set with several (the 858's four engines)
}

// Checks one set's functions on its model, or each on its own; what goes in its generated
// section, but for the commit and date.
// Given `only`, just that function (by its place in the list) is checked, and only its model is
// loaded: the others' entries are left out (null), for a set checked a function to a process
// (see planOf).
async function check(set: { curated: { model: string; functions: Fn[]; airPairings?: AirPairing[]; obstacles?: Obstacle[] }; generated?: { functions?: Checked[] } }, only: number | null = null) {
  const { model, functions } = set.curated;
  // What each function came to the last time, for --causes: for a held one, what was found (see holds.ts).
  const priors = (set.generated?.functions ?? []).map(foundOf);
  const modelOf = (fn: Fn) => fn.model ?? model;
  const checked: Checked[] = [];
  const loose: string[] = [];
  const airPast: string[] = [];
  const airTraced: string[] = [];
  // How each of its models stands on the ground (see standing.ts).
  const standing: Standing[] = [];
  // The errata applied to its models, and those refused (see src/errata.ts).
  const errata = { applied: [] as string[], refused: [] as string[] };
  // Each model's readings, for a later check to tell whether this one can have changed (see Kept).
  const readings: ModelReadings[] = [];
  const wanted = (i: number) => only === null || i === only;
  for (const m of new Set(functions.map(modelOf))) {
    const mine = functions.flatMap((fn, i) => (modelOf(fn) === m && wanted(i) ? [i] : []));
    if (mine.length === 0) continue;
    const found = await checkModel(m, mine.map((i) => functions[i]), mine.map((i) => priors[i]), m === model ? set.curated.airPairings : [], m === model ? set.curated.obstacles : []);
    mine.forEach((i, at) => (checked[i] = found.checked[at]));
    loose.push(...found.loose.map((p) => (m === model ? p : `${p} in ${m}`)));
    airPast.push(...found.airPast.map((p) => (m === model ? p : `${p} in ${m}`)));
    airTraced.push(...found.airTraced.map((p) => (m === model ? p : `${p} in ${m}`)));
    standing.push(found.standing);
    errata.applied.push(...found.errata.applied);
    errata.refused.push(...found.errata.refused);
    readings.push(found.readings);
  }
  return { counts: countsOf(checked), loose, standing, ...(airPast.length ? { airPast } : {}), ...(airTraced.length ? { airTraced } : {}), ...(errata.applied.length || errata.refused.length ? { errata } : {}), functions: checked, readings };
}

// Whether a function that left a part not back came back torn (a part left more than BACK LDU
// away against its frame), or whole but somewhere else (rolled away, or tipped over). By LDU
// only: a free wheel, its car rolled away, is left turned on its axle, which isn't torn. Null if
// every part came back, or for a result stored before `torn` was.
// A torn function whose every torn way goes back with the control held, along what moves freely
// without it (see freeBack), is "free-turned": not back, but nothing a user would call torn.
function notBackAs(c: Checked): 'torn' | 'free-turned' | 'moved whole' | null {
  if (!c.strayed || !c.torn) return null;
  if (!c.torn.flat().some(([ldu]) => ldu > BACK)) return 'moved whole';
  return c.freeTurned ? 'free-turned' : 'torn';
}

// How many functions came out each way, and how many moved a part by the wrong amount or left
// one not back, and of those, how many came back torn or whole but somewhere else.
function countsOf(checked: Checked[]) {
  const counts: Partial<Record<Result | 'wrong amount' | 'not back' | 'torn' | 'free-turned' | 'moved whole' | 'pivoted', number>> = {};
  const count = (what: keyof typeof counts) => (counts[what] = (counts[what] ?? 0) + 1);
  for (const c of checked) {
    if (!c) continue; // left out (see check's `only`)
    count(c.result);
    if (c.wrong) count('wrong amount');
    if (c.strayed) count('not back');
    const as = notBackAs(c);
    if (as) count(as);
    if (c.pivoted) count('pivoted');
  }
  return counts;
}

// A rigid row (ruled 2026-12-10): a function whose mechanisms are all "rigid…", with parts that
// stay and no control. It is checked by pushing each part in its `stays` (see checkRigid).
// The ways a row states, if any (see Fn.goes).
const statedWays = (fn: Fn): Goes[] => [fn.goes ?? []].flat();
// A hangs row (see Fn.hangs and checkHangs).
const hangsRow = (fn: Fn) => !!fn.hangs?.length && !!fn.control && !fn.skip;
// A hangs row: the most steps of settling after each of the control's steps (as released: HANG_RELEASE
// in src/weigh.ts); the control's step (rad); and a hanging part's most tilt from its place of rest
// (degrees: the orchestrator's 5, set again from the proof sets' figures). At rest: WEIGHT_REST.
const HANG_SETTLE = 30;
const HANG_STEP = 0.05;
const HANG_TILT = 5;
// And how far the control is turned each way: its reach (REACH), and on until what carries the
// hanging parts has turned HANG_CARRIER degrees against the world from where it was, or it meets a
// stop, at most HANG_MOST rad: a boom luffed by a worm turns a twentieth of its knob, and in the
// knob's reach alone the bucket hardly swings (the 42088's, 0.06 degrees).
const HANG_CARRIER = 30;
const HANG_MOST = 40;
// And a run in which what carries the hanging parts turned less than this (degrees) proves nothing:
// partly, hang-carrier-still (the orchestrator's ruling of 2026-12-21).
const HANG_PROVED = 10;
// A spring row (see Fn.springBack and checkSpring).
const springRow = (fn: Fn) => fn.springBack === true && !!fn.control && !fn.skip;
// The most steps of settling a spring row is given (1/30 s each: 10 s of the viewer's time).
const SETTLE_STEPS = 300;
// How far out, in LDU, a turn leaves a spring for its way home to be looked at (see springsHome).
const SPRUNG_OUT = 0.05;
// How far a spring row's control is turned each way, on play, to see whether its drag slides a shock
// absorber that no exact motion does (rad; see checkSpring).
const PLAY_PROBE = 0.05;
// A slip row (see Fn.slips and checkSlip).
const slipRow = (fn: Fn) => fn.slips === true && !!fn.control && !fn.skip;
// How far a slip row's control is run to find its stop, at most (rad), in steps of SLIP_STEP; and
// how far on past the stop it must turn (the orchestrator's rule: at least 1 rad).
const SLIP_REACH = Number(process.env.KINEBRICK_SLIP_REACH ?? 200); // the variable is for tests/slip-row.test.ts only
const SLIP_STEP = 0.05;
const SLIP_ON = 1;
const rigidRow = (fn: Fn) => !fn.control && !!fn.stays?.length && !!fn.mechanisms?.length && fn.mechanisms.every((m) => /^rigid\b/.test(m));
// How far a rigid row's part is pushed each way, in LDU, as the check pushes a control (PUSH_STEP
// a step): well past MOVED, short of where a loose group would run into the rest of the model.
const RIGID_PUSH = 20;
// The ways a rigid row's part is pushed: along each of the model's axes, both ways.
const RIGID_WAYS: [string, [number, number, number]][] = [['+x', [1, 0, 0]], ['-x', [-1, 0, 0]], ['+y', [0, 1, 0]], ['-y', [0, -1, 0]], ['+z', [0, 0, 1]], ['-z', [0, 0, -1]]];

// What a function comes to without its model: skipped, or with no control, not checked (a rigid
// row is checked: see rigidRow). Null if it has to be checked.
function withoutChecking(fn: Fn): Checked | null {
  if (fn.skip) return { result: 'skipped' };
  if (!fn.control && !rigidRow(fn)) return { result: 'not checked' };
  return null;
}

// One model's readings in one process (see readings.ts), and the digest of what else works that
// model's check there besides its readings (see inputsOf).
interface ModelReadings {
  model: string;
  inputs: string;
  log: Reading[];
}

// What works a model's check other than its readings and the check's own code, as a digest: the
// model's text with its errata (so its parts as loaded), its settings, what its list says of it besides
// (its air pairings and obstacles, see listedInputs), the functions checked on it
// (and, with --causes, what each came to before), and of the part data, what the check itself
// looks up for the parts this model has: their connections and slides in the table, their roles,
// their titles, their shapes for the collision test, and the pairs kept as touching as built.
// Data for parts the model doesn't have isn't in it, so a change there leaves the digest as it was.
let rolesData: Record<string, string> | null = null;
let titlesData: Record<string, string> | null = null;
function inputsOf(model: string, loaded: Awaited<ReturnType<typeof loadModel>>, functions: Fn[], priors: (Checked | undefined)[], listed: ListSays): string {
  rolesData ??= JSON.parse(readFileSync('data/roles.json', 'utf-8')) as Record<string, string>;
  titlesData ??= existsSync('packed/titles.json') ? (JSON.parse(readFileSync('packed/titles.json', 'utf-8')) as Record<string, string>) : {};
  const names = [...new Set(loaded.parts.map((p) => p.name))].sort();
  return digestOf({
    text: loaded.text,
    parts: loaded.parts,
    slides: loaded.slides ?? null,
    errata: loaded.errata,
    table: { about: loaded.table.about, parts: names.map((n) => [n, loaded.table.parts[n] ?? null, loaded.table.slides?.[n] ?? null]) },
    roles: names.map((n) => [n, rolesData![n] ?? null]),
    titles: names.map((n) => [n, titlesData![n] ?? null]),
    shapes: (shapesOf.get(model) ?? []).map((s) => ({ name: s.name, empty: s.empty ?? null, meshes: s.shape.map((m) => [m.geometry.getAttribute('position').array, m.geometry.index?.array ?? null, m.matrix.elements]) })),
    near: keptNearOf.get(model) ?? null,
    ...listedInputs(listed),
    functions,
    priors: causesOnly ? priors : null,
  });
}

// Checks functions on one model: each one's result, and the model's loose parts.
async function checkModel(model: string, functions: Fn[], priors: (Checked | undefined)[], pairings: AirPairing[] = [], obstacles: Obstacle[] = []) {
  // A model from the OMR, or a changed copy of one (see invariance.ts), is read with the library's
  // connections.
  const loaded = await loadModel(model, model.startsWith('omr/') || process.env.KINEBRICK_AS_OMR === '1', undefined, shapesOf.get(model));
  const { table, slides } = loaded;
  // Every reading of the mechanism from here on is kept, with what else works this model's check.
  const inputs = inputsOf(model, loaded, functions, priors, { airPairings: pairings, obstacles });
  // What stands in the model's way, by the set's list (see src/obstacles.ts).
  const inTheWay = obstacleParts(obstacles, loaded.parts);
  if (!inTheWay) throw new Error(`the list's obstacles name a part that isn't ${model}'s`);
  const log = keepReadings(loaded);
  // The model as it's being worked: as loaded, or worked out afresh after a shift (see shiftTo).
  let { parts, mech, kin } = loaded;
  let asLoadedRef: unknown = null;
  // Since the collision test (see stopWatch) last found out what to watch: the parts a shift or a slide moved
  // on their own, and the meshes that came or went (see Collisions.watch).
  let shifted = new Set<number>();
  let geared: [number, Set<number>][] = [];
  // The reading that test found its pairs for; none yet since the model was put back as loaded.
  let watched: Mechanism | null = null;
  let sliders: Slider[] = [];
  let catches: Catch[] = [];
  let at: Vector3[] = [];
  let startMatrices: Matrix4[] = [];
  // Whether the function being checked has the model lifted off the ground (see Fn.lifted).
  let lifted = false;
  const use = (now: { parts: PlacedPart[]; mech: Mechanism; kin: Kinematics }) => {
    // A mechanism read afresh from the model moved keeps the steering bodies the model had as built
    // (see Kinematics.steeringParts): the one as loaded finds its own.
    const steering = now !== asLoadedRef && kin ? kin.steeringParts() : null;
    ({ parts, mech, kin } = now);
    if (now === asLoadedRef) [shifted, geared, watched] = [new Set(), [], null];
    if (steering) kin.keepSteeringParts(steering);
    // The model lifted, or set down again: a solver made so, as the viewer's option makes one.
    if (kin.options.lifted !== lifted) {
      const scrub = kin.scrub;
      kin = new Kinematics(mech, { lifted });
      kin.scrub = scrub;
    }
    if (AIR_HELD) kin.holdByAir(airHeldAsBuilt(mech, parts, pairings));
    sliders = findSliders(parts, mech, table, slides);
    catches = findCatches(parts, sliders, mech.roles, catches);
    at = parts.map((p) => new Vector3().setFromMatrixPosition(p.matrix));
    // Each part where its model stands at the start, settled onto its footing (see
    // Kinematics.settleFooting): what the floor test takes as built.
    startMatrices = parts.map((p, i) => kin.startPoses[mech.bodyOf[i]].clone().multiply(p.matrix));
  };
  const asLoaded = { parts, mech, kin };
  asLoadedRef = asLoaded;
  use(asLoaded);
  // The model's scrub allowance, and the most a function raised it to (see raiseScrub).
  const modelScrub = kin.scrub;
  let scrubRaised = 0;
  // The friction pins freed for the control being checked (see pinsToFree), and the model with
  // every pin free, worked out the first time a control needs it.
  let freed = new Set<number>();
  // The parts a function's first steps ask to slide on their axles (see slidesAsked).
  let slid = new Set<number>();
  let allFree: Mechanism | null = null;
  // Where everything is now, as parts placed in the model.
  const placedNow = () => parts.map((p, i) => ({ ...p, matrix: kin.poses[mech.bodyOf[i]].clone().multiply(p.matrix) }));
  // The same, with the model's settling onto its footing taken back (see
  // Kinematics.unsettledPoses): what the mechanism is worked out afresh from.
  const readNow = () => {
    const poses = kin.unsettledPoses();
    const now = parts.map((p, i) => ({ ...p, matrix: poses[mech.bodyOf[i]].clone().multiply(p.matrix) }));
    lastingAt.set(now, lastingNow());
    geared.push(...meshedOtherwise(mech, kin.poses, lastingNow()));
    return now;
  };
  // The meshes that last where the model now is, as on the page (`lasting` in main.ts): those it had as built
  // and those in force. A gear carried on past the end of its rack goes on meshing until its teeth are out (see
  // findMeshes); read without them, a rack at its stop lost its pinion. Kept with the places readNow gave, so that
  // several readings from one place go by the same ones.
  const builtMeshes = meshNames(asLoaded.mech.gears, asLoaded.mech.meshes);
  const lastingNow = () => new Set([...builtMeshes, ...meshNames(mech.gears, mech.meshes)]);
  const lastingAt = new WeakMap<PlacedPart[], Set<string>>();
  // The mechanism worked out afresh from where readNow says everything is, with the pins `free` freed.
  const readAt = (now: PlacedPart[], free: Set<number>) => loaded.read(now, free, slid, lastingAt.get(now));
  // The same placements, for the tests made at each step (the collision test, the ground): only
  // the parts of bodies that moved since the last call are placed again (see placements).
  const placeMoved = placements();
  const matricesNow = () => placeMoved(kin.poses, mech.bodyOf, parts.map((p) => p.matrix));
  // With --stops, the viewer's collision test (see stopsReport), made once for the model and told
  // of the mechanism as it now is, placed as it now is (as the viewer does after a rebuild): pairs
  // that touch there aren't watched. Null if the model's part shapes aren't known.
  let stopWatch: Collisions | null = null;
  // Whether the model stands as loaded.
  const standsAsLoaded = () => parts === asLoaded.parts && kin.poses.every((pose, b) => pose.equals(kin.startPoses[b]));
  // The collision test for the way being worked (see collide), and the first pair it stopped there
  // with how far the control had turned (set by mayGo, read by the way).
  let stopping: Collisions | null = null;
  let stoppedBy: [number, number] | null = null;
  // Whether a step may stand: no limit met, and (see collide) no two parts pushing into each other.
  // And, as in the viewer (its blockedBy), no part gone below the ground where the model stands on
  // it: Collisions.belowGround, the viewer's own test, against the parts as last read, each part
  // against its own model's ground (Kinematics.groundOf, decision 419). A lifted
  // model has no ground (Kinematics' groundY is null), as in the viewer (decision 368: the 42111's
  // wheelie bar turned 0.73 rad in the check and stopped at the floor in the viewer).
  // The limit that last refused a step (see mayGo): what checkByLever says stopped a drive.
  let limitBy: [number, number] | null = null;
  // What a turn asks to look past a contact (see Kinematics.brushesPast), for this mechanism and test: what
  // refuses a step of the look is not noted, as it stopped nothing.
  let grazesOf: { kin: Kinematics; stopping: Collisions; grazes: Grazes } | null = null;
  const stands = () => {
    const [by, limit] = [stoppedBy, limitBy];
    const may = mayGo();
    [stoppedBy, limitBy] = [by, limit];
    return may;
  };
  // TRIAL: contacts tested inside a step too, every `by` radians of the turn of `joint`, each body placed on the screw
  // that takes it from where it last stood to where the step puts it.
  let inside: { joint: number; by: number; ms: number; tests: number; hits: number } | null = null;
  const onTheWay = (from: Matrix4, to: Matrix4): ((share: number) => Matrix4) => {
    if (from.elements.every((x, i) => Math.abs(x - to.elements[i]) < 1e-9)) return () => to;
    const d = to.clone().multiply(from.clone().invert());
    const q = new Quaternion().setFromRotationMatrix(d);
    if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w);
    const half = Math.atan2(Math.hypot(q.x, q.y, q.z), q.w);
    const t = new Vector3().setFromMatrixPosition(d);
    if (half < 1e-7) return (share) => new Matrix4().makeTranslation(t.clone().multiplyScalar(share)).multiply(from);
    const axis = new Vector3(q.x, q.y, q.z).normalize();
    const along = axis.clone().multiplyScalar(t.dot(axis));
    const across = t.clone().sub(along);
    const point = across.clone().add(axis.clone().cross(across).divideScalar(Math.tan(half))).multiplyScalar(0.5);
    return (share) =>
      new Matrix4()
        .makeTranslation(point.clone().add(along.clone().multiplyScalar(share)))
        .multiply(new Matrix4().makeRotationAxis(axis, 2 * half * share))
        .multiply(new Matrix4().makeTranslation(point.clone().negate()))
        .multiply(from);
  };
  const hitInside = (): [number, number] | null => {
    kin.hitAt = null;
    const was = kin.stepFrom;
    const wasPoses = was ? kin.posesIn(was.state) : [];
    const n = was ? Math.ceil(Math.abs(kin.jointAngles[inside!.joint] - was.angle) / inside!.by - 1e-6) : 1;
    if (!was || n < 2) return null;
    const t0 = performance.now();
    const ways = kin.poses.map((m, i) => onTheWay(wasPoses[i], m));
    let hit: [number, number] | null = null;
    for (let i = 1; i < n && !hit; i++) {
      const by = new Vector3().lerpVectors(was.movedBy ?? new Vector3(), kin.movedBy ?? new Vector3(), i / n);
      hit = stopping!.check(placeMoved(ways.map((w) => w(i / n)), mech.bodyOf, parts.map((p) => p.matrix)), was.movedBy || kin.movedBy ? by : null);
      inside!.tests++;
      if (hit) kin.hitAt = was.angle + ((kin.jointAngles[inside!.joint] - was.angle) * i) / n;
    }
    if (hit) inside!.hits++;
    inside!.ms += performance.now() - t0;
    return hit;
  };
  const mayGo = (): boolean => {
    kin.met = null;
    const limit = kin.atLimit();
    if (limit !== null) {
      limitBy = limit;
      return false;
    }
    if (!stopping) return true;
    const now = matricesNow();
    if (grazesOf?.kin !== kin || grazesOf.stopping !== stopping) grazesOf = { kin, stopping, grazes: { ...stopping.grazes(matricesNow, () => kin.movedBy), stands } };
    kin.grazes = grazesOf.grazes;
    const hit = (inside ? hitInside() : null) ?? stopping.check(now, kin.movedBy) ?? (kin.groundY === null ? null : stopping.belowGround(now, (i) => kin.groundOf(mech.bodyOf[i]), startMatrices));
    if (hit && !stoppedBy) stoppedBy = hit;
    // What only hangs gives way there (see mayStand), as in the viewer.
    kin.met = () => hit;
    return hit === null;
  };
  // The parts' shapes, read with the model (see partShapes), one for each part: if they don't
  // match the parts one for one, by name, the function fails rather than going on without its
  // collision stop, or with another part's shape (decision 242 of 2026-11-20: the 4558 Metroliner's
  // shapes, shifted by one from its part 200 on). Nor does it go on where a part has no shape but
  // the reading gives no reason (see partShapes' `empty`): that part would have no collision test
  // (decision 248: the 42093's 569 parts of 576).
  const shapesHere = () => {
    const known = shapesOf.get(model);
    if (!known) return null;
    const wrong = parts.findIndex((p, i) => !known[i] || known[i].name !== normalizePartName(p.name));
    if (wrong >= 0) throw new Error(`the parts' shapes don't match the model's parts: part ${wrong} is ${parts[wrong].name}, its shape ${known[wrong]?.name ?? 'missing'}`);
    const bare = parts.findIndex((p, i) => !known[i].shape.length && !known[i].empty);
    if (bare >= 0) throw new Error(`part ${bare} (${parts[bare].name}) has no shape, and no reason is given`);
    return known;
  };
  // Nor two parts that turn face to face on one joint, as in the viewer (see Collisions.faceToFace),
  // measured where the parts were when the mechanism was worked out.
  const faceToFace = (c: Collisions, connected: Set<string>) => {
    c.asBuilt = loaded.parts.map((p) => p.matrix);
    for (const key of c.faceToFace(mech, parts.map((p) => p.matrix)).keys()) connected.add(key);
    return connected;
  };
  // A pneumatic hose's parts (its tube ends, 71533k01, as a path's pieces already are) are not
  // tested: a hose bends, and a cylinder the air drives stopped where its hose's end met a liftarm
  // (the 8868's slew pair after 0.53 LDU, its big arm after 1.81; decision 578).
  const collisionsNow = () => {
    const known = shapesHere();
    if (!known) return null;
    const matrices = placedNow().map((p) => p.matrix);
    // As the viewer: parts connected aren't tested, nor a changeover catch and the driving ring its
    // fork sits in (see main.ts).
    const connected = connectedPairs(mech);
    for (const c of catches) for (const ring of c.ring.riders ?? [c.ring.part]) connected.add(c.part < ring ? `${c.part},${ring}` : `${ring},${c.part}`);
    const near = keptNearOf.get(model);
    if (!stopWatch && near) {
      // The pairs that touch as built, from the kept file, as the viewer has them.
      const built = loaded.parts.map((p) => p.matrix);
      stopWatch = new Collisions(parts.map((p, i) => (p.path || p.flexible || mech.roles[i] === 'air hose' ? [] : known[i].shape)), mech.bodyOf, connected, built, true, inTheWay);
      stopWatch.like = likeParts(loaded.mech, loaded.parts);
      faceToFace(stopWatch, connected);
      const n = parts.length;
      stopWatch.setNear(stopWatch.candidates(mech.bodyOf, connected, built), new Set(near.map(([a, b]) => pairNumber(a, b, n))), built, matrices);
    } else if (!stopWatch) {
      stopWatch = new Collisions(parts.map((p, i) => (p.path || p.flexible || mech.roles[i] === 'air hose' ? [] : known[i].shape)), mech.bodyOf, connected, matrices, false, inTheWay);
      stopWatch.watch(mech.bodyOf, faceToFace(stopWatch, connected), matrices);
    } else {
      // Where a first step or a control has moved the model, the pairs are found afresh only once it is read
      // afresh, as on the page (see readWhereItIs in main.ts), and a pair tested until then that touches is a
      // part at its stop, and stays tested; left out as near, the next turn went on through it. What touched as
      // loaded is left out wherever it now is. Nothing is taken over from the function or the way before.
      const moved = !standsAsLoaded();
      if (moved && watched === mech) return stopWatch;
      stopWatch.keepNearAsLoaded = moved;
      stopWatch.watch(mech.bodyOf, faceToFace(stopWatch, connected), matrices, mech.bodyOf, null, moved && watched ? shifted : null, geared);
    }
    [shifted, geared, watched] = [new Set(), [], mech];
    // A loose part never stops a motion, here as in the viewer (see Collisions.ignored).
    stopWatch.ignored = neverStops(mech);
    stopWatch.turning = turnsWithAWheel(mech, parts.map((p) => p.matrix));
    stopWatch.passWhereItOverlaps(matrices);
    return stopWatch;
  };
  // Slides driving rings to the click-in positions given (by each ring's part), and works the
  // mechanism out afresh from where everything now is, as the viewer does after a shift.
  const shiftTo = (shifts: Map<number, number>) => {
    const now = readNow();
    for (const [ring, to] of shifts) {
      const slider = sliders.find((s) => s.part === ring)!;
      const by = sliderMovedTo(now, table, slider, to).multiply(now[ring].matrix.clone().invert());
      for (const i of slider.riders ?? [ring]) shifted.add(i);
      for (const i of slider.riders ?? [ring]) now[i] = { ...now[i], matrix: by.clone().multiply(now[i].matrix) };
    }
    use(readAt(now, freed));
  };
  // A function's first step that slides a part on its axle (decision 206 of 2026-11-18): the
  // mechanism is worked out afresh from where everything now is, with the part asked to slide (see
  // slidesAsked), and the part is pushed along its slide `by` LDU as the viewer pushes it (see
  // slidePart), until it has gone that far or the viewer's collision test stops it; then the
  // mechanism is worked out afresh again, from where it now is (a pin it lifted out of a hole no
  // longer holds what it held). What went short or wrong, if anything, else ''.
  const slideFirst = (p: number, by: number): string => {
    slid.add(p);
    // What slid with it, once it is read as sliding.
    const slidParts = () => {
      if (mech.slid?.includes(p)) for (const i of mech.bodies[mech.bodyOf[p]].parts) shifted.add(i);
    };
    const reread = () => {
      slidParts();
      use(readAt(readNow(), freed));
      [stopping, stoppedBy] = [collide ? collisionsNow() : null, null];
    };
    reread();
    if (!mech.slid?.includes(p)) {
      stopping = null;
      return `can't slide: ${mech.slideWhy?.[p] ?? 'no slide'}`;
    }
    const place = (i: number) => {
      const m = kin.poses[mech.bodyOf[i]].clone().multiply(parts[i].matrix);
      return { position: new Vector3().setFromMatrixPosition(m), axes: [0, 1, 2].map((k) => new Vector3().setFromMatrixColumn(m, k).normalize()) };
    };
    const { went, halt } = slidePart(() => ({ kin, mech, place }), reread, p, by, mayGo);
    const met = stoppedBy;
    stopping = null;
    slidParts();
    use(readAt(readNow(), freed));
    if (went >= 0.9 * Math.abs(by)) return '';
    return `went ${round(went)} of ${Math.abs(by)} LDU, ${halt === 'met' && met ? `stopped where p${met[0]} meets p${met[1]}` : halt || 'stuck'}`;
  };
  // A part named as the joints probe names it: "p483 3736".
  const part = (ref: string) => {
    const n = Number(/^p(\d+)\b/.exec(ref.trim())?.[1]);
    if (!(n >= 0 && n < parts.length)) throw new Error(`no part ${ref}`);
    return n;
  };
  const name = (p: number) => `p${p} ${parts[p].name.replace(/\.dat$/, '')}`;
  // The plunging shafts' ends past what their axles' holes give, over the function being checked (see Kinematics.notePlunged).
  const plungedPast = new Map<number, number>();
  // Why the model, on the ground, doesn't stand as its file draws it, if so (see standing.ts).
  const wrongStand = standsWrong(asLoaded.mech, asLoaded.kin, name);
  const standing = standingOf(model, asLoaded.mech, asLoaded.kin, name);
  // An air-held slide (see Kinematics.airWhy) by its cylinder's part.
  const airCylinderName = (j: number) => {
    const { bodyA, bodyB } = mech.joints[j];
    const c = (mech.airCylinders ?? []).find((a) => [bodyA, bodyB].includes(mech.bodyOf[a.cylinder]));
    return c ? name(c.cylinder) : `slide ${j}`;
  };
  // "p402 3703 against p315 3029": the part, and the body it's measured against (if none, the
  // frame of the model it is in: a set's second vehicle's own, see Kinematics.frames).
  const against = (ref: string) => {
    const [a, b] = ref.split(' against ');
    return { ref, part: part(a), body: b ? mech.bodyOf[part(b)] : kin.frameOf[mech.bodyOf[part(a)]], apart: !!b && rodApart(parts, mech.connections, table, (n) => libraryName(n, table), part(a), part(b)) };
  };
  // Whether a part moved against its body, from the poses at `start` to now, or is a driving
  // ring a catch has shifted (`shifted`).
  const moved = ({ part, body, apart }: { part: number; body: number; apart?: boolean }, start: Matrix4[], shifted: Map<number, number>, least = MOVED) => {
    if (apart) return false; // a piston rod beside its cylinder, not in it (see rodApart)
    if (shifted.has(part)) return true;
    const rel = (poses: Matrix4[]) => poses[body].clone().invert().multiply(poses[mech.bodyOf[part]]);
    const was = rel(start);
    const is = rel(kin.poses);
    const went = at[part].clone().applyMatrix4(is).distanceTo(at[part].clone().applyMatrix4(was));
    const q = new Quaternion().setFromRotationMatrix(was.clone().invert().multiply(is));
    return went >= least || (2 * Math.acos(Math.min(1, Math.abs(q.w))) * 180) / Math.PI >= least;
  };
  // The body a control works: its own, or for a motor named as the control, what turns in it
  // (its output's axle), as the motor would turn it.
  const worked = (control: number) => {
    const b = mech.bodyOf[control];
    return mech.roles[control] === 'motor' ? motorOutput(mech, control) : b;
  };
  // Whether a drag of the control, with its holds chosen as the viewer's are, has a motion: an
  // exact one, or with `play`, one on play too (see Kinematics.loopPlay). The check's first test of
  // a control holds nothing and asks for an exact motion; the trial search frees pins only for a
  // part that can't move even on play (decision 139 of 2026-11-17: the 42062 Container Yard's
  // wheels, which roll on play as a drag holds them, had a friction pin freed by it, and a part
  // that hangs on the pin swung 157 LDU away).
  const dragGoes = (control: number, play = false) => {
    const before = kin.snapshot();
    const goes = kin.dragMoves(worked(control), play);
    kin.restore(before);
    return goes;
  };
  // The bodies turned with the one worked, for a function whose controls are worked together.
  let together: number[] = [];
  // The pushed control now worked along a slide instead, and that slide (see slidInstead).
  let slidNow: { body: number; joint: number } | null = null;
  // Controls worked together that are two wheels across one differential (see
  // Kinematics.togetherAcross): the body turned in their place (the casing, or its drive's pinion) and
  // how far for each radian of `body` straight ahead (see casingRate). Null for any others.
  const acrossOf = (body: number) => {
    if (!together.length) return null;
    const drive = kin.togetherAcross(body, together);
    if (drive === null) return null;
    const r = kin.casingRate(body, together.find((x) => x !== body)!, drive);
    return r === null ? null : { drive, r };
  };
  // Works a body's joint as a drag does, as far as it goes up to `amount`; how far it went. Two wheels
  // worked together across one differential: their drive, by `amount` straight ahead's worth.
  // `far`: a first step, which goes in large steps where the control is geared far down (see turnFar).
  const turn = (body: number, amount: number, far = false) => {
    const across = acrossOf(body);
    const dragged = across ? across.drive : body;
    const scale = across ? across.r : 1;
    const joint = kin.parentLink(dragged)!.joint;
    if (together.length && !across) kin.turnTogether(body, together);
    kin.holdWhatTheDragDoesntNeed(dragged, () => kin.jointMotion(joint) !== null, joint);
    const turned = far ? runSteps(turnFar(kin, joint, amount * scale, mayGo, Infinity, matricesNow)) : kin.turnJoint(joint, amount * scale, mayGo);
    kin.letGoAfterDrag();
    return turned / scale;
  };
  const round = (x: number) => Math.round(x * 100) / 100;
  // A first step that turns a body's joint `by` (see workWay, checkByLever): turned with the collision
  // test on, as the viewer takes a first step (k.firstSteps). Without it the 42108's boom knob went
  // its whole -16 rad and lifted the hook through the bumper beam p604 it is caught on, where the
  // viewer stops at -3.5 (ruled 2026-12-10). A step that stops short is noted in `why`: how far it
  // went, of how much, and the pair that stopped it. How far it went.
  const turnFirst = (ref: string, body: number, by: number, why: string[]) => {
    stopping = collide ? collisionsNow() : null;
    stoppedBy = null;
    const went = kin.parentLink(body) ? turn(body, by, true) : 0;
    const met = stoppedBy as [number, number] | null;
    stopping = null;
    stoppedBy = null;
    if (Math.abs(went) < 0.9 * Math.abs(by)) why.push(`${ref}, worked first, went ${round(went)} of ${by}${met ? `, stopped by p${met[0]} ${parts[met[0]].name} against p${met[1]} ${parts[met[1]].name}` : ''}`);
    return went;
  };
  // A first step on a valve's lever works its valve too, as a user raises a boom before working the
  // arm on it (the 8862's bucket stands on the ground as built, the 42043's grab lies in the dump
  // body): once turned (turnFirst, `went`), its air runs with the collision test on until the
  // cylinders stop, and the lever goes back to the middle, where the air holds them. A lever that only
  // lets air to other valves (the 8110's p4042) drives no cylinder, and stays where the step turned it.
  const airOfFirst = (ref: string, body: number, went: number, why: string[]) => {
    const lever = AIR_HELD && valveLevers(parts).find((v) => mech.bodyOf[v.lever] === body);
    if (!lever) return;
    const play = new AirPlay(mech, parts, pairings);
    if (!play.set(kin).length) return;
    stopping = collide ? collisionsNow() : null;
    const moved = play.runToStop(kin, mayGo);
    stopping = null;
    stoppedBy = null;
    if (moved < 1) why.push(`${ref}, worked first, its air moved no cylinder`);
    turnFirst(ref, body, -went, why);
    new AirPlay(mech, parts, pairings).set(kin);
  };
  // To 3 significant figures.
  const sig = (x: number) => Number(x.toPrecision(3));
  // Where a part is against a body (its place and pose).
  const relative = (part: number, body: number, poses: Matrix4[]) => poses[body].clone().invert().multiply(poses[mech.bodyOf[part]]);
  const angle = (a: Matrix4, b: Matrix4) => {
    const q = new Quaternion().setFromRotationMatrix(a.clone().invert().multiply(b));
    return 2 * Math.acos(Math.min(1, Math.abs(q.w)));
  };
  // turn, in pieces (see PIECE), adding up how far each of `parts` turns (radians) and slides
  // (LDU) against its body on the way, and calling `each` after each piece. With `enough`, the
  // turn also ends, short of `amount`, after the first piece that leaves it true.
  // A motion the tyres' scrub allowance rules out has the allowance raised to what it needs and
  // SCRUB_MARGIN over, whole percent, within MAX_SCRUB, as the viewer raises its Tyre scrub
  // option (see allowScrub in main.ts), and the step is tried again. The check stopped at the
  // model's allowance where the viewer goes on: the 42057's leg wheels, cambered and toed, need
  // 15.5% to roll. The function's entry says how far it was raised (`scrub`, percent); each
  // function starts from the model's allowance.
  const raiseScrub = () => {
    const needed = kin.scrubNeeded;
    if (needed === null) return false;
    const raised = Math.min(MAX_SCRUB, Math.ceil(needed * 100 + SCRUB_MARGIN));
    if (raised < needed * 100 || raised <= kin.scrub * 100) return false;
    kin.scrub = raised / 100;
    scrubRaised = Math.max(scrubRaised, raised);
    return true;
  };
  // KINEBRICK_PIECES=<file> (a trial, never to be merged): the same turn in pieces of 2, 6, 9 and 20 degrees, each
  // piece one step, as the page's motor takes one (fixed-pieces-design.md). A line for each size: how many whole
  // pieces, how many of them the solver took again in short steps, the ms and the steps tried of each, and where the
  // turn ended. The model and the solver are put back after each.
  const piecesDone = new Set<string>();
  const piecesTried = (body: number, joint: number, amount: number) => {
    const k = kin as any;
    const start = kin.snapshot();
    const counted = { again: 0, steps: 0, depth: 0 };
    const [near, plain, advance] = [k.turnJointNearOrigin, k.turnJointPlain, k.advance];
    k.turnJointNearOrigin = function (...a: any[]) {
      counted.depth++;
      try {
        return near.apply(this, a);
      } finally {
        counted.depth--;
      }
    };
    k.turnJointPlain = function (...a: any[]) {
      if (counted.depth > 0) counted.again++;
      return plain.apply(this, a);
    };
    k.advance = function (...a: any[]) {
      counted.steps++;
      return advance.apply(this, a);
    };
    // KINEBRICK_PIECES_NEAR="from;size,size,…": to `from` degrees in pieces of 1, then pieces of each size, with what gave way.
    if (process.env.KINEBRICK_PIECES_NEAR) {
      const [to, sizes] = process.env.KINEBRICK_PIECES_NEAR.split(';');
      const out: string[] = [];
      for (const size of sizes.split(',').map(Number)) {
        kin.letGoAfterDrag();
        kin.restore(start);
        kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
        let at = 0;
        const go = (d: number) => {
          const r = (d * Math.PI) / 180;
          const was = [kin.grazesPast, kin.stopsGivenWay];
          const joints = kin.jointAngles.slice();
          stoppedBy = null;
          const went = (kin.turnJoint(joint, Math.sign(amount) * r, mayGo, r * (1 + 1e-9)) * 180) / Math.PI;
          at += Math.abs(went);
          return `${d}: at ${at.toFixed(2)} past ${kin.grazesPast - was[0]} gave ${kin.stopsGivenWay - was[1]} aside ${[...kin.aside.turns].map(([j, x]) => `j${j} ${((x * 180) / Math.PI).toFixed(2)}`).join(',') || '-'} let ${[...(stopping as any).letBy].map((n: number) => `${Math.floor(n / parts.length)},${n % parts.length}`)} met ${kin.met?.() ?? '-'} first ${stoppedBy ?? '-'} ${kin.jointAngles.reduce((n, x, i) => n + (Math.abs(x - joints[i]) > 1e-6 ? 1 : 0), 0)} joints moved`;
        };
        for (let before = -1; at < Number(to) - 1e-6 && at > before + 1e-3; ) {
          before = at; // (a piece that brought nothing: it stands at a stop before `from`)
          go(Math.min(1, Number(to) - at));
        }
        out.push(`${size}: at ${at.toFixed(2)} (reached in pieces of 1)`);
        for (let i = 0; i < (size < 1 ? 14 : 5); i++) out.push(go(size));
        out.push('--');
      }
      appendFileSync(PIECES_TRIED!, JSON.stringify({ joint, amount, near: out, hanging: [...kin.hangingParts()].filter(([b]) => stoppedBy && (stoppedBy as number[]).some((p) => mech.bodyOf[p] === b)) }) + '\n');
      kin.letGoAfterDrag();
      kin.restore(start);
    }
    // KINEBRICK_PIECES_CUT="size,size,…": from where the drag begins in pieces of each size, asking again after each piece
    // that is cut short: why it was (an end of travel and the slides at theirs, a limit, a contact, a dead point), which
    // joints move after it that did not before, and how far open the loops stand. Until a piece brings nothing.
    if (process.env.KINEBRICK_PIECES_CUT) {
      const cuts: string[] = [];
      const joined = (j: number) => {
        const { bodyA, bodyB, range } = mech.joints[j];
        const names = [bodyA, bodyB].map((b) => parts.findIndex((_, n) => mech.bodyOf[n] === b)).map((n) => (n < 0 ? 'ground' : `p${n + 1} ${parts[n].name}`));
        return `j${j} ${names.join(' / ')}${range ? ` at ${kin.slideOffset(j).toFixed(2)} of ${range.map((r) => r.toFixed(2))}` : ''}`;
      };
      for (const size of process.env.KINEBRICK_PIECES_CUT.split(',').map(Number)) {
        kin.letGoAfterDrag();
        kin.restore(start);
        kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
        const r = (size * Math.PI) / 180;
        let at = 0;
        let before = new Set<number>();
        let cut = false;
        for (let n = 0, idle = 0; at < (Math.abs(amount) * 180) / Math.PI - size && idle < 2 && n < 2000; n++) {
          const joints = kin.jointAngles.slice();
          const poses = kin.poses.map((m) => m.clone());
          stoppedBy = null;
          kin.endReached = false;
          let refused: string | null = null;
          const went = (Math.abs(kin.turnJoint(joint, Math.sign(amount) * r, () => mayGo() || ((refused = `${kin.atLimit() ?? 'contact'}`), false), r * (1 + 1e-9))) * 180) / Math.PI;
          const moves = new Set(kin.jointAngles.flatMap((x, i) => (Math.abs(x - joints[i]) > 1e-6 ? [i] : [])));
          at += went;
          if (cut && moves.size) cuts.push(`   after it: joints that begin ${[...moves].filter((j) => !before.has(j)).slice(0, 6).map(joined).join('; ') || '-'} | that rest ${[...before].filter((j) => !moves.has(j)).slice(0, 6).map(joined).join('; ') || '-'}`);
          cut = went < size - 1e-6;
          if (cut)
            cuts.push(
              `${size}: at ${at.toFixed(2)} cut to ${went.toFixed(3)}: end ${kin.endReached} [${[...k.endHeld].map(joined).join('; ')}] refused ${refused ?? '-'} contact ${stoppedBy ?? '-'} dead point ${kin.atDeadPoint(joint)} loops open ${k.loopsOpen()} played ${JSON.stringify(k.played ?? null)?.slice(0, 80)} ${moves.size} joints moved, ${kin.poses.filter((m, i) => m.elements.some((e, q) => Math.abs(e - poses[i].elements[q]) > 1e-4)).length} bodies`,
            );
          idle = went < 1e-3 ? idle + 1 : 0;
          if (moves.size) before = moves;
        }
        cuts.push(`${size}: ends at ${at.toFixed(2)}`);
      }
      appendFileSync(PIECES_TRIED!, JSON.stringify({ joint, amount, cuts }) + '\n');
      kin.letGoAfterDrag();
      kin.restore(start);
      return;
    }
    // KINEBRICK_PIECES_FIRST=1: which size of a first piece goes, from where the drag begins, what stands aside after it,
    // and whether one of 2 degrees goes after one of 20 that did not, with what the solver remembers of it taken away.
    if (process.env.KINEBRICK_PIECES_FIRST) {
      const tryOne = (sizes: number[], between: (k: any) => void = () => {}) => {
        kin.letGoAfterDrag();
        kin.restore(start);
        kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
        return sizes.map((d, i) => {
          if (i) between(k);
          const size = (d * Math.PI) / 180;
          const went = kin.turnJoint(joint, Math.sign(amount) * size, mayGo, size * (1 + 1e-9));
          return `${d}: ${((went * 180) / Math.PI).toFixed(2)} aside ${[...kin.aside.turns].map(([j, r]) => `j${j} ${((r * 180) / Math.PI).toFixed(1)}`).join(',') || '-'} met ${kin.met?.() ?? '-'}`;
        });
      };
      const out: any = { joint, amount, hanging: [...kin.hangingParts()].length };
      out.first = [1, 2, 4, 6, 9, 12, 14, 15, 16, 17, 18, 20].map((d) => tryOne([d])[0]);
      out.after = tryOne([20, 2]);
      out.noWay = tryOne([20, 2], (k) => (k.noWay = null));
      out.held = tryOne([20, 2], (k) => k.contactsHeld.clear());
      out.both = tryOne([20, 2], (k) => (k.contactsHeld.clear(), (k.noWay = null)));
      out.letGo = tryOne([20, 2], () => (kin.letGoAfterDrag(), kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint)));
      out.twice = tryOne([2, 2, 2, 20, 2]);
      appendFileSync(PIECES_TRIED!, JSON.stringify(out) + '\n');
      kin.letGoAfterDrag();
      kin.restore(start);
    }
    // KINEBRICK_PIECES_LOOK="step degrees;part,part;…": the turn in steps of that size with no contact stopping it, and
    // at each where the pairs named are in each other, and how deep (LDU, to a few steps), and the first pair met.
    const look = process.env.KINEBRICK_PIECES_LOOK;
    if (look && stopping) {
      const [by, ...pairs] = look.split(';');
      const size = (Number(by) * Math.PI) / 180;
      const g = stopping.grazes(matricesNow, () => kin.movedBy);
      kin.letGoAfterDrag();
      kin.restore(start);
      kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
      const lines: string[] = [];
      for (let i = 0; Math.abs(i * size) < Math.abs(amount) - 1e-9; i++) {
        if (i) {
          kin.met = null;
          const went = kin.turnJoint(joint, Math.sign(amount) * size, () => ((kin.met = () => null), kin.atLimit() === null), size * (1 + 1e-9));
          if (Math.abs(went) < size - 1e-9) {
            lines.push(`ended after ${i - 1} steps`);
            break;
          }
        }
        const deep = pairs.map((x) => {
          const [a, b] = x.split(',').map(Number);
          return g.overlap(a, b) ? [5, 2, 1, 0.5, 0.3, 0.25, 0.2, 0.17, 0.15, 0.13, 0.11, 0.1, 0.09, 0.08, 0.07, 0.05, 0.02, 0.01, 0.001, 0].find((d) => d === 0 || g.deeper(d, a, b)) : '-';
        });
        const first = stopping.check(matricesNow(), kin.movedBy);
        lines.push(`${(i * Number(by)).toFixed(2)}: ${deep.join(' ')} first ${first ?? '-'}`);
      }
      appendFileSync(PIECES_TRIED!, JSON.stringify({ joint, amount, names: pairs.map((x) => x.split(',').map((i) => parts[Number(i)].name)), lines }) + '\n');
      kin.letGoAfterDrag();
      kin.restore(start);
    }
    const sizes: any[] = [];
    // The first run only warms the solver, and is not kept.
    // The larger ones by the rule agreed with the solver owner (29 December 2026): a piece that falls short, by what it met, an
    // end of travel or a dead point, is undone and taken again from where it began in pieces of 2 degrees, 15 of them before
    // the next large one; the first of 2 degrees that falls short ends the turn. So too, but not undone, after a piece that
    // was taken again in short steps. Then: whether a shorter step asks again where nothing gave way, and how far apart
    // (degrees) contacts are tested inside a step. Last, the rest of the way in pieces of 2, so that all sizes end at one angle.
    const copied = (v: any) => (v instanceof Set ? new Set(v) : v instanceof Map ? new Map(v) : v);
    const kept = ['ws', 'stopsGivenWay', 'noWay', 'refusedAt', 'refusedMotion', 'endAt', 'contactsHeld'];
    const keep = () => {
      const was = { step: k.stepState(), drag: Object.fromEntries(Object.entries(k.drag).map(([x, v]) => [x, copied(v)])), own: kept.map((x) => copied(k[x])), let: new Set((stopping as any).letBy) };
      return () => {
        Object.assign(k.drag, was.drag);
        k.restoreStepState(was.step);
        k.syncHeldColumns();
        kept.forEach((x, i) => (k[x] = was.own[i]));
        k.lastSearch = null;
        const letBy = (stopping as any).letBy;
        letBy.clear();
        for (const x of was.let) letBy.add(x);
      };
    };
    // KINEBRICK_PIECES_TURNS=<n>: n whole turns of a control in place of the way it is asked, for how far one without an end drifts.
    if (process.env.KINEBRICK_PIECES_TURNS) amount = Math.sign(amount) * 2 * Math.PI * Number(process.env.KINEBRICK_PIECES_TURNS);
    if (process.env.KINEBRICK_PIECES_TO) amount = Math.sign(amount) * (Math.PI / 180) * Number(process.env.KINEBRICK_PIECES_TO); // (degrees: how far the parts are apart there)
    const most = Number(process.env.KINEBRICK_PIECES_MOST ?? 20_000);
    let where: number[][] | null = null; // the parts at the end in pieces of 2 degrees, where nothing stopped it
    for (const [degrees, rule, byLength, every] of [[6, false, true, 0], [2, false, true, 0], [6, true, true, 2], [9, true, true, 2.25]] as [number, boolean, boolean, number][]) {
      const large = (degrees * Math.PI) / 180;
      const small = (2 * Math.PI) / 180;
      let size = large;
      let left = 0; // pieces of 2 degrees still to take
      let smalls = 0;
      kin.letGoAfterDrag();
      kin.restore(start);
      stoppedBy = null;
      inside = every ? { joint, by: (every * Math.PI) / 180, ms: 0, tests: 0, hits: 0 } : null;
      kin.stepFrom = null;
      kin.hitAt = null;
      const t0 = performance.now();
      kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
      const holdMs = performance.now() - t0;
      const [ms, steps, angles]: [number[], number[], number[]] = [[], [], []];
      const falls: [number, number, number, string][] = []; // where a piece fell short: from, its size, how far it went (degrees), by what
      let [turned, again, spent, last]: [number, number, number, number | null] = [0, 0, 0, null];
      while (Math.abs(amount) - Math.abs(turned) > size - 1e-9 && spent < (sizes.length ? most : 3_000)) {
        const undo = rule && size === large ? keep() : null;
        stoppedBy = null;
        const [a, n, t] = [counted.again, counted.steps, performance.now()];
        const went = kin.turnJoint(joint, Math.sign(amount) * size, mayGo, size * (1 + 1e-9));
        const took = performance.now() - t;
        spent += took;
        const short = Math.abs(went) < size - 1e-9;
        const by = short ? (stoppedBy ? `met ${(stoppedBy as number[]).join('/')}` : k.endRefused ? 'end' : 'no way on') : '';
        if (short) falls.push([Math.round((1800 * turned) / Math.PI) / 10, Math.round((180 * size) / Math.PI), Math.round((1800 * went) / Math.PI) / 10, by]);
        if (!(short && undo)) turned += went;
        if (short) {
          if (undo) {
            undo();
            [size, left] = [small, 15];
            ms.push(took);
            continue;
          }
          last = took;
          break;
        }
        if (rule && size === small) {
          smalls++;
          if (--left === 0) size = large;
        } else if (rule && counted.again > a) [size, left] = [small, 15];
        if (counted.again > a) [again, angles[angles.length]] = [again + 1, turned];
        ms.push(took);
        steps.push(counted.steps - n);
      }
      const sorted = [...ms].sort((x, y) => x - y);
      const at = (share: number) => (sorted.length ? Math.round(10 * sorted[Math.min(sorted.length - 1, Math.floor(share * sorted.length))]) / 10 : null);
      const inner = inside as any;
      const end = turned;
      let drift: [number, number, string] | null = null;
      if (last === null && spent < most) {
        const rest = Math.abs(amount) - Math.abs(turned);
        const n = Math.ceil(rest / small - 1e-6);
        let went = 0;
        for (let i = 0; i < n; i++) went += kin.turnJoint(joint, (Math.sign(amount) * rest) / n, mayGo, (rest / n) * (1 + 1e-9));
        if (Math.abs(Math.abs(went) - rest) < 1e-6) {
          const now = matricesNow().map((m) => m.elements.slice());
          if (degrees === 2) where = now;
          // How far the part farthest from where it ended in pieces of 2 is from there (LDU), and turned (radians, at most).
          else if (where) {
            const apart = now.map((m, i) => [Math.hypot(...[12, 13, 14].map((x) => m[x] - where![i][x])), Math.hypot(...[0, 1, 2, 4, 5, 6, 8, 9, 10].map((x) => m[x] - where![i][x])) / Math.SQRT2]);
            const far = apart.reduce((x, m, i) => (m[0] > apart[x][0] ? i : x), 0);
            drift = [Math.round(1e3 * apart[far][0]) / 1e3, Math.round(1e4 * Math.max(...apart.map((m) => m[1]))) / 1e4, `p${far}`];
          }
        }
      }
      sizes.push({ degrees, falls: falls.slice(0, 40), fell: falls.length, drift, byLength, every, ...(inner ? { insideMs: Math.round(inner.ms), insideTests: inner.tests, insideHits: inner.hits } : {}), ...(rule ? { rule, smalls } : {}), pieces: ms.length, again, againAt: angles.slice(0, 12).map((x) => Math.round(1000 * x) / 1000), ms: at(0.5), ms90: at(0.9), msMost: at(1), msAll: Math.round(spent), steps: steps.reduce((x, y) => x + y, 0), holdMs: Math.round(holdMs), end: Math.round(1e5 * end) / 1e5, cut: spent >= (sizes.length ? most : 3_000), stopped: last !== null, lastMs: last === null ? null : Math.round(last), met: stoppedBy ? [...(stoppedBy as [number, number])] : null });
    }
    inside = null;
    [kin.stepFrom, kin.hitAt] = [null, null];
    delete k.turnJointNearOrigin;
    delete k.turnJointPlain;
    delete k.advance;
    kin.letGoAfterDrag();
    kin.restore(start);
    stoppedBy = null;
    appendFileSync(PIECES_TRIED!, JSON.stringify({ model, function: Number(process.env.KINEBRICK_PIECES_OF), joint, amount: Math.round(1e4 * amount) / 1e4, load: Math.round(10 * loadavg()[0]) / 10, sizes: sizes.slice(1) }) + '\n');
  };
  const turnMeasuring = (body: number, amount: number, parts: { part: number; body: number }[], each = () => {}, enough = (_turned: number) => false) => {
    // Two wheels worked together across one differential: their drive (see acrossOf), `turned` kept in
    // the wheel's radians straight ahead.
    const across = acrossOf(body);
    const dragged = across ? across.drive : body;
    const scale = across ? across.r : 1;
    const joint = kin.parentLink(dragged)!.joint;
    if (together.length && !across) kin.turnTogether(body, together);
    kin.holdWhatTheDragDoesntNeed(dragged, () => kin.jointMotion(joint) !== null, joint);
    if (PIECES_TRIED && stopping && !piecesDone.has(`${joint} ${Math.sign(amount)}`)) {
      piecesDone.add(`${joint} ${Math.sign(amount)}`);
      piecesTried(dragged, joint, amount * scale);
      kin.holdWhatTheDragDoesntNeed(dragged, () => kin.jointMotion(joint) !== null, joint);
    }
    const went = parts.map(() => [0, 0]);
    let was = parts.map((p) => relative(p.part, p.body, kin.poses));
    let turned = 0;
    // What stops it short, if anything does: a limit is told as the step that reached it is undone.
    let limited = false;
    let halt: Halt | null = null;
    const allowed = () => {
      if (mayGo()) return true;
      limited = true;
      return false;
    };
    while (Math.abs(turned) < Math.abs(amount) - 1e-9) {
      const piece = Math.sign(amount) * Math.min(PIECE, Math.abs(amount) - Math.abs(turned));
      const [gaveWay, brushed] = [kin.stopsGivenWay, kin.grazesPast];
      const step = kin.turnJoint(joint, piece * scale, allowed) / scale;
      turned += step;
      // A stop the free-parts rule's holds gave way to, and the step went its whole way: in the viewer
      // the drag goes on (it ends only on a short step), so it isn't noted. Nor a contact it only brushed.
      if ((kin.stopsGivenWay > gaveWay || kin.grazesPast > brushed) && Math.abs(step) >= Math.abs(piece) - 1e-9) [stoppedBy, limited] = [null, false];
      each();
      const is = parts.map((p) => relative(p.part, p.body, kin.poses));
      parts.forEach((p, k) => {
        went[k][0] += angle(was[k], is[k]);
        went[k][1] += at[p.part].clone().applyMatrix4(is[k]).distanceTo(at[p.part].clone().applyMatrix4(was[k]));
      });
      was = is;
      if (Math.abs(step) < Math.abs(piece) - 1e-9 && !limited && !kin.endReached && raiseScrub()) {
        kin.holdWhatTheDragDoesntNeed(dragged, () => kin.jointMotion(joint) !== null, joint);
        continue;
      }
      if (Math.abs(step) < Math.abs(piece) - 1e-9) {
        // An end of travel the slides held at their ends found (see Kinematics.endReached) is a
        // limit as one atLimit found is.
        halt = limited || kin.endReached ? 'limit' : kin.atDeadPoint(joint) ? 'dead point' : kin.jointMotion(joint, false) === null ? 'no motion' : 'stuck';
        break;
      }
      if (enough(turned)) break;
    }
    kin.letGoAfterDrag();
    return { turned, went, halt };
  };
  // Whether the viewer would push a control's body, not turn it: it hangs on a hinge, but doesn't
  // spin on it like a knob (see Kinematics.turnsLikeAKnob: a door, an arm in a linkage, a gear
  // on a shaft that also slides). Not controls worked together, which turn as one (see
  // turnTogether).
  const isPushed = (body: number) => {
    if (body === 0 && kin.groundBody() > 0) return !together.length;
    const link = kin.parentLink(body);
    return link !== null && !together.length && mech.joints[link.joint].kind === 'revolute' && !kin.turnsLikeAKnob(body);
  };
  // Where a pushed control is grabbed, as built, and the way it is pushed from there. Of its
  // part's middle and the six points GRAB from it along the part's own axes (a point on a gear's
  // face, or along a beam), the one that goes fastest as the control turns on its joint, since a
  // part's middle may be on the axle it spins on, where no push turns it. The way: the way that
  // point goes as the joint turns, as someone opening a door pushes it round its hinge, not along
  // the car (which would roll it). Null if the joint can't turn, or moves none of the points.
  // With an aim joint (see aimFor), the way that joint carries the points.
  const grabOf = (body: number, control: number, aim = -1) => {
    const m = parts[control].matrix;
    const points = [at[control].clone()];
    for (const k of [0, 1, 2]) for (const way of [1, -1]) points.push(at[control].clone().addScaledVector(new Vector3().setFromMatrixColumn(m, k).normalize(), way * GRAB));
    if (aim < 0 && (!kin.parentLink(body) || kin.hingeStuck(body, points))) return null;
    const motion = kin.jointMotion(aim >= 0 ? aim : kin.parentLink(body)!.joint, false);
    if (!motion) return null;
    const speeds = points.map((point) => kin.pointVelocity(motion, body, point.clone().applyMatrix4(kin.poses[body])));
    const fastest = Math.max(...speeds.map((v) => v.length()));
    if (fastest < 1e-6) return null;
    const best = speeds.findIndex((v) => v.length() >= fastest - 1e-9);
    return { grab: points[best], dir: speeds[best].clone().normalize() };
  };
  // Where a push on a spring takes the control: its part's middle, or grabOf's point where the
  // middle lies on the hinge it turns on, or so near that it goes less than ON_HINGE of how fast
  // that point goes: no push there turns it. The 42124 Off-Road Buggy's two front arms turn about
  // a line through their middles (0.0084 LDU off it), and their springs were called jammed.
  const offHinge = (body: number, control: number) => {
    const middle = at[control].clone();
    const joint = kin.parentLink(body)?.joint;
    const motion = joint === undefined ? null : kin.jointMotion(joint, false);
    const other = motion && grabOf(body, control)?.grab;
    if (!motion || !other) return middle;
    const speed = (p: Vector3) => kin.pointVelocity(motion, body, p.clone().applyMatrix4(kin.poses[body])).length();
    return speed(middle) < ON_HINGE * speed(other) ? other.clone() : middle;
  };
  // As turnMeasuring, for a control the viewer would push: the control is pushed by the point it
  // is grabbed by (see grabOf), by the viewer's own steps (see pushStep), holding what a push
  // holds. `to` says how far. `reach`: the way that point goes as the control's joint turns (or
  // the other way, if negative), until the control has turned that far against what its shaft
  // turns in, or the push can go no further. `back`: back the way an earlier push went, until
  // the control's joint is where that push began (`from`): pushed back as far as it went, it
  // ended up to a fortieth of a radian off (the 42056's rear wing, 2.4 LDU out of place;
  // decision 84 of 2026-11-15). It follows the way the point goes, round a curve. Also returns
  // how the push went, to push it back.
  type Pushed = { grab: Vector3; going: Going; length: number; from: number; aim: number };
  // The joint a push of `body` by `control` works on, where its own joint has no exact motion under
  // the push's holds (decision 712): the aim joint (see aimJoint in src/push.ts), or -1 for the
  // control's own joint (it has a motion, or nothing up its chain moves the point, and the push
  // goes nowhere, as the guard in pushMeasuring has it). The holds are chosen as the push chooses
  // them, at the point it is grabbed by (grabOf's, on its own joint), and let go after: chosen at
  // the control's origin instead, they locked the 42021 Snowmobile's ski arms, which the push's own
  // holds leave free, and the push went on another joint.
  const aimFor = (body: number, control: number) => {
    // The frame of a model that stands on a ground body (decision 717): pushed by a structure part (a
    // hand on the superstructure, not a knob read into it), it turns on the joints down to that body
    // (see aimJoint), as a slewing machine's superstructure slews.
    if (body === 0 && kin.groundBody() > 0) return mech.roles[control] === 'structure' ? aimJoint(kin, body, at[control].clone().applyMatrix4(kin.poses[body])) : -1;
    const link = kin.parentLink(body);
    if (!link) return -1;
    const g = (grabOf(body, control)?.grab ?? at[control]).clone().applyMatrix4(kin.poses[body]);
    let none = kin.jointMotion(link.joint, false) === null;
    if (!none) {
      const directions = pushDirections(kin, body, g);
      if (directions === 0) return -1;
      kin.holdWhatTheDragDoesntNeed(body, () => pointDirections(kin, body, g) === directions);
      none = kin.jointMotion(link.joint, false) === null;
      kin.letGoAfterDrag();
    }
    if (!none) return -1;
    // Asked again: letting go the holds let go the cut a locked point needs too (see pushDirections).
    pushDirections(kin, body, g);
    const aim = aimJoint(kin, body, g);
    if (kin.drag.pushCut) kin.letGoAfterDrag();
    return aim;
  };
  // The body an aim joint turns, below it in the tree.
  const belowJoint = (j: number) => (kin.parentLink(mech.joints[j].bodyA)?.joint === j ? mech.joints[j].bodyA : mech.joints[j].bodyB);
  // What a control on `body`, pushed on the aim joint `j`, turns against: the body across that joint
  // from it (the frame's, for a joint below it; see aimFor).
  const acrossAim = (j: number, body: number) => {
    const below = belowJoint(j);
    for (let b: number | undefined = body; b !== undefined; b = kin.parentLink(b)?.parent) if (b === below) return kin.parentLink(below)!.parent;
    return below;
  };
  // Whether a body hangs on another alone: no joint leads from it to a frame but through that one.
  const ridesOn = (body: number, on: number) => {
    const seen = new Set([on, body]);
    for (const b of seen) {
      if (b === on) continue;
      if (kin.frames.includes(b)) return false;
      for (const j of mech.joints) {
        if (j.bodyA === b) seen.add(j.bodyB);
        else if (j.bodyB === b) seen.add(j.bodyA);
      }
    }
    return true;
  };
  // The slide a control with no turning joint of its own slides on: a body that is the root of a
  // tree of its own, held to the rest by a slide (see buildTree), as an outrigger's beam slides in
  // a chassis. -1 if it has none.
  // A slide control, so: a body with one slide among its joints, and no other joint but hinges
  // (revolutes), such as what hangs from it turning on its pins (a telescopic fork's shock rod,
  // with the wheel's axle holder on it: the 8838's and the 42036's). A body that also hangs on
  // something else in another way (the 42063's handlebars, on a fork top that rides the legs and
  // hangs on a ball), or slides two ways, is pushed at a point, as any other. A slide that carries
  // something riding on the body alone doesn't count: the rack in the 42076's crane carriage.
  // Or a pushed control being worked along its slide after all (`slidNow`, see slidInstead).
  const slideOf = (body: number) => {
    if (body === slidNow?.body) return slidNow.joint;
    if (kin.frames.includes(body) || kin.parentLink(body)) return -1;
    const own = mech.joints.flatMap((j, k) => (j.bodyA === body || j.bodyB === body ? [k] : []));
    const slides = own.filter((k) => mech.joints[k].kind === 'slide' && !ridesOn(mech.joints[k].bodyA === body ? mech.joints[k].bodyB : mech.joints[k].bodyA, body));
    return slides.length === 1 && own.every((k) => k === slides[0] || mech.joints[k].kind === 'revolute' || mech.joints[k].kind === 'slide' && ridesOn(mech.joints[k].bodyA === body ? mech.joints[k].bodyB : mech.joints[k].bodyA, body)) ? slides[0] : -1;
  };
  // A control that slides (see slideOf) pushed along its slide by `amount` LDU, as a drag of it in
  // the viewer pushes it, each step the way the slide now points: how far it slid along it
  // (signed), how far each of `parts` went, and what stopped it, if anything did.
  const slideMeasuring = (body: number, amount: number, parts: { part: number; body: number }[], each = () => {}) => {
    const j = mech.joints[slideOf(body)];
    const other = j.bodyA === body ? j.bodyB : j.bodyA;
    const axis = j.to.clone().sub(j.from).normalize(); // as built, on the body it slides on
    const grab = at[mech.bodies[body].parts[0]].clone();
    // How far the grab point is along the slide, on the body it slides on.
    const along = () => grab.clone().applyMatrix4(kin.poses[other].clone().invert().multiply(kin.poses[body])).dot(axis);
    const start = along();
    const grabNow = () => grab.clone().applyMatrix4(kin.poses[body]);
    const directions = pushDirections(kin, body, grabNow());
    if (directions > 0) kin.holdWhatTheDragDoesntNeed(body, () => pointDirections(kin, body, grabNow()) === directions);
    const went = parts.map(() => [0, 0]);
    let was = parts.map((p) => relative(p.part, p.body, kin.poses));
    let halt: Halt | null = null;
    while (Math.abs(along() - start) < Math.abs(amount) - 1e-9) {
      const dir = axis.clone().transformDirection(kin.poses[other]).multiplyScalar(Math.sign(amount));
      const step = Math.min(PUSH_STEP, Math.abs(amount) - Math.abs(along() - start));
      const before = along();
      const { how, went: far } = pushAsFarAs(kin, body, grab, dir, step, mayGo);
      if (how === 'stuck' && raiseScrub()) {
        if (directions > 0) kin.holdWhatTheDragDoesntNeed(body, () => pointDirections(kin, body, grabNow()) === directions);
        continue;
      }
      if (how !== 'moved') halt = how === 'blocked' ? 'limit' : 'stuck';
      if (halt && far === 0) break;
      each();
      const is = parts.map((p) => relative(p.part, p.body, kin.poses));
      parts.forEach((p, k) => {
        went[k][0] += angle(was[k], is[k]);
        went[k][1] += at[p.part].clone().applyMatrix4(is[k]).distanceTo(at[p.part].clone().applyMatrix4(was[k]));
      });
      was = is;
      // A step that moved, but hardly along the slide (the push carries the body and what it
      // slides on along together), would go on for ever: it is stuck.
      if (halt) break;
      if (Math.abs(along() - before) < 0.01 * far) {
        halt = 'stuck';
        break;
      }
    }
    kin.letGoAfterDrag();
    return { turned: along() - start, went, halt, pushed: null };
  };
  // The ball a control with no turning joint of its own and no slide turns on: a body that is the
  // root of a tree of its own, held to the rest by a ball (see buildTree), as a pendular axle
  // swings on its ball pivot under a chassis (the 42038 Arctic Truck). -1 if it has none.
  const ballOf = (body: number) => (kin.frames.includes(body) || kin.parentLink(body) || slideOf(body) >= 0 ? -1 : mech.joints.findIndex((j) => j.kind === 'ball' && (j.bodyA === body || j.bodyB === body)));
  // The line a control on a ball (see ballOf) turns about, through the ball's middle, on the body
  // it turns against: the way the free motions turn it most against that body, as a pendular
  // axle turns on its ball only about the drive shaft through it. Kept for the way back. Null if
  // the free motions don't turn it.
  let ballAxis: Vector3 | null = null;
  // A control on a ball (see ballOf) turned about the ball's middle by `amount` radians, by
  // pushes of the point it is grabbed by (its part's middle), each step the way that point now
  // goes about the line (see ballAxis): how far it turned about the line (signed), how far each
  // of `parts` went, and what stopped it, if anything did. `again` turns it about the line found
  // the last time (for the way back).
  const ballMeasuring = (body: number, control: number, amount: number, parts: { part: number; body: number }[], each = () => {}, again = false) => {
    const j = mech.joints[ballOf(body)];
    const other = j.bodyA === body ? j.bodyB : j.bodyA;
    const grab = at[control].clone();
    const grabNow = () => grab.clone().applyMatrix4(kin.poses[body]);
    const middle = () => j.from.clone().applyMatrix4(kin.poses[other]);
    const against = () => kin.poses[other].clone().invert().multiply(kin.poses[body]);
    if (!again) {
      // How each free motion turns it against the other body, from how points one LDU from the
      // ball's middle go; the main way, from all the free motions together (the same whichever
      // way they are written down).
      const c = middle();
      const at1 = (x: number, y: number, z: number) => new Vector3(x, y, z).add(c);
      const turns = kin.freeMotions().map((m) => {
        const go = (p: Vector3) => kin.pointVelocity(m, body, p).sub(kin.pointVelocity(m, other, p));
        const y = go(at1(0, 1, 0));
        const z = go(at1(0, 0, 1));
        return new Vector3(y.z, z.x, -y.x);
      });
      let main = turns.reduce((best, w) => (w.length() > best.length() ? w : best), new Vector3());
      for (let k = 0; k < 50 && main.length() > 1e-6; k++) main = turns.reduce((sum, w) => sum.addScaledVector(w, w.dot(main)), new Vector3()).normalize();
      ballAxis = main.length() > 1e-6 ? main.clone().transformDirection(kin.poses[other].clone().invert()) : null;
    }
    const went = parts.map(() => [0, 0]);
    if (!ballAxis) return { turned: 0, went, halt: 'no motion' as Halt, pushed: null };
    const axis = ballAxis.clone();
    const from = against();
    // How far it has turned about the line, against the other body, since it started.
    const turnedNow = () => {
      const q = new Quaternion().setFromRotationMatrix(from.clone().invert().multiply(against()));
      return 2 * Math.atan2(new Vector3(q.x, q.y, q.z).dot(axis), q.w);
    };
    const directions = pushDirections(kin, body, grabNow());
    if (directions > 0) kin.holdWhatTheDragDoesntNeed(body, () => pointDirections(kin, body, grabNow()) === directions);
    let was = parts.map((p) => relative(p.part, p.body, kin.poses));
    let halt: Halt | null = null;
    let length = 0;
    const far = pushLength(amount, grab.distanceTo(j.from));
    while (Math.abs(turnedNow()) < Math.abs(amount) - 1e-9 && length < far - 1e-9) {
      const dir = axis.clone().transformDirection(kin.poses[other]).cross(grabNow().sub(middle()));
      if (dir.length() < 1e-6) {
        halt = 'no motion';
        break;
      }
      // The last step is as long as what is left to turn ("dir" is still as long as the point is far from the
      // line): whole ones went past, and brought the 42063's fork back up to a step from where it began.
      const step = Math.min(PUSH_STEP, Math.max(PUSH_LEAST, (Math.abs(amount) - Math.abs(turnedNow())) * dir.length()));
      dir.normalize().multiplyScalar(Math.sign(amount));
      const { how, went: pushed } = pushAsFarAs(kin, body, grab, dir, step, mayGo);
      if (how !== 'moved') halt = how === 'blocked' ? 'limit' : 'stuck';
      if (halt && pushed === 0) break;
      length += pushed;
      each();
      const is = parts.map((p) => relative(p.part, p.body, kin.poses));
      parts.forEach((p, k) => {
        went[k][0] += angle(was[k], is[k]);
        went[k][1] += at[p.part].clone().applyMatrix4(is[k]).distanceTo(at[p.part].clone().applyMatrix4(was[k]));
      });
      was = is;
      if (halt) break;
    }
    if (!halt && Math.abs(turnedNow()) < Math.abs(amount) - 1e-9) halt = 'push ran out';
    kin.letGoAfterDrag();
    return { turned: turnedNow(), went, halt, pushed: null };
  };
  const pushMeasuring = (body: number, control: number, to: { reach: number; aim: number } | { back: Pushed }, parts: { part: number; body: number }[], each = () => {}) => {
    // The joint the push works on: the control's own, or its aim joint (see aimFor).
    const aim = 'back' in to ? to.back.aim : to.aim;
    const joint = aim >= 0 ? aim : kin.parentLink(body)!.joint;
    let start = 'back' in to ? null : grabOf(body, control, aim);
    // Where the joint can't turn, asked again as a push asks it (see pushDirections).
    if (!('back' in to) && !start && pushDirections(kin, body, at[control].clone().applyMatrix4(kin.poses[body])) > 0) start = grabOf(body, control, aim);
    const grab = 'back' in to ? to.back.grab : (start?.grab ?? at[control]);
    const grabNow = () => grab.clone().applyMatrix4(kin.poses[body]);
    const directions = pushDirections(kin, body, grabNow());
    if (directions > 0) kin.holdWhatTheDragDoesntNeed(body, () => pointDirections(kin, body, grabNow()) === directions);
    // The way it goes: back along the earlier push, or the way its joint carries the point.
    const going: Going = 'back' in to ? { ...to.back.going, dir: to.back.going.dir.clone() } : { dir: start ? start.dir.clone().multiplyScalar(Math.sign(to.reach)) : new Vector3() };
    if ('back' in to) turnRound(going);
    const { dir } = going;
    const went = parts.map(() => [0, 0]);
    let was = parts.map((p) => relative(p.part, p.body, kin.poses));
    // The control against what its shaft turns in.
    // On an aim joint, the control against what that joint turns in.
    const own = aim >= 0 ? { part: mech.bodies[body].parts[0], body: acrossAim(aim, body) } : { part: mech.bodies[body].parts[0], body: kin.housing(body) };
    let ownWas = relative(own.part, own.body, kin.poses);
    let ownTurned = 0;
    const from = kin.jointAngles[joint];
    let halt: Halt | null = null;
    let length = 0;
    // Pushed back: first as far as the push out went, then on, or back, to where the joint began,
    // the last steps shortened by how fast it turns for each LDU pushed (from the push out at
    // first, then from each step). Pushed back only as far as it went, it ended up to a fortieth of
    // a radian off; pushed back only to the joint's angle, a push that carried a part away hardly
    // turning the joint (the 42062's spreader, 200 LDU) brought it nowhere back.
    const left = () => ('back' in to ? to.back.from - kin.jointAngles[joint] : 0);
    const backWay = Math.sign(left());
    let rate = 'back' in to && to.back.length > 0 ? Math.abs(left()) / to.back.length : 0;
    // The pushed point's distance from the joint's axis, as built: the joint keeps it.
    const { from: axisFrom, to: axisTo } = mech.joints[joint];
    const radius = new Line3(axisFrom, axisTo).closestPointToPoint(grab, false, new Vector3()).distanceTo(grab);
    const far = 'back' in to ? to.back.length : pushLength(to.reach, radius);
    let mending = false;
    let mendWay = 0;
    let mended = 0;
    const goesOn = () => {
      if (!('back' in to)) return length < far - 1e-9 && ownTurned < Math.abs(to.reach) - 1e-9;
      if (!mending) {
        if (length < far - 1e-9) return true;
        mending = true;
        mendWay = Math.sign(left());
        if (backWay === 0 || mendWay === 0 || Math.abs(left()) <= BACK_ANGLE) return false;
        // Gone past where it began: turned round.
        if (mendWay !== backWay) turnRound(going);
        return true;
      }
      return mended < to.back.length + PUSH_STEP && Math.sign(left()) === mendWay && Math.abs(left()) > BACK_ANGLE;
    };
    // A control whose joint can't turn, with what the push holds held, could only be carried by
    // what it turns in (the whole 42055 Bucket Wheel Excavator rolling, pushed by its battery
    // switch), step after step until it ran into something: it goes nowhere.
    if (!('back' in to) && kin.jointMotion(joint, false) === null) halt = 'no motion';
    while (!halt && goesOn()) {
      if (dir.length() < 0.5) {
        halt = 'no motion';
        break;
      }
      // Each step is aimed along the way the grab point now goes on the control's joint (see
      // goOnJoint and pushOn), as a hand follows a door round, and not along the line it first went.
      const step = mending ? Math.min(PUSH_STEP, rate > 1e-9 ? Math.max(PUSH_LEAST, Math.abs(left()) / rate) : PUSH_STEP) : Math.min(PUSH_STEP, far - length);
      const angleWas = kin.jointAngles[joint];
      const { how, went: pushed } = pushOn(kin, body, grab, going, step, mayGo, aim >= 0 ? aim : undefined);
      if (how !== 'moved') halt = how === 'blocked' ? 'limit' : kin.jointMotion(joint, false) === null ? 'no motion' : 'stuck';
      if (halt && pushed === 0) break;
      length += pushed;
      if (mending) mended += pushed;
      if (Math.abs(kin.jointAngles[joint] - angleWas) > 1e-9) rate = Math.abs(kin.jointAngles[joint] - angleWas) / pushed;
      each();
      const is = parts.map((p) => relative(p.part, p.body, kin.poses));
      parts.forEach((p, k) => {
        went[k][0] += angle(was[k], is[k]);
        went[k][1] += at[p.part].clone().applyMatrix4(is[k]).distanceTo(at[p.part].clone().applyMatrix4(was[k]));
      });
      was = is;
      const ownIs = relative(own.part, own.body, kin.poses);
      ownTurned += angle(ownWas, ownIs);
      ownWas = ownIs;
    }
    // The whole length was pushed, and the control didn't turn as far as it should.
    if (!halt && !('back' in to) && ownTurned < Math.abs(to.reach) - 1e-9) halt = 'push ran out';
    kin.letGoAfterDrag();
    return { turned: kin.jointAngles[joint] - from, went, halt, pushed: { grab, going, length, from, aim } };
  };
  // The furthest any part is from where it was in `poses` (LDU, degrees), and the part that's
  // furthest (by LDU, or degrees for a part that only turns). With `onFrame`, where each part
  // is against its frame (see Kinematics.frameOf), not in the world.
  // A part back within BACK LDU, but left turned about the axis of a joint it is free on (a pin
  // in its holes, a free wheel on its axle), is back, as a user sees it: only its turn off that
  // axis counts. Not a gear's: whatever it meshes with would be left turned too (decision of
  // 2026-11-15).
  const furthest = (poses: Matrix4[], onFrame = false) => {
    let most = { ldu: 0, degrees: 0, part: -1, by: 0 };
    // From the mechanism as it is now: freeing friction pins reads it afresh.
    const geared = new Set(mech.gears.map((g) => g.body));
    const freeOn = new Map<number, Joint[]>();
    for (const j of mech.joints) if (j.kind === 'revolute' || (j.kind === 'slide' && j.turns)) for (const b of [j.bodyA, j.bodyB]) freeOn.set(b, [...(freeOn.get(b) ?? []), j]);
    const placed = (all: Matrix4[], b: number) => (onFrame ? all[kin.frameOf[b]].clone().invert().multiply(all[b]) : all[b]);
    parts.forEach((_, i) => {
      const b = mech.bodyOf[i];
      const [now, then] = [placed(kin.poses, b), placed(poses, b)];
      const ldu = at[i].clone().applyMatrix4(now).distanceTo(at[i].clone().applyMatrix4(then));
      let turned = angle(then, now);
      if (ldu <= BACK && turned > 0 && !geared.has(b)) {
        for (const j of freeOn.get(b) ?? []) {
          turned = Math.min(turned, turnOffAxis(then, now, j.to.clone().sub(j.from).normalize().transformDirection(placed(poses, j.bodyA))));
        }
      }
      const degrees = (turned * 180) / Math.PI;
      const by = Math.max(ldu, degrees);
      most = { ldu: Math.max(most.ldu, ldu), degrees: Math.max(most.degrees, degrees), part: by > most.by ? i : most.part, by: Math.max(by, most.by) };
    });
    return most;
  };

  // Whether every part left torn after there and back (more than BACK LDU from where it was in
  // `poses`, against its frame) goes back within BACK with the control (`body`) held: moved along
  // what the model can do with the control still (a branch or shaft the drag left turned, free of
  // the control), in steps of at most FREE_BACK_STEP LDU, each the motion that brings every part
  // nearest where it was (least squares over the free motions). A user would put such parts back
  // by hand; a part the control has to move to go back is torn. The model is left as it was.
  const freeBack = (poses: Matrix4[], body: number): boolean => {
    const was = kin.snapshot();
    const frozen = kin.isFrozen(body);
    if (!frozen) kin.toggleFreeze(body);
    try {
      let last = Infinity;
      for (let step = 0; step < FREE_BACK_STEPS; step++) {
        const apart = furthest(poses, true).ldu;
        if (apart <= BACK) return true;
        if (apart > last - 1e-3) return false;
        last = apart;
        const free = kin.freeMotions();
        if (!free.length) return false;
        // For each part, how far it has to go (against its frame), and how fast each free
        // motion takes it there: the normal equations of the least squares fit.
        const gram = free.map(() => new Array(free.length).fill(0));
        const toward = new Array(free.length).fill(0);
        parts.forEach((_, i) => {
          const b = mech.bodyOf[i];
          const f = kin.frameOf[b];
          const now = at[i].clone().applyMatrix4(kin.poses[b]);
          const there = at[i].clone().applyMatrix4(poses[f].clone().invert().multiply(poses[b])).applyMatrix4(kin.poses[f]);
          const go = there.sub(now);
          const speeds = free.map((m) => kin.pointVelocity(m, b, now).sub(kin.pointVelocity(m, f, now)));
          speeds.forEach((u, k) => {
            toward[k] += u.dot(go);
            speeds.forEach((v, l) => (gram[k][l] += u.dot(v)));
          });
        });
        const amounts = solveSymmetric(gram, toward, 1e-9);
        const motion = combine(free, amounts);
        // The furthest any part goes in this motion, to keep the step short.
        let fastest = 0;
        parts.forEach((_, i) => {
          const b = mech.bodyOf[i];
          const now = at[i].clone().applyMatrix4(kin.poses[b]);
          fastest = Math.max(fastest, kin.pointVelocity(motion, b, now).sub(kin.pointVelocity(motion, kin.frameOf[b], now)).length());
        });
        if (fastest < 1e-9) return false;
        const gap = kin.advance(motion, Math.min(1, FREE_BACK_STEP / fastest));
        if (gap > FREE_BACK_GAP) return false;
      }
      return furthest(poses, true).ldu <= BACK;
    } finally {
      if (!frozen) kin.toggleFreeze(body);
      kin.restore(was);
    }
  };

  // The pins a press with Shift frees for the controls of the function being checked again (see
  // pinsForShift, and shiftPressed in checkOne): freed for each way, besides any it frees itself.
  let shiftFreed = new Set<number>();
  // A pneumatic function whose control is a valve's lever (decision 559's form, decision 574): its
  // first steps (a gating valve's lever set, the 8110's p826), then for each of the lever's places,
  // down and up, from there: the lever turned to it as a hand does, and the air's drive run (see
  // AirPlay, Kinematics.driveSlides) until every driven cylinder stops, the others held by their
  // air. Judged as any function by `moves` and `stays` (each listed part moved at one place at
  // least, none of `stays`), and by the cylinders' ways: each as `ways` gives it for the place where
  // a page or the valve rule does, and else only that the two places drive it opposite ways. The
  // lever then goes back to the middle, which holds what the air drove.
  const checkByLever = (fn: Fn, lever: ValveLever): Checked => {
    const t0 = Date.now();
    const why: string[] = [];
    // From the model as loaded, as a control's way begins (see workWay).
    use(asLoaded);
    kin.reset();
    freed = new Set();
    slid = new Set();
    // And left so: reset puts the air back as built too (the solver owner's mend of reset), so the
    // next function begins with every cylinder held where it stands.
    const done = (r: Checked): Checked => {
      use(asLoaded);
      kin.reset();
      return r;
    };
    for (const f of fn.first ?? []) {
      const body = worked(part(f.control));
      airOfFirst(f.control, body, turnFirst(f.control, body, f.by ?? 0, why), why);
    }
    // A cylinder the lever's place drives that friction pins hold still (the 8464's boom cylinders,
    // fused to the frame by their pins as read): those pins found by trying them, as for a control
    // (see pinTrial), in the model as it stands after the first steps, for each place.
    const freedFor: { pin: string; for: string }[] = [];
    if (FREE_PINS && pinTrial) {
      const traces = pairTraces(mech.airTraces ?? [], pairings, parts);
      const drivesAt = (place: Place) => {
        const places = new AirPlay(mech, parts, pairings).places(kin);
        places.set(lever.casing, place);
        const r = airDrive(mech, parts, traces, places);
        kin.holdByAir(r.held.map((h) => h.joint));
        return r.drives;
      };
      const goes = (place: Place, cylinder: number) => {
        const d = drivesAt(place).find((x) => x.cylinder === cylinder);
        return !d || kin.slideDriveMotion([{ joint: d.joint, way: d.way }]) !== null;
      };
      for (const place of ['down', 'up'] as const) {
        for (const d of drivesAt(place)) {
          if (goes(place, d.cylinder)) continue;
          const now = readNow();
          const current = { parts, mech, kin };
          const pins = pinsByTrial(heldPins(mech, d.cylinder, freed), (more) => {
            use(readAt(now, new Set([...freed, ...more])));
            const ok = goes(place, d.cylinder);
            use(current);
            return ok;
          });
          if (!pins.length) continue;
          freed = new Set([...freed, ...pins]);
          for (const pin of pins) freedFor.push({ pin: name(pin), for: `${name(d.cylinder)}, driven at ${place}` });
          use(readAt(now, freed));
        }
      }
      // The air held as the lever's middle has it, the pins freed or not.
      new AirPlay(mech, parts, pairings).set(kin);
    }
    const moves = (fn.moves ?? []).map(against);
    const stays = (fn.stays ?? []).map(against);
    // The collision test for the model as it now stands, as a way's turn has it (see watching): the
    // lever's turns and the drive's steps stopped where parts meet. Before, checkByLever drove with
    // the test the last function left, or none.
    stopping = collide ? collisionsNow() : null;
    stoppedBy = null;
    const lb = mech.bodyOf[lever.lever];
    if (!kin.parentLink(lb)) return done({ result: 'no', still: moves.map((m) => m.ref), why: [...why, `${name(lever.lever)} has no joint to work`], cause: 'control-fixed' });
    const angle = () => leverAngleNow(lever, parts, mech, (b) => kin.poses[b]);
    const cylinderRef = name;
    const air: NonNullable<Checked['air']> = [];
    const wrongWay: string[] = [];
    const strokes = new Map<string, Record<string, 'extend' | 'retract'>>();
    // The travel rule (decision 584): each driven cylinder goes at least a quarter of its stroke, or
    // to its end where that is nearer, at one place at least. Else a drive stopped after a hair (the
    // 8868's slew, 0.53 LDU, where a hose's tube end met a liftarm) passed as a drive. Each driven
    // cylinder's whole stroke, in LDU, and those that went far enough at some place. Measured at each
    // place from where the place began: the up place from where the down place left it.
    const travel = new Map<string, number>();
    const farEnough = new Set<string>();
    // As a hand works it (decision 559): to down and back to the middle, then to up and back, the
    // air holding in the middle what its place drove.
    const toMiddle = () => {
      const back = lever.places.middle - angle();
      if (Math.abs(back) > 1e-6) turn(lb, back);
      new AirPlay(mech, parts, pairings).set(kin);
    };
    for (const place of ['down', 'up'] as const) {
      // The lever to its place, as a hand turns it (its stops hold it there; see leverStops).
      const want = lever.places[place] - angle();
      let went = turn(lb, want);
      if (placeAt(lever, angle()) !== place) went = turn(lb, -2 * want);
      if (placeAt(lever, angle()) !== place) {
        why.push(`${name(lever.lever)} not turned to ${place} (went ${round(went)})`);
        air.push({ place, drove: {}, stopped: {}, movedParts: [] });
        toMiddle();
        continue;
      }
      const before = kin.poses.map((m) => m.clone());
      const play = new AirPlay(mech, parts, pairings);
      const drives = play.set(kin);
      const from = new Map(drives.map((d) => [d.joint, kin.slideOffset(d.joint)]));
      const stopped: Record<string, string> = {};
      // Run until every driven cylinder stops (each step 10 LDU at most; 200 steps is past any stroke).
      const going = new Set(drives.map((d) => d.joint));
      for (let k = 0; k < 200 && going.size; k++) {
        const active = drives.filter((d) => going.has(d.joint));
        stoppedBy = null;
        limitBy = null;
        const r = kin.driveSlides(active.map((d) => ({ joint: d.joint, way: d.way })), 10, mayGo);
        for (const st of r.stopped) {
          going.delete(st.joint);
          // A drive stopped where parts meet: the pair; at another slide's or joint's limit: that.
          const met = stoppedBy as [number, number] | null;
          const by = st.why !== 'blocked' ? '' : met ? (met[0] === met[1] ? `: ${name(met[0])} goes below the ground` : `: ${name(met[0])} meets ${name(met[1])}`) : limitBy !== null ? `: ${name((limitBy as [number, number])[0])} and ${name((limitBy as [number, number])[1])} at the end of their travel` : '';
          stopped[cylinderRef(active.find((x) => x.joint === st.joint)!.cylinder)] = st.why + by;
        }
        if (r.went.every((w) => Math.abs(w) < 1e-6)) break;
      }
      const drove: Record<string, number> = {};
      for (const d of drives) {
        const ref = cylinderRef(d.cylinder);
        const out = (kin.slideOffset(d.joint) - from.get(d.joint)!) * d.way * (d.stroke === 'extend' ? 1 : -1);
        drove[ref] = round(out);
        const went = Math.abs(kin.slideOffset(d.joint) - from.get(d.joint)!);
        const range = mech.joints[d.joint].range;
        if (range) {
          const room = d.way > 0 ? range[1] - from.get(d.joint)! : from.get(d.joint)! - range[0];
          travel.set(ref, range[1] - range[0]);
          // Or held short by another cylinder of the drive that reached its end (the 8868's slew: p1407
          // at its end after 5 LDU, its partner p1410 stuck there): what the pair's ends allow.
          const pairEnd = stopped[ref] === 'stuck' && Object.values(stopped).includes('end');
          if (went >= 1 && (went >= Math.min((range[1] - range[0]) / 4, room) - 0.05 || pairEnd)) farEnough.add(ref);
        } else if (went >= 1) farEnough.add(ref);
        strokes.set(ref, { ...(strokes.get(ref) ?? {}), [place]: d.stroke });
        const expected = fn.ways?.[ref]?.[place];
        if (expected && expected !== d.stroke) wrongWay.push(`${ref} ${place}: ${d.stroke}, ${expected} expected`);
      }
      const movedParts = moves.filter((m) => moved(m, before, new Map())).map((m) => m.ref);
      const wrong = stays.filter((m) => moved(m, before, new Map())).map((m) => m.ref);
      if (wrong.length) why.push(`${place}: ${wrong.join(', ')} moved`);
      air.push({ place, drove, stopped, movedParts, ...(wrong.length ? { wrong } : {}) } as NonNullable<Checked['air']>[number]);
      toMiddle();
    }
    // A cylinder no page gives a way for: the two places drive it opposite ways.
    for (const [ref, by] of strokes) if (!fn.ways?.[ref]?.down && !fn.ways?.[ref]?.up && by.down && by.up && by.down === by.up) wrongWay.push(`${ref}: ${by.down} both ways`);
    const movedAny = new Set(air.flatMap((a) => a.movedParts));
    const still = moves.filter((m) => !movedAny.has(m.ref)).map((m) => m.ref);
    const wrong = [...new Set(air.flatMap((a) => (a as { wrong?: string[] }).wrong ?? []))];
    const droveAny = air.some((a) => Object.values(a.drove).some((x) => Math.abs(x) >= 1));
    const firstShort = why.some((w) => w.includes('worked first'));
    if (wrongWay.length) why.push(...wrongWay.map((w) => `the way: ${w}`));
    const short = [...travel.keys()].filter((ref) => !farEnough.has(ref));
    for (const ref of short) why.push(`${ref} went less than a quarter of its ${round(travel.get(ref)!)} LDU stroke at each place, and stopped short of its end`);
    const works = !firstShort && droveAny && !still.length && !wrong.length && !wrongWay.length && !short.length;
    const result: Result = works ? 'works' : movedAny.size || droveAny ? 'partly' : 'no';
    const cause: Cause | undefined = works ? undefined : firstShort ? 'first-failed' : !droveAny ? (air.some((a) => Object.keys(a.drove).length) ? 'stopped-early' : 'not-driven') : wrong.length ? 'stay-forced' : wrongWay.length ? 'other-motion' : short.length ? 'short-travel' : 'not-driven';
    return done({
      result,
      ...(freedFor.length ? { freed: freedFor.length, freedFor } : {}),
      turned: [[round(lever.places.down - lever.places.middle), round(lever.places.up - lever.places.middle)]],
      ...(still.length ? { still } : {}),
      ...(wrong.length ? { wrong } : {}),
      air,
      ...(why.length ? { why } : {}),
      ...(cause ? { cause, ...(still.length ? { detail: still[0] } : cause === 'short-travel' ? { detail: short[0] } : {}) } : {}),
      seconds: round((Date.now() - t0) / 1000),
    });
  };
  // A rigid row (see rigidRow): each part in `stays` pushed from the model as loaded, RIGID_PUSH LDU
  // each of the RIGID_WAYS, as the check pushes a control (pushStep, the collision test on). It
  // works if no push moves the part's place MOVED LDU or more against what it is measured against
  // (a turn in place is not counted); else no,
  // each part and way that moved named in `why` (cause rigid-moves, the first part in the detail).
  // The 852's landing skids, read without their braces' upper pins, swung 30 LDU on their struts
  // while the row stood unchecked.
  const checkRigid = (fn: Fn): Checked => {
    const t0 = Date.now();
    // Lifted only where its own list says so, not as the function before it left the model (the 8841's
    // function 5, after a lifted one, was pushed off the floor).
    lifted = fn.lifted === true;
    const why: string[] = [];
    const movedRefs: string[] = [];
    for (const s of (fn.stays ?? []).map(against)) {
      const body = mech.bodyOf[s.part];
      for (const [way, d] of RIGID_WAYS) {
        use(asLoaded);
        kin.reset();
        const start = kin.poses.map((m) => m.clone());
        stopping = collide ? collisionsNow() : null;
        stoppedBy = null;
        // The frame is never moved by a push (see aimJoint): a part on it stands.
        if (body !== s.body && body !== 0) {
          const dir = new Vector3(...d);
          for (let length = 0; length < RIGID_PUSH - 1e-9; length += PUSH_STEP) if (pushStep(kin, body, at[s.part], dir, PUSH_STEP, mayGo) !== 'moved') break;
          kin.letGoAfterDrag();
        }
        // How far the part's place went, in LDU (a turn in place is not counted: ruled so).
        const rel = (poses: Matrix4[]) => poses[s.body].clone().invert().multiply(poses[body]);
        const went = at[s.part].clone().applyMatrix4(rel(kin.poses)).distanceTo(at[s.part].clone().applyMatrix4(rel(start)));
        if (went >= MOVED) {
          why.push(`${s.ref} pushed ${way} moved ${round(went)} LDU`);
          if (!movedRefs.includes(s.ref)) movedRefs.push(s.ref);
        }
        stopping = null;
        stoppedBy = null;
      }
    }
    use(asLoaded);
    kin.reset();
    const seconds = round((Date.now() - t0) / 1000);
    if (!movedRefs.length) return { result: 'works', seconds };
    return { result: 'no', moved: movedRefs, why, cause: 'rigid-moves', detail: movedRefs[0], seconds };
  };
  // A spring row (see springRow; decision 755, the orchestrator's rule of 2026-12-21). The model
  // lifted. Each control in turn: the shock absorbers in `moves` that an exact motion of its push
  // slides are its own; it is pushed as the check pushes a control (pushStep, by its middle, the
  // collision test on), the way its middle goes as its own shock absorbers slide away from rest (each
  // the way it has more room), until each has gone half its travel from rest or meets its end, or the
  // push stops; then let go, and settled by the springs alone (Kinematics.settleStep) for at most
  // SETTLE_STEPS steps, and every part must be back within BACK (LDU and degrees). It works where
  // every control moved, every named shock absorber was some control's and went so far, no part in
  // `stays` moved MOVED, and all came back; partly where one of those fails; no where no control moved.
  // A named shock absorber that no control's exact motion slides but a step on play does: its loop
  // moves only on play (the orchestrator's ruling of 2026-12-21), partly, cause shock-on-play, the
  // record naming it and how far the control's drag on play leaves its loop open. Not settled on play: play
  // doesn't retrace (the 8865's front arm, turned back, came to its stop with its shock absorber at
  // the other end). One that no motion moves, on play either, keeps its verdict (not-driven).
  // A drawing's hair in a loop is not that: a spring whose return opens the loops by at most 0.01 LDU for
  // each LDU it slides (RETURN_OPENS, see Kinematics.returnOnPlay) is its control's own, and comes back
  // like any other (the orchestrator's ruling of 2026-12-21, later); the record's returnOpens says how far.
  const checkSpring = (fn: Fn): Checked => {
    const t0 = Date.now();
    const seconds = () => round((Date.now() - t0) / 1000);
    const why: string[] = [];
    lifted = true;
    use(asLoaded);
    kin.reset();
    const controls = [fn.control!].flat();
    // The friction pins the viewer frees as a hand pushes a control that they hold fast (see pinsForDrag): they
    // stay free once it lets go, and the springs bring the control back on them (the 9392's swinging arm).
    const pinsFor = new Map<number, string>();
    const airIn = AIR_HELD ? (m: Mechanism) => airHeldAsBuilt(m, parts, pairings) : undefined;
    for (const ref of FREE_PINS ? controls : []) {
      const c = part(ref);
      if (canMove(mech, c, at[c], true, false, airIn)) continue;
      allFree ??= loaded.allFree(asLoaded.parts);
      const build = (pins: Set<number>) => loaded.read(asLoaded.parts, pins).mech;
      for (const pin of pinsForDrag(build, allFree, c, at[c], new Set(pinsFor.keys()), true, true, false, airIn)) pinsFor.set(pin, ref);
    }
    const pinsFree = pinsFor.size ? loaded.read(asLoaded.parts, new Set(pinsFor.keys())) : asLoaded;
    use(pinsFree);
    kin.reset();
    const shocks = (fn.moves ?? []).map((ref) => {
      const b = mech.bodyOf[part(ref)];
      return { ref, joint: mech.joints.findIndex((j) => !!j.spring && j.kind === 'slide' && (j.bodyA === b || j.bodyB === b)) };
    });
    const unsprung = shocks.filter((s) => s.joint < 0).map((s) => s.ref);
    if (!shocks.length || unsprung.length) {
      why.push(shocks.length ? `${unsprung.join(', ')} is on no shock absorber's spring` : 'no shock absorber is named in moves');
      return { result: 'no', why, cause: 'not-sprung', ...(unsprung.length ? { detail: unsprung[0] } : {}), seconds: seconds() };
    }
    // Each shock absorber's travel, the way it goes (+1 out, the way with more room; in, as the car's
    // weight pushes it, where both have the same) and its end.
    const travel = shocks.map(({ joint }) => {
      const { range, spring } = mech.joints[joint];
      const [lo, hi] = range ?? [0, 0];
      const way = hi - spring!.rest > spring!.rest - lo + 1e-6 ? 1 : -1;
      return { length: hi - lo, way, end: way > 0 ? hi : lo, rest: spring!.rest };
    });
    const target = (k: number) => ({ row: kin.slideRow(mech.joints[shocks[k].joint]), rate: travel[k].way, weight: 1, key: `j${shocks[k].joint}` });
    const offset = (k: number) => kin.slideOffset(shocks[k].joint) - travel[k].rest;
    const far = (k: number) => Math.abs(offset(k)) >= travel[k].length / 2 - 1e-6 || Math.abs(kin.slideOffset(shocks[k].joint) - travel[k].end) <= 0.05;
    const share = new Array(shocks.length).fill(0);
    const owned = new Array(shocks.length).fill(false);
    const shortOf = new Set<string>();
    const forced = new Set<string>();
    const turned: [number, number][] = [];
    const stops: (Halt | null)[][] = [];
    let settledMost = 0;
    let opened = 0; // how far a return on play opened the loops, for each LDU of slide (Kinematics.returnOpened)
    let notAtRest = false;
    let most = { ldu: 0, degrees: 0, part: -1, by: 0 };
    let apartMost = { ldu: 0, degrees: 0, part: -1, by: 0 };
    let anyGoes = false;
    for (const ref of controls) {
      use(pinsFree);
      kin.reset();
      const control = part(ref);
      const body = worked(control);
      const start = kin.poses.map((m) => m.clone());
      const grab = offHinge(body, control);
      holdForPush(kin, body, grab);
      const g = () => grab.clone().applyMatrix4(kin.poses[body]);
      // Its own shock absorbers: those an exact motion of the push slides, the grabbed point moving.
      const exact = shocks.map((_, k) => kin.targetMotion([target(k)]) !== null);
      const mine = shocks.map((_, k) => {
        const m = kin.springMotion([target(k)]);
        return !!m && kin.pointVelocity(m, body, g()).length() > 1e-6;
      });
      let ks = mine.flatMap((x, k) => (x ? [k] : []));
      let length = 0;
      let halt: Halt | null = null;
      if (ks.length) {
        const motion = kin.springMotion(ks.map(target));
        const dir = motion ? kin.pointVelocity(motion, body, g()) : new Vector3();
        stopping = collide ? collisionsNow() : null;
        stoppedBy = null;
        if (dir.length() < 1e-6) halt = 'no motion';
        else {
          dir.normalize();
          while (length < PUSH_FAR - 1e-9 && !ks.every(far)) {
            const { how, went } = pushAsFarAs(kin, body, grab, dir, PUSH_STEP, mayGo);
            length += went;
            if (how !== 'moved') {
              halt = how === 'blocked' ? 'limit' : 'stuck';
              break;
            }
          }
        }
      } else halt = 'no motion';
      // One that only a motion on play slides is its own only where the push goes: a push finds its ways
      // by exact motions, and may have none (the 42038's axles), and then it is as it was, shock-on-play.
      if (length === 0) ks = ks.filter((k) => exact[k]);
      for (const k of ks) owned[k] = true;
      kin.letGoAfterDrag();
      for (const k of ks) {
        share[k] = Math.max(share[k], Math.abs(offset(k)) / travel[k].length);
        if (!far(k)) shortOf.add(shocks[k].ref);
      }
      for (const st of (fn.stays ?? []).map(against)) if (moved(st, start, new Map())) forced.add(st.ref);
      let settled = 0;
      kin.returnOpened = 0;
      while (settled < SETTLE_STEPS && kin.springTargets(1 / 30).length && kin.settleStep(1 / 30, mayGo) > 0) settled++;
      opened = Math.max(opened, kin.returnOpened);
      if (kin.springTargets(1 / 30).length) notAtRest = true;
      settledMost = Math.max(settledMost, settled);
      const here = furthest(start);
      const apart = furthest(start, true);
      if (here.by > most.by) most = here;
      if (apart.by > apartMost.by) apartMost = apart;
      if (length > 0) anyGoes = true;
      turned.push([round(length), 0]);
      stops.push([halt]);
      stopping = null;
      stoppedBy = null;
    }
    // The named shock absorbers no control's exact motion slides: on play only, or not at all. Asked
    // of each control's own drag, as a hand's in the viewer: a step of PLAY_PROBE rad of its joint each
    // way, its holds chosen as a drag's, taken on play (Kinematics.onPlay grows), that slides one.
    const onPlay: { shock: string; opening: number; joint: string }[] = [];
    const still: string[] = [];
    const unowned = shocks.flatMap((_, k) => (owned[k] ? [] : [k]));
    const playMoved = new Map<number, { opening: number; joint: number }>();
    for (const ref of unowned.length ? controls : []) {
      for (const way of [1, -1]) {
        use(pinsFree);
        kin.reset();
        const body = worked(part(ref));
        const link = kin.parentLink(body);
        if (!link) continue;
        kin.drag.turning = { grabbed: body, joint: link.joint };
        kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(link.joint) !== null, link.joint);
        const was = unowned.map((k) => kin.slideOffset(shocks[k].joint));
        const played = kin.onPlay;
        kin.turnJoint(link.joint, way * PLAY_PROBE, () => kin.atLimit() === null);
        if (kin.onPlay > played) {
          const open = kin.loopOpening();
          unowned.forEach((k, i) => {
            if (Math.abs(kin.slideOffset(shocks[k].joint) - was[i]) >= 1e-3 && !playMoved.has(k)) playMoved.set(k, { opening: open.most, joint: open.joint });
          });
        }
        kin.letGoAfterDrag();
      }
    }
    use(pinsFree);
    kin.reset();
    // Else a step of 1 LDU on play along the shock absorber's own slide (Kinematics.playProbe): its
    // loop moves on play, though no control's drag of PLAY_PROBE does it (the 42038's axles).
    for (const k of unowned) {
      if (playMoved.has(k)) continue;
      const probe = kin.playProbe(target(k), travel[k].way);
      if (probe && Math.abs(probe.moved) >= 1e-3) playMoved.set(k, { opening: probe.opening, joint: probe.joint });
    }
    for (const k of unowned) {
      const s = shocks[k];
      const probe = playMoved.get(k);
      if (probe) {
        const at2 = probe.joint >= 0 ? `${name(mech.bodies[mech.joints[probe.joint].bodyA].parts[0])} and ${name(mech.bodies[mech.joints[probe.joint].bodyB].parts[0])}` : 'no joint';
        onPlay.push({ shock: s.ref, opening: round(probe.opening), joint: at2 });
        why.push(`${s.ref} moves only on play: a step on play leaves its loop open ${round(probe.opening)} LDU, at the joint of ${at2}`);
      } else {
        still.push(s.ref);
        why.push(`${s.ref} is slid by no motion of the controls, on play either`);
      }
    }
    const freedFor = [...pinsFor].sort((a, b) => a[0] - b[0]).map(([pin, ref]) => ({ pin: name(pin), for: ref }));
    use(asLoaded);
    kin.reset();
    const back = most.ldu <= BACK && most.degrees <= BACK;
    if (shortOf.size) why.push(`${[...shortOf].join(', ')} went less than half its travel from rest, short of its end`);
    if (forced.size) why.push(`${[...forced].join(', ')} moved, which should stay`);
    if (notAtRest) why.push(`not every spring was at rest after ${SETTLE_STEPS} steps`);
    if (!back) why.push(`${name(most.part)} was left ${round(most.ldu)} LDU, ${round(most.degrees)} degrees from where it was`);
    const springs: Record<string, number> = {};
    shocks.forEach((s, k) => (springs[s.ref] = round(share[k])));
    const works = anyGoes && turned.every(([l]) => l > 0) && !shortOf.size && !forced.size && !notAtRest && back && !onPlay.length && !still.length;
    const result: Result = works ? 'works' : anyGoes || onPlay.length ? 'partly' : 'no';
    const cause: Cause | undefined = works
      ? undefined
      : onPlay.length
        ? 'shock-on-play'
        : !anyGoes
          ? still.length ? 'not-driven' : 'control-jammed'
          : forced.size
            ? 'stay-forced'
            : shortOf.size
              ? 'stopped-early'
              : still.length
                ? 'not-driven'
                : 'not-back-sprung';
    return {
      result,
      pushed: controls.map(() => true),
      turned,
      springs,
      settled: settledMost,
      ...(pinsFor.size ? { freed: pinsFor.size, freedFor } : {}),
      ...(opened > 0 ? { returnOpens: Number(opened.toPrecision(2)) } : {}),
      back: [[[round(most.ldu), round(most.degrees)]]],
      torn: [[[round(apartMost.ldu), round(apartMost.degrees)]]],
      ...(stops.some((st) => st[0]) ? { stop: stops } : {}),
      ...(onPlay.length ? { onPlayLoop: onPlay } : {}),
      ...(forced.size ? { wrong: [...forced] } : {}),
      ...(back ? {} : { strayed: [name(most.part)] }),
      ...(why.length ? { why } : {}),
      ...(cause ? { cause, detail: onPlay[0]?.shock ?? [...forced][0] ?? [...shortOf][0] ?? still[0] ?? (back ? undefined : name(most.part)) } : {}),
      seconds: seconds(),
    };
  };
  // A hangs row (see hangsRow; decision 755, stage 2, the orchestrator's rule of 2026-12-21). The model
  // stands as the check stands it, or lifted if listed. The parts in `hangs` weigh (weigh, by their
  // collision shapes), and with the bodies the tree carries on them they are released and settle to
  // rest under their weight (Kinematics.weightStep, at most HANG_RELEASE steps, the collision test and
  // the pairs that touch as built stopping them: weightStop): that place of rest is the reference.
  // Then the control is turned its reach each way, in steps of HANG_STEP, and back, and after each
  // step the group settles to rest again (at most HANG_SETTLE steps). Measured: each named part's tilt,
  // the angle between its own down at the reference and the world's down (a turn about the upright
  // doesn't count). Works where the control goes its reach, every step's tilt is within HANG_TILT, no
  // part in `stays` moves, every settling ends at rest, and back at the start every part is within
  // BACK of the reference; partly where the control goes but the tilt leaves HANG_TILT (hang-tilts),
  // a settling doesn't end at rest (hang-unsettled), or it doesn't come back (hang-not-back); no where
  // the named parts can't move under their weight (hang-rigid) or the control doesn't move.
  // Not for a hook on a string (the orchestrator's ruling of 2026-12-21): the string's own rule hangs
  // it plumb under its pulley, and with every other body held its weight has no motion (hang-rigid).
  // The 855's function 8, the 8270's 8, the 42064's 8 and the 8854's 11 keep their present rule and
  // get no hangs field. Nor for a part that meets a contact as it is carried: a hanging part that
  // meets one tilts with it (the 42023's tailgate, resting against the body late in the tip, 10
  // degrees). A function is listed by hangs only where the booklet shows it hanging clear over the
  // whole travel.
  const checkHangs = (fn: Fn): Checked => {
    const t0 = Date.now();
    const seconds = () => round((Date.now() - t0) / 1000);
    const why: string[] = [];
    lifted = fn.lifted === true;
    use(asLoaded);
    kin.reset();
    const known = shapesHere();
    const soft = (i: number) => !!parts[i].path || !!parts[i].flexible || mech.roles[i] === 'air hose';
    const meshes = parts.map((_, i) => (known && !soft(i) ? known[i].shape : []));
    const hanging = (fn.hangs ?? []).map(part);
    hangOn(kin, parts, known ? meshes : null, hanging);
    const placed = () => parts.map((p, i) => kin.poses[mech.bodyOf[i]].clone().multiply(p.matrix));
    const stop = known ? weightStop(mech, parts, meshes, placed(), keptNearOf.get(model) ?? null, neverStops(mech)) : null;
    const hangParts = [...kin.weightBodies()].flatMap((b) => mech.bodies[b].parts);
    const weightGoes = () => !stop || stop(placed(), hangParts) === null;
    const settle = (most: number) => kin.weightSettle(most, weightGoes);
    if (!kin.weightCanMove()) {
      kin.weights = new Map();
      return { result: 'no', why: [`${fn.hangs!.join(', ')} can't move under their weight`], cause: 'hang-rigid', seconds: seconds() };
    }
    const released = settle(HANG_RELEASE);
    if (!released.rest) why.push(`released, the hanging parts were not at rest after ${HANG_RELEASE} steps`);
    const reference = kin.snapshot();
    const refPoses = kin.poses.map((m) => m.clone());
    const downIn = hanging.map((p) => new Vector3(0, 1, 0).transformDirection(kin.poses[mech.bodyOf[p]].clone().multiply(parts[p].matrix).invert()));
    const tiltNow = () => Math.max(0, ...hanging.map((p, k) => (downIn[k].clone().transformDirection(kin.poses[mech.bodyOf[p]].clone().multiply(parts[p].matrix)).angleTo(new Vector3(0, 1, 0)) * 180) / Math.PI));
    const control = part([fn.control!].flat()[0]);
    const stays = (fn.stays ?? []).map(against);
    // What carries the hanging parts: the bodies the group's joints of the tree hang it from.
    const group = kin.weightBodies();
    const carriers = [...group].flatMap((b) => { const l = kin.parentLink(b); return l && !group.has(l.parent) ? [l.parent] : []; });
    const carrierTurn = () => Math.max(0, ...carriers.map((c) => (angle(refPoses[c], kin.poses[c]) * 180) / Math.PI));
    let carried = 0;
    let tilt = 0;
    let tiltAt = 0;
    let unsettled = 0;
    let steps = 0;
    const turned: [number, number] = [0, 0];
    const atStop = [false, false];
    const forced = new Set<string>();
    for (const [w, way] of [[0, 1], [1, -1]] as const) {
      kin.restore(reference);
      const body = worked(control);
      const link = kin.parentLink(body);
      if (!link) break;
      const startAngle = kin.jointAngles[link.joint];
      const hold = () => {
        kin.drag.turning = { grabbed: body, joint: link.joint };
        kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(link.joint) !== null, link.joint);
      };
      stopping = collide ? collisionsNow() : null;
      stoppedBy = null;
      // A way that ends at a stop (a joint's end, a collision: mayGo said no) has gone far enough, as
      // elsewhere in the check (the orchestrator's ruling of 2026-12-21: the 42031's boom at its end
      // 0.25 rad up).
      let stopped = false;
      const stepWay = (sign: number, until: () => boolean) => {
        hold();
        while (!until()) {
          limitBy = null;
          stoppedBy = null;
          const x = kin.turnJoint(link.joint, sign * HANG_STEP, mayGo);
          if (Math.abs(x) < HANG_STEP - 1e-9 && (limitBy || stoppedBy || kin.atLimit())) stopped = true;
          if (Math.abs(x) < 1e-9) break;
          kin.letGoAfterDrag();
          const s = settle(HANG_SETTLE);
          if (!s.rest) unsettled++;
          steps++;
          const t = tiltNow();
          if (t > tilt) [tilt, tiltAt] = [t, steps];
          for (const st of stays) if (moved(st, refPoses, new Map())) forced.add(st.ref);
          hold();
        }
        kin.letGoAfterDrag();
      };
      stepWay(way, () => {
        const gone = Math.abs(kin.jointAngles[link.joint] - startAngle);
        carried = Math.max(carried, carrierTurn());
        return gone >= HANG_MOST - 1e-9 || (gone >= REACH - 1e-9 && carrierTurn() >= HANG_CARRIER);
      });
      turned[w] = round(kin.jointAngles[link.joint] - startAngle);
      if (stopped) atStop[w] = true;
      stopped = false;
      stepWay(-way, () => Math.sign(kin.jointAngles[link.joint] - startAngle) !== way || Math.abs(kin.jointAngles[link.joint] - startAngle) < 1e-9);
    }
    const most = furthest(refPoses);
    const back = most.ldu <= BACK && most.degrees <= BACK;
    stopping = null;
    stoppedBy = null;
    kin.weights = new Map();
    use(asLoaded);
    kin.reset();
    const goes = turned.some((t) => Math.abs(t) > 1e-6);
    const reach = turned.every((t, w) => Math.abs(t) >= REACH - 1e-6 || atStop[w]);
    if (!reach) why.push(`the control turned ${turned.join(' and ')} of ${REACH} each way, and not to a stop`);
    if (tilt > HANG_TILT) why.push(`a hanging part tilted ${round(tilt)} degrees, at the control's step ${tiltAt}`);
    if (unsettled) why.push(`${unsettled} of the control's ${steps} steps left the hanging parts not at rest after ${HANG_SETTLE} settling steps`);
    if (forced.size) why.push(`${[...forced].join(', ')} moved, which should stay`);
    if (!back) why.push(`${name(most.part)} was left ${round(most.ldu)} LDU, ${round(most.degrees)} degrees from where it hung`);
    const proved = carried >= HANG_PROVED;
    if (goes && !proved) why.push(`what carries the hanging parts turned only ${round(carried)} degrees: nothing proved`);
    const works = goes && reach && proved && tilt <= HANG_TILT && !unsettled && !forced.size && back && released.rest;
    const result: Result = works ? 'works' : goes ? 'partly' : 'no';
    const cause: Cause | undefined = works ? undefined : !goes ? 'control-jammed' : forced.size ? 'stay-forced' : !proved ? 'hang-carrier-still' : tilt > HANG_TILT ? 'hang-tilts' : unsettled || !released.rest ? 'hang-unsettled' : !back ? 'hang-not-back' : 'stopped-early';
    return {
      result,
      turned: [turned],
      hung: { drop: round(released.drop), settled: released.steps, tilt: round(tilt), tiltAt, unsettled, carried: round(carried), ...(atStop.some(Boolean) ? { stop: atStop } : {}) },
      back: [[[round(most.ldu), round(most.degrees)]]],
      ...(forced.size ? { wrong: [...forced] } : {}),
      ...(why.length ? { why } : {}),
      ...(cause ? { cause } : {}),
      seconds: seconds(),
    };
  };
  // The friction pins that hold control `c`, which has no exact motion (`goes` is false), besides those
  // freed already: those pinsToFree names; and where it doesn't go with them, nor on play as read
  // (`stuck`), those found by trying them (decision 139 of 2026-11-17). None are tried for a control that
  // sits in the frame even with every pin free (see freeWithEveryPin), as the viewer tries none.
  // The last resort, as in the viewer (see pinsForDrag): pins with which only a push moves it
  // (`onlyPushed`), where none does as read (`pushedAsRead`).
  const pinsHolding = (c: number, goes: () => boolean, stuck = () => !dragGoes(c, true), heldParts: number[] = [], onlyPushed = () => false, pushedAsRead = () => false): number[] => {
    allFree ??= loaded.allFree(asLoaded.parts);
    const named = pinsToFree(allFree, c, heldParts);
    const already = [...freed, ...named];
    // Whether it goes with `pins` freed too: the model worked out again so, then as it was.
    const goesWith = (pins: Iterable<number>, ok = goes) => {
      use(loaded.read(asLoaded.parts, new Set([...already, ...pins]), slid));
      const does = ok();
      use(asLoaded);
      return does;
    };
    if (!pinTrial || !freeWithEveryPin(allFree, c) || (already.length && goesWith([])) || !stuck()) return named;
    const asRead = pushedAsRead();
    const held = heldPins(asLoaded.mech, c, new Set(already));
    let byPush = false;
    const found = pinsByTrial(held, (pins) => goesWith(pins, () => goes() || ((byPush ||= onlyPushed()), false)));
    if (!found.length && byPush && !asRead) return [...named, ...pinsByTrial(held, (pins) => goesWith(pins, onlyPushed))];
    return [...named, ...found];
  };
  // A slip row (see slipRow; decision 755, stage 4, the orchestrator's rule of 2026-12-21). For each
  // way: the control turned, the collision test on, until it stops (an end or a collision) or has
  // gone SLIP_REACH; a way with no stop has no end and isn't judged. At the stop, the clutches on the
  // control's path (slipClutchParts) are freed, the model read afresh where it stands, the driven
  // side (drivenSide) held to the frame, and the control turned on SLIP_ON: it slips where it goes
  // that far, and the parts in `moves` stand at their stop within BACK (LDU and degrees, against what
  // they are measured against). Then the model is read again with the clutches rigid, and the control
  // turned back one step: the clutch drives again where a part in `moves` leaves its stop. Works where
  // every way with an end slips, stands and drives again; partly where some way does, or slips without
  // driving again; no where no way slips (the drive stops with the driven side), or no way has an end.
  // Signed by the orchestrator (decision 424), 2026-12-27: "The check's rule for clutch rows asks for pins
  // as its other rows do, where the control has no exact motion; else a slip is measured where friction pins
  // hold the part, and not at the end of its travel (the 8275's blade, 1.83 radians where 11.61)."
  // Signed by the orchestrator (decision 424), 2026-12-27: SLIP_REACH is 200 rad, where it was 40. The 8275's
  // blade stops at 158.53 rad of its motor's gear one way and at 11.61 the other, and the clutch slips at both.
  const checkSlip = (fn: Fn): Checked => {
    const t0 = Date.now();
    const why: string[] = [];
    lifted = fn.lifted === true;
    const control = part([fn.control!].flat()[0]);
    const names = () => parts.map((p) => libraryName(p.name, table));
    // Each part in `moves` against what it's measured against, as placed now (see against).
    const placedRel = () => {
      const placed = placedNow();
      return (fn.moves ?? []).map((ref) => {
        const m = against(ref);
        const base = placed[mech.bodies[m.body].parts[0]].matrix;
        return base.clone().invert().multiply(placed[m.part].matrix);
      });
    };
    const apart = (a: Matrix4[], b: Matrix4[]) =>
      Math.max(0, ...a.map((x, k) => Math.max(new Vector3().setFromMatrixPosition(x).distanceTo(new Vector3().setFromMatrixPosition(b[k])), (angle(x, b[k]) * 180) / Math.PI)));
    const holdFor = (body: number, joint: number) => {
      kin.drag.turning = { grabbed: body, joint };
      kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
    };
    freed = new Set();
    slid = new Set();
    use(asLoaded);
    kin.reset();
    const goes = () => {
      const link = kin.parentLink(worked(control));
      return !!link && !kin.frames.includes(worked(control)) && kin.jointMotion(link.joint, false) !== null;
    };
    const pins = !FREE_PINS || goes() || kin.airWhy(goes).length ? [] : pinsHolding(control, goes);
    const read = pins.length ? loaded.read(asLoaded.parts, new Set(pins), slid) : asLoaded;
    const ways: NonNullable<Checked['slipped']> = [];
    for (const way of [1, -1]) {
      freed = new Set(pins);
      use(read);
      kin.reset();
      const body = worked(control);
      const link = kin.parentLink(body);
      if (!link) return { result: 'no', cause: 'control-fixed', detail: name(control), seconds: round((Date.now() - t0) / 1000) };
      holdFor(body, link.joint);
      stopping = collide ? collisionsNow() : null;
      stoppedBy = null;
      let went = 0;
      let stopped = false;
      while (Math.abs(went) < SLIP_REACH) {
        const x = kin.turnJoint(link.joint, way * SLIP_STEP, mayGo);
        went += x;
        if (Math.abs(x) < 0.999 * SLIP_STEP) {
          stopped = true;
          break;
        }
      }
      kin.letGoAfterDrag();
      if (!stopped) {
        ways.push({ way, end: false, said: `no end within the limit (${SLIP_REACH} rad)` });
        continue;
      }
      const clutches = slipClutchParts(kin, mech, names(), body);
      const atStop = placedRel();
      if (!clutches.length) {
        why.push(`way ${way}: stopped after ${round(went)} rad, and no clutch is on the control's path`);
        ways.push({ way, end: true, to: round(went), on: 0, clutch: [] });
        continue;
      }
      // Slipping: the clutches freed, the model read afresh where it stands, the driven side held.
      freed = new Set([...pins, ...clutches]);
      use(readAt(readNow(), freed));
      const b2 = worked(control);
      const l2 = kin.parentLink(b2);
      let on = 0;
      if (l2) {
        holdFor(b2, l2.joint);
        for (const c of clutches) {
          const driven = drivenSide(kin, mech, c, b2);
          if (driven !== null) kin.drag.heldToFrame.add(driven);
        }
        stopping = collide ? collisionsNow() : null;
        stoppedBy = null;
        while (on < SLIP_ON - 1e-9) {
          const x = kin.turnJoint(l2.joint, way * SLIP_STEP, mayGo);
          on += Math.abs(x);
          if (Math.abs(x) < 0.999 * SLIP_STEP) break;
        }
        kin.letGoAfterDrag();
      }
      const stood = apart(atStop, placedRel());
      // Driving again: read with the clutches rigid where they now stand, the control turned back a step.
      freed = new Set(pins);
      use(readAt(readNow(), freed));
      const b3 = worked(control);
      const l3 = kin.parentLink(b3);
      const before = placedRel();
      if (l3) {
        holdFor(b3, l3.joint);
        stopping = collide ? collisionsNow() : null;
        stoppedBy = null;
        kin.turnJoint(l3.joint, -way * SLIP_STEP, mayGo);
        kin.letGoAfterDrag();
      }
      const again = apart(before, placedRel()) > 1e-3;
      ways.push({ way, end: true, to: round(went), on: round(on), stood: round(stood), again, clutch: clutches.map(name) });
      if (on < SLIP_ON - 1e-9) why.push(`way ${way}: the clutch turned on only ${round(on)} rad past the stop`);
      if (stood > BACK) why.push(`way ${way}: the driven side moved ${round(stood)} while the clutch slipped`);
      if (!again) why.push(`way ${way}: turned back, the driven side didn't leave its stop`);
    }
    stopping = null;
    stoppedBy = null;
    freed = new Set();
    use(asLoaded);
    kin.reset();
    const ends = ways.filter((w) => w.end);
    const slips = ends.filter((w) => (w.on ?? 0) >= SLIP_ON - 1e-9 && (w.stood ?? Infinity) <= BACK);
    const full = slips.filter((w) => w.again);
    if (!ends.length) why.push(`no way met an end within ${SLIP_REACH} rad`);
    const result: Result = ends.length && full.length === ends.length ? 'works' : slips.length ? 'partly' : 'no';
    const cause: Cause | undefined = result === 'works' ? undefined : !ends.length ? 'no-end' : slips.length ? 'slip-short' : 'no-slip';
    return { result, slipped: ways, ...(pins.length ? { freed: pins.length, freedFor: pins.sort((a, b) => a - b).map((pin) => ({ pin: name(pin), for: [fn.control!].flat()[0] })) } : {}), ...(why.length ? { why } : {}), ...(cause ? { cause } : {}), seconds: round((Date.now() - t0) / 1000) };
  };
  const checkOne = (fn: Fn, prior?: Checked): Checked => {
    const known = withoutChecking(fn);
    if (known) return known;
    // On the ground, a model that doesn't stand as its file draws it says nothing about the function.
    if (wrongStand && !fn.lifted) return { result: 'not checked', why: [wrongStand] };
    if (rigidRow(fn)) return causesOnly ? (prior ?? { result: 'not checked' }) : checkRigid(fn);
    if (springRow(fn)) return causesOnly ? (prior ?? { result: 'not checked' }) : checkSpring(fn);
    if (hangsRow(fn)) return causesOnly ? (prior ?? { result: 'not checked' }) : checkHangs(fn);
    if (slipRow(fn)) return causesOnly ? (prior ?? { result: 'not checked' }) : checkSlip(fn);
    lifted = fn.lifted === true;
    // With --causes, only a function that didn't work is looked at, and nothing is dragged.
    if (causesOnly && !(prior && (prior.result === 'partly' || prior.result === 'no'))) return prior ?? { result: 'not checked' };
    // A valve's lever as the control, with the air held: worked by its places (see checkByLever).
    if (AIR_HELD && !causesOnly && typeof fn.control === 'string') {
      // The lever itself, or a part in its body that turns it (the 42080's knob, a gear on its rotor).
      const lever = valveLevers(parts).find((v) => mech.bodyOf[v.lever] === mech.bodyOf[part(fn.control as string)]);
      if (lever) return checkByLever(fn, lever);
    }
    const why: string[] = [];
    // What holds each part friction pins seem to hold (see heldWhy), worked out once a function for
    // each set of pins freed: its ways ask the same.
    const heldSaid = new Map<string, string>();
    let freedPins = 0;
    // For each friction pin freed, the part it was freed for (decision 304): the control, a part the
    // function lists to move, or the control after its first steps; the first reason kept.
    const freedFor = new Map<number, string>();
    const noteFreed = (pins: Iterable<number>, forRef: string) => {
      for (const pin of pins) if (!freedFor.has(pin)) freedFor.set(pin, forRef);
    };
    const collisionStops: [number, number, number, number, number, number][] = [];
    // Controls worked together are worked as one, by the first, the others turning with it.
    const controls = [fn.control!].flat();
    // Several controls not worked together: each drives its own share of the parts.
    const shared = controls.length > 1 && !fn.together;
    // Whether each control is worked the longer turn from the start (see slowPartsRule): for a
    // function whose controls share out its parts, their cause together too-little.
    let longShared = false;
    // The parts held still while control `ref` is worked (see Fn.held).
    const heldFor = (ref: string) => (Array.isArray(fn.held) ? fn.held : (fn.held?.[ref] ?? []));
    const workWay = (ref: string, wi: number) => {
      // The collision test is set for each way (see mayGo): none before, as the mechanism may be
      // worked out afresh (pins freed, a shift) before the way starts.
      stopping = null;
      together = [];
      slidNow = null;
      use(asLoaded);
      kin.reset();
      freed = new Set(shiftFreed);
      slid = new Set();
      // A control with no exact motion at the start (play is the last resort: see
      // Kinematics.jointMotion), held by friction pins: those pins are freed, and
      // the model worked out again, for this control only (see pinsToFree). So too a control
      // the viewer would push whose joint turns only by swinging the rest of the model round it,
      // so that no point of it moves and the push couldn't start (see grabOf): the 8865's seat
      // back, on friction hinge plates.
      if (FREE_PINS) {
        const c = part(ref);
        const l = kin.parentLink(worked(c));
        const noGrab = () => !fn.together && isPushed(worked(c)) && grabOf(worked(c), c) === null;
        // The parts the function's text says are held are held here too, while it's asked whether
        // the control goes and which pins must turn for it, or it would go by moving them: the
        // 8273's front knob slewed the whole crane, and nobody asked for the pins of its arm.
        const heldParts = heldFor(ref).map((r) => part(r));
        const asHeld = (goes: () => boolean) => {
          kin.frozen = new Set(heldParts.map((p) => mech.bodyOf[p]));
          const does = goes();
          kin.frozen = new Set();
          return does;
        };
        // Whether the control can move, in the model as it's now worked out.
        const controlGoes = () => asHeld(() => {
          // The frame of a model that stands on a ground body goes on its aim joint (see aimFor).
          if (worked(c) === 0 && kin.groundBody() > 0) return !fn.together && aimFor(0, c) >= 0;
          const link = kin.parentLink(worked(c));
          return !(kin.frames.includes(worked(c)) || !link || kin.jointMotion(link.joint, false) === null || noGrab());
        });
        // Whether `ok` holds with `pins` freed too: the model worked out again so, then as it was.
        const withFreed = (pins: Set<number>, ok: () => boolean) => {
          use(loaded.read(asLoaded.parts, new Set([...freed, ...pins]), slid));
          const holds = ok();
          use(asLoaded);
          return holds;
        };
        // The pins to free besides those freed already, found by trying them (see pinTrial).
        const byTrial = (forPart: number, ok: () => boolean) => pinsByTrial(heldPins(asLoaded.mech, forPart, freed), (pins) => withFreed(pins, ok));
        // A control the air in a cylinder holds (see Kinematics.airWhy): only a valve frees it, so
        // no friction pins are tried for it (decision 513).
        const airStill = controlGoes() ? [] : kin.airWhy(controlGoes);
        if (airStill.length) why.push(`${ref} is held by the air in ${airStill.map((j) => airCylinderName(j)).join(', ')}`);
        if (!controlGoes() && !airStill.length) {
          // A push with no point to push can't start, on play or not (see grabOf).
          const onlyPushed = () => asHeld(() => !fn.together && goesByPushOnly(kin, worked(c), at[c].clone()));
          const pushedAsRead = () => asHeld(() => pushGoes(kin, worked(c), at[c].clone()));
          const forControl = pinsHolding(c, controlGoes, () => noGrab() || !asHeld(() => dragGoes(c, true)), heldParts, onlyPushed, pushedAsRead);
          noteFreed(forControl, ref);
          freed = new Set([...shiftFreed, ...forControl]);
        }
        // A control that goes only by turning a worm from its gear's side, which locks: the pins that let
        // it go with the worm still are freed, if there are any (the 8289's ladder: its folding links).
        else if (asHeld(() => onlyAgainstWorm(mech, kin, c))) {
          allFree ??= loaded.allFree(asLoaded.parts);
          const named = pinsToFree(allFree, c, heldParts);
          if (named.length && withFreed(new Set(named), () => controlGoes() && !asHeld(() => onlyAgainstWorm(mech, kin, c)))) {
            noteFreed(named, ref);
            freed = new Set([...shiftFreed, ...named]);
          }
        }
        // So too a part the function lists to move that friction pins hold fast to what it's
        // measured against, but only where the control doesn't go (it jams, or a push has no
        // point to push): there a user's drag of it asks the viewer for pins, and the viewer
        // frees the same ones (the 8418's bucket, the 42032's levers). Where the control turns
        // its reach and the part stays fast, the viewer shows nothing, so neither does the
        // check: the part is noted as held by pins the control doesn't reach.
        const held = (fn.moves ?? []).map(against).filter((m) => mech.bodyOf[m.part] === m.body);
        if (held.length) {
          // Whether the control goes a hair, holding what a drag of it holds.
          const goes = () => asHeld(() => {
            if (kin.frames.includes(worked(c)) || !l || kin.jointMotion(l.joint, false) === null || noGrab()) return false;
            const before = kin.snapshot();
            kin.holdWhatTheDragDoesntNeed(worked(c), () => kin.jointMotion(l.joint) !== null, l.joint);
            const went = kin.turnJoint(l.joint, 0.01, () => true);
            kin.letGoAfterDrag();
            kin.restore(before);
            return Math.abs(went) > 1e-6;
          });
          // What holds such a part, where the control goes and the part stays fast (decision 556):
          // - With every friction pin free (allFree) it is still in its reference's body: no pin holds
          //   it. It "is fixed to" the part it joins in that body, by that connection's kind (the 8074's
          //   plate on its studs, the 8283's links in a loop of revolutes that locks); a part read as
          //   loose "rides on" it instead. Its cause is part-fixed (a loose part keeps loose-part).
          // - Else the pins that free it (pinsToFree's, or the trial search's) are named, and the
          //   control turned a hair with them freed, holding what its drag holds: where the part
          //   stays still, the control doesn't drive it, and its cause is not-driven (the 42113's
          //   actuator p882: freed by p881, the motor's output turns and p882 stays).
          // - Where no pins free it, or the control drives it once they are, the words stay as
          //   before: held by friction pins the control doesn't reach. So too where the part is one
          //   of the function's controls (the 42082's fn9, the 42078's fn12): its own joint turns, and
          //   the drive test would turn the part it measures.
          // See heldCause, which reads the cause back from these words.
          const heldWhy = (m: { ref: string; part: number; body: number }): string => {
            const key = `${m.ref}|${[...freed].sort((x, y) => x - y).join(',')}`;
            if (!heldSaid.has(key)) heldSaid.set(key, heldWords(m));
            return heldSaid.get(key)!;
          };
          const heldWords = (m: { ref: string; part: number; body: number }): string => {
            if (controls.some((x) => part(x) === m.part)) return `${m.ref} is held by friction pins the control doesn't reach`;
            allFree ??= loaded.allFree(asLoaded.parts);
            const free = allFree;
            const reference = m.ref.split(' against ')[1];
            const apart = reference ? free.bodyOf[part(reference)] !== free.bodyOf[m.part] : freeWithEveryPin(free, m.part);
            if (!apart) {
              const joins = free.connections.filter((x) => (x.male === m.part || x.female === m.part) && free.bodyOf[x.male] === free.bodyOf[x.female]);
              const by = joins.find((x) => x.kind !== 'revolute') ?? joins[0];
              const other = by ? (by.male === m.part ? by.female : by.male) : null;
              if (mech.loose.includes(m.part)) return other === null ? `${m.ref} is loose` : `${m.ref} is loose and rides on ${name(other)}`;
              if (other === null) return `${m.ref} is fixed to what it's measured against`;
              const kind = by.kind === 'stud' ? 'studs' : by.kind === 'revolute' ? 'revolutes that lock in a loop' : `a ${by.kind} connection`;
              return `${m.ref} is fixed to ${name(other)} by ${kind}`;
            }
            const loose = () => {
              const a = against(m.ref);
              return mech.bodyOf[a.part] !== a.body;
            };
            let pins = pinsToFree(free, m.part).filter((p) => !freed.has(p));
            if (!(pins.length && withFreed(new Set(pins), loose))) pins = pinTrial ? byTrial(m.part, loose) : [];
            const words = `${m.ref} is held by friction pins the control doesn't reach`;
            if (!pins.length) return words;
            const driven = withFreed(new Set(pins), () => {
              const link = kin.parentLink(worked(c));
              if (!link) return false;
              const a = against(m.ref);
              const start = kin.poses.map((x) => x.clone());
              const before = kin.snapshot();
              kin.holdWhatTheDragDoesntNeed(worked(c), () => kin.jointMotion(link.joint) !== null, link.joint);
              kin.turnJoint(link.joint, 0.01, () => true);
              kin.letGoAfterDrag();
              const went = moved(a, start, new Map(), 1e-3);
              kin.restore(before);
              return went;
            });
            return driven ? words : `${words}: with ${pins.map(name).join(', ')} freed it is loose, and the control leaves it still`;
          };
          // Where the control goes only on play (no exact motion as its drag holds it), a part held
          // fast gets its pins all the same (decision 139: the 41999 Crawler's and the 42040 Fire
          // Plane's, whose controls go on play while the parts they should move stay fast).
          if (goes() && !(pinTrial && !dragGoes(c))) for (const m of held) why.push(heldWhy(m));
          else {
            allFree ??= loaded.allFree(asLoaded.parts);
            for (const m of held) for (const pin of pinsToFree(allFree, m.part)) {
              freed.add(pin);
              noteFreed([pin], m.ref);
            }
            // Whether the part has come loose from what it's measured against.
            for (const m of held) {
              const loose = () => {
                const a = against(m.ref);
                return mech.bodyOf[a.part] !== a.body;
              };
              if (pinTrial && !withFreed(new Set(), loose)) for (const pin of byTrial(m.part, loose)) {
                freed.add(pin);
                noteFreed([pin], m.ref);
              }
            }
          }
        }
        if (freed.size) {
          use(loaded.read(asLoaded.parts, freed, slid));
          freedPins = Math.max(freedPins, freed.size);
        }
      }
      const whyBefore = why.length;
      // The notes of first steps that stopped short with their catch's ring shifted (see below).
      const shiftedFirst = new Set<string>();
      for (const first of fn.first ?? []) {
        const p = part(first.control);
        if (first.slide) {
          const how = slideFirst(p, (first.by ?? 0));
          if (how) why.push(`${first.control}, slid first, ${how}`);
          // One that is to stay where it now is, no longer asked to slide (see staysWhereSlid).
          if (slid.has(p) && staysWhereSlid(mech, p, controls.map(part))) {
            slid.delete(p);
            use(readAt(readNow(), freed));
          }
          continue;
        }
        // A driving ring is slid by hand, `by` LDU, to the click-in position nearest that; or, with
        // `place`, to the click-in place at which it stands against that part.
        const slider = sliders.find((s) => s.part === p);
        if (first.place !== undefined && !slider) {
          why.push(`${first.control}, set first to ${first.place}: not a part that slides into places`);
          continue;
        }
        if (slider) {
          const from = sliderPosition(placedNow(), table, slider);
          const to = first.place !== undefined ? positionToward(placedNow(), table, slider, part(first.place)) : nearestPosition(slider, from + (first.by ?? 0));
          if (first.place !== undefined) {
            if (to !== nearestPosition(slider, from)) shiftTo(new Map([[p, to]]));
            continue;
          }
          if (to !== nearestPosition(slider, from)) shiftTo(new Map([[p, to]]));
          else why.push(`${first.control}, worked first, didn't shift`);
          continue;
        }
        // A control worked first that friction pins hold (the 42000's catch p246, held by its lever's
        // pins): a user's drag of it frees them, as the viewer's pin search for a drag does, so its
        // pins are found by trying them as the control's own are (decision 565).
        const turns = () => {
          const link = kin.parentLink(worked(p));
          return !!link && !kin.frames.includes(worked(p)) && kin.jointMotion(link.joint, false) !== null && !onlyAgainstWorm(mech, kin, p);
        };
        if (FREE_PINS && pinTrial && !turns()) {
          const now = readNow();
          const current = { parts, mech, kin };
          const turnsWith = (more: Set<number>) => {
            use(readAt(now, new Set([...freed, ...more])));
            const ok = turns();
            use(current);
            return ok;
          };
          let pins = pinsByTrial(heldPins(mech, p, freed), turnsWith);
          // Where no pins of its own body do, those pinsToFree names, as for the control itself: the
          // 8289's side gear, by which the ladder is raised before it slews, needs the pins of the
          // ladder's folding links, far up its train.
          if (!pins.length) {
            allFree ??= loaded.allFree(asLoaded.parts);
            const named = pinsToFree(allFree, p).filter((pin) => !freed.has(pin));
            if (named.length && turnsWith(new Set(named))) pins = named;
          }
          if (pins.length) {
            for (const pin of pins) freed.add(pin);
            noteFreed(pins, `${first.control}, worked first`);
            use(readAt(now, freed));
            freedPins = Math.max(freedPins, freed.size);
          }
        }
        const notesBefore = why.length;
        const went = turnFirst(first.control, worked(p), first.by ?? 0, why);
        airOfFirst(first.control, worked(p), went, why);
        // A catch it turned shifts its ring. A catch lever stopped short at its catch, with its ring
        // shifted, did what the step is for (the 42082's p3557, -0.51 of -0.6, shifts ring p2495): its
        // note says so, and it doesn't count as a step that failed.
        const shifts = catchShifts(placedNow(), table, catches);
        if (shifts.size && why.length > notesBefore) {
          why[why.length - 1] += `; its catch shifted ${[...shifts.keys()].map((r) => `p${r} ${parts[r].name}`).join(', ')}`;
          shiftedFirst.add(why[why.length - 1]);
        }
        if (shifts.size) shiftTo(shifts);
        // Otherwise, if it brought gears together or apart (the 952's harrow lowered onto its
        // power take-off) or left a joint open, the mechanism is worked out afresh from where
        // everything now is.
        else if (meshesChanged(mech, kin.poses, lastingNow()) || jointLeftOpen(mech, kin.poses)) use(readAt(readNow(), freed));
      }
      // A control the controls worked first left with no motion (a gearbox's lever shifted, so
      // that the control now drives what friction pins hold: the 42039 Race Car's engine cover):
      // its pins are found by trying them in the model as it now is (see pinTrial).
      if (FREE_PINS && pinTrial && (fn.first ?? []).length) {
        const c = part(ref);
        const goes = () => {
          const link = kin.parentLink(worked(c));
          return !(kin.frames.includes(worked(c)) || !link || kin.jointMotion(link.joint, false) === null);
        };
        if (!goes() && !dragGoes(c, true) && !kin.airWhy(goes).length) {
          const now = readNow();
          const current = { parts, mech, kin };
          const pins = pinsByTrial(heldPins(mech, c, freed), (more) => {
            use(readAt(now, new Set([...freed, ...more])));
            const went = goes();
            use(current);
            return went;
          });
          if (pins.length) {
            for (const pin of pins) freed.add(pin);
            noteFreed(pins, `${ref}, after its first steps`);
            use(readAt(now, freed));
            freedPins = Math.max(freedPins, freed.size);
          }
        }
      }
      // Measured on the model as it is now, after any shift.
      const moves = (fn.moves ?? []).map(against);
      const stays = (fn.stays ?? []).map(against);
      const control = part(ref);
      const b = worked(control);
      // Its joint: the one it turns on, or else the slide it slides on (see slideOf), or else the
      // ball it turns on (see ballOf).
      // Or, for the frame of a model that stands on a ground body, its aim joint (see aimFor).
      const standingAim = b === 0 && kin.groundBody() > 0 ? aimFor(b, control) : -1;
      const link = kin.parentLink(b) ?? (slideOf(b) >= 0 ? { parent: -1, joint: slideOf(b) } : ballOf(b) >= 0 ? { parent: -1, joint: ballOf(b) } : standingAim >= 0 ? { parent: -1, joint: standingAim } : null);
      // Why it doesn't work, if it doesn't (see causes.ts). Told before anything else: a loose
      // part (the control, or one it should move or keep still), or a control worked first that
      // didn't go. A loose part rides along with its nearest neighbour, attached to nothing, so a
      // function that names one can't work, whatever the drag does: at most partly (the 8285's
      // wheels "rolling freely" on rims that sit on nothing).
      const loosePart = [control, ...moves.map((m) => m.part), ...stays.map((m) => m.part)].find((p) => mech.loose.includes(p));
      // A function that runs tracks must have them: looped paths of track links (see TRACK_SKIN),
      // one with a wheel that is a control of the function or a part it lists to move, and none
      // with no wheel at all. Read so, the links run round with the wheel, as the solver turns the
      // loop with it; without it they ride with whatever they touch, and the wheel turns alone
      // (decision 185: the 9391 Crawler Crane's tracks, placed link by link, were read as no
      // track, and its function passed), and a track with no wheel stays where it is.
      const runsTrack = (fn.mechanisms ?? []).some((m) => m.split(':')[0] === 'crawler-tracks');
      const tracks = mech.loops.filter((l) => TRACK_SKIN.test(l.path.skin));
      const wheelsHere = new Set([...controls.map((r) => mech.bodyOf[part(r)]), ...moves.map((m) => mech.bodyOf[m.part])]);
      const trackRead = !runsTrack || (tracks.some((l) => l.wheels.some((w) => wheelsHere.has(w.body))) && tracks.every((l) => l.wheels.length > 0));
      // A control worked first that didn't go its distance: turned less than 0.9 of `by`, slid
      // less than 0.9 of it, or a driving ring left at its click-in place (each says why above).
      // The function can't work then, whatever the drag does: before, the 9395 Pick-Up Tow Truck's
      // winch passed with its selector lever turned 0.07 rad of 0.3, the winch's parts moving
      // without it (2026-11-20).
      const firstShort = why.slice(whyBefore).some((w) => !shiftedFirst.has(w));
      const early: Explained | null = loosePart !== undefined ? { cause: 'loose-part', detail: name(loosePart) } : firstShort ? { cause: 'first-failed' } : !trackRead ? { cause: 'track-not-read' } : null;
      if (!trackRead) why.push(tracks.length && tracks.every((l) => l.wheels.length > 0) ? 'no track is read round a control or a part the function lists' : tracks.length ? `${tracks.filter((l) => !l.wheels.length).length} of the ${tracks.length} tracks run round no wheel` : 'no track is read');
      const nothing = (explained: Explained) => ({ works: false, pushed: false, judged: 0, turned: [0, 0] as [number, number], still: moves.map((m) => m.ref), moved: [] as string[], something: false, rates: {}, hookUp: {} as Record<string, number>, expected: {}, off: [] as string[], back: [] as [number, number][], torn: [] as [number, number][], free: [] as boolean[], strayed: [] as string[], lock: null as [number, number, Stop][] | null, stop: [null, null] as (Halt | null)[], explained: explained as Explained | null, movedParts: [] as string[], explainStill: (() => explained) as (still: string[]) => Explained | null });
      if ((kin.frames.includes(b) && standingAim < 0) || !link) {
        why.push(`${ref} ${kin.frames.includes(b) ? 'is part of the frame' : 'has no joint to work'}`);
        return nothing(early ?? { cause: 'control-fixed' });
      }
      // How far the control is worked each way. A function whose parts would move too little
      // (the cause too-little) is worked again, further (see LONG_REACH), and judged then; it
      // still counts as having gone far enough at half its usual reach.
      let reach = mech.joints[link.joint].kind === 'slide' ? PUSH : REACH;
      let half = reach / 2;
      if (longShared && mech.joints[link.joint].kind !== 'slide') reach = LONG_REACH;
      if (fn.together) together = controls.map((r) => worked(part(r)));
      // What the function's text says is held is frozen, as a user would freeze it in the viewer
      // (Alt-click) before working the control.
      kin.frozen = new Set(heldFor(ref).map((r) => mech.bodyOf[part(r)]));
      const start = kin.snapshot();
      const startPoses = kin.poses.map((m) => m.clone());
      // Worked by a push, as the viewer would (see isPushed), or by a turn on its joint.
      let pushed = isPushed(b);
      const listed = [...moves, ...stays];
      // What the gears say, for listed parts measured against the frame (not those on the
      // control's own body, which turn with it whatever the gears do).
      const geared = gearRates(mech, (x) => kin.parentLink(x), b, together);
      const expected: Record<string, number> = {};
      for (const m of listed) if (m.body === kin.frameOf[mech.bodyOf[m.part]] && mech.bodyOf[m.part] !== b && geared.has(mech.bodyOf[m.part])) expected[m.ref] = sig(geared.get(mech.bodyOf[m.part])!);
      // The cause, from where the control starts: given the parts that didn't move and should
      // have, those that moved and shouldn't have, and how far the control went.
      const listedAs = (m: { ref: string; part: number; body: number }): Listed => ({ ref: m.ref, body: mech.bodyOf[m.part], against: m.body });
      // How the drag turns the control, for telling whether a part that should stay could have
      // (see causeOf): against what its shaft turns in (see housing), about its joint's axis.
      const dragOf = (body: number) => {
        const j = mech.joints[link.joint];
        if (j.kind !== 'revolute' || slideOf(body) >= 0 || ballOf(body) >= 0 || (j.bodyA !== body && j.bodyB !== body)) return undefined;
        return { against: body === 0 ? acrossAim(link.joint, body) : kin.housing(body), axis: j.to.clone().sub(j.from).normalize().transformDirection(kin.poses[j.bodyA]) };
      };
      // A control on a slide or a ball, which has no parent in the tree, against what it slides
      // or turns on: against none, its motion read as nothing, and every such control as jammed.
      const otherEnd = (joint: number, body: number) => (mech.joints[joint].bodyA === body ? mech.joints[joint].bodyB : mech.joints[joint].bodyA);
      const explain = (still: string[], wrong: string[], turned: number): Explained =>
        early ?? causeOf(kin, { body: b, parent: link.parent >= 0 ? link.parent : otherEnd(link.joint, b), drag: dragOf(b) }, moves.filter((m) => still.includes(m.ref)).map(listedAs), stays.filter((x) => wrong.includes(x.ref)).map(listedAs), new Set(geared.keys()), Math.abs(turned) >= half, !pushed);
      // How far the control really turns: against what its shaft turns in (see housing), not
      // just its joint's angle, which a shaft spinning back under it makes up without the
      // control turning at all (the 8865 Test Car's seats, on axles free in their holes).
      let slides = mech.joints[link.joint].kind === 'slide';
      // (A control that slides, against what it slides on: see slideOf; one on a ball, against
      // what it turns on: see ballOf.)
      const slidOn = slideOf(b) >= 0 ? mech.joints[slideOf(b)] : ballOf(b) >= 0 ? mech.joints[ballOf(b)] : null;
      let housedIn = slidOn ? (slidOn.bodyA === b ? slidOn.bodyB : slidOn.bodyA) : standingAim >= 0 ? acrossAim(standingAim, b) : kin.housing(b);
      // From here on, a pushed control is worked along its slide `joint` instead (see slidInstead).
      const workAlong = (joint: number) => {
        slidNow = { body: b, joint };
        [link.parent, link.joint] = [-1, joint];
        [reach, half] = [PUSH, PUSH / 2];
        [pushed, slides, housedIn] = [false, true, otherEnd(joint, b)];
      };
      if (causesOnly) {
        // As the check would have it: from the way its cause was judged from (see judged), and
        // of controls that share out the parts, only those whose way didn't work, each from the
        // parts it left still and moved (see movedBy, wrongBy): else the first control's cause
        // would stand for the function, whether it worked or not.
        const turnedBoth = prior!.turned?.[wi] ?? [];
        const judgedHere = prior!.judged?.[wi];
        const turnedHere = judgedHere === undefined ? Math.max(0, ...turnedBoth.map(Math.abs)) : Math.abs(turnedBoth[judgedHere] ?? 0);
        const wrongHere = prior!.wrongBy?.[wi] ?? prior!.moved ?? [];
        // A control the check pushed first, and recorded as not pushed, was worked along its slide.
        const slidThen = pushed && !prior!.pushed?.[wi] ? slidInstead(mech.joints, b, []) : -1;
        if (slidThen >= 0) workAlong(slidThen);
        if (shared && prior!.movedBy) {
          const movedHere = prior!.movedBy[wi] ?? [];
          const farHere = turnedHere >= half || ((prior!.stop?.[wi] ?? [])[judgedHere ?? 0] === 'limit' && turnedHere > 1e-3);
          if (farHere && !wrongHere.length && (!(fn.moves ?? []).length || movedHere.length)) return { ...nothing(early ?? { cause: 'unknown' }), explained: null, explainStill: (left: string[]) => explain(left, [], turnedHere) };
          return nothing(explain((fn.moves ?? []).filter((m) => !movedHere.includes(m)), wrongHere, turnedHere));
        }
        return nothing(explain(prior!.still ?? [], wrongHere, turnedHere));
      }
      const itself = { part: mech.bodies[b].parts[0], body: housedIn };
      // The pistons in `moves`, each with its slider-crank (see sliderCranks): how far it should
      // slide in its cylinder is set by how far its crank turns, whatever turned the crank.
      const cranks = sliderCranks(mech, (x) => kin.parentLink(x));
      const pistons = moves.flatMap((m) => cranks.filter((sc) => sc.piston === mech.bodyOf[m.part]).slice(0, 1).map((sc) => ({ m, sc, in: { part: m.part, body: sc.cylinder } })));
      // A crank's angle against its housing (see line), from where it was built.
      const crankAngle = (c: number) => {
        const l = line(mech, (x) => kin.parentLink(x), c)!.joints;
        return l.reduce((sum, j) => sum + kin.jointAngles[j.joint] * Math.sign(j.axis.dot(l[0].axis)), 0);
      };
      // The listed rings a rotary catch (35188) holds. A ring moves only by a shift, after a turn,
      // so it has no rate of its own; turned at a rate, its catch moves it slowly all the same: the
      // 42129 Mercedes-Benz Zetros's catches turn 0.27 radians for each radian of the motor, and
      // must turn 0.91 to shift their rings. Such a ring left still is a slow part (see
      // slowPartsRule), and the longer turn counts it as moved once its catch would shift it.
      const rotaryRings = new Set(catches.filter((c) => c.rotary && moves.some((m) => m.part === c.ring.part)).map((c) => c.ring.part));
      // How fast, for each radian of the control, a rotary catch that holds the ring turned
      // against it, from the start to now (the fastest, if several hold it): 0 for any other part.
      const catchRate = (ring: number, turned: number) => {
        if (!rotaryRings.has(ring) || turned < 1e-6) return 0;
        const against = mech.bodyOf[ring];
        return Math.max(0, ...catches.filter((c) => c.rotary && c.ring.part === ring).map((c) => angle(relative(c.part, against, startPoses), relative(c.part, against, kin.poses)) / turned));
      };
      // What hangs on a string: its hook, and everything joined to it (the pulley in the hook that the string
      // goes round; the 8285's hook, on a pin the string is tied to; the 8258's, on an eye the string is tied
      // to, which in turn is joined to the hook). So all that has the hook's own first body, going up from
      // joint to joint, where that is a free one: neither the frame nor what the string's drum is on.
      const rootOf = (body: number): number => {
        const link = kin.parentLink(body);
        return link && link.parent >= 0 ? rootOf(link.parent) : body;
      };
      const hungRoots = new Set((mech.strings ?? []).flatMap((s) => (s.hook && !kin.frames.includes(rootOf(s.hook.body)) && !(s.drum && rootOf(s.drum.body) === rootOf(s.hook.body)) ? [rootOf(s.hook.body)] : [])));
      // A hook joined to the model as well: itself, its pulley, and what hangs on them.
      const hooks = new Set((mech.strings ?? []).flatMap((s) => (s.hook ? [s.hook.body, s.pulleys[s.hook.pulley]?.body ?? s.hook.body] : [])));
      const hangsOnAString = (body: number): boolean => {
        const link = hooks.has(body) ? null : kin.parentLink(body);
        return hooks.has(body) || hungRoots.has(rootOf(body)) || (!!link && hangsOnAString(link.parent));
      };
      // How far a part has gone up from the start, in LDU, seen from the model's frame (LDraw's y is down).
      const riseOf = (part: number) => {
        const [from, to] = [relative(part, 0, startPoses), relative(part, 0, kin.poses)].map((m) => at[part].clone().applyMatrix4(m));
        return from.y - to.y;
      };
      // The control's positive way, for `hookUp`: the right-hand way about its axis, or along it for a
      // slide, the axis taken so that its largest part points along x, y or z and not against it. So
      // it stays the same way when a joint is read with its ends or its two bodies the other way round.
      const positiveWay = (() => {
        const j = mech.joints[link.joint];
        const d = new Vector3().subVectors(j.to, j.from).toArray();
        const largest = d.reduce((a, x) => (Math.abs(x) > Math.abs(a) + 1e-6 ? x : a), 0);
        return Math.sign(largest) * (j.bodyB === b ? 1 : -1) || 1;
      })();
      // The ways the row states of this control (see Fn.goes), by their place in the row; null for another control's.
      const stated = statedWays(fn).map((g) => ((g.control ?? [fn.control!].flat()[0]) === ref ? { goes: g, m: { ref: g.part, part: part(g.part) } } : null));
      const bothWays = () => [1, -1].map((way) => {
        kin.restore(start);
        // How far each piston should slide, piece by piece, as its crank turns.
        let was = pistons.map((p) => pistonAt(p.sc, crankAngle(p.sc.crank)));
        // How far each went in the last piece: where it's heading is where it was and that again.
        const last = pistons.map(() => 0);
        const should = pistons.map(() => 0);
        // The longer turn (see LONG_REACH) goes only as far as it needs: past the usual reach,
        // it ends once the parts to move have moved. For a function whose controls share out the
        // parts, the parts this control moves at all (by more than STIRRED) must have moved, and
        // at least one must. Turned the whole three turns each way, the 42100 Liebherr R 9800's
        // function 6 took over an hour.
        const enough = (turned: number) => {
          if (reach !== LONG_REACH || Math.abs(turned) < REACH) return false;
          // A ring a rotary catch holds counts as moved once the catch has turned far enough to
          // shift it (see rotaryRings).
          const shiftedNow = rotaryRings.size ? new Map([...catchShifts(placedNow(), table, catches)].filter(([ring]) => rotaryRings.has(ring))) : new Map<number, number>();
          const done = moves.filter((m) => moved(m, startPoses, shiftedNow)).length;
          if (!shared) return done === moves.length;
          const stirred = moves.filter((m) => moved(m, startPoses, shiftedNow, STIRRED)).length;
          return done > 0 && done === stirred;
        };
        // A pushed control whose joint has no exact motion works on its aim joint, if it has one,
        // and is measured against what that joint turns in (decision 712).
        const aim = pushed ? aimFor(b, control) : -1;
        itself.body = aim >= 0 ? acrossAim(aim, b) : housedIn;
        const measure = (amount: number, parts: { part: number; body: number }[], after = () => {}) => (pushed ? pushMeasuring(b, control, { reach: amount, aim }, parts, after) : slideOf(b) >= 0 ? slideMeasuring(b, amount, parts, after) : ballOf(b) >= 0 ? ballMeasuring(b, control, amount, parts, after) : { ...turnMeasuring(b, amount, parts, after, enough), pushed: null });
        // Which parts to move got MOVED or more from their start at some step (see ON_THE_WAY).
        const gotThere = moves.map(() => false);
        // With --stops: the first pair of parts the viewer's collision test finds meeting, and how
        // far the control had turned then, against what its shaft turns in (or slid).
        const watching = stopsReport || collide ? collisionsNow() : null;
        stopping = collide ? watching : null;
        stoppedBy = null;
        const stop: { met: { pair: [number, number]; at: number } | null } = { met: null };
        const controlNow = () => {
          const [from, to] = [relative(itself.part, itself.body, startPoses), relative(itself.part, itself.body, kin.poses)];
          return slides ? at[itself.part].clone().applyMatrix4(to).distanceTo(at[itself.part].clone().applyMatrix4(from)) : angle(from, to);
        };
        // KINEBRICK_GROUND_COUNT=1 (decision 299): where the viewer's ground test (Collisions.belowGround,
        // as setup.blockedBy asks it) would stop this turn, and how far below the ground that part is at
        // the turn's end. Counted only: the check has no ground test.
        const ground: { at: number; part: number } | null = null as { at: number; part: number } | null;
        const groundSeen = { first: ground };
        const groundTest = process.env.KINEBRICK_GROUND_COUNT === '1' && watching && kin.groundY !== null ? watching : null;
        // A control that carries a stepper's pawl pushes its wheel round, and when the turn ends the
        // wheel goes to its nearest step and the control back (see src/steps.ts).
        const stepping = slideOf(b) < 0 && ballOf(b) < 0 ? stepsWorked(kin, b) : [];
        const stepFrom = kin.jointAngles[link.joint];
        holdPawls(kin, stepping);
        const measured = measure(way * reach, [...listed, itself, ...pistons.map((p) => p.in)], () => {
          if (groundTest && !groundSeen.first) {
            const hit = groundTest.belowGround(matricesNow(), (i) => kin.groundOf(mech.bodyOf[i]), startMatrices);
            if (hit) groundSeen.first = { at: controlNow(), part: hit[0] };
          }
          // With the stop on, a step that met parts was undone: the pair is noted where the control
          // then stands. Without it (--stops alone), the first overlap is noted as it comes.
          if (collide && stoppedBy && !stop.met) stop.met = { pair: stoppedBy, at: controlNow() };
          else if (!collide && watching && !stop.met) {
            const hit = watching.check(matricesNow(), kin.movedBy);
            if (hit) stop.met = { pair: hit, at: controlNow() };
          }
          if (ON_THE_WAY) moves.forEach((m, k) => (gotThere[k] ||= moved(m, startPoses, new Map())));
          const now = pistons.map((p, k) => pistonAt(p.sc, crankAngle(p.sc.crank), was[k] === null ? undefined : was[k]! + last[k]));
          now.forEach((x, k) => {
            should[k] += x === null || was[k] === null ? NaN : Math.abs(x - was[k]!);
            last[k] = x === null || was[k] === null ? 0 : x - was[k]!;
          });
          was = now;
        });
        const went = measured.went;
        // Only for a control that doesn't hang there itself: the knob on the 42042's grab opens its claws.
        const rise = listed.map((m) => (hangsOnAString(mech.bodyOf[m.part]) && !hangsOnAString(b) ? riseOf(m.part) : null));
        // A stop on the first step, which no step after it notes: where the control stands.
        if (collide && stoppedBy && !stop.met) stop.met = { pair: stoppedBy, at: controlNow() };
        // A stepper's end: the wheel to its step and the control back (see src/steps.ts); or, a
        // pull that ended with a pawl struck against a pin wheel's lobe, that wheel a step on and
        // the control back; and the intermittent drives' kicks settled either way.
        const strike = stepping.length || slideOf(b) >= 0 || ballOf(b) >= 0 ? null : pawlStrike(kin, b, stop.met?.pair ?? null, Math.sign(measured.turned));
        if (stepping.length) endSteps(kin, stepping, b, stepFrom);
        else if (strike) endStrike(kin, strike, b, stepFrom);
        else settleKicks(kin);
        // A guard: a held part doesn't turn against what its shaft turns in, as a frozen part is
        // held (see holds in constraints/holds.ts). It should never be noted.
        for (const r of heldFor(ref)) {
          const held = mech.bodyOf[part(r)];
          if (!kin.parentLink(held)) continue;
          const h = kin.housing(held);
          const against = (poses: Matrix4[]) => poses[h].clone().invert().multiply(poses[held]);
          const note = `${r} is held, but turned against what its shaft turns in`;
          if (angle(against(startPoses), against(kin.poses)) > 1e-3 && !why.includes(note)) why.push(note);
        }
        // The joint's own turn, to work it back again.
        const joint = measured.turned;
        const turned = slides ? joint : Math.sign(joint) * went[listed.length][0];
        // How far each part goes the way the row states, before the way back moves it again.
        const goes = stated.map((g) => {
          if (!g) return null;
          if (slides || pushed || ballOf(b) >= 0) throw new Error(`${ref}: which way it goes can be stated only for a control that turns on its own joint`);
          const j = mech.joints[link.joint];
          const axis = new Vector3().subVectors(j.to, j.from).multiplyScalar(j.bodyB === b ? 1 : -1);
          const placedAt = (poses: Matrix4[]) => at[g.m.part].clone().applyMatrix4(relative(g.m.part, 0, poses));
          const on = wentWay(g.goes, axis, turned, placedAt(kin.poses).sub(placedAt(startPoses)));
          return on === null ? null : { on: Math.abs(on) < 1e-6 ? 0 : sig(on), asStated: statedWay(g.goes, axis, turned) > 0 };
        });
        if (stop.met) collisionStops.push([wi, way, stop.met.pair[0], stop.met.pair[1], round(stop.met.at), round(Math.abs(turned))]);
        if (groundTest) {
          const g = groundSeen.first;
          const deepest = g ? groundTest.belowBy(g.part, placedNow()[g.part].matrix, kin.groundY!) : 0;
          groundCounts.push({ control: wi, way, turned: round(Math.abs(turned)), at: g ? Number(g.at.toFixed(4)) : null, part: g ? `p${g.part} ${parts[g.part].name}` : null, below: Number(deepest.toFixed(2)), tyre: g ? mech.treads.some((t) => t.part === g.part) || mech.roles[g.part] === 'tyre' || mech.roles[g.part] === 'rim' : null });
        }
        const shifted = catchShifts(placedNow(), table, catches);
        const rates: Record<string, [number, number]> = {};
        listed.forEach((m, k) => (rates[m.ref] = Math.abs(turned) > 1e-6 ? [sig(went[k][0] / Math.abs(turned)), sig(went[k][1] / Math.abs(turned))] : [0, 0]));
        // Which way a hook goes for which way of the control: `rates` have no sign, and three winches read
        // the wrong way round passed for weeks (the 42038's, the 42052's and the 8285's).
        const hookUp: Record<string, number> = {};
        listed.forEach((m, k) => {
          if (rise[k] !== null && Math.abs(turned) > 1e-6) hookUp[m.ref] = Math.abs(rise[k]! / turned) < 1e-6 ? 0 : sig((rise[k]! / turned) * positiveWay); // a hook that stands still has no way to go
        });
        // A rate is the part's turning, or its sliding if it slides on its joint.
        const slidesOn = (m: (typeof listed)[number]) => kin.parentLink(mech.bodyOf[m.part]) !== null && mech.joints[kin.parentLink(mech.bodyOf[m.part])!.joint].kind === 'slide';
        const rateOf = (m: (typeof listed)[number]) => rates[m.ref][slidesOn(m) ? 1 : 0];
        // A part geared so far down that, as far as the control turned, its gears move it less
        // than MOVED, is judged by its rate instead: it moved if it went at the rate its gears give
        // it (within RATE_OFF). Only a part whose gears give it a rate (`expected`); the rest are
        // judged by how far they went.
        const slowGeared = (m: (typeof listed)[number]) => {
          const rate = expected[m.ref];
          if (!(rate > 0) || Math.abs(turned) < 0.01) return false;
          const least = slidesOn(m) ? MOVED : (MOVED * Math.PI) / 180;
          return rate * Math.abs(turned) < least && Math.abs(rateOf(m) - rate) <= RATE_OFF * rate;
        };
        const still = moves.filter((m, k) => !moved(m, startPoses, shifted) && !slowGeared(m) && !gotThere[k]).map((m) => m.ref);
        // Whether every part left still moves with the control, slowly (see slowPartsRule).
        const slow = still.length > 0 && still.every((ref) => {
          const m = listed.find((l) => l.ref === ref);
          // Turning or sliding, whichever it does: a piston against its cylinder slides, whatever
          // its own joint in the tree (the 8258's p2167, 0.2 LDU for each radian).
          return m !== undefined && (Math.max(...rates[ref].map(Math.abs)) > SLOW_RATE || catchRate(m.part, Math.abs(turned)) > SLOW_RATE);
        });
        // Whether the control itself moved (see controlMovedRule).
        const controlMoved = Math.abs(turned) >= 0.01 || (measured.pushed !== null && Math.abs(went[listed.length][1]) >= 0.01);
        const wrong = stays.filter((s) => moved(s, startPoses, shifted)).map((s) => s.ref);
        const off = listed.filter((m) => m.ref in expected && Math.abs(turned) >= 0.01 && Math.abs(rateOf(m) - expected[m.ref]) > RATE_OFF * expected[m.ref]).map((m) => m.ref);
        // Each piston's slide in its cylinder, against what its crank's turn says, both for
        // each radian the control turned.
        const strokes: Record<string, number> = {};
        pistons.forEach((p, k) => {
          if (!Number.isFinite(should[k]) || Math.abs(turned) < 0.01) return;
          strokes[p.m.ref] = sig(should[k] / Math.abs(turned));
          const slid = went[listed.length + 1 + k][1];
          if (Math.abs(slid - should[k]) > RATE_OFF * should[k] + STROKE_OFF) off.push(p.m.ref);
        });
        // There and back: worked back as far as it went, as a new drag. However little that is: a
        // way that closes on a contact ends part of a step on (see Kinematics.turnJoint), and what
        // that moved must come home too. (Worked back only from 0.01 rad on, the 42110's bonnet,
        // 0.008 rad to its stop, was left there, 2.35 LDU out.)
        kin.notePlunged(plungedPast);
        const there = kin.snapshot();
        // Let go there, do the springs come home only through the poses the drag kept? Then how far out they are left,
        // and how far by the solver's own way (see Kinematics.springsHomeAsLetGo), stopped as the viewer stops them.
        // And how far the loops opened on the way, whichever it was.
        let springsHome: [number, number] | null = null;
        let homeOpen: number | null = null;
        if (!stepping.length && !strike && kin.springsOut() > SPRUNG_OUT) {
          [stopping, stoppedBy] = [collide ? watching : null, null];
          const home = kin.springsHomeAsLetGo(SETTLE_STEPS, mayGo);
          if (home) homeOpen = round(home.opened);
          if (home && home.own !== null) springsHome = [round(home.left), round(home.own)];
          [stopping, stoppedBy] = [null, null];
        }
        const away = (x: number) => Math.abs(x) > 1e-9;
        const goBack = () => {
          if (measured.pushed) {
            if (measured.pushed.length > 0 && !stepping.length && !strike) {
              pushMeasuring(b, control, { back: measured.pushed }, []);
              settleKicks(kin);
            }
          } else if (slideOf(b) >= 0) {
            if (away(joint)) slideMeasuring(b, -joint, []);
          } else if (ballOf(b) >= 0) {
            if (away(joint)) ballMeasuring(b, control, -joint, [], () => {}, true);
          } else if (away(joint) && !stepping.length && !strike) {
            turn(b, -joint);
            settleKicks(kin);
          }
        };
        const carried = kin.carriedOver();
        const kept = kin.wentBackKept;
        goBack();
        const most = furthest(startPoses);
        const apart = furthest(startPoses, true);
        const free = apart.ldu > BACK && freeBack(startPoses, b);
        kin.restore(there);
        // Back through the poses the drag kept (see Kinematics.trail), the model comes home whatever the solver would
        // have found: so the same way back is worked once more without them, from the same place, and kept beside it.
        let ownBack: [number, number] | null = null;
        if (kin.wentBackKept > kept) {
          const after = kin.carriedOver();
          kin.carryOver({ ...carried, trail: null });
          kin.keepsPoses = false;
          try {
            goBack();
          } finally {
            kin.keepsPoses = true;
          }
          const own = furthest(startPoses);
          ownBack = [round(own.ldu), round(own.degrees)];
          kin.restore(there);
          kin.carryOver(after);
        }
        const back: [number, number] = [round(most.ldu), round(most.degrees)];
        const torn: [number, number] = [round(apart.ldu), round(apart.degrees)];
        const strayed = most.ldu > BACK || most.degrees > BACK ? [name(most.part)] : [];
        // For a function whose controls share out the parts, a way does its share if it moves
        // at least one of them (if it lists any).
        // Far enough: half the reach, or as far as it can go, to an end stop from part data (a
        // slide's travel, such as a shock absorber's, or the end of a rack's teeth), however short
        // that is: an arm built at one end of its shock's travel moves one way only, and that counts.
        // Or to the end of a linkage's travel (decisions 104 and 106, and the orchestrator's answer after them): a dead point reached
        // once a part the function lists to move has itself turned by half the reach or more, as
        // the 9392 Quad Bike's hubs do well before its handlebars turn that far. No test at the
        // stop tells the real end of a linkage's travel from that of one read wrongly; the bound
        // on what the function shows does: a jam shows at the start of a turn, not after a listed
        // part has turned that far.
        // Only for a control, not a motor, that turns a link of a loop itself (see onALoop in causes.ts): one that reaches
        // the loop only through gears, a worm, a chain or a motor turns on in the real set past
        // where the loop stops (a winch knob slips, a crank goes over its dead point, a motor
        // stalls), so its stop stays a dead point (decision 115).
        // A lever that slides a driving ring by its catch has done all it does once the ring is in its
        // last place that way: 5 LDU for a 6539, a twelfth of a radian of the catch, far under half the
        // reach. So a dead point past that is the end of its travel too (the 42024's yellow handle, whose
        // link stops it at 0.3 radian with the catch's fork 16 LDU along, and the 9395's red lever).
        // Signed by the orchestrator (decision 424, 2026-12-26): "a selector's lever has done its work when its
        // ring is in its last place".
        const ringHome = moves.some((m) => shifted.has(m.part) && inLastPlace(catches, m.part, shifted.get(m.part)!));
        const endOfTravel = DEAD_POINT_TRAVEL && measured.halt === 'dead point' && (ringHome || moves.some((_, k) => went[k][0] >= half)) && mech.roles[control] !== 'motor' && onALoop(mech, link.joint);
        const halt: Halt | null = endOfTravel ? 'end of travel' : measured.halt;
        const farEnough = Math.abs(turned) >= half || endOfTravel || (measured.halt === 'limit' && Math.abs(turned) > 1e-3);
        const share = farEnough && !wrong.length && (!moves.length || still.length < moves.length);
        // Where this way's pull ended on a stop that stepped a wheel (a pawl's strike, or a stepper's
        // end), what the check asked of it, so that the viewer's sweep asks the same and lets its own
        // collision test end the pull (decision 449); 0 for any other way.
        const stepAsked = stepping.length || strike ? round(reach) : 0;
        return { turned, goes, still, moved: wrong, rates, hookUp, expected: { ...expected, ...strokes }, off, back, ownBack, springsHome, homeOpen, torn, free, strayed, halt, slow, controlMoved, stepAsked, works: shared ? share : farEnough && !still.length && !wrong.length };
      });
      // The better way: one that works, or else the one with fewer wrong parts that went further.
      // Two ways that went the same distance are a tie, and the tie goes to the first way (the sort
      // keeps the order of equals). "The same" is within TIE (radians, or LDU for a slide or a push):
      // a tolerance at rounding level, not a tuned threshold. Both ways of a free control turn the
      // full reach, and the last bits of rounding (which the working set changes, decision 272)
      // must not choose which way's rates are stored.
      const TIE = 1e-9;
      const further = (x: { turned: number }, y: { turned: number }) => (Math.abs(Math.abs(y.turned) - Math.abs(x.turned)) > TIE ? Math.abs(y.turned) - Math.abs(x.turned) : 0);
      const bestOf = (both: ReturnType<typeof bothWays>) => [...both].sort((x, y) => Number(y.works) - Number(x.works) || x.still.length + x.moved.length - (y.still.length + y.moved.length) || further(x, y))[0];
      const stopsBefore = collisionStops.length;
      let each = bothWays();
      kin.restore(start);
      // A pushed control that turned neither way, on a slide of its own: worked again along that
      // slide, and counted by how far it slid (see slidInstead).
      const along = pushed ? slidInstead(mech.joints, b, each.map((w) => w.turned)) : -1;
      if (along >= 0) {
        workAlong(along);
        collisionStops.length = stopsBefore;
        each = bothWays();
        kin.restore(start);
      }
      let best = bestOf(each);
      // Parts the control moves too slowly to see over the usual reach are too-little, not
      // part-fixed, not-driven or control-jammed (see slowPartsRule).
      // A control on play is measured a hair short of its reach (the 42082's boom motor, 1e-7 radian): it went it.
      const slowly = (e: Explained | null): Explained | null => (slowPartsRule && (e?.cause === 'part-fixed' || e?.cause === 'not-driven' || (e?.cause === 'control-jammed' && Math.abs(best.turned) >= REACH - 1e-6)) && best.slow ? { ...e, cause: 'too-little' } : e);
      let explained = best.works ? null : slowly(explain(best.still, best.moved, best.turned));
      // Parts geared so far down that the usual reach moves them too little: worked again, up
      // to LONG_REACH each way, a limit met on the way ending the turn as usual. Not a slide's
      // control, whose reach is in LDU.
      if (explained?.cause === 'too-little' && !slides) {
        reach = LONG_REACH;
        each = bothWays();
        kin.restore(start);
        best = bestOf(each);
        explained = best.works ? null : slowly(explain(best.still, best.moved, best.turned));
      }
      kin.frozen = new Set();
      together = [];
      slidNow = null;
      const something = each.some((w) => (!controlMovedRule || w.controlMoved) && (Math.abs(w.turned) >= 0.01 || w.still.length < moves.length));
      // A function that names a loose part can't work, whatever the drag did (see loosePart), nor
      // one that runs a track not read round its wheel (see trackRead), nor one whose control worked
      // first didn't go its distance (see firstShort).
      const works = best.works && loosePart === undefined && trackRead && !firstShort;
      if (best.works && !works) explained = explain(best.still, best.moved, best.turned);
      // Steering's stops (see LOCK): each way from where it started, turned until it stops.
      // A wheel's axle against the frame, seen from above (LDraw's y is down), in the given poses.
      const heading = (j: number, poses: Matrix4[]) => {
        const x = mech.joints[j];
        const d = x.to.clone().sub(x.from).normalize().transformDirection(poses[0].clone().invert().multiply(poses[x.bodyA]));
        return new Vector3(d.x, 0, d.z).normalize();
      };
      // How upright a body's joint is (the y of its axis), or null if it doesn't turn on one.
      const upright = (body: number) => {
        const l = kin.parentLink(body);
        if (!l || mech.joints[l.joint].kind !== 'revolute') return null;
        const j = mech.joints[l.joint];
        return Math.abs(j.to.clone().sub(j.from).normalize().transformDirection(startPoses[j.bodyA]).y);
      };
      const steeredBy = moves.flatMap((m) => {
        const body = mech.bodyOf[m.part];
        const y = upright(body);
        if (m.body !== 0 || body === b || y === null) return [];
        const joint = kin.parentLink(body)!.joint;
        if (y <= Math.sin(LEVEL)) return [() => Math.acos(Math.min(1, Math.abs(heading(joint, kin.poses).dot(heading(joint, startPoses)))))];
        const on = upright(kin.parentLink(body)!.parent);
        if (y >= Math.cos(LEVEL) && !(on !== null && on >= Math.cos(LEVEL))) return [() => angle(relative(m.part, 0, startPoses), relative(m.part, 0, kin.poses))];
        return [];
      });
      const lock = locks && !slides && steeredBy.length && fn.mechanisms?.some((m) => STEERING.includes(m.split(':')[0]))
        ? [1, -1].map((way) => {
            kin.restore(start);
            // The parts' shapes, if they match the model's parts (but a path's, a chain's links,
            // which only show where it runs, as in the viewer).
            const known = shapesHere();
            const collisions = known ? new Collisions(parts.map((p, i) => (p.path || p.flexible || mech.roles[i] === 'air hose' ? [] : known[i].shape)), mech.bodyOf, connectedPairs(mech), placedNow().map((p) => p.matrix), false, inTheWay) : null;
            if (collisions) collisions.watch(mech.bodyOf, faceToFace(collisions, connectedPairs(mech)), placedNow().map((p) => p.matrix));
            // A loose part never stops a motion, here as in the viewer (see Collisions.ignored).
            if (collisions) collisions.ignored = neverStops(mech);
            let met = false;
            const allowed = () => {
              if (kin.atLimit() !== null) return false;
              met = collisions !== null && collisions.check(matricesNow(), kin.movedBy) !== null;
              kin.grazes = null; // its own collisions, which no contact is looked past in
              return !met;
            };
            kin.holdWhatTheDragDoesntNeed(b, () => kin.jointMotion(link.joint) !== null, link.joint);
            let turned = 0;
            let why: Stop = 'free';
            while (Math.abs(turned) < LOCK - 1e-9) {
              const piece = way * Math.min(PIECE, LOCK - Math.abs(turned));
              const step = kin.turnJoint(link.joint, piece, allowed);
              turned += step;
              if (Math.abs(step) < Math.abs(piece) - 1e-9) {
                why = met ? 'meets' : kin.atLimit() !== null ? 'limit' : 'stuck';
                break;
              }
            }
            kin.letGoAfterDrag();
            const most = Math.max(...steeredBy.map((f) => f()));
            return [round((most * 180) / Math.PI), round(turned), why] as [number, number, Stop];
          })
        : null;
      const movedParts = moves.filter((m) => !best.still.includes(m.ref)).map((m) => m.ref);
      // Why the parts no control moved didn't move, for a function whose controls share them out.
      const explainStill = (left: string[]) => explain(left, best.moved, best.turned);
      return { works, movedParts, explainStill, pushed, judged: each.indexOf(best), turned: each.map((w) => round(w.turned)) as [number, number], stepAsked: each.map((w) => w.stepAsked) as [number, number], still: best.still, moved: best.moved, something, rates: best.rates, hookUp: best.hookUp, ...(stated.length ? { goes: stated.map((_, k) => (each.find((w) => w.goes[k]?.asStated) ?? each.find((w) => w.goes[k]))?.goes[k]?.on ?? null) } : {}), expected: best.expected, off: best.off, back: each.map((w) => w.back), ownBack: each.map((w) => w.ownBack), springsHome: each.map((w) => w.springsHome), homeOpen: each.map((w) => w.homeOpen), torn: each.map((w) => w.torn), free: each.map((w) => w.free), strayed: each.flatMap((w) => w.strayed), lock, stop: each.map((w) => w.halt), explained };
    };
    const all = fn.together ? controls.slice(0, 1) : controls;
    // With --way (see SPLIT_WAYS_OVER), only that control, its share written for the process that
    // put it to work, to put together with the others'.
    if (onlyWay !== null) {
      const { explainStill, ...share } = workWay(all[onlyWay], onlyWay);
      return { result: 'error', way: { ...share, why, freed: freedPins }, ...(collisionStops.length ? { collisionStops } : {}) };
    }
    let ways = all.map(workWay);
    let combined = combineWays(fn, ways, why, freedPins, (still) => ways[0].explainStill(still), causesOnly ? prior : undefined)!;
    // Controls that share out the parts, whose cause together is too-little: each worked the
    // longer turn, and judged then, as one control is (see slowPartsRule).
    if (slowPartsRule && shared && !causesOnly && combined?.cause === 'too-little') {
      longShared = true;
      ways = all.map(workWay);
      longShared = false;
      combined = combineWays(fn, ways, why, freedPins, (still) => ways[0].explainStill(still))!;
    }
    // The collisions that stopped a way (collisionStops), beside the result.
    // A function whose kinds all turn without end (see endless.ts) works at most partly where a
    // collision stopped a control that is itself a part that turns without end, a wheel, sprocket
    // or shaft (endlessPart; decisions 279 and 282 of 2026-11-21), however far its parts moved
    // first: a wheel that rolls doesn't stop, so the stop is a fault, as the viewer sweep judges it.
    // A lever stopped (the 8063's) is at the end of its travel, whatever the function's kinds.
    // What tells such a part from a lever is the part itself (endlessPart: its role, else its LDraw
    // title), not its joint: a wheel and a lever both turn on a revolute joint, and the 8063's lever
    // is a connector turning on its own axle. A function with several controls or ways of which only
    // some are stopped so is at most partly too: one stopped wheel is one the user sees stop.
    const endless = endlessKinds(fn.mechanisms, fn.moves).endless;
    const controlRefs = [fn.control!].flat();
    const withCollisions = <T extends { result?: Result; cause?: Cause; detail?: string }>(r: T): T => {
      if (!collisionStops.length) return r;
      const judged = endless ? collisionStops.find(([wi]) => controlRefs[wi] !== undefined && endlessPart(parts[part(controlRefs[wi])].name)) : undefined;
      const stopped = judged && r.result === 'works' ? { result: 'partly' as Result, cause: 'stopped-endless' as Cause, detail: `${controlRefs[judged[0]]}: ${name(judged[2])} against ${name(judged[3])}` } : {};
      return { ...r, ...stopped, collisionStops };
    };
    // The pins freed, each with the part it was freed for, beside the count (`freed`).
    const withFreedFor = <T extends object>(r: T) => (freedFor.size ? { ...r, freedFor: [...freedFor].sort((a, b) => a[0] - b[0]).map(([pin, forRef]) => ({ pin: name(pin), for: forRef })) } : r);
    // A function that doesn't work as read, whose control moves only together with a bigger body
    // that friction pins hold it in (the 42082's cab door, fused to the cab, so that its drag slews
    // the cab): worked again with those pins freed, as a user who sees that would press it with
    // Shift (see pinsForShift; decision 173 of 2026-11-17). Kept only if it comes out better, and
    // then it says so (`shiftPressed`). A function that works as read is never tried.
    if (combined && !causesOnly && shiftFreed.size === 0 && combined.result !== 'works' && combined.result !== 'error') {
      use(asLoaded);
      kin.reset();
      allFree ??= loaded.allFree(asLoaded.parts);
      // A function whose first steps slide a part (decision 206 of 2026-11-18) is pressed as it
      // stands after them: the 42078's container doors are free of their lock bars only then.
      let pressed = allFree;
      if ((fn.first ?? []).some((f) => f.slide)) {
        freed = new Set();
        slid = new Set();
        for (const f of fn.first!) if (f.slide) slideFirst(part(f.control), (f.by ?? 0));
        pressed = loaded.allFree(readNow());
      }
      const pins = new Set<number>();
      const shiftFor = new Map<number, string>();
      for (const ref of all) {
        const c = part(ref);
        const body = mech.roles[c] === 'motor' ? motorOutput(mech, c) : mech.bodyOf[c];
        const link = kin.parentLink(body);
        const moves = !kin.frames.includes(body) && link !== null && kin.jointMotion(link.joint, false) !== null;
        if (moves && heldInBodyByPins(mech, pressed, c)) for (const pin of pinsForShift(mech, pressed, c).pins) {
          pins.add(pin);
          // Freed for the part Shift was pressed on (the 42060's fn8: freed 1, and said for none).
          if (!shiftFor.has(pin)) shiftFor.set(pin, ref);
        }
      }
      if (pins.size) {
        const [whyBefore, freedBefore] = [why.length, freedPins];
        // The collisions that stopped a way are the try's whose result is kept.
        const stopsBefore = collisionStops.length;
        shiftFreed = pins;
        const again = combineWays(fn, all.map(workWay), why, freedPins, null);
        shiftFreed = new Set();
        if (again && RANK[again.result] < RANK[combined.result]) {
          collisionStops.splice(0, stopsBefore);
          for (const [pin, ref] of shiftFor) noteFreed([pin], ref);
          return withFreedFor(withCollisions({ ...again, shiftPressed: [...pins].sort((a, b) => a - b) }));
        }
        why.length = whyBefore;
        freedPins = freedBefore;
        collisionStops.length = stopsBefore;
      }
    }
    return combined ? withFreedFor(withCollisions(combined)) : combined;
  };

  // Each function's entry says how long it took (`seconds`), so a slow set shows which function
  // Each function's entry says how long it took (`seconds`), so a slow set shows which function
  // is slow. KINEBRICK_TIMES=1 says it as the set goes, too.
  const checked = functions.map((fn, i): Checked => {
    const started = Date.now();
    let found: Checked;
    // The model as loaded too, which the function starts on: the one before may have left another in use,
    // read afresh, and the loaded one with what earlier functions counted there (the 42024's function 5,
    // whose wheels roll freely, was said to go 0.5 radians on play, which its functions 3 and 4 had).
    for (const k of new Set([kin, asLoaded.kin])) {
      k.pivoted = null;
      k.onPlay = 0;
      k.scrub = modelScrub;
    }
    plungedPast.clear();
    scrubRaised = 0;
    try {
      found = checkOne(fn, priors[i]);
      if (scrubRaised > 0 && found.result !== 'skipped' && found.result !== 'not checked') found = { ...found, scrub: scrubRaised };
      if (kin.onPlay > 0 && found.result !== 'skipped' && found.result !== 'not checked') found = { ...found, onPlay: round(kin.onPlay) };
      if (plungedPast.size && found.result !== 'skipped' && found.result !== 'not checked') found = { ...found, plungedPast: Object.fromEntries([...plungedPast].map(([i, ldu]) => [name(i), round(ldu)])) };
      const p = kin.pivoted as { slide: number; rise: number; tread: number } | null;
      if (p && found.result !== 'skipped' && found.result !== 'not checked') found = { ...found, pivoted: { slide: round(p.slide), rise: round(p.rise), tyre: name(mech.treads[p.tread].part) } };
    } catch (err) {
      found = { result: 'error', cause: 'bad-reference', why: [(err as Error).message] };
    }
    const seconds = Math.round((Date.now() - started) / 100) / 10;
    if (process.env.KINEBRICK_TIMES === '1') console.error(`function ${i + 1}: ${found.result}, ${seconds} s`);
    // The working set's counts for this function (decision 266), then reset: printed only when
    // KINEBRICK_WORKING_SET=1 asks for them, though the set is on without it.
    if (process.env.KINEBRICK_GROUND_COUNT === '1') {
      console.error(`ground-count function ${i + 1}: ${JSON.stringify(groundCounts)}`);
      groundCounts.length = 0;
    }
    if (process.env.KINEBRICK_FREE_COUNT === '1') {
      console.error(`free-count function ${i + 1}: ${JSON.stringify(Kinematics.freeCounts)}`);
      Kinematics.freeCounts = [];
    }
    if (apartCount) {
      // (`i` counts within the functions asked for of this model.)
      const only = args.indexOf('--only');
      console.error(`apart-count ${basename(String(args[one + 1] ?? ''))} function ${only >= 0 ? Number(args[only + 1]) + 1 : i + 1} of ${basename(model)}: ${JSON.stringify(apartCount)}`);
      Object.assign(apartCount, { asked: 0, near: 0, surplus: 0, byCount: 0, differ: 0, off: 0 });
    }
    if (process.env.KINEBRICK_REUSE_SEARCH === 'check') {
      console.error(`search-stats ${basename(String(args[one + 1] ?? ''))} function ${i + 1}: ${JSON.stringify(Kinematics.searchShared)}`);
      Object.assign(Kinematics.searchShared, { reused: 0, worked: 0, differ: 0, played: 0, playedDiffer: 0 });
    }
    if (process.env.KINEBRICK_WORKING_SET === '1') {
      const st = Kinematics.wsShared;
      const beyond = st.compared.filter((c) => c.pose > 1e-6 || c.angle2 > 1e-6);
      // Compare mode with kept sets (decision 642, B(i)): the steps worked on a kept set apart.
      const onKept = st.compared.filter((c) => (c as { kept?: boolean }).kept);
      const keptPart = { keptCompared: onKept.length, keptBeyond: onKept.filter((c) => c.pose > 1e-6 || c.angle2 > 1e-6).length, keptWorstPose: Math.max(0, ...onKept.map((c) => c.pose)), keptWorstAngle: Math.max(0, ...onKept.map((c) => c.angle2)), keptWorst: onKept.sort((x, y) => y.pose - x.pose)[0] ?? null };
      // Compare mode with hanging sets (decision 642, A): the steps worked on a hanging block's set
      // apart, by joint: [steps, beyond 1e-6, worst pose, worst angle].
      const onHanging = st.compared.filter((c) => (c as { lone?: string }).lone === 'hanging');
      const byJoint: Record<number, number[]> = {};
      for (const c of onHanging) {
        const e = (byJoint[c.joint] ??= [0, 0, 0, 0]);
        e[0]++;
        if (c.pose > 1e-6 || c.angle2 > 1e-6) e[1]++;
        e[2] = Math.max(e[2], c.pose);
        e[3] = Math.max(e[3], c.angle2);
      }
      const hangingPart = { hangingCompared: onHanging.length, hangingBeyond: onHanging.filter((c) => c.pose > 1e-6 || c.angle2 > 1e-6).length, hangingJoints: byJoint, hangingWorst: onHanging.sort((x, y) => y.pose - x.pose)[0] ?? null };
      console.error(`ws-stats ${basename(String(args[one + 1] ?? ''))} function ${i + 1}: ${JSON.stringify({ ...keptPart, ...hangingPart, small: st.small, made: st.made, kept: st.kept, lone: st.lone, hanging: st.hanging, loneLeft: st.loneLeft, excluded: st.excluded, fallback: st.fallback, compared: st.compared.length, beyond: beyond.length, worstPose: Math.max(0, ...st.compared.map((c) => c.pose)), worstAngle: Math.max(0, ...st.compared.map((c) => c.angle2)), turnedApart: st.compared.filter((c) => Math.abs(c.small - c.full) > 1e-12).length, worst: beyond.sort((x, y) => y.pose - x.pose)[0] ?? null })}`);
      if (st.shadow.length) {
        // The shadow: the most the set and the full calculation came apart over the turn, where, and
        // for each drag whether it was still growing at its end; and the calls that turned apart.
        const most = st.shadow.reduce((m, s) => (s.ldu > m.ldu ? s : m), st.shadow[0]);
        const mostRad = Math.max(...st.shadow.map((s) => s.rad));
        const byDrag = new Map<number, typeof st.shadow>();
        for (const s of st.shadow) byDrag.set(s.drag, [...(byDrag.get(s.drag) ?? []), s]);
        const growing = [...byDrag.values()].filter((list) => list.length > 1 && list[list.length - 1].ldu >= Math.max(...list.map((s) => s.ldu)) && list[list.length - 1].ldu > list[list.length - 2].ldu).length;
        const apart = st.shadow.filter((s) => Math.abs(s.small - s.full) > 1e-12);
        // The parts of the body that came apart most (by a joint's point, and by turning): the first six.
        const partsOf = (body: number | undefined) => mech.bodyOf.flatMap((bb: number, pp: number) => (bb === body ? [name(pp)] : [])).slice(0, 6);
        console.error(`ws-shadow function ${i + 1}: ${JSON.stringify({ calls: st.shadow.length, drags: byDrag.size, ldu: most.ldu, rad: mostRad, at: most.at, growingAtEnd: growing, turnedApart: apart.length, firstApart: apart[0] ?? null, parts: partsOf(most.body), radParts: partsOf(st.shadow.reduce((m, s) => (s.rad > m.rad ? s : m), st.shadow[0]).radBody) })}`);
      }
      Object.assign(st, { small: 0, made: 0, kept: 0, lone: 0, hanging: 0, loneLeft: 0, excluded: 0, fallback: { short: 0, ring: 0, played: 0, holds: 0, scrub: 0, audit: 0 }, compared: [], shadow: [] });
    }
    return { ...found, seconds };
  });
  // A pneumatic piston built past its stroke (decision 514, see airCylinders): listed, an erratum candidate.
  const airPast = (mech.airCylinders ?? []).flatMap((a: { cylinder: number; piston: number; past?: number }) => (a.past ? [`${name(a.piston)} in ${name(a.cylinder)}: ${Math.round(a.past * 100) / 100} LDU past its stroke`] : []));
  // Each cylinder port's hose followed back to its valve or pump, or why not (decision 523, see
  // findAirLines): one line a port, read only.
  // A port no hose reaches takes its valve from the set's pairing, if it has one (decision 525).
  const airTraced = pairTraces(mech.airTraces ?? [], pairings, parts).map((t: AirTrace) => `${name(t.cylinder)} ${t.port} port (${t.stroke}): ${t.valve !== undefined ? `${name(t.valve)} ${t.nozzle ?? 'outlet not read'}` : t.pump !== undefined ? `pump ${name(t.pump)}` : `not traced, ${t.why}`}${t.via.length ? ` via ${t.via.map(name).join(', ')}` : ''}${t.offBy ? ` (a hose end ${t.offBy} LDU outside its nozzle, joined within the reach)` : ''}${t.paired ? ` (paired in the set's data, no hose: ${t.paired})` : ''}`);
  return { checked, loose: mech.loose.map(name), airPast, airTraced, standing, errata: loaded.errata, readings: { model, inputs, log } };
}

// One control's share of a function's check (see checkModel's workWay), as data: what a process
// checking only that control (--way) writes, for the process that put it to work.
interface WayShare {
  works: boolean;
  movedParts: string[];
  pushed: boolean;
  judged: number;
  turned: [number, number];
  stepAsked?: [number, number]; // what a way asked where its pull ended on a stop that stepped a wheel, else 0 (see bothWays)
  still: string[];
  moved: string[];
  something: boolean;
  rates: Record<string, [number, number]>;
  hookUp?: Record<string, number>;
  goes?: (number | null)[]; // for each way the row states, by its place there; null for another control's
  expected: Record<string, number>;
  off: string[];
  back: [number, number][];
  ownBack?: ([number, number] | null)[]; // where a way back went through kept poses, how far out the solver's own way back ends
  springsHome?: ([number, number] | null)[]; // where the springs, let go, came home through kept poses: how far out they are left, and how far by the solver's own way
  homeOpen?: (number | null)[]; // where a spring was let go: how much further open the loops stood on its way home
  torn: [number, number][];
  free: boolean[];
  strayed: string[];
  lock: [number, number, Stop][] | null;
  stop: (Halt | null)[];
  explained: Explained | null;
}

// A function's result from its controls' shares, in order, with the notes (`why`) they left and
// the most friction pins any freed. `explainStill` says why parts no control moved are still,
// from the first control's working, for a function whose controls share out its parts; null
// where that working is gone (its share came from another process): then, if it's needed, this
// is null, and the function is checked again whole. With `prior` (--causes), only the cause is
// found afresh.
function combineWays(fn: Fn, ways: WayShare[], why: string[], freedPins: number, explainStill: ((still: string[]) => Explained | null) | null, prior?: Checked): Checked | null {
  const controls = [fn.control!].flat();
  const shared = controls.length > 1 && !fn.together;
  // Controls that share out the parts: the parts none of them moved are still.
  const movedByAny = new Set(ways.flatMap((w) => w.movedParts));
  const still = shared ? (fn.moves ?? []).filter((m) => !movedByAny.has(m)) : [...new Set(ways.flatMap((w) => w.still))];
  // The cause is that of the first control that doesn't work.
  const found = ways.find((w) => w.explained)?.explained;
  if (!found && shared && still.length && !explainStill) return null;
  const first = found ?? (shared && still.length ? explainStill!(still) : undefined);
  const explained = first ? { cause: heldCause(why, first), ...(first.detail ? { detail: first.detail } : {}) } : {};
  if (prior) {
    const kept: Checked = { ...prior };
    delete kept.cause;
    delete kept.detail;
    return { ...kept, ...explained };
  }
  // The ways the row states (see Fn.goes): one that goes the other way, or no way, and the function doesn't work.
  const goes = statedWays(fn).map((_, k) => ways.find((w) => (w.goes?.[k] ?? null) !== null)?.goes?.[k] ?? null);
  const wrongWay = statedWays(fn).find((_, k) => !((goes[k] ?? 0) >= NO_WAY));
  const moves = ways.every((w) => w.works) && !(shared && still.length);
  const result: Result = moves && !wrongWay ? 'works' : ways.some((w) => w.something) ? 'partly' : 'no';
  const wrong = [...new Set(ways.flatMap((w) => w.moved))];
  const off = [...new Set(ways.flatMap((w) => w.off))];
  const strayed = [...new Set(ways.flatMap((w) => w.strayed))];
  const expected = ways.some((w) => Object.keys(w.expected).length) ? { expected: ways.map((w) => w.expected) } : {};
  return {
    result,
    turned: ways.map((w) => w.turned),
    ...(still.length ? { still } : {}),
    ...(wrong.length ? { moved: wrong } : {}),
    rates: ways.map((w) => w.rates),
    ...(ways.some((w) => Object.keys(w.hookUp ?? {}).length) ? { hookUp: ways.map((w) => w.hookUp ?? {}) } : {}),
    ...(goes.length ? { goes } : {}),
    ...expected,
    ...(off.length ? { wrong: off } : {}),
    back: ways.map((w) => w.back),
    ...(ways.some((w) => w.ownBack?.some((x) => x)) ? { ownBack: ways.map((w) => w.ownBack ?? w.back.map(() => null)) } : {}),
    ...(ways.some((w) => w.springsHome?.some((x) => x)) ? { springsHome: ways.map((w) => w.springsHome ?? w.back.map(() => null)) } : {}),
    ...(ways.some((w) => w.homeOpen?.some((x) => x !== null)) ? { homeOpen: ways.map((w) => w.homeOpen ?? w.back.map(() => null)) } : {}),
    torn: ways.map((w) => w.torn),
    ...(ways.some((w) => w.torn.some(([ldu]) => ldu > BACK)) && ways.every((w) => w.torn.every(([ldu], k) => ldu <= BACK || w.free[k])) ? { freeTurned: true } : {}),
    ...(strayed.length ? { strayed } : {}),
    ...(ways.some((w) => w.lock) ? { lock: ways.map((w) => w.lock ?? []) } : {}),
    ...(why.length ? { why: [...new Set(why)] } : {}),
    ...(ways.some((w) => w.stop.some((h) => h)) ? { stop: ways.map((w) => w.stop) } : {}),
    ...(ways.some((w) => w.stepAsked?.some((x) => x > 0)) ? { stepAsked: ways.map((w) => w.stepAsked ?? [0, 0]) } : {}),
    ...(ways.some((w) => w.pushed) ? { pushed: ways.map((w) => w.pushed) } : {}),
    ...(freedPins ? { freed: freedPins } : {}),
    ...(shared ? { movedBy: ways.map((w) => w.movedParts) } : {}),
    ...(shared && wrong.length ? { wrongBy: ways.map((w) => w.moved) } : {}),
    ...(result === 'works' ? {} : { judged: ways.map((w) => w.judged) }),
    ...(result === 'works' ? {} : moves && wrongWay ? { cause: 'wrong-way' as Cause, detail: inWords(wrongWay) } : explained),
  };
}

// A function's cause where it names a part that friction pins seemed to hold (see heldWhy in
// checkFunction, decision 556): part-fixed where the part is fixed to its reference with every pin
// free, not-driven where pins free it and the control leaves it still. Only a cause found for that
// part (part-fixed or not-driven, its detail that part) is replaced; any other stands.
function heldCause(why: string[], found: Explained): Cause {
  if (!found.detail || !(found.cause === 'part-fixed' || found.cause === 'not-driven')) return found.cause;
  const line = why.find((w) => w.startsWith(`${found.detail} is `));
  if (line?.startsWith(`${found.detail} is fixed to `)) return 'part-fixed';
  if (line?.endsWith(' the control leaves it still')) return 'not-driven';
  return found.cause;
}

// How each result ranks, best first, for telling better from worse.
const RANK: Record<Result, number> = { works: 0, partly: 1, no: 2, error: 3, skipped: 4, 'not checked': 4 };

// What's better or worse in a set's functions than it was before (`was`, its generated
// functions then): a result, a part moving by the wrong amount, or not coming back.
function changes(functions: { does: string }[], was: Checked[], now: Checked[]): string[] {
  const lines: string[] = [];
  now.forEach((c, i) => {
    const before = was[i];
    const what = `function ${i + 1} (${functions[i].does.slice(0, 50)}…)`;
    if (!before) return;
    if (RANK[c.result] < RANK[before.result]) lines.push(`better: ${what} ${before.result} → ${c.result}`);
    if (RANK[c.result] > RANK[before.result]) lines.push(`worse: ${what} ${before.result} → ${c.result}`);
    // Only once both were measured for amounts, and neither is held (a held record keeps its
    // amounts in `found`; see holds.ts).
    if (before.rates && !('hold' in c) && !('hold' in before)) {
      const [wrongBefore, wrongNow] = [before.wrong?.length ?? 0, c.wrong?.length ?? 0];
      if (wrongNow !== wrongBefore) lines.push(`${wrongNow < wrongBefore ? 'better' : 'worse'}: ${what} ${wrongNow} parts by the wrong amount, had ${wrongBefore}`);
      // (By the ways worked that leave a part out of place, not the parts named: see ratchet.ts.)
      const notBack = (x: Checked) => (x.back ?? []).flat().filter(([ldu, degrees]) => ldu > BACK || degrees > BACK).length;
      const [backBefore, backNow] = [notBack(before), notBack(c)];
      if (backNow !== backBefore) lines.push(`${backNow < backBefore ? 'better' : 'worse'}: ${what} ${backNow} ways not back, had ${backBefore}`);
    }
  });
  return lines;
}

// ---------------------------------------------------------------------------

const args = process.argv.slice(2);
const one = args.indexOf('--one'); // (internal) check this one set's file and print what it found
const wayAt = args.indexOf('--way'); // (internal) with --only, only this control, by its place in the list
const onlyWay = wayAt >= 0 ? Number(args[wayAt + 1]) : null;
// A folder the run's processes share (KINEBRICK_SHAPES_SHOWN, made by the run), where each model's
// parts with no shape are marked once shown: the first process that reads a model says them, and
// the others, checking the same set's other functions, don't. A process run by hand says them.
const SHOWN = process.env.KINEBRICK_SHAPES_SHOWN;
function firstToShow(model: string): boolean {
  if (!SHOWN) return true;
  try {
    closeSync(openSync(join(SHOWN, encodeURIComponent(model)), 'wx'));
    return true;
  } catch {
    return false;
  }
}
// What a check keeps in a set's record so that a later check can skip the set if its check can't
// have changed (--skip; decision 380's step 6): the digest of the check's own code (see
// codeDigest), of its options and of the set's holds; how the set was shared out among processes
// (see planOf); and each process's readings. A later check skips the set only if all of these come
// out the same, the readings made again with that check's code and data (see replay).
// The readings themselves are many (a part's place for every part moved, for each reading: 17 MB
// for the 42078), so they are kept outside the records, in READINGS, a file named by the digest of
// what it holds; the record keeps that digest. A set whose file isn't there (checked on another
// machine) is checked.
interface Kept {
  code: string;
  options: string;
  holds: string;
  plan: Plan;
  readings: string;
}
type Plan = 'one' | 'functions' | 'ways';
type Processes = { only: number | null; way: number | null; readings: ModelReadings[] }[];
const READINGS = process.env.KINEBRICK_READINGS ?? join(homedir(), '.cache', 'kinebrick', 'readings');
function keepProcesses(processes: Processes): string {
  const text = JSON.stringify(processes);
  const digest = digestOf(text);
  mkdirSync(READINGS, { recursive: true });
  const file = join(READINGS, `${digest}.json.gz`);
  if (!existsSync(file)) {
    writeFileSync(`${file}.${process.pid}`, gzipSync(text));
    renameSync(`${file}.${process.pid}`, file);
  }
  return digest;
}
function keptProcesses(digest: string): Processes | null {
  const file = join(READINGS, `${digest}.json.gz`);
  if (!existsSync(file)) return null;
  const text = gunzipSync(readFileSync(file)).toString('utf-8');
  return digestOf(text) === digest ? JSON.parse(text) : null;
}

// Whether every reading a set's record keeps comes out the same today; if not, the first that doesn't, and why.
async function replay(set: { curated: { model: string; functions: Fn[]; airPairings?: AirPairing[]; obstacles?: Obstacle[] }; generated?: { functions?: Checked[]; replay?: Kept } }): Promise<{ same: true } | { same: false; why: string }> {
  const kept = set.generated?.replay;
  if (!kept) return { same: false, why: 'no readings kept' };
  const processes = keptProcesses(kept.readings);
  if (!processes) return { same: false, why: `its readings aren't in ${READINGS}` };
  const { model, functions } = set.curated;
  const modelOf = (fn: Fn) => fn.model ?? model;
  const priors = (set.generated?.functions ?? []).map(foundOf);
  // Each model is loaded once, and a reading that several processes asked for is made once: one reading of a
  // model changes nothing for the next.
  const loadedOnce = new Map<string, { loaded: Awaited<ReturnType<typeof loadModel>>; answers: Map<string, string> }>();
  for (const p of processes) {
    const wanted = (i: number) => p.only === null || i === p.only;
    let k = 0;
    for (const m of new Set(functions.map(modelOf))) {
      const mine = functions.flatMap((fn, i) => (modelOf(fn) === m && wanted(i) ? [i] : []));
      if (mine.length === 0) continue;
      const kept = p.readings[k++];
      if (!kept || kept.model !== m) return { same: false, why: 'its models are checked otherwise' };
      const { loaded, answers } = loadedOnce.get(m) ?? { loaded: await loadModel(m, m.startsWith('omr/') || process.env.KINEBRICK_AS_OMR === '1', undefined, shapesOf.get(m)), answers: new Map() };
      loadedOnce.set(m, { loaded, answers });
      if (inputsOf(m, loaded, mine.map((i) => functions[i]), mine.map((i) => priors[i]), m === model ? { airPairings: set.curated.airPairings, obstacles: set.curated.obstacles } : { airPairings: [], obstacles: [] }) !== kept.inputs) return { same: false, why: `${m}: its text, settings, functions or part data changed` };
      const same = sameReadings(loaded, kept.log, answers);
      if (!same.same) return { same: false, why: `${m}: ${same.why}` };
    }
    if (k !== p.readings.length) return { same: false, why: 'its models are checked otherwise' };
  }
  return { same: true };
}

// Whether a function (by its place in the list) that shares a process is checked in one of its own too: a
// value at a module's top or on a class outlives the model read for one function, and one added that changes
// what a later function finds would show nowhere else. Chosen by the set's name and the function's number, so
// the same ones are chosen on every machine.
const alsoAlone = (set: string, i: number) => parseInt(digestOf(`${set} function ${i + 1}`).slice(0, 8), 16) % ALSO_ALONE === 0;

// What a function's process found, to compare with another's: all but its seconds and its memory.
const asFound = (found: object) => JSON.stringify(found, (key, value) => (key === 'seconds' || key === 'peak' ? undefined : value));

// Where two texts first differ: the end of what they share, and what follows in each.
const difference = (a: string, b: string) => {
  let k = 0;
  while (k < a.length && a[k] === b[k]) k++;
  return `${a.slice(Math.max(0, k - 40), k)}", then "${a.slice(k, k + 30)}" and "${b.slice(k, k + 30)}`;
};

// The digest of the check's own code: this script and everything it runs, bundled as esbuild
// bundles it, but for the reading (inferMechanism and what only it uses), whose answers are
// compared one by one instead (see readings.ts). Bundling keeps only the code the check can
// reach, without comments: a change to the reading's rules, or to a comment, leaves it the same; a
// change to the solver, the collision test, the shifts, the pin search's own logic or a library
// the check uses (three.js) changes it. Node's version goes with it (its arithmetic). The machine's
// pool (check-pool.ts) is left out too: it says when a process starts, and nothing of what it finds.
async function codeDigest(): Promise<string> {
  const { build } = await import('esbuild');
  const withoutReading = {
    name: 'without-reading',
    setup(b: { onLoad: (o: { filter: RegExp }, f: (a: { path: string }) => { contents: string; loader: 'ts' }) => void; onResolve: (o: { filter: RegExp }, f: (a: { path: string }) => { path: string; external: true }) => void }) {
      b.onResolve({ filter: /check-pool\.ts$/ }, (a) => ({ path: a.path, external: true }));
      b.onLoad({ filter: /scripts[\\/]load-model\.ts$/ }, (a) => {
        const text = readFileSync(a.path, 'utf-8');
        const without = text.replace("import { inferMechanism } from '../src/mechanism.ts';", 'declare const inferMechanism: never;');
        if (without === text) throw new Error('load-model.ts no longer imports inferMechanism as the skip expects');
        return { contents: without, loader: 'ts' };
      });
    },
  };
  const out = await build({ entryPoints: [process.argv[1]], bundle: true, platform: 'node', format: 'esm', write: false, treeShaking: true, plugins: [withoutReading], logLevel: 'silent' });
  // The bundle names each library file by its path from where the check runs, and a checkout
  // reaches node_modules by another path than the next (a worktree, a checkout with it linked):
  // the path up to node_modules is left out, so the same code has the same digest in every
  // checkout. With the path in, a record made in one checkout was never skipped in another.
  const text = out.outputFiles.map((f) => f.text.replace(/(?:\.\.\/)+(?:[^\s"'/]+\/)*?node_modules\//g, 'node_modules/'));
  return digestOf([process.version, text]);
}

// Reads a set's models' shapes and kept collision pairs, as a process checking the set needs them.
async function prepare(set: { curated: { model: string; functions: Fn[] } }) {
  // Read as the viewer reads the model: a set's file with its signed errata, which may add parts.
  if (locks || stopsReport || collide) for (const m of new Set<string>([set.curated.model, ...set.curated.functions.flatMap((fn: Fn) => (fn.model ? [fn.model] : []))])) {
    const read = readParts(m, m.startsWith('omr/'));
    const shapes = await partShapes(m, read.text, read.parts);
    shapesOf.set(m, shapes);
    // The parts with no shape, each with its reason, so none goes without its collision test unseen;
    // once a model in a run, not once for each process a set is checked in (see SHOWN).
    const empty = read.parts.flatMap((p, i) => (shapes[i]?.empty ? [`${i} ${p.name} (${shapes[i].empty})`] : []));
    if (empty.length && firstToShow(m)) console.error(`${m}: ${empty.length} parts with no shape: ${empty.join(', ')}`);
    if (stopsReport || collide) {
      const file = `data/collisions/${keptFileName(m)}.json`;
      const kept = existsSync(file) ? JSON.parse(readFileSync(file, 'utf-8')) : null;
      const release = JSON.parse(readFileSync('data/collisions/library.json', 'utf-8')).release;
      keptNearOf.set(m, kept && kept.key === (await collisionKey(read.parts, release)) ? kept.near : null);
    }
  }
}
const replayAt = args.indexOf('--replay'); // (internal) say whether this set's kept readings all come out the same
if (replayAt >= 0) {
  const set = JSON.parse(readFileSync(args[replayAt + 1], 'utf-8'));
  await prepare(set);
  process.stdout.write(JSON.stringify(await replay(set)), () => process.exit(0));
} else if (one >= 0) {
  const set = JSON.parse(readFileSync(args[one + 1], 'utf-8'));
  // (internal) Only this function, by its place in the list; or these, one after the other ("0,2,5").
  const onlyAt = args.indexOf('--only');
  const asked = onlyAt >= 0 ? args[onlyAt + 1].split(',').map(Number) : [null];
  const found = [];
  for (const only of asked) {
    // Every function from the files: no object an earlier one worked is used again, as in a process of its
    // own. What stays is the solver's compiled code, which a new process makes again each time: over half of
    // what a process to each function added to the whole check.
    shapesOf.clear();
    keptNearOf.clear();
    await prepare(set);
    // (internal) with --only: that function as it is run on the floor (see on-floor.ts)
    if (only !== null && args.includes('--floor')) set.curated.functions[only] = floorRow(set.curated.functions[only]);
    found.push(await check(set, only));
  }
  // With the most memory it took (see check-pool.ts), for the next run to expect. Let the output
  // drain before the process ends: a pipe takes it in pieces.
  const peak = peakMb();
  const said = found.map((f) => ({ ...f, peak }));
  process.stdout.write(JSON.stringify(asked.length > 1 ? said : said[0]), () => process.exit(0));
} else {
  await main();
}

async function main() {
  const jobsAt = args.indexOf('--jobs');
  const jobs = jobsAt >= 0 ? Number(args[jobsAt + 1]) : Math.max(1, Math.floor(availableParallelism() / 2));
  const limitAt = args.indexOf('--limit');
  const slowOnly = args.includes('--slow');
  const limit = limitAt >= 0 ? Number(args[limitAt + 1]) : slowOnly ? SLOW_LIMIT_MINUTES : LIMIT_MINUTES;
  const named = args.filter((a, i) => !a.startsWith('--') && !['--jobs', '--limit'].includes(args[i - 1]));
  const filters = args.includes('--quick') ? QUICK : named;
  // Whether a set's file is one of those named: by its whole name if the name has a "-" (855-1,
  // not 8855-1), else by its number in full (855: 855-1 and 855-2, not 8855-1).
  const isNamed = (f: string) => filters.some((x) => (x.includes('-') ? f === `${x}.json` : f.split('-')[0] === x));
  if (args.includes('--lock')) process.env.KINEBRICK_CHECK_LOCK = '1';
  if (args.includes('--stops')) process.env.KINEBRICK_CHECK_STOPS = '1';
  const causes = args.includes('--causes');
  if (causes) process.env.KINEBRICK_CAUSES = '1';
  // With the errata not yet signed off applied too (see src/errata.ts), to show a set before and
  // after: what each function now does against its stored result is printed, and nothing is
  // written, since a result checked so is never the set's own.
  const proposed = args.includes('--proposed');
  if (proposed) process.env.KINEBRICK_PROPOSED = '1';
  const commit = execSync('git rev-parse --short HEAD').toString().trim();
  // No shell, so the pathspec isn't left quoted by Windows' cmd.
  const uncommitted = execFileSync('git', ['status', '--porcelain', '--', 'src', 'data', ':!data/sets']).toString().trim() !== '';
  const date = new Date().toISOString().slice(0, 10);
  // Checked with holds rather than least motion (KINEBRICK_LEAST=0; see docs/least-motion.md).
  const holds = !experiments.leastMotion;
  // The results held by hand (see holds.ts).
  const heldResults = readHolds();
  // With --skip, a set whose check can't have changed since its record was made is left as it is
  // (see Kept). What it's compared on: the check's code, its options, the set's holds.
  const skipping = args.includes('--skip');
  const code = await codeDigest();
  const options = digestOf(Object.entries(process.env).filter(([k]) => k.startsWith('KINEBRICK_') && k !== 'KINEBRICK_SHAPES_SHOWN' && k !== 'KINEBRICK_TIMES' && k !== 'KINEBRICK_ALONE' && k !== 'KINEBRICK_READINGS').sort(([a], [b]) => (a < b ? -1 : 1)));
  const holdsOf = (set: string) => digestOf(heldResults.filter((h) => h.set === set));

  // The sets with functions, slowest first, by how long each took the last time (a set that timed
  // out before any), so that the longest set starts at once rather than last, on its own: then
  // the whole check takes about as long as its slowest set. A set not timed yet goes by its
  // model's size, biggest first.
  const took = (s: { data: { generated?: { seconds?: number; timedOut?: number } } }) => (s.data.generated?.timedOut ? Infinity : (s.data.generated?.seconds ?? -1));
  const withFunctions = readdirSync(SETS_DIR)
    .filter((f) => f.endsWith('.json') && (filters.length === 0 || isNamed(f)))
    .map((f) => ({ file: join(SETS_DIR, f), data: JSON.parse(readFileSync(join(SETS_DIR, f), 'utf-8')) }))
    .filter((s) => s.data.curated.functions?.length);
  // The slowest sets are for the slow check (see SLOW_OVER), unless named. Finding the causes
  // afresh works no control, and leaves none out.
  const slow = (s: { data: { generated?: { seconds?: number } } }) => (s.data.generated?.seconds ?? 0) > SLOW_OVER;
  const leftOut = filters.length === 0 && !slowOnly && !causes ? withFunctions.filter(slow) : [];
  const files = withFunctions
    .filter((s) => (slowOnly ? slow(s) : !leftOut.includes(s)))
    .sort((a, b) => took(b) - took(a) || statSync(b.data.curated.model).size - statSync(a.data.curated.model).size);

  // The sets being checked, and when each was started; how many are done, and their functions'
  // results so far.
  const checking = new Map<string, number>();
  let done = 0;
  const results: Partial<Record<Result, number>> = {};
  // How many functions have each cause, of the sets checked.
  const caused: Partial<Record<Cause, number>> = {};
  const notBack = { torn: 0, 'free-turned': 0, 'moved whole': 0 };
  type Found = Omit<Awaited<ReturnType<typeof check>>, 'readings'> & { readings?: ModelReadings[] } | { timedOut: number } | { failed: string };
  type Process = Processes[number];
  // The sets whose process failed: their files are left as they were.
  const failedSets: string[] = [];
  // Each process may take as much memory as the pool's whole budget (see check-pool.ts), half the
  // machine's, so that one that runs away fails alone. V8's own limit is about 4 GB on a 32 GB
  // machine, less than the 42082's function 9 takes with the collision stop on (7.6 GB at its
  // peak; 0.5 GB with it off): run with no limit of its own, it died 11 seconds in. Given here,
  // every run has the same limit, by name or whole, whatever NODE_OPTIONS says.
  const heap = `--max-old-space-size=${BUDGET_MB}`;
  // Every child of every check on the machine is entered in the pool with the memory it is
  // expected to take, and starts only when it fits (decision 229 of 2026-11-19): the most it took
  // the last time (its functions' `peak`), else an estimate from the set's part count.
  const pool = new Pool(poolDir());
  // Where the processes mark the models whose parts with no shape they have said (see firstToShow).
  process.env.KINEBRICK_SHAPES_SHOWN = mkdtempSync(join(tmpdir(), 'kinebrick-shapes-shown-'));
  process.on('exit', () => rmSync(process.env.KINEBRICK_SHAPES_SHOWN!, { recursive: true, force: true }));
  const parts = partCounts();
  const expectedMb = (s: (typeof files)[number], only: number[] | null) => {
    const g = s.data.generated;
    const fns: Checked[] = (g?.functions ?? []).map(foundOf);
    const peaks = fns.flatMap((c, i) => (c?.peak && (!only || only.includes(i)) ? [c.peak] : []));
    return peaks.length ? Math.max(...peaks) : (g?.peak ?? estimateMb(parts.get(s.data.set) ?? 0));
  };
  // Checks a set in a process of its own, or with `only`, these of its functions, each on a model read anew:
  // what it found (for each of them, in turn; or what went wrong, once), and how long it took (not counting
  // the wait for room in the pool).
  const inProcess = async (s: (typeof files)[number], only: number[] | null, way: number | null = null, onFloor = false) => {
    const entry = await pool.reserve(expectedMb(s, only), `${s.data.set}${only === null ? '' : ` function ${only.map((i) => i + 1).join(', ')}`}${way === null ? '' : ` control ${way + 1}`}${onFloor ? ' on the floor' : ''}`);
    return new Promise<{ found: Found[]; seconds: number }>((resolve) => {
      const started = Date.now();
      const child = spawn(process.execPath, [...process.execArgv, heap, process.argv[1], '--one', s.file, ...(only === null ? [] : ['--only', only.join(',')]), ...(way === null ? [] : ['--way', String(way)]), ...(onFloor ? ['--floor'] : [])], { stdio: ['ignore', 'pipe', 'inherit'] });
      if (child.pid) pool.started(entry, child.pid);
      else pool.release(entry);
      let out = '';
      let timedOut = false;
      const timer = setTimeout(() => {
        timedOut = true;
        child.kill();
      }, limit * 60_000);
      child.stdout.on('data', (d) => (out += d));
      child.on('close', (code) => {
        clearTimeout(timer);
        pool.release(entry);
        const seconds = Math.round((Date.now() - started) / 1000);
        let found: Found[];
        if (timedOut) found = [{ timedOut: limit }];
        else {
          try {
            if (code !== 0) throw new Error(`exit ${code}`);
            found = [JSON.parse(out)].flat();
          } catch (err) {
            found = [{ failed: (err as Error).message }];
          }
        }
        resolve({ found, seconds });
      });
    });
  };
  // Runs a set's lifted steering rows on the floor too, each in a process of its own so that the lifted
  // check stays as it is, and keeps what came out in their `floor` (see on-floor.ts). A run that fails
  // is kept as an error, and fails nothing else.
  const alsoFloor = async (s: (typeof files)[number], found: Found) => {
    if (causes || !('functions' in found)) return;
    const functions: Fn[] = s.data.curated.functions;
    for (let i = 0; i < functions.length; i++) {
      if (!alsoOnFloor(functions[i]) || !found.functions[i]) continue;
      const [there] = (await inProcess(s, [i], null, true)).found;
      found.functions[i].floor = 'functions' in there ? keepOnFloor(there.functions[i]) : { result: 'error' };
      console.log(`${s.data.set}: on the floor: function ${i + 1} ${floorLine(found.functions[i], found.functions[i].floor!)}`);
    }
  };
  // Writes what a set's check found into its file, and says it.
  const finish = (s: (typeof files)[number], found: Found, seconds: number, processes: (Process | null)[]) => {
    if ('failed' in found) {
      console.log(`${s.data.set}: failed: ${found.failed}; its file is left as it was (${seconds} s)`);
      failedSets.push(s.data.set);
      checking.delete(s.data.set);
      done++;
      return;
    }
    // Read afresh, so only generated changes, whatever else changed meanwhile.
    const data = JSON.parse(readFileSync(s.file, 'utf-8'));
    // The functions data/holds.json holds that came out better are stored at their held result,
    // with what was found beside it, and counted so; for the other holds, the run says that they
    // are no longer needed (see holds.ts).
    if ('functions' in found) {
      const held = applyHolds(data.set, found.functions, heldResults);
      found = { ...found, functions: held.functions as Checked[], ...('counts' in found ? { counts: countsOf(held.functions as Checked[]) } : {}) };
      for (const note of held.notes) console.log(`${data.set}: ${note}`);
    }
    if (causes) {
      // Only the causes change: the results stay those of the commit they were checked at.
      if ('functions' in found && data.generated) data.generated = { ...data.generated, causes: commit, functions: found.functions };
    } else {
      if ('functions' in found) for (const line of changes(data.curated.functions, data.generated?.functions ?? [], found.functions)) console.log(`${data.set}: ${proposed ? 'with proposed errata: ' : ''}${line}`);
      if ('standing' in found) for (const line of standsWorse(data.generated?.standing, found.standing)) console.log(`${data.set}: worse: ${line}`);
      if ('airPast' in found && found.airPast?.length) console.log(`${data.set}: pneumatic pistons built past their stroke (erratum candidates): ${found.airPast.join('; ')}`);
      if ('errata' in found && found.errata) console.log(`${data.set}: errata applied: ${found.errata.applied.join(', ') || 'none'}${found.errata.refused.length ? `; refused: ${found.errata.refused.join('; ')}` : ''}`);
      // A track drawn link by link isn't read as a track: the set's results say so (see unread-tracks.ts).
      const unread = unreadTracks(modelsOf(data.curated));
      // Its readings, for a later check's --skip: only if every process finished with them.
      const { readings: _, ...result } = found as Found & { readings?: unknown };
      const kept: Kept | null = 'functions' in found && processes.length && processes.every((p) => p !== null) ? { code, options, holds: holdsOf(data.set), plan: planOf(s), readings: keepProcesses((processes as Process[]).sort((a, b) => (a.only ?? -1) - (b.only ?? -1) || (a.way ?? -1) - (b.way ?? -1))) } : null;
      data.generated = { commit, ...(uncommitted ? { uncommitted } : {}), ...(holds ? { holds } : {}), freeParts: experiments.freeParts, date, seconds, ...result, ...(unread ? { unreadTracks: unread } : {}), ...(kept ? { replay: kept } : {}) };
    }
    if (!proposed) writeFileSync(s.file, JSON.stringify(data, null, 2) + '\n');
    if ('functions' in found) for (const c of found.functions) if (c.cause) caused[c.cause] = (caused[c.cause] ?? 0) + 1;
    if ('functions' in found) for (const c of found.functions) if (c && notBackAs(c)) notBack[notBackAs(c)!]++;
    const summary = causes && 'functions' in found ? found.functions.flatMap((c) => (c.cause ? [c.cause] : [])).join(', ') || 'nothing to explain' : 'counts' in found ? Object.entries(found.counts).map(([k, n]) => `${n} ${k}`).join(', ') : `timed out after ${limit} minutes`;
    console.log(`${data.set}: ${summary} (${seconds} s)`);
    checking.delete(s.data.set);
    done++;
    if ('counts' in found) for (const [k, n] of Object.entries(found.counts)) if (k in RANK) results[k as Result] = (results[k as Result] ?? 0) + n;
  };
  // The functions that share a process and are checked alone too (see alsoAlone): what the first of the two to
  // end found, how many came out the same, and those that did not.
  const firstOf = new Map<string, string>();
  let alike = 0;
  const unlike: string[] = [];
  const compare = (name: string, found: Found) => {
    const now = asFound(found);
    const before = firstOf.get(name);
    if (before === undefined) firstOf.set(name, now);
    else if (before === now) alike++;
    else unlike.push(name);
    if (before !== undefined && before !== now) console.log(`${name}: NOT THE SAME in a process of its own as after its set's other functions, first at "${difference(before, now)}"`);
  };
  // The work to do, each piece a process: the functions of a set, one after the other, or of a set that took
  // long the last time (or timed out), or much memory (see SPLIT_OVER), one function, the slowest first, side by side
  // with everything else, and put together when the set's last is done: such a set takes as long as its slowest
  // function, not as all of them (the 8110 Unimog, 5 hours in one process). In one process too, each function
  // is checked on a model read anew for it, so the results are the same either way. Until 28 December 2026 the
  // functions of one process shared a solver: the 8859's function 4 went to -0.73 radians after function 1,
  // and to -0.60 alone. A set's `seconds` are its processes' added up.
  // In the slow check, or anywhere with KINEBRICK_SPLIT_WAYS=1 (to try it on a quick set), a split
  // set's function with several controls not worked together goes a control to a process (see
  // combineWays): each control starts from the model as loaded too, so the results are the same,
  // and the function takes as long as its slowest control (the 8110 Unimog's rolling, four
  // wheels, 2 hours in one process). KINEBRICK_SPLIT_WAYS=1 splits every set so.
  const forceWays = process.env.KINEBRICK_SPLIT_WAYS === '1';
  const waysOf = (fn: Fn) => (slowOnly || forceWays) && !withoutChecking(fn) && !fn.together && Array.isArray(fn.control) && fn.control.length > 1 ? fn.control.length : 0;
  // The functions of a set to check, by their places in its list: those that are checked, and of a model
  // with none, its first, so that a process loads that model and lists its loose parts.
  const toCheck = (s: (typeof files)[number]): number[] => {
    const functions: Fn[] = s.data.curated.functions;
    const modelOf = (fn: Fn): string => fn.model ?? s.data.curated.model;
    return functions.flatMap((fn, i) => {
      const alike = functions.filter((other) => modelOf(other) === modelOf(fn));
      return !withoutChecking(fn) || (alike[0] === fn && alike.every((other) => withoutChecking(other))) ? [i] : [];
    });
  };
  // How a set's record says its check was shared out: each function on its own reading of the model (in a
  // process of its own or not, which changes nothing), or also a control to a process (see waysOf); all on
  // one reading only where it has one function, or for --causes, which works none.
  const planOf = (s: (typeof files)[number]): Plan => {
    const functions: Fn[] = s.data.curated.functions;
    if (causes || (functions.length < 2 && !waysOf(functions[0]))) return 'one';
    return functions.some((fn) => waysOf(fn)) ? 'ways' : 'functions';
  };
  // With --skip, the sets whose check can't have changed, decided first (see Kept): a set's file is
  // then left as it is, with the commit and date of the check that made it.
  const skipped = new Set<string>();
  if (skipping) {
    const replayIn = async (s: (typeof files)[number]): Promise<{ same: boolean; why?: string }> => {
      const entry = await pool.reserve(expectedMb(s, null), `${s.data.set} readings`);
      return new Promise((resolve) => {
        const child = spawn(process.execPath, [...process.execArgv, heap, process.argv[1], '--replay', s.file], { stdio: ['ignore', 'pipe', 'inherit'] });
        if (child.pid) pool.started(entry, child.pid);
        else pool.release(entry);
        let out = '';
        child.stdout.on('data', (d) => (out += d));
        child.on('close', (exit) => {
          pool.release(entry);
          try {
            if (exit !== 0) throw new Error(`exit ${exit}`);
            resolve(JSON.parse(out));
          } catch (err) {
            resolve({ same: false, why: `its readings couldn't be made again (${(err as Error).message})` });
          }
        });
      });
    };
    const whyNot = async (s: (typeof files)[number]): Promise<string | null> => {
      const kept: Kept | undefined = s.data.generated?.replay;
      if (!kept) return 'no readings kept (its record was made before them, or its check did not finish)';
      if (kept.code !== code) return "the check's code changed";
      if (kept.options !== options) return "the check's options differ";
      if (kept.holds !== holdsOf(s.data.set)) return 'its holds changed';
      if (kept.plan !== planOf(s)) return 'it would be shared out among processes otherwise';
      const r = await replayIn(s);
      return r.same ? null : (r.why ?? 'a reading differs');
    };
    const started = Date.now();
    let next = 0;
    await Promise.all(
      Array.from({ length: jobs }, async () => {
        while (next < files.length) {
          const s = files[next++];
          const why = await whyNot(s);
          if (why === null) skipped.add(s.data.set);
          console.log(`${s.data.set}: ${why === null ? "skipped, its check can't have changed" : `checked: ${why}`}`);
        }
      }),
    );
    console.log(`Skipped ${skipped.size} of ${files.length} sets, ${files.length - skipped.size} to check; deciding took ${Math.round((Date.now() - started) / 1000)} s`);
    done += skipped.size;
  }
  const queue: (() => Promise<void>)[] = [];
  for (const s of files) {
    if (skipped.has(s.data.set)) continue;
    const functions: Fn[] = s.data.curated.functions;
    const modelOf = (fn: Fn): string => fn.model ?? s.data.curated.model;
    const models = [...new Set(functions.map(modelOf))];
    if (planOf(s) === 'one') {
      queue.push(async () => {
        checking.set(s.data.set, Date.now());
        const { found: [found], seconds } = await inProcess(s, null);
        await alsoFloor(s, found);
        finish(s, found, seconds, ['functions' in found && found.readings ? { only: null, way: null, readings: found.readings } : null]);
      });
      continue;
    }
    const last: Checked[] = (s.data.generated?.functions ?? []).map(foundOf);
    const checked: Checked[] = functions.map((fn) => withoutChecking(fn) ?? { result: 'error' });
    const todo = toCheck(s).sort((i, j) => (last[j]?.seconds ?? Infinity) - (last[i]?.seconds ?? Infinity));
    let left = todo.length;
    let total = 0;
    let failed: Found | null = null;
    const processes: (Process | null)[] = [];
    const loose = new Map<string, string[]>(); // each model's loose parts
    const airPast = new Map<string, string[]>(); // each model's pneumatic pistons built past their stroke
    const stands = new Map<string, Standing[]>(); // how each model stands
    const airTraced = new Map<string, string[]>(); // each model's cylinder ports followed back to their valves
    const errata = new Map<string, { applied: string[]; refused: string[] }>(); // each model's errata
    const functionDone = async () => {
      const applied = [...errata.values()].flatMap((e) => e.applied);
      const refused = [...errata.values()].flatMap((e) => e.refused);
      const ofErrata = applied.length || refused.length ? { errata: { applied: [...new Set(applied)], refused: [...new Set(refused)] } } : {};
      const past = models.flatMap((m) => airPast.get(m) ?? []);
      const traced = models.flatMap((m) => airTraced.get(m) ?? []);
      if (--left > 0) return;
      const whole: Found = failed ?? { counts: countsOf(checked), loose: models.flatMap((m) => loose.get(m) ?? []), standing: models.flatMap((m) => stands.get(m) ?? []), ...(past.length ? { airPast: past } : {}), ...(traced.length ? { airTraced: traced } : {}), ...ofErrata, functions: checked };
      await alsoFloor(s, whole);
      finish(s, whole, total, processes);
    };
    // Checks these functions in a process, one after the other: each one's entry, or null if the process failed.
    const runAll = async (these: number[], way: number | null = null, see: (i: number, found: Found) => void = () => {}): Promise<(Checked | null)[]> => {
      if (!checking.has(s.data.set)) checking.set(s.data.set, Date.now());
      const { found, seconds } = await inProcess(s, these, way);
      total += seconds;
      return these.map((i, k) => {
        see(i, found[k] ?? found[0]);
        return take(i, way, found[k] ?? found[0]);
      });
    };
    // Checks function i in a process of its own (its control `way` only, if given).
    const run = async (i: number, way: number | null = null) => (await runAll([i], way))[0];
    // Function i's entry from what its process found, which goes into the set's record.
    const take = (i: number, way: number | null, found: Found): Checked | null => {
      if (!('functions' in found)) {
        failed ??= found;
        processes.push(null);
        return null;
      }
      processes.push(found.readings ? { only: i, way, readings: found.readings } : null);
      loose.set(modelOf(functions[i]), found.loose);
      if (found.airPast?.length) airPast.set(modelOf(functions[i]), found.airPast);
      if (found.standing) stands.set(modelOf(functions[i]), found.standing);
      if (found.airTraced?.length) airTraced.set(modelOf(functions[i]), found.airTraced);
      if (found.errata) errata.set(modelOf(functions[i]), found.errata);
      const peak = (found as { peak?: number }).peak;
      return { ...found.functions[i], ...(peak ? { peak } : {}) };
    };
    // A set that took little the last time: one process, in the list's order (see SPLIT_OVER).
    if (took(s) <= SPLIT_OVER && took(s) >= 0 && expectedMb(s, todo) <= SPLIT_OVER_MB && !todo.some((i) => waysOf(functions[i]))) {
      const these = [...todo].sort((i, j) => i - j);
      const nameOf = (i: number) => `${s.data.set} function ${i + 1}`;
      // The first of them has none before it: nothing to compare.
      const alone = these.slice(1).filter((i) => args.includes('--alone') || process.env.KINEBRICK_ALONE === '1' || alsoAlone(s.data.set, i));
      queue.push(async () => {
        for (const [k, entry] of (await runAll(these, null, (i, found) => alone.includes(i) && compare(nameOf(i), found))).entries()) {
          checked[these[k]] = entry ?? checked[these[k]];
          await functionDone();
        }
      });
      for (const i of alone) queue.push(async () => compare(nameOf(i), (await inProcess(s, [i])).found[0]));
      continue;
    }
    for (const i of todo) {
      const fn = functions[i];
      const n = waysOf(fn);
      if (!n) {
        queue.push(async () => {
          checked[i] = (await run(i)) ?? checked[i];
          await functionDone();
        });
        continue;
      }
      // A control to a process, put together when the last is done; checked again whole if
      // putting them together needs the first control's working (see combineWays).
      const shares: (Checked | null)[] = new Array(n).fill(null);
      let waysLeft = n;
      for (let w = 0; w < n; w++) {
        queue.push(async () => {
          shares[w] = await run(i, w);
          if (--waysLeft > 0) return;
          if (shares.every((c) => c?.way)) {
            const ways = shares.map((c) => c!.way!);
            const combined = combineWays(fn, ways, ways.flatMap((w) => w.why), Math.max(0, ...ways.map((w) => w.freed)), null);
            // The pivot that slid or rose most, the first of equals, as one process keeps it.
            const past = shares.reduce<Record<string, number>>((most, c) => (Object.entries(c!.plungedPast ?? {}).forEach(([end, ldu]) => (most[end] = Math.max(most[end] ?? 0, ldu))), most), {});
            const pivoted = shares.reduce<Checked['pivoted']>((most, c) => (c!.pivoted && (!most || Math.max(c!.pivoted.slide, c!.pivoted.rise) > Math.max(most.slide, most.rise)) ? c!.pivoted : most), undefined);
            const seconds = Math.round(shares.reduce((sum, c) => sum + (c!.seconds ?? 0), 0) * 10) / 10;
            const collisionStops = shares.flatMap((c) => c!.collisionStops ?? []);
            const peak = Math.max(0, ...shares.map((c) => c!.peak ?? 0));
            checked[i] = combined ? { ...combined, ...(pivoted ? { pivoted } : {}), ...(Object.keys(past).length ? { plungedPast: past } : {}), ...(collisionStops.length ? { collisionStops } : {}), seconds, ...(peak ? { peak } : {}) } : ((await run(i)) ?? checked[i]);
          } else {
            // A control that failed as one process would have failed the function there too.
            const error = shares.find((c) => c && !c.way);
            if (error) checked[i] = error;
          }
          await functionDone();
        });
      }
    }
  }

  console.log(`Checking ${files.length - skipped.size} sets, ${jobs} at a time`);
  if (leftOut.length) console.log(`Left for the slow check, before a merge to main (npm run functions -- --slow): ${leftOut.map((s) => s.data.set).join(', ')}`);
  // Once a minute, how far it's got, with its functions' results so far as shares of all their
  // functions, as the Status in DEVELOPER.md has them: "12 done, 173 left; 30 works (37%), 21 partly (26%), 9 no
  // (11%), 21 skipped or not checked (26%); checking 42082-1 (14 min), 9397-1 (3 min)".
  const progress = setInterval(() => {
    const now = Date.now();
    const sets = [...checking].map(([set, started]) => `${set} (${Math.floor((now - started) / 60_000)} min)`);
    const all = Object.values(results).reduce((sum, n) => sum + n, 0);
    const share = (n: number, what: string) => `${n} ${what} (${all ? Math.round((100 * n) / all) : 0}%)`;
    const shares = [share(results.works ?? 0, 'works'), share(results.partly ?? 0, 'partly'), share(results.no ?? 0, 'no'), share((results.skipped ?? 0) + (results['not checked'] ?? 0), 'skipped or not checked')];
    console.log(`${done} done, ${files.length - done} left; ${shares.join(', ')}; checking ${sets.join(', ')}`);
  }, 60_000);
  await Promise.all(
    Array.from({ length: jobs }, async () => {
      for (let work = queue.shift(); work; work = queue.shift()) await work();
    }),
  );
  clearInterval(progress);
  // Why the functions that don't work don't, most common first, with who looks into each.
  const byCount = (Object.entries(caused) as [Cause, number][]).sort((a, b) => b[1] - a[1]);
  // Of the functions that left a part not back, those that came back torn, and those that came
  // back whole but somewhere else (see notBackAs).
  if (notBack.torn + notBack['free-turned'] + notBack['moved whole']) console.log(`Not back: ${notBack.torn} came back torn, ${notBack['free-turned']} torn only where they move freely with the control held, ${notBack['moved whole']} came back whole but somewhere else`);
  if (byCount.length) console.log('Causes:\n' + byCount.map(([c, n]) => `  ${String(n).padStart(4)}  ${c} (${CAUSES[c].owner}): ${CAUSES[c].says}`).join('\n'));
  if (alike + unlike.length) console.log(`${alike + unlike.length} functions that shared a process checked in one of their own too: ${unlike.length ? `${unlike.length} NOT THE SAME, so something outlives a function (see alsoAlone): ${unlike.join(', ')}` : 'all the same'}`);
  if (unlike.length) process.exitCode = 1;
  // The mechanism catalog quotes each function's result: written afresh with them.
  if (!causes && !proposed) execFileSync('npx', ['tsx', 'scripts/mechanisms.ts'], { stdio: 'inherit' });
  if (failedSets.length) {
    console.log(`Failed, their files left as they were: ${failedSets.join(', ')}`);
    process.exitCode = 1;
  }
}
