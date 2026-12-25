import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { airDriveByLever } from '../src/airDrive.ts';
import { pairTraces } from '../src/inference/air.ts';
import { valveLevers } from '../src/valves.ts';

// The lists' pneumatic functions in decision 559's form (decision 574, its fourth piece): the control
// a valve's lever (or a part on it that turns it), `air` naming the pump, and for each cylinder its
// way at each place with its page, or "no page" and why.
type Way = { down?: string; up?: string; source: string };
const sets = readdirSync('data/sets').filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(`data/sets/${f}`, 'utf-8')));
const leverFns = sets.flatMap((d) => (d.curated.functions as { ways?: Record<string, Way>; air?: string; control?: string; signedOff?: unknown; skip?: string }[]).flatMap((fn, i) => (fn.ways ? [{ set: d.set as string, n: i + 1, fn }] : [])));

describe("the lists' pneumatic functions worked by their levers", () => {
  it('are written for the eleven sets whose traces reach their valves', () => {
    expect([...new Set(leverFns.map((x) => x.set))].sort()).toEqual(['42043-1', '42053-1', '42080-1', '8049-1', '8110-1', '8285-1', '8464-1', '8851-1', '8854-1', '8862-1', '8868-1']);
  });
  it('each name a control, the pump, a way or "no page" with its source for each cylinder, and are signed off', () => {
    for (const { fn } of leverFns) {
      expect(typeof fn.control).toBe('string');
      expect(fn.air).toBeTruthy();
      expect(fn.signedOff).toBeTruthy();
      for (const [ref, w] of Object.entries(fn.ways!)) {
        expect(ref).toMatch(/^p\d+ (\d+ - )?\S+$/);
        expect(w.source.length).toBeGreaterThan(10);
        // A way at one place has one at the other, the opposite; "no page" has none.
        if (w.down || w.up) expect([w.down, w.up].sort()).toEqual(['extend', 'retract']);
        else expect(w.source).toMatch(/^no page/);
      }
    }
  });
});

// Each way a page gives is what the drive gives for that lever (the valve rule of decision 524), on
// the two sets read fast; read from the OMR files, which a checkout on GitHub does not have.
for (const set of ['8049-1', '8868-1']) {
  const d = sets.find((x) => x.set === set);
  const ok = existsSync(d.curated.model) && existsSync('ldraw/parts/4694c04.dat');
  describe.skipIf(!ok)(`the ${set}'s ways against its drive`, async () => {
    const { parts, mech } = ok ? await loadModel(d.curated.model, true) : ({} as Awaited<ReturnType<typeof loadModel>>);
    it('gives each way its page gives', () => {
      const levers = ok ? valveLevers(parts) : [];
      const byLever = airDriveByLever(mech, parts, pairTraces(mech.airTraces ?? [], d.curated.airPairings, parts), levers.map((v) => v.casing));
      for (const { fn } of leverFns.filter((x) => x.set === set)) {
        const control = Number(/^p(\d+)/.exec(fn.control!)![1]);
        const lever = levers.find((v) => mech.bodyOf[v.lever] === mech.bodyOf[control])!;
        expect(lever).toBeTruthy();
        for (const [ref, w] of Object.entries(fn.ways!)) for (const place of ['down', 'up'] as const) {
          if (!w[place]) continue;
          const drive = byLever.get(lever.casing)![place].drives.find((x) => `p${x.cylinder}` === ref.split(' ')[0]);
          expect(drive?.stroke, `${ref} ${place}`).toBe(w[place]);
        }
      }
    });
  });
}
