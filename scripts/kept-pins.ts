// Keeps the pins a press on a part frees (decision 643), for each model the sets use, in
// data/pins/<model>.json under the key it depends on (see pinsKey.ts): for each curated control a
// press on which asks for pins (it can't move as built), the helper's own answer (pinsForDrag, as
// pinWorker.ts asks it for a press: searched, grabbed at the part's middle or beside it (see
// canMove), the air as built, not lifted, nothing freed yet), an empty list
// where it frees none; the other parts of the control's body whose pins from the model with every
// pin free are the same, where that is how the answer was found and those pins let them move; and for each answer, the pins the rule for stuck actuators frees besides (see
// actuatorPivots). The viewer then frees a press's pins at once, and reads the model again without
// working the rule out (see keptPins.ts). tests/kept-pins.test.ts fails when a kept file's key no
// longer matches its model, or the lists name other controls than it was made for, and works a few answers
// out again. (The key is made from the model alone, and a control that moves as built has no answer in the
// file, so the controls asked about are kept beside the files, in data/pins-asked.json.)
//
//   npm run pins                   every model the sets use whose kept file is missing, or whose
//                                  key no longer matches (the model, its errata, the roles or
//                                  connections of its parts, PIVOTS_RULE or PINS_RULE changed),
//                                  or whose lists name other controls than it was made for
//   npm run pins -- 42110 8880     only models whose file name has one of these in it (a set's
//                                  number names its model)
//   npm run pins -- --force        worked out again even where the key matches
//   npm run pins -- --check        worked out again, and each told where it differs from its kept
//                                  file, nothing written: for a change the key doesn't see
//
// A heavy run: through the pool (npx tsx scripts/check-pool.ts run --mb 5000 --what … -- npm run pins):
// every model peaks at 3,400 to 4,900 MB, eight to fourteen by name at 2,800 to 3,500.

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { keptFileName } from '../src/collisions.ts';
import { actuatorPivots } from '../src/mechanism.ts';
import { pinsToFree } from '../src/inference/friction.ts';
import { canMove, pinsForDrag } from '../src/pinSearch.ts';
import { freeWithEveryPin } from '../src/inference/friction.ts';
import { airHeldAsBuilt } from '../src/airHeld.ts';
import { freedKey, type KeptPress, pinsKey } from '../src/pinsKey.ts';
import { keptModels } from './collision-pairs.ts';
import { loadModel, readParts } from './load-model.ts';

export const PINS_DIR = 'data/pins';

// The controls each kept file was made for (controlsOf then), by the file's name without .json.
export const ASKED_FILE = 'data/pins-asked.json';
export const askedControls = (): Record<string, number[]> => (existsSync(ASKED_FILE) ? JSON.parse(readFileSync(ASKED_FILE, 'utf-8')) : {});
// One model to a line, in the order of their names, so that two branches that each make one again merge.
export function keepAsked(asked: Record<string, number[]>) {
  const lines = Object.keys(asked).sort().map((name) => `${JSON.stringify(name)}: ${JSON.stringify(asked[name])}`);
  writeFileSync(ASKED_FILE, `{\n${lines.join(',\n')}\n}\n`);
}

// The curated controls of the functions that use `model`, by part number.
export function controlsOf(model: string): number[] {
  const out = new Set<number>();
  for (const f of readdirSync('data/sets').filter((f) => f.endsWith('.json'))) {
    const curated = JSON.parse(readFileSync(`data/sets/${f}`, 'utf-8')).curated ?? {};
    for (const fn of curated.functions ?? []) {
      if ((fn.model ?? curated.model) !== model) continue;
      for (const ref of [fn.control].flat()) {
        const m = /^p(\d+)/.exec(String(ref ?? ''));
        if (m) out.add(Number(m[1]));
      }
    }
  }
  return [...out].sort((a, b) => a - b);
}

// The kept answers for `model`, worked out (see above), as its kept file holds them.
export async function pressPins(model: string): Promise<KeptPress> {
  const omr = model.startsWith('omr/');
  const { parts, table, paths } = readParts(model, omr);
  const roles: Record<string, string> = JSON.parse(readFileSync('data/roles.json', 'utf-8'));
  const loaded = await loadModel(model, omr);
  const asRead = loaded.mech;
  const allFree = loaded.allFree(loaded.parts);
  const air = (m: typeof asRead) => airHeldAsBuilt(m, loaded.parts);
  const build = (freed: Set<number>) => loaded.read(loaded.parts, freed).mech;
  const answers: Record<string, number[]> = {};
  const pivots: Record<string, number[]> = {};
  for (const part of controlsOf(model)) {
    if (part >= loaded.parts.length) continue;
    const at = new Vector3().setFromMatrixPosition(loaded.parts[part].matrix);
    if (canMove(asRead, part, at, false, false, air)) continue;
    const pins = pinsForDrag(build, allFree, part, at, new Set(), true, false, false, air);
    answers[part] = pins;
    if (!pins.length) continue;
    const key = freedKey(pins);
    pivots[key] ??= actuatorPivots(parts, table, roles, paths, loaded.touching, new Set(pins));
    // The other parts of the control's body, where the helper's answer is pinsToFree's from the
    // model with every pin free and theirs is the same, and with those pins free the part can move
    // at its own point (pinsForDrag's first test, which then answers with them): the helper answers
    // them so too. Without the last test, 18 copies in the 42056 and the 42069 named two pins each
    // where the helper names none (decision 666). Nor a part that moves as built: a press on it
    // asks nothing.
    if (asRead.roles[part] === 'motor' || freedKey(pinsToFree(allFree, part)) !== key) continue;
    const body = asRead.bodyOf[part];
    const freedBuild = build(new Set(pins));
    asRead.bodyOf.forEach((b, other) => {
      if (b !== body || other === part || answers[other] || asRead.roles[other] === 'motor') return;
      if (freedKey(pinsToFree(allFree, other)) !== key || !freeWithEveryPin(allFree, other)) return;
      const there = new Vector3().setFromMatrixPosition(loaded.parts[other].matrix);
      if (canMove(asRead, other, there, false, false, air) || !canMove(freedBuild, other, there, false, false, air)) return;
      answers[other] = pins;
    });
  }
  return { key: pinsKey(parts, table, roles), parts: answers, pivots };
}

if (process.argv[1]?.endsWith('kept-pins.ts')) {
  // Worked out afresh: a reading here never takes kept answers (see keptPressPins in load-model.ts).
  process.env.KINEBRICK_KEPT_PINS = '0';
  const only = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const force = process.argv.includes('--force');
  const check = process.argv.includes('--check');
  const roles: Record<string, string> = JSON.parse(readFileSync('data/roles.json', 'utf-8'));
  mkdirSync(PINS_DIR, { recursive: true });
  let differ = 0;
  const begun = Date.now();
  for (const model of keptModels().filter((m) => !only.length || only.some((o) => m.includes(o)))) {
    const start = Date.now();
    const { parts, table } = readParts(model, model.startsWith('omr/'));
    const file = `${PINS_DIR}/${keptFileName(model)}.json`;
    const kept: KeptPress | null = existsSync(file) ? JSON.parse(readFileSync(file, 'utf-8')) : null;
    const controls = controlsOf(model);
    const madeFor = askedControls()[keptFileName(model)];
    if (!force && !check && kept?.key === pinsKey(parts, table, roles) && JSON.stringify(madeFor) === JSON.stringify(controls)) continue;
    const found = await pressPins(model);
    const seconds = ((Date.now() - start) / 1000).toFixed(1);
    const asked = Object.keys(found.parts).length;
    const freeing = Object.values(found.parts).filter((p) => p.length).length;
    if (check) {
      const same = kept !== null && JSON.stringify(kept) === JSON.stringify(found);
      if (!same) differ++;
      console.log(`${keptFileName(model)}: ${same ? 'as kept' : `differs from ${kept ? 'its kept file' : 'nothing kept'}`} (${seconds} s)`);
      continue;
    }
    writeFileSync(file, JSON.stringify(found) + '\n');
    keepAsked({ ...askedControls(), [keptFileName(model)]: controls });
    console.log(`${keptFileName(model)}: ${asked} parts a press asks for, ${freeing} of them freeing pins (${seconds} s)`);
  }
  console.log(`${((Date.now() - begun) / 1000).toFixed(0)} s in all`);
  if (check) {
    console.log(differ ? `${differ} differ from their kept files` : 'every kept file as worked out now');
    if (differ) process.exitCode = 1;
  }
}
