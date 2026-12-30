import { Matrix4 } from 'three';
import type { Kinematics } from './kinematics.ts';

// The ends of travel a part kept turning has found, so that it stops there the next time without looking for
// them again. Finding one is the dearest thing a motor's frame does: the step that goes past it is refused
// and tried smaller, and smaller again, each try some of the mechanism's whole work (the 8258 Crane Truck's
// winch, 45 ms a try and up to 48 tries, 0.5 to 2.5 s in the frame it arrives, at every arrival).
//
// An end is where the control's joint stood when it could go no further that way, and where every other part
// stood then, against the body the model stands on. It holds only as long as it would be found there
// again: for the same reading of the model (a pin freed or a ring shifted makes a new Kinematics), with the
// same bodies frozen and the model lifted or not as it was, and only if, the control back at that angle, every
// part stands where it stood then. A door closed or a lever moved in between, and the end is forgotten and
// looked for again. Where a slide at the end of its travel is what stopped the control, that slide alone is asked: the
// control back at that angle and the slide back at its end, it is the same end, whatever a loose part has done since.
// Every part asked, the 42037's steering, which wanders by up to 9 LDU as its rear arm rises and falls, and a loose part
// of the 42000's made every arrival a new search, and some went on past the end on the pins' play.

// How near a part must stand to where it stood at the end: its turn (each of its matrix's nine numbers) and
// its place (LDU).
const SAME_TURN = 0.005;
const SAME_PLACE = 0.1;
// How near its end's angle a control is there (radians).
const AT_END = 1e-9;

interface End {
  met?: [number, number] | null; // the two parts that met there, if it was a contact
  joint: number;
  way: number;
  at: number; // the joint's angle
  set: string; // what was frozen, and whether the model was lifted
  places: Matrix4[]; // each body's pose against the one the model stands on
  slides: { joint: number; offset: number }[]; // the slides whose ends stopped it, if that is what did
}

export class MotorEnds {
  private kin: Kinematics | null = null;
  private ends: End[] = [];

  private of(kin: Kinematics) {
    if (this.kin !== kin) [this.kin, this.ends] = [kin, []];
    return this.ends;
  }

  private static set(kin: Kinematics): string {
    return `${kin.mech.bodies.flatMap((_, b) => (kin.isFrozen(b) ? [b] : [])).join()}|${kin.options.lifted}`;
  }

  private static places(kin: Kinematics): Matrix4[] {
    const stands = kin.poses[kin.standingBody(0)].clone().invert();
    return kin.poses.map((pose) => stands.clone().multiply(pose));
  }

  // The control of `joint`, turned `way`, goes no further than where it is.
  note(kin: Kinematics, joint: number, way: number) {
    this.forget(kin, joint, way);
    this.ends.push({ joint, way, at: kin.jointAngles[joint], set: MotorEnds.set(kin), places: MotorEnds.places(kin), slides: kin.endSlides });
  }

  forget(kin: Kinematics, joint: number, way: number) {
    const ends = this.of(kin);
    this.ends = ends.filter((e) => e.joint !== joint || e.way !== way);
  }

  // The end known that way, if any.
  known(kin: Kinematics, joint: number, way: number): End | undefined {
    return this.of(kin).find((e) => e.joint === joint && e.way === way);
  }

  // How far a turn of `joint` by `angle` goes before the end it found that way, or null if it knows of none
  // that far on.
  before(kin: Kinematics, joint: number, angle: number): number | null {
    const way = Math.sign(angle);
    const end = this.of(kin).find((e) => e.joint === joint && e.way === way);
    if (!end) return null;
    const left = (end.at - kin.jointAngles[joint]) * way;
    // Past it: it was no end, or the joint was put there another way.
    if (left < -AT_END || end.set !== MotorEnds.set(kin)) {
      this.forget(kin, joint, way);
      return null;
    }
    return left <= Math.abs(angle) ? way * Math.max(0, left) : null;
  }

  // Turned as far as `before` said, whether it is at that end: the slides that stopped it stand where they stood then,
  // or, where none did, every part. If not,
  // the end is forgotten.
  arrived(kin: Kinematics, joint: number, way: number): boolean {
    const end = this.of(kin).find((e) => e.joint === joint && e.way === way);
    if (!end) return false;
    const now = end.slides.length ? [] : MotorEnds.places(kin);
    const there = end.slides.length > 0 && end.slides.every((s) => Math.abs(kin.slideOffset(s.joint) - s.offset) <= SAME_PLACE);
    const same = Math.abs(end.at - kin.jointAngles[joint]) <= 1e-6 && (end.slides.length ? there : end.places.every((was, b) => was.elements.every((x, k) => Math.abs(x - now[b].elements[k]) <= (k < 12 ? SAME_TURN : SAME_PLACE))));
    if (!same) this.forget(kin, joint, way);
    return same;
  }
}
