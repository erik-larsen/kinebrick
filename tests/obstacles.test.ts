import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { BoxGeometry, BufferGeometry, Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { obstaclesByModel } from '../scripts/obstacles.ts';
import { partShapes } from '../scripts/part-shapes.ts';
import { Collisions, connectedPairs, nearPairsOf, pairNumber, PartMesh } from '../src/collisions.ts';
import { Kinematics } from '../src/kinematics.ts';
import { neverStops } from '../src/mechanism.ts';
import { type Obstacle, obstacleParts } from '../src/obstacles.ts';
import { placements } from '../src/placed.ts';
import { holdForPush, pushStep } from '../src/push.ts';

// What stands in the model's way, by its set's list (src/obstacles.ts and Collisions.obstacles).

// A 20 LDU cube, as a part with one mesh.
function cube(): PartMesh[] {
  const box = new BoxGeometry(20, 20, 20);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', box.getAttribute('position').clone());
  geometry.setIndex(box.getIndex()!.clone());
  return [{ geometry, matrix: new Matrix4() }];
}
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

// A model with the page's own stop test, for rolling and pushing it. Built once for a model.
async function onThePage(file: string) {
  const { mech, parts } = await loadModel(file, true);
  const shapes = await partShapes(file);
  const built = parts.map((p) => p.matrix);
  const connected = connectedPairs(mech);
  const curated = JSON.parse(readFileSync(`data/sets/${/\/(\d+-\d+) /.exec(file)![1]}.json`, 'utf-8')).curated;
  const obstacles = obstacleParts(curated.obstacles ?? [], parts)!;
  const collisions = new Collisions(parts.map((p, i) => (p.path || p.flexible || mech.roles[i] === 'air hose' ? [] : shapes[i].shape)), mech.bodyOf, connected, built, true, obstacles);
  for (const key of collisions.faceToFace(mech, built).keys()) connected.add(key);
  collisions.ignored = neverStops(mech);
  const near: [number, number][] = JSON.parse(readFileSync(`data/collisions/${file.replace(/^.*\//, '').replace(/\.mpd$/, '')}.json`, 'utf-8')).near;
  collisions.setNear(collisions.candidates(mech.bodyOf, connected, built), new Set(near.map(([a, b]) => pairNumber(a, b, parts.length))), built, built);
  // `off`: carried so far from where it was built, before anything moves.
  const go = (off = new Vector3()) => {
    const kin = new Kinematics(mech);
    kin.carry(new Matrix4().makeTranslation(off));
    const place = placements();
    const met: { pair: [number, number] | null } = { pair: null };
    const allowed = () => (met.pair = collisions.check(place(kin.poses, mech.bodyOf, built), kin.movedBy) ?? kin.atLimit()) === null;
    const from = new Vector3().setFromMatrixPosition(kin.poses[0]);
    const gone = () => new Vector3().setFromMatrixPosition(kin.poses[0]).sub(from);
    return { kin, met, allowed, gone };
  };
  return { mech, parts, obstacles, near, collisions, connected, built, go };
}

// Pushes body 0 by its part `part` along `dir`, 4 LDU a step, until it stops or has gone `far`.
function push(k: Awaited<ReturnType<typeof onThePage>>, part: number, dir: Vector3, far: number) {
  const { kin, met, allowed, gone } = k.go();
  const grab = new Vector3().setFromMatrixPosition(k.parts[part].matrix);
  const body = k.mech.bodyOf[part];
  holdForPush(kin, body, grab);
  while (gone().length() < far) if (pushStep(kin, body, grab.clone(), dir, 4, allowed) !== 'moved') break;
  expect(kin.movedBy).toBeNull();
  return { gone: gone(), met: met.pair };
}

const omr = (set: string) => (existsSync('omr') ? readdirSync('omr').filter((f) => f.startsWith(`${set} `)).map((f) => `omr/${f}`)[0] : undefined);
const crane = omr('42082-1');
// From the crane's foremost part low enough to meet them, the frames begin 269 LDU off by the parts'
// boxes; the first two parts meet some way on, as the frames stand askew.
const FREE = 269;

describe('the 42082 Rough Terrain Crane and the wall frames before it', () => {
  it.skipIf(!crane)('stops at them rolled by a wheel and pushed by hand, and goes free the other way', async () => {
    const k = await onThePage(crane!);
    expect(k.obstacles.size).toBe(120);
    const atFrames = (pair: [number, number] | null) => !!pair && pair.some((p) => k.obstacles.has(p)) && !pair.every((p) => k.obstacles.has(p));

    // The kept pairs join none of them to the crane, so none is left out from the start.
    expect(k.near.filter(([a, b]) => k.obstacles.has(a) !== k.obstacles.has(b))).toEqual([]);

    // Rolled by a front wheel's axle, as Play's engine row does, `step` radians a call.
    const wheel = k.mech.bodyOf[2284];
    const roller = (off?: Vector3) => {
      const run = k.go(off);
      const { joint } = run.kin.parentLink(wheel)!;
      run.kin.holdWhatTheDragDoesntNeed(wheel, () => run.kin.jointMotion(joint) !== null, joint);
      const roll = (step: number, far: number) => {
        while (Math.abs(run.gone().z) < far) if (Math.abs(run.kin.turnJoint(joint, step, run.allowed) - step) > 1e-9) break;
        expect(run.kin.movedBy).toBeNull();
        return run.gone().z;
      };
      return { ...run, joint, roll };
    };
    const there = roller();
    const stop = there.roll(0.1, FREE + 200);
    expect(atFrames(there.met.pair)).toBe(true);
    expect(stop).toBeLessThan(-FREE);
    expect(stop).toBeGreaterThan(-FREE - 100);

    // Read afresh as it stands there, it is still stopped, and may drive away.
    const readAfresh = (run: typeof there) => {
      const now = k.parts.map((p, i) => run.kin.poses[k.mech.bodyOf[i]].clone().multiply(p.matrix));
      k.collisions.watch(k.mech.bodyOf, k.connected, now);
      k.collisions.passWhereItOverlaps(now);
    };
    readAfresh(there);
    expect(there.roll(0.1, FREE + 200)).toBeCloseTo(stop, 0);
    expect(atFrames(there.met.pair)).toBe(true);
    for (let i = 0; i < 5; i++) there.kin.turnJoint(there.joint, -0.1, there.allowed);
    expect(there.gone().z - stop).toBeGreaterThan(50);

    // From further off, read afresh there: in one call of many steps, and in many small ones. The solver works
    // each with the model moved back to the origin (Kinematics.movedBy).
    for (const [step, off] of [[10, 300], [0.05, -200]]) {
      const far = roller(new Vector3(0, 0, off));
      readAfresh(far);
      const z = far.roll(step, FREE + 500);
      expect(atFrames(far.met.pair)).toBe(true);
      expect(Math.abs(z + off - stop)).toBeLessThan(4);
    }

    // The other way nothing is before it.
    const away = roller();
    expect(away.roll(-0.2, FREE + 100)).toBeGreaterThan(FREE + 100);
    expect(away.met.pair).toBeNull();

    const pushed = push(k, 2007, new Vector3(0, 0, -1), FREE + 200);
    expect(atFrames(pushed.met)).toBe(true);
    // A push goes by whole steps of 4 LDU, a turn closes on what it meets by halves.
    expect(Math.abs(pushed.gone.z - stop)).toBeLessThan(4);
  }, 600_000);
});
