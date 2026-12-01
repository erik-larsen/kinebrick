import { afterEach, describe, expect, it } from 'vitest';
import { watchMotor } from '../scripts/drags/drag.ts';

// The viewer's motor as the sweep's motor run sees it: one joint, its angle after each frame's
// turn, setup.onMoved called once a frame, and pauseMotor. The angles are the 42129 Zetros Truck's
// steering motor (function 5) as the viewer turned it on 1 December 2026: out to the end of the
// rack's travel at 0.4086, which it stayed at for one frame, then back the other way.
const SWING = [0.1571, 0.3142, 0.3878, 0.4086, 0.2516, 0.1843, 0.1224, 0.0865, 0.0499, 0.0144, -0.0222];

function viewer() {
  const page = { angle: 0, paused: false, frames: 0, moved: 0 };
  const k = {
    kin: { jointAngles: [0], parentLink: () => ({ joint: 0 }) },
    mech: { bodyOf: [0] },
    interaction: { motorPart: () => 0, pauseMotor: (paused: boolean) => (page.paused = paused) },
    setup: { onMoved: () => page.moved++ },
  };
  (globalThis as any).window = { kinebrick: k, sweepSnap: { jointAngles: [0] } };
  // Runs the motor's frames through `angles`, as long as it isn't paused.
  const run = (angles: number[]) => {
    for (const a of angles) {
      if (page.paused) return;
      k.kin.jointAngles[0] = a;
      page.frames++;
      k.setup.onMoved();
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

  it('leaves a motor that does not come that far running', () => {
    const { page, run } = viewer();
    watchMotor({ asked: 0.41 });
    run(SWING);
    expect(page.paused).toBe(false);
    expect(page.frames).toBe(SWING.length);
  });

  it('puts the viewer\'s onMoved back', () => {
    const { page, k, run } = viewer();
    const own = k.setup.onMoved;
    watchMotor({ asked: 0.4 });
    expect(k.setup.onMoved).not.toBe(own);
    (globalThis as any).window.sweepUnwatch();
    expect(k.setup.onMoved).toBe(own);
    run(SWING);
    expect(page.paused).toBe(false);
  });
});
