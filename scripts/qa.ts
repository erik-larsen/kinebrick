// Keeps the Q&A list of the page "Kinebrick Status": each question Erik asked in the chat with the
// answer to it, both word for word, numbered. The list is "qa" in data/decisions.json, and
// "qaNext" there is the next number, so that a number is never used twice.
//
//   npx tsx scripts/qa.ts add <question file> <answer file> [asked]   adds an entry, prints its number
//   npx tsx scripts/qa.ts answered <number> [<number> ...]            takes entries off the list
//   npx tsx scripts/qa.ts list                                         prints the open entries
//
// "asked" is the time of the question, as "2026-12-26 17:22"; left out, it is now. After a change,
// write the page again (npm run decisions).

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

type Entry = { n: number; asked: string; q: string; a: string };

const file = join('data', 'decisions.json');
const data = JSON.parse(readFileSync(file, 'utf-8'));
const list: Entry[] = data.qa ?? [];
const [what, ...rest] = process.argv.slice(2);

function save() {
  data.qa = list;
  writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
}

if (what === 'add') {
  const now = new Date();
  const two = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())} ${two(now.getHours())}:${two(now.getMinutes())}`;
  const n: number = data.qaNext ?? 1;
  list.push({ n, asked: rest[2] ?? stamp, q: readFileSync(rest[0], 'utf-8').trim(), a: readFileSync(rest[1], 'utf-8').trim() });
  data.qaNext = n + 1;
  save();
  console.log(`Q${n} added; ${list.length} open`);
} else if (what === 'answered') {
  for (const word of rest) {
    const n = Number(word.replace(/^q/i, ''));
    const at = list.findIndex((e) => e.n === n);
    if (at < 0) {
      console.log(`Q${n} is not on the list`);
      continue;
    }
    list.splice(at, 1);
    console.log(`Q${n} taken off`);
  }
  save();
  console.log(`${list.length} open`);
} else {
  for (const e of list) console.log(`Q${e.n}  ${e.asked}  ${e.q.split('\n')[0].slice(0, 90)}`);
  console.log(`${list.length} open; the next number is ${data.qaNext ?? 1}`);
}
