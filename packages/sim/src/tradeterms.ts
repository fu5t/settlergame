// Trade step 5: trade pacts and embargoes between villages. A pact makes caravans between the two pay more, roads
// safer and orders from that partner come first; an embargo bars caravans and visiting traders both ways.
// Pure and hash-based: no use of the world's random stream.
import type { Realm } from '@game/shared';
import { atWar } from './villagewar';
import { log } from './log';
import { dayOf, trand } from './tradedest';
import type { World } from './world';

const cfgOf = (world: World) => world.config.caravan.trade.terms;
const realmOf = (world: World, id: number): Realm | undefined => world.realms.find((r) => r.id === id);

export function hasPact(a: Realm, bId: number): boolean {
  return !!a.tradePacts?.includes(bId);
}
/** Is `a` currently embargoing `bId`? */
export function embargoes(world: World, a: Realm, bId: number): boolean {
  return (a.embargo?.[bId] ?? -1) >= dayOf(world);
}
/** Either side has barred the other. */
export function embargoBetween(world: World, a: Realm, bId: number): { by: Realm | null; days: number } | null {
  const b = realmOf(world, bId);
  if (embargoes(world, a, bId)) return { by: a, days: a.embargo![bId]! - dayOf(world) + 1 };
  if (b && embargoes(world, b, a.id)) return { by: b, days: b.embargo![a.id]! - dayOf(world) + 1 };
  return null;
}
/** How many villages are embargoing this one. */
export function embargoesOn(world: World, realm: Realm): number {
  return world.realms.filter((r) => r.id !== realm.id && embargoes(world, r, realm.id)).length;
}

/** Why a caravan cannot go to a village destination (`r<id>`) because of an embargo, or null. */
export function embargoProblem(world: World, realm: Realm, destId: string): string | null {
  if (!/^r\d+$/.test(destId)) return null;
  const e = embargoBetween(world, realm, Number(destId.slice(1)));
  if (!e) return null;
  return e.by === realm ? `You have an embargo on ${realmOf(world, Number(destId.slice(1)))?.name ?? 'them'} for ${e.days} more days.` : `${e.by?.name} has an embargo on you for ${e.days} more days: their roads are shut to your caravans.`;
}

function dropPact(a: Realm, bId: number): void {
  a.tradePacts = (a.tradePacts ?? []).filter((x) => x !== bId);
}

/** Pact and embargo actions of the Alliance command. */
export function termsAction(world: World, realm: Realm, to: number, action: string): string | null {
  const other = realmOf(world, to);
  if (!other || other.id === realm.id) return 'Pick another village.';
  const c = cfgOf(world);
  realm.tradePacts ??= [];
  other.tradePacts ??= [];
  realm.pactOffers ??= [];
  other.pactOffers ??= [];
  switch (action) {
    case 'pact':
      if (atWar(realm, to)) return `You are at war with ${other.name}: make peace first.`;
      if (hasPact(realm, to)) return `You already have a trade pact with ${other.name}.`;
      if (embargoBetween(world, realm, to)) return 'Lift the embargo first.';
      if (realm.tradePacts.length >= c.maxPacts) return `A village can hold at most ${c.maxPacts} trade pacts.`;
      if (realm.pactOffers.includes(to)) return termsAction(world, realm, to, 'acceptPact');
      if (other.pactOffers.includes(realm.id)) return `${other.name} has not answered yet.`;
      other.pactOffers.push(realm.id);
      log(world, realm.id, 'trade', `You offered ${other.name} a trade pact.`);
      log(world, other.id, 'trade', `${realm.name} offers you a trade pact: cheaper tariffs, safer roads and first call on each other's orders. Answer in the Diplomacy tab.`);
      return null;
    case 'acceptPact':
      if (!realm.pactOffers.includes(to)) return `${other.name} has not offered a trade pact.`;
      if (realm.tradePacts.length >= c.maxPacts || other.tradePacts.length >= c.maxPacts) return `A village can hold at most ${c.maxPacts} trade pacts.`;
      if (embargoBetween(world, realm, to)) return 'Lift the embargo first.';
      realm.pactOffers = realm.pactOffers.filter((x) => x !== to);
      other.pactOffers = other.pactOffers.filter((x) => x !== realm.id);
      if (!realm.tradePacts.includes(to)) realm.tradePacts.push(to);
      if (!other.tradePacts.includes(realm.id)) other.tradePacts.push(realm.id);
      log(world, realm.id, 'trade', `You signed a trade pact with ${other.name}.`);
      log(world, other.id, 'trade', `${realm.name} signed your trade pact.`);
      return null;
    case 'declinePact':
      realm.pactOffers = realm.pactOffers.filter((x) => x !== to);
      return null;
    case 'breakPact':
      if (!hasPact(realm, to)) return 'You have no pact with them.';
      dropPact(realm, to);
      dropPact(other, realm.id);
      log(world, other.id, 'trade', `${realm.name} ended its trade pact with you.`);
      log(world, realm.id, 'trade', `You ended your trade pact with ${other.name}.`);
      return null;
    case 'embargo':
      if (realm.allies?.includes(to)) return 'Break the alliance before you embargo an ally.';
      return setEmbargo(world, realm, other, c.embargoDays);
    case 'lift':
      if (!embargoes(world, realm, to)) return 'You have no embargo on them.';
      delete realm.embargo![to];
      log(world, realm.id, 'trade', `You lifted your embargo on ${other.name}.`);
      log(world, other.id, 'trade', `${realm.name} lifted its embargo: caravans may travel again.`);
      return null;
  }
  return 'Unknown choice.';
}

/** Bar `target` for `days` days: breaks any pact, closes the roads both ways, angers the target. */
export function setEmbargo(world: World, realm: Realm, target: Realm, days: number): string | null {
  if (embargoes(world, realm, target.id)) return `You already have an embargo on ${target.name}.`;
  realm.embargo ??= {};
  realm.embargo[target.id] = dayOf(world) + days;
  dropPact(realm, target.id);
  dropPact(target, realm.id);
  target.pactOffers = (target.pactOffers ?? []).filter((x) => x !== realm.id);
  realm.pactOffers = (realm.pactOffers ?? []).filter((x) => x !== target.id);
  target.grievance += cfgOf(world).embargoGrievance;
  log(world, realm.id, 'trade', `You put an embargo on ${target.name} for ${days} days: no caravans or traders either way.`);
  log(world, target.id, 'trade', `${realm.name} has put an embargo on you for ${days} days: your caravans cannot go there and fewer traders and orders reach your Market.`);
  return null;
}

/** Forget embargoes and pacts with a village that is gone (taken over). */
export function forgetRealmTerms(world: World, goneId: number): void {
  for (const r of world.realms) {
    r.tradePacts = (r.tradePacts ?? []).filter((x) => x !== goneId);
    r.pactOffers = (r.pactOffers ?? []).filter((x) => x !== goneId);
    if (r.embargo) delete r.embargo[goneId];
  }
}

/** Embargo makes visiting traders and new orders rarer (a hash roll: true = this one is turned away). */
export function embargoTurnsAway(world: World, realm: Realm, salt: string, cut: number): boolean {
  const n = embargoesOn(world, realm);
  return n > 0 && trand(world, `emb:${salt}:${realm.id}:${dayOf(world)}`) < Math.min(0.9, cut * n);
}

/** Daily: computer villages answer pact offers, sign pacts with friendly neighbours and embargo enemies. Cheap (hash only). */
export function termsEndOfDay(world: World, realm: Realm): void {
  if (!realm.computer) return;
  const day = dayOf(world);
  const c = cfgOf(world);
  for (const id of [...(realm.pactOffers ?? [])]) {
    const o = realmOf(world, id);
    if (!o) continue;
    if (!atWar(realm, id) && !embargoBetween(world, realm, id) && trand(world, `pactans:${realm.id}:${id}:${day}`) < 0.5) termsAction(world, realm, id, 'acceptPact');
    else if (trand(world, `pactdrop:${realm.id}:${id}:${day}`) < 0.2) termsAction(world, realm, id, 'declinePact');
  }
  if (day % 7 !== realm.id % 7) return;
  for (const o of world.realms) {
    if (o.id === realm.id) continue;
    if (atWar(realm, o.id)) {
      if (!embargoes(world, realm, o.id) && trand(world, `embw:${realm.id}:${o.id}:${day}`) < 0.5) setEmbargo(world, realm, o, c.embargoDays);
    } else if (embargoes(world, realm, o.id) && trand(world, `lift:${realm.id}:${o.id}:${day}`) < 0.35) termsAction(world, realm, o.id, 'lift');
    else if (!hasPact(realm, o.id) && !embargoBetween(world, realm, o.id) && !o.computer && (realm.tradePacts?.length ?? 0) < c.maxPacts && !(o.pactOffers ?? []).includes(realm.id) && trand(world, `pactoff:${realm.id}:${o.id}:${day}`) < 0.12) termsAction(world, realm, o.id, 'pact');
  }
}
