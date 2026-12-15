// Events for realms and village leaders: who qualifies, firing them (the
// computer chooses at once for its own rulers; players get a card), applying
// choices, and chains of follow-ups.
import type { Character, GPendingEvent, GrandResult, GrandWorld, Nation, Province } from '@game/shared';
import type { GEventDef, GEventEffect, GEventOption } from './content/events';
import { rankTier } from './player';
import { atWar } from './diplomacy';
import { defect, defectProblem, unjustWarOf } from './defect';
import { cfgOf, charOf, glog, grandInt, grandRandom, pickOf } from './world';

/** Days a player has to answer before the safe choice is taken for them. */
const ANSWER_DAYS = 60;

function hasFlag(world: GrandWorld, n: Nation, flag: string): boolean {
  const until = n.flags[flag];
  return until !== undefined && (until === 0 || until > world.day);
}

function provinceFor(world: GrandWorld, def: GEventDef, n: Nation, c: Character | undefined): Province | undefined {
  if (c?.village) return world.provinces[c.village.province];
  const w = def.when;
  const mine = world.provinces.filter((p) => p.owner === n.id);
  let pool = mine;
  if (w.magic) pool = pool.filter((p) => (p.magic[w.magic!] ?? 0) >= 2);
  if (w.building) pool = pool.filter((p) => p.buildings.includes(w.building!));
  if (w.terrain) pool = pool.filter((p) => w.terrain!.includes(p.terrain));
  if (w.site) pool = pool.filter((p) => p.site);
  if (w.otherFaith) pool = pool.filter((p) => p.religion !== n.religion);
  return pickOf(world, pool);
}

/** Does this realm (or leader) qualify? */
export function qualifies(world: GrandWorld, id: string, n: Nation, c?: Character): boolean {
  const cfg = cfgOf(world);
  const def = cfg.events[id];
  if (!def) return false;
  const w = def.when;
  if (w.chainOnly) return false;
  if ((def.who ?? 'nation') === 'leader' ? !c : !!c) return false;
  if (w.races && !w.races.includes(n.race)) return false;
  if (w.religions && !w.religions.includes(n.religion)) return false;
  if (w.governments && !w.governments.includes(n.government)) return false;
  if (w.minStability !== undefined && n.stability < w.minStability) return false;
  if (w.maxStability !== undefined && n.stability > w.maxStability) return false;
  if (w.atWar !== undefined && atWar(world, n.id) !== w.atWar) return false;
  if (w.flags && !w.flags.every((f) => hasFlag(world, n, f))) return false;
  if (w.notFlags && w.notFlags.some((f) => hasFlag(world, n, f))) return false;
  if (w.once && hasFlag(world, n, `event_${id}`)) return false;
  for (const [f, l] of Object.entries(w.levels ?? {})) if ((n.levels[f] ?? 0) < l) return false;
  for (const [p, v] of Object.entries(w.minPolicy ?? {})) if ((n.policies[p] ?? 0) < v) return false;
  for (const [p, v] of Object.entries(w.maxPolicy ?? {})) if ((n.policies[p] ?? 0) > v) return false;
  if (w.estateAngry && !n.estates.some((e) => e.influence >= 50 && e.loyalty < 40 && (w.estateAngry === 'any' || e.id === w.estateAngry))) return false;
  if (c) {
    if (w.minRank && rankTier(world, c.rank) < rankTier(world, w.minRank)) return false;
    if (w.maxRank && rankTier(world, c.rank) > rankTier(world, w.maxRank)) return false;
    if (w.underKing && n.ruler === c.id) return false;
    if (w.minFavour !== undefined && c.favour < w.minFavour) return false;
    if (w.maxFavour !== undefined && c.favour > w.maxFavour) return false;
    if (w.unjustWar && !unjustWarOf(world, n.id)) return false;
    if (w.occupied) {
      const hp = c.village ? world.provinces[c.village.province] : undefined;
      if (!hp || hp.controller === hp.owner) return false;
    }
    if (w.lairNear) {
      const home = c.village ? world.provinces[c.village.province] : undefined;
      if (!home || !world.provinces.some((p) => p.lair && Math.hypot(p.cx - home.cx, p.cy - home.cy) <= 40)) return false;
    }
  }
  if (!c && (w.magic || w.building || w.terrain || w.site || w.otherFaith) && !provinceFor(world, def, n, undefined)) return false;
  return true;
}

/** Options this realm may pick (some need knowledge). */
export function optionsFor(world: GrandWorld, ev: GPendingEvent): { option: GEventOption; index: number; problem: string }[] {
  const cfg = cfgOf(world);
  const def = cfg.events[ev.event];
  const n = world.nations[ev.nation];
  if (!def || !n) return [];
  const c = charOf(world, ev.character);
  return def.options.map((option, index) => {
    let problem = '';
    for (const [f, l] of Object.entries(option.needs ?? {})) if ((n.levels[f] ?? 0) < l) problem = `Needs ${cfg.schools[f]?.name ?? f} ${l}.`;
    const cost = option.cost ?? {};
    if ((cost.gold ?? 0) > n.treasury && !c) problem ||= `Costs ${cost.gold} gold.`;
    if ((cost.authority ?? 0) > n.authority) problem ||= `Costs ${cost.authority} authority.`;
    if ((cost.manpower ?? 0) > n.manpower) problem ||= `Needs ${cost.manpower} men.`;
    if (c && (cost.charGold ?? 0) > c.gold) problem ||= `Costs ${cost.charGold} of your gold.`;
    if (c && (cost.charMen ?? 0) > (c.village?.men ?? 0)) problem ||= `Needs ${cost.charMen} fit soldiers in your village.`;
    if (c && option.effects.defect) problem ||= defectProblem(world, c) ?? '';
    return { option, index, problem };
  });
}

/** The event's text with names filled in. */
export function eventText(world: GrandWorld, ev: { event: string; nation: number; province: number | null; character: number | null }, text?: string): string {
  const cfg = cfgOf(world);
  const def = cfg.events[ev.event];
  const n = world.nations[ev.nation];
  const p = ev.province === null ? undefined : world.provinces[ev.province];
  const c = charOf(world, ev.character);
  const ruler = n ? charOf(world, n.ruler) : undefined;
  const title = n ? (cfg.governments[n.government]?.ruler ?? 'ruler') : 'ruler';
  return (text ?? def?.text ?? '')
    .replace(/\{province\}/g, p?.name ?? 'the land')
    .replace(/\{nation\}/g, n?.name ?? 'the realm')
    .replace(/\{ruler\}/g, ruler ? `${title.toLowerCase()}` : 'ruler')
    .replace(/\{leader\}/g, c ? c.name : 'you')
    .replace(/\{village\}/g, c?.village?.name ?? 'your village')
    .replace(/\{people\}/g, cfg.peoples.kinds[n?.race ?? '']?.name ?? 'our people')
    .replace(/\{faith\}/g, cfg.religions[n?.religion ?? '']?.name ?? 'the faith');
}

function applyEffects(world: GrandWorld, n: Nation, p: Province | undefined, c: Character | undefined, fx: GEventEffect, event: string): void {
  if (fx.gold) n.treasury += fx.gold;
  if (fx.manpower) n.manpower = Math.max(0, n.manpower + fx.manpower);
  if (fx.stability) n.stability = Math.max(-3, Math.min(3, n.stability + fx.stability));
  if (fx.prestige) n.prestige = Math.max(0, Math.min(100, n.prestige + fx.prestige));
  if (fx.legitimacy) n.legitimacy = Math.max(0, Math.min(100, n.legitimacy + fx.legitimacy));
  if (fx.authority) n.authority = Math.max(0, n.authority + fx.authority);
  for (const [f, pts] of Object.entries(fx.research ?? {})) n.research[f] = (n.research[f] ?? 0) + pts;
  for (const [id, ch] of Object.entries(fx.estate ?? {})) {
    const e = n.estates.find((x) => x.id === id);
    if (!e) continue;
    e.loyalty = Math.max(0, Math.min(100, e.loyalty + (ch.loyalty ?? 0)));
    e.influence = Math.max(0, Math.min(100, e.influence + (ch.influence ?? 0)));
  }
  for (const [pid, v] of Object.entries(fx.policy ?? {})) if (n.policies[pid] !== undefined) n.policies[pid] = Math.max(-100, Math.min(100, n.policies[pid]! + v));
  for (const [f, days] of Object.entries(fx.flags ?? {})) n.flags[f] = days === 0 ? 0 : world.day + days;
  if (p) {
    if (fx.unrest) p.unrest = Math.max(0, p.unrest + fx.unrest);
    if (fx.devastation) p.devastation = Math.min(100, p.devastation + fx.devastation);
    for (const k of ['tax', 'prod', 'man'] as const) if (fx.dev?.[k]) p.dev[k] = Math.max(1, p.dev[k] + fx.dev[k]!);
    if (fx.convert === 'province') p.religion = n.religion;
    if (fx.convert === 'nation') n.religion = p.religion;
    if (fx.lair?.spawn) {
      const wild = p.neighbors.map((id) => world.provinces[id]!).find((q) => !q.sea && q.owner === null && !q.lair);
      if (wild) {
        wild.lair = { kind: fx.lair.spawn, threat: 6 };
        glog(world, n.id, 'lair', `A ${cfgOf(world).lairs[fx.lair.spawn]?.name ?? 'lair'} now lies in ${wild.name}, next to ${p.name}.`, wild.id);
      } else p.devastation = Math.min(100, p.devastation + 20);
    }
    if (fx.lair?.threat) {
      const near = world.provinces.filter((q) => q.lair).sort((a, b) => Math.hypot(a.cx - p.cx, a.cy - p.cy) - Math.hypot(b.cx - p.cx, b.cy - p.cy))[0];
      if (near?.lair) near.lair.threat = Math.max(1, near.lair.threat + fx.lair.threat);
    }
  }
  if (c && p?.revolt && fx.joinRevolt) {
    p.revolt.leader = c.id;
    p.revolt.men += 500;
  }
  if (c && fx.char) {
    c.gold = Math.max(0, c.gold + (fx.char.gold ?? 0));
    c.prestige = Math.max(0, c.prestige + (fx.char.prestige ?? 0));
    c.favour = Math.max(-100, Math.min(100, c.favour + (fx.char.favour ?? 0)));
    if (c.village && fx.char.men) c.village.men = Math.max(0, c.village.men + fx.char.men);
    const gv = fx.char.food && c.village ? world.villages?.find((v) => v.id === c.village!.province) : undefined;
    if (gv) gv.food = Math.max(0, Math.min(100, gv.food + fx.char.food!));
  }
  if (c && fx.defect) defect(world, c);
  // A gamble: sometimes the other outcome follows instead.
  if (fx.followUp) world.scheduled.push({ event: fx.followUp.or && grandRandom(world) < fx.followUp.or.chance ? fx.followUp.or.event : fx.followUp.event, nation: n.id, province: p?.id ?? null, character: c?.id ?? null, day: world.day + fx.followUp.days });
  void event;
}

/** Make an event happen: the computer answers at once, players get a card. */
export function fireEvent(world: GrandWorld, id: string, n: Nation, province: number | null, character: number | null): void {
  const cfg = cfgOf(world);
  const def = cfg.events[id];
  if (!def) return;
  const c = charOf(world, character);
  const p = province !== null ? world.provinces[province] : provinceFor(world, def, n, c);
  const ev: GPendingEvent = { uid: world.nextId++, event: id, nation: n.id, province: p?.id ?? null, character: c?.id ?? null, day: world.day, deadline: world.day + ANSWER_DAYS };
  if (def.when.once) n.flags[`event_${id}`] = 0;
  const ruler = charOf(world, n.ruler);
  const human = c ? !!c.player : !!ruler?.player;
  if (human) {
    // The same question is never asked twice while the first is still open.
    if (world.events.some((e) => e.event === id && e.nation === n.id && e.character === ev.character)) return;
    world.events.push(ev);
    return;
  }
  // The computer picks by its preferences, among what it can afford.
  const opts = optionsFor(world, ev).filter((o) => !o.problem);
  const pool = opts.length ? opts : optionsFor(world, ev).filter((o) => o.option.safe).slice(0, 1);
  if (!pool.length) return;
  const total = pool.reduce((s, o) => s + (o.option.ai ?? 1), 0);
  let r = grandRandom(world) * total;
  let pick = pool[0]!;
  for (const o of pool) {
    r -= o.option.ai ?? 1;
    if (r <= 0) {
      pick = o;
      break;
    }
  }
  resolve(world, ev, pick.index, false);
}

function resolve(world: GrandWorld, ev: GPendingEvent, index: number, log: boolean): void {
  const cfg = cfgOf(world);
  const def = cfg.events[ev.event]!;
  const n = world.nations[ev.nation]!;
  const option = def.options[index]!;
  const c = charOf(world, ev.character);
  const p = ev.province === null ? undefined : world.provinces[ev.province];
  const cost = option.cost ?? {};
  n.treasury -= cost.gold ?? 0;
  n.authority = Math.max(0, n.authority - (cost.authority ?? 0));
  n.manpower = Math.max(0, n.manpower - (cost.manpower ?? 0));
  if (c) c.gold = Math.max(0, c.gold - (cost.charGold ?? 0));
  if (c?.village && cost.charMen) c.village.men = Math.max(0, c.village.men - cost.charMen);
  applyEffects(world, n, p, c, option.effects, ev.event);
  if (log || def.who === 'leader') glog(world, n.id, 'event', `${eventText(world, ev, def.title)}: ${eventText(world, ev, option.result)}`, p?.id);
  else if (grandRandom(world) < 0.3) glog(world, n.id, 'event', `${n.name}: ${eventText(world, ev, def.title)}. ${eventText(world, ev, option.result)}`, p?.id);
}

/** A player answers an event card. */
export function chooseEvent(world: GrandWorld, c: Character, uid: number, option: number): GrandResult {
  const ev = world.events.find((e) => e.uid === uid);
  if (!ev) return { ok: false, error: 'That event has passed.' };
  const n = world.nations[ev.nation];
  const mine = ev.character !== null ? ev.character === c.id : n?.ruler === c.id;
  if (!mine || !n) return { ok: false, error: 'That is not your decision to make.' };
  const o = optionsFor(world, ev)[option];
  if (!o) return { ok: false, error: 'No such choice.' };
  if (o.problem) return { ok: false, error: o.problem };
  world.events = world.events.filter((e) => e.uid !== uid);
  resolve(world, ev, option, true);
  return { ok: true, message: eventText(world, ev, o.option.result) };
}

/** Monthly: new events for realms and leaders; due follow-ups; unanswered cards get the safe choice. */
export function eventsMonth(world: GrandWorld): void {
  const cfg = cfgOf(world);
  const ids = Object.keys(cfg.events);
  for (const n of world.nations) {
    if (!n.alive) continue;
    // At most one new event a month per realm.
    const start = grandInt(world, 0, ids.length - 1);
    for (let i = 0; i < ids.length; i++) {
      const id = ids[(start + i) % ids.length]!;
      const def = cfg.events[id]!;
      if (!def.meanDays || !qualifies(world, id, n)) continue;
      if (grandRandom(world) < 30 / def.meanDays) {
        fireEvent(world, id, n, null, null);
        break;
      }
    }
  }
  for (const c of world.characters) {
    if (!c.alive || !c.player || c.nation === null || world.events.some((e) => e.character === c.id)) continue;
    const n = world.nations[c.nation]!;
    const start = grandInt(world, 0, ids.length - 1);
    for (let i = 0; i < ids.length; i++) {
      const id = ids[(start + i) % ids.length]!;
      const def = cfg.events[id]!;
      if (!def.meanDays || !qualifies(world, id, n, c)) continue;
      if (grandRandom(world) < 30 / def.meanDays) {
        fireEvent(world, id, n, null, c.id);
        break;
      }
    }
  }
}

/** Daily: chains continue; old cards are answered for the player. */
export function eventsDay(world: GrandWorld): void {
  if (world.scheduled.length) {
    const due = world.scheduled.filter((s) => s.day <= world.day);
    if (due.length) {
      world.scheduled = world.scheduled.filter((s) => s.day > world.day);
      for (const s of due) {
        const n = world.nations[s.nation];
        if (n?.alive) fireEvent(world, s.event, n, s.province, s.character);
      }
    }
  }
  for (const ev of [...world.events]) {
    if (ev.deadline > world.day) continue;
    world.events = world.events.filter((e) => e.uid !== ev.uid);
    const opts = optionsFor(world, ev);
    const safe = opts.find((o) => o.option.safe && !o.problem) ?? opts.find((o) => !o.problem);
    if (safe) resolve(world, ev, safe.index, true);
  }
}
