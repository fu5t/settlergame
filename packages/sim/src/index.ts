// The simulation: pure game logic. No networking, no rendering, no clock.
export { DEFAULT_CONFIG, defaultConfig, resourceIds, jobIds, edibleIds, type GameConfig, type BuildingDef, type ResourceDef, type JobDef } from './config';
export { createWorld, addRealm, spawnVillager, addBuilding, migrateWorld, SAVE_VERSION, fullStock, serializeWorld, restoreWorld, getRealm, villagersOf, buildingsOf, housingOf, hutOf, type World, type NewRealm } from './world';
export { applyCommand, findBuildSpot, placementProblem, canAfford, missingForCost, costText } from './commands';
export { tick, runTicks } from './tick';
export { findPath } from './path';
export { botTurn, BOT_PROFILES, type BotProfile } from './bot';
export { computeStatus, updateStatuses, buildingName } from './status';
export { log } from './log';
export { seasonOf, dayNumber, storageCap, storedNourishment, dailyFoodNeed, dailyUpkeep, debtMultiplier } from './economy';
export { buyPrice, sellPrice, hasMarket, tradeable } from './market';
