import type { Page } from 'playwright';

// The viewer's address as the scripts take it, with no slash at its end: they add "/?file=..." to it, and on a page
// opened as "//?file=..." a model asked for by its file never loads (30 December 2026: the 42114 and the
// 42042 waited four minutes each on that, while models asked for by their packed name opened).
export const viewerAt = (address: string): string => address.replace(/\/+$/, '');

// What a page has come to, asked in it: 'open' once a model with parts stands there, null while it still loads, or in
// words why none will: what the page itself says, or that it finished with no model.
export const opened = `(() => {
  const said = document.getElementById('summary')?.textContent ?? '';
  if (/^(Error|Can't open)/.test(said)) return 'the page says "' + said.replace(/\\s*Try again\\s*$/, '').trim() + '"';
  const k = window.kinebrick;
  if (!k?.kin || !k.parts) return null;
  if (!k.parts.length) return 'the page has finished with no part in it';
  return k.kin.poses.length > 0 ? 'open' : null;
})()`;

// Opens `address` and waits for its model, at most `most` ms. Fails at once where the page comes to an end without one.
export async function openModel(page: Page, address: string, most: number): Promise<void> {
  await page.goto(address);
  const came = (await (await page.waitForFunction(opened, null, { timeout: most })).jsonValue()) as string;
  if (came !== 'open') throw new Error(`no model at ${decodeURIComponent(address)}: ${came}`);
}
