import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';

// A rack joined to another body besides its straight guide, which the guide leaves with no exact motion
// of its gear, is kept on its gear by its mesh alone (Mechanism.racksOnGear, the orchestrator's way (a) of
// 2026-12-18): the 8859 Tractor's hitch racks, pinned to rockers whose pins run on arcs, and the 8848
// Power Truck's two body-tipping racks. A steering rack that slides exactly keeps its guide. Needs the
// library in ldraw/.
const ready = existsSync('ldraw/parts');
const tractor = 'models/8859-Tractor.mpd';
const truck = 'models/8848-Power Truck.mpd';
const racer = 'omr/42000-1 Grand Prix Racer.mpd';

describe('racks kept on their gear', () => {
  it.skipIf(!ready || !existsSync(tractor))("the 8859's hitch racks are kept on their gear, and its hitch lever turns exactly", async () => {
    const { mech } = await loadModel(tractor, true);
    expect([...(mech.racksOnGear ?? [])].sort((a, b) => a - b)).toEqual([283, 284]);
    const kin = new Kinematics(mech, { lifted: true });
    const link = kin.parentLink(mech.bodyOf[503])!;
    expect(kin.jointMotion(link.joint, false)).not.toBeNull();
  });
  it.skipIf(!ready || !existsSync(truck))("the 8848's two body-tipping racks go together", async () => {
    const { mech } = await loadModel(truck, true);
    expect([...(mech.racksOnGear ?? [])].sort((a, b) => a - b)).toEqual([114, 121]);
  });
  it.skipIf(!ready || !existsSync(racer))("the 42000's steering rack keeps its straight guide", async () => {
    const { mech } = await loadModel(racer, true);
    expect(mech.racksOnGear ?? []).toEqual([]);
  });
});
