// The connection table of the sets packed from the OMR's own files (decision 739's item 4): the
// whole library's table (data/library-connections.json) cut down to the parts their readings look
// up, written by scripts/pack-models.ts to packed/omr-connections.json, which the viewer reads such
// a set with (FROM_OMR in src/main.ts) in place of the whole table, 6.9 MB.
//
// What a reading looks up is recorded, not reasoned out: each packed OMR model is read as the viewer
// reads it (readPacked) with the whole table's parts behind a Proxy that notes every name asked for,
// and the cut keeps those (a lookup may go through another name than a part the model places: a
// part's pieces, "42078 - 209b.dat" read as 209b.dat). The rest of the table (stickers, slides,
// tracks, grooves, reductions, shocks, flexible parts: 49 KB) is kept whole. tests/omr-table.test.ts
// checks each reading with the cut table against the reading with the whole one.

import { existsSync, readFileSync } from 'node:fs';
import { collisionKey, keptFileName, keptTouching, packedFileName } from '../src/collisions.ts';
import { type ConnectionTable, type LibraryTable, libraryConnections, markFlexible } from '../src/connections.ts';
import { parseModel } from '../src/ldr.ts';
import { inferMechanism, type Mechanism } from '../src/mechanism.ts';
import { pinsKey } from '../src/pinsKey.ts';
import { pivotsKey } from '../src/pivotsKey.ts';

export const OMR_TABLE = 'packed/omr-connections.json';

type Packed = Record<string, { primitives: string[]; pieces: Record<string, string[]> }>;

// A packed OMR model read as the viewer reads it on opening (src/main.ts, the FROM_OMR way): its
// corrected file (packed/omr/<model>.mpd, named by packedFileName), its primitives and pieces (packed/models.json), the
// table's flexible parts, the kept pivots and the kept first collision pass where their keys match
// (data/pivots, data/collisions), and nothing freed. Its mechanism, and the kept pivots' and press
// pins' keys, which are made from the table.
export async function readPacked(model: string, table: ConnectionTable, roles: Record<string, string>, packed: Packed): Promise<{ mech: Mechanism; pivots: string; pins: string }> {
  const text = readFileSync(`packed/omr/${packedFileName(model)}.mpd`, 'utf-8');
  const { primitives, pieces } = packed[model];
  const primitiveSet = new Set(primitives);
  const { parts, paths } = parseModel(text, (name) => primitiveSet.has(name), (name) => pieces[name] ?? null);
  markFlexible(parts, table);
  const pivots = pivotsKey(parts, table, roles);
  const pins = pinsKey(parts, table, roles);
  const kept = (dir: string) => {
    const file = `data/${dir}/${keptFileName(model)}.json`;
    return existsSync(file) ? JSON.parse(readFileSync(file, 'utf-8')) : null;
  };
  const keptPins = kept('pivots');
  const pass = kept('collisions');
  const release = existsSync('data/collisions/library.json') ? JSON.parse(readFileSync('data/collisions/library.json', 'utf-8')).release : '';
  const touching = pass && pass.key === (await collisionKey(parts, release ?? '')) ? keptTouching(pass.near) : null;
  const mech = inferMechanism(parts, table, roles, paths, new Set(), false, keptPins && keptPins.key === pivots ? keptPins.pins : null, new Set(), touching);
  return { mech, pivots, pins };
}

// The whole table with its parts behind a Proxy that adds each name asked for to `asked`. A walk
// over all the parts (Object.keys, for…in) is refused: what it looks at can't be cut.
export function recording(table: ConnectionTable, asked: Set<string>): ConnectionTable {
  const parts = new Proxy(table.parts, {
    get: (target, name, receiver) => {
      if (typeof name === 'string') asked.add(name);
      return Reflect.get(target, name, receiver);
    },
    has: (target, name) => {
      if (typeof name === 'string') asked.add(name);
      return Reflect.has(target, name);
    },
    getOwnPropertyDescriptor: (target, name) => {
      if (typeof name === 'string') asked.add(name);
      return Reflect.getOwnPropertyDescriptor(target, name);
    },
    ownKeys: () => {
      throw new Error("a reading walked over every part in the table: the OMR sets' table can't be cut");
    },
  });
  return { ...table, parts };
}

// The library's table with only the parts named in `keep` (that it has), its cylinders numbered
// afresh; the rest as it is.
export function cutLibrary(library: LibraryTable, keep: Iterable<string>): LibraryTable {
  const cylinders: LibraryTable['cylinders'] = [];
  const renumbered = new Map<number, number>();
  const parts: LibraryTable['parts'] = {};
  for (const name of [...new Set(keep)].sort()) {
    const indices = library.parts[name];
    if (!indices) continue;
    parts[name] = indices.map((i) => {
      if (!renumbered.has(i)) renumbered.set(i, cylinders.push(library.cylinders[i]) - 1);
      return renumbered.get(i)!;
    });
  }
  return { ...library, cylinders, parts };
}

// The names the packed OMR models' readings look up in the whole table, and the parts each model
// places (normalised as the table names them), so that the table holds every part of every packed
// model whether a reading asked for it or not.
export async function omrTable(library: LibraryTable, models: string[], roles: Record<string, string>, packed: Packed): Promise<LibraryTable> {
  const whole = libraryConnections(library);
  const asked = new Set<string>();
  for (const model of models) {
    await readPacked(model, recording(whole, asked), roles, packed);
    for (const name of partsOf(model, packed)) asked.add(name);
  }
  return cutLibrary(library, asked);
}

// The parts a packed OMR model places, as the reading names them (pieces included).
export function partsOf(model: string, packed: Packed): string[] {
  const text = readFileSync(`packed/omr/${packedFileName(model)}.mpd`, 'utf-8');
  const { primitives, pieces } = packed[model];
  const primitiveSet = new Set(primitives);
  return [...new Set(parseModel(text, (name) => primitiveSet.has(name), (name) => pieces[name] ?? null).parts.map((p) => p.name))];
}

// The table as written, laid out as data/library-connections.json is (scripts/build-connections.ts):
// a cylinder a line, a part a line.
export function tableText(library: LibraryTable): string {
  const { about, cylinders, parts, ...rest } = library;
  let text = '{\n  "about": ' + JSON.stringify(about) + ',\n  "cylinders": [';
  text += cylinders.map((c) => '\n    ' + JSON.stringify(c)).join(',');
  text += '\n  ],\n  "parts": {' + Object.entries(parts).map(([name, indices]) => '\n    ' + JSON.stringify(name) + ': ' + JSON.stringify(indices)).join(',') + '\n  }';
  for (const [key, value] of Object.entries(rest)) text += ',\n  ' + JSON.stringify(key) + ': ' + JSON.stringify(value);
  return text + '\n}\n';
}
