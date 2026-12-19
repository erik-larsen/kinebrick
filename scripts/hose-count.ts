// The count ordered with the ruling on hoses drawn along a path (decision 741, point 10): for each
// set model, each hose a path draws, the part each of its ends sits in (as shapeCarrier.ts reads an
// end), that part's body, and whether that part is loose (held by nothing the reading knows).
//   npx tsx scripts/hose-count.ts [set...] > hoses.jsonl
import { readdirSync, readFileSync } from 'node:fs';
import { loadModel, readParts } from './load-model.ts';
import { carrierCylinders } from '../src/shapeCarrier.ts';
import type { WorldCylinder } from '../src/inference/shared.ts';
import type { Vector3 } from 'three';

const END_SLACK = 4;
const outside = (c: WorldCylinder, p: Vector3): number => {
  const length = c.secs.reduce((sum, s) => sum + s.length, 0);
  const rel = p.clone().sub(c.start);
  const along = rel.dot(c.dir);
  if (along < -END_SLACK || along > length + END_SLACK) return Infinity;
  const radius = Math.max(...c.secs.map((s) => s.radius));
  const off = rel.addScaledVector(c.dir, -along).length() - radius;
  return off <= END_SLACK ? Math.max(off, 0) : Infinity;
};
const HOSE = /hose|u9053|^7[79]\.dat$|^80\.dat$|^75\.dat$|^76\.dat$|^78\.dat$/i;
const wanted = process.argv.slice(2);
const sets = readdirSync('data/sets').filter((f) => /^\d[^/]*-\d+\.json$/.test(f)).map((f) => f.replace(/\.json$/, '')).filter((s) => !wanted.length || wanted.includes(s));
for (const set of sets) {
  const model = JSON.parse(readFileSync(`data/sets/${set}.json`, 'utf8')).curated?.model;
  for (const file of (Array.isArray(model) ? model : [model]).filter((f: unknown): f is string => typeof f === 'string')) {
    try {
      const omr = file.startsWith('omr/');
      const read = readParts(file, omr);
      const all = [...new Set([...read.paths, ...read.parts.flatMap((p) => (p.path ? [p.path] : []))])].filter((p) => !p.looped && p.points.length >= 2);
      const names = (path: object) => [...new Set(read.parts.flatMap((p) => (p.path === path ? [p.name.replace(/^.* - /, '')] : [])))];
      const hoses = all.filter((path) => HOSE.test(path.skin.replace(/^.* - /, '')) || names(path).some((n) => HOSE.test(n)));
      if (!hoses.length) continue;
      const m = await loadModel(file, omr);
      const cyls = carrierCylinders(m.parts, read.table);
      const loose = new Set<number>(m.mech.loose as number[]);
      for (const path of hoses) {
        const own = new Set(read.parts.flatMap((p, i) => (p.path === path ? [i] : [])));
        const ends = [path.points[0].center, path.points[path.points.length - 1].center].map((end) => {
          let best: { part: number; off: number; hole: boolean } | null = null;
          for (const c of cyls) {
            if (own.has(c.part)) continue;
            const off = outside(c, end);
            if (off === Infinity) continue;
            const hole = c.gender === 'F';
            if (!best || (hole && !best.hole) || (hole === best.hole && off < best.off)) best = { part: c.part, off, hole };
          }
          return best ? { part: best.part, name: m.parts[best.part].name, body: m.mech.bodyOf[best.part], loose: loose.has(best.part), role: m.mech.roles[best.part] } : null;
        });
        const bodies = new Set([...own].map((i) => m.mech.bodyOf[i]));
        console.log(JSON.stringify({ set, file, skin: path.skin, names: names(path), segments: own.size, ends, twoBodies: !!ends[0] && !!ends[1] && ends[0].body !== ends[1].body, segmentBodies: [...bodies] }));
      }
    } catch (e) {
      console.log(JSON.stringify({ set, file, error: (e as Error).message.split('\n')[0] }));
    }
  }
}
