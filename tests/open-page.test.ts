import { describe, expect, it } from 'vitest';
import { opened, openModel, viewerAt } from '../scripts/drags/open-page.ts';

// Whether a page of the viewer has opened the model that a script asked it for (scripts/drags/open-page.ts).
describe('opening a model for a page test', () => {
  const page = (kinebrick: unknown, summary = 'Working out how it moves…') => new Function('window', 'document', `return ${opened}`)({ kinebrick }, { getElementById: () => ({ textContent: summary }) }) as string | null;
  const model = (parts: number, poses: number) => ({ parts: Array(parts).fill({}), kin: { poses: Array(poses).fill({}) } });

  it('takes the address with a slash at its end or without', () => {
    expect(['http://localhost:5197/', 'http://localhost:5197'].map(viewerAt)).toEqual(['http://localhost:5197', 'http://localhost:5197']);
  });

  it('is open once parts stand there, and waits until then', () => {
    expect(page(undefined)).toBeNull();
    expect(page(model(224, 0))).toBeNull();
    expect(page(model(224, 30))).toBe('open');
  });

  it('comes to an end in words where no model will come', () => {
    expect(page(model(0, 1))).toBe('the page has finished with no part in it');
    expect(page(undefined, "Error: omr/x.mpd isn't kept in this browser Try again")).toBe(`the page says "Error: omr/x.mpd isn't kept in this browser"`);
  });

  it('fails at once then, naming the address', async () => {
    const asked = (came: string) => ({ goto: async () => null, waitForFunction: async () => ({ jsonValue: async () => came }) }) as any;
    await expect(openModel(asked('open'), 'http://localhost:1/?file=omr%2Fx.mpd', 1)).resolves.toBeUndefined();
    await expect(openModel(asked('the page has finished with no part in it'), 'http://localhost:1/?file=omr%2Fx.mpd', 1)).rejects.toThrow('no model at http://localhost:1/?file=omr/x.mpd: the page has finished with no part in it');
  });
});
