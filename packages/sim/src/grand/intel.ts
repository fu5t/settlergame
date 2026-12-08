// What a player knows of each province on the world map: exact for your own realm, hazier further away,
// sharper with friends. Pure: the client uses it to hide and blur what lies in the fog.
import type { Character, GrandWorld, Province } from '@game/shared';
import type { GrandConfig } from './config';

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
    return Math.max(k.min, Math.min(1, a));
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
