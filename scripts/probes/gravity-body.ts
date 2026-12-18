// usage: npx tsx scripts/probes/gravity-body.ts <set> <part> [<part> ...]: the body of each part, its joints and connections.
import { existsSync, readFileSync } from 'node:fs';
import { Vector3 } from 'three';

const { loadModel } = await import('../load-model.ts');
const [set, ...ps] = process.argv.slice(2);
const model = JSON.parse(readFileSync(`data/sets/${set}.json`, 'utf-8')).curated.model;
const { mech, parts } = await loadModel(model, model.startsWith('omr/'));
const what = (name: string) => { const f = `ldraw/parts/${name.replace(/^.* - /, '')}`; return existsSync(f) ? readFileSync(f, 'utf-8').split('\n')[0].replace(/^0\s+/, '').trim() : '?'; };
const nm = (p: number) => `p${p} ${parts[p].name.replace('.dat', '')}`;
const v = (x: Vector3) => x.toArray().map((n) => n.toFixed(1)).join(',');
for (const p of ps.map(Number)) {
  const b = mech.bodyOf[p];
  console.log(`\n${nm(p)} role=${mech.roles[p]} body ${b} (${mech.bodies[b].parts.length} parts): ${mech.bodies[b].parts.slice(0, 12).map(nm).join(', ')} loose=${mech.loose.includes(p)} at ${v(new Vector3().setFromMatrixPosition(parts[p].matrix))}`);
  for (const i of mech.bodies[b].parts.slice(0, 14)) console.log(`    ${nm(i)} [${what(parts[i].name)}] at ${v(new Vector3().setFromMatrixPosition(parts[i].matrix))}${parts[i].submodel ? ' in ' + parts[i].submodel : ''}`);
  mech.joints.forEach((j: any, k: number) => {
    if (j.bodyA !== b && j.bodyB !== b) return;
    const o = j.bodyA === b ? j.bodyB : j.bodyA;
    console.log(`  joint ${k} ${j.kind}${j.stiff ? ' stiff' : ''}${j.motor ? ' motor' : ''}${j.springHeld ? ' springHeld' : ''}${j.turns ? ' turns' : ''} with body ${o} (${mech.bodies[o].parts.length} parts, e.g. ${nm(mech.bodies[o].parts[0])}) axis ${v(j.from)} -> ${v(j.to)} range ${j.range ?? ''}`);
  });
  for (const c of mech.connections) {
    if (mech.bodyOf[c.male] !== b && mech.bodyOf[c.female] !== b) continue;
    if (mech.bodyOf[c.male] === mech.bodyOf[c.female]) continue;
    console.log(`  conn ${c.kind}${c.stiff ? ' stiff' : ''}${c.held ? ' held' : ''} male ${nm(c.male)} (b${mech.bodyOf[c.male]}) female ${nm(c.female)} (b${mech.bodyOf[c.female]}) ${v(c.from)} -> ${v(c.to)}`);
  }
  const g = mech.gears.filter((x: any) => x.body === b);
  for (const x of g) {
    const k = mech.gears.indexOf(x);
    const meshes = mech.meshes.filter((m: any) => m.gearA === k || m.gearB === k).map((m: any) => `${m.kind} with ${nm(mech.gears[m.gearA === k ? m.gearB : m.gearA].part)}`);
    console.log(`  gear ${nm(x.part)} z${x.teeth} centre ${v(x.center)} axis ${v(x.axis)} r ${x.radius}: ${meshes.join('; ') || 'no mesh'}`);
  }
}
