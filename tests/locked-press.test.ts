import { existsSync } from 'node:fs';
import { BoxGeometry, Group, Mesh, PerspectiveCamera, Vector3 } from 'three';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { setUpInteraction, type InteractionSetup } from '../src/interaction.ts';
import { Kinematics } from '../src/kinematics.ts';

// A press on a part that a worm holds (takePart in src/interaction.ts), on a page of stand-ins: it is refused
// as locked only where no step on play turns it, and what that question costs is bounded (the orchestrator's
// order of 25 December 2026): one step tried, no holds chosen again, and nothing asked at a second press.
const FILE = 'omr/8416-1 Forklift.mpd';
const LOCKED = 8; // takes no step
const ON_PLAY = 240; // takes one on play

const page = globalThis as any;
const was = { document: page.document, window: page.window };
afterAll(() => Object.assign(page, was));

async function viewer() {
  const { mech, kin, parts } = await loadModel(FILE, true);
  const listeners = new Map<string, ((e: any) => void)[]>();
  const element = () => ({ addEventListener: () => {}, style: {}, textContent: '', offsetWidth: 0, offsetHeight: 0, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }) });
  const label = element();
  const canvas = { ...element(), setPointerCapture: () => {}, releasePointerCapture: () => {}, hasPointerCapture: () => false, addEventListener: (type: string, f: (e: any) => void) => listeners.set(type, [...(listeners.get(type) ?? []), f]) };
  page.document = { getElementById: () => label };
  page.window = { addEventListener: () => {}, innerWidth: 800, innerHeight: 600 };
  const model = new Group();
  parts.forEach((p, i) => {
    const object = new Group();
    // Only the parts pressed have a shape, so that nothing stands before them.
    if (i === LOCKED || i === ON_PLAY) object.add(new Mesh(new BoxGeometry(8, 8, 8)));
    object.userData.partIndex = i;
    object.applyMatrix4(kin.poses[mech.bodyOf[i]].clone().multiply(p.matrix));
    model.add(object);
  });
  const ldrawSpace = new Group().add(model);
  ldrawSpace.updateMatrixWorld(true);
  const camera = new PerspectiveCamera(45, 800 / 600, 1, 1e5);
  const nothing = () => {};
  const s: InteractionSetup = {
    renderer: { domElement: canvas } as any, camera, controls: { addEventListener: nothing } as any, ldrawSpace, model,
    partNames: parts.map((p) => p.name), mech, kin, appearance: { update: nothing, flashBlocked: nothing } as any,
    partTitle: async (name) => name,
    onMoved: nothing, onFreezeChanged: nothing, onMotorChanged: nothing, onTurned: nothing, onDragEnded: nothing, onMotionStarted: nothing,
    allowScrub: () => null, scrubLimit: 0, blockedBy: () => null, slideOf: () => null, stickOf: () => null, shiftStick: nothing, shift: nothing,
    pinsToFree: async () => [], pinsToShift: async () => ({ pins: [], why: null }), freePins: nothing,
  };
  setUpInteraction(s);
  const send = (type: string) => {
    for (const f of listeners.get(type) ?? []) f({ clientX: 400, clientY: 300, pointerId: 1, button: 0, stopImmediatePropagation: nothing, preventDefault: nothing });
  };
  // A press on the part, looked at straight on, and its release: what the label said.
  const press = (part: number) => {
    const middle = new Vector3().setFromMatrixPosition(model.children[part].matrixWorld);
    camera.position.copy(middle).add(new Vector3(300, 200, 100));
    camera.lookAt(middle);
    camera.updateMatrixWorld(true);
    label.textContent = '';
    send('pointerdown');
    const said = label.textContent;
    send('pointerup');
    return said;
  };
  return { kin, press };
}

describe.skipIf(!existsSync(FILE) || !existsSync('ldraw/parts'))('a press on a part that a worm holds', () => {
  it('refuses it after one step on play that goes nowhere, and at once when pressed again', async () => {
    const { kin, press } = await viewer();
    const asked = vi.spyOn(kin, 'stepsOnPlay');
    const steps = vi.spyOn(kin as any, 'stepGoes');
    const inFull = vi.spyOn(kin, 'dragMoves');
    expect(press(LOCKED)).toContain('can only be turned from the worm');
    expect(asked).toHaveBeenCalledTimes(1);
    expect(steps.mock.calls.length).toBeLessThanOrEqual(1);
    expect(press(LOCKED)).toContain('can only be turned from the worm');
    expect(asked).toHaveBeenCalledTimes(1);
    expect(inFull).not.toHaveBeenCalled();
    // Something changed since (the tyres may scrub more): asked again.
    kin.scrub += 0.01;
    press(LOCKED);
    expect(asked).toHaveBeenCalledTimes(2);
  });

  it('leaves the drag as it was by the step it tries', async () => {
    const { kin } = await viewer();
    for (const part of [LOCKED, ON_PLAY]) {
      const body = kin.mech.bodyOf[part];
      const joint = kin.parentLink(body)!.joint;
      kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
      const [drag, was, state] = [kin.drag, kin.drag.copy(), kin.snapshot()];
      expect(kin.stepsOnPlay(joint)).toBe(part === ON_PLAY);
      expect(kin.drag).toBe(drag);
      expect(kin.drag).toEqual(was);
      expect(Kinematics.sameState(kin.snapshot(), state)).toBe(true);
      kin.letGoAfterDrag();
    }
  });

  it('takes one that a step on play turns', async () => {
    const { kin, press } = await viewer();
    const before = kin.snapshot();
    expect(press(ON_PLAY)).not.toContain('worm');
    // The step tried is undone.
    expect(Kinematics.sameState(kin.snapshot(), before)).toBe(true);
  });
});

const CRANE = 'omr/8258-1 Crane Truck.mpd';
it.skipIf(!existsSync(CRANE) || !existsSync('ldraw/parts'))('a part at an end of its travel is asked the other way too', async () => {
  const { mech, kin } = await loadModel(CRANE, true);
  const joint = kin.parentLink(mech.bodyOf[1221])!.joint;
  kin.holdWhatTheDragDoesntNeed(mech.bodyOf[1221], () => kin.jointMotion(joint) !== null, joint);
  const steps = vi.spyOn(kin as any, 'stepGoes');
  expect(kin.stepsOnPlay(joint)).toBe(true);
  expect(steps.mock.calls.map(([, way]) => way)).toEqual([1, -1]);
});
