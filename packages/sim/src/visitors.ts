// Visitors you can see: a wandering merchant waits at the hut while you decide, a trader's cart calls at the market.
import type { Tile, Visitor } from '@game/shared';
import { isWalkable } from './map';
import { stockTrader } from './gearwear';
import { routeFor } from './roads';
import { hutOf, type World } from './world';

/** The walkable map-edge tile in the direction away from the middle of the map (so carts come in from outside). */
function edgeFor(world: World, at: Tile, salt: number): Tile {
  const dirs: Tile[] = [{ x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 }];
  for (let k = 0; k < 4; k++) {
    const d = dirs[(salt + k) % 4]!;
    let x = at.x;
    let y = at.y;
    while (x + d.x >= 0 && y + d.y >= 0 && x + d.x < world.width && y + d.y < world.height) {
      x += d.x;
      y += d.y;
    }
    // Walk back in until there is solid ground.
    for (let i = 0; i < 30 && !isWalkable(world, x, y); i++) {
      x -= d.x;
      y -= d.y;
    }
    if (isWalkable(world, x, y) && routeFor(world, { x, y }, at)) return { x, y };
  }
  return at;
}

function spawn(world: World, realmId: number, kind: Visitor['kind'], to: Tile, eventUid: number | null, until: number | null): void {
  world.visitors ??= [];
  const from = edgeFor(world, to, realmId + world.visitors.length);
  let path = routeFor(world, from, to) ?? [];
  let start = from;
  // Carts come into view from a short way off, so they reach the market well within their stay.
  const MAX_APPROACH = 18;
  if (kind === 'trader' && path.length > MAX_APPROACH) {
    start = path[path.length - MAX_APPROACH - 1]!;
    path = path.slice(path.length - MAX_APPROACH);
  }
  world.visitors.push({ id: world.nextId++, realmId, kind, x: start.x, y: start.y, path, moveTicks: 0, fromX: start.x, fromY: start.y, leaving: false, eventUid, until });
}

/** Where a visitor waits: beside the hut's door, or the market's. */
function standAt(world: World, b: { x: number; y: number }): Tile {
  for (const t of [{ x: b.x + 1, y: b.y + 1 }, { x: b.x - 1, y: b.y + 1 }, { x: b.x, y: b.y + 1 }, { x: b.x + 2, y: b.y }]) if (isWalkable(world, t.x, t.y)) return t;
  return { x: b.x, y: b.y };
}

export function updateVisitors(world: World): void {
  const cfg = world.config.visitors;
  if (!cfg) return;
  world.visitors ??= [];
  const day = Math.floor(world.tick / world.config.time.ticksPerDay);
  const startOfDay = world.tick % world.config.time.ticksPerDay === 0;
  for (const realm of world.realms) {
    // A merchant event waiting for an answer: he walks up to the hut.
    for (const ev of realm.events) {
      if (!cfg.events.includes(ev.event)) continue;
      if (world.visitors.some((v) => v.eventUid === ev.uid && v.realmId === realm.id)) continue;
      spawn(world, realm.id, 'merchant', standAt(world, hutOf(world, realm)), ev.uid, null);
    }
    // A trader's cart calls at the market every few days.
    if (startOfDay && cfg.traderEveryDays > 0 && (day + realm.id) % cfg.traderEveryDays === 0 && !world.visitors.some((v) => v.realmId === realm.id && v.kind === 'trader')) {
      const market = world.buildings.find((b) => b.realmId === realm.id && b.type === 'market' && b.built);
      if (market) {
        spawn(world, realm.id, 'trader', standAt(world, market), null, null);
        stockTrader(world, realm);
      }
    }
  }
  for (const v of world.visitors) {
    const realm = world.realms.find((r) => r.id === v.realmId);
    // A trader's stay begins when the cart reaches the market stall.
    if (v.kind === 'trader' && v.until === null && v.eventUid === null && v.path.length === 0 && !v.leaving) v.until = world.tick + cfg.traderStayDays * world.config.time.ticksPerDay;
    const done = !realm || (v.eventUid !== null ? !realm.events.some((e) => e.uid === v.eventUid) : v.until !== null && world.tick >= v.until);
    if (done && !v.leaving) {
      v.leaving = true;
      if (v.kind === 'trader' && realm) delete realm.traderGear;
      v.path = routeFor(world, v, { x: v.fromX, y: v.fromY }) ?? [];
      v.moveTicks = 0;
    }
    if (v.path.length) {
      v.moveTicks += 1;
      if (v.moveTicks >= cfg.ticksPerTile) {
        const next = v.path.shift()!;
        v.x = next.x;
        v.y = next.y;
        v.moveTicks = 0;
      }
    }
  }
  world.visitors = world.visitors.filter((v) => !(v.leaving && v.path.length === 0));
}
