// Cave expeditions: going down into a monster den to clear it for good.
// Every den has a tier (lair, cave, deep warren). An expedition costs supplies, takes every free
// squad, and fights its way down the cave one stage at a time in a live battle (battle.ts):
// each stage is stronger than the one above, the last holds the cave's boss. Win them all and the
// den is gone for good: loot, a site that yields every day, and from the deepest caves a relic
// that makes soldiers stronger. Lose, and the stages you took stay taken for a while before the
// monsters creep back up. Deterministic: plain arithmetic on config numbers, no dice.
import type { Den, DenBattle, Foe, Realm, Squad } from '@game/shared';
import type { CaveTier } from './configTypes';
import { addStock, dayNumber, eat, storedNourishment } from './economy';
import { log } from './log';
import { distance, tilesWithin } from './map';
import { openCaveEvent } from './caveEvents';
import { denLabel, denName, dropsText, fitsTerrain } from './monsters';
import { makeRng } from './rng';
import { freeSquad, isFit, orderSquad, squadMembers, squadPower } from './squads';
import { gainXp } from './troops';
import { getRealm, hutOf, type World } from './world';

export function tierNumber(den: Den): number {
  return Math.max(1, Math.round(den.tier ?? 1));
}

export function tierOf(world: World, den: Den): CaveTier {
  const tiers = world.config.monsters.tiers;
  return tiers[Math.min(tiers.length, tierNumber(den)) - 1]!;
}

export function isCleared(den: Den): boolean {
  return !!den.cleared;
}

/** Strength of one stage of an expedition (0 = the mouth of the cave). */
export function stageStrength(world: World, den: Den, stage: number): number {
  const m = world.config.monsters;
  const tier = tierOf(world, den);
  const threat = Math.max(den.threat, tier.minThreat);
  return (m.denBase + threat * m.denPerThreat) * tier.strength * (1 + stage * tier.stageGrowth);
}

/** Squads that would go: every free squad, plus any already sent at this den. */
export function expeditionSquads(world: World, realm: Realm, den: Den): Squad[] {
  return realm.squads.filter(
    (s) =>
      squadMembers(world, s).some((v) => isFit(world, v)) &&
      (s.routUntil ?? -1) <= world.tick &&
      ((s.order.kind === 'attack' && s.order.denId === den.id) || (s.state !== 'fighting' && s.order.kind !== 'attack')),
  );
}

export interface ExpeditionPlan {
  tier: CaveTier;
  tierNo: number;
  /** Stage the expedition starts at (stages already taken are skipped). */
  from: number;
  stages: { strength: number; boss: boolean }[];
  soldiers: number;
  power: number;
  supplies: Record<string, number>;
  /** Why it cannot set out now (null = it can). */
  error: string | null;
}

/** Everything the expedition pop-up shows, and the same checks the command runs. */
export function expeditionPlan(world: World, realm: Realm, den: Den): ExpeditionPlan {
  const tier = tierOf(world, den);
  const from = Math.min(tier.stages - 1, den.depth ?? 0);
  const stages = Array.from({ length: tier.stages }, (_, i) => ({ strength: stageStrength(world, den, i), boss: i === tier.stages - 1 }));
  const squads = expeditionSquads(world, realm, den);
  const soldiers = squads.reduce((a, s) => a + squadMembers(world, s).filter((v) => isFit(world, v)).length, 0);
  const power = squads.reduce((a, s) => a + squadPower(world, s), 0);
  let error: string | null = null;
  if (den.cleared) error = `It is cleared for good: it is now your ${den.cleared.site}.`;
  else if (den.realmId !== realm.id) error = 'That den preys on another village.';
  else if (!den.discoveredBy.includes(realm.id)) error = 'You do not know of that den.';
  else if (den.expedition) error = 'An expedition is already under way there.';
  else if ((world.battles ?? []).some((b) => b.denId === den.id && (b.kind ?? 'den') === 'den')) error = 'Your soldiers are already fighting there: finish that fight first.';
  else if (soldiers < tier.minSoldiers) error = `A ${tier.name.toLowerCase()} needs at least ${tier.minSoldiers} fit soldiers in free squads (you have ${soldiers}).`;
  else {
    const missing = Object.entries(tier.supplies)
      .filter(([r, n]) => (r === 'food' ? storedNourishment(world, realm) : (realm.stock[r] ?? 0)) < n)
      .map(([r, n]) => `${n} ${r === 'food' ? 'food' : (world.config.resources[r]?.name.toLowerCase() ?? r)}`);
    if (missing.length) error = `Not enough supplies: it needs ${missing.join(', ')}.`;
  }
  return { tier, tierNo: tierNumber(den), from, stages, soldiers, power, supplies: tier.supplies, error };
}

/** Pay the supplies and send every free squad down the cave. Returns an error or null. */
export function launchExpedition(world: World, realm: Realm, denId: number, by: string): string | null {
  const den = world.dens.find((d) => d.id === denId);
  if (!den) return 'You do not know of that den.';
  const plan = expeditionPlan(world, realm, den);
  if (plan.error) return plan.error;
  for (const [r, n] of Object.entries(plan.supplies)) {
    if (r === 'food') eat(world, realm, n);
    else realm.stock[r] = Math.max(0, (realm.stock[r] ?? 0) - n);
  }
  den.expedition = { realmId: realm.id, stage: plan.from, day: dayNumber(world) };
  const sent: string[] = [];
  for (let squad = freeSquad(world, realm, den); squad; squad = freeSquad(world, realm, den)) {
    if (orderSquad(world, realm, squad.id, { kind: 'attack', denId: den.id }, by)) break;
    sent.push(squad.name);
  }
  const total = plan.stages.slice(plan.from).reduce((a, s) => a + s.strength, 0);
  log(world, realm.id, 'squad', `Expedition into ${denLabel(world, den)} (${plan.tier.name.toLowerCase()}, ${plan.tier.stages - plan.from} stage${plan.tier.stages - plan.from === 1 ? '' : 's'} to go${by ? `, ordered by ${by}` : ''}): ${sent.length ? sent.join(', ') : 'the squads already there'} set out with the supplies. Your power ${plan.power.toFixed(0)} against ${total.toFixed(0)} in all, one stage at a time; wounds carry over between stages.`, { x: den.x, y: den.y, denId: den.id });
  return null;
}

function foeAt(world: World, kind: string, t: { x: number; y: number }, power: number, facing: number, boss: boolean): Foe {
  return { id: world.nextId++, kind, x: t.x, y: t.y, path: [], moveTicks: 0, hp: power, maxHp: power, power, target: null, facing, morale: 1, ...(boss ? { boss: true } : {}) };
}

/** Fill a battle with the monsters of its stage, around the cave mouth. */
export function spawnStage(world: World, b: DenBattle, den: Den, spots: (n: number) => { x: number; y: number }[], face: number): void {
  const cfg = world.config.squads.battle;
  const tier = tierOf(world, den);
  const stage = b.stage ?? 0;
  const mods = den.expedition?.mods;
  const boss = stage === tier.stages - 1;
  const strength = stageStrength(world, den, stage) * (mods?.next ?? 1) * (boss ? (mods?.boss ?? 1) : 1);
  if (mods) delete mods.next;
  const bossPower = boss ? strength * tier.bossShare : 0;
  const rest = strength - bossPower;
  const n = Math.max(boss ? 1 : 2, Math.min(cfg.maxFoes - (boss ? 1 : 0), Math.round(rest / cfg.foePower)));
  const places = spots(n + (boss ? 1 : 0));
  const foes: Foe[] = [];
  if (boss) foes.push(foeAt(world, den.kind, places[0] ?? den, bossPower, face, true));
  for (let i = 0; i < n; i++) foes.push(foeAt(world, den.kind, places[(boss ? 1 : 0) + i] ?? den, rest / n, face, false));
  b.foes = foes;
  b.total = foes.length;
  b.stages = tier.stages;
  b.lastContact = world.tick;
}

/** A stage is won: go deeper (returns true: the battle goes on) or, at the bottom, clear the cave for good. */
export function expeditionStageWon(world: World, realm: Realm, b: DenBattle, den: Den, spots: (n: number) => { x: number; y: number }[], face: number): boolean {
  const tier = tierOf(world, den);
  const stage = b.stage ?? 0;
  den.depth = stage + 1;
  if (stage + 1 < tier.stages) {
    for (const s of realm.squads) if (s.order.kind === 'attack' && s.order.denId === den.id) gainXp(world, squadMembers(world, s).filter((v) => isFit(world, v)), world.config.troops.xpForWin);
    const uid = openCaveEvent(world, realm, den, stage + 1);
    if (uid !== null) {
      b.foes = [];
      b.pause = { uid };
      b.lastContact = world.tick;
      log(world, realm.id, 'squad', `Stage ${stage + 1} of ${denLabel(world, den)} taken. The party stops: something lies ahead and needs a decision.`, { x: den.x, y: den.y, denId: den.id });
      return true;
    }
    enterNextStage(world, realm, b, den, spots, face);
    return true;
  }
  clearForGood(world, realm, den);
  return false;
}

/** Go on down: the next stage's monsters come out (after a cave choice, with its changes). */
export function enterNextStage(world: World, realm: Realm, b: DenBattle, den: Den, spots: (n: number) => { x: number; y: number }[], face: number): void {
  const tier = tierOf(world, den);
  const mods = den.expedition?.mods;
  let next = (b.stage ?? 0) + 1;
  let skipped = false;
  if (mods?.skip && next < tier.stages - 1) {
    next++;
    skipped = true;
  }
  if (mods) delete mods.skip;
  den.depth = next;
  b.stage = next;
  if (den.expedition) den.expedition.stage = next;
  spawnStage(world, b, den, spots, face);
  const last = next === tier.stages - 1;
  const kind = world.config.monsters.kinds[den.kind];
  log(world, realm.id, 'squad', `${skipped ? 'A hidden way takes you past a whole stage. ' : `Stage ${next} of ${denLabel(world, den)} taken. `}Deeper in, ${last ? `${kind?.boss ?? 'the master of the cave'} rises with ${b.foes.length - 1} more` : `${b.foes.length} stronger ${kind?.monsters.toLowerCase() ?? 'monsters'}`} (strength ${stageStrength(world, den, next).toFixed(0)}). Pull back now to keep what you took.`, { x: den.x, y: den.y, denId: den.id });
}

/** The bottom of the cave is taken: the den is gone for good. */
export function clearForGood(world: World, realm: Realm, den: Den): void {
  const m = world.config.monsters;
  const tier = tierOf(world, den);
  const kind = m.kinds[den.kind];
  const day = dayNumber(world);
  const mods = den.expedition?.mods;
  const total = Array.from({ length: tier.stages }, (_, i) => stageStrength(world, den, i)).reduce((a, s) => a + s, 0);
  const drops = dropsText(world, realm, den, total);
  const got: string[] = [];
  for (const [r, n] of Object.entries(tier.loot)) {
    const added = Math.round(addStock(world, realm, r, n * (mods?.loot ?? 1)));
    if (added > 0) got.push(`${added} ${world.config.resources[r]?.name.toLowerCase() ?? r}`);
  }
  const relics = tier.relics + (mods?.relics ?? 0);
  if (relics > 0) realm.relics = (realm.relics ?? 0) + relics;
  const site = kind?.site.name ?? 'cleared cave';
  den.cleared = { day, realmId: realm.id, site };
  den.expedition = null;
  den.depth = tier.stages;
  den.threat = 0;
  den.quietUntil = Number.MAX_SAFE_INTEGER;
  den.warnedFor = -1;
  den.raidAt = null;
  realm.grievance -= m.clearCalm * tierNumber(den);
  const perDay = Object.entries(kind?.site.perDay ?? {})
    .map(([r, n]) => `${(n * tier.siteMult).toFixed(1)} ${world.config.resources[r]?.name.toLowerCase() ?? r}`)
    .join(' and ');
  const relic = relics > 0 ? ` In the deepest chamber they found a relic: every soldier fights ${Math.round(m.relicPower * 100 * relics)}% harder from now on.` : '';
  log(world, realm.id, 'squad', `${denLabel(world, den)[0]!.toUpperCase()}${denLabel(world, den).slice(1)} is cleared for good! ${kind?.boss ? `${kind.boss[0]!.toUpperCase()}${kind.boss.slice(1)} is dead. ` : ''}No more raids from it.${drops.text}${got.length ? ` Loot: ${got.join(', ')}.` : ''}${relic} It is now your ${site}: ${perDay || 'nothing'} every day.`, { x: den.x, y: den.y, denId: den.id });
  world.incidents.push({ kind: 'loot', realmId: realm.id, x: den.x, y: den.y, tick: world.tick, text: `Cleared! ${got.length ? `+${got.join(', +')}` : drops.short}`.trim() });
  for (const s of realm.squads) if (s.order.kind === 'attack' && s.order.denId === den.id) gainXp(world, squadMembers(world, s).filter((v) => isFit(world, v)), world.config.troops.xpForWin * 2);
}

/** The expedition gave up or was beaten: the stages already taken stay taken for a while. */
export function expeditionFailed(world: World, realm: Realm, den: Den, why: string): void {
  if (!den.expedition) return;
  const tier = tierOf(world, den);
  den.expedition = null;
  den.regrowDay = dayNumber(world) + tier.regrowDays;
  const kept = den.depth ?? 0;
  log(world, realm.id, 'squad', `The expedition into ${denLabel(world, den)} is over: ${why}. ${kept ? `Your soldiers still hold ${kept} of its ${tier.stages} stages; the monsters will take one back every ${tier.regrowDays} days unless you go back down.` : 'The supplies are gone.'}`, { x: den.x, y: den.y, denId: den.id });
}

/** Soldier power multiplier from relics. */
export function relicMult(world: World, realm: Realm | undefined): number {
  return 1 + (realm?.relics ?? 0) * world.config.monsters.relicPower;
}

/** Daily yield of a cleared site: whole units, spread evenly over the days. */
function siteYield(world: World, realm: Realm, den: Den, day: number): void {
  const kind = world.config.monsters.kinds[den.kind];
  if (!kind || !den.cleared) return;
  const n = day - den.cleared.day;
  if (n <= 0) return;
  const mult = tierOf(world, den).siteMult;
  for (const [r, per] of Object.entries(kind.site.perDay)) {
    const give = Math.floor(n * per * mult) - Math.floor((n - 1) * per * mult);
    if (give > 0) addStock(world, realm, r, give);
  }
}

/** Place a newly woken deep cave further out than the first dens (seeded). */
export function awakenDen(world: World, realm: Realm, tier: number, firstRaidAfter: number): Den | null {
  const cfg = world.config.monsters;
  const hut = hutOf(world, realm);
  const min = cfg.minDistance + 4;
  const max = cfg.maxDistance + 6;
  const kinds = Object.keys(cfg.kinds).filter((k) => !cfg.kinds[k]!.arrives);
  const ring = tilesWithin(world, hut.x, hut.y, max).filter((t) => distance(t, hut) >= min && world.dens.every((d) => distance(d, t) >= 6) && world.realms.every((r) => r.id === realm.id || distance(hutOf(world, r), t) >= cfg.minDistance));
  // A side generator seeded from the world's state: placing the cave does not shift the main random sequence.
  const rand = makeRng(world.rngState ^ Math.imul(realm.id + 1, 0x9e3779b1) ^ tier);
  const pick = (n: number) => Math.min(n - 1, Math.floor(rand() * n));
  const start = pick(kinds.length);
  for (let i = 0; i < kinds.length; i++) {
    const kind = kinds[(start + i) % kinds.length]!;
    const spots = ring.filter((t) => fitsTerrain(world, t, cfg.kinds[kind]!.terrain) && !world.buildings.some((b) => distance(b, t) < 3));
    if (!spots.length) continue;
    const spot = spots[pick(spots.length)]!;
    const day = dayNumber(world);
    const den: Den = { id: world.nextId++, kind, x: spot.x, y: spot.y, realmId: realm.id, threat: 0, discoveredBy: [], nextRaidDay: day + firstRaidAfter, quietUntil: 0, warnedFor: -1, lastRaidDay: -1, raidAt: null, tier };
    world.dens.push(den);
    const dir = denLabel(world, den);
    log(world, realm.id, 'raid', `Hunters speak of a deep ${denName(world, den).toLowerCase()} stirring further out (${dir.replace(/^the /, 'the ')}): a ${tierOf(world, den).name.toLowerCase()}, far stronger than the dens you know. Find it before it finds you.`);
    return den;
  }
  return null;
}

/** Once a day: sites yield, abandoned expeditions end, lost stages grow back, deep caves wake. */
export function cavesEndOfDay(world: World): void {
  const day = dayNumber(world);
  for (const den of world.dens) {
    const realm = getRealm(world, den.cleared?.realmId ?? den.realmId);
    if (!realm) continue;
    if (den.cleared) {
      siteYield(world, realm, den, day);
      continue;
    }
    if (den.expedition) {
      const owner = getRealm(world, den.expedition.realmId);
      const battle = (world.battles ?? []).find((b) => b.denId === den.id && (b.kind ?? 'den') === 'den');
      const going = owner?.squads.some((s) => (s.order.kind === 'attack' && s.order.denId === den.id) || (battle && s.order.battleId === battle.id));
      if (owner && !going) {
        // Nobody is down there any more (even if soldiers idle close by): the monsters close the way again.
        if (battle) {
          battle.foes = [];
          if (battle.pause) {
            owner.events = owner.events.filter((e) => e.uid !== battle.pause!.uid);
            delete battle.pause;
          }
        }
        world.battles = (world.battles ?? []).filter((b) => b.foes.length > 0);
        expeditionFailed(world, owner, den, 'every squad was called back');
      } else if (!owner) den.expedition = null;
      continue;
    }
    if ((den.depth ?? 0) > 0 && day >= (den.regrowDay ?? 0)) {
      den.depth = (den.depth ?? 0) - 1;
      den.regrowDay = day + tierOf(world, den).regrowDays;
    }
  }
  for (const realm of world.realms) {
    // Counted from the village's founding, so a village that joins late is not hit at once.
    const due = world.config.monsters.awaken.filter((a) => a.day <= day - realm.founded);
    while ((realm.awakened ?? 0) < due.length) {
      const next = due[realm.awakened ?? 0]!;
      realm.awakened = (realm.awakened ?? 0) + 1;
      awakenDen(world, realm, next.tier, next.firstRaidAfter);
    }
  }
}
