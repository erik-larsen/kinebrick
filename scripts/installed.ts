// Whether the installed three-mesh-bvh is the one package.json asks for. A worktree whose node_modules
// come from another folder can have an older one, and then nothing fails: on 28 December 2026 version
// 0.9.16 under code that needs 0.10.1 measured some distances too long, and records and tests were made
// with it. So these stop where it is another: whatever runs through the machine's pool, the function check,
// the sweep and the other scripts that drive the viewer (all of them import check-pool.ts), and the tests
// (tests/global-setup.ts). The viewer's dev server says so and goes on (see installedPlugin).

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';

const PACKAGE = 'three-mesh-bvh';

// Whether version `have` is one that `asked` allows: "0.10.1" that one alone; "^0.10.1" it or a later one
// with the same first number that is not 0, as npm reads it. Any other form is not known here, and allows none.
export function allowed(asked: string, have: string): boolean {
  if (!/^\^?\d+\.\d+\.\d+$/.test(asked) || !/^\d+\.\d+\.\d+$/.test(have)) return false;
  if (!asked.startsWith('^')) return asked === have;
  const least = asked.slice(1).split('.').map(Number);
  const is = have.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    if (is[i] !== least[i]) return is[i] > least[i] && least.slice(0, i).some((n) => n > 0);
  }
  return true;
}

// What is wrong with the package installed in the checkout at `root`, in one line, or null.
export function notAsAsked(root: string): string | null {
  const asked: string = JSON.parse(readFileSync(join(root, 'package.json'), 'utf-8')).dependencies[PACKAGE];
  const file = join(root, 'node_modules', PACKAGE, 'package.json');
  const have: string = existsSync(file) ? JSON.parse(readFileSync(file, 'utf-8')).version : 'none';
  if (allowed(asked, have)) return null;
  return `${PACKAGE} ${have} is installed here, and package.json asks for ${asked}: run npm ci in this worktree (${root}); if its node_modules is a link to another folder, remove the link first.`;
}

// Stops the program with that line.
export function stopIfNotAsAsked(): void {
  const wrong = notAsAsked(join(import.meta.dirname, '..'));
  if (wrong === null) return;
  console.error(wrong);
  process.exit(1);
}

// The viewer's part of it (see vite.config.ts): the dev server says the line in its own output as it
// starts, and in the console of each page it serves, which goes on. The built site needs none: its library is
// the one it was built with.
export function installedPlugin(root: string): Plugin {
  return {
    name: 'installed-packages',
    apply: 'serve',
    configureServer(server) {
      const wrong = notAsAsked(root);
      if (wrong !== null) server.config.logger.error(wrong);
    },
    transformIndexHtml() {
      const wrong = notAsAsked(root);
      return wrong === null ? [] : [{ tag: 'script', children: `console.error(${JSON.stringify(wrong).replaceAll('<', '\\u003c')});`, injectTo: 'head-prepend' }];
    },
  };
}
