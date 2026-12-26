import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../../scripts/load-model.ts';

// The 8273, from the OMR: checked only where omr/ has been downloaded.
const file = JSON.parse(readFileSync('data/sets/8273-1.json', 'utf-8')).curated.model;

describe.skipIf(!existsSync(file))('8273', () => {
  // The worm that luffs the crane's arm stands up through the turntable: it hangs on the chassis, and
  // its gear is on the crane. Held against the chassis, as every worm driven from its gear's side was,
  // it kept the crane from slewing but on play, and a hand could not turn the knob.
  it('its rear knob slews the crane there and back by an exact motion, the worm held against the crane', async () => {
    const { parts, mech, kin } = await loadModel(file, true);
    const [knob, worm] = [mech.bodyOf[187], mech.bodyOf[451]];
    expect([parts[187].name, parts[451].name]).toEqual(['32270.dat', '4716.dat']);
    const joint = kin.parentLink(knob)!.joint;
    const against = kin.wormJoint(worm)!;
    const { bodyA, bodyB } = mech.joints[against];
    expect(kin.parentLink(worm)!.joint).not.toBe(against);
    expect([bodyA, bodyB]).toContain(mech.bodyOf[435]); // the arm's housing, on the crane
    const slewed = () => kin.revoluteTurn(kin.parentLink(mech.bodyOf[212])!.joint);
    const [crane, turned] = [slewed(), kin.revoluteTurn(against)];
    const turn = (angle: number) => {
      kin.holdWhatTheDragDoesntNeed(knob, () => kin.jointMotion(joint) !== null, joint);
      expect([...kin.drag.wormJoints]).toEqual([against]);
      expect(kin.drag.held.has(worm)).toBe(false);
      expect(kin.jointMotion(joint, false)).not.toBeNull();
      const went = kin.turnJoint(joint, angle);
      kin.letGoAfterDrag();
      return went;
    };
    expect(turn(0.5)).toBeCloseTo(0.5, 9);
    expect(Math.abs(slewed() - crane)).toBeGreaterThan(0.05);
    expect(kin.revoluteTurn(against)).toBeCloseTo(turned, 6);
    expect(turn(-0.5)).toBeCloseTo(-0.5, 9);
    expect(slewed()).toBeCloseTo(crane, 6);
    expect(kin.revoluteTurn(against)).toBeCloseTo(turned, 6);
  }, 60000);
});
