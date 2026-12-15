// One day of the grand campaign. Months and years trigger the slower systems.
import { bandsDay } from './band';
import type { GrandWorld } from '@game/shared';
import { buildingsDay } from './actions';
import { aiThink } from './ai';
import { diplomacyMonth } from './diplomacy';
import { eventsDay, eventsMonth } from './events';
import { armiesDay, lairsYear, revoltsMonth, warsMonth } from './war';
import { charactersYear } from './characters';
import { migrationsMonth, migrationsYear } from './migrations';
import { tasksMonth } from './tasks';
import { grievancesMonth } from './defect';
import { treatiesMonth } from './peace';
import { occupationMonth, subjectsMonth } from './subjects';
import { spiesMonth } from './intel';
import { villagesDay, villagesMonth } from './village';
import { sitesDay } from './sites';
import { villageMindMonth } from './control';
import { directivesMonth } from './directives';
import { villageEventsMonth } from './villageEvents';
import { nationMonth, provincesYear } from './economy';
import { factionsMonth, playersMonth } from './player';
import { cfgOf, DAYS_PER_MONTH, DAYS_PER_YEAR, glog } from './world';

export function grandTick(world: GrandWorld): void {
  const cfg = cfgOf(world);
  world.day += 1;
  buildingsDay(world);
  armiesDay(world);
  bandsDay(world);
  eventsDay(world);
  villagesDay(world);
  sitesDay(world);
  // Computer rulers think every few days, spread out so they do not all act at once.
  for (const n of world.nations) if (n.alive && (world.day + n.id) % cfg.ai.thinkEvery === 0) aiThink(world, n);
  if (world.day % DAYS_PER_MONTH === 0) {
    villagesMonth(world);
    villageMindMonth(world);
    directivesMonth(world);
    villageEventsMonth(world);
    for (const n of world.nations) if (n.alive) nationMonth(world, n);
    treatiesMonth(world);
    subjectsMonth(world);
    occupationMonth(world);
    playersMonth(world);
    grievancesMonth(world);
    factionsMonth(world);
    diplomacyMonth(world);
    warsMonth(world);
    revoltsMonth(world);
    eventsMonth(world);
    migrationsMonth(world);
    tasksMonth(world);
    spiesMonth(world);
  }
  if (world.day % DAYS_PER_YEAR === 0) {
    charactersYear(world);
    provincesYear(world);
    lairsYear(world);
    agesYear(world);
    migrationsYear(world);
  }
}

/** The world moves into a new age when the most advanced realm learns enough engineering. */
export function agesYear(world: GrandWorld): void {
  const ages = cfgOf(world).ages ?? [];
  const top = Math.max(0, ...world.nations.filter((n) => n.alive).map((n) => n.levels?.tech ?? 0));
  let age = 0;
  ages.forEach((a, i) => {
    if (top >= a.tech) age = i;
  });
  if (age > (world.age ?? 0)) {
    world.age = age;
    glog(world, null, 'age', `A new age dawns: the ${ages[age]!.name}. ${ages[age]!.desc}`);
  } else world.age ??= age;
}

/** Run several days (tests and tools). */
export function runGrandDays(world: GrandWorld, days: number): void {
  for (let i = 0; i < days; i++) grandTick(world);
}
