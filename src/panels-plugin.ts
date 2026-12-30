// The Mechanisms panel's data (see panel-rows.ts), made from the records (the panel test's too) when the site is built or
// served: the module "virtual:panels" gives, by model (its file's name, as panelName gives it),
// the set it is of, and a loader for that set's panels, each set's in a small file of its own. And each packed
// model's size in bytes, for how much there is to load: a file sent compressed gives only its compressed length.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';
import { type Panel, panelName, panelsOf, trainPanel } from './panel-rows.ts';

const INDEX = 'virtual:panels';
const SET = 'virtual:panel/';

export function panelsPlugin(root: string): Plugin {
  const read = (path: string) => JSON.parse(readFileSync(join(root, path), 'utf8'));
  const setsDir = join(root, 'data/sets');
  const sets = () => readdirSync(setsDir).filter((f) => /^\d[^/]*-\d+\.json$/.test(f)).map((f) => f.replace(/\.json$/, ''));
  const packedSizes = () => Object.fromEntries(readdirSync(join(root, 'packed')).filter((f) => f.endsWith('.mpd')).map((f) => [f.replace(/\.mpd$/, ''), statSync(join(root, 'packed', f)).size]));
  const panels = (set: string): Record<string, Panel> => {
    const viewer = existsSync(join(root, `data/viewer/${set}.json`)) ? read(`data/viewer/${set}.json`) : null;
    const played = existsSync(join(root, `data/panel/${set}.json`)) ? read(`data/panel/${set}.json`) : null;
    const made = panelsOf(set, read(`data/sets/${set}.json`), viewer, read('data/holds.json'), read('data/mechanisms.json').kinds, played);
    return Object.fromEntries([...made].filter(([, p]) => p.rows.length || p.cannot.length || p.trial.length || p.hangs?.length).map(([model, p]) => [panelName(model), p]));
  };
  // The train layouts' panels (see trainPanel), each by its set as "trains/<set>" and its model as
  // "trains/<model>": a layout may have a Technic set's name (the 10001 Metroliner is both).
  const trainsDir = join(root, 'data/trains');
  const trainSets = () => (existsSync(trainsDir) ? readdirSync(trainsDir).filter((f) => f.endsWith('.json')).map((f) => f.replace(/\.json$/, '')) : []);
  const trainPanels = (set: string): Record<string, Panel> => {
    const record = read(`data/trains/${set}.json`);
    const played = existsSync(join(root, `data/panel/trains/${set}.json`)) ? read(`data/panel/trains/${set}.json`) : null;
    const panel = trainPanel(set, record, read('data/holds.json'), played);
    return panel.rows.length || panel.cannot.length || panel.trial.length ? { [`trains/${panelName(record.curated.model)}`]: panel } : {};
  };
  const panelsFor = (id: string) => (id.startsWith('trains/') ? trainPanels(id.slice('trains/'.length)) : panels(id));
  return {
    name: 'mechanisms-panels',
    // The dev server makes the modules afresh when a record they're made from changes, or is added
    // or taken away (a panel test's first record of a set: data/panel/trains was written whole by
    // the train benchmark, and the card showed no row until the server started again). A page loaded
    // after that gets the new rows.
    configureServer(server) {
      const afresh = (file: string) => {
        if (!/[\\/]data[\\/](sets[\\/]|trains[\\/]|viewer[\\/]|panel[\\/]|holds\.json|mechanisms\.json)|[\\/]packed[\\/][^\\/]*\.mpd$/.test(file)) return;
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
        for (const set of [...sets(), ...trainSets().map((t) => `trains/${t}`)]) {
          const own = Object.keys(panelsFor(set));
          if (!own.length) continue;
          for (const model of own) models[model] = set;
          loaders.push(`${JSON.stringify(set)}: () => import(${JSON.stringify(SET + set)})`);
        }
        return `export const setOfModel = ${JSON.stringify(models)};\nexport const packedSizes = ${JSON.stringify(packedSizes())};\nexport const loadSet = {\n${loaders.join(',\n')}\n};\n`;
      }
      if (id.startsWith('\0' + SET)) {
        const set = id.slice(1 + SET.length);
        return `export default ${JSON.stringify(panelsFor(set))};\n`;
      }
      return null;
    },
  };
}
