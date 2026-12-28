# Runs the pieces measure (piecesTried in check-functions.ts) for functions of sets, one process at a time.
#   python3 scripts/pieces-trial.py <out.jsonl> <limit seconds> <jobs> <set or set:function> ...    ("all": every set)
# A function whose record says it works; one line for each control's way. What is in the file already is left out.
import json, os, subprocess, sys, glob, time
from concurrent.futures import ThreadPoolExecutor
out, limit, jobs, names = os.path.abspath(sys.argv[1]), int(sys.argv[2]), int(sys.argv[3]), sys.argv[4:]
if names == ['all']: names = sorted(os.path.basename(p)[:-5] for p in glob.glob('data/sets/*-*.json'))
done = set()
if os.path.exists(out + '.done'): done = set(open(out + '.done').read().split('\n'))
todo = []
for name in names:
    set_, _, one = name.partition(':')
    path = f'data/sets/{set_}.json'
    d = json.load(open(path))
    for i, g in enumerate((d.get('generated') or {}).get('functions') or []):
        if g.get('result') != 'works' or (one and int(one) != i + 1) or f'{set_}:{i + 1}' in done: continue
        todo.append((g.get('seconds') or 0, set_, i + 1, path))
todo.sort(reverse=True)
def run(job):
    _, set_, n, path = job
    env = {**os.environ, 'KINEBRICK_PIECES': f'{out}.{set_}.{n}', 'KINEBRICK_PIECES_OF': str(n)}
    t = time.time()
    r = subprocess.Popen(['node', '--import', 'tsx', '--max-old-space-size=8000', 'scripts/check-functions.ts', '--one', path, '--only', str(n - 1)], stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True, env=env)
    try: _, err = r.communicate(timeout=limit); how = 'ok' if r.returncode == 0 else 'failed: ' + err.strip()[-200:]
    except subprocess.TimeoutExpired: r.kill(); r.communicate(); how = 'over its time'
    lines = open(env['KINEBRICK_PIECES']).read().split('\n')[:-1] if os.path.exists(env['KINEBRICK_PIECES']) else []
    with open(out, 'a') as f:
        for l in lines: f.write(json.dumps({'set': set_, **json.loads(l)}) + '\n')
    if os.path.exists(env['KINEBRICK_PIECES']): os.remove(env['KINEBRICK_PIECES'])
    with open(out + '.done', 'a') as f: f.write(f'{set_}:{n}\n')
    print(f'{set_} fn {n}: {len(lines)} ways, {how}, {time.time() - t:.0f} s', flush=True)
with ThreadPoolExecutor(jobs) as pool: list(pool.map(run, todo))
print('done', len(todo))
