// The villager state machine: walk to work, work, carry home, rest.
import type { Villager } from '@game/shared';
import { addStock, debtMultiplier, toolBonus, noteFlow, seasonMultiplier, storageCap } from './economy';
import { lawOutputMultiplier } from './laws';
import { flagOutputMultiplier, unrestMultiplier, workHoursMultiplier } from './unrest';
import { checkUnlocks } from './unlocks';
import { workerMultiplier } from './workforce';
import { smithBatchDone } from './gear';
import { toolWornOut } from './gearwear';
import { carryCapacityFor, growthMultiplier } from './growth';
import { campCut, cutWood, cuttable, depletes } from './forest';
import { log } from './log';
import { onRoad, routeFor } from './roads';
import { buildingName } from './status';
import { getBuilding, getRealm, hutOf, type World } from './world';

function walkTo(world: World, v: Villager, to: { x: number; y: number }): boolean {
  const path = routeFor(world, v, to, true);
  if (path === null) return false;
  v.path = path;
  v.moveTicks = 0;
  return true;
}

/** One step of movement. Returns true when the villager has arrived. */
function step(world: World, v: Villager): boolean {
  if (v.path.length === 0) return true;
  v.moveTicks += 1;
  if (v.moveTicks >= ticksPerTileFor(world, v)) {
    const next = v.path.shift()!;
    v.x = next.x;
    v.y = next.y;
    v.moveTicks = 0;
  }
  return v.path.length === 0;
}

/** Ticks to walk the next tile: quicker when stepping along a road. */
export function ticksPerTileFor(world: World, v: Villager): number {
  const next = v.path[0];
  const base = world.config.villager.ticksPerTile;
  if (next && onRoad(world, next.x, next.y) && onRoad(world, v.x, v.y)) return Math.max(1, Math.round(base / (world.config.roads?.speed ?? 1)));
  if (next && (onRoad(world, next.x, next.y) || onRoad(world, v.x, v.y))) return Math.max(1, Math.round((base * (1 + 1 / (world.config.roads?.speed ?? 1))) / 2));
  return base;
}

function deposit(world: World, v: Villager): void {
  const realm = getRealm(world, v.realmId);
  if (realm && v.fetched) {
    // Ingredients that never reached the workshop go back into store.
    for (const [r, n] of Object.entries(v.fetched)) addStock(world, realm, r, n);
    v.fetched = null;
    v.batchPaid = false;
  } else if (realm && v.carrying) addStock(world, realm, v.carrying, v.carryAmount);
  v.carrying = null;
  v.carryAmount = 0;
}

/** The nearest place that stores this kind of resource: a storehouse, granary or the hut. */
export function nearestStore(world: World, realmId: number, res: string | null, from: { x: number; y: number }): { x: number; y: number } {
  const realm = getRealm(world, realmId)!;
  const cls = res ? world.config.resources[res]?.storage : undefined;
  let best = hutOf(world, realm);
  let bestD = Math.abs(best.x - from.x) + Math.abs(best.y - from.y);
  if (!cls || cls === 'none') return best;
  for (const b of world.buildings) {
    if (b.realmId !== realmId || !b.built || !(world.config.buildings[b.type]?.storage[cls] ?? 0)) continue;
    const d = Math.abs(b.x - from.x) + Math.abs(b.y - from.y);
    if (d < bestD) {
      best = { x: b.x, y: b.y };
      bestD = d;
    }
  }
  return best;
}

function goHome(world: World, v: Villager, state: 'toStore' | 'toRest'): void {
  const realm = getRealm(world, v.realmId)!;
  v.state = state;
  const to = state === 'toStore' ? nearestStore(world, v.realmId, v.carrying, v) : hutOf(world, realm);
  if (!walkTo(world, v, to)) v.path = [];
}

export function updateVillager(world: World, v: Villager): void {
  const cfg = world.config;
  if (v.state !== 'resting') v.energy = Math.max(0, v.energy - cfg.villager.energyDrainPerTick);
  // Tired or sick: go home and rest. The sick stay in bed until they are well.
  if ((v.energy < cfg.villager.restThreshold || v.sick > 0) && v.state !== 'toRest' && v.state !== 'resting') {
    if (v.sick > 0) v.job = null;
    goHome(world, v, 'toRest');
  }

  switch (v.state) {
    case 'idle': {
      if (v.carryAmount > 0 || v.fetched) {
        goHome(world, v, 'toStore');
      } else if (v.job) {
        if (walkTo(world, v, v.job)) v.state = 'toWork';
        else v.job = null; // unreachable: let the next reassignment pick another job
      }
      return;
    }
    case 'toWork':
      if (step(world, v)) {
        // Ingredients carried from the store are now at the workshop.
        if (v.fetched) {
          v.fetched = null;
          v.carrying = null;
          v.carryAmount = 0;
        }
        v.state = 'working';
      }
      return;
    case 'toFetch':
      if (step(world, v)) pickUp(world, v);
      return;
    case 'toStore':
      if (step(world, v)) {
        deposit(world, v);
        v.state = 'idle';
      }
      return;
    case 'toRest':
      if (step(world, v)) {
        deposit(world, v);
        v.state = 'resting';
      }
      return;
    case 'resting':
      v.energy = Math.min(1, v.energy + cfg.villager.energyRestorePerTick);
      if (v.energy >= 1 && v.sick === 0) v.state = 'idle';
      return;
    case 'working':
      work(world, v);
      return;
  }
}

/** At the store: take the ingredients for one batch and carry them back to the workplace. */
function pickUp(world: World, v: Villager): void {
  const realm = getRealm(world, v.realmId);
  const job = v.job;
  const building = job?.buildingId == null ? undefined : getBuilding(world, job.buildingId);
  const def = building ? world.config.buildings[building.type] : undefined;
  if (!realm || !job || !def) {
    v.state = 'idle';
    return;
  }
  const unit = world.config.villager.carryCapacity;
  const inputs = def.inputs ?? {};
  const missing = Object.entries(inputs).filter(([r, n]) => (realm.stock[r] ?? 0) < n * unit - 1e-9);
  if (missing.length > 0) {
    building!.blocked = { status: 'noInput', reason: `No ${missing.map(([r]) => world.config.resources[r]!.name.toLowerCase()).join(' or ')} in store.` };
    if (walkTo(world, v, job)) v.state = 'toWork';
    else v.state = 'idle';
    return;
  }
  if (Object.keys(inputs).length === 0) {
    // The job changed on the way: this workplace needs nothing fetched.
    if (walkTo(world, v, job)) v.state = 'toWork';
    else v.state = 'idle';
    return;
  }
  const taken: Record<string, number> = {};
  for (const [r, n] of Object.entries(inputs)) {
    realm.stock[r] = (realm.stock[r] ?? 0) - n * unit;
    taken[r] = n * unit;
    noteFlow(realm, r, `Used by ${world.config.jobs[job.kind]?.name ?? job.kind}`, -n * unit);
  }
  v.fetched = taken;
  v.batchPaid = true;
  // Show the main ingredient on their back.
  const main = Object.entries(taken).sort((a, b) => b[1] - a[1])[0]!;
  v.carrying = main[0];
  v.carryAmount = Object.values(taken).reduce((a, b) => a + b, 0);
  if (walkTo(world, v, job)) v.state = 'toWork';
  else {
    v.state = 'idle';
  }
}

/** Everything that speeds up or slows down a realm's workers: debt, unrest and the work hours slider. */
export function realmWorkMultiplier(world: World, realmId: number): number {
  const realm = getRealm(world, realmId);
  return realm ? debtMultiplier(world, realm) * unrestMultiplier(world, realm) * workHoursMultiplier(world, realm) : 1;
}

function work(world: World, v: Villager): void {
  const job = v.job;
  if (!job) {
    v.state = 'idle';
    return;
  }
  const cfg = world.config;
  const building = job.buildingId === null ? undefined : getBuilding(world, job.buildingId);
  if (job.kind === 'build') {
    if (!building || building.built) {
      v.job = null;
      v.state = 'idle';
      return;
    }
    const builderRealm = getRealm(world, v.realmId);
    building.workDone += realmWorkMultiplier(world, v.realmId) * workerMultiplier(world, v) * (builderRealm ? growthMultiplier(world, builderRealm, 'build', undefined) : 1);
    if (building.workDone >= building.workNeeded) {
      building.workDone = building.workNeeded;
      building.built = true;
      const what = building.damaged ? 'repaired' : 'finished';
      building.damaged = null;
      if (building.type !== 'road') log(world, building.realmId, 'built', `${buildingName(world, building.type)} ${what}.`, { x: building.x, y: building.y, buildingId: building.id });
      const owner = getRealm(world, building.realmId);
      if (owner) checkUnlocks(world, owner);
      v.job = null;
      v.state = 'idle';
    }
    return;
  }
  // Duties: guards stand watch (their defence counts while they are on the job).
  if (cfg.jobs[job.kind]?.duty) return;
  const def = building ? cfg.buildings[building.type] : undefined;
  const output = def ? def.output : cfg.jobs[job.kind]?.gather ? { resource: cfg.jobs[job.kind]!.gather!.output, perDay: cfg.jobs[job.kind]!.gather!.perDay, season: cfg.jobs[job.kind]!.gather!.season } : null;
  const realm = getRealm(world, v.realmId);
  if (!output || !realm) {
    v.job = null;
    v.state = 'idle';
    return;
  }
  const res = output.resource;
  // Living woods: wood comes from a real forest tile, which runs out. Camp workers walk to the nearest forest in reach.
  if (res === 'wood' && depletes(world) && !cuttable(world, job.x, job.y)) {
    if (!building) {
      v.job = null;
      v.state = 'idle';
      return;
    }
    const pick = campCut(world, building);
    if (!pick) {
      building.blocked = { status: 'noForest', reason: `No forest left within ${cfg.forest!.campReach} tiles. Build a new camp by the woods (stumps grow back slowly).` };
      if (v.x !== building.x || v.y !== building.y) {
        job.x = building.x;
        job.y = building.y;
        v.state = 'idle';
      }
      return;
    }
    job.x = pick.x;
    job.y = pick.y;
    v.state = 'idle';
    return;
  }
  // Baskets only help raw food (farms, fishing, foraging); batches that fetch ingredients stay as they were.
  const unit = Object.keys(def?.inputs ?? {}).length > 0 ? cfg.villager.carryCapacity : carryCapacityFor(world, realm, res);
  if (!v.batchPaid) {
    // Storage full: wait rather than make something that would be thrown away.
    if ((realm.stock[res] ?? 0) + unit > storageCap(world, realm.id, res) + 1e-9) {
      if (building) building.blocked = { status: 'outputFull', reason: `${cfg.resources[res]!.name} storage is full. Build more storage or sell some.` };
      return;
    }
    const inputs = def?.inputs ?? {};
    const missing = Object.entries(inputs).filter(([r, n]) => (realm.stock[r] ?? 0) < n * unit - 1e-9);
    if (missing.length > 0) {
      if (building) building.blocked = { status: 'noInput', reason: `No ${missing.map(([r]) => cfg.resources[r]!.name.toLowerCase()).join(' or ')} in store.` };
      return;
    }
    if (Object.keys(inputs).length > 0) {
      // Fetch the ingredients from the store on foot, then come back and work.
      const first = Object.keys(inputs)[0]!;
      v.state = 'toFetch';
      if (!walkTo(world, v, nearestStore(world, realm.id, first, v))) v.path = [];
      return;
    }
    v.batchPaid = true;
  }
  let rate = output.perDay * seasonMultiplier(world, output.season) * realmWorkMultiplier(world, v.realmId) * flagOutputMultiplier(world, realm, job.kind) * lawOutputMultiplier(world, realm, job.kind) * workerMultiplier(world, v) * growthMultiplier(world, realm, job.kind, building, res);
  if (v.tool > 0) {
    rate *= toolBonus(world, v);
    v.tool -= 1;
    if (v.tool <= 0 && realm) toolWornOut(world, realm, v);
  }
  v.progress += rate / cfg.time.ticksPerDay / unit;
  if (v.progress >= 1) {
    v.progress = 0;
    v.batchPaid = false;
    // A Smithy with an order makes that item into the armoury instead of plain tools.
    if (res === 'tools' && building && job.kind === 'smithing' && smithBatchDone(world, realm, v, building, Object.fromEntries(Object.entries(def?.inputs ?? {}).map(([r, n]) => [r, n * unit])))) {
      goHome(world, v, 'toStore');
      return;
    }
    if (res === 'wood') cutWood(world, job.x, job.y, unit);
    v.carrying = res;
    v.carryAmount = unit;
    realm.produced += unit;
    noteFlow(realm, res, `Made by ${cfg.jobs[job.kind]?.name ?? job.kind}`, unit);
    // Byproducts (hides from cattle, bone from hunting) go straight into the store, up to its limit.
    for (const [r, per] of Object.entries(def?.byproduct ?? {})) {
      const add = Math.max(0, Math.min(per * unit, storageCap(world, realm.id, r) - (realm.stock[r] ?? 0)));
      if (add <= 0) continue;
      realm.stock[r] = (realm.stock[r] ?? 0) + add;
      noteFlow(realm, r, `Made by ${cfg.jobs[job.kind]?.name ?? job.kind}`, add);
    }
    goHome(world, v, 'toStore');
  }
}
