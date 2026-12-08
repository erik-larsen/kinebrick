// Whether the viewer's copy of three's LDraw loader (src/vendor/LDrawLoader.js, decision 665) shades
// a model as three's own does, to the last bit, and how long each takes to read it. A set's file is
// packed as the viewer packs a file it opens (src/main.ts), a model of Kinebrick's own read packed.
// Needs the library in ldraw/ for a set's file.
//   npx tsx scripts/perf/same-normals.ts "omr/42125-1 Ferrari 488 GTE AF CORSE #51.mpd" "packed/956-Auto Chassis.mpd"
import { existsSync, readFileSync } from 'node:fs';
import { BufferGeometry, Mesh, Object3D } from 'three';
import { LDrawLoader as ThreeLoader } from 'three/addons/loaders/LDrawLoader.js';
import { LDrawConditionalLineMaterial } from 'three/addons/materials/LDrawConditionalLineMaterial.js';
import { drawnDirectly, packModel } from '../../src/pack.ts';
import { LDrawLoader } from '../../src/vendor/LDrawLoader.js';

const primitives = new Set<string>(JSON.parse(readFileSync('packed/primitives.json', 'utf-8')));
const colours = readFileSync('packed/colours.ldr', 'utf-8').trimEnd();
const roles: Record<string, string> = JSON.parse(readFileSync('data/roles.json', 'utf-8'));
const readFile = async (name: string) => {
  for (const dir of ['ldraw/parts/', 'ldraw/p/', 'ldraw/']) if (existsSync(dir + name)) return readFileSync(dir + name, 'utf-8');
  return null;
};

async function read(Loader: typeof ThreeLoader, text: string) {
  const loader = new Loader();
  loader.setConditionalLineMaterial(LDrawConditionalLineMaterial);
  loader.smoothNormals = true;
  const t0 = performance.now();
  const model = await new Promise<Object3D>((resolve, reject) => loader.parse(text, resolve, reject));
  const ms = performance.now() - t0;
  const meshes: string[] = [];
  let numbers = 0;
  model.traverse((o) => {
    const g = (o as Mesh).geometry as BufferGeometry | undefined;
    if (!g || !(o as Mesh).isMesh) return;
    for (const name of ['position', 'normal']) {
      const a = g.getAttribute(name);
      if (!a) continue;
      numbers += a.array.length;
      meshes.push(Buffer.from((a.array as Float32Array).slice().buffer).toString('base64'));
    }
  });
  return { ms, meshes, numbers };
}

for (const file of process.argv.slice(2)) {
  const text = file.startsWith('packed/') ? readFileSync(file, 'utf-8') : (await packModel(file.replace(/^.*\//, '').replace(/\.(ldr|mpd)$/i, ''), readFileSync(file, 'utf-8'), colours, readFile, (name) => drawnDirectly(name, primitives), roles)).text;
  const theirs = await read(ThreeLoader, text);
  const ours = await read(LDrawLoader, text);
  const differ = ours.meshes.length === theirs.meshes.length ? ours.meshes.filter((m, i) => m !== theirs.meshes[i]).length : -1;
  console.log(`${file}: ${ours.meshes.length / 2} meshes, ${ours.numbers.toLocaleString('en')} numbers (positions and normals); ${differ === 0 ? 'the same to the last bit' : differ < 0 ? 'DIFFERENT mesh count' : `${differ} arrays DIFFER`}; three's loader ${(theirs.ms / 1000).toFixed(2)} s, the copy ${(ours.ms / 1000).toFixed(2)} s`);
}
