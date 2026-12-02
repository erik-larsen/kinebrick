import { loadModel } from './load-model.ts';
const model = process.argv[2];
const { mech, parts }: any = await loadModel(model, model.startsWith('omr/'));
const base = (n: string) => n.replace(/^.* - /, '').replace(/\.dat$/, '');
for (const c of mech.connections) console.log(`p${c.male} ${base(parts[c.male].name)} -> p${c.female} ${base(parts[c.female].name)} ${c.kind}${c.held ? ' held' : ''}`);
