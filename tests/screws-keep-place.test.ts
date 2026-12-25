// A linear actuator's rod stays where its thread puts it, however large the steps. The 42082's outriggers
// swing on their actuators as the rods go out, and each step was true only to first order: 12 radians in
// steps of 45 degrees left the rods 0.0095 and 0.0143 LDU off.
import { existsSync } from 'node:fs';
import { expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';

const MODEL = 'omr/42082-1 Rough Terrain Crane.mpd';

it.skipIf(!existsSync(MODEL) || !existsSync('ldraw/parts'))("the 42082's outriggers stay on their threads in steps of 45 degrees", async () => {
  const { mech, kin } = await loadModel(MODEL, true);
  const shaft = mech.bodyOf[823];
  const { joint } = kin.parentLink(shaft)!;
  kin.holdWhatTheDragDoesntNeed(shaft, () => kin.jointMotion(joint) !== null, joint);
  const step = Math.PI / 4;
  for (let n = 0; n < 15; n++) expect(kin.turnJoint(joint, -step, undefined, step)).toBeCloseTo(-step, 6);
  const off = [824, 856, 989, 1021].map((rod) => {
    const piston = mech.bodyOf[rod];
    const { input, lead } = mech.screws.find((s) => s.piston === piston)!;
    const slide = mech.joints.findIndex((j) => j.kind === 'slide' && [j.bodyA, j.bodyB].includes(piston));
    const { bodyA, bodyB } = mech.joints[slide];
    const barrel = bodyA === piston ? bodyB : bodyA;
    const turn = mech.joints.findIndex((j) => j.kind === 'revolute' && [j.bodyA, j.bodyB].includes(input) && [j.bodyA, j.bodyB].includes(barrel));
    expect(Math.abs(kin.slideOffset(slide))).toBeGreaterThan(5);
    return Math.abs(kin.slideOffset(slide)) - (Math.abs(kin.jointAngles[turn]) * lead) / (2 * Math.PI);
  });
  for (const gap of off) expect(Math.abs(gap)).toBeLessThan(1e-4);
}, 120_000);
