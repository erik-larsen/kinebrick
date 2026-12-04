import { describe, expect, it } from 'vitest';
import { libraryCandidates, libraryCopy } from '../src/pack.ts';

// An embedded copy of a shortcut read as the library's pieces (decision 562), on the 8851's valve:
// its copy places 4694 and 4713 and the lever, the library's 4694c01-f1 places 4694c04 (itself 4694
// and 4713) and the lever.
const library: Record<string, string> = {
  '4694c01-f1.dat': '0 !LDRAW_ORG Shortcut UPDATE 2024-06\n1 16 0 0 0 1 0 0 0 1 0 0 0 1 4694c04.dat\n1 0 0 26 -9 1 0 0 0 1 0 0 0 1 4695.dat',
  '4694c04.dat': '0 !LDRAW_ORG Shortcut UPDATE 2024-06\n1 16 0 0 0 1 0 0 0 1 0 0 0 1 4694.dat\n1 16 -10 0 -2 1 0 0 0 1 0 0 0 1 4713.dat',
  '4694.dat': '0 !LDRAW_ORG Part UPDATE 2004-01',
};
const read = (n: string) => library[n] ?? null;
const roles = { '4694c01-f1.dat': 'valve pieces' };
const copy = (lever: string) => `0 !LDRAW_ORG Unofficial_Shortcut\n1 16 0 0 0 1 0 0 0 1 0 0 0 1 4694.dat\n1 16 -10 0 -2 1 0 0 0 1 0 0 0 1 4713.dat\n${lever}`;

describe("an embedded copy of a library shortcut", () => {
  it("tries the name without the OMR's prefix and without the models/ files' set number", () => {
    expect(libraryCandidates('8851 - 4694c01-f1.dat')).toEqual(['4694c01-f1.dat']);
    expect(libraryCandidates('8851-4694c01-f1.dat')).toEqual(['4694c01-f1.dat']);
    expect(libraryCandidates('74981-f1.dat')).toEqual(['f1.dat']);
  });
  it('is read as the library\'s pieces where it comes to the same parts at the same places', () => {
    const embedded = new Map([['8851-4694c01-f1.dat', copy('1 0 0 26 -9 1 0 0 0 1 0 0 0 1 4695.dat')]]);
    expect(libraryCopy('8851-4694c01-f1.dat', embedded, roles, read)).toBe('4694c01-f1.dat');
  });
  it('within half an LDU, and not beyond', () => {
    const near = new Map([['8851-4694c01-f1.dat', copy('1 0 0 26.4 -9 1 0 0 0 1 0 0 0 1 4695.dat')]]);
    const far = new Map([['8851-4694c01-f1.dat', copy('1 0 0 27 -9 1 0 0 0 1 0 0 0 1 4695.dat')]]);
    expect(libraryCopy('8851-4694c01-f1.dat', near, roles, read)).toBe('4694c01-f1.dat');
    expect(libraryCopy('8851-4694c01-f1.dat', far, roles, read)).toBeUndefined();
  });
  it('stays whole with another part in it, or where the library does not read the part as its pieces', () => {
    const other = new Map([['8851-4694c01-f1.dat', copy('1 0 0 26 -9 1 0 0 0 1 0 0 0 1 4696.dat')]]);
    expect(libraryCopy('8851-4694c01-f1.dat', other, roles, read)).toBeUndefined();
    const same = new Map([['8851-4694c01-f1.dat', copy('1 0 0 26 -9 1 0 0 0 1 0 0 0 1 4695.dat')]]);
    expect(libraryCopy('8851-4694c01-f1.dat', same, {}, read)).toBeUndefined();
  });
});
