// The Mechanisms panel's data, made when the site is built or served (see panels-plugin.ts).
declare module 'virtual:panels' {
  import type { Panel } from './panel-rows.ts';
  export const setOfModel: Record<string, string>;
  export const earlyModels: string[]; // the models whose first row's reading can be asked for before the model is loaded (see early-helper.ts)
  export const loadSet: Record<string, () => Promise<{ default: Record<string, Panel> }>>;
}
