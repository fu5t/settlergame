// The living world: realms can be swallowed, questions are not asked twice.
import { describe, expect, it } from 'vitest';
import { defaultGrandConfig } from '../src/grand/config';
import { fireEvent } from '../src/grand/events';
import { relationOf } from '../src/grand/nations';
import { spawnPlayer } from '../src/grand/player';
import { declareWar, makePeace, rebelPower, revoltsMonth } from '../src/grand/war';
import { createGrandWorld } from '../src/grand/world';

const cfg = defaultGrandConfig();

describe('living world', () => {
  it('a realm fully occupied, capital and all, is annexed and falls', () => {
    const w = createGrandWorld(21, cfg);
    const a = w.nations[0]!;
    const nb = w.provinces.find((p) => p.owner === a.id && p.neighbors.some((x) => w.provinces[x]!.owner !== null && w.provinces[x]!.owner !== a.id))!;
    const b = w.nations[nb.neighbors.map((x) => w.provinces[x]!.owner).find((o) => o !== null && o !== a.id)!]!;
    relationOf(a, b.id).alliance = relationOf(b, a.id).alliance = false;
    expect(declareWar(w, a, b).ok).toBe(true);
    const war = w.wars.find((x) => x.attackers.includes(a.id) && x.defenders.includes(b.id))!;
    for (const p of w.provinces) if (p.owner === b.id) p.controller = a.id;
    war.score = 100;
    makePeace(w, war, 0, 'conquer');
    expect(w.provinces.some((p) => p.owner === b.id)).toBe(false);
    expect(b.alive).toBe(false);
  });

  it('the same event card is not shown twice while open', () => {
    const w = createGrandWorld(7, cfg);
    const me = spawnPlayer(w, 'p1', 'Tester', 'human')!;
    const n = w.nations[me.nation!]!;
    const before = w.events.length;
    fireEvent(w, 'village_dispute', n, me.village!.province, me.id);
    fireEvent(w, 'village_dispute', n, me.village!.province, me.id);
    expect(w.events.length - before).toBe(1);
  });

  it('a monster horde burns its province, then moves on or scatters', () => {
    const w = createGrandWorld(7, cfg);
    const p = w.provinces.find((q) => !q.sea && q.owner !== null && q.id !== w.nations[q.owner]!.capital)!;
    p.revolt = { men: 4000, since: w.day, kind: 'horde', lair: 'trolls' };
    p.devastation = 0;
    expect(rebelPower(p)).toBeGreaterThan(4 * 1.7);
    revoltsMonth(w);
    expect(p.devastation).toBeGreaterThan(0);
    expect(p.revolt?.kind).toBe('horde');
    w.day += cfg.war.hordeMonths * 30;
    revoltsMonth(w);
    expect(p.revolt).toBeNull();
    // Never a rebel victory: the realm keeps the province.
    expect(p.owner).not.toBeNull();
  });
});

describe('ages', () => {
  it('the world enters a new age when a realm learns enough engineering', async () => {
    const { agesYear } = await import('../src/grand/tick');
    const w = createGrandWorld(7, cfg);
    agesYear(w);
    expect(w.age).toBe(0);
    w.nations[0]!.levels.tech = 5;
    agesYear(w);
    expect(cfg.ages[w.age!]!.name).toBe('Age of Powder');
    expect(w.log.some((e) => e.kind === 'age')).toBe(true);
  });
});

describe('hired swords', () => {
  it('join the band at home for gold and die before village men', async () => {
    const { bandCommand } = await import('../src/grand/band');
    const w = createGrandWorld(7, cfg);
    const me = spawnPlayer(w, 'p1', 'Tester', 'human')!;
    me.village!.men = 5;
    me.gold = 100;
    expect(bandCommand(w, me, 'hire').ok).toBe(false); // no band yet
    expect(bandCommand(w, me, 'muster').ok).toBe(true);
    expect(bandCommand(w, me, 'hire').ok).toBe(true);
    expect(me.band!.men).toBe(10);
    expect(me.band!.mercs).toBe(5);
    expect(me.gold).toBe(70);
    expect(bandCommand(w, me, 'hire').ok).toBe(true);
    expect(bandCommand(w, me, 'hire').ok).toBe(false); // at most 2x own soldiers
  });
});

describe('succession wars', () => {
  it('with no heir, a rival lord may break away and fight for the throne', async () => {
    const { succeed } = await import('../src/grand/characters');
    let wars = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const w = createGrandWorld(seed, cfg);
      const n = w.nations.find((x) => w.provinces.filter((p) => p.owner === x.id && p.lord !== null && p.id !== x.capital).length >= 2 && w.provinces.filter((p) => p.owner === x.id).length >= 5);
      if (!n) continue;
      n.heir = null;
      const before = w.nations.length;
      succeed(w, n, 'died');
      if (w.nations.length > before) {
        wars++;
        const pretender = w.nations[w.nations.length - 1]!;
        expect(w.wars.some((x) => x.attackers.includes(pretender.id) && x.defenders.includes(n.id))).toBe(true);
      }
    }
    expect(wars).toBeGreaterThan(0);
  });
});

describe('migrations', () => {
  it('a big band walks to empty land and founds a realm', async () => {
    const { startMigration, migrationsMonth } = await import('../src/grand/migrations');
    const w = createGrandWorld(21, cfg);
    // A war-torn province next to the wilds.
    const src = w.provinces.find((p) => p.owner !== null && !p.sea && p.neighbors.some((x) => { const q = w.provinces[x]!; return !q.sea && q.owner === null && !q.revolt && (!q.lair || q.lair.threat <= 3); }))!;
    const nations = w.nations.length;
    const m = startMigration(w, src)!;
    expect(m).not.toBeNull();
    m.people = 2000;
    expect(m.path).toHaveLength(1);
    const goal = m.path[0]!;
    migrationsMonth(w);
    expect(w.migrations).toHaveLength(0);
    expect(w.nations).toHaveLength(nations + 1);
    const n = w.nations[nations]!;
    expect(w.provinces[goal]!.owner).toBe(n.id);
    expect(n.race).toBe(src.race);
    expect(n.capital).toBe(goal);
  });

  it('migrations come and go over decades without breaking the world', async () => {
    const { runGrandDays } = await import('../src/grand/tick');
    // Seed-dependent: try a few seeds, at least one must see a migration in 15 years.
    let seen = false;
    let w = createGrandWorld(5, cfg);
    for (const seed of [5, 6, 7]) {
      w = createGrandWorld(seed, cfg);
      runGrandDays(w, 360 * 15);
      if (w.log.some((e) => e.kind === 'migration')) {
        seen = true;
        break;
      }
    }
    expect(seen).toBe(true);
    for (const m of w.migrations ?? []) expect(w.provinces[m.at]).toBeDefined();
  });
});

describe('tasks from the crown', () => {
  it('arrive, can be done for favour, and lapse if ignored', async () => {
    const { tasksMonth, taskCommand } = await import('../src/grand/tasks');
    const w = createGrandWorld(9, { ...cfg, tasks: { monthlyChance: 1, lairDays: 300, otherDays: 150, failFavour: 4, refuseFavour: 2 } });
    const me = spawnPlayer(w, 'p1', 'Testford');
    // A village still on hall level 1 gets no asks yet.
    me.village!.hall = 1;
    tasksMonth(w);
    expect(me.task).toBeFalsy();
    me.village!.hall = 2;
    me.village!.men = 12;
    me.village!.wealth = 200;
    tasksMonth(w);
    expect(me.task).toBeTruthy();
    // Asks never outsize the village: at most 60% of its soldiers.
    if (me.task!.kind === 'men') expect(me.task!.amount).toBeLessThanOrEqual(7);
    // A gold task, paid.
    me.task = { kind: 'gold', amount: 20, due: w.day + 150, reward: { favour: 7, prestige: 3, gold: 0 }, text: 'Pay' };
    me.gold = 5;
    expect(taskCommand(w, me, 'deliver').ok).toBe(false);
    me.gold = 30;
    const f = me.favour;
    expect(taskCommand(w, me, 'deliver').ok).toBe(true);
    expect(me.gold).toBe(10);
    expect(me.favour).toBe(Math.min(100, f + 7));
    expect(me.task).toBeNull();
    // A lair task completes by itself once the lair is gone.
    const lair = w.provinces.find((p) => p.lair && !p.sea)!;
    me.task = { kind: 'lair', province: lair.id, amount: 0, due: w.day + 300, reward: { favour: 8, prestige: 8, gold: 15 }, text: 'Clear' };
    lair.lair = null;
    const pr = me.prestige;
    tasksMonth(w);
    expect(me.prestige).toBe(pr + 8);
    // A soldiers task left too long lapses.
    me.task = { kind: 'men', amount: 50, due: w.day - 1, reward: { favour: 5, prestige: 5, gold: 0 }, text: 'Show' };
    const f2 = me.favour;
    tasksMonth(w);
    // First an unmet ask gets a grace period, no penalty yet...
    expect(me.favour).toBe(f2);
    expect(me.task!.graced).toBe(true);
    // ...then it lapses if still unmet.
    me.task!.due = w.day - 1;
    tasksMonth(w);
    expect(me.favour).toBe(f2 - 4);
  });
});
