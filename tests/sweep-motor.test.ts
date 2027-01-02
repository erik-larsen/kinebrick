import { afterEach, describe, expect, it } from 'vitest';
import { judgedByHand } from '../scripts/drags/by-hand.ts';
import { turnsFromHere, watchMotor } from '../scripts/drags/drag.ts';
import { Furthest, motorGuardOf, noNumberIn, noNumberWords, shownByHand, sweptVerdict } from '../scripts/drags/motor-run.ts';

// The viewer's motor as the sweep's motor run sees it: one joint, its angle after each frame's
// turn, setup.onMoved called once a frame, pauseMotor, and setup.onMotorChanged called where it
// turns back at an end of its travel (as runMotor in interaction.ts does, before that frame's
// onMoved) or stops there for good. The angles are the 42129 Zetros Truck's
// steering motor (function 5) as the viewer turned it on 1 December 2026: out to the end of the
// rack's travel at 0.4086, which it stayed at for one frame, then back the other way.
const SWING = [0.1571, 0.3142, 0.3878, 0.4086, 0.2516, 0.1843, 0.1224, 0.0865, 0.0499, 0.0144, -0.0222];

function viewer() {
  const page = { angle: 0, paused: false, running: true, frames: 0, moved: 0, changed: 0 };
  const k = {
    kin: { jointAngles: [0], parentLink: () => ({ joint: 0 }) },
    mech: { bodyOf: [0], joints: [{ bodyA: 1, bodyB: 0 }] },
    interaction: {
      motorPart: () => (page.running ? 0 : -1),
      motorPaused: () => page.paused,
      motorRunning: () => page.running,
      pauseMotor: (paused: boolean) => {
        page.paused = paused;
        k.setup.onMotorChanged();
      },
    },
    setup: { onMoved: () => page.moved++, onMotorChanged: () => page.changed++ },
  };
  (globalThis as any).window = { kinebrick: k };
  turnsFromHere();
  // Runs the motor's frames through `angles`, as long as it isn't paused: where the angle comes
  // back from the last, the motor turned back at an end, and said so first. With `stuck`, it
  // stops for good after the last.
  const run = (angles: number[], stuck = false) => {
    let way = 0;
    for (const a of angles) {
      if (page.paused || !page.running) return;
      const now = Math.sign(a - k.kin.jointAngles[0]);
      if (way && now && now !== way) {
        k.setup.onMotorChanged();
        if (page.paused) return;
      }
      if (now) way = now;
      k.kin.jointAngles[0] = a;
      page.frames++;
      k.setup.onMoved();
    }
    if (stuck && !page.paused) {
      page.running = false;
      k.setup.onMotorChanged();
    }
  };
  return { page, k, run };
}

afterEach(() => {
  delete (globalThis as any).window;
});

describe('watchMotor, the sweep stopping a motor as it comes far enough', () => {
  it('pauses the 42129 steering motor at the end of its travel, the one frame it is past the turn asked', () => {
    const { page, run } = viewer();
    watchMotor({ asked: 0.4 });
    run(SWING);
    expect(page.paused).toBe(true);
    expect(page.frames).toBe(4);
    expect((globalThis as any).window.kinebrick.kin.jointAngles[0]).toBe(0.4086);
    expect(page.moved).toBe(4); // the viewer's own onMoved still called each frame
  });

  it('pauses it the other way too', () => {
    const { page, run } = viewer();
    watchMotor({ asked: 0.4 });
    run(SWING.map((a) => -a));
    expect(page.paused).toBe(true);
    expect(page.frames).toBe(4);
  });

  it('pauses a motor that comes to an end first at that end, not at the turn asked on the way back', () => {
    // The 42109's function 3: to an end, then back past the turn asked the other way.
    const { page, run } = viewer();
    watchMotor({ asked: 0.41 });
    run([...SWING, -0.2, -0.41, -0.5]);
    expect(page.paused).toBe(true);
    expect(page.frames).toBe(4);
    expect((globalThis as any).window.kinebrick.kin.jointAngles[0]).toBe(0.4086);
    expect((globalThis as any).window.sweepEnded).toBe(true);
  });

  it('counts a motor stopped for good at an end, and keeps its joint for the reading', () => {
    const { page, run } = viewer();
    watchMotor({ asked: 0.41 });
    run(SWING.slice(0, 4), true);
    expect(page.running).toBe(false);
    expect((globalThis as any).window.sweepEnded).toBe(true);
    expect((globalThis as any).window.sweepTurned((globalThis as any).window.sweepOutput)).toBe(0.4086);
  });

  it('leaves a motor that does not come that far, nor to an end, running', () => {
    const { page, run } = viewer();
    watchMotor({ asked: 0.41 });
    run(SWING.slice(0, 4));
    expect(page.paused).toBe(false);
    expect(page.frames).toBe(4);
    expect((globalThis as any).window.sweepEnded).toBe(false);
  });

  it('ends a motor whose output comes no further, after so many of its turns, and keeps how far it came', () => {
    const { page, run } = viewer();
    watchMotor({ asked: 0.41, stands: 5 });
    run([0.1, 0.2, 0.2, 0.2, 0.2, 0.3, ...Array.from({ length: 9 }, () => 0.3)]);
    expect((globalThis as any).window.sweepEnded).toBe(true);
    expect(page.frames).toBe(11); // three turns without a gain do not end it, five do
    expect((globalThis as any).window.sweepFurthest).toBe(0.3);
  });

  it('does not count the turns in which the motor waits for a reading made beside the page', () => {
    const { page, k, run } = viewer();
    watchMotor({ asked: 0.41, stands: 5 });
    run([0.1, 0.2]);
    Object.assign(k.setup, { readingAhead: () => true });
    run(Array.from({ length: 50 }, () => 0.2));
    expect((globalThis as any).window.sweepEnded).toBe(false);
    Object.assign(k.setup, { readingAhead: () => false });
    run([0.3, ...Array.from({ length: 9 }, () => 0.3)]);
    expect(page.frames).toBe(2 + 50 + 1 + 5);
    expect((globalThis as any).window.sweepEnded).toBe(true);
  });

  it('keeps an angle that is no number out of how far it came, and counts it', () => {
    const { run } = viewer();
    watchMotor({ asked: 0.41, stands: 5 });
    run([0.1, NaN, 0.3]);
    expect((globalThis as any).window.sweepFurthest).toBe(0.3);
    expect((globalThis as any).window.sweepNoNumber).toBe(1);
  });

  it('says whether the motor ever ran', () => {
    const { page, run } = viewer();
    page.running = false;
    watchMotor({ asked: 0.41 });
    expect((globalThis as any).window.sweepRan).toBe(false);
    page.running = true;
    run([0.1]);
    expect((globalThis as any).window.sweepRan).toBe(true);
  });

  it('goes on the other way from a first end, up to the turn asked, where two ends are asked for', () => {
    // The 8258's function 3: an end after 5 degrees, and far the other way.
    const { page, run } = viewer();
    watchMotor({ asked: 1.8, ends: 2, stands: 5 });
    run([0.05, 0.087, 0, -0.3, -0.6, -0.9, -1.2, -1.5, -1.85, -1.9]);
    expect(page.paused).toBe(true);
    expect(page.frames).toBe(9);
    expect((globalThis as any).window.sweepEnded).toBe(false);
    expect((globalThis as any).window.sweepFurthest).toBe(1.85);
  });

  it('ends at the second end, and keeps the furthest of both ways', () => {
    const { page, run } = viewer();
    watchMotor({ asked: 1.8, ends: 2, stands: 5 });
    // Back over all it had come, in more turns than `stands`: no standing.
    run([0.2, 0.4, 0.6, 0.5, 0.4, 0.3, 0.2, 0.1, 0, -0.1, -0.2, -0.1, 0]);
    expect((globalThis as any).window.sweepEnded).toBe(true);
    expect(page.frames).toBe(11);
    expect((globalThis as any).window.sweepFurthest).toBe(0.6);
  });

  it('ends a motor that stops for good without a turn, jammed', () => {
    const { page, k } = viewer();
    watchMotor({ asked: 0.41 });
    page.running = false;
    k.setup.onMotorChanged(); // not started yet
    expect((globalThis as any).window.sweepEnded).toBe(false);
    page.running = true;
    k.setup.onMotorChanged();
    expect((globalThis as any).window.sweepEnded).toBe(false);
    page.running = false;
    k.setup.onMotorChanged();
    expect((globalThis as any).window.sweepEnded).toBe(true);
  });

  it('does not take its start, or its own pause, for an end', () => {
    const { page, k, run } = viewer();
    watchMotor({ asked: 0.4 });
    k.setup.onMotorChanged(); // the motor started: nothing turned yet
    expect((globalThis as any).window.sweepEnded).toBe(false);
    run(SWING);
    expect(page.paused).toBe(true);
    expect((globalThis as any).window.sweepEnded).toBe(false);
  });

  it('puts the viewer\'s onMoved and onMotorChanged back', () => {
    const { page, k, run } = viewer();
    const own = k.setup.onMoved;
    const ownChanged = k.setup.onMotorChanged;
    watchMotor({ asked: 0.4 });
    expect(k.setup.onMoved).not.toBe(own);
    expect(k.setup.onMotorChanged).not.toBe(ownChanged);
    (globalThis as any).window.sweepUnwatch();
    expect(k.setup.onMoved).toBe(own);
    expect(k.setup.onMotorChanged).toBe(ownChanged);
    run(SWING);
    expect(page.paused).toBe(false);
  });

  it('reads the turn of a motor whose model is read afresh on the way, its joints numbered otherwise', () => {
    const { page, k, run } = viewer();
    watchMotor({ asked: 0.41 });
    run([0.1, 0.2]);
    // As the 42054's cab motor, its clutch gears freed: the motor's joint is another number, its bodies
    // the other way round (so its angle is of the other sign), and the old number is some other joint's.
    Object.assign(k, { mech: { bodyOf: [3], joints: [{ bodyA: 0, bodyB: 1 }, { bodyA: 3, bodyB: 2 }] }, kin: { jointAngles: [7, -0.2], parentLink: () => ({ joint: 1 }) } });
    k.setup.onMoved();
    expect(page.paused).toBe(false);
    k.kin.jointAngles[1] = -0.42;
    k.setup.onMoved();
    expect(page.paused).toBe(true);
    expect((globalThis as any).window.sweepTurned(0)).toBeCloseTo(0.42, 12);
  });
});

describe("what a run of the sweep's motor is worth", () => {
  const run = { over: false, ran: true, furthest: 1, asked: Math.PI, seconds: 60, said: '' };

  it('counts where it came to an end, or as far as the check', () => {
    expect(motorGuardOf({ ...run, over: true })).toBe(null);
    expect(motorGuardOf({ ...run, furthest: 3.2 })).toBe(null);
  });

  it('says where the last guard cut it off, and where it never started', () => {
    expect(motorGuardOf(run)).toBe('cut off still turning after 60 s, at 57 of 180 degrees');
    expect(motorGuardOf({ ...run, ran: false, furthest: 0 })).toBe('the motor did not start');
    expect(motorGuardOf({ ...run, ran: false, furthest: 0, said: "The motor can't turn: it's jammed" })).toBe('the motor did not start: "The motor can\'t turn: it\'s jammed"');
  });

  it('shows nothing by hand where it was cut off', () => {
    const fn = { control: 'p1 motor', moves: ['p2 gear'] };
    const record = (more: object) => ({ verdict: 'not shown', why: 'A: p2 gear not moved', A: [{ control: 'p1 motor', went: 0, stops: [] }], B: [{ control: 'p1 motor', seen: true, moved: ['p2 gear'], controlWent: [0, 57], went: { 'p2 gear': [0, 57] }, staysWent: {}, staysMoved: [], ...more }] });
    expect(judgedByHand(fn, record({}), undefined as any).verdict).toBe('shown');
    expect(judgedByHand(fn, record({ motorGuard: 'cut off still turning after 60 s, at 57 of 180 degrees' }), undefined as any).verdict).toBe('not shown');
  });

  it('keeps a place that is no number out of the furthest, and names its part', () => {
    const furthest = new Furthest();
    furthest.note('p2 gear', 1.234, 5);
    furthest.note('p2 gear', NaN, 9);
    furthest.note('p2 gear', 1, 7);
    expect(furthest.most.get('p2 gear')).toEqual([1.23, 7]);
    expect(noNumberWords([...furthest.noNumber])).toEqual(['not decided: the place of p2 gear was no number']);
    expect(noNumberWords([])).toEqual([]);
  });

  it('finds the parts without a number in the one reading of part A, a part listed to stay among them', () => {
    const refs = ['p2 gear', 'p3 beam', 'p4 axle'];
    expect(noNumberIn(refs, [[0, 90], [0, 0], [0, 0]])).toEqual([]);
    expect(noNumberIn(refs, [[0, 90], [NaN, 0], [0, NaN]])).toEqual(['p3 beam', 'p4 axle']);
    // Its sum over the turn had a step without one, and its place at the end is a number again.
    expect(noNumberIn(refs, [[0, 90], [0, 0], [0, 0]], [false, true, false])).toEqual(['p3 beam']);
  });

  it('does not decide a function with a part that had no number, whatever the others show', () => {
    const shown = { noNumber: 0, a: true, b: true, firstShort: false };
    expect(sweptVerdict(shown)).toBe('shown');
    for (const less of [{ a: false }, { b: false }, { firstShort: true }]) expect(sweptVerdict({ ...shown, ...less })).toBe('not shown');
    expect(sweptVerdict({ ...shown, noNumber: 1 })).toBe('not decided');
    expect(sweptVerdict({ ...shown, a: false, noNumber: 1 })).toBe('not decided');
  });

  it('withholds what a motor moved that was cut off', () => {
    const run = { guard: null, moved: ['p2 gear'], controlMoved: true };
    expect(shownByHand(run)).toEqual({ moved: ['p2 gear'], controlMoved: true });
    expect(shownByHand({ ...run, guard: 'cut off still turning after 60 s, at 57 of 180 degrees' })).toEqual({ moved: [], controlMoved: false });
  });
});
