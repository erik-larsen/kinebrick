import { readFileSync } from 'node:fs';
import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { libraryConnections } from '../src/connections.ts';
import { findConnections } from '../src/inference/fits.ts';
import { ALIGN_TOLERANCE, LOOSE_ALIGN_TOLERANCE, worldCylinders } from '../src/inference/shared.ts';
import { parseModel } from '../src/ldr.ts';

// A fit built exactly on a tolerance's edge holds whatever the model's turn (decision 605; see
// TOLERANCE_EDGE): a plate set ALIGN_TOLERANCE, or LOOSE_ALIGN_TOLERANCE, off its base's stud grid
// reads the same connections as built and turned by odd angles about a tilted axis.
const table = libraryConnections(JSON.parse(readFileSync('data/library-connections.json', 'utf-8')));
const plates = (off: number, turn: Matrix4) => {
  const e = turn.elements;
  // The two plates in a submodel, the submodel placed turned (LDraw's row order: a b c / d e f / g h i).
  const rot = [e[0], e[4], e[8], e[1], e[5], e[9], e[2], e[6], e[10]].map((x) => x.toFixed(9)).join(' ');
  return ['0 FILE main.ldr', `1 16 0 0 0 ${rot} pair.ldr`, '0 FILE pair.ldr', '1 4 0 0 0 1 0 0 0 1 0 0 0 1 3020.dat', `1 1 ${off} -8 0 1 0 0 0 1 0 0 0 1 3020.dat`].join('\n');
};
const read = (off: number, turn: Matrix4, align: number) => {
  const cyls = worldCylinders(parseModel(plates(off, turn)).parts, table);
  return findConnections(cyls, true, new Set(), align).map((c) => `${c.male}-${c.female} ${c.kind}`).sort();
};
describe('a fit on the edge of a tolerance', () => {
  for (const [label, off, align] of [['ALIGN_TOLERANCE', ALIGN_TOLERANCE, ALIGN_TOLERANCE], ['LOOSE_ALIGN_TOLERANCE', LOOSE_ALIGN_TOLERANCE, LOOSE_ALIGN_TOLERANCE]] as const) {
    it(`reads the same connections turned by odd angles: a plate ${label} off its base's grid`, () => {
      const asBuilt = read(off, new Matrix4(), align);
      expect(asBuilt.length).toBeGreaterThan(0);
      const axis = new Vector3(0.3, 1, 0.2).normalize();
      for (let k = 1; k <= 360; k++) expect(read(off, new Matrix4().makeRotationAxis(axis, (k * 1.03 * Math.PI) / 180), align), `turned ${(k * 1.03).toFixed(2)} degrees`).toEqual(asBuilt);
    });
  }
});
