import { describe, expect, it } from 'vitest';
import { applyCommand, soldierEdge, soldierKeep, soldierUpkeep, dailyFoodNeed, trainLevel, villagersOf } from '../src/index';
import { addTrain } from '../src/training';
import { newWorld } from './helpers';

function setup() {
  const w = newWorld();
  const realm = w.realms[0]!;
  const v = villagersOf(w, realm.id)[0]!;
  v.squadId = 1;
  v.kit = { weapon: 'sword', armour: 'mail', shield: '' };
  realm.squads.push({ id: 1, name: 'S', order: { kind: 'post' }, x: 0, y: 0, path: [], moveTicks: 0, state: 'holding' } as never);
  return { w, realm, v };
}

describe('soldier training', () => {
  it('levels come from points and raise strength', () => {
    const { w, v } = setup();
    const before = soldierEdge(w, v);
    addTrain(w, v, 'strength', 30);
    expect(trainLevel(w, v, 'strength')).toBe(2);
    expect(soldierEdge(w, v)).toBeGreaterThan(before);
  });
  it('buying a level costs coin and fails when broke', () => {
    const { w, realm, v } = setup();
    realm.stock.coin = 0;
    expect(applyCommand(w, { type: 'Troops', actor: realm.owner, realmId: realm.id, action: 'train', squadId: 1, stat: 'health' } as never)).toMatchObject({ ok: false });
    realm.stock.coin = 100;
    expect(applyCommand(w, { type: 'Troops', actor: realm.owner, realmId: realm.id, action: 'train', squadId: 1, stat: 'health' } as never)).toMatchObject({ ok: true });
    expect(trainLevel(w, v, 'health')).toBe(1);
    expect(realm.stock.coin).toBeLessThan(100);
  });
  it('upkeep grows with rank and training and feeds the food need', () => {
    const { w, realm, v } = setup();
    const base = soldierKeep(w, v);
    v.rank = 2;
    addTrain(w, v, 'speed', 100);
    const more = soldierKeep(w, v);
    expect(more.coin).toBeGreaterThan(base.coin);
    expect(more.meals).toBeGreaterThan(base.meals);
    expect(soldierUpkeep(w, realm.id).count).toBe(1);
    expect(dailyFoodNeed(w, 5, realm)).toBeGreaterThan(dailyFoodNeed(w, 5));
  });
});
