// Villager traits and faction leaning. Each remembered person (PersonRec) gets a few traits and a lean to each
// village faction (Hearth, Warband, Crafthall, Old Ways), rolled once from the world seed, the place and the
// person's number. It never touches the world's random stream, so the same seed plays out the same.
// A village's mood is the sum of its people; each faction also speaks for some grand-map estates.
import type { GrandWorld, PersonRec, Site } from '@game/shared';
import { clamp, vcfg } from './village';
import { FOLK_DEFAULTS, type FolkConfig } from './villageConfig';

export function folkCfg(world: GrandWorld): FolkConfig {
  return vcfg(world).folk ?? FOLK_DEFAULTS;
}

function hash(seed: number, a: number, b: number, salt: string): number {
  let h = 2166136261 ^ Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul(a + 3, 0xc2b2ae35) ^ Math.imul(b + 11, 0x85ebca6b);
  for (let i = 0; i < salt.length; i++) h = Math.imul(h ^ salt.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Gives a person traits and a lean if they have none yet (so a person keeps what they were rolled). */
export function rollFolk(world: GrandWorld, site: Site, rec: PersonRec): void {
  if (rec.traits.length > 0 || Object.keys(rec.lean).length > 0) return;
  const cfg = folkCfg(world);
  const r = (salt: string) => hash(world.seed, site.id, rec.id, salt);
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
  rec.traits = chosen;
  for (const [f, def] of Object.entries(cfg.factions)) {
    let lean = cfg.baseLean + (r(`lean${f}`) * 2 - 1) * cfg.spread + (cfg.peopleLean[rec.people]?.[f] ?? 0);
    for (const [g, w] of Object.entries(def.jobs)) lean += (rec.skill[g] ?? 0) * w;
    for (const t of chosen) lean += cfg.traits[t]!.lean[f] ?? 0;
    rec.lean[f] = Math.round(clamp(lean, 0, 100));
  }
}

/** The faction a person leans to most, or null if none is strong enough to call them a member. */
export function factionOf(world: GrandWorld, rec: PersonRec): string | null {
  const cfg = folkCfg(world);
  let best: string | null = null;
  let top = cfg.memberAt - 1;
  for (const f of Object.keys(cfg.factions)) {
    const l = rec.lean[f] ?? 0;
    if (l > top) {
      top = l;
      best = f;
    }
  }
  return best;
}

/** How many of a village's remembered people belong to each faction (as shares of everyone), or null if it was never visited. */
export function factionShares(world: GrandWorld, site: Site): Record<string, number> | null {
  if (!site.roster || !site.roster.length) return null;
  const cfg = folkCfg(world);
  const out: Record<string, number> = {};
  for (const f of Object.keys(cfg.factions)) out[f] = 0;
  for (const rec of site.roster) {
    rollFolk(world, site, rec);
    const f = factionOf(world, rec);
    if (f) out[f]! += 1 / site.roster.length;
  }
  return out;
}

/** How strongly a village sways each grand-map estate (0..1): the share of its people in factions that speak for that estate. */
export function estateSway(world: GrandWorld, site: Site): Record<string, number> {
  const shares = factionShares(world, site);
  const out: Record<string, number> = {};
  if (!shares) return out;
  for (const [f, def] of Object.entries(folkCfg(world).factions)) for (const e of def.estates) out[e] = Math.min(1, (out[e] ?? 0) + (shares[f] ?? 0));
  return out;
}
