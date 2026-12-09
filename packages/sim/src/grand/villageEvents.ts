// Local events in villages, chosen by stats. Nothing here is "click and it happens": each month a village
// may have one event, and the odds of every event are its base chance plus a weighted sum of the village's
// stats (control, standing, fear, defiance, unrest, hunger, ...). Warm, well-fed villages get helpful
// events (building help, knowledge, growth, calm); fearful, hostile villages under heavy garrisons tip
// toward unrest and pushback. The definitions and weights are data in villageConfig.ts.
import type { GrandWorld, Nation, Province, Village } from '@game/shared';
import { buildProblem } from './actions';
import { bumpStanding, presenceOf, standingOf, villageControl } from './control';
import { spread } from './directives';
import { clamp, holderKey, keyNation, leaderIf, vcfg, vrand } from './village';
import type { ChainBranch, VillageEventDef, VillageStat } from './villageConfig';
import { cfgOf, DAYS_PER_MONTH, glog } from './world';

export type StatBlock = Record<VillageStat, number>;

/** The village's stats as seen by one owner, each 0..1. */
export function villageStats(world: GrandWorld, v: Village, p: Province, key: string): StatBlock {
  const c = villageControl(world, v, key);
  const s = standingOf(world, v, key);
  const norm = (x: number) => clamp((x + 100) / 200, 0, 1);
  return {
    leadership: c.leadership / 100,
    physical: c.physical / 100,
    opinion: norm(s.opinion),
    trust: norm(s.trust),
    respect: norm(s.respect),
    fear: v.fear / 100,
    defiance: v.defiance / 100,
    unrest: clamp(p.unrest / 10, 0, 1),
    hunger: 1 - v.food / 100,
    presence: presenceOf(c),
    support: v.support / 100,
    wealth: clamp(v.wealth / Math.max(1, v.pop), 0, 1),
  };
}

/** The chance (per month) of one event in a village, from its stats. */
export function eventChance(def: VillageEventDef, stats: StatBlock, pop: number, max: number): number {
  if (def.minPop && pop < def.minPop) return 0;
  let x = def.base;
  for (const [stat, w] of Object.entries(def.weights)) x += (w ?? 0) * stats[stat as VillageStat];
  return clamp(x, 0, max);
}

/** Every event's chance for this village (what the odds look like right now). */
export function eventOdds(world: GrandWorld, v: Village): { id: string; name: string; tone: string; chance: number }[] {
  const p = world.provinces[v.id]!;
  const key = holderKey(p);
  if (!key) return [];
  const cfg = vcfg(world);
  const stats = villageStats(world, v, p, key);
  return Object.entries(cfg.events).filter(([, d]) => !d.chainOnly).map(([id, def]) => ({ id, name: def.name, tone: def.tone, chance: eventChance(def, stats, v.pop, cfg.eventChance.max) }));
}

function freeBuilding(world: GrandWorld, nation: Nation, p: Province): string | null {
  const cfg = cfgOf(world);
  const ids = Object.keys(cfg.buildings)
    .filter((id) => buildProblem(world, nation, p, id) === '')
    .sort((a, b) => cfg.buildings[a]!.cost - cfg.buildings[b]!.cost);
  return ids[0] ?? null;
}

/** An event happens in a village. */
export function applyVillageEvent(world: GrandWorld, v: Village, p: Province, id: string, path: string[] = []): void {
  const def = vcfg(world).events[id];
  const key = holderKey(p);
  if (!def || !key) return;
  const fx = def.effects;
  const nation = keyNation(key) !== null ? world.nations[keyNation(key)!] : undefined;
  const detailed = v.realmId !== null;
  bumpStanding(world, v, key, { opinion: fx.opinion, trust: fx.trust, respect: fx.respect });
  if (fx.unrest) p.unrest = Math.max(0, p.unrest + fx.unrest);
  if (fx.fear) v.fear = clamp(v.fear + fx.fear, 0, 100);
  if (fx.defiance) v.defiance = clamp(v.defiance + fx.defiance, 0, 100);
  if (fx.food) v.food = clamp(v.food + fx.food, 0, 100);
  if (!detailed) {
    if (fx.pop) v.pop = Math.max(5, v.pop * (1 + fx.pop));
    if (fx.wealth) v.wealth = Math.max(0, v.wealth + fx.wealth);
  }
  if (fx.garrisonLoss) {
    for (const k of Object.keys(v.garrison)) v.garrison[k] = Math.floor((v.garrison[k] ?? 0) * (1 - fx.garrisonLoss));
  }
  if (fx.dev) p.dev[fx.dev] += 1;
  let note = '';
  if (nation) {
    if (fx.authority) nation.authority = Math.max(0, nation.authority + fx.authority);
    if (fx.knowledge) {
      const field = nation.focus ?? Object.keys(nation.research)[0];
      if (field) nation.research[field] = (nation.research[field] ?? 0) + fx.knowledge;
    }
    if (fx.build && !p.building && p.owner === nation.id) {
      const type = freeBuilding(world, nation, p);
      if (type) {
        const b = cfgOf(world).buildings[type]!;
        p.building = { type, done: world.day + Math.ceil(b.days / 2) };
        note = ` (${b.name} goes up)`;
      }
    }
  }
  const leader = leaderIf(world, v);
  if (fx.killLeader && leader && !leader.player) leader.alive = false;
  if (fx.spread && nation) spread(world, v, nation, fx.spread / 8);
  if (nation?.player) glog(world, nation.id, 'village', `${def.text.replace('{village}', v.name).replace('{leader}', leader?.name ?? 'the leader')}${note}`, p.id);
  if (def.next) scheduleNext(world, v, id, def.next.months, [...path, id]);
}

/** Season of the world's calendar: 0 spring, 1 summer, 2 autumn, 3 winter. */
export function worldSeason(world: GrandWorld): number {
  return Math.floor(((world.day / DAYS_PER_MONTH) % 12) / 3);
}

/** Weight of one branch of a chain right now: stats, season, earlier steps and the leader's traits all move it. */
export function branchWeight(world: GrandWorld, v: Village, b: ChainBranch, stats: StatBlock, path: string[]): number {
  let x = b.base;
  for (const [stat, w] of Object.entries(b.weights)) x += (w ?? 0) * stats[stat as VillageStat];
  if (b.seasons) x += b.seasons[worldSeason(world)] ?? 0;
  for (const [ev, w] of Object.entries(b.after ?? {})) if (path.includes(ev)) x += w;
  const traits = leaderIf(world, v)?.traits ?? [];
  for (const [t, w] of Object.entries(b.traits ?? {})) if (traits.includes(t)) x += w;
  return Math.max(0, x);
}

/** Queue the next step of a chain: the pool is weighed later, when the step is due. */
function scheduleNext(world: GrandWorld, v: Village, from: string, months: number, path: string[]): void {
  const chains = (v.chains ??= []);
  if (chains.length >= vcfg(world).chains.maxPending) return;
  chains.push({ event: from, due: world.day + months * DAYS_PER_MONTH, path });
}

/** Weigh the follow-up pool of `from` against the village as it is now; null means the story ends. */
export function pickBranch(world: GrandWorld, v: Village, p: Province, from: string, path: string[]): string | null {
  const next = vcfg(world).events[from]?.next;
  const key = holderKey(p);
  if (!next || !key) return null;
  const stats = villageStats(world, v, p, key);
  const ws = next.pool.map((b) => branchWeight(world, v, b, stats, path));
  const total = ws.reduce((a, b) => a + b, 0);
  if (total <= 0) return null;
  let left = vrand(world, p.id, `chain-${from}`) * total;
  for (let i = 0; i < ws.length; i++) {
    left -= ws[i]!;
    if (left < 0) return next.pool[i]!.event || null;
  }
  return null;
}

/** Follow-ups that are due arrive (and may queue yet another step). */
function chainsDue(world: GrandWorld, v: Village, p: Province): void {
  const chains = v.chains;
  if (!chains?.length) return;
  const due = chains.filter((c) => c.due <= world.day);
  v.chains = chains.filter((c) => c.due > world.day);
  for (const c of due) {
    const id = pickBranch(world, v, p, c.event, c.path);
    if (id && vcfg(world).events[id]) applyVillageEvent(world, v, p, id, c.path);
  }
}

/** Which event (if any) a village has this month; stats decide the odds. */
export function pickVillageEvent(world: GrandWorld, v: Village, p: Province): string | null {
  const cfg = vcfg(world);
  const key = holderKey(p);
  if (!key) return null;
  const ids = Object.keys(cfg.events).filter((i) => !cfg.events[i]!.chainOnly);
  const stats = villageStats(world, v, p, key);
  const chances = ids.map((id) => eventChance(cfg.events[id]!, stats, v.pop, cfg.eventChance.max));
  const total = chances.reduce((a, b) => a + b, 0);
  const r = vrand(world, p.id, 'event');
  if (total <= 0 || r >= Math.min(total, 1)) return null;
  // Pick one of them in proportion to its chance.
  let left = (r / Math.min(total, 1)) * total;
  for (let i = 0; i < ids.length; i++) {
    left -= chances[i]!;
    if (left < 0) return ids[i]!;
  }
  return null;
}

/** Each village may have one event this month. */
export function villageEventsMonth(world: GrandWorld): void {
  for (const p of world.provinces) {
    if (p.sea) continue;
    const v = world.villages![p.id]!;
    chainsDue(world, v, p);
    const id = pickVillageEvent(world, v, p);
    if (id) applyVillageEvent(world, v, p, id);
  }
}
