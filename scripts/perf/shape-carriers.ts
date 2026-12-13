// What carries each path's drawn shape whose submodel places no part (a flexible axle, a hose, a cable), as the viewer had it (the
// part nearest where its submodel is placed, or its submodel's first part) and by its ends (see
// src/shapeCarrier.ts), on every set model: the sets where the two are on different bodies, with
// the shape, the two parts and their bodies. Strings and bands are left out, as the viewer leaves
// them out of the rule.
//   npx tsx scripts/perf/shape-carriers.ts [set …]
import { carrierCylinders, pathCarrier } from '../../src/shapeCarrier.ts';
import { loadModel, readParts } from '../load-model.ts';
import { setModels } from '../readings-agree.ts';

let models = 0;
let shapesAll = 0;
const differ: string[] = [];
for (const model of setModels(process.argv.slice(2))) {
  const omr = /^omr\//.test(model);
  const { parts, table, shapes } = readParts(model, omr);
  const withPath = shapes.filter((s) => s.path && !s.path.looped && !parts.some((p) => p.within?.includes(s.submodel)));
  if (!withPath.length) continue;
  models++;
  const cylinders = carrierCylinders(parts, table);
  const changed = withPath.map((s) => ({ s, ends: pathCarrier(s.path!, cylinders, (p) => parts[p].within?.includes(s.submodel) ?? false) })).filter((x) => x.ends >= 0 && x.ends !== x.s.nearPart);
  shapesAll += withPath.length;
  if (!changed.length) continue;
  const { mech } = await loadModel(model, omr);
  const strings = new Set(mech.strings.map((st) => st.path.points[0].center.toArray().join()));
  const bands = new Set(mech.loops.filter((l) => !l.links.length).map((l) => l.path.points[0].center.toArray().join()));
  for (const { s, ends } of changed) {
    const key = s.path!.points[0].center.toArray().join();
    if (strings.has(key) || bands.has(key)) continue;
    if (mech.bodyOf[ends] === mech.bodyOf[s.nearPart]) continue;
    differ.push(`${model}: ${s.submodel} (${s.path!.skin}) was carried by p${s.nearPart} ${parts[s.nearPart].name} (body ${mech.bodyOf[s.nearPart]}), its end sits in p${ends} ${parts[ends].name} (body ${mech.bodyOf[ends]})`);
    console.log(differ[differ.length - 1]);
  }
}
const sets = new Set(differ.map((d) => d.split(':')[0]));
console.log(`${models} set models with path shapes (${shapesAll} shapes); ${differ.length} shapes in ${sets.size} sets carried by another body than the one their end sits in`);
