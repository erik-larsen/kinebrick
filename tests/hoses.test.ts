import { existsSync, readFileSync } from 'node:fs';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { libraryConnections } from '../src/connections.ts';
import { bentLine, findHoses, Hoses, radiusAt } from '../src/hoses.ts';
import type { PlacedPart, PlacedPath } from '../src/ldr.ts';
import { carrierCylinders } from '../src/shapeCarrier.ts';

const placeOf = (m: Matrix4) => new Vector3().setFromMatrixPosition(m);
// The widest gap between the places of neighbouring pieces.
const widest = (places: Matrix4[]) => Math.max(...places.slice(1).map((m, k) => placeOf(m).distanceTo(placeOf(places[k]))));

// A tube of 41 pieces along z, from one beam with a hole to another 80 LDU away.
const table = libraryConnections(JSON.parse(readFileSync('data/library-connections.json', 'utf-8')));
const path = { looped: false, skin: '166.dat', points: [0, 80].map((z) => ({ circle: false, center: new Vector3(0, 0, z), axis: new Vector3(1, 0, 0), radius: 0, turn: 1 })) } as PlacedPath;
const at = (name: string, x: number, y: number, z: number, more = {}): PlacedPart => ({ name, color: 16, matrix: new Matrix4().makeTranslation(x, y, z), ...more });
const tube = (): PlacedPart[] => [at('32316.dat', 0, 0, 0), at('32316.dat', 0, 0, 80), ...Array.from({ length: 41 }, (_, k) => at('71533k03.dat', 0, 0, 2 * k, { path }))];

describe('a hose drawn in pieces bends between the parts that hold its ends (hoses.ts)', () => {
  // The first beam and the pieces to the middle in one body, the rest in the other, which moves by `by`.
  const set = () => {
    const parts = tube();
    const hoses = new Hoses(parts, carrierCylinders(parts, table), new Set());
    const bodyOf = parts.map((p, i) => (i === 1 || (i > 1 && placeOf(p.matrix).z > 40) ? 1 : 0));
    hoses.read(bodyOf);
    const drawn = parts.map((p) => p.matrix.clone());
    let draws = 0;
    const show = (by: Matrix4, all = new Matrix4()) => {
      const byBody = (i: number) => all.clone().multiply(bodyOf[i] ? by : new Matrix4()).multiply(parts[i].matrix);
      hoses.show(byBody, (i, m) => (draws++, drawn[i].copy(m)));
      parts.forEach((_, i) => hoses.bent.has(i) || drawn[i].copy(byBody(i)));
    };
    return { parts, hoses, drawn, show, draws: () => draws };
  };

  it('holds its ends in the beams', () => {
    expect(set().hoses.hoses.map((h) => h.ends)).toEqual([[0, 1]]);
  });

  it('is drawn with its bodies, to the last digit, while its ends stand as built, and again once they do', () => {
    const { parts, hoses, drawn, show, draws } = set();
    const all = new Matrix4().makeRotationY(0.4).setPosition(100, 20, -30);
    show(new Matrix4(), all);
    expect(draws()).toBe(0);
    parts.forEach((p, i) => expect(drawn[i].elements).toEqual(all.clone().multiply(p.matrix).elements));
    show(new Matrix4().makeTranslation(0, 15, -10));
    expect(hoses.bent.size).toBe(41);
    show(new Matrix4());
    expect(hoses.bent.size).toBe(0);
    parts.forEach((p, i) => expect(drawn[i].elements).toEqual(p.matrix.elements));
  });

  it.each([[0, 15, -10], [0, 0, -40], [30, 0, 5]])('stays in one piece with its second end moved by %d, %d, %d, each end where its beam has it', (x, y, z) => {
    const { parts, drawn, show } = set();
    const by = new Matrix4().makeTranslation(x, y, z);
    show(by);
    expect(widest(drawn.slice(2))).toBeLessThan(3);
    expect(placeOf(drawn[2]).distanceTo(placeOf(parts[2].matrix))).toBeLessThan(1e-6);
    expect(placeOf(drawn[42]).distanceTo(placeOf(by.clone().multiply(parts[42].matrix)))).toBeLessThan(1e-6);
  });

  // The 8110's and others: a straight stretch drawn as one long piece, from its own place along its y.
  it('keeps a long straight piece joined to those before and after it', () => {
    const parts = tube();
    const long = parts[22]; // at 40, and those from 10 on gone
    long.matrix.multiply(new Matrix4().makeRotationX(-Math.PI / 2)).scale(new Vector3(1, 30, 1));
    const kept = parts.filter((p, i) => i < 7 || i >= 22);
    const hoses = new Hoses(kept, carrierCylinders(kept, table), new Set());
    hoses.read(kept.map((_, i) => (i === 1 || i > 7 ? 1 : 0)));
    const drawn = kept.map((p) => p.matrix.clone());
    const by = new Matrix4().makeTranslation(0, 25, -15);
    hoses.show((i) => (i === 1 || i > 7 ? by : new Matrix4()).clone().multiply(kept[i].matrix), (i, m) => drawn[i].copy(m));
    const far = (m: Matrix4) => new Vector3(0, 1, 0).applyMatrix4(m);
    expect(far(kept[7].matrix).z).toBeCloseTo(10, 6);
    expect(far(drawn[7]).distanceTo(placeOf(drawn[6]))).toBeLessThan(3);
    expect(placeOf(drawn[7]).distanceTo(placeOf(drawn[8]))).toBeLessThan(3);
  });

  it('is not worked out or drawn again where nothing has moved since', () => {
    const { show, draws } = set();
    const by = new Matrix4().makeTranslation(0, 15, -10);
    show(by);
    expect(draws()).toBe(41);
    show(by);
    expect(draws()).toBe(41);
  });

  it('leaves alone a loop and the paths of the strings', () => {
    const parts = tube();
    const cylinders = carrierCylinders(parts, table);
    expect(findHoses(parts, cylinders, new Set([path]))).toEqual([]);
    const looped = { ...path, looped: true };
    expect(findHoses(parts.map((p) => (p.path ? { ...p, path: looped } : p)), cylinders, new Set())).toEqual([]);
  });

  // The 8012's legs: each joint turned about its axis as far as the check turned it, with all that is
  // beyond it. The right hip's hose came 80.8 LDU apart, the left's 60.2, the left ankle's 32.8.
  const droid = 'omr/8012-1 Super Battle Droid.mpd';
  it.skipIf(!existsSync(droid))("keeps the 8012 Super Battle Droid's hoses in one piece however its legs are posed", async () => {
    const model: any = await loadModel(droid, true);
    const { curated, generated } = JSON.parse(readFileSync('data/sets/8012-1.json', 'utf-8'));
    const [listed, found] = [curated.functions[5], generated.functions[5]];
    const numberOf = (ref: string) => Number(/^p(\d+)/.exec(ref)![1]);
    const { parts, mech } = model.read(model.parts, new Set<number>(found.freedFor.map((f: any) => numberOf(f.pin))));
    const hoses = new Hoses(parts, carrierCylinders(parts, model.table), new Set());
    hoses.read(mech.bodyOf);
    expect(hoses.hoses.length).toBeGreaterThanOrEqual(8);
    let apart = 0; // hoses that came apart, over all the poses
    listed.control.forEach((ref: string, c: number) => {
      const part = numberOf(ref);
      const against = Number(/against p(\d+)/.exec(listed.moves.find((m: string) => numberOf(m) === part))![1]);
      const [a, b] = [mech.bodyOf[part], mech.bodyOf[against]];
      const joint = mech.joints.find((j: any) => (j.bodyA === a && j.bodyB === b) || (j.bodyA === b && j.bodyB === a));
      const beyond = new Set([a]);
      for (let size = 0; size < beyond.size; ) {
        size = beyond.size;
        for (const j of mech.joints) for (const [u, v] of [[j.bodyA, j.bodyB], [j.bodyB, j.bodyA]]) if (j !== joint && beyond.has(u) && v !== b) beyond.add(v);
      }
      for (const angle of found.turned[c]) {
        const turn = new Quaternion().setFromAxisAngle(joint.to.clone().sub(joint.from).normalize(), angle);
        const by = new Matrix4().compose(joint.from.clone().sub(joint.from.clone().applyQuaternion(turn)), turn, new Vector3(1, 1, 1));
        const byBody = (i: number) => (beyond.has(mech.bodyOf[i]) ? by : new Matrix4()).clone().multiply(parts[i].matrix);
        const drawn = new Map<number, Matrix4>();
        hoses.show(byBody, (i, m) => drawn.set(i, m));
        for (const { pieces } of hoses.hoses) {
          if (widest(pieces.map(byBody)) > 10) apart++;
          // 1.8 to 2 LDU as built; the neck's ribbed hose, whose ribs are 5.5 apart, a quarter more.
          const most = Math.max(3, 1.25 * widest(pieces.map((i) => parts[i].matrix)));
          expect(widest(pieces.map((i) => (hoses.bent.has(i) ? drawn.get(i)! : byBody(i))))).toBeLessThan(most);
        }
        hoses.read(mech.bodyOf);
      }
    });
    expect(apart).toBeGreaterThanOrEqual(10);
  }, 60000);
});

// A cable's end that no hole holds rode on whatever stands beside it. The file has a cable in one submodel
// with its motor (or its receiver) and its plug: those hold it (24 December 2026).
describe('an electric cable', () => {
  const racer = 'omr/42065-1 RC Tracked Racer.mpd';
  it.skipIf(!existsSync(racer))("is held by its own motor and plug: the 42065's three", async () => {
    const model: any = await loadModel(racer, true);
    const { parts } = model.read(model.parts, new Set<number>());
    const cables = findHoses(parts, carrierCylinders(parts, model.table), new Set()).filter((h) => parts[h.pieces[0]].name === 'u9190.dat');
    expect(cables.map((h) => h.ends.map((i) => `p${i} ${parts[i].name}`))).toEqual([
      ['p133 58120.dat', 'p134 58124c01.dat'],
      ['p290 58120.dat', 'p291 58124c01.dat'],
      ['p414 58123.dat', 'p415 58124c01.dat'],
    ]);
  }, 60000);

  // Their ends at a motor lie in or near a hole of another part, on another body, which took them along: the
  // 42070's p593 in one of a connecting rod of the engine (25 December 2026).
  it.each([
    ['42066-1 Air Race Jet', [['p22 58120.dat', 'p23 58124c01.dat']]],
    ['42070-1 6x6 All Terrain Tow Truck', [
      ['p185 58120.dat', 'p186 58124c01.dat'],
      ['p593 58121.dat', 'p594 58124c01.dat'],
      ['p1594 58123.dat', 'p1595 58124c01.dat'],
    ]],
    ['42080-1 Forest Machine', [['p654 99499.dat', 'p655 58124c01.dat']]],
    ['42099-1 4x4 X-treme Off-Roader', [
      ['p138 42099 - 22172.dat', 'p139 42099 - 23816c02.dat'],
      ['p629 42099 - 22172.dat', 'p630 42099 - 23816c02.dat'],
      ['p891 42099 - 22169.dat', 'p892 42099 - 23816c02.dat'],
    ]],
  ])("is held by them also where an end lies in another part's hole: the %s", async (set, ends) => {
    const file = `omr/${set}.mpd`;
    if (!existsSync(file)) return;
    const model: any = await loadModel(file, true);
    const { parts } = model.read(model.parts, new Set<number>());
    const cables = findHoses(parts, carrierCylinders(parts, model.table), new Set()).filter((h) => ['u9190.dat', 'u9218.dat'].includes(parts[h.pieces[0]].name));
    expect(cables.map((h) => h.ends.map((i) => `p${i} ${parts[i].name}`))).toEqual(ends);
  }, 60000);
});

describe('a hose bent too tightly', () => {
  it('is drawn in to the tightest bend its kind is drawn with, and shorter', () => {
    const parts = tube();
    const [hose] = findHoses(parts, carrierCylinders(parts, table), new Set());
    // Its second end beside the first, 20 LDU away, and pointing back the way it came.
    const by = new Matrix4().makeRotationX(Math.PI).setPosition(0, 20, 80);
    const { line } = bentLine(hose, by);
    const tightest = Math.min(...line.slice(1, -1).map((p, k) => radiusAt(line[k], p, line[k + 2])));
    expect(tightest).toBeGreaterThan(0.9 * hose.least);
  });
});
