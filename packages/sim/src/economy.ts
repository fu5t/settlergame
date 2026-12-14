// Economy rules: seasons, storage limits, eating, spoilage, firewood, coin upkeep,
// tools and work speed. All numbers come from the config.
import { averageOf } from './peoples';
import type { Realm, Villager } from '@game/shared';
import { edibleIds, resourceIds, type SeasonCurve, type StorageClass } from './config';
import { STANDARD_TIER } from './gear';
import { soldierUpkeep } from './training';
import { log } from './log';
import { random } from './rng';
import { buildingsOf, getRealm, villagersOf, type World } from './world';
import { growthStorage, levelMaintenance } from './growth';

// ---- Calendar ----

export function dayNumber(world: World): number {
  return Math.floor(world.tick / world.config.time.ticksPerDay);
}

export function seasonOf(world: World, day = dayNumber(world)): { index: number; name: string; dayOfSeason: number; daysLeft: number; year: number } {
  const per = world.config.seasons.daysPerSeason;
  const yearLength = per * world.config.seasons.names.length;
  const inYear = day % yearLength;
  const index = Math.floor(inYear / per);
  return { index, name: world.config.seasons.names[index] ?? '?', dayOfSeason: (inYear % per) + 1, daysLeft: per - (inYear % per), year: Math.floor(day / yearLength) + 1 };
}

/** Yield multiplier from the season (and the harvest quality for farms at harvest time). */
export function seasonMultiplier(world: World, curve: SeasonCurve): number {
  if (!curve) return 1;
  const s = seasonOf(world);
  let m = world.config.seasons.curves[curve][s.index] ?? 1;
  if (curve === 'farm' && s.index === world.config.seasons.harvestSeason) m *= world.harvestQuality;
  return m;
}

// ---- Storage ----

export function storageCap(world: World, realmId: number, resource: string): number {
  const cls: StorageClass = world.config.resources[resource]?.storage ?? 'goods';
  if (cls === 'none') return Infinity;
  const realm = getRealm(world, realmId);
  let cap = world.config.storage.base[cls] + (realm ? growthStorage(world, realm) : 0);
  for (const b of buildingsOf(world, realmId)) if (b.built) cap += world.config.buildings[b.type]?.storage[cls] ?? 0;
  return cap;
}

/** Note today's gain (positive) or loss (negative) of a resource and why, for the top-bar breakdown. */
export function noteFlow(realm: Realm, resource: string, cause: string, amount: number): void {
  if (!amount) return;
  realm.flow ??= {};
  const m = (realm.flow[resource] ??= {});
  m[cause] = (m[cause] ?? 0) + amount;
}

/** Add to a stockpile, never above its storage limit. Returns how much fitted. */
export function addStock(world: World, realm: Realm, resource: string, amount: number): number {
  const cap = storageCap(world, realm.id, resource);
  const before = realm.stock[resource] ?? 0;
  const after = Math.min(cap, before + amount);
  realm.stock[resource] = Math.max(before, after);
  return realm.stock[resource]! - before;
}

// ---- Food ----

/** Total nourishment in store. */
export function storedNourishment(world: World, realm: Realm): number {
  return edibleIds(world.config).reduce((s, r) => s + (realm.stock[r] ?? 0) * world.config.resources[r]!.nourishment, 0);
}

/** Food eaten in a day by this many people, this season (times the rations slider, when given a realm). */
export function dailyFoodNeed(world: World, people: number, realm?: Realm): number {
  const s = seasonOf(world);
  const rations = realm ? (world.config.policy.rations.eat[realm.policy.rations] ?? 1) : 1;
  const appetite = realm ? averageOf(world, realm, (p) => p.appetite) : 1;
  const meals = realm ? soldierUpkeep(world, realm.id).meals : 0;
  return (people + meals) * appetite * world.config.food.eatPerVillagerPerDay * (world.config.seasons.eatMultiplier[s.index] ?? 1) * rations;
}

/**
 * Eat a day's food, spreading it across every kind of food in store (variety).
 * Returns how much nourishment was missing and how many kinds were eaten.
 */
export function eat(world: World, realm: Realm, need: number): { shortfall: number; variety: number } {
  const foods = edibleIds(world.config);
  let remaining = need;
  const eaten = new Set<string>();
  for (let pass = 0; pass < foods.length && remaining > 1e-9; pass++) {
    const available = foods.filter((f) => (realm.stock[f] ?? 0) > 1e-9);
    if (available.length === 0) break;
    const share = remaining / available.length;
    for (const f of available) {
      const n = world.config.resources[f]!.nourishment;
      const take = Math.min(share, (realm.stock[f] ?? 0) * n);
      realm.stock[f] = (realm.stock[f] ?? 0) - take / n;
      noteFlow(realm, f, 'Eaten by villagers', -take / n);
      if (realm.stock[f]! < 1e-9) realm.stock[f] = 0;
      remaining -= take;
      if (take > 0) eaten.add(f);
    }
  }
  return { shortfall: Math.max(0, remaining), variety: eaten.size };
}

/** Daily spoilage of food (slower with a granary). */
export function spoil(world: World, realm: Realm): void {
  const hasGranary = buildingsOf(world, realm.id).some((b) => b.built && b.type === 'granary');
  const mult = hasGranary ? world.config.storage.granarySpoilageMultiplier : 1;
  for (const r of resourceIds(world.config)) {
    const rate = world.config.resources[r]!.spoilPerDay * mult;
    if (rate > 0 && realm.stock[r]) {
      noteFlow(realm, r, 'Spoilage', -realm.stock[r]! * rate);
      realm.stock[r] = realm.stock[r]! * (1 - rate);
    }
  }
}

/** Firewood burned per day (mostly in winter). Returns the shortfall. */
export function burnFuel(world: World, realm: Realm, people: number): number {
  const need = people * averageOf(world, realm, (p) => p.cold) * (world.config.seasons.fuelPerVillager[seasonOf(world).index] ?? 0);
  const have = realm.stock.wood ?? 0;
  const used = Math.min(need, have);
  realm.stock.wood = have - used;
  noteFlow(realm, 'wood', 'Firewood burned', -used);
  return need - used;
}

// ---- Coin ----

export function dailyUpkeep(world: World, realmId: number): number {
  return buildingsOf(world, realmId)
    .filter((b) => b.built)
    .reduce((s, b) => s + (world.config.buildings[b.type]?.upkeep ?? 0) + levelMaintenance(world, b.level ?? 1), 0);
}

/** Work-speed multiplier from debt: 1 when coin >= 0, lower the deeper the debt. */
export function debtMultiplier(world: World, realm: Realm): number {
  const coin = realm.stock.coin ?? 0;
  if (coin >= 0) return 1;
  return 1 - Math.min(world.config.coin.maxDebtPenalty, -coin * world.config.coin.debtPenaltyPerCoin);
}

// ---- Tools ----

export function toolLifeTicks(world: World): number {
  return world.config.tools.lifeWorkDays * world.config.time.ticksPerDay;
}

/** Output multiplier of a worker's tool: the base bonus, stretched by the tool's quality tier. */
export function toolBonus(world: World, v: Villager): number {
  const stat = world.config.troops.tiers[v.toolTier ?? STANDARD_TIER]?.stat ?? 1;
  return 1 + (world.config.tools.bonus - 1) * stat;
}

/** Hand out tools to workers without one, biggest jobs first. Quality tools from the armoury go first (best tier to the biggest jobs), then plain tools from the store. */
export function distributeTools(world: World, realm: Realm, people: Villager[]): void {
  const quality = realm.items?.some((i) => i.type === 'tools') ?? false;
  if (!quality && (realm.stock.tools ?? 0) < 1) return;
  const needy = people
    .filter((v) => v.tool <= 0 && v.job && v.job.kind !== 'build' && !world.config.jobs[v.job.kind]?.duty)
    .sort((a, b) => (realm.workforce.jobs[b.job!.kind] ?? 0) - (realm.workforce.jobs[a.job!.kind] ?? 0) || a.id - b.id);
  const spare = (realm.items ?? []).filter((i) => i.type === 'tools').sort((a, b) => b.tier - a.tier);
  for (const v of needy) {
    const item = spare.shift();
    if (item) {
      realm.items!.splice(realm.items!.indexOf(item), 1);
      v.tool = Math.round(toolLifeTicks(world) * (world.config.troops.tiers[item.tier]?.durability ?? 1) * (item.dur / 100));
      v.toolTier = item.tier;
      v.toolItem = item;
      continue;
    }
    if ((realm.stock.tools ?? 0) < 1) break;
    realm.stock.tools = (realm.stock.tools ?? 0) - 1;
    v.tool = toolLifeTicks(world);
    v.toolTier = STANDARD_TIER;
  }
}

/** Should a repeating warning be logged today? (At most once every `every` days.) */
export function shouldWarn(world: World, realm: Realm, key: string, every: number): boolean {
  const day = dayNumber(world);
  const last = realm.warnedOn[key];
  if (last !== undefined && day - last < every) return false;
  realm.warnedOn[key] = day;
  return true;
}

/** End-of-day economy for one realm (before eating). Returns whether people went cold. */
export function economyEndOfDay(world: World, realm: Realm): boolean {
  const cfg = world.config;
  const people = villagersOf(world, realm.id);
  // Tax (the tax slider): every villager pays a little coin each day.
  const rate = cfg.policy.tax.coinPerVillager[realm.policy.tax] ?? 0;
  if (rate > 0) {
    realm.stock.coin = (realm.stock.coin ?? 0) + rate * people.length;
    noteFlow(realm, 'coin', 'Taxes', rate * people.length);
  }
  // Coin upkeep (can go negative: debt slows work, no hard stop).
  const upkeep = dailyUpkeep(world, realm.id);
  if (upkeep > 0) {
    realm.stock.coin = (realm.stock.coin ?? 0) - upkeep;
    noteFlow(realm, 'coin', 'Building upkeep', -upkeep);
  }
  const keep = soldierUpkeep(world, realm.id);
  if (keep.coin > 0) {
    realm.stock.coin = (realm.stock.coin ?? 0) - keep.coin;
    noteFlow(realm, 'coin', 'Soldiers\' keep', -keep.coin);
  }
  if ((realm.stock.coin ?? 0) < 0 && shouldWarn(world, realm, 'debt', 3)) {
    const pct = Math.round((1 - debtMultiplier(world, realm)) * 100);
    log(world, realm.id, 'coin', `The treasury is in debt (${Math.round(realm.stock.coin!)} coin). Upkeep is ${upkeep} a day. Work is ${pct}% slower until it is paid off: sell goods at a Market.`);
  }
  // Firewood
  const cold = burnFuel(world, realm, people.length);
  if (cold > 0.01 && shouldWarn(world, realm, 'fuel', 2)) log(world, realm.id, 'shortage', `Not enough firewood: villagers are cold (${cold.toFixed(1)} wood short today). Keep wood for winter.`);
  // Spoilage
  spoil(world, realm);
  // Tools
  const workers = people.filter((v) => v.job && v.job.kind !== 'build' && !cfg.jobs[v.job.kind]?.duty);
  const without = workers.filter((v) => v.tool <= 0).length;
  if (without > 0 && (realm.stock.tools ?? 0) < 1 && shouldWarn(world, realm, 'tools', cfg.tools.shortageWarningEveryDays)) {
    log(world, realm.id, 'shortage', `${without} ${without === 1 ? 'worker has' : 'workers have'} no tools, so they work slower (tools give +${Math.round((cfg.tools.bonus - 1) * 100)}%). A Smithy makes tools from metal and wood, or buy them at a Market.`);
  }
  // Storage full warnings
  for (const r of resourceIds(cfg)) {
    const cap = storageCap(world, realm.id, r);
    if (cap === Infinity || (realm.stock[r] ?? 0) < cap - 0.5) continue;
    if (shouldWarn(world, realm, `full-${r}`, cfg.storage.fullWarningEveryDays)) {
      const what = cfg.resources[r]!.storage === 'food' ? 'a Granary' : 'a Storehouse';
      log(world, realm.id, 'blocked', `${cfg.resources[r]!.name} storage is full (${Math.round(cap)}). Extra is wasted and its workers wait. Build ${what} or sell at a Market.`);
    }
  }
  return cold > 0.01;
}

/** Start-of-day calendar events for the whole world: new year, harvest hint, new season. */
export function calendarStartOfDay(world: World): void {
  const day = dayNumber(world);
  const cfg = world.config.seasons;
  const s = seasonOf(world, day);
  if (s.index === 0 && s.dayOfSeason === 1) {
    const [lo, hi] = cfg.harvestQuality;
    world.harvestQuality = lo + random(world) * (hi - lo);
    world.harvestHinted = false;
  }
  const harvestStartDay = cfg.harvestSeason * cfg.daysPerSeason;
  const inYear = day % (cfg.daysPerSeason * cfg.names.length);
  if (!world.harvestHinted && inYear >= harvestStartDay - cfg.harvestHintDays && inYear < harvestStartDay + cfg.daysPerSeason) {
    world.harvestHinted = true;
    const pct = Math.round((world.harvestQuality - 1) * 100);
    const word = pct >= 8 ? 'a good' : pct <= -8 ? 'a poor' : 'an ordinary';
    log(world, null, 'season', `Farmers expect ${word} harvest this ${cfg.names[cfg.harvestSeason]} (${pct >= 0 ? '+' : ''}${pct}% grain).`);
  }
  if (s.dayOfSeason === 1 && day > 0) {
    const tip = s.index === 3 ? ' Fields make almost nothing now and people eat and burn more.' : s.index === cfg.harvestSeason ? ' Harvest time: Fields yield the most.' : '';
    log(world, null, 'season', `${s.name} of year ${s.year} begins.${tip}`);
  }
}
