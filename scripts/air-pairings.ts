// data/air-pairings.json, for the viewer (decision 578): each set's pairings of hoseless ports
// (curated.airPairings, see pairTraces), by its model file's name without folder or extension, as
// the viewer names a model ("8851-Excavator", "8868-1 Air Tech Claw Rig"), so that it drives what
// the check drives. Written by npm run air-pairings; tests/air-pairings.test.ts keeps it in step.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

export function airPairingsByModel(): Record<string, unknown[]> {
  const out: Record<string, unknown[]> = {};
  for (const f of readdirSync('data/sets').filter((f) => f.endsWith('.json')).sort()) {
    const d = JSON.parse(readFileSync(`data/sets/${f}`, 'utf-8'));
    if (!d.curated?.airPairings?.length) continue;
    out[d.curated.model.replace(/^.*[\\/]/, '').replace(/\.(ldr|mpd|io)$/i, '')] = d.curated.airPairings;
  }
  return out;
}

if (process.argv[1]?.endsWith('air-pairings.ts')) {
  writeFileSync('data/air-pairings.json', JSON.stringify(airPairingsByModel(), null, 2) + '\n');
  console.log('Wrote data/air-pairings.json');
}
