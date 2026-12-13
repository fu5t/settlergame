// What a player knows of each province on the world map: exact for your own realm, hazier further away,
// sharper with friends. Pure: the client uses it to hide and blur what lies in the fog.
import type { Character, GrandResult, GrandWorld, Province } from '@game/shared';
import type { GrandConfig } from './config';
import { mod, nationMods } from './mods';
import { relationOf } from './nations';
import { cfgOf, devOf, glog, grandRandom } from './world';

/** Province hops from a set of starting provinces (through land and sea). */
function hopsFrom(world: GrandWorld, start: number[]): Map<number, number> {
  const hops = new Map<number, number>();
  const queue: number[] = [];
  for (const id of start) {
    hops.set(id, 0);
    queue.push(id);
  }
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i]!;
    const h = hops.get(id)!;
    for (const n of world.provinces[id]?.neighbors ?? []) {
      if (hops.has(n)) continue;
      hops.set(n, h + 1);
      queue.push(n);
    }
  }
  return hops;
}

/** Knowledge (0..1) of every province, by id, for one character (a player). */
export function knowledgeMap(world: GrandWorld, me: Character | undefined): number[] {
  const cfg = world.config as GrandConfig;
  const k = cfg.intel;
  if (!k || !me) return world.provinces.map(() => 1);
  const nation = me.nation !== null ? world.nations[me.nation] : undefined;
  const mine = nation ? world.provinces.filter((p) => p.owner === nation.id).map((p) => p.id) : [];
  const home = me.village?.province;
  const start = [...mine, ...(home !== undefined && !mine.includes(home) ? [home] : [])];
  const hops = hopsFrom(world, start);
  return world.provinces.map((p) => {
    if (p.id === home || (nation && p.owner === nation.id)) return 1;
    const h = hops.get(p.id) ?? 99;
    let a = k.base - (h - 1) * k.lossPerHop;
    if (nation && p.owner !== null && p.owner !== nation.id) {
      const rel = nation.relations[String(p.owner)];
      const theirs = world.nations[p.owner]?.relations[String(nation.id)];
      if (rel?.alliance) a += k.ally;
      if (rel?.trade) a += k.trade;
      if (rel?.marriage) a += k.marriage;
      if (rel?.access || theirs?.access) a += k.access;
      if (rel?.rival) a += k.rival;
      a += Math.max(0, theirs?.opinion ?? 0) * k.perOpinion;
      if (world.wars.some((w) => (w.attackers.includes(nation.id) && w.defenders.includes(p.owner!)) || (w.defenders.includes(nation.id) && w.attackers.includes(p.owner!)))) a += k.war;
    }
    // Spies and studies work however far away the land is: they add on top of what you would know anyway.
    const extra = p.owner !== null && (!nation || p.owner !== nation.id) ? spyBonus(world, me, p.owner) + (nation ? mod(nationMods(world, nation), 'intel') : 0) : 0;
    return Math.min(1, Math.max(k.min, Math.min(1, a)) + extra);
  });
}

/** A word for how well a province is known. */
export function knowledgeWord(a: number): string {
  return a >= 0.95 ? 'known exactly' : a >= 0.75 ? 'well known' : a >= 0.5 ? 'partly known' : a >= 0.3 ? 'rumours only' : 'barely known';
}

/** Which neighbouring province lies in each direction from a province (north, east, south, west), by where their centres are. */
export function provincesAround(world: GrandWorld, from: Province): { n: Province | null; e: Province | null; s: Province | null; w: Province | null } {
  const dirs = { n: [0, -1], e: [1, 0], s: [0, 1], w: [-1, 0] } as const;
  const out = { n: null, e: null, s: null, w: null } as { n: Province | null; e: Province | null; s: Province | null; w: Province | null };
  const near = from.neighbors.map((id) => world.provinces[id]!).filter(Boolean);
  for (const [key, [dx, dy]] of Object.entries(dirs) as [keyof typeof dirs, readonly [number, number]][]) {
    let best: { p: Province; score: number } | null = null;
    for (const p of near) {
      const vx = p.cx - from.cx;
      const vy = p.cy - from.cy;
      const len = Math.hypot(vx, vy) || 1;
      // How well it lines up with the direction (land a little preferred over sea).
      const score = (vx * dx + vy * dy) / len + (p.sea ? -0.15 : 0);
      if (score > 0.35 && (!best || score > best.score)) best = { p, score };
    }
    out[key] = best?.p ?? null;
  }
  return out;
}

/** What your own spies add to what you know of a realm's provinces. */
export function spyBonus(world: GrandWorld, me: Character, nation: number): number {
  const n = cfgOf(world).intel.network;
  return n ? Math.min(1, me.spies?.[String(nation)] ?? 0) * n.weight : 0;
}

/** Pay for spies in another realm, from your own purse. */
export function sendSpies(world: GrandWorld, me: Character, target: number): GrandResult {
  const n = cfgOf(world).intel.network;
  const them = world.nations[target];
  if (!them || !them.alive) return { ok: false, error: 'No such realm.' };
  if (me.nation === target) return { ok: false, error: 'That is your own realm.' };
  if (me.gold < n.gold) return { ok: false, error: `Spies cost ${n.gold} gold (you have ${Math.floor(me.gold)}).` };
  me.gold -= n.gold;
  me.spies ??= {};
  if (grandRandom(world) < n.caught) {
    if (me.nation !== null) relationOf(them, me.nation).opinion += n.caughtOpinion;
    glog(world, target, 'diplomacy', `${them.name} caught spies sent by ${me.name}.`);
    return { ok: true, message: `Your spies were caught in ${them.name}. They think less of your realm now.` };
  }
  const key = String(target);
  me.spies[key] = Math.min(1, (me.spies[key] ?? 0) + n.gain);
  return { ok: true, message: `Your spies are at work in ${them.name}: network ${Math.round(me.spies[key]! * 100)}%.` };
}

/** Monthly: every spy network fades a little. */
export function spiesMonth(world: GrandWorld): void {
  const d = cfgOf(world).intel.network?.decayPerMonth ?? 0;
  for (const c of world.characters) {
    if (!c.spies) continue;
    for (const [k, v] of Object.entries(c.spies)) {
      const now = v - d;
      if (now > 0) c.spies[k] = now;
      else delete c.spies[k];
    }
  }
}

/** Schemes that spend part of your spy network in a realm (see GrandConfig.schemes). */
export const SCHEMES: Record<string, { name: string; desc: string }> = {
  discord: { name: 'Sow discord', desc: 'Stir unrest in their provinces; their realm may lose stability.' },
  claim: { name: 'Forge a claim', desc: 'Your realm gains a claim on one of their provinces next to yours: a just cause for war.' },
  stir: { name: 'Stir them against their overlord', desc: 'This realm is a subject: its loyalty to its overlord falls, and a disloyal subject may break free.' },
};

/** Why a scheme cannot be run now, or ''. */
export function schemeProblem(world: GrandWorld, me: Character, target: number, scheme: string): string {
  const sc = cfgOf(world).schemes;
  const def = (sc as unknown as Record<string, { need: number; gold: number } | undefined>)[scheme];
  if (!SCHEMES[scheme] || !def || typeof def !== 'object') return 'Unknown scheme.';
  const them = world.nations[target];
  if (!them?.alive) return 'No such realm.';
  if (me.nation === target) return 'That is your own realm.';
  const have = me.spies?.[String(target)] ?? 0;
  if (have < def.need) return `Needs a spy network of ${Math.round(def.need * 100)}% (you have ${Math.round(have * 100)}%).`;
  if (me.gold < def.gold) return `Costs ${def.gold} gold (you have ${Math.floor(me.gold)}).`;
  if (scheme === 'claim') {
    if (me.nation === null) return 'You need a realm to claim land for.';
    if (!world.provinces.some((p) => p.owner === target && !p.claims.includes(me.nation!) && p.neighbors.some((id) => world.provinces[id]!.owner === me.nation))) return 'None of their provinces borders your realm (or you claim them all).';
  }
  if (scheme === 'stir' && !world.subjects?.some((s) => s.subject === target)) return 'They are not anyone\'s subject.';
  return '';
}

/** Run a scheme with your spies in another realm. */
export function runScheme(world: GrandWorld, me: Character, target: number, scheme: string): GrandResult {
  const why = schemeProblem(world, me, target, scheme);
  if (why) return { ok: false, error: why };
  const sc = cfgOf(world).schemes;
  const them = world.nations[target]!;
  const key = String(target);
  if (scheme === 'discord') {
    const d = sc.discord;
    me.gold -= d.gold;
    me.spies![key] = me.spies![key]! - d.use;
  } else if (scheme === 'claim') {
    me.gold -= sc.claim.gold;
    me.spies![key] = me.spies![key]! - sc.claim.use;
  } else {
    me.gold -= sc.stir.gold;
    me.spies![key] = me.spies![key]! - sc.stir.use;
  }
  if (me.spies![key]! <= 0) delete me.spies![key];
  if (grandRandom(world) < sc.caught) {
    if (me.nation !== null) relationOf(them, me.nation).opinion += sc.caughtOpinion;
    glog(world, target, 'diplomacy', `${them.name} uncovers a plot by ${me.name}.`);
    return { ok: true, message: `Your agents were caught in ${them.name}. The plot failed and they think less of your realm.` };
  }
  if (scheme === 'discord') {
    const d = sc.discord;
    const lands = world.provinces.filter((p) => p.owner === target).sort((a, b) => devOf(b) - devOf(a)).slice(0, d.provinces);
    for (const p of lands) p.unrest += d.unrest;
    const shaken = grandRandom(world) < d.stabilityChance;
    if (shaken) them.stability = Math.max(-3, them.stability - 1);
    glog(world, target, 'diplomacy', `Whispers and pamphlets stir unrest in ${them.name}.`);
    return { ok: true, message: `Discord spreads in ${lands.map((p) => p.name).join(', ')}${shaken ? `; ${them.name} loses stability` : ''}.` };
  }
  if (scheme === 'claim') {
    const p = world.provinces
      .filter((q) => q.owner === target && !q.claims.includes(me.nation!) && q.neighbors.some((id) => world.provinces[id]!.owner === me.nation))
      .sort((a, b) => devOf(b) - devOf(a))[0]!;
    p.claims.push(me.nation!);
    return { ok: true, message: `Old charters are "found": ${world.nations[me.nation!]!.name} now claims ${p.name}.` };
  }
  const s = world.subjects!.find((x) => x.subject === target)!;
  s.loyalty = Math.max(0, s.loyalty - sc.stir.loyalty);
  return { ok: true, message: `${them.name}'s loyalty to ${world.nations[s.overlord]?.name} falls to ${Math.round(s.loyalty)}.` };
}
