import { existsSync } from 'node:fs';
import { Matrix4, PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { partShapes } from '../scripts/part-shapes.ts';
import { Collisions, connectedPairs } from '../src/collisions.ts';
import { uprightSteps } from '../src/first-steps.ts';
import { neverStops } from '../src/mechanism.ts';
import { runSteps, turnInPieces } from '../src/pieces.ts';

// A stick in a gate goes across only upright: before a row slides it, or puts it back from a slide,
// it is turned back to its angle as loaded, whatever tilted it (uprightSteps in src/first-steps.ts;
// the 42082's gate knob, 22 December 2026), unless it can go as it stands. A stand-in for the viewer: one part on one joint.
describe('a control turned back upright before it slides', () => {
  // `by`: how far it is to slide; `bars`: from how far on something is in its way.
  const viewer = (angle: number, kind = 'revolute', by?: number, bars = Infinity) => {
    const kin = {
      whole: (body: number) => body,
      jointAngles: [angle],
      parentLink: () => ({ joint: 0 }),
      poses: [new Matrix4()],
      turnsLikeAKnob: () => false,
      jointMotion: () => [1],
      holdWhatTheDragDoesntNeed: () => {},
      letGoAfterDrag: () => {},
      turnJoint: (_joint: number, by: number) => { kin.jointAngles[0] += by; return by; },
    };
    const k = { mech: { bodyOf: [0], roles: [''], joints: [{ kind, from: new Vector3(), to: new Vector3(0, 0, 5), bodyA: 0 }] }, kin, matrices: () => [new Matrix4()], collisions: () => ({ check: ([m]: Matrix4[]) => (Math.abs(m.elements[14]) >= bars ? [0, 1] : null) }), setup: { slideOf: () => null, blockedBy: () => null, onDragEnded: () => {} } };
    runSteps(uprightSteps(k, 0, Infinity, by));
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
  it('is left as it stands where nothing is in its way, and turned back where something is', () => {
    expect(viewer(0.3, 'revolute', -16)).toBe(0.3);
    expect(viewer(0.3, 'revolute', 16, 17)).toBe(0.3);
    expect(viewer(0.3, 'revolute', 16, 16)).toBeCloseTo(0, 9);
    expect(viewer(0.3, 'revolute', -40, 3)).toBeCloseTo(0, 9);
  });
});

// The 8837 Pneumatic Excavator's knob steers the wheels as it is pushed down, and slews the upper body as it is
// pulled up 16 LDU (functions 4 and 5). Pushed down again for the steering row after the turntable row, it was
// turned back first, 100 degrees, and the upper body came back 33 with it (the card's test, 23 December 2026).
const file = 'omr/8837-1 Pneumatic Excavator.mpd';
describe("the 8837's knob, turned by one row and slid for the next", () => {
  const [KNOB, UPPER, CHASSIS, RACK] = [227, 54, 0, 19];
  // The model as far as turning the knob needs it, the knob pulled up `up` LDU.
  async function viewer(up: number) {
    const model = await loadModel(file, true);
    const shapes = await partShapes(file, model.text, model.parts);
    const knob = model.mech.bodies[model.mech.bodyOf[KNOB]].parts;
    const placed = model.parts.map((p, i) => (knob.includes(i) ? { ...p, matrix: new Matrix4().makeTranslation(0, -up, 0).multiply(p.matrix) } : p));
    const { mech, kin } = model.read(placed);
    const collisions = new Collisions(shapes.map((s, i) => (mech.roles[i] === 'air hose' ? [] : s.shape)), mech.bodyOf, connectedPairs(mech), placed.map((p) => p.matrix));
    collisions.ignored = neverStops(mech);
    const matrices = () => placed.map((p, i) => kin.poses[mech.bodyOf[i]].clone().multiply(p.matrix));
    const joint = kin.parentLink(mech.bodyOf[KNOB])!.joint;
    const turn = (angle: number) => {
      kin.holdWhatTheDragDoesntNeed(mech.bodyOf[KNOB], () => kin.jointMotion(joint) !== null, joint);
      const went = runSteps(turnInPieces(kin, joint, angle, () => collisions.check(matrices()) === null, Infinity));
      kin.letGoAfterDrag();
      return went;
    };
    const interaction = { *turnPartSteps(_part: number, angle: number) { turn(angle); } };
    const k = { mech, kin, matrices, collisions: () => collisions, interaction, setup: { camera: new PerspectiveCamera(), slideOf: () => null, blockedBy: () => collisions.check(matrices()), onDragEnded: () => {} } };
    // How far a part has turned against the chassis since it was last asked, in degrees.
    const seen = (part: number) => matrices()[CHASSIS].invert().multiply(matrices()[part]);
    const last = new Map([UPPER, RACK].map((part) => [part, seen(part)]));
    const moved = (part: number) => {
      const by = last.get(part)!.clone().invert().multiply(seen(part));
      last.set(part, seen(part));
      return Math.max((Math.acos(Math.min(1, (by.elements[0] + by.elements[5] + by.elements[10] - 1) / 2)) * 180) / Math.PI, new Vector3().setFromMatrixPosition(by).length());
    };
    return { k, turn, moved, angle: () => kin.jointAngles[joint] };
  }

  it.skipIf(!existsSync(file) || !existsSync('ldraw/parts'))('is pushed down as it stands: the upper body stays where the turntable row left it', async () => {
    const { k, turn, moved, angle } = await viewer(16);
    const went = turn((100 * Math.PI) / 180);
    expect(went).toBeCloseTo((100 * Math.PI) / 180, 6);
    expect(moved(UPPER)).toBeCloseTo(100 / 3, 1);
    runSteps(uprightSteps(k, KNOB, Infinity, 16));
    expect(angle()).toBeCloseTo(went, 9);
    expect(moved(UPPER)).toBeLessThan(0.01);
    // As it was: turned back, whatever its way.
    runSteps(uprightSteps(k, KNOB, Infinity));
    expect(moved(UPPER)).toBeCloseTo(100 / 3, 1);
  }, 120_000);

  it.skipIf(!existsSync(file) || !existsSync('ldraw/parts'))('is pulled up as it stands: the wheels stay steered', async () => {
    const { k, turn, moved, angle } = await viewer(0);
    const went = turn(1);
    expect(went).toBeCloseTo(1, 6);
    expect(moved(RACK)).toBeGreaterThan(10);
    runSteps(uprightSteps(k, KNOB, Infinity, -16));
    expect(angle()).toBeCloseTo(went, 9);
    expect(moved(RACK)).toBeLessThan(0.01);
  }, 120_000);
});
