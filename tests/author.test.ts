import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { omrPages } from '../scripts/omr-pages.ts';
import { creditOf } from '../src/author.ts';

// The line under the model menu says who made the open model as the model's own file says it.

const CCAL = 'Redistributable under CCAL version 2.0 : see CAreadme.txt';
const packed = (name: string) => readFileSync(`packed/omr/${name}.mpd`, 'utf-8');

describe('the author of an open model', () => {
  it("is named as three packed sets' files name them, with their licence", () => {
    expect(creditOf(packed('42033-1 Record Breaker'))).toEqual({ author: 'Philippe Hurbain [Philo]', licence: CCAL });
    expect(creditOf(packed('851-1 Tractor'))).toEqual({ author: 'Allard van Efferen (rabbitdesign.nl)', licence: CCAL });
    expect(creditOf(packed('42000-1 Grand Prix Racer'))).toEqual({ author: 'Oh-Seong KWON', licence: CCAL });
  });

  it('is there for every packed set', () => {
    for (const file of readdirSync('packed/omr')) expect(creditOf(readFileSync(`packed/omr/${file}`, 'utf-8'))?.author, file).toBeTruthy();
  });

  it("is the model's, not that of a part it brings or a submodel", () => {
    expect(creditOf('0 FILE car.ldr\n0 Car\n0 Name: car.ldr\n1 4 0 0 0 1 0 0 0 1 0 0 0 1 a.dat\n0 FILE a.dat\n0 Author: Somebody Else\n')).toBeNull();
    expect(creditOf('0 FILE car.ldr\n0 Car\n0 FILE a.dat\n0 Author: Somebody Else\n')).toBeNull();
  });

  it('claims no licence that the file has not', () => {
    expect(creditOf('0 Car\r\n0 Author: A. Builder \r\n1 4 0 0 0 1 0 0 0 1 0 0 0 1 3001.dat\r\n')).toEqual({ author: 'A. Builder', licence: null });
    expect(creditOf('0 Car\n0 Author:\n')).toBeNull();
  });

  it("has the OMR's page of each set in the list of sets", () => {
    expect(existsSync('data/omr-pages.json')).toBe(true);
    expect(JSON.parse(readFileSync('data/omr-pages.json', 'utf-8'))).toEqual(omrPages());
    expect(omrPages()['850-1']).toBe(91);
  });
});
