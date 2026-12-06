// A very simple scripted player for headless runs and tests. It only uses
// public commands, exactly as a real player would. Not part of the game itself.
import type { BuildingType, Realm } from '@game/shared';
import { applyCommand, canAfford, findBuildSpot } from './commands';
import { buildingsOf, housingOf, villagersOf, type World } from './world';

/** Place at most one building that the realm needs and can afford. Returns what it placed. */
export function botTurn(world: World, realm: Realm): BuildingType | null {
  const all = buildingsOf(world, realm.id);
  const count = (type: BuildingType) => all.filter((b) => b.type === type).length;
  const pop = villagersOf(world, realm.id).length;
  const farmWorkers = world.config.buildings.farm.workers;
  // Enough farm slots for every villager the priorities put on food.
  const p = realm.priorities;
  const foodWorkers = Math.round((pop * p.food) / (p.food + p.wood + p.stone + p.build));
  const houseUnderway = all.some((b) => b.type === 'house' && !b.built);
  const wants: [boolean, BuildingType][] = [
    [count('woodcutter') === 0, 'woodcutter'],
    [count('farm') * farmWorkers < foodWorkers, 'farm'],
    [count('quarry') === 0, 'quarry'],
    [housingOf(world, realm.id) - pop < 4 && !houseUnderway, 'house'],
    [count('woodcutter') * 12 < pop, 'woodcutter'],
  ];
  for (const [needed, type] of wants) {
    if (!needed) continue;
    if (!canAfford(world, realm, type)) return null; // save up for the most urgent need
    const spot = findBuildSpot(world, realm, type);
    if (!spot) continue;
    const result = applyCommand(world, { type: 'PlaceBuilding', actor: realm.owner, realmId: realm.id, building: type, x: spot.x, y: spot.y });
    return result.ok ? type : null;
  }
  return null;
}
