// A brace whose free hole misses its pin by a hair is joined to it (bracePins in src/inference/bracePins.ts).
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';
import { pushStep } from '../src/push.ts';

const helicopter = 'models/852-Helicopter.mpd';

describe('braces that miss their pin by a hair', () => {
  it.skipIf(!existsSync(helicopter) || !existsSync('ldraw/parts'))("the 852's skid braces turn on the frame's pins, 1.10 LDU off, and the skids stand fixed", async () => {
    const { mech, parts } = await loadModel(helicopter, true);
    // The upper axle joiner of each brace (p319, p327) on the frame's pin (p107, p110), on the pin's own axis (y -14, z -40).
    for (const [pin, hole] of [[107, 319], [110, 327]]) {
      const c = mech.connections.find((x) => x.male === pin && x.female === hole);
      expect(c?.kind).toBe('revolute');
      expect(c!.from.y).toBeCloseTo(-14, 1);
      expect(c!.from.z).toBeCloseTo(-40, 1);
      expect(mech.joints.some((j) => j.kind === 'revolute' && [j.bodyA, j.bodyB].includes(mech.bodyOf[pin]) && [j.bodyA, j.bodyB].includes(mech.bodyOf[hole]))).toBe(true);
    }
    // A push on either skid (p308, p309), fore and aft and up, finds nowhere to go: the braces lock the struts.
    for (const skid of [308, 309]) {
      for (const way of [[0, 0, 1], [0, 0, -1], [0, -1, 0]]) {
        const kin = new Kinematics(mech, {});
        const body = mech.bodyOf[skid];
        const grab = new Vector3().setFromMatrixPosition(parts[skid].matrix);
        expect(pushStep(kin, body, grab, new Vector3(...way), 1)).toBe('stuck');
      }
    }
  }, 120_000);

  // The brace carries the pin, and the hole is in the other part.
  const racer = 'omr/42050-1 Drag Racer.mpd';
  it.skipIf(!existsSync(racer) || !existsSync('ldraw/parts'))("the 42050's two links hang from the bodywork into the lever's bent links, 1.03 LDU off", async () => {
    const loaded = await loadModel(racer, true);
    for (const [pin, hole] of [[833, 548], [834, 398]]) {
      expect(loaded.mech.connections.filter((c) => c.male === pin && c.female === hole).map((c) => c.kind)).toEqual(['revolute']);
    }
    // The lever (p403), the friction pin that holds it (p543) let go, lifts the bodywork (p804) and lets it down again.
    const { mech, kin } = loaded.read(loaded.parts, new Set([543]));
    const lever = kin.parentLink(mech.bodyOf[403])!.joint;
    const start = kin.poses[mech.bodyOf[804]].clone();
    const turned = () => {
      const e = kin.poses[mech.bodyOf[804]].clone().multiply(start.clone().invert()).elements;
      return Math.acos(Math.max(-1, Math.min(1, (e[0] + e[5] + e[10] - 1) / 2)));
    };
    for (let k = 0; k < 10; k++) kin.turnJoint(lever, 0.05);
    expect(turned()).toBeGreaterThan(0.05);
    for (let k = 0; k < 10; k++) kin.turnJoint(lever, -0.05);
    expect(turned()).toBeLessThan(0.001);
  }, 120_000);

  const pickup = 'omr/42029-1 Customized Pick up Truck.mpd';
  it.skipIf(!existsSync(pickup) || !existsSync('ldraw/parts'))("the two halves of the 42029's universal joint are not joined as a brace, 0.75 LDU off at 10 LDU", async () => {
    const { mech } = await loadModel(pickup, true);
    expect(mech.connections.some((c) => c.male === 654 && c.female === 650)).toBe(false);
  }, 120_000);
});

// What the limit for long braces adds (BRACE_SHARE), in all the sets: a new name here is a brace joined by its length
// alone, to be looked at before it is taken. It reads every set, over two minutes' work, so it runs on GitHub, and here
// with KINEBRICK_ALL_SETS=1.
describe('long braces that miss their pin by a share of their length', () => {
  const sets = readdirSync('data/sets').filter((f) => /^\d.*-\d+\.json$/.test(f));
  const models = sets.map((f) => JSON.parse(readFileSync(`data/sets/${f}`, 'utf-8')).curated.model as string | null).filter((m): m is string => !!m);
  it.skipIf(!(process.env.CI || process.env.KINEBRICK_ALL_SETS === '1') || !existsSync('ldraw/parts') || !models.every((m) => existsSync(m)))("are the 8289's ladder rod, and no other", async () => {
    const found: string[] = [];
    for (const model of models) {
      const { mech, parts } = await loadModel(model, true);
      for (const c of mech.connections) if (c.stretched) found.push(`${model.replace(/^.*\//, '').split(/[ -]/)[0]}: p${c.female} ${parts[c.female].name} on p${c.male} ${parts[c.male].name}, ${c.stretched.toFixed(2)} LDU`);
    }
    expect(found).toEqual(['8289: p931 32524.dat on p927 32556.dat, 1.73 LDU']);
  }, 1_200_000);
});
