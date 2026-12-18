// A brace whose free hole misses its pin by a hair is joined to it (bracePins in src/inference/bracePins.ts).
import { existsSync } from 'node:fs';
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
});
