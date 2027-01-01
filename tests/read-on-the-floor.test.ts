// A model on wheels whose frame has tipped, an arm swung on its springs, is read afresh as it stands on the floor (see readFrom).
// Read level, as the frame sees it, it was settled onto its tyres by that tip once more: the 8845's stood on two of its four.

import { existsSync } from 'node:fs';
import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { readFrom } from '../src/along-the-ground.ts';
import { Kinematics } from '../src/kinematics.ts';
import { modelSettings } from '../src/ldr.ts';
import { holdForPush, pushStep, wayOnJoint } from '../src/push.ts';
import { findSliders, sliderPosition, slidesReadAs } from '../src/shift.ts';
import { turnedBefore } from '../src/turned-before.ts';

const BUGGY = 'models/8845-Dune Buggy.mpd';
const ARM = 1; // the right rear trailing arm's beam

describe('readFrom', () => {
  const settling = new Matrix4().makeRotationZ(0.03);
  const along = new Matrix4().makeRotationY(0.7).setPosition(40, 0, -25);

  it('reads a model as its frame sees it where it only went along the floor since it settled, or stands on none', () => {
    const frame = along.clone().multiply(settling);
    expect(readFrom(frame, settling, true).stands).toBeNull();
    expect(readFrom(new Matrix4().makeRotationX(0.1), new Matrix4(), false).stands).toBeNull();
  });

  it('reads one that tipped or rose as it stands, its way along the floor taken back', () => {
    for (const stands of [new Matrix4().makeRotationX(0.05), new Matrix4().makeTranslation(0, -3, 0)]) {
      const read = readFrom(along.clone().multiply(stands), new Matrix4(), true);
      expect(read.stands).not.toBeNull();
      expect(read.moved.elements[13]).toBeCloseTo(0, 9);
      expect(new Vector3(0, 1, 0).transformDirection(read.moved).y).toBeCloseTo(1, 9);
      read.moved.clone().multiply(read.stands!).elements.forEach((x, i) => expect(x).toBeCloseTo(along.clone().multiply(stands).elements[i], 9));
    }
  });
});

describe.skipIf(!existsSync('ldraw/parts'))('a model read afresh with an arm swung up', () => {
  it("leaves the 8845's tyres and its arm's turn as they were, read once or twice", async () => {
    const loaded = await loadModel(BUGGY, false);
    let { mech, parts } = loaded;
    let kin = new Kinematics(mech, { lifted: false });
    let before: number[] = [];
    const turnOfArm = () => { const j = kin.parentLink(mech.bodyOf[ARM])!.joint; return kin.jointAngles[j] + (before[j] ?? 0); };
    const tyres = () => new Map(mech.treads.map((t, i) => [t.part, kin.contactPoint(i)!]));

    const middle = new Vector3().setFromMatrixPosition(parts[ARM].matrix);
    const hand = () => middle.clone().applyMatrix4(kin.poses[mech.bodyOf[ARM]]);
    holdForPush(kin, mech.bodyOf[ARM], hand());
    for (let i = 0; i < 20; i++) expect(pushStep(kin, mech.bodyOf[ARM], hand(), wayOnJoint(kin, mech.bodyOf[ARM], hand())!.clone(), 0.5, () => true)).toBe('moved');
    kin.letGoAfterDrag();
    const [stood, turn, ground] = [tyres(), turnOfArm(), kin.groundY!];
    expect(Math.abs(turn)).toBeGreaterThan(0.1);
    expect(kin.contactTreads.length).toBe(4);

    for (let reading = 1; reading <= 2; reading++) {
      // As readWhereItIs in main.ts.
      const [was, turns, frame] = [mech, kin.jointAngles.map((a, j) => a + (before[j] ?? 0)), kin.poses[0].clone()];
      const { moved, stands } = readFrom(frame, kin.settlingOf(0), kin.groundY !== null);
      expect(stands !== null).toBe(reading === 1); // read as it stands, it is level
      const back = (stands ? moved : frame).clone().invert();
      const places = kin.poses.map((pose) => back.clone().multiply(pose));
      parts = parts.map((p, i) => ({ ...p, matrix: places[mech.bodyOf[i]].clone().multiply(p.matrix) }));
      ({ mech } = loaded.read(parts));
      kin = new Kinematics(mech, { lifted: false });
      before = turnedBefore(mech, was, turns, (body) => places[body]);
      kin.carry(moved);
      expect(kin.contactTreads.length).toBe(4);
      expect(kin.groundY).toBeCloseTo(ground, 1);
      expect(turnOfArm()).toBeCloseTo(turn, 6);
      for (const [part, at] of tyres()) expect(at.distanceTo(stood.get(part)!)).toBeLessThan(0.05);
    }
  });

  it("finds a model's own slides where its parts are read tipped: the 8865 test car's", async () => {
    const { mech, parts, table, text } = await loadModel('models/8865-Test Car.mpd', false);
    const asRead = new Matrix4().makeRotationX(0.05).setPosition(0, -4, 3);
    const { slides } = modelSettings(text);
    const [asBuilt, tipped] = [parts, parts.map((p) => ({ ...p, matrix: asRead.clone().multiply(p.matrix) }))];
    const own = (placed: typeof parts, by: Matrix4) => findSliders(placed, mech, table, slidesReadAs(slides, by)).filter((s) => s.origin);
    expect(own(asBuilt, new Matrix4()).length).toBeGreaterThan(0);
    expect(own(tipped, asRead).map((s) => s.part)).toEqual(own(asBuilt, new Matrix4()).map((s) => s.part));
    own(tipped, asRead).forEach((s, i) => expect(sliderPosition(tipped, table, s)).toBeCloseTo(sliderPosition(asBuilt, table, own(asBuilt, new Matrix4())[i]), 6));
  });
});
