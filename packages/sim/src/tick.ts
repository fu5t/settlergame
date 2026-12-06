// One fixed step of the simulation.
import { assignJobs } from './assign';
import { log } from './log';
import { updateStatuses } from './status';
import { updateVillager } from './villager';
import { housingOf, spawnVillager, villagersOf, type World } from './world';

export function tick(world: World): void {
  const cfg = world.config;
  if (world.tick % cfg.work.reassignEveryTicks === 0) {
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
  for (const realm of world.realms) {
    const people = villagersOf(world, realm.id);
    const need = people.length * cfg.food.eatPerVillagerPerDay;
    // Eating
    if (realm.stock.food >= need) {
      realm.stock.food -= need;
      realm.daysWithoutFood = 0;
    } else {
      realm.stock.food = 0;
      realm.daysWithoutFood += 1;
      log(world, realm.id, 'starvation', `Not enough food! ${people.length} people needed ${need}. Day ${realm.daysWithoutFood} without enough food.`);
    }
    // Starvation: after the grace period, lose villagers (newest first).
    if (realm.daysWithoutFood > cfg.food.starvationGraceDays) {
      const dying = people.sort((a, b) => b.id - a.id).slice(0, cfg.food.starvationDeathsPerDay);
      const ids = new Set(dying.map((v) => v.id));
      world.villagers = world.villagers.filter((v) => !ids.has(v.id));
      realm.deaths += dying.length;
      log(world, realm.id, 'death', `${dying.length === 1 ? 'A villager' : `${dying.length} villagers`} starved to death.`);
    } else if (realm.daysWithoutFood === 0 && need > 0 && realm.stock.food < need * cfg.log.lowFoodDays) {
      log(world, realm.id, 'shortage', `Food is running low: about ${(realm.stock.food / need).toFixed(1)} days left. Build farms or raise the Food priority.`);
    }
    // Births: while food is plentiful and there is free housing.
    const pop = villagersOf(world, realm.id).length;
    if (realm.stock.food > cfg.births.foodPerVillagerRequired * pop && housingOf(world, realm.id) > pop) {
      realm.birthProgress += 1;
      if (realm.birthProgress >= cfg.births.daysPerBirth) {
        realm.birthProgress = 0;
        realm.births += 1;
        spawnVillager(world, realm);
        log(world, realm.id, 'birth', `A child was born. Population ${pop + 1}.`);
      }
    }
    // Daily change in stock, for the resource bar.
    realm.lastDayChange = {
      food: realm.stock.food - realm.dayStartStock.food,
      wood: realm.stock.wood - realm.dayStartStock.wood,
      stone: realm.stock.stone - realm.dayStartStock.stone,
    };
    realm.dayStartStock = { ...realm.stock };
  }
}
