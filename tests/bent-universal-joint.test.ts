import { existsSync, readFileSync } from 'node:fs';
import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import type { ConnectionTable } from '../src/connections.ts';
import { parseLdr } from '../src/ldr.ts';
import { inferMechanism, meshesChanged } from '../src/mechanism.ts';

const table: ConnectionTable = JSON.parse(readFileSync('data/connections.json', 'utf-8'));
const roles: Record<string, string> = JSON.parse(readFileSync('data/roles.json', 'utf-8'));

// A part's line in a model file.
const line = (name: string, m: Matrix4) => {
  const e = m.elements;
  return `1 7 ${[e[12], e[13], e[14], e[0], e[4], e[8], e[1], e[5], e[9], e[2], e[6], e[10]].map((v) => v.toFixed(6)).join(' ')} ${name}`;
};
// A universal joint with its cross at the origin: one end along z, the other straight on from it and
// then turned `bend` degrees about the first end's arm (x), its fork's centre `off` LDU from the cross.
// The cross stands square to the first end, as Kinebrick moves it.
const joint = (cross: string, end: string, forkZ: number, bend: number, off = 0) => {
  const fork = new Matrix4().makeTranslation(0, 0, -forkZ);
  const first = fork.clone();
  const second = new Matrix4().makeTranslation(0, off, 0).multiply(new Matrix4().makeRotationX(Math.PI + (bend * Math.PI) / 180)).multiply(new Matrix4().makeRotationZ(Math.PI / 2)).multiply(fork);
  return inferMechanism(parseLdr(['0 joint', line(cross, new Matrix4()), line(end, first), line(end, second)].join('\n')), table, roles);
};

describe.each([
  ['the newer', '62519.dat', '62520.dat', 0],
  ['the older', '3326b.dat', '3712.dat', -30],
  ['the older, first type', '3326a.dat', '3712.dat', -30],
])('%s universal joint (%s between two %s) couples its ends', (_, cross, end, forkZ) => {
  it('straight', () => expect(joint(cross, end, forkZ, 0).couplings).toHaveLength(1));
  it.each([5, 25, 40])('bent %i degrees, one arm of its cross out of the pin hole', (bend) => {
    const { couplings } = joint(cross, end, forkZ, bend);
    expect(couplings).toHaveLength(1);
    expect(couplings[0].center.distanceTo(new Vector3())).toBeLessThan(1e-4);
  });
  it('but not where an end stands 5 LDU away from the cross', () => expect(joint(cross, end, forkZ, 25, 5).couplings).toHaveLength(0));
});

// The 8275's ripper is driven through such a joint. Read afresh with the ripper a little lowered, the
// motor's gear still turns the worm behind the joint.
const FILE = 'omr/8275-1 Motorized Bulldozer.mpd';
describe.skipIf(!existsSync(FILE) || !existsSync('ldraw/parts'))("the 8275's ripper, read afresh once it has moved", () => {
  it('is still driven by its motor', async () => {
    const { parts, mech, kin, read } = await loadModel(FILE, true);
    const [gear, worm] = [1247, 2943];
    kin.turnJoint(kin.parentLink(mech.bodyOf[gear])!.joint, 0.5);
    const poses = kin.unsettledPoses();
    const moved = parts.map((p, i) => ({ ...p, matrix: poses[mech.bodyOf[i]].clone().multiply(p.matrix) }));
    const afresh = read(moved);
    expect(afresh.mech.couplings).toHaveLength(mech.couplings.length);
    const before = afresh.kin.poses[afresh.mech.bodyOf[worm]].clone();
    afresh.kin.turnJoint(afresh.kin.parentLink(afresh.mech.bodyOf[gear])!.joint, 1);
    const turned = new Vector3().setFromMatrixColumn(before, 1).angleTo(new Vector3().setFromMatrixColumn(afresh.kin.poses[afresh.mech.bodyOf[worm]], 1));
    expect(turned).toBeGreaterThan(0.2);
  }, 120_000);
});

// The viewer reads a model where it stands once gears come into mesh in a drag. The 952's steering column
// has such a joint, and its harrow, lowered by the hitch's lever, meets the power take-off.
const TRACTOR = 'models/952-Tractor.mpd';
describe.skipIf(!existsSync(TRACTOR) || !existsSync('ldraw/parts'))("the 952's steering, its harrow lowered once it was turned", () => {
  it('still turns the front wheels', async () => {
    const { parts, mech, kin, read } = await loadModel(TRACTOR, false);
    const [steering, lever, frontWheel] = [68, 235, 247];
    const wheelTurned = (m: typeof mech, k: typeof kin, by: number) => {
      const before = k.poses[m.bodyOf[frontWheel]].clone();
      k.turnJoint(k.parentLink(m.bodyOf[steering])!.joint, by);
      return new Vector3().setFromMatrixColumn(before, 0).angleTo(new Vector3().setFromMatrixColumn(k.poses[m.bodyOf[frontWheel]], 0));
    };
    expect(wheelTurned(mech, kin, 0.8)).toBeGreaterThan(0.1);
    kin.turnJoint(kin.parentLink(mech.bodyOf[lever])!.joint, -1.39);
    expect(meshesChanged(mech, kin.poses)).toBe(true);
    const back = kin.poses[0].clone().invert();
    const afresh = read(parts.map((p, i) => ({ ...p, matrix: back.clone().multiply(kin.poses[mech.bodyOf[i]]).multiply(p.matrix) })));
    expect(wheelTurned(afresh.mech, afresh.kin, -0.8)).toBeGreaterThan(0.1);
  }, 120_000);
});
