// SECOND FORM (1 January 2027, 20:40): a hidden control or knob is also looked for from close by, a knob not seen even so is turned by the page's own turn,
// each pull is waited for until the page has worked it off (60 s a move, not 2), and each line says how long it took, in how many frames, the longest.
// TRIAL, never merged: a steering set by hand (straight, half over and to its end, each way), then another function that tips or sinks the
// model over its steered tyres pulled by hand, up and down, with the model on the ground as the page opens. (Play lifts the model for these.)
//   node --import tsx scripts/drags/steer-ten.mts <viewer's address> [<set> ...]      run from the checkout it serves, one page at a time
//   node --import tsx scripts/drags/steer-ten.mts --list                              what it would do, without a page
// A line for each pull: how far the steering's joints went (they are to stay), and how far the control and the frame went (to be held
// against the same line of a run without the steering's hold); y points down. A wheel among the steering's parts turns on its joint as it rolls too:
// the knob and what is no wheel tell.
import { readFileSync } from 'node:fs';
const CASES: Record<string, [number, number]> = { '8110-1': [1, 5], '41999-1': [2, 3], '42101-1': [1, 2], '42075-1': [1, 5], '8840-1': [1, 3], '8820-1': [1, 2], '8845-1': [1, 2], '8832-1': [1, 2], '42076-1': [6, 7], '8261-1': [1, 2] };
const PULL = 180, END_RAD = 14, STROKES = 20, tree = process.cwd(), list = process.argv[2] === '--list', url = process.argv[2], asked = process.argv.slice(3);
const J = (q: string) => JSON.parse(readFileSync(`${tree}/${q}`, 'utf8')), part = (ref: string) => Number(ref.match(/^p(\d+)/)![1]), r3 = (x: number) => Math.round(x * 1000) / 1000;
if (!url) throw new Error('the viewer\'s address, or --list');
const { panelsOf } = (await import(tree + '/src/panel-rows.ts')) as any, { open } = (await import(tree + '/scripts/drags/drag.ts')) as any;
for (const set of asked.length ? asked : Object.keys(CASES)) {
  const [s, f] = CASES[set], rec = J(`data/sets/${set}.json`), fns = rec.curated.functions, KNOB = part([fns[s - 1].control].flat()[0]), others: number[] = [fns[f - 1].control].flat().map(part);
  const steered: number[] = [...new Set<number>([KNOB, ...(fns[s - 1].moves ?? []).map(part)])];
  const model = [...panelsOf(set, rec, J(`data/viewer/${set}.json`), J('data/holds.json'), J('data/mechanisms.json').kinds, 'all')][0][0] as string;
  console.log(`${set}: ${model}: steering f${s} by p${KNOB} (${steered.length - 1} parts watched with it), then f${f} by ${others.map((p) => `p${p}`).join(' and ')}`);
  if (list) continue;
  let v: any = null;
  try {
    v = await open(model, ''); const p = v.page;
    await p.waitForFunction(`(document.getElementById('collision-note')?.textContent ?? '') === '' && !!window.kinebrick?.collisions() && !window.kinebrick.collisions().waiting`, null, { timeout: 900000 });
    p.on('pageerror', (e: Error) => console.log('page error', String(e).slice(0, 300)));
    v.moveSettle = 60000; v.movesLimited = 0;
    const angle = () => p.evaluate(`(() => { const k = window.kinebrick, l = k.kin.parentLink(k.mech.bodyOf[${KNOB}]); return l ? k.kin.jointAngles[l.joint] : NaN; })()`) as Promise<number>;
    if (!Number.isFinite(await angle())) { console.log(`  NOT MEASURED: the knob p${KNOB} hangs on no joint`); continue; }
    const reset = async () => { await p.click('#reset', { timeout: 120000 }); await p.waitForTimeout(700); };
    // Turns the knob by hand to `to`; to its end where `to` is farther than it goes. The screen's way is found by the first stroke.
    const steer = async (to: number): Promise<number> => {
      if (!(await v.aim(KNOB)) && (await v.reach(KNOB, true)) < 0) {
        console.log('  the knob is not seen: turned by the page\'s own turn');
        for (let k = 0, way = 1; k < STROKES; k++) {
          const was = await angle(), left = to - was; if (Math.abs(left) < 0.02) break;
          await p.evaluate(`(() => { const k = window.kinebrick; k.interaction.turnPart(${KNOB}, ${way * Math.sign(left) * Math.min(0.4, Math.abs(left))}, k.setup.camera.position); })()`);
          await p.waitForTimeout(300); const went = (await angle()) - was;
          if (went * left < 0 && Math.abs(went) > 0.01) way = -way; else if (Math.abs(went) < 0.003) break;
        }
        return angle();
      }
      let way = 1, still = 0;
      for (let k = 0; k < STROKES && still < 2; k++) {
        const was = await angle(), left = to - was;
        if (Math.abs(left) < 0.02) break;
        if (!(await v.aim(KNOB)) && (await v.reach(KNOB, true)) < 0) { console.log('  the knob is not seen'); break; }
        await v.aim(KNOB); await v.press(); await v.turn(KNOB, way * Math.sign(left) * (k ? Math.min(1.2, Math.abs(left)) : 0.2));
        const went = (await angle()) - was;
        if (went * left < 0 && Math.abs(went) > 0.01) way = -way;
        still = Math.abs(went) < 0.003 ? still + 1 : 0;
      }
      return angle();
    };
    // Each frame from here on: the steering's joints, and where the control and the frame stand, in LDU, with the frame's upright.
    const watch = (control: number) => p.evaluate(`(() => { const k = window.kinebrick, w = window.__steer = { on: true, rows: [] }, stands = k.kin.standingBody(0), frame = k.mech.bodyOf.findIndex((b) => b === stands);
      const joint = (q) => { const l = k.kin.parentLink(k.mech.bodyOf[q]); return l ? k.kin.jointAngles[l.joint] : 0; };
      const look = () => { const m = k.matrices(), c = m[${control}].elements, e = m[frame].elements; w.rows.push([[performance.now()], [${steered}].map(joint), [c[12], c[13], c[14]], [e[12], e[13], e[14]], [e[4], e[5], e[6]]]); if (w.on) requestAnimationFrame(look); }; look(); })()`);
    for (const control of others) {
      const ends: Record<string, number> = {};
      for (const [name, sign, share] of [['straight', 0, 0], ['end', 1, 1], ['half', 1, 0.5], ['end', -1, 1], ['half', -1, 0.5]] as [string, number, number][]) {
        const at = `${name}${sign ? (sign > 0 ? ' +' : ' -') : ''}`;
        try {
          await reset(); let stands = await angle(); const home = stands;
          if (sign) { const to = share === 1 ? home + sign * END_RAD : home + share * ((ends[sign] ?? NaN) - home); if (!Number.isFinite(to)) throw new Error('its end was not found'); stands = await steer(to); if (share === 1) ends[sign] = stands; }
          await p.waitForTimeout(1500);
          for (const [pull, dy] of [['up', -PULL], ['down', PULL]] as [string, number][]) {
            if (!(await v.aim(control)) && (await v.reach(control, true)) < 0) { console.log(`STEER ${set} p${control} ${at} ${pull}: NOT MEASURED: the control is not seen`); continue; }
            await v.aim(control); await v.stops(); await watch(control); const began = Date.now(); await v.press(); await v.push(0, dy); const took = Date.now() - began; const cut = v.movesLimited; v.movesLimited = 0; await p.waitForTimeout(1500);
            const all = (await p.evaluate('(() => { const w = window.__steer; w.on = false; return w.rows; })()')) as number[][][], rows = all.map((x) => x.slice(1)), gaps = all.slice(1).map((x, i) => x[0][0] - all[i][0][0]), a = rows[0], z = rows[rows.length - 1];
            const far = steered.map((q, i) => [q, Math.max(...rows.map((x) => Math.abs(x[0][i] - a[0][i]))), z[0][i] - a[0][i]]).sort((x, y) => y[1] - x[1]);
            const gone = (i: number) => r3(Math.max(...rows.map((x) => Math.hypot(...x[i].map((c, j) => c - a[i][j]))))), rose = (i: number) => `${r3(Math.min(...rows.map((x) => x[i][1] - a[i][1])))} to ${r3(Math.max(...rows.map((x) => x[i][1] - a[i][1])))}`;
            const leant = r3(Math.max(...rows.map((x) => Math.hypot(...x[3].map((c, j) => c - a[3][j])))));
            const knob = far.find((x) => x[0] === KNOB)!;
            console.log(`STEER ${set} p${control} ${at} ${pull}: knob stands at ${r3(stands)}; in the pull it goes at most ${r3(knob[1])}, at the end ${r3(knob[2])}; others of the steering that turned on their joints: ${far.filter((x) => x[0] !== KNOB && x[1] > 0.003).map((x) => `p${x[0]} ${r3(x[1])}`).join(', ') || 'none'}; the control goes ${gone(1)} LDU (y ${rose(1)}), the frame ${gone(2)} (y ${rose(2)}), leans ${leant}; stopped by ${(await v.stops()).slice(0, 3).join(', ') || 'nothing'}; pulled in ${(took / 1000).toFixed(1)} s, ${cut} of 20 moves cut short, ${all.length} frames with the 1.5 s after, longest ${Math.round(Math.max(...gaps))} ms`);
          }
        } catch (e) { console.log(`STEER ${set} p${control} ${at}: NOT MEASURED: ${(e as Error).message.split('\n')[0].slice(0, 300)}`); }
      }
    }
  } catch (e) { console.log(`STEER ${set}: NOT MEASURED: ${(e as Error).message.split('\n')[0].slice(0, 300)}`); }
  finally { await v?.close().catch(() => {}); }
}
process.exit(0);
