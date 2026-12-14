// A war declared on the player must carry who declared it and why, so the client can raise the alert.
import { describe, expect, it } from 'vitest';
import type { Nation } from '@game/shared';
import { defaultGrandConfig } from '../src/grand/config';
import { relationOf } from '../src/grand/nations';
import { declareWar } from '../src/grand/war';
import { createGrandWorld } from '../src/grand/world';
import { warAction, warWith } from '../src/villagewar';
import { newWorld } from './helpers';

describe('war declared on you', () => {
  it('village war: the target sees who declared it and why', () => {
    const w = newWorld(5, 2);
    const [me, foe] = w.realms;
    expect(warAction(w, foe!, me!.id, 'war', 'a long grudge')).toBeNull();
    const mine = warWith(me!, foe!.id)!;
    expect(mine.by).toBe(foe!.id);
    expect(mine.why).toBe('a long grudge');
    expect(w.log.some((l) => l.realmId === me!.id && l.message.includes('declared war on you (a long grudge)'))).toBe(true);
    expect(w.incidents.some((i) => i.realmId === me!.id && i.text === 'War!')).toBe(true);
  });

  it('world war: the war records its casus belli', () => {
    const w = createGrandWorld(7, defaultGrandConfig());
    const a = w.nations.find((n) => n.alive)!;
    const nb = w.provinces.find((p) => p.owner === a.id && p.neighbors.some((x) => w.provinces[x]!.owner !== null && w.provinces[x]!.owner !== a.id))!;
    const b = w.nations[nb.neighbors.map((x) => w.provinces[x]!.owner).find((o) => o !== null && o !== a.id)!]! as Nation;
    relationOf(a, b.id).alliance = relationOf(b, a.id).alliance = false;
    expect(declareWar(w, a, b).ok).toBe(true);
    const war = w.wars[w.wars.length - 1]!;
    expect(war.defenders).toContain(b.id);
    expect(war.why).toBeTruthy();
  });
});
