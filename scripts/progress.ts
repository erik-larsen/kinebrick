// A job's progress line (decision 389's step 9). A job run by the pool's wrapper (scripts/check-pool.ts
// run) may write a line, with the time, each time it reaches a new piece of its work, to a file
// beside its pool entry: the entry's file with PROGRESS after it. The hung-task check
// (scripts/pool-watch.ts) then judges the job by those lines and not by its processor time: a
// sweep in its fixed waits uses almost none and is at work, and one with no new line for
// PROGRESS_MIN minutes is named, whatever its processes do. The job removes its file as its
// process ends; one left by a job that was killed is older than any entry that later takes its
// name, and the check passes it by. (The pool itself, scripts/check-pool.ts, is left as it was:
// the function check loads it, and a change there would change the check's code digest, so that
// --skip checked every set again.) A job not run by the wrapper writes nothing.

import { appendFileSync, existsSync, rmSync } from 'node:fs';

export const PROGRESS = '.progress';
export const PROGRESS_MIN = 15; // minutes a job that writes progress lines may go without one
// The file of the wrapper's entry, as the wrapper tells its command (WRAPPER_ENTRY in check-pool.ts).
const ENTRY = 'KINEBRICK_POOL_ENTRY';

let written = false;

// Writes one progress line, `text` after the time; nothing outside the wrapper.
export function progress(text: string) {
  const entry = process.env[ENTRY];
  // (Not once the entry is gone: given back by a job that asks the pool for room itself.)
  if (!entry || !existsSync(entry)) return;
  try {
    if (!written) process.on('exit', () => rmSync(entry + PROGRESS, { force: true }));
    written = true;
    appendFileSync(entry + PROGRESS, `${new Date().toISOString()} ${text}\n`);
  } catch {
    // The pool's folder gone or not writable: progress is a help, never a reason to stop.
  }
}
