// usage: npx tsx scripts/probes/gravity-near.ts <set> <part> [<LDU>]: the parts whose origins lie within that far of a part's.
import { existsSync, readFileSync } from 'node:fs';
import { Vector3 } from 'three';
const { loadModel } = await import('../load-model.ts');
const [set, part, far] = process.argv.slice(2);
const model = JSON.parse(readFileSync(`data/sets/${set}.json`, 'utf-8')).curated.model;
const { mech, parts } = await loadModel(model, model.startsWith('omr/'));
const what = (name: string) => { const f = `ldraw/parts/${name.replace(/^.* - /, '')}`; return existsSync(f) ? readFileSync(f, 'utf-8').split('\n')[0].replace(/^0\s+/, '').trim() : '?'; };
const at = (i: number) => new Vector3().setFromMatrixPosition(parts[i].matrix);
const here = at(Number(part));
const list = parts.map((_: unknown, i: number) => i).filter((i: number) => at(i).distanceTo(here) <= Number(far ?? 45)).sort((a: number, b: number) => at(a).distanceTo(here) - at(b).distanceTo(here));
for (const i of list) {
  const gear = mech.gears.find((g: any) => g.part === i);
  console.log(`p${i} ${parts[i].name.replace('.dat', '')} [${what(parts[i].name)}] b${mech.bodyOf[i]} ${mech.roles[i]} at ${at(i).toArray().map((n: number) => n.toFixed(1)).join(',')} (${at(i).distanceTo(here).toFixed(1)})${gear ? ` gear z${gear.teeth} axis ${gear.axis.toArray().map((n: number) => n.toFixed(2)).join(',')}` : ''}${parts[i].submodel ? ' in ' + parts[i].submodel : ''}`);
}
