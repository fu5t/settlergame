// Events: story cards with two or three choices, all defined as data in the config.
// Rolled with the world's seeded random numbers. Undecided cards take their safe
// default after a few game days (counted in ticks, so a paused game waits too).
import { pickFollowUp } from './chains';
import { birthPeople, joinBand, nearTerrain } from './peoples';
import type { Building, EventCtx, Realm } from '@game/shared';
import { caravanChoice, caravanOf } from './market';
import { addRegard, bookEvent, schemeAction } from './schemes';
import { warAction } from './villagewar';
import { isFlammable, type EventDef, type EventEffects } from './config';
import { addStock, dayNumber, seasonOf } from './economy';
import { armouryItems, newItem } from './gear';
import { log } from './log';
import { damageBuilding, guardsOnDuty } from './monsters';
import { random } from './rng';
import { sicken } from './sickness';
import { activeFlags } from './unrest';
import { pickLeast, removePeople } from './workforce';
import { buildingsOf, hutOf, spawnVillager, villagersOf, type World } from './world';
import { startHunt } from './battle';
import { applyCaveChoice } from './caveEvents';
import { freeSquad } from './squads';

export function eventDef(world: World, id: string): EventDef | undefined {
  return world.config.events.list[id];
}

export function safeOption(def: EventDef): number {
  return Math.max(0, def.options.findIndex((o) => o.safe));
}

/** Can this event happen to this realm today? Follow-ups skip the random-only rules. */
export function canTrigger(world: World, realm: Realm, id: string, followUp = false): boolean {
  const def = eventDef(world, id);
  if (!def) return false;
  const t = def.trigger;
  if (t.chainOnly && !followUp) return false;
  if (t.people && !t.people.includes(realm.founders)) return false;
  if (t.faiths && !t.faiths.includes(realm.faith ?? '')) return false;
  if (t.minAge !== undefined && (realm.age ?? 0) < t.minAge) return false;
  const flags = activeFlags(world, realm);
  if (t.flags && !t.flags.every((f) => flags.includes(f))) return false;
  if (followUp) return true;
  const day = dayNumber(world);
  const pop = villagersOf(world, realm.id).length;
  if (t.once && realm.flags[`seen_${id}`] !== undefined) return false;
  if (t.seasons && !t.seasons.includes(seasonOf(world).index)) return false;
  if (t.minPop !== undefined && pop < t.minPop) return false;
  if (t.maxPop !== undefined && pop > t.maxPop) return false;
  if (t.minDay !== undefined && day < t.minDay) return false;
  if (t.minUnrest !== undefined && realm.unrest < t.minUnrest) return false;
  if (t.maxUnrest !== undefined && realm.unrest > t.maxUnrest) return false;
  if (t.notFlags && t.notFlags.some((f) => flags.includes(f))) return false;
  if (t.sick && !villagersOf(world, realm.id).some((v) => v.sick > 0)) return false;
  if (t.buildings) {
    const built = new Set(buildingsOf(world, realm.id).filter((b) => b.built).map((b) => b.type));
    if (!t.buildings.every((b) => built.has(b))) return false;
  }
  return true;
}

export function eventWeight(world: World, realm: Realm, def: EventDef): number {
  let w = def.weight;
  if (def.trigger.nearTerrain) w *= nearTerrain(world, realm, def.trigger.nearTerrain) ? 2 : 0.6;
  const mods = def.weightMods;
  if (!mods) return w;
  const built = buildingsOf(world, realm.id).filter((b) => b.built);
  if (mods.perFlammable) w *= 1 + mods.perFlammable * built.filter((b) => isFlammable(world.config, b.type)).length;
  for (const [type, factor] of Object.entries(mods.ifBuilt ?? {})) if (built.some((b) => b.type === type)) w *= factor;
  return w;
}

/** Put an event card in front of the realm. */
export function openEvent(world: World, realm: Realm, id: string, ctx?: EventCtx): void {
  const def = eventDef(world, id);
  if (!def) return;
  const cfg = world.config;
  realm.events.push({ uid: world.nextId++, event: id, tick: world.tick, deadline: world.tick + cfg.events.decideDays * cfg.time.ticksPerDay, ...(ctx ? { ctx } : {}) });
  if (!def.trigger.chainOnly) realm.lastEventDay = dayNumber(world);
  if (def.trigger.once) realm.flags[`seen_${id}`] = 0;
  log(world, realm.id, 'event', `${eventText(world, realm, def.title, ctx)}: a decision is needed. If nobody decides within ${cfg.events.decideDays} days: "${eventText(world, realm, def.options[safeOption(def)]!.label, ctx)}".`);
}

/** Fill in an event text: {realm} the other village, {n} a number, and for caravans {goods}, {place}, {offer}, {cheap}, {buy}. */
export function eventText(world: World, realm: Realm, text: string, ctx?: EventCtx): string {
  if (!ctx || !text.includes('{')) return text;
  const other = ctx.realm === undefined ? undefined : world.realms.find((r) => r.id === ctx.realm);
  const c = ctx.caravan === undefined ? undefined : caravanOf(realm, ctx.caravan);
  const res = (r: string) => world.config.resources[r]?.name.toLowerCase() ?? r;
  const cheap = c?.cheap ?? '';
  const buy = c ? caravanBuyAmount(world, c.offer ?? c.coin, cheap) : 0;
  return text
    .replace(/\{realm\}/g, other?.name ?? 'a neighbour')
    .replace(/\{n\}/g, String(ctx.n ?? 0))
    .replace(/\{goods\}/g, c ? `${c.amount} ${res(c.resource)}` : 'goods')
    .replace(/\{place\}/g, c?.to ?? 'a far market')
    .replace(/\{offer\}/g, String(c?.offer ?? c?.coin ?? 0))
    .replace(/\{cheap\}/g, cheap ? res(cheap) : 'nothing')
    .replace(/\{buy\}/g, String(buy))
    .replace(/^([a-z])/, (m) => m.toUpperCase());
}

/** How much of the far market's cheap good the caravan's spare coin buys. */
export function caravanBuyAmount(world: World, coin: number, resource: string): number {
  const base = world.config.resources[resource]?.basePrice ?? 0;
  if (base <= 0) return 0;
  const cc = world.config.caravan;
  return Math.floor((coin * cc.buySpend) / (base * cc.buyPriceMult));
}

/** Daily: flags run out, follow-ups arrive, and sometimes a new event. */
export function eventsEndOfDay(world: World, realm: Realm): void {
  const cfg = world.config.events;
  const day = dayNumber(world);
  for (const [f, until] of Object.entries(realm.flags)) if (until !== 0 && day + 1 >= until) delete realm.flags[f];
  const due = realm.scheduled.filter((s) => s.day <= day + 1);
  realm.scheduled = realm.scheduled.filter((s) => s.day > day + 1);
  for (const s of due) if (canTrigger(world, realm, s.event, true)) openEvent(world, realm, s.event, s.ctx);
  if (realm.events.length > 0 || day + 1 < cfg.firstDay || day - realm.lastEventDay < cfg.minGapDays) return;
  if (random(world) >= cfg.dailyChance) return;
  const options = Object.keys(cfg.list)
    .filter((id) => canTrigger(world, realm, id))
    .map((id) => ({ id, w: eventWeight(world, realm, cfg.list[id]!) }))
    .filter((o) => o.w > 0);
  const total = options.reduce((s, o) => s + o.w, 0);
  if (total <= 0) return;
  let roll = random(world) * total;
  for (const o of options) {
    roll -= o.w;
    if (roll < 0) {
      openEvent(world, realm, o.id);
      return;
    }
  }
}

function resName(world: World, r: string): string {
  return world.config.resources[r]?.name.toLowerCase() ?? r;
}

/** What is missing to pay for an option, or an empty list. */
export function missingForOption(world: World, realm: Realm, def: EventDef, option: number): string[] {
  const cost = def.options[option]?.cost ?? {};
  const missing = Object.entries(cost)
    .filter(([r, n]) => (realm.stock[r] ?? 0) < n)
    .map(([r, n]) => `${Math.ceil(n - (realm.stock[r] ?? 0))} more ${resName(world, r)}`);
  if (def.options[option]?.effects.hunt && !freeSquad(world, realm, hutOf(world, realm))) missing.push('a free squad with fit soldiers');
  return missing;
}

/** Decide an event. First answer wins. Returns an error or null. */
export function chooseEvent(world: World, realm: Realm, uid: number, option: number, auto = false): string | null {
  const pending = realm.events.find((e) => e.uid === uid);
  if (!pending) return 'That event has already been decided.';
  const def = eventDef(world, pending.event);
  if (!def) {
    realm.events = realm.events.filter((e) => e.uid !== uid);
    return 'Unknown event.';
  }
  const opt = def.options[option];
  if (!Number.isInteger(option) || !opt) return 'No such choice.';
  const missing = missingForOption(world, realm, def, option);
  if (missing.length) return `Not enough for that: need ${missing.join(', ')}.`;
  for (const [r, n] of Object.entries(opt.cost ?? {})) realm.stock[r] = (realm.stock[r] ?? 0) - n;
  realm.events = realm.events.filter((e) => e.uid !== uid);
  const where = applyEffects(world, realm, def, opt.effects, pending.ctx);
  const note = auto ? ' (Nobody decided in time, so the safe choice was taken.)' : '';
  const t = (x: string) => eventText(world, realm, x, pending.ctx);
  log(world, realm.id, 'event', `${t(def.title)}: ${t(opt.result)}${note}`, where ?? undefined);
  // The other village hears what was decided about it.
  const other = pending.ctx?.realm === undefined ? undefined : world.realms.find((r) => r.id === pending.ctx!.realm);
  if (other && other.id !== realm.id) log(world, other.id, 'people', `News from ${realm.name} (${t(def.title).toLowerCase()}): they chose "${t(opt.label)}".`);
  return null;
}

/** Undecided events past their deadline take the safe default. */
export function resolveOverdue(world: World): void {
  for (const realm of world.realms) {
    for (const e of [...realm.events]) {
      if (world.tick < e.deadline) continue;
      const def = eventDef(world, e.event);
      chooseEvent(world, realm, e.uid, def ? safeOption(def) : 0, true);
    }
  }
}

function pickDamageTarget(world: World, realm: Realm, def: EventDef): Building | undefined {
  const built = buildingsOf(world, realm.id).filter((b) => b.built && b.type !== 'hut' && b.type !== 'road');
  const preferred = built.filter((b) => def.trigger.buildings?.includes(b.type));
  const pool = preferred.length ? preferred : def.incident === 'fire' ? built.filter((b) => isFlammable(world.config, b.type)) : built;
  if (pool.length === 0) return undefined;
  return pool[Math.floor(random(world) * pool.length)];
}

/** Apply an option's effects. Returns where it happened on the map, if anywhere. */
export function applyEffects(world: World, realm: Realm, def: EventDef, eff: EventEffects, ctx?: EventCtx): { x: number; y: number } | null {
  const day = dayNumber(world);
  let where: { x: number; y: number } | null = null;
  for (const [r, n] of Object.entries(eff.resources ?? {})) {
    if (n >= 0) addStock(world, realm, r, n);
    else realm.stock[r] = r === 'coin' ? (realm.stock[r] ?? 0) + n : Math.max(0, (realm.stock[r] ?? 0) + n);
  }
  for (const [key, share] of Object.entries(eff.loseShare ?? {})) {
    const keys = key.startsWith('*') ? Object.keys(realm.stock).filter((r) => world.config.resources[r]?.storage === key.slice(1)) : [key];
    for (const r of keys) realm.stock[r] = (realm.stock[r] ?? 0) * (1 - share);
  }
  if (eff.steal) {
    const guards = guardsOnDuty(world, realm).length;
    const share = eff.steal * Math.max(0.2, 1 - guards * 0.15);
    for (const r of Object.keys(realm.stock)) {
      const cls = world.config.resources[r]?.storage;
      if (cls === 'food' || cls === 'goods') realm.stock[r] = (realm.stock[r] ?? 0) * (1 - share);
    }
  }
  for (const g of eff.gear ?? []) {
    for (let i = 0; i < (g.qty ?? 1); i++) {
      const it = newItem(world, g.type, g.tier);
      if (g.dur !== undefined) it.dur = g.dur;
      armouryItems(realm).push(it);
    }
  }
  if (eff.unrest) realm.grievance += eff.unrest;
  for (const [f, days] of Object.entries(eff.setFlags ?? {})) realm.flags[f] = days === 0 ? 0 : day + days;
  for (const f of eff.clearFlags ?? []) delete realm.flags[f];
  if (eff.followUp) {
    const f = eff.followUp;
    const event = f.pool ? pickFollowUp(world, realm, f.pool) : f.or && random(world) < f.or.chance ? f.or.event : f.event;
    if (event) realm.scheduled.push({ event, day: day + f.inDays, ...(ctx ? { ctx } : {}) });
  }
  if (eff.cave) applyCaveChoice(world, realm, def, eff.cave, ctx?.den);
  applyOtherEffects(world, realm, eff, ctx);
  if (eff.villagers && eff.villagers > 0) for (let i = 0; i < eff.villagers; i++) {
      const kin = birthPeople(world, realm);
      spawnVillager(world, realm, true, kin.people, kin.sub);
    }
  if (eff.joinPeople) joinBand(world, realm, eff.joinPeople.people, eff.joinPeople.count, eff.joinPeople.sub);
  if (eff.villagers && eff.villagers < 0) {
    removePeople(world, realm, pickLeast(world, realm, -eff.villagers));
  }
  if (eff.sicken) sicken(world, realm, eff.sicken);
  if (eff.cure) {
    let n = eff.cure;
    for (const v of villagersOf(world, realm.id)) {
      if (n <= 0) break;
      if (v.sick > 0) {
        v.sick = 0;
        n--;
      }
    }
  }
  for (let i = 0; i < (eff.damage ?? 0); i++) {
    const b = pickDamageTarget(world, realm, def);
    if (!b) break;
    damageBuilding(world, b, def.incident === 'fire' ? 'fire' : def.incident === 'storm' ? 'the storm' : 'trouble');
    where = { x: b.x, y: b.y };
  }
  if (def.incident && where) world.incidents.push({ kind: def.incident, realmId: realm.id, x: where.x, y: where.y, tick: world.tick });
  if (eff.hunt) {
    const b = startHunt(world, realm, eff.hunt.kind, eff.hunt.count, eff.hunt.power);
    if (b) where = { x: b.x, y: b.y };
  }
  if (eff.threat) {
    for (const den of world.dens) if (den.realmId === realm.id) den.threat = Math.max(0, Math.min(world.config.monsters.maxThreat, den.threat + eff.threat));
  }
  return where;
}

/** The parts of an effect that touch another village or a caravan. */
function applyOtherEffects(world: World, realm: Realm, eff: EventEffects, ctx?: EventCtx): void {
  if (eff.caravan && ctx?.caravan !== undefined) caravanChoice(world, realm, ctx.caravan, eff.caravan);
  const other = ctx?.realm === undefined ? undefined : world.realms.find((r) => r.id === ctx.realm && r.id !== realm.id);
  if (!other) return;
  const n = Math.max(0, Math.floor(ctx?.n ?? 0));
  if (eff.regard) addRegard(realm, other.id, eff.regard);
  if (eff.myRegard) addRegard(other, realm.id, eff.myRegard);
  if (eff.takeN) {
    const got = Math.min(n, Math.floor(other.stock[eff.takeN] ?? 0));
    other.stock[eff.takeN] = (other.stock[eff.takeN] ?? 0) - got;
    addStock(world, realm, eff.takeN, got);
  }
  if (eff.theirLossN) other.stock[eff.theirLossN] = Math.max(0, (other.stock[eff.theirLossN] ?? 0) - n);
  for (const [r, k] of Object.entries(eff.giveThem ?? {})) other.stock[r] = (other.stock[r] ?? 0) + k;
  for (const [key, share] of Object.entries(eff.theirLoseShare ?? {})) {
    const keys = key.startsWith('*') ? Object.keys(other.stock).filter((r) => world.config.resources[r]?.storage === key.slice(1)) : [key];
    for (const r of keys) other.stock[r] = (other.stock[r] ?? 0) * (1 - share);
  }
  if (eff.theirUnrest) other.grievance += eff.theirUnrest;
  if (eff.theirVillagers && eff.theirVillagers > 0) removePeople(world, other, pickLeast(world, other, eff.theirVillagers));
  if (eff.theirVillagers && eff.theirVillagers < 0) for (let i = 0; i < -eff.theirVillagers; i++) {
    const kin = birthPeople(world, other);
    spawnVillager(world, other, true, kin.people, kin.sub);
  }
  if (eff.envoyDays) {
    realm.envoys ??= {};
    realm.envoys[other.id] = Math.max(realm.envoys[other.id] ?? -1, dayNumber(world) + eff.envoyDays);
  }
  if (eff.theirEvent) bookEvent(world, other, eff.theirEvent.event, eff.theirEvent.inDays, { realm: realm.id, ...(ctx?.n !== undefined ? { n: ctx.n } : {}) });
  if (eff.scheme) {
    const err = schemeAction(world, realm, other.id, eff.scheme);
    if (err) log(world, realm.id, 'people', `Could not do it: ${err}`);
  }
  if (eff.war) {
    const err = warAction(world, realm, other.id, 'war', 'the quarrel of the day got out of hand');
    if (err) log(world, realm.id, 'squad', `No war: ${err}`);
  }
}
