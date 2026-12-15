import { describe, expect, it } from 'vitest';
import { wallTiles } from '../src/walls';
import { routeFor, tileCosts } from '../src/roads';
import { footprint } from '../src/world';
import { placementProblem } from '../src/commands';
import { newWorld } from './helpers';

describe('village walls', () => {
  it('ring has gates and no walls without the works', () => {
    const b = [{ x: 20, y: 20, built: true, type: 'hut', realmId: 0 }];
    expect(wallTiles(b, { x: 20, y: 20 }, 0, 0)).toEqual([]);
    const ring = wallTiles(b, { x: 20, y: 20 }, 0, 1);
    expect(ring.length).toBeGreaterThan(20);
    const R = Math.max(...ring.map((t) => Math.abs(t.x - 20)));
    expect(ring.some((t) => t.x === 20 && t.y === 20 - R)).toBe(false); // gate
    expect(ring.some((t) => t.x === 20 + 5 && t.y === 20 - R)).toBe(true);
  });
  it('raiders cannot cross the wall except by a gate', () => {
    const world = newWorld();
    const realm = world.realms[0]!;
    const hut = world.buildings.find((x) => x.id === realm.hutId)!;
    realm.works = { ...(realm.works ?? {}), walls: 1 };
    const ring = wallTiles(world.buildings, hut, realm.id, 1);
    const costs = tileCosts(world);
    for (const t of ring) if (t.x >= 0 && t.y >= 0 && t.x < world.width && t.y < world.height) expect(costs[t.y * world.width + t.x]).toBe(Infinity);
    const R = Math.max(...ring.map((t) => Math.abs(t.x - hut.x)));
    const out = { x: hut.x + R + 2, y: hut.y + R + 2 };
    const path = routeFor(world, out, { x: hut.x, y: hut.y });
    if (path) for (const t of path) expect(ring.some((w) => w.x === t.x && w.y === t.y)).toBe(false);
  });
});

describe('gap between big buildings', () => {
  it('a player cannot press a 2x2 building right against another', () => {
    const world = newWorld();
    const realm = world.realms[0]!;
    const hut = world.buildings.find((x) => x.id === realm.hutId)!;
    const f = footprint(hut);
    const problem = placementProblem(world, realm, 'house', f.x0 + f.s, hut.y);
    expect(problem).toMatch(/free tile between big buildings/);
  });
});
