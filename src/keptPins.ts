// Where the viewer finds the pins a press on a part frees (decision 643), without asking the helper
// (see pinWorker.ts), and the pins the rule for stuck actuators frees with them, without working the
// rule out as the model is read again: for the models Kinebrick ships, kept files
// (data/pins/<model>.json, made by npm run pins), each under the key it depends on (see pinsKey.ts).
// With none, or a key that doesn't match (a file you open yourself), the helper finds them and the
// rule is worked out, as before.

import { keptFileName } from './collisions.ts';
import type { KeptPress } from './pinsKey.ts';

export { freedKey, pinsKey } from './pinsKey.ts';

const keptFiles = import.meta.glob('../data/pins/*.json', { import: 'default' }) as Record<string, () => Promise<KeptPress>>;

// The kept file for the model named `name` (its file's name, without .mpd or .ldr), if its key is `key`.
export async function keptPressPins(name: string, key: string): Promise<KeptPress | null> {
  const load = keptFiles[`../data/pins/${keptFileName(name)}.json`];
  if (!load) return null;
  try {
    const kept = await load();
    return kept.key === key ? kept : null;
  } catch {
    return null;
  }
}
