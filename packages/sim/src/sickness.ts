// Sickness: people fall ill more often when crowded, poorly fed, cold, overworked
// or in winter. The sick rest instead of working and may die; a Healer treats them.
import { averageOf } from './peoples';
import type { Realm } from '@game/shared';
import { seasonOf, shouldWarn } from './economy';
import { log } from './log';
import { random, randomInt } from './rng';
import { activeFlags } from './unrest';
import { removePeople } from './workforce';
import { unburiedSicknessFactor } from './funeral';
import { buildingsOf, housingOf, villagersOf, type World } from './world';

const at = (arr: number[], i: number) => arr[Math.max(0, Math.min(arr.length - 1, i))] ?? 1;

/** Each healthy villager's chance of falling sick today, and the main reasons. */
export function sicknessRisk(world: World, realm: Realm, coldToday: boolean): { chance: number; reasons: string[] } {
  const cfg = world.config.sickness;
  const pop = villagersOf(world, realm.id).length;
  const reasons: string[] = [];
  let m = cfg.baseChance;
  const note = (factor: number, why: string) => {
    m *= factor;
    if (factor >= 1.25) reasons.push(why);
  };
  m *= averageOf(world, realm, (p) => p.frailty);
  note(pop >= housingOf(world, realm.id) ? cfg.crowded : 1, 'crowded housing');
  note(at(cfg.variety, realm.foodVariety), 'little variety in food');
  note(at(cfg.season, seasonOf(world).index), 'winter');
  note(coldToday ? cfg.cold : 1, 'cold');
  note(at(world.config.policy.rations.sickness, realm.policy.rations), 'small rations');
  note(at(world.config.policy.workHours.sickness, realm.policy.workHours), 'long work hours');
  const types = new Set(buildingsOf(world, realm.id).filter((b) => b.built).map((b) => b.type));
  m *= unburiedSicknessFactor(world, realm);
  if (unburiedSicknessFactor(world, realm) >= 1.25) reasons.push('unburied dead');
  for (const t of types) m *= world.config.buildings[t]?.sicknessRisk ?? 1;
  for (const f of activeFlags(world, realm)) note(world.config.events.flagEffects[f]?.sickness ?? 1, 'sickness nearby');
  return { chance: m, reasons };
}

/** How many sick a realm can treat at once (built Healers). */
export function treatCapacity(world: World, realmId: number): number {
  return buildingsOf(world, realmId)
    .filter((b) => b.built)
    .reduce((s, b) => s + (world.config.buildings[b.type]?.treats ?? 0), 0);
}

/** Make up to n healthy villagers sick (used by events). */
export function sicken(world: World, realm: Realm, n: number): number {
  const healthy = villagersOf(world, realm.id).filter((v) => v.sick === 0);
  let done = 0;
  for (let i = 0; i < n && healthy.length > 0; i++) {
    const v = healthy.splice(randomInt(world, 0, healthy.length - 1), 1)[0]!;
    v.sick = randomInt(world, world.config.sickness.days[0], world.config.sickness.days[1]);
    done++;
  }
  return done;
}

export function sicknessEndOfDay(world: World, realm: Realm, coldToday: boolean): void {
  const cfg = world.config.sickness;
  const people = villagersOf(world, realm.id);
  // Treat and progress the sick.
  let capacity = treatCapacity(world, realm.id);
  const deaths: number[] = [];
  let recovered = 0;
  let untreated = 0;
  let unpaid = false;
  for (const v of people.filter((o) => o.sick > 0).sort((a, b) => a.id - b.id)) {
    let treated = false;
    if (capacity > 0) {
      if ((realm.stock.herbs ?? 0) >= cfg.herbsPerPatient) {
        realm.stock.herbs = (realm.stock.herbs ?? 0) - cfg.herbsPerPatient;
        treated = true;
      } else if ((realm.stock.coin ?? 0) >= cfg.coinPerPatient) {
        realm.stock.coin = (realm.stock.coin ?? 0) - cfg.coinPerPatient;
        treated = true;
      } else unpaid = true;
      if (treated) capacity--;
    }
    if (!treated) untreated++;
    if (random(world) < (treated ? cfg.treatedDeathChance : cfg.deathChance)) {
      deaths.push(v.id);
      continue;
    }
    v.sick = Math.max(0, v.sick - (treated ? cfg.treatedRecovery : 1));
    if (v.sick === 0) recovered++;
  }
  if (deaths.length) {
    const ids = new Set(deaths);
    removePeople(world, realm, people.filter((v) => ids.has(v.id)), 'sickness');
    realm.deaths += deaths.length;
    realm.grievance += world.config.unrest.perDeath * deaths.length;
    const why = treatCapacity(world, realm.id) === 0 ? ' A Healer would save most of them.' : untreated > 0 ? (unpaid ? ' The Healer had no herbs or coin to treat everyone.' : ' More sick than the Healer can treat.') : '';
    log(world, realm.id, 'death', `${deaths.length === 1 ? 'A villager' : `${deaths.length} villagers`} died of sickness.${why}`);
  }
  if (recovered > 0 && shouldWarn(world, realm, 'recovered', 2)) log(world, realm.id, 'sickness', `${recovered} villager${recovered === 1 ? ' has' : 's have'} recovered and gone back to work.`);

  // New cases among the healthy.
  const { chance, reasons } = sicknessRisk(world, realm, coldToday);
  let fell = 0;
  for (const v of people) {
    if (v.sick > 0 || deaths.includes(v.id)) continue;
    if (random(world) < chance) {
      v.sick = randomInt(world, cfg.days[0], cfg.days[1]);
      fell++;
    }
  }
  if (fell > 0) {
    const why = reasons.length ? ` Risk is up because of ${reasons.join(', ')}.` : '';
    const help = treatCapacity(world, realm.id) === 0 ? ' Sick people cannot work; a Healer treats them.' : '';
    log(world, realm.id, 'sickness', `${fell} villager${fell === 1 ? '' : 's'} fell sick.${why}${help}`);
  }
}
