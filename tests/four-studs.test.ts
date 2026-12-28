import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { Matrix4 } from 'three';
import { describe, expect, it } from 'vitest';
import { libraryConnections, normalizePartName } from '../src/connections.ts';
import { worldCylinders } from '../src/inference/shared.ts';
import { bushesOnFourStuds, onFourStuds } from '../src/inference/studs.ts';
import type { PlacedPart } from '../src/ldr.ts';
import { readParts } from '../scripts/load-model.ts';

const table = libraryConnections(JSON.parse(readFileSync('data/library-connections.json', 'utf-8')));
const placed = (name: string, matrix: Matrix4): PlacedPart => ({ name, color: 16, matrix }) as PlacedPart;
// A connector (3651) standing on its bush end between four studs of a plate with holes (3709b), its foot at
// y = 0, the plate's top `below` it and sloped by `degrees` along its length.
const held = (below: number, degrees: number) => {
  const connector = placed('3651.dat', new Matrix4().makeRotationX(-Math.PI / 2).setPosition(0, -10, 0));
  const plate = placed('3709b.dat', new Matrix4().makeRotationZ((degrees * Math.PI) / 180).setPosition(0, below, 0));
  return onFourStuds(worldCylinders([connector, plate], table)).map((c) => [c.male, c.female]);
};

describe('a round foot between four studs', () => {
  it('is held by them', () => expect(held(0, 0)).toEqual([[1, 0]]));
  it('is held on a plate that slopes by half a degree, 0.6 LDU low at two of the studs (the 8868\'s horns)', () => expect(held(0.5, 0.5)).toEqual([[1, 0]]));
  it('is not held 1.5 LDU above the plate', () => expect(held(1.5, 0)).toEqual([]));
});

// The level's allowance is 1 LDU for the 8868's two horns alone. Another set's part that comes to be held
// only because of it is named here, to be looked at. (Every bush is asked, also one held otherwise.)
describe('the four studs allowed 1 LDU off the level', () => {
  // The OMR's files and the LDraw library are not in the repository; where they are, all must be read (`read`).
  it.skipIf(!existsSync('omr') || !existsSync('ldraw/parts'))("hold the 8868's two horns and nothing else that 0.5 LDU does not", () => {
    const roleOf: Record<string, string> = JSON.parse(readFileSync('data/roles.json', 'utf-8'));
    const more: string[] = [];
    let read = 0;
    for (const file of readdirSync('data/sets').filter((f) => f.endsWith('.json'))) {
      const model: string | undefined = JSON.parse(readFileSync(`data/sets/${file}`, 'utf-8')).curated?.model;
      if (!model || !existsSync(model)) continue;
      const { parts, table: own } = readParts(model, model.startsWith('omr/'));
      const cyls = worldCylinders(parts, own).filter((c) => !parts[c.part].removed);
      const roles = parts.map((p) => roleOf[normalizePartName(p.name)] ?? '');
      const pairs = (within: number) => new Set([...onFourStuds(cyls, within), ...bushesOnFourStuds(roles, cyls, [], within)].map((c) => `p${c.female} ${parts[c.female].name} on p${c.male} ${parts[c.male].name}`));
      const close = pairs(0.5);
      for (const pair of pairs(1)) if (!close.has(pair)) more.push(`${file.slice(0, -5)}: ${pair}`);
      read++;
    }
    expect(read).toBeGreaterThan(180);
    expect(more).toEqual(['8868-1: p3327 3651.dat on p3254 3709b.dat', '8868-1: p3334 3651.dat on p3253 3709b.dat']);
  }, 600000);
});
