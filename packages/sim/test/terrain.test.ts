// Solid buildings and ground: walkers go round walls, woods and rocks change fights and marching.
import { Terrain } from '@game/shared';
import { describe, expect, it } from 'vitest';
import { addBuilding, applyCommand, findBuildSpot, hutOf, runTicks } from '../src/index';
import { doorsReachable, routeFor, tileCosts } from '../src/roads';
import { updateSquads } from '../src/squads';
import { groundCharge, groundTaken } from '../src/tactics';
import { covers } from '../src/world';
import { calm, giveBuilding, newWorld } from './helpers';

describe('solid buildings', () => {
  it('routes go round a building, never through its walls', () => {
    const w = newWorld(5);
    const r = w.realms[0]!;
    const spot = findBuildSpot(w, r, 'house')!;
    const b = addBuilding(w, r.id, 'house', spot.x, spot.y, true);
    const costs = tileCosts(w);
    expect(costs[(b.y - 1) * w.width + b.x]).toBe(Infinity);
    expect(costs[b.y * w.width + b.x]).toBeLessThan(Infinity); // the door
    const path = routeFor(w, { x: b.x - 1, y: b.y - 1 }, { x: b.x + 2, y: b.y - 1 })!;
    expect(path).not.toBeNull();
    expect(path.some((t) => covers(b, t.x, t.y) && (t.x !== b.x || t.y !== b.y))).toBe(false);
  });

  it('a goal inside a building leads to the nearest open tile', () => {
    const w = newWorld(5);
    const hut = hutOf(w, w.realms[0]!);
    const path = routeFor(w, { x: hut.x - 4, y: hut.y + 2 }, { x: hut.x, y: hut.y - 1 })!;
    const end = path[path.length - 1]!;
    expect(tileCosts(w)[end.y * w.width + end.x]).toBeLessThan(Infinity);
  });

  it('a building that would wall in a door is refused', () => {
    const w = newWorld(5);
    const hut = hutOf(w, w.realms[0]!);
    const door = { x: hut.x, y: hut.y };
    // Block every tile round the door except the hut itself.
    const ring = new Set([door.y * w.width + door.x - 1, door.y * w.width + door.x + 1, (door.y + 1) * w.width + door.x]);
    expect(doorsReachable(w, { x: hut.x - 5, y: hut.y + 5 }, [door], ring)).toBe(false);
    expect(doorsReachable(w, { x: hut.x - 5, y: hut.y + 5 }, [door], new Set())).toBe(true);
  });
});

describe('ground', () => {
  it('woods hide from arrows and break charges; rocks soften blows', () => {
    const w = newWorld(5);
    const at = { x: 3, y: 3 };
    w.terrain[at.y * w.width + at.x] = Terrain.Forest;
    const t = w.config.squads.tactics.terrain;
    expect(groundTaken(w, at, true)).toBe(t.forest.rangedTaken);
    expect(groundCharge(w, { x: 10, y: 10 }, at)).toBe(t.forest.charge);
    w.terrain[at.y * w.width + at.x] = Terrain.Rock;
    expect(groundTaken(w, at, false)).toBe(t.rock.taken);
    w.terrain[at.y * w.width + at.x] = Terrain.Grass;
    expect(groundTaken(w, at, true)).toBe(1);
  });

  it('squads march slower through woods', () => {
    const w = newWorld(8, 1, calm);
    const r = w.realms[0]!;
    giveBuilding(w, r, 'watchtower');
    applyCommand(w, { type: 'SetWorkforce', actor: r.owner, realmId: r.id, jobs: { food: 14, build: 2, guard: 4 } });
    runTicks(w, 60);
    const sq = r.squads[0]!;
    const ticksFor = (terrain: number) => {
      const next = { x: sq.x + 1, y: sq.y };
      w.terrain[next.y * w.width + next.x] = terrain as never;
      const from = { x: sq.x, y: sq.y };
      sq.state = 'marching';
      sq.order = { kind: 'move', x: next.x, y: next.y } as never;
      sq.path = [next];
      sq.moveTicks = 0;
      let n = 0;
      while (sq.x === from.x && n < 500) {
        updateSquads(w);
        n++;
      }
      sq.x = from.x;
      return n;
    };
    const grass = ticksFor(Terrain.Grass);
    const woods = ticksFor(Terrain.Forest);
    expect(woods).toBeGreaterThan(grass);
  });
});
