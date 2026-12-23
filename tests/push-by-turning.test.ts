import { existsSync } from 'node:fs';
import { expect, it } from 'vitest';
import { Vector3 } from 'three';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';
import { holdForPush, pushStep } from '../src/push.ts';

// A push whose exact motion no step can follow turns the part on its own joint, on play (see
// Kinematics.pushTurns). The 42076 Hovercraft's roof gear p935 steers its truck through a crank at the
// foot of its column, on the play of the linkage's pins: pushed, it went nowhere. (The gear turns like a
// knob since the truck is held by its largest body, but a push of it still goes on play alone.)
const model = 'omr/42076-1 Hovercraft.mpd';
it.skipIf(!existsSync(model))("the 42076's roof gear, pushed, steers its truck and comes home", async () => {
  const { mech, kin: loaded, parts } = await loadModel(model, true);
  const kin = new Kinematics(mech, { lifted: false });
  kin.scrub = loaded.scrub;
  const body = mech.bodyOf[935];
  const link = kin.parentLink(body)!;
  const wheel = mech.bodyOf[982];
  const from = new Vector3().setFromMatrixPosition(kin.poses[wheel]);
  const startAngle = kin.jointAngles[link.joint];
  const centre = new Vector3().setFromMatrixPosition(parts[935].matrix);
  const axis = kin.nearestOnAxis(link.joint, centre);
  const j = mech.joints[link.joint];
  const along = new Vector3().subVectors(j.to, j.from).normalize();
  const side = Math.abs(along.x) < 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 0, 1);
  const lever = side.addScaledVector(along, -side.dot(along)).normalize().multiplyScalar(10);
  const grab = axis.clone().add(lever);
  const push = (way: number, steps: number) => {
    holdForPush(kin, body, grab);
    const at = () => grab.clone().applyMatrix4(kin.poses[body]);
    let went = 0;
    for (let i = 0; i < steps; i++) {
      const out = at().sub(kin.nearestOnAxis(link.joint, at()));
      const dir = along.clone().cross(out).normalize().multiplyScalar(way);
      if (pushStep(kin, body, grab, dir, 1, () => kin.atLimit() === null) !== 'moved') break;
      went++;
    }
    return went;
  };
  expect(push(1, 5)).toBe(5);
  expect(Math.abs(kin.jointAngles[link.joint] - startAngle)).toBeGreaterThan(0.4);
  expect(push(-1, 5)).toBe(5);
  expect(new Vector3().setFromMatrixPosition(kin.poses[wheel]).distanceTo(from)).toBeLessThan(0.5);
  expect((kin as unknown as { pushTurns: Set<number> }).pushTurns.has(link.joint)).toBe(true); // it went by turning
}, 120_000);
