import { existsSync } from 'node:fs';
import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';
import { grabRoundOrigin, holdForPush, pushOn, type Going } from '../src/push.ts';

// A part kept moving by pushes stops where its steps happen to end: at 15 turns a minute, a visitor's speed, they end anywhere, and
// the page said "Stopped: it's jammed" of these two within seconds, on one screen in most plays (31 December 2026).
const CHARGER = "omr/42111-1 Dom's Dodge Charger.mpd";
const CYCLE = 'omr/8838-1 Shock Cycle.mpd';

// The part pushed as the Mechanisms card pushes it: by a point beside its origin, the way its joint takes that.
async function pushed(file: string, part: number, freed: number[] = []) {
  const loaded = await loadModel(file, true);
  const { mech } = freed.length ? loaded.read(loaded.parts, new Set(freed)) : loaded;
  const kin = Object.assign(new Kinematics(mech, { lifted: true }), { scrub: loaded.kin.scrub });
  const body = mech.bodyOf[part];
  const { matrix } = loaded.parts[part];
  const axes = [0, 1, 2].map((k) => new Vector3().setFromMatrixColumn(new Matrix4().extractRotation(matrix), k));
  const { grab, dir } = grabRoundOrigin(kin, body, new Vector3().setFromMatrixPosition(matrix), axes)!;
  holdForPush(kin, body, grab, true);
  const going: Going = { dir };
  const angle = () => kin.jointAngles[kin.parentLink(body)!.joint];
  const push = (step: number, stands = () => true) => pushOn(kin, body, grab, going, step, () => kin.atLimit() === null && stands());
  return { kin, going, angle, push };
}

describe('a push goes on wherever its steps end', () => {
  // The 42111's rear axle, on two shock absorbers, can go two ways to first order where it stands as built.
  it.skipIf(!existsSync(CHARGER))('past the place where two ways cross (the 42111)', async () => {
    const { kin, going, angle, push } = await pushed(CHARGER, 0, [93, 96]);
    for (let i = 0; i < 4; i++) expect(push(0.25).how).toBe('moved');
    const way = Math.sign(angle());
    going.dir.negate();
    going.motion = undefined;
    for (let i = 0; i < 3; i++) expect(push(0.25).how).toBe('moved');
    const [there, dir] = [kin.snapshot(), going.dir.clone()];
    const from = angle();
    push(0.05);
    const whole = (0.05 * from) / (from - angle()); // the step that ends in the middle
    // Steps that end up to 0.1 LDU before and after the middle, most of them close to it.
    for (let k = -30; k <= 30; k++) {
      kin.restore(there);
      going.dir.copy(dir);
      going.motion = undefined;
      const steps = [whole + Math.sign(k) * 0.1 * 1.5 ** (Math.abs(k) - 30), 0.25, 0.25].map((step) => push(step).how);
      expect(steps).toEqual(['moved', 'moved', 'moved']);
      expect(way * angle()).toBeLessThan(-0.015);
      expect(kin.loopOpening().most).toBeLessThan(1e-6);
    }
  }, 120_000);

  // A stop just past it holds: the longer step that gets past the crossing is tested as any other.
  it.skipIf(!existsSync(CHARGER))('but not past a stop that lies just beyond (the 42111)', async () => {
    const { kin, going, angle, push } = await pushed(CHARGER, 0, [93, 96]);
    for (let i = 0; i < 4; i++) push(0.25);
    const way = Math.sign(angle());
    going.dir.negate();
    going.motion = undefined;
    for (let i = 0; i < 3; i++) push(0.25);
    const [there, dir] = [kin.snapshot(), going.dir.clone()];
    const from = angle();
    push(0.05);
    const whole = (0.05 * from) / (from - angle());
    for (const stop of [0.0002, 0.001, 0.004, 0.01]) {
      const stands = () => way * angle() > -stop;
      for (let k = -10; k <= 10; k++) {
        kin.restore(there);
        going.dir.copy(dir);
        going.motion = undefined;
        push(whole + Math.sign(k) * 0.1 * 2.5 ** (Math.abs(k) - 10), stands);
        for (let i = 0; i < 3 && push(0.25, stands).how === 'moved'; i++);
        expect(way * angle()).toBeGreaterThan(-stop); // never past it
        expect(way * angle()).toBeLessThan(-stop + 0.0015); // and up to it
        // And home again.
        going.dir.negate();
        going.motion = undefined;
        for (let i = 0; i < 3; i++) expect(push(0.25, stands).how).toBe('moved');
        expect(way * angle()).toBeGreaterThan(0.02);
      }
    }
  }, 120_000);

  // The 8838's swing arm, pushed on from a hair short of the end of its shock absorbers.
  it.skipIf(!existsSync(CYCLE))('and back from an end it came to by a hair (the 8838)', async () => {
    const { kin, going, angle, push } = await pushed(CYCLE, 167);
    push(0.1);
    if (angle() > 0) going.dir.negate();
    going.motion = undefined;
    while (angle() > -0.3) expect(push(1).how).toBe('moved');
    const [there, dir] = [kin.snapshot(), going.dir.clone()];
    for (let k = 0; k < 200; k++) {
      kin.restore(there);
      going.dir.copy(dir);
      going.motion = undefined;
      push(0.005 * k);
      for (let i = 0; i < 12 && push(1).how === 'moved'; i++);
      expect(kin.loopOpening().most).toBeLessThan(1e-6);
      const end = angle();
      going.dir.negate();
      going.motion = undefined;
      expect(push(1).how).toBe('moved');
      expect(angle()).toBeGreaterThan(end);
    }
  }, 120_000);

  // The way asked for at a step's end is the next step's, and is not asked for again.
  it.skipIf(!existsSync(CYCLE))('and asks its way once a step, but afresh where the model was moved between (the 8838)', async () => {
    const { kin, going, push } = await pushed(CYCLE, 167);
    going.dir.negate(); // away from its near end
    let asked = 0;
    const ask = kin.jointMotionForAim.bind(kin);
    kin.jointMotionForAim = (...of: Parameters<typeof ask>) => (asked++, ask(...of));
    const asks = () => [asked, (asked = 0)][0];
    expect(push(0.25).how).toBe('moved');
    asks();
    for (let i = 0; i < 6; i++) {
      expect(push(0.25).how).toBe('moved');
      expect(asks()).toBe(1);
    }
    const there = kin.snapshot();
    push(0.25);
    asks();
    kin.restore(there);
    expect(push(0.25).how).toBe('moved');
    expect(asks()).toBe(2);
  }, 60_000);
});
