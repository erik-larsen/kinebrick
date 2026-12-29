// How many pages of the viewer this machine should play at once: the same sets, played with more and more pages, and for
// each number the time, the memory of the browsers and of the graphics card at most, and the verdicts that are not the
// stored ones. For a test runner; the set named plays no part. Never to be merged.
//
//   dispatch.ts script … scripts/pages.ts 1972-1 --with KINEBRICK_SETS=1972-1.8275-1,KINEBRICK_PAGES=2-4-6,KINEBRICK_STAGE=play
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { freemem, loadavg, totalmem } from 'node:os';
import { type Job, type Message, runViewer, STAGES } from './runner/runner.ts';
import { differences } from './runner/viewer.ts';

const { KINEBRICK_SETS = '', KINEBRICK_PAGES = '2-4', KINEBRICK_STAGE: stage = 'play', KINEBRICK_ANGLE: angle } = process.env;
const sets = KINEBRICK_SETS.split('.');
const run = (command: string, ...args: string[]) => execFileSync(command, args, { encoding: 'utf-8', maxBuffer: 64 * 1024 * 1024 });
// The card's memory in use, in MB, and how busy it is, in percent.
const card = (): [number, number] => {
  try {
    if (process.platform === 'linux') return run('nvidia-smi', '--query-gpu=memory.used,utilization.gpu', '--format=csv,noheader,nounits').split(',').map(Number) as [number, number];
    const said = run('ioreg', '-r', '-d', '1', '-w', '0', '-c', 'IOAccelerator');
    const read = (name: string) => Math.max(0, ...[...said.matchAll(new RegExp(`"${name}"=(\\d+)`, 'g'))].map((m) => Number(m[1])));
    return [Math.round(read('inUseVidMemoryBytes') / 2 ** 20), read('Device Utilization %')];
  } catch {
    return [0, 0];
  }
};
const browsers = () => Math.round(run('ps', '-axww', '-o', 'rss=,command=').split('\n').filter((line) => line.includes('headless')).reduce((sum, line) => sum + Number.parseInt(line), 0) / 1024);

console.log(`${stage} of ${sets.length} sets: ${sets.join(' ')}; the card before: ${card()[0]} MB in use; ${Math.round(totalmem() / 2 ** 30)} GB`);
for (const pages of KINEBRICK_PAGES.split('-').map(Number)) {
  const most = { card: 0, busy: [] as number[], browsers: 0, load: 0, free: Infinity };
  const timer = setInterval(() => {
    const [mb, busy] = card();
    most.card = Math.max(most.card, mb);
    most.busy.push(busy);
    most.browsers = Math.max(most.browsers, browsers());
    most.load = Math.max(most.load, loadavg()[0]);
    most.free = Math.min(most.free, Math.round(freemem() / 2 ** 20));
  }, 2000);
  const differ: string[] = [];
  const worst: number[] = [];
  let back = 0;
  const emit = (message: Message) => {
    if (message.type === 'log') console.error(message.text);
    if (message.type !== 'file') return;
    back++;
    const set = message.name.replace('viewer/', '').replace('.json', '');
    const there = JSON.parse(Buffer.from(message.data, 'base64').toString('utf-8'));
    for (const d of differences(stage, set, JSON.parse(readFileSync(`data/${STAGES[stage].records}/${set}.json`, 'utf-8')), there, '').differ) differ.push(`${set} ${d.what}: ${d.stored} → ${d.there}`);
    for (const f of there.functions ?? []) if (f.fps) worst.push(f.fps.worst);
  };
  const began = Date.now();
  const job: Job = { commit: '', kind: 'viewer', stage, sets, processes: pages, minutes: 600, ...(angle ? { angle } : {}) };
  const end = await runViewer(process.cwd(), job, process.env, emit, () => {}, () => false);
  clearInterval(timer);
  worst.sort((a, b) => a - b);
  console.log(`${pages} pages: ${Math.round((Date.now() - began) / 1000)} s; ${back} of ${sets.length} back; card at most ${most.card} MB, busy ${Math.round(most.busy.reduce((a, b) => a + b, 0) / Math.max(1, most.busy.length))}% in the mean; browsers at most ${most.browsers} MB, free memory at least ${most.free} MB; load at most ${most.load.toFixed(1)}; worst seconds: lowest ${worst[0]}, middle ${worst[worst.length >> 1]}, under 20: ${worst.filter((w) => w < 20).length}; ${differ.length} verdicts not as stored${differ.length ? `: ${differ.join('; ')}` : ''}${end.problem ? `; PROBLEM: ${end.problem}` : ''}`);
}
