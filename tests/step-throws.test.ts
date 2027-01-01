import { existsSync } from 'node:fs';
import { BoxGeometry, Group, Mesh, PerspectiveCamera, Vector3 } from 'three';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { setUpInteraction, type InteractionSetup } from '../src/interaction.ts';
import { Kinematics } from '../src/kinematics.ts';
import { PageErrors } from '../src/page-errors.ts';

// A solver's step that throws must not keep the part in the hand, nor the camera off (src/interaction.ts). Gate 766's sweep
// met one: the 42039's sprung arm, home again and dragged the other way, owed its turn for good, and let go the drag went on.
// The error itself is not hidden: it comes out of the frame, or of the let-go, for the page to show.
const FILE = 'omr/42037-1 Formula Off-Roader.mpd';
const PART = 438; // a lift arm that turns like a knob
const [WIDTH, HEIGHT] = [800, 600];
const page = globalThis as any;
const was = { document: page.document, window: page.window, requestAnimationFrame: page.requestAnimationFrame };
afterAll(() => Object.assign(page, was));

const has = existsSync(FILE) && existsSync('ldraw/parts');
const { mech, parts } = has ? await loadModel(FILE, true) : ({} as Awaited<ReturnType<typeof loadModel>>);

const fails = () => {
  throw new TypeError('a step that throws');
};
const failsToo = () => {
  throw new RangeError('the clean-up throws too');
};

// The model afresh, with a hand that can take the arm by the pointer.
function atTheModel() {
  const kin = new Kinematics(mech, { lifted: true });
  const body = mech.bodyOf[PART];
  const { joint } = kin.parentLink(body)!;
  const { point: on, dir } = kin.jointAxisNow(joint);
  const hub = on.addScaledVector(dir, new Vector3().setFromMatrixPosition(parts[PART].matrix).sub(on).dot(dir));
  const out = new Vector3(0.3, 0.5, 0.8).cross(dir).normalize();
  const held = hub.clone().addScaledVector(out, 20);
  const camera = new PerspectiveCamera(45, WIDTH / HEIGHT, 1, 1e5);
  camera.position.copy(hub).addScaledVector(out, 600 * Math.cos(0.9)).addScaledVector(dir, 600 * Math.sin(0.9));
  camera.lookAt(held);
  camera.updateMatrixWorld(true);

  // The model as drawn: only the part held has a shape, a small block where the hand takes it.
  const model = new Group();
  parts.forEach((_, i) => {
    const object = new Group();
    object.userData.partIndex = i;
    if (i === PART) {
      const block = new Mesh(new BoxGeometry(2, 2, 2));
      block.position.copy(held);
      object.add(block);
    }
    model.add(object);
  });
  const ldrawSpace = new Group().add(model);
  ldrawSpace.updateMatrixWorld(true);

  const nothing = () => {};
  const listeners = new Map<string, ((e: any) => void)[]>();
  const frames: ((now: number) => void)[] = [];
  const element = () => ({ addEventListener: nothing, style: {}, textContent: '', offsetWidth: 0, offsetHeight: 0, getBoundingClientRect: () => ({ left: 0, top: 0, width: WIDTH, height: HEIGHT }) });
  const canvas = { ...element(), setPointerCapture: nothing, releasePointerCapture: nothing, hasPointerCapture: () => false, addEventListener: (type: string, f: (e: any) => void) => listeners.set(type, [...(listeners.get(type) ?? []), f]) };
  page.document = { getElementById: element };
  page.window = { addEventListener: nothing, innerWidth: WIDTH, innerHeight: HEIGHT };
  page.requestAnimationFrame = (f: (now: number) => void) => frames.push(f);
  const controls = { addEventListener: nothing, enabled: true };
  const s: InteractionSetup = {
    renderer: { domElement: canvas } as any, camera, controls: controls as any, ldrawSpace, model,
    partNames: parts.map((p) => p.name), mech, kin, appearance: { update: nothing, flashBlocked: nothing } as any,
    partTitle: async (name) => name, rowPlayed: () => 4,
    onMoved: nothing, onFreezeChanged: nothing, onMotorChanged: nothing, onTurned: nothing, onDragEnded: nothing, onMotionStarted: nothing,
    allowScrub: () => null, scrubLimit: 0, blockedBy: () => null, slideOf: () => null, stickOf: () => null, shiftStick: nothing, shift: nothing,
    pinsToFree: async () => [], pinsToShift: async () => ({ pins: [], why: null }), freePins: nothing,
  };
  const hand = setUpInteraction(s);
  const draw = () => {
    for (const f of frames.splice(0)) f(performance.now());
  };
  const q = held.clone().project(camera);
  const [x, y] = [((q.x + 1) / 2) * WIDTH, ((1 - q.y) / 2) * HEIGHT];
  // Across the arm, so that it turns whichever way its axle is seen.
  const end = hub.clone().project(camera);
  const arm = [((end.x + 1) / 2) * WIDTH - x, ((1 - end.y) / 2) * HEIGHT - y];
  const long = Math.hypot(arm[0], arm[1]);
  const send = (type: string, far: number) => {
    for (const f of listeners.get(type) ?? []) f({ clientX: x - (arm[1] / long) * far, clientY: y + (arm[0] / long) * far, pointerId: 1, button: 0, stopImmediatePropagation: nothing, preventDefault: nothing });
  };
  const start = kin.jointAngles[joint];
  const { turnJoint } = kin;
  // Turns part of the way and throws, `then` what is to throw after it set (the turn itself puts back and lets go too).
  const partOfTheWay = (then: () => void = nothing): typeof turnJoint => function (this: Kinematics, j, angle, ...rest) {
    turnJoint.call(this, j, angle, ...rest);
    then();
    return fails();
  };
  const turnOn = () => hand.startMotor(PART, camera.position.clone(), true);
  return { kin, joint, start, camera, controls, s, hand, draw, send, partOfTheWay, turnOn };
}

// What the page's list says was under way as `run` threw.
function underWay(run: () => void) {
  try {
    run();
  } catch (err) {
    const { doing, part, joint, row } = new PageErrors().heard(err, (err as Error).message)!;
    return [(err as Error).message, doing, part, joint, row];
  }
  return 'nothing thrown';
}

// What the page's list has where the clean-up after `run` throws as well.
function listed(run: () => void) {
  const errors = new PageErrors();
  const said = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    run();
  } catch (err) {
    errors.heard(err, (err as Error).message);
  }
  said.mockRestore();
  return errors.list.map(({ words, doing }) => [words, doing]);
}

// Each test stands on its own model and hand, so that each fails by itself without what it is for.
describe.skipIf(!has)('a step that throws ends nothing but itself', () => {
  it('a drag: the move is over and the model where it stood; let go, the drag ends, though the last move throws too', () => {
    const { kin, joint, start, controls, hand, draw, send, partOfTheWay } = atTheModel();
    send('pointerdown', 0);
    expect([hand.dragState() !== null, controls.enabled]).toEqual([true, false]);
    kin.turnJoint = partOfTheWay();
    send('pointermove', 5);
    expect(underWay(draw)).toEqual(['a step that throws', 'drag', PART, joint, 4]);
    expect([hand.dragBusy(), kin.jointAngles[joint]]).toEqual([false, start]);
    send('pointermove', 8);
    expect(() => send('pointerup', 8)).toThrow('a step that throws');
    expect([hand.dragState(), hand.dragBusy(), controls.enabled]).toEqual([null, false, true]);
  });

  it('the letting go: the part is out of the hand, and taken again it turns', () => {
    const { kin, joint, start, controls, hand, draw, send } = atTheModel();
    const { letGoAfterDrag } = kin;
    send('pointerdown', 0);
    kin.letGoAfterDrag = fails;
    expect(underWay(() => send('pointerup', 0))).toEqual(['a step that throws', 'let go', PART, joint, null]);
    expect([hand.dragState(), controls.enabled]).toEqual([null, true]);
    kin.letGoAfterDrag = letGoAfterDrag;
    kin.letGoAfterDrag();
    send('pointerdown', 0);
    for (let k = 1; k <= 5; k++) {
      send('pointermove', 2 * k);
      for (let i = 0; i < 100 && hand.dragBusy(); i++) draw();
    }
    send('pointerup', 10);
    expect(Math.abs(kin.jointAngles[joint] - start)).toBeGreaterThan(0.01);
    expect([hand.dragState(), controls.enabled]).toEqual([null, true]);
  });

  it('a part kept turning: it stops, with its reason, and the next frame throws nothing', () => {
    const { kin, joint, start, hand, partOfTheWay, turnOn } = atTheModel();
    turnOn();
    expect(hand.motorRunning()).toBe(true);
    kin.turnJoint = partOfTheWay();
    expect(underWay(() => hand.runMotor(0.05))).toEqual(['a step that throws', 'motor', PART, joint, 4]);
    expect([hand.motorRunning(), hand.motorEnded(), kin.jointAngles[joint]]).toEqual([false, 'Stopped: something went wrong in this motion, and it was put back', start]);
    hand.runMotor(0.05);
  });

  it("the card's first steps, cut off between two pieces as by a Reset, let go of their holds", () => {
    const { kin, camera, hand } = atTheModel();
    const steps = hand.turnPartSteps(PART, 0.05, camera.position, 0.01);
    expect(steps.next().done).toBe(false);
    const letsGo = vi.spyOn(kin, 'letGoAfterDrag');
    steps.return(0);
    expect(letsGo).toHaveBeenCalledTimes(1);
  });
});

describe.skipIf(!has)('where the clean-up after a step that throws does too, the cause is heard, first', () => {
  it('a drag whose putting back throws: nothing more is owed', () => {
    const { kin, hand, draw, send, partOfTheWay } = atTheModel();
    send('pointerdown', 0);
    kin.turnJoint = partOfTheWay(() => (kin.restore = failsToo));
    send('pointermove', 5);
    expect(listed(draw)).toEqual([['a step that throws', 'drag'], ['the clean-up throws too', 'drag']]);
    expect(hand.dragBusy()).toBe(false);
  });

  it('a last move whose letting go throws: the part is out of the hand', () => {
    const { kin, controls, hand, send, partOfTheWay } = atTheModel();
    send('pointerdown', 0);
    kin.turnJoint = partOfTheWay(() => (kin.letGoAfterDrag = failsToo));
    send('pointermove', 5);
    expect(listed(() => send('pointerup', 5))).toEqual([['a step that throws', 'drag'], ['the clean-up throws too', 'let go']]);
    expect([hand.dragState(), hand.dragBusy(), controls.enabled]).toEqual([null, false, true]);
  });

  it('a part kept turning whose stopping throws: it turns no more', () => {
    const { kin, s, hand, partOfTheWay, turnOn } = atTheModel();
    turnOn();
    expect(hand.motorRunning()).toBe(true);
    kin.turnJoint = partOfTheWay();
    s.onMotorChanged = failsToo;
    expect(listed(() => hand.runMotor(0.05))).toEqual([['a step that throws', 'motor'], ['the clean-up throws too', 'motor']]);
    expect(hand.motorRunning()).toBe(false);
    hand.runMotor(0.05);
  });

  it("the card's first steps whose letting go throws", () => {
    const { kin, camera, hand, partOfTheWay } = atTheModel();
    kin.turnJoint = partOfTheWay(() => (kin.letGoAfterDrag = failsToo));
    expect(listed(() => hand.turnPart(PART, 0.05, camera.position))).toEqual([['a step that throws', 'other'], ['the clean-up throws too', 'other']]);
  });

  it('the question whether the scrub holds a part that a worm is said to hold: the scrub allowed is what it was', () => {
    const { kin, turnOn } = atTheModel();
    const { scrub } = kin;
    let asked = 0;
    kin.holdWhatTheDragDoesntNeed = () => {
      if (++asked === 1) {
        kin.scrubNeeded = 0;
        return true;
      }
      kin.letGoAfterDrag = failsToo;
      return fails();
    };
    kin.jointMotion = () => null;
    expect(listed(turnOn)).toEqual([['a step that throws', 'other'], ['the clean-up throws too', 'other']]);
    expect([asked, kin.scrub, kin.scrubNeeded]).toEqual([2, scrub, 0]);
  });
});
