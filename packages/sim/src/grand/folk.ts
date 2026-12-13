// Villager traits and faction leaning. Each remembered person (PersonRec) gets a few traits and a lean to each
// village faction (Hearth, Warband, Crafthall, Old Ways), rolled once from the world seed, the place and the
// person's number. It never touches the world's random stream, so the same seed plays out the same.
// A village's mood is the sum of its people; each faction also speaks for some grand-map estates.
import type { GrandWorld, PersonRec, Site } from '@game/shared';
import { vcfg } from './village';
import { leanFaction, rollPerson } from '../folkRoll';
import { FOLK_DEFAULTS, type FolkConfig } from './villageConfig';

export function folkCfg(world: GrandWorld): FolkConfig {
  return vcfg(world).folk ?? FOLK_DEFAULTS;
}

/** Gives a person traits and a lean if they have none yet (so a person keeps what they were rolled). */
export function rollFolk(world: GrandWorld, site: Site, rec: PersonRec): void {
  if (rec.traits.length > 0 || Object.keys(rec.lean).length > 0) return;
  const out = rollPerson(folkCfg(world), world.seed, site.id, rec.id, rec.people, rec.skill);
  rec.traits = out.traits;
  rec.lean = out.lean;
}

/** The faction a person leans to most, or null if none is strong enough to call them a member. */
export function factionOf(world: GrandWorld, rec: PersonRec): string | null {
  return leanFaction(folkCfg(world), rec.lean);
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
