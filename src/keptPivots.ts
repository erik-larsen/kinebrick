// Where the viewer finds the pins the rule for stuck actuators frees (see pivotsOfStuckSlides in
// mechanism.ts) without working them out: for the models Kinebrick ships, kept files
// (data/pivots/<model>.json, made by npm run pivots), each under the key it depends on (see
// pivotsKey.ts). With none, or a key that doesn't match (a file you open yourself), the rule is
// worked out as the model is read.

import { keptFileName } from './collisions.ts';

// `more`: friction pins that the rule doesn't name turn in the model as loaded too (see onePinLinks), so
// that `pins` are not all that turn: a reading with pins freed is not to be asked for by them alone (see
// EarlyHelper in early-helper.ts). `string`: the model has a string (see hasString there), told here so that the
// site's build can say which models read early without reading them (see earlyModels in panels-plugin.ts).
export interface KeptPivots {
  key: string;
  pins: number[];
  more?: true;
  string?: true;
}

const keptFiles = import.meta.glob('../data/pivots/*.json', { import: 'default' }) as Record<string, () => Promise<KeptPivots>>;

// The kept pins for the model named `name` (its file's name, without .mpd or .ldr), if its key is `key`.
export async function keptPivots(name: string, key: string): Promise<KeptPivots | null> {
  const load = keptFiles[`../data/pivots/${keptFileName(name)}.json`];
  if (!load) return null;
  try {
    const kept = await load();
    return kept.key === key ? kept : null;
  } catch {
    return null;
  }
}
