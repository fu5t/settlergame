// Rolling a person's traits and faction lean. Pure and seeded by a hash (never the world's random stream), so
// the same seed gives the same people. Shared by the world-map side (remembered people) and the tile village.
import type { Villager } from '@game/shared';
import { FOLK_DEFAULTS, type FolkConfig } from './grand/villageConfig';
import type { World } from './world';

function hash(seed: number, a: number, b: number, salt: string): number {
  let h = 2166136261 ^ Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul(a + 3, 0xc2b2ae35) ^ Math.imul(b + 11, 0x85ebca6b);
  for (let i = 0; i < salt.length; i++) h = Math.imul(h ^ salt.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

export function rollPerson(cfg: FolkConfig, seed: number, a: number, b: number, people: string, skill: Record<string, number>): { traits: string[]; lean: Record<string, number> } {
  const r = (salt: string) => hash(seed, a, b, salt);
  const want = cfg.traitsMin + Math.floor(r('count') * (cfg.traitsMax - cfg.traitsMin + 1));
  const chosen: string[] = [];
  for (let n = 0; n < want; n++) {
    const pool = Object.entries(cfg.traits).filter(([k, t]) => !chosen.includes(k) && !chosen.some((c) => t.clash.includes(c) || cfg.traits[c]!.clash.includes(k)));
    const total = pool.reduce((s, [, t]) => s + t.weight, 0);
    if (!pool.length || total <= 0) break;
    let roll = r(`trait${n}`) * total;
    for (const [k, t] of pool) {
      roll -= t.weight;
      if (roll < 0) {
        chosen.push(k);
        break;
      }
    }
  }
  const lean: Record<string, number> = {};
  for (const [f, def] of Object.entries(cfg.factions)) {
    let v = cfg.baseLean + (r(`lean${f}`) * 2 - 1) * cfg.spread + (cfg.peopleLean[people]?.[f] ?? 0);
    for (const [g, w] of Object.entries(def.jobs)) v += (skill[g] ?? 0) * w;
    for (const t of chosen) v += cfg.traits[t]!.lean[f] ?? 0;
    lean[f] = Math.round(clamp(v, 0, 100));
  }
  return { traits: chosen, lean };
}

/** The faction a lean map points to most, or null if none reaches the membership line. */
export function leanFaction(cfg: FolkConfig, lean: Record<string, number>): string | null {
  let best: string | null = null;
  let top = cfg.memberAt - 1;
  for (const f of Object.keys(cfg.factions)) if ((lean[f] ?? 0) > top) {
    top = lean[f]!;
    best = f;
  }
  return best;
}

/** Gives a tile villager traits and a lean if they have none (rolled from the world seed and their id). */
export function ensureFolk(world: World, v: Villager): void {
  if (v.traits) return;
  const out = rollPerson(FOLK_DEFAULTS, world.seed, 0, v.id, v.people, v.skill);
  v.traits = out.traits;
  v.lean = out.lean;
}
