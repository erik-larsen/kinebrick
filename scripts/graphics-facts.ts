// What this machine has for a browser's graphics. Reads only: starts no browser and installs nothing. For a test runner
// (dispatch.ts script … scripts/graphics-facts.ts 1972-1); the set named plays no part. Never to be merged.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { homedir, release, totalmem, type } from 'node:os';
import { join } from 'node:path';

const ask = (command: string, ...args: string[]) => {
  let said = '';
  try {
    said = execFileSync(command, args, { encoding: 'utf-8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 60_000 }).trim();
  } catch (err) {
    const { message, stdout, stderr } = err as { message: string; stdout?: string; stderr?: string };
    said = `${stdout ?? ''}${stderr ?? ''}(${message.split('\n')[0].slice(0, 160)})`;
  }
  console.log(`$ ${command} ${args.join(' ')}\n${said}\n`);
};
const list = (folder: string) => console.log(`${folder}: ${existsSync(folder) ? readdirSync(folder).join(', ') || 'empty' : 'not there'}\n`);

console.log(type(), release(), process.arch, Math.round(totalmem() / 2 ** 30), 'GB');
ask('id');
ask('who');
if (process.platform === 'darwin') {
  ask('sw_vers');
  ask('system_profiler', 'SPDisplaysDataType');
  ask('stat', '-f', '%Su', '/dev/console');
  ask('launchctl', 'managername');
  ask('sysctl', '-n', 'machdep.cpu.brand_string');
  list(join(homedir(), 'Library/Caches/ms-playwright'));
  ask('df', '-h', homedir());
} else {
  ask('sh', '-c', 'lspci -nnk | grep -iA3 -E "vga|3d|display"');
  ask('ls', '-l', '/dev/dri');
  ask('sh', '-c', 'cat /proc/driver/nvidia/version; ls /usr/share/vulkan/icd.d /usr/share/glvnd/egl_vendor.d');
  ask('nvidia-smi', '-L');
  ask('loginctl', 'list-sessions');
  ask('sh', '-c', 'cat /etc/os-release | head -4');
  // The packages Playwright's browser asks for on Ubuntu, by its own list: which are here.
  ask(process.execPath, 'node_modules/playwright/cli.js', 'install-deps', '--dry-run', 'chromium');
  ask('sh', '-c', 'ldconfig -p | grep -E "libnss3|libnspr4|libatk-1|libatk-bridge|libcups|libdrm|libgbm|libxkbcommon.so|libXcomposite|libXdamage|libXfixes|libXrandr|libasound|libpango-1|libcairo.so|libEGL.so|libvulkan" | sed "s/ (.*//"');
  list(join(homedir(), '.cache/ms-playwright'));
  ask('df', '-h', homedir());
}
ask(process.execPath, 'node_modules/playwright/cli.js', 'install', '--dry-run', 'chromium');
