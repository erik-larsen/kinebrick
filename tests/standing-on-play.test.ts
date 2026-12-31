import { existsSync } from 'node:fs';
import { Group, PerspectiveCamera, Vector3 } from 'three';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadModel, readParts } from '../scripts/load-model.ts';
import { partShapes } from '../scripts/part-shapes.ts';
import { Collisions, connectedPairs } from '../src/collisions.ts';
import { setUpInteraction, type InteractionSetup } from '../src/interaction.ts';
import { Kinematics } from '../src/kinematics.ts';
import { holdAgain, type Mechanism } from '../src/mechanism.ts';

// What one function leaves open on play, the next leaves so (Kinematics.standingGap). The 42124 Off-Road Buggy's motor steers it
// by an arm that swings in an arc, on a beam read as sliding straight: over to one side, the loops stand up to 0.8 LDU open.
// The next function's first step closed them, which turned the steering back; the step was refused, and Play stopped there: the
// drive "Stopped: it's jammed", the front springs "Stopped: no push of these parts moves anything". The page's own motor and
// spring rows, on a page of stand-ins, with the test for contacts.
const BUGGY = 'omr/42124-1 Off-Road Buggy.mpd';
const there = existsSync(BUGGY) && existsSync('ldraw/parts');
const STEERING_MOTOR = 0;
const ARM = 313; // on the steering motor's axle
const STEERED = [318, 343, 345]; // the beam the arm slides, and the front hubs
const FREED = new Set([358, 360]); // the pins let go for the steering alone
const DRIVE_MOTOR = 501;
const REAR_AXLE = 889;
const FRONT_ARMS = [325, 326];
const FRONT_SHOCKS = [359, 361];
const FRAME = 1 / 60;

const page = globalThis as any;
const was = { now: performance.now, document: page.document, window: page.window };
afterAll(() => {
  performance.now = was.now;
  Object.assign(page, { document: was.document, window: was.window });
});

describe.skipIf(!there)('the 42124, its steering left over to one side', () => {
  let play: ReturnType<typeof setUpInteraction>;
  let s: InteractionSetup;
  let free: Mechanism;
  let held: Mechanism;
  let scrub: Kinematics['scrub'];
  let parts: Awaited<ReturnType<typeof loadModel>>['parts'];
  let collisions: Collisions;
  let clock = 0;
  const from = new Vector3(900, 700, 1100);

  beforeAll(async () => {
    const loaded = await loadModel(BUGGY, true);
    parts = loaded.parts;
    scrub = loaded.kin.scrub;
    free = loaded.read(parts, FREED).mech;
    held = holdAgain(free, FREED);
    const read = readParts(BUGGY, true);
    const shapes = await partShapes(BUGGY, read.text, read.parts);
    collisions = new Collisions(parts.map((p, i) => (p.path || p.flexible ? [] : shapes[i].shape)), free.bodyOf, connectedPairs(free), parts.map((p) => p.matrix));
    performance.now = () => clock;
    const nothing = () => {};
    const element = () => ({ addEventListener: nothing, style: {}, offsetWidth: 0, offsetHeight: 0, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }) });
    page.document = { getElementById: element };
    page.window = { addEventListener: nothing, innerWidth: 800, innerHeight: 600 };
    s = {
      renderer: { domElement: element() } as any,
      camera: new PerspectiveCamera(),
      controls: { addEventListener: nothing } as any,
      ldrawSpace: new Group(),
      model: new Group().add(...parts.map(() => new Group())),
      partNames: parts.map((p) => p.name),
      mech: free,
      kin: new Kinematics(free),
      appearance: { update: nothing, flashBlocked: nothing } as any,
      partTitle: async (name) => name,
      onMoved: nothing,
      onFreezeChanged: nothing,
      onMotorChanged: nothing,
      onTurned: nothing,
      onDragEnded: nothing,
      onMotionStarted: nothing,
      allowScrub: () => null,
      scrubLimit: 0,
      blockedBy: () => collisions.check(parts.map((p, i) => s.kin.poses[s.mech.bodyOf[i]].clone().multiply(p.matrix))) ?? s.kin.atLimit(),
      slideOf: () => null,
      stickOf: () => null,
      shiftStick: nothing,
      shift: nothing,
      pinsToFree: async () => [],
      pinsToShift: async () => ({ pins: [], why: null }),
      freePins: nothing,
    } as InteractionSetup;
    play = setUpInteraction(s);
  }, 120_000);

  // The model as a row leaves it, or as built, read for the next: with its pins free or held, on its wheels or lifted.
  function show(mech: Mechanism, lifted: boolean, as?: Kinematics) {
    const joined = connectedPairs(mech);
    const built = parts.map((p) => p.matrix);
    for (const pair of collisions.faceToFace(mech, built).keys()) joined.add(pair);
    collisions.watch(mech.bodyOf, joined, built);
    collisions.ignored = new Set(mech.loose);
    s.mech = mech;
    s.kin = Object.assign(new Kinematics(mech, { lifted }), { scrub });
    if (as) s.kin.poseAs(as.poses, as.jointAngles);
  }
  const frame = async () => {
    clock += 1000 * FRAME;
    play.runMotor(FRAME);
    await new Promise((done) => setTimeout(done));
  };
  const steered = () => s.kin.jointAngles[s.kin.parentLink(s.mech.bodyOf[ARM])!.joint];
  // Where a part is on the car: its turn counted at a stud.
  const onCar = (part: number) => s.kin.poses[0].clone().invert().multiply(s.kin.poses[s.mech.bodyOf[part]]).multiply(parts[part].matrix).elements.slice();
  const apart = (a: number[], b: number[]) => Math.max(...a.map((x, k) => Math.abs(x - b[k]) * (k >= 12 ? 1 : 20)));

  // The steering's own row, until its motor turns back at an end and the frames asked after it.
  async function steerOver(after = 0) {
    show(free, false);
    play.startMotor(STEERING_MOTOR, from, false, () => {}, false);
    let most = 0;
    for (let i = 0; i < 600; i++) {
      await frame();
      if (Math.abs(steered()) < most - 0.02) break;
      most = Math.max(most, Math.abs(steered()));
    }
    for (let i = 0; i < after; i++) await frame();
    play.stopMotor();
    expect(s.kin.loopOpening().most).toBeGreaterThan(0.1); // what it leaves open, or this tells nothing
  }

  const rows = {
    'the drive goes': { lifted: false, control: REAR_AXLE, goes: 30, start: (tell: (text: string) => void) => play.startMotor(DRIVE_MOTOR, from, false, tell, false, undefined, [], false, true) },
    'the front springs are pushed and come home': { lifted: true, control: FRONT_ARMS[0], goes: 5, start: () => play.startSpring(FRONT_ARMS, FRONT_SHOCKS) },
  };
  it.each(Object.entries(rows))('%s, and the steering stays', async (_, { lifted, control, goes, start }) => {
    for (const after of [0, 4]) {
      await steerOver(after);
      const left = s.kin;
      show(held, lifted, left);
      const [at, stood] = [onCar(control), STEERED.map(onCar)];
      let told = '';
      expect(start((text) => (told = text)) ?? '').toBe('');
      let [went, strayed] = [0, 0];
      for (let i = 0; i < 240 && (i === 0 || play.motorRunning()); i++) {
        await frame();
        went = Math.max(went, apart(at, onCar(control)));
        strayed = Math.max(strayed, apart(stood[0], onCar(STEERED[0])));
      }
      if (play.motorRunning()) play.stopMotor();
      expect(told).toBe('');
      expect(went).toBeGreaterThan(goes);
      expect(strayed).toBeLessThan(0.2);
    }
  }, 120_000);

  // Only what stays where it stood is left open: the steering's own joints close as it goes back to the middle.
  it('turned back to the middle afresh, the steering closes as it goes', async () => {
    show(free, false);
    const built = STEERED.map(onCar);
    await steerOver();
    show(free, false, s.kin);
    const body = s.mech.bodyOf[ARM];
    const { joint } = s.kin.parentLink(body)!;
    const back = -s.kin.jointAngles[joint];
    s.kin.holdWhatTheDragDoesntNeed(body, () => s.kin.jointMotion(joint) !== null, joint);
    let went = 0;
    for (let i = 0; i < 10; i++) went += s.kin.turnJoint(joint, back / 10, () => s.blockedBy() === null);
    s.kin.letGoAfterDrag();
    expect(went).toBeCloseTo(back, 6);
    expect(s.kin.loopOpening().most).toBeLessThan(0.05);
    STEERED.forEach((p, i) => expect(apart(built[i], onCar(p))).toBeLessThan(0.5));
  }, 120_000);
});

// Its own gaps are not what stood open before: the 42122 Jeep's steering, on the ground, leaves its loops up to 0.02 LDU open,
// by exact steps too and on its way back. Kept as they stood where its motor began afresh, they took the rear axle p157 along.
const JEEP = 'omr/42122-1 Jeep Wrangler.mpd';
it.skipIf(!existsSync(JEEP) || !existsSync('ldraw/parts'))('a control goes on with the gaps it opened itself, another leaves them', async () => {
  const loaded = await loadModel(JEEP, true);
  const kin = Object.assign(new Kinematics(loaded.mech), { scrub: loaded.kin.scrub });
  const [steering, rearAxle] = [85, 157].map((part) => loaded.mech.bodyOf[part]);
  const joint = (body: number) => kin.parentLink(body)!.joint;
  // What a drag of a part begun here takes for standing open before it.
  const standing = (body: number) => {
    kin.letGoAfterDrag();
    kin.holdWhatTheDragDoesntNeed(body, () => true, joint(body));
    return [...(kin as unknown as { standingOpen(): Map<number, unknown> }).standingOpen().keys()];
  };
  for (const turns of [[-0.0233], [0.0262, 0.0043, -0.02]]) {
    const start = kin.snapshot();
    kin.holdWhatTheDragDoesntNeed(steering, () => true, joint(steering));
    for (const by of turns) kin.turnJoint(joint(steering), by);
    expect(kin.loopOpening().most).toBeGreaterThan(0.002); // or this tells nothing
    const left = kin.snapshot();
    expect(standing(steering)).toEqual([]);
    kin.restore(start);
    kin.restore(left); // put back, it still knows
    expect(standing(steering)).toEqual([]);
    expect(standing(rearAxle)).not.toEqual([]);
    kin.letGoAfterDrag();
    kin.restore(start);
  }
}, 120_000);
