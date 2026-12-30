/// <reference types="vitest/config" />
import { createReadStream, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig } from 'vite';
import { configDefaults } from 'vitest/config';
import { installedPlugin } from './scripts/installed.ts';
import { panelsPlugin } from './src/panels-plugin.ts';

const builtName = (name = '') => (/\.mpd$/i.test(name) ? 'assets/[name]-[hash].ldr' : 'assets/[name]-[hash][extname]');

export default defineConfig({
  // Relative paths, so the built site works wherever it's served from (such as
  // erik-larsen.github.io/kinebrick/).
  base: './',
  // The site's icons and web app manifest, copied beside the page as they are (in place of
  // Vite's public/ folder), so the manifest's icon paths hold.
  publicDir: 'media/favicons',
  // three.js makes the one script about 650 KB; that's expected, so don't warn about it.
  // A model file is built as .ldr, not .mpd: GitHub takes .mpd for a kind of video and sends it whole, where it sends
  // .ldr compressed, 6.7 times smaller. The page asks for each by the name it was built with; the files here keep theirs.
  build: { chunkSizeWarningLimit: 1000, rollupOptions: { output: { assetFileNames: (file) => builtName(file.names[0]) } } },
  // Serve a plain 404 for missing files, rather than the page itself.
  appType: 'mpa',
  plugins: [
    // The Mechanisms panel's data, from the sets' records (see src/panels-plugin.ts).
    panelsPlugin(import.meta.dirname),
    // Says so where the installed collision library is not the one asked for (see scripts/installed.ts).
    installedPlugin(import.meta.dirname),
    {
      // A test's kin.jointAngles[…] is read through tests/angles.ts, which knows the loose pins. Imported by its
      // whole path, as there are tests in tests/sets too.
      name: 'angles-of-loose-pins',
      transform: (code: string, id: string) =>
        id.endsWith('.test.ts') && code.includes('kin.jointAngles[') ? `import { told } from ${JSON.stringify(join(import.meta.dirname, 'tests/angles.ts'))};${code.replace(/([\w.]*\bkin)\.jointAngles\[/g, 'told($1)[')}` : undefined,
    },
    {
      // The dev server serves a file whose name has a # or an & in it (the 42125 Ferrari 488 GTE AF
      // CORSE #51's; the 42106 Stunt Show Truck & Bike's): the viewer asks for it with the # written
      // %23 and the & %26, and Vite, decoding the address, would cut the name at the # and answers
      // 404 for the & (decision 250 of 2026-11-20: the 42106 never opened).
      name: 'files-named-with-a-hash',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          const path = decodeURIComponent((req.url ?? '').split('?')[0]);
          const file = join(server.config.root, path);
          if (!/[#&]/.test(path) || !file.startsWith(server.config.root + '/') || !existsSync(file) || !statSync(file).isFile()) return next();
          res.setHeader('Content-Type', 'text/plain; charset=utf-8');
          createReadStream(file).pipe(res);
        });
      },
    },
  ],
  server: {
    // Don't watch the large libraries for changes.
    watch: { ignored: ['**/ldraw/**', '**/ldcad-shadow/**', '**/reference/**'] },
  },
  // Many tests drive a whole model through many steps; on GitHub's machines, which run them
  // a few times slower, some take tens of seconds. Other sessions' git worktrees, under
  // .claude/, have tests of their own, which aren't this checkout's.
  // At most 6 test processes at a time: on a 12-core machine the default of 11 took about 12,500 MB
  // at the peak against 9,500 MB with 6, for the same 105 seconds (measured 2026-12-03).
  test: { testTimeout: 120000, maxWorkers: 6, globalSetup: ['tests/global-setup.ts'], setupFiles: ['tests/setup.ts'], exclude: [...configDefaults.exclude, '.claude/**'] },
});
