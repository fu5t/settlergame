import { describe, expect, it } from 'vitest';
import { applyCommand, restoreWorld, serializeWorld, runTicks, villagersOf } from '../src/index';
import { calm, newWorld } from './helpers';

function setup() {
  const w = newWorld(5, 1, calm);
  const r = w.realms[0]!;
  const people = villagersOf(w, r.id);
  return { w, r, people };
}

describe('Hut screen: people and chosen jobs', () => {
  it('gives every villager traits and a lean, the same for the same seed', () => {
    const a = setup();
    const b = setup();
    expect(a.people.length).toBeGreaterThan(0);
    for (const v of a.people) {
      expect(v.traits!.length).toBeGreaterThan(0);
      expect(Object.keys(v.lean!).length).toBe(4);
    }
    expect(a.people.map((v) => v.traits)).toEqual(b.people.map((v) => v.traits));
  });

  it('places a chosen person in a job and keeps them there through the sliders', () => {
    const { w, r, people } = setup();
    const who = people[0]!;
    const res = applyCommand(w, { type: 'AssignPerson', actor: r.owner, realmId: r.id, villagerId: who.id, job: 'food' });
    expect(res.ok).toBe(true);
    expect(who.role).toBe('food');
    expect(who.pinned).toBe(true);
    // Sliders ask for nobody on food: the placed person stays.
    applyCommand(w, { type: 'SetWorkforce', actor: r.owner, realmId: r.id, jobs: { wood: people.length - 1 } });
    expect(who.role).toBe('food');
    runTicks(w, w.config.time.ticksPerDay * 2);
    expect(who.role).toBe('food');
  });

  it('can free a person so the sliders move them again, and rejects soldiers and bad ids', () => {
    const { w, r, people } = setup();
    const who = people[1]!;
    applyCommand(w, { type: 'AssignPerson', actor: r.owner, realmId: r.id, villagerId: who.id, job: 'food' });
    applyCommand(w, { type: 'AssignPerson', actor: r.owner, realmId: r.id, villagerId: who.id, job: 'food', pin: false });
    expect(who.pinned).toBe(false);
    expect(applyCommand(w, { type: 'AssignPerson', actor: r.owner, realmId: r.id, villagerId: who.id, job: 'guard' }).ok).toBe(false);
    expect(applyCommand(w, { type: 'AssignPerson', actor: r.owner, realmId: r.id, villagerId: 99999, job: 'food' }).ok).toBe(false);
  });

  it('old saves without traits get them on load', () => {
    const { w } = setup();
    const copy = JSON.parse(serializeWorld(w));
    for (const v of copy.villagers) {
      delete v.traits;
      delete v.lean;
    }
    const back = restoreWorld(JSON.stringify(copy));
    expect(back.villagers.every((v) => v.traits && v.lean)).toBe(true);
    expect(back.villagers.map((v) => v.traits)).toEqual(w.villagers.map((v) => v.traits));
  });
});
