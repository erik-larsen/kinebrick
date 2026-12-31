// The files the function check (check-functions.ts) reads by its imports, as the bundler follows them, and whether a
// change touches any. One that touches none, nor anything the check opens by its path, can't change a result.
//
//   npx tsx scripts/check-reads.ts
//       Lists the files.
//   npx tsx scripts/check-reads.ts <commit> <commit>
//       Names those of them that differ between the two commits, and what differs of what the check opens by its path.
//
// The list leaves out what the check opens by its path as it runs: the sets' lists and records and all else in data/,
// the packed models in packed/, the models in models/, and the libraries, by package.json and package-lock.json. All
// these are in git, so the second form names their changes too, in a line of their own. Not in git, and so named by
// neither: the parts library in ldraw/ and the downloaded models in omr/. Left out as well is scripts/mechanisms.ts,
// which the check starts once its results are written.
// The files are read as they are checked out. That does for any two commits near by: where the check reads another
// file at one of them, a file that imports it differs, and is named.

import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const CHECK = 'scripts/check-functions.ts';
const BY_PATH = /^(data|packed|models)\/|^package(-lock)?\.json$/;

// The files the check reads by its imports, itself included, by their paths from the repository's top.
export async function checkReads(): Promise<string[]> {
  const { build } = await import('esbuild');
  const { metafile } = await build({ entryPoints: [CHECK], bundle: true, write: false, metafile: true, platform: 'node', format: 'esm', packages: 'external', logLevel: 'error' });
  return Object.keys(metafile.inputs).sort();
}

// Of the files that changed: those the check reads by its imports, those it may open by their path, and the others.
export function touched(changed: string[], reads: string[]): { read: string[]; byPath: string[]; others: string[] } {
  const known = new Set(reads);
  const read = changed.filter((f) => known.has(f));
  const byPath = changed.filter((f) => !known.has(f) && BY_PATH.test(f));
  return { read, byPath, others: changed.filter((f) => !known.has(f) && !BY_PATH.test(f)) };
}

// The files that differ between two commits. A file renamed counts under both its names.
export function changedBetween(from: string, to: string): string[] {
  return execFileSync('git', ['diff', '--name-only', '--no-renames', '-z', from, to, '--'], { encoding: 'utf-8' }).split('\0').filter((f) => f);
}

async function main() {
  const commits = process.argv.slice(2);
  if (commits.length !== 0 && commits.length !== 2) {
    console.error('Usage: npx tsx scripts/check-reads.ts [<commit> <commit>]');
    process.exit(2);
  }
  const reads = await checkReads();
  if (!commits.length) return console.log(`${reads.join('\n')}\n${reads.length} files`);
  const { read, byPath, others } = touched(changedBetween(commits[0], commits[1]), reads);
  console.log(`Of the ${reads.length} files the check reads by its imports, changed: ${read.join(', ') || 'none'}`);
  console.log(`Of what it opens by its path, changed: ${byPath.join(', ') || 'none'}`);
  console.log(`Changed besides: ${others.length} files the check doesn't read`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
