import { readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { readParts } from '../scripts/load-model.ts';

// A layout made again may number its parts afresh. The train's own functions are listed again with it, but those
// written by hand are kept as they were: the 10194's four doors were each two numbers off once its magnets
// were read, and the check still passed them, for the tiles it turned instead sit on the same doors.
it('names each part in the train lists as the part that stands at its number', () => {
  const wrong: string[] = [];
  for (const file of readdirSync('data/trains')) {
    const { model, functions } = JSON.parse(readFileSync(`data/trains/${file}`, 'utf-8')).curated;
    const { parts } = readParts(model, true);
    functions.forEach((fn: Record<string, unknown>, i: number) => {
      const refs = [fn.control, fn.moves, fn.coupling, fn.wheelsets, fn.cars].flat().filter((r) => typeof r === 'string') as string[];
      for (const ref of refs.flatMap((r) => r.split(/ against | to /))) {
        const [, number, name] = /^p(\d+)\s+(.*)$/.exec(ref.trim()) ?? [];
        if (number === undefined) continue;
        const actual = parts[Number(number)]?.name.replace(/\.dat$/i, '') ?? 'no part';
        if (actual.toLowerCase() !== name.toLowerCase()) wrong.push(`${file} function ${i + 1}: ${ref} is ${actual}`);
      }
    });
  }
  expect(wrong).toEqual([]);
}, 120000);
