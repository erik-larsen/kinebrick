// A rod drawn a little short of the pin it pushes is joined to it (rodPins in src/inference/rodPins.ts).
import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';

const truck = 'omr/42024-1 Container Truck.mpd';
const loader = 'omr/8464-1 Pneumatic Front End Loader.mpd';
const joined = async (model: string, pin: number, hole: number) => {
  const { mech } = await loadModel(model, true);
  return { mech, c: mech.connections.find((c) => c.male === pin && c.female === hole) };
};

describe('rods posed short of their pins', () => {
  it.skipIf(!existsSync(truck) || !existsSync('ldraw/parts'))("the 42024's actuators, 3.48 LDU short, turn on the container arms' pins", async () => {
    for (const [pin, hole] of [[842, 619], [843, 618]]) {
      const { mech, c } = await joined(truck, pin, hole);
      expect(c?.kind).toBe('revolute');
      // The joint is on the pin's own axis (y -99.9, z 643.4), not the hole's (y -99.5, z 639.9).
      expect(c!.from.z).toBeCloseTo(643.4, 0);
      expect(mech.joints.some((j) => j.kind === 'revolute' && [j.bodyA, j.bodyB].includes(mech.bodyOf[pin]) && [j.bodyA, j.bodyB].includes(mech.bodyOf[hole]))).toBe(true);
    }
  }, 120_000);
  it.skipIf(!existsSync(loader) || !existsSync('ldraw/parts'))("the 8464's bucket cylinder takes its pin 2.65 LDU off, not the one 1.79 LDU across", async () => {
    expect((await joined(loader, 205, 203)).c?.kind).toBe('revolute');
    expect((await joined(loader, 204, 203)).c).toBeUndefined();
  }, 120_000);
});
