// The Mechanisms panel's data, made when the site is built or served (see panels-plugin.ts).
declare module 'virtual:panels' {
  import type { Panel } from './panel-rows.ts';
  export const setOfModel: Record<string, string>;
  export const packedSizes: Record<string, number>;
  export const loadSet: Record<string, () => Promise<{ default: Record<string, Panel> }>>;
}
