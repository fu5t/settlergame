// THE ONE PLACE FOR TUNABLE NUMBERS.
// Every balance value in the game lives here. These are starting guesses from
// the project brief, not final values. More are added as milestones need them.

export const DEFAULT_CONFIG = {
  time: {
    /** Simulation ticks per real second at 1x game speed. */
    ticksPerSecond: 10,
    /** Ticks in one game day (600 ticks = 1 real minute at 1x). */
    ticksPerDay: 600,
  },
  map: {
    width: 64,
    height: 64,
    tileSizePx: 16,
  },
  start: {
    villagers: 20,
    food: 40,
    wood: 30,
    stone: 10,
  },
} as const;

export type GameConfig = typeof DEFAULT_CONFIG;
