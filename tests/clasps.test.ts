import { existsSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { beamsInTracks, onBeams } from '../src/inference/clasps.ts';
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

// Part 0 is the model, with a block of beam at each place given. Part 1 is a beam 160 LDU long along
// x, its middle line on the x axis, joined to part 2 and part 3 by the kinds of joint given at its
// ends, a hinge about a line `axis`. Parts 4 on are blocks that each turn on the model about their own
// hole's line, or about a line 40 LDU off it.
function track(fixed: [number, number, number][], ends: Connection['kind'][] = ['ball', 'ball'], collars: [number, number, number][] = [], off = 0, axis = new Vector3(0, 0, 1)) {
  const hole = (part: number, [x, y, z]: [number, number, number]) => ({ part, gender: 'F', secs: [{ shape: 'R', radius: 6, length: 20 }], start: new Vector3(x, y - 10, z), dir: new Vector3(0, 1, 0) });
  const beam = { part: 1, gender: 'M', secs: [{ shape: 'S', radius: 10, length: 160 }], start: new Vector3(-80, 0, 0), dir: new Vector3(1, 0, 0) };
  const cyls = [beam, ...fixed.map((at) => hole(0, at)), ...collars.map((at, i) => hole(4 + i, at))] as unknown as WorldCylinder[];
  const connections: Connection[] = [
    ...ends.map((kind, i): Connection => ({ male: 1, female: 2 + i, kind, from: new Vector3(i ? 80 : -80, -20, 0), to: new Vector3(i ? 80 : -80, -20, 0).add(axis) })),
    ...collars.map(([x, y, z], i): Connection => ({ male: 0, female: 4 + i, kind: 'revolute', from: new Vector3(x + off, y - 10, z), to: new Vector3(x + off, y + 10, z) })),
  ];
  const slides = beamsInTracks(4 + collars.length, new Array(4 + collars.length).fill('structure'), cyls, connections);
  return slides.map((s) => ({ kind: s.kind, parts: [s.male, s.female], travel: s.extents!.female.map(Math.round), along: s.to.clone().sub(s.from).toArray() }));
}

describe('a beam hung on ball joints, in a straight track (beamsInTracks)', () => {
  const below: [number, number, number][] = [[-80, 20, 0], [80, 20, 0]];
  const front: [number, number, number][] = [[-40, 0, 20], [40, 0, 20]];
  const behind: [number, number, number][] = [[-60, 0, -20], [60, 0, -20]];
  const slide = { kind: 'slide', parts: [1, 0], along: [1, 0, 0] };

  it('slides along the track, till a side of it loses its last block', () => {
    expect(track([...below, ...front, ...behind])).toEqual([{ ...slide, travel: [-120, 120] }]);
  });
  it('slides between collars that turn on their own pins', () => {
    expect(track([...below, ...front], ['ball', 'ball'], behind)).toEqual([{ ...slide, travel: [-120, 120] }]);
  });
  it('is not kept straight by blocks that swing', () => {
    expect(track([...below, ...front], ['ball', 'ball'], behind, 40)).toEqual([]);
  });
  it('does not slide where a side is open, or has one block only', () => {
    expect(track([...below, ...front])).toEqual([]);
    expect(track([...front, ...behind])).toEqual([]);
    expect(track([...below, ...front, behind[0]])).toEqual([]);
  });
  it('does not slide under its track, as nothing holds it up', () => {
    expect(track([[-80, -20, 0], [80, -20, 0], ...front, ...behind])).toEqual([]);
  });
  it('slides with two blocks on one side and one between them on the other', () => {
    expect(track([...below, ...behind, front[0]])).toEqual([{ ...slide, travel: [-120, 40] }]);
  });
  it('slides hinged too, where the hinge stands upright on it', () => {
    expect(track([...below, ...front, ...behind], ['ball', 'revolute'], [], 0, new Vector3(0, 1, 0))).toHaveLength(1);
  });
  it('slides between two opposite sides alone, where a hinge square to them and to the track carries it', () => {
    const above: [number, number, number][] = [[-60, -20, 0], [60, -20, 0]];
    expect(track([...front, ...behind], ['ball', 'revolute'], [], 0, new Vector3(0, 1, 0))).toEqual([{ ...slide, travel: [-120, 120] }]);
    expect(track([...below, ...above], ['ball', 'revolute'])).toEqual([{ ...slide, travel: [-140, 140] }]);
    // Not on ball joints alone, nor hinged along the track, nor with one side open.
    expect(track([...below, ...above])).toEqual([]);
    expect(track([...below, ...above], ['ball', 'revolute'], [], 0, new Vector3(1, 0, 0))).toEqual([]);
    expect(track([...below, ...above], ['ball', 'revolute'], [], 0, new Vector3(0, 1, 0))).toEqual([]);
    expect(track(below, ['ball', 'revolute'])).toEqual([]);
  });
  it('is left to its own joints, where it is hinged another way, or slides, or hangs on no ball', () => {
    expect(track([...below, ...front, ...behind], ['ball', 'revolute'])).toEqual([]);
    expect(track([...below, ...front, ...behind], ['ball', 'slide'], [], 0, new Vector3(0, 1, 0))).toEqual([]);
    expect(track([...below, ...front, ...behind], ['revolute', 'revolute'], [], 0, new Vector3(0, 1, 0))).toEqual([]);
  });

  // The 8272's steering arm, a bent beam between two thin plates in front and one beam's end behind.
  const snowmobile = 'omr/8272-1 Snowmobile.mpd';
  it.skipIf(!existsSync(snowmobile) || !existsSync('ldraw/parts'))('has the 8272 steering arm slide across the frame', async () => {
    const { mech } = await loadModel(snowmobile, true);
    const [arm, frame] = [mech.bodyOf[76], mech.bodyOf[98]];
    const slides = mech.joints.filter((j) => j.kind === 'slide' && [j.bodyA, j.bodyB].includes(arm));
    expect(slides).toHaveLength(1);
    expect([slides[0].bodyA, slides[0].bodyB]).toContain(frame);
    expect(Math.abs(slides[0].to.clone().sub(slides[0].from).normalize().x)).toBeCloseTo(1, 3);
  }, 120_000);

  // The 42124's steering beam, between a fixed beam over it and one under it.
  const buggy = 'omr/42124-1 Off-Road Buggy.mpd';
  it.skipIf(!existsSync(buggy) || !existsSync('ldraw/parts'))('has the 42124 steering beam slide across the chassis', async () => {
    const { mech } = await loadModel(buggy, true);
    const [beam, frame] = [mech.bodyOf[318], mech.bodyOf[265]];
    const own = mech.joints.filter((j) => [j.bodyA, j.bodyB].includes(beam));
    expect(own.map((j) => j.kind).sort()).toEqual(['ball', 'ball', 'revolute', 'slide']);
    const slide = own.find((j) => j.kind === 'slide')!;
    expect([slide.bodyA, slide.bodyB]).toContain(frame);
    expect(mech.bodyOf[327]).toBe(frame);
  }, 120_000);

  // The 42105's steering crossbar, on two blocks of the deck and between four round collars.
  const catamaran = 'omr/42105-1 Catamaran.mpd';
  it.skipIf(!existsSync(catamaran) || !existsSync('ldraw/parts'))('has the 42105 crossbar slide on the deck', async () => {
    const { mech } = await loadModel(catamaran, true);
    const [bar, deck] = [mech.bodyOf[60], mech.bodyOf[37]];
    const own = mech.joints.filter((j) => [j.bodyA, j.bodyB].includes(bar));
    expect(own.map((j) => j.kind).sort()).toEqual(['ball', 'ball', 'slide']);
    const slide = own.find((j) => j.kind === 'slide')!;
    expect([slide.bodyA, slide.bodyB].sort((a, b) => a - b)).toEqual([bar, deck].sort((a, b) => a - b));
  }, 120_000);
});
