// Works out a model's mechanism: which parts move together (bodies) and how bodies can
// move relative to each other (joints). See "How it works" in ARCHITECTURE.md, steps 2 to 6.
// Here are the types the rest of the code reads, and the order the rules run in (see
// buildMechanism). Each rule is a file in src/inference/.

import { type AirGate, type AirLine, type AirSource, type AirMiss, type AirTrace, findAirLines } from './inference/air.ts';
import { findKickers, findPinWheels, findSteppers, type Kicker, type PinWheel, type Stepper } from './inference/steppers.ts';
import { Vector3, type Matrix4 } from 'three';
import { ConnectionTable, currentName } from './connections.ts';
import type { Spring, SpringClass } from './springs.ts';
import { Kinematics } from './kinematics.ts';
import { PlacedPart, PlacedPath } from './ldr.ts';
import { buildTrack, outermostRiders, Track, wheelPairs } from './track.ts';
import { actuatorScrews, linearActuators } from './inference/actuators.ts';
import { type AirCylinder, airCylinders, springPumps } from './inference/airCylinders.ts';
import { holdLevers, leverStops } from './valves.ts';
import { slidersOnRods, slidingOnAxles, slidingOnParallelAxles } from './inference/axleSlides.ts';
import { type BeforeGuides, copyOf, guidesNow } from './inference/attached.ts';
import { bodyCenters, coaxial, groupIntoBodies, nameBodies } from './inference/bodies.ts';
import { bushGrips, toothedBushes } from './inference/bushes.ts';
import { crankWebs, lockedJoints, dropBallsInBearings, findCouplings, flexCables, groovedBalls, reductions, universalJoints, bentCables } from './inference/couplings.ts';
import { heldOnShafts, stiffBearings } from './inference/drivenPins.ts';
import { findConnections } from './inference/fits.ts';
import { type Differential, findDifferentials, findGears, findMeshes, MESH_TOLERANCE, satelliteMeshesKept, wormRacks } from './inference/gears.ts';
import { inGrooves } from './inference/grooves.ts';
import { chainHooks, hookedParts } from './inference/hooks.ts';
import { measureExactly, moveExactly } from './inference/exactPoints.ts';
import { dropTileSlidesBesideHinges, findJoints, withoutSlidesOnCouplers } from './inference/joints.ts';
import { lineUpAxles, lineUpTurningSlides, lineUpBalls, straighten } from './inference/lineUp.ts';
import { bracePins } from './inference/bracePins.ts';
import { joinedByHand, markMeshes } from './inference/byHand.ts';
import { plungingShafts } from './inference/plunge.ts';
import { rodPins } from './inference/rodPins.ts';
import { findLoops } from './inference/loops.ts';
import { holdingAgain, onePinLinks } from './inference/onePin.ts';
import { looseFits, onAxleTips, tyresOnBushes } from './inference/looseFits.ts';
import { clipPins, clutchGears, fixPins, pinOf, shaftJoiners, slipClutches } from './inference/pins.ts';
import { throughOutputs } from './inference/motors.ts';
import { steeredPins } from './inference/steeredPins.ts';
import { coilsOnRods, guidedPistons, shockAbsorbers, squareRodsInBores } from './inference/pistons.ts';
import { hungOnSliders } from './inference/guides.ts';
import { beamsInTracks, onBeams } from './inference/clasps.ts';
import { guidedRacks, guidedRings, racksOnAxles, racksToGuide, racksWithNoExactSlide } from './inference/racks.ts';
import { caughtArms, mayBeCaught } from './inference/caught.ts';
import { restingParts } from './inference/rests.ts';
import { decorations, figureSubmodels, rideAlong } from './inference/rideAlong.ts';
import { slidesAsked } from './inference/slideOnDemand.ts';
import { findLooseParts, worldCylinders } from './inference/shared.ts';
import type { Touching } from './collisions.ts';
import { findStrings, hangingParts, letGoOnStrings, stringsWithSlides } from './inference/strings.ts';
import { drumAt, type Rope, ropesOf } from './inference/ropes.ts';
import { bushesOnFourStuds, onFourStuds, platesOnEdge } from './inference/studs.ts';
import { onTiles } from './inference/tiles.ts';
import { secondModels } from './inference/frames.ts';
import { ABOVE_RAILS, anchorsOf, findRails, findRiders, loads, magnetCouplings, railJoins, smallGroups, stiffMagnetHinges } from './inference/trains.ts';
import { findSliders, type Slider } from './inference/sliders.ts';
import { readAs } from './pinColours.ts';
import { findTreads, trackTreads } from './inference/treads.ts';
export { axesCrossing, closestPoints, findMeshes, meshedOtherwise, meshesChanged, meshNames } from './inference/gears.ts';
export { jointLeftOpen, withoutSlidesOnCouplers } from './inference/joints.ts';
export { lineUpBalls } from './inference/lineUp.ts';
export { pinsToFree } from './inference/friction.ts';
import { pinsToSlide } from './inference/friction.ts';
export { movePaths, pathsBack } from './inference/loops.ts';
export { restTouch } from './inference/rests.ts';

// rigid     the parts turn together (an axle in an axle hole, a tyre on a rim)
// revolute  the parts can turn about the shared axis (an axle in a round hole)
// slide     the parts can slide along the shared axis, but not turn (a piston in its bore)
// ball      the parts can turn any way about a shared point (a towball in a ball socket)
// stud      a stud in an anti-stud: the parts are attached and move together
export type ConnectionKind = 'rigid' | 'revolute' | 'slide' | 'ball' | 'stud' | 'coupling';

// Two parts joined at one pair of connection points.
export interface Connection {
  male: number; // part index (axle, pin)
  female: number; // part index (hole)
  kind: ConnectionKind;
  from: Vector3; // where the overlap starts, on the shared axis (for a ball: its centre)
  to: Vector3; // where it ends (for a ball: its centre again)
  stiff?: boolean; // turns on a friction pin, or in a motor
  motor?: boolean; // turns in a motor: an axle in its output (see buildMechanism)
  held?: boolean; // would turn on a friction pin, but the pin holds it (see inferMechanism)
  seat?: boolean; // the fit a friction pin with a hole across its head sits in: held, but only a drag asks for it (see fixPins and pivotsOfStuckSlides)
  freed?: boolean; // turns on a friction pin that would hold it, had it not been freed (see inferMechanism's `freed` and holdAgain)
  clip?: boolean; // a bar in a clip of its radius (see clipPins): held, and freed, by the clip's part (see pinOf)
  click?: boolean; // a click joint: a click hinge's halves in their toothed ring, or a toothed pin in its socket (see isClickRing and isClickSocket in inference/fits.ts)
  // A slide: where the male and female sections lie, as distances along the male's axis
  // (from -> to), and how much they must still overlap. How far it may slide follows from
  // them (see slideRange).
  extents?: { male: [number, number]; female: [number, number]; overlap: number };
  turns?: boolean; // a slide along which the parts may turn too (see slidingOnAxles)
  rackGuide?: boolean; // a rack's slide past its gear (see guidedRacks)
  onTile?: boolean; // a plate resting on a tile's plain top (see sectionFit): left out where its two bodies also turn on each other (see dropTileSlidesBesideHinges)
  springHeld?: boolean; // a slide that a spring holds at rest, as a shock absorber's, or friction holds, as a part's on an axle it turns on (see Joint.springHeld)
  spring?: Spring; // a shock absorber's spring (see Joint.spring)
  stretched?: number; // a long brace's hole on a pin it is drawn beside, by more than BRACE_REACH: how far, in LDU (see bracePins)
  asked?: boolean; // a slide asked for: a part slid on its axle by a function's first step or the viewer's user (see slidesAsked)
}

export interface Body {
  name: string; // "frame", "body 1", "body 2", ...
  parts: number[]; // part indices
}

// Two bodies that can move relative to each other: turn about an axis (revolute), slide
// along one (slide), or turn any way about a point (ball).
export interface Joint {
  kind: 'revolute' | 'slide' | 'ball';
  bodyA: number;
  bodyB: number;
  from: Vector3; // the axis, as a segment covering every connection behind this joint (for a
  to: Vector3; //   ball, both are its centre)
  read?: { part: number }; // the part its line was read from (its male end's)
  // Only for a ball joint made later, between two bodies that met away from where they were built
  // (two train cars' magnets): the point of bodyB, as built, that it holds
  // to `from` on bodyA. A joint as read has none: one point serves both bodies.
  onB?: Vector3;
  stiff: boolean; // turns on a friction pin or in a motor, so a drag turns it only if nothing else can move
  motor?: boolean; // turns in a motor
  // A slide joint: how far bodyB may slide relative to bodyA from where it starts (along
  // from -> to), and two parts that slide, which meet at either end of that.
  range?: [number, number];
  sliding?: [number, number];
  turns?: boolean; // a slide joint along which bodyB may also turn about the axis, relative to bodyA
  // A turning joint with stops and places (a valve's lever on its casing, see leverStops): how far
  // bodyB may turn against bodyA about from -> to, from where it was built (radians, as
  // Kinematics.revoluteTurn measures it); the places it is left in (see Kinematics.snapToPlace); and
  // the two parts that meet at a stop.
  turnStops?: [number, number];
  turnPlaces?: number[];
  stopParts?: [number, number];
  // A slide that a spring holds at rest, as a shock absorber's rod in its cylinder, or that friction
  // holds, as a part's that turns on an axle (see slidingOnAxles). Free to slide,
  // but held where the question is the model at rest (see Kinematics.springRows): finding its
  // steering, choosing how it parks and rolls, and in least motion's friction-pin tier. Until
  // springs push (v2.0), nothing pushes it back.
  springHeld?: boolean;
  // A shock absorber's spring (decision 755): where its slide rests and how stiff it is. Its slide
  // is springHeld too, as the friction slides on axles are, which have no spring: let go, only a
  // slide with a spring comes back (see Kinematics.settleStep).
  spring?: Spring;
  asked?: boolean; // a slide asked for (see slidesAsked)
  // A turning joint of a friction pin that was freed and holds again, where its two parts now stand
  // (see holdAgain): it never turns, and its two bodies move as one.
  fast?: boolean;
}

// A tyre's tread: the part of a tyre that can touch the ground.
export interface Tread {
  part: number;
  body: number;
  center: Vector3; // middle of the tread, on the tyre's axis
  axis: Vector3; // unit vector
  radius: number;
  track?: number; // for a track's wheel, the track (an index into Mechanism.loops)
  // For a track's wheel, the radius it rolls at: its path's. The track's run along the ground
  // moves at the path's speed, though its links reach further out (to `radius`) under the wheel.
  rollRadius?: number;
  fixed?: boolean; // a wheel that's part of its body and can't turn (a train motor's), which slides along the rail rather than rolling
  // For an end of a track's run along the ground (see trackTreads), on what carries the run there
  // and doesn't turn with the track: the track's wheel that drives the run, and the radius it
  // drives it at (its path's). The run there moves as that wheel's rim does at that radius.
  roll?: { body: number; center: Vector3; radius: number };
}

// A piece of a train track's centreline (see findRails), in model coordinates as built, at the
// height of the rail heads: straight from `from` to `to`, or, with `center` and `radius`, an arc
// about `center` from `from` to `to`.
export interface Rail {
  part: number;
  from: Vector3;
  to: Vector3;
  center?: Vector3;
  radius?: number;
}

// Two train wheels on one axle, running on the rails (see findRiders): their body, the axle's
// middle and direction in model coordinates as built, and whether the wheels turn with the body
// as it rolls (not a train motor's, which are part of it).
export interface Rider {
  body: number;
  center: Vector3;
  axis: Vector3;
  rolls: boolean;
}

// A chain, track or rubber band looped round wheels (a looped path, see PlacedPath). It makes
// the wheels it wraps turn together, their rims all moving at its speed.
export interface Loop {
  path: PlacedPath;
  wheels: LoopWheel[];
  links: number[]; // its parts
  depth: number | null; // a track's: how far its links reach out beyond its path; else null
  // For each of its path's points, the body it moves with: the wheel it's on, or else the part
  // nearest its middle (the peg a rubber band is hooked round). A loop with no links of its own
  // (a rubber band, drawn as shapes) is drawn afresh round where these have taken its points.
  carriers: number[];
  // What's hooked to it (a fork-lift's carriage, hooked to both ends of its chain): each a slide
  // joint (an index into Mechanism.joints) along the run it's hooked on, whose bodyB the loop
  // carries along it at its speed, as fast as the rim of `wheel` (an index into wheels) turns in
  // bodyA (see chainHooks).
  hooks?: { joint: number; wheel: number }[];
  unhooked?: string; // why what's hooked to it is not carried along, where it can't be: nothing else tells
}

// A wheel a loop wraps: the body that turns on `joint`, in `mount`, where the path goes round
// the circle `point` (an index into the path's points).
export interface LoopWheel {
  body: number;
  joint: number;
  mount: number;
  point: number;
}

// A gear ring on a part, in model coordinates.
export interface Gear {
  part: number;
  body: number;
  center: Vector3; // middle of the teeth, on the gear's axis
  axis: Vector3; // unit vector
  radius: number; // pitch radius
  width: number; // of the teeth, along the axis
  teeth: number;
  spur: boolean; // straight teeth, for meshing on parallel axes
  bevel: string; // bevel teeth facing '+' (along axis), '-', 'both', or '' for none
  apex: number; // bevel teeth: distance from center to the tip of the pitch cone
  crown: number; // crown teeth facing +1 (along axis) or -1, their pitch plane through center; 0 for none
  worm: number; // a worm: its thread's advance per turn (right-handed about axis), else 0
  internal?: boolean; // a ring whose teeth face inward (a turntable base's), radius its pitch radius
  clutch?: boolean; // a clutch gear: one a driving ring fits into, made to spin free on its shaft
  // A rack: the way its teeth face, else null. For a rack, center is the middle of its pitch
  // line, axis the way that line runs, length its length, and radius 0; or for a round rack (its
  // teeth rings round a bar, facing every way, as on the 2790 steering rack), the middle of the
  // bar's axis, and the rings' pitch radius about it.
  face: Vector3 | null;
  length: number;
  meets?: { gear: number; kind: 'spur' | 'crown' }; // the gear it is said by hand to mesh with (see joins.ts)
}

// Two gears whose teeth mesh: where their teeth touch, both move at the same speed.
//   spur   axes parallel, side by side
//   bevel  axes crossing; the tips of their bevel cones meet where the axes cross
//   worm   a worm (gearA) and a spur gear (gearB) on axes at right angles that don't meet
//   rack   a spur gear (gearA) whose pitch circle touches a rack's pitch line (gearB)
//   crown  a crown gear (gearA) and a spur gear (gearB) whose axle crosses the crown gear's at
//          right angles, its pitch circle touching the crown gear's pitch plane
//   internal  a ring whose teeth face inward (gearA, a turntable base's) and a spur gear inside
//          it (gearB) on a parallel axle, the ring's pitch radius less the gear's from it: the
//          teeth touch beyond the gear, at the ring's pitch radius, and both turn the same way
//          (decision 682)
export interface Mesh {
  gearA: number; // index into gears
  gearB: number;
  kind: 'spur' | 'bevel' | 'worm' | 'rack' | 'crown' | 'internal';
}

// The parts that never stop a motion (see Collisions.ignored): the loose parts, and those that ride
// on a part hanging on a string (Mechanism.riding).
export const neverStops = (mech: { loose: number[]; riding?: number[] }): Set<number> => new Set([...mech.loose, ...(mech.riding ?? [])]);

// The parts that turn with a wheel that rolls (see Collisions.turning), each with the wheel's axle in
// the part's own coordinates: a point on it and its way. `placed`: the parts as `mech` was read from them.
export function turnsWithAWheel(mech: Pick<Mechanism, 'treads' | 'bodies'>, placed: Matrix4[]): Map<number, { at: Vector3; way: Vector3 }> {
  const turning = new Map<number, { at: Vector3; way: Vector3 }>();
  for (const t of mech.treads) {
    if (t.fixed || t.track !== undefined || t.roll) continue;
    for (const part of mech.bodies[t.body].parts) {
      if (turning.has(part)) continue;
      const own = placed[part].clone().invert();
      turning.set(part, { at: t.center.clone().applyMatrix4(own), way: t.axis.clone().transformDirection(own) });
    }
  }
  return turning;
}

// What says which parts are like halves of one ring (see Collisions.like): the parts' names, the lines the joints
// turn on, and where the parts stood, all as `mech` was read from them.
export function likeParts(mech: Pick<Mechanism, 'joints'>, parts: { name: string; matrix: Matrix4 }[]): { names: string[]; lines: { at: Vector3; way: Vector3 }[]; built: Matrix4[] } {
  const lines = mech.joints.filter((j) => j.kind === 'revolute').map((j) => ({ at: j.from.clone(), way: j.to.clone().sub(j.from).normalize() }));
  return { names: parts.map((p) => p.name), lines, built: parts.map((p) => p.matrix) };
}

// A rubber band stretched between two points, each on a body (given on the body as built): a spring
// in tension only (decision 755, stage 1), its rest the length it is built at, its class as a shock
// absorber's (see SPRING_CLASSES). Longer than its rest, settling brings it back (see
// Kinematics.springTargets); shorter, it is slack and asks for nothing. Read by the worker's
// reading of where a band hooks on (none is read yet).
export interface Band {
  bodyA: number;
  a: Vector3;
  bodyB: number;
  b: Vector3;
  rest: number;
  cls: SpringClass;
}

// What the rule for stuck actuators found in one reading (see pivotsOfStuckSlides), for the readings after it of the
// same model with the same pins freed, its parts moved: a pin is a pivot by how the set is built, so it stays one
// however the parts have moved, also where the actuator could now do without it. The rule is a second whole
// build, up to 0.9 s of the 42131's reading each time a part shifts; at none of the 288 readings of moved parts in the
// function check of all sets did it find other pins than as loaded (28 December 2026).
// Its limit: a kept answer is used only when the parts were read as loaded with the same pins freed before. With
// other pins freed first after the shift, the rule is worked out as before.
export interface Pivots {
  pins: number[]; // the pins it freed
  joined: string[]; // the parts each of them joined, as "male female"
  stuck: string[]; // the actuators it left stuck all the same, as "cylinder rod"
}

export interface Mechanism {
  roles: string[]; // role of each part
  bodyOf: number[]; // body index of each part
  bodies: Body[];
  joints: Joint[];
  connections: Connection[];
  treads: Tread[];
  sliders?: Slider[]; // parts made to slide on the ground (the 42045 Hydroplane Racer's two dishes under its hull)
  gears: Gear[];
  meshes: Mesh[];
  // Racks kept on their gear by their mesh alone (see infer and Kinematics' gear rows): the rack parts.
  racksOnGear?: number[];
  // Each differential the reading found, with its planet gears (see findDifferentials); only where there are some.
  differentials?: Differential[];
  // The gear selectors: the changeover catches, swinging or rotary (see findCatches in shift.ts), whose
  // turn slides a gearbox's driving rings; only where there are some.
  selectors?: number[];
  // Parts not attached to the rest of the model (by any connection, gear meshes aside):
  // everything outside the largest group of parts attached to each other. Usually a sign
  // that a part is in the wrong place.
  loose: number[];
  // The parts that ride on a part hanging on a string (see buildMechanism): not loose, since they
  // hang with it, but where they sit against it is as much a guess as a loose part's, and a load
  // that hangs on a string is pushed aside, so they never stop a motion either (see neverStops).
  // Only where there are some.
  riding?: number[];
  // Each model's frame, the main model's (body 0) first, then each further model the file
  // holds standing on its own (a set's second vehicle: see secondModels): the body with the most
  // parts in it. `carried`: each model carried on the main model or hitched to it (see
  // secondModels): its parts, and the parts it is welded to where it rests (as loose parts ride
  // along), so that a user might lift it off one day. Its parts aren't loose.
  frames?: number[]; // always set by inferMechanism; left out of hand-built mechanisms (tests): just the frame
  slid?: number[]; // the parts asked to slide whose slides were made (see slidesAsked); only when some were asked
  pulled?: number[]; // of those, the pins pulled out of the holes they turn in; only when there are any
  slideWhy?: Record<number, string>; // why each other part asked can't slide
  // The parts of each further frame's model (each second model's group), in the order of frames.
  frameParts?: number[][];
  // The frames of the models drawn touching another model of the file (see buildMechanism): left
  // as drawn, not settled (see Kinematics.settleFooting).
  drawnOn?: number[];
  // Each loose part's box as placed (model coordinates), where the shapes were known (set by whoever
  // read them, after the reading): a model with a tread whose contact lies in one rests on that part,
  // and isn't settled (see Kinematics.settleFooting).
  looseBoxes?: { part: number; min: Vector3; max: Vector3; lowest?: number }[]; // lowest: a detached part's lowest point (LDraw y), from its shape's points
  // The loose parts of a detached assembly (see detachedParts): never a footing, and where one
  // reaches below the tyres the floor is there (see Kinematics.findGround). Left out of
  // hand-built mechanisms (tests): none.
  detached?: number[];
  // The bodies that can only spin in place (see loosePins.ts), where the shapes were known: set by
  // whoever read them, after the reading, as looseBoxes is.
  loosePins?: number[];
  carried?: { parts: number[]; weldedTo: number[] }[];
  // Things that stand apart and aren't vehicles (a building): loose, riding along (see secondModels).
  accessories?: number[][];
  // Groups that would be carried but meet the main model where a joint should be and the reading
  // made none: each group's parts, and the near-miss pair (a male and a female connection point).
  // They stay loose (see secondModels).
  missedJoints?: { parts: number[]; pair: [number, number] }[];
  // Universal joints: the shafts on either side turn together (see universalJoints).
  couplings: Coupling[];
  loops: Loop[]; // chains, tracks and rubber bands looped round wheels
  bands?: Band[]; // rubber bands stretched between two points, springs in tension only (see Band); only where some are read
  strings: StringLine[]; // strings wound on drums and run over pulleys
  cables?: Cable[]; // cables that run round a bend in a hose (see bentCables)
  steppers?: Stepper[]; // wheels a pawl steps round (see findSteppers); only where there are some
  airLines?: AirLine[]; // what each valve outlet's hoses reach (see findAirLines); only where there are some
  airCylinders?: Pick<AirCylinder, 'cylinder' | 'piston' | 'past'>[]; // each pneumatic cylinder's part and its piston's, which slides in it (see airCylinders); only where there are some
  airMisses?: AirMiss[]; // hose ends on no port, with how far off (see findAirLines)
  airTraces?: AirTrace[]; // each cylinder port's hose followed back to its valve or pump, or why not (see findAirLines; read only, nothing driven by it yet)
  airSources?: AirSource[]; // each valve outlet fed from a distribution block's pressure or suction nozzle (decision 566)
  airGates?: AirGate[]; // each valve fed through another valve's outlet (decision 564; see findAirLines)
  junctionRides?: [number, number][]; // each air junction on a line, with the part at the other end of the hose that leads back toward its valve's outlet (decision 513; read only, not yet applied)
  pinWheels?: PinWheel[]; // wheels a paddle's pawl strikes round (see findPinWheels); only where there are some
  kickers?: Kicker[]; // intermittent drives (see findKickers); only where there are some
  screws: Screw[]; // linear actuators' screws, each driving a piston as its input turns
  rests: Rest[]; // parts resting on others under gravity: push rods on a camshaft, rockers on the rods
  pivots?: Pivots; // what the rule for stuck actuators found, for a later reading (see Pivots)
  caught?: Caught[]; // arms' ends caught between two walls (see caughtArms); only where there are some
  mayCatch?: () => Caught[]; // while a model is read: finds the places an arm's end may be caught, before the test of need
  centers?: Vector3[]; // each body's middle as built: the mean of its parts' origins
  rails?: Rail[]; // a train track's centreline, piece by piece (see findRails)
  riders?: Rider[]; // pairs of train wheels on the rails (see findRiders)
  track?: Track; // the track as a graph, with its switches (see src/track.ts)
}

// A linear actuator's screw: as the input body turns about the axis, the piston body slides
// along it, `lead` for each turn (a right-handed screw: away from the input as it turns
// anticlockwise looking from it). Each turns or slides in the actuator's body (see
// linearActuators). A point on the axis, and its direction from the input towards the piston,
// in model coordinates.
export interface Screw {
  input: number;
  piston: number;
  center: Vector3;
  axis: Vector3;
  lead: number;
}

// A part resting on others under gravity, which Kinebrick keeps touching whichever of them is
// highest under it, as its weight would (see restingParts): the 858 inline engine's push rods,
// standing on its camshaft's pins, and its valves' rockers, lying on the rods.
export interface Rest {
  body: number; // the body that rests
  on: RestContact[]; // the ways it may rest
}

// An arm's end standing between two walls, which it pushes one way or the other, with no pin that
// joins them (see mayBeCaught). In model coordinates, as built.
export interface Caught {
  arm: number; // the arm's body
  rods: [number, number]; // the body of each wall: one body's twice, or two that go alike (a wall that turns on its own line is of what it turns in)
  parts: number[]; // the arm's part between the walls, and any that turns on it there
  walls: [number, number]; // the two parts it stands between
  at: Vector3; // the arm's point between them
  across: Vector3; // the way from one wall to the other
  ends: { dir: Vector3; from: number; to: number }[]; // how far that point may go along the walls, two ways in them, before the arm's end leaves one
}

// One way a body may rest: a flat face of it, facing down, on a shape of another body. All in
// model coordinates, as built.
export interface RestContact {
  // The face: its middle, the way it faces (out of the part, down), and how far it reaches from
  // its middle either way along two directions in it.
  face: { point: Vector3; normal: Vector3; across: Vector3; along: Vector3; half: [number, number] };
  body: number; // the body it rests on
  // What it rests on: a cylinder (a camshaft's pin: from `point`, `length` along `axis`), a disc
  // (the top of a push rod's bush: round `point`, facing along `axis`), or a plane (the top of
  // the plate a push rod's bush stops on: through `point`, facing along `axis`).
  shape: { kind: 'cylinder' | 'disc' | 'plane'; point: Vector3; axis: Vector3; length: number; radius: number };
}

// A string wound on a drum and run over pulleys (see findStrings).
export interface StringLine {
  path: PlacedPath;
  drum: LoopWheel | null; // the drum at its start, if it's wound on one
  start: { body: number; at: Vector3 } | null; // else where it's tied at its start
  before?: Vector3[]; // the stretch before its start, on the start's body and as built: only drawn, and only set where `start` is (see stringsWithSlides)
  pulleys: LoopWheel[]; // in order along it, guides (joint -1) among them
  end: { body: number; at: Vector3 }; // where it's tied at its end
  hook: { body: number; pulley: number } | null; // the body hanging on it, and its pulley (an index into pulleys; pulleys.length if it hangs from the string's end)
  pieces?: PlacedPath[]; // a rope read from its ends (see ropes.ts): the paths it was drawn as, joined into `path`
}

// A cable that runs round a bend in its hose: its two ends, each at `at` on what it is tied to, and the
// `mouth` it comes out of the hose at, on `mount` (all as built, in model coordinates).
export interface Cable {
  ends: { body: number; at: Vector3; mouth: Vector3; mount: number }[];
}

// A universal joint: bodyA and bodyB, each a shaft turning in something, turn at the same rate
// about their own axes, which meet at `center`. The axes are the ends' axle holes (model
// coordinates), for a shaft that turns in nothing but the joints at its ends.
export interface Coupling {
  bodyA: number;
  bodyB: number;
  center: Vector3;
  axisA: Vector3;
  axisB: Vector3;
  atA: Vector3; // where each end part is
  atB: Vector3;
  // Only their turning is tied, not where their ends are: a grooved ball in a wheel hub's
  // socket, the shaft and the hub each held in place by their own joints. (A wheel whose
  // steering pivot misses the ball's middle a little, as LDraw's shapes have it, still steers.)
  turningOnly?: boolean;
  // How many times bodyA turns for each turn of bodyB, each against what it turns in: a
  // planetary wheel hub's driving shaft and its hub (see reductions). 1 if not given, as for
  // every universal joint and grooved ball.
  ratio?: number;
  // One end of a plunging shaft (see plungingShafts in inference/plunge.ts): the shaft, the end part
  // that slides, and how much shorter and longer (LDU) the shaft gets before its axles meet the
  // floors of their holes or are out of them. The shaft's line passes the joint's middle, and the
  // shaft is free along it: `shorter` and `longer` are for the record and stop nothing.
  // `ball`: the end was held by a ball joint, and it is the ball's own middle that stays on the line.
  plunges?: { body: number; part: number; shorter: number; longer: number; ball?: boolean };
}

// Whether inferMechanism first tries friction pins as rigid (on unless KINEBRICK_FRICTION_RIGID=0).
const FRICTION_RIGID = typeof process === 'undefined' || process.env?.KINEBRICK_FRICTION_RIGID !== '0';
const SHOCK_PIVOTS = typeof process !== 'undefined' && process.env?.KINEBRICK_SHOCK_PIVOTS === '1';

// `paths`: every path in the model (see parseModel), including those drawn with shapes rather
// than parts (a string), which the parts alone don't show.
// `freed`: friction pins left to turn, stiffly, though the others are held (see pinsToFree);
// `allFree`, every friction pin left to turn, as KINEBRICK_FRICTION_RIGID=0 has them.
// `kept`: the pins the rule for stuck actuators frees in this model with the pins `freed` freed,
// kept for it (see pivotsOfStuckSlides, keptPivots.ts and npm run pivots for none freed, keptPins.ts
// and npm run pins for the pins a press frees), so the rule isn't worked out again. The caller
// gives it only for the freed set it was kept for; else null, and the rule is worked out. Or, for parts that
// have moved since, what the reading as loaded found with those pins freed (its `pivots`): the rule is
// then worked out only where one of its pins slid or no longer joins what it joined, or an actuator is stuck
// that was not.
// `slid`: parts asked to slide on their axles (see slidesAsked): a function's first step, or the
// viewer's user, names them; none, and the reading is as it was.
// `touching` says what the loose parts touch as built (see touchingFrom in collisions.ts, and
// rideAlong): every caller that gives results passes it, made from the parts' shapes; without it
// (hand-built models in tests) a loose part rides on the nearest connection point, as before
// decision 259 of 2026-11-20.
// `built`: the meshes the model has as built, where the page reads a model in use (see findMeshes).
export function inferMechanism(parts: PlacedPart[], table: ConnectionTable, roleList: Record<string, string>, paths: PlacedPath[] = [], freed = new Set<number>(), allFree = false, kept: number[] | Pivots | null = null, slid = new Set<number>(), touching: Touching | null = null, built: Set<string> | null = null): Mechanism {
  return infer(parts, table, roleList, paths, freed, allFree, kept, slid, touching, built).mech;
}

// The pins the rule for stuck actuators frees in a model as read, an empty list if none: what
// npm run pivots keeps.
// With pins `freed`, the pins it frees besides them (what npm run pins keeps for a press's pins).
export function actuatorPivots(parts: PlacedPart[], table: ConnectionTable, roleList: Record<string, string>, paths: PlacedPath[] = [], touching: Touching | null = null, freed = new Set<number>()): number[] {
  return infer(parts, table, roleList, paths, freed, false, null, new Set(), touching).pivots;
}

// `mech`, read with the friction pins `pins` freed (among others, maybe), with those pins holding
// again where their parts now stand: the joints that turn on them are fast (see Joint.fast), and
// so is every other turning joint between two bodies that these join, and what is then joined on
// two different axes, as in groupIntoBodies (the 42039's door frames, each on two pins of its own on
// the car's frame and on two of these on each other). The parts may have turned
// since the pins were freed, so the mechanism is not read afresh without them: as built, the parts
// would jump back to where they were built, and where they now stand, a reading misses what has
// moved out of line (the 8448's and 8865's universal joints, 2026-12-22).
export function holdAgain(mech: Mechanism, pins: Set<number>): Mechanism {
  const lead = mech.bodies.map((_, b) => b);
  const find = (b: number): number => (lead[b] === b ? b : (lead[b] = find(lead[b])));
  let any = false;
  for (const c of mech.connections) {
    const [a, b] = [mech.bodyOf[c.male], mech.bodyOf[c.female]];
    if (!c.freed || !pins.has(pinOf(c)) || a < 0 || b < 0 || a === b) continue;
    lead[find(a)] = find(b);
    any = true;
  }
  if (!any) return mech;
  for (let more = true; more; ) {
    more = false;
    const between = new Map<string, Joint>(); // the first turning joint between two groups
    for (const j of mech.joints) {
      const [g, h] = [find(j.bodyA), find(j.bodyB)].sort((x, y) => x - y);
      if (j.kind !== 'revolute' || g === h) continue;
      const first = between.get(`${g} ${h}`);
      if (!first) between.set(`${g} ${h}`, j);
      else if (!coaxial(first, j)) {
        lead[h] = g;
        more = true;
      }
    }
  }
  const fast = (j: Joint) => j.kind === 'revolute' && find(j.bodyA) === find(j.bodyB);
  return { ...mech, joints: mech.joints.map((j) => (fast(j) ? { ...j, fast: true } : j)) };
}

// A mechanism with its solver, as built, and its free motions.
interface Solved {
  mech: Mechanism;
  kin: Kinematics;
  motions: number[][];
}

function infer(parts: PlacedPart[], table: ConnectionTable, roleList: Record<string, string>, paths: PlacedPath[], freed: Set<number>, allFree: boolean, kept: number[] | Pivots | null, slid = new Set<number>(), touching: Touching | null = null, built: Set<string> | null = null): { mech: Mechanism; pivots: number[] } {
  const asked = freed; // the pins the caller freed, before this reading adds its own
  parts = parts.map((p) => ({ ...p, name: libraryName(p.name, table) }));
  // Friction pins hold what they join in place, unless they're the only way the model can
  // move (a linkage built on friction pins). So first try them as rigid: if the model can
  // still move, that's it; if not, they stay joints, stiff ones.
  const allPaths = [...new Set([...paths, ...parts.flatMap((p) => (p.path ? [p.path] : []))])];
  // The last build with no rack guided, for the ones with racks guided to start from (see attached).
  // KINEBRICK_REUSE_BUILD=0 makes every build whole, for comparing the two.
  const lastBuild: KeptBuild | null = typeof process === 'undefined' || process.env?.KINEBRICK_REUSE_BUILD !== '0' ? {} : null;
  // The last build asked whether it can move, with its solver and its free motions, for the questions
  // below that ask the same of it: the solver is made, and the motions found, once.
  let solved: Solved | null = null;
  const solvedOf = (m: Mechanism) => (solved?.mech === m ? solved : null);
  const build = (guide: Set<number>, free = freed, onGear = new Set<number>()) => {
    // KINEBRICK_FRICTION_RIGID=0 skips that first try: friction pins are always stiff joints.
    // For measuring what the rule does; unset, nothing changes.
    if (FRICTION_RIGID && !allFree) {
      const rigid = buildMechanism(parts, table, roleList, true, guide, allPaths, free, slid, touching, onGear, lastBuild, built);
      if (!rigid.connections.some((c) => c.held)) return rigid;
      const kin = new Kinematics(rigid);
      const motions = kin.freeMotions();
      if (motions.length > 0) {
        solved = { mech: rigid, kin, motions };
        return rigid;
      }
    }
    return buildMechanism(parts, table, roleList, false, guide, allPaths, free, slid, touching, onGear, lastBuild, built);
  };
  const useRule = FRICTION_RIGID && !allFree;
  const asLoaded = useRule && kept && !Array.isArray(kept) ? kept : null; // from a reading before the parts moved
  let pivots: number[] = (useRule && (asLoaded ? asLoaded.pins : (kept as number[] | null))) || [];
  if (pivots.length) freed = new Set([...freed, ...pivots]);
  let mech = build(new Set());
  // The actuators stuck in this build, and what the pins join in it. With no pin held there is nothing more to free.
  const stuckNow = () => {
    const at = solvedOf(mech);
    return at && mech.connections.some((c) => c.held) ? stuckSlides(mech, parts, table, at).map((j) => j.sliding!.join(' ')) : [];
  };
  const joinedBy = (pins: number[]) => mech.connections.filter((c) => c.freed && pins.includes(pinOf(c))).map((c) => `${c.male} ${c.female}`).sort();
  let useKept = useRule && kept !== null;
  if (asLoaded && (pivots.some((pin) => slid.has(pin)) || joinedBy(pivots).join() !== asLoaded.joined.join() || stuckNow().some((name) => !asLoaded.stuck.includes(name)))) {
    useKept = false;
    if (pivots.length) {
      [freed, pivots] = [asked, []];
      mech = build(new Set());
    }
  }
  // A linear actuator exists to change its length: where its slide can't move at all with the
  // friction pins held, the pins that hold it are real pivots (the 42070's front outrigger
  // arms), and stay joints, stiff ones, as a linkage built on friction pins does when the whole
  // model couldn't move otherwise. Once per reading, with only the friction pins near the
  // actuator freed to find them (see pivotsOfStuckSlides).
  if (!useKept && useRule && mech.connections.some((c) => c.held)) {
    const found = pivotsOfStuckSlides(mech, parts, table, (pins) => buildMechanism(parts, table, roleList, true, new Set(), allPaths, new Set([...freed, ...pins]), slid, touching, new Set(), lastBuild, built), solvedOf(mech));
    if (found) {
      pivots = found.pins;
      freed = new Set([...freed, ...found.pins]);
      mech = found.mech ?? build(new Set());
    }
  }
  // For the readings after this one, once the parts have moved. Where the rule's own build is taken as it is, no motions
  // are at hand to say what is still stuck: such a reading (a file of the user's, with nothing kept) keeps none.
  const forLater = asLoaded && useKept ? asLoaded : useRule && (solvedOf(mech) || !mech.connections.some((c) => c.held)) ? { pins: pivots, joined: joinedBy(pivots), stuck: stuckNow() } : undefined;
  // Friction pins that turn, stiffly, though nothing about the pin itself says so: a link's one pin,
  // where holding it locks a triangle (see onePinLinks), and an upright pin that alone joins two
  // halves of the model, each standing on wheels (see steeredPins). Both are asked of this same
  // reading, every such pin held, so what one finds doesn't depend on the other. Where the caller freed
  // pins, the links are looked for a second time with those holding (see holdingAgain): a link that
  // turns on its one pin in the model as loaded does so whatever else is freed.
  if (FRICTION_RIGID && !allFree) {
    const { gears } = mech;
    const again = asked.size ? holdingAgain(mech.connections, new Set([...asked].filter((pin) => !pivots.includes(pin)))) : null;
    const turning = [
      ...onePinLinks(mech.connections, mech.bodyOf),
      ...(again ? onePinLinks(again, groupIntoBodies(parts.length, mech.roles, again)) : []),
      ...steeredPins(mech.connections, mech.treads, mech.rails ?? [], mech.roles, mech.meshes.map((m) => [gears[m.gearA].part, gears[m.gearB].part])),
    ];
    if (turning.length) {
      freed = new Set([...freed, ...turning]);
      mech = build(new Set());
    }
  }
  const guide = racksToGuide(mech, solvedOf(mech)?.kin);
  const guided = guide.size ? build(guide) : mech;
  // A rack also joined to another body (a hitch's rack pinned to a rocker, whose pin runs on an arc)
  // that its straight guide leaves with no exact slide is kept on its gear by its mesh alone, and goes
  // as its other joints take it (the orchestrator's way (a), 2026-12-18). Guided straight, the 8859
  // Tractor's hitch racks (p283, p284), each pinned to a rocker 59.5 LDU above the rocker's pivot,
  // had 2.5 LDU of arc against the straight line over the travel: the hitch moved only on play, and
  // its pose wandered, a step at a time, till a toggle joint met a pin mid travel.
  const onGear = racksWithNoExactSlide(guided);
  mech = onGear.size ? build(guide, freed, onGear) : guided;
  // The arms' ends caught between two walls, of the places the last reading found (see caughtArms).
  const { mayCatch, ...read } = mech;
  const caught = caughtArms(read, mayCatch?.() ?? []);
  return { mech: { ...read, ...(forLater ? { pivots: forLater } : {}), ...(caught.length ? { caught } : {}) }, pivots };
}

// The slides of linear actuators that no free motion slides.
function stuckSlides(mech: Mechanism, parts: PlacedPart[], table: ConnectionTable, solved: Solved | null): Joint[] {
  // Shock absorbers are left out for now: freeing their arms' pins made the drag far slower in
  // the 42039 and the 42125 (decision 103). KINEBRICK_SHOCK_PIVOTS=1 takes them in again, for a trial.
  const shockParts = new Set(SHOCK_PIVOTS ? Object.entries(table.shocks ?? {}).flatMap(([cylinder, list]) => [cylinder, ...list.map((s) => s.rod)]) : []);
  const pistons = new Set((mech.screws ?? []).map((s) => s.piston));
  const slides = mech.joints.filter((j) => j.kind === 'slide' && j.sliding && (pistons.has(j.bodyA) || pistons.has(j.bodyB) || j.sliding.some((p) => shockParts.has(parts[p].name))));
  if (!slides.length) return [];
  const kin = solved?.kin ?? new Kinematics(mech);
  const motions = (solved?.motions ?? kin.freeMotions()).map((m) => Array.from(m));
  return slides.filter((j) => !motions.some((m) => Math.abs(kin.pointVelocity(m, j.bodyA, j.from).sub(kin.pointVelocity(m, j.bodyB, j.from)).dot(alongSlide(j))) > 1e-6));
}
const alongSlide = (j: Joint) => new Vector3().subVectors(j.to, j.from).normalize();

// The friction pins that hold a linear actuator's slide still (see inferMechanism), with the
// mechanism built with them freed when that build is already at hand; null if there are none.
// For each actuator slide that no free motion slides, the pins are looked for near it only, as
// a build with every friction pin free costs too much in a large model. Near means: the bodies
// within NEAR joints of either end of the actuator (not through its own slide), and the bodies
// joined to those; each part of them sits in a piece of parts held together without friction
// pins, and the friction pins of those pieces are freed, all at once, and the slide tried in
// that build (see pinsToSlide). The largest piece of a frame is left out, or nearly every pin
// would be freed.
// Where that finds no pins for a slide, they are looked for once more, in every piece within FAR
// connections of the actuator, from piece to piece but not through the largest piece of a frame. The
// 9396 Helicopter's loading ramp is driven through a link, a rocker and a second link, and is itself
// built of pieces that friction pins hold together: near its actuator are 3 pins, none of them the
// ramp's hinge (p1255).
const NEAR = 1;
const FAR = 6;
function pivotsOfStuckSlides(mech: Mechanism, parts: PlacedPart[], table: ConnectionTable, withFreed: (pins: Set<number>) => Mechanism, solved: Solved | null): { pins: number[]; mech: Mechanism | null } | null {
  const stuck = stuckSlides(mech, parts, table, solved);
  if (!stuck.length) return null;

  // The pieces: each part's piece, by the first part of it (joined through connections that
  // aren't friction pins, within one body; a pin with a hole across its head is one piece with the part
  // it sits in, see Connection.seat: a piece of its own, it cut the 42113's landing gear actuator off
  // from p881, the pin through such a head on which it swings), and how many parts each has.
  const pieceOf = parts.map((_, i) => i);
  const find = (i: number): number => (pieceOf[i] === i ? i : (pieceOf[i] = find(pieceOf[i])));
  for (const c of mech.connections) {
    if ((c.held && !c.seat) || mech.bodyOf[c.male] !== mech.bodyOf[c.female]) continue;
    const [a, b] = [find(c.male), find(c.female)];
    if (a !== b) pieceOf[Math.max(a, b)] = Math.min(a, b);
  }
  const size = new Map<number, number>();
  parts.forEach((_, i) => size.set(find(i), (size.get(find(i)) ?? 0) + 1));
  const frames = new Set(mech.frames ?? [0]);
  const largest = new Map<number, number>();
  parts.forEach((_, i) => {
    const [body, piece] = [mech.bodyOf[i], find(i)];
    if (frames.has(body) && (!largest.has(body) || size.get(piece)! > size.get(largest.get(body)!)!)) largest.set(body, piece);
  });

  // The pieces near each stuck slide, and the friction pins in them.
  const bodies = new Set<number>();
  for (const j of stuck) {
    let front = [j.bodyA, j.bodyB];
    front.forEach((b) => bodies.add(b));
    for (let hop = 0; hop < NEAR; hop++) {
      const next: number[] = [];
      for (const k of mech.joints) {
        if (k === j) continue;
        for (const [from, to] of [[k.bodyA, k.bodyB], [k.bodyB, k.bodyA]]) if (front.includes(from) && !bodies.has(to)) (bodies.add(to), next.push(to));
      }
      front = next;
    }
  }
  const near = new Set<number>();
  for (const c of mech.connections) {
    if (bodies.has(mech.bodyOf[c.male]) || bodies.has(mech.bodyOf[c.female])) (near.add(find(c.male)), near.add(find(c.female)));
  }
  for (const piece of [...near]) if (largest.get(mech.bodyOf[piece]) === piece) near.delete(piece);
  const candidates = new Set<number>();
  for (const c of mech.connections) if (c.held && !c.seat && (near.has(find(c.male)) || near.has(find(c.female)))) candidates.add(pinOf(c));

  const pins = new Set<number>();
  // Adds the pins that let each of the slides slide in the build `tried`; gives the slides with none.
  const search = (of: Joint[], tried: Mechanism) =>
    of.filter((j) => {
      const found = pinsToSlide(tried, j.sliding![0], j.sliding![1], j.from, alongSlide(j));
      for (const pin of found) pins.add(pin);
      return !found.length;
    });
  let [free, tried] = [candidates, candidates.size ? withFreed(candidates) : null];
  const left = tried ? search(stuck, tried) : stuck;
  if (left.length) {
    const reached = new Set(left.flatMap((j) => j.sliding!.map(find)));
    for (let step = 0; step < FAR; step++) {
      const now = new Set(reached);
      for (const c of mech.connections) {
        const [a, b] = [find(c.male), find(c.female)];
        if (now.has(a) || now.has(b)) (reached.add(a), reached.add(b));
      }
      for (const piece of [...reached]) if (largest.get(mech.bodyOf[piece]) === piece) reached.delete(piece);
    }
    const farther = new Set(candidates);
    for (const c of mech.connections) if (c.held && !c.seat && (reached.has(find(c.male)) || reached.has(find(c.female)))) farther.add(pinOf(c));
    if (farther.size > candidates.size) {
      [free, tried] = [farther, withFreed(farther)];
      search(left, tried);
    }
  }
  if (!pins.size) return null;
  // The build tried is the one wanted when every pin freed in it is needed.
  return { pins: [...pins].sort((a, b) => a - b), mech: [...free].every((p) => pins.has(p)) ? tried : null };
}

// The body a motor turns: its output's axle, through the motor's own connection to it, not the
// first motor joint on its case's body, which is another motor's when two motors' cases sit on
// one body (the 42114's L and XL motors). The case's body if the motor turns nothing.
// The part the viewer keeps turning when a part is spun: for an electric motor (role "motor"), a
// part of its output (see motorOutput), the one its connection names, as the function check works
// a motor, so that the two can't differ (decision 152 of 2026-11-17: the 42114's L motor, spun,
// pushed the body it's built into, and the whole truck went back and forth). Any other part, or a
// motor whose output isn't found (motorOutput gives its own body), is itself.
export function motorRunPart(mech: Mechanism, part: number): number {
  if (mech.roles[part] !== 'motor') return part;
  const out = motorOutput(mech, part);
  if (out === mech.bodyOf[part]) return part;
  const c = mech.connections.find((x) => x.motor && (x.male === part || x.female === part) && mech.bodyOf[x.male] !== mech.bodyOf[x.female]);
  return c ? (c.male === part ? c.female : c.male) : mech.bodies[out].parts[0];
}

export function motorOutput(mech: Mechanism, motor: number): number {
  const c = mech.connections.find((x) => x.motor && (x.male === motor || x.female === motor) && mech.bodyOf[x.male] !== mech.bodyOf[x.female]);
  if (c) return mech.bodyOf[c.male === motor ? c.female : c.male];
  const b = mech.bodyOf[motor];
  const j = mech.joints.find((x) => x.motor && (x.bodyA === b || x.bodyB === b));
  return j ? (j.bodyA === b ? j.bodyB : j.bodyA) : b;
}

// The OMR embeds parts that weren't in the LDraw library yet in the model's file, named
// "<set> - <part>.dat" (42116 - 42924.dat). Most are in the library now: such a part is read as
// the library's, if Kinebrick knows nothing of its own name.
export function libraryName(name: string, table: ConnectionTable): string {
  // "42078 - 209b.dat", and the one-space form "42057 -32523p01.dat" (decision 461).
  const part = currentName(/(?: - | -)([^ /][^/]*)$/.exec(name)?.[1] ?? '');
  return !table.parts[name] && part && table.parts[part] ? part : name;
}

// The mechanism, with friction pins treated as rigid or as stiff joints. Each rule is a file in
// src/inference/. They run in this order, in five stages: each stage reads what the ones before
// it found.
//
//   1. Connections   which parts are joined, and how
//   2. Loose parts   what the rules above left attached to nothing
//   3. Bodies        parts fixed to each other move as one
//   4. Joints        how the bodies move against each other
//   5. The rest      gears, couplings, loops, strings and screws between bodies
// The axles given the role "axle" on 2026-11-15, which the frame is still chosen as if they
// were structure (see frameRoles in buildMechanism).
const AXLES_COUNTED_AS_STRUCTURE = new Set(['3737.dat', '23948.dat', '50450.dat', '50451.dat', '60485.dat', '44294.dat', '24316.dat', '87083.dat', '15462.dat', '55013.dat', '59426.dat', '6587.dat']);

// Parts that are a train's or a figure's only on a train layout, and that Technic models use for
// something else: the 50254 Train Wheel Small, eight of which are the rollers of the 42082 Rough
// Terrain Crane's turntable, and a figure's tools, which Technic models carry, or build with, with
// no figure to hold them (the 42082's mallet and spanner, the 42060's shovel and broom, the 8841's
// torches). Where the model has no track they are structure, and the tread data/corrections.ldr
// gives the 50254 is left out.
const ON_TRACK_ONLY = new Set(['50254.dat', '3836.dat', '3837.dat', '3959.dat', '4006.dat', '4349.dat', '4522.dat', '98368.dat']);

// For a probe: told each gear with pins that would be a pin wheel but for its drive reaching no
// selector (see findPinWheels). Not used by the reading itself.
let crankSeen: ((gear: Gear) => void) | undefined;
export function onCrank(f: ((gear: Gear) => void) | undefined) {
  crankSeen = f;
}

// The pneumatic parts' roles that count as structure where the frame is chosen (see frameRoles).
const AIR_STRUCTURE = new Set(['air valve', 'valve lever', 'air cylinder', 'air piston', 'air pump', 'air junction']);

// The loose parts of a detached assembly in the model's file (Erik, 2026-12-12: "truely detached
// assemblies"): each group of loose parts joined to each other whose every part is in a submodel
// none of whose parts is fixed to the model (the 42058's and 42059's ramps). The viewer holds such
// a group still where it meets the ground (findStanding in main.ts); the solver never stands the
// model on it (see Kinematics.settleFooting). The groups are joined by connections and by what
// touches as built (`touches`, with loose parts' touches of each other), as the viewer's pieces
// are. A piece with a part of a submodel that has fixed parts is no such assembly: the 42052's
// crate hangs on the winch's loose hook.
function detachedParts(parts: PlacedPart[], connections: Connection[], loose: number[], touches: Map<number, number[]> | null): number[] {
  const isLoose = new Set(loose);
  const fixedIn = new Set(parts.flatMap((p, i) => (!isLoose.has(i) && p.submodel ? [p.submodel] : [])));
  const leader = new Map(loose.map((i) => [i, i]));
  const find = (i: number): number => {
    while (leader.get(i) !== i) i = leader.get(i)!;
    return i;
  };
  for (const c of connections) if (isLoose.has(c.male) && isLoose.has(c.female)) leader.set(find(c.male), find(c.female));
  // With the loose groups each touches as built, as the viewer makes its pieces: the 42052's crate
  // touches the hook, joined to it by no connection.
  for (const [a, list] of touches ?? []) for (const b of list) if (isLoose.has(a) && isLoose.has(b)) leader.set(find(a), find(b));
  const own = (i: number) => !!parts[i].submodel && !fixedIn.has(parts[i].submodel!);
  const notOwn = new Set(loose.filter((i) => !own(i)).map(find));
  return loose.filter((i) => !notOwn.has(find(i)));
}

// Steps 1 and 2 of a build: the connections, and the loose parts. `keep`: a build with more racks guided
// may start from this one, so what that needs is kept (`had`, see attached.ts).
function attachParts(parts: PlacedPart[], table: ConnectionTable, roleList: Record<string, string>, frictionRigid: boolean, guide: Set<number>, paths: PlacedPath[], freed: Set<number>, touching: Touching | null = null, onGear = new Set<number>(), keep = false) {
  // A path's parts (a chain's links) only show where it runs: they connect to nothing, and
  // move with what's nearest (see decorations), or round their loop (see findLoops).
  // A printed part (3626bp01, 973p19) has its plain part's role (3626b, 973).
  // A pin drawn as the wrong kind has the role of the one it stands for (see readAs).
  const plain = (name: string) => name.replace(/(?:p[0-9a-z]+|pb[0-9a-z]+)\.dat$/, '.dat');
  const roles = parts.map((p) => (p.path ? 'path' : roleList[readAs(p)] ?? roleList[plain(p.name)] ?? (table.stickers?.includes(p.name) ? 'decoration' : 'structure')));
  const offTrack = new Set(roles.includes('rail') ? [] : parts.flatMap((p, i) => (!p.path && ON_TRACK_ONLY.has(p.name) ? [i] : [])));
  for (const i of offTrack) roles[i] = 'structure';
  // The roles the frame is chosen by (see groupIntoBodies): these axles count there as the
  // structure they were read as before they were given the role "axle", and the axles that
  // had it already don't. It is not principled: it is there only so that naming an axle does
  // not move a model's frame (the 42099's is a near tie, 132 structure parts against 127),
  // and it goes when the frame rule is mended. A changeover catch counts as structure too, for
  // the same reason: the 6641 was structure before it had a role, and the 8002 builds its shell
  // of ten of them, so the role alone moved its frame.
  // The pneumatic parts' roles (decision 460) likewise: they were structure before they had them.
  // A pump built of a one-port cylinder's pieces and a spring (the 8851's) is a pump, not a cylinder.
  for (const i of springPumps(parts)) roles[i] = 'air pump';
  const frameRoles = roles.map((r, i) => ((r === 'axle' && AXLES_COUNTED_AS_STRUCTURE.has(plain(parts[i].name).replace(/^.* - /, ''))) || r === 'changeover catch' || AIR_STRUCTURE.has(r) ? 'structure' : r));
  // A part an erratum removed isn't there: no connection points, and never loose.
  const cyls = worldCylinders(parts, table).filter((c) => roles[c.part] !== 'path' && !parts[c.part].removed && !(offTrack.has(c.part) && c.secs.some((s) => s.shape === 'W')));
  // A motor's output, its axle hole or (on the old motors) axle stub, turns in the motor: an axle
  // in it turns, rather than being fixed to the motor and whatever the motor is built into.
  // Before findConnections, which reads it.
  for (const c of cyls) if (roles[c.part] === 'motor' && c.secs.some((s) => s.shape === 'A')) c.turns = true;
  // A pneumatic hose's end gives: a bar in it isn't held, as it is in a stiff tube.
  for (const c of cyls) if (roles[c.part] === 'air hose') c.hose = true;

  // 1. Connections. First the connection points that fit (fits.ts).
  const connections = findConnections(cyls, frictionRigid, freed);
  // A train wheel on a wheel pin (a handcar's) rolls freely: the pin's lip doesn't hold it. (Not
  // a train wheel's tyre on it, both train wheels: the 12V motor's, see splitMotors12V in
  // scripts/train-layouts.ts.)
  for (const c of connections) if (c.held && (roles[c.male] === 'train wheel') !== (roles[c.female] === 'train wheel')) [c.kind, c.held] = ['revolute', false];
  // A monorail car's pin on its wheel chassis lets it turn any way (as a ball joint does): round
  // a curve, and up or down a ramp. At its other end it's clipped to the motor: the clip holds
  // it fast, and swings on the motor (on a ball, see the corrections for 2684).
  for (const c of connections) {
    const role = [roles[c.male], roles[c.female]];
    if (c.kind !== 'revolute' && !c.held) continue;
    if (role.includes('monorail clip')) Object.assign(c, { kind: 'rigid', held: false });
    if (!role.includes('monorail coupling')) continue;
    const middle = c.from.clone().lerp(c.to, 0.5);
    Object.assign(c, { kind: 'ball', from: middle, to: middle.clone(), held: false });
  }
  connections.push(...flexCables(parts, connections));
  connections.push(...throughOutputs(connections));
  // A train track's pieces hold together end to end (nothing else joins them), and the track,
  // the trains' wheels and what's built on them are assemblies of their own, standing apart
  // from each other, never loose (see findLooseParts).
  const track = buildTrack(parts.map((p, i) => (roles[i] === 'rail' ? p : { ...p, name: '' })));
  const rails = track ? track.rails() : findRails(parts, roles);
  connections.push(...railJoins(rails));
  connections.push(...magnetCouplings(parts, roles, cyls, connections));
  const anchors = anchorsOf(roles);
  // Pins and hinges, among the connections found so far.
  // A shock absorber's cylinder or rod (see shockAbsorbers): it swings on its pins.
  const shockNames = new Set(Object.entries(table.shocks ?? {}).flatMap(([cylinder, list]) => [cylinder, ...list.map((s) => s.rod)]));
  fixPins(connections, roles, frictionRigid, freed, new Set(parts.flatMap((p, i) => (shockNames.has(p.name) ? [i] : []))));
  stiffMagnetHinges(connections, roles, frictionRigid, freed);
  slipClutches(connections, roles, frictionRigid, freed);
  shaftJoiners(connections, parts.map((p) => p.name), frictionRigid, freed);
  clutchGears(connections, parts.map((p) => p.name), freed);
  clipPins(connections, roles, frictionRigid, freed);
  // Parts held by more than their connection points say.
  connections.push(...platesOnEdge(cyls));
  connections.push(...onFourStuds(cyls));
  // onTiles and guidedRacks take only parts still loose, so they come after the rules that
  // attach parts; guidedPistons slides a piston against a part it isn't connected to.
  connections.push(...onTiles(roles, cyls, connections));
  connections.push(...inGrooves(parts, cyls, table));
  // The connections as they are here and before hungOnSliders, for a build with more racks guided that
  // may start from this one (see guidesNow): only a model with a rack has one.
  const racks = keep && cyls.some((c) => c.face);
  const beforeGuides = new Set(racks ? connections : []);
  const before = racks ? copyOf(connections) : [];
  const guides = guidedRacks(parts.length, cyls, connections, guide, onGear);
  connections.push(...guides);
  connections.push(...guidedRings(parts.length, cyls, connections));
  // Pneumatics (decision 460): the air lines, read before the hoses are placed on what they ride
  // with (see findAirLines): a hose on a port with its port's part, here; a hose on no port with
  // the frame, once the frame is known (below), and never loose meanwhile.
  // A piston slides in its cylinder, as far as its stroke (decision 512, B2a): read first, so that a
  // line's cylinder knows its own piston.
  const airPairs = airCylinders(parts, connections);
  const air = findAirLines(parts, roles, roleList, table, cyls, paths, new Map(airPairs.map((a) => [a.cylinder, a.piston])));
  const toFrame = new Set([...air.rides].flatMap(([i, on]) => (on < 0 ? [i] : [])));
  const findLoose = (n: number, conns: Connection[], anchors: Set<number>) => findLooseParts(n, conns, anchors, !rails.length).filter((i) => !toFrame.has(i));
  // A shock absorber's coil rides with its rod (see coilsOnRods), not with what is nearest it.
  const shocks = shockAbsorbers(parts, table, (name) => libraryName(name, table));
  const coils = coilsOnRods(parts, shocks, (name) => libraryName(name, table));
  connections.push(...decorations(parts, roles, cyls, connections, new Map([...air.rides, ...coils]), rails));
  for (const [coil, rod] of coils) {
    if (roles[coil] === 'decoration') continue; // connected by decorations
    const from = new Vector3().setFromMatrixPosition(parts[coil].matrix);
    connections.push({ male: coil, female: rod, kind: 'rigid', from, to: from.clone() });
  }
  // Each air junction rides with the part at the other end of the hose that leads back toward
  // its valve's outlet (decision 513, applied by decision 558): a T-piece hangs on its hoses, and
  // would otherwise ride, as a loose part, with whatever is nearest. Only a junction that nothing
  // but hoses (their tubes, caps and paths) holds: one pinned to a brick stays, and so does one
  // held to a brick through its hoses' caps and paths (the 8110's p2318, held so in its crane
  // subframe, which a ride to the truck's distribution block would make one with the truck).
  const hoseRoles = ['air hose', 'decoration', 'path'];
  const heldByStructure = (junction: number) => {
    const seen = new Set([junction]);
    const todo = [junction];
    while (todo.length) {
      const at = todo.pop()!;
      for (const c of connections) {
        if ((c.kind !== 'rigid' && c.kind !== 'stud') || (c.male !== at && c.female !== at)) continue;
        const other = c.male === at ? c.female : c.male;
        if (seen.has(other) || roles[other] === 'air junction') continue;
        if (!hoseRoles.includes(roles[other])) return true;
        seen.add(other);
        todo.push(other);
      }
    }
    return false;
  };
  for (const [junction, on] of air.junctionRides) {
    const held = connections.some((c) => (c.male === junction || c.female === junction) && !hoseRoles.includes(roles[c.male === junction ? c.female : c.male])) || heldByStructure(junction);
    if (held || on === junction) continue;
    const at = new Vector3().setFromMatrixPosition(parts[junction].matrix);
    connections.push({ male: junction, female: on, kind: 'rigid', from: at, to: at.clone() });
  }
  connections.push(...guidedPistons(parts, roles, cyls, connections));
  connections.push(...shocks, ...squareRodsInBores(cyls, shocks));
  // After the slides above: a group hung by one hinge on a slider, kept in line by its guide.
  const found = new Set<Connection>([...beforeGuides, ...guides]);
  const after = racks ? copyOf(connections.filter((c) => !found.has(c))) : [];
  const hung = hungOnSliders(parts.length, frameRoles, cyls, connections);
  connections.push(...hung);
  // linearActuators, universalJoints and groovedBalls replace connections already found.
  const actuators = linearActuators(parts, connections);
  connections.push(...bushGrips(roles, cyls));
  connections.push(...toothedBushes(roles, cyls));
  const joined = [...universalJoints(parts, roles, cyls, connections), ...groovedBalls(parts, roles, cyls, connections)];
  lockedJoints(parts.length, connections, joined);
  // Last of the connections: what no rule above joined, and a person has (see joins.ts).
  connections.push(...joinedByHand(parts, connections));

  // 2. Loose parts. Second chances first, for parts no rule above attached (looseFits leaves a
  // universal joint's cross the arms universalJoints left it).
  connections.push(...bushesOnFourStuds(roles, cyls, connections));
  connections.push(...onAxleTips(roles, cyls, connections));
  connections.push(...tyresOnBushes(roles, cyls, connections));
  connections.push(...looseFits(roles, cyls, connections, frictionRigid, freed));
  // A loose group that clasps a beam slides along it; and then a rack still loose on the teeth of a
  // gear the group carries slides past that gear (the 42076's crane), as guidedRacks has it above.
  const clasps = onBeams(roles, cyls, connections, () => groupIntoBodies(parts.length, frameRoles, connections));
  if (clasps.length) {
    connections.push(...clasps);
    connections.push(...guidedRacks(parts.length, cyls, connections, new Set(), onGear));
  }
  // Loose parts hanging on a string, or hooked to a chain, are held by it; the rest ride along
  // with what's nearest.
  // A second model in the file stands on its own, never loose (see secondModels).
  const figures = figureSubmodels(parts, roles);
  const { models, carried: carriedGroups, accessories, missedJoints } = secondModels(parts, roles, connections, findLoose(parts.length, connections, anchors), figures, new Set(cyls.filter((c) => c.secs.some((s) => s.shape === 'T')).map((c) => c.part)), cyls);
  for (const model of models) for (const i of model) anchors.add(i);
  // Ropes drawn with no wind round a drum (decision 466): read from where their ends lie, which
  // the parts' shapes say (see ropes.ts); without them (a caller with no shapes), as before.
  const shapes = touching?.shapes ?? null;
  const ropes = shapes ? ropesOf(paths, roleList) : [];
  // Whether a rope's end lies at a drum, for hangingParts, which is asked before the bodies are:
  // by the bodies and joints of the connections so far (what a drum is made of is attached by
  // then), as findStrings asks it again of the bodies at the end.
  const early = ropes.length ? groupIntoBodies(parts.length, frameRoles, connections) : [];
  const earlyJoints = ropes.length ? findJoints(connections, early) : [];
  const atDrum = (end: Vector3, next: Vector3, rope: Rope) => drumAt(end, next, rope, parts, early, earlyJoints, cyls, shapes!, new Set());
  // The parts of each early body, worked out once for each body asked: hangingParts asks for a
  // drum's parts once for every candidate guide of every point of its rope (in guidesOf), and the
  // set was built afresh, over every part, each time (4.2 s of the 42110's 5.4 s of reading).
  const drumPartsKept = new Map<number, Set<number>>();
  const drumParts = (body: number) => {
    let set = drumPartsKept.get(body);
    if (!set) drumPartsKept.set(body, (set = new Set(early.flatMap((b, i) => (b === body ? [i] : [])))));
    return set;
  };
  // The loose parts, worked out once for the three questions below: none of them changes the
  // connections, the anchors or the list (it was worked out three times over).
  const looseNow = findLoose(parts.length, connections, anchors);
  const hanging = hangingParts(parts, connections, looseNow, paths, ropes, shapes, atDrum, cyls, drumParts);
  const hooked = hookedParts(cyls, connections, looseNow, paths);
  // (On a layout, a part joined to a car only by its magnet's coupling to the next car, a buffer
  // beam the file places off its car, is loose: it rides along with its own car.)
  const uncoupled = rails.length ? connections.filter((c) => !(roles[c.male] === 'magnet' && roles[c.female] === 'magnet')) : connections;
  const riding = (rails.length ? findLoose(parts.length, uncoupled, anchors) : looseNow).filter((i) => !hanging.has(i) && !hooked.has(i));
  // On a train layout, what stands on the table beside the track (a platform, with the figures
  // on it) is scenery, not loose: it rides along with the track, never with a train that happens
  // to stand beside it. A few parts on their own are loose as ever, and ride along with what's
  // nearest, as elsewhere.
  // Nor is what a figure holds or stands with (see figureSubmodels).
  // (Two cars' loose bits, coupled by their magnets, aren't one group either: each is its own car's.)
  const trainSubmodels = new Set(parts.flatMap((p, i) => (p.submodel && ['train wheel', 'train motor'].includes(roles[i]) ? [p.submodel] : [])));
  let loose = (rails.length ? smallGroups(parts.length, uncoupled, riding, track ? track.head() - ABOVE_RAILS : undefined, parts, trainSubmodels) : riding).filter((i) => !figures.has(parts[i].submodel ?? ''));
  const scenery = new Set(riding.filter((i) => !loose.includes(i)));
  // What stands on a train rides with it (see loads): scenery, or a loose group not of a train's
  // own submodel (a container on a monorail car, too high above the rails to be scenery).
  if (track) {
    const loadable = new Set([...scenery, ...loose.filter((i) => !trainSubmodels.has(parts[i].submodel ?? ''))]);
    const before = new Set(loadable);
    connections.push(...loads(parts, roles, cyls, uncoupled, loadable));
    for (const i of before) if (!loadable.has(i)) scenery.delete(i);
    loose = loose.filter((i) => !before.has(i) || loadable.has(i));
  }
  // What the loose parts touch as built (decision 259): asked here, where they are known.
  const touches = touching && loose.length ? touching(parts.map((p) => p.matrix), loose, true) : null;
  // On a train layout neither a train wheel nor a rail carries what touches it: a wheel turns
  // under its car (the 7722's buffers touch their wagon's wheels as built, and turned with them
  // into the wagon), and a train stands on the rails (the 10277's drive belts touch them).
  if (touches && track) for (const [i, list] of touches) touches.set(i, list.filter((p) => roles[p] !== 'train wheel' && roles[p] !== 'rail'));
  // The bodies so far, to tell whether what a loose group touches is all of one body, and which body
  // of a loose group is its largest.
  const bodiesSoFar = loose.length ? groupIntoBodies(parts.length, frameRoles, connections) : null;
  // (On a train layout, without the magnet couplings: see uncoupled.)
  const welds = rideAlong(parts, cyls, uncoupled, loose, undefined, carriedGroups, touches, bodiesSoFar, rails.length ? new Set(rails.map((r) => r.part)) : undefined, rails.length ? new Set(roles.flatMap((r, i) => (r === 'train wheel' ? [i] : []))) : undefined);
  connections.push(...welds);
  // A loose group that rides on a part hanging on a string hangs with it, and isn't loose (the
  // orchestrator's ruling of 18 December 2026). The 42092 Rescue Helicopter and the 42052 Heavy Lift
  // Helicopter thread a small steering wheel on the winch's string and tie the hook under it; the
  // file's rope ends at the wheel, so the wheel is what hangs (see hangingParts), and the hook, joined
  // to nothing, rode on the wheel as a loose part: it moved with it, but a function that named it
  // was counted as naming a loose part. A group: loose parts joined to each other. They are kept
  // apart (Mechanism.riding), as they still never stop a motion: the 42038 Arctic Truck's barrel
  // under its hook, no longer loose, stopped the crane's slew after 0.37 rad against a pin of the
  // truck, where a load that hangs on a string is pushed aside.
  const ridingOnHung: number[] = [];
  {
    const isLoose = new Set(loose);
    const leader = new Map(loose.map((i) => [i, i]));
    const find = (i: number): number => {
      while (leader.get(i) !== i) i = leader.get(i)!;
      return i;
    };
    for (const c of connections) if (isLoose.has(c.male) && isLoose.has(c.female)) leader.set(find(c.male), find(c.female));
    const riders = new Set(welds.filter((w) => isLoose.has(w.male) && hanging.has(w.female)).map((w) => find(w.male)));
    for (let i = loose.length - 1; i >= 0; i--) {
      if (!riders.has(find(loose[i]))) continue;
      hanging.add(loose[i]);
      ridingOnHung.unshift(loose[i]);
      loose.splice(i, 1);
    }
  }
  // A carried model rides along as loose parts do, but isn't loose: where it is welded.
  const carried = carriedGroups.map((group) => {
    const own = new Set(group);
    const weldedTo = [...new Set(welds.flatMap((c) => (own.has(c.male) && !own.has(c.female) ? [c.female] : own.has(c.female) && !own.has(c.male) ? [c.male] : [])))].sort((a, b) => a - b);
    return { parts: group, weldedTo };
  });
  const carriedParts = new Set(carriedGroups.flat());
  for (let i = loose.length - 1; i >= 0; i--) if (carriedParts.has(loose[i])) loose.splice(i, 1);
  if (scenery.size) connections.push(...rideAlong(parts, cyls, uncoupled, [...scenery], new Set(rails.map((r) => r.part))));
  // Where the guides stand among the connections: after what was found before them and is still there
  // (a rule may take a connection out, and puts new ones at the end). A train layout is built anew: its
  // couplings, scenery and loads come in between.
  const guidesAt = connections.filter((c) => beforeGuides.has(c)).length;
  const had: BeforeGuides | null = racks && !track && !clasps.length && guides.every((c, i) => connections[guidesAt + i] === c) ? { before, guides: copyOf(guides), after, hung: copyOf(hung) } : null;
  return { roles, frameRoles, cyls, connections, rails, airPairs, air, toFrame, actuators, joined, clasps, models, carried, accessories, missedJoints, shapes, ropes, hanging, hooked, loose, ridingOnHung, track, guidesAt, had };
}

// The last build made with no rack guided beyond the loose ones, up to its bodies, for a build of the same
// model with more racks guided (see attached): with the friction pins as they were read in it.
interface KeptBuild {
  frictionRigid?: boolean;
  freed?: string;
  attached?: ReturnType<typeof attachParts>;
}

// Steps 1 and 2 of a build (see buildMechanism), or a copy of the last build's where only racks' guides
// are to come in: every connection, and what the loose parts are.
function attached(parts: PlacedPart[], table: ConnectionTable, roleList: Record<string, string>, frictionRigid: boolean, guide: Set<number>, paths: PlacedPath[], freed: Set<number>, touching: Touching | null, onGear: Set<number>, kept: KeptBuild | null): ReturnType<typeof attachParts> {
  const pins = [...freed].sort((a, b) => a - b).join(',');
  // The parts and the paths are the same in every build of a reading, and the shapes are only read.
  const copied = (a: ReturnType<typeof attachParts>) => copyOf(a, [...parts, ...paths, ...(a.shapes ? [a.shapes] : [])]);
  if (guide.size || onGear.size) {
    const last = kept?.frictionRigid === frictionRigid && kept.freed === pins ? kept.attached : undefined;
    const guides = last?.had ? guidesNow(last.had, parts.length, last.frameRoles, last.cyls, guide, onGear) : null;
    if (last && guides) {
      const a = copied(last);
      const before = a.connections.splice(a.guidesAt, last.had!.guides.length);
      a.connections.splice(a.guidesAt, 0, ...guides.map((c) => before.find((b) => b.male === c.male) ?? c));
      return a;
    }
    return attachParts(parts, table, roleList, frictionRigid, guide, paths, freed, touching, onGear);
  }
  const a = attachParts(parts, table, roleList, frictionRigid, guide, paths, freed, touching, onGear, kept !== null);
  if (kept) Object.assign(kept, { frictionRigid, freed: pins, attached: a.had ? copied(a) : undefined });
  return a;
}

function buildMechanism(parts: PlacedPart[], table: ConnectionTable, roleList: Record<string, string>, frictionRigid: boolean, guide: Set<number>, paths: PlacedPath[], freed: Set<number>, slid = new Set<number>(), touching: Touching | null = null, onGear = new Set<number>(), kept: KeptBuild | null = null, built: Set<string> | null = null): Mechanism {
  const { roles, frameRoles, cyls, connections, rails, airPairs, air, toFrame, actuators, joined, clasps, models, carried, accessories, missedJoints, shapes, ropes, hanging, hooked, loose, ridingOnHung, track } = attached(parts, table, roleList, frictionRigid, guide, paths, freed, touching, onGear, kept);

  // Parts that only a pin at the end of a driven shaft carries go round with it: read of the bodies as
  // they would be without, so after every connection is found.
  heldOnShafts(parts.map((p) => p.name), cyls, connections, (c) => groupIntoBodies(parts.length, frameRoles, c, new Set(models.flat()), parts.map((p) => p.matrix.elements[13])), frictionRigid, freed);

  // 3. Bodies, from every connection above: first, a part riding on parallel axles that a
  // linkage slides along them, which two hinges would otherwise hold fast.
  slidingOnParallelAxles(roles, frameRoles, cyls, connections, parts.length);
  // And a beam hung on ball joints, which the track it lies in keeps straight.
  connections.push(...beamsInTracks(parts.length, frameRoles, cyls, connections));
  // Then the slides asked for (see slidesAsked), for the same reason.
  const asked = slidesAsked(parts.map((p) => p.name), roles, cyls, connections, slid, parts.map((p) => new Vector3().setFromMatrixPosition(p.matrix)));
  // The links of a track placed link by link (see chainPaths in ldr.ts) were structure, joined to
  // what they lie on, before they were read as a track, and the frame was chosen with them. So that
  // reading the track does not move a model's frame (the 9391 Crawler Crane's would go from its
  // undercarriage, whose structure is mostly its links, to its upper works, whose turntable then
  // can't turn against it), the frame is chosen as it was: from the bodies the model makes with its
  // links read as parts, by a part of it that isn't a link. As for the axles above, it goes when the
  // frame rule is mended.
  let framePart = -1;
  if (parts.some((p) => p.path?.byHand && p.path.halfWidth)) {
    const asParts = parts.map((p) => (p.path?.byHand && p.path.halfWidth ? { ...p, path: undefined } : p));
    const before = buildMechanism(asParts, table, roleList, frictionRigid, guide, paths.filter((p) => !(p.byHand && p.halfWidth)), freed, slid, touching, onGear, null, built);
    framePart = before.bodyOf.findIndex((b, i) => b === 0 && roles[i] !== 'path' && !parts[i].removed);
  }
  // The hoses on no port, with a part of the frame as the rest make it.
  if (toFrame.size) {
    const before = groupIntoBodies(parts.length, frameRoles, connections, new Set(models.flat()), parts.map((p) => p.matrix.elements[13]), framePart);
    const frame = before.findIndex((b, i) => b === 0 && !toFrame.has(i));
    for (const i of toFrame) {
      const at = new Vector3().setFromMatrixPosition(parts[i].matrix);
      connections.push({ male: i, female: frame, kind: 'rigid', from: at, to: at.clone() });
    }
  }
  // A valve's lever keeps the place it is left in (decision 558, see holdLevers).
  holdLevers(parts, connections);
  const bodyOf = groupIntoBodies(parts.length, frameRoles, connections, new Set(models.flat()), parts.map((p) => p.matrix.elements[13]), framePart);
  // slidingOnAxles, racksOnAxles and restingParts read the bodies, and turn connections into slides, so they
  // come before the joints are found.
  connections.push(...slidingOnAxles(parts, roles, cyls, connections, bodyOf));
  racksOnAxles(roles, cyls, connections, bodyOf);
  slidersOnRods(roles, cyls, connections, bodyOf);
  // Named as before the pneumatic parts had roles: a model with no air line keeps its labels.
  const bodies = nameBodies(bodyOf, roles.map((r) => (AIR_STRUCTURE.has(r) ? 'structure' : r)));
  const rests = restingParts(parts, roles, cyls, connections, bodyOf);

  // Everything is joined: the points where bodies meet, with the file's rounded turns made exact.
  measureExactly(parts, table, cyls, connections, joined, bodyOf);

  // 4. Joints, then put on one line where built a hair out of it.
  dropTileSlidesBesideHinges(connections, bodyOf);
  const joints = withoutSlidesOnCouplers(findJoints(connections, bodyOf));
  // A rod drawn a little short of the pin it pushes is joined to it (see rodPins).
  const rodPinned = rodPins(cyls, connections, bodyOf, joints);
  if (rodPinned.length) {
    connections.push(...rodPinned);
    joints.push(...findJoints(rodPinned, bodyOf));
  }
  // A brace whose free hole misses its pin by a hair is joined to it (see bracePins).
  const bracePinned = bracePins(cyls, connections, bodyOf, joints);
  if (bracePinned.length) {
    connections.push(...bracePinned);
    joints.push(...findJoints(bracePinned, bodyOf));
  }
  // Directions first (parallel, then square), then places: lineUpAxles asks for parallel axes.
  straighten(joints, parts);
  lineUpAxles(joints);
  lineUpTurningSlides(joints);
  lineUpBalls(joints);

  // 5. The rest, between bodies.
  const biggest = (model: number[]) => {
    const count = new Map<number, number>();
    for (const i of model) count.set(bodyOf[i], (count.get(bodyOf[i]) ?? 0) + 1);
    return [...count].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
  };
  const frames = [0, ...models.map(biggest)];
  const treads = findTreads(cyls, bodyOf, roles);
  // Before the rail wheels' middles are taken from them.
  moveExactly(parts, joints, treads);
  const riders = rails.length ? findRiders(treads, roles) : [];
  if (rails.length) riders.splice(0, riders.length, ...outermostRiders([...riders, ...wheelPairs(treads, riders, roles)], joints));
  const gears = findGears(cyls, bodyOf);
  markMeshes(parts, gears);
  const allMeshes = findMeshes(gears, built);
  const differentials = findDifferentials(allMeshes, gears, joints, roles, bodyOf);
  const meshes = satelliteMeshesKept(allMeshes, gears, joints, roles, bodyOf);
  stiffBearings(parts.map((p) => p.name), connections, joints, gears, meshes, bodyOf);
  // After lineUpBalls: dropBallsInBearings and findCouplings find a nudged ball's joint where
  // lineUpBalls has put it.
  dropBallsInBearings(joints, joined, roles, bodyOf);
  const couplings = findCouplings(joined, joints, parts, roles, bodyOf);
  plungingShafts(couplings, joined, joints, connections, cyls, roles, bodyOf, frames);
  couplings.push(...crankWebs(joints));
  couplings.push(...reductions(parts, table, bodyOf, (name) => libraryName(name, table)));
  const loops = findLoops(parts, roles, bodyOf, joints, table, paths);
  // What's hooked to a chain it can't slide along is loose after all (it rides along with nothing).
  loose.push(...chainHooks(parts, bodyOf, joints, loops, hooked));
  loose.sort((a, b) => a - b);
  // A removed part rides along with what's nearest, as a loose part does, but isn't loose: it isn't there.
  for (let k = loose.length - 1; k >= 0; k--) if (parts[loose[k]].removed) loose.splice(k, 1);
  const detached = detachedParts(parts, connections, loose, touching ? touching(parts.map((p) => p.matrix), loose, true) : null);
  treads.push(...trackTreads(loops, parts, joints));
  // After chainHooks, as a string reads which parts are loose.
  const strings = stringsWithSlides(joints, (read) => findStrings(parts, roles, bodyOf, read, paths, hanging, loose, ropes, cyls, shapes));
  const cables = bentCables(parts, paths, cyls, bodyOf);
  letGoOnStrings(strings, clasps, bodyOf, joints);
  const screws = [...actuatorScrews(actuators, bodyOf), ...wormRacks(gears)];
  const centers = bodyCenters(bodies, parts);
  const steppers = findSteppers(gears, meshes, joints, frames, (i) => libraryName(parts[i].name, table).replace(/^.* - /, ''));
  const baseName = (i: number) => libraryName(parts[i].name, table).replace(/^.* - /, '');
  // A body that carries a changeover catch, rotary or swinging (see findCatches in shift.ts).
  const selectors = parts.flatMap((_, i) => (baseName(i) === '35188.dat' || roles[i] === 'changeover catch' ? [i] : []));
  const selects = (body: number) => selectors.some((i) => bodyOf[i] === body);
  const pinWheels = findPinWheels(gears, meshes, couplings, joints, frames, (body) => bodies[body].parts.map(baseName), (lobe, wheel) => connections.some((c) => bodyOf[c.male] === lobe && bodyOf[c.female] === wheel), selects, crankSeen);
  const balls = cyls.filter((c) => c.gender === 'M' && c.secs.length === 1 && c.secs[0].shape === 'O').map((c) => ({ body: bodyOf[c.part], at: c.start.clone().addScaledVector(c.dir, c.secs[0].length / 2), radius: c.secs[0].radius }));
  const pieces = (body: number) => cyls.filter((c) => bodyOf[c.part] === body).map((c): [Vector3, Vector3] => [c.start.clone(), c.start.clone().addScaledVector(c.dir, c.secs.reduce((sum, x) => sum + x.length, 0))]);
  const kickers = findKickers(gears, meshes, joints, frames, balls, pieces, (i) => libraryName(parts[i].name, table).replace(/^.* - /, ''), MESH_TOLERANCE);
  // The models drawn touching another model of their file, or a thing standing apart in it (see
  // accessories), as built (decision 430): that is their support (the 42058 Stunt Bike's ramp, the
  // 42062 Container Yard's base plate for its reach stacker), so they aren't settled onto their own
  // treads (see Kinematics.settleFooting). By what touches as built (see touchingFrom).
  const drawnOn: number[] = [];
  const others = [...models, ...accessories];
  if (touching && others.length) {
    const inGroup = new Map<number, number>();
    others.forEach((g, k) => g.forEach((i) => inGroup.set(i, k + 1)));
    const main = parts.map((_, i) => i).filter((i) => !inGroup.has(i) && !loose.includes(i));
    const groups = [main, ...models];
    const matrices = parts.map((p) => p.matrix);
    groups.forEach((g, k) => {
      const meets = touching(matrices, g);
      const own = k === 0 ? 0 : k;
      if ([...meets.values()].some((with_) => with_.some((j) => (inGroup.get(j) ?? 0) !== own && !loose.includes(j)))) drawnOn.push(frames[k]);
    });
  }
  // A valve's lever stops at its down and up places and is left in one of its three (see leverStops).
  leverStops(parts, bodyOf, joints);
  moveExactly(parts, joints, gears);
  const sliders = findSliders(parts, baseName, bodyOf);
  // Found only for the last of a reading's builds (see infer).
  const mayCatch = () => mayBeCaught(parts, cyls, bodyOf, joints, loose);
  return { roles, bodyOf, bodies, joints, connections, treads, ...(sliders.length ? { sliders } : {}), gears, meshes, ...(onGear.size ? { racksOnGear: [...onGear] } : {}), ...(differentials.length ? { differentials } : {}), ...(selectors.length ? { selectors } : {}), loose, ...(ridingOnHung.length ? { riding: ridingOnHung } : {}), ...(detached.length ? { detached } : {}), frames, frameParts: models, ...(drawnOn.length ? { drawnOn } : {}), carried, accessories, missedJoints, couplings, loops, strings, ...(cables.length ? { cables } : {}), screws, rests, mayCatch, centers, ...(steppers.length ? { steppers } : {}), ...(air.lines.length ? { airLines: air.lines } : {}), ...(airPairs.length ? { airCylinders: airPairs.map((a) => ({ cylinder: a.cylinder, piston: a.piston, ...(a.past ? { past: a.past } : {}) })) } : {}), ...(air.misses.length ? { airMisses: air.misses } : {}), ...(air.traces.length ? { airTraces: air.traces } : {}), ...(air.junctionRides.size ? { junctionRides: [...air.junctionRides] } : {}), ...(air.gates.length ? { airGates: air.gates } : {}), ...(air.sources.length ? { airSources: air.sources } : {}), ...(pinWheels.length ? { pinWheels } : {}), ...(kickers.length ? { kickers } : {}), ...(rails.length ? { rails, riders } : {}), ...(track ? { track } : {}), ...(slid.size ? { slid: asked.slid, ...(asked.pulled.length ? { pulled: asked.pulled } : {}), slideWhy: Object.fromEntries(asked.why) } : {}) };
}
