// Roadmap M7: unrest and policies, sickness, events, monsters and defence, fire and storms.
import { describe, expect, it } from 'vitest';
import {
  addBuilding,
  applyCommand,
  canTrigger,
  defaultConfig,
  defenceOf,
  findBuildSpot,
  openEvent,
  raid,
  restoreWorld,
  runTicks,
  SAVE_VERSION,
  serializeWorld,
  sicknessRisk,
  unrestCauses,
  unrestMultiplier,
  villagersOf,
  type World,
} from '../src/index';
import { eventWeight } from '../src/events';
import { canWork } from '../src/assign';
import { calm, newWorld, runDays, setShares, giveBuilding } from './helpers';

const DAY = 600;
const realmOf = (w: World) => w.realms[0]!;
const total = (parts: Record<string, number>) => Object.values(parts).reduce((s, v) => s + v, 0);
const setPolicy = (w: World, policy: { tax: number; rations: number; workHours: number }) => applyCommand(w, { type: 'SetPolicy', actor: realmOf(w).owner, realmId: realmOf(w).id, policy });

function place(world: World, type: string) {
  const r = realmOf(world);
  const spot = findBuildSpot(world, r, type) ?? findBuildSpot(world, r, 'house')!;
  return addBuilding(world, r.id, type, spot.x, spot.y, true);
}

describe('unrest', () => {
  it('starts at the roadmap default of 20', () => {
    expect(realmOf(newWorld(1)).unrest).toBe(20);
  });

  it('each input pushes it the right way', () => {
    const w = newWorld(3, 1, calm);
    const r = realmOf(w);
    const base = total(unrestCauses(w, r, false));
    const delta = (change: () => void, undo: () => void, cold = false) => {
      change();
      const v = total(unrestCauses(w, r, cold)) - base;
      undo();
      return v;
    };
    const p = { ...r.policy };
    expect(delta(() => (r.policy = { ...p, tax: 4 }), () => (r.policy = { ...p }))).toBeGreaterThan(0);
    expect(delta(() => (r.policy = { ...p, tax: 0 }), () => (r.policy = { ...p }))).toBeLessThan(0);
    expect(delta(() => (r.policy = { ...p, rations: 4 }), () => (r.policy = { ...p }))).toBeLessThan(0);
    expect(delta(() => (r.policy = { ...p, rations: 0 }), () => (r.policy = { ...p }))).toBeGreaterThan(0);
    expect(delta(() => (r.policy = { ...p, workHours: 4 }), () => (r.policy = { ...p }))).toBeGreaterThan(0);
    expect(delta(() => (r.daysWithoutFood = 1), () => (r.daysWithoutFood = 0))).toBeGreaterThan(0);
    expect(delta(() => (r.foodVariety = 4), () => (r.foodVariety = 0))).toBeLessThan(0);
    expect(delta(() => (r.stock.coin = -100), () => (r.stock.coin = 50))).toBeGreaterThan(0);
    expect(delta(() => (r.grievance = 20), () => (r.grievance = 0))).toBeGreaterThan(0);
    expect(delta(() => {}, () => {}, true)).toBeGreaterThan(0); // cold
    expect(delta(() => (villagersOf(w, r.id)[0]!.sick = 3), () => (villagersOf(w, r.id)[0]!.sick = 0))).toBeGreaterThan(0);
    // Housing: a House gives everyone a bed, which takes away the crowding.
    expect(delta(() => place(w, 'house'), () => (w.buildings = w.buildings.filter((b) => b.type !== 'house')))).toBeLessThan(0);
  });

  it('moves toward its target a step each day and slows work smoothly', () => {
    const w = newWorld(3, 1, calm);
    const r = realmOf(w);
    setPolicy(w, { tax: 4, rations: 2, workHours: 4 });
    const u0 = r.unrest;
    runTicks(w, DAY);
    expect(r.unrest).toBeGreaterThan(u0);
    expect(r.unrest).toBeLessThan(total(r.unrestParts));
    const speeds = [0, 30, 50, 70, 100].map((u) => {
      r.unrest = u;
      return unrestMultiplier(w, r);
    });
    expect(speeds[0]).toBe(1);
    expect(speeds[1]).toBe(1);
    for (let i = 1; i < speeds.length; i++) expect(speeds[i]!).toBeLessThanOrEqual(speeds[i - 1]!);
    expect(speeds[4]).toBeCloseTo(1 - w.config.unrest.maxPenalty);
  });

  it('strikes above the threshold: strikers do not work, and it is logged with the causes', () => {
    const w = newWorld(3, 1, calm);
    const r = realmOf(w);
    r.unrest = 69;
    r.grievance = 40; // keeps the target high
    w.config.unrest.approach = 0;
    runTicks(w, DAY);
    expect(villagersOf(w, r.id).some((v) => v.striking)).toBe(false);
    r.unrest = 80;
    runTicks(w, DAY);
    const strikers = villagersOf(w, r.id).filter((v) => v.striking);
    expect(strikers.length).toBeGreaterThan(0);
    expect(strikers.every((v) => !canWork(w, v))).toBe(true);
    runTicks(w, 60);
    expect(strikers.every((v) => v.job === null)).toBe(true);
    expect(w.log.some((e) => e.message.startsWith('Strike!') && e.message.includes('Biggest causes'))).toBe(true);
  });

  it('desertion above the very high threshold', () => {
    const w = newWorld(3, 1, calm);
    const r = realmOf(w);
    w.config.unrest.approach = 0;
    r.unrest = 89;
    runTicks(w, DAY);
    const before = villagersOf(w, r.id).length;
    r.unrest = 96;
    runTicks(w, DAY);
    expect(villagersOf(w, r.id).length).toBeLessThan(before);
    expect(w.log.some((e) => e.message.includes('left the village for good'))).toBe(true);
  });

  it('the sliders: tax brings coin, rations change food eaten, work hours change output', () => {
    const run = (policy: { tax: number; rations: number; workHours: number }) => {
      const w = newWorld(3, 1, (c) => {
        calm(c);
        c.policy.tax.coinPerVillager = [0, 0.05, 0.1, 0.2, 0.3];
        c.unrest.approach = 0;
      });
      setPolicy(w, policy);
      const r = realmOf(w);
      r.stock.grain = 100;
      const coin = r.stock.coin!;
      runTicks(w, DAY);
      return { coin: r.stock.coin! - coin, grain: r.stock.grain!, wood: r.stock.wood! };
    };
    const normal = run({ tax: 2, rations: 2, workHours: 2 });
    expect(run({ tax: 4, rations: 2, workHours: 2 }).coin).toBeGreaterThan(normal.coin);
    expect(run({ tax: 0, rations: 2, workHours: 2 }).coin).toBeLessThan(normal.coin);
    expect(run({ tax: 2, rations: 4, workHours: 2 }).grain).toBeLessThan(run({ tax: 2, rations: 0, workHours: 2 }).grain);
    expect(run({ tax: 2, rations: 2, workHours: 4 }).wood).toBeGreaterThan(run({ tax: 2, rations: 2, workHours: 0 }).wood);
  });

  it('rejects bad policy levels', () => {
    const w = newWorld(3);
    const r = realmOf(w);
    expect(applyCommand(w, { type: 'SetPolicy', actor: r.owner, realmId: r.id, policy: { tax: 5, rations: 2, workHours: 2 } }).ok).toBe(false);
    expect(applyCommand(w, { type: 'SetPolicy', actor: 'someone else', realmId: r.id, policy: { tax: 1, rations: 2, workHours: 2 } }).ok).toBe(false);
  });
});

describe('sickness', () => {
  it('risk rises with winter, crowding, poor variety, small rations and long hours', () => {
    const w = newWorld(3, 1, calm);
    const r = realmOf(w);
    w.config.sickness.baseChance = 0.01;
    place(w, 'house'); // beds for all: not crowded
    r.foodVariety = 3;
    const base = sicknessRisk(w, r, false).chance;
    const up = (change: () => void, undo: () => void) => {
      change();
      const c = sicknessRisk(w, r, false).chance;
      undo();
      return c;
    };
    expect(up(() => (w.tick = 95 * DAY), () => (w.tick = 0))).toBeGreaterThan(base);
    expect(up(() => (w.buildings = w.buildings.filter((b) => b.type !== 'house')), () => place(w, 'house'))).toBeGreaterThan(base);
    expect(up(() => (r.foodVariety = 1), () => (r.foodVariety = 3))).toBeGreaterThan(base);
    expect(up(() => (r.policy.rations = 0), () => (r.policy.rations = 2))).toBeGreaterThan(base);
    expect(up(() => (r.policy.workHours = 4), () => (r.policy.workHours = 2))).toBeGreaterThan(base);
    expect(sicknessRisk(w, r, true).chance).toBeGreaterThan(base);
  });

  it('the sick stop working and go home to rest', () => {
    const w = newWorld(3, 1, calm);
    const v = villagersOf(w, realmOf(w).id)[0]!;
    runTicks(w, 120);
    v.sick = 5;
    runTicks(w, 120);
    expect(v.job).toBeNull();
    expect(['toRest', 'resting']).toContain(v.state);
  });

  it('a Healer saves lives', () => {
    const deaths = (healer: boolean) => {
      let dead = 0;
      for (let seed = 1; seed <= 6; seed++) {
        const w = newWorld(seed, 1, (c) => {
          calm(c);
          c.food.eatPerVillagerPerDay = 0;
          c.sickness.days = [30, 30];
        });
        const r = realmOf(w);
        if (healer) place(w, 'healer');
        r.stock.herbs = 500;
        for (const v of villagersOf(w, r.id).slice(0, 6)) v.sick = 30;
        runTicks(w, DAY * 10);
        dead += r.deaths;
      }
      return dead;
    };
    expect(deaths(true)).toBeLessThan(deaths(false));
  });

  it('a Healer uses herbs, then coin', () => {
    const w = newWorld(3, 1, calm);
    const r = realmOf(w);
    place(w, 'healer');
    setShares(w, r, { food: 1 }); // nobody grows herbs
    w.config.sickness.deathChance = 0;
    w.config.sickness.treatedDeathChance = 0;
    villagersOf(w, r.id)[0]!.sick = 5;
    r.stock.herbs = 0.6;
    r.stock.coin = 10;
    runTicks(w, DAY);
    expect(r.stock.herbs).toBeLessThan(0.1);
    expect(r.stock.coin).toBe(10);
    runTicks(w, DAY);
    expect(r.stock.coin).toBeLessThan(10);
  });
});

describe('events', () => {
  const cfg = defaultConfig();
  const list = cfg.events.list;

  it('has at least 12 starter events, each with 2-3 options and exactly one free safe default', () => {
    const random = Object.entries(list).filter(([, e]) => !e.trigger.chainOnly);
    expect(random.length).toBeGreaterThanOrEqual(12);
    for (const [id, e] of Object.entries(list)) {
      expect(e.options.length, id).toBeGreaterThanOrEqual(2);
      // Chain cards (schemes, caravans) may have a fourth choice.
      expect(e.options.length, id).toBeLessThanOrEqual(e.trigger.chainOnly ? 4 : 3);
      const safe = e.options.filter((o) => o.safe);
      expect(safe, id).toHaveLength(1);
      expect(safe[0]!.cost ?? {}, id).toEqual({});
      // Never catastrophic: nobody dies, at most one building damaged, no big losses.
      const fx = safe[0]!.effects;
      // (A chain card may cost the two thieves you sent yourself.)
      expect(fx.villagers ?? 0, id).toBeGreaterThanOrEqual(e.trigger.chainOnly ? -2 : -1);
      expect(fx.damage ?? 0, id).toBeLessThanOrEqual(1);
      expect(fx.steal ?? 0, id).toBeLessThanOrEqual(0.15);
      for (const share of Object.values(fx.loseShare ?? {})) expect(share).toBeLessThanOrEqual(0.1);
      for (const o of e.options) if (o.effects.followUp) expect(list[o.effects.followUp.event], `${id} follow-up`).toBeDefined();
    }
    for (const name of ['merchant', 'plague_rumour', 'bumper_harvest', 'blight', 'humming_stone', 'bandits', 'travelling_healer', 'storehouse_fire', 'festival', 'pilgrim', 'deserter', 'lost_child']) expect(list[name], name).toBeDefined();
  });

  it('trigger conditions: season, buildings, population, flags', () => {
    const w = newWorld(3, 1, calm);
    const r = realmOf(w);
    w.tick = 65 * DAY; // autumn
    expect(canTrigger(w, r, 'bumper_harvest')).toBe(false); // no farm
    place(w, 'farm');
    expect(canTrigger(w, r, 'bumper_harvest')).toBe(true);
    w.tick = 5 * DAY; // spring
    expect(canTrigger(w, r, 'bumper_harvest')).toBe(false);
    w.tick = 30 * DAY;
    expect(canTrigger(w, r, 'bandits')).toBe(false); // needs 22 people
    expect(canTrigger(w, r, 'stone_glows')).toBe(false); // chain only
    expect(canTrigger(w, r, 'travelling_healer')).toBe(false); // nobody sick
    villagersOf(w, r.id)[0]!.sick = 2;
    expect(canTrigger(w, r, 'travelling_healer')).toBe(true);
  });

  it('effects are applied when an option is chosen, and costs are paid', () => {
    const w = newWorld(3, 1, calm);
    const r = realmOf(w);
    openEvent(w, r, 'merchant');
    const uid = r.events[0]!.uid;
    r.stock.coin = 100;
    const tools = r.stock.tools!;
    expect(applyCommand(w, { type: 'ChooseEvent', actor: r.owner, realmId: r.id, uid, option: 0 }).ok).toBe(true);
    expect(r.stock.coin).toBe(60);
    expect(r.stock.tools).toBe(tools + 4);
    expect(r.events).toHaveLength(0);
  });

  it('an option you cannot afford is refused; first answer wins', () => {
    const w = newWorld(3, 1, calm);
    const r = realmOf(w);
    openEvent(w, r, 'merchant');
    const uid = r.events[0]!.uid;
    r.stock.coin = 5;
    expect(applyCommand(w, { type: 'ChooseEvent', actor: r.owner, realmId: r.id, uid, option: 0 })).toMatchObject({ ok: false });
    expect(applyCommand(w, { type: 'ChooseEvent', actor: r.owner, realmId: r.id, uid, option: 2 }).ok).toBe(true);
    const again = applyCommand(w, { type: 'ChooseEvent', actor: r.owner, realmId: r.id, uid, option: 1 });
    expect(again).toEqual({ ok: false, error: 'That event has already been decided.' });
  });

  it('takes the safe default after the deadline, and says so', () => {
    const w = newWorld(3, 1, calm);
    const days = w.config.events.decideDays;
    const r = realmOf(w);
    openEvent(w, r, 'festival');
    const unrestBefore = r.grievance;
    runTicks(w, DAY * days - 120);
    expect(r.events).toHaveLength(1);
    runTicks(w, 180);
    expect(r.events).toHaveLength(0);
    expect(r.grievance).toBeGreaterThan(unrestBefore); // "No time for that" grumbling
    expect(w.log.some((e) => e.message.includes('the safe choice was taken'))).toBe(true);
  });

  it('chains through flags: the humming stone', () => {
    const w = newWorld(3, 1, calm);
    const r = realmOf(w);
    openEvent(w, r, 'humming_stone');
    applyCommand(w, { type: 'ChooseEvent', actor: r.owner, realmId: r.id, uid: r.events[0]!.uid, option: 0 }); // dig it out
    expect(r.flags.stone_dug).toBe(0);
    runTicks(w, DAY * 6);
    expect(r.events.map((e) => e.event)).toContain('stone_glows');
    r.stock.coin = 50;
    applyCommand(w, { type: 'ChooseEvent', actor: r.owner, realmId: r.id, uid: r.events.find((e) => e.event === 'stone_glows')!.uid, option: 0 }); // study
    runTicks(w, DAY * 7);
    expect(r.events.map((e) => e.event)).toContain('stone_awakens');
  });

  it('random events appear over time, seeded (same seed, same events)', () => {
    const run = () => {
      const w = newWorld(5, 1, (c) => {
        c.monsters.densPerRealm = 0;
      });
      runDays(w, 40);
      return w.log.filter((e) => e.type === 'event').map((e) => `${e.tick}:${e.message}`);
    };
    const a = run();
    expect(a.length).toBeGreaterThan(2);
    expect(run()).toEqual(a);
  });

  it('fire is likelier with many wooden buildings and much less likely with a Well', () => {
    const w = newWorld(3, 1, calm);
    const r = realmOf(w);
    const fire = list.village_fire!;
    const bare = eventWeight(w, r, fire);
    for (let i = 0; i < 5; i++) place(w, 'farm');
    const wooden = eventWeight(w, r, fire);
    expect(wooden).toBeGreaterThan(bare);
    place(w, 'well');
    expect(eventWeight(w, r, fire)).toBeLessThan(wooden * 0.5);
  });

  it('a storm damages a building and cuts fishing for a few days', () => {
    const w = newWorld(3, 1, (c) => {
      calm(c);
      c.food.eatPerVillagerPerDay = 0;
    });
    const r = realmOf(w);
    const hut = place(w, 'house');
    openEvent(w, r, 'storm');
    applyCommand(w, { type: 'ChooseEvent', actor: r.owner, realmId: r.id, uid: r.events[0]!.uid, option: 1 });
    expect(hut.built).toBe(false);
    expect(hut.damaged).toBe('the storm');
    expect(r.flags.storm).toBeGreaterThan(0);
    expect(w.incidents.some((i) => i.kind === 'storm')).toBe(true);
  });
});

describe('monsters', () => {
  it('every realm gets dens on fitting terrain, placed by the map seed', () => {
    const a = newWorld(8);
    const b = newWorld(8);
    expect(a.dens.length).toBe(a.config.monsters.densPerRealm);
    expect(a.dens).toEqual(b.dens);
    for (const d of a.dens) expect(d.discoveredBy).toEqual([]);
  });

  it('dens are found when a villager gets near', () => {
    const w = newWorld(8, 1, (c) => (c.events.dailyChance = 0));
    const r = realmOf(w);
    const den = w.dens[0]!;
    const v = villagersOf(w, r.id)[0]!;
    v.x = den.x + 2;
    v.y = den.y;
    runTicks(w, 60);
    expect(den.discoveredBy).toContain(r.id);
    expect(w.log.some((e) => e.type === 'den' && e.message.includes('found'))).toBe(true);
  });

  it('the first raid comes around day 25 and is weak', () => {
    const w = newWorld(8, 1, (c) => (c.events.dailyChance = 0));
    runDays(w, 30, 'neglect');
    const first = w.log.find((e) => e.type === 'raid' && /raided|driven off/.test(e.message))!;
    expect(first).toBeDefined();
    expect(Math.floor(first.tick / DAY) + 1).toBeGreaterThanOrEqual(24);
    expect(Math.floor(first.tick / DAY) + 1).toBeLessThanOrEqual(28);
    expect(first.message).toMatch(/nobody killed|1 killed|driven off/);
  });

  it('raids are deterministic', () => {
    const run = () => {
      const w = newWorld(8, 1, calm);
      w.config.monsters.densPerRealm = 2;
      w.dens = [];
      const r = realmOf(w);
      w.dens.push({ id: 999, kind: 'wolves', x: 5, y: 5, realmId: r.id, threat: 12, discoveredBy: [], nextRaidDay: 0, quietUntil: 0, warnedFor: -1, lastRaidDay: -1, raidAt: null });
      runTicks(w, DAY);
      return serializeWorld(w);
    };
    expect(run()).toBe(run());
  });

  it('guards and a watchtower mean far less damage', () => {
    const hit = (defended: boolean) => {
      const w = newWorld(8, 1, calm);
      const r = realmOf(w);
      for (let i = 0; i < 4; i++) place(w, 'farm');
      if (defended) {
        place(w, 'watchtower');
        setShares(w, r, { food: 10, guard: 4 });
        runTicks(w, 60);
      }
      const grain = (r.stock.grain = 100);
      const den = { id: 999, kind: 'trolls', x: 5, y: 5, realmId: r.id, threat: 14, discoveredBy: [], nextRaidDay: 99, quietUntil: 0, warnedFor: -1, lastRaidDay: -1, raidAt: null };
      w.dens = [den];
      raid(w, den);
      return { lost: grain - r.stock.grain!, deaths: r.deaths, damaged: w.buildings.filter((b) => b.damaged).length, defence: defenceOf(w, r).total };
    };
    const open = hit(false);
    const guarded = hit(true);
    expect(guarded.defence).toBeGreaterThan(open.defence);
    expect(guarded.lost).toBeLessThan(open.lost);
    expect(guarded.deaths).toBeLessThanOrEqual(open.deaths);
    expect(guarded.damaged).toBeLessThan(open.damaged);
  });

  it('never wipes out a village in one raid', () => {
    const w = newWorld(8, 1, calm);
    const r = realmOf(w);
    const den = { id: 999, kind: 'trolls', x: 5, y: 5, realmId: r.id, threat: 30, discoveredBy: [], nextRaidDay: 99, quietUntil: 0, warnedFor: -1, lastRaidDay: -1, raidAt: null };
    w.dens = [den];
    w.config.monsters.perVillageDay = 10; // absurdly strong
    w.tick = 100 * DAY;
    const before = villagersOf(w, r.id).length;
    raid(w, den);
    const lost = before - villagersOf(w, r.id).length;
    expect(lost).toBeLessThanOrEqual(w.config.monsters.maxDeaths);
    expect(lost).toBeLessThanOrEqual(Math.floor(before * w.config.monsters.maxDeathShare));
    expect(w.buildings.find((b) => b.type === 'hut')!.built).toBe(true);
  });

  it('damaged buildings are repaired by builders', () => {
    const w = newWorld(8, 1, calm);
    const r = realmOf(w);
    const farm = place(w, 'farm');
    const den = { id: 999, kind: 'wolves', x: farm.x + 1, y: farm.y, realmId: r.id, threat: 20, discoveredBy: [], nextRaidDay: 99, quietUntil: 0, warnedFor: -1, lastRaidDay: -1, raidAt: null };
    w.dens = [den];
    raid(w, den);
    expect(farm.damaged).toBe('a monster raid');
    runTicks(w, DAY * 3);
    expect(farm.built).toBe(true);
    expect(farm.damaged).toBeNull();
    expect(w.log.some((e) => e.message === 'Farm repaired.')).toBe(true);
  });

  it('enough soldiers clear a den, which stops its raids for a while; too few come back hurt', () => {
    const w = newWorld(8, 1, calm);
    const r = realmOf(w);
    const den = { id: 999, kind: 'wolves', x: 5, y: 5, realmId: r.id, threat: 4, discoveredBy: [r.id], nextRaidDay: 30, quietUntil: 0, warnedFor: -1, lastRaidDay: -1, raidAt: null };
    w.dens = [den];
    giveBuilding(w, r, 'watchtower');
    expect(applyCommand(w, { type: 'SetWorkforce', actor: r.owner, realmId: r.id, jobs: { food: 10, guard: 1 } }).ok).toBe(true);
    runTicks(w, 60);
    expect(r.squads).toHaveLength(1);
    expect(applyCommand(w, { type: 'ClearDen', actor: r.owner, realmId: r.id, denId: den.id }).ok).toBe(true);
    runTicks(w, DAY);
    expect(w.log.some((e) => /falls back|went back in/.test(e.message))).toBe(true);
    expect(villagersOf(w, r.id).some((v) => v.role === 'guard' && v.hp < 1)).toBe(true);
    expect(den.quietUntil).toBe(0);
    for (const v of villagersOf(w, r.id)) v.hp = 1;
    expect(applyCommand(w, { type: 'SetWorkforce', actor: r.owner, realmId: r.id, jobs: { food: 10, guard: 5 } }).ok).toBe(true);
    runTicks(w, 60);
    for (const v of villagersOf(w, r.id)) v.penalty = 0; // skip the soldiers' retraining time
    expect(applyCommand(w, { type: 'ClearDen', actor: r.owner, realmId: r.id, denId: den.id }).ok).toBe(true);
    runTicks(w, DAY);
    expect(w.log.filter((e) => e.type === 'squad').map((e) => e.message).join('\n')).toMatch(/cleared the .*Wolf den/);
    expect(den.threat).toBe(0);
    expect(den.quietUntil).toBeGreaterThan(20);
    const raidsBefore = w.log.filter((e) => /raided/.test(e.message)).length;
    runTicks(w, DAY * 20);
    expect(w.log.filter((e) => /raided/.test(e.message)).length).toBe(raidsBefore);
    expect((r.stock.hide ?? 0) + (r.stock.bone ?? 0)).toBeGreaterThan(0);
  });
});

describe('saving', () => {
  it('a world saved mid-game with M7 state plays on identically', () => {
    const a = newWorld(9);
    runDays(a, 35);
    const b = restoreWorld(serializeWorld(a));
    runDays(a, 10);
    runDays(b, 10);
    expect(serializeWorld(b)).toBe(serializeWorld(a));
  });

  it('migrates a version 3 save', () => {
    const w = newWorld(9);
    runDays(w, 5);
    const old = JSON.parse(serializeWorld(w));
    old.version = 3;
    delete old.dens;
    delete old.incidents;
    for (const r of old.realms) for (const k of ['unrest', 'unrestParts', 'grievance', 'policy', 'flags', 'events', 'scheduled', 'lastEventDay', 'founded']) delete r[k];
    for (const v of old.villagers) {
      delete v.sick;
      delete v.striking;
    }
    for (const b of old.buildings) delete b.damaged;
    const m = restoreWorld(JSON.stringify(old));
    expect(m.version).toBe(SAVE_VERSION);
    expect(m.realms[0]!.unrest).toBe(20);
    expect(m.dens.length).toBeGreaterThan(0);
    runDays(m, 3);
  });
});

describe('120-day stand-in players', () => {
  const seeds = [1, 2, 3];
  const play = (profile: 'good' | 'neglect' | 'greedy', seed: number) => {
    const world = newWorld(seed);
    let strikeDays = 0;
    let peak = 0;
    for (let d = 0; d < 120; d++) {
      runDays(world, 1, profile);
      const people = villagersOf(world, realmOf(world).id);
      if (people.some((v) => v.striking)) strikeDays++;
      peak = Math.max(peak, people.length);
    }
    const lines = world.log.map((e) => e.message);
    return { pop: villagersOf(world, realmOf(world).id).length, peak, strikeDays, deaths: realmOf(world).deaths, starved: lines.filter((m) => m.includes('starved')).length, raids: lines.filter((m) => /raided/.test(m)).length };
  };

  it('good thrives, neglect declines for reasons other than hunger, greedy hits strikes', () => {
    for (const seed of seeds) {
      const good = play('good', seed);
      const neglect = play('neglect', seed);
      const greedy = play('greedy', seed);
      expect(good.pop, `good seed ${seed}`).toBeGreaterThanOrEqual(30);
      expect(good.deaths, `good seed ${seed}`).toBeLessThanOrEqual(6);
      expect(neglect.pop, `neglect seed ${seed}`).toBeLessThan(neglect.peak * 0.8);
      expect(neglect.pop, `neglect seed ${seed}`).toBeLessThan(good.pop);
      expect(neglect.raids, `neglect seed ${seed}`).toBeGreaterThan(3);
      expect(neglect.deaths - neglect.starved, `neglect seed ${seed}`).toBeGreaterThan(neglect.starved);
      expect(greedy.strikeDays, `greedy seed ${seed}`).toBeGreaterThan(0);
    }
  }, 240_000);
});
