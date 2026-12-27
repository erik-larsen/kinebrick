// Packs each model in models/ (.ldr, or .mpd with submodels), and the OMR's files of the green
// sets (data/packed-omr.json, see omrToPack in green.ts), together with every LDraw part and
// primitive it uses into one file, packed/<model>.mpd, so the viewer needs no LDraw
// parts library: just one file per model (see src/pack.ts). Also writes packed/titles.json, the
// LDraw title of every part the models use, and packed/models.json, which files each model
// places are primitives (drawn shapes) and which parts are read as their pieces, and
// packed/omr-connections.json, the connection table the viewer reads the OMR's sets with (see
// scripts/omr-table.ts).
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
import { packedFileName } from '../src/collisions.ts';
import { applyErrata } from '../src/errata.ts';
import { readErrata } from './load-model.ts';
import { modelName, omrToPack } from './green.ts';
import { OMR_TABLE, omrTable, tableText } from './omr-table.ts';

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

const models: Record<string, { primitives: string[]; pieces: Record<string, string[]>; unprinted?: string[] }> = keep(join(OUT_DIR, 'models.json'));

// An LDraw primitive (a piece of shape, such as a cylinder), rather than a part; and a subpart
// (a file under parts/s/, a piece of a part's shape), which a model file may place directly (a
// sticker's, in an embedded sticker file): the loader draws it into whatever places it, as it
// does a primitive, rather than making a part of it. Any file named as a subpart counts, in the
// library or not, as the viewer has it for a file it packs itself (drawnDirectly in src/pack.ts): a
// set's file may bring subparts of its own (the 42123's "s\42123 - faxle1.dat", the pieces of its
// flexible axles), and with those taken for parts the packed 42123 did not open at all ("loader has
// parts/s/42123 - faxle1.dat, model has s/42123 - faxle1.dat"; decision 739).
const isPrimitive = (name: string) => {
  const path = name.replace(/\\/g, '/');
  return /^s\//i.test(path) || (!existsSync(join(LDRAW_DIR, 'parts', path)) && existsSync(join(LDRAW_DIR, 'p', path)));
};
const roles: Record<string, string> = JSON.parse(readFileSync('data/roles.json', 'utf-8'));

// The models packed: each file in models/, and the OMR's files of the green sets (see omrToPack in
// green.ts; their list is kept in data/packed-omr.json), each read with its set's errata signed off
// (src/errata.ts), as the check reads it. A packed OMR file is named as its file
// ("42004-1 Mini Backhoe"), but for signs the site's build can't take in a file's name (see packedFileName).
const omr = omrToPack();
writeFileSync(join('data', 'packed-omr.json'), JSON.stringify(omr, null, 2) + '\n');
const sources = [
  ...readdirSync(MODELS_DIR).filter((f) => /\.(ldr|mpd)$/.test(f)).map((f) => ({ file: f, path: join(MODELS_DIR, f), base: f.replace(/\.(ldr|mpd)$/, '') })),
  ...omr.map((path) => ({ file: path.replace(/^.*\//, ''), path, base: modelName(path) })),
];
for (const { file, path, base } of sources.filter((s) => only.length === 0 || only.some((o) => s.file.includes(o))).sort((a, b) => a.file.localeCompare(b.file))) {
  const text = readFileSync(path, 'utf-8');
  const corrected = path.startsWith('omr/') ? applyErrata(text, readErrata(path), false, null) : null;
  if (corrected?.refused.length) throw new Error(`${file}: errata refused: ${corrected.refused.join('; ')}`);
  const packed = await packModel(base, corrected?.text ?? text, colours, readLdrawFile, isPrimitive, roles);
  // An OMR file's own text, corrected, beside its packed file: the viewer reads a model's submodels
  // and paths from its own file, which for a set in models/ is there, and for an OMR file is here.
  if (corrected) {
    mkdirSync(join(OUT_DIR, 'omr'), { recursive: true });
    writeFileSync(join(OUT_DIR, 'omr', `${packedFileName(base)}.mpd`), corrected.text);
  }
  if (packed.missing.length) throw new Error(`${file}: ${packed.missing.join(', ')} not in the LDraw library (${LDRAW_DIR}/) or the model file`);
  Object.assign(titles, packed.titles);
  // The parts drawn without their print, only where there are any: the viewer's Warnings name them.
  models[base] = { primitives: packed.primitives, pieces: packed.pieces, ...(packed.unprinted.length ? { unprinted: packed.unprinted } : {}) };
  writeFileSync(join(OUT_DIR, `${packedFileName(base)}.mpd`), packed.text);
  const shapeNote = packed.shapes.length ? `, ${packed.shapes.length} shapes` : '';
  console.log(`${base}.mpd: ${packed.parts.length} parts${shapeNote}, ${packed.files} files, ${(packed.text.length / 1024).toFixed(0)} KB`);
}

writeFileSync(join(OUT_DIR, 'models.json'), JSON.stringify(models, null, 2) + '\n');
// The connection table of the sets packed from the OMR's files: the whole library's cut down to
// what their readings look up (see scripts/omr-table.ts), read by the viewer in place of the whole.
const library = JSON.parse(readFileSync(join('data', 'library-connections.json'), 'utf-8'));
const omrTableNow = await omrTable(library, omr.map(modelName).filter((m) => m in models), roles, models);
writeFileSync(OMR_TABLE, tableText(omrTableNow));
console.log(`Wrote ${OMR_TABLE}: ${Object.keys(omrTableNow.parts).length} parts`);
// Packed files of models no longer in models/ or the OMR's list (renamed or removed) go too.
const named = new Set(Object.keys(models).map((m) => `${packedFileName(m)}.mpd`));
for (const dir of [OUT_DIR, join(OUT_DIR, 'omr')]) {
  for (const file of existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.mpd')) : []) {
    if (!only.length && !named.has(file)) {
      rmSync(join(dir, file));
      console.log(`Removed ${join(dir, file)}: no such model`);
    }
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
