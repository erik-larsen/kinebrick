// Scratch: every fit in a clip, per model: male part, clip part, kind, held.
import { readFileSync } from 'node:fs';
import { loadModel } from './load-model.ts';
const models = readFileSync(process.argv[2], 'utf-8').trim().split('\n');
const base = (n: string) => n.replace(/^.* - /, '').replace(/\.dat$/, '');
const tally = new Map<string, number>();
for (const model of models) {
  try {
    const { mech, parts }: any = await loadModel(model, model.startsWith('omr/'));
    const clips = mech.connections.filter((c: any) => c.clip);
    for (const c of clips) {
      const key = `${base(parts[c.male].name)} in ${base(parts[c.female].name)} ${c.kind}${c.held ? ' held' : ''}${mech.bodyOf[c.male] === mech.bodyOf[c.female] ? ' same-body' : ''}`;
      tally.set(key, (tally.get(key) ?? 0) + 1);
    }
    console.log(`MODEL ${model}: ${clips.length} clip fits, ${clips.filter((c: any) => mech.bodyOf[c.male] !== mech.bodyOf[c.female]).length} between bodies`);
  } catch (e) { console.log(`MODEL ${model}: failed ${e}`); }
}
for (const [k, n] of [...tally].sort((a, b) => b[1] - a[1])) console.log(`TALLY ${n}\t${k}`);
