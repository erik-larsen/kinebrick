import { loadModel } from './load-model.ts';
const m: any = await loadModel(process.argv[2], true);
const { mech, parts } = m;
const links = parts.flatMap((p: any, i: number) => (/88323/.test(p.name) ? [i] : []));
const inLoop = new Set(mech.loops.flatMap((l: any) => (l.links ?? l.parts ?? []).map((x: any) => (typeof x === 'number' ? x : x.part))));
console.log('88323 parts', links.length, 'in a track loop', links.filter((i: number) => inLoop.has(i)).length, 'loops', mech.loops.map((l: any) => l.path?.skin), 'roles', [...new Set(links.map((i: number) => mech.roles[i]))], 'loop keys', Object.keys(mech.loops[0] ?? {}));
