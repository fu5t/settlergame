import { reparationsEndOfDay } from './villagepeace';
import { goalsEndOfDay } from './goals';
// One fixed step of the simulation.
import { chronicleEndOfDay } from './chronicle';
import { hamletsEndOfDay } from './hamlets';
import { averageOf, birthPeople, peopleDef, peoplesEndOfDay } from './peoples';
import { assignJobs } from './assign';
import { calendarStartOfDay, dailyFoodNeed, eat, economyEndOfDay, storedNourishment } from './economy';
import { log } from './log';
import { eventsEndOfDay, resolveOverdue } from './events';
import { caravansEndOfDay, marketEndOfDay } from './market';
import { buyRequestsEndOfDay } from './tradebuy';
import { tradeOrdersEndOfDay } from './tradeorders';
import { termsEndOfDay } from './tradeterms';
import { schemesEndOfDay } from './schemes';
import { intelEndOfDay } from './intel';
import { discoverDens, monstersEndOfDay } from './monsters';
import { squadsEndOfDay, syncSquads, updateSquads } from './squads';
import { sicknessEndOfDay } from './sickness';
import { unrestEndOfDay } from './unrest';
import { growthEndOfDay } from './growth';
import { pickLeast, removePeople, workforceEndOfDay } from './workforce';
import { updateStatuses } from './status';
import { updateVillager } from './villager';
import { updateVisitors } from './visitors';
import { updateBattles } from './battle';
import { restIdle } from './brawl';
import { updateHunts } from './roam';
import { campsEndOfDay, updateCamps } from './camps';
import { updatePlans } from './campOptions';
import { updateStances } from './stances';
import { cavesEndOfDay } from './caves';
import { forestEndOfDay } from './forest';
import { troopsEndOfDay } from './troops';
import { updateClashes } from './villagewar';
import { housingOf, spawnVillager, villagersOf, type World } from './world';

export function tick(world: World): void {
  const cfg = world.config;
  if (world.tick % cfg.time.ticksPerDay === 0) calendarStartOfDay(world);
  if (world.tick % cfg.work.reassignEveryTicks === 0) {
    resolveOverdue(world);
    discoverDens(world);
    for (const realm of world.realms) {
      if (realm.conqueredBy !== undefined) continue;
      syncSquads(world, realm);
      assignJobs(world, realm);
      updateStatuses(world, realm);
    }
  }
  // Soldiers in a squad move with it (squads.ts), not on their own.
  for (const v of world.villagers) if (v.squadId === null) updateVillager(world, v);
  updateClashes(world);
  updateSquads(world);
  updateStances(world);
  updateHunts(world);
  updateBattles(world);
  restIdle(world, world.villagers);
  for (const b of world.battles ?? []) restIdle(world, b.foes);
  updateCamps(world);
  updatePlans(world);
  updateVisitors(world);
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
    if (realm.conqueredBy !== undefined) continue;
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
      // The least proficient go first (idle people, then the weakest group).
      const dying = pickLeast(world, realm, cfg.food.starvationDeathsPerDay);
      const from = removePeople(world, realm, dying);
      realm.deaths += dying.length;
      realm.grievance += cfg.unrest.perDeath * dying.length;
      log(world, realm.id, 'death', `${dying.length === 1 ? 'A villager' : `${dying.length} villagers`} starved to death (${from}).`);
    } else if (realm.daysWithoutFood === 0 && need > 0 && storedNourishment(world, realm) < need * cfg.log.lowFoodDays) {
      log(world, realm.id, 'shortage', `Food is running low: about ${(storedNourishment(world, realm) / need).toFixed(1)} days left. Build Fields, or put more people on Farming or Fishing (People tab).`);
    }
    // Sickness, unrest (with strikes and desertion), then events.
    sicknessEndOfDay(world, realm, cold);
    workforceEndOfDay(world, realm);
    squadsEndOfDay(world, realm);
    troopsEndOfDay(world, realm);
    unrestEndOfDay(world, realm, cold);
    growthEndOfDay(world, realm);
    caravansEndOfDay(world, realm);
    tradeOrdersEndOfDay(world, realm);
    buyRequestsEndOfDay(world, realm);
    termsEndOfDay(world, realm);
    schemesEndOfDay(world, realm);
    reparationsEndOfDay(world, realm);
    intelEndOfDay(world, realm);
    hamletsEndOfDay(world, realm);
    goalsEndOfDay(world, realm);
    eventsEndOfDay(world, realm);
    peoplesEndOfDay(world, realm);
    chronicleEndOfDay(world, realm);
    // Births: while food is plentiful and there is free housing.
    const pop = villagersOf(world, realm.id).length;
    if (storedNourishment(world, realm) > cfg.births.foodPerVillagerRequired * pop && housingOf(world, realm.id) > pop) {
      realm.birthProgress += averageOf(world, realm, (p) => p.growth);
      if (realm.birthProgress >= cfg.births.daysPerBirth) {
        realm.birthProgress = 0;
        realm.births += 1;
        const kin = birthPeople(world, realm);
        // Children grow up at home; they join the village's work at 14.
        spawnVillager(world, realm, true, kin.people, kin.sub, 14);
        log(world, realm.id, 'birth', `A ${kin.people === realm.founders ? '' : `${peopleDef(world, kin.people).one.replace(/^an? /, '')} `}child was born. Population ${pop + 1}.`);
      }
    }
    // Daily change in stock, for the resource bar.
    const change: Record<string, number> = {};
    for (const r of Object.keys(realm.stock)) change[r] = (realm.stock[r] ?? 0) - (realm.dayStartStock[r] ?? 0);
    realm.lastDayChange = change;
    realm.lastDayFlow = realm.flow ?? {};
    realm.flow = {};
    realm.dayStartStock = { ...realm.stock };
  }
  monstersEndOfDay(world);
  forestEndOfDay(world);
  campsEndOfDay(world);
  cavesEndOfDay(world);
  marketEndOfDay(world);
  world.tick += 1;
}
