// Who made the open model, and on what terms, as its own file says: the line under the model menu.

export interface Credit {
  author: string;
  licence: string | null;
}

// The author and the licence in the header of a model's text, word for word (the first file's, of an .mpd: the
// ones after it are its submodels and the parts it brings). Null where it names no author.
export function creditOf(text: string): Credit | null {
  let author = '';
  let licence: string | null = null;
  let files = 0;
  for (const line of text.split(/\r?\n/)) {
    if (/^\s*[1-5]\s/.test(line) || (/^\s*0\s+FILE\b/.test(line) && ++files > 1)) break;
    author ||= /^\s*0\s+Author:\s*(.*?)\s*$/.exec(line)?.[1] ?? '';
    licence ??= /^\s*0\s+!LICENSE\s+(.*?)\s*$/.exec(line)?.[1] ?? null;
  }
  return author ? { author, licence } : null;
}

// Puts the line in `line`: the author, a link to the set's page in the LDraw OMR where there is one, and the
// licence. Cut at the card's width, it has the whole of it as its tooltip. Empty for a model with no author.
export function showCredit(line: HTMLElement, credit: Credit | null, page: string | null) {
  line.replaceChildren();
  line.title = '';
  if (!credit) return;
  line.append(`Model by ${credit.author}`);
  if (page) line.append(' · ', Object.assign(document.createElement('a'), { href: page, target: '_blank', rel: 'noopener', textContent: 'LDraw OMR' }));
  if (credit.licence) line.append(` · ${credit.licence}`);
  line.title = line.textContent ?? '';
}
