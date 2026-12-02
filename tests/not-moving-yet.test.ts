import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// data/not-moving-yet.json lists the moving parts Kinebrick can't move yet, each with what it
// doesn't do, which the viewer shows when a model has one. A part that gets a role should come off it,
// unless its role is one Kinebrick reads but doesn't move yet.
//
// The roles read but not moved yet: the pneumatic parts' (decision 460). B1 reads their air lines;
// B2 drives the cylinders from the valves and empties this list.
const READ_NOT_MOVED = new Set(['air valve', 'valve pieces', 'valve lever', 'air cylinder', 'air piston', 'air pump', 'air junction']);
const notMovingYet: Record<string, string> = JSON.parse(readFileSync('data/not-moving-yet.json', 'utf-8'));
const roles: Record<string, string> = JSON.parse(readFileSync('data/roles.json', 'utf-8'));

describe('the parts that don\'t move yet', () => {
  it('have no role, or one read but not moved yet: a part Kinebrick has learned to move comes off the list', () => {
    expect(Object.keys(notMovingYet).filter((name) => name in roles && !READ_NOT_MOVED.has(roles[name]))).toEqual([]);
  });

  it('each say what they don\'t do', () => {
    for (const [name, what] of Object.entries(notMovingYet)) expect(what.trim(), name).not.toBe('');
  });
});
