// Runs once, before all test files (see vite.config.ts): no test runs with a package that is not the one
// package.json asks for.
import { stopIfNotAsAsked } from '../scripts/installed.ts';

export function setup() {
  stopIfNotAsAsked();
}
