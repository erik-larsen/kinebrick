// The feel of a drag, in the viewer only (decision 632, stage 3 of docs/speed-and-feel.md): pure
// functions of time and angle, called by src/interaction.ts. Nothing here moves the mechanism:
// every motion is still made of the solver's own steps (Kinematics.turnJoint, pushStep), so every
// pose is one the mechanism allows. On since decision 695 (option=plain turns it off); off under the browser's reduced-motion
// setting, and for the drag scripts and the viewer's sweep, so that no stored verdict changes.
//
//   the pull     the turn a drag owes follows the pointer through a short lag (PULL_LAG), so a
//                jittery pointer gives a steady turn
//   the coast    let go, a turned or pushed part keeps going at the speed it had over the last
//                RELEASE_WINDOW, and slows to rest over a time set by the kind of part
//   the ramp     a part kept turning (Ctrl-click) comes up to speed over MOTOR_RAMP, and runs down
//                over the same when stopped

// How far back the speed at release is taken from, in seconds: the joint's own turn over this
// time, not the pointer's last move, which jitters.
export const RELEASE_WINDOW = 0.1;

// A coast is at rest once its speed falls below this fraction of where it began, or below
// REST_SPEED: the decay times below are the time to reach that.
export const REST_FRACTION = 0.02;
// Radians (or LDU) a second below which a coast is at rest, whatever it began at.
export const REST_SPEED = 0.05;

// The time to rest, in seconds, for each kind of coast (stage 3's point 2):
//   'ended'   a part with ends of travel (a door, a lid, a lever), or one whose friction pins were
//             freed: settles in a fifth of a second
//   'endless' a part that turns without end with nothing geared to it (a lifted wheel, a
//             propeller): runs down over seconds
//   'train'   a part that turns a train of gears: between the two
export const REST_TIME = { ended: 0.2, endless: 4, train: 1 } as const;
export type CoastKind = keyof typeof REST_TIME;

// The pull's lag, in seconds: the time constant over which the turn owed closes on the pointer.
// At 60 frames a second it closes 57% of the gap each frame: still held, not towed. The constant
// most in need of Erik's eye.
export const PULL_LAG = 0.02;

// The time a part kept turning takes to come up to speed, or to run down, in seconds.
export const MOTOR_RAMP = 0.3;

// A coast's time constant (seconds) for a time to rest: its speed falls by e each this long.
export function decayConstant(restTime: number): number {
  return restTime / Math.log(1 / REST_FRACTION);
}

// The speed at release, in radians (or LDU) a second: the turn over the last RELEASE_WINDOW of
// `samples` (each a time in seconds and the joint's angle then, oldest first), up to `now`. Zero
// with fewer than two samples in that window, or none of them moving.
export function releaseSpeed(samples: { t: number; at: number }[], now: number, window = RELEASE_WINDOW): number {
  const recent = samples.filter((s) => s.t >= now - window && s.t <= now);
  if (recent.length < 2) return 0;
  const first = recent[0];
  const last = recent[recent.length - 1];
  const dt = last.t - first.t;
  return dt > 0 ? (last.at - first.at) / dt : 0;
}

// One frame of a coast: how far the part goes in `dt` seconds at `speed`, decaying over
// `restTime`, and its speed after. The decay is exact (the speed's integral), so a coast goes as
// far in big frames as in small ones. A speed below REST_SPEED is rest: 0, and nothing more.
// `floor` is the speed below which it is at rest: REST_SPEED unless restFloor gives it.
export function coastStep(speed: number, dt: number, restTime: number, floor = REST_SPEED): { turn: number; speed: number } {
  if (Math.abs(speed) < floor || dt <= 0) return { turn: 0, speed: Math.abs(speed) < floor ? 0 : speed };
  const tau = decayConstant(restTime);
  const fall = Math.exp(-dt / tau);
  const after = speed * fall;
  return { turn: speed * tau * (1 - fall), speed: Math.abs(after) < floor ? 0 : after };
}

// The speed below which a coast begun at `speed` is at rest: REST_FRACTION of it, so that it rests
// in its kind's REST_TIME whatever its speed, and never below `least` (REST_SPEED for a turn in
// radians; a push, in pixels a second, gives its own).
export function restFloor(speed: number, least = REST_SPEED): number {
  return Math.max(least, REST_FRACTION * Math.abs(speed));
}

// How far a coast goes in all from `speed` to rest: what coastStep's turns add up to.
export function coastDistance(speed: number, restTime: number): number {
  return Math.abs(speed) < REST_SPEED ? 0 : speed * decayConstant(restTime) * (1 - REST_SPEED / Math.abs(speed));
}

// One frame of the pull: of the turn `owed` (radians, or LDU), the share to work this frame of
// `dt` seconds. All of it once it's tiny, so the part comes to the pointer and stops there.
export function pullShare(owed: number, dt: number, lag = PULL_LAG): number {
  if (Math.abs(owed) < 1e-6) return owed;
  return owed * (1 - Math.exp(-Math.max(dt, 0) / lag));
}

// One frame of a motor's ramp: its speed after `dt` seconds, moving from `speed` toward `target`
// at `full / ramp` a second, where `full` is the motor's speed when running: so it comes up to
// speed, or runs down to nothing, in `ramp` seconds.
export function rampSpeed(speed: number, target: number, dt: number, full: number, ramp = MOTOR_RAMP): number {
  const most = ramp > 0 ? (Math.abs(full) / ramp) * Math.max(dt, 0) : Infinity;
  const gap = target - speed;
  return Math.abs(gap) <= most ? target : speed + Math.sign(gap) * most;
}

// What a release already means, so no coast (stage 3's point 3).
export interface Release {
  places: boolean; // a lever with places, which clicks into the nearest
  steps: boolean; // a stepper or a pawl, whose wheels go to their nearest step
  shifts: boolean; // a ring or stick that clicks into set places, or a catch that shifts a ring
  locks: boolean; // a worm or screw that the drag holds locked
  atEnd: boolean; // the drag ended at an end of travel
}

export function coasts(r: Release): boolean {
  return !(r.places || r.steps || r.shifts || r.locks || r.atEnd);
}

// Which kind of coast a release gets (see REST_TIME): a part whose friction pins were freed has
// its ends; else one that moves other bodies on joints of their own (a train of gears, a linkage)
// runs down between; else one that turns without end runs long; else it has ends.
export function coastKind(k: { freed: boolean; geared: boolean; endless: boolean }): CoastKind {
  if (k.freed) return 'ended';
  if (k.geared) return 'train';
  return k.endless ? 'endless' : 'ended';
}

// The roles (data/roles.json) of parts that turn without end, as scripts/endless.ts has them, less
// the axle (a door's hinge axle is often fixed in the door): a body holding one of these turns
// without end.
export const ENDLESS_ROLES = new Set(['tyre', 'rim', 'gear', 'differential', 'crankshaft', 'worm', 'train wheel']);
