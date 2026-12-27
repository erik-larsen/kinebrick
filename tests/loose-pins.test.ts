import { existsSync } from 'node:fs';
import { BufferAttribute, BufferGeometry, Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { PartMesh } from '../src/collisions.ts';
import { Kinematics } from '../src/kinematics.ts';
import { findLoosePins, PIN_REACH } from '../src/loosePins.ts';
import type { Joint, Mechanism } from '../src/mechanism.ts';
import { loadModel } from '../scripts/load-model.ts';

const offRoader = 'omr/42037-1 Formula Off-Roader.mpd';

// Two beams on one pin: the frame (body 0), the pin (body 1) through both, and the arm (body 2) that
// swings on it. The pin turns in each. A second pin (body 3) sits in the frame alone.
const line = (x: number): [Vector3, Vector3] => [new Vector3(x, 0, -10), new Vector3(x, 0, 10)];
function hinge(): Mechanism {
  const turning = (a: number, b: number, x: number): Joint => ({ kind: 'revolute', bodyA: a, bodyB: b, from: line(x)[0], to: line(x)[1], stiff: false });
  const bodies = Array.from({ length: 4 }, (_, i) => ({ name: `body ${i}`, parts: [i] }));
  return {
    roles: bodies.map(() => 'structure'),
    bodyOf: bodies.map((_, i) => i),
    bodies,
    joints: [turning(0, 1, 0), turning(1, 2, 0), turning(0, 3, 40)],
    connections: [],
    treads: [],
    gears: [],
    meshes: [],
    loose: [],
    couplings: [],
    loops: [],
    strings: [],
    screws: [],
    rests: [],
  };
}
const parts = [0, 0, 0, 40].map((x) => ({ matrix: new Matrix4().makeTranslation(x, 0, 0) }));
// A part's shape: one point that far from its middle.
const reaching = (far: number): PartMesh[] => {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([far, 0, 0]), 3));
  return [{ geometry, matrix: new Matrix4() } as PartMesh];
};
const shapes = [reaching(80), reaching(8), reaching(80), reaching(8)];
const turned = (kin: Kinematics, body: number) => Math.atan2(kin.poses[body].elements[1], kin.poses[body].elements[0]);

describe('loose pins', () => {
  it('are the bodies that can only spin in place and reach no farther than a pin', () => {
    expect(findLoosePins(hinge(), parts, shapes)).toEqual([1, 3]);
    const long = [...shapes];
    long[3] = reaching(PIN_REACH + 0.1);
    expect(findLoosePins(hinge(), parts, long)).toEqual([1]);
    long[3] = []; // no shape read: nothing said of it
    expect(findLoosePins(hinge(), parts, long)).toEqual([1]);
  });
  it('are none with a gear, a slide or a joint off the line', () => {
    const geared = hinge();
    geared.gears = [{ body: 3 } as Mechanism['gears'][number]];
    expect(findLoosePins(geared, parts, shapes)).toEqual([1]);
    const sliding = hinge();
    sliding.joints[2].kind = 'slide';
    expect(findLoosePins(sliding, parts, shapes)).toEqual([1]);
    const bent = hinge();
    bent.joints[1].from.x = bent.joints[1].to.x = 1;
    expect(findLoosePins(bent, parts, shapes)).toEqual([3]);
  });
  it('turn with what they hang on in a drag, and the part dragged goes as before', () => {
    for (const held of [false, true]) {
      const mech = hinge();
      if (held) mech.loosePins = findLoosePins(mech, parts, shapes);
      const kin = new Kinematics(mech);
      const joint = kin.parentLink(2)!.joint;
      kin.holdWhatTheDragDoesntNeed(2, () => kin.jointMotion(joint) !== null, joint);
      expect(Math.abs(kin.turnJoint(joint, 0.2, () => true))).toBeCloseTo(0.2, 6);
      expect(Math.abs(turned(kin, 2))).toBeCloseTo(0.2, 6);
      if (held) expect(turned(kin, 1)).toBeCloseTo(0, 9);
      kin.letGoAfterDrag();
    }
  });
  it('still turn in the hand', () => {
    const mech = hinge();
    mech.loosePins = findLoosePins(mech, parts, shapes);
    const kin = new Kinematics(mech);
    for (const pin of [1, 3]) {
      const joint = kin.parentLink(pin)!.joint;
      kin.holdWhatTheDragDoesntNeed(pin, () => kin.jointMotion(joint) !== null, joint);
      expect(kin.drag.loosePins).not.toContain(pin);
      expect(Math.abs(kin.turnJoint(joint, 0.2, () => true))).toBeCloseTo(0.2, 6);
      expect(Math.abs(turned(kin, pin))).toBeCloseTo(0.2, 6);
      kin.letGoAfterDrag();
    }
  });
  it('turn as before with the switch off', () => {
    const mech = hinge();
    mech.loosePins = findLoosePins(mech, parts, shapes);
    const kin = new Kinematics(mech, { loosePins: false });
    const joint = kin.parentLink(2)!.joint;
    kin.holdWhatTheDragDoesntNeed(2, () => kin.jointMotion(joint) !== null, joint);
    expect(kin.drag.loosePins).toEqual([]);
    expect(Math.abs(kin.turnJoint(joint, 0.2, () => true))).toBeCloseTo(0.2, 6);
  });
  // Its arm p0 has no exact motion as built: it goes on the play between its parts.
  it.skipIf(!existsSync(offRoader))('turn again for the rest of a drag that goes on play', async () => {
    const { mech, kin } = await loadModel(offRoader, true);
    const body = mech.bodyOf[0];
    const joint = kin.parentLink(body)!.joint;
    kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
    expect(kin.drag.loosePins.length).toBeGreaterThan(0);
    expect(kin.turnJoint(joint, 0.02)).toBeCloseTo(0.02, 6);
    expect(kin.onPlay).toBeGreaterThan(0);
    expect(kin.drag.loosePins).toEqual([]);
    expect(kin.loopOpening().most).toBeLessThan(0.001);
    // Chosen afresh within the drag, its holds leave the pins free.
    kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
    expect(kin.drag.loosePins).toEqual([]);
  }, 60_000);
  it('do not hold the arm where the pin is frozen', () => {
    const mech = hinge();
    mech.loosePins = findLoosePins(mech, parts, shapes);
    const kin = new Kinematics(mech);
    kin.toggleFreeze(1);
    const joint = kin.parentLink(2)!.joint;
    kin.holdWhatTheDragDoesntNeed(2, () => kin.jointMotion(joint) !== null, joint);
    expect(Math.abs(kin.turnJoint(joint, 0.2, () => true))).toBeCloseTo(0.2, 6);
  });
});
