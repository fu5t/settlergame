// Seeded random numbers (mulberry32). The state lives in the world, so saving
// and restoring the world also restores the random sequence exactly.
import type { WorldState } from '@game/shared';

/** Advance a mulberry32 state. Returns [value in 0..1, next state]. */
export function nextRandom(state: number): [number, number] {
  const s = (state + 0x6d2b79f5) | 0;
  let t = s;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return [value, s];
}

/** A random number in 0..1 drawn from (and advancing) the world's RNG. */
export function random(world: WorldState): number {
  const [value, next] = nextRandom(world.rngState);
  world.rngState = next;
  return value;
}

/** A random integer in [min, max] inclusive. */
export function randomInt(world: WorldState, min: number, max: number): number {
  return min + Math.floor(random(world) * (max - min + 1));
}

/** A small standalone generator, for map generation before the world exists. */
export function makeRng(seed: number): () => number {
  let state = seed | 0;
  return () => {
    const [value, next] = nextRandom(state);
    state = next;
    return value;
  };
}
