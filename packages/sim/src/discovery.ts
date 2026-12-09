// Discovery-based research: a study shows up in the School only once the village reaches
// one of its milestones (config growth.research[id].discover). Discovery is permanent;
// the School still has to study it before it unlocks anything.
import type { Realm } from '@game/shared';
import type { DiscoveryCond } from './configTypes';
import { log } from './log';
import { buildingsOf, type World } from './world';

/** Is this one milestone reached right now? */
export function condMet(world: World, realm: Realm, c: DiscoveryCond): boolean {
  const n = buildingsOf(world, realm.id).filter((b) => b.built && b.type === c.building && (b.level ?? 1) >= (c.level ?? 1)).length;
  return n >= (c.count ?? 1);
}

/** Is the study known (discovered, or known from the start because it has no milestones)? */
export function isDiscovered(world: World, realm: Realm, id: string): boolean {
  const r = world.config.growth.research[id];
  if (!r) return false;
  if (!r.discover || r.discover.length === 0) return true;
  return (realm.research.discovered ?? []).includes(id) || realm.research.done.includes(id);
}

/** Record every study whose milestone is reached. Returns the ids newly discovered. */
export function checkDiscoveries(world: World, realm: Realm): string[] {
  const found: string[] = [];
  realm.research.discovered ??= [];
  for (const [id, r] of Object.entries(world.config.growth.research)) {
    if (!r.discover?.length || realm.research.discovered.includes(id)) continue;
    if (!r.discover.some((c) => condMet(world, realm, c))) continue;
    realm.research.discovered.push(id);
    found.push(id);
    log(world, realm.id, 'knowledge', `Discovered: ${r.name}. ${r.desc} Study it at the School.`);
  }
  return found;
}

/** Building types a study unlocks (buildings whose `research` is this study). */
export function buildingsUnlockedBy(world: World, id: string): string[] {
  return Object.entries(world.config.buildings).filter(([, d]) => d.research === id).map(([t]) => t);
}
