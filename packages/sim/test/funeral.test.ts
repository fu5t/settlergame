// Funeral house: the dead are listed, unburied dead raise sickness risk, a Funeral house buries them.
import { describe, expect, it } from 'vitest';
import { restoreWorld, runTicks, serializeWorld, sicknessRisk, unburiedCount, villagersOf } from '../src/index';
import { removePeople } from '../src/workforce';
import { calm, newWorld, giveBuilding } from './helpers';

const DAY = 600;

describe('funeral house', () => {
  it('records the dead and raises sickness while they lie unburied', () => {
    const w = newWorld(5, 1);
    const r = w.realms[0]!;
    removePeople(w, r, villagersOf(w, r.id).slice(0, 4), 'sickness');
    r.dead!.forEach((d) => (d.buried = true));
    const base = sicknessRisk(w, r, false).chance;
    r.dead!.forEach((d) => (d.buried = false));
    expect(r.dead).toHaveLength(4);
    expect(unburiedCount(r)).toBe(4);
    expect(sicknessRisk(w, r, false).chance).toBeGreaterThan(base * 1.2);
  });
  it('buries the dead each day once built, and removes the extra risk', () => {
    const w = newWorld(5, 1, calm);
    const r = w.realms[0]!;
    removePeople(w, r, villagersOf(w, r.id).slice(0, 4), 'starvation');
    giveBuilding(w, r, 'funeralhouse');
    runTicks(w, DAY * 2);
    expect(unburiedCount(r)).toBe(0);
    expect(r.dead!.every((d) => d.buried)).toBe(true);
  });
  it('old saves without a list of the dead still load', () => {
    const w = newWorld(5, 1, calm);
    delete w.realms[0]!.dead;
    const copy = restoreWorld(serializeWorld(w));
    runTicks(copy, DAY);
    expect(copy.config.funeral).toBeDefined();
  });
});
