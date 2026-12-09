// What a player knows of each province on the world map: exact for your own realm, hazier further away,
// sharper with friends. Pure: the client uses it to hide and blur what lies in the fog.
import type { Character, GrandResult, GrandWorld, Province } from '@game/shared';
import type { GrandConfig } from './config';
import { mod, nationMods } from './mods';
import { relationOf } from './nations';
import { cfgOf, glog, grandRandom } from './world';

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
