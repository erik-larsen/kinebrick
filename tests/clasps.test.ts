import { existsSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { onBeams } from '../src/inference/clasps.ts';
import type { WorldCylinder } from '../src/inference/shared.ts';
import type { Connection } from '../src/mechanism.ts';

// Part 0 is a beam 200 LDU long along x, its middle line on the x axis, with parts 1 to 9 fixed to
// it, so that it is the model. Each further part is a block of beam at a place given, all fixed to
// the first of them.
function clasp(at: [number, number, number][], joined = false) {
  const rail = { part: 0, gender: 'M', secs: [{ shape: 'S', radius: 10, length: 200 }], start: new Vector3(0, 0, 0), dir: new Vector3(1, 0, 0) };
  const holes = at.map(([x, y, z], i) => ({ part: 10 + i, gender: 'F', secs: [{ shape: 'R', radius: 6, length: 20 }], start: new Vector3(x, y, z - 10), dir: new Vector3(0, 0, 1) }));
  const fix = (male: number, female: number): Connection => ({ male, female, kind: 'rigid', from: new Vector3(), to: new Vector3(1, 0, 0) });
  const connections = [...Array.from({ length: 9 }, (_, i) => fix(i + 1, 0)), ...at.slice(1).map((_, i) => fix(11 + i, 10)), ...(joined ? [fix(10, 0)] : [])];
  const count = 10 + at.length;
  const slides = onBeams(new Array(count).fill('structure'), [rail, ...holes] as unknown as WorldCylinder[], connections, () => Array.from({ length: count }, (_, i) => (i < 10 ? 0 : 1)));
  return slides.map((s) => ({ kind: s.kind, travel: s.extents!.female.map(Math.round), along: s.to.clone().sub(s.from).toArray() }));
}

describe('a loose group that clasps a beam (onBeams)', () => {
  const above: [number, number, number] = [60, -20, 0];
  const below: [number, number, number] = [60, 20, 0];
  const front: [number, number, number] = [60, 0, 20];
  const behind: [number, number, number] = [60, 0, -20];

  it('slides along it, held on all four sides, to the ends of the beam', () => {
    expect(clasp([above, below, front, behind])).toEqual([{ kind: 'slide', travel: [-60, 140], along: [1, 0, 0] }]);
  });
  it('stops where a side loses its last block', () => {
    // Above are two blocks, at 60 and 120; the block below, at 100, leaves the far end first, and the
    // one behind, at 40, the near end.
    expect(clasp([above, [120, -20, 0], [100, 20, 0], front, [40, 0, -20]])).toEqual([{ kind: 'slide', travel: [-40, 100], along: [1, 0, 0] }]);
  });
  it('does not slide, held on three sides or fewer', () => {
    expect(clasp([above, below, front])).toEqual([]);
    expect(clasp([above, below, front, [80, 0, 20]])).toEqual([]);
    expect(clasp([above, below, [80, -20, 0], [80, 20, 0]])).toEqual([]);
  });
  it('does not slide where a side has its block past the end of the beam', () => {
    expect(clasp([above, below, front, [230, 0, -20]])).toEqual([]);
  });
  it('does not slide with a gap on one side, or joined to the model', () => {
    expect(clasp([above, below, front, [60, 0, -24]])).toEqual([]);
    expect(clasp([above, below, front, behind], true)).toEqual([]);
  });

  // The 42076's crane: the carriage slides along the gantry, and the rack, loose too, past the gear
  // the carriage carries.
  const hovercraft = 'omr/42076-1 Hovercraft.mpd';
  it.skipIf(!existsSync(hovercraft) || !existsSync('ldraw/parts'))('has the 42076 crane carriage slide, and its rack in it', async () => {
    const { mech } = await loadModel(hovercraft, true);
    const [carriage, gantry, rack, gear] = [676, 706, 697, 700].map((p) => mech.bodyOf[p]);
    expect(new Set([carriage, gantry, rack, gear]).size).toBe(4);
    const slides = (a: number, b: number) => mech.joints.filter((j) => j.kind === 'slide' && [j.bodyA, j.bodyB].includes(a) && [j.bodyA, j.bodyB].includes(b));
    expect(slides(carriage, gantry)).toHaveLength(1);
    expect(slides(rack, carriage)).toHaveLength(1);
    // Held by friction where nothing slides them (see Joint.springHeld).
    expect(slides(carriage, gantry)[0].springHeld).toBe(true);
    expect(mech.loose).toEqual([]);
  }, 120_000);
});
