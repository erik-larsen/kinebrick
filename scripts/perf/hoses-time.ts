// What the hoses that bend (src/hoses.ts) cost a frame, in Node: every hose of a set bent afresh in each
// frame (the worst there is), none moved since the last frame, and all as built. With `--shape`, how the
// hoses look with their second ends moved: a gap between neighbouring pieces over 2 LDU wider than as
// built, and a bend tighter than allowed.
//   npx tsx scripts/perf/hoses-time.ts "omr/42043-1 Mercedes-Benz Arocs 3245.mpd"
import { Matrix4, Vector3 } from 'three';
import { carrierCylinders } from '../../src/shapeCarrier.ts';
import { bentLine, Hoses, radiusAt } from '../../src/hoses.ts';
import { readParts } from '../load-model.ts';

const FRAMES = 120;
const at = (m: Matrix4) => new Vector3().setFromMatrixPosition(m);
// The widest gap from a piece's nearer end to the next piece's.
const ends = (m: Matrix4) => {
  const y = new Vector3().setFromMatrixColumn(m, 1);
  return [at(m), at(m).add(y), at(m).sub(y)];
};
const widest = (places: Matrix4[]) => Math.max(...places.slice(1).map((m, k) => Math.min(...ends(places[k]).flatMap((a) => ends(m).map((b) => a.distanceTo(b))))));
for (const file of process.argv.slice(2).filter((a) => a !== '--shape')) {
  const { parts, table } = readParts(file, true);
  const t0 = performance.now();
  const hoses = new Hoses(parts, carrierCylinders(parts, table), new Set());
  const found = performance.now() - t0;
  // Each hose's second end moved by itself: turned a little about its own place, and shifted.
  const seconds = new Map(hoses.hoses.map((h) => [h.ends[1], at(parts[h.ends[1]].matrix)]));
  let much = 0;
  const placeOf = (i: number) => {
    const by = seconds.get(i);
    if (!by || !much) return parts[i].matrix.clone();
    return new Matrix4().makeTranslation(by.x + 10 * much, by.y, by.z).multiply(new Matrix4().makeRotationX(0.5 * much)).multiply(new Matrix4().makeTranslation(-by.x, -by.y, -by.z)).multiply(parts[i].matrix);
  };
  hoses.read(parts.map(() => 0));
  const drawn = parts.map((p) => p.matrix.clone());
  const show = () => hoses.show(placeOf, (i, m) => drawn[i].copy(m));
  const middle = (move: (frame: number) => number) => {
    const times = Array.from({ length: FRAMES }, (_, f) => {
      much = move(f);
      const start = performance.now();
      show();
      return performance.now() - start;
    }).sort((a, b) => a - b);
    return `${times[FRAMES / 2].toFixed(2)} ms (one in ten over ${times[Math.floor(FRAMES * 0.9)].toFixed(2)})`;
  };
  const pieces = hoses.hoses.reduce((sum, h) => sum + h.pieces.length, 0);
  console.log(`${file.replace(/^.*\//, '')}: ${hoses.hoses.length} hoses of ${pieces} pieces, found in ${found.toFixed(0)} ms; a frame: all bent afresh ${middle((f) => 0.5 + f / 240)}, bent and not moved since ${middle(() => 1)}, as built ${middle(() => 0)}`);
  if (process.argv.includes('--shape')) {
    much = 1;
    show();
    for (const h of hoses.hoses) {
      const [was, now] = [widest(h.pieces.map((i) => parts[i].matrix)), widest(h.pieces.map((i) => drawn[i]))];
      const by = placeOf(h.ends[1]).multiply(parts[h.ends[1]].matrix.clone().invert());
      const { line } = bentLine(h, by);
      const tightest = Math.min(...line.slice(1, -1).map((p, k) => radiusAt(line[k], p, line[k + 2])));
      if (tightest < 0.9 * h.least) console.log(`  ${parts[h.pieces[0]].name} p${h.pieces[0]}, ${h.length.toFixed(0)} LDU long: tightest bend ${tightest.toFixed(1)}, least ${h.least.toFixed(1)}`);
      if (now > was + 2) console.log(`  ${parts[h.pieces[0]].name} p${h.pieces[0]}, ${h.length.toFixed(0)} LDU long: widest gap ${was.toFixed(1)} -> ${now.toFixed(1)}`);
    }
  }
}
