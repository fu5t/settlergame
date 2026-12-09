// Soldier training: seven stats a soldier can raise one by one (strength, health, initiative, morale,
// movement speed, viewing range, weapon skill), and what a soldier costs to keep.
// Points are earned by drilling at the post (Barracks needed) in the squad's chosen focus, and bought
// with coin from the Armoury. Levels come from points (config.troops.training.levelPoints).
// Each squad caches the average of its soldiers' levels (Squad.stats) for the rules that work on whole squads.
import type { Realm, Squad, TrainStat, Villager } from '@game/shared';
import { SLOTS, itemOf, tierDef } from './gear';
import { villagersOf, type World } from './world';

export const TRAIN_STATS: TrainStat[] = ['strength', 'health', 'initiative', 'morale', 'speed', 'sight', 'skill'];

/** Training level (0..max) of one stat for a soldier. */
export function trainLevel(world: World, v: Villager, stat: TrainStat): number {
  const pts = v.train?.[stat] ?? 0;
  const lp = world.config.troops.training.levelPoints;
  let l = 0;
  while (l < lp.length && pts >= lp[l]!) l++;
  return l;
}

/** Multiplier a stat's level gives: 1 + perLevel x level. */
export function trainMult(world: World, v: Villager, stat: TrainStat): number {
  return 1 + world.config.troops.training.stats[stat].perLevel * trainLevel(world, v, stat);
}

/** Points to give a soldier so they reach the next level of a stat (null at the top). */
export function nextLevelPoints(world: World, v: Villager, stat: TrainStat): number | null {
  return world.config.troops.training.levelPoints[trainLevel(world, v, stat)] ?? null;
}

export function addTrain(world: World, v: Villager, stat: TrainStat, points: number): void {
  const lp = world.config.troops.training.levelPoints;
  const top = lp[lp.length - 1]!;
  v.train ??= {};
  v.train[stat] = Math.min(top, (v.train[stat] ?? 0) + points);
}

/** Cost in coin to buy one whole level of a stat for a soldier (0 if they are at the top). */
export function levelPrice(world: World, v: Villager, stat: TrainStat): number {
  const t = world.config.troops.training;
  const lvl = trainLevel(world, v, stat);
  return lvl >= t.levelPoints.length ? 0 : Math.ceil(t.coinPerLevel * (lvl + 1));
}

function squadSoldiers(world: World, realm: Realm, squad: Squad): Villager[] {
  return villagersOf(world, realm.id).filter((v) => v.squadId === squad.id);
}

/** Refresh a squad's cached training averages (speed, sight, initiative, morale). */
export function refreshSquadStats(world: World, realm: Realm, squad: Squad): void {
  const m = squadSoldiers(world, realm, squad);
  const avg = (stat: TrainStat) => (m.length ? m.reduce((a, v) => a + trainMult(world, v, stat), 0) / m.length : 1);
  squad.stats = { speed: avg('speed'), sight: avg('sight'), initiative: avg('initiative'), morale: avg('morale') };
}

export const squadStat = (s: Squad, k: 'speed' | 'sight' | 'initiative' | 'morale'): number => s.stats?.[k] ?? 1;

/** Extra tiles of sight a squad has from its soldiers' viewing-range training. */
export function squadSightBonus(world: World, s: Squad): number {
  return (squadStat(s, 'sight') - 1) * world.config.troops.training.sightTilesPerUnit;
}

/** Pay coin to give every listed soldier one level of a stat. Returns an error text or null. */
export function buyTraining(world: World, realm: Realm, squadId: number, stat: string): string | null {
  if (!TRAIN_STATS.includes(stat as TrainStat)) return 'Unknown stat.';
  const st = stat as TrainStat;
  const squad = realm.squads.find((s) => s.id === squadId);
  if (!squad) return 'No such squad.';
  const t = world.config.troops.training;
  if (!villagersOf(world, realm.id).length) return 'No soldiers.';
  const pending = squadSoldiers(world, realm, squad).filter((v) => trainLevel(world, v, st) < t.levelPoints.length);
  if (!pending.length) return `Everyone in ${squad.name} has ${t.stats[st].name} at its best.`;
  const cost = pending.reduce((a, v) => a + levelPrice(world, v, st), 0);
  if ((realm.stock.coin ?? 0) < cost) return `Training costs ${cost} coin (you have ${Math.floor(realm.stock.coin ?? 0)}).`;
  realm.stock.coin! -= cost;
  for (const v of pending) addTrain(world, v, st, Math.max(0, t.levelPoints[trainLevel(world, v, st)]! - (v.train?.[st] ?? 0)));
  refreshSquadStats(world, realm, squad);
  return null;
}

/** Daily drilling at the post: each soldier gains drill points in the squad's focus (more with a higher Barracks). */
export function drillDay(world: World, realm: Realm, barracksLevel: number): void {
  const t = world.config.troops.training;
  for (const s of realm.squads) {
    if (s.drill && s.order.kind === 'post' && s.state === 'holding') {
      for (const v of squadSoldiers(world, realm, s)) addTrain(world, v, s.drill, t.drillPoints * (1 + t.barracksBonus * (barracksLevel - 1)));
    }
    refreshSquadStats(world, realm, s);
  }
}

// ---- Upkeep ----

/** How heavy a soldier's loadout is: attack + defence of the gear carried, times tier quality. */
export function loadoutWeight(world: World, v: Villager): number {
  let w = 0;
  for (const s of SLOTS) {
    const id = v.kit?.[s];
    const g = id ? world.config.troops.gear[id] : undefined;
    if (g) w += (g.attack + g.defence) * tierDef(world, itemOf(v, s)?.tier ?? 1).stat;
  }
  return w;
}

/** A soldier's daily keep, beyond what a villager eats: coin and extra meals (in villager-meals). */
export function soldierKeep(world: World, v: Villager): { coin: number; meals: number } {
  const u = world.config.troops.upkeep;
  const rank = v.rank ?? 0;
  const lvls = TRAIN_STATS.reduce((a, s) => a + trainLevel(world, v, s), 0);
  const w = loadoutWeight(world, v);
  return {
    coin: u.coinBase + u.coinPerRank * rank + u.coinPerLoad * w + u.coinPerTrainLevel * lvls,
    meals: u.mealsBase + u.mealsPerRank * rank + u.mealsPerLoad * w,
  };
}

export function soldierUpkeep(world: World, realmId: number): { coin: number; meals: number; count: number } {
  let coin = 0, meals = 0, count = 0;
  for (const v of villagersOf(world, realmId)) {
    if (v.squadId === null) continue;
    const k = soldierKeep(world, v);
    coin += k.coin; meals += k.meals; count++;
  }
  return { coin: Math.round(coin * 100) / 100, meals, count };
}
