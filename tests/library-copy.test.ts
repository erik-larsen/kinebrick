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
  it("is known by the library's name where the model file has an older one (the 42053's and the 42043's valve)", () => {
    const newer: Record<string, string> = { '47223d-f1.dat': '0 !LDRAW_ORG Shortcut UPDATE 2018-01\n1 16 0 0 0 1 0 0 0 1 0 0 0 1 47222b.dat\n1 0 0 0 -39 1 0 0 0 1 0 0 0 1 4695.dat', '47222b.dat': '0 !LDRAW_ORG Part UPDATE 2018-01' };
    const older = '0 !LDRAW_ORG Unofficial_Shortcut\n1 16 0 0 0 1 0 0 0 1 0 0 0 1 42043 - 47222-v2.dat\n1 0 0 0 -39 1 0 0 0 1 0 0 0 1 4695.dat';
    const casing: [string, string] = ['42043 - 47222-v2.dat', '0 !LDRAW_ORG Unofficial_Part'];
    expect(libraryCandidates('42043 - 47223-v2-p1.dat')).toContain('47223d-f1.dat');
    for (const name of ['42043 - 47223-v2-p1.dat', '42043 - 47223d-f1.dat'])
      expect(libraryCopy(name, new Map([[name, older], casing]), { '47223d-f1.dat': 'valve pieces' }, (n) => newer[n] ?? null)).toBe('47223d-f1.dat');
  });
});
