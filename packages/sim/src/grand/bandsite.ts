// A war band on the ground: when a player's band stands in a province that someone is looking inside, its soldiers
// are there as real squads. They come in at the edge they marched in from and pitch a small war camp; the player
// orders them like their own squads at home (move, attack a den, scout, stance). Men who fall there come off the
// band on the world map (hired swords first, as in every band fight). When the band marches on, or nobody looks
// any more, the camp is struck and the band is numbers again. Only the band's own camp realm is touched; the
// grand world's random stream is never used.
import type { Army, Character, GrandWorld } from '@game/shared';
import { reconcile } from '../workforce';
import { syncSquads } from '../squads';
import { addRealm, footprintAt, getRealm, spawnVillager, villagersOf, type World } from '../world';
import { inBounds, isWalkable } from '../map';
import { Terrain } from '@game/shared';
import { sideLinks, type Side } from './borders';
import { cfgOf, glog } from './world';
import { bandPath } from './band';
import { visitCfg } from './hydrate';

/** One band's camp in a province's tile world. */
export interface BandCamp {
  /** The band's leader (grand Character id). */
  charId: number;
  /** The camp realm in the tile world (owned by the player, so their squad orders work there). */
  realmId: number;
  /** Soldiers on the ground at the last count. */
  men: number;
  /** The side of the map they came in from. */
  side: Side;
}

/** The band stands still in this province (not marching, not going home, not an army at war). */
export function bandStandsIn(c: Character, province: number): boolean {
  const b = c.band;
  return !!b && c.alive && !!c.player && b.army === undefined && b.at === province && !b.path.length && !b.returning && b.men > 0;
}

/** Which side of the province's map the band marched in from (the border shared with where it came from). */
export function arrivalSide(grand: GrandWorld, c: Character, province: number): Side {
  const from = c.band?.from;
  const links = sideLinks(grand, province);
  for (const side of Object.keys(links) as Side[]) if (from !== undefined && links[side]?.province === from) return side;
  // Unknown or not a side neighbour: come in from the side facing home.
  const home = c.village ? grand.provinces[c.village.province] : undefined;
  const here = grand.provinces[province]!;
  if (!home) return 's';
  const dx = home.cx - here.cx;
  const dy = home.cy - here.cy;
  return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'e' : 'w') : dy > 0 ? 's' : 'n';
}

/** A free spot for the camp near the middle of one side, just inside the shared border strip. */
function campSpot(world: World, side: Side, inset: number, size: number): { x: number; y: number } {
  const w = world.width;
  const h = world.height;
  const along = side === 'n' || side === 's' ? w : h;
  const fits = (x: number, y: number) => {
    const f = footprintAt(x, y, size);
    for (let yy = f.y0 - 1; yy <= f.y0 + f.s; yy++)
      for (let xx = f.x0 - 1; xx <= f.x0 + f.s; xx++) {
        if (!inBounds(world, xx, yy) || world.terrain[yy * w + xx] === Terrain.Water) return false;
        if (world.buildings.some((b) => Math.abs(b.x - xx) <= (b.size ?? 1) && Math.abs(b.y - yy) <= (b.size ?? 1))) return false;
      }
    return isWalkable(world, x, y + 1) || isWalkable(world, x + 1, y) || isWalkable(world, x - 1, y);
  };
  for (let depth = inset; depth < Math.min(w, h) / 2; depth += 2)
    for (let i = 0; i < along; i++) {
      // Out from the middle: 0, +1, -1, +2, -2...
      const a = Math.floor(along / 2) + (i % 2 ? (i + 1) / 2 : -i / 2);
      if (a < 2 || a >= along - 2) continue;
      const [x, y] = side === 'n' ? [a, depth] : side === 's' ? [a, h - 1 - depth] : side === 'w' ? [depth, a] : [w - 1 - depth, a];
      if (fits(x, y)) return { x, y };
    }
  return { x: Math.floor(w / 2), y: Math.floor(h / 2) };
}

/** A camp of soldiers in a province's tile world, at one side of the map. */
interface CampSpec { owner: string; name: string; race: string; sub: string; men: number; side: Side }
function pitchCamp(grand: GrandWorld, world: World, spec: CampSpec): { realmId: number; men: number } {
  const bc = cfgOf(grand).band;
  const n = Math.max(1, Math.min(bc.siteMax ?? 30, spec.men));
  const realm = addRealm(world, { owner: spec.owner, name: spec.name, people: spec.race, sub: spec.sub });
  realm.computer = false;
  realm.hamlets = [];
  world.dens = world.dens.filter((d) => d.realmId !== realm.id);
  const hut = world.buildings.find((b) => b.id === realm.hutId)!;
  const spot = campSpot(world, spec.side, (visitCfg(grand).border ?? 6) + 2, hut.size ?? 1);
  hut.x = spot.x;
  hut.y = spot.y;
  const f = footprintAt(hut.x, hut.y, hut.size ?? 1);
  for (let y = f.y0; y < f.y0 + f.s; y++) for (let x = f.x0; x < f.x0 + f.s; x++) if (inBounds(world, x, y)) world.terrain[y * world.width + x] = Terrain.Grass;
  world.villagers = world.villagers.filter((v) => v.realmId !== realm.id);
  realm.stock = Object.fromEntries(Object.keys(realm.stock).map((r) => [r, 0]));
  const food = Object.entries(world.config.resources).find(([, d]) => (d.nourishment ?? 0) > 0)?.[0];
  if (food) realm.stock[food] = bc.siteFood ?? 400;
  realm.dayStartStock = { ...realm.stock };
  realm.workforce = { jobs: { guard: n }, lockedUntil: {}, autoAssign: null };
  for (let i = 0; i < n; i++) spawnVillager(world, realm, false, spec.race, spec.sub, 25);
  reconcile(world, realm);
  syncSquads(world, realm);
  return { realmId: realm.id, men: villagersOf(world, realm.id).length };
}

/** Pitch the band's camp in a province's tile world: its soldiers as squads, at the edge they came in from. */
export function pitchBandCamp(grand: GrandWorld, world: World, c: Character, province: number): BandCamp {
  const side = arrivalSide(grand, c, province);
  const r = pitchCamp(grand, world, { owner: c.player!, name: `${c.name}'s war band`, race: c.race, sub: c.sub, men: c.band!.men, side });
  return { charId: c.id, realmId: r.realmId, men: r.men, side };
}

/** An army of the world map standing in a province someone looks inside (not a player's band: that has its own camp). */
export interface ArmyCamp { armyId: number; realmId: number; men: number }

export function armiesIn(grand: GrandWorld, province: number): Army[] {
  return grand.armies.filter((a) => a.at === province && a.ledBy === undefined && a.regiments.some((r) => r.men > 0));
}

/** Pitch an army's camp: one soldier per menPerSoldier men, on the side facing its nation's capital. Shown only; nobody here gives it orders. */
export function pitchArmyCamp(grand: GrandWorld, world: World, a: Army, province: number): ArmyCamp {
  const nation = grand.nations[a.nation];
  const total = a.regiments.reduce((t, r) => t + r.men, 0);
  const here = grand.provinces[province]!;
  const home = nation ? grand.provinces[nation.capital] : undefined;
  let side: Side = 's';
  if (home) {
    const dx = home.cx - here.cx;
    const dy = home.cy - here.cy;
    side = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'e' : 'w') : dy > 0 ? 's' : 'n';
  }
  const per = Math.max(1, cfgOf(grand).band.menPerSoldier ?? 60);
  const r = pitchCamp(grand, world, { owner: '', name: a.name, race: nation?.race ?? 'human', sub: nation?.sub ?? '', men: Math.round(total / per), side });
  return { armyId: a.id, realmId: r.realmId, men: r.men };
}

/** Men who fell on the ground since the last count come off the band (hired swords first). Returns how many.
 *  A band cut down below its breaking point runs for home, as it would in a fight by the numbers. */
export function countBandLosses(grand: GrandWorld, world: World, c: Character, camp: BandCamp): number {
  const alive = villagersOf(world, camp.realmId).length;
  const lost = Math.max(0, camp.men - alive);
  camp.men = alive;
  const band = c.band;
  if (!lost || !band) return lost;
  const off = Math.min(band.men, lost);
  band.men -= off;
  const mercsLost = Math.min(band.mercs ?? 0, off);
  if (mercsLost) band.mercs = (band.mercs ?? 0) - mercsLost;
  band.casualties += off - mercsLost;
  const bc = cfgOf(grand).band;
  if (band.men <= 0) {
    glog(grand, c.nation, 'lair', `${c.name}'s war band was cut down to the last man in ${grand.provinces[band.at]?.name ?? 'the field'}.`, band.at);
    c.prestige = Math.max(0, c.prestige - 5);
    c.band = null;
  } else if (band.men < band.mustered * bc.breakAt) {
    glog(grand, c.nation, 'lair', `${c.name}'s war band breaks in ${grand.provinces[band.at]?.name ?? 'the field'} and runs for home.`, band.at);
    band.path = bandPath(grand, band.at, c.village?.province ?? band.at);
    band.progress = 0;
    band.returning = true;
    if (!band.path.length) c.band = null;
  }
  return lost;
}

/** Strike the camp: its people, squads, fights and the camp itself leave the tile world. */
export function strikeBandCamp(world: World, camp: { realmId: number }): void {
  const id = camp.realmId;
  if (!getRealm(world, id)) return;
  world.villagers = world.villagers.filter((v) => v.realmId !== id);
  world.buildings = world.buildings.filter((b) => b.realmId !== id);
  if (world.battles) world.battles = world.battles.filter((b) => b.realmId !== id);
  world.realms = world.realms.filter((r) => r.id !== id);
}
