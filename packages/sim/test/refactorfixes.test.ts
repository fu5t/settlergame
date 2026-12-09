// Fixes that came with the village-first refactor.
import { describe, expect, it } from 'vitest';
import { takeOver } from '../src/villagepeace';
import { applyGrandCommand } from '../src/grand/commands';
import { defaultGrandConfig } from '../src/grand/config';
import { createGrandWorld } from '../src/grand/world';
import { newWorld } from './helpers';

describe('takeover and factions', () => {
  it('dens around a conquered village become the winner\'s, so they do not raid a ghost', () => {
    const world = newWorld(42, 2);
    const [a, b] = world.realms;
    const denIds = world.dens.filter((d) => d.realmId === b!.id).map((d) => d.id);
    expect(denIds.length).toBeGreaterThan(0);
    takeOver(world, a!, b!);
    expect(world.dens.filter((d) => d.realmId === b!.id).length).toBe(0);
    for (const id of denIds) expect(world.dens.find((d) => d.id === id)!.realmId).toBe(a!.id);
  });

  it('when a faction leader walks away the strongest member takes over; with none left it ends cleanly', () => {
    const w = createGrandWorld(5, defaultGrandConfig());
    const n = w.nations[0]!;
    const [lead, m1, m2] = w.characters.filter((c) => c.nation === n.id && c.rank !== 'ruler').slice(0, 3);
    for (const c of [lead!, m1!, m2!]) c.player = `p${c.id}`;
    m2!.prestige = 99;
    const f = { id: 999, nation: n.id, goal: 'lowtax', leader: lead!.id, members: [m1!.id, m2!.id], candidate: null, power: 0, ultimatum: null };
    w.factions.push(f);
    for (const c of [lead!, m1!, m2!]) c.faction = f.id;
    expect(applyGrandCommand(w, { type: 'LeaveFaction', actor: lead!.player! }).ok).toBe(true);
    expect(f.leader).toBe(m2!.id);
    expect(f.members).toEqual([m1!.id]);
    applyGrandCommand(w, { type: 'LeaveFaction', actor: m2!.player! });
    applyGrandCommand(w, { type: 'LeaveFaction', actor: m1!.player! });
    expect(w.factions.find((x) => x.id === 999)).toBeUndefined();
    expect([lead!, m1!, m2!].every((c) => c.faction === null)).toBe(true);
  });
});
