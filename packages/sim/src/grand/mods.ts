// Every number that changes a nation comes from here: government, government
// values, knowledge, ruler traits, faith, estates, privileges and places of
// power, added up into one table of modifiers with a list of sources (so the
// interface can explain every number).
import type { GrandWorld, Nation } from '@game/shared';
import { cfgOf, charOf } from './world';

export interface Mods {
  total: Record<string, number>;
  /** Where each modifier came from: key -> [source, amount][]. */
  sources: Record<string, [string, number][]>;
}

export function nationMods(world: GrandWorld, nation: Nation): Mods {
  const cfg = cfgOf(world);
  const total: Record<string, number> = {};
  const sources: Record<string, [string, number][]> = {};
  const add = (source: string, mods: Record<string, number>, scale = 1) => {
    for (const [k, v] of Object.entries(mods)) {
      const amount = v * scale;
      if (Math.abs(amount) < 1e-6) continue;
      total[k] = (total[k] ?? 0) + amount;
      (sources[k] ??= []).push([source, amount]);
    }
  };
  const gov = cfg.governments[nation.government];
  if (gov) add(gov.name, gov.mods);
  for (const [id, value] of Object.entries(nation.policies)) {
    const p = cfg.policies[id];
    if (p) add(`${p.name} (${value > 0 ? p.high : p.low})`, p.mods, value / 100);
  }
  for (const [field, level] of Object.entries(nation.levels)) {
    const levels = cfg.knowledge.fields[field] ?? [];
    for (let i = 0; i < level && i < levels.length; i++) add(`${cfg.schools[field]?.name ?? field}: ${levels[i]!.name}`, levels[i]!.mods);
  }
  const ruler = charOf(world, nation.ruler);
  if (ruler) for (const t of ruler.traits) if (cfg.traits[t]) add(`Ruler is ${cfg.traits[t]!.name}`, cfg.traits[t]!.mods);
  const faith = cfg.religions[nation.religion];
  if (faith) add(faith.name, faith.mods);
  for (const e of nation.estates) {
    const def = cfg.estates[e.id];
    if (!def) continue;
    // Loyal estates help; disloyal ones hurt (scaled by their influence).
    const scale = ((e.loyalty - 50) / 50) * (0.5 + e.influence / 100);
    add(`${def.name} (${e.loyalty >= 50 ? 'loyal' : 'disloyal'})`, def.loyalMods, scale);
    for (const pr of e.privileges) if (cfg.privileges[pr]) add(`Privilege: ${cfg.privileges[pr]!.name}`, cfg.privileges[pr]!.mods);
  }
  for (const p of world.provinces) {
    if (p.owner === nation.id && p.site && cfg.wonders[p.site]) add(cfg.wonders[p.site]!.name, cfg.wonders[p.site]!.mods);
  }
  // Stability: each point +-5% taxes and -+1 unrest.
  add('Stability', { taxEff: nation.stability * 0.05, unrest: -nation.stability });
  // Legitimacy below 50 lowers authority and stability gain.
  if (nation.legitimacy < 50) add('Low legitimacy', { authority: -(50 - nation.legitimacy) / 100, unrest: (50 - nation.legitimacy) / 25 });
  add('War-weariness', { unrest: nation.weariness / 4, taxEff: -nation.weariness / 100 });
  return { total, sources };
}

const cache = new WeakMap<GrandWorld, { day: number; byNation: Map<number, Mods> }>();

/** nationMods, worked out at most once a day per realm (armies and battles ask often). */
export function modsToday(world: GrandWorld, nation: Nation): Mods {
  let c = cache.get(world);
  if (!c || c.day !== world.day) {
    c = { day: world.day, byNation: new Map() };
    cache.set(world, c);
  }
  let m = c.byNation.get(nation.id);
  if (!m) {
    m = nationMods(world, nation);
    c.byNation.set(nation.id, m);
  }
  return m;
}

export function mod(m: Mods, key: string): number {
  return m.total[key] ?? 0;
}

/** Field -> the ruler skill that speeds it. */
export function skillFor(field: string, kind: 'tech' | 'magic'): 'adm' | 'dip' | 'mil' | 'mag' {
  if (kind === 'magic') return 'mag';
  return field === 'warfare' ? 'mil' : field === 'statecraft' ? 'dip' : 'adm';
}
