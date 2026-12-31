// Shifting a gearbox: a driving ring slides along the part it sits on (an axle joiner) and
// clicks into set positions (see "slides" in the connection table). Moving it changes which
// gear it locks to the shaft, so after a shift the mechanism is worked out afresh from where
// everything now is.

import { Matrix4, Quaternion, Vector3 } from 'three';
import { ConnectionTable } from './connections.ts';
import { ModelSlide, PlacedPart } from './ldr.ts';
import { Mechanism } from './mechanism.ts';

export interface Slider {
  part: number; // the part that slides (the driving ring)
  base: number; // the part it slides on (the axle joiner), or -1 for a model's own (see ModelSlide)
  positions: number[]; // where it can click in: distances of its middle from the base's, in LDU
  origin?: Vector3; // a model's own: where its middle was built, and the way it slides
  dir?: Vector3;
  riders?: number[]; // the parts that slide with it (a model's own: its body's, and what turns on it), if not just it
}

// The parts in a model that slide into set positions, and what each sits on; and the shafts
// the model says slide (its SLIDE lines, see modelSettings), each with what turns on it (a gear
// lever) sliding with it.
export function findSliders(parts: PlacedPart[], mech: Mechanism, table: ConnectionTable, slides: ModelSlide[] = []): Slider[] {
  const sliders: Slider[] = [];
  parts.forEach((p, i) => {
    const slide = table.slides?.[p.name];
    if (!slide) return;
    // It sits on whatever it's fitted rigidly over (it's the female side of the fit).
    const fit = mech.connections.find((c) => c.female === i && c.kind === 'rigid');
    if (fit) sliders.push({ part: i, base: fit.male, positions: slide.positions });
  });
  for (const slide of slides) {
    // The part, wherever along its slide it is now.
    const part = parts.findIndex((p) => {
      if (p.name !== slide.part) return false;
      const off = new Vector3().setFromMatrixPosition(p.matrix).sub(slide.at);
      const along = off.dot(slide.dir);
      return off.addScaledVector(slide.dir, -along).length() < 1 && along > Math.min(...slide.positions) - 1 && along < Math.max(...slide.positions) + 1;
    });
    if (part < 0) continue;
    const body = mech.bodyOf[part];
    const riding = mech.joints.flatMap((j) => {
      const other = j.bodyA === body ? j.bodyB : j.bodyB === body ? j.bodyA : -1;
      if (other <= 0 || j.kind !== 'revolute') return [];
      const axis = new Vector3().subVectors(j.to, j.from).normalize();
      return Math.abs(axis.dot(slide.dir)) > 0.99 ? [other] : [];
    });
    const riders = [body, ...riding].flatMap((b) => mech.bodies[b].parts);
    sliders.push({ part, base: -1, positions: slide.positions, origin: slide.at.clone(), dir: slide.dir.clone(), riders });
  }
  return sliders;
}

// The slides a model says it has, given in its file's coordinates, where its parts are read tipped by `asRead` (see readFrom).
export function slidesReadAs(slides: ModelSlide[] | undefined, asRead: Matrix4): ModelSlide[] {
  return (slides ?? []).map((s) => ({ ...s, at: s.at.clone().applyMatrix4(asRead), dir: s.dir.clone().transformDirection(asRead) }));
}

// The direction a slider slides, in model coordinates.
export function slideDirection(parts: PlacedPart[], table: ConnectionTable, slider: Slider): Vector3 {
  if (slider.dir) return slider.dir.clone();
  const dir = table.slides![parts[slider.part].name].dir;
  return new Vector3(...dir).transformDirection(parts[slider.part].matrix);
}

// Where a slider is now: its middle's distance from its base's middle (or where a model's own
// was built), along the slide.
export function sliderPosition(parts: PlacedPart[], table: ConnectionTable, slider: Slider): number {
  const dir = slideDirection(parts, table, slider);
  const at = new Vector3().setFromMatrixPosition(parts[slider.part].matrix);
  const base = slider.origin ?? new Vector3().setFromMatrixPosition(parts[slider.base].matrix);
  return at.sub(base).dot(dir);
}

// The slider's part matrix moved to `position`.
export function sliderMovedTo(parts: PlacedPart[], table: ConnectionTable, slider: Slider, position: number): Matrix4 {
  const dir = slideDirection(parts, table, slider);
  const by = position - sliderPosition(parts, table, slider);
  return new Matrix4().makeTranslation(dir.x * by, dir.y * by, dir.z * by).multiply(parts[slider.part].matrix);
}

// The click-in position at which the slider's part stands nearest part `target` (decision 623): a
// driving ring's place named by the clutch gear it locks, as a booklet's page shows a selector set,
// so that a list says "the ring against that gear" rather than how far it slides.
export function positionToward(parts: PlacedPart[], table: ConnectionTable, slider: Slider, target: number): number {
  const at = new Vector3().setFromMatrixPosition(parts[target].matrix);
  const distance = (position: number) => new Vector3().setFromMatrixPosition(sliderMovedTo(parts, table, slider, position)).distanceTo(at);
  return slider.positions.reduce((best, p) => (distance(p) < distance(best) ? p : best));
}

// The click-in position nearest `position`.
export function nearestPosition(slider: Slider, position: number): number {
  return slider.positions.reduce((best, p) => (Math.abs(p - position) < Math.abs(best - position) ? p : best));
}

// A changeover catch (6641 Technic Changeover Catch): it turns on the pin or axle through its
// hole, and the fork at the end of its arm sits in a driving ring's groove, so turning it slides
// the ring along its shaft (40 LDU a radian: its arm is 40 LDU from where it turns, its fork 60
// LDU from its middle, as in every official model that has one). A lever or knob on its axle,
// or a link pushing it, works it. The ring goes to the click-in position nearest where the fork
// now is.
export interface Catch {
  part: number;
  ring: Slider;
  fork: Vector3; // where the ring's middle was as built, in the catch's own coordinates
  rotary?: boolean; // a rotary catch (35188), whose cam moves the ring along its own axis (see camAt)
}

// How far a changeover catch's fork is from its middle, in LDU: the same for the two parts with the
// role "changeover catch" (data/roles.json), the 6641 and the 51149, which is the 6641's shape
// with an axle hole along its arm (its LDraw file is built from the 6641's own subpart).
export const CATCH_REACH = 60;

// How near a ring's middle a catch's fork must be, along the axle the catch turns on, to stand at that
// ring, in LDU. The rings a catch can be slid between stand 40 apart, so it stands at one at most.
const STANDS_AT = 4;

// A rotary changeover catch (35188 Technic Changeover Rotary Catch): a disc, turning on an axle
// parallel to a driving ring's shaft, the ring's middle 40 LDU across from its own (ROTARY_REACH).
// Its rim reaches into the ring's groove, and the rim is a cam: where it faces the ring, it holds
// the ring that far along the catch's axis. Measured from the LDraw shape (s\35188s01.dat, the
// quarter the part is built of, mirrored in x and in y and z): the middle of the rim's edge, by
// the angle from the catch's x axis, in degrees, against how far along its axis (LDU), in its
// first quarter; from 50 to 90 degrees the rim is a slot from 5 to 15 LDU, holding the ring at
// 10. Over a whole turn (see camAt): the ring is in its middle at 0 and 180 degrees, 10 LDU one
// way from about 50 to 130, and 10 LDU the other way from about 230 to 310. The models agree: of
// the 16 rings round the 10 rotary catches in the sets, 15 stand where this puts them (at 0 and
// 180 degrees in the middle, at 90 degrees 10 LDU along, at -90 degrees 10 LDU back); the 42083's
// p398, at 90 degrees from its catch p410, is drawn in its middle.
const ROTARY_REACH = 40;
const CAM: [number, number][] = [[0, 0], [7.5, 1.4], [12.5, 2.1], [17.5, 2.75], [22.5, 3.35], [27.5, 3.9], [32.5, 4.4], [37.5, 4.8], [50, 10], [90, 10]];

// How far along a rotary catch's axis its cam holds a ring that faces it at `degrees` (see CAM).
export function camAt(degrees: number): number {
  let a = degrees; // brought to above -180 and up to 180
  while (a > 180) a -= 360;
  while (a <= -180) a += 360;
  if (a < 0) return -camAt(-a);
  const t = a > 90 ? 180 - a : a;
  for (let i = 1; i < CAM.length; i++) {
    const [a0, z0] = CAM[i - 1], [a1, z1] = CAM[i];
    if (t <= a1) return z0 + ((z1 - z0) * (t - a0)) / (a1 - a0);
  }
  return CAM[CAM.length - 1][1];
}

// The catches in a model, each with the driving ring its fork sits in. A catch in `known` (the
// catches as found before) keeps the fork found then: the fork is a place on the catch, measured
// once from the ring as the model was built. Measured afresh after a shift, from the ring slid to
// another click-in place while the catch is read at its built angle, it would be off by the shift,
// and the ring would come back only when the lever went that far past its middle (the 42112's
// selector: slid at -11 degrees, back only at +9).
//
// A catch slid across, along the axle it turns on (see slidesAsked), to where it stands at another
// ring takes that one: the 42082's gate knob, whose catch serves the rings of three columns 40 LDU
// apart. Its fork is the same place on it. Where it stands at none, it holds none: the 42042's sticks stand
// midway between two rings as loaded, and slid home they kept the ring they had come from, past Reset too, so that a
// row which sets that ring worked a stick that was not at it. Beside its ring it keeps it, though a fresh look finds
// it no more: a ring the catch has shifted is often no longer found so.
export function findCatches(parts: PlacedPart[], sliders: Slider[], roles: string[], known: Catch[] = []): Catch[] {
  const catches: Catch[] = [];
  parts.forEach((p, i) => {
    if (p.name.replace(/^.* - /, '') === '35188.dat') {
      // A rotary catch: every ring whose middle is ROTARY_REACH across from it, in its own plane
      // (the ring's click places take it up to 10 LDU along its axis). A sequential gearbox's
      // catch holds two or three rings round it, at different angles, and so steps through its
      // gears: the 42114's holds rings at 90, -90 and 180 degrees.
      for (const ring of sliders) {
        const local = new Vector3().setFromMatrixPosition(parts[ring.part].matrix).applyMatrix4(p.matrix.clone().invert());
        if (Math.abs(Math.hypot(local.x, local.y) - ROTARY_REACH) < 1 && Math.abs(local.z) <= 12) catches.push({ part: i, ring, fork: local, rotary: true });
      }
      return;
    }
    if (roles[i] !== 'changeover catch') return;
    const at = new Vector3().setFromMatrixPosition(p.matrix);
    // A catch found before keeps its ring, wherever the ring has slid since: measured afresh, a
    // ring slid half a stud may no longer be CATCH_REACH from the catch to within 1 LDU (the
    // 42054's lever A, its fork drawn 2 LDU off the ring's middle: slid one way the ring stood
    // 61.2 LDU off, the catch was lost, and the ring never came back).
    const kept = known.find((c) => c.part === i && !c.rotary);
    const inReach = (s: Slider) => Math.abs(new Vector3().setFromMatrixPosition(parts[s.part].matrix).distanceTo(at) - CATCH_REACH) < 1;
    const had = kept && sliders.find((s) => s.part === kept.ring.part);
    let ring = had;
    if (kept && ring) {
      // How far a ring stands from the fork along the axle the catch turns on, its own x axis.
      const inverse = p.matrix.clone().invert();
      const across = (s: Slider) => Math.abs(new Vector3().setFromMatrixPosition(parts[s.part].matrix).applyMatrix4(inverse).x - kept.fork.x);
      if (across(ring) >= STANDS_AT) ring = sliders.find((s) => inReach(s) && across(s) < STANDS_AT);
    } else ring = sliders.find(inReach);
    if (!ring) return;
    const fork = kept && had ? kept.fork.clone() : new Vector3().setFromMatrixPosition(parts[ring.part].matrix).applyMatrix4(p.matrix.clone().invert());
    catches.push({ part: i, ring, fork });
  });
  return catches;
}

// Whether any catch now holds its ring at another click-in place than the one it's in, the parts
// placed by `placeOf` (a part as built, moved to where it now is): asked after each step of a
// motor (decision 152 of 2026-11-17), so only the parts catchShifts looks at are placed.
export function catchShiftDue(parts: PlacedPart[], placeOf: (i: number) => Matrix4, table: ConnectionTable, catches: Catch[]): boolean {
  if (!catches.length) return false;
  const now = parts.slice();
  for (const c of catches) for (const i of [c.part, c.ring.part, c.ring.base]) if (i >= 0) now[i] = { ...parts[i], matrix: placeOf(i) };
  return catchShifts(now, table, catches).size > 0;
}

// Where the catches have swung their rings' forks to: for each ring whose fork is now nearer
// another click-in position than the one it's in, that position.
export function catchShifts(parts: PlacedPart[], table: ConnectionTable, catches: Catch[]): Map<number, number> {
  const shifts = new Map<number, number>();
  for (const c of catches) {
    const to = forkPlace(parts, table, c);
    if (to !== nearestPosition(c.ring, sliderPosition(parts, table, c.ring))) shifts.set(c.ring.part, to);
  }
  return shifts;
}

// Whether `position` is the first or the last place the ring `ring` clicks into, and a catch slides it
// there: its lever has done all it does that way. Not a rotary catch's: its cam turns on and round.
export function inLastPlace(catches: Catch[], ring: number, position: number): boolean {
  return catches.some((c) => c.ring.part === ring && !c.rotary && (position === Math.min(...c.ring.positions) || position === Math.max(...c.ring.positions)));
}

// The click-in position a catch's fork now stands nearest.
function forkPlace(parts: PlacedPart[], table: ConnectionTable, c: Catch): number {
  let fork = c.fork.clone().applyMatrix4(parts[c.part].matrix);
  if (c.rotary) {
    // Where the catch now faces the ring's middle, and how far along its axis its cam holds
    // the ring there.
    const local = new Vector3().setFromMatrixPosition(parts[c.ring.part].matrix).applyMatrix4(parts[c.part].matrix.clone().invert());
    fork = new Vector3(local.x, local.y, camAt((Math.atan2(local.y, local.x) * 180) / Math.PI)).applyMatrix4(parts[c.part].matrix);
  }
  const base = c.ring.origin ?? new Vector3().setFromMatrixPosition(parts[c.ring.base].matrix);
  return nearestPosition(c.ring, fork.sub(base).dot(slideDirection(parts, table, c.ring)));
}

// The catches whose fork stands at another click-in position than its ring had in the model as loaded
// (`loaded`): each with its ring, and its fork's place on it.
export function catchesOff(parts: PlacedPart[], loaded: PlacedPart[], table: ConnectionTable, catches: Catch[]): { part: number; ring: number; fork: Vector3 }[] {
  return catches
    .filter((c) => forkPlace(parts, table, c) !== nearestPosition(c.ring, sliderPosition(loaded, table, c.ring)))
    .map((c) => ({ part: c.part, ring: c.ring.part, fork: c.fork }));
}

// A gear lever (role `shift lever`, the 6549 Technic 4 Speed Shift Lever): a stick on a ball,
// standing up through a gate (a plate with a slot), its foot below the ball sitting between
// driving rings. It clicks between the gate's positions: tilted into a slot, its foot swings the
// other way, into the ring on that side, and slides it to its click-in position that way; in
// the middle of the gate, every ring is in its middle (neutral).
export interface Stick {
  part: number; // the lever
  gate: number; // the plate it stands up through
  rings: Slider[]; // the driving rings its foot can reach
}

// The gates: the points of each gate's slot a lever can stand in, in the plate's own
// coordinates, on its top face. The 6543 Technic Plate 4 x 6 with 4 Position Gear Shift Gate:
// the middle (neutral), and the ends of the two slots either side of it (each slot 12 LDU wide,
// from 7.3 to 19 LDU out, and 19 LDU long each way, with round ends: the ends' middles at 13).
const GATES: Record<string, [number, number, number][]> = {
  '6543.dat': [
    [0, 0, 0],
    [-13, 0, -13],
    [-13, 0, 13],
    [13, 0, -13],
    [13, 0, 13],
  ],
};
// Where a 6549 lever's ball is, and its foot, in the lever's own coordinates; its stick runs up
// from the ball along -y, to its end.
const BALL = new Vector3(0, 0, 0);
const FOOT = new Vector3(0, 20, 0);
const STICK_END = new Vector3(0, -79, 0);
// How far a lever's foot may be from a driving ring's middle to move it, in LDU.
const FOOT_REACH = 30;
// How far from its ball a gate may be for a lever to stand up through it, in LDU.
const GATE_REACH = 40;

// The gear levers in a model, each with its gate and the driving rings its foot can reach from
// the middle of the gate (in a slot that swings it away from a ring, it may be out of reach).
export function findSticks(parts: PlacedPart[], roles: Record<string, string>, sliders: Slider[]): Stick[] {
  const sticks: Stick[] = [];
  parts.forEach((p, i) => {
    if (roles[p.name] !== 'shift lever') return;
    const ball = BALL.clone().applyMatrix4(p.matrix);
    const gate = parts.findIndex((g) => GATES[g.name] && new Vector3().setFromMatrixPosition(g.matrix).distanceTo(ball) < GATE_REACH);
    if (gate < 0) return;
    const middle = new Vector3(...GATES[parts[gate].name][0]).applyMatrix4(parts[gate].matrix);
    const foot = FOOT.clone().applyMatrix4(standThrough(p.matrix, middle).multiply(p.matrix));
    const rings = sliders.filter((s) => new Vector3().setFromMatrixPosition(parts[s.part].matrix).distanceTo(foot) < FOOT_REACH);
    if (rings.length > 0) sticks.push({ part: i, gate, rings });
  });
  return sticks;
}

// The turn about its ball that stands a lever, placed by `lever`, up through a point.
function standThrough(lever: Matrix4, point: Vector3): Matrix4 {
  const ball = BALL.clone().applyMatrix4(lever);
  const up = STICK_END.clone().applyMatrix4(lever).sub(ball).normalize();
  const turn = new Quaternion().setFromUnitVectors(up, point.clone().sub(ball).normalize());
  return new Matrix4().makeTranslation(ball.x, ball.y, ball.z).multiply(new Matrix4().makeRotationFromQuaternion(turn)).multiply(new Matrix4().makeTranslation(-ball.x, -ball.y, -ball.z));
}

// Where a lever's stick ends, placed by `lever`.
export function stickEnd(lever: Matrix4): Vector3 {
  return STICK_END.clone().applyMatrix4(lever);
}

// The lever's part matrix moved into a gate position.
export function leverAt(parts: PlacedPart[], stick: Stick, position: StickPosition): Matrix4 {
  return position.turn.clone().multiply(parts[stick.part].matrix);
}

// A lever's place in its gate: how to move the lever, and what's fixed to it, from where it is
// now to there, and where each ring it reaches is then (by its part, at one of its click-in
// positions).
export interface StickPosition {
  turn: Matrix4;
  rings: Map<number, number>;
}

// Each of a lever's gate positions, worked out from where the lever and its rings are now
// (the gate's first position is neutral).
export function stickPositions(parts: PlacedPart[], table: ConnectionTable, stick: Stick): StickPosition[] {
  const lever = parts[stick.part].matrix;
  const gate = parts[stick.gate].matrix;
  const points = GATES[parts[stick.gate].name].map((q) => new Vector3(...q).applyMatrix4(gate));
  const turns = points.map((point) => standThrough(lever, point));
  const footAt = (turn: Matrix4) => FOOT.clone().applyMatrix4(turn.clone().multiply(lever));
  const neutralFoot = footAt(turns[0]);
  return turns.map((turn, k) => {
    const rings = new Map<number, number>();
    for (const s of stick.rings) rings.set(s.part, nearestPosition(s, 0));
    if (k > 0) {
      const moved = footAt(turn).sub(neutralFoot);
      // The ring the foot swings towards, across the way the rings slide, and which way it
      // slides it.
      let best: Slider | null = null;
      let most = 0;
      for (const s of stick.rings) {
        const dir = slideDirection(parts, table, s);
        const across = moved.clone().addScaledVector(dir, -moved.dot(dir));
        const toward = new Vector3().setFromMatrixPosition(parts[s.part].matrix).sub(neutralFoot).dot(across);
        if (toward > most) [best, most] = [s, toward];
      }
      if (best) {
        const way = Math.sign(moved.dot(slideDirection(parts, table, best)));
        const ends = best.positions.filter((x) => Math.sign(x) === way);
        if (ends.length) rings.set(best.part, ends.reduce((a, b) => (Math.abs(b) < Math.abs(a) ? b : a)));
      }
    }
    return { turn, rings };
  });
}

// Which of a lever's gate positions it's in now: the one it stands in (the one it needn't turn
// to get to), or, if it stands in none, the one its rings are in (neutral if none matches). Not
// only by its rings: where a lever reaches one ring, the slots that swing its foot away from it
// leave it in its middle, as neutral does.
export function stickPositionNow(parts: PlacedPart[], table: ConnectionTable, stick: Stick, positions: StickPosition[]): number {
  const turned = positions.map((p) => new Quaternion().setFromRotationMatrix(p.turn).angleTo(new Quaternion()));
  const standing = turned.indexOf(Math.min(...turned));
  if (turned[standing] < 0.01) return standing;
  const k = positions.findIndex((p) => stick.rings.every((s) => Math.abs(sliderPosition(parts, table, s) - p.rings.get(s.part)!) < 1));
  return Math.max(0, k);
}
