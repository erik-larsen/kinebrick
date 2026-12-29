// Whether the kept pivots and pins of a set's models are still what the code works out: runs `npm run pivots`
// and `npm run pins` with --check for them, which writes nothing, and where the pins differ names each press
// that does. For a test runner, which starts a script once for each set, with the set's name only:
//
//   npx tsx scripts/runner/dispatch.ts script <branch> scripts/check-kept.ts --on <machine>

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { keptFileName } from '../src/collisions.ts';
import { PINS_DIR, pressPins } from './kept-pins.ts';

const set = process.argv[2];
const curated = JSON.parse(readFileSync(`data/sets/${set}.json`, 'utf-8')).curated ?? {};
const named: string[] = [curated.model, ...(curated.functions ?? []).map((fn: { model?: string }) => fn.model)];
const models = [...new Set(named)].filter((m) => m && existsSync(m));
if (!models.length) console.log(`${set} none: it names no model that is there`);

// What the script prints, also where it ends with code 1 because a file differs. Its last line must be there:
// anything else is a script that broke off.
function check(what: string, model: string): string[] {
  let said = '';
  try {
    said = execFileSync(process.execPath, ['node_modules/tsx/dist/cli.mjs', `scripts/kept-${what}.ts`, model, '--check'], { encoding: 'utf-8' });
  } catch (err) {
    said = String((err as { stdout?: string }).stdout ?? '');
  }
  const lines = said.trim().split('\n');
  if (!/differ from their kept files$|as worked out now$/.test(lines[lines.length - 1])) throw new Error(`${what} of ${model} broke off: ${said}`);
  return lines;
}

for (const model of models) {
  for (const what of ['pivots', 'pins']) {
    const lines = check(what, model);
    for (const line of lines) console.log(`${set} ${what}: ${line}`);
    if (what === 'pivots' || !lines.some((line) => line.includes('differs from its kept file'))) continue;
    process.env.KINEBRICK_KEPT_PINS = '0'; // as kept-pins.ts sets it
    const kept = JSON.parse(readFileSync(`${PINS_DIR}/${keptFileName(model)}.json`, 'utf-8'));
    const now = await pressPins(model);
    if (kept.key !== now.key) console.log(`${set} pins: the key differs`);
    for (const field of ['parts', 'pivots'] as const) {
      for (const part of new Set([...Object.keys(kept[field]), ...Object.keys(now[field])])) {
        const [was, is] = [JSON.stringify(kept[field][part]), JSON.stringify(now[field][part])];
        if (was !== is) console.log(`${set} pins: ${field} ${part}: kept ${was ?? 'nothing'}, now ${is ?? 'nothing'}`);
      }
    }
  }
}
