import { describe, expect, it } from 'vitest';
import { atObstacle, type Corners, freeWay } from '../scripts/drags/free-way.ts';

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
