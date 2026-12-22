import { existsSync } from 'node:fs';
import { BoxGeometry, Group, Mesh, PerspectiveCamera, Vector3 } from 'three';
import { afterAll, describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { AirPlay } from '../src/airPlay.ts';
import { setUpInteraction, type InteractionSetup } from '../src/interaction.ts';
import { Kinematics } from '../src/kinematics.ts';
import { pointDirections, sparingDirections } from '../src/push.ts';

// Parts the viewer's motor keeps moving by pushing them (startPush and runPush in src/interaction.ts), on
// a page of stand-ins: what two rows of the Mechanisms card did in gate 757's tests.
const page = globalThis as any;
const was = { document: page.document, window: page.window };
afterAll(() => Object.assign(page, was));

async function viewer(file: string) {
  const { mech, parts } = await loadModel(file, true);
  const element = () => ({ addEventListener: () => {}, style: {}, offsetWidth: 0, offsetHeight: 0, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }) });
  page.document = { getElementById: element };
  page.window = { addEventListener: () => {}, innerWidth: 800, innerHeight: 600 };
  const nothing = () => {};
  const ldrawSpace = new Group();
  ldrawSpace.rotation.x = Math.PI;
  const model = new Group();
  for (const _ of parts) {
    const object = new Group().add(new Mesh(new BoxGeometry(1, 1, 1)));
    object.matrixAutoUpdate = false;
    model.add(object);
  }
  ldrawSpace.add(model);
  const place = () => {
    parts.forEach((p, i) => model.children[i].matrix.copy(s.kin.poses[mech.bodyOf[i]]).multiply(p.matrix));
    ldrawSpace.updateMatrixWorld(true);
  };
  const s: InteractionSetup = {
    renderer: { domElement: element() } as any,
    camera: new PerspectiveCamera(),
    controls: { addEventListener: nothing } as any,
    ldrawSpace,
    model,
    partNames: parts.map((p) => p.name),
    mech,
    kin: new Kinematics(mech, { lifted: true }),
    appearance: { update: nothing, flashBlocked: nothing } as any,
    partTitle: async (name) => name,
    onMoved: place,
    onFreezeChanged: nothing,
    onMotorChanged: nothing,
    onTurned: nothing,
    onDragEnded: nothing,
    onMotionStarted: nothing,
    allowScrub: () => null,
    scrubLimit: 0,
    blockedBy: () => s.kin.atLimit(),
    slideOf: () => null,
    stickOf: () => null,
    shiftStick: nothing,
    shift: nothing,
    pinsToFree: async () => [],
    pinsToShift: async () => ({ pins: [], why: null }),
    freePins: nothing,
  };
  place();
  const interaction = setUpInteraction(s);
  // Seen from where the viewer's camera starts: to the right, above and in front.
  const seenFrom = new Vector3(0.9, 0.7, 1.1).multiplyScalar(1000);
  // `frames` frames of the motor, the first `first` seconds long; it rests after a slow one, by the clock.
  const run = async (frames: number, each: () => void = () => {}, first = 1 / 60) => {
    for (let i = 0; i < frames; i++) {
      interaction.runMotor(i ? 1 / 60 : first);
      each();
      await new Promise((r) => setTimeout(r, 5));
    }
  };
  // A part's pose against the frame's, and how far that has moved a point 20 LDU out.
  const pose = (part: number) => s.kin.poses[0].clone().invert().multiply(s.kin.poses[mech.bodyOf[part]]).elements.slice();
  const moved = (a: number[], b: number[]) => Math.max(...a.map((x, k) => Math.abs(x - b[k]) * (k >= 12 ? 1 : 20)));
  return { s, mech, interaction, seenFrom, run, pose, moved };
}

const CAFE_RACER = 'omr/8810-1 Cafe Racer.mpd';
const BMW = 'omr/42063-1 BMW R 1200 GS Adventure.mpd';
const TOW_TRUCK = 'omr/8285-1 Tow Truck.mpd';
const missing = (file: string) => !existsSync(file) || !existsSync('ldraw/parts');

describe('a part kept moving by a push', () => {
  // The 8810's swinging arm (p32) stands at the end of its shock absorbers' travel as built, and its
  // push starts on into that end: a first frame long enough for a whole step was refused, and the motor
  // stopped for good, having tried one way only.
  for (const first of [1 / 60, 1 / 20]) {
    it.skipIf(missing(CAFE_RACER))(`goes the other way where it starts at an end, its first frame ${Math.round(first * 1000)} ms (the 8810)`, async () => {
      const v = await viewer(CAFE_RACER);
      const from = v.pose(32);
      let most = 0;
      expect(v.interaction.startMotor(32, v.seenFrom, false, undefined, false, -1, [], true, false)).toBeNull();
      await v.run(120, () => (most = Math.max(most, v.moved(from, v.pose(32)))), first);
      expect(v.interaction.motorRunning()).toBe(true);
      expect(most).toBeGreaterThan(5);
    }, 60_000);
  }

  // The 42063's handlebars (p418), on ball joints, with its front suspension (p157's arm, the shock
  // absorber's rod p164) left part of the way in: steered, they pumped the suspension too.
  it.skipIf(missing(BMW))('works no spring where it can go without (the 42063)', async () => {
    const v = await viewer(BMW);
    const rod = v.mech.joints.findIndex((j) => j.kind === 'slide' && !!j.spring && [j.bodyA, j.bodyB].includes(v.mech.bodyOf[164]));
    const built = v.s.kin.slideOffset(rod);
    v.interaction.startMotor(157, v.seenFrom, false, undefined, false, 1, [], true, false);
    for (let i = 0; i < 100 && Math.abs(v.s.kin.slideOffset(rod) - built) < 4; i++) await v.run(1);
    v.interaction.stopMotor();
    const left = v.s.kin.slideOffset(rod);
    expect(Math.abs(left - built)).toBeGreaterThan(4);
    const bars = v.pose(418);
    let steered = 0;
    let slid = 0;
    expect(v.interaction.startMotor(418, v.seenFrom, false, undefined, false, undefined, [], false, false)).toBeNull();
    await v.run(40, () => {
      steered = Math.max(steered, v.moved(bars, v.pose(418)));
      slid = Math.max(slid, Math.abs(v.s.kin.slideOffset(rod) - left));
    });
    expect(steered).toBeGreaterThan(20);
    expect(slid).toBeLessThan(0.05);
  }, 60_000);

  // The 8285's wheel forks (p2060) tilt on their shock absorber: held still, it left the push only the
  // whole truck to roll along, which it did, the forks as built.
  it.skipIf(missing(TOW_TRUCK))('works its own spring rather than roll the whole model (the 8285)', async () => {
    const { mech, parts } = await loadModel(TOW_TRUCK, true);
    const kin = new Kinematics(mech, { lifted: false });
    new AirPlay(mech, parts).set(kin); // the air shut in its cylinders, as in the viewer
    const [forks, g] = [mech.bodyOf[2060], new Vector3(-120, -182, 672.4)];
    expect(sparingDirections(kin, forks, g)).toBe(2);
    kin.drag.springs = true;
    expect(pointDirections(kin, forks, g)).toBe(1);
  }, 60_000);
});

// The 8258's V8 row (the four rear wheels p4027 to p4030 turned together) and its Free wheels row (p4023)
// played after its steering row (the knob p1450), which leaves the truck steered: neither started in
// nine tries of nine (22 December 2026).
const CRANE_TRUCK = 'omr/8258-1 Crane Truck.mpd';
const REAR = [4027, 4028, 4029, 4030];
describe('a wheel turned on a model left steered (the 8258)', () => {
  const steered = async (by: number) => {
    const v = await viewer(CRANE_TRUCK);
    v.s.kin = new Kinematics(v.mech, { lifted: false });
    v.s.kin.scrub = 0.1;
    const knob = v.s.kin.parentLink(v.mech.bodyOf[1450])!.joint;
    if (by) {
      v.s.kin.holdWhatTheDragDoesntNeed(v.mech.bodyOf[1450], () => v.s.kin.jointMotion(knob) !== null, knob);
      expect(v.s.kin.turnJoint(knob, by)).toBeCloseTo(by, 6);
      v.s.kin.letGoAfterDrag();
    }
    const angle = (part: number) => v.s.kin.jointAngles[v.s.kin.parentLink(v.mech.bodyOf[part])!.joint];
    return { ...v, knob, angle };
  };

  it.skipIf(missing(CRANE_TRUCK))('rolls on round its curve, its steering as left, the hook of its crane hanging plumb', async () => {
    const { s, mech, knob, angle } = await steered(1.6);
    const [body, hook] = [mech.bodyOf[4023], mech.strings[0].hook!.body];
    const joint = s.kin.parentLink(body)!.joint;
    const set = s.kin.jointAngles[knob];
    const line = mech.strings[0];
    const length = s.kin.stringNow(line).layout.length;
    s.kin.holdWhatTheDragDoesntNeed(body, () => s.kin.jointMotion(joint) !== null, joint);
    let went = 0;
    for (let i = 0; i < 20; i++) went += s.kin.turnJoint(joint, 0.05);
    expect(went).toBeCloseTo(1, 6);
    // Turned with the truck about the upright, and never tipped.
    expect(Math.abs(Math.atan2(-s.kin.poses[0].elements[2], s.kin.poses[0].elements[0]))).toBeGreaterThan(0.05);
    expect(s.kin.poses[hook].elements[5]).toBeCloseTo(1, 9);
    expect(s.kin.stringNow(line).layout.length).toBeCloseTo(length, 3);
    expect(s.kin.jointAngles[knob]).toBeCloseTo(set, 3);
    expect(Math.abs(angle(6))).toBeGreaterThan(0.5); // the engine's shaft
  }, 120_000);

  it.skipIf(missing(CRANE_TRUCK))('has its rear wheels turned together straight ahead, and by the first of them in a corner', async () => {
    const others = REAR.slice(1);
    for (const [by, together] of [[0, 3], [1.6, 0]]) {
      const { s, mech, interaction, seenFrom, run, angle } = await steered(by);
      expect(s.kin.turnedWith(mech.bodyOf[REAR[0]], REAR.map((p) => mech.bodyOf[p])).length).toBe(together);
      const from = [...REAR, 6].map(angle);
      expect(interaction.startMotor(REAR[0], seenFrom, false, undefined, false, 1, others, false, true)).toBeNull();
      await run(20, () => {}, 1 / 20);
      expect(interaction.motorRunning()).toBe(true);
      // Every wheel, and the engine's shaft.
      [...REAR, 6].forEach((p, i) => expect(Math.abs(angle(p) - from[i])).toBeGreaterThan(0.1));
    }
  }, 120_000);

  it.skipIf(missing(CRANE_TRUCK))('has more scrub allowed where it needs it, and is not told of a worm where it can have none', async () => {
    const { s, interaction, seenFrom } = await steered(2.4);
    expect(interaction.startMotor(REAR[0], seenFrom, false, undefined, false, 1, REAR.slice(1), false, true)).toMatch(/^This part can't turn: its tyres would scrub/);
    const asked: number[] = [];
    s.allowScrub = (needed) => {
      asked.push(needed);
      s.kin.scrub = needed + 0.02;
      return Math.round(100 * s.kin.scrub);
    };
    expect(interaction.startMotor(REAR[0], seenFrom, false, undefined, false, 1, REAR.slice(1), false, true)).toBeNull();
    expect(asked.length).toBeGreaterThan(0);
  }, 120_000);
});
