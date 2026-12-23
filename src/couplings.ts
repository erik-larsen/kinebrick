// A train uncoupled and coupled in the viewer, by a click on a magnet (gap 9 of decision 451, its
// fourth step). A click on a magnet that holds another lets it go: the train is then two, and a drag
// or a motor takes only the cars still coupled to what it moves. A click on a free magnet with
// another car's near enough couples the two; and two free ones that come together as the train runs or
// is dragged couple by themselves (see meets). What has changed is kept here, by the magnets' part
// numbers, and put into the mechanism whenever the viewer works it out afresh (pins
// freed, a part slid): read alone, the model would come out coupled as its file has it. Reset
// forgets it all.

import { Matrix4, Vector3 } from 'three';
import type { Magnet } from './inference/trains.ts';
import type { Kinematics } from './kinematics.ts';
import type { Mechanism } from './mechanism.ts';
import { coupled, couplingsOf, type Face, type Meeting, magnetsNear, outerFace, trainCars, uncoupled } from './track.ts';

// How near two free magnets' faces must be for a click to couple them (LDU, once their holders have
// swung to face each other; see magnetsNear): a stud. The solver then draws the cars together.
export const CLICK_REACH = 20;
// How near they come before they couple by themselves (LDU, 3 mm: about where a real pair jumps
// together), seen from above, once they have been farther apart than CLICK_REACH. Not before that, so
// that a pair just let go by a click stays apart while the train draws away from it.
export const MEETS_AT = 8;
// How much two that meet may differ in height, at most (LDU): 8 on the 7722.
const MEETS_LEVEL = 10;
// Two faces farther apart than this (LDU) as they stand are no nearer than CLICK_REACH however their
// holders swing (each holder's reach is under 50), so that is not worked out for them.
const FAR = 120;
// How far a buffer beam's own place is from that of the magnet it holds, at most (LDU): 32 to 36 in
// the train layouts.
const BEAM_REACH = 40;

type Placed = { matrix: Matrix4 }[];

// A coupling a click made: its two magnets, and where each holds the other, in the magnet part's own
// coordinates.
interface Made {
  a: number;
  b: number;
  onA: Vector3;
  onB: Vector3;
}

// What a click on a magnet would do: let go of the magnet it holds, couple it to the one near it, or
// nothing (a free magnet, none near).
export type Click = { does: 'uncouple'; a: number; b: number } | { does: 'couple'; a: number; b: number; meeting: Meeting } | { does: 'nothing' };

const pairOf = (a: number, b: number) => (a < b ? `${a},${b}` : `${b},${a}`);

export class Couplings {
  private opened = new Set<string>(); // the couplings of the file let go, by their magnets
  private made = new Map<string, Made>(); // those made since, the file's own coupled again among them
  private beenApart = new Set<string>(); // the free pairs that have been farther apart than CLICK_REACH, by their magnets
  private holds: { mech: Mechanism; bodies: number[] } | null = null;
  // The free magnets' faces and the pairs of them on two cars, of the mechanism they were last asked of.
  private free: { mech: Mechanism; faces: Face[]; pairs: { i: number; j: number; a: number; b: number; key: string }[] } | null = null;
  // `magnets`: the model's, as built (see magnetsOf in inference/trains.ts).
  constructor(readonly magnets: Magnet[]) {}

  // The mechanism's couplings, each magnet by the part that `magnets` has it by: one drawn as two parts
  // at one place (the 10001's 2959 and 70023) is there by one of them, and couplingsOf may give the other.
  private couplingsIn(mech: Mechanism, parts: Placed): { joint: number; a: number; b: number }[] {
    const at = (p: number) => new Vector3().setFromMatrixPosition(parts[p].matrix);
    const same = (p: number) => this.magnets.find((m) => m.part === p)?.part ?? this.magnets.find((m) => at(m.part).distanceTo(at(p)) < 1)?.part ?? p;
    return couplingsOf(mech, parts).map((c) => ({ joint: c.joint, a: same(c.a), b: same(c.b) }));
  }

  get changed() {
    return this.opened.size > 0 || this.made.size > 0;
  }

  clear() {
    this.opened.clear();
    this.made.clear();
    this.beenApart.clear();
  }

  // The mechanism, read from `parts`, with the couplings as the clicks have left them.
  applied(mech: Mechanism, parts: Placed): Mechanism {
    if (!this.changed) return mech;
    let now = mech;
    // (From the last joint back, so that those still to go keep their numbers.)
    for (const c of this.couplingsIn(mech, parts).sort((x, y) => y.joint - x.joint)) {
      if (this.opened.has(pairOf(c.a, c.b))) now = uncoupled(now, c.joint);
    }
    for (const m of this.made.values()) {
      const from = m.onA.clone().applyMatrix4(parts[m.a].matrix);
      const onB = m.onB.clone().applyMatrix4(parts[m.b].matrix);
      now = { ...now, joints: [...now.joints, { kind: 'ball', bodyA: now.bodyOf[m.a], bodyB: now.bodyOf[m.b], from, to: from.clone(), onB, stiff: false }] };
    }
    return now;
  }

  // The magnets' holders to be held where they stand: of each coupling a click made, one of its two,
  // where both swing, as the reading holds one of each coupling it finds (see magnetCouplings in
  // inference/trains.ts): with both free, they fold aside as the cars are pushed. By their bodies. The
  // one held hangs on its car: held, a body that all its car hangs on would hold the car.
  // (Chosen once for a mechanism: a body held may no longer hang on another as the solver has it.)
  held(mech: Mechanism, kin: Kinematics): number[] {
    if (this.holds?.mech !== mech) this.holds = { mech, bodies: this.toHold(mech, kin) };
    return this.holds.bodies;
  }

  private toHold(mech: Mechanism, kin: Kinematics): number[] {
    return [...this.made.values()].flatMap(({ a, b }) => {
      const swings = [a, b].map((p) => mech.bodyOf[p]).filter((body) => {
        const on = mech.joints.filter((j) => j.kind !== 'ball' && (j.bodyA === body || j.bodyB === body));
        return on.length === 1 && on[0].kind === 'revolute';
      });
      return swings.length === 2 ? [swings.find((body) => kin.parentLink(body)) ?? swings[0]] : [];
    });
  }

  // The magnets a click on `part` is meant for: the magnet itself, by whichever of its two parts it was
  // drawn as (see couplingsIn); or, for the buffer beam that holds one, that one. Between closed-up
  // cars a magnet is a few pixels, or hidden behind its beam.
  private meant(mech: Mechanism, parts: Placed, part: number): Magnet[] {
    if (mech.bodyOf[part] === 0) return [];
    const at = (p: number) => new Vector3().setFromMatrixPosition(parts[p].matrix);
    const reach = mech.roles[part] === 'magnet' ? 1 : mech.roles[part] === 'coupling' ? BEAM_REACH : 0;
    return reach ? this.magnets.filter((m) => mech.bodyOf[m.part] === mech.bodyOf[part] && at(m.part).distanceTo(at(part)) <= reach) : [];
  }

  // What a click on `part` would do, with the bodies at `poses`; null if it is no magnet of a car's,
  // nor the beam that holds one.
  click(mech: Mechanism, parts: Placed, poses: Matrix4[], part: number): Click | null {
    const meant = this.meant(mech, parts, part);
    if (!meant.length) return null;
    const couplings = this.couplingsIn(mech, parts);
    const holds = couplings.find((c) => meant.some((m) => c.a === m.part || c.b === m.part));
    if (holds) return { does: 'uncouple', a: holds.a, b: holds.b };
    const magnet = meant[0];
    const taken = new Set(couplings.flatMap((c) => [c.a, c.b]));
    const find = trainCars(mech);
    const face = outerFace(mech, magnet);
    let best: { b: number; meeting: Meeting } | null = null;
    for (const other of this.magnets) {
      const body = mech.bodyOf[other.part];
      if (body === 0 || taken.has(other.part) || find(body) === find(face.body)) continue;
      const meeting = magnetsNear(mech, [face, outerFace(mech, other)], poses);
      if (meeting.apart <= CLICK_REACH && (!best || meeting.apart < best.meeting.apart)) best = { b: other.part, meeting };
    }
    return best ? { does: 'couple', a: magnet.part, b: best.b, meeting: best.meeting } : { does: 'nothing' };
  }

  // The two free magnets on two cars that have met, with the bodies at `poses`: within MEETS_AT, once
  // they have been farther apart than CLICK_REACH. The nearest pair, or null. To be asked after every
  // step the train goes, as it also sees which pairs have been apart.
  meets(mech: Mechanism, parts: Placed, poses: Matrix4[]): { a: number; b: number; meeting: Meeting } | null {
    if (this.free?.mech !== mech) {
      const taken = new Set(this.couplingsIn(mech, parts).flatMap((c) => [c.a, c.b]));
      const free = this.magnets.filter((m) => mech.bodyOf[m.part] !== 0 && !taken.has(m.part));
      const find = trainCars(mech);
      const faces = free.map((m) => outerFace(mech, m));
      const pairs = free.flatMap(({ part: a }, i) => free.flatMap(({ part: b }, j) => (j > i && find(faces[i].body) !== find(faces[j].body) ? [{ i, j, a, b, key: pairOf(a, b) }] : [])));
      this.free = { mech, faces, pairs };
    }
    const { faces, pairs } = this.free;
    const at = faces.map((f) => f.point.clone().applyMatrix4(poses[f.body]));
    let best: { a: number; b: number; meeting: Meeting } | null = null;
    for (const { i, j, a, b, key } of pairs) {
      const meeting = at[i].distanceTo(at[j]) > FAR ? null : magnetsNear(mech, [faces[i], faces[j]], poses);
      if (!meeting || meeting.apart > CLICK_REACH) this.beenApart.add(key);
      else if (meeting.level <= MEETS_AT && meeting.apart <= Math.hypot(MEETS_AT, MEETS_LEVEL) && this.beenApart.has(key) && (!best || meeting.level < best.meeting.level)) best = { a, b, meeting };
    }
    return best;
  }

  // Lets go of the magnets `a` and `b`.
  open(a: number, b: number) {
    this.beenApart.delete(pairOf(a, b));
    if (!this.made.delete(pairOf(a, b))) this.opened.add(pairOf(a, b));
  }

  // Couples the magnets `a` and `b`, with the bodies at `poses`, by a joint made there, face to face
  // (see coupled in track.ts): the file's own coupling too, whose joint is where its magnets stood as
  // built, up to 32 LDU apart. Put back as it was, it could not draw the 4563's cars together from 18.
  close(mech: Mechanism, parts: Placed, poses: Matrix4[], a: number, b: number, meeting: Meeting) {
    const magnet = (part: number) => this.magnets.find((m) => m.part === part)!;
    // (With the holders swung to face each other, as the bodies then stand.)
    const swung = poses.map((p, i) => (meeting.swings.find((s) => s.body === i)?.turn.clone() ?? new Matrix4()).multiply(p));
    const joint = coupled(mech, [outerFace(mech, magnet(a)), outerFace(mech, magnet(b))], swung).joints.at(-1)!;
    const own = (part: number, p: Vector3) => p.clone().applyMatrix4(parts[part].matrix.clone().invert());
    this.made.set(pairOf(a, b), { a, b, onA: own(a, joint.from), onB: own(b, joint.onB!) });
  }

  // How many cars hang together with `part`'s, its own among them: the cars joined by couplings.
  carsWith(mech: Mechanism, parts: Placed, part: number): number {
    const find = trainCars(mech);
    const cars = new Set([find(mech.bodyOf[part])]);
    const couplings = couplingsOf(mech, parts).map((c) => [find(mech.bodyOf[c.a]), find(mech.bodyOf[c.b])]);
    for (let grew = true; grew; ) {
      grew = false;
      for (const [a, b] of couplings) {
        if (cars.has(a) === cars.has(b)) continue;
        cars.add(a).add(b);
        grew = true;
      }
    }
    return cars.size;
  }
}

// Two cars just coupled, their magnets some LDU apart, drawn together where they stand: the least turn
// of a wheel on `part`'s car has the solver close the gap. Whether it could.
export function drawTogether(mech: Mechanism, kin: Kinematics, part: number): boolean {
  const find = trainCars(mech);
  const car = find(mech.bodyOf[part]);
  const wheel = (mech.riders ?? []).find((r) => find(r.body) === car)?.body;
  const joint = mech.joints.findIndex((j) => j.kind === 'revolute' && (j.bodyA === wheel || j.bodyB === wheel));
  if (wheel === undefined || joint < 0) return false;
  kin.holdWhatTheDragDoesntNeed(wheel, () => kin.jointMotion(joint) !== null, joint);
  const turned = [1e-4, -1e-4].some((by) => kin.turnJoint(joint, by) !== 0);
  kin.letGoAfterDrag();
  return turned;
}
