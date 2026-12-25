import { existsSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { freePushStep } from '../src/interaction.ts';
import { rollsAlong } from '../src/push.ts';

// A model with strings, pushed along the ground, goes where it is pushed. A whole model's move changes no
// string's length, but the 42042 Crawler Crane's string rows had it change by a hair (see
// Kinematics.stringRate), and closing the strings slid the crane instead: pushed 37 LDU straight ahead by its
// undercarriage, it went 459, and 257 to the side. Needs ldraw/ and omr/.
const file = 'omr/42042-1 Crawler Crane.mpd';

describe('a crane pushed along the ground', () => {
  it.skipIf(!existsSync('ldraw/parts') || !existsSync(file))('keeps to its line', { timeout: 120_000 }, async () => {
    const { parts, kin } = await loadModel(file, true);
    const body = kin.standingBody(0);
    const grab = new Vector3().setFromMatrixPosition(parts[334].matrix);
    const at = () => grab.clone().applyMatrix4(kin.poses[body]);
    kin.holdWhatTheDragDoesntNeed(body, () => rollsAlong(kin, body, at(), new Vector3(0, 0, 1)));
    const from = at();
    let asked = 0;
    for (let n = 0; n < 20; n++) {
      const own = kin.ownMotions(kin.freeMotions(), body, at());
      const step = freePushStep(kin, body, at(), own.length ? own : kin.freeMotions(), new Vector3(0, 0, 10), (v) => v)!;
      asked += kin.pointVelocity(step.motion, body, at()).length();
      kin.advance(step.motion, 1);
    }
    const went = at().sub(from);
    expect(asked).toBeGreaterThan(10);
    expect(went.z).toBeCloseTo(asked, 2);
    expect(Math.abs(went.x)).toBeLessThan(0.01);
  });
});
