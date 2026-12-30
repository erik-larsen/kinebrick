// Whole laps of two train layouts on the page, turned by the viewer's own motor, to see that the
// track and the cars left standing keep still where a turn goes on with a coarser cut (see
// motionPastLock in src/kinematics.ts):
//   10194: uncoupled at its tender's magnet with a click, run away and back until the two couple by
//          themselves, then a whole lap with every car.
//   test-1: its first coupling (p69 to p170) opened, then the train turned by its wheel p74 both
//          ways at four speeds, each time from the start, up to the cars it left.
// Each frame is watched: how far the track moved from where it stood, how far the loops stand open,
// the cut in use, how far each wheelset is off its rail, and how far the cars left moved. How far a
// loop may stand open: see openLimit in laps-limit.ts.
//
//   npx tsx scripts/drags/train-laps.ts http://localhost:5183 [10194 | test-1] [--short] [--rpm=24,60]
import { loadavg } from 'node:os';
import { chromium, type Page } from 'playwright';
import { answer, LAUNCH, LIBRARY } from './drag.ts';
import { openLimit, ownPlay, PRINTED } from './laps-limit.ts';

const base = process.argv[2];
const only = process.argv.slice(3).find((a) => !a.startsWith('--'));
const short = process.argv.includes('--short'); // a try of the script: a tenth of each way
const speeds = (process.argv.find((a) => a.startsWith('--rpm='))?.slice(6) ?? '24,60,150,300').split(',').map(Number); // of the test layout's laps
const started = Date.now();
const seen: string[] = [];
let ok = true;
const browser = await chromium.launch(LAUNCH);

const open = async (file: string) => {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  page.on('pageerror', (e) => { ok = false; seen.push(`page error: ${String(e).slice(0, 200)}`); });
  await page.goto(`${base}/?train=${encodeURIComponent(file)}&option=debug,plain${LIBRARY}`);
  await page.waitForFunction('window.kinebrick && window.kinebrick.kin && window.kinebrick.kin.poses.length > 0', null, { timeout: 300_000 });
  await page.waitForTimeout(6000);
  // (As a string: a function here would be given esbuild's __name, which the page lacks.)
  // run: the motor on `part` until `until` LDU are gone, the solver is made anew (two cars
  // coupled) or the motor stops; `left`: a part of the cars left standing, or -1.
  await page.evaluate(`const openLimit = ${openLimit.toString()}, ownPlay = ${ownPlay.toString()}; window.kbRun = async ({ part, clockwise, rpm, until, left }) => {
    const K = window.kinebrick, kin = K.kin, mech = K.mech, body = mech.bodyOf[part];
    const joint = mech.joints.findIndex((j) => j.kind === 'revolute' && (j.bodyA === body || j.bodyB === body));
    const lead = mech.bodies.map((_, i) => i), find = (i) => (lead[i] === i ? i : (lead[i] = find(lead[i])));
    for (const j of mech.joints) if (j.bodyA !== 0 && j.bodyB !== 0) lead[find(j.bodyA)] = find(j.bodyB);
    const stay = left < 0 ? [] : mech.bodies.map((_, i) => i).filter((i) => i > 0 && find(i) === find(mech.bodyOf[left]));
    const own = mech.riders.map((r, i) => ({ r, i })).filter(({ r }) => find(r.body) === find(body));
    const middle = (r) => r.center.clone().applyMatrix4(kin.poses[r.body]);
    const wheel = own.find(({ r }) => r.body === body).r;
    const ground = kin.poses[0].clone(), stood = stay.map((b) => kin.poses[b].clone());
    const most = (a, b) => Math.max(...a.elements.map((x, i) => Math.abs(x - b.elements[i])));
    const out = { went: 0, turned: 0, frames: 0, track: 0, open: 0, openAt: 'none', used: 0, usedAt: '', past: {}, off: 0, left: 0, cut: 0, coarse: 0, coarseFrom: -1, longest: 0, coupled: false, why: null };
    K.interaction.setMotorRpm(rpm);
    out.why = K.interaction.startMotor(part, K.setup.camera.position, clockwise);
    const from = performance.now();
    let last = middle(wheel), angle = kin.jointAngles[joint], then = from;
    await new Promise((done) => {
      const frame = () => {
        const now = performance.now();
        out.longest = Math.max(out.longest, now - then); then = now;
        if (K.kin !== kin) { out.coupled = true; return done(); }
        const at = middle(wheel);
        out.frames++;
        out.went += at.distanceTo(last); last = at;
        out.turned += Math.abs(kin.jointAngles[joint] - angle); angle = kin.jointAngles[joint];
        out.track = Math.max(out.track, most(kin.poses[0], ground));
        // Each loop by itself (loopOpening asked with that one alone), as each has its own limit: the largest opening, and the one furthest towards its limit.
        for (const [k, play] of kin.loopBudgets()) {
          const { most } = kin.loopOpening.call(Object.create(kin, { loopBudgets: { value: () => new Map([[k, play]]) } }));
          const own = ownPlay(mech.joints[k].kind), limit = openLimit(own), who = (b) => mech.bodies[b].parts.slice(0, 2).map((p) => 'p' + p).join('+');
          if (most > ${PRINTED}) {
            const at = (out.past[k] ??= { name: mech.joints[k].kind + ' joint ' + k + ' of ' + who(mech.joints[k].bodyA) + ' and ' + who(mech.joints[k].bodyB), frames: 0, most: 0 });
            at.frames++;
            at.most = Math.max(at.most, most);
          }
          if (most > out.open || most / limit > out.used) {
            const at = most.toExponential(1) + ' LDU at the ' + mech.joints[k].kind + ' joint ' + k + ' of ' + who(mech.joints[k].bodyA) + ' and ' + who(mech.joints[k].bodyB) + ', whose own play is ' + own + ' (of its whole loop ' + play.toFixed(2) + '), ' + (kin.lastTurnPlayed ? 'on play' : 'exact') + ', limit ' + limit + ', ' + out.went.toFixed(0) + ' LDU on';
            if (most > out.open) [out.open, out.openAt] = [most, at];
            if (most / limit > out.used) [out.used, out.usedAt] = [most / limit, at];
          }
        }
        stay.forEach((b, i) => (out.left = Math.max(out.left, most(kin.poses[b], stood[i]))));
        for (const { r, i } of own) { const n = kin.nearestRail(middle(r), i); if (n) out.off = Math.max(out.off, Math.abs(n.offset)); }
        const cut = kin.drag.cut ?? 0;
        if (cut) { out.coarse++; out.cut = Math.max(out.cut, cut); if (out.coarseFrom < 0) out.coarseFrom = out.went; }
        if (out.went >= until || !K.interaction.motorRunning() || now - from > 1500000) return done();
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    });
    out.running = K.interaction.motorRunning();
    out.seconds = (performance.now() - from) / 1000;
    K.interaction.stopMotor();
    out.said = document.getElementById('summary')?.textContent ?? '';
    return out;
  }`);
  return page;
};
type Lap = { went: number; turned: number; frames: number; track: number; open: number; openAt: string; used: number; usedAt: string; past: Record<string, { name: string; frames: number; most: number }>; off: number; left: number; cut: number; coarse: number; coarseFrom: number; longest: number; coupled: boolean; why: string | null; running: boolean; seconds: number; said: string };
const run = (page: Page, o: { part: number; clockwise: boolean; rpm: number; until: number; left: number }) => page.evaluate(`window.kbRun(${JSON.stringify(o)})`) as Promise<Lap>;
const say = (what: string, l: Lap) => {
  seen.push(`${what}: went ${l.went.toFixed(0)} LDU, turned ${l.turned.toFixed(1)} rad in ${l.seconds.toFixed(0)} s, ${(l.frames / l.seconds).toFixed(0)} frames a second, the longest ${l.longest.toFixed(0)} ms, load ${loadavg()[0].toFixed(1)}; the track moved ${l.track.toExponential(1)}, loops open at most ${l.openAt}${l.usedAt && l.usedAt !== l.openAt ? ` (nearest its limit: ${l.usedAt})` : ''}, wheels ${l.off.toFixed(2)} off the rails, the cars left moved ${l.left.toExponential(1)}; coarser cut ${l.cut ? `${l.cut} in ${l.coarse} of ${l.frames} frames, from ${l.coarseFrom.toFixed(0)} LDU on` : 'never'}${l.coupled ? '; coupled' : ''}${!l.running && !l.coupled ? `; the motor stopped: ${l.why ?? l.said}` : ''}`);
  // (Not a fault: said so that an opening the solver's exact motion would not leave stays in sight.)
  for (const p of Object.values(l.past)) seen.push(`  opened past ${PRINTED} LDU: ${p.name}, ${p.most.toExponential(1)} at most, in ${p.frames} of ${l.frames} frames`);
  if (l.track > 1e-6 || l.used > 1 || l.left > 0.1) ok = false;
};
const far = (ldu: number) => (short ? ldu / 10 : ldu);

if (!only || only === '10194') {
  const page = await open('10194-Emerald Night.mpd');
  seen.push(`10194: ${await page.evaluate('window.kinebrick.setup.clickMagnet(33)')}`);
  const away = await run(page, { part: 36, clockwise: false, rpm: 60, until: 640, left: 770 });
  say('10194 away', away);
  const back = await run(page, { part: 36, clockwise: true, rpm: 60, until: 1500, left: 770 });
  say('10194 back', back);
  if (!back.coupled) { ok = false; seen.push('10194: did not couple on the way back'); }
  await page.waitForTimeout(500);
  const lap = await run(page, { part: 36, clockwise: false, rpm: 100, until: far(9507), left: -1 });
  say('10194 lap', lap);
  if (lap.went < far(9507) - 1) ok = false;
  await page.screenshot({ path: 'dist/laps-10194.png' });
  await page.close();
}
if (!only || only === 'test-1') {
  for (const clockwise of [false, true]) for (const rpm of speeds) {
    const page = await open('Test-Switch and crossing.mpd');
    const said = await page.evaluate('window.kinebrick.setup.clickMagnet(69)');
    if (!/^Uncoupled/.test(String(said))) { ok = false; seen.push(`test-1: ${said}`); }
    const lap = await run(page, { part: 74, clockwise, rpm, until: far(8000), left: 170 });
    say(`test-1 ${clockwise ? 'clockwise' : 'the other way'} at ${rpm} rpm`, lap);
    await page.close();
  }
}
await browser.close();
answer(ok, seen, started);
