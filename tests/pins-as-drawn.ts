// A model with its pins as the file draws them: those read as pins with friction for their colour (see
// readAs in src/pinColours.ts) given another colour, so that they turn. For the tests that ask the solver
// for a motion such a pin holds until a drag frees it, or that count what it does on a model of so many
// joints: they are about the solver, not about which pins hold.
import { loadModel } from '../scripts/load-model.ts';
import { readAs } from '../src/pinColours.ts';

const LIGHT_GREY = 71;

export async function loadPinsAsDrawn(file: string) {
  const loaded = await loadModel(file, true);
  if (loaded.parts.every((p) => readAs(p) === p.name)) return loaded;
  const parts = loaded.parts.map((p) => (readAs(p) === p.name ? p : { ...p, color: LIGHT_GREY }));
  const { mech, kin } = loaded.read(parts);
  return { ...loaded, parts, mech, kin };
}
