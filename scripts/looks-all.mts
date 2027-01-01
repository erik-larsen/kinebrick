// A count, never to be merged: every look past a contact in the Plays of the sets named, one line of JSON each (`fell`: steps of it
// refused, or with no way on), and a line for each row. A look that comes clear (`clear`) with `fell` over 0 is one that the mend
// on claude/looks-end-at-failure would end too soon.
//   npx tsx scripts/looks-all.mts <minutes for each set> <set...>
import { readFileSync } from 'node:fs';
import { Kinematics } from '../src/kinematics.ts';
import { count } from './count-plays.ts';

const [minutes, ...sets] = process.argv.slice(2);
for (const set of sets) {
  const begun = Date.now();
  const rows = JSON.parse(readFileSync(`data/sets/${set}.json`, 'utf-8')).curated?.functions?.length ?? 0;
  for (let i = 1; i <= rows; i++) {
    const row = `${set}/${i}`;
    if (Date.now() - begun > Number(minutes) * 60000) {
      console.log(`TIME ${row} and what follows not played`);
      break;
    }
    Kinematics.lookSeen = (look) => console.log(JSON.stringify({ row, ...look }));
    const t = Date.now();
    let plays = 0;
    let wrong = '';
    try {
      await count(process.cwd(), [row], [33], ['own', 60], 6, (p: { error?: string }) => {
        if (p.error) wrong = p.error;
        else plays++;
      });
    } catch (err) {
      wrong = String((err as Error).message);
    }
    console.log(`ROW ${row} ${plays} plays ${((Date.now() - t) / 1000).toFixed(0)} s ${wrong.slice(0, 120)}`);
  }
}
console.log('END');
