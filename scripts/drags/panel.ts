// The Mechanisms card's test (decisions 697 and 699): for each model with a panel, each row's Play
// pressed in the viewer, from the model as loaded (Reset before each). Measured while it plays
// (sampled every half second for PLAY_S seconds, the largest move kept): the control, and each part
// the list says moves or stays, against what the list measures it against (the frame unless it
// names a part), as the sweep measures them. Then Pause: nothing may move over a second. Then the
// one-at-a-time rule: Play on the next row leaves only that row playing.
//
//   npx tsx scripts/drags/panel.ts <viewer> [--site | --all | <set or model file>...] [--out <file.jsonl>]
//
// --site: the models packed for the site (models/); --all: every model with a panel. A row is
// played when the control moved, every listed moving part moved, no listed staying part moved,
// and Pause held it still. Prints a line for each row and a table at the end.
import { appendFileSync, existsSync, readdirSync, readFileSync } from 'node:fs';
import { panelsOf, type Panel } from '../../src/panel-rows.ts';
import { open, type Viewer } from './drag.ts';

const MOVED = 1; // LDU or degrees, as the check's MOVED
const PLAY_S = Number(process.env.KB_PANEL_PLAY_S ?? 5);
const args = process.argv.slice(3);
const outAt = args.indexOf('--out');
const out = outAt >= 0 ? args[outAt + 1] : null;
const wanted = args.filter((a, i) => !a.startsWith('--') && (outAt < 0 || i !== outAt + 1));

const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const holds = read('data/holds.json');
const kinds = read('data/mechanisms.json').kinds;
const models: [string, Panel][] = [];
for (const set of readdirSync('data/sets').filter((f) => /^\d[^/]*-\d+\.json$/.test(f)).map((f) => f.replace(/\.json$/, ''))) {
  const viewer = existsSync(`data/viewer/${set}.json`) ? read(`data/viewer/${set}.json`) : null;
  for (const [model, panel] of panelsOf(set, read(`data/sets/${set}.json`), viewer, holds, kinds)) {
    if (!panel.rows.length) continue;
    const take = args.includes('--all') || (args.includes('--site') && model.startsWith('models/')) || wanted.includes(set) || wanted.includes(model);
    if (take) models.push([model, panel]);
  }
}
console.log(`${models.length} models, ${models.reduce((n, [, p]) => n + p.rows.length, 0)} rows`);

const wait = (v: Viewer, ms: number) => v.page.waitForTimeout(ms);
const buttons = 'ul.mechanisms li:not(.cannot) button.play';
const click = (v: Viewer, i: number) => v.page.evaluate(([sel, i]) => (document.querySelectorAll(sel as string)[i as number] as HTMLButtonElement).click(), [buttons, i] as const);
const state = (v: Viewer) =>
  v.page.evaluate((sel) => {
    const all = [...document.querySelectorAll(sel)];
    return { on: all.flatMap((b, i) => (b.classList.contains('on') ? [i] : [])), notes: [...document.querySelectorAll('ul.mechanisms .note')].filter((n) => !(n as HTMLElement).hidden).map((n) => n.textContent) };
  }, buttons);
// A part's move against `against` (-1: the frame) since `before`, the larger of LDU and degrees.
const watch = async (v: Viewer, part: number, against: number) => {
  const parts = against >= 0 ? [part, against] : [part];
  const before = await v.where(parts);
  return async () => {
    const [m] = await v.moved(parts, before, against);
    return Math.max(m.ldu, m.degrees);
  };
};

type RowResult = { model: string; n: number; name: string; control: number; controlMoved: number; moves: [number, number][]; stays: [number, number][]; paused: number; kept: boolean; alone: boolean; notes: string[]; played: boolean };
const results: RowResult[] = [];
for (const [model, panel] of models) {
  const v = await open(model, 'rpm=60');
  try {
    await v.page.waitForSelector(buttons, { timeout: 600_000 });
    await v.page.waitForFunction(`(document.getElementById('collision-note')?.textContent ?? '') === '' && !!window.kinebrick.collisions() && !window.kinebrick.collisions().waiting`, null, { timeout: 600_000 });
    for (const [i, row] of panel.rows.entries()) {
      await v.page.click('#reset');
      await wait(v, 300);
      const control = await watch(v, row.control, -1);
      const moves = await Promise.all(row.moves.map(([p, a]) => watch(v, p, a)));
      const stays = await Promise.all(row.stays.map(([p, a]) => watch(v, p, a)));
      await click(v, i);
      let controlMoved = 0;
      const moved = row.moves.map(() => 0);
      const stayed = row.stays.map(() => 0);
      for (let t = 0; t < PLAY_S * 2; t++) {
        await wait(v, 500);
        controlMoved = Math.max(controlMoved, await control());
        for (const [k, f] of moves.entries()) moved[k] = Math.max(moved[k], await f());
        for (const [k, f] of stays.entries()) stayed[k] = Math.max(stayed[k], await f());
      }
      const playing = await state(v);
      // Pause: still over a second.
      await click(v, i);
      await wait(v, 300);
      const still = await watch(v, row.control, -1);
      await wait(v, 1000);
      const paused = await still();
      // One at a time: Play on another row leaves only it playing.
      // Still marked playing after PLAY_S seconds (a motor that stops by itself, jammed, isn't).
      const kept = playing.on.length === 1 && playing.on[0] === i;
      let alone = true;
      if (panel.rows.length > 1) {
        const j = (i + 1) % panel.rows.length;
        await click(v, j);
        await wait(v, 300);
        const s = await state(v);
        alone = s.on.length <= 1 && (s.on.length === 0 || s.on[0] === j);
      }
      const r: RowResult = {
        model,
        n: row.n,
        name: row.name,
        control: row.control,
        controlMoved: Math.round(controlMoved * 10) / 10,
        moves: row.moves.map(([p], k) => [p, Math.round(moved[k] * 10) / 10]),
        stays: row.stays.map(([p], k) => [p, Math.round(stayed[k] * 10) / 10]),
        paused: Math.round(paused * 100) / 100,
        kept,
        alone,
        notes: playing.notes.filter((n): n is string => !!n),
        played: false,
      };
      r.played = r.controlMoved >= MOVED && r.moves.every(([, m]) => m >= MOVED) && r.stays.every(([, m]) => m < MOVED) && r.paused < MOVED && kept && alone;
      results.push(r);
      const flag = r.played ? 'played' : 'NOT';
      console.log(`${model.replace(/^.*\//, '')} fn${r.n} ${r.name}: ${flag}; control ${r.controlMoved}, moves ${JSON.stringify(r.moves)}, stays ${JSON.stringify(r.stays)}, paused ${r.paused}, kept ${r.kept}, alone ${r.alone}${r.notes.length ? `, said: ${r.notes.join(' / ')}` : ''}`);
      if (out) appendFileSync(out, JSON.stringify(r) + '\n');
    }
    await v.page.click('#reset');
  } catch (e) {
    console.log(`${model}: failed: ${(e as Error).message.split('\n')[0]}`);
  } finally {
    await v.close();
  }
}

const bad = (f: (r: RowResult) => boolean) => results.filter(f).length;
console.log(`\nrows ${results.length}; played ${bad((r) => r.played)}`);
console.log(`control did not move: ${bad((r) => r.controlMoved < MOVED)}`);
console.log(`a listed moving part did not move: ${bad((r) => r.moves.some(([, m]) => m < MOVED))}`);
console.log(`a listed staying part moved: ${bad((r) => r.stays.some(([, m]) => m >= MOVED))}`);
console.log(`moved while paused: ${bad((r) => r.paused >= MOVED)}`);
console.log(`stopped by itself while playing: ${bad((r) => !r.kept)}`);
console.log(`not alone (one at a time): ${bad((r) => !r.alone)}`);
