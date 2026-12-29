// The collision test with its clear distances (Collisions.keepDistances) against the same test without,
// over what a script does with it: each check is asked of both, each keeping its own account of what it
// found clear, and each is timed (first one, then the other). Loaded before the script, e.g. for all the
// functions of a set, or its first one (--only counts from 0):
//
//   node --import tsx --import ./scripts/perf/clear-distance.ts scripts/check-functions.ts --one data/sets/42043-1.json --only 0 > /dev/null
//
// At the end, on the error output, a line: how many checks, how many found a contact, how many answers
// differ (each told as it comes, the first few; the script then ends with 1), and the time a check took
// without and with them. A big set takes 2 to 3 GB: through the pool (scripts/check-pool.ts). The test
// that runs always is tests/clear-distance.test.ts, on four small models.

import { Collisions } from '../../src/collisions.ts';

type Any = any; // the class's own fields are private to it
const proto = Collisions.prototype as Any;
const own: Record<string, (...args: unknown[]) => unknown> = {};
const names = ['watch', 'setNear', 'passWhereItOverlaps', 'check'];
for (const name of names) own[name] = proto[name];

// For each collision test, its double without the distances: made as the first call comes (the
// constructor's own to watch), sharing the parts' shapes, with fields of its own for all it finds.
const doubles = new WeakMap<object, Any>();
function doubleOf(c: Any): Any {
  let d = doubles.get(c);
  if (!d) {
    d = Object.assign(Object.create(proto), c, { keepDistances: false, groups: [], frameOf: new Map(), sides: new Map(), partsOn: new Map(), skip: new Set(), known: new Map(), clear: new Map(), boxNumbers: [] });
    doubles.set(c, d);
  }
  d.ignored = c.ignored;
  d.keepNearAsLoaded = c.keepNearAsLoaded;
  return d;
}

const times: { without: number; kept: number }[] = [];
let stops = 0;
let differ = 0;
const looked = { without: 0, kept: 0 };
let inside = false; // a call the class makes of its own
for (const name of names.slice(0, 3)) {
  proto[name] = function (this: Any, ...args: unknown[]) {
    if (inside) return own[name].apply(this, args);
    const d = doubleOf(this);
    inside = true;
    try {
      own[name].apply(d, args);
      return own[name].apply(this, args);
    } finally {
      inside = false;
    }
  };
}
proto.check = function (this: Any, ...args: unknown[]) {
  if (!this.keepDistances) return own.check.apply(this, args);
  const d = doubleOf(this);
  const [lookedWithout, lookedKept] = [d.placed, this.placed];
  const took = { without: 0, kept: 0 };
  const ask = (which: 'without' | 'kept') => {
    const started = performance.now();
    const answer = own.check.apply(which === 'kept' ? this : d, args);
    took[which] = performance.now() - started;
    return answer;
  };
  // Each goes first every other time: the second finds the parts' numbers in the processor's cache.
  let kept: unknown;
  if (times.length % 2) kept = ask('kept');
  const without = ask('without');
  if (!(times.length % 2)) kept = ask('kept');
  times.push(took);
  looked.without += d.placed - lookedWithout;
  looked.kept += this.placed - lookedKept;
  if (without) stops++;
  if (JSON.stringify(kept) !== JSON.stringify(without) && differ++ < 5) console.error(`clear distances: check ${times.length} finds ${JSON.stringify(kept)}, without them ${JSON.stringify(without)}`);
  return without;
};

process.on('exit', () => {
  const n = times.length || 1;
  const mean = (w: 'without' | 'kept') => (times.reduce((sum, t) => sum + t[w], 0) / n).toFixed(2);
  const median = (w: 'without' | 'kept') => (times.map((t) => t[w]).sort((a, b) => a - b)[times.length >> 1] ?? 0).toFixed(2);
  console.error(`clear distances: ${times.length} checks, ${stops} found a contact, ${differ} differ; ms a check ${mean('without')} without, ${mean('kept')} with (median ${median('without')}, ${median('kept')}); pairs of bodies looked at a check ${Math.round(looked.without / n)}, ${Math.round(looked.kept / n)}`);
  if (differ) process.exitCode = 1;
});
