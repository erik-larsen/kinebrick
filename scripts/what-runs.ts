// What of this account runs on this machine, and whether it sleeps by itself. Reads only. For a test runner
// (dispatch.ts script … scripts/what-runs.ts 1972-1); the set named plays no part. Never to be merged.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { homedir, tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';

const ask = (command: string, ...args: string[]) => {
  try {
    return execFileSync(command, args, { encoding: 'utf-8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 60_000, maxBuffer: 64 * 1024 * 1024 }).trim();
  } catch (err) {
    const { message, stdout, stderr } = err as { message: string; stdout?: string; stderr?: string };
    return `${stdout ?? ''}${stderr ?? ''}(${message.split('\n')[0].slice(0, 160)})`;
  }
};
const mac = process.platform === 'darwin';
const rows = ask('ps', '-axww', '-o', 'pid=,ppid=,etime=,user=,command=').split('\n').map((line) => line.trim()).filter((line) => line.split(/\s+/)[3]?.startsWith(userInfo().username.slice(0, 7)));
const ours = rows.filter((line) => /runner|kinebrick|vite|playwright|chrome|headless|drags/i.test(line));
console.log(`${rows.length} processes of ${userInfo().username}; ${ours.length} that name the runner, the project, a viewer or a browser:`);
for (const line of ours) console.log(`  ${line.slice(0, 200)}`);
console.log('left in the temporary folder:', readdirSync(tmpdir()).filter((name) => /kinebrick|playwright/.test(name)).join(', ') || 'nothing');
const browsers = join(homedir(), mac ? 'Library/Caches/ms-playwright' : '.cache/ms-playwright');
console.log(`${browsers}:`, existsSync(browsers) ? `${readdirSync(browsers).join(', ')}\n${ask('du', '-sk', ...readdirSync(browsers).map((name) => join(browsers, name)))}` : 'not there');
if (mac) console.log(ask('pmset', '-g', 'custom'), '\n', ask('pmset', '-g', 'assertions'));
else {
  for (const key of ['sleep-inactive-ac-type', 'sleep-inactive-ac-timeout']) console.log(key, ask('gsettings', 'get', 'org.gnome.settings-daemon.plugins.power', key));
  console.log(ask('systemctl', 'is-enabled', 'sleep.target', 'suspend.target'));
}
