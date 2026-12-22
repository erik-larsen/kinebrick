import { describe, expect, it } from 'vitest';
import { uprightSteps } from '../src/first-steps.ts';
import { runSteps } from '../src/pieces.ts';

// A stick in a gate goes across only upright: before a row slides it, or puts it back from a slide,
// it is turned back to its angle as loaded, whatever tilted it (uprightSteps in src/first-steps.ts;
// the 42082's gate knob, 22 December 2026). A stand-in for the viewer: one part on one joint.
describe('a control turned back upright before it slides', () => {
  const viewer = (angle: number, kind = 'revolute') => {
    const kin = {
      whole: (body: number) => body,
      jointAngles: [angle],
      parentLink: () => ({ joint: 0 }),
      turnsLikeAKnob: () => false,
      jointMotion: () => [1],
      holdWhatTheDragDoesntNeed: () => {},
      letGoAfterDrag: () => {},
      turnJoint: (_joint: number, by: number) => { kin.jointAngles[0] += by; return by; },
    };
    const k = { mech: { bodyOf: [0], roles: [''], joints: [{ kind }] }, kin, setup: { slideOf: () => null, blockedBy: () => null, onDragEnded: () => {} } };
    runSteps(uprightSteps(k, 0, Infinity));
    return kin.jointAngles[0];
  };
  it('goes back to its angle as loaded', () => {
    expect(viewer(0.3)).toBeCloseTo(0, 9);
    expect(viewer(-0.5)).toBeCloseTo(0, 9);
  });
  it('keeps its whole turns, where it is a shaft that has spun', () => {
    expect(viewer(4 * Math.PI + 0.3)).toBeCloseTo(4 * Math.PI, 9);
  });
  it('is left alone where it stands upright, or hangs on a slide', () => {
    expect(viewer(0.01)).toBe(0.01);
    expect(viewer(0.3, 'slide')).toBe(0.3);
  });
});
