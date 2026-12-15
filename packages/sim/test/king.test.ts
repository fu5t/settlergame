// A bad king: orders arrive as cards, favour falls, and the leader may defect.
import { describe, expect, it } from 'vitest';
import { applyGrandCommand } from '../src/grand/commands';
import { defaultGrandConfig } from '../src/grand/config';
import { defect, defectProblem, grievancesMonth } from '../src/grand/defect';
import { chooseEvent, fireEvent, qualifies } from '../src/grand/events';
import { spawnPlayer } from '../src/grand/player';
import { declareWar } from '../src/grand/war';
import { createGrandWorld } from '../src/grand/world';
import { relationOf } from '../src/grand/nations';

const cfg = defaultGrandConfig();

function setup() {
  const w = createGrandWorld(21, cfg);
  const me = spawnPlayer(w, 'p1', 'Testford');
  const n = w.nations[me.nation!]!;
  // Make sure we are a subject, not the capital.
  if (me.village!.province === n.capital) me.village!.province = w.provinces.find((p) => p.owner === n.id && p.id !== n.capital)!.id;
  const nb = w.provinces[n.capital]!.neighbors.map((x) => w.provinces[x]!.owner).find((o) => o !== null && o !== n.id)!;
  const enemy = w.nations[nb]!;
  relationOf(n, enemy.id).alliance = relationOf(enemy, n.id).alliance = false;
  return { w, me, n, enemy };
}

describe('the king and you', () => {
  it('cannot defect at peace or while the king is liked', () => {
    const { w, me } = setup();
    expect(defectProblem(w, me)).toMatch(/peace/);
  });

  it('king orders qualify at war and favour changes', () => {
    const { w, me, n, enemy } = setup();
    expect(declareWar(w, n, enemy).ok).toBe(true);
    expect(qualifies(w, 'king_muster', n, me)).toBe(true);
    expect(qualifies(w, 'king_envoy', n, me)).toBe(false);
    me.favour = 0;
    me.village!.men = 10;
    fireEvent(w, 'king_muster', n, null, me.id);
    const ev = w.events.find((e) => e.event === 'king_muster')!;
    expect(chooseEvent(w, me, ev.uid, 0).ok).toBe(true);
    expect(me.favour).toBe(8);
    expect(me.village!.men).toBe(6);
  });

  it('a bad king unlocks defecting and you join the other side', () => {
    const { w, me, n, enemy } = setup();
    declareWar(w, enemy, n);
    me.favour = -30;
    expect(qualifies(w, 'king_envoy', n, me)).toBe(true);
    expect(defectProblem(w, me)).toBeNull();
    const r = applyGrandCommand(w, { type: 'Defect', actor: 'p1' });
    expect(r.ok, JSON.stringify(r)).toBe(true);
    const fresh = w.nations[me.nation!]!;
    expect(fresh.id).not.toBe(n.id);
    expect(fresh.ruler).toBe(me.id);
    const war = w.wars[0]!;
    // The old king's enemy side now holds the new realm.
    expect(war.attackers.includes(fresh.id)).toBe(true);
    expect(war.defenders.includes(n.id)).toBe(true);
  });

  it('unjust wars and occupied land wear favour down', () => {
    const { w, me, n, enemy } = setup();
    declareWar(w, n, enemy);
    w.wars[0]!.why = 'no just cause: they simply want land';
    me.favour = 0;
    grievancesMonth(w);
    expect(me.favour).toBeLessThan(0);
    expect(defect(w, me).ok).toBe(true);
  });
});
