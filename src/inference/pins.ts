// Pins: which of the parts a pin joins it turns with, and a friction pin's stiffness.

import { Line3, Vector3 } from 'three';
import type { Connection } from '../mechanism.ts';
import { turnsStiffly } from './fits.ts';

// Pins with friction that the reading takes as turning freely: the axle pins with friction (the
// 43093's role was tried and left out, with the 32054's: see docs/plan.md, the entries on "the
// 43093's role"), their long forms, the half pin, and the two connectors with four friction pins.
// Weight does not turn a part on one (see unreadFrictionJoints in src/weigh.ts), and a part that one
// carries at the end of a driven shaft goes with it (see heldOnShafts in drivenPins.ts).
// The second row: ten parts whose shapes have friction ribs. Do not move them to the role "friction pin"
// as they stand. With it no function of 72 sets checked got better and five got worse. Two of the five
// come back where a drag holds the loose pins; the other three each have a cause that is not the pins'
// and has to be mended first (27 December 2026):
// - the 42021's function 3 (springs): the 15461 has two pins side by side, and fixPins below locks a
//   friction pin for good to one of the parts it joins, so its link could never be freed;
// - the 42122's function 1 (steering): the 44874 p68 bears the steering shaft and must turn a little,
//   and the search for pins to free names p36, which does not help;
// - the 42099's function 1 (front motor): the two halves of its chassis have nearly the same number of
//   structure parts, and the 87082s tie enough to the rear half to make it the frame.
// tests/friction-lists.test.ts names a part of our sets that has ribs and is on neither list.
export const UNREAD_FRICTION = [
  '43093', '11214', '18651', '89678', '32054', '65304', '55615', '48989',
  '87082', '32138', '15461', '44874', '65489', '32069', '15092', '65098', '49130', '41680',
];

// A pin joins two parts through round holes, and both turn on it. Which of them the pin turns
// with doesn't matter, so it's locked to one (the one it goes furthest into, or the first in
// the model), saving a body that only spins to no purpose. But for a pin with a stud end (a half
// pin): what sits on that stud is fixed to the pin, so there it does matter. Such a pin is
// locked, of the parts it turns in, to one that is fixed to the stud's part by something other
// than this pin, where there is one: locked to another, the pin would tie that part to the
// stud's (the 8209 Future F1's rear end swings on two half pins, each through a rear side beam
// and a frame of the cockpit; a plate sits on the stud end of each and on a second half pin of
// the cockpit; locked to the rear beam, the lower part number, each pin tied the rear end to the
// cockpit through the plate, and the model read as one body with its shock absorber still).
// A friction pin's other joints are stiff, or, if `frictionRigid`, rigid too (marked `held`, so inferMechanism knows), but for the
// pins in `freed` (see pinsToFree).
// A friction pin that carries a part in the hole across its own head (15100, 65487) is a joint
// between that part and the part it is pushed into, even where it is pushed into one part only: all
// its round fits are held or stiff, and none is locked for good. Locked, it can never be freed: the
// 42036 Street Motorcycle's handlebars turn on such a pin, and a pin beside it was freed instead.
// The fit that would be locked is marked `seat`: the rule for stuck actuators takes it as locked.
// `swinging`: the parts of shock absorbers (their cylinders and rods). A shock absorber's end swings
// on its pin as the suspension works, so a friction pin through it is locked to another part
// it joins, and turns stiffly in the shock absorber, never rigidly: held fast, a shock absorber
// can only slide along the line it was built on, and the arm it is pinned to stops at once at a
// dead point (the 42000's rear suspension, its cylinders held by friction pins p462 and p463).
export function fixPins(connections: Connection[], roles: string[], frictionRigid: boolean, freed: Set<number>, swinging: Set<number> = new Set()) {
  // Each part's connections as the male one, in the connections' order.
  const ofMale = new Map<number, Connection[]>();
  for (const c of connections) {
    if (!ofMale.has(c.male)) ofMale.set(c.male, []);
    ofMale.get(c.male)!.push(c);
  }
  roles.forEach((role, pin) => {
    if (role !== 'pin' && role !== 'friction pin') return;
    const own = ofMale.get(pin) ?? [];
    const turning = own.filter((c) => c.kind === 'revolute');
    if (turning.length === 0) return;
    const length = (c: Connection) => c.from.distanceTo(c.to);
    const swings = (c: Connection) => swinging.has(c.female);
    turning.sort((a, b) => Number(swings(a)) - Number(swings(b)) || length(b) - length(a) || a.female - b.female);
    // A pin with a stud end: first the parts fixed to the stud's part without this pin.
    const studIn = own.find((c) => c.kind === 'stud')?.female;
    if (studIn !== undefined && turning.length > 1) {
      const leader = new Map<number, number>();
      const find = (i: number): number => {
        const l = leader.get(i) ?? i;
        if (l === i) return i;
        const top = find(l);
        leader.set(i, top);
        return top;
      };
      for (const c of connections) if (c.male !== pin && c.female !== pin && (c.kind === 'rigid' || c.kind === 'stud')) leader.set(find(c.male), find(c.female));
      const withStud = (c: Connection) => find(c.female) === find(studIn);
      // (A stable sort: among those fixed to the stud's part, and among the others, the order above stays.)
      turning.sort((a, b) => Number(withStud(b)) - Number(withStud(a)));
    }
    const carries = role === 'friction pin' && connections.some((c) => c.female === pin && (c.kind === 'rigid' || c.kind === 'revolute'));
    if (carries) turning[0].seat = true;
    else turning[0].kind = 'rigid';
    if (role !== 'friction pin') return;
    for (const c of carries ? turning : turning.slice(1)) {
      if (frictionRigid && !freed.has(pin) && !swings(c)) {
        c.kind = 'rigid';
        c.held = true;
      } else {
        c.stiff = true;
        if (frictionRigid && !swings(c)) c.freed = true;
      }
    }
  });
}

// The part that holds a held fit, and that freeing frees (see pinsToFree, heldPins): a friction
// pin's own part, or for a bar in a clip, the clip's part (decision 455: keyed by the clip's side,
// so that a bar held in several clips of one part is freed with that part, and a part with clips
// for several bars frees them all).
export function pinOf(c: Connection): number {
  return c.clip ? c.female : c.male;
}

// A bar in a clip of its radius (see isBarClip in fits.ts) turns stiffly in it, as on a friction
// pin: held where it is set (a cab's cover opened on its handle), unless it is the only way the
// model can move, or its clip's part is in `freed`. Not a universal joint's cross in its forks,
// which the clips there hold but which turns freely.
export function clipPins(connections: Connection[], roles: string[], frictionRigid: boolean, freed: Set<number>) {
  for (const c of connections) {
    if (!c.clip) continue;
    if (c.kind !== 'revolute' || roles[c.male] === 'universal joint' || roles[c.female] === 'universal joint') {
      delete c.clip;
      continue;
    }
    turnsStiffly(c, frictionRigid, freed.has(c.female));
  }
}

// The clutch gears (decision 755, stage 4): the 24 tooth gear whose teeth slip on its hub under load
// (76019, and 76244, the same with a dark stone centre; role "gear"). Its fit on its axle is rigid,
// as any gear's, until a slip frees it: its part in `freed` (see slipClutchParts in src/slip.ts),
// and it turns on its axle, stiffly. Not by the friction-pin rule (`frictionRigid`): a reading that
// frees every friction pin keeps it rigid, so nothing that frees friction pins frees it, and a drag
// that meets no stop reads the model as before.
export const CLUTCH_GEARS = new Set(['76019.dat', '76244.dat']);
export function clutchGears(connections: Connection[], names: string[], freed: Set<number>) {
  for (const c of connections) {
    if (c.kind !== 'rigid' || !CLUTCH_GEARS.has(names[c.female]) || !freed.has(c.female)) continue;
    c.kind = 'revolute';
    c.stiff = true;
  }
}

// A slip clutch's two halves (role "slip clutch": 46834 and 46835) turn on each other at their
// faces, a round fit (data/corrections.ldr). The clutch turns as one until what it drives can go
// no further, then slips: so the fit is held, as a friction pin's other joints are (rigid, marked
// `held`, if `frictionRigid`, else stiff), and turns stiffly where the model can't move otherwise,
// or where the outer half is in `freed` (see pinsToFree). The 42129's differential locks.
export function slipClutches(connections: Connection[], roles: string[], frictionRigid: boolean, freed: Set<number>) {
  for (const c of connections) {
    if (c.kind !== 'revolute' || roles[c.male] !== 'slip clutch' || roles[c.female] !== 'slip clutch') continue;
    turnsStiffly(c, frictionRigid, freed.has(c.male));
  }
}

// A shaft joined in line: a round pin joiner (62462) with a friction axle pin (43093) in each end and
// nothing else on it, where each pin's side turns in a bearing on the joiner's own line (see
// runsInBearing). The shaft is carried by the friction of the two pin ends: it turns as one until
// what it drives stands at a stop, then slips in the joiner. So both fits are held as a slip clutch's
// halves are (see slipClutches), and turn stiffly where friction is free or their pin is in `freed`.
// The check's slip applies to it, in a function whose list says it slips (see slipClutchParts). The
// 42113's two wing shafts, which drive its rotors (booklet page 188, step 243). A joiner without the
// bearings is itself the hinge, and turns freely: the 42031's work basket, the 42088's bucket and the
// 42077's and 42111's steering wheels turn on theirs. So does a 43093 anywhere else: this is not the
// friction pin's role for it, which decision 441 parked.
export const SHAFT_JOINER = '62462.dat';
export const SHAFT_JOINER_PIN = '43093.dat';
export function shaftJoiners(connections: Connection[], names: string[], frictionRigid: boolean, freed: Set<number>) {
  const on = new Map<number, Connection[]>();
  for (const c of connections) for (const p of [c.male, c.female]) if (names[p] === SHAFT_JOINER) on.set(p, [...(on.get(p) ?? []), c]);
  for (const [joiner, fits] of on) {
    if (fits.length !== 2 || fits[0].male === fits[1].male) continue;
    if (!fits.every((c) => c.female === joiner && c.kind === 'revolute' && names[c.male] === SHAFT_JOINER_PIN)) continue;
    if (!fits.every((c) => runsInBearing(connections, c, joiner))) continue;
    for (const c of fits) {
      if (frictionRigid && !freed.has(c.male)) [c.kind, c.held] = ['rigid', true];
      else c.stiff = true;
    }
  }
}

// How far off the joiner's line (LDU) a fit may lie and still be on it.
const ON_LINE = 1;

// Whether what a pin in a joiner's end (`fit`) is fixed to, followed along the joiner's line only,
// turns in something on that line: an axle in its bearing, as a shaft does.
function runsInBearing(connections: Connection[], fit: Connection, joiner: number): boolean {
  const line = new Line3(fit.from, fit.to);
  if (line.distance() < 1e-6) return false;
  const onLine = (p: Vector3) => line.closestPointToPoint(p, false, new Vector3()).distanceTo(p) < ON_LINE;
  const along = connections.filter((c) => c.male !== joiner && c.female !== joiner && onLine(c.from) && onLine(c.to));
  const side = new Set([fit.male]);
  for (const part of side) {
    for (const c of along) {
      if (c.kind !== 'rigid' || (c.male !== part && c.female !== part)) continue;
      side.add(c.male === part ? c.female : c.male);
    }
  }
  return along.some((c) => c.kind === 'revolute' && side.has(c.male) !== side.has(c.female));
}
