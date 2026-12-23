// The menu's test (Erik, 2026-12-11, decision 739), which writes data/menu/<set>.json (never written
// by hand): each model opened as the model menu opens it (?model=<name>: the packed file and the
// site's own tables, not the set's file with ?file=, which every other test opens), and Play pressed
// on every row its Mechanisms card lists, as a user finds it. A row passes when no message shows
// under it (how it gets on, as "Control 1 of 4" or a wait, is not one: the card marks the two apart,
// see MESSAGE in src/mechanisms-panel.ts) and something of the model moves
// within WAIT_S seconds. A set is green, and its models under Working sets, only where every row of
// every model of it passes (scripts/green.ts).
//
// It was added when the 42074's two rows both answered "This part can't move" on the site while the
// card's own test (panel.ts, by ?file=) had them playing: the menu's path read the set with the
// table of the test models' parts, which lacked 39 of its parts.
//
// The address differs from the menu's only by option=debug, which puts the viewer's state on the
// page for the test to read (the bodies' poses) and changes nothing else.
//
//   npx tsx scripts/drags/menu.ts <viewer> [--candidates | --all | <set>...]
//
// --candidates (the default): the sets that are green but for this test (see statusOfSet in
// green.ts) and have a packed model; --all: every set with a packed model. The record of a set is
// written to KB_MENU_OUT (a folder) or data/menu. Prints a line for each row.
import { execSync } from 'node:child_process';
import { loadavg } from 'node:os';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, type Page } from 'playwright';
import { LAUNCH } from './drag.ts';
import { MESSAGE } from '../../src/mechanisms-panel.ts';
import { modelName, statusOfSet, type Menu } from '../green.ts';
import { progress } from '../progress.ts';

// How long a row has to show movement after its Play is pressed (its first steps and its search for
// friction pins included), and how long after that a message may still come.
const WAIT_S = Number(process.env.KB_MENU_WAIT_S ?? 30);
const AFTER_MS = 1500;
const POLL_MS = 250;
const LOAD_MS = 600_000;
const OUT = process.env.KB_MENU_OUT ?? join('data', 'menu');
const buttons = 'ul.mechanisms li:not(.cannot) button.play';

const base = process.argv[2] ?? 'http://localhost:5174';
const args = process.argv.slice(3);
const packed = new Set(Object.keys(JSON.parse(readFileSync(join('packed', 'models.json'), 'utf-8'))));
type SetRecord = { set: string; curated: { model: string; functions: { model?: string }[] }; generated?: { functions?: unknown[] } };
const records: SetRecord[] = readdirSync(join('data', 'sets')).filter((f) => /^\d.*\.json$/.test(f)).map((f) => JSON.parse(readFileSync(join('data', 'sets', f), 'utf-8')));
// A set's packed models, by their names in the menu.
const modelsOf = (r: SetRecord) => [...new Set([r.curated.model, ...r.curated.functions.map((f) => f.model)].map(modelName).filter((m) => packed.has(m)))];
const named = args.filter((a) => !a.startsWith('--'));
const sets = records
  .filter((r) => modelsOf(r).length > 0)
  .filter((r) => (named.length ? named.includes(r.set) : args.includes('--all') ? true : (r.generated?.functions ?? []).length > 0 && statusOfSet(r.set, false).bucket === 4));
console.log(`${sets.length} sets`);

// The bodies' poses, and the messages under the card's rows (one for each row; empty where none shows).
const READ = `(() => ({
  poses: window.kinebrick.kin.poses.map((p) => Array.from(p.elements)),
  notes: [...document.querySelectorAll('ul.mechanisms li:not(.cannot)')].map((li) => { const n = li.querySelector('${MESSAGE}'); return n && !n.hidden ? n.textContent : ''; }),
}))()`;
type Read = { poses: number[][]; notes: string[] };
// The most any body moved between two readings: in LDU, a turn counted by what it moves a point 20 LDU out.
const moved = (a: number[][], b: number[][]) => {
  let most = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) for (let k = 0; k < 16; k++) most = Math.max(most, Math.abs(a[i][k] - b[i][k]) * (k >= 12 ? 1 : 20));
  return a.length === b.length ? most : Infinity;
};
const MOVED = 1;
const wait = (page: Page, ms: number) => page.waitForTimeout(ms);

async function testModel(model: string): Promise<Menu['models'][number]> {
  const browser = await chromium.launch(LAUNCH);
  const rows: Menu['models'][number]['rows'] = [];
  const errors: string[] = [];
  try {
    const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
    page.on('pageerror', (e) => errors.push(e.message.split('\n')[0]));
    await page.goto(`${base}/?model=${encodeURIComponent(model)}&option=debug`);
    await page.waitForFunction(`!!window.kinebrick && window.kinebrick.kin.poses.length > 0`, null, { timeout: LOAD_MS });
    await page.waitForFunction(`(document.getElementById('collision-note')?.textContent ?? '') === '' && !!window.kinebrick.collisions() && !window.kinebrick.collisions().waiting`, null, { timeout: LOAD_MS });
    const names: string[] = await page.evaluate((sel) => [...document.querySelectorAll(sel)].map((b) => (b as HTMLElement).title.replace(/^Play: /, '')), buttons);
    for (const [i, name] of names.entries()) {
      progress(`${model} ${name}`);
      await page.click('#reset', { timeout: LOAD_MS });
      await wait(page, 300);
      const before = (await page.evaluate(READ)) as Read;
      await page.locator(buttons).nth(i).click({ timeout: LOAD_MS });
      const started = Date.now();
      let went = 0;
      let said = '';
      // A message ends the row.
      const message = (r: Read) => r.notes.find((n) => n) ?? '';
      while (Date.now() - started < WAIT_S * 1000) {
        const now = (await page.evaluate(READ)) as Read;
        said = message(now);
        went = Math.max(went, moved(before.poses, now.poses));
        if (said || went >= MOVED) break;
        await wait(page, POLL_MS);
      }
      if (!said && went >= MOVED) {
        await wait(page, AFTER_MS);
        said = message((await page.evaluate(READ)) as Read);
      }
      const why = said ? `it said: ${said}` : went < MOVED ? `nothing moved in ${WAIT_S} s` : null;
      rows.push({ name, passes: why === null, why, moved: Math.round(Math.min(went, 9999) * 10) / 10 });
      console.log(`${model}: ${name}: ${why === null ? 'passes' : `fails: ${why}`}; load ${Math.round(loadavg()[0] * 10) / 10}`);
    }
  } catch (e) {
    errors.push((e as Error).message.split('\n')[0]);
  } finally {
    await browser.close().catch(() => {});
  }
  if (errors.length) console.log(`${model}: error: ${errors[0]}`);
  return errors.length ? { model, rows, error: errors[0] } : { model, rows };
}

const commit = execSync('git rev-parse --short HEAD', { encoding: 'utf-8' }).trim();
mkdirSync(OUT, { recursive: true });
let failed = 0;
for (const r of sets) {
  const models: Menu['models'] = [];
  for (const model of modelsOf(r)) models.push(await testModel(model));
  const record: Menu & { set: string; commit: string; date: string; mode: string } = { set: r.set, commit, date: new Date().toISOString(), mode: `?model=<name>&option=debug; Reset, then Play on each row of the card; ${WAIT_S} s to move, ${AFTER_MS} ms more for a message`, models };
  if (models.some((m) => m.error || m.rows.some((row) => !row.passes))) failed++;
  writeFileSync(join(OUT, `${r.set}.json`), JSON.stringify(record, null, 2) + '\n');
}
console.log(`menu done: ${sets.length} sets, ${failed} with a row that fails or an error${existsSync(OUT) ? `; records in ${OUT}` : ''}`);
