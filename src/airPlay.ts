// The air at work (decision 574, the viewer's piece): with the air held, each valve's lever place
// sets the drive. While a lever stands down or up, the cylinders its place feeds (airDrive's
// drives, the gates and the 1984 block as it gives them) are slid by Kinematics.driveSlides, a step
// each frame at AIR_RATE, until each stops at its end or where it is blocked; the others are held
// by their air (Kinematics.holdByAir). A lever back in the middle holds them where they are. The
// pump is not asked for: pressure is not modelled, the valve's place alone sets the drive.

import { airDrive, type AirDrive } from './airDrive.ts';
import { type AirPairing, pairTraces } from './inference/air.ts';
import type { Kinematics } from './kinematics.ts';
import type { PlacedPart } from './ldr.ts';
import type { Mechanism } from './mechanism.ts';
import { throwOn } from './page-errors.ts';
import { leverAngleNow, type Place, placeAt, type ValveLever, valveLevers } from './valves.ts';

// How fast the air drives a cylinder, in LDU a second: its whole stroke (68 LDU for the 2 x 2 x 5
// cylinders) in a little over three seconds, as a model's cylinder goes under a few strokes of its
// pump.
export const AIR_RATE = 20;

// The longest an air row on the Mechanisms card waits for the air after its lever reaches a place
// (see startAir in interaction.ts): twice the longest such wait of the air rows the viewer shows,
// measured in the viewer from the lever at its place till the air stopped (2026-12-09): 26.6 s, the
// 8110's main boom (function 11), whose frames are slow, so that the air goes its 0.1 s a frame
// (AirPlay.frame) many times slower than AIR_RATE. The other rows waited 0.6 to 5.9 s.
// Twice the longest wait holds for models whose frames are quick. On the 8110, whose steps cost up
// to 53 s of freeze, the grab later waited 36.2 s and the outer arm (function 12) ran past this limit:
// that is the 8110's step cost, not an air fault, and the limit stays (ruled 2026-12-10) till the
// 8110's speed is worked on, when its air rows are measured again.
export const AIR_WAIT_MS = 54_000;

// The note under a card row that waits for the air after its first steps.
export const AIR_WAIT_NOTE = 'Waiting for the air to finish its work…';

// Waits till the air that a card row's first steps set going is done (see prepareRow in main.ts): a first
// step on a valve's lever starts a cylinder, which goes on for seconds, and the row started meanwhile (the
// 8862's function 8: its boom still rose while the dipper arm played), where the check lets the cylinders
// stop first (airOfFirst in scripts/check-functions.ts). Asked after each frame, as each frame drives the
// air. `tell` shows the note, where there is anything to wait for. Gives true when no cylinder is driven any
// longer, false when `stopped` (Reset, or Play on another row), and past AIR_WAIT_MS why the row does not start.
export async function airDone(driving: () => boolean, nextFrame: () => Promise<void>, stopped: () => boolean, tell: (text: string) => void, now = () => performance.now()): Promise<boolean | string> {
  const since = now();
  let told = false;
  for (;;) {
    await nextFrame();
    if (stopped()) return false;
    if (!driving()) return true;
    if (now() - since > AIR_WAIT_MS) return `Not started: the air had not finished its work after ${AIR_WAIT_MS / 1000} seconds`;
    if (!told) tell(AIR_WAIT_NOTE);
    told = true;
  }
}

export class AirPlay {
  readonly levers: ValveLever[];
  readonly traces;
  private key = '';
  private drives: AirDrive[] = [];
  private going = new Set<number>(); // the driven slides not yet stopped
  private fresh = false; // the drive was set afresh: the collision test not yet asked since

  constructor(private readonly mech: Mechanism, private readonly parts: PlacedPart[], pairings: AirPairing[] = []) {
    this.levers = valveLevers(parts);
    this.traces = pairTraces(mech.airTraces ?? [], pairings, parts);
  }

  // Each valve's lever place, read from where its lever and casing stand now.
  places(kin: Kinematics): Map<number, Place> {
    return new Map(this.levers.map((v) => [v.casing, placeAt(v, leverAngleNow(v, this.parts, this.mech, (b) => kin.poses[b]))]));
  }

  // The drive for the levers' places now: where they changed, the air held and driven afresh.
  // Returns the drives still going.
  set(kin: Kinematics): AirDrive[] {
    const places = this.places(kin);
    const key = [...places].map(([c, p]) => `${c}:${p}`).join(' ');
    if (key !== this.key) {
      this.key = key;
      const r = airDrive(this.mech, this.parts, this.traces, places);
      kin.holdByAir(r.held.map((h) => h.joint));
      this.drives = r.drives;
      this.going = new Set(r.drives.map((d) => d.joint));
      this.fresh = true;
    }
    return this.drives.filter((d) => this.going.has(d.joint));
  }

  // The way the levers' places now drive a cylinder, whether it still goes or has stopped; 0 for none.
  wayOf(cylinder: number): number {
    return this.drives.find((d) => d.cylinder === cylinder)?.way ?? 0;
  }

  // One frame's drive, `seconds` long: the driven slides still going slid AIR_RATE × seconds LDU
  // (see Kinematics.driveSlides), those that stop held there by their air. `allowed` as for
  // driveSlides (two parts passing through each other). Returns how far they went in all, in LDU.
  frame(kin: Kinematics, seconds: number, allowed: () => boolean = () => true): number {
    const active = this.set(kin);
    if (!active.length || seconds <= 0) return 0;
    // A drive set afresh, after the lever moved: the viewer's collision test asked once first, so
    // that it tests the drive's steps for what the drive moves. Else the lever clicked into its place
    // at its stop (snapToPlace), touching its casing, refused the first step, and the cylinder was
    // dropped from the drive where it stood.
    if (this.fresh) {
      allowed();
      this.fresh = false;
    }
    const r = kin.driveSlides(active.map((d) => ({ joint: d.joint, way: d.way })), AIR_RATE * seconds, allowed);
    for (const s of r.stopped) this.going.delete(s.joint);
    return r.went.reduce((sum, w) => sum + Math.abs(w), 0);
  }

  // frame(), for the page: where a step throws, the model is put back where it stood, and the error goes on. Where it stood is
  // noted only as a step is to run: while the air rests, which is nearly always, a frame costs what it did without.
  frameOrBack(kin: Kinematics, seconds: number, allowed: () => boolean = () => true): number {
    if (!this.set(kin).length || seconds <= 0) return 0;
    const stood = kin.snapshot();
    try {
      return this.frame(kin, seconds, allowed);
    } catch (err) {
      throwOn(err, () => kin.restore(stood));
    }
  }

  // The drive run to its end at once, frame after frame of `seconds` (as the page's frames would
  // run it, without waiting for them), till every driven cylinder stops or `most` frames have gone:
  // what the sweep's part A asks after it turns a lever. Returns how far they went in all, in LDU.
  runToStop(kin: Kinematics, allowed: () => boolean = () => true, seconds = 0.5, most = 400): number {
    let went = 0;
    for (let n = 0; n < most; n++) {
      const step = this.frame(kin, seconds, allowed);
      went += step;
      if (!this.driving() || step === 0) break;
    }
    return went;
  }

  // The drive taken afresh at the next frame from the levers' places as they stand: after a drag,
  // whose holds stopped a drive the frames began during it (a lever dragged through its place).
  again() {
    this.key = '';
  }

  // Whether a drive is still going (a lever down or up, and a cylinder not yet stopped).
  driving(): boolean {
    return this.going.size > 0;
  }
}
