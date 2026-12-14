// Driving from a train's view (gap 7 of decision 451; see the keys in src/main.ts): on a layout,
// in its Train view, Up runs the train the way the view looks (the camera goes on that way), Down
// stops it, Down again runs it back, and Space throws the switch the train comes to next (a
// switch's state changes). Yes if all four hold.
//   npx tsx scripts/drags/cab-keys.ts http://localhost:5183 "models/trains/Test-Switch and crossing.mpd"
import { chromium } from 'playwright';
import { loadavg } from 'node:os';
import { LAUNCH, LIBRARY } from './drag.ts';

const [base, file] = process.argv.slice(2);
const browser = await chromium.launch(LAUNCH);
let ok = true;
try {
  const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message.split('\n')[0]));
  await page.goto(`${base}/?file=${encodeURIComponent(file)}&view=train&option=debug,plain${LIBRARY}`);
  await page.waitForFunction(`!!window.kinebrick && window.kinebrick.kin.poses.length > 0 && !!window.kinebrick.views.driving()`, null, { timeout: 300_000 });
  await page.waitForTimeout(1000);
  // The camera's place and the way it looks.
  const camera = () => page.evaluate(() => {
    const k = (window as any).kinebrick;
    const d = k.views.driving();
    return { ahead: d.ahead.toArray() as number[], middle: d.middle.toArray() as number[], running: k.interaction.motorRunning() as boolean, switches: (k.mech.track?.switches ?? []).map((s: any) => s.state) as number[] };
  });
  const went = (a: number[], b: number[], ahead: number[]) => (b[0] - a[0]) * ahead[0] + (b[2] - a[2]) * ahead[2];
  const check = (what: string, good: boolean, figure: string) => {
    console.log(`${good ? 'yes' : 'no '} ${what}: ${figure}`);
    ok &&= good;
  };
  const start = await camera();
  // Space first, while the train stands: the switch ahead.
  await page.keyboard.press(' ');
  await page.waitForTimeout(500);
  const thrown = await camera();
  if (start.switches.length) check('Space throws a switch ahead', thrown.switches.some((s, i) => s !== start.switches[i]), `switches ${start.switches.join(',')} -> ${thrown.switches.join(',')}; said "${await page.textContent('#summary')}"`);
  else console.log(`-   no switch on the layout; Space said "${await page.textContent('#summary')}"`);
  await page.keyboard.press('ArrowUp');
  await page.waitForTimeout(3000);
  const forward = await camera();
  check('Up runs the train the way the view looks', forward.running && went(start.middle, forward.middle, start.ahead) > 20, `leading wheelset went ${went(start.middle, forward.middle, start.ahead).toFixed(1)} LDU-world along the view`);
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(500);
  const stopped = await camera();
  await page.waitForTimeout(1000);
  const still = await camera();
  check('Down stops it', !stopped.running && Math.hypot(...still.middle.map((v, k) => v - stopped.middle[k])) < 1, `running ${stopped.running}, moved ${Math.hypot(...still.middle.map((v, k) => v - stopped.middle[k])).toFixed(2)} after`);
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(3000);
  const back = await camera();
  check('Down again runs it back', back.running && went(still.middle, back.middle, start.ahead) < -20, `went ${went(still.middle, back.middle, start.ahead).toFixed(1)} along the first view's way`);
  if (errors.length) {
    console.log(`page error: ${errors[0]}`);
    ok = false;
  }
} finally {
  await browser.close().catch(() => {});
}
console.log(`${ok ? 'yes' : 'no'} (load ${loadavg()[0].toFixed(1)})`);
process.exit(ok ? 0 : 1);
