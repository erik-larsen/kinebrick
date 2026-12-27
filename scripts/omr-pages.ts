// Writes data/omr-pages.json: the number of each set's page in the LDraw OMR
// (https://library.ldraw.org/omr/sets/<number>), from models/technic-sets.csv, for the link beside the
// author of an open model (src/author.ts). Run with: npm run omr-pages, after a change to that list.

import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const OMR_PAGES = 'data/omr-pages.json';

export function omrPages(csv = readFileSync('models/technic-sets.csv', 'utf-8')): Record<string, number> {
  const pages: Record<string, number> = {};
  for (const line of csv.split('\n')) {
    const set = /^(\d+-\d+),/.exec(line)?.[1];
    const page = /,https:\/\/library\.ldraw\.org\/omr\/sets\/(\d+)(?:,|\s*$)/.exec(line)?.[1];
    if (set && page) pages[set] = Number(page);
  }
  return pages;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const pages = omrPages();
  writeFileSync(OMR_PAGES, JSON.stringify(pages, null, 1) + '\n');
  console.log(`Wrote ${OMR_PAGES}: ${Object.keys(pages).length} sets`);
}
