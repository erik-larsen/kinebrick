// usage: npx tsx scripts/probes/gravity-treads.ts <set> [<set> ...]: each tread of the set's model
// that does not touch the ground as the model stands, how far above the ground it is, and what the
// gravity trial says of its body (listed, or why not).
import { readFileSync } from 'node:fs';
import { Kinematics } from '../../src/kinematics.ts';
import { gravityFalls } from '../gravity-fall.ts';
import { loadModel, readParts } from '../load-model.ts';
import { partShapes } from '../part-shapes.ts';

for (const set of process.argv.slice(2)) {
  const model = JSON.parse(readFileSync(`data/sets/${set}.json`, 'utf-8')).curated.model;
  const omr = model.startsWith('omr/');
  const read = readParts(model, omr);
  const shapes = await partShapes(model, read.text, read.parts);
  const { mech, parts } = await loadModel(model, omr, undefined, shapes);
  const standing = new Kinematics(mech);
  const found = gravityFalls(mech, parts, shapes.map((s) => s.shape));
  const name = (p: number) => `p${p} ${parts[p].name.replace(/\.dat$/, '')}`;
  console.log(`\n${set}: ${mech.treads.length} treads, ${standing.contactTreads.length} on the ground; ground at y ${standing.groundY}`);
  for (const f of found.falls.filter((x) => x.kind === 'the model settles')) console.log(`  the model settles: ${f.bodies.length} bodies move, way ${f.way}, centre of weight ${f.drop} LDU lower after ${f.travel} LDU of travel of its fastest part (${f.turned} at ${f.joint ? name(f.joint.part) + ' in ' + name(f.joint.on) : 'no joint'})${f.stopped ? `, stopped by ${f.stopped.by === 'ground' ? `the ground under ${name(f.stopped.part!)}` : f.stopped.by.map(name).join(' and ')}` : ', not stopped'}`);
  mech.treads.forEach((t, i) => {
    if (standing.contactTreads.includes(i)) return;
    const ground = standing.groundOf(t.body);
    const at = standing.contactPoint(i);
    const above = ground !== null && at ? (ground - at.y).toFixed(2) : '?';
    const fall = found.falls.find((f) => f.kind !== 'the model settles' && f.bodies.includes(t.body));
    const left = found.unlisted.find((u) => u.bodies.includes(t.body));
    const says = fall
      ? `listed, ${fall.kind}: ${fall.bodies.length} bodies, centre of weight ${fall.drop} LDU lower after ${fall.travel} LDU of travel${fall.stopped ? `, stopped by ${fall.stopped.by === 'ground' ? `the ground under ${name(fall.stopped.part!)}` : fall.stopped.by.map(name).join(' and ')}` : ''}`
      : left
        ? `not listed, ${left.why}${left.rate !== undefined ? ` (rate ${left.rate.toFixed(3)})` : ''}${left.stopped ? `: stopped after ${left.stopped.after.toFixed(2)} LDU by ${left.stopped.by === 'ground' ? 'the ground' : left.stopped.by.map(name).join(' and ')}` : ''}`
        : 'not listed: no free motion brings it down (held)';
    console.log(`  ${name(t.part)} (body ${t.body}${t.track !== undefined ? ', a track wheel' : ''}) ${above} LDU above the ground: ${says}`);
  });
}
