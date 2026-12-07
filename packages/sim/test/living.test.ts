// The living world: realms can be swallowed, questions are not asked twice.
import { describe, expect, it } from 'vitest';
import { defaultGrandConfig } from '../src/grand/config';
import { fireEvent } from '../src/grand/events';
import { relationOf } from '../src/grand/nations';
import { spawnPlayer } from '../src/grand/player';
import { declareWar, makePeace } from '../src/grand/war';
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
});
