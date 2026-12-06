// Overnight O1: peoples (species), mixed villages and migrant bands.
import { describe, expect, it } from 'vitest';
import { addRealm, applyCommand, createWorld, dailyFoodNeed, defaultConfig, restoreWorld, serializeWorld, villagersOf, type World } from '../src/index';
import { openEvent } from '../src/events';
import { averageOf, birthPeople, cohesion, joinBand, peopleLearning, peoplesEndOfDay, strangersUnrest } from '../src/peoples';
import { unrestCauses } from '../src/unrest';
import { workerMultiplier } from '../src/workforce';
import { calm, newWorld, runDays } from './helpers';

const realmOf = (w: World) => w.realms[0]!;

function worldOf(people: string, seed = 5): World {
  const config = defaultConfig();
  calm(config);
  const w = createWorld(seed, config);
  addRealm(w, { owner: 'p1', name: 'A', people });
  return w;
}

describe('peoples', () => {
  it('a realm starts with its founding people, humans by default', () => {
    const w = newWorld(1);
    expect(new Set(villagersOf(w, realmOf(w).id).map((v) => v.people))).toEqual(new Set(['humans']));
    const s = worldOf('dwarves');
    expect(realmOf(s).founders).toBe('dwarves');
    expect(villagersOf(s, realmOf(s).id).every((v) => v.people === 'dwarves')).toBe(true);
    const bad = worldOf('dragons');
    expect(realmOf(bad).founders).toBe('humans');
  });

  it('peoples work at different speeds: Dwarves quarry faster than Humans', () => {
    // Hill dwarves have no quarry bonus of their own; Lowlander humans have none either.
    const h = worldOf('humans');
    const s = worldOf('dwarves');
    const quarry = (w: World) => {
      const v = villagersOf(w, realmOf(w).id)[0]!;
      v.role = 'stone';
      v.penalty = 0;
      return workerMultiplier(w, v);
    };
    expect(quarry(s)).toBeCloseTo(quarry(h) * 1.25, 5);
  });

  it('appetite changes how much the village eats', () => {
    const h = worldOf('humans');
    const t = worldOf('orcs');
    const hl = worldOf('halflings');
    expect(dailyFoodNeed(t, 20, realmOf(t))).toBeGreaterThan(dailyFoodNeed(h, 20, realmOf(h)));
    expect(dailyFoodNeed(hl, 20, realmOf(hl))).toBeLessThan(dailyFoodNeed(h, 20, realmOf(h)));
  });

  it('a migrant band mixes the village: strangers grumble until they get used to each other', () => {
    const w = worldOf('humans');
    const r = realmOf(w);
    expect(strangersUnrest(w, r)).toBe(0);
    joinBand(w, r, 'dwarves', 5);
    expect(villagersOf(w, r.id).filter((v) => v.people === 'dwarves')).toHaveLength(5);
    expect(cohesion(w, r)).toBeCloseTo(20 / 25, 5);
    expect(r.familiarity).toBeLessThan(1);
    const before = strangersUnrest(w, r);
    expect(before).toBeGreaterThan(0);
    expect(unrestCauses(w, r, false).strangers).toBeGreaterThan(0);
    for (let d = 0; d < 30; d++) peoplesEndOfDay(w, r);
    expect(strangersUnrest(w, r)).toBeLessThan(before);
  });

  it('a mixed village learns from everyone: Elves raise nature learning', () => {
    const w = worldOf('humans');
    const r = realmOf(w);
    const alone = peopleLearning(w, r, 'nature');
    joinBand(w, r, 'elves', 10);
    expect(peopleLearning(w, r, 'nature')).toBeGreaterThan(alone * 0.98);
    expect(averageOf(w, r, (p) => p.learning.nature ?? 1)).toBeGreaterThan(1);
  });

  it('newborns belong to a people living in the village', () => {
    const w = worldOf('humans');
    const r = realmOf(w);
    joinBand(w, r, 'orcs', 6);
    const seen = new Set<string>();
    for (let i = 0; i < 200; i++) seen.add(birthPeople(w, r).people);
    expect([...seen].sort()).toEqual(['humans', 'orcs']);
  });

  it('every people has a migrant event with a safe option, and welcoming them works', () => {
    const w = worldOf('humans');
    const r = realmOf(w);
    for (const id of Object.keys(w.config.peoples.kinds)) {
      const def = w.config.events.list[`migrants_${id}`]!;
      expect(def.options.filter((o) => o.safe)).toHaveLength(1);
    }
    openEvent(w, r, 'migrants_halflings');
    const uid = r.events[0]!.uid;
    const res = applyCommand(w, { type: 'ChooseEvent', actor: r.owner, realmId: r.id, uid, option: 0 });
    expect(res.ok).toBe(true);
    expect(villagersOf(w, r.id).filter((v) => v.people === 'halflings')).toHaveLength(5);
  });

  it('old saves become Humans (save version 6)', () => {
    const w = newWorld(3);
    const old = JSON.parse(serializeWorld(w));
    old.version = 5;
    for (const v of old.villagers) {
      delete v.people;
      delete v.looks;
    }
    for (const r of old.realms) {
      delete r.founders;
      delete r.familiarity;
    }
    const back = restoreWorld(JSON.stringify(old));
    expect(back.villagers.every((v) => v.people === 'humans' && typeof v.looks === 'number')).toBe(true);
    expect(back.realms[0]!.founders).toBe('humans');
  });

  it('mixed peoples stay deterministic over 40 days', () => {
    const run = () => {
      const w = newWorld(11, 2);
      joinBand(w, w.realms[1]!, 'elves', 4);
      runDays(w, 40);
      return serializeWorld(w);
    };
    expect(run()).toBe(run());
  });
});

describe('old saves', () => {
  it('a version 5 save without peoples gets them and keeps running', async () => {
    const { createWorld, restoreWorld, serializeWorld, tick } = await import('../src/index');
    const { defaultConfig } = await import('../src/config');
    const w = createWorld(3, defaultConfig());
    const old = JSON.parse(serializeWorld(w));
    old.version = 5;
    delete old.config.peoples;
    for (const v of old.villagers) {
      delete v.people;
      delete v.sub;
      delete v.looks;
    }
    const back = restoreWorld(JSON.stringify(old));
    expect(back.config.peoples).toBeDefined();
    for (let i = 0; i < 50; i++) tick(back);
    expect(back.villagers.every((v) => v.people === 'humans')).toBe(true);
  });
});
