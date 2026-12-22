import { existsSync, readFileSync } from 'node:fs';
import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { standsWrong } from '../scripts/standing.ts';
import type { ConnectionTable } from '../src/connections.ts';
import { Kinematics } from '../src/kinematics.ts';
import { parseLdr } from '../src/ldr.ts';
import { inferMechanism } from '../src/mechanism.ts';

const table: ConnectionTable = JSON.parse(readFileSync('data/connections.json', 'utf-8'));
const roles: Record<string, string> = JSON.parse(readFileSync('data/roles.json', 'utf-8'));

describe('a model that stands on the ground (standsWrong)', () => {
  const parts = parseLdr(readFileSync('models/simple-car.ldr', 'utf-8'));
  const mech = inferMechanism(parts, table, roles);
  const nameOf = (p: number) => parts[p].name;
  // The car as if the solver had tipped it by so many degrees about its back wheels' line on the floor.
  const tipped = (degrees: number) => {
    const kin = new Kinematics(mech);
    const at = new Vector3(Math.min(...mech.treads.map((t) => t.center.x)), kin.groundY!, 0);
    const turn = new Matrix4().makeTranslation(at.x, at.y, at.z).multiply(new Matrix4().makeRotationZ((degrees * Math.PI) / 180)).multiply(new Matrix4().makeTranslation(-at.x, -at.y, -at.z));
    kin.poses = kin.poses.map((m) => turn.clone().multiply(m));
    kin.startPoses = kin.startPoses.map((m) => turn.clone().multiply(m));
    return kin;
  };

  it('is as drawn on its four wheels', () => {
    expect(standsWrong(mech, new Kinematics(mech), nameOf)).toBeNull();
    expect(standsWrong(mech, new Kinematics(mech, { lifted: true }), nameOf)).toBeNull();
  });
  it('is wrong with wheels in the air that the file draws on the floor', () => {
    expect(standsWrong(mech, tipped(-10), nameOf)).toMatch(/^the model stands tipped 10 degrees .* in the air$/);
  });
  it('is wrong on its side or its roof', () => {
    expect(standsWrong(mech, tipped(-116), nameOf)).toMatch(/^the model stands tipped 116 degrees/);
  });

  // Tipped rightly: the 42058 Stunt Bike, drawn in a wheelie, comes down on its front wheel, and the
  // 8218's trike, drawn level, on its smaller front wheel.
  const right = ['omr/42058-1 Stunt Bike.mpd', 'omr/8218-1 Trike Tourer.mpd'].filter((f) => existsSync(f));
  it.skipIf(!right.length || !existsSync('ldraw/parts')).each(right.length ? right : ['none'])('is right where it comes down on its own wheels: %s', async (file) => {
    const m = await loadModel(file, true);
    expect(new Vector3(0, 1, 0).transformDirection(m.kin.startPoses[0]).y).toBeLessThan(0.999);
    expect(standsWrong(m.mech, m.kin, String)).toBeNull();
  }, 120_000);
});
