// The connection table of the sets packed from the OMR's files (packed/omr-connections.json, see
// scripts/omr-table.ts): the viewer reads each such set with it in place of the whole library's
// table, so each must read the same with it as with the whole (decision 739's item 4). Read as the
// viewer reads them on opening (readPacked); skipped where the packed files or the whole table are
// missing.

import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { libraryConnections, type LibraryTable } from '../src/connections.ts';
import { modelName } from '../scripts/green.ts';
import { OMR_TABLE, omrTable, partsOf, readPacked, tableText } from '../scripts/omr-table.ts';

const ready = existsSync(OMR_TABLE) && existsSync('data/library-connections.json') && existsSync('packed/models.json') && existsSync('data/packed-omr.json');

describe.skipIf(!ready)("the OMR sets' connection table", () => {
  const read = (file: string) => JSON.parse(readFileSync(file, 'utf-8'));
  const library: LibraryTable = ready ? read('data/library-connections.json') : ({} as LibraryTable);
  const cut: LibraryTable = ready ? read(OMR_TABLE) : ({} as LibraryTable);
  const roles: Record<string, string> = ready ? read('data/roles.json') : {};
  const packed = ready ? read('packed/models.json') : {};
  const models: string[] = ready ? (read('data/packed-omr.json') as string[]).map(modelName) : [];

  it('reads every packed OMR model as the whole table does: its mechanism, and the keys of its kept pivots and press pins', async () => {
    const whole = libraryConnections(library);
    const small = libraryConnections(cut);
    for (const model of models) {
      const [a, b] = [await readPacked(model, whole, roles, packed), await readPacked(model, small, roles, packed)];
      expect([model, b.pivots, b.pins]).toEqual([model, a.pivots, a.pins]);
      expect(b.mech, model).toEqual(a.mech);
    }
  }, 300_000);

  it('holds every part of every model in data/packed-omr.json that the whole table has, as the whole has it', () => {
    const lost: string[] = [];
    for (const model of models) {
      for (const name of partsOf(model, packed)) {
        if (!library.parts[name]) continue;
        const cylinders = (t: LibraryTable) => (t.parts[name] ?? []).map((i) => t.cylinders[i]);
        if (JSON.stringify(cylinders(cut)) !== JSON.stringify(cylinders(library))) lost.push(`${model}: ${name}`);
      }
    }
    expect(lost).toEqual([]);
  });

  it('is as npm run pack writes it from the packed models and the whole table now', async () => {
    expect(readFileSync(OMR_TABLE, 'utf-8') === tableText(await omrTable(library, models, roles, packed))).toBe(true);
  }, 300_000);
});
