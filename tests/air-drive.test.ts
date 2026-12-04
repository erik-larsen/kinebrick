import { existsSync, readFileSync } from 'node:fs';
import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { airDrive, airDriveByLever } from '../src/airDrive.ts';
import { pairTraces } from '../src/inference/air.ts';
import { valveLevers } from '../src/valves.ts';

// The air's drive as data for the solver (decision 558, B2b's third item), on the 8049's two valves
// and the 8868's slew pair, read from the OMR files, which a checkout on GitHub does not have.
async function load(set: string) {
  const d = JSON.parse(readFileSync(`data/sets/${set}.json`, 'utf-8'));
  const { parts, mech } = await loadModel(d.curated.model, true);
  const traces = pairTraces(mech.airTraces ?? [], d.curated.airPairings, parts);
  const byLever = airDriveByLever(mech, parts, traces, valveLevers(parts).map((v) => v.casing));
  // Each place as "cylinder stroke" for the drives and "cylinder why" for the held, by part.
  const read = (valve: number, place: 'down' | 'middle' | 'up') => {
    const r = byLever.get(valve)![place];
    return { drives: r.drives.map((x) => `p${x.cylinder} ${x.stroke}`).sort(), held: r.held.map((x) => `p${x.cylinder} ${x.why}`).sort() };
  };
  return { parts, mech, traces, byLever, read };
}

// A one-port cylinder on a valve's outlet (decision 562): built here, as no set's file has one so.
describe('a one-port cylinder', () => {
  const at = (x: number, y: number) => new Matrix4().makeTranslation(x, y, 0);
  const parts = [{ name: '4694c04.dat', color: 0, matrix: at(0, 0) }, { name: '4701.dat', color: 0, matrix: at(100, 0) }, { name: '337.dat', color: 0, matrix: at(100, -150) }];
  const mech = { bodyOf: [0, 1, 2], roles: ['air valve', 'air cylinder', 'air piston'], airCylinders: [{ cylinder: 1, piston: 2 }], joints: [{ kind: 'slide', bodyA: 1, bodyB: 2, from: new Vector3(100, -150, 0), to: new Vector3(100, -170, 0) }] } as any;
  const traces = [{ cylinder: 1, port: 'only' as const, stroke: 'both' as const, valve: 0, nozzle: 'outlet 0' as const, via: [] }];
  const read = (place: 'down' | 'middle' | 'up') => {
    const r = airDrive(mech, parts as any, traces as any, new Map([[0, place]]));
    return { drives: r.drives.map((d) => [d.joint, d.way, d.stroke]), held: r.held.map((h) => h.why), free: r.free.map((f) => [f.joint, f.why]) };
  };
  it('extends where its port has the air, out along -y as the piston stands', () => expect(read('down')).toEqual({ drives: [[0, 1, 'extend']], held: [], free: [] }));
  it('is free where its port is vented: neither driven nor held, its load returns it', () => expect(read('up')).toEqual({ drives: [], held: [], free: [[0, 'vented']] }));
  it('is held with the lever in the middle', () => expect(read('middle')).toEqual({ drives: [], held: ['closed'], free: [] }));
});

const ready = (file: string) => existsSync(file) && existsSync('ldraw/parts/4694c04.dat');

if (ready('omr/8049-1 Tractor with Log Loader.mpd')) {
  describe("the 8049's air drive", async () => {
    const { mech, read, byLever, parts, traces } = await load('8049-1');
    it("drives the boom-top cylinder p450 from the right valve p290: down extends it, up retracts it (book 2 page 36)", () => {
      expect(read(290, 'down')).toEqual({ drives: ['p450 extend'], held: ['p420 closed'] });
      expect(read(290, 'up')).toEqual({ drives: ['p450 retract'], held: ['p420 closed'] });
    });
    it("drives the post cylinder p420 from the left valve p291, built turned over: its casing's down place, the handle up in the model, extends it (book 2 page 36's left column)", () => {
      expect(read(291, 'down')).toEqual({ drives: ['p420 extend'], held: ['p450 closed'] });
      expect(read(291, 'up')).toEqual({ drives: ['p420 retract'], held: ['p450 closed'] });
    });
    it('holds both cylinders by their air with both levers in the middle', () => {
      for (const valve of [290, 291]) expect(read(valve, 'middle')).toEqual({ drives: [], held: ['p420 closed', 'p450 closed'] });
    });
    it("gives each drive the cylinder's slide joint, and opposite ways for the two strokes", () => {
      const [down, up] = [byLever.get(290)!.down.drives[0], byLever.get(290)!.up.drives[0]];
      expect(mech.joints[down.joint].kind).toBe('slide');
      expect(down.joint).toBe(up.joint);
      expect(down.way).toBe(-up.way);
    });
    it('drives both at once with both levers moved', () => {
      const r = airDrive(mech, parts, traces, new Map([[290, 'up'], [291, 'down']]));
      expect(r.drives.map((x) => `p${x.cylinder} ${x.stroke}`).sort()).toEqual(['p420 extend', 'p450 retract']);
      expect(r.held).toEqual([]);
    });
  });
} else describe.skip("the 8049's air drive", () => it('needs the OMR files', () => {}));

if (ready('omr/8868-1 Air Tech Claw Rig.mpd')) {
  describe("the 8868's slew pair", async () => {
    const { read } = await load('8868-1');
    it('pushes one cylinder and pulls the other from one valve, p1952, either way', () => {
      expect(read(1952, 'down').drives).toEqual(['p1407 extend', 'p1410 retract']);
      expect(read(1952, 'up').drives).toEqual(['p1407 retract', 'p1410 extend']);
      expect(read(1952, 'middle').drives).toEqual([]);
    });
    it('holds the other three cylinders, whose valves stand in the middle', () => {
      expect(read(1952, 'down').held).toEqual(['p2183 closed', 'p2742 closed', 'p3204 closed']);
    });
  });
} else describe.skip("the 8868's slew pair", () => it('needs the OMR files', () => {}));

// A valve that feeds valves (decision 564): the 8110's fourth valve p826 sends the compressor's air to
// the crane's rear mount (its outlet 0, to the distribution block p802) or its front mount (outlet 1,
// to p1257), as book 5 page 43 shows; the crane, built at the rear, has its three valves behind p802.
if (ready('omr/8110-1 Mercedes-Benz Unimog U 400.mpd')) {
  describe("the 8110's crane valves behind its fourth valve", async () => {
    const { mech, parts, traces } = await load('8110-1');
    it('reads the three crane valves as fed through p826 outlet 0', () => {
      expect((mech.airGates ?? []).map((g) => [g.valve, g.by, g.nozzle]).sort()).toEqual([[2282, 826, 'outlet 0'], [2560, 826, 'outlet 0'], [3196, 826, 'outlet 0']]);
    });
    it('drives each crane cylinder only with p826 down, else holds it closed upstream', () => {
      const read = (p826: 'down' | 'middle' | 'up', valve: number) => airDrive(mech, parts, traces, new Map([[826, p826], [valve, 'up' as const]]));
      for (const [valve, cylinder] of [[2282, 2319], [2560, 2628], [3196, 3164]]) {
        expect(read('down', valve).drives.map((d) => [d.cylinder, d.stroke])).toEqual([[cylinder, 'extend']]);
        for (const p826 of ['middle', 'up'] as const) {
          const r = read(p826, valve);
          expect(r.drives).toEqual([]);
          expect(r.held.find((h) => h.cylinder === cylinder)?.why).toBe('closed upstream');
        }
      }
    });
  }, 240_000);
} else describe.skip("the 8110's crane valves behind its fourth valve", () => it('needs the OMR files', () => {}));

// The 8851's 1984 system (decision 566): one pump through a distribution block with non-return
// valves (data/air-blocks.json: pressure at its x +20, suction at its x -20), three valves whose
// outer nozzles share the block's two lines and whose middle nozzle feeds a one-port cylinder each.
// Its booklet's page 2, panel 4: lever right (the casing's up place), the rod goes up; lever left
// (down), the rod goes down; middle, held. Up joins the middle nozzle to outlet 1, the block's
// pressure side; down to outlet 0, its suction side, which pulls the rod in as the pump draws.
if (ready('models/8851-Excavator.mpd')) {
  describe("the 8851's valves on its distribution block", async () => {
    const d = JSON.parse(readFileSync('data/sets/8851-1.json', 'utf-8'));
    const { parts, mech } = await loadModel(d.curated.model, false);
    const traces = pairTraces(mech.airTraces ?? [], d.curated.airPairings, parts);
    it("reads each valve's outlet 1 as fed from the block's pressure side and outlet 0 from its suction side", () => {
      expect((mech.airSources ?? []).map((x) => [x.valve, x.nozzle, x.kind]).sort()).toEqual([
        [17, 'outlet 0', 'suction'], [17, 'outlet 1', 'pressure'], [256, 'outlet 0', 'suction'], [256, 'outlet 1', 'pressure'], [542, 'outlet 0', 'suction'], [542, 'outlet 1', 'pressure'],
      ]);
    });
    it('extends each cylinder with its valve up, retracts it by suction down, and holds it in the middle', () => {
      for (const [valve, cylinder] of [[17, 264], [256, 1050], [542, 1055]]) {
        const at = (place: 'down' | 'middle' | 'up') => airDrive(mech, parts, traces, new Map([[valve, place]]));
        expect(at('up').drives.map((x) => [x.cylinder, x.stroke, x.suction ?? false])).toEqual([[cylinder, 'extend', false]]);
        expect(at('down').drives.map((x) => [x.cylinder, x.stroke, x.suction ?? false])).toEqual([[cylinder, 'retract', true]]);
        expect(at('middle').drives).toEqual([]);
        expect(at('middle').held.find((h) => h.cylinder === cylinder)?.why).toBe('closed');
      }
    });
  });
} else describe.skip("the 8851's valves on its distribution block", () => it('needs the LDraw library', () => {}));
