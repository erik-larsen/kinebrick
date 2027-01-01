import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { BoxGeometry, BufferGeometry, CylinderGeometry, Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { obstaclesByModel } from '../scripts/obstacles.ts';
import { partShapes } from '../scripts/part-shapes.ts';
import { Collisions, connectedPairs, INSET, nearPairsOf, pairNumber, PartMesh } from '../src/collisions.ts';
import type { ConnectionTable } from '../src/connections.ts';
import { Kinematics } from '../src/kinematics.ts';
import { parseLdr } from '../src/ldr.ts';
import { inferMechanism, type Mechanism, neverStops } from '../src/mechanism.ts';
import { type Obstacle, obstacleParts } from '../src/obstacles.ts';
import { placements } from '../src/placed.ts';
import { holdForPush, pushStep } from '../src/push.ts';

// What stands in the model's way, by its set's list (src/obstacles.ts and Collisions.obstacles).

// A shape as a part has it, `middle` from the part's own place.
function mesh(shape: BufferGeometry, middle = new Vector3()): PartMesh[] {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', shape.getAttribute('position').clone());
  geometry.setIndex(shape.getIndex()!.clone());
  return [{ geometry, matrix: new Matrix4().makeTranslation(middle) }];
}
const cube = () => mesh(new BoxGeometry(20, 20, 20));
const at = (x: number, y = 0) => new Matrix4().makeTranslation(x, y, 0);

describe('an obstacle in the collision test', () => {
  // The model's cube, and a loose one standing 100 LDU off that the mechanism has on the same body.
  const built = [at(0), at(100)];
  const test = (named: number[], bodies = [0, 0], placed = built) => {
    const c = new Collisions(placed.map(cube), bodies, new Set(), placed, false, new Map(named.map((i) => [i, placed[i]])));
    c.ignored = new Set(placed.map((_, i) => i).slice(1));
    return c;
  };

  it('stops the model where it stands, though the mechanism has it ride along', () => {
    const c = test([1]);
    expect(c.check([at(70), at(170)])).toBeNull();
    expect(c.check([at(90), at(190)])).toEqual([0, 1]);
    expect(c.check([at(150), at(250)])).toBeNull(); // past it: it stayed at 100
  });

  it('is passed through where no list names it, on a body of its own too', () => {
    expect(test([]).check([at(90), at(190)])).toBeNull();
    expect(test([], [0, 1]).check([at(90), at(100)])).toBeNull();
  });

  it('is moved as far as the solver has the model moved while it asks', () => {
    const c = test([1]);
    expect(c.check([at(0), at(100)], new Vector3(-90, 0, 0))).toEqual([0, 1]);
    expect(c.check([at(90), at(190)], new Vector3(90, 0, 0))).toBeNull();
  });

  it('stops nothing but the model: no other loose part, no other obstacle, no ground', () => {
    const placed = [at(0), at(100), at(200), at(300)];
    const c = test([1, 2], [0, 1, 2, 3], placed);
    expect(c.check([at(0), at(100), at(100), at(100)])).toBeNull();
    expect(c.belowGround([at(0), at(100, 50), at(200), at(300)], () => 20, placed)).toBeNull();
  });

  it('still stops a model that stands at it where the mechanism is read afresh', () => {
    const c = test([1]);
    const beside = [at(79.7), at(179.7)];
    expect(c.check(beside)).toBeNull();
    c.watch([0, 0], new Set(), beside);
    c.passWhereItOverlaps(beside);
    expect(c.check([at(85), at(185)])).toEqual([0, 1]);
    expect(c.check([at(40), at(140)])).toBeNull();
  });

  it('still stops a model that stands flush at it there, but not one that stands in it', () => {
    // 0.0005 LDU into it: clear to the check, which goes by 0.001.
    for (const [x, stopped] of [[80.5005, true], [80.502, false]] as const) {
      const c = test([1]);
      const there = [at(x), at(x + 100)];
      expect(c.check(there)).toEqual(stopped ? null : [0, 1]);
      c.watch([0, 0], new Set(), there);
      c.passWhereItOverlaps(there);
      expect(c.check([at(85), at(185)])).toEqual(stopped ? [0, 1] : null);
    }
  });

  it('never traps a model that stands in it, but only by where the model is posed, not by where it is read', () => {
    const c = test([1]);
    // The page reads the mechanism with the model elsewhere (here in the obstacle), then poses it.
    c.watch([0, 0], new Set(), [at(90), at(190)]);
    c.passWhereItOverlaps([at(0), at(100)]);
    expect(c.check([at(92), at(192)])).toEqual([0, 1]);
    // Posed in it, it may leave; read again, it is stopped as before.
    c.passWhereItOverlaps([at(90), at(190)]);
    expect(c.check([at(92), at(192)])).toBeNull();
    c.watch([0, 0], new Set(), [at(0), at(100)]);
    expect(c.check([at(92), at(192)])).toEqual([0, 1]);
  });

  it('is connected to nothing of the model, whatever the caller lists by the bodies it has', () => {
    const c = test([1]);
    c.watch([0, 1], new Set(['0,1']), built);
    expect(c.check([at(90), at(100)])).toEqual([0, 1]);
    expect(c.candidates([0, 1], new Set(['0,1']), [at(0), at(20)])).toEqual([]); // where it stands, not where it is said to be
  });

  it('leaves the test as it was where none is named', () => {
    const placed = [at(0), at(50), at(100)];
    const [c, before] = [new Collisions(placed.map(cube), [0, 1, 2], new Set(), placed, false, new Map()), new Collisions(placed.map(cube), [0, 1, 2], new Set(), placed)];
    expect(c.watchedPairs).toBe(before.watchedPairs);
    for (const x of [0, 25, 40, 60, 90]) expect(c.check([at(x), at(50), at(100)])).toEqual(before.check([at(x), at(50), at(100)]));
  });

  it('leaves the kept pairs as they are: they hold every two parts that touch, whatever body they are on', () => {
    expect(nearPairsOf([cube(), cube()], [at(0), at(20)]).near).toEqual([[0, 1]]);
  });
});

describe('the lists that name obstacles', () => {
  it("are the viewer's data/obstacles.json", () => {
    expect(JSON.parse(readFileSync('data/obstacles.json', 'utf-8'))).toEqual(obstaclesByModel());
  });

  it('name one so far: the wall frames of the 42082', () => {
    expect(Object.keys(obstaclesByModel())).toEqual(['42082-1 Rough Terrain Crane']);
  });

  it('are not used on a model that has other parts', () => {
    const wall: Obstacle[] = [{ parts: ['p0 3001', 'p1 3002'], note: '' }];
    const parts = [{ name: '3001.dat', matrix: at(0) }, { name: '3002.dat', matrix: at(5) }];
    expect([...obstacleParts(wall, parts)!.keys()]).toEqual([0, 1]);
    expect(obstacleParts(wall, [parts[1], parts[0]])).toBeNull();
    expect(obstacleParts(wall, [parts[0]])).toBeNull();
  });
});

// A model with the page's own stop test, for rolling and pushing it: `shapes` a part, `near` the pairs that touch
// as built (the kept collision file), `obstacles` what its list names.
function onThePage(mech: Mechanism, parts: { name: string; matrix: Matrix4 }[], shapes: PartMesh[][], near: [number, number][], obstacles: Map<number, Matrix4>) {
  const built = parts.map((p) => p.matrix);
  const connected = connectedPairs(mech);
  const collisions = new Collisions(shapes, mech.bodyOf, connected, built, true, obstacles);
  for (const key of collisions.faceToFace(mech, built).keys()) connected.add(key);
  collisions.ignored = neverStops(mech);
  collisions.setNear(collisions.candidates(mech.bodyOf, connected, built), new Set(near.map(([a, b]) => pairNumber(a, b, parts.length))), built, built);
  // `off`: carried so far from where it was built, before anything moves.
  const go = (off = new Vector3()) => {
    const kin = new Kinematics(mech);
    kin.carry(new Matrix4().makeTranslation(off));
    const place = placements();
    // What last stopped it: a turn is cut short until nothing does, so its last question says nothing.
    const met: { pair: [number, number] | null } = { pair: null };
    const allowed = () => {
      const pair = collisions.check(place(kin.poses, mech.bodyOf, built), kin.movedBy) ?? kin.atLimit();
      if (pair) met.pair = pair;
      return !pair;
    };
    const at = () => new Vector3().setFromMatrixPosition(kin.poses[0]);
    // Rolls it by the joint that turns `wheel`, as Play's engine row does, `step` radians a call, until it stops or is `far` off.
    const roll = (wheel: number, step: number, far: number) => {
      met.pair = null;
      const { joint } = kin.parentLink(wheel)!;
      kin.holdWhatTheDragDoesntNeed(wheel, () => kin.jointMotion(joint) !== null, joint);
      while (at().length() < far) if (Math.abs(kin.turnJoint(joint, step, allowed) - step) > 1e-9) break;
      return at();
    };
    // Pushes it by its part `part` along `dir`, 4 LDU a step.
    const push = (part: number, dir: Vector3, far: number) => {
      met.pair = null;
      const body = mech.bodyOf[part];
      const grab = new Vector3().setFromMatrixPosition(built[part]).applyMatrix4(kin.poses[body]);
      holdForPush(kin, body, grab);
      while (at().length() < far) if (pushStep(kin, body, grab.clone(), dir, 4, allowed) !== 'moved') break;
      return at();
    };
    // As the page does where the mechanism is read again: the test knows the parts by where they stand now.
    const readAfresh = () => {
      const now = built.map((m, i) => kin.poses[mech.bodyOf[i]].clone().multiply(m));
      collisions.watch(mech.bodyOf, connected, now);
      collisions.passWhereItOverlaps(now);
    };
    return { kin, met, allowed, at, roll, push, readAfresh };
  };
  return { near, collisions, go };
}

// A small car, 160 LDU long about x = 0, and two bricks standing on the ground before it, their near side at x = 400.
describe('a small car and a wall before it', () => {
  const FREE = 320;
  const text = `${readFileSync('models/simple-car.ldr', 'utf-8')}
1 7 420 -7 0 0 0 1 0 1 0 -1 0 0 3001.dat
1 7 420 -31 0 0 0 1 0 1 0 -1 0 0 3001.dat
`;
  const parts = parseLdr(text);
  const table: ConnectionTable = JSON.parse(readFileSync('data/connections.json', 'utf-8'));
  const mech = inferMechanism(parts, table, JSON.parse(readFileSync('data/roles.json', 'utf-8')));
  // The plate, the tyres and the bricks have shapes, by their measures; the rest is inside of them.
  const shapes = parts.map(({ name }) => {
    if (name === '3035.dat') return mesh(new BoxGeometry(160, 8, 80), new Vector3(0, 4, 0));
    if (name === '3483.dat') return mesh(new CylinderGeometry(31, 31, 20, 32).rotateX(Math.PI / 2));
    if (name === '3001.dat') return mesh(new BoxGeometry(80, 24, 40), new Vector3(0, 12, 0));
    return [];
  });
  const { near } = nearPairsOf(shapes, parts.map((p) => p.matrix));
  const bricks = parts.flatMap((p, i) => (p.name === '3001.dat' ? [i] : []));
  const car = (named: boolean) => onThePage(mech, parts, shapes, near, new Map(named ? bricks.map((i) => [i, parts[i].matrix]) : []));
  const wheel = mech.bodyOf[parts.findIndex((p) => p.name === '3483.dat')];
  const plate = parts.findIndex((p) => p.name === '3035.dat');
  const ahead = new Vector3(1, 0, 0);
  const atWall = (pair: [number, number] | null) => !!pair && pair.some((p) => bricks.includes(p)) && pair.some((p) => !bricks.includes(p));
  // Which way its wheel turns to roll it on.
  const on = Math.sign(car(true).go().roll(wheel, 0.1, 2).x) * 0.1;

  it('stops it at the same place, in many short turns and in one long one, from near and from far off', () => {
    for (const off of [0, -200, -2000]) for (const step of [on, 100 * on, 1000 * on]) {
      const run = car(true).go(new Vector3(off, 0, 0));
      const { x } = run.roll(wheel, step, 5000);
      expect(atWall(run.met.pair), `from ${off}, ${step} radians a turn`).toBe(true);
      expect(x).toBeLessThan(FREE + 2 * INSET);
      expect(x).toBeGreaterThan(FREE - 1);
    }
  });

  it('stops it at the same place pushed by hand, within a step', () => {
    for (const off of [0, -2000]) {
      const run = car(true).go(new Vector3(off, 0, 0));
      const { x } = run.push(plate, ahead, 5000);
      expect(atWall(run.met.pair)).toBe(true);
      expect(x).toBeLessThan(FREE + 2 * INSET);
      expect(x).toBeGreaterThan(FREE - 5);
    }
  });

  it('stops it again where it is read afresh there, and lets it drive away', () => {
    const run = car(true).go();
    const { x } = run.roll(wheel, on, 5000);
    run.readAfresh();
    expect(run.roll(wheel, on, 5000).x).toBeCloseTo(x, 0);
    expect(atWall(run.met.pair)).toBe(true);
    expect(run.roll(wheel, -100 * on, 1000).x).toBeLessThan(-900);
    expect(run.met.pair).toBeNull();
    run.readAfresh();
    expect(run.roll(wheel, on, 5000).x).toBeCloseTo(x, 0);
  });

  it('leaves the solver no place it moved the model to, after a turn, a push or a step refused', () => {
    const run = car(true).go();
    const { joint } = run.kin.parentLink(wheel)!;
    expect(run.kin.turnJoint(joint, on, run.allowed)).toBeCloseTo(on, 9);
    expect(run.kin.movedBy).toBeNull();
    run.roll(wheel, on, 5000);
    expect(Math.abs(run.kin.turnJoint(joint, on, run.allowed))).toBeLessThan(0.05);
    expect(run.kin.movedBy).toBeNull();
    const pushed = car(true).go();
    pushed.push(plate, ahead, 10);
    expect(pushed.kin.movedBy).toBeNull();
    const at = pushed.push(plate, ahead, 5000);
    expect(pushStep(pushed.kin, 0, at.clone(), ahead, 4, pushed.allowed)).not.toBe('moved');
    expect(pushed.kin.movedBy).toBeNull();
  });

  it('is driven and pushed through where no list names it', () => {
    for (const move of ['roll', 'push'] as const) {
      const run = car(false).go();
      const { x } = move === 'roll' ? run.roll(wheel, on, 1000) : run.push(plate, ahead, 1000);
      expect(x).toBeGreaterThan(999);
      expect(run.met.pair).toBeNull();
    }
  });
});

// The set whose list names one. One roll only: a step of this model takes long.
const file = existsSync('omr') && existsSync('ldraw/parts') ? readdirSync('omr').find((f) => f.startsWith('42082-1 ')) : undefined;
describe('the 42082 Rough Terrain Crane and the wall frames before it', () => {
  it.skipIf(!file)('stops at them, rolled by a front wheel', async () => {
    const { mech, parts } = await loadModel(`omr/${file}`, true);
    const obstacles = obstacleParts(JSON.parse(readFileSync('data/sets/42082-1.json', 'utf-8')).curated.obstacles, parts)!;
    expect(obstacles.size).toBe(120);
    const drawn = await partShapes(`omr/${file}`);
    const shapes = parts.map((p, i) => (p.path || p.flexible || mech.roles[i] === 'air hose' ? [] : drawn[i].shape));
    const { near } = JSON.parse(readFileSync(`data/collisions/${file!.replace(/\.mpd$/, '')}.json`, 'utf-8')) as { near: [number, number][] };
    // The kept pairs join none of them to the crane, so none is left out from the start.
    expect(near.filter(([a, b]) => obstacles.has(a) !== obstacles.has(b))).toEqual([]);
    // By the parts' boxes the frames begin 295 LDU off; the first two parts meet some way on, as the frames stand askew.
    // It starts 200 LDU nearer to them than it was built.
    const run = onThePage(mech, parts, shapes, near, obstacles).go(new Vector3(0, 0, -200));
    const { z } = run.roll(mech.bodyOf[2284], 0.1, 500);
    expect(run.met.pair!.filter((p) => obstacles.has(p))).toHaveLength(1);
    expect(z).toBeLessThan(-295);
    expect(z).toBeGreaterThan(-395);
  }, 300_000);
});
