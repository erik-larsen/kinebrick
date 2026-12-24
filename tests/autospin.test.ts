import { describe, expect, it } from 'vitest';
import { readAutospin, writeAutospin } from '../src/autospin.ts';

describe('the part kept turning, in the address', () => {
  it('is read as it was written', () => {
    for (const text of ['271', '271,cw', '271,paused', '271,cw,paused', '271,200rpm', '271,cw,43rpm,paused']) expect(writeAutospin(readAutospin(text)!)).toBe(text);
  });

  it("carries its row's speed", () => {
    expect(readAutospin('271,cw,200rpm')).toEqual({ part: 271, clockwise: true, rpm: 200, paused: false });
    expect(readAutospin('271')!.rpm).toBeUndefined();
  });

  it('is nothing where it cannot be read', () => {
    for (const text of [null, '', 'x', '271,rpm', '271,200']) expect(readAutospin(text)).toBeNull();
  });
});
