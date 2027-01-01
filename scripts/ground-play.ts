// A measure, never to be merged: the rows the ground suspensions leave slow or turning on the spot, played standing on the
// ground in Node by the page's own motor frames (scripts/play-stand.mts), with the rule off and on, and lifted beside them:
// npx tsx scripts/ground-play.ts 42036-1
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

// Each: function, control, seconds of the row's own time at 15 turns a minute (60 frames a second).
const ROWS: Record<string, [number, number, number][]> = {
  '42036-1': [[3, 228, 16], [3, 237, 16]],
  '8110-1': [[5, 951, 4], [5, 608, 4]],
  '42083-1': [[8, 1051, 3], [8, 1044, 3], [9, 137, 3], [9, 187, 3]],
};
const set = process.argv[2];
const data = JSON.parse(readFileSync(`data/sets/${set}.json`, 'utf-8'));
for (const [n, part, seconds] of ROWS[set] ?? []) {
  const freed = (data.generated.functions[n - 1].freedFor ?? []).map((f: { pin: string }) => f.pin.split(' ')[0].slice(1)).join(',');
  for (const way of ['rule off, standing', 'rule on, standing', 'rule on, lifted']) {
    const run = spawnSync(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'scripts/play-stand.mts', data.curated.model, String(part), String(seconds * 60), way.endsWith('lifted') ? 'lifted' : 'floor', freed], {
      encoding: 'utf-8', timeout: 900_000, maxBuffer: 1 << 26,
      env: { ...process.env, RPM: '15', SHOWN: String(part), SECONDS: String(seconds), KINEBRICK_SPRINGS_GIVE: way.startsWith('rule off') ? '0' : '1' },
    });
    const out = run.stdout.split('\n').filter((l) => /^RUNNING|^SHOWN|middle|frame \d|travel/.test(l)).map((l) => l.slice(0, 400));
    console.log(`== ${set} f${n} p${part}, ${way}${run.error ? `: ${run.error.message}` : run.status ? `: ended with ${run.status}: ${run.stderr.slice(-300)}` : ''}`);
    for (const l of out) console.log(`   ${l}`);
  }
}
