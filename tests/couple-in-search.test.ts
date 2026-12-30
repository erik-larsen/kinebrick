import { existsSync, readFileSync } from 'node:fs';
import { BoxGeometry, Group, Matrix4, Mesh, PerspectiveCamera, Vector3 } from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import { loadModel, readParts } from '../scripts/load-model.ts';
import { Couplings } from '../src/couplings.ts';
import { worldCylinders } from '../src/inference/shared.ts';
import { magnetsOf } from '../src/inference/trains.ts';
import { setUpInteraction, type InteractionSetup } from '../src/interaction.ts';
import { Kinematics } from '../src/kinematics.ts';

// Two of a train's magnets that meet in the frame in which the motor's turn falls short with nothing met: the motor
// then looks for an end of its travel, and begins the next frame by putting everything back to where that search began
// (motorSearch in src/interaction.ts). The cars that met must couple first, where they stand, and the motor go on.
// The case: the 4563's locomotive (wheel p74, magnet p69), let go of its first wagon (magnet p170), run back to it.
// The solver is made to fall short in the frame in which they meet.
const page = globalThis as any;
const was = { document: page.document, window: page.window };
afterEach(() => {
  vi.restoreAllMocks();
  Object.assign(page, was);
});

const record = 'data/trains/4563-1.json';
it.skipIf(!existsSync(record) || !existsSync('ldraw/LDConfig.ldr'))('the 4563: magnets that meet as the motor falls short couple in that frame, and the motor goes on with the wagons', async () => {
  const [WHEEL, MAGNET, WAGON] = [74, 69, 170];
  const model = JSON.parse(readFileSync(record, 'utf-8')).curated.model;
  const { parts, mech, kin } = await loadModel(model, true);
  const couplings = new Couplings(magnetsOf(mech.roles, worldCylinders(parts, readParts(model, true).table)));
  couplings.open(MAGNET, WAGON);

  // The page, of stand-ins (see motor-pushes.test.ts), each part a cube.
  const nothing = () => {};
  const element = () => ({ addEventListener: nothing, style: {}, offsetWidth: 0, offsetHeight: 0, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }) });
  page.document = { getElementById: element };
  page.window = { addEventListener: nothing, innerWidth: 800, innerHeight: 600 };
  let clock = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
  const model3d = new Group();
  for (const _ of parts) model3d.add(new Group().add(new Mesh(new BoxGeometry(1, 1, 1))));
  for (const object of model3d.children) object.matrixAutoUpdate = false;
  const ldrawSpace = new Group().add(model3d);
  const place = () => {
    parts.forEach((p, i) => model3d.children[i].matrix.copy(s.kin.poses[s.mech.bodyOf[i]]).multiply(p.matrix));
    ldrawSpace.updateMatrixWorld(true);
  };
  // The mechanism and solver with the couplings as they now are, posed as before, as the page makes them.
  const read = (poses: Matrix4[]) => {
    s.mech = couplings.applied(mech, parts);
    s.kin = new Kinematics(s.mech);
    s.kin.scrub = kin.scrub;
    s.kin.poseAs(poses);
  };
  const s = {
    renderer: { domElement: element() },
    camera: new PerspectiveCamera(),
    controls: { addEventListener: nothing },
    ldrawSpace,
    model: model3d,
    partNames: parts.map((p) => p.name),
    mech,
    kin,
    appearance: { update: nothing, flashBlocked: nothing },
    partTitle: async (name: string) => name,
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
    pinsToFree: async () => [],
    coupleWhatMet: () => {
      const met = couplings.meets(s.mech, parts, s.kin.poses);
      if (!met) return null;
      couplings.close(s.mech, parts, s.kin.poses, met.a, met.b, met.meeting);
      read(s.kin.poses.map((p, i) => (met.meeting.swings.find((w) => w.body === i)?.turn.clone() ?? new Matrix4()).multiply(p)));
      s.kin.drawTogether();
      coupledIn = frame;
      return 'Coupled';
    },
  } as unknown as InteractionSetup;
  let [frame, shortIn, coupledIn] = [0, -1, -1];
  read(kin.poses);
  place();
  const interaction = setUpInteraction(s);

  // Where a part stands, and how far the locomotive is from its wagon.
  const at = (part: number) => new Vector3().setFromMatrixPosition(parts[part].matrix).applyMatrix4(s.kin.poses[s.mech.bodyOf[part]]);
  const apart = () => at(MAGNET).distanceTo(at(WAGON));
  const run = (frames: number, until: () => boolean = () => false) => {
    for (const end = frame + frames; frame < end && !until(); ) {
      frame++;
      clock += 1000 / 60;
      interaction.runMotor(1 / 60);
    }
  };
  const start = (clockwise: boolean) => expect(interaction.startMotor(WHEEL, new Vector3(1000, 0, 0), clockwise)).toBeNull();

  // Away from the wagon, a stud and more, whichever way that is.
  const built = apart();
  start(true);
  run(20);
  const away = apart() > built;
  if (!away) start(false);
  run(400, () => apart() > built + 30);
  expect(apart()).toBeGreaterThan(built + 30);
  expect(coupledIn).toBe(-1);

  // Back to it. Every turn is asked for in two parts, and the second is left out where the magnets have met: it falls
  // short, as where the solver gives up closing the loops.
  const turn = Kinematics.prototype.turnJoint;
  vi.spyOn(Kinematics.prototype, 'turnJoint').mockImplementation(function (this: Kinematics, joint, angle, allowed, most) {
    const some = turn.call(this, joint, 0.9 * angle, allowed, most);
    if (coupledIn < 0 && couplings.meets(s.mech, parts, this.poses)) {
      shortIn = shortIn < 0 ? frame : shortIn;
      this.gaveUp = true;
      return some;
    }
    return some + turn.call(this, joint, angle - some, allowed, most);
  });
  start(!away);
  run(400, () => shortIn >= 0);
  expect(shortIn).toBeGreaterThan(0);
  expect(coupledIn).toBe(shortIn);

  // On it goes the same way, never back, and pushes the wagon before it.
  const [loco, wagon] = [at(MAGNET), at(WAGON)];
  let gone = 0;
  for (let i = 0; i < 60; i++) {
    run(1);
    const now = at(MAGNET).distanceTo(loco);
    expect(now).toBeGreaterThan(gone - 1e-6);
    gone = now;
  }
  expect(interaction.motorRunning()).toBe(true);
  expect(gone).toBeGreaterThan(10);
  expect(at(WAGON).distanceTo(wagon)).toBeCloseTo(gone, 0);
}, 120_000);
