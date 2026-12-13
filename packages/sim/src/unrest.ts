// Unrest (0..100) and the three policy sliders: tax, rations and work hours.
// Recalculated once a day from weighted causes in the config. High unrest slows
// work, then brings strikes, then desertion.
import { strangersUnrest } from './peoples';
import type { Policy, Realm } from '@game/shared';
import { dayNumber, shouldWarn, storedNourishment } from './economy';
import { log } from './log';
import { random } from './rng';
import { buildingsOf, housingOf, villagersOf, type World } from './world';
import { pickLeast, removePeople } from './workforce';
import { taxMultiplier, worksEffect } from './growth';
import { lawCoinPerVillager, lawEatMultiplier, lawUnrest } from './laws';

const level = (arr: number[], i: number): number => arr[Math.max(0, Math.min(arr.length - 1, Math.round(i)))] ?? 0;

export function validPolicy(world: World, p: unknown): p is Policy {
  if (typeof p !== 'object' || p === null) return false;
  const max = world.config.policy.levels.length - 1;
  return (['tax', 'rations', 'workHours'] as const).every((k) => {
    const v = (p as Record<string, unknown>)[k];
    return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max;
  });
}

/** Share of normal food eaten under the current rations. */
export function rationMultiplier(world: World, realm: Realm): number {
  return level(world.config.policy.rations.eat, realm.policy.rations) * lawEatMultiplier(world, realm);
}

/** Coin each villager pays per day under the current tax. */
export function taxPerVillager(world: World, realm: Realm): number {
  return level(world.config.policy.tax.coinPerVillager, realm.policy.tax) * taxMultiplier(world, realm) + lawCoinPerVillager(world, realm);
}

/** Work speed from the work hours slider. */
export function workHoursMultiplier(world: World, realm: Realm): number {
  return level(world.config.policy.workHours.output, realm.policy.workHours);
}

/** Work speed lost to unrest: 1 below the threshold, falling smoothly to (1 - maxPenalty) at 100. */
export function unrestMultiplier(world: World, realm: Realm): number {
  const u = world.config.unrest;
  const over = Math.max(0, realm.unrest - u.penaltyFrom) / (100 - u.penaltyFrom);
  return 1 - Math.min(1, over) * u.maxPenalty;
}

/** Active story-flag effects (e.g. a storm cuts fishing). */
export function activeFlags(world: World, realm: Realm): string[] {
  const day = dayNumber(world);
  return Object.entries(realm.flags)
    .filter(([, until]) => until === 0 || day < until)
    .map(([f]) => f);
}

export function flagOutputMultiplier(world: World, realm: Realm, job: string): number {
  // Runs for every working villager each tick: no arrays built here.
  const day = dayNumber(world);
  let m = 1;
  for (const f in realm.flags) {
    const until = realm.flags[f]!;
    if (until === 0 || day < until) m *= world.config.events.flagEffects[f]?.output?.[job] ?? 1;
  }
  return m;
}

/** Today's causes of unrest, by cause (positive = more unrest). */
export function unrestCauses(world: World, realm: Realm, coldToday: boolean): Record<string, number> {
  const u = world.config.unrest;
  const p = world.config.policy;
  const people = villagersOf(world, realm.id);
  const pop = people.length;
  const housing = housingOf(world, realm.id);
  const need = pop * world.config.food.eatPerVillagerPerDay;
  const parts: Record<string, number> = {
    base: u.base,
    tax: level(p.tax.unrest, realm.policy.tax),
    rations: level(p.rations.unrest, realm.policy.rations),
    workHours: level(p.workHours.unrest, realm.policy.workHours),
    laws: lawUnrest(world, realm),
    hunger: realm.daysWithoutFood > 0 ? u.hunger : need > 0 && storedNourishment(world, realm) < need * 2 ? u.lowFood : 0,
    variety: level(u.variety, Math.min(realm.foodVariety, u.variety.length - 1)),
    housing: pop >= housing && pop > 0 ? u.crowded + Math.max(0, pop - housing) * u.perHomeless : 0,
    cold: coldToday ? u.cold : 0,
    debt: (realm.stock.coin ?? 0) < 0 ? Math.min(u.maxDebt, -(realm.stock.coin ?? 0) * u.debtPerCoin) : 0,
    sickness: pop > 0 ? (people.filter((v) => v.sick > 0).length / pop) * u.sickness : 0,
    events: realm.grievance,
    flags: activeFlags(world, realm).reduce((s, f) => s + (world.config.events.flagEffects[f]?.unrest ?? 0), 0),
    strangers: strangersUnrest(world, realm),
    comforts: buildingsOf(world, realm.id).reduce((a, b) => a + (b.built ? (world.config.buildings[b.type]?.unrest ?? 0) : 0), 0) + worksEffect(world, realm, 'unrest'),
  };
  for (const k of Object.keys(parts)) parts[k] = Math.round(parts[k]! * 10) / 10;
  return parts;
}

/** The biggest causes of unrest, for log lines: "high taxes (+28), hunger (+25)". */
export function topCauses(world: World, realm: Realm, n = 3): string {
  return Object.entries(realm.unrestParts)
    .filter(([k, v]) => v > 0.5 && k !== 'base')
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([k, v]) => `${(world.config.unrest.labels[k] ?? k).toLowerCase()} (+${Math.round(v)})`)
    .join(', ');
}

/** Daily: move unrest toward today's target, then strikes and desertion. */
export function unrestEndOfDay(world: World, realm: Realm, coldToday: boolean): void {
  const u = world.config.unrest;
  realm.grievance = Math.max(u.grievanceMin, Math.min(u.grievanceMax, realm.grievance * u.grievanceKeep));
  realm.unrestParts = unrestCauses(world, realm, coldToday);
  const target = Math.max(0, Math.min(100, Object.values(realm.unrestParts).reduce((s, v) => s + v, 0)));
  const before = realm.unrest;
  realm.unrest = Math.round((before + (target - before) * u.approach) * 10) / 10;
  const people = villagersOf(world, realm.id);

  // Crossing the line where work slows.
  if (before < u.penaltyFrom && realm.unrest >= u.penaltyFrom) {
    log(world, realm.id, 'unrest', `Unrest is ${Math.round(realm.unrest)}: people are working less hard. Biggest causes: ${topCauses(world, realm)}.`);
  }

  // Strikes: from the threshold, ending a little below it.
  const striking = realm.unrest >= u.strikeAt || (people.some((v) => v.striking) && realm.unrest >= u.strikeAt - 5);
  const wasStriking = people.filter((v) => v.striking).length;
  for (const v of people) v.striking = false;
  if (striking) {
    const t = Math.min(1, Math.max(0, (realm.unrest - u.strikeAt) / (100 - u.strikeAt)));
    const share = u.strikeShare[0] + (u.strikeShare[1] - u.strikeShare[0]) * t;
    const n = Math.round(people.length * share);
    // Who strikes changes from day to day (seeded).
    const order = people.map((v) => ({ v, r: random(world) })).sort((a, b) => a.r - b.r || a.v.id - b.v.id);
    for (const { v } of order.slice(0, n)) v.striking = true;
    if (wasStriking === 0 || shouldWarn(world, realm, 'strike', 3)) {
      log(world, realm.id, 'unrest', `Strike! ${n} villagers refuse to work. Unrest is ${Math.round(realm.unrest)}. Biggest causes: ${topCauses(world, realm)}. Lower taxes or work hours, or improve food and housing.`);
    }
  } else if (wasStriking > 0) {
    log(world, realm.id, 'unrest', `The strike is over: everyone is back at work (unrest ${Math.round(realm.unrest)}).`);
  }

  // Desertion: people leave for good.
  if (realm.unrest >= u.desertAt && people.length > 1) {
    const n = Math.min(people.length - 1, 1 + Math.floor((realm.unrest - u.desertAt) / u.desertPer));
    removePeople(world, realm, pickLeast(world, realm, n));
    log(world, realm.id, 'unrest', `${n === 1 ? 'A villager has' : `${n} villagers have`} left the village for good. Unrest is ${Math.round(realm.unrest)}: ${topCauses(world, realm)}.`);
  }
}
