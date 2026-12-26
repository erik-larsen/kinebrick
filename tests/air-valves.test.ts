import { existsSync, readFileSync } from 'node:fs';
import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { libraryConnections } from '../src/connections.ts';

// The valves' data (decision 523, data/valves.json) against the library it is read from, and the
// hoses followed back from each cylinder port to its valve.
const valves = JSON.parse(readFileSync('data/valves.json', 'utf-8')).valves as Record<string, { lever: { part: string; at: number[]; axis: number[]; places: Record<string, number> }; nozzles: Record<string, number[]> }>;
const table = libraryConnections(JSON.parse(readFileSync('data/library-connections.json', 'utf-8')));

describe("each valve's nozzles are the library's (data/valves.json)", () => {
  for (const [casing, v] of Object.entries(valves)) {
    it(`${casing}: the inlet and the two outlets are its three round radius-4 points in a row`, () => {
      const points = (table.parts[casing] ?? []).filter((c) => c.gender === 'M' && c.secs.every((s) => s.shape === 'R') && c.secs.some((s) => Math.abs(s.radius - 4) < 0.5)).map((c) => new Vector3(...(c.start as unknown as number[])));
      for (const nozzle of ['inlet', 'outlet 0', 'outlet 1']) expect(points.some((p) => p.distanceTo(new Vector3(...v.nozzles[nozzle])) < 1e-6)).toBe(true);
      // Outlet 0 is the lower in the casing's own coordinates, as findAirLines numbers them.
      expect(v.nozzles['outlet 0'][1]).toBeLessThan(v.nozzles['outlet 1'][1]);
    });
  }
});

// The lever's places from the library's complete valves (their -f1, -f2 and -f3 files), which
// a checkout on GitHub does not have (ldraw/ is not in the repository): there these are skipped.
const COMPLETE: Record<string, string> = { '4694c04.dat': '4694c01', '47222ac01.dat': '47223a', '47222b.dat': '47223d', 'u9417c01.dat': '19474' };
if (existsSync('ldraw/parts/4694c01-f2.dat')) {
  describe("each valve's lever places are the library's (data/valves.json)", () => {
    for (const [casing, v] of Object.entries(valves)) {
      it(`${casing}: the lever at its place, turned about its axis by each place's angle`, () => {
        for (const [variant, place] of [['f1', 'middle'], ['f2', 'down'], ['f3', 'up']]) {
          const line = readFileSync(`ldraw/parts/${COMPLETE[casing]}-${variant}.dat`, 'utf-8').split(/\r?\n/).find((l) => l.startsWith('1 ') && l.trim().endsWith(v.lever.part))!;
          const n = line.trim().split(/\s+/).slice(2, 14).map(Number);
          expect(n.slice(0, 3)).toEqual(v.lever.at);
          // A lever whose neutral turn is not the casing's (the V2 valve's rotor): that turn, turned.
          const k = (v.lever as { neutral?: number[] }).neutral;
          const neutral = k ? new Matrix4().set(k[0], k[1], k[2], 0, k[3], k[4], k[5], 0, k[6], k[7], k[8], 0, 0, 0, 0, 1) : new Matrix4();
          const turned = new Matrix4().makeRotationAxis(new Vector3(...v.lever.axis), (v.lever.places[place] * Math.PI) / 180).multiply(neutral);
          const e = turned.elements; // column-major
          const rows = [e[0], e[4], e[8], e[1], e[5], e[9], e[2], e[6], e[10]];
          rows.forEach((x, k) => expect(n[3 + k]).toBeCloseTo(x, 2));
        }
      });
    }
  });
} else describe.skip("each valve's lever places are the library's", () => it('needs the LDraw library', () => {}));

// The 8854's boom: one valve feeding its two cylinders through two T-pieces.
if (existsSync('ldraw/parts/4694c04.dat')) {
  describe("a cylinder port's hose is followed back to its valve (the 8854)", async () => {
    const { parts, mech } = await loadModel('models/8854-Power Crane.mpd', false);
    const name = (i: number) => `p${i} ${parts[i].name.replace(/\.dat$/, '')}`;
    const traced = (mech.airTraces ?? []).map((t) => `${name(t.cylinder)} ${t.port} ${t.stroke} ${t.valve !== undefined ? name(t.valve) : '-'} ${t.nozzle ?? '-'} via ${t.via.map(name).join(',')}`);
    it("reads each port's place on the cylinder from the cylinder's own axis, and the junctions on the way", () => {
      expect(traced.sort()).toEqual([
        'p692 2793 base extend p535 4694c04 outlet 1 via p558 4697a',
        'p692 2793 rod retract p535 4694c04 outlet 0 via p559 4697a',
        'p695 2793 base extend p535 4694c04 outlet 1 via p558 4697a',
        'p695 2793 rod retract p535 4694c04 outlet 0 via p559 4697a',
      ]);
    });
    it("gives each junction the part on its valve's side (decision 513)", () => {
      expect(new Map(mech.junctionRides)).toEqual(new Map([[558, 535], [559, 535]]));
    });
    it('rides each junction with the part on its valve\'s side, no longer loose (decision 558)', () => {
      for (const [junction, on] of mech.junctionRides ?? []) {
        expect(mech.bodyOf[junction]).toBe(mech.bodyOf[on]);
        expect(mech.loose).not.toContain(junction);
      }
    });
  });
} else describe.skip("a cylinder port's hose is followed back to its valve (the 8854)", () => it('needs the LDraw library', () => {}));

describe("a port no hose reaches takes its valve from the set's pairing (decision 525)", () => {
  const parts = ['2793.dat', '4694c04.dat', '2947a.dat'].map((name) => ({ name, color: 0, matrix: new Matrix4() }));
  const traces = [
    { cylinder: 0, port: 'base' as const, stroke: 'extend' as const, via: [], why: 'no hose on this port in the file' },
    { cylinder: 0, port: 'rod' as const, stroke: 'retract' as const, via: [], valve: 1, nozzle: 'outlet 1' as const },
    { cylinder: 2, port: 'base' as const, stroke: 'extend' as const, via: [], why: 'no hose on this port in the file' },
  ];
  it('fills a port with no hose, outlet read or not, and never one a hose reaches', async () => {
    const { pairTraces } = await import('../src/inference/air.ts');
    const paired = pairTraces(traces, [
      { cylinder: 'p0 2793', port: 'any', valve: 'p1 4694c04', nozzle: 'outlet 0', source: 'page 1' },
      { cylinder: 'p2 2947a', port: 'base', valve: 'p1 4694c04', nozzle: null, source: 'page 2' },
    ], parts);
    expect(paired[0]).toMatchObject({ valve: 1, nozzle: 'outlet 0', paired: 'page 1' });
    expect(paired[0].why).toBeUndefined();
    expect(paired[1]).toEqual(traces[1]);
    expect(paired[2]).toMatchObject({ valve: 1, nozzleNotRead: true, paired: 'page 2' });
  });
  it('leaves out a pairing whose part number names another part', async () => {
    const { pairTraces } = await import('../src/inference/air.ts');
    expect(pairTraces(traces, [{ cylinder: 'p0 2947a', port: 'any', valve: 'p1 4694c04', nozzle: null, source: '' }], parts)).toEqual(traces);
  });
});

// A hose end drawn a little off its nozzle joins it within the reach (decision 525 (a)): the 8285's
// wheel-lift cylinder, both of whose hoses end 1.8 to 2.7 LDU off their nozzles' axes. The model is
// read from the OMR files, which a checkout on GitHub does not have: there the test is skipped.
const TOW = 'omr/8285-1 Tow Truck.mpd';
if (existsSync(TOW)) {
  describe('a hose end a little off its nozzle joins it within the reach (the 8285)', async () => {
    const { mech } = await loadModel(TOW, true);
    it('traces both of p51\'s ports to the valve p1884, each saying how far outside its nozzle the end lies', () => {
      const p51 = (mech.airTraces ?? []).filter((t) => t.cylinder === 51).map((t) => [t.port, t.valve, t.nozzle, t.offBy]);
      // The ends measured at the hoses' tube ends (165, read as air hoses since decision 611), which
      // lie nearer their nozzles than the hoses' last links did (1.56 and 1.72 LDU before).
      expect(p51.sort()).toEqual([['base', 1884, 'outlet 0', 0.28], ['rod', 1884, 'outlet 1', 0.44]]);
      expect((mech.airMisses ?? []).filter((m) => m.part === 51)).toEqual([]);
    });
  });
} else describe.skip('a hose end a little off its nozzle joins it within the reach (the 8285)', () => it('needs the OMR files', () => {}));

// The 42053 and the 42043 carry their own copy of the valve, under an older name of the library's:
// read as the library's, every port of their seven cylinders is traced by the file's own hoses.
const COPIES: Record<string, { file: string; traced: string[] }> = {
  42053: {
    file: 'omr/42053-1 Volvo EW160E.mpd',
    traced: ['p2003 base p520 outlet 1', 'p2003 rod p520 outlet 0', 'p792 base p522 outlet 0', 'p792 rod p522 outlet 1', 'p809 base p521 outlet 1', 'p809 rod p521 outlet 0'],
  },
  42043: {
    file: 'omr/42043-1 Mercedes-Benz Arocs 3245.mpd',
    traced: ['p2622 base p2366 outlet 0', 'p2622 rod p2366 outlet 1', 'p4519 base p2365 outlet 1', 'p4519 rod p2365 outlet 0', 'p5204 base p2387 outlet 1', 'p5204 rod p2387 outlet 0', 'p6171 base p2386 outlet 0', 'p6171 rod p2386 outlet 1'],
  },
};
for (const [set, { file, traced }] of Object.entries(COPIES)) {
  if (existsSync(file) && existsSync('ldraw/parts/47223d-f1.dat')) {
    it(`the ${set}'s hoses tie every cylinder to a valve, its own copy of the valve read as the library's`, async () => {
      const { mech } = await loadModel(file, true);
      expect((mech.airTraces ?? []).map((t) => `p${t.cylinder} ${t.port} p${t.valve} ${t.nozzle}`).sort()).toEqual(traced);
    });
  } else it.skip(`the ${set}'s hoses tie every cylinder to a valve`, () => {});
}
