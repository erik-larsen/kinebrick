// The coast of decision 632 (src/feel.ts), shown in the viewer with option=feel, by real pointer
// flicks (the browser's own mouse, a move each frame, let go at speed):
//   - a flicked wheel (the simple car, lifted, its tyre p14) is still turning a second later, and at
//     rest after ten;
//   - a door let go mid-swing (the 8862 Backhoe's bonnet p525) goes on a little and rests within half
//     a second;
//   - a lever with places (the 8862's valve lever p661) does not coast: it is where it clicked in;
//   - and with the feel off (option=plain, as the sweep runs) the same flicked wheel stops dead.
// Run with your own viewer up: npx tsx scripts/drags/coast.ts http://localhost:5210
import { answer, open, type Viewer } from './drag.ts';

const started = Date.now();
const seen: string[] = [];
const results: boolean[] = [];

// The angle of the joint `part`'s body turns on.
const angle = (v: Viewer, part: number) =>
  v.page.evaluate((p) => {
    const k = (window as any).kinebrick;
    return k.kin.jointAngles[k.kin.parentLink(k.mech.bodyOf[p]).joint] as number;
  }, part);

// Presses on `part`, moves the pointer (dx, dy) pixels a frame for `moves` frames, and lets go at
// that speed. The angle as it's let go.
async function flick(v: Viewer, part: number, dx: number, dy: number, moves = 6): Promise<number> {
  if ((await v.reach(part)) < 0) throw new Error(`p${part} can't be seen`);
  const [x, y] = v.pointer();
  await v.page.mouse.move(x, y);
  await v.page.mouse.down();
  for (let f = 1; f <= moves; f++) {
    await v.page.mouse.move(x + dx * f, y + dy * f);
    await v.page.waitForTimeout(16);
  }
  await v.page.mouse.up();
  return angle(v, part);
}

// The angle at each of these times after `from` (ms, as Date.now).
async function at(v: Viewer, part: number, from: number, times: number[]): Promise<number[]> {
  const out: number[] = [];
  for (const ms of times) {
    await v.page.waitForTimeout(Math.max(0, from + ms - Date.now()));
    out.push(await angle(v, part));
  }
  return out;
}

const fmt = (x: number) => x.toFixed(4);

{
  const v = await open('models/simple-car.ldr', 'option=feel&lifted=1');
  const let_go = await flick(v, 14, 0, 12);
  const t = Date.now();
  const [a1, a11, a10, a105] = await at(v, 14, t, [1000, 1100, 10000, 10500]);
  const turning = Math.abs(a11 - a1) > 1e-4;
  const rested = Math.abs(a105 - a10) < 1e-9;
  results.push(turning && rested);
  seen.push(`wheel p14, flicked: from ${fmt(let_go)} it turned ${fmt(a1 - let_go)} rad in the first second, ${fmt(a11 - a1)} in the next tenth (${turning ? 'still turning' : 'STOPPED'}), ${fmt(a10 - let_go)} in ten seconds, and ${fmt(a105 - a10)} after (${rested ? 'at rest' : 'STILL TURNING'})`);
  await v.close();
}

{
  const v = await open('models/simple-car.ldr', 'lifted=1');
  const let_go = await flick(v, 14, 0, 12);
  const [a] = await at(v, 14, Date.now(), [500]);
  const dead = Math.abs(a - let_go) < 1e-9;
  results.push(dead);
  seen.push(`wheel p14 with the feel off: ${fmt(a - let_go)} rad after release (${dead ? 'stops dead, as before' : 'COASTED'})`);
  await v.close();
}

{
  const v = await open('models/8862-Backhoe.mpd', 'option=feel');
  const let_go = await flick(v, 525, 0, -3);
  const t = Date.now();
  const [a05, a1] = await at(v, 525, t, [500, 1000]);
  const coasted = Math.abs(a05 - let_go) > 1e-4;
  const rested = Math.abs(a1 - a05) < 1e-9;
  results.push(coasted && rested);
  seen.push(`bonnet p525, let go mid-swing at ${fmt(let_go)}: went on ${fmt(a05 - let_go)} rad (${coasted ? 'coasted' : 'NO COAST'}), and ${fmt(a1 - a05)} between 0.5 and 1 s (${rested ? 'at rest within half a second' : 'STILL MOVING'})`);

  const lever = await flick(v, 661, 6, -4);
  const [b0, b05] = await at(v, 661, Date.now(), [50, 500]);
  const still = Math.abs(b05 - b0) < 1e-9;
  results.push(still);
  seen.push(`valve lever p661, flicked: clicked in at ${fmt(b0)} (let go at ${fmt(lever)}), ${fmt(b05 - b0)} rad after (${still ? 'no coast' : 'COASTED'})`);
  await v.close();
}

answer(results.every(Boolean), seen, started);
