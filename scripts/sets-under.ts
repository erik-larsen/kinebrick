// The sets that are quick in the viewer, for the function check at a merge (decision 401): the
// names of the sets where one small turn of a control takes less than a limit, in ms. The time is
// the viewer sweep's `msOneCall` (data/viewer/, scripts/drags/sweep.ts), and a set goes by the
// slowest of its swept functions. The sweep times only working functions, so a set may have no
// time: it goes by its last check instead, and is quick if that took less than UNTIMED_UNDER
// seconds of work.
//
//   npx tsx scripts/sets-under.ts 1000          the sets under 1,000 ms
//   npx tsx scripts/sets-under.ts 1000 --over   the other sets
//
// It prints the names on one line, for the check to take as the sets named, and on the error
// stream how many they are and how much work their last check took:
//
//   npm run -s functions -- $(npx tsx scripts/sets-under.ts 1000)
//   npm run -s functions -- $(npx tsx scripts/sets-under.ts 1000 --over) --limit 240
//
// The check itself isn't changed, so its code digest and `--skip` are as they were.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SETS_DIR = join('data', 'sets');
const VIEWER_DIR = join('data', 'viewer');
// A set with no time in the viewer is quick if its last check took less than this many seconds of
// work: the check's own mark of a slow set (SPLIT_OVER in check-functions.ts).
const UNTIMED_UNDER = 300;

// Whether a set is under the limit: by its slowest timed function, or with none timed by its
// last check's seconds (a set never checked isn't quick).
export function isUnder(msOneCall: (number | null | undefined)[], checkSeconds: number | undefined, limitMs: number): boolean {
  const timed = msOneCall.filter((ms): ms is number => typeof ms === 'number');
  if (timed.length) return Math.max(...timed) < limitMs;
  return checkSeconds !== undefined && checkSeconds < UNTIMED_UNDER;
}

function main() {
  const args = process.argv.slice(2);
  const limit = Number(args.find((a) => !a.startsWith('--')));
  if (!(limit > 0)) {
    console.error('Usage: npx tsx scripts/sets-under.ts <ms> [--over]');
    process.exit(1);
  }
  const over = args.includes('--over');
  const names: string[] = [];
  let seconds = 0;
  for (const file of readdirSync(SETS_DIR).filter((f) => f.endsWith('.json')).sort()) {
    const set = JSON.parse(readFileSync(join(SETS_DIR, file), 'utf-8'));
    if (!set.curated?.functions?.length) continue;
    const swept = join(VIEWER_DIR, file);
    const times = existsSync(swept) ? (JSON.parse(readFileSync(swept, 'utf-8')).functions ?? []).map((f: { msOneCall?: number | null }) => f.msOneCall) : [];
    if (isUnder(times, set.generated?.seconds, limit) === over) continue;
    names.push(file.slice(0, -'.json'.length));
    seconds += set.generated?.seconds ?? 0;
  }
  console.error(`${names.length} sets ${over ? 'at or over' : 'under'} ${limit} ms; their last check took ${Math.round(seconds)} s of work`);
  console.log(names.join(' '));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
