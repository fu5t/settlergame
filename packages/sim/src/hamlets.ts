// Neighbour villages: small hamlets on the map around each player's village.
// Grow beyond farming by befriending them (gifts), trading with them (a pact)
// or bringing them in: peacefully when they like you and you are bigger, or by
// force with your own squads (an attack order on the hamlet).
import { Terrain, type Hamlet, type Realm, type Squad, type Tile } from '@game/shared';
import { log } from './log';
import { distance, isWalkable, terrainAt } from './map';
import { makeRng, random, randomInt } from './rng';
import { hutOf, villagersOf, type World } from './world';
import { squadMembers, squadPower, woundSoldiers } from './squads';

const today = (world: World) => Math.floor(world.tick / world.config.time.ticksPerDay);

export function createHamlets(world: World, realm: Realm): void {
  const cfg = world.config.hamlets;
  realm.hamlets = [];
  const hut = hutOf(world, realm);
  const taken = world.realms.flatMap((r) => (r.hamlets ?? []).map((h) => ({ x: h.x, y: h.y })));
  const huts = world.realms.map((r) => hutOf(world, r));
  // Own generator, so adding neighbours does not change the rest of the world's luck.
  const rng = makeRng(world.seed * 31 + realm.id * 7919 + 17);
  const rint = (min: number, max: number) => min + Math.floor(rng() * (max - min + 1));
  const used = new Set(taken.length ? world.realms.flatMap((r) => (r.hamlets ?? []).map((h) => h.name)) : []);
  for (let i = 0; i < cfg.count; i++) {
    let spot: Tile | null = null;
    for (let tries = 0; tries < 200 && !spot; tries++) {
      const a = rng() * Math.PI * 2;
      const d = cfg.minDistance + rng() * (cfg.maxDistance - cfg.minDistance);
      const t = { x: Math.round(hut.x + Math.cos(a) * d), y: Math.round(hut.y + Math.sin(a) * d) };
      if (!isWalkable(world, t.x, t.y) || terrainAt(world, t.x, t.y) !== Terrain.Grass) continue;
      if (huts.some((h) => distance(h, t) < cfg.minDistance - 2)) continue;
      if ([...taken, ...realm.hamlets].some((h) => distance(h, t) < 8)) continue;
      if (world.dens.some((den) => distance(den, t) < 5)) continue;
      spot = t;
    }
    if (!spot) continue;
    const free = cfg.names.filter((n) => !used.has(n));
    const name = free.length ? free[rint(0, free.length - 1)]! : `${cfg.names[i % cfg.names.length]} ${i + 2}`;
    used.add(name);
    const pop = rint(cfg.pop[0], cfg.pop[1]);
    realm.hamlets.push({ id: realm.id * 100 + i + 1, name, x: spot.x, y: spot.y, pop, men: Math.max(1, Math.round(pop * cfg.menShare)), opinion: 0, status: 'free', lastGift: -999 });
  }
}

export function hamletDefence(world: World, h: Hamlet): number {
  return Math.round(h.men * world.config.hamlets.defencePerMan * 10) / 10;
}

export function hamletProblem(world: World, realm: Realm, h: Hamlet | undefined, action: 'gift' | 'pact' | 'invite' | 'aid' | 'envoy'): string | null {
  const cfg = world.config.hamlets;
  if (!h) return 'No such village.';
  if (h.status === 'yours') return `${h.name} is already yours.`;
  if (action === 'envoy') {
    const k = world.config.intel;
    if ((h.envoyUntil ?? -1) >= today(world)) return `Your envoy is still in ${h.name} (until day ${(h.envoyUntil ?? 0) + 1}).`;
    for (const [r, n] of Object.entries(k.envoyCost)) if ((realm.stock[r] ?? 0) < n) return `An envoy needs ${n} ${world.config.resources[r]?.name.toLowerCase() ?? r}.`;
    return null;
  }
  if (action === 'gift') {
    if (today(world) - h.lastGift < cfg.gift.everyDays) return `You sent a gift recently: wait ${cfg.gift.everyDays - (today(world) - h.lastGift)} more days.`;
    if ((realm.stock.coin ?? 0) < cfg.gift.coin || (realm.stock.grain ?? 0) < cfg.gift.grain) return `A gift costs ${cfg.gift.coin} coin and ${cfg.gift.grain} grain.`;
    return null;
  }
  if (action === 'aid') {
    const left = cfg.aid.everyDays - (today(world) - (h.lastAid ?? -999));
    if (left > 0) return `They sent food ${cfg.aid.everyDays - left} days ago: ask again in ${left} days.`;
    if (h.opinion < cfg.aid.minOpinion) return 'They will not help you: win them over with gifts first.';
    return null;
  }
  if (action === 'pact') {
    if (h.status === 'pact') return 'You already trade with them.';
    if (h.opinion < cfg.pactOpinion) return `They need to like you more (opinion ${Math.round(h.opinion)} of ${cfg.pactOpinion}). Send gifts.`;
    return null;
  }
  const mine = villagersOf(world, realm.id).length;
  const problems: string[] = [];
  if (h.opinion < cfg.inviteOpinion) problems.push(`opinion ${Math.round(h.opinion)} of ${cfg.inviteOpinion}`);
  if (realm.hall < cfg.inviteHall) problems.push(`a ${world.config.growth.hall[cfg.inviteHall - 1]?.name ?? 'bigger hall'}`);
  if (mine < h.pop * cfg.invitePopRatio) problems.push(`${Math.ceil(h.pop * cfg.invitePopRatio)} people (you have ${mine})`);
  return problems.length ? `They will join you when you have ${problems.join(', ')}.` : null;
}

export function hamletAction(world: World, realm: Realm, hamletId: number, action: 'gift' | 'pact' | 'invite' | 'aid' | 'envoy'): string | null {
  const cfg = world.config.hamlets;
  const h = realm.hamlets.find((x) => x.id === hamletId);
  const problem = hamletProblem(world, realm, h, action);
  if (problem || !h) return problem;
  if (action === 'envoy') {
    const k = world.config.intel;
    for (const [r, n] of Object.entries(k.envoyCost)) realm.stock[r] = (realm.stock[r] ?? 0) - n;
    h.envoyUntil = today(world) + k.envoyDays;
    h.opinion = Math.min(100, h.opinion + k.envoyOpinion);
    log(world, realm.id, 'people', `Your envoy settled in ${h.name} for ${k.envoyDays} days: you will know how they fare.`, { x: h.x, y: h.y });
    return null;
  }
  if (action === 'gift') {
    realm.stock.coin = (realm.stock.coin ?? 0) - cfg.gift.coin;
    realm.stock.grain = (realm.stock.grain ?? 0) - cfg.gift.grain;
    h.opinion = Math.min(100, h.opinion + cfg.gift.opinion);
    h.lastGift = today(world);
    log(world, realm.id, 'people', `You sent a gift to ${h.name}. They think better of you (opinion ${Math.round(h.opinion)}).`, { x: h.x, y: h.y });
  } else if (action === 'aid') {
    const grain = Math.round(h.pop * cfg.aid.grainPerPop);
    realm.stock.grain = (realm.stock.grain ?? 0) + grain;
    h.opinion = Math.max(-100, h.opinion - cfg.aid.opinion);
    h.lastAid = today(world);
    log(world, realm.id, 'people', `${h.name} sent ${grain} grain to help you through hard times. They will remember it (opinion ${Math.round(h.opinion)}).`, { x: h.x, y: h.y });
  } else if (action === 'pact') {
    h.status = 'pact';
    log(world, realm.id, 'trade', `Trade pact with ${h.name}: both villages earn coin from trade every day.`, { x: h.x, y: h.y });
  } else {
    takeHamlet(world, realm, h, false);
  }
  return null;
}

function takeHamlet(world: World, realm: Realm, h: Hamlet, byForce: boolean): void {
  const cfg = world.config.hamlets;
  h.status = 'yours';
  if (byForce) {
    h.opinion = -40;
    realm.grievance += cfg.conquestUnrest;
    for (const other of realm.hamlets) if (other !== h && other.status !== 'yours') other.opinion = Math.max(-100, other.opinion - cfg.conquestOpinion);
    log(world, realm.id, 'squad', `${h.name} is yours by force. Its people send food and coin, but they resent you, and the other villages fear you.`, { x: h.x, y: h.y });
  } else {
    h.opinion = Math.max(h.opinion, 70);
    log(world, realm.id, 'unlock', `${h.name} joins your village's lands! It sends food and coin every day, and its people count toward your standing in the realm.`, { x: h.x, y: h.y });
  }
}

/** Squads ordered to attack a hamlet arrive: the fight is settled at once. */
export function assaultHamlet(world: World, realm: Realm, team: Squad[], hamletId: number): void {
  const h = realm.hamlets.find((x) => x.id === hamletId);
  if (!h || h.status === 'yours') return;
  const power = team.reduce((a, s) => a + squadPower(world, s), 0);
  const defence = hamletDefence(world, h);
  const roll = power * (0.7 + random(world) * 0.6);
  const members = team.flatMap((s) => squadMembers(world, s));
  const names = team.map((s) => s.name).join(' and ');
  if (roll > defence) {
    const died = woundSoldiers(world, realm, members, 0.15 * Math.min(1, defence / Math.max(1, power)) * members.length);
    h.men = Math.max(1, Math.round(h.men * 0.6));
    h.pop = Math.max(3, h.pop - randomInt(world, 0, 2));
    takeHamlet(world, realm, h, true);
    if (died) log(world, realm.id, 'squad', `${died} soldier${died === 1 ? '' : 's'} fell taking ${h.name}.`, { x: h.x, y: h.y });
  } else {
    const died = woundSoldiers(world, realm, members, 0.35 * members.length);
    h.opinion = Math.max(-100, h.opinion - 30);
    log(world, realm.id, 'squad', `${names} could not take ${h.name} (its defenders, strength ${defence}, against your power ${Math.round(power)}). ${died ? `${died} died; ` : ''}the rest come home wounded.`, { x: h.x, y: h.y });
  }
}

/** End of day: gifts fade, pacts and your hamlets pay, hamlets grow. */
export function hamletsEndOfDay(world: World, realm: Realm): void {
  const cfg = world.config.hamlets;
  for (const h of realm.hamlets ?? []) {
    h.opinion += h.opinion > 0 ? -Math.min(cfg.drift, h.opinion) : Math.min(cfg.drift, -h.opinion);
    // Slow, steady growth (no dice, so the rest of the world is unaffected).
    if ((today(world) + h.id) % Math.max(1, Math.round(1 / cfg.growPerDay)) === 0) {
      h.pop += 1;
      h.men = Math.max(1, Math.round(h.pop * cfg.menShare));
    }
    if (h.status === 'pact') realm.stock.coin = (realm.stock.coin ?? 0) + h.pop * cfg.pactCoinPerPop;
    if (h.status === 'yours') {
      realm.stock.grain = (realm.stock.grain ?? 0) + h.pop * cfg.yoursFoodPerPop;
      realm.stock.coin = (realm.stock.coin ?? 0) + h.pop * cfg.yoursCoinPerPop;
      // Resentment of a conquered village slowly fades.
      if (h.opinion < 0) h.opinion = Math.min(0, h.opinion + cfg.drift);
    }
  }
}

/** People living in your hamlets (they count toward your standing in the realm). */
export function hamletPeople(realm: Realm): number {
  return (realm.hamlets ?? []).filter((h) => h.status === 'yours').reduce((a, h) => a + h.pop, 0);
}
