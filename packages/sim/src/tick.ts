// One fixed step of the simulation.
import { assignJobs } from './assign';
import { calendarStartOfDay, dailyFoodNeed, eat, economyEndOfDay, storedNourishment } from './economy';
import { log } from './log';
import { eventsEndOfDay, resolveOverdue } from './events';
import { marketEndOfDay } from './market';
import { discoverDens, monstersEndOfDay } from './monsters';
import { sicknessEndOfDay } from './sickness';
import { unrestEndOfDay } from './unrest';
import { updateStatuses } from './status';
import { updateVillager } from './villager';
import { housingOf, spawnVillager, villagersOf, type World } from './world';

export function tick(world: World): void {
  const cfg = world.config;
  if (world.tick % cfg.time.ticksPerDay === 0) calendarStartOfDay(world);
  if (world.tick % cfg.work.reassignEveryTicks === 0) {
    resolveOverdue(world);
    discoverDens(world);
    for (const realm of world.realms) {
      assignJobs(world, realm);
      updateStatuses(world, realm);
    }
  }
  for (const v of world.villagers) updateVillager(world, v);
  world.tick += 1;
  if (world.tick % cfg.time.ticksPerDay === 0) endOfDay(world);
}

/** Run many ticks. */
export function runTicks(world: World, ticks: number): void {
  for (let i = 0; i < ticks; i++) tick(world);
}

function endOfDay(world: World): void {
  const cfg = world.config;
  // Still "today" for the calendar: the day that just ended.
  world.tick -= 1;
  for (const realm of world.realms) {
    const cold = economyEndOfDay(world, realm);
    const people = villagersOf(world, realm.id);
    const need = dailyFoodNeed(world, people.length, realm);
    // Eating, spread over every kind of food in store.
    const { shortfall, variety } = eat(world, realm, need);
    realm.foodVariety = variety;
    if (shortfall < 1e-6) {
      realm.daysWithoutFood = 0;
    } else {
      realm.daysWithoutFood += 1;
      log(world, realm.id, 'starvation', `Not enough food! ${people.length} people needed ${need.toFixed(0)}, ${shortfall < 1 ? shortfall.toFixed(1) : shortfall.toFixed(0)} short. Day ${realm.daysWithoutFood} without enough food.`);
    }
    // Starvation: after the grace period, lose villagers (newest first).
    if (realm.daysWithoutFood > cfg.food.starvationGraceDays) {
      const dying = people.sort((a, b) => b.id - a.id).slice(0, cfg.food.starvationDeathsPerDay);
      const ids = new Set(dying.map((v) => v.id));
      world.villagers = world.villagers.filter((v) => !ids.has(v.id));
      realm.deaths += dying.length;
      realm.grievance += cfg.unrest.perDeath * dying.length;
      log(world, realm.id, 'death', `${dying.length === 1 ? 'A villager' : `${dying.length} villagers`} starved to death.`);
    } else if (realm.daysWithoutFood === 0 && need > 0 && storedNourishment(world, realm) < need * cfg.log.lowFoodDays) {
      log(world, realm.id, 'shortage', `Food is running low: about ${(storedNourishment(world, realm) / need).toFixed(1)} days left. Build farms or raise the Farming priority.`);
    }
    // Sickness, unrest (with strikes and desertion), then events.
    sicknessEndOfDay(world, realm, cold);
    unrestEndOfDay(world, realm, cold);
    eventsEndOfDay(world, realm);
    // Births: while food is plentiful and there is free housing.
    const pop = villagersOf(world, realm.id).length;
    if (storedNourishment(world, realm) > cfg.births.foodPerVillagerRequired * pop && housingOf(world, realm.id) > pop) {
      realm.birthProgress += 1;
      if (realm.birthProgress >= cfg.births.daysPerBirth) {
        realm.birthProgress = 0;
        realm.births += 1;
        spawnVillager(world, realm);
        log(world, realm.id, 'birth', `A child was born. Population ${pop + 1}.`);
      }
    }
    // Daily change in stock, for the resource bar.
    const change: Record<string, number> = {};
    for (const r of Object.keys(realm.stock)) change[r] = (realm.stock[r] ?? 0) - (realm.dayStartStock[r] ?? 0);
    realm.lastDayChange = change;
    realm.dayStartStock = { ...realm.stock };
  }
  monstersEndOfDay(world);
  marketEndOfDay(world);
  world.tick += 1;
}
