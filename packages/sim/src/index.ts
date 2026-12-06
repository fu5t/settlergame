// The simulation: pure game logic. No networking, no rendering, no clock.
export { DEFAULT_CONFIG, defaultConfig, resourceIds, jobIds, edibleIds, isFlammable, type GameConfig, type BuildingDef, type ResourceDef, type JobDef, type EventDef, type EventOption } from './config';
export { createWorld, addRealm, spawnVillager, addBuilding, migrateWorld, SAVE_VERSION, fullStock, serializeWorld, restoreWorld, getRealm, villagersOf, buildingsOf, housingOf, hutOf, type World, type NewRealm } from './world';
export { applyCommand, findBuildSpot, placementProblem, canAfford, missingForCost, costText } from './commands';
export { tick, runTicks } from './tick';
export { findPath } from './path';
export { botTurn, BOT_PROFILES, type BotProfile } from './bot';
export { computeStatus, updateStatuses, buildingName } from './status';
export { log } from './log';
export { seasonOf, dayNumber, storageCap, storedNourishment, dailyFoodNeed, dailyUpkeep, debtMultiplier } from './economy';
export { buyPrice, sellPrice, hasMarket, tradeable } from './market';
export { unrestCauses, topCauses, unrestMultiplier, workHoursMultiplier, rationMultiplier, taxPerVillager, activeFlags } from './unrest';
export { sicknessRisk, treatCapacity } from './sickness';
export { canTrigger, openEvent, chooseEvent, safeOption, missingForOption, eventDef, applyEffects, resolveOverdue } from './events';
export { createDens, raid, clearDen, defenceOf, raidStrength, denStrength, denName, guardsOnDuty, damageBuilding, discoverDens } from './monsters';
