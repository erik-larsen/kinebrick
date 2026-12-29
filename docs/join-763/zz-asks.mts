// Every kind of reading a set's checks have asked for (their kept logs), made on this worktree's code: one digest each.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { homedir } from 'node:os';
const root = process.cwd();
const { loadModel } = await import(root + '/scripts/load-model.ts');
const { sameReadings } = await import(root + '/scripts/readings.ts');
const out = process.argv[2];
for (const set of process.argv.slice(3)) {
  const j = JSON.parse(readFileSync('data/sets/' + set, 'utf-8'));
  const asks = new Map<string, Map<string, any>>();
  for (const m of new Set<string>([j.curated.model, ...j.curated.functions.flatMap((f: any) => (f.model ? [f.model] : []))])) asks.set(m, new Map([['loaded', { kind: 'read', built: true, got: '' }]]));
  const f = `${homedir()}/.cache/kinebrick/readings/${j.generated?.replay?.readings}.json.gz`;
  const kept = existsSync(f);
  if (kept) for (const p of JSON.parse(gunzipSync(readFileSync(f)).toString())) for (const r of p.readings) r.log.forEach((x: any, i: number) => { if (i && asks.has(r.model) && !x.odd) asks.get(r.model)!.set(JSON.stringify({ ...x, got: undefined }), x); });
  const res: any = { kept, models: {} };
  for (const [m, a] of asks) {
    try {
      const loaded = await loadModel(m, m.startsWith('omr/'));
      const answers = new Map<string, string>();
      const list = [...a.values()];
      for (const [i, x] of list.entries()) try { sameReadings(loaded, i ? [{ ...list[0], got: answers.get(JSON.stringify({ ...list[0], got: undefined })) }, x] : [x], answers); } catch (e) { answers.set(`failed ${i}`, String(e).slice(0, 80)); }
      res.models[m] = [...answers];
    } catch (e) { res.models[m] = String(e).slice(0, 200); }
  }
  writeFileSync(`${out}/${set}`, JSON.stringify(res));
}
