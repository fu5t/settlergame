// What a realm can see and use yet. Prerequisites are data in the config
// (BuildingDef.requires, workforce group `requires`); nothing locked is shown.
import type { Realm } from '@game/shared';
import { checkDiscoveries } from './discovery';
import { log } from './log';
import { buildingsOf, type World } from './world';

function builtTypes(world: World, realmId: number): Set<string> {
  return new Set(buildingsOf(world, realmId).filter((b) => b.built || b.damaged).map((b) => b.type));
}

/** Is this building type unlocked (any one of its required buildings is built)? */
export function isUnlocked(world: World, realm: Realm, type: string): boolean {
  const def = world.config.buildings[type];
  if (!def || !def.placeable) return false;
  if ((def.hall ?? 1) > (realm.hall ?? 1)) return false;
  if (def.people && !def.people.includes(realm.founders)) return false;
  if (def.research && !(realm.research?.done ?? []).includes(def.research)) return false;
  if (def.requires.length === 0) return true;
  const built = builtTypes(world, realm.id);
  return def.requires.some((r) => built.has(r));
}

export function unlockedBuildings(world: World, realm: Realm): string[] {
  return Object.keys(world.config.buildings).filter((t) => isUnlocked(world, realm, t));
}

/** Groups the realm can use: Security needs a Watchtower or Barracks; Crafting needs a workshop. */
export function unlockedGroups(world: World, realm: Realm): string[] {
  const built = builtTypes(world, realm.id);
  return Object.entries(world.config.workforce.groups)
    .filter(([g, def]) => (def.requires.length === 0 || def.requires.some((r) => built.has(r))) && unlockedJobsIn(world, realm, g, built).length > 0)
    .map(([g]) => g);
}

function unlockedJobsIn(world: World, realm: Realm, g: string, built: Set<string>): string[] {
  const c = world.config;
  return (c.workforce.groups[g]?.jobs ?? []).filter((j) => {
    const job = c.jobs[j];
    if (!job) return false;
    if (job.gather || j === 'build' || job.soldier) return true;
    return Object.entries(c.buildings).some(([t, b]) => b.job === j && built.has(t));
  });
}

/** Jobs the realm can staff: hand-gathering jobs, building, soldiers (once Security is open) and jobs with a built workplace. */
export function unlockedJobs(world: World, realm: Realm): string[] {
  const built = builtTypes(world, realm.id);
  return unlockedGroups(world, realm).flatMap((g) => unlockedJobsIn(world, realm, g, built));
}

/** Everything unlocked: building types, plus "job:<id>" for jobs. */
export function unlockedAll(world: World, realm: Realm): string[] {
  return [...unlockedBuildings(world, realm), ...unlockedJobs(world, realm).map((j) => `job:${j}`)];
}

/** After a building is finished or upgraded, or a study is done: record discoveries and log anything new it unlocked. */
export function checkUnlocks(world: World, realm: Realm): void {
  checkDiscoveries(world, realm);
  const now = unlockedAll(world, realm);
  const fresh = now.filter((t) => !realm.unlocked.includes(t));
  realm.unlocked = now;
  for (const t of fresh) {
    if (t === 'job:guard') log(world, realm.id, 'unlock', 'New: the Soldiers tab (S). Raise soldiers there and move their squads yourself: right-click the map or a den.');
    else if (t.startsWith('job:')) log(world, realm.id, 'unlock', `New job: ${world.config.jobs[t.slice(4)]?.name ?? t} (People tab).`);
    else log(world, realm.id, 'unlock', `New: ${world.config.buildings[t]!.name} now available to build.`);
  }
}
