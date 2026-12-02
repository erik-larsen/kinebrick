// Packs each test model in models/ (.ldr, or .mpd with submodels) together with every LDraw
// part and primitive it uses into one file, packed/<model>.mpd, so the viewer needs no LDraw
// parts library: just one file per model (see src/pack.ts). Also writes packed/titles.json, the
// LDraw title of every part the models use, and packed/models.json, which files each model
// places are primitives (drawn shapes) and which parts are read as their pieces.
//
// For models opened from your own computer, which the viewer packs itself, it also writes
// packed/primitives.json, which files in the LDraw library are primitives, and
// packed/colours.ldr, the library's colours; and for the scripts that read sets from the OMR,
// packed/pieces.json, the pieces of every part in the library read as its pieces.
//
// Needs the LDraw parts library in ldraw/. Run with: npm run pack, or npm run pack -- 10001 to
// pack only the models whose name has that in it (the rest keep their packed files and their
// lines in models.json and titles.json: a library newer than the one they were packed with would
// otherwise pack them afresh, differently).

import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PIECES_AFTER, PIECES_LAST } from '../src/ldr.ts';
import { packModel } from '../src/pack.ts';

const LDRAW_DIR = 'ldraw';
const MODELS_DIR = 'models';
const OUT_DIR = 'packed';

async function readLdrawFile(name: string): Promise<string | null> {
  for (const dir of ['parts', 'p']) {
    const path = join(LDRAW_DIR, dir, name);
    if (existsSync(path)) return readFileSync(path, 'utf-8');
  }
  return null;
}

// LDConfig.ldr's colour definitions, so the packed file brings its own colours.
const colours = readFileSync(join(LDRAW_DIR, 'LDConfig.ldr'), 'utf-8')
  .split(/\r?\n/)
  .filter((line) => line.includes('!COLOUR'))
  .join('\n');

mkdirSync(OUT_DIR, { recursive: true });
const only = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const keep = (file: string) => existsSync(file) && only.length ? JSON.parse(readFileSync(file, 'utf-8')) : {};
const titles: Record<string, string> = keep(join(OUT_DIR, 'titles.json'));

const models: Record<string, { primitives: string[]; pieces: Record<string, string[]> }> = keep(join(OUT_DIR, 'models.json'));

// An LDraw primitive (a piece of shape, such as a cylinder), rather than a part; and a subpart
// (a file under parts/s/, a piece of a part's shape), which a model file may place directly (a
// sticker's, in an embedded sticker file): the loader draws it into whatever places it, as it
// does a primitive, rather than making a part of it.
const isPrimitive = (name: string) => {
  const path = name.replace(/\\/g, '/');
  return /^s\//i.test(path) ? existsSync(join(LDRAW_DIR, 'parts', path)) : !existsSync(join(LDRAW_DIR, 'parts', path)) && existsSync(join(LDRAW_DIR, 'p', path));
};
const roles: Record<string, string> = JSON.parse(readFileSync('data/roles.json', 'utf-8'));

for (const file of readdirSync(MODELS_DIR).filter((f) => /\.(ldr|mpd)$/.test(f) && (only.length === 0 || only.some((o) => f.includes(o)))).sort()) {
  const base = file.replace(/\.(ldr|mpd)$/, '');
  const packed = await packModel(base, readFileSync(join(MODELS_DIR, file), 'utf-8'), colours, readLdrawFile, isPrimitive, roles);
  if (packed.missing.length) throw new Error(`${file}: ${packed.missing.join(', ')} not in the LDraw library (${LDRAW_DIR}/) or the model file`);
  Object.assign(titles, packed.titles);
  models[base] = { primitives: packed.primitives, pieces: packed.pieces };
  writeFileSync(join(OUT_DIR, `${base}.mpd`), packed.text);
  const shapeNote = packed.shapes.length ? `, ${packed.shapes.length} shapes` : '';
  console.log(`${base}.mpd: ${packed.parts.length} parts${shapeNote}, ${packed.files} files, ${(packed.text.length / 1024).toFixed(0)} KB`);
}

writeFileSync(join(OUT_DIR, 'models.json'), JSON.stringify(models, null, 2) + '\n');
// Packed files of models no longer in models/ (renamed or removed) go too.
for (const file of readdirSync(OUT_DIR).filter((f) => f.endsWith('.mpd'))) {
  if (!only.length && !(file.replace(/\.mpd$/, '') in models)) {
    rmSync(join(OUT_DIR, file));
    console.log(`Removed ${file}: no such model`);
  }
}
const sorted = Object.fromEntries(Object.entries(titles).sort(([a], [b]) => a.localeCompare(b)));
writeFileSync(join(OUT_DIR, 'titles.json'), JSON.stringify(sorted, null, 2) + '\n');
console.log(`Wrote ${OUT_DIR}/titles.json`);

// Every primitive in the library (p/, and its 48/ and 8/ folders), one per line, as models name
// them ("48/4-4cyli.dat"), less any a part in parts/ shares a name with.
const primitives = readdirSync(join(LDRAW_DIR, 'p'), { recursive: true, encoding: 'utf-8' })
  .map((name) => name.replaceAll('\\', '/'))
  .filter((name) => name.endsWith('.dat') && isPrimitive(name))
  .sort();
writeFileSync(join(OUT_DIR, 'primitives.json'), '[\n' + primitives.map((name) => '  ' + JSON.stringify(name)).join(',\n') + '\n]\n');
console.log(`Wrote ${OUT_DIR}/primitives.json: ${primitives.length} primitives`);
// The pieces of every part in the library read as its pieces (role "split"), for the scripts
// that read sets from the OMR (scripts/load-model.ts).
const pieces: Record<string, string[]> = {};
for (const [name, role] of Object.entries(roles).sort(([a], [b]) => a.localeCompare(b))) {
  const text = role === 'split' || role === 'pieces' || role === 'valve pieces' ? await readLdrawFile(name) : null;
  if (text) pieces[name] = [...(role === 'pieces' ? [PIECES_AFTER] : role === 'valve pieces' ? [PIECES_LAST] : []), ...text.split(/\r?\n/).filter((line) => /^\s*1\s/.test(line)).map((line) => line.trim())];
}
writeFileSync(join(OUT_DIR, 'pieces.json'), JSON.stringify(pieces, null, 2) + '\n');
console.log(`Wrote ${OUT_DIR}/pieces.json: ${Object.keys(pieces).length} parts`);
writeFileSync(join(OUT_DIR, 'colours.ldr'), colours + '\n');
console.log(`Wrote ${OUT_DIR}/colours.ldr`);
