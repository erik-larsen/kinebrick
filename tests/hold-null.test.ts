import { existsSync, readFileSync } from 'node:fs';
import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { freePushStep, stillCandidates } from '../src/interaction.ts';
import { cleanNulls, Kinematics } from '../src/kinematics.ts';
import { nullSpace, orthonormalize } from '../src/linalg.ts';
import { holdForPush } from '../src/push.ts';

// A press's holds worked from the last answer's null space (Kinematics.holdNull, the orchestrator's
// ruling of 2026-12-13): the same holds, to the body, as taking the rows apart for every question,
// and each grown null space the one taken apart afresh, to rounding. Needs the library in ldraw/.
const ready = (file: string) => existsSync(file) && existsSync('ldraw/parts');
const order = (s: Set<number>) => [...s].sort((a, b) => a - b).join(',');

describe('the holds from the last null space', () => {
  for (const file of ['models/1972-Go-Kart.mpd', 'models/8862-Backhoe.mpd']) {
    it.skipIf(!ready(file))(`${file}: the frame's press holds the same bodies, and every grown null space is the one taken apart afresh`, async () => {
      const loaded = await loadModel(file, false);
      const { mech, kin } = loaded;
      const k = kin as unknown as { drag: { held: Set<number>; heldToFrame: Set<number> } };
      const body = kin.standingBody(0);
      const grab = new Vector3().setFromMatrixPosition(loaded.parts[mech.bodies[body].parts[0]].matrix);
      const holds = (on: boolean) => {
        Kinematics.holdNull = on;
        Kinematics.nullCheck = on;
        Kinematics.nullCounts = { grown: 0, nested: 0, rebuilt: 0, unclear: 0, checked: 0, off: 0, dimension: 0 };
        holdForPush(kin, body, grab);
        const out = `${order(k.drag.held)} / ${order(k.drag.heldToFrame)}`;
        kin.letGoAfterDrag();
        return out;
      };
      try {
        const afresh = holds(false);
        const grown = holds(true);
        expect(grown).toBe(afresh);
        expect(Kinematics.nullCounts.grown).toBeGreaterThan(0);
        expect(Kinematics.nullCounts.dimension).toBe(0);
        expect(Kinematics.nullCounts.off).toBeLessThan(1e-9);
      } finally {
        Kinematics.holdNull = true;
        Kinematics.nullCheck = false;
      }
    }, 120_000);
  }

  // A motion the rows barely allow (one row moved by 2.8e-7) was grown through the holds, where the
  // rows taken apart afresh rule it out (see cleanNulls): two bodies too many were held, and the car
  // went no further. Dragged as the train check drags it, till the holds it started with leave it no
  // way to go, on its curve; there, and wherever it stops again, the holds are chosen afresh.
  const train = 'data/trains/7745-1.json';
  const model = existsSync(train) ? JSON.parse(readFileSync(train, 'utf-8')).curated.model : '';
  it.skipIf(!ready(model))('the 7745: its car, held afresh on a curve, can still go', async () => {
    const { parts, mech, kin } = await loadModel(model, true);
    const k = kin as unknown as { drag: { held: Set<number>; heldToFrame: Set<number> }; poses: Matrix4[] };
    const body = mech.bodyOf[188];
    const own = mech.bodies[body].parts;
    const grab = own.reduce((sum, p) => sum.add(new Vector3().setFromMatrixPosition(parts[p].matrix)), new Vector3()).divideScalar(own.length);
    const at = () => grab.clone().applyMatrix4(k.poses[body]);
    const still = stillCandidates(kin, body);
    let mode: 'still' | 'all' | null = null;
    // One move of the pointer, 8 LDU along the track, worked off as the train check does (longDrag in
    // scripts/train-checks.ts); false where no motion takes the car there.
    let along: Vector3 | null = null;
    const move = () => {
      const t = mech.track!.near(at(), k.poses[0], 200000)!.t.clone();
      if (along && t.dot(along) < 0) t.negate();
      along = t.clone();
      const target = at().addScaledVector(t, 8);
      for (let i = 0; i < 50; i++) {
        const g = at();
        const gap = target.clone().sub(g);
        if (gap.length() < 0.5) return true;
        const free = kin.freeMotions();
        const ways = kin.ownMotions(free, body, g);
        const motion = freePushStep(kin, body, g, ways.length ? ways : free, gap, (v) => v, still, mode ?? 'try');
        if (!motion) return false;
        mode ??= motion.still ? 'still' : 'all';
        kin.advance(motion.motion, 1);
        if (at().distanceTo(target) > gap.length() - 1e-3) return true;
      }
      return true;
    };
    const holds = (from: ReturnType<typeof kin.snapshot>, on: boolean) => {
      kin.restore(from);
      Kinematics.holdNull = on;
      Kinematics.nullCheck = on;
      Kinematics.nullCounts = { grown: 0, nested: 0, rebuilt: 0, unclear: 0, checked: 0, off: 0, dimension: 0 };
      holdForPush(kin, body, grab);
      return `${order(k.drag.held)} / ${order(k.drag.heldToFrame)}`;
    };
    try {
      holdForPush(kin, body, grab);
      let stops = 0;
      for (let moves = 0; moves < 40; moves++) {
        if (move()) continue;
        stops++;
        const stopped = kin.snapshot();
        const afresh = holds(stopped, false);
        expect(holds(stopped, true)).toBe(afresh);
        expect(Kinematics.nullCounts.dimension).toBe(0);
        // (It goes on from there, if only to the next stop.)
        const from = at();
        move();
        expect(at().distanceTo(from)).toBeGreaterThan(0.1);
      }
      expect(stops).toBeGreaterThan(1);
    } finally {
      Kinematics.holdNull = true;
      Kinematics.nullCheck = false;
    }
  }, 120_000);

  // A motion that moves a row by less than the null space's tolerance (RANK_TOLERANCE, 1e-6) passes as
  // one the rows allow, though the same rows with a few holds more, taken apart afresh, may rule it
  // out: such a null space isn't grown from (see cleanNulls). The size, 2.8e-7, is the 7745 train's, on
  // the train branch, where its car jammed on a curve on such a motion's word.
  it('a null space with a motion its rows barely allow is not grown from', () => {
    const rows = (slight: number) => [[1, 0, 0, 0], [1, slight, 0, 0]];
    const motions = (slight: number) => orthonormalize(nullSpace(rows(slight), 4));
    const same = (m: number[][]) => ({ motions: m, onSprings: m, parked: m });
    expect(motions(2.8e-7).length).toBe(3); // (it passes: were it ruled out, this would show nothing)
    expect(cleanNulls(same(motions(2.8e-7)), rows(2.8e-7), [], [])).toBe(false);
    expect(cleanNulls(same(motions(0)), rows(0), [], [])).toBe(true);
    // Each of the three against its own rows: the springs' bind the second, and with what stands still the third.
    const [spring, frame] = [[[0, 0, 1, 0]], [[0, 0, 0, 1]]];
    const free = motions(0);
    const onSprings = orthonormalize(nullSpace([...rows(0), ...spring], 4));
    const parked = orthonormalize(nullSpace([...rows(0), ...spring, ...frame], 4));
    expect(cleanNulls({ motions: free, onSprings, parked }, rows(0), spring, frame)).toBe(true);
    expect(cleanNulls({ motions: free, onSprings: free, parked }, rows(0), spring, frame)).toBe(false);
    expect(cleanNulls({ motions: free, onSprings, parked: onSprings }, rows(0), spring, frame)).toBe(false);
  });
});
