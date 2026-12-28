import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { UNREAD_FRICTION } from '../src/inference/pins.ts';

// A pin holds by friction where its shape has friction ribs: the LDraw library draws them with the
// primitives confric and confricrib. We say which parts hold in two lists written by hand, the role "friction pin" in
// data/roles.json and UNREAD_FRICTION in src/inference/pins.ts, and a part on neither turns freely
// unnoticed, as the long pin 87082 did in 71 sets (26 December 2026). So this reads the shapes of all
// parts that the sets place, and names those drawn with ribs that neither list has.
// Needs omr/ and the library in ldraw/.
const ready = existsSync('omr') && existsSync('ldraw/parts');
const roles = JSON.parse(readFileSync('data/roles.json', 'utf-8')) as Record<string, string>;

// The files a model or part file places, in lower case.
const placed = (text: string) => [...text.matchAll(/^\s*1(?:\s+\S+){13}\s+(.+?)\s*$/gm)].map((m) => m[1].toLowerCase().replaceAll('\\', '/'));

const known = new Map<string, boolean>();
function hasRibs(name: string): boolean {
  if (name.startsWith('confric')) return true;
  const before = known.get(name);
  if (before !== undefined) return before;
  known.set(name, false);
  const file = [`ldraw/parts/${name}`, `ldraw/p/${name}`].find((f) => existsSync(f));
  const ribs = file !== undefined && placed(readFileSync(file, 'utf-8')).some(hasRibs);
  known.set(name, ribs);
  return ribs;
}

describe('the lists of pins with friction', () => {
  it.skipIf(!ready)('hold every part of our sets that is drawn with friction ribs', () => {
    const parts = new Set<string>();
    for (const file of readdirSync('data/sets')) {
      if (!file.endsWith('.json')) continue;
      const model = JSON.parse(readFileSync(`data/sets/${file}`, 'utf-8')).curated.model as string;
      // A set's own copy of a part is named "<set> - <part>".
      if (existsSync(model)) for (const name of placed(readFileSync(model, 'utf-8'))) parts.add(name.replace(/^.* - /, ''));
    }
    expect(parts.has('2780.dat')).toBe(true);
    const missed = [...parts].filter((name) => existsSync(`ldraw/parts/${name}`) && hasRibs(name) && roles[name] !== 'friction pin' && !UNREAD_FRICTION.includes(name.replace('.dat', '')));
    expect(missed.sort()).toEqual([]);
  }, 60_000);
});
