import { describe, expect, it } from 'vitest';
import { Matrix4, Vector3 } from 'three';
import { atObstacle, type Corners, foldWay, freeWay, type Hitch, leftByTrailer, trailerPart } from '../scripts/drags/free-way.ts';

// The way free before what stands in the model's way (scripts/drags/free-way.ts), for the locomotion test.

// A box round `x`, `y`, `z`, each [from, to].
const box = (x: [number, number], y: [number, number], z: [number, number]): Corners => x.flatMap((a) => y.flatMap((b) => z.map((c) => [a, b, c] as [number, number, number])));
const model = [box([-50, 50], [-100, 0], [-100, 100])];

describe('the free way', () => {
  it('is the gap to the first box ahead, along any level way', () => {
    const wall = [box([-20, 20], [-80, 0], [300, 320]), box([-20, 20], [-80, 0], [250, 260])];
    expect(freeWay(model, wall, [0, 0, 1])).toBeCloseTo(150);
    expect(freeWay(model, [box([200, 210], [-80, 0], [-20, 20])], [7, 3, 0])).toBeCloseTo(150);
  });

  it('is none where the obstacle is behind, beside or above', () => {
    expect(freeWay(model, [box([-20, 20], [-80, 0], [250, 260])], [0, 0, -1])).toBeNull();
    expect(freeWay(model, [box([60, 90], [-80, 0], [250, 260])], [0, 0, 1])).toBeNull();
    expect(freeWay(model, [box([-20, 20], [-300, -150], [250, 260])], [0, 0, 1])).toBeNull();
    // The boom reaches over the wall: only what is low enough to meet it counts.
    expect(freeWay([...model, box([-10, 10], [-400, -350], [0, 500])], [box([-20, 20], [-80, 0], [250, 260])], [0, 0, 1])).toBeCloseTo(150);
  });

  it('is not above nothing where the boxes overlap from the start', () => {
    expect(freeWay(model, [box([-20, 20], [-80, 0], [90, 260])], [0, 0, 1])).toBeCloseTo(-10);
  });
});

describe('the way to a trailer folded against its model', () => {
  // A truck's side 40 to the right of the hitch, and a trailer 100 long before it, askew to its left or right.
  const at = (degrees: number, far: number): [number, number, number] => [far * Math.sin((degrees * Math.PI) / 180), 0, far * Math.cos((degrees * Math.PI) / 180)];
  const askew = (degrees: number): Hitch => ({ at: [0, 0, 0], wheels: at(degrees, 100) });
  const post = (degrees: number): Corners => {
    const [x, , z] = at(degrees, 60);
    return box([x - 1, x + 1], [-50, 0], [z - 1, z + 1]);
  };
  const side = box([55, 80], [-50, 0], [-100, 40]);
  const back: [number, number, number] = [0, 0, 1];

  it('is as long as its wheels take to turn the trailer from its angle to the one where the two meet', () => {
    // The post at 60 from the hitch reaches the side, at 55 across, at about 64 degrees.
    const ideal = (to: number) => 100 * Math.log(Math.tan((to * Math.PI) / 360) / Math.tan((30 * Math.PI) / 360));
    const way = foldWay(side, post(30), askew(30), back)!;
    expect(way).toBeGreaterThan(ideal(60));
    expect(way).toBeLessThan(ideal(68));
    // The same on the other side.
    expect(foldWay(box([-80, -55], [-50, 0], [-100, 40]), post(-30), askew(-30), back)).toBeCloseTo(way);
  });

  it('is none where the trailer is pulled, stands straight, or cannot meet the part', () => {
    expect(foldWay(side, post(30), askew(30), [0, 0, -1])).toBeNull();
    expect(foldWay(side, post(0), askew(0), back)).toBeNull();
    expect(foldWay(box([55, 80], [-300, -200], [-100, 40]), post(30), askew(30), back)).toBeNull();
    expect(foldWay(box([200, 220], [-50, 0], [-100, 40]), post(30), askew(30), back)).toBeNull();
    expect(foldWay(box([10, 80], [-50, 0], [0, 100]), post(30), askew(30), back)).toBeNull();
  });
});

describe('a trailer that folds against its truck', () => {
  // Three parts of the trailer (0 at the hitch, 1 and 2 at its wheels) and the hitch's loose pin (3), the truck
  // pushed 300 LDU backwards while the trailer, askew from the start, turns 45 degrees round the hitch.
  const before = [[-19, 0, -8], [-380, 0, -110], [-340, 0, -190], [0, 0, 0]];
  const carry = new Matrix4().makeTranslation(0, 0, -300).multiply(new Matrix4().makeRotationY(Math.PI / 4));
  const after = before.map((p) => new Vector3().fromArray(p).applyMatrix4(carry).toArray());

  it('is followed by its largest body, not by the pin of the hitch', () => {
    expect(trailerPart([3, 0, 1, 2], [7, 7, 7, 5])).toBe(0);
  });

  it('leaves none of its parts behind where it turns as one piece, though its wheels go less than half the way', () => {
    for (const i of [1, 2]) expect(new Vector3().fromArray(before[i]).distanceTo(new Vector3().fromArray(after[i]))).toBeLessThan(150);
    expect(leftByTrailer([0, 1, 2, 3], before, after, carry, 150)).toEqual([]);
  });

  it('leaves behind a part that comes off it', () => {
    const [one, two] = [before.map((p, i) => (i === 0 ? p : after[i])), before.map((p, i) => (i === 2 ? [p[0], p[1], p[2] + 200] : after[i]))];
    expect(leftByTrailer([0, 1, 2, 3], before, one, carry, 150)).toEqual([0]);
    expect(leftByTrailer([0, 1, 2, 3], before, two, carry, 150)).toEqual([2]);
  });
});

describe('a way towards an obstacle', () => {
  const wall = (p: number) => p >= 100;
  const way = { free: 295, least: 742, travel: 344, stopped: [3, 105] as [number, number], leftBehind: false };
  it('passes where the obstacle stops the model, its free way gone', () => {
    expect(atObstacle(way, wall)).toEqual({ passes: true });
  });
  it('is judged as any other where the obstacle is further than it asks, or not in the way', () => {
    expect(atObstacle({ ...way, free: 800 }, wall)).toBeNull();
    expect(atObstacle({ ...way, free: null }, wall)).toBeNull();
  });
  it('fails where the model went through, stopped short, was stopped by something else, or left parts behind', () => {
    for (const other of [{ travel: 742 }, { travel: 200 }, { stopped: [3, 4] as [number, number] }, { stopped: [103, 104] as [number, number] }, { stopped: null }, { leftBehind: true }]) expect(atObstacle({ ...way, ...other }, wall)?.passes).toBe(false);
  });
  it('fails, with its reason, where the free way is nothing: a model that never moves would pass', () => {
    const at = atObstacle({ ...way, free: -3, travel: 0 }, wall);
    expect(at?.passes).toBe(false);
    expect(at?.why).toMatch(/overlaps/);
  });
});
