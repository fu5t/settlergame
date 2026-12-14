// What the enemy is doing, in words, for the map labels and the fight bar.
import { describe, expect, it } from 'vitest';
import type { DenBattle, Foe, Squad } from '@game/shared';
import { intentOf, intentSummary } from '../src/foeIntent';

const foe = (id: number, x: number, y: number, extra: Partial<Foe> = {}): Foe => ({ id, kind: 'wolves', x, y, path: [], moveTicks: 0, hp: 2, maxHp: 2, power: 1, target: null, ...extra });
const raid = (foes: Foe[], at?: number): DenBattle => ({
  id: 1, realmId: 1, denId: 9, x: 10, y: 10, start: 0, foes, total: foes.length, lastContact: 0, kind: 'raid',
  raid: { tx: 10, ty: 10, what: 'the Field', strength: 5, warned: false, at },
});
const squad = { id: 7, name: 'Squad 1' } as Squad;

describe('enemy intent', () => {
  it('tells raiders on the way, plunderers, fighters, chasers and runners apart', () => {
    const at = new Map([[7, { x: 3, y: 3 }]]);
    const b = raid([foe(1, 20, 10), foe(2, 10, 11), foe(3, 3, 4, { target: 7 }), foe(4, 15, 3, { target: 7 }), foe(5, 30, 30, { fleeing: true })]);
    expect(b.foes.map((f) => intentOf(f, b, at, 0).kind)).toEqual(['raiding', 'plundering', 'fighting', 'chasing', 'fleeing']);
    expect(intentSummary(b, [squad], at, 0)).toBe('1 heading for the Field, 1 plundering the Field, 1 fighting Squad 1, 1 going for Squad 1, 1 running home');
  });

  it('a foe that just struck counts as fighting even a little apart', () => {
    const b = raid([foe(1, 6, 3, { target: 7 })]);
    b.hits = [{ tick: 95, by: 'foe', from: 1, to: 7, amount: 1 }];
    expect(intentOf(b.foes[0]!, b, new Map([[7, { x: 3, y: 3 }]]), 100).kind).toBe('fighting');
  });
});
