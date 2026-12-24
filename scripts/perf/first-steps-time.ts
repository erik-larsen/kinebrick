// Where the time of a Mechanisms card row's first steps goes (src/first-steps.ts), on the whole model
// in Node: npx tsx scripts/perf/first-steps-time.ts <set> <function> [--late]. Each step's time, split into
// its fresh readings, the collision test and the rest (the solver), and digests of where every part ends and
// of the mechanism as then read (the places themselves to the file OUT names, for comparing two trees).
// --late: each slide asked for at its own step, and not in the reading before it (see src/next-slide.ts).
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { clock, firstStepsViewer, mechanismInWords, rowOf } from '../first-steps-viewer.ts';

const [set, fn] = [process.argv[2], Number(process.argv[3])];
const k = await firstStepsViewer(rowOf(set, fn));
const { spent, count } = k;

let [last, lastCount] = [{ ...spent }, { ...count }];
let from = clock();
let pieces: number[] = [];
const begin = from;
let step = ''; // the step just done, till the piece it ends in is over
const steps = k.run(!process.argv.includes('--late'), (f, what) => (step = `p${f.part} ${f.slide ? 'slid' : 'turned'} ${f.by} -> ${JSON.stringify(what)}`));
for (let over = false; !over; ) {
  const t = clock();
  over = !!steps.next().done;
  pieces.push(clock() - t);
  if (!step) continue;
  const all = clock() - from;
  const of = (w: string) => `${w} ${((spent[w] - last[w]) / 1000).toFixed(2)} (${count[w] - lastCount[w]})`;
  const rest = all - Object.keys(spent).reduce((sum, w) => sum + spent[w] - last[w], 0);
  console.log(`${step}: ${(all / 1000).toFixed(2)} s; ${of('read')}, ${of('watch')}, ${of('collide')}, rest ${(rest / 1000).toFixed(2)}; longest piece ${Math.max(...pieces).toFixed(0)} ms`);
  [last, lastCount, pieces, from, step] = [{ ...spent }, { ...count }, [], clock(), ''];
}
console.log(`all ${((clock() - begin) / 1000).toFixed(2)} s, ${count.read} readings`);
// Where every part ends: a digest of the places to 1e-6, and to 1e-3; and the mechanism's.
const digest = (text: string) => createHash('md5').update(text).digest('hex').slice(0, 12);
const ends = k.matrices().map((m) => m.elements);
for (const digits of [6, 3]) console.log(`ends to 1e-${digits}: ${digest(ends.map((e) => e.map((x) => (Math.round(x * 10 ** digits) + 0) || 0).join(' ')).join('\n'))}`);
console.log(`mechanism: ${digest(mechanismInWords(k.mech).join('\n'))}`);
if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify(ends));
