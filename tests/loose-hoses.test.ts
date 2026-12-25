// The pieces a hose may be drawn of, one by one with no path to bend them along (the 42000's
// exhausts): flexible, so with no collision shape, as a whole hose drawn as one part (see isFlexible).
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { libraryConnections, markFlexible } from '../src/connections.ts';

const library = libraryConnections(JSON.parse(readFileSync('data/library-connections.json', 'utf-8')));

test("a hose's loose pieces are flexible, under the library's old and new numbers", () => {
  const names = ['79.dat', '80.dat', '71944k01.dat', '71944k02.dat', '76.dat', '77.dat', '755.dat', '71505.dat'];
  const parts: { name: string; flexible?: boolean }[] = names.map((name) => ({ name }));
  expect(markFlexible(parts, library).filter((p) => p.flexible).map((p) => p.name)).toEqual(names);
});

test('a piece on a path is left to the path, and what a hose is joined to stays solid', () => {
  // 72504 is a 2 long ribbed hose, 3705 an axle, 2900 a cable's connector, 4209a a hose reel.
  const parts: { name: string; path?: unknown; flexible?: boolean }[] = [{ name: '80.dat', path: {} }, { name: '72504.dat' }, { name: '3705.dat' }, { name: '2900.dat' }, { name: '4209a.dat' }];
  expect(markFlexible(parts, library).filter((p) => p.flexible)).toEqual([]);
});
