// Tactical fights: facing, flanks, charges, formations, morale, focus orders, hunts.
import { describe, expect, it } from 'vitest';
import type { DenBattle } from '@game/shared';
import { applyCommand, hutOf, runTicks, serializeWorld, type World } from '../src/index';
import { startHunt, updateBattles } from '../src/battle';
import { squadMembers } from '../src/squads';
import { sideOf } from '../src/tactics';
import { chooseEvent, missingForOption } from '../src/events';
import { calm, giveBuilding, newWorld } from './helpers';

/** These check the rule maths tick by tick, so damage drips steadily here (blow by blow is tested in brawl.test.ts). */
const steady = (c: Parameters<typeof calm>[0]) => {
  calm(c);
  c.squads.brawl.on = false;
};

const realmOf = (w: World) => w.realms[0]!;

function withSoldiers(n: number, seed = 8) {
  const w = newWorld(seed, 1, steady);
  const r = realmOf(w);
  giveBuilding(w, r, 'watchtower');
  applyCommand(w, { type: 'SetWorkforce', actor: r.owner, realmId: r.id, jobs: { food: 20 - n - 2, build: 2, guard: n } });
  runTicks(w, 60);
  return { w, r };
}

/** A one-monster fight placed right next to the squad, facing a given way. */
function duel(w: World, facing: number, from: { dx: number; dy: number }): DenBattle {
  const sq = realmOf(w).squads[0]!;
  const b: DenBattle = {
    id: 5000,
    realmId: realmOf(w).id,
    denId: -1,
    kind: 'pack',
    label: 'the test pack',
    x: sq.x,
    y: sq.y,
    start: w.tick,
    total: 1,
    lastContact: w.tick,
    foes: [{ id: 5001, kind: 'wolves', x: sq.x + from.dx, y: sq.y + from.dy, path: [], moveTicks: 0, hp: 50, maxHp: 50, power: 0.0001, target: null, facing, morale: 1 }],
    hits: [],
  };
  w.battles = [b];
  return b;
}

describe('facing and flanks', () => {
  it('tells front, side and back apart', () => {
    const at = { x: 0, y: 0 };
    expect(sideOf(at, 0, { x: 1, y: 0 })).toBe('front');
    expect(sideOf(at, 0, { x: 0, y: 1 })).toBe('flank');
    expect(sideOf(at, 0, { x: -1, y: 0 })).toBe('rear');
  });

  it('a blow in the back does twice the damage of one in the face', () => {
    const hit = (facing: number) => {
      // A short line, so every man stands squarely behind (or in front of) the wolf.
      const { w, r } = withSoldiers(3);
      const sq = r.squads[0]!;
      sq.run = 0;
      const b = duel(w, facing, { dx: 1, dy: 0 });
      // Knocked down, so it cannot turn round to face the squad.
      b.foes[0]!.stunUntil = w.tick + 100;
      updateBattles(w);
      return 50 - b.foes[0]!.hp;
    };
    // The wolf stands east of the squad. Facing west (PI) it looks at the squad; facing east (0) it shows its back.
    const front = hit(Math.PI);
    const back = hit(0);
    expect(front).toBeGreaterThan(0);
    expect(back / front).toBeCloseTo(2, 1);
  });

  it('a squad that runs in charges: a big first blow and the monster is knocked down', () => {
    const blow = (run: number) => {
      const { w, r } = withSoldiers(5);
      const sq = r.squads[0]!;
      sq.run = run;
      const b = duel(w, Math.PI, { dx: 1, dy: 0 });
      updateBattles(w);
      return { w, b, dmg: 50 - b.foes[0]!.hp, sq };
    };
    const charge = blow(5);
    expect(charge.b.foes[0]!.stunUntil).toBeGreaterThan(charge.w.tick);
    expect(charge.b.hits!.some((h) => h.tag === 'charge')).toBe(true);
    expect(charge.sq.run).toBe(0);
    expect(charge.dmg / blow(0).dmg).toBeGreaterThan(40);
  });

  it('a shield wall takes much less from the front than a loose squad', () => {
    const taken = (formation: 'shieldwall' | 'loose') => {
      const { w, r } = withSoldiers(5);
      const sq = r.squads[0]!;
      applyCommand(w, { type: 'SquadFormation', actor: r.owner, realmId: r.id, squadId: sq.id, formation });
      sq.facing = 0;
      const b = duel(w, Math.PI, { dx: 1, dy: 0 });
      b.foes[0]!.power = 20;
      b.foes[0]!.hp = 1e6;
      b.foes[0]!.maxHp = 1e6;
      const before = squadMembers(w, sq).reduce((a, v) => a + v.hp, 0);
      for (let i = 0; i < 20; i++) updateBattles(w);
      return before - squadMembers(w, sq).reduce((a, v) => a + v.hp, 0);
    };
    expect(taken('shieldwall')).toBeLessThan(taken('loose') * 0.5);
  });

  it('a squad that loses heart runs home and takes no orders until it rallies', () => {
    const { w, r } = withSoldiers(5);
    const sq = r.squads[0]!;
    sq.morale = 0.21;
    const b = duel(w, Math.PI, { dx: 1, dy: 0 });
    b.foes[0]!.power = 40;
    b.foes[0]!.hp = 1e6;
    b.foes[0]!.maxHp = 1e6;
    sq.facing = Math.PI; // its back to the monster
    for (let i = 0; i < 10 && sq.routUntil === undefined; i++) updateBattles(w);
    expect(sq.routUntil).toBeGreaterThan(w.tick);
    expect(sq.order.kind).toBe('post');
    const res = applyCommand(w, { type: 'SquadOrder', actor: r.owner, realmId: r.id, squadId: sq.id, order: { kind: 'move', x: sq.x, y: sq.y } });
    expect(res.ok).toBe(false);
    expect(w.log.some((e) => /lost heart/.test(e.message))).toBe(true);
  });
});

describe('hunting a pack', () => {
  it('the wolves event can send soldiers after the pack, and a strong squad wins', () => {
    const { w, r } = withSoldiers(10);
    const def = w.config.events.list.hard_winter_wolves!;
    const opt = def.options.findIndex((o) => o.effects.hunt);
    expect(opt).toBeGreaterThanOrEqual(0);
    expect(missingForOption(w, r, def, opt)).toEqual([]);
    r.events.push({ uid: 77, event: 'hard_winter_wolves', deadline: w.tick + 1000 });
    expect(chooseEvent(w, r, 77, opt)).toBeNull();
    const b = w.battles!.find((x) => x.kind === 'pack')!;
    expect(b).toBeTruthy();
    const sent = r.squads.find((s) => s.order.battleId === b.id)!;
    expect(sent).toBeTruthy();
    // Send the second squad too.
    const other = r.squads.find((s) => s !== sent)!;
    expect(applyCommand(w, { type: 'SquadOrder', actor: r.owner, realmId: r.id, squadId: other.id, order: { kind: 'attack', battleId: b.id } }).ok).toBe(true);
    for (let i = 0; i < 4000 && (w.battles ?? []).length; i++) runTicks(w, 1);
    expect(w.battles ?? []).toHaveLength(0);
    expect(w.log.some((e) => /broke the pack|slipped away/.test(e.message))).toBe(true);
  });

  it('without a squad the option cannot be picked', () => {
    const w = newWorld(8, 1, calm);
    const r = realmOf(w);
    const def = w.config.events.list.hard_winter_wolves!;
    const opt = def.options.findIndex((o) => o.effects.hunt);
    expect(missingForOption(w, r, def, opt).join()).toMatch(/squad/);
  });

  it('right-click on one wolf: the squad goes for that one', () => {
    const { w, r } = withSoldiers(5);
    const b = startHunt(w, r, 'wolves', 3, 3)!;
    const sq = r.squads[0]!;
    const foe = b.foes[2]!;
    expect(applyCommand(w, { type: 'SquadOrder', actor: r.owner, realmId: r.id, squadId: sq.id, order: { kind: 'engage', foeId: foe.id } }).ok).toBe(true);
    expect(sq.order.foeId).toBe(foe.id);
    expect(sq.state).toBe('marching');
  });

  it('is deterministic', () => {
    const run = () => {
      const { w, r } = withSoldiers(5);
      startHunt(w, r, 'wolves', 4, 3.5);
      runTicks(w, 900);
      return serializeWorld(w);
    };
    expect(run()).toBe(run());
  });

  it('a pack spot is near the hall', () => {
    const { w, r } = withSoldiers(5);
    const b = startHunt(w, r, 'wolves', 4, 3.5)!;
    const hut = hutOf(w, r);
    expect(Math.hypot(b.x - hut.x, b.y - hut.y)).toBeLessThan(17);
  });
});
