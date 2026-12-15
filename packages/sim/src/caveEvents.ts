// Choice events down a cave expedition. When a stage is won and another lies below, a story card may
// stop the party first (content/caveEvents.ts). The choice changes the next fight, the boss, the wounds
// or the loot (stored in den.expedition.mods), then the party goes on (battle.ts). Dice use a small
// generator seeded by the world, so the village's own random stream is untouched.
import type { CaveEffect, CaveOutcome } from './configTypes';
import { dayNumber } from './economy';
import { applyEffects, openEvent } from './events';
import { log } from './log';
import { makeRng } from './rng';
import { expeditionSquads, stageStrength, tierNumber, tierOf } from './caves';
import { isFit, squadMembers, squadPower, woundSoldiers } from './squads';
import { isRanged } from './troops';
import type { Den, DenBattle, Realm } from '@game/shared';
import type { World } from './world';

function seedOf(world: World, den: Den, stage: number, extra: number): number {
  return (world.seed ^ (den.id * 7919) ^ (stage * 104729) ^ (extra * 31)) | 0;
}

/** Book a choice event before the given stage (0-based, 1 or more). Returns its uid, or null (no event: go straight on). */
export function openCaveEvent(world: World, realm: Realm, den: Den, nextStage: number): number | null {
  const tier = tierOf(world, den);
  const boss = nextStage === tier.stages - 1;
  const seen = den.expedition?.seen ?? [];
  const pool = Object.entries(world.config.events.list).filter(([id, d]) => d.cave && d.cave.tiers.includes(tierNumber(den)) && !!d.cave.boss === boss && !seen.includes(id));
  if (!pool.length) return null;
  const rng = makeRng(seedOf(world, den, nextStage, dayNumber(world)));
  const chance = world.config.monsters.caveEventChance;
  if (chance <= 0 || (!boss && rng() >= chance)) return null;
  const total = pool.reduce((a, [, d]) => a + d.weight, 0);
  let roll = rng() * total;
  let id = pool[pool.length - 1]![0];
  for (const [i, d] of pool) {
    roll -= d.weight;
    if (roll < 0) {
      id = i;
      break;
    }
  }
  if (den.expedition) den.expedition.seen = [...seen, id];
  openEvent(world, realm, id, { den: den.id, n: nextStage + 1 });
  return realm.events[realm.events.length - 1]?.uid ?? null;
}

/** Chance (0..1) that the "ok" outcome happens for the party now. */
export function caveChance(world: World, realm: Realm, den: Den, check: NonNullable<CaveEffect['check']>): number {
  const tier = tierOf(world, den);
  const squads = expeditionSquads(world, realm, den);
  const members = squads.flatMap((s) => squadMembers(world, s).filter((v) => isFit(world, v)));
  const power = squads.reduce((a, s) => a + squadPower(world, s), 0);
  const next = (den.expedition?.stage ?? 0) + 1;
  const strength = stageStrength(world, den, Math.min(next, tier.stages - 1)) * (den.expedition?.mods?.next ?? 1);
  const edge = Math.max(0, Math.min(2.5, power / Math.max(1, strength))) - 1;
  const ranged = members.length ? members.filter((v) => isRanged(world, v)).length / members.length : 0;
  const spare = members.length - tier.minSoldiers;
  const p = check.base + (check.edge ?? 0) * edge + (check.ranged ?? 0) * ranged + (check.spare ?? 0) * spare;
  return Math.max(0.05, Math.min(0.95, p));
}

/** A cave choice was made (called while the event's effects apply): roll the check, change the expedition, let the battle go on. */
export function applyCaveChoice(world: World, realm: Realm, def: Parameters<typeof applyEffects>[2], cave: CaveEffect, denId: number | undefined): void {
  const den = world.dens.find((d) => d.id === denId);
  const b = (world.battles ?? []).find((x: DenBattle) => x.denId === denId && x.pause);
  if (!den || !den.expedition) return;
  const uid = b?.pause?.uid ?? 0;
  let out: CaveOutcome = cave.ok;
  if (cave.check && cave.bad) {
    const rng = makeRng(seedOf(world, den, den.expedition.stage, uid));
    if (rng() >= caveChance(world, realm, den, cave.check)) out = cave.bad;
  }
  const mods = (den.expedition.mods ??= {});
  if (out.next) mods.next = (mods.next ?? 1) * out.next;
  if (out.boss) mods.boss = (mods.boss ?? 1) * out.boss;
  if (out.skip) mods.skip = true;
  if (out.loot) mods.loot = (mods.loot ?? 1) * out.loot;
  if (out.relics) mods.relics = (mods.relics ?? 0) + out.relics;
  let hurt = '';
  if (out.wounds) {
    const members = expeditionSquads(world, realm, den).flatMap((s) => squadMembers(world, s).filter((v) => isFit(world, v)));
    const loss = out.wounds * members.reduce((a, v) => a + v.hp, 0);
    const dead = woundSoldiers(world, realm, members, loss, true);
    hurt = dead ? ` ${dead} did not come back.` : ' Some are hurt.';
  }
  if (out.effects) applyEffects(world, realm, def, out.effects);
  log(world, realm.id, 'squad', `Down in the cave: ${out.text}${hurt}`, { x: den.x, y: den.y, denId: den.id });
  if (b?.pause) b.pause.done = true;
}
