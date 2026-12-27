// data/obstacles.json, for the viewer: the things that stand in each model's way (the sets'
// curated.obstacles, see src/obstacles.ts), by the model file's name without folder or extension, as
// data/air-pairings.json has its pairings. Written by npm run obstacles; tests/obstacles.test.ts keeps
// it in step.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import type { Obstacle } from '../src/obstacles.ts';

export function obstaclesByModel(): Record<string, Obstacle[]> {
  const out: Record<string, Obstacle[]> = {};
  for (const f of readdirSync('data/sets').filter((f) => f.endsWith('.json')).sort()) {
    const { curated } = JSON.parse(readFileSync(`data/sets/${f}`, 'utf-8'));
    if (curated?.obstacles?.length) out[curated.model.replace(/^.*[\\/]/, '').replace(/\.(ldr|mpd|io)$/i, '')] = curated.obstacles;
  }
  return out;
}

if (process.argv[1]?.endsWith('obstacles.ts')) {
  writeFileSync('data/obstacles.json', JSON.stringify(obstaclesByModel(), null, 2) + '\n');
  console.log('Wrote data/obstacles.json');
}
