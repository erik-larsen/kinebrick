import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { allowed, installedPlugin, notAsAsked } from '../scripts/installed.ts';

const root = mkdtempSync(join(tmpdir(), 'kinebrick-installed-'));
afterAll(() => rmSync(root, { recursive: true }));

describe('the installed three-mesh-bvh', () => {
  it('is the one package.json asks for, here', () => {
    expect(notAsAsked('.')).toBeNull();
  });

  it('is allowed by a range as npm reads it', () => {
    expect(['0.10.1', '0.10.2', '0.10.12'].map((v) => allowed('^0.10.1', v))).toEqual([true, true, true]);
    expect(['0.9.16', '0.10.0', '0.11.0', '1.0.0', '1.10.1'].map((v) => allowed('^0.10.1', v))).toEqual([false, false, false, false, false]);
    expect(['1.2.3', '1.2.4', '1.3.0', '1.2.2', '1.1.9', '2.0.0'].map((v) => allowed('^1.2.3', v))).toEqual([true, true, true, false, false, false]);
    expect(['0.0.3', '0.0.4', '0.1.0'].map((v) => allowed('^0.0.3', v))).toEqual([true, false, false]);
    expect([allowed('0.10.1', '0.10.1'), allowed('0.10.1', '0.10.2')]).toEqual([true, false]);
  });

  it('is asked for in a form that is known here', () => {
    const asked = JSON.parse(readFileSync('package.json', 'utf-8')).dependencies['three-mesh-bvh'];
    expect(asked).toMatch(/^\^?\d+\.\d+\.\d+$/);
  });

  it('is told of in one line where it is another, or missing', () => {
    writeFileSync(join(root, 'package.json'), JSON.stringify({ dependencies: { 'three-mesh-bvh': '^0.10.1' } }));
    expect(notAsAsked(root)).toMatch(/^three-mesh-bvh none is installed here, and package.json asks for \^0\.10\.1: run npm ci in this worktree [^\n]*$/);
    mkdirSync(join(root, 'node_modules', 'three-mesh-bvh'), { recursive: true });
    writeFileSync(join(root, 'node_modules', 'three-mesh-bvh', 'package.json'), JSON.stringify({ version: '0.9.16' }));
    expect(notAsAsked(root)).toMatch(/^three-mesh-bvh 0\.9\.16 is installed here, [^\n]*$/);
    writeFileSync(join(root, 'node_modules', 'three-mesh-bvh', 'package.json'), JSON.stringify({ version: '0.10.1' }));
    expect(notAsAsked(root)).toBeNull();
  });

  it('is told of in the console of a page the dev server serves, where it is another', () => {
    const version = (v: string) => writeFileSync(join(root, 'node_modules', 'three-mesh-bvh', 'package.json'), JSON.stringify({ version: v }));
    const plugin = installedPlugin(root);
    const tags = plugin.transformIndexHtml as () => { tag: string; children: string }[];
    version('0.10.1');
    expect(tags()).toEqual([]);
    version('0.9.16');
    expect(tags()).toEqual([expect.objectContaining({ tag: 'script', children: expect.stringMatching(/^console\.error\("three-mesh-bvh 0\.9\.16 is installed here, .*"\);$/) })]);
    expect(plugin.apply).toBe('serve'); // never in the built site
  });
});
