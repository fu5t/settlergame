// Player commands: validate, then apply. The sim never trusts the caller.
import { launchExpedition } from './caves';
import { allianceAction } from './alliance';
import { commandShapeProblem } from './commandShape';
import { hamletAction } from './hamlets';
import { Terrain, type StewardRules, type BuildingType, type Command, type CommandResult, type Realm, type Tile } from '@game/shared';
import { log } from './log';
import { markClear } from './forest';
import { distance, hasTerrainNear, inBounds, isShore, isWalkable, terrainAt, tilesWithin } from './map';
import { chooseEvent } from './events';
import { marketMove, sendCaravan, trade } from './market';
import { cancelBuyRequest, postBuyRequest } from './tradebuy';
import { orderAct, traderDeal } from './tradeorders';
import { schemeAction } from './schemes';
import { dealWithDen } from './monsters';
import { campOption } from './campOptions';
import { orderSquad, setFormation } from './squads';
import { setStance, useMove } from './stances';
import { troopsAction } from './troops';
import { validPolicy } from './unrest';
import { isUnlocked } from './unlocks';
import { setWorkforce } from './workforce';
import { setLaw } from './laws';
import { buildWork, holdFestival, cast, setStudy, upgradeBuilding, upgradeHall } from './growth';
import { checkUnlocks } from './unlocks';
import { addBuilding, covers, footprint, footprintAt, getRealm, hutOf, type World } from './world';
import { doorsReachable, tileCosts } from './roads';
import { proposeVillagePeace } from './villagepeace';

/** A player's display name for "ordered by" lines (realm owners are named after their realm). */
function playerName(world: World, actor: string): string {
  return world.realms.find((r) => r.owner === actor)?.name ?? actor;
}

const fail = (error: string): CommandResult => ({ ok: false, error });

/** Who may act in a realm. Only the owner for now (delegation comes later). */
function canAct(realm: Realm, actor: string): boolean {
  return realm.owner === actor;
}

export function applyCommand(world: World, command: Command): CommandResult {
  const shape = commandShapeProblem(command);
  if (shape) return fail(shape);
  const realm = getRealm(world, command.realmId);
  if (!realm) return fail('No such realm.');
  if (!canAct(realm, command.actor)) return fail('You cannot act in this realm.');
  switch (command.type) {
    case 'PlaceBuilding':
      return placeBuilding(world, realm, command.building, command.x, command.y);
    case 'Demolish': {
      const b = world.buildings.find((x) => x.id === command.buildingId);
      if (!b || b.realmId !== realm.id) return fail('That is not yours.');
      if (b.type === 'hut') return fail('The hut is the heart of the village: it cannot be pulled down.');
      world.buildings = world.buildings.filter((x) => x !== b);
      for (const v of world.villagers) if (v.job?.buildingId === b.id) v.job = null;
      if (b.type !== 'road') log(world, realm.id, 'placed', `${world.config.buildings[b.type]?.name ?? b.type} pulled down.`, { x: b.x, y: b.y });
      return { ok: true };
    }
    case 'SetWorkforce': {
      const error = setWorkforce(world, realm, command.jobs, command.autoAssign);
      return error ? fail(error) : { ok: true };
    }
    case 'SetLaw': {
      const error = setLaw(world, realm, command.law, command.on);
      if (!error) log(world, realm.id, 'unrest', `${world.config.laws.defs[command.law]!.name} ${command.on ? 'is now law' : 'is repealed'}.`);
      return error ? fail(error) : { ok: true };
    }
    case 'SquadOrder': {
      const error = orderSquad(world, realm, command.squadId, command.order, playerName(world, command.actor));
      return error ? fail(error) : { ok: true };
    }
    case 'SquadFormation': {
      const error = setFormation(world, realm, command.squadId, command.formation);
      return error ? fail(error) : { ok: true };
    }
    case 'SquadStance': {
      const error = setStance(world, realm, command.squadId, command.stance, playerName(world, command.actor));
      return error ? fail(error) : { ok: true };
    }
    case 'SquadMove': {
      const error = useMove(world, realm, command.squadId, command.move);
      return error ? fail(error) : { ok: true };
    }
    case 'Trade': {
      const error = trade(world, realm, command.resource, command.amount);
      return error ? fail(error) : { ok: true };
    }
    case 'SetPolicy': {
      if (!validPolicy(world, command.policy)) return fail(`Each policy must be a level from 0 to ${world.config.policy.levels.length - 1}.`);
      const changed = (['tax', 'rations', 'workHours'] as const).filter((k) => realm.policy[k] !== command.policy[k]);
      realm.policy = { tax: command.policy.tax, rations: command.policy.rations, workHours: command.policy.workHours };
      const names = { tax: 'Tax rate', rations: 'Rations', workHours: 'Work hours' };
      for (const k of changed) log(world, realm.id, 'unrest', `${names[k]} set to ${world.config.policy.levels[realm.policy[k]]!.toLowerCase()}.`);
      return { ok: true };
    }
    case 'ChooseEvent': {
      const error = chooseEvent(world, realm, command.uid, command.option);
      return error ? fail(error) : { ok: true };
    }
    case 'Growth': {
      let error: string | null = 'Unknown action.';
      if (command.action === 'hall') {
        error = upgradeHall(world, realm);
        if (!error) checkUnlocks(world, realm);
      } else if (command.action === 'upgrade') error = upgradeBuilding(world, realm, world.buildings.find((b) => b.id === command.buildingId));
      else if (command.action === 'study') error = setStudy(world, realm, command.id ?? '');
      else if (command.action === 'cast') error = cast(world, realm, command.id ?? '');
      else if (command.action === 'festival') error = holdFestival(world, realm);
      else if (command.action === 'work') error = buildWork(world, realm, command.id ?? '');
      else if (command.action === 'stewardRules') {
        const r = command.rules ?? {};
        const out: StewardRules = {};
        for (const k of ['build', 'jobs', 'trade', 'events', 'soldiers', 'policy', 'growth', 'neighbours'] as const) if (typeof r[k] === 'boolean') out[k] = r[k];
        if (Array.isArray(r.only)) out.only = r.only.filter((t) => typeof t === 'string' && world.config.buildings[t]?.placeable).slice(0, 60);
        if (typeof r.keepCoin === 'number' && Number.isFinite(r.keepCoin)) out.keepCoin = Math.max(0, Math.min(100000, Math.round(r.keepCoin)));
        if (typeof r.maxTax === 'number' && Number.isFinite(r.maxTax)) out.maxTax = Math.max(0, Math.min(4, Math.round(r.maxTax)));
        realm.stewardRules = out;
        error = null;
      } else if (command.action === 'steward') {
        const mode = command.id;
        if (mode !== 'off' && mode !== 'away' && mode !== 'always') error = 'Pick off, away or always.';
        else {
          error = null;
          realm.steward = mode;
          log(world, realm.id, 'info', mode === 'off' ? 'You dismissed the steward: the village waits for your orders.' : mode === 'away' ? 'A steward will run the village whenever you are away.' : 'A steward now runs the village day to day. You can still give any order yourself.');
        }
      }
      return error ? fail(error) : { ok: true };
    }
    case 'Caravan': {
      const error = sendCaravan(world, realm, command.resource, Number(command.amount), command.dest, !!command.guard);
      return error ? fail(error) : { ok: true };
    }
    case 'MarketMove': {
      const error = marketMove(world, realm, command.resource, Number(command.amount));
      return error ? fail(error) : { ok: true };
    }
    case 'BuyRequest': {
      const error = postBuyRequest(world, realm, command.resource, Number(command.amount), Number(command.maxPrice), Number(command.days), typeof command.dest === 'string' ? command.dest : '', !!command.guard);
      return error ? fail(error) : { ok: true };
    }
    case 'BuyCancel': {
      const error = cancelBuyRequest(world, realm, Number(command.id));
      return error ? fail(error) : { ok: true };
    }
    case 'OrderAct': {
      const error = orderAct(world, realm, Number(command.orderId), command.action);
      return error ? fail(error) : { ok: true };
    }
    case 'TraderDeal': {
      const error = traderDeal(world, realm, Number(command.traderId), command.resource, Number(command.amount));
      return error ? fail(error) : { ok: true };
    }
    case 'Give': {
      const to = world.realms.find((r) => r.id === command.to);
      const amount = Math.floor(Number(command.amount));
      const res = world.config.resources[command.resource];
      if (!to || to.id === realm.id) return fail('Pick another village.');
      if (!res || command.resource === 'mana' || command.resource === 'lore') return fail('That cannot be sent.');
      if (!(amount >= 1)) return fail('Pick an amount.');
      if ((realm.stock[command.resource] ?? 0) < amount) return fail(`You have only ${Math.floor(realm.stock[command.resource] ?? 0)} ${res.name.toLowerCase()}.`);
      realm.stock[command.resource] = (realm.stock[command.resource] ?? 0) - amount;
      to.stock[command.resource] = (to.stock[command.resource] ?? 0) + amount;
      log(world, realm.id, 'trade', `You sent ${amount} ${res.name.toLowerCase()} to ${to.name}.`);
      realm.flags.reached_out ??= 0;
      log(world, to.id, 'trade', `${realm.name} sent you ${amount} ${res.name.toLowerCase()}.`);
      return { ok: true };
    }
    case 'Alliance': {
      const error = allianceAction(world, realm, command.to, command.action);
      return error ? fail(error) : { ok: true };
    }
    case 'PeaceDeal': {
      const error = proposeVillagePeace(world, realm, command.to, { coin: Number(command.coin) || 0, takeover: command.takeover === true, reparations: command.reparations === true, humiliate: command.humiliate === true, embargo: command.embargo === true, pact: command.pact === true, give: command.give });
      return error ? fail(error) : { ok: true };
    }
    case 'Scheme': {
      const error = schemeAction(world, realm, command.to, command.kind);
      return error ? fail(error) : { ok: true };
    }
    case 'Hamlet': {
      const error = hamletAction(world, realm, command.hamletId, command.action);
      return error ? fail(error) : { ok: true };
    }
    case 'Troops': {
      const error = troopsAction(world, realm, command);
      return error ? fail(error) : { ok: true };
    }
    case 'CampOption': {
      const error = campOption(world, realm, command.denId, command.option, playerName(world, command.actor));
      return error ? fail(error) : { ok: true };
    }
    case 'MarkClear': {
      const error = markClear(world, realm, command.x, command.y, command.w ?? 1, command.h ?? 1, command.on);
      return error ? fail(error) : { ok: true };
    }
    case 'ClearDen': {
      if (command.mode !== undefined && command.mode !== 'drive' && command.mode !== 'expedition') return fail('Unknown den order.');
      const by = playerName(world, command.actor);
      const error = command.mode === 'expedition' ? launchExpedition(world, realm, command.denId, by) : dealWithDen(world, realm, command.denId, by);
      return error ? fail(error) : { ok: true };
    }
    default:
      return fail('Unknown command.');
  }
}

/** Can this building go on this tile? (Ignores cost.) Returns an error message or null. */
export function placementProblem(world: World, realm: Realm, type: BuildingType, x: number, y: number): string | null {
  const lax = autoSpot.get(world) === `${realm.id}:${type}:${x},${y}`;
  return placementProblemAt(world, realm, type, x, y, lax ? 0 : (world.config.placement.gap ?? 0));
}

/** Same, with the free-tile gap between big buildings given (the computer's auto-builder tries a gap first, then none). */
function placementProblemAt(world: World, realm: Realm, type: BuildingType, x: number, y: number, gap: number): string | null {
  const config = world.config;
  const def = config.buildings[type];
  if (!def || !def.placeable) return 'That building cannot be placed.';
  if (!isUnlocked(world, realm, type)) return `Build a ${def.requires.map((r) => config.buildings[r]?.name ?? r).join(' or ')} first.`;
  if (!Number.isInteger(x) || !Number.isInteger(y) || !inBounds(world, x, y)) return 'That tile is off the map.';
  const f = footprintAt(x, y, def.size ?? 1);
  const tiles: Tile[] = [];
  for (let ty = f.y0; ty < f.y0 + f.s; ty++) for (let tx = f.x0; tx < f.x0 + f.s; tx++) tiles.push({ x: tx, y: ty });
  if (tiles.some((t) => !inBounds(world, t.x, t.y))) return 'That is off the map.';
  if (tiles.some((t) => terrainAt(world, t.x, t.y) !== Terrain.Grass)) return f.s > 1 ? `Needs ${f.s} by ${f.s} tiles of open grass.` : 'Buildings go on grass.';
  if (tiles.some((t) => world.buildings.some((b) => covers(b, t.x, t.y)))) return 'Something is already built there.';
  if (gap > 0 && f.s > 1) {
    for (const o of world.buildings) {
      if (o.type === 'road' || (o.size ?? 1) < 2) continue;
      const g = footprint(o);
      if (f.x0 < g.x0 + g.s + gap && g.x0 < f.x0 + f.s + gap && f.y0 < g.y0 + g.s + gap && g.y0 < f.y0 + f.s + gap) return 'Leave a free tile between big buildings, so there is room for a lane.';
    }
  }
  if (distance(hutOf(world, realm), { x, y }) > config.placement.maxDistanceFromHut) return 'Too far from your hut.';
  const radius = config.placement.nearbyRadius;
  if (def.needsNearby === 'forest' && !hasTerrainNear(world, x, y, radius, Terrain.Forest)) return 'Must be near forest.';
  if (def.needsNearby === 'rock' && !hasTerrainNear(world, x, y, radius, Terrain.Rock)) return 'Must be near rock.';
  if (def.needsNearby === 'water' && !tiles.some((t) => isShore(world, t.x, t.y))) return 'Must be right next to water.';
  if (config.roads.solidBuildings && f.s > 1 && !keepsDoorsOpen(world, tiles, { x, y })) return 'That would wall in a door: leave a way through.';
  return null;
}

/** With solid buildings: would the new building cut any ground off, or have a door that opens onto nothing?
 * Walk round the ring of tiles just outside it: if the open tiles form one stretch, nothing is cut off;
 * if they form several, those stretches must still reach each other the long way round. */
function keepsDoorsOpen(world: World, tiles: Tile[], door: Tile): boolean {
  const costs = tileCosts(world);
  const f = footprintAt(door.x, door.y, Math.round(Math.sqrt(tiles.length)));
  const ring: Tile[] = [];
  for (let x = f.x0 - 1; x <= f.x0 + f.s; x++) ring.push({ x, y: f.y0 - 1 });
  for (let y = f.y0; y <= f.y0 + f.s; y++) ring.push({ x: f.x0 + f.s, y });
  for (let x = f.x0 + f.s - 1; x >= f.x0 - 1; x--) ring.push({ x, y: f.y0 + f.s });
  for (let y = f.y0 + f.s - 1; y >= f.y0; y--) ring.push({ x: f.x0 - 1, y });
  const open = ring.map((t) => inBounds(world, t.x, t.y) && isWalkable(world, t.x, t.y) && costs[t.y * world.width + t.x]! < Infinity);
  // The door must open onto open ground.
  const touches = (t: Tile) => Math.abs(t.x - door.x) + Math.abs(t.y - door.y) === 1;
  if (!ring.some((t, i) => open[i] && touches(t))) return false;
  // One representative tile per stretch of open ring.
  const reps: Tile[] = [];
  for (let i = 0; i < ring.length; i++) if (open[i] && !open[(i - 1 + ring.length) % ring.length]) reps.push(ring[i]!);
  if (reps.length <= 1) return true;
  const blocked = new Set(tiles.map((t) => t.y * world.width + t.x));
  return doorsReachable(world, reps[0]!, reps.slice(1), blocked);
}

export function missingForCost(world: World, realm: Realm, type: BuildingType): string[] {
  const cost = world.config.buildings[type]?.cost ?? {};
  return Object.entries(cost)
    .filter(([r, n]) => (realm.stock[r] ?? 0) < n)
    .map(([r, n]) => `${Math.ceil(n - (realm.stock[r] ?? 0))} ${world.config.resources[r]?.name.toLowerCase() ?? r}`);
}

export function canAfford(world: World, realm: Realm, type: BuildingType): boolean {
  return missingForCost(world, realm, type).length === 0;
}

export function costText(world: World, type: BuildingType): string {
  return Object.entries(world.config.buildings[type]?.cost ?? {})
    .filter(([, n]) => n > 0)
    .map(([r, n]) => `${n} ${world.config.resources[r]?.name.toLowerCase() ?? r}`)
    .join(', ');
}

function placeBuilding(world: World, realm: Realm, type: BuildingType, x: number, y: number): CommandResult {
  const problem = placementProblem(world, realm, type, x, y);
  if (problem) return fail(problem);
  const missing = missingForCost(world, realm, type);
  if (missing.length) return fail(`Not enough resources: need ${missing.join(', ')} more.`);
  const def = world.config.buildings[type]!;
  // Cost is paid when the site is placed, so a queued site can always be finished.
  for (const [r, n] of Object.entries(def.cost)) realm.stock[r] = (realm.stock[r] ?? 0) - n;
  const site = addBuilding(world, realm.id, type, x, y, false);
  const paid = costText(world, type);
  if (type !== 'road') log(world, realm.id, 'placed', `${def.name} site placed${paid ? ` (paid ${paid})` : ''}.`, { x, y, buildingId: site.id });
  return { ok: true };
}

/**
 * The nearest valid tile for a building, at least 2 tiles from the hut.
 * Used by the stand-in players, and later by Steward standing orders.
 */
/** A spot the computer's auto-builder picked (it may touch a neighbour): the place command accepts it. */
const autoSpot = new WeakMap<World, string>();

export function findBuildSpot(world: World, realm: Realm, type: BuildingType): Tile | null {
  const hut = hutOf(world, realm);
  const tiles = tilesWithin(world, hut.x, hut.y, world.config.placement.maxDistanceFromHut)
    .filter((t) => distance(t, hut) >= 3)
    .sort((a, b) => distance(a, hut) - distance(b, hut));
  // The computer's builders keep the old tight layout (balance is tuned on it); only a player's own clicks need the gap.
  const ok = (t: Tile) => placementProblemAt(world, realm, type, t.x, t.y, 0) === null;
  const okTight = ok;
  // With solid buildings, leave a lane round each new building when there is room, so the village stays walkable.
  if (world.config.roads.solidBuildings && world.config.roads.villagersCutThrough === false) {
    const size = world.config.buildings[type]?.size ?? 1;
    const lane = tiles.find((t) => hasLane(world, t, size) && ok(t));
    if (lane) {
      autoSpot.set(world, `${realm.id}:${type}:${lane.x},${lane.y}`);
      return lane;
    }
  }
  const tight = tiles.find(okTight);
  if (tight) autoSpot.set(world, `${realm.id}:${type}:${tight.x},${tight.y}`);
  return tight ?? null;
}

/** Is there a free tile all round this footprint (no other building touching it)? */
function hasLane(world: World, door: Tile, size: number): boolean {
  const f = footprintAt(door.x, door.y, size);
  for (let y = f.y0 - 1; y <= f.y0 + f.s; y++) {
    for (let x = f.x0 - 1; x <= f.x0 + f.s; x++) {
      if (world.buildings.some((b) => b.type !== 'road' && covers(b, x, y))) return false;
    }
  }
  return true;
}
