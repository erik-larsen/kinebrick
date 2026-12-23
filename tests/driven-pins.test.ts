import { existsSync, readdirSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { heldOnShafts } from '../src/inference/drivenPins.ts';
import type { WorldCylinder } from '../src/inference/shared.ts';
import type { Connection } from '../src/mechanism.ts';
import { loadModel } from '../scripts/load-model.ts';

// A part that only a pin with friction carries, by its round hole, goes round with the pin where the pin
// sits on a driven shaft (see src/inference/drivenPins.ts).
describe('heldOnShafts', () => {
  // The frame (part 0); a shaft (part 1) that turns in it along z, with the pin (part 2) and an 8 tooth
  // gear (part 3) fixed to it; a propeller (part 4) on the pin; and a second gear (part 5), beside the
  // first, that turns in the frame.
  const at = (x: number, y: number, z: number) => new Vector3(x, y, z);
  const join = (male: number, female: number, kind: Connection['kind'], z = 0, x = 0): Connection => ({ male, female, kind, from: at(x, 0, z), to: at(x, 0, z + 20) });
  const gear = (part: number, x: number) => ({ part, gender: 'M', caps: '', start: at(x, 0, 30), dir: at(0, 0, 1), secs: [{ shape: 'G', radius: 10, length: 20, teeth: 8 }] }) as unknown as WorldCylinder;
  const names = ['3701.dat', '3705.dat', '32054.dat', '3647.dat', '15790.dat', '3647.dat'];
  const connections = () => [join(1, 0, 'revolute'), join(1, 2, 'rigid', 40), join(1, 3, 'rigid', 30), join(2, 4, 'revolute', 60), join(5, 0, 'revolute', 0, 20)];
  const held = (change: { names?: string[]; connections?: Connection[]; cyls?: WorldCylinder[]; bodyOf?: number[]; frictionRigid?: boolean; freed?: number[] } = {}) => {
    const all = change.connections ?? connections();
    const pins = heldOnShafts(change.names ?? names, change.cyls ?? [gear(3, 0), gear(5, 20)], all, () => change.bodyOf ?? [0, 1, 1, 1, 2, 3], change.frictionRigid ?? true, new Set(change.freed));
    return { pins, fit: all.find((c) => c.male === 2 && c.female === 4)! };
  };

  it('holds the part to the pin', () => {
    const { pins, fit } = held();
    expect(pins).toEqual([2]);
    expect(fit).toMatchObject({ kind: 'rigid', held: true });
  });
  it('lets it turn stiffly on a pin that is freed, or where no friction pin holds', () => {
    expect(held({ freed: [2] }).fit).toMatchObject({ kind: 'revolute', stiff: true, freed: true });
    expect(held({ frictionRigid: false }).fit).toMatchObject({ kind: 'revolute', stiff: true });
  });
  const leaves = (why: string, change: Parameters<typeof held>[0]) =>
    it(`leaves it ${why}`, () => {
      const { pins, fit } = held(change);
      expect(pins).toEqual([]);
      expect(fit.kind).toBe('revolute');
      expect(fit.stiff).toBeUndefined();
    });
  leaves('on a pin without friction', { names: names.map((n, i) => (i === 2 ? '3673.dat' : n)) });
  leaves('where something else joins it too', { connections: [...connections(), join(4, 0, 'ball', 60)] });
  leaves('on a pin of the frame', { bodyOf: [0, 0, 0, 0, 1, 2] });
  leaves('where no gear drives the shaft', { cyls: [gear(3, 0)] });
  leaves('where the gear that meshes is on another line than the pin', { cyls: [gear(3, 40), gear(5, 60)] });
  leaves('where the shaft turns on another line than the pin', { connections: [join(1, 0, 'revolute', 0, 40), ...connections().slice(1)] });

  // The rear propeller turned on its pin, and the engine and the main rotor's shaft stood still.
  const file = existsSync('omr') ? readdirSync('omr').find((f) => f.startsWith('42057-1 ') && f.endsWith('.mpd')) : undefined;
  it.skipIf(!existsSync('ldraw/parts') || !file)("turns the 42057's engine and main rotor from its rear propeller", async () => {
    const { mech, kin, parts } = await loadModel(`omr/${file}`, true);
    const [propeller, engine, rotor] = [163, 113, 73];
    expect([propeller, engine, rotor].map((p) => parts[p].name.replace(/^.* - /, ''))).toEqual(['15790.dat', '32209.dat', '2854.dat']);
    const turned = kin.turnJoint(kin.parentLink(mech.bodyOf[propeller])!.joint, 1);
    expect(turned).toBeCloseTo(1, 6);
    for (const p of [engine, rotor]) {
      const e = kin.poses[mech.bodyOf[p]].elements;
      expect(Math.acos((e[0] + e[5] + e[10] - 1) / 2)).toBeCloseTo(0.6, 3);
    }
  });
});
