// Living woods: felling, walking further, regrowth, clearing at Woodcutter level 2, thick woods blocking sight.
import { describe, expect, it } from 'vitest';
import { Terrain } from '@game/shared';
import { addBuilding, applyCommand, campCut, cutWood, hutOf, runTicks, seesTile, sightGrid, type World } from '../src/index';
import { forestEndOfDay } from '../src/forest';
import { calm, newWorld, setShares } from './helpers';

const idx = (w: World, x: number, y: number) => y * w.width + x;

function forestTileNear(w: World, x: number, y: number, r = 12): { x: number; y: number } {
  for (let d = 1; d <= r; d++) for (let yy = y - d; yy <= y + d; yy++) for (let xx = x - d; xx <= x + d; xx++) if (w.terrain[idx(w, xx, yy)] === Terrain.Forest && !w.dens.some((n) => n.x === xx && n.y === yy)) return { x: xx, y: yy };
  throw new Error('no forest');
}

describe('living woods', () => {
  it('a forest tile runs out of wood and becomes a stump that can grow back', () => {
    const w = newWorld(42, 1, calm);
    const hut = hutOf(w, w.realms[0]!);
    const t = forestTileNear(w, hut.x, hut.y);
    cutWood(w, t.x, t.y, w.config.forest!.woodPerTile - 1);
    expect(w.terrain[idx(w, t.x, t.y)]).toBe(Terrain.Forest);
    cutWood(w, t.x, t.y, 1);
    expect(w.terrain[idx(w, t.x, t.y)]).toBe(Terrain.Grass);
    expect(w.forest!.felled[idx(w, t.x, t.y)]).toBeDefined();
    expect(w.forest!.edits.at(-1)).toEqual([w.forest!.rev, idx(w, t.x, t.y), Terrain.Grass]);
    // Make it grow back for sure: old enough, always lucky, neighbours around it.
    w.config.forest!.regrowChance = 1;
    w.config.forest!.regrowNeighbours = 0;
    w.forest!.felled[idx(w, t.x, t.y)] = -1000;
    forestEndOfDay(w);
    expect(w.terrain[idx(w, t.x, t.y)]).toBe(Terrain.Forest);
    expect(w.forest!.felled[idx(w, t.x, t.y)]).toBeUndefined();
  });

  it('woodcutters really cut the woods down, walk further, and stop when nothing is left in reach', () => {
    const w = newWorld(42, 1, calm);
    const realm = w.realms[0]!;
    const hut = hutOf(w, realm);
    const t = forestTileNear(w, hut.x, hut.y);
    // A camp on open grass next to the woods.
    let spot = { x: t.x, y: t.y };
    for (let d = 1; d < 6 && w.terrain[idx(w, spot.x, spot.y)] !== Terrain.Grass; d++) spot = { x: t.x - d, y: t.y };
    const camp = addBuilding(w, realm.id, 'woodcutter', spot.x, spot.y, true);
    w.config.forest!.woodPerTile = 2;
    w.config.forest!.campReach = 3;
    realm.stock.grain = 500;
    setShares(w, realm, { wood: 1 });
    const forestBefore = w.terrain.filter((c) => c === Terrain.Forest).length;
    const woodBefore = realm.stock.wood ?? 0;
    runTicks(w, w.config.time.ticksPerDay * 6);
    expect(realm.stock.wood ?? 0).toBeGreaterThan(woodBefore);
    expect(w.terrain.filter((c) => c === Terrain.Forest).length).toBeLessThan(forestBefore);
    // Fell everything in the camp's reach by hand: the camp says so and makes no more wood.
    for (let i = 0; i < 400 && campCut(w, camp); i++) {
      const p = campCut(w, camp)!;
      cutWood(w, p.x, p.y, 99);
    }
    expect(campCut(w, camp)).toBeNull();
  });

  it('clearing needs a level-2 Woodcutter camp; marked tiles become open ground that never grows back', () => {
    const w = newWorld(42, 1, calm);
    const realm = w.realms[0]!;
    const hut = hutOf(w, realm);
    const t = forestTileNear(w, hut.x, hut.y);
    const mark = { type: 'MarkClear' as const, actor: realm.owner, realmId: realm.id, x: t.x, y: t.y, on: true };
    expect(applyCommand(w, mark)).toMatchObject({ ok: false });
    const camp = addBuilding(w, realm.id, 'woodcutter', hut.x + 3, hut.y + 3, true);
    expect(applyCommand(w, mark)).toMatchObject({ ok: false });
    camp.level = 2;
    expect(applyCommand(w, mark)).toEqual({ ok: true });
    const i = idx(w, t.x, t.y);
    expect(w.forest!.marked[i]).toBe(realm.id);
    expect(w.forest!.wood[i]).toBe(w.config.forest!.clearWood);
    cutWood(w, t.x, t.y, w.config.forest!.clearWood);
    expect(w.terrain[i]).toBe(Terrain.Grass);
    expect(w.forest!.felled[i]).toBeUndefined();
    expect(w.forest!.marked[i]).toBeUndefined();
    // Unmarking works too.
    const u = forestTileNear(w, hut.x, hut.y);
    applyCommand(w, { ...mark, x: u.x, y: u.y });
    expect(applyCommand(w, { ...mark, x: u.x, y: u.y, on: false })).toEqual({ ok: true });
    expect(w.forest!.marked[idx(w, u.x, u.y)]).toBeUndefined();
  });

  it('thick woods hide what is inside them; open ground does not', () => {
    const w = newWorld(42, 1, calm);
    const realm = w.realms[0]!;
    const hut = hutOf(w, realm);
    // Lay out a test field: open grass to the east, thick forest to the west, both 5 tiles from a lone viewer.
    const vx = hut.x, vy = hut.y + 0;
    for (let y = vy - 3; y <= vy + 3; y++) for (let x = vx - 9; x <= vx + 9; x++) w.terrain[idx(w, x, y)] = x <= vx - 3 ? Terrain.Forest : Terrain.Grass;
    const input = { width: w.width, height: w.height, realms: w.realms, buildings: [], villagers: [{ x: vx, y: vy, realmId: realm.id }], terrain: w.terrain };
    w.config.fog.person = 6;
    const grid = sightGrid(w.config, input, realm.id, 0);
    expect(seesTile(grid, w.width, vx + 5, vy)).toBe(true);
    expect(seesTile(grid, w.width, vx - 5, vy)).toBe(false);
    // Without terrain (old callers) both are seen.
    const open = sightGrid(w.config, { ...input, terrain: undefined }, realm.id, 0);
    expect(seesTile(open, w.width, vx - 5, vy)).toBe(true);
  });

  it('same seed, same woods', () => {
    const run = () => {
      const w = newWorld(7, 1);
      w.config.forest!.woodPerTile = 3;
      for (let d = 0; d < 30; d++) runTicks(w, w.config.time.ticksPerDay);
      return w.terrain.join('');
    };
    expect(run()).toBe(run());
  });
});
