// The view's test (Erik's report of 2026-12-12 on the 42039: the view jumped and put the model off
// the screen): the model opened as the menu opens it (?model=), worked as a user's pointer works it,
// and after each step, and every POLL_MS while a row of the Mechanisms card plays, where the model is
// drawn on the screen. The rule it holds the viewer to: nothing but the user's own hand or a Reset
// moves the camera once the model can be played with, and the viewer never moves what is on the
// screen by more than the mechanism's own motion. A reading fails ("JUMP") where the model's middle
// (the middle of its parts' places) or the first part of the body it stands on (Kinematics.standingBody:
// the frame, or the ground body) moved more than LIMIT_PX on the screen since the reading before, with
// no hand on the camera between them.
//
// The steps: the function selector dragged by the pointer (--selector, its parts tried in turn, each
// drag --drags pixels down the screen), the camera turned by hand, then Play on each row named
// (--rows, split by "|"; every row of the card, in order, if none), each for PLAY_S seconds and
// paused, no Reset between: a row that rolls the model, then Play on a row that puts the model back
// as loaded (decision 716), is what jumped.
//
//   npx tsx scripts/drags/view-jump.ts <viewer> <set> [--selector <part>,…] [--drags <px>,…]
//     [--rows <name>|…] [--settings <address settings>] [--times N]
//
// Prints a line for each reading and "view-jump: N jumps" at the end; exit 1 if any.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, type Page } from 'playwright';
import { LAUNCH, LIBRARY } from './drag.ts';
import { modelName } from '../green.ts';

const base = process.argv[2] ?? 'http://localhost:5174';
const set = process.argv[3] ?? '42039-1';
const arg = (name: string) => {
  const i = process.argv.indexOf(name);
  return i < 0 ? null : process.argv[i + 1];
};
const model = modelName(JSON.parse(readFileSync(join('data', 'sets', `${set}.json`), 'utf-8')).curated.model);
const selectors = (arg('--selector') ?? '').split(',').filter((s) => s).map(Number);
const drags = (arg('--drags') ?? '60').split(',').map(Number);
const rowsAsked = arg('--rows')?.split('|') ?? null;
const settings = arg('--settings');
const times = Number(arg('--times') ?? 1);
const PLAY_S = Number(process.env.KB_JUMP_PLAY_S ?? 5);
const POLL_MS = 250;
const LIMIT_PX = Number(process.env.KB_JUMP_PX ?? 40);
const LOAD_MS = 600_000;
const buttons = 'ul.mechanisms li:not(.cannot) button.play';

// Where the first part of the body the model stands on is drawn, in pixels, and what else is logged:
// the camera's place and target, the bodies, the frame's start pose and pose (its place, LDU).
type Reading = { part: number; screen: number[]; middle: number[]; cam: number[]; target: number[]; bodies: number; start0: number[]; pose0: number[] };
const READ = `(() => {
  const k = window.kinebrick, s = k.setup, camera = s.camera;
  const part = k.mech.bodies[k.kin.standingBody(0)].parts[0];
  const drawn = k.drawn();
  const r = s.renderer.domElement.getBoundingClientRect();
  const onScreen = (v) => { v.applyMatrix4(s.ldrawSpace.matrixWorld).project(camera); return [r.left + ((v.x + 1) / 2) * r.width, r.top + ((1 - v.y) / 2) * r.height]; };
  const middle = camera.position.clone().set(0, 0, 0);
  for (const m of drawn) middle.add(camera.position.clone().setFromMatrixPosition(m));
  const round = (a) => a.map((x) => Math.round(x * 10) / 10);
  return {
    part, screen: round(onScreen(camera.position.clone().setFromMatrixPosition(drawn[part]))), middle: round(onScreen(middle.divideScalar(drawn.length))),
    cam: round(camera.position.toArray()), target: round(s.controls.target.toArray()), bodies: k.mech.bodies.length,
    start0: round(k.kin.startPoses[0].elements.slice(12, 15)), pose0: round(k.kin.poses[0].elements.slice(12, 15)),
  };
})()`;

let jumps = 0;
async function run(page: Page, pass: number) {
  let last: Reading | null = null;
  const log = async (step: string, byHand = false) => {
    const now = (await page.evaluate(READ)) as Reading;
    const px = last ? Math.max(Math.hypot(now.screen[0] - last.screen[0], now.screen[1] - last.screen[1]), Math.hypot(now.middle[0] - last.middle[0], now.middle[1] - last.middle[1])) : 0;
    const jump = !byHand && px > LIMIT_PX;
    if (jump) jumps++;
    console.log(`${set} ${pass} ${step}: middle at ${now.middle}, p${now.part} at ${now.screen} (${px.toFixed(1)} px) camera ${now.cam} target ${now.target} bodies ${now.bodies} frame start ${now.start0} now ${now.pose0}${jump ? '  JUMP' : ''}`);
    last = now;
  };
  // Puts the pointer on `part`, found where the viewer marks it as the part under the pointer (as
  // drag.ts's aim), in rings round where its middle is drawn; where it was found, or null.
  const aim = async (part: number) => {
    const at = (await page.evaluate(`(() => {
      const k = window.kinebrick, s = k.setup, camera = s.camera;
      const v = camera.position.clone().set(0, 0, 0).applyMatrix4(k.drawn()[${part}]).applyMatrix4(s.ldrawSpace.matrixWorld).project(camera);
      const r = s.renderer.domElement.getBoundingClientRect();
      const x = r.left + ((v.x + 1) / 2) * r.width, y = r.top + ((1 - v.y) / 2) * r.height;
      for (let ring = 0; ring <= 12; ring++) for (let n = 0; n < Math.max(1, ring * 8); n++) {
        const a = (2 * Math.PI * n) / Math.max(1, ring * 8);
        const px = x + ring * 4 * Math.cos(a), py = y + ring * 4 * Math.sin(a);
        s.renderer.domElement.dispatchEvent(new PointerEvent('pointermove', { clientX: px, clientY: py, pointerId: 1, bubbles: true, pointerType: 'mouse', isPrimary: true }));
        if (s.appearance.hoveredPart === ${part}) return [px, py];
      }
      return null;
    })()`)) as [number, number] | null;
    if (at) await page.mouse.move(at[0], at[1]);
    return at;
  };
  // Waits until no joint has moved for a second, `most` ms at most.
  const still = async (most = 15000) => {
    const start = Date.now();
    let prev = '';
    let since = Date.now();
    while (Date.now() - start < most) {
      await page.waitForTimeout(POLL_MS);
      const now = (await page.evaluate(`JSON.stringify(window.kinebrick.kin.jointAngles.map((a) => a.toFixed(4)))`)) as string;
      if (now !== prev) [prev, since] = [now, Date.now()];
      else if (Date.now() - since >= 1000) return;
    }
  };
  // The camera turned round the model by hand, from where no part is.
  const orbit = async (dx: number, dy: number) => {
    for (const [x, y] of [[985, 685], [15, 685], [985, 15]]) {
      await page.mouse.move(x, y);
      if (((await page.evaluate('window.kinebrick.setup.appearance.hoveredPart')) as number) >= 0) continue;
      await page.mouse.down();
      for (let i = 1; i <= 10; i++) await page.mouse.move(x - (dx * i) / 10, y - (dy * i) / 10);
      await page.mouse.up();
      break;
    }
    await page.waitForTimeout(300);
    await log('camera turned by hand', true);
  };

  await log('loaded');
  if (selectors.length) {
    // Each part named, then the other parts of its body: a catch hidden inside the model is dragged
    // by its lever (the 8258's p171 and p166).
    const tried = (await page.evaluate(`(() => { const k = window.kinebrick; return ${JSON.stringify(selectors)}.flatMap((p) => [p, ...k.mech.bodies[k.mech.bodyOf[p]].parts.filter((q) => q !== p)]); })()`)) as number[];
    for (const dy of drags) {
      // Turned round by hand till one of its parts shows, as a user looks for it.
      let at: [number, number] | null = null;
      let selector = -1;
      for (let turns = 0; turns < 12 && !at; turns++) {
        for (const part of tried) if (!at && (at = await aim(part))) selector = part;
        if (!at) await orbit(100, 0);
      }
      if (!at) {
        console.log(`${set} ${pass} none of p${selectors.join(', p')} found on the screen`);
        break;
      }
      await page.mouse.down();
      for (let i = 1; i <= 15; i++) {
        await page.mouse.move(at[0], at[1] + (dy * i) / 15);
        await page.waitForTimeout(30);
      }
      await page.mouse.up();
      await still();
      await log(`selector p${selector} dragged ${dy} px`);
    }
  }
  await orbit(120, 30);
  const names: string[] = rowsAsked ?? (await page.evaluate((sel) => [...document.querySelectorAll(sel)].map((b) => (b as HTMLElement).title.replace(/^(Play|Pause): /, '')), buttons));
  for (const name of names) {
    const button = page.locator(`${buttons}[title$=${JSON.stringify(': ' + name)}]`);
    if (!(await button.count())) {
      console.log(`${set} ${pass} no row "${name}"`);
      continue;
    }
    await button.first().click({ timeout: LOAD_MS });
    for (const until = Date.now() + PLAY_S * 1000; Date.now() < until; ) {
      await page.waitForTimeout(POLL_MS);
      await log(`playing "${name}"`);
    }
    // Paused, if it still plays (a row that stopped on its own shows Play again).
    if (((await button.first().getAttribute('title')) ?? '').startsWith('Pause')) await button.first().click();
    await page.waitForTimeout(500);
    await log(`paused "${name}"`);
  }
}

for (let pass = 1; pass <= times; pass++) {
  const browser = await chromium.launch(LAUNCH);
  try {
    const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
    page.on('pageerror', (e) => console.log(`${set} page error: ${e.message.split('\n')[0]}`));
    await page.goto(`${base}/?model=${encodeURIComponent(model)}${settings ? '&' + settings : ''}&option=debug${LIBRARY}`);
    await page.waitForFunction(`!!window.kinebrick && window.kinebrick.kin.poses.length > 0`, null, { timeout: LOAD_MS });
    await page.waitForFunction(`(document.getElementById('collision-note')?.textContent ?? '') === '' && !!window.kinebrick.collisions() && !window.kinebrick.collisions().waiting`, null, { timeout: LOAD_MS });
    await run(page, pass);
  } finally {
    await browser.close();
  }
}
console.log(`view-jump: ${jumps} jumps`);
process.exit(jumps ? 1 : 0);
