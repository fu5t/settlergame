// Sites: every place on the map (a village, a monster lair, a ruin; later camps, hamlets, towns) as one kind of
// record. A site sits in a province, may have an owner, and remembers who lives there and what stood there once
// someone has looked inside (hydrate.ts builds the tile village from it, dehydrate writes it back).
//
// Each site also has a detail level: "live" while someone is there (tile simulation), "near" next to a live
// place, "far" elsewhere. For now the level is only worked out and shown; later updates run each level at its own pace.
//
// Nothing here draws random numbers: sites never change how the rest of a world plays out.
import type { GrandWorld, Site, SiteKind } from '@game/shared';
import { holderKey, vcfg } from './village';
import { VISIT_DEFAULTS } from './villageConfig';

function newSite(world: GrandWorld, province: number, kind: SiteKind): Site {
  const p = world.provinces[province]!;
  const sites = world.sites!;
  // A lair keeps its distance from the village in the same province.
  const off = kind === 'village' ? 0 : 3;
  const site: Site = {
    id: sites.length,
    province,
    kind,
    cell: { x: p.cx + off, y: p.cy + off },
    owner: kind === 'village' ? holderKey(p) : null,
    roster: null,
    summary: null,
    detail: 'far',
    visited: null,
    nextPerson: 1,
  };
  if (kind === 'lair' && p.lair) {
    site.creature = p.lair.kind;
    site.threat = p.lair.threat;
  }
  sites.push(site);
  return site;
}

/** One site for every land village, and one for every monster lair. */
export function initSites(world: GrandWorld): void {
  world.sites = [];
  ensureSites(world);
}

/** Old saves have no sites: make them from the villages and lairs (and cover anything new). Safe to call often. */
export function ensureSites(world: GrandWorld): void {
  world.sites ??= [];
  for (const v of world.villages ?? []) {
    const p = world.provinces[v.id];
    if (!p || p.sea) continue;
    if (v.siteId === undefined || world.sites[v.siteId]?.province !== v.id) v.siteId = newSite(world, v.id, 'village').id;
  }
  syncLairs(world);
}

/** The village site of a province, if it has one. */
export function villageSite(world: GrandWorld, province: number): Site | undefined {
  const id = world.villages?.[province]?.siteId;
  return id === undefined ? undefined : world.sites?.[id];
}

/** Every site in a province. */
export function sitesIn(world: GrandWorld, province: number): Site[] {
  return (world.sites ?? []).filter((s) => s.province === province);
}

/** Lairs follow the provinces: a lair that is gone leaves a ruin, a new one gets a site (or wakes its old ruin). */
function syncLairs(world: GrandWorld): void {
  const sites = world.sites!;
  const lairAt = new Map<number, Site>();
  for (const s of sites) if (s.kind === 'lair' || (s.kind === 'ruin' && s.creature !== undefined)) lairAt.set(s.province, s);
  for (const p of world.provinces) {
    if (p.sea) continue;
    const s = lairAt.get(p.id);
    const lair = p.lair && p.lair.threat > 0 ? p.lair : null;
    if (lair) {
      if (!s) newSite(world, p.id, 'lair');
      else {
        s.kind = 'lair';
        s.creature = lair.kind;
        s.threat = lair.threat;
      }
    } else if (s && s.kind === 'lair') {
      s.kind = 'ruin';
      s.threat = 0;
    }
  }
}

/** Daily: owners and lairs follow the world map, and every site gets its detail level. */
export function sitesDay(world: GrandWorld): void {
  ensureSites(world);
  const sites = world.sites!;
  for (const v of world.villages ?? []) {
    const s = v.siteId !== undefined ? sites[v.siteId] : undefined;
    if (s) s.owner = holderKey(world.provinces[v.id]!);
  }
  // Live: a village simulated tile by tile on the shared map, or a place someone is looking inside.
  const live = new Set<number>();
  for (const v of world.villages ?? []) if (v.realmId !== null) live.add(v.id);
  for (const s of sites) if (s.watched) live.add(s.province);
  // Near: within a few steps of a live place.
  const near = new Set<number>();
  let edge = [...live];
  for (let hop = 0; hop < (vcfg(world).visit ?? VISIT_DEFAULTS).nearHops && edge.length; hop++) {
    const next: number[] = [];
    for (const id of edge)
      for (const n of world.provinces[id]?.neighbors ?? []) {
        if (live.has(n) || near.has(n)) continue;
        near.add(n);
        next.push(n);
      }
    edge = next;
  }
  for (const s of sites) s.detail = live.has(s.province) ? 'live' : near.has(s.province) ? 'near' : 'far';
}

/** Keep only the `keep` most recently visited sites' memories; the rest are rebuilt from the numbers next time. */
export function forgetOldSites(world: GrandWorld, keep: number): void {
  const remembered = (world.sites ?? []).filter((s) => s.roster && !s.watched);
  if (remembered.length <= keep) return;
  remembered.sort((a, b) => (b.visited ?? -1) - (a.visited ?? -1) || a.id - b.id);
  for (const s of remembered.slice(keep)) {
    s.roster = null;
    s.summary = null;
  }
}
