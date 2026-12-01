// A digest of any value the check works with (a mechanism, a part list, a shape), for the check
// that skips the sets whose check can't have changed (decision 380's step 6): the same digest for
// the same value, whatever object it sits in. Numbers count to the last bit, the keys of a plain
// object in sorted order, a list, a Set and a Map in their own order (the check's own order: two
// readings that list the same things in another order may lead the check another way). A value met
// a second time in one walk counts as a pointer to the first, so shared parts aren't walked twice.

import { createHash, type Hash } from 'node:crypto';

export function digestOf(value: unknown): string {
  const hash = createHash('sha256');
  walk(value, hash, new Map());
  return hash.digest('hex');
}

const number = new DataView(new ArrayBuffer(8));
function walk(value: unknown, hash: Hash, seen: Map<object, number>) {
  if (value === null) return void hash.update('n');
  switch (typeof value) {
    case 'undefined':
      return void hash.update('u');
    case 'boolean':
      return void hash.update(value ? 't' : 'f');
    case 'number':
      number.setFloat64(0, value);
      hash.update('#');
      return void hash.update(new Uint8Array(number.buffer));
    case 'string':
      return void hash.update(`s${value.length}:${value}`);
    case 'bigint':
      return void hash.update(`b${value}`);
    case 'function':
    case 'symbol':
      return void hash.update('x');
  }
  const object = value as object;
  const at = seen.get(object);
  if (at !== undefined) return void hash.update(`@${at}`);
  seen.set(object, seen.size);
  if (ArrayBuffer.isView(object)) {
    hash.update(`v${object.constructor.name}${object.byteLength}:`);
    return void hash.update(new Uint8Array(object.buffer, object.byteOffset, object.byteLength));
  }
  if (Array.isArray(object)) {
    hash.update(`[${object.length}`);
    for (const x of object) walk(x, hash, seen);
    return void hash.update(']');
  }
  if (object instanceof Set) {
    hash.update(`S${object.size}`);
    for (const x of object) walk(x, hash, seen);
    return;
  }
  if (object instanceof Map) {
    hash.update(`M${object.size}`);
    for (const [k, x] of object) {
      walk(k, hash, seen);
      walk(x, hash, seen);
    }
    return;
  }
  // A plain object or a class's (a Vector3, a Matrix4): its own fields, by name.
  const keys = Object.keys(object).sort();
  hash.update(`{${object.constructor?.name ?? ''}${keys.length}`);
  for (const k of keys) {
    hash.update(`k${k.length}:${k}`);
    walk((object as Record<string, unknown>)[k], hash, seen);
  }
  hash.update('}');
}
