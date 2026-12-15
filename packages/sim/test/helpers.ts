import type { CommandResult, Realm } from '@game/shared';
import { addBuilding, addRealm, applyCommand, botTurn, createWorld, defaultConfig, hutOf, runTicks, sharesToHeadcounts, villagersOf, type BotProfile, type GameConfig, type World } from '../src/index';
import { checkUnlocks } from '../src/unlocks';

export function newWorld(seed = 42, realms = 1, tweak?: (c: GameConfig) => void): World {
  const config = defaultConfig();
  // Stand-in players never post soldiers, so prowlers scaring their workers would shift every knife-edge balance test: off here, tested in camps.test.ts.
  config.monsters.camps.meet.sight = 0;
  tweak?.(config);
  const world = createWorld(seed, config);
  for (let i = 0; i < realms; i++) addRealm(world, { owner: `player${i + 1}`, name: `Realm ${i + 1}` });
  return world;
}

/** Run whole game days, letting a stand-in player build like the CLI harness does. */
export function runDays(world: World, days: number, bot: boolean | BotProfile = true): void {
  const step = world.config.work.reassignEveryTicks;
  const profile: BotProfile = typeof bot === 'string' ? bot : 'good';
  for (let t = 0; t < days * world.config.time.ticksPerDay; t += step) {
    if (bot) for (const realm of world.realms) botTurn(world, realm, profile);
    runTicks(world, step);
  }
}

/** Switch off the M7 pressures (events, monsters, sickness, tax) for tests of other rules. */
export function calm(c: GameConfig): void {
  c.events.dailyChance = 0;
  c.monsters.densPerRealm = 0;
  c.sickness.baseChance = 0;
  c.policy.tax.coinPerVillager = c.policy.tax.coinPerVillager.map(() => 0);
}

/**
 * Old-style "priorities" for tests written before headcounts: shares are turned
 * into headcounts for the whole population (jobs not listed get nobody).
 */
export function setShares(world: World, realm: Realm, shares: Record<string, number>): CommandResult {
  const pop = villagersOf(world, realm.id).length;
  const cap: Record<string, number> = {};
  for (const j of Object.keys(shares)) cap[j] = Infinity;
  const jobs = sharesToHeadcounts(shares, pop, cap);
  return applyCommand(world, { type: 'SetWorkforce', actor: realm.owner, realmId: realm.id, jobs });
}

/** Put a finished building next to the hut (for tests that need something unlocked). */
export function giveBuilding(world: World, realm: Realm, type: string, dx = 2, dy = 2): void {
  const hut = hutOf(world, realm);
  addBuilding(world, realm.id, type, hut.x + dx, hut.y + dy, true);
  checkUnlocks(world, realm);
}
