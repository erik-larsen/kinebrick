import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { keptFileName } from '../src/collisions.ts';
import { actuatorPivots } from '../src/mechanism.ts';
import { pinsForDrag } from '../src/pinSearch.ts';
import { airHeldAsBuilt } from '../src/airHeld.ts';
import { pinsKey } from '../src/pinsKey.ts';
import { keptModels } from '../scripts/collision-pairs.ts';
import { askedControls, controlsOf, PINS_DIR } from '../scripts/kept-pins.ts';
import { loadModel, readParts } from '../scripts/load-model.ts';

// The pins a press frees, kept (npm run pins; decision 643): filed under a key made from what they
// depend on, so a kept file whose model has changed since is stale and the viewer asks the helper
// instead. And the answers are the helper's own: on a few models, each kept part's pins are worked
// out again as the helper works them (pinsForDrag, as pinWorker.ts asks it for a press), and the
// rule for stuck actuators' pins with them too.
const PRESS = new Vector3(0.36, 0.48, 0.8).normalize();

describe('the kept pins of a press', () => {
  const roles: Record<string, string> = JSON.parse(readFileSync('data/roles.json', 'utf-8'));
  const models = keptModels();
  const byName = new Map(models.map((m) => [keptFileName(m), m]));
  const files = existsSync(PINS_DIR) ? readdirSync(PINS_DIR).filter((f) => f.endsWith('.json')) : [];
  for (const file of files) {
    const model = byName.get(file.replace(/\.json$/, ''));
    it.skipIf(!model || !existsSync(model))(`has a key that matches its model, and names only its parts: ${file}`, () => {
      const kept = JSON.parse(readFileSync(`${PINS_DIR}/${file}`, 'utf-8'));
      const { parts, table } = readParts(model!, model!.startsWith('omr/'));
      expect(kept.key).toBe(pinsKey(parts, table, roles));
      const named = [...Object.keys(kept.parts).map(Number), ...(Object.values(kept.parts) as number[][]).flat(), ...(Object.values(kept.pivots) as number[][]).flat()];
      expect(named.filter((p) => !(p < parts.length))).toEqual([]);
    });
  }
  // The key is made from the model and not from the lists. On 28 December 2026 the 41999's shell got another control:
  // its file went on answering for the old one, and a press on the new one searched for its pins each time.
  it('were made for the controls that the lists name (else: npm run pins)', () => {
    const asked = askedControls();
    const kept = files.map((file) => file.replace(/\.json$/, '')).filter((name) => byName.has(name));
    expect(kept.filter((name) => JSON.stringify(asked[name]) !== JSON.stringify(controlsOf(byName.get(name)!)))).toEqual([]);
  });
  // The answers that were wrong (decision 666): the 42106's p2085, whose middle lies on its axis, was
  // kept with no pins where a press on its teeth frees p2093; the 42056's p2456, a part of a
  // control's body, was kept with the control's pins, which don't let it move.
  for (const [set, part, pins] of [['42106-1', 2085, [2093]], ['42056-1', 2456, undefined]] as [string, number, number[] | undefined][]) {
    const model = models.find((m) => m.includes(`/${set} `));
    const file = model ? `${PINS_DIR}/${keptFileName(model)}.json` : '';
    it.skipIf(!model || !existsSync(model) || !existsSync(file))(`keeps for ${set}'s p${part} ${pins ? `pins ${pins}` : 'no answer'}, as a press finds`, () => {
      expect(JSON.parse(readFileSync(file, 'utf-8')).parts[part]).toEqual(pins);
    });
  }
  for (const set of ['42004-1', '42033-1', '42036-1', '42040-1', '42106-1']) {
    const model = models.find((m) => m.includes(`/${set} `));
    const file = model ? `${PINS_DIR}/${keptFileName(model)}.json` : '';
    it.skipIf(!model || !existsSync(model) || !existsSync(file) || !existsSync('ldraw/parts'))(`answers as the helper does, worked out again: ${set}`, async () => {
      process.env.KINEBRICK_KEPT_PINS = '0';
      try {
        const kept = JSON.parse(readFileSync(file, 'utf-8'));
        const loaded = await loadModel(model!, true);
        const allFree = loaded.allFree(loaded.parts);
        const air = (m: typeof loaded.mech) => airHeldAsBuilt(m, loaded.parts);
        const build = (freed: Set<number>) => loaded.read(loaded.parts, freed).mech;
        const { parts, table, paths } = readParts(model!, true);
        for (const [part, pins] of Object.entries(kept.parts) as [string, number[]][]) {
          // As a press grabs it: on its surface, off its axis (the middle moved a little along a
          // direction no Technic axis takes), not at the middle the kept answers are worked out from.
          const at = new Vector3().setFromMatrixPosition(loaded.parts[Number(part)].matrix).addScaledVector(PRESS, 4);
          expect([part, pinsForDrag(build, allFree, Number(part), at, new Set(), true, false, false, air)]).toEqual([part, pins]);
        }
        for (const [freed, pivots] of Object.entries(kept.pivots) as [string, number[]][]) {
          expect([freed, actuatorPivots(parts, table, roles, paths, loaded.touching, new Set(freed.split(',').map(Number)))]).toEqual([freed, pivots]);
        }
      } finally {
        delete process.env.KINEBRICK_KEPT_PINS;
      }
    }, 120000);
  }
});
