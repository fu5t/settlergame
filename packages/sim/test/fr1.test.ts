// Feedback round 1: workforce headcounts, unlocks, squads, visible monsters.
import { describe, expect, it } from 'vitest';
import type { Den } from '@game/shared';
import {
  addBuilding,
  applyCommand,
  botTurn,
  dayNumber,
  findBuildSpot,
  hutOf,
  restoreWorld,
  runTicks,
  SAVE_VERSION,
  serializeWorld,
  spawnVillager,
  villagersOf,
  type World,
} from '../src/index';
import { launchRaid, raidStrength, threatLevel } from '../src/monsters';
import { squadMembers } from '../src/squads';
import { isUnlocked, unlockedBuildings, unlockedGroups } from '../src/unlocks';
import { efficiency, moveCost, pickLeast, proficiency, workerMultiplier } from '../src/workforce';
import { calm, giveBuilding, newWorld, runDays } from './helpers';

const DAY = 600;
const realmOf = (w: World) => w.realms[0]!;
const setJobs = (w: World, jobs: Record<string, number>, autoAssign?: string | null) =>
  applyCommand(w, { type: 'SetWorkforce', actor: realmOf(w).owner, realmId: realmOf(w).id, jobs, ...(autoAssign !== undefined ? { autoAssign } : {}) });
const order = (w: World, squadId: number, o: { kind: 'post' | 'move' | 'attack' | 'guard' | 'scout'; x?: number; y?: number; denId?: number }) =>
  applyCommand(w, { type: 'SquadOrder', actor: realmOf(w).owner, realmId: realmOf(w).id, squadId, order: o });

function quietWorld(seed = 8): World {
  return newWorld(seed, 1, calm);
}

function addDen(w: World, at: { x: number; y: number }, extra: Partial<Den> = {}): Den {
  const den: Den = { id: 999, kind: 'wolves', x: at.x, y: at.y, realmId: realmOf(w).id, threat: 4, discoveredBy: [], nextRaidDay: 99, quietUntil: 0, warnedFor: -1, lastRaidDay: -1, raidAt: null, ...extra };
  w.dens.push(den);
  return den;
}

/** A walkable tile about `d` tiles east (or west) of the hut. */
function landNear(w: World, d: number): { x: number; y: number } {
  const hut = hutOf(w, realmOf(w));
  for (let r = d; r < d + 10; r++) {
    for (const [dx, dy] of [
      [r, 0],
      [-r, 0],
      [0, r],
      [0, -r],
    ]) {
      const x = hut.x + dx!;
      const y = hut.y + dy!;
      if (x >= 0 && y >= 0 && x < w.width && y < w.height && w.terrain[y * w.width + x] !== 3) return { x, y };
    }
  }
  throw new Error('no land');
}

describe('workforce: headcounts, proficiency and switching costs', () => {
  it('a fresh village starts with headcounts, not percentages, and nobody idle', () => {
    const w = quietWorld();
    const r = realmOf(w);
    expect(r.workforce.jobs).toEqual({ food: 10, fishing: 2, wood: 4, stone: 1, build: 3 });
    expect(villagersOf(w, r.id).every((v) => v.role !== null)).toBe(true);
  });

  it('proficiency grows by 1 every 3 days in the same group, up to 100, for up to +25% work', () => {
    const w = quietWorld();
    const v = villagersOf(w, realmOf(w).id).find((x) => x.role === 'food')!;
    expect(proficiency(w, v)).toBe(0);
    runTicks(w, DAY * 30);
    expect(proficiency(w, v)).toBeCloseTo(10, 5);
    v.skill.resources = 100;
    expect(workerMultiplier(w, v)).toBeCloseTo(1.25, 5);
  });

  it('moving to another group: keeps 25% of the old skill, 50% speed recovering over 15 days, and locks the group', () => {
    const w = quietWorld();
    const r = realmOf(w);
    for (const v of villagersOf(w, r.id)) v.skill.resources = 60;
    expect(setJobs(w, { food: 9, fishing: 2, wood: 4, stone: 1, build: 4 }).ok).toBe(true);
    const moved = villagersOf(w, r.id).filter((v) => v.role === 'build').find((v) => v.skill.resources === 15)!;
    expect(moved).toBeDefined();
    expect(efficiency(w, moved)).toBeCloseTo(0.5, 5);
    expect(r.workforce.lockedUntil.resources).toBe(dayNumber(w) + 30);
    expect(r.workforce.lockedUntil.building).toBe(dayNumber(w) + 30);
    runTicks(w, DAY * 15);
    expect(efficiency(w, moved)).toBe(1);
    expect(w.log.some((e) => e.type === 'work' && /1 from Resources to Building \(retraining: 50% speed, full again in 15 days\)/.test(e.message))).toBe(true);
  });

  it('fine-tuning inside a group costs less: 25% for 5 days, and keeps proficiency', () => {
    const w = quietWorld();
    const r = realmOf(w);
    for (const v of villagersOf(w, r.id)) v.skill.resources = 60;
    setJobs(w, { food: 9, fishing: 2, wood: 5, stone: 1, build: 3 });
    const moved = villagersOf(w, r.id).find((v) => v.role === 'wood' && v.penalty > 0)!;
    expect(moved.skill.resources).toBe(60);
    expect(efficiency(w, moved)).toBeCloseTo(0.75, 5);
    expect(moveCost(w, r, 'resources', 'resources').penalty).toBeLessThan(moveCost(w, r, 'resources', 'building').penalty);
  });

  it('an early switch (group still locked) costs more than a late one', () => {
    const w = quietWorld();
    const r = realmOf(w);
    setJobs(w, { food: 9, fishing: 2, wood: 4, stone: 1, build: 4 }); // locks Resources for 30 days
    runTicks(w, DAY * 2);
    const early = moveCost(w, r, 'resources', 'building');
    runTicks(w, DAY * 26);
    const late = moveCost(w, r, 'resources', 'building');
    runTicks(w, DAY * 5);
    const unlocked = moveCost(w, r, 'resources', 'building');
    expect(early.penalty).toBeGreaterThan(late.penalty);
    expect(early.days).toBeGreaterThan(late.days);
    expect(late.penalty).toBeGreaterThanOrEqual(unlocked.penalty);
    expect(unlocked.penalty).toBe(0.5);
  });

  it('no free switches through the idle pool: the cost follows the old job', () => {
    const w = quietWorld();
    const r = realmOf(w);
    setJobs(w, { food: 9, fishing: 2, wood: 4, stone: 1, build: 3 }); // one farmer to the idle pool
    const idle = villagersOf(w, r.id).find((v) => v.role === null)!;
    expect(idle.prevRole).toBe('food');
    expect(efficiency(w, idle)).toBe(1);
    setJobs(w, { food: 9, fishing: 2, wood: 4, stone: 1, build: 4 });
    expect(idle.role).toBe('build');
    expect(efficiency(w, idle)).toBeLessThan(0.5); // Resources is locked now: an early switch
  });

  it('people no job wants wait in the idle pool and do nothing', () => {
    const w = quietWorld();
    const r = realmOf(w);
    expect(setJobs(w, { food: 10, wood: 4 }).ok).toBe(true);
    runTicks(w, 120);
    const idle = villagersOf(w, r.id).filter((v) => v.role === null);
    expect(idle).toHaveLength(6);
    expect(idle.every((v) => v.job === null)).toBe(true);
  });

  it('newcomers join the auto-assign group, or the idle pool when it is off', () => {
    const w = quietWorld();
    const r = realmOf(w);
    expect(r.workforce.autoAssign).toBeNull();
    setJobs(w, { ...r.workforce.jobs }, 'resources');
    const a = spawnVillager(w, r);
    expect(a.role && ['food', 'fishing', 'wood', 'stone', 'mining', 'herbs'].includes(a.role)).toBe(true);
    setJobs(w, { ...r.workforce.jobs }, null);
    const b = spawnVillager(w, r);
    expect(b.role).toBeNull();
  });

  it('deaths take the idle first, then the least proficient group', () => {
    const w = quietWorld();
    const r = realmOf(w);
    setJobs(w, { food: 10, fishing: 2, wood: 4, stone: 1, build: 2 }); // one idle
    for (const v of villagersOf(w, r.id)) v.skill.resources = 50;
    const [first, second] = pickLeast(w, r, 2);
    expect(first!.role).toBeNull();
    expect(second!.role).toBe('build');
  });

  it('old saves: the percentages become headcounts', () => {
    const w = quietWorld();
    const old = JSON.parse(serializeWorld(w));
    old.version = 4;
    for (const r of old.realms) {
      r.priorities = { food: 60, wood: 20, stone: 5, build: 15 };
      for (const k of ['workforce', 'squads', 'unlocked', 'produced']) delete r[k];
    }
    for (const v of old.villagers) for (const k of ['role', 'skill', 'penalty', 'penaltyFrom', 'penaltyDays', 'squadId', 'hp']) delete v[k];
    for (const d of old.dens) for (const k of ['warnedFor', 'lastRaidDay', 'raidAt']) delete d[k];
    delete old.monsters;
    delete old.fights;
    const back = restoreWorld(JSON.stringify(old));
    expect(back.version).toBe(SAVE_VERSION);
    const jobs = realmOf(back).workforce.jobs;
    expect(Object.values(jobs).reduce((a, b) => a + b, 0)).toBe(20);
    // No building site, so the old Build share goes to the others.
    expect(jobs.food).toBe(14);
    expect(jobs.wood).toBe(5);
    expect(jobs.build ?? 0).toBe(0);
    runDays(back, 2, false);
    expect(villagersOf(back, realmOf(back).id).every((v) => v.penalty === 0)).toBe(true);
  });

  it('120 days: steady planning makes more per person than switching every 5 days; switching once at winter loses less', { timeout: 240_000 }, () => {
    const perPerson = (profile: 'stable' | 'thrashing' | 'adaptive', seed: number) => {
      const w = newWorld(seed);
      let personDays = 0;
      for (let d = 0; d < 120; d++) {
        personDays += villagersOf(w, realmOf(w).id).length;
        runDays(w, 1, profile);
      }
      return realmOf(w).produced / personDays;
    };
    // Averaged over three maps: one map alone can favour either plan by luck of the land.
    const avg = (p: 'stable' | 'thrashing' | 'adaptive') => [1, 2, 3].reduce((s, seed) => s + perPerson(p, seed), 0) / 3;
    const stable = avg('stable');
    const thrashing = avg('thrashing');
    const adaptive = avg('adaptive');
    expect(stable).toBeGreaterThan(thrashing);
    expect(adaptive).toBeGreaterThan(thrashing);
  });
});

describe('unlocks', () => {
  it('a fresh game shows only the basics', () => {
    const w = quietWorld();
    const r = realmOf(w);
    const open = unlockedBuildings(w, r);
    for (const t of ['house', 'farm', 'woodcutter', 'quarry', 'fishinghut', 'storehouse', 'watchtower', 'well']) expect(open, t).toContain(t);
    for (const t of ['bakery', 'mill', 'smelter', 'smithy', 'barracks', 'mine', 'hut']) expect(open, t).not.toContain(t);
    expect(unlockedGroups(w, r)).toEqual(['resources', 'building']);
  });

  it('a finished Mill unlocks the Bakery, with a log line', () => {
    const w = quietWorld();
    const r = realmOf(w);
    giveBuilding(w, r, 'farm');
    expect(isUnlocked(w, r, 'bakery')).toBe(false);
    const spot = findBuildSpot(w, r, 'mill')!;
    expect(applyCommand(w, { type: 'PlaceBuilding', actor: r.owner, realmId: r.id, building: 'bakery', x: spot.x, y: spot.y }).ok).toBe(false);
    giveBuilding(w, r, 'mill', -2, 2);
    expect(isUnlocked(w, r, 'bakery')).toBe(true);
    expect(w.log.some((e) => e.type === 'unlock' && e.message === 'New: Bakery now available to build.')).toBe(true);
    expect(w.log.some((e) => e.type === 'unlock' && /New job: Milling/.test(e.message))).toBe(true);
  });

  it('Security opens with a Watchtower', () => {
    const w = quietWorld();
    const r = realmOf(w);
    expect(setJobs(w, { food: 10, guard: 2 }).ok).toBe(false);
    giveBuilding(w, r, 'watchtower');
    expect(unlockedGroups(w, r)).toContain('security');
    expect(setJobs(w, { food: 10, guard: 2 }).ok).toBe(true);
  });
});

describe('squads', () => {
  function withSoldiers(n: number, seed = 8) {
    const w = quietWorld(seed);
    const r = realmOf(w);
    giveBuilding(w, r, 'watchtower');
    setJobs(w, { food: 20 - n - 2, build: 2, guard: n });
    runTicks(w, 60);
    return { w, r };
  }

  it('soldiers form squads of 5 with grey-head roles', () => {
    const { w, r } = withSoldiers(7);
    expect(r.squads.map((s) => squadMembers(w, s).length)).toEqual([5, 2]);
    expect(r.squads.map((s) => s.name)).toEqual(['Squad 1', 'Squad 2']);
    expect(w.log.some((e) => e.type === 'squad' && /Squad 1 formed/.test(e.message))).toBe(true);
  });

  it('a move order shows a path, logs the trip, and the squad walks there', () => {
    const { w, r } = withSoldiers(5);
    const sq = r.squads[0]!;
    const to = landNear(w, 8);
    expect(order(w, sq.id, { kind: 'move', x: to.x, y: to.y }).ok).toBe(true);
    expect(sq.state).toBe('marching');
    expect(sq.path.length).toBeGreaterThan(0);
    expect(w.incidents.some((i) => i.kind === 'order' && i.x === to.x && i.y === to.y)).toBe(true);
    expect(w.log.some((e) => /Squad 1 ordered to move, about \d+ hours? away \(by Realm 1\)/.test(e.message))).toBe(true);
    runTicks(w, sq.path.length * w.config.squads.ticksPerTile + 5);
    expect(sq.x).toBe(to.x);
    expect(sq.y).toBe(to.y);
    expect(squadMembers(w, sq).every((v) => v.x === to.x && v.y === to.y)).toBe(true);
  });

  it('refuses water and unknown dens', () => {
    const { w, r } = withSoldiers(5);
    const sq = r.squads[0]!;
    const water = w.terrain.findIndex((t) => t === 3);
    expect(order(w, sq.id, { kind: 'move', x: water % w.width, y: Math.floor(water / w.width) }).ok).toBe(false);
    const den = addDen(w, landNear(w, 10));
    expect(order(w, sq.id, { kind: 'attack', denId: den.id }).ok).toBe(false);
  });

  it('attacking a den: its defenders come out and a live fight plays out, then the den is cleared', () => {
    const { w, r } = withSoldiers(5);
    const sq = r.squads[0]!;
    const den = addDen(w, landNear(w, 10), { discoveredBy: [r.id], threat: 2 });
    expect(order(w, sq.id, { kind: 'attack', denId: den.id }).ok).toBe(true);
    for (let i = 0; i < 400 && !(w.battles ?? []).length; i++) runTicks(w, 1);
    const battle = w.battles![0]!;
    expect(battle.foes.length).toBeGreaterThan(1);
    // The squad can still be given orders while it fights.
    expect(sq.state).not.toBe('fighting');
    runTicks(w, 30);
    expect(w.battles).toHaveLength(1);
    for (let i = 0; i < 3000 && (w.battles ?? []).length; i++) runTicks(w, 1);
    expect(w.battles).toHaveLength(0);
    expect(den.quietUntil).toBeGreaterThan(0);
    expect(w.log.some((e) => /You cleared the .*Wolf den/.test(e.message) && e.denId === den.id)).toBe(true);
    expect(sq.order.kind).toBe('post');
  });

  it('a squad on guard meets a raid aimed near its spot', () => {
    const { w, r } = withSoldiers(5);
    const sq = r.squads[0]!;
    const den = addDen(w, landNear(w, 12), { threat: 1 });
    const target = landNear(w, 4);
    order(w, sq.id, { kind: 'guard', x: target.x, y: target.y });
    runTicks(w, 60);
    den.raidAt = { x: target.x, y: target.y, what: 'the test spot' };
    launchRaid(w, den);
    expect((w.battles ?? []).some((b) => b.kind === 'raid')).toBe(true);
    runTicks(w, 1500);
    expect(w.log.some((e) => /driven off/.test(e.message) && /Squad 1/.test(e.message))).toBe(true);
  });

  it('is deterministic', () => {
    const run = () => {
      const { w, r } = withSoldiers(6);
      const den = addDen(w, landNear(w, 10), { discoveredBy: [r.id] });
      applyCommand(w, { type: 'ClearDen', actor: r.owner, realmId: r.id, denId: den.id });
      runTicks(w, DAY);
      return serializeWorld(w);
    };
    expect(run()).toBe(run());
  });
});

describe('visible monsters', () => {
  it('villagers and scouting squads discover dens', () => {
    const w = quietWorld();
    const r = realmOf(w);
    const near = addDen(w, landNear(w, 3));
    runTicks(w, 61);
    expect(near.discoveredBy).toContain(r.id);
    expect(w.log.some((e) => e.type === 'den' && e.denId === near.id && /Villagers found/.test(e.message))).toBe(true);
    expect(w.log.some((e) => /Tip: a den only hurts you through its raids/.test(e.message))).toBe(true);
  });

  it('warns 3 days ahead with a map marker, then the raid walks in and reveals its den', () => {
    const w = quietWorld();
    const r = realmOf(w);
    const den = addDen(w, landNear(w, 12), { nextRaidDay: 5 });
    let warnedOn = -1;
    let sawMonsters = false;
    for (let d = 0; d < 7; d++) {
      for (let t = 0; t < DAY; t += 10) {
        runTicks(w, 10);
        if (warnedOn < 0 && w.log.some((e) => /^Warning: Dire wolves gathering/.test(e.message))) warnedOn = dayNumber(w);
        if ((w.battles ?? []).some((b) => b.kind === 'raid' && b.foes.length > 0)) sawMonsters = true;
      }
    }
    expect(5 - warnedOn).toBeGreaterThanOrEqual(2);
    expect(5 - warnedOn).toBeLessThanOrEqual(3);
    expect(w.log.find((e) => /^Warning/.test(e.message))!.message).toMatch(/raid likely in ~3 days/);
    expect(sawMonsters).toBe(true);
    expect(den.discoveredBy).toContain(r.id);
    expect(w.log.some((e) => /raided|driven off/.test(e.message))).toBe(true);
  });

  it('threat grows each day', () => {
    const w = quietWorld();
    const den = addDen(w, landNear(w, 12), { threat: 1 });
    const before = raidStrength(w, den);
    runTicks(w, DAY * 40);
    expect(raidStrength(w, den)).toBeGreaterThan(before);
    den.threat = 30;
    expect(threatLevel(w, den)).toBe('Severe');
  });

  it('"Deal with it" sends a squad, or says to assign people to Security', () => {
    const w = quietWorld();
    const r = realmOf(w);
    const den = addDen(w, landNear(w, 10), { discoveredBy: [r.id] });
    const none = applyCommand(w, { type: 'ClearDen', actor: r.owner, realmId: r.id, denId: den.id });
    expect(none.ok).toBe(false);
    expect(none.ok ? '' : none.error).toMatch(/No free soldiers: assign people to Security/);
    giveBuilding(w, r, 'watchtower');
    setJobs(w, { food: 13, build: 2, guard: 5 });
    runTicks(w, 60);
    expect(applyCommand(w, { type: 'ClearDen', actor: r.owner, realmId: r.id, denId: den.id }).ok).toBe(true);
    expect(r.squads[0]!.order.kind).toBe('attack');
  });

  it('a 60-day game with a raid: warning first, monsters on the map, then a result', { timeout: 60_000 }, () => {
    const w = newWorld(8, 1, (c) => (c.events.dailyChance = 0));
    w.config.log.maxEntries = 100000;
    let monstersSeen = 0;
    for (let t = 0; t < 60 * DAY; t += 10) {
      if (t % 60 === 0) botTurn(w, realmOf(w), 'good');
      runTicks(w, 10);
      monstersSeen = Math.max(monstersSeen, ...(w.battles ?? []).filter((b) => b.kind === 'raid').map((b) => b.foes.length), 0);
    }
    const lines = w.log.map((e) => e.message);
    const warn = lines.findIndex((m) => /^Warning: .* gathering/.test(m));
    const result = lines.findIndex((m) => /raided!|driven off/.test(m));
    expect(warn).toBeGreaterThanOrEqual(0);
    expect(result).toBeGreaterThan(warn);
    expect(monstersSeen).toBeGreaterThan(0);
  });
});

void addBuilding;
