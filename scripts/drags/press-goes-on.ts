// Decision 655: a press that must free friction pins goes on in the same press. For the 42110's
// front door (p1816, function 10, against the frame) and the 42054's crane leg (p1776, function
// 10, against the crane's base p1532, which it hinges on): one press on the part, held while the
// viewer frees the pins that hold it; then, the button still down, one stroke of STROKE pixels
// along the way the grabbed point travels on the screen as the part's own joint turns (as the
// sweep's "along" strokes go, decision 509), and the button let go. Yes if, for each, the pins
// were freed during the press, the part turned at least MOVED degrees, and the camera stands where it
// stood before the press (position and target, to 1e-6 LDU). Before decision 655 the same press
// said "drag it again" and the stroke turned the camera: 411 LDU on the 42110, 741 on the 42054.
// The 42054's leg stops at about 6 degrees on the crane's p1733 (and the other way on the ground),
// as it did with a second press before: so the part must move (at least MOVED degrees), not open.
// Run with the viewer's address (in the background, without a time limit):
//   npx tsx scripts/drags/press-goes-on.ts http://localhost:5174
import { answer, open, type Viewer } from './drag.ts';

const STROKE = 300;
const MOVED = 1; // degrees, as the check counts a part moved (MOVED in check-functions.ts)
const started = Date.now();
const seen: string[] = [];
let ok = true;

// The way the grabbed point goes on the screen as its body's own joint turns, a unit vector in
// pixels (as wayAtGrab in sweep.ts), or null.
const wayAtGrab = (v: Viewer, part: number) => {
  const [x, y] = v.pointer();
  return v.page.evaluate(({ part, x, y }) => {
    const k = (window as any).kinebrick;
    const kin = k.kin;
    const body = k.mech.bodyOf[part];
    const hit = k.interaction.hitAt(x, y);
    if (!hit || k.mech.bodyOf[hit.part] !== body) return null;
    const link = kin.parentLink(body);
    const motion = link ? kin.jointMotion(link.joint, false) : null;
    if (!motion) return null;
    const vel = kin.pointVelocity(motion, body, hit.point).sub(kin.pointVelocity(motion, 0, hit.point));
    if (vel.length() < 1e-6) return null;
    const r = k.setup.renderer.domElement.getBoundingClientRect();
    const [a, b] = [hit.point.clone(), hit.point.clone().addScaledVector(vel.normalize(), 30)].map((p: any) => {
      const q = p.applyMatrix4(k.setup.ldrawSpace.matrixWorld).project(k.setup.camera);
      return [r.left + ((q.x + 1) / 2) * r.width, r.top + ((1 - q.y) / 2) * r.height];
    });
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return len > 1 ? ([(b[0] - a[0]) / len, (b[1] - a[1]) / len] as [number, number]) : null;
  }, { part, x, y });
};

for (const [file, part, against] of [['omr/42110-1 Land Rover Defender.mpd', 1816, -1], ['omr/42054-1 CLAAS XERION 5000 TRAC VC.mpd', 1776, 1532]] as [string, number, number][]) {
  const v = await open(file);
  const name = file.replace(/^omr\//, '').replace(/\.mpd$/, '');
  if ((await v.reach(part)) < 0) {
    seen.push(`${name}: p${part} can't be seen`);
    ok = false;
    await v.close();
    continue;
  }
  const camera = () => v.page.evaluate(() => {
    const s = (window as any).kinebrick.setup;
    return [...s.camera.position.toArray(), ...s.controls.target.toArray()] as number[];
  });
  const base: number = against >= 0 ? against : await v.page.evaluate(() => (window as any).kinebrick.mech.bodyOf.indexOf(0));
  const before = await v.where([part, base]);
  const cameraBefore = await camera();
  const pressed = await v.press();
  const dragging: boolean = await v.page.evaluate(() => (window as any).kinebrick.interaction.dragBusy !== undefined && (window as any).kinebrick.setup.controls.enabled === false);
  const way = (await wayAtGrab(v, part)) ?? [1, 0];
  await v.push(way[0] * STROKE, way[1] * STROKE);
  const [moved] = await v.moved([part, base], before, base);
  const cameraAfter = await camera();
  const shift = Math.max(...cameraBefore.map((x, i) => Math.abs(x - cameraAfter[i])));
  const said = pressed.said.join(' / ') || 'nothing';
  seen.push(`${name}: one press on p${part} said "${said}", freed ${pressed.freed.length} pin(s), the camera off while it was down: ${dragging}; one stroke of ${STROKE} px along (${way.map((x) => x.toFixed(2)).join(', ')}) turned it ${moved.degrees} degrees, ${moved.ldu} LDU against p${base}; stops: ${(await v.stops()).join(', ') || 'none'}; the camera moved ${shift.toExponential(2)} LDU`);
  if (!pressed.freed.length || moved.degrees < MOVED || shift > 1e-6) ok = false;
  await v.close();
}
answer(ok, seen, started);
