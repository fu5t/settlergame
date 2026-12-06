// The simulation: pure game logic. No networking, no rendering, no clock.
export { DEFAULT_CONFIG, defaultConfig, type GameConfig } from './config';
export { createWorld, addRealm, spawnVillager, addBuilding, migrateWorld, SAVE_VERSION, serializeWorld, restoreWorld, getRealm, villagersOf, buildingsOf, housingOf, hutOf, type World, type NewRealm } from './world';
export { applyCommand, findBuildSpot, placementProblem, canAfford } from './commands';
export { tick, runTicks } from './tick';
export { findPath } from './path';
export { botTurn } from './bot';
export { computeStatus, updateStatuses, buildingName } from './status';
export { log } from './log';
