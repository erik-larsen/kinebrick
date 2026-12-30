// The list's first steps done in the viewer by a script, and what that needs. In a file of its own,
// so that a test can run them (sweep.ts sweeps as it is loaded).

import { frames, waitAirDrive, type Viewer } from './drag.ts';

export type Ref = { ref: string; part: number; against: number };
export const refOf = (ref: string): Ref => {
  const m = /^p(\d+) .*?(?: against p(\d+) .*)?$/.exec(ref);
  if (!m) throw new Error(`can't read the reference "${ref}"`);
  return { ref, part: Number(m[1]), against: m[2] === undefined ? -1 : Number(m[2]) };
};

// How long part B waits at most for a valve lever's drive to stop after a drag (see AirPlay: 20 LDU a
// second, a whole stroke in under four seconds).
export const AIR_WAIT_MS = 15_000;

// The collision stop is ready once the parts that touch as built are known.
// Before that the viewer tests nothing, and a turn goes through parts. Also gives the page the
// helper that tsx names functions with, so the functions passed to evaluate run there.
export async function collisionsReady(v: Viewer) {
  await v.page.evaluate('window.__name = window.__name || ((f) => f)');
  await v.page.waitForFunction(`(document.getElementById('collision-note')?.textContent ?? '') === '' && !!window.kinebrick.collisions() && !window.kinebrick.collisions().waiting`, null, { timeout: 600_000 });
}

// The list's first steps, as a user does them: a catch or lever turned by its joint's angle (turned
// back the other way if the screen's sense is the opposite), then a drag end, which shifts the ring
// it moves. A slid part or a driving ring slid by hand is not done here: said, for the record.
export async function firstSteps(v: Viewer, first: { control: string; by?: number; place?: string; slide?: boolean }[], controls: string[] = []): Promise<{ notDone: string[]; failed: boolean }> {
  const notDone: string[] = [];
  let failed = false;
  for (const step of first) {
    const part = refOf(step.control).part;
    const by = step.by ?? 0;
    // A selector set by place (decision 623): the ring's target, the part it stands against.
    const target = step.place !== undefined ? refOf(step.place).part : null;
    if (step.slide) {
      // A slide on the part's axle, as a user does it (decision 279, item 4): Shift pressed on the
      // part asks for the slide (setup.slideOnAxle), then a drag along it, which pushes its slide
      // joint, `by` LDU along the part's own axis that runs along the slide (as the check's
      // slidePart), a step at a time with the viewer's collision stop; the drag's end reads the
      // model where it now is (afterSlide).
      // (src/first-steps.ts: slideFirst, the same for the Mechanisms card's Play.)
      // A part slid on the body of the function's control is read where it now is and no longer
      // asked to slide, so the control turns again there (decision 709, as the check's slideFirst).
      const onControl = controls.map((c) => refOf(c).part);
      const went = await v.page.evaluate(({ part, by, onControl }) => {
        const k = (window as any).kinebrick;
        return k.firstSteps.slideFirst(k, part, by, onControl);
      }, { part, by, onControl });
      if (went === null) notDone.push(`first step not done by the sweep: ${step.control} slid ${by} (it can't slide on its axle in the viewer)`);
      else if (went < 0.9 * Math.abs(by)) notDone.push(`first step short: ${step.control} slid ${Math.round(went * 10) / 10} of ${Math.abs(by)} LDU`);
      if (went === null || went < 0.9 * Math.abs(by)) failed = true;
      // (A drag's end works the mechanism out at once: two frames for the page to show it, and the
      // collision test ready for it, where a fixed 2 s stood.)
      await frames(v.page);
      await collisionsReady(v);
      continue;
    }
    // A control friction pins hold, with no joint of its own as read (the 42000's catch p246, held
    // by its lever's pins): a user presses Shift on it, which frees them (decision 565), as
    // shiftOthers does for a part the check freed pins for.
    const held = await v.page.evaluate((part) => {
      const k = (window as any).kinebrick;
      return k.firstSteps.heldByPins(k, part);
    }, part);
    if (held) {
      if ((await v.reach(part)) >= 0 && (await v.aim(part))) await v.press({ shift: true, release: true });
    } else {
      // One that goes only by turning a worm from its gear's side, which locks: the pins that let it go with the worm
      // still, asked for and freed, as the card's Play does before such a step (see prepareRow in main.ts) and the check
      // too. Without them the 8289's gear p794, which raises the ladder before it slews, went 0.36 of its 4 radians.
      const freed = await v.page.evaluate(async (part) => {
        const { setup } = (window as any).kinebrick;
        const pins: number[] = setup.againstWorm(part) ? await setup.pinsToFree(part) : [];
        if (pins.length) setup.freePins(pins);
        return pins.length > 0;
      }, part);
      if (freed) {
        await frames(v.page);
        await collisionsReady(v);
      }
    }
    // (src/first-steps.ts: workFirst, the same for the Mechanisms card's Play.)
    // Measured as the check measures it: how far its joint went, the pair that stopped it if it went less than
    // 0.9 of `by` (the 42108's boom knob, asked -16 rad, stopped at -3.5 with the hook against the bumper beam
    // p604), and the ring its catch shifted, which makes a lever that stopped short right (see stoppedShort).
    const { done, went, asked, short, met, shifted } = await v.page.evaluate(({ part, by, target }) => {
      const k = (window as any).kinebrick;
      const step = k.firstSteps.workFirst(k, part, by, target);
      const name = (p: number) => `p${p} ${k.parts[p].name}`;
      return { ...step, short: k.firstSteps.stoppedShort(step), met: step.met ? (step.met[0] === step.met[1] ? `${name(step.met[0])} against the ground` : `${name(step.met[0])} against ${name(step.met[1])}`) : null, shifted: step.shifted.map(name) };
    }, { part, by, target });
    if (!done) notDone.push(`first step not done by the sweep: ${step.control} by ${by} (it has no joint to turn, or didn't turn)`);
    else if (went < 0.9 * asked) notDone.push(`first step short: ${step.control} turned ${Math.round(Math.sign(by) * went * 100) / 100} of ${by}${met ? `, stopped by ${met}` : ''}${shifted.length ? `; its catch shifted ${shifted.join(', ')}` : ''}`);
    if (short) failed = true;
    // A step that turns a valve's lever: its air waited for, as the check runs it to its stop. Not waited
    // for, the cylinder it drives still ran as the row was measured: the 8862's boom (function 8) and the
    // 42043's (function 7), raised first, went on rising, and took the parts listed to stay with them (gate 760).
    await waitAirDrive(v.page, AIR_WAIT_MS);
    // (A drag's end works the mechanism out at once: two frames for the page to show it, and the
    // collision test ready for it, where a fixed 2 s stood.)
    await frames(v.page);
    await collisionsReady(v);
  }
  // What the steps met is theirs: the sweep reads the stops seen since it last asked as those of the turn it then
  // makes. A step's knob is turned as the camera sees it, the wrong way first where that is the other way round, and
  // may meet something there. The 9393's latch did (291/293), and the arm it lets go, which the viewer's turn does
  // not take, was given that stop and not judged by hand (29 December 2026).
  if (first.length) await v.stops();
  return { notDone, failed };
}
