import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';

// A chain placed link by link (see findLoops) is only roughly round its wheels, and runs on
// toothed ones only.
describe('a chain placed link by link', () => {
  const quad = 'omr/9392-1 Quad Bike.mpd';
  it.skipIf(!existsSync(quad))("runs on the 9392 Quad Bike's two 16 tooth gears, 2.2 and 3.0 LDU off its circles, and not round its swinging arm's pivot", async () => {
    const { mech } = await loadModel(quad, true);
    const wheels = mech.loops[0].wheels.map((w) => w.body).sort((a, b) => a - b);
    expect(wheels).toEqual([mech.bodyOf[17], mech.bodyOf[146]].sort((a, b) => a - b));
  });
});

// Left and right wheels often turn on one line in the frame, whose beam is nearest each one's middle.
describe('a track whose wheels turn on the same line as the other track\'s', () => {
  const racer = 'omr/42065-1 RC Tracked Racer.mpd';
  it.skipIf(!existsSync(racer))("runs on the 42065 RC Tracked Racer's wheels on its own side only", async () => {
    const { mech } = await loadModel(racer, true);
    expect(mech.loops).toHaveLength(2);
    for (const loop of mech.loops) {
      const side = Math.sign(loop.path.points[0].center.x);
      for (const wheel of loop.wheels) {
        const { from, to } = mech.joints[wheel.joint];
        expect(Math.sign(from.x + to.x)).toBe(side);
      }
    }
    const bodies = mech.loops.flatMap((loop) => loop.wheels.map((w) => w.body));
    expect(new Set(bodies).size).toBe(bodies.length);
  });
});
