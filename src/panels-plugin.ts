// The Mechanisms panel's data (see panel-rows.ts), made from the records (the panel test's too) when the site is built or
// served: the module "virtual:panels" gives, by model (its file's name, as panelName gives it),
// the set it is of, and a loader for that set's panels, each set's in a small file of its own; and the models
// whose helper the page makes as it opens (`earlyModels`).
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';
import { type Panel, panelName, panelsOf, rowsToRead } from './panel-rows.ts';

const INDEX = 'virtual:panels';
const SET = 'virtual:panel/';

export function panelsPlugin(root: string): Plugin {
  const read = (path: string) => JSON.parse(readFileSync(join(root, path), 'utf8'));
  const setsDir = join(root, 'data/sets');
  const sets = () => readdirSync(setsDir).filter((f) => /^\d[^/]*-\d+\.json$/.test(f)).map((f) => f.replace(/\.json$/, ''));
  const panels = (set: string): Record<string, Panel> => {
    const viewer = existsSync(join(root, `data/viewer/${set}.json`)) ? read(`data/viewer/${set}.json`) : null;
    const played = existsSync(join(root, `data/panel/${set}.json`)) ? read(`data/panel/${set}.json`) : null;
    const made = panelsOf(set, read(`data/sets/${set}.json`), viewer, read('data/holds.json'), read('data/mechanisms.json').kinds, played);
    return Object.fromEntries([...made].filter(([, p]) => p.rows.length || p.cannot.length || p.trial.length || p.hangs?.length).map(([model, p]) => [panelName(model), p]));
  };
  // Whether the page may ask for the reading of the model's first row before it has loaded the model (see
  // early-helper.ts): a row of its card frees pins, its first collision pass is kept, and its kept pins are all that
  // turn as loaded, with no string. Made from the very files the page then reads, as the site is built or served,
  // so it can't fall behind them. The page asks again once it has the model (canReadEarly).
  const readsEarly = (model: string, panel: Panel): boolean => {
    const kept = `data/pivots/${model}.json`;
    if (!rowsToRead(panel.rows, new Set()).length || !existsSync(join(root, kept)) || !existsSync(join(root, `data/collisions/${model}.json`))) return false;
    const { more, string } = read(kept);
    return !more && !string;
  };
  return {
    name: 'mechanisms-panels',
    // The dev server makes the modules afresh when a record they're made from changes, or is added
    // or taken away (a panel test's first record of a set: the train owner's card showed no row
    // until the server started again; the same mend as on preview-train, 5d5d0c9e). A page loaded
    // after that gets the new rows.
    configureServer(server) {
      const afresh = (file: string) => {
        if (!/[\\/]data[\\/](sets[\\/]|viewer[\\/]|panel[\\/]|pivots[\\/]|collisions[\\/]|holds\.json|mechanisms\.json)/.test(file)) return;
        for (const id of [...server.moduleGraph.idToModuleMap.keys()]) {
          if (id === '\0' + INDEX || id.startsWith('\0' + SET)) server.moduleGraph.invalidateModule(server.moduleGraph.getModuleById(id)!);
        }
      };
      for (const event of ['change', 'add', 'unlink'] as const) server.watcher.on(event, afresh);
    },
    resolveId: (id) => (id === INDEX || id.startsWith(SET) ? '\0' + id : null),
    load(id) {
      if (id === '\0' + INDEX) {
        const models: Record<string, string> = {};
        const loaders: string[] = [];
        const early: string[] = [];
        for (const set of sets()) {
          const own = Object.entries(panels(set));
          if (!own.length) continue;
          for (const [model, panel] of own) {
            models[model] = set;
            if (readsEarly(model, panel)) early.push(model);
          }
          loaders.push(`${JSON.stringify(set)}: () => import(${JSON.stringify(SET + set)})`);
        }
        return `export const setOfModel = ${JSON.stringify(models)};\nexport const earlyModels = ${JSON.stringify(early)};\nexport const loadSet = {\n${loaders.join(',\n')}\n};\n`;
      }
      if (id.startsWith('\0' + SET)) {
        const set = id.slice(1 + SET.length);
        return `export default ${JSON.stringify(panels(set))};\n`;
      }
      return null;
    },
  };
}
