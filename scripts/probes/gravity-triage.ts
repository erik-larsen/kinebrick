// usage: npx tsx scripts/probes/gravity-triage.ts [<set> ...]: for every listed line of the sets'
// gravity records (all sets with lines, if none is named), what helps to sort it by hand, one JSON
// line each: the kinds of parts in the group, what its joint's parts are, and three signs of a
// part placed or read wrong at the group's edge:
//   near     a pin or axle and a hole, one in the group and one outside, that lie the same way and
//            overlap, their axes 1 to 6 LDU apart (the reading joins up to 1), or on one line and
//            up to 6 LDU short of each other
//   offAxis  a gear of the group whose middle is more than 1 LDU off the joint the group falls on
//   pitch    a gear of the group in no mesh, and a gear outside it on a parallel shaft whose
//            distance is within 15 LDU of a true mesh of the two
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { worldCylinders } from '../../src/inference/shared.ts';
import { loadModel } from '../load-model.ts';

const what = (name: string) => {
  const f = `ldraw/parts/${name.replace(/^.* - /, '')}`;
  return existsSync(f) ? readFileSync(f, 'utf-8').split('\n')[0].replace(/^0\s+/, '').trim() : '?';
};
const named = process.argv.slice(2);
const sets = named.length ? named : readdirSync('data/gravity').filter((f) => /-\d+\.json$/.test(f)).map((f) => f.replace('.json', '')).sort();
for (const set of sets) {
  const record = JSON.parse(readFileSync(`data/gravity/${set}.json`, 'utf-8'));
  if (!record.falls.length) continue;
  const { mech, parts, table } = await loadModel(record.model, record.model.startsWith('omr/'));
  const cyls = worldCylinders(parts, table);
  const length = (c: (typeof cyls)[number]) => c.secs.reduce((a, s) => a + s.length, 0);
  const name = (p: number) => `p${p} ${parts[p].name.replace(/\.dat$/, '')}`;
  const joined = new Set(mech.connections.map((c) => `${c.male},${c.female}`));
  const num = (ref: string) => Number(/^p(\d+)/.exec(ref)![1]);
  for (const line of record.falls) {
    // The group: the bodies of the parts the link marks (all of it, up to 80 parts).
    const marked: number[] = line.kind === 'the model settles' ? [] : /show=([\d,]+)/.exec(line.link)![1].split(',').map(Number);
    const group = new Set(marked.map((p) => mech.bodyOf[p]));
    const inGroup = (p: number) => group.has(mech.bodyOf[p]);
    const roles: Record<string, number> = {};
    for (const p of marked) if (mech.roles[p] !== 'structure') roles[mech.roles[p]] = (roles[mech.roles[p]] ?? 0) + 1;
    const near: string[] = [];
    for (const a of cyls) {
      if (!inGroup(a.part)) continue;
      for (const b of cyls) {
        if (inGroup(b.part) || a.gender === b.gender || mech.bodyOf[a.part] === mech.bodyOf[b.part] || Math.abs(a.dir.dot(b.dir)) < 0.995) continue;
        const [m, f] = a.gender === 'M' ? [a, b] : [b, a];
        if (joined.has(`${m.part},${f.part}`)) continue;
        const w = b.start.clone().sub(a.start);
        const along = w.dot(a.dir);
        const radial = w.clone().addScaledVector(a.dir, -along).length();
        if (radial > 6) continue;
        const end = along + length(b) * Math.sign(a.dir.dot(b.dir));
        const overlap = Math.min(length(a), Math.max(along, end)) - Math.max(0, Math.min(along, end));
        if ((radial > 1 && overlap >= 2) || (radial <= 1 && overlap < 1 && overlap > -6)) near.push(`${name(m.part)} and hole of ${name(f.part)}: ${radial.toFixed(1)} across, ${overlap.toFixed(1)} overlap`);
      }
    }
    const offAxis: string[] = [];
    const pitch: string[] = [];
    const j = line.joint ? mech.joints.find((x) => [mech.bodyOf[num(line.joint.part)], mech.bodyOf[num(line.joint.on)]].every((b) => b === x.bodyA || b === x.bodyB)) : undefined;
    mech.gears.forEach((g, k) => {
      if (!inGroup(g.part) || g.face) return;
      if (j) {
        const d = j.to.clone().sub(j.from).normalize();
        const w = g.center.clone().sub(j.from);
        const off = w.addScaledVector(d, -w.dot(d)).length();
        if (off > 1 && Math.abs(d.dot(g.axis)) > 0.99 && [num(line.joint.part), num(line.joint.on)].includes(g.part)) offAxis.push(`${name(g.part)} z${g.teeth}: ${off.toFixed(1)} off its joint's line`);
      }
      if (mech.meshes.some((m) => m.gearA === k || m.gearB === k)) return;
      mech.gears.forEach((h) => {
        if (inGroup(h.part) || h.face || Math.abs(g.axis.dot(h.axis)) < 0.99) return;
        const w = h.center.clone().sub(g.center);
        const alongAxis = Math.abs(w.dot(g.axis));
        const across = Math.sqrt(Math.max(0, w.lengthSq() - alongAxis * alongAxis));
        const error = across - (g.radius + h.radius);
        if (Math.abs(error) <= 15 && alongAxis < 12) pitch.push(`${name(g.part)} z${g.teeth} and ${name(h.part)} z${h.teeth}: ${error.toFixed(1)} off pitch, ${alongAxis.toFixed(1)} along`);
      });
    });
    console.log(JSON.stringify({ set, key: line.key, kind: line.kind, parts: line.partCount, bodies: line.bodies, first: `${line.parts[0]} [${what(parts[num(line.parts[0])].name)}]`, joint: line.joint ? `${line.joint.kind}: ${line.joint.part} [${what(parts[num(line.joint.part)].name)}] in ${line.joint.on} [${what(parts[num(line.joint.on)].name)}]` : null, drop: line.drop, turned: line.turned, stopped: line.stopped?.by ?? null, roles, near: near.slice(0, 4), nearCount: near.length, offAxis, pitch: pitch.slice(0, 3), within: parts[num(line.parts[0])].submodel ?? '' }));
  }
}
