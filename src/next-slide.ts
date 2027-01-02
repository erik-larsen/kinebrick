// The slide a row's next first step needs, asked for one step early. A part slides on its axle only once
// the mechanism has been read with it asked to (see slideOnAxle in main.ts and slidesAsked), and most first
// steps end in a fresh reading anyway: made with the next step's part asked, that reading serves both. On
// the 42082 one takes about 6 seconds, and its boom's first steps make three in place of four. Only the
// next step's part: with all of a row's slides asked at once, the 8270's four pushers held each other, and
// 38 of its 103 parts ended elsewhere (23 December 2026).
//
// Used by the Mechanisms card's Play (main.ts), and by its stand-in in Node (scripts/first-steps-viewer.ts).

import type { Mechanism } from './mechanism.ts';

export class NextSlide {
  private wanted = -1; // the part the next step slides, while this step runs
  private asked = -1; // the part asked early, until its own step begins

  // `slid`: the parts asked to slide. `mech`: the mechanism as now read. `upright`: whether a part stands
  // turned as loaded: a stick must, to slide, and it can't be turned back once it is asked to slide.
  // `read`: reads the mechanism afresh with the parts asked, everything staying where it is. `changed`:
  // called where `slid` has changed.
  constructor(private slid: Set<number>, private mech: () => Mechanism, private upright: (part: number) => boolean, private read: () => void, private changed: () => void) {}

  // The part that the step after this one slides, or -1: said before each step, and -1 after it.
  wants(part: number) {
    this.wanted = part;
  }

  // Whether the reading at the end of this step's drag asks for the next step's slide too.
  asksNow(): boolean {
    return this.wanted >= 0 && !this.slid.has(this.wanted) && this.upright(this.wanted);
  }

  // The end of a step's drag: `readings` makes the readings that are due, if any.
  during(readings: () => void) {
    const part = this.wanted;
    this.wanted = -1;
    if (part < 0 || this.slid.has(part) || !this.upright(part)) return readings();
    const was = this.mech();
    this.slid.add(part);
    readings();
    if (this.mech().slid?.includes(part)) {
      this.asked = part;
      this.changed();
      return;
    }
    this.slid.delete(part);
    // No reading was due: the step's next drag may make one (a stick turned upright, and then slid).
    if (this.mech() === was) this.wanted = part;
    // Read, and the part can't slide: read again without, and its own step says so.
    else this.read();
  }

  // A part's own step begins: from here its slide is that step's.
  begin(part: number) {
    if (this.asked === part) this.asked = -1;
  }

  // The row stops before the step of the part asked early: the part sits fast on its axle again.
  takeBack() {
    this.wanted = -1;
    const part = this.asked;
    this.asked = -1;
    if (part < 0 || !this.slid.delete(part)) return;
    this.changed();
    this.read();
  }

  // Reset: no part is asked to slide any more, and the model is read as loaded.
  forget() {
    this.wanted = -1;
    this.asked = -1;
  }
}
