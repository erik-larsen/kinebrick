// The train check's long drag (the `drag` function in scripts/train-checks.ts), in the viewer, with
// the pointer: each car its function names is pressed and dragged back and forth along the track,
// the pointer kept a little ahead of the grabbed point along the track, as a hand follows the
// curve. Twice forward and back; let go between, and the mechanism worked out afresh as built
// there (setup.freePins with no pins, which works it out as a freed pin does: see readAsBuilt in
// src/main.ts). Erik's report of 2026-12-11: a drag of a 7740 coach stopped while he still
// dragged, a search then freed two couplings, and the cars' loose parts (doors, lamps, the bogies'
// 2344s) were left behind on the track.
//
// Yes for a set if every way went its full length, nothing was freed, and every part is drawn,
// against the first part of its body as loaded, where it was built (within 1 LDU). Each set's
// result is kept in data/train-viewer.json for the train status page (see keep).
//
//   npx tsx scripts/drags/train-drag.ts http://localhost:5183 7740-1 [more sets]
import { execSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { chromium } from 'playwright';
import { answer, LAUNCH, LIBRARY } from './drag.ts';

// How far the first way goes on a curve, at most WAY_MOST (LDU); the others go as far as it went.
const ON_CURVE = 400;
const WAY_MOST = 2000;
// The pointer is kept this far (LDU) ahead of the grabbed point along the track; a way has stopped
// if the point goes less than 0.5 LDU in STILL_MOVES pointer moves in a row.
const AHEAD = 24;
const AHEAD_PX = 20;
const STILL_MOVES = 25;
// Each set's last result, by set: passed or not, what was seen, the commit (with "+" if src/ had
// changes not committed), the day, and the load (one minute) as it ended. A figure at a load over
// 12 is no proof (decision 734).
const RECORDS = 'data/train-viewer.json';
function keep(set: string, passed: boolean, why: string[]) {
  const all: Record<string, unknown> = existsSync(RECORDS) ? JSON.parse(readFileSync(RECORDS, 'utf-8')) : {};
  const commit = execSync('git rev-parse --short HEAD', { encoding: 'utf-8' }).trim() + (execSync('git status --porcelain src', { encoding: 'utf-8' }).trim() ? '+' : '');
  all[set] = { result: passed ? 'works' : 'no', why, commit, date: new Date().toISOString().slice(0, 16), load: Math.round(loadavg()[0] * 10) / 10 };
  const sorted = Object.fromEntries(Object.entries(all).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(RECORDS, JSON.stringify(sorted, null, 2) + '\n');
}
const KEPT = 1;

const base = process.argv[2];
const sets = process.argv.slice(3).filter((a, i, all) => !a.startsWith('--') && all[i - 1] !== '--car');
// --car <part>: only the car of that part (for looking into one).
const onlyCar = process.argv.includes('--car') ? process.argv[process.argv.indexOf('--car') + 1] : null;
const started = Date.now();
const seen: string[] = [];
let ok = true;
const browser = await chromium.launch(LAUNCH);
for (const set of sets) {
  const from = seen.length;
  let setOk = true;
  const record = JSON.parse(readFileSync(`data/trains/${set}.json`, 'utf-8'));
  const drag = record.curated.functions.find((f: { kind: string }) => f.kind === 'drag');
  if (!drag) {
    seen.push(`${set}: no drag function`);
    continue;
  }
  const file = record.curated.model.replace(/^.*\//, '');
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  await page.goto(`${base}/?train=${encodeURIComponent(file)}&option=debug,plain${LIBRARY}`);
  await page.waitForFunction(() => { const k = (window as any).kinebrick; return k && k.kin && k.kin.poses.length > 0; }, null, { timeout: 300_000 });
  await page.waitForTimeout(3000);
  // Every part against the first part of its body, as loaded: where it was built, and where it is drawn.
  // (As strings: a function here would be given esbuild's __name, which the page lacks.)
  await page.evaluate(`(() => {
    const k = window.kinebrick;
    const ref = k.mech.bodyOf.map((b) => k.mech.bodies[b].parts[0]);
    // Where the file has each part, as an object draws it: its place, turn and scale, without the skew a file's
    // rounded matrix may have. The 10128's string reel (p217) is 3% long and a little askew in the file, and the
    // ends of its barrier, 370 LDU off, seemed 1 to 2 LDU out of place before the train was touched.
    const asDrawn = (m) => { const c = k.setup.camera, [p, q, s] = [c.position.clone(), c.quaternion.clone(), c.position.clone()]; m.clone().decompose(p, q, s); return m.clone().compose(p, q, s); };
    const file = k.parts.map((p) => asDrawn(p.matrix));
    window.kbOffCars = () => {
      const d = k.drawn();
      const out = [];
      d.forEach((m, i) => {
        if (!k.mech.bodies[k.mech.bodyOf[i]]) return;
        const built = file[ref[i]].clone().invert().multiply(file[i]).elements;
        const now = d[ref[i]].clone().invert().multiply(m).elements;
        const off = Math.hypot(built[12] - now[12], built[13] - now[13], built[14] - now[14]);
        if (off > ${KEPT}) out.push('p' + i + ' ' + k.parts[i].name.replace(/\\.dat$/, '') + ' ' + off.toFixed(0) + ' LDU');
      });
      return out;
    };
  })()`);
  if (process.env.KB_TRAIN_DRAG_DEBUG) await page.evaluate(`(() => { const k = window.kinebrick; window.kbHolds = 0; window.kbStops = []; const h = k.kin.holdWhatTheDragDoesntNeed.bind(k.kin); k.kin.holdWhatTheDragDoesntNeed = (...a) => { window.kbHolds++; return h(...a); }; const b = k.setup.blockedBy; k.setup.blockedBy = () => { const x = b(); if (x) window.kbStops.push(String(x)); return x; }; })()`);
  const screenOf = (q: number[]) => page.evaluate(([x, y, z]) => {
    const k = (window as any).kinebrick;
    const camera = k.setup.camera;
    const v = camera.position.clone().set(x, y, z).applyMatrix4(k.setup.ldrawSpace.matrixWorld).project(camera);
    const r = k.setup.renderer.domElement.getBoundingClientRect();
    return [r.left + ((v.x + 1) / 2) * r.width, r.top + ((1 - v.y) / 2) * r.height];
  }, q);
  for (const car of drag.cars ?? [drag.control]) {
    if (onlyCar && !car.startsWith(`p${onlyCar} `)) continue;
    const part = Number(/^p(\d+)/.exec(car)![1]);
    // A point of the car's body under the pointer: rings round each of its parts' middles.
    const aim = () => page.evaluate((p) => {
      const k = (window as any).kinebrick;
      const camera = k.setup.camera;
      const canvas = k.setup.renderer.domElement;
      const r = canvas.getBoundingClientRect();
      const body = k.mech.bodyOf[p];
      // Nearest a part's middle first: the pointer is then kept ahead of that middle, which turns
      // with the car on a curve as the grabbed point does.
      for (let ring = 0; ring <= 6; ring++) for (const q of [p, ...k.mech.bodies[body].parts]) {
        const v = camera.position.clone().set(0, 0, 0).applyMatrix4(k.matrices()[q]).applyMatrix4(k.setup.ldrawSpace.matrixWorld).project(camera);
        const [x, y] = [r.left + ((v.x + 1) / 2) * r.width, r.top + ((1 - v.y) / 2) * r.height];
        for (let n = 0; n < Math.max(1, ring * 8); n++) {
          const a = (2 * Math.PI * n) / Math.max(1, ring * 8);
          const [px, py] = [x + ring * 4 * Math.cos(a), y + ring * 4 * Math.sin(a)];
          canvas.dispatchEvent(new PointerEvent('pointermove', { clientX: px, clientY: py, pointerId: 1, bubbles: true, pointerType: 'mouse', isPrimary: true }));
          const h = k.setup.appearance.hoveredPart;
          if (h === q) return [px, py, h];
        }
      }
      return null;
    }, part);
    let followed = part;
    const at = () => page.evaluate((p) => (window as any).kinebrick.drawn()[p].elements.slice(12, 15), followed);
    const rail = (q: number[]) => page.evaluate(([x, y, z]) => {
      const k = (window as any).kinebrick;
      const r = k.kin.nearestRail(k.setup.camera.position.clone().set(x, y, z));
      return r ? { t: [r.t.x, r.t.y, r.t.z], curvature: r.curvature } : null;
    }, q);
    let stroke = WAY_MOST;
    let along: number[] | null = null;
    let offset = [0, 0];
    for (const [k, way] of [1, -1, 1, -1].entries()) {
      if (k === 0 || k === 2) {
        if (k === 2) {
          await page.mouse.up();
          await page.evaluate(() => (window as any).kinebrick.setup.freePins([]));
          await page.waitForTimeout(500);
        }
        const hit = await aim();
        if (!hit) {
          seen.push(`${set} ${car}: can't be seen`);
          setOk = false;
          break;
        }
        followed = hit[2];
        const middle = await screenOf(await at());
        offset = [hit[0] - middle[0], hit[1] - middle[1]];
        await page.mouse.move(hit[0], hit[1]);
        await page.mouse.down();
        await page.waitForTimeout(300);
      }
      let went = 0;
      let curved = 0;
      let still = 0;
      let prev = await at();
      while (went < stroke - 2 && still < STILL_MOVES) {
        if (k === 0 && curved >= ON_CURVE) break;
        const near = await rail(prev);
        if (!near) break;
        const t = near.t;
        if (along && t[0] * along[0] + t[1] * along[1] + t[2] * along[2] < 0) t.forEach((x, i) => (t[i] = -x));
        along = t;
        // At least AHEAD_PX ahead on the screen too: where the camera looks along the track, 24 LDU
        // ahead came to 2.8 px on the 10016, within what the press's offset (fixed in pixels as it
        // pressed) had drifted on the curve, and the pointer stood on the grabbed point.
        const from = await screenOf(prev);
        let ahead = AHEAD;
        let sc = await screenOf(prev.map((x: number, i: number) => x + way * ahead * t[i]));
        for (let k = 0; k < 4 && Math.hypot(sc[0] - from[0], sc[1] - from[1]) < AHEAD_PX; k++) {
          ahead *= 2;
          sc = await screenOf(prev.map((x: number, i: number) => x + way * ahead * t[i]));
        }
        await page.mouse.move(sc[0] + offset[0], sc[1] + offset[1]);
        await page.waitForTimeout(40);
        const now = await at();
        const step = Math.hypot(now[0] - prev[0], now[1] - prev[1], now[2] - prev[2]);
        still = step < 0.5 ? still + 1 : 0;
        went += step;
        if (Math.abs(near.curvature) > 1e-6) curved += step;
        prev = now;
      }
      // (A stall before the first way has gone ON_CURVE on a curve, or WAY_MOST, is a stop too.)
      const stalled = still >= STILL_MOVES;
      if (stalled) {
        const said = await page.evaluate(() => [...document.querySelectorAll('div')].filter((d) => d.children.length === 0 && getComputedStyle(d).display !== 'none').map((d) => d.textContent ?? '').filter((t) => t.length < 200 && /pins|can't|jammed|held|Stopped|ran into/i.test(t)));
        if (said.length) seen.push(`${set} ${car}: at the stop the viewer said: ${said.join(' / ')}`);
        if (process.env.KB_TRAIN_DRAG_DEBUG) console.log('stall', JSON.stringify(await page.evaluate(`(() => { const k = window.kinebrick; const g = k.setup.camera.position.clone().setFromMatrixPosition(k.drawn()[527]); const fm = k.kin.freeMotions(); return { speeds: fm.map((m) => k.kin.pointVelocity(m, 25, g).toArray().map((x) => x.toExponential(2))), own: k.kin.ownMotions(fm, 25, g).length, free: fm.length, holds: window.kbHolds, busy: k.interaction.dragBusy(), stops: window.kbStops.splice(0).slice(0, 4) }; })()`)));
      }
      if (k === 0) {
        stroke = went;
        if (stalled) {
          seen.push(`${set} ${car}: way 1 (forward) stopped after ${went.toFixed(0)} LDU, ${curved.toFixed(0)} of them on a curve`);
          setOk = false;
        }
      } else if (went < stroke - AHEAD) {
        seen.push(`${set} ${car}: way ${k + 1} (${way > 0 ? 'forward' : 'back'}) stopped after ${went.toFixed(0)} of ${stroke.toFixed(0)} LDU`);
        setOk = false;
      }
    }
    await page.mouse.up();
    await page.waitForTimeout(500);
  }
  const freed = await page.evaluate(() => new URLSearchParams(location.search).get('free'));
  if (freed) {
    seen.push(`${set}: pins freed during the drag: ${freed}`);
    setOk = false;
  }
  const off: string[] = await page.evaluate('window.kbOffCars()');
  if (off.length) {
    seen.push(`${set}: ${off.length} parts away from their places on their cars: ${off.slice(0, 8).join(', ')}${off.length > 8 ? ', …' : ''}`);
    setOk = false;
  } else seen.push(`${set}: ${(drag.cars ?? [drag.control]).join(' and ')} dragged, every part in its place`);
  await page.close();
  if (!setOk) ok = false;
  // Kept for the train status page, which counts a drag as working only where this test passes as
  // well as the check (the orchestrator's rule of 2026-12-12): not for a run of one car (--car).
  if (!onlyCar) keep(set, setOk, seen.slice(from));
}
await browser.close();
answer(ok, seen, started);
