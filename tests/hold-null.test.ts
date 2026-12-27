import { existsSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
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
