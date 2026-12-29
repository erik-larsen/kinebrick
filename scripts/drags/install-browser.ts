// Installs the test browser for the scripts in this folder: the version that the lock file's Playwright names, without
// a window, into this account's own cache folder. A download of its own, not part of `npm ci`: on a test runner it
// is started once by hand, and again when the lock file has another Playwright, only when Erik has said yes to it:
//
//   npx tsx scripts/runner/dispatch.ts script <branch or commit> scripts/drags/install-browser.ts 1972-1 --processes 1 --on <machine>
//
// (A runner starts a script for a set; the set named plays no part.)
import { execFileSync } from 'node:child_process';

console.log(execFileSync(process.execPath, ['node_modules/playwright/cli.js', 'install', '--only-shell', '--no-progress', 'chromium'], { encoding: 'utf-8' }));
