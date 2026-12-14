import { existsSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';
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
        Kinematics.nullCounts = { grown: 0, rebuilt: 0, unclear: 0, checked: 0, off: 0, dimension: 0 };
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
});
