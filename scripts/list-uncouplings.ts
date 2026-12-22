// Lists the uncoupling, and the coupling again (gap 9 of decision 451), of each train layout named, as scripts/train-layouts.ts
// lists it, from the layout as it stands, without laying it out again: a layout made afresh by
// today's builder may stand otherwise than the one checked (the 10233's cars, 21 December 2026).
// The functions already listed keep their places; the uncouplings go after them, in place of any
// listed before.
//   npx tsx scripts/list-uncouplings.ts 4563-1 10233-1 7722-1
import { readFileSync, writeFileSync } from 'node:fs';
import { type TrainFunction, trainFunctions } from './train-checks.ts';

for (const set of process.argv.slice(2)) {
  const file = `data/trains/${set}.json`;
  const record = JSON.parse(readFileSync(file, 'utf-8'));
  const found = (await trainFunctions(record.curated.model)).filter((f) => ['uncouple', 'couple', 'meet'].includes(f.kind));
  const listed = (record.curated.functions as TrainFunction[]).filter((f) => !['uncouple', 'couple', 'meet'].includes(f.kind));
  record.curated.functions = [...listed, ...found];
  writeFileSync(file, JSON.stringify(record, null, 2) + '\n');
  console.log(`${set}: ${found.length ? found.map((f) => `${f.kind} ${f.coupling}`).join('; ') : 'no uncoupling'}`);
}
