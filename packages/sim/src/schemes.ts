// Schemes and courtesies toward another village (Diplomacy tab): steal their food,
// spread rumours, lure their people, demand tribute, or hold a feast for them.
// Each one books event cards a few days later, for you and often for them too, and
// their answers book more (see content/schemeEvents.ts). Regard is what one village
// thinks of another; computer villages act on it (a deep grudge can mean war).
import type { EventCtx, Realm, SchemeKind } from '@game/shared';
import { dayNumber } from './economy';
import { log } from './log';
import { guardsOnDuty } from './monsters';
import { random } from './rng';
import { atWar, fieldPower, warAction } from './villagewar';
import { villagersOf, type World } from './world';

export const SCHEME_KINDS: SchemeKind[] = ['steal', 'rumours', 'lure', 'tribute', 'feast'];

/** What `other` thinks of `realm`, -100..100. */
export function regardOf(realm: Realm, otherId: number): number {
  return realm.regard?.[otherId] ?? 0;
}

/** Change what `otherId` thinks of `realm`. */
export function addRegard(realm: Realm, otherId: number, d: number): void {
  if (!d || otherId === realm.id) return;
  realm.regard ??= {};
  realm.regard[otherId] = Math.max(-100, Math.min(100, (realm.regard[otherId] ?? 0) + d));
}

/** Book an event card for `realm`, about `ctx`, in some days. */
export function bookEvent(world: World, realm: Realm, event: string, inDays: number, ctx: EventCtx): void {
  realm.scheduled.push({ event, day: dayNumber(world) + inDays, ctx });
}

function resName(world: World, r: string): string {
  return world.config.resources[r]?.name.toLowerCase() ?? r;
}

/** What a scheme costs up front. */
export function schemeCost(world: World, kind: SchemeKind): Record<string, number> {
  const c = world.config.schemes;
  if (kind === 'rumours') return { coin: c.rumours.coin };
  if (kind === 'lure') return { coin: c.lure.coin };
  if (kind === 'feast') return { grain: c.feast.grain, coin: c.feast.coin };
  return {};
}

/** Chance the scheme works (0..1), for the buttons and the roll. Tribute and feasts always "work": their answer comes by card. */
export function schemeChance(world: World, realm: Realm, other: Realm, kind: SchemeKind): number {
  const c = world.config.schemes;
  const day = dayNumber(world);
  const envoy = (realm.envoys?.[other.id] ?? -1) >= day;
  if (kind === 'steal') {
    const s = c.steal;
    const watch = other.flags.night_watch !== undefined ? c.nightWatch : 0;
    return Math.max(s.minChance, Math.min(s.maxChance, s.chance - s.perGuard * guardsOnDuty(world, other).length - watch + (envoy ? s.withEnvoy : 0)));
  }
  if (kind === 'rumours') return Math.min(0.9, c.rumours.chance + (envoy ? 0.15 : 0));
  if (kind === 'lure') return Math.max(0.1, Math.min(0.9, c.lure.chance + regardOf(realm, other.id) * c.lure.perRegard + (envoy ? 0.1 : 0)));
  return 1;
}

/** Grain a successful theft would bring back. */
export function stealAmount(world: World, other: Realm): number {
  const s = world.config.schemes.steal;
  return Math.max(0, Math.floor(Math.min(s.maxFood, (other.stock.grain ?? 0) * s.foodShare)));
}

export function schemeProblem(world: World, realm: Realm, otherId: number, kind: SchemeKind): string | null {
  const other = world.realms.find((r) => r.id === otherId);
  if (!other || other.id === realm.id) return 'Pick another village.';
  if (!SCHEME_KINDS.includes(kind)) return 'Unknown scheme.';
  const c = world.config.schemes;
  const day = dayNumber(world);
  const ally = (realm.allies ?? []).includes(otherId);
  if (ally && kind !== 'feast') return `${other.name} is your ally: break the alliance first.`;
  const last = realm.schemeDay?.[otherId];
  if (last !== undefined && day - last < c.everyDays) return `You are still busy with ${other.name}: wait ${c.everyDays - (day - last)} more day${c.everyDays - (day - last) === 1 ? '' : 's'}.`;
  if (kind === 'feast' && atWar(realm, otherId)) return `You are at war with ${other.name}: make peace first.`;
  if (kind === 'steal') {
    if (villagersOf(world, realm.id).length < c.steal.thieves + 3) return 'You need a few more people to spare as thieves.';
    if (stealAmount(world, other) < 5) return `${other.name} has hardly any grain worth stealing.`;
  }
  if (kind === 'lure' && villagersOf(world, other.id).length < 6) return `${other.name} is too small: nobody there would leave.`;
  if (kind === 'tribute' && fieldPower(world, realm) <= fieldPower(world, other)) return `${other.name} would laugh at you: you need more soldiers than they have.`;
  for (const [r, n] of Object.entries(schemeCost(world, kind))) if ((realm.stock[r] ?? 0) < n) return `That needs ${n} ${resName(world, r)}.`;
  return null;
}

/** Start a scheme. The news comes back by event cards. Returns an error or null. */
export function schemeAction(world: World, realm: Realm, otherId: number, kind: SchemeKind): string | null {
  const problem = schemeProblem(world, realm, otherId, kind);
  if (problem) return problem;
  const other = world.realms.find((r) => r.id === otherId)!;
  const c = world.config.schemes;
  const day = dayNumber(world);
  for (const [r, n] of Object.entries(schemeCost(world, kind))) realm.stock[r] = (realm.stock[r] ?? 0) - n;
  realm.schemeDay ??= {};
  realm.schemeDay[otherId] = day;
  const t = c.travelDays;
  const works = random(world) < schemeChance(world, realm, other, kind);
  const me = { realm: realm.id };
  const them = { realm: other.id };
  switch (kind) {
    case 'steal':
      log(world, realm.id, 'people', `${c.steal.thieves} of your people slip off by night toward ${other.name}, with empty sacks. News in about ${t} days.`);
      if (works) bookEvent(world, realm, 'sch_steal_ok', t, { ...them, n: stealAmount(world, other) });
      else {
        addRegard(realm, other.id, -c.caughtRegard);
        bookEvent(world, realm, 'sch_thieves_missing', t, them);
      }
      break;
    case 'rumours':
      log(world, realm.id, 'people', `A paid stranger sets out to spread ugly tales in ${other.name}.`);
      if (works) bookEvent(world, other, 'sch_rumours', t, me);
      else {
        addRegard(realm, other.id, -c.caughtRegard);
        bookEvent(world, other, 'sch_agent_caught', t, me);
      }
      break;
    case 'lure':
      log(world, realm.id, 'people', `Your agents go to ${other.name} with coin and tales of good land.`);
      if (works) bookEvent(world, realm, 'sch_lure_family', t, { ...them, n: c.lure.people });
      else {
        addRegard(realm, other.id, -c.caughtRegard);
        bookEvent(world, other, 'sch_agent_caught', t, me);
      }
      break;
    case 'tribute':
      log(world, realm.id, 'squad', `Your riders go to ${other.name} to demand tribute.`);
      addRegard(realm, other.id, -10);
      bookEvent(world, other, 'sch_tribute_demand', 1, me);
      break;
    case 'feast':
      log(world, realm.id, 'people', `You invite the elders of ${other.name} to a feast. They will come in ${t} days.`);
      log(world, other.id, 'people', `${realm.name} invites your elders to a feast.`);
      addRegard(realm, other.id, c.feast.regard);
      bookEvent(world, realm, 'sch_feast', t, them);
      break;
  }
  return null;
}

/** End of day: grudges and good feelings slowly fade. */
export function schemesEndOfDay(world: World, realm: Realm): void {
  const drift = world.config.schemes.regardDrift;
  for (const [id, v] of Object.entries(realm.regard ?? {})) {
    const next = v > 0 ? Math.max(0, v - drift) : Math.min(0, v + drift);
    if (next === 0) delete realm.regard![Number(id)];
    else realm.regard![Number(id)] = next;
  }
}

/** A computer village with a deep grudge against someone may go to war with them. Called once a day for computer villages. */
export function botGrudgeTurn(world: World, bot: Realm): void {
  const c = world.config.schemes;
  if ((bot.wars ?? []).length) return;
  const hated = world.realms.filter((r) => r.id !== bot.id && regardOf(r, bot.id) <= c.grudgeWar && !(bot.allies ?? []).includes(r.id) && !atWar(bot, r));
  if (!hated.length || random(world) >= c.grudgeWarChance) return;
  const target = hated.sort((a, b) => regardOf(a, bot.id) - regardOf(b, bot.id))[0]!;
  if (fieldPower(world, bot) < fieldPower(world, target) * 0.8) return;
  if (!warAction(world, bot, target.id, 'war', 'a long grudge: stolen grain, burnt fields and insults')) log(world, target.id, 'raid', `${bot.name} has had enough of you: they remember every insult.`);
}
