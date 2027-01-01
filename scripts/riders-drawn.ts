// A count, never to be merged: for each set's model with a chain, track or belt, the parts the viewer draws with a link (see
// ridersOf in src/loop-links.ts), one line of JSON for each link that has some; `{}` after a set's name where none has.
//   npx tsx scripts/riders-drawn.ts [set...]
import { readdirSync, readFileSync } from 'node:fs';
import { ridersOf } from '../src/loop-links.ts';
import { loadModel, readParts } from './load-model.ts';

const wanted = process.argv.slice(2);
const sets = readdirSync('data/sets').filter((f) => /^\d[^/]*-\d+\.json$/.test(f)).map((f) => f.replace(/\.json$/, '')).filter((s) => !wanted.length || wanted.includes(s));
for (const set of sets) {
  const { curated } = JSON.parse(readFileSync(`data/sets/${set}.json`, 'utf8'));
  const models = [curated?.model, ...(curated?.functions ?? []).map((f: { model?: unknown }) => f.model)].filter((f: unknown): f is string => typeof f === 'string');
  for (const file of new Set(models)) {
    try {
      const omr = file.startsWith('omr/');
      const { parts: read, table } = readParts(file, omr);
      if (!read.some((p) => p.path?.looped)) continue;
      const { parts, mech } = await loadModel(file, omr);
      const riders = ridersOf(parts, mech.loops, mech.loose, table);
      if (!riders.size) console.log(`${set} ${file} {}`);
      for (const [link, on] of riders) console.log(JSON.stringify({ set, file, link, name: parts[link].name, riders: on.map((i) => `p${i} ${parts[i].name}`) }));
    } catch (err) {
      console.log(JSON.stringify({ set, file, error: String(err).slice(0, 200) }));
    }
  }
}
