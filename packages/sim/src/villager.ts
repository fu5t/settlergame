// The villager state machine: walk to work, work, carry home, rest.
import type { ResourceKind, Villager } from '@game/shared';
import { log } from './log';
import { findPath } from './path';
import { buildingName } from './status';
import { getBuilding, getRealm, hutOf, type World } from './world';

function walkTo(world: World, v: Villager, to: { x: number; y: number }): boolean {
  const path = findPath(world, v, to);
  if (path === null) return false;
  v.path = path;
  v.moveTicks = 0;
  return true;
}

/** One step of movement. Returns true when the villager has arrived. */
function step(world: World, v: Villager): boolean {
  if (v.path.length === 0) return true;
  v.moveTicks += 1;
  if (v.moveTicks >= world.config.villager.ticksPerTile) {
    const next = v.path.shift()!;
    v.x = next.x;
    v.y = next.y;
    v.moveTicks = 0;
  }
  return v.path.length === 0;
}

function deposit(world: World, v: Villager): void {
  const realm = getRealm(world, v.realmId);
  if (realm && v.carrying) realm.stock[v.carrying] += v.carryAmount;
  v.carrying = null;
  v.carryAmount = 0;
}

function goHome(world: World, v: Villager, state: 'toStore' | 'toRest'): void {
  const realm = getRealm(world, v.realmId)!;
  v.state = state;
  if (!walkTo(world, v, hutOf(world, realm))) v.path = [];
}

export function updateVillager(world: World, v: Villager): void {
  const cfg = world.config;
  if (v.state !== 'resting') v.energy = Math.max(0, v.energy - cfg.villager.energyDrainPerTick);
  if (v.energy < cfg.villager.restThreshold && v.state !== 'toRest' && v.state !== 'resting') {
    goHome(world, v, 'toRest');
  }

  switch (v.state) {
    case 'idle': {
      if (v.carryAmount > 0) {
        goHome(world, v, 'toStore');
      } else if (v.job) {
        if (walkTo(world, v, v.job)) v.state = 'toWork';
        else v.job = null; // unreachable: let the next reassignment pick another job
      }
      return;
    }
    case 'toWork':
      if (step(world, v)) v.state = 'working';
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
      if (v.energy >= 1) v.state = 'idle';
      return;
    case 'working':
      work(world, v);
      return;
  }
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
    building.workDone += 1;
    if (building.workDone >= building.workNeeded) {
      building.built = true;
      log(world, building.realmId, 'built', `${buildingName(building.type)} finished.`, { x: building.x, y: building.y, buildingId: building.id });
      v.job = null;
      v.state = 'idle';
    }
    return;
  }
  const kind: ResourceKind = job.kind;
  const perDay = building ? cfg.buildings[building.type].outputPerWorkerPerDay : cfg.work.handGatherPerDay[kind];
  if (v.carrying !== kind) {
    // Switched jobs mid-load: keep what was gathered of the old kind by storing it first.
    if (v.carryAmount > 0) {
      goHome(world, v, 'toStore');
      return;
    }
    v.carrying = kind;
  }
  v.carryAmount += perDay / cfg.time.ticksPerDay;
  if (v.carryAmount >= cfg.villager.carryCapacity) goHome(world, v, 'toStore');
}
