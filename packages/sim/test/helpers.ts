import { addRealm, botTurn, createWorld, defaultConfig, runTicks, type BotProfile, type GameConfig, type World } from '../src/index';

export function newWorld(seed = 42, realms = 1, tweak?: (c: GameConfig) => void): World {
  const config = defaultConfig();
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
