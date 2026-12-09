// The village chronicle: at the end of every year a short look back at how it went.
import type { Realm } from '@game/shared';
import { dayNumber, storedNourishment } from './economy';
import { hallName } from './growth';
import { log } from './log';
import { villagersOf, type World } from './world';

type YearStart = NonNullable<Realm['yearStart']>;

function snapshot(world: World, realm: Realm, year: number): YearStart {
  return {
    year,
    pop: villagersOf(world, realm.id).length,
    births: realm.births,
    deaths: realm.deaths,
    produced: realm.produced,
    coin: Math.floor(realm.stock.coin ?? 0),
    studies: realm.research?.done.length ?? 0,
    goals: realm.goals?.length ?? 0,
    hamlets: (realm.hamlets ?? []).filter((h) => h.status === 'yours').length,
  };
}

/** Winter: note the figures as it starts, and when it ends leave a report for the pop-up. */
function winterEndOfDay(world: World, realm: Realm, day: number): void {
  const per = world.config.seasons.daysPerSeason;
  const n = world.config.seasons.names.length;
  const yearDays = per * n;
  const into = day % yearDays; // days completed this year; winter = the last season
  const pop = villagersOf(world, realm.id).length;
  if (into === per * (n - 1)) realm.winterStart = { year: Math.floor(day / yearDays) + 1, pop, deaths: realm.deaths, unrest: realm.unrest };
  if (into === 0 && day > 0) {
    const a = realm.winterStart ?? { year: Math.floor(day / yearDays), pop, deaths: realm.deaths, unrest: realm.unrest };
    realm.winterReport = {
      id: day, year: a.year, pop, popStart: a.pop, deaths: realm.deaths - a.deaths,
      food: Math.floor(storedNourishment(world, realm)), fuel: Math.floor(realm.stock.wood ?? 0),
      unrest: Math.round(realm.unrest), unrestStart: Math.round(a.unrest),
    };
    delete realm.winterStart;
  }
}

/** End of day: on the last day of a year, write the year's chronicle into the log. */
export function chronicleEndOfDay(world: World, realm: Realm): void {
  const yearDays = world.config.seasons.daysPerSeason * world.config.seasons.names.length;
  const day = dayNumber(world) + 1; // days completed
  const r = realm;
  winterEndOfDay(world, realm, day);
  if (!r.yearStart) r.yearStart = snapshot(world, realm, Math.floor((day - 1) / yearDays) + 1);
  if (day % yearDays !== 0) return;
  const a = r.yearStart;
  const b = snapshot(world, realm, a.year + 1);
  const parts = [
    `people ${a.pop} → ${b.pop} (${b.births - a.births} born, ${b.deaths - a.deaths} died)`,
    `${Math.round(b.produced - a.produced).toLocaleString('en')} goods made`,
    `coin ${a.coin} → ${b.coin}`,
  ];
  if (b.studies > a.studies) parts.push(`${b.studies - a.studies} ${b.studies - a.studies === 1 ? 'study' : 'studies'} finished`);
  if (b.goals > a.goals) parts.push(`${b.goals - a.goals} goals reached`);
  if (b.hamlets > a.hamlets) parts.push(`${b.hamlets - a.hamlets} neighbour ${b.hamlets - a.hamlets === 1 ? 'village' : 'villages'} joined`);
  log(world, realm.id, 'season', `Year ${a.year} in the chronicle of ${realm.name}: ${parts.join(', ')}. The village now has a ${hallName(world, realm)}.`);
  r.yearStart = b;
}
