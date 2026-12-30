import { expect, it } from 'vitest';
import config from '../vite.config.ts';

// GitHub sends a .mpd whole and a .ldr compressed (see vite.config.ts), so the built site has no .mpd.
it('builds a model file as .ldr, and every other file under its own ending', () => {
  const name = (config as any).build.rollupOptions.output.assetFileNames;
  expect(name({ names: ['8448-Super Car.mpd'] })).toBe('assets/[name]-[hash].ldr');
  expect(name({ names: ['colours.ldr'] })).toBe('assets/[name]-[hash][extname]');
  expect(name({ names: ['index.css'] })).toBe('assets/[name]-[hash][extname]');
});
