import { existsSync } from 'node:fs';
import { Group, PerspectiveCamera } from 'three';
import { afterAll, describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { setUpInteraction, type InteractionSetup } from '../src/interaction.ts';
import { motorOutput } from '../src/mechanism.ts';
import { drivenSide } from '../src/slip.ts';

// A part kept turning by hand (Ctrl-click) through a slip clutch (decision 755, stage 4; see HandSlip in
// src/slip.ts): the viewer's own motor, on a page of stand-ins, the control's stop given as an angle of
// its joint in place of the collision test. What went wrong until 22 December 2026 is that a slip reads
// the model afresh, and what was kept from before it was used with the new reading as it stood.
const page = globalThis as any;
const was = { document: page.document, window: page.window };
afterAll(() => Object.assign(page, was));

// The viewer with `file` loaded, `control` its control's part. What the control drives can go from `lo`
// to `hi` radians of the control's turn from where it is as built, not counting what the control turned
// while a clutch slipped.
async function viewer(file: string, control: number, lo: number, hi: number) {
  const m = await loadModel(file, true);
  const element = () => ({ addEventListener: () => {}, style: {}, offsetWidth: 0, offsetHeight: 0, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }) });
  page.document = { getElementById: element };
  page.window = { addEventListener: () => {}, innerWidth: 800, innerHeight: 600 };
  const nothing = () => {};
  const freed = new Set<number>();
  const seen = { readings: 0, slipped: 0 };
  const output = () => s.mech.roles[control] === 'motor' ? motorOutput(s.mech, control) : s.mech.bodyOf[control];
  const joint = () => s.kin.parentLink(output())!.joint;
  const angle = () => s.kin.jointAngles[joint()] * (s.mech.joints[joint()].bodyB === output() ? 1 : -1);
  // Whether what a freed clutch drives is held where it stands.
  const slipping = () => [...freed].some((p) => s.kin.drag.heldToFrame.has(drivenSide(s.kin, s.mech, p, output()) ?? -1));
  let drives = 0; // the control's turn that drove
  const blocked = () => {
    if (slipping()) seen.slipped = angle() - drives;
    else if (angle() - seen.slipped < lo || angle() - seen.slipped > hi) return true;
    else drives = angle() - seen.slipped;
    return false;
  };
  const s: InteractionSetup = {
    renderer: { domElement: element() } as any,
    camera: new PerspectiveCamera(),
    controls: { addEventListener: nothing } as any,
    ldrawSpace: new Group(),
    model: new Group().add(...m.parts.map(() => new Group())),
    partNames: m.parts.map((p) => p.name),
    mech: m.mech,
    kin: m.kin,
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
    blockedBy: () => (blocked() ? [0, 1] : null),
    slideOf: () => null,
    stickOf: () => null,
    shiftStick: nothing,
    shift: nothing,
    pinsToFree: async () => [],
    pinsToShift: async () => ({ pins: [], why: null }),
    freePins: nothing,
    freeClutches: (parts) => {
      for (const p of parts) freed.add(p);
      seen.readings++;
      const before = { mech: s.mech, kin: s.kin };
      const read = m.read(m.parts, new Set(freed));
      [s.mech, s.kin] = [read.mech, read.kin];
      s.kin.poseAsRead(before.mech, before.kin.poses, before.kin.jointAngles);
    },
  };
  const interaction = setUpInteraction(s);
  // Frames of the motor until `done`, at most `most`; it rests after a slow one, by the clock.
  const run = async (most: number, done: () => boolean = () => false) => {
    for (let i = 0; i < most && !done(); i++) {
      interaction.runMotor(0.05);
      await new Promise((r) => setTimeout(r, 25));
    }
  };
  return { s, seen, freed, angle, joint, slipping, driven: () => drives, interaction, run };
}

const HELICOPTER = 'omr/42052-1 Heavy Lift Helicopter.mpd';
const ZETROS = 'omr/42129-1 4x4 Mercedes-Benz Zetros Trial Truck.mpd';
const XERION = 'omr/42054-1 CLAAS XERION 5000 TRAC VC.mpd';
const missing = (file: string) => !existsSync(file) || !existsSync('ldraw/parts');

describe('a part kept turning by hand whose clutch slips', () => {
  // The 42052's motor (p407), its clutch gear p311: the freed gear is a joint more, and a state kept
  // from before, put back on the new reading by its joints' numbers, gave one joint no angle (NaN).
  it.skipIf(missing(HELICOPTER))('is put back where it was before the slip (the 42052)', async () => {
    const v = await viewer(HELICOPTER, 407, -0.2, 0.2);
    const before = v.s.kin.snapshot();
    const stood = v.s.mech.bodyOf.map((b) => v.s.kin.poses[b].clone());
    expect(v.interaction.startMotor(407, v.s.camera.position, false)).toBeNull();
    await v.run(100, () => v.freed.size > 0);
    expect(v.freed.has(311)).toBe(true);
    await v.run(5);
    v.interaction.pauseMotor(true);
    v.s.kin.restore(before);
    expect(v.s.kin.jointAngles.every(Number.isFinite)).toBe(true);
    v.s.mech.bodyOf.forEach((b, part) => v.s.kin.poses[b].elements.forEach((x, k) => expect(Math.abs(x - stood[part].elements[k])).toBeLessThan(1e-6)));
    const at = v.angle();
    expect(Math.abs(v.s.kin.turnJoint(v.joint(), 0.1))).toBeCloseTo(0.1, 6);
    expect(Math.abs(v.angle() - at)).toBeCloseTo(0.1, 6);
  }, 120_000);

  // The 42129's motor (p550) meets its stop one way after 0.22 rad and its clutches p546 and p737 slip.
  // Started the other way, on the same part, it still held what they drive, and worked no catch.
  it.skipIf(missing(ZETROS))('drives again when it is started the other way (the 42129)', async () => {
    const v = await viewer(ZETROS, 550, -9, 0.22);
    const before = v.s.kin.snapshot();
    v.interaction.startMotor(550, v.s.camera.position, false);
    await v.run(100, () => v.angle() > 0.6);
    expect([...v.freed].sort()).toEqual([546, 737]);
    expect(v.slipping()).toBe(true);
    expect(v.driven()).toBeCloseTo(0.22, 1);
    v.interaction.pauseMotor(true);
    v.s.kin.restore(before);
    v.seen.slipped = 0;
    v.interaction.startMotor(550, v.s.camera.position, true);
    await v.run(100, () => v.angle() < -0.6);
    expect(v.slipping()).toBe(false);
    expect(v.driven()).toBeLessThan(-0.6);
  }, 120_000);

  // The reading a slip needs took 2.5 s in one frame. It is asked for as the part starts, for the
  // clutches the slip will free; at an end met before it has come the part stands, and nothing is read
  // on the page, and once it has come it slips.
  it.skipIf(missing(XERION))('waits at its end for the reading asked for as it started (the 42054)', async () => {
    const v = await viewer(XERION, 543, -0.5, 0.5);
    const asked: number[][] = [];
    let coming = false;
    v.s.readAhead = (clutches) => (asked.push(clutches), (coming = true));
    v.s.readingAhead = () => coming;
    v.interaction.startMotor(543, v.s.camera.position, false);
    await v.run(2);
    expect(asked).toEqual([[385, 376]]);
    await v.run(60);
    const end = v.angle();
    expect(Math.abs(end)).toBeCloseTo(0.5, 1);
    await v.run(20);
    expect(v.angle()).toBe(end);
    expect(v.seen.readings).toBe(0);
    coming = false;
    await v.run(100, () => v.slipping());
    expect(v.seen.readings).toBe(1);
    expect([...v.freed].sort()).toEqual([376, 385]);
    await v.run(20);
    expect(Math.abs(v.angle() - end)).toBeGreaterThan(0.3);
    expect(asked.length).toBe(1);
  }, 120_000);

  // The 42054's cab motor (p543): each end read the model afresh (3.2 s), its clutches freed already.
  it.skipIf(missing(XERION))('reads the model afresh once, however often it slips (the 42054)', async () => {
    const v = await viewer(XERION, 543, -0.5, 0.5);
    v.interaction.startMotor(543, v.s.camera.position, false);
    for (const way of [-1, 1, -1]) {
      await v.run(100, () => !v.slipping());
      await v.run(100, () => v.slipping());
      const end = v.angle();
      await v.run(100, () => way * (v.angle() - end) > 0.3);
      expect(v.slipping()).toBe(true);
      expect(v.driven()).toBeCloseTo(way * 0.5, 1);
      expect(way * (v.angle() - end)).toBeGreaterThan(0.3);
      expect(v.seen.readings).toBe(1);
      v.interaction.reverseMotor();
    }
  }, 120_000);
});
