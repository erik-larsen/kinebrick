import { existsSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';
import { holdForPush, pushStep } from '../src/push.ts';

// A model rolled along by a push, where an arm carries a gear of its wheels' drive (see Kinematics.gearArms): the arm
// is held and the gears turn, where it walked round a gear that was held. Models from omr/, not in the repository.
const roll = async (file: string, arm: number) => {
  const { mech, parts } = await loadModel(file, true);
  return [1, -1].map((way) => {
    const kin = new Kinematics(mech);
    const body = kin.standingBody(0);
    const grab = new Vector3().setFromMatrixPosition(parts[mech.bodies[body].parts[0]].matrix);
    const dir = new Vector3(0, 1, 0).cross(mech.treads[kin.contactTreads[0]].axis).normalize().multiplyScalar(way);
    const joint = kin.parentLink(mech.bodyOf[arm])!.joint;
    const stood = kin.jointAngles[joint];
    holdForPush(kin, body, grab);
    let went = 0;
    while (went < 60 && pushStep(kin, body, grab, dir, 1) === 'moved') went++;
    return { went, arm: Math.abs(kin.jointAngles[joint] - stood) };
  });
};

const CHOPPER = 'omr/8202-1 Bungee Chopper.mpd';
const HOVERCRAFT = 'omr/42120-1 Rescue Hovercraft.mpd';

describe('an arm that carries a gear of the wheels', () => {
  // The Bungee Chopper's arm p45, whose gear p51 stands between the rear axle's and the reel's, came round into the
  // frame after 33 LDU of the push one way and 59 the other.
  it.skipIf(!existsSync(CHOPPER))('stands while the model rolls (8202)', async () => {
    for (const { went, arm } of await roll(CHOPPER, 45)) {
      expect(went).toBe(60);
      expect(arm).toBeLessThan(1e-6);
    }
  }, 60_000);

  // The Rescue Hovercraft stuck after the first step.
  it.skipIf(!existsSync(HOVERCRAFT))('stands while the model rolls (42120)', async () => {
    for (const { went, arm } of await roll(HOVERCRAFT, 96)) {
      expect(went).toBe(60);
      expect(arm).toBeLessThan(1e-6);
    }
  }, 60_000);
});
