// Which graphics card draws the viewer in the test browser. A test runner asks before it plays anything (runViewer in
// scripts/runner/runner.ts), as a browser that finds no card draws in software and takes most of the machine (see
// LAUNCH in drag.ts). Fails where it does, where the browser is not installed, and where the viewer does not open.
//
//   npx tsx scripts/drags/drawn-by.ts <viewer>
import { open } from './drag.ts';

const v = await open('omr/1972-1 Go-Kart.mpd').catch((err: Error) => {
  console.error((err.message.split('\n').find((line) => /[a-z]/i.test(line)) ?? 'it says nothing').trim());
  process.exit(1);
});
const card = await v.page.evaluate(() => {
  const gl = (window as any).kinebrick.setup.renderer.getContext();
  const names = gl.getExtension('WEBGL_debug_renderer_info');
  return names ? String(gl.getParameter(names.UNMASKED_RENDERER_WEBGL)) : '';
});
await v.close();
const software = !card || /swiftshader|llvmpipe|software/i.test(card);
console.log(software ? `it draws in software (${card || 'it names no card'})` : `drawn by ${card}`);
process.exitCode = software ? 1 : 0;
