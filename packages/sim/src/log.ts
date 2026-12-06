// The event log: short lines that explain what happened and why.
import type { LogEntry, LogType } from '@game/shared';
import type { World } from './world';

export function log(world: World, realmId: number | null, type: LogType, message: string, where?: { x: number; y: number; buildingId?: number; denId?: number }): void {
  const entry: LogEntry = { id: world.nextId++, tick: world.tick, realmId, type, message };
  if (where) {
    entry.x = where.x;
    entry.y = where.y;
    if (where.buildingId !== undefined) entry.buildingId = where.buildingId;
    if (where.denId !== undefined) entry.denId = where.denId;
  }
  world.log.push(entry);
  const max = world.config.log.maxEntries;
  if (world.log.length > max) world.log.splice(0, world.log.length - max);
}
