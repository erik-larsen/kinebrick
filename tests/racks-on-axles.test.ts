import { existsSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { Connection } from '../src/mechanism.ts';
import { racksOnAxles } from '../src/inference/racks.ts';
import type { WorldCylinder } from '../src/inference/shared.ts';
import { Kinematics } from '../src/kinematics.ts';
import { loadModel } from '../scripts/load-model.ts';

// A rack that hangs on an axle along its own length slides on it as well as turning (racksOnAxles),
// as the 8466 4x4 Off-Roader's steering rack does; a rack that anything else holds gains no slide.

// The parts: 0 the rack, along x; 1 the axle it hangs on, 200 LDU long; 2 and 3 its two holders in
// the frame, 20 LDU wide; 4 and 5 the rack's own arms at the axle's ends; 6 the gear on the rack;
// 7 a link; 8 another part of the frame. Bodies: 0 the frame, 1 the rack's, 2 the gear, 3 the link.
const roles = ['rack', 'axle', 'structure', 'structure', 'structure', 'structure', 'gear', 'structure', 'structure'];
const bodyOf = [1, 1, 0, 0, 1, 1, 2, 3, 0];
const X = new Vector3(1, 0, 0);
const along = (part: number, gender: 'M' | 'F', from: number, to: number): WorldCylinder => ({ part, gender, caps: 'none', start: new Vector3(from, 0, 0), dir: X.clone(), secs: [{ shape: gender === 'M' ? 'A' : 'R', radius: 6, length: to - from }] }) as WorldCylinder;
const rack = { part: 0, gender: 'M', caps: 'none', start: new Vector3(-72, -60, 0), dir: X.clone(), secs: [{ shape: 'G', radius: 0, length: 144, width: 20, teeth: 18, rack: true }], face: new Vector3(0, -1, 0) } as unknown as WorldCylinder;
const gear = (up: number) => ({ part: 6, gender: 'M', caps: 'none', start: new Vector3(0, -60 - up, -10), dir: new Vector3(0, 0, 1), secs: [{ shape: 'G', radius: 10, length: 20, teeth: 8 }] }) as unknown as WorldCylinder;
const cyls = (up = 10) => [rack, along(1, 'M', -100, 100), along(2, 'F', -60, -40), along(3, 'F', 40, 60), along(4, 'F', -100, -80), along(5, 'F', 85, 100), gear(up)];
const turning = (male: number, female: number, from: [number, number, number], to: [number, number, number]): Connection => ({ male, female, kind: 'revolute', from: new Vector3(...from), to: new Vector3(...to) });
const holders = () => [turning(1, 2, [-58, 0, 0], [-42, 0, 0]), turning(1, 3, [42, 0, 0], [58, 0, 0])];
const ball = (female: number): Connection => ({ male: 0, female, kind: 'ball', from: new Vector3(110, 60, 0), to: new Vector3(110, 60, 0) });
const kinds = (connections: Connection[], up = 10, names = roles) => {
  racksOnAxles(names, cyls(up), connections, bodyOf);
  return connections.map((c) => c.kind);
};

describe('a rack on an axle along its own length', () => {
  it('slides on it and turns on it, as far as its neighbours on the axle leave room', () => {
    const connections = [...holders(), ball(7)];
    expect(kinds(connections)).toEqual(['slide', 'slide', 'ball']);
    expect(connections.map((c) => c.turns)).toEqual([true, true, undefined]);
    // The arms end 20 LDU from the holder at -60 and 25 from the one at 60: the rack goes 20 LDU
    // forward along x, until the arm at -80 meets its holder, and 25 back. Said once, for the one line.
    expect(connections[0].extents).toEqual({ male: [0, 0], female: [-25, 20], overlap: 0 });
    expect(connections[1].extents).toBeUndefined();
  });

  it('gains no slide where something else holds it', () => {
    // A hinge across the axle, on the frame.
    expect(kinds([...holders(), turning(0, 8, [0, 30, -10], [0, 30, 10])])).toEqual(['revolute', 'revolute', 'revolute']);
    // A second axle beside the first.
    expect(kinds([...holders(), turning(1, 8, [-10, 40, 0], [10, 40, 0])])).toEqual(['revolute', 'revolute', 'revolute']);
    // A hinge on a link of another body, on the axle's own line.
    expect(kinds([...holders(), turning(1, 7, [-10, 0, 0], [10, 0, 0])])).toEqual(['revolute', 'revolute', 'revolute']);
    // A ball straight to the frame.
    expect(kinds([...holders(), ball(8)])).toEqual(['revolute', 'revolute', 'ball']);
    // A pin, or an axle in a friction pin's grip, not an axle free in its holes.
    expect(kinds(holders(), 10, roles.map((r, i) => (i === 1 ? 'pin' : r)))).toEqual(['revolute', 'revolute']);
    expect(kinds(holders().map((c) => ({ ...c, stiff: true })))).toEqual(['revolute', 'revolute']);
  });

  it('gains no slide with no gear on its teeth', () => {
    expect(kinds(holders(), 25)).toEqual(['revolute', 'revolute']);
  });

  const truck = 'omr/8466-1 4 X 4 Off-Roader.mpd';
  it.skipIf(!existsSync(truck) || !existsSync('ldraw/parts'))("8466: the roof knob's gear slides the steering rack along its axle, and the front hubs turn", async () => {
    const { parts, mech } = await loadModel(truck, true);
    expect(parts[705].name).toBe('6592.dat');
    const body = mech.bodyOf[705];
    const slides = mech.joints.flatMap((j, k) => (j.kind === 'slide' && (j.bodyA === body || j.bodyB === body) ? [k] : []));
    expect(slides).toHaveLength(1);
    expect(mech.joints[slides[0]].turns).toBe(true);
    expect(mech.joints[slides[0]].range!.map((x) => Math.round(x))).toEqual([-20, 20]);
    // Its four 8 tooth gears.
    const rackGear = mech.gears.findIndex((g) => g.part === 705);
    expect(mech.meshes.filter((m) => m.gearB === rackGear).map((m) => mech.gears[m.gearA].part).sort((a, b) => a - b)).toEqual([716, 717, 718, 721]);
    // 0.1 rad of a gear 10 LDU in pitch radius: 1 LDU of rack.
    const kin = new Kinematics(mech, { lifted: true });
    kin.turnJoint(kin.parentLink(mech.bodyOf[717])!.joint, 0.1, () => kin.atLimit() === null);
    expect(Math.abs(kin.slideOffset(slides[0]))).toBeCloseTo(1, 1);
    const turned = (part: number) => Math.acos(Math.min(1, (kin.poses[mech.bodyOf[part]].elements[0] + kin.poses[mech.bodyOf[part]].elements[5] + kin.poses[mech.bodyOf[part]].elements[10] - 1) / 2));
    expect(turned(657)).toBeGreaterThan(0.01);
    expect(turned(673)).toBeGreaterThan(0.01);
    // It goes on past the end of its outer gears' teeth, 2 LDU along (see Kinematics.atLimit).
    kin.turnJoint(kin.parentLink(mech.bodyOf[717])!.joint, 0.4, () => kin.atLimit() === null);
    expect(Math.abs(kin.slideOffset(slides[0]))).toBeCloseTo(5, 1);
  }, 240000);
});
