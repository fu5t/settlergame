// Stand-in players for headless runs and tests. They only use public commands,
// exactly as a real player would. Not part of the game itself.
//   good:  builds the whole economy (storage, bread, tools, fishing, market) and plans for winter.
//   naive: only farms, woodcutter camps and houses; no storage, no crafts.
import type { BuildingType, Realm } from '@game/shared';
import { applyCommand, canAfford, findBuildSpot } from './commands';
import { dayNumber, seasonOf, storageCap, storedNourishment } from './economy';
import { buildingsOf, housingOf, villagersOf, type World } from './world';

export type BotProfile = 'good' | 'naive';
export const BOT_PROFILES: BotProfile[] = ['good', 'naive'];

interface Ctx {
  world: World;
  realm: Realm;
  pop: number;
  day: number;
  count: (type: BuildingType) => number;
  built: (type: BuildingType) => number;
  free: number;
  underway: (type: BuildingType) => boolean;
  /** Enough food put by to feed more mouths through the coming winter? */
  winterReady: boolean;
}

type Want = [(c: Ctx) => boolean, BuildingType];

const PLANS: Record<BotProfile, Want[]> = {
  naive: [
    [(c) => c.count('woodcutter') === 0, 'woodcutter'],
    [(c) => c.count('farm') * 3 < c.pop * 0.6, 'farm'],
    [(c) => c.free < 4 && !c.underway('house'), 'house'],
    [(c) => c.count('woodcutter') * 12 < c.pop, 'woodcutter'],
  ],
  good: [
    [(c) => c.count('woodcutter') === 0, 'woodcutter'],
    [(c) => c.count('farm') < 3, 'farm'],
    [(c) => c.count('quarry') === 0, 'quarry'],
    [(c) => c.count('fishinghut') === 0, 'fishinghut'],
    [(c) => c.free < 4 && !c.underway('house') && c.winterReady, 'house'],
    [(c) => c.count('woodcutter') < 2, 'woodcutter'],
    [(c) => c.count('sawmill') === 0, 'sawmill'],
    [(c) => c.count('farm') < 4, 'farm'],
    [(c) => c.count('storehouse') === 0, 'storehouse'],
    [(c) => c.count('granary') === 0, 'granary'],
    [(c) => c.count('mill') === 0, 'mill'],
    [(c) => c.count('bakery') === 0, 'bakery'],
    [(c) => c.count('market') === 0 && c.day > 30, 'market'],
    [(c) => c.count('mine') === 0, 'mine'],
    [(c) => c.count('smelter') === 0, 'smelter'],
    [(c) => c.count('smithy') === 0, 'smithy'],
    [(c) => c.count('fishinghut') < 2, 'fishinghut'],
    [(c) => c.count('granary') < 2 && c.day > 40, 'granary'],
    [(c) => c.count('farm') * 3 < c.pop * 0.45, 'farm'],
    [(c) => c.count('woodcutter') * 9 < c.pop, 'woodcutter'],
    [(c) => c.count('storehouse') < 2 && c.day > 45, 'storehouse'],
    [(c) => c.count('mill') < 2 && c.pop > 35, 'mill'],
    [(c) => c.count('bakery') < 2 && c.pop > 35, 'bakery'],
    [(c) => c.count('granary') < 3 && c.pop > 40, 'granary'],
  ],
};

/** Place at most one building that the realm needs and can afford, and adjust priorities. Returns what it placed. */
export function botTurn(world: World, realm: Realm, profile: BotProfile = 'good'): BuildingType | null {
  const all = buildingsOf(world, realm.id);
  const pop = villagersOf(world, realm.id).length;
  const c: Ctx = {
    world,
    realm,
    pop,
    day: dayNumber(world),
    count: (t) => all.filter((b) => b.type === t).length,
    built: (t) => all.filter((b) => b.type === t && b.built).length,
    free: housingOf(world, realm.id) - pop,
    underway: (t) => all.some((b) => b.type === t && !b.built),
    winterReady: true,
  };
  if (profile === 'good') {
    const s = seasonOf(world);
    const daysToSpring = s.index === 3 ? s.daysLeft : 0;
    const winterAhead = s.index >= 1 ? 30 * 1.15 : 0;
    // Grow freely in spring; later only if the store covers winter for one more family.
    c.winterReady = s.index === 0 || storedNourishment(world, realm) > (pop + 6) * Math.max(winterAhead, daysToSpring * 1.15) * 0.8;
    trade(c);
  }
  if (profile === 'good') planPriorities(c);
  for (const [needed, type] of PLANS[profile]) {
    if (!needed(c)) continue;
    const spot = findBuildSpot(world, realm, type);
    if (!spot) continue; // e.g. no shore nearby for a fishing hut
    if (!canAfford(world, realm, type)) return null; // save up for the most urgent need
    const result = applyCommand(world, { type: 'PlaceBuilding', actor: realm.owner, realmId: realm.id, building: type, x: spot.x, y: spot.y });
    return result.ok ? type : null;
  }
  return null;
}

/** The good player sells surplus for coin and buys food when short. */
function trade(c: Ctx): void {
  if (c.world.tick % c.world.config.time.ticksPerDay !== 0 || c.built('market') === 0) return;
  const st = c.realm.stock;
  const sell = (r: string, keep: number) => {
    const extra = Math.floor((st[r] ?? 0) - keep);
    if (extra >= 5) applyCommand(c.world, { type: 'Trade', actor: c.realm.owner, realmId: c.realm.id, resource: r, amount: -Math.min(extra, 20) });
  };
  if ((st.coin ?? 0) < 60) {
    sell('stone', 50);
    sell('planks', 40);
    sell('metal', 20);
    sell('wood', 120);
  }
  const need = c.pop * 1.15;
  if (storedNourishment(c.world, c.realm) < need * 3 && (st.coin ?? 0) > 20) {
    applyCommand(c.world, { type: 'Trade', actor: c.realm.owner, realmId: c.realm.id, resource: 'grain', amount: Math.min(40, Math.floor((st.coin ?? 0) / 1.5)) });
  }
}

/** The good player shifts people with the seasons: farm hard before winter, craft and cut wood in winter. */
function planPriorities(c: Ctx): void {
  if (c.world.tick % c.world.config.time.ticksPerDay !== 0) return;
  const s = seasonOf(c.world);
  const p = { ...c.world.config.defaultPriorities };
  const woodFull = (c.realm.stock.wood ?? 0) > storageCap(c.world, c.realm.id, 'wood') * 0.9;
  if (s.index === 3) {
    p.food = 8;
    p.fishing = 25;
    p.wood = 25;
    p.milling = 10;
    p.baking = 10;
  } else if (s.index === 2) {
    p.food = 60;
    p.milling = 10;
    p.baking = 10;
  }
  if (woodFull) p.wood = 5;
  // Only make what is needed: stop crafts whose product is plentiful.
  const st = c.realm.stock;
  if ((st.planks ?? 0) > 40) p.sawing = 0;
  if ((st.ore ?? 0) > 30) p.mining = 0;
  if ((st.metal ?? 0) > 20) p.smelting = 0;
  if ((st.tools ?? 0) > 15) p.smithing = 0;
  if ((st.flour ?? 0) > 60) p.milling = 0;
  applyCommand(c.world, { type: 'SetPriorities', actor: c.realm.owner, realmId: c.realm.id, priorities: p });
}
