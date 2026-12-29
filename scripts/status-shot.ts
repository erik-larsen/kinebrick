// The status page as it looks with a set whose rows were played at two gates, as pictures. For a test runner
// (dispatch.ts script … scripts/status-shot.ts 8275-1): it changes the set's records in the runner's checkout, as a
// gate shared with the runners would, and prints each picture as "name base64". Never to be merged.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';
import { takeRows } from './runner/viewer.ts';

const set = process.argv[2];
for (const [folder, rows] of [['viewer', ['function 1', 'function 5', 'roll']], ['panel', ['function 5', 'function 7']]] as const) {
  const file = `data/${folder}/${set}.json`;
  const stored = JSON.parse(readFileSync(file, 'utf-8'));
  // The same figures, as if played today: only where they are from is made up.
  const now = takeRows(stored, { ...stored, commit: 'c083ceff2', date: new Date().toISOString() }, [...rows], `${process.platform} ${process.arch}`);
  writeFileSync(file, `${JSON.stringify(now, null, 2)}\n`);
}
const page = resolve(join(tmpdir(), 'kinebrick-status.html'));
execFileSync(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'scripts/status-page.ts', page], { stdio: ['ignore', 'ignore', 'inherit'] });
const browser = await chromium.launch();
const tab = await browser.newPage({ viewport: { width: 1180, height: 900 } });
tab.on('pageerror', (err) => console.error('PAGE ERROR', err.message));
await tab.goto(`file://${page}`);
await tab.click(`.box[data-set="${set}"]`);
const shot = async (name: string, selector: string) => console.log(name, (await tab.locator(selector).screenshot()).toString('base64'));
await shot('card', '#detail');
await tab.evaluate((wanted) => {
  const rows = [...document.querySelectorAll('#times-table tr')];
  const at = rows.find((row) => row.textContent?.startsWith(`${wanted} fn 5`));
  document.querySelector('#times .scroll')!.scrollTop = ((at as HTMLElement | undefined)?.offsetTop ?? 0) - 120;
}, set.replace(/-1$/, ''));
await shot('table', '#times');
console.error('wider than its frame:', await tab.evaluate(() => { const box = document.querySelector('#times .scroll')!; return [box.scrollWidth, box.clientWidth]; }));
await browser.close();
