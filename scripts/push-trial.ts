// TRIAL, never merged: the large pushed functions with today's push and with the trial of the push that turns the fewest joints.
//
//   npx tsx scripts/push-trial.ts 8110-1
//
// Starts one process for each function and way, side by side (PUSH_TRIAL_JOBS=1: one after the other), and
// prints one line of JSON for each: set, function, way, seconds, the check's result and its two logs. It writes no record.

import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const FUNCTIONS: Record<string, number[]> = { '8110-1': [5, 14], '42082-1': [9] };
const WAYS: Record<string, Record<string, string>> = {
  today: { KINEBRICK_SPARSE: '0' },
  trial: { KINEBRICK_SPARSE: '2', KINEBRICK_STAND_STILL: '1', KINEBRICK_SPARSE_HOME: '3' },
};

const set = process.argv[2];
const folder = mkdtempSync(join(tmpdir(), 'push-trial-'));

function check(fn: number, way: string): Promise<void> {
  const steps = join(folder, `${set}-${fn}-${way}.steps`);
  const turns = join(folder, `${set}-${fn}-${way}.turns`);
  writeFileSync(steps, '');
  writeFileSync(turns, '');
  const args = ['--max-old-space-size=16000', 'node_modules/tsx/dist/cli.mjs', 'scripts/check-functions.ts', '--one', `data/sets/${set}.json`, '--only', String(fn - 1)];
  const env = { ...process.env, ...WAYS[way], KINEBRICK_PUSH_LOG: steps, KINEBRICK_TURNS_LOG: turns };
  const started = Date.now();
  return new Promise((done) => {
    execFile(process.execPath, args, { env, encoding: 'utf-8', maxBuffer: 1024 * 1024 * 1024 }, (err, out, said) => {
      let result: unknown = null;
      let failed: string | undefined;
      try {
        result = JSON.parse(out).functions[fn - 1];
      } catch {
        failed = `${err?.message ?? 'no result'} ${said}`.slice(0, 500);
      }
      const seconds = Math.round((Date.now() - started) / 1000);
      console.log(JSON.stringify({ set, function: fn, way, seconds, result, failed, steps: readFileSync(steps, 'utf-8'), turns: readFileSync(turns, 'utf-8') }));
      done();
    });
  });
}

const jobs = (FUNCTIONS[set] ?? []).flatMap((fn) => Object.keys(WAYS).map((way) => [fn, way] as const));
if (process.env.PUSH_TRIAL_JOBS === '1') for (const [fn, way] of jobs) await check(fn, way);
else await Promise.all(jobs.map(([fn, way]) => check(fn, way)));
