// TRIAL, never merged: the 42081's steering (function 1) turned by hand to half over and to full lock, each way, then Play on function 4 for its whole way, three rounds each, on the ground as the page opens.
//   node --import tsx steer-42081.mts <viewer's address>      run from the checkout it serves
import { readFileSync } from 'node:fs';
const url = process.argv[2], set = '42081-1', KNOB = 559, RACK = 35, LIFT = 294, PLAY_S = 40, tree = process.cwd();
const J = (q: string) => JSON.parse(readFileSync(`${tree}/${q}`, 'utf8'));
const { panelsOf } = (await import(tree + '/src/panel-rows.ts')) as any, { open, frameFigures } = (await import(tree + '/scripts/drags/drag.ts')) as any;
const [model, panel] = [...panelsOf(set, J(`data/sets/${set}.json`), J(`data/viewer/${set}.json`), J('data/holds.json'), J('data/mechanisms.json').kinds, 'all')][0] as any;
const at = panel.rows.findIndex((r: any) => r.n === 4), sel = 'ul.mechanisms li:not(.cannot) button.play';
const v = await open(model, 'option=paneltest'), p = v.page;
await p.waitForSelector(sel, { timeout: 600000 });
await p.waitForFunction(`(document.getElementById('collision-note')?.textContent ?? '') === '' && !!window.kinebrick.collisions() && !window.kinebrick.collisions().waiting`, null, { timeout: 600000 });
p.on('pageerror', (e: Error) => console.log('page error', String(e).slice(0, 300)));
console.log(`row of function 4: ${at}: ${await p.evaluate(`document.querySelectorAll('${sel}')[${at}].closest('li').innerText.replace(/\\s+/g, ' ').slice(0, 90)`)}; lifted ${await p.evaluate('String(window.kinebrick.setup.lifted ?? "not said")')}`);
v.moveSettle = 2000;
const angle = (part: number) => p.evaluate(`(() => { const k = window.kinebrick, l = k.kin.parentLink(k.mech.bodyOf[${part}]); return l ? k.kin.jointAngles[l.joint] : NaN; })()`) as Promise<number>;
const r3 = (x: number) => Math.round(x * 1000) / 1000;
// Turns the knob by hand until it stands at `to`, or at its end for a full lock. The screen's way is found by the first stroke.
async function steer(to: number, full: boolean): Promise<{ stands: number; strokes: number }> {
  let way = 1, strokes = 0;
  for (; strokes < 14; strokes++) {
    const was = await angle(KNOB), left = to - was;
    if (Math.abs(left) < (full ? 0.005 : 0.02)) break;
    if (!(await v.aim(KNOB)) && !(await v.reach(KNOB))) { console.log('  the knob is not seen'); break; }
    await v.aim(KNOB); await v.press(); await v.turn(KNOB, way * (strokes ? left * (full ? 1.3 : 1) : Math.sign(left) * 0.2));
    const went = (await angle(KNOB)) - was;
    if (Math.abs(went) < 0.002 && full && strokes > 1) break;
    if (Math.abs(went) > 0.01 && went * left < 0) way = -way;
  }
  return { stands: await angle(KNOB), strokes };
}
// Every frame of the play: the knob's joint, the rack against the frame, the lift's joint.
const WATCH = `(() => { const k = window.kinebrick, w = window.__steer = { on: true, rows: [] }, frame = k.mech.bodyOf.indexOf(0);
  const joint = (q) => { const l = k.kin.parentLink(k.mech.bodyOf[q]); return l ? k.kin.jointAngles[l.joint] : NaN; };
  const look = () => { const m = k.matrices(), back = m[frame].clone().invert(), e = back.multiply(m[${RACK}]).elements; w.rows.push([performance.now(), joint(${KNOB}), e[12], e[13], e[14], joint(${LIFT}), document.querySelectorAll('${sel}')[${at}].classList.contains('on') ? 1 : 0]); if (w.on) requestAnimationFrame(look); }; look(); })()`;
await v.reach(KNOB);
for (let round = 1; round <= 3; round++) for (const [name, to, full] of [['half', 0.585, false], ['half', -0.585, false], ['full', 1.17, true], ['full', -1.17, true]] as [string, number, boolean][]) {
  try {
    await p.click('#reset', { timeout: 120000 }); await p.waitForTimeout(700);
    const s = await steer(to, full); await p.waitForTimeout(1500); await v.takeFrames(); await v.framesOpen(true);
    await p.evaluate(WATCH); await p.evaluate(`document.querySelectorAll('${sel}')[${at}].click()`);
    // Its whole way: until it ends by itself, or has been to both ends and is back where it began; at most PLAY_S.
    await p.waitForFunction(`(() => { const q = window.__steer.rows, a = q.map((x) => x[5]), n = a.length; if (n < 20) return false; const t = q[n - 1][0] - q[0][0]; if (t > ${PLAY_S * 1000}) return true; if (t > 3000 && !q[n - 1][6]) return true;
      const top = Math.max(...a), low = Math.min(...a), i = a.indexOf(top), j = a.indexOf(low), last = Math.max(i, j); return top - low > 0.2 && i > 5 && j > 5 && Math.abs(a[n - 1] - a[0]) < 0.05 && q[n - 1][0] - q[last][0] > 500; })()`, null, { timeout: (PLAY_S + 60) * 1000, polling: 200 });
    await v.framesClose(); const fps = frameFigures(await v.takeFrames(), v.calibMs, 1);
    const rows = (await p.evaluate('(() => { const w = window.__steer; w.on = false; return w.rows; })()')) as number[][];
    const says = await p.evaluate(`(() => { const e = document.querySelectorAll('${sel}')[${at}].closest('li').querySelector('.note'); return !e || e.hidden ? '' : e.textContent; })()`);
    await p.evaluate(`(() => { const b = document.querySelectorAll('${sel}')[${at}]; if (b.classList.contains('on')) b.click(); })()`);
    const a = rows[0], off = (x: number[]) => Math.hypot(x[2] - a[2], x[3] - a[3], x[4] - a[4]), z = rows[rows.length - 1];
    const knob = rows.map((x) => x[1] - a[1]), lift = rows.map((x) => x[5] - a[5]);
    console.log(`STEER round ${round} ${name} ${to > 0 ? '+' : '-'}: stands at ${r3(s.stands)} after ${s.strokes} strokes; while function 4 plays ${r3((z[0] - a[0]) / 1000)} s: knob ${r3(Math.min(...knob))} to ${r3(Math.max(...knob))}, at the end ${r3(z[1] - a[1])} rad; p35 at most ${r3(Math.max(...rows.map(off)))}, at the end ${r3(off(z))} LDU; function 4 ${r3(Math.min(...lift))} to ${r3(Math.max(...lift))} rad${z[6] ? '' : ', it stopped by itself'}; frames: middle ${fps?.median}, worst second ${fps?.worst}, longest ${fps?.longestMs} ms${says ? `; says "${says}"` : ''}`);
  } catch (e) { console.log(`STEER round ${round} ${name} ${to > 0 ? '+' : '-'}: NOT MEASURED: ${(e as Error).message.split('\n')[0].slice(0, 300)}`); }
}
await v.close();
process.exit(0);
