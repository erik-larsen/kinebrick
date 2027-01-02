import { existsSync, readFileSync } from 'node:fs';
import { Matrix4, Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { freePushStep } from '../src/interaction.ts';
import { holdForPush } from '../src/push.ts';

// Six of the 26 places where the cars of the train 4565 stood still in hand drags on the page (1 January 2027): the couplings
// stand 0.001 to 0.01 LDU open there, and closing them rolled the whole train back by more than the step (see
// closeKeepingPush in src/kinematics.ts). Each state is the page's own.
const MODEL = JSON.parse(readFileSync('data/trains/4565-1.json', 'utf-8')).curated.model as string;
const places = JSON.parse(readFileSync('tests/fixtures/4565-stopped-short.json', 'utf-8')) as { place: string; part: number; target: number[]; state: any }[];

describe.skipIf(!existsSync(MODEL))('the 4565, pushed on where it stood still', () => {
  let loaded: Awaited<ReturnType<typeof loadModel>>;
  let start: any;
  beforeAll(async () => {
    loaded = await loadModel(MODEL, true);
    start = loaded.kin.snapshot();
  }, 120_000);

  it.each(places)('goes on, never back, from $place', ({ part, target: to, state }) => {
    const { mech, kin, parts } = loaded;
    const body = mech.bodyOf[part];
    const grab = new Vector3().setFromMatrixPosition(parts[part].matrix);
    const at = () => grab.clone().applyMatrix4(kin.poses[body]);
    const target = new Vector3().fromArray(to);
    kin.letGoAfterDrag();
    kin.restore({ ...start, ...state, roots: new Map(state.roots.map(([b, m]: [number, number[]]) => [b, new Matrix4().fromArray(m)])), aside: start.aside, rested: null });
    let steps = 0;
    for (let tries = 0; tries < 60 && at().distanceTo(target) > 1; tries++) {
      // Held afresh where it has no way to go, as the page does.
      if (tries === 0 || !kin.freeMotions().some((m) => kin.pointVelocity(m, body, at()).length() > 1e-6)) holdForPush(kin, body, grab);
      const g = at();
      const free = kin.freeMotions();
      const own = kin.ownMotions(free, body, g);
      const step = freePushStep(kin, body, g, own.length ? own : free, target.clone().sub(g), (v) => v, [], 'all', 1);
      if (!step) continue;
      kin.advance(step.motion, 1, -1, { body, point: g });
      expect(g.distanceTo(target) - at().distanceTo(target)).toBeGreaterThan(-0.05);
      expect(Math.max(kin.loopOpening().most, kin.firmOpening())).toBeLessThanOrEqual(0.02);
      steps++;
    }
    expect(at().distanceTo(target)).toBeLessThanOrEqual(1);
    expect(steps).toBeLessThan(40);
  });
});
