// The digest the check's --skip compares values by (decision 380's step 6): the same for the same
// value, different for a value that differs in anything the check could go by.
import { describe, expect, it } from 'vitest';
import { digestOf } from '../scripts/value-digest.ts';

describe('digestOf', () => {
  it('is the same for the same value, whatever order a plain object was built in', () => {
    expect(digestOf({ a: 1, b: [2, 3] })).toBe(digestOf({ b: [2, 3], a: 1 }));
    expect(digestOf(new Map([[1, new Set(['x'])]]))).toBe(digestOf(new Map([[1, new Set(['x'])]])));
  });
  it('counts numbers to the last bit, and lists, Sets and Maps in their own order', () => {
    expect(digestOf(0.1 + 0.2)).not.toBe(digestOf(0.3));
    expect(digestOf(0)).not.toBe(digestOf(-0));
    expect(digestOf([1, 2])).not.toBe(digestOf([2, 1]));
    expect(digestOf(new Set([1, 2]))).not.toBe(digestOf(new Set([2, 1])));
    expect(digestOf(new Map([[1, 2], [3, 4]]))).not.toBe(digestOf(new Map([[3, 4], [1, 2]])));
  });
  it('tells kinds apart', () => {
    expect(digestOf('1')).not.toBe(digestOf(1));
    expect(digestOf([1, 2])).not.toBe(digestOf(new Set([1, 2])));
    expect(digestOf(new Float64Array([1]))).not.toBe(digestOf(new Float32Array([1])));
    expect(digestOf({ a: undefined })).not.toBe(digestOf({}));
    expect(digestOf(['ab', 'c'])).not.toBe(digestOf(['a', 'bc']));
  });
  it('walks a value met twice as a pointer to the first, cycles too', () => {
    const shared = { x: 1 };
    expect(digestOf([shared, shared])).not.toBe(digestOf([{ x: 1 }, { x: 1 }]));
    const loop: { self?: unknown } = {};
    loop.self = loop;
    expect(digestOf(loop)).toMatch(/^[0-9a-f]{64}$/);
  });
});
