import { existsSync } from 'node:fs';
import { BoxGeometry, Group, Mesh, PerspectiveCamera, Vector3 } from 'three';
import { afterAll, describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { setUpInteraction, type InteractionSetup } from '../src/interaction.ts';
import { Kinematics } from '../src/kinematics.ts';

// A part that turns like a knob goes with the hand (turnTowards in src/interaction.ts), whichever of its joint's two
// bodies it is. The 42037's steering gear p349 is the first (bodyA), as 528 of the 11,917 knobs of all the sets are: it
// turned against the hand, and at an end of its travel a pull home was a pull further on. The lift arm p438 is the second,
// as most are. Each is held beside its axle on the side nearest the camera, seen along the axle at a slant and side-on.
const FILE = 'omr/42037-1 Formula Off-Roader.mpd';
const [FIRST, SECOND] = [349, 438];
const [WIDTH, HEIGHT] = [800, 600];

const page = globalThis as any;
const was = { document: page.document, window: page.window, requestAnimationFrame: page.requestAnimationFrame };
afterAll(() => Object.assign(page, was));

// The part pressed, and the hand moved a little the way the point under it goes as the joint turns by `way`: how far that point then
// went on the screen along the hand's way, in pixels.
async function drag(part: number, slant: number, way: number) {
  const { mech, parts } = await loadModel(FILE, true);
  const kin = new Kinematics(mech, { lifted: true });
  const body = mech.bodyOf[part];
  const { joint } = kin.parentLink(body)!;
  expect(mech.joints[joint].bodyA === body).toBe(part === FIRST);
  expect(kin.turnsLikeAKnob(body)).toBe(true);

  // The camera, `slant` radians off the plane that the part turns in, and the point held, 20 LDU off the axle towards it.
  const { point: on, dir } = kin.jointAxisNow(joint);
  const middle = new Vector3().setFromMatrixPosition(parts[part].matrix);
  const hub = on.addScaledVector(dir, middle.sub(on).dot(dir));
  const out = new Vector3(0.3, 0.5, 0.8).cross(dir).normalize();
  const held = hub.clone().addScaledVector(out, 20);
  const camera = new PerspectiveCamera(45, WIDTH / HEIGHT, 1, 1e5);
  camera.position.copy(hub).addScaledVector(out, 600 * Math.cos(slant)).addScaledVector(dir, 600 * Math.sin(slant));
  camera.lookAt(held);
  camera.updateMatrixWorld(true);
  const local = held.clone().applyMatrix4(kin.poses[body].clone().invert());
  const onScreen = (p: Vector3) => {
    const q = p.clone().project(camera);
    return [((q.x + 1) / 2) * WIDTH, ((1 - q.y) / 2) * HEIGHT];
  };
  const pointNow = () => onScreen(local.clone().applyMatrix4(kin.poses[body]));

  // The model as drawn: only the part held has a shape, a small block where the hand takes it.
  const model = new Group();
  parts.forEach((_, i) => {
    const object = new Group();
    object.userData.partIndex = i;
    if (i === part) {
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
  const s: InteractionSetup = {
    renderer: { domElement: canvas } as any, camera, controls: { addEventListener: nothing } as any, ldrawSpace, model,
    partNames: parts.map((p) => p.name), mech, kin, appearance: { update: nothing, flashBlocked: nothing } as any,
    partTitle: async (name) => name,
    onMoved: nothing, onFreezeChanged: nothing, onMotorChanged: nothing, onTurned: nothing, onDragEnded: nothing, onMotionStarted: nothing,
    allowScrub: () => null, scrubLimit: 0, blockedBy: () => null, slideOf: () => null, stickOf: () => null, shiftStick: nothing, shift: nothing,
    pinsToFree: async () => [], pinsToShift: async () => ({ pins: [], why: null }), freePins: nothing,
  };
  const hand = setUpInteraction(s);
  const draw = () => {
    for (const f of frames.splice(0)) f(performance.now());
  };
  const send = (type: string, [x, y]: number[]) => {
    for (const f of listeners.get(type) ?? []) f({ clientX: x, clientY: y, pointerId: 1, button: 0, stopImmediatePropagation: nothing, preventDefault: nothing });
    draw();
  };

  // The way the point held goes on the screen: worked out here from the joint's own angle, and not from what the hand asks.
  const start = pointNow();
  const state = kin.snapshot();
  kin.turnJoint(joint, 0.02 * way);
  const there = pointNow();
  kin.restore(state);
  const far = Math.hypot(there[0] - start[0], there[1] - start[1]);
  const goes = [(there[0] - start[0]) / far, (there[1] - start[1]) / far];
  send('pointerdown', start);
  for (let i = 1; i <= 5; i++) send('pointermove', [start[0] + 2 * i * goes[0], start[1] + 2 * i * goes[1]]);
  // A frame turns the part for so many milliseconds, so how many frames it takes to catch up with the hand depends on the machine.
  for (let i = 0; i < 100 && hand.dragBusy(); i++) draw();
  const end = pointNow();
  const turned = kin.jointAngles[joint] - state.jointAngles[joint];
  send('pointerup', start);
  return { along: (end[0] - start[0]) * goes[0] + (end[1] - start[1]) * goes[1], turned: turned * way };
}

describe.skipIf(!existsSync(FILE) || !existsSync('ldraw/parts'))('a part that turns like a knob goes with the hand', () => {
  const cases = [FIRST, SECOND].flatMap((part) => [0.9, 0.05].flatMap((slant) => [1, -1].map((way) => [part, slant, way] as const)));
  it.each(cases)('p%i, seen %f radian off its plane, pulled so that its joint turns by %i', async (part, slant, way) => {
    const { along, turned } = await drag(part, slant, way);
    expect(turned).toBeGreaterThan(0.01);
    expect(along).toBeGreaterThan(8); // of the hand's 10 pixels
  });
});
