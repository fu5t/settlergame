// The simulation: pure game logic. No networking, no rendering, no clock.
export { DEFAULT_CONFIG, defaultConfig, resourceIds, jobIds, edibleIds, isFlammable, type GameConfig, type BuildingDef, type ResourceDef, type JobDef, type EventDef, type EventOption, type PeopleDef } from './config';
export { averageOf, cohesion, mixText, peopleDef, peopleLearning, peopleMix, strangersUnrest } from './peoples';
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
export { createDens, raid, launchRaid, dealWithDen, defenceOf, defenceAt, raidStrength, denStrength, denName, denLabel, monstersName, threatLevel, soldiersNeeded, raidTarget, guardsOnDuty, damageBuilding, discoverDens, discoverDen, directionFrom, updateMonsters } from './monsters';
export { isSoldier, squadMembers, squadPower, soldierPower, isFit, postOf, syncSquads, orderSquad, freeSquad, updateSquads } from './squads';
export { groupOfJob, groupName, proficiency, efficiency, currentCounts, groupTotal, lockDaysLeft, moveCost, validateJobs, sharesToHeadcounts, pickLeast, stuckWorkers, groupIds, nextFromIdle, lastJob } from './workforce';
export { isUnlocked, unlockedBuildings, unlockedGroups, unlockedJobs, unlockedAll } from './unlocks';
// Grand campaign.
export { DEFAULT_GRAND, defaultGrandConfig, TERRAIN_ORDER, type GrandConfig } from './grand/config';
export { calendar, cfgOf, charOf, createGrandWorld, devOf, nationOf, provincesOf, restoreGrand, serializeGrand, ageOf, GRAND_VERSION } from './grand/world';
export { neighboursOf, relationOf } from './grand/nations';
export { grandTick, runGrandDays } from './grand/tick';
export { applyGrandCommand } from './grand/commands';
export { playerChar, spawnPlayer, petitionProblem, freeProvinceFor, crownStrength, factionPower, lairStrength, rankTier } from './grand/player';
export { buildCost, buildProblem, decisionProblem, decisionCooldown, developCost } from './grand/actions';
export { nationMods, mod as gmod, type Mods } from './grand/mods';
export { controlOf, hopsFromCapital, knowledgeCost, knowledgeGain, provinceIncome } from './grand/economy';
