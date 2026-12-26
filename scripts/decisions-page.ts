// Writes the page "Kinebrick Status" (named "Kinebrick Decisions" until 26 December 2026), in
// three sections: Q&A (each question Erik asked in the chat with its answer, word for word, kept
// by scripts/qa.ts until he says it is answered), Decisions (everything that waits for Erik:
// sign-offs, moves of main, sets to look at; and what was decided in the last week), and To do. The orchestrator keeps
// data/decisions.json current and publishes the page after each change (see docs/plan.md,
// "What Erik sees"). The page is scripts/decisions-page.html with the data put in.
// Everything decided, of any age, is on the decision log, the second page written here.
//
//   npm run decisions              writes dist/decisions.html
//   npm run decisions -- some/file writes it there instead

import { execSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const out = process.argv[2] ?? join('dist', 'decisions.html');
const data = JSON.parse(readFileSync(join('data', 'decisions.json'), 'utf-8'));
// Where preview and main stand comes from git, so the page cannot name an old commit.
// (A checkout that does not have the branch named, as GitHub's build may not, gives no commit.)
const short = (ref: string) => {
  try {
    return execSync(`git rev-parse --short=8 ${ref}`, { encoding: 'utf-8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
};
data.state.preview.commit = short('HEAD');
data.state.main.commit = short('origin/main');
// The web servers running on this computer now: each node process that listens on a port, named
// by the branch of the folder it runs in. Found afresh each time the page is written, so the page
// lists the servers that were up then.
function servers(): { label: string; url: string }[] {
  const run = (command: string) => {
    try {
      return execSync(command, { encoding: 'utf-8', stdio: ['ignore', 'pipe', 'ignore'] });
    } catch {
      return '';
    }
  };
  const found = new Map<number, string>();
  for (const line of run('lsof -nP -iTCP -sTCP:LISTEN').split('\n')) {
    const columns = line.trim().split(/\s+/);
    if (columns[0] !== 'node') continue;
    const port = Number(columns[8].split(':').pop());
    const folder = run(`lsof -a -p ${columns[1]} -d cwd -Fn`).split('\n').find((l) => l.startsWith('n'))?.slice(1);
    const branch = folder ? run(`git -C "${folder}" rev-parse --abbrev-ref HEAD`).trim() : '';
    if (branch) found.set(port, branch);
  }
  return [...found].sort((a, b) => a[0] - b[0]).map(([port, branch]) => ({ label: `Viewer on port ${port} (${branch})`, url: `http://localhost:${port}/` }));
}
data.servers = servers();
// The open questions and their answers (see scripts/qa.ts). A file from before the list has none.
data.qa = data.qa ?? [];
// Every numbered decision of docs/plan.md, newest first: the numbers Claude names in the chat
// ("decision 574"). They are the entries of the plan's last "Decisions, made" section, which
// runs on from 1; each is its number and its heading sentence.
function numbered(): { n: number; title: string }[] {
  const plan = readFileSync(join('docs', 'plan.md'), 'utf-8');
  const from = plan.lastIndexOf('\n## Decisions, made');
  const to = plan.indexOf('\n## ', from + 1);
  const section = plan.slice(from, to < 0 ? undefined : to);
  const found: { n: number; title: string }[] = [];
  for (const m of section.matchAll(/^(\d+)\. \*\*(.+?)\*\*/gm)) found.push({ n: Number(m[1]), title: m[2] });
  return found.reverse();
}
const log = numbered();
// The page says when it was written, in this Mac's time.
const now = new Date();
const two = (n: number) => String(n).padStart(2, '0');
data.updated = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())} ${two(now.getHours())}:${two(now.getMinutes())}`;
// What was decided: the decisions page keeps the last week's entries, newest first, and says how
// many older ones the decision log holds. The log gets them all.
const decided: { date: string; n?: string; what: string }[] = [...data.done].reverse();
const weekAgo = new Date(now.getTime() - 7 * 24 * 3600 * 1000);
const since = `${weekAgo.getFullYear()}-${two(weekAgo.getMonth() + 1)}-${two(weekAgo.getDate())}`;
data.done = decided.filter((d) => d.date >= since);
data.older = decided.length - data.done.length;
const page = readFileSync(join('scripts', 'decisions-page.html'), 'utf-8');
// "</" is written "<\/" so that no text in the data can end the page's script early.
const filled = page.replace('/*DATA*/null', () => JSON.stringify(data).replaceAll('</', '<\\/'));
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, filled);
// The decision log, a page of its own beside the decisions page: every numbered decision of the
// plan, newest first, with the decisions page's own styles. For looking up a number named in the chat.
const style = page.slice(page.indexOf('<meta name="claude:viewport-fit-sides"'), page.indexOf('</style>') + '</style>'.length);
const logPage = `<title>Kinebrick Decision Log</title>
${style}
<div class="page">
  <header>
    <h1>Kinebrick Decision Log</h1>
    <p class="muted small">Updated ${data.updated}. Two lists, each newest first. What waits for you now is on the page Kinebrick Status.</p>
  </header>
  <section>
    <h2>What you were asked, and what you answered</h2>
    <p class="muted small">${decided.length} entries: each thing that was put to you or that you ordered, with your words where you gave them, and what was done with it. The last week's are on the page Kinebrick Status too.</p>
    <ul class="plain log" id="asked"></ul>
  </section>
  <section>
    <h2>The plan's numbered decisions</h2>
    <p class="muted small">Every numbered decision of the plan (docs/plan.md): ${log.length} in all. These are the numbers Claude names in the chat, as in "decision 574". Most are Claude's own rulings on design and on the sessions' work, made since you handed design to it on 12 November. Where a decision records your words, its line says so.</p>
    <ul class="plain log" id="log"></ul>
  </section>
</div>
<script>
const ASKED = ${JSON.stringify(decided).replaceAll('</', '<\\/')};
const LOG = ${JSON.stringify(log).replaceAll('</', '<\\/')};
const asked = document.getElementById('asked');
for (const d of ASKED) {
  const li = document.createElement('li');
  const w = document.createElement('time'); w.textContent = d.date;
  const n = document.createElement('span'); n.className = 'n'; n.textContent = d.n ? 'No. ' + d.n : '';
  const t = document.createElement('span'); t.textContent = d.what;
  li.append(w, n, t); asked.appendChild(li);
}
const list = document.getElementById('log');
for (const d of LOG) {
  const li = document.createElement('li');
  const n = document.createElement('span'); n.className = 'n'; n.textContent = 'No. ' + d.n;
  const t = document.createElement('span'); t.textContent = d.title;
  li.append(n, t); list.appendChild(li);
}
</script>
`;
writeFileSync(join(dirname(out), 'decision-log.html'), logPage);
console.log(`${data.qa.length} questions, ${data.waiting.length} waiting, ${data.coming.length} to do, ${decided.length} decided (${data.done.length} of the last week on the page): written to ${out}`);
