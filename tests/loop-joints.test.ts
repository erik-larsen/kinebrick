import { existsSync } from 'node:fs';
import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { KNOWN, loopFaults, LOOPS_ON_PAGE, loopToRead, loopWords, movedLoops, ofThisRow, openedLoops, shared, widestOf } from '../scripts/loop-joints.ts';
import { loopsOf } from '../scripts/loops.ts';
import { recordFaults, recordOf } from '../scripts/loops-record.ts';

// A chain of `n` links of 3711 (the next link's hole is 16 LDU along its z) round a circle, turned on by `by` of a link.
const ring = (n: number, by = 0): Matrix4[] => {
  const radius = 8 / Math.sin(Math.PI / n);
  const corner = (k: number) => new Vector3(0, radius * Math.sin((2 * Math.PI * k) / n), radius * Math.cos((2 * Math.PI * k) / n));
  return Array.from({ length: n }, (_, i) => {
    const [from, to] = [corner(i + by), corner(i + by + 1)];
    const [x, z] = [new Vector3(1, 0, 0), to.sub(from).normalize()];
    return new Matrix4().makeBasis(x, new Vector3().crossVectors(z, x), z).setPosition(from);
  });
};
const chain = (places: Matrix4[], open = false) => loopToRead(0, places.map((_, i) => i), places.map(() => '3711.dat'), places, open);
// The link's own hole stays where it is, the rest of it turns by `degrees` across its run.
const askew = (m: Matrix4, degrees: number) => m.clone().multiply(new Matrix4().makeRotationX((degrees * Math.PI) / 180));

describe("a loop's joints", () => {
  it('are closed in a whole chain, wherever it has run to, and open where a link stands askew or is gone from its place', () => {
    const { joints, standing, pitch } = chain(ring(20));
    expect(joints).toHaveLength(20);
    expect([shared(joints), pitch]).toEqual([0, 16]);
    expect(standing).toBeLessThan(1e-9);
    for (const by of [0.3, 1, 7.5]) expect(widestOf(joints, ring(20, by))).toBeLessThan(1e-9);
    const tilted = ring(20).map((m, i) => (i === 4 ? askew(m, 20) : m));
    expect(widestOf(joints, tilted)).toBeCloseTo(2 * 16 * Math.sin(Math.PI / 18), 6); // its middle has not moved
    const torn = ring(20, 3).map((m, i) => (i < 10 ? m : ring(20)[i]));
    expect(widestOf(joints, torn)).toBeGreaterThan(40);
  });

  it("are measured by a link's own length where the file draws it longer, and without the gap of a chain that doesn't close up", () => {
    const long = ring(20).map((m) => m.clone().scale(new Vector3(1, 1, 1.2)));
    expect(chain(long).standing).toBeLessThan(1e-9);
    const open = chain(ring(20).slice(0, 15), true);
    expect(open.joints).toHaveLength(14);
    expect(open.standing).toBeLessThan(1e-9);
    expect(open.gap!.wide).toBeGreaterThan(16);
  });

  it('two pins at one hole show a link that the file lacks or doubles', () => {
    const places = ring(20);
    places[7] = places[6].clone();
    expect(shared(chain(places).joints)).toBeGreaterThan(0);
  });
});

// A loop that the reading drops is measured by nothing: it must not pass for that.
describe("a set's record of its loops", () => {
  const loop = { file: 'omr/1-1.mpd', loop: 0, links: 44, first: 'p5 57518.dat', standing: 0, widest: 0, at: 0 };
  it('says so for as long as it has fewer than it had', () => {
    const two = recordOf('1-1', [loop, loop], [], null)!;
    expect(recordFaults(two)).toEqual([]);
    const one = recordOf('1-1', [loop], [], two)!;
    expect(recordFaults(one)).toEqual(['1 of its 2 loops of links is read no more']);
    const none = recordOf('1-1', [], [], one)!;
    expect(recordFaults(none)).toEqual(['2 of its 2 loops of links are read no more']);
    expect(recordFaults(recordOf('1-1', [], [], none)!)).toHaveLength(1);
    expect(recordFaults(recordOf('1-1', [loop, loop], [], none)!)).toEqual([]);
  });
  it('names a model that is not read, and says of a set that never had a loop that it was measured', () => {
    expect(recordFaults(recordOf('1-1', [], ['omr/1-1.mpd: no such file'], null)!)).toEqual(["can't be read: omr/1-1.mpd: no such file"]);
    expect(recordOf('1-1', [], [], null)).toEqual({ set: '1-1', loops: [] });
  });
});

describe('a loop fails', () => {
  const whole = { standing: 0.5, widest: 3.4, pitch: 16, off: 0.1, rim: 500, went: 200 };
  it('by each of the five grounds, and by none where it holds together', () => {
    expect(loopFaults('1-1', whole)).toEqual([]);
    expect(loopFaults('1-1', { ...whole, widest: 3.6 })).toEqual(['a joint comes open by 3.6 LDU, 0.5 in the model file']);
    expect(loopFaults('1-1', { ...whole, widest: null })).toEqual(['it has no path']);
    expect(loopFaults('1-1', { ...whole, rim: 17, went: 7.9 })).toEqual(['its wheel turned 17 LDU at the rim and its links went 7.9']);
    expect(loopFaults('1-1', { ...whole, off: 0.6 })).toEqual(['a link stands 0.6 LDU off its place in the file as the model opens']);
    expect(loopFaults('1-1', { ...whole, rider: { part: 7, link: 2, off: 3.1 } })).toEqual(['p7 comes 3.1 LDU off its place on the link p2']);
    expect(loopFaults('1-1', { ...whole, rider: { part: 7, link: 2, off: 2.9 } })).toEqual([]);
    expect(loopFaults('1-1', { ...whole, rim: 15, went: 0 })).toEqual([]); // not a whole link yet
  });
  it('by a figure that is no number, by its name, and by a reading that had none', () => {
    expect(loopFaults('1-1', { ...whole, widest: NaN })).toEqual(['no number for its widest joint']);
    expect(loopFaults('1-1', { ...whole, off: NaN })).toEqual(['no number for its place as the model opens']);
    expect(loopFaults('1-1', { ...whole, standing: NaN })).toEqual(['no number for its joints in the model file']);
    expect(loopFaults('1-1', { ...whole, rider: { part: 7, link: 2, off: NaN } })).toEqual(['no number for its carried part']);
    expect(loopFaults('1-1', { ...whole, rim: Infinity, went: 200 })).toContain("no number for its wheel's turn");
    expect(loopFaults('1-1', { ...whole, lost: 1 })).toEqual(['a place of it was no number in 1 reading']);
  });
  it("by the gap of one that doesn't close up, held at the file's width of it", () => {
    expect(loopFaults('1-1', { ...whole, gap: { wide: 5.4, widest: 8.3 } })).toEqual([]);
    expect(loopFaults('1-1', { ...whole, gap: { wide: 5.4, widest: 8.5 } })).toEqual(['its gap comes open by 8.5 LDU, 5.4 in the model file']);
  });
  it('further than its own figure where its model file is at fault', () => {
    const { over } = KNOWN['42095-1'];
    expect(loopFaults('42095-1', { ...whole, standing: 29, widest: 29 + over + 0.9 })).toEqual([]);
    expect(loopFaults('42095-1', { ...whole, standing: 29, widest: 29 + over + 1.1 })[0]).toContain('doubles two');
  });
});

// The page's half, run against a page made of the same chain: twenty links on a body, with a wheel whose joint turns.
describe('read on the page', () => {
  const RADIUS = 8 / Math.sin(Math.PI / 20);
  const page = (file: Matrix4[]) => {
    const frame = new Matrix4();
    const loop = { links: file.slice(0, 20).map((_, i) => i + 1), path: { points: [{ radius: RADIUS }] }, wheels: [{ body: 1, joint: 0, mount: 0, point: 0 }] };
    const k = {
      parts: [frame, ...file].map((matrix) => ({ matrix })),
      mech: { bodies: [{ parts: [0] }, { parts: [] }], loops: [loop] },
      kin: { jointAngles: [0], loopTravel: () => Math.abs(k.kin.jointAngles[0]) * RADIUS },
      places: [frame.clone(), ...file.map((m) => m.clone())],
      drawn: () => k.places.map((m) => m.clone()),
    };
    const window: any = { kinebrick: k };
    new Function('window', LOOPS_ON_PAGE)(window);
    // A part that no link of the chain is, number 21, on the chain's fifth link, if the places say where it stands.
    const held: [number, number, [number, number, number]][] = [[21, 5, [0, -8, 4]]];
    const read = { ...chain(file.slice(0, 20)), links: loop.links, ...(file.length > 20 ? { riders: held } : {}) };
    return {
      k, loops: window.kbLoops, begin: () => window.kbLoops.begin([read]),
      // The whole model stands elsewhere, and turned: nothing of that is the loop's.
      turn: (by: number, places: Matrix4[]) => {
        k.kin.jointAngles[0] = (by * 2 * Math.PI) / 20;
        const model = new Matrix4().makeRotationY(0.3).setPosition(5, -40, 300 * by);
        k.places = [frame, ...places].map((m) => model.clone().multiply(m));
        window.kbLoops.read();
        return window.kbLoops.seen()[0];
      },
    };
  };
  const faults = (seen: any) => loopFaults('1-1', seen);

  it('a chain that runs round whole has no fault', () => {
    const p = page(ring(20));
    p.begin();
    for (let by = 0.5; by < 12; by += 0.5) p.turn(by, ring(20, by));
    const seen = p.turn(12, ring(20, 12));
    expect([seen.widest, seen.off].every((v) => v < 1e-6)).toBe(true);
    expect(seen.went).toBeGreaterThan(RADIUS);
    expect(faults(seen)).toEqual([]);
  });

  it('one that is torn, that stands still while its wheel turns, or that opens off its place has', () => {
    const torn = page(ring(20));
    torn.begin();
    expect(faults(torn.turn(3, ring(20, 3).map((m, i) => (i < 10 ? m : ring(20)[i])))).join()).toContain('a joint comes open');
    const still = page(ring(20));
    still.begin();
    expect(faults(still.turn(2, ring(20))).join()).toContain('its links went 0.0');
    const off = page(ring(20));
    off.k.places = [new Matrix4(), ...ring(20, 0.5)];
    off.begin();
    expect(faults(off.loops.seen()[0]).join()).toContain('off its place');
  });

  it('one that leaves behind what its links carry has, and one that takes it along has none', () => {
    const on = (by: number) => ring(20, by)[4].clone().multiply(new Matrix4().makeTranslation(0, -8, 4));
    const along = page([...ring(20), on(0)]);
    along.begin();
    expect(faults(along.turn(3, [...ring(20, 3), on(3)]))).toEqual([]);
    const behind = page([...ring(20), on(0)]);
    behind.begin();
    expect(faults(behind.turn(3, [...ring(20, 3), on(0)]))).toEqual([expect.stringMatching(/^p21 comes \d+\.\d LDU off its place on the link p5$/)]);
  });

  it('one of whose links a pose is no number has, though the next reading is whole again', () => {
    const p = page(ring(20));
    p.begin();
    p.turn(1, ring(20, 1).map((m, i) => (i === 3 ? m.clone().setPosition(NaN, 0, 0) : m)));
    const seen = p.turn(2, ring(20, 2));
    expect(seen.widest).toBeLessThan(1e-6);
    expect(faults(seen)).toEqual(['a place of it was no number in 1 reading']);
    p.k.kin.jointAngles[0] = NaN;
    p.loops.read();
    expect(faults(p.loops.seen()[0])).toEqual(['a place of it was no number in 2 readings']);
  });

  it('one that the page finds no more has, once its mechanism is read afresh', () => {
    const p = page(ring(20));
    p.begin();
    p.k.mech = { ...p.k.mech, loops: [] };
    p.loops.read();
    expect(faults(p.loops.seen()[0])).toEqual(['the page, its mechanism read afresh, finds it no more']);
  });

  it('one whose gap comes open has, though all its joints stay closed', () => {
    const file = ring(20).slice(0, 19);
    const p = page(file);
    p.loops.begin([{ ...chain(file, true), links: file.map((_, i) => i + 1) }]);
    expect(faults(p.loops.seen()[0])).toEqual([]);
    p.k.places = [new Matrix4(), ...ring(22).slice(0, 19)]; // the same links, less bent
    p.loops.read();
    expect(faults(p.loops.seen()[0])).toEqual([expect.stringMatching(/^its gap comes open by/)]);
  });

  it('a mechanism read afresh begins again, its loop half-way between two places', () => {
    const p = page(ring(20));
    p.begin();
    p.turn(0.5, ring(20, 0.5));
    p.k.mech = { ...p.k.mech };
    p.k.kin.jointAngles[0] = 0;
    const seen = p.turn(0, ring(20, 0.5));
    expect(faults(seen)).toEqual([]);
    expect(seen.travel).toBeCloseTo((0.5 * 2 * Math.PI * RADIUS) / 20, 6);
  });

  it('the way out and the way back both count, for a row that turns about at an end', () => {
    const p = page(ring(20));
    p.begin();
    for (const by of [1, 2, 1, 0]) p.turn(by, ring(20, by));
    expect(p.loops.seen()[0].travel).toBeCloseTo((4 * 2 * Math.PI * RADIUS) / 20, 6);
  });
});

describe('a row or a stroke names the loops it moved', () => {
  const read = { ...chain(ring(20)), links: ring(20).map((_, i) => i + 30) };
  const seen = { loop: 0, standing: 0, pitch: 16, widest: 0.4, off: 2, rim: 90, went: 60, travel: 90, readings: 12 };
  it('with what is wrong with them, and none that stood still and whole', () => {
    const [moved] = movedLoops('1-1', [read], [seen]);
    expect(moved).toMatchObject({ loop: 'the loop of 20 links from p30', widest: 0.4, travel: 90, readings: 12 });
    expect(loopWords([moved, moved])).toEqual(['the loop of 20 links from p30: a link stands 2.0 LDU off its place in the file as the model opens']);
    const still = { ...seen, rim: 0, went: 0, travel: 0 };
    expect(movedLoops('1-1', [read], [still])).toEqual([]);
    expect(loopWords(movedLoops('1-1', [read], [{ ...still, widest: 30 }]))).toHaveLength(1);
  });

  it('and one that opened off its place is named for the set, though no row moves it', () => {
    const still = { ...seen, rim: 0, went: 0, travel: 0 };
    expect(movedLoops('1-1', [read], [still])).toEqual([]);
    expect(openedLoops('1-1', [read], [still])).toEqual([{ loop: 'the loop of 20 links from p30', faults: ['a link stands 2.0 LDU off its place in the file as the model opens'] }]);
    expect(openedLoops('1-1', [read], [{ ...still, off: 0 }])).toEqual([]);
    expect(openedLoops('1-1', [read], [])).toHaveLength(1);
  });

  it('a loop torn by the row before is that row\'s failure alone', () => {
    const [torn] = movedLoops('1-1', [read], [seen]), other = { ...torn, loop: 'the loop of 9 links from p1' };
    expect(ofThisRow([torn, other], 2, [torn])).toEqual([{ ...torn, faults: undefined, tornBy: 2 }, other].map((l) => JSON.parse(JSON.stringify(l))));
    expect(ofThisRow([torn], 2, [{ ...torn, faults: undefined }])).toEqual([torn]);
  });
});

// The sets that showed it (31 December 2026): the 42055's belt and the 42107's chain had no path, and the 42055's crawlers ran askew.
// The 8419's treads are rubber, and the 42095's file is at fault.
describe('the loops of real sets hold together for as far as they go', () => {
  it.each([
    ['42055-1', 'omr/42055-1 Bucket Wheel Excavator.mpd', 4],
    ['42107-1', 'omr/42107-1 Ducati Panigale V4 R.mpd', 1],
    ['8419-1', 'omr/8419-1 Excavator.mpd', 2],
    ['42095-1', 'omr/42095-1 Remote-Controlled Stunt Racer.mpd', 2],
    ['42069-1', 'omr/42069-1 Extreme Adventure.mpd', 4],
    ['8835-1', 'models/8835-Forklift.mpd', 1],
    ['42021-1', 'omr/42021-1 Snowmobile.mpd', 1],
    ['8868-1', 'omr/8868-1 Air Tech Claw Rig.mpd', 2],
  ])('%s', async (set, file, count) => {
    if (!existsSync(file)) return;
    const loops = await loopsOf(set, file);
    expect(loops).toHaveLength(count);
    expect(loops.flatMap((l) => l.faults ?? [])).toEqual([]);
    // The 42055's long belt has a beam on two pins on every sixth link, eleven of them, and its file fits three to no link. The 42069's
    // four tracks have 13 rubber pads each, and the 8835's chain one link of another kind.
    // The 8868's air hoses only lie beside its treads.
    const carried = loops.flatMap((l) => l.carries ?? []);
    expect([carried.length, carried.filter((w) => w.includes('joined to nothing')).length]).toEqual({ '42055-1': [33, 9], '42069-1': [52, 52], '8835-1': [1, 1] }[set] ?? [0, 0]);
    if (set === '42055-1') expect(new Set(carried.map((w) => Number(/on p(\d+)/.exec(w)![1])))).toEqual(new Set(Array.from({ length: 11 }, (_, i) => 2774 + 6 * i)));
  }, 60_000);
});
