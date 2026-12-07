// One day of the grand campaign. Months and years trigger the slower systems.
import { bandsDay } from './band';
import type { GrandWorld } from '@game/shared';
import { buildingsDay } from './actions';
import { aiThink } from './ai';
import { diplomacyMonth } from './diplomacy';
import { eventsDay, eventsMonth } from './events';
import { armiesDay, lairsYear, revoltsMonth, warsMonth } from './war';
import { charactersYear } from './characters';
import { nationMonth, provincesYear } from './economy';
import { factionsMonth, playersMonth } from './player';
import { cfgOf, DAYS_PER_MONTH, DAYS_PER_YEAR } from './world';

export function grandTick(world: GrandWorld): void {
  const cfg = cfgOf(world);
  world.day += 1;
  buildingsDay(world);
  armiesDay(world);
  bandsDay(world);
  eventsDay(world);
  // Computer rulers think every few days, spread out so they do not all act at once.
  for (const n of world.nations) if (n.alive && (world.day + n.id) % cfg.ai.thinkEvery === 0) aiThink(world, n);
  if (world.day % DAYS_PER_MONTH === 0) {
    for (const n of world.nations) if (n.alive) nationMonth(world, n);
    playersMonth(world);
    factionsMonth(world);
    diplomacyMonth(world);
    warsMonth(world);
    revoltsMonth(world);
    eventsMonth(world);
  }
  if (world.day % DAYS_PER_YEAR === 0) {
    charactersYear(world);
    provincesYear(world);
    lairsYear(world);
  }
}

/** Run several days (tests and tools). */
export function runGrandDays(world: GrandWorld, days: number): void {
  for (let i = 0; i < days; i++) grandTick(world);
}
