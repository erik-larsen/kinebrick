import { existsSync, readFileSync } from 'node:fs';
import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { backwards, type PlacedPath } from '../src/ldr.ts';
import { guidesOf, hangsFrom, leavesDrum, ropesOf } from '../src/inference/ropes.ts';
import { loadModel } from '../scripts/load-model.ts';

const roles: Record<string, string> = JSON.parse(readFileSync('data/roles.json', 'utf-8'));

// A rope drawn as LDCad draws one: an open path of points with no circle, its radius from its
// segments (see pathOf in ldr.ts).
const rope = (...points: [number, number, number][]): PlacedPath => ({
  looped: false,
  skin: 'ldclqropeseg.dat',
  radius: 1.5,
  points: points.map((p) => ({ circle: false, center: new Vector3(...p), axis: new Vector3(0, 0, 1), radius: 0, turn: 1 })),
});

// Ropes drawn with no wind round a drum (decision 466, R1): joined, and read from their ends.
describe('ropes drawn with no wind round a drum', () => {
  it('joins two pieces whose ends meet, the far end of one to the near end of the other', () => {
    const [joined] = ropesOf([rope([0, 0, 0], [100, 0, 0]), rope([200, 50, 0], [101, 1, 0])], roles);
    expect(joined.pieces.length).toBe(2);
    expect(joined.path.points.map((p) => p.center.toArray())).toEqual([
      [0, 0, 0],
      [100, 0, 0],
      [200, 50, 0],
    ]);
  });

  it('leaves a rope out where its pieces meet at nothing: no guide there', () => {
    const [joined] = ropesOf([rope([0, 0, 0], [100, 0, 0]), rope([100, 0, 0], [200, 0, 0])], roles);
    expect(guidesOf(joined, [])).toBeNull();
  });

  it('leaves three ends meeting at one point unjoined: a knot, where each rope ends', () => {
    const ropes = ropesOf([rope([0, 0, 0], [50, 0, 0]), rope([50, 0, 0], [50, 50, 0]), rope([50, 0, 0], [100, 0, 0])], roles);
    expect(ropes.map((r) => r.pieces.length)).toEqual([1, 1, 1]);
  });

  it('takes only ropes: a hose or a cable, or a rope with a circle point, is read as before', () => {
    const withCircle = rope([0, 0, 0], [100, 0, 0]);
    withCircle.points[0].circle = true;
    expect(ropesOf([{ ...rope([0, 0, 0], [100, 0, 0]), skin: '166.dat' }, withCircle], roles)).toEqual([]);
  });

  it('leaves its drum from the last turn, on the side that turn lies, not from the knot', () => {
    // A knot on the axle, turns to and fro 15 LDU out, the last at the drum's right, then up.
    const { points } = rope([0, 0, 0], [-15, 0, 0], [15, 0, 0], [-15, 0, 0], [15, 0, 0], [15, -40, 0], [15, -300, 0]);
    const drum = { body: 1, joint: 0, mount: 0, rim: 10, circle: { circle: true, center: new Vector3(0, 0, 0), axis: new Vector3(0, 0, 1), radius: 0, turn: 1 } };
    const { turns, circle } = leavesDrum(points, drum);
    expect(turns).toBe(5);
    expect(circle.radius).toBeCloseTo(15);
    // Up at the right side: the other way than from the left side.
    const left = leavesDrum([...points.slice(0, 4), { ...points[5], center: new Vector3(-15, -40, 0) }, { ...points[6], center: new Vector3(-15, -300, 0) }], drum);
    expect(left.turns).toBe(4);
    expect(left.circle.turn).toBe(-circle.turn);
  });

  it("leaves its drum the way the file's own curve runs at the last turn, where the file gives one", () => {
    // Turns to and fro, the last at the drum's right; the next point lies straight up from there, but the
    // curve goes down first, round under the drum: as the 8285's does.
    const { points } = rope([0, 0, 0], [-15, 0, 0], [15, 0, 0], [15, -40, 0], [15, -300, 0]);
    const drum = { body: 1, joint: 0, mount: 0, rim: 10, circle: { circle: true, center: new Vector3(0, 0, 0), axis: new Vector3(0, 0, 1), radius: 0, turn: 1 } };
    const straight = leavesDrum(points, drum).circle.turn;
    const said = (y: number) => leavesDrum(points.map((q, i) => (i === 2 ? { ...q, along: new Vector3(0, y, 0) } : q)), drum).circle.turn;
    expect(said(-1)).toBe(straight);
    expect(said(1)).toBe(-straight);
  });

  it('runs the other way through every point, taken from its other end', () => {
    const { points } = rope([0, 0, 0], [10, 0, 0]);
    const turned = backwards([{ ...points[0], along: new Vector3(1, 0, 0) }, { ...points[1], circle: true }]);
    expect(turned.map((q) => q.center.x)).toEqual([10, 0]);
    expect(turned[0].turn).toBe(-1);
    expect(turned[1].along!.x).toBe(-1);
  });

  it('hangs a hook only within 30 degrees of plumb below its last fixed point (decision 471)', () => {
    // LDraw's y points down.
    expect(hangsFrom(new Vector3(0, 0, 0), new Vector3(10, 100, 0))).toBe(true);
    expect(hangsFrom(new Vector3(0, 0, 0), new Vector3(100, 60, 0))).toBe(false);
    expect(hangsFrom(new Vector3(0, 100, 0), new Vector3(0, 0, 0))).toBe(false);
  });
});

describe('the ropes of the sets, read from their ends', () => {
  // Book 2, page 54: the string goes straight up the drum's front, so the knob p1716, turned
  // anticlockwise as seen from its own side (+x), lets the hook down.
  const tow = 'omr/8285-1 Tow Truck.mpd';
  it.skipIf(!existsSync(tow))("8285: the hook goes down as its knob is turned anticlockwise", async () => {
    const { parts, mech, kin } = await loadModel(tow, true);
    const place = (p: number) => new Vector3().setFromMatrixPosition(parts[p].matrix).applyMatrix4(kin.poses[mech.bodyOf[p]]);
    const joint = kin.parentLink(mech.bodyOf[1716])!.joint;
    const before = place(1876).y;
    const { from, to } = mech.joints[joint];
    const about = Math.sign(to.x - from.x); // the joint's own way against +x
    kin.turnJoint(joint, 0.05 * about);
    const e = kin.poses[mech.bodyOf[1716]].elements;
    const turned = Math.atan2(e[6] - e[9], e[5] + e[10]); // about +x: seen from +x, anticlockwise
    expect(Math.abs(turned)).toBeGreaterThan(0.04);
    expect(Math.sign(place(1876).y - before)).toBe(Math.sign(turned));
  }, 120_000);

  // A shift reads the model again from where its parts then are (see movePaths): the curve's way goes with them.
  it.skipIf(!existsSync(tow))('8285: its string leaves its drum the same way read again with the crane half round, or its drum half a turn on', async () => {
    const { parts, mech, kin, read } = await loadModel(tow, true);
    const drumOf = (m: typeof mech) => m.strings[0].path.points[m.strings[0].drum!.point];
    const wayOf = (m: typeof mech) => drumOf(m).axis.clone().multiplyScalar(drumOf(m).turn);
    const half = new Matrix4().makeRotationY(Math.PI);
    const round = read(parts.map((p) => ({ ...p, matrix: half.clone().multiply(p.matrix) }))).mech;
    const { center, axis } = drumOf(mech);
    const on = new Matrix4().makeRotationAxis(axis, Math.PI);
    on.setPosition(center.clone().sub(center.clone().applyMatrix4(on)));
    const wound = read(parts.map((p, i) => (mech.bodyOf[i] === mech.strings[0].drum!.body ? { ...p, matrix: on.clone().multiply(p.matrix) } : p))).mech;
    const same = [wayOf(round).dot(wayOf(mech).transformDirection(half)), wayOf(wound).dot(wayOf(mech))];
    expect(same.map(Math.round)).toEqual([1, 1]);
  }, 240_000);

  const crane = 'omr/8270-1 Rough Terrain Crane.mpd';
  const rescue = 'omr/8856-1 Whirlwind Rescue.mpd';

  it.skipIf(!existsSync(crane))("8270: the rope in two pieces through the boom tip, wound on the drum's 2585, its hook p57 hanging", async () => {
    const { mech } = await loadModel(crane, true);
    const read = mech.strings.filter((s) => s.pieces);
    expect(read.length).toBe(1);
    expect(read[0].pieces!.length).toBe(2);
    expect(read[0].drum!.body).toBe(mech.bodyOf[34]);
    // R1b: through the hole of the boom tip's cross block p54, a guide on the boom.
    expect(read[0].pulleys.map((w) => [w.body, w.joint])).toEqual([[mech.bodyOf[54], -1]]);
    expect(read[0].hook!.body).toBe(mech.bodyOf[57]);
    expect(mech.loose).not.toContain(57);
  });

  it.skipIf(!existsSync(rescue))('8856: the winch rope wound on the bush 4265a, the hook 70278 p468 hanging', async () => {
    const { mech } = await loadModel(rescue, true);
    const read = mech.strings.filter((s) => s.pieces);
    expect(read.length).toBe(1);
    expect(read[0].drum!.body).toBe(mech.bodyOf[195]);
    expect(read[0].hook!.body).toBe(mech.bodyOf[468]);
  });
});
