// Scratch: clip fits a held-clip rule would take: a bar (round, radius 4, both ends free or a bar)
// in a clip of radius 4, between two bodies; not a universal joint's, not like in like.
import { readFileSync } from 'node:fs';
import { loadModel } from './load-model.ts';
const models = readFileSync(process.argv[2], 'utf-8').trim().split('\n');
const base = (n: string) => n.replace(/^.* - /, '').replace(/\.dat$/, '');
const tally = new Map<string, number>();
const sets = new Map<string, string[]>();
for (const model of models) {
  try {
    const { mech, parts, table }: any = await loadModel(model, model.startsWith('omr/'));
    const clipR4 = (c: any) => {
      const cyls = table.parts[base(parts[c.female].name) + '.dat'] ?? [];
      return cyls.some((x: any) => x.secs.length === 1 && x.secs[0].shape === 'C' && Math.abs(x.secs[0].radius - 4) < 0.5);
    };
    const taken = mech.connections.filter((c: any) => c.clip && mech.bodyOf[c.male] !== mech.bodyOf[c.female] && mech.roles[c.male] !== 'universal joint' && mech.roles[c.female] !== 'universal joint' && base(parts[c.male].name) !== base(parts[c.female].name) && clipR4(c));
    for (const c of taken) {
      const key = `${base(parts[c.male].name)} in ${base(parts[c.female].name)}`;
      tally.set(key, (tally.get(key) ?? 0) + 1);
    }
    if (taken.length) sets.set(model, [...new Set(taken.map((c: any) => `${base(parts[c.male].name)}/${base(parts[c.female].name)}`))]);
  } catch (e) { console.log(`MODEL ${model}: failed ${e}`); }
}
for (const [m, l] of sets) console.log(`TAKES ${m}: ${l.join(' ')}`);
console.log(`MODELS ${sets.size}`);
for (const [k, n] of [...tally].sort((a, b) => b[1] - a[1])) console.log(`TALLY ${n}\t${k}`);
