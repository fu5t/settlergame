// Combat roles from gear, stances (hold, press, skirmish, fall back, rally), special moves and queued waypoints.
import { describe, expect, it } from 'vitest';
import type { Realm, Squad, Villager } from '@game/shared';
import { applyCommand, runTicks, serializeWorld, spawnVillager, villagersOf, type World } from '../src/index';
import { unitsOf, type Unit } from '../src/engage';
import { squadMembers } from '../src/squads';
import { chargeLands, dealtMult, lineOfFire, roleOf, takenMultFor, updateStances, wallBreak } from '../src/stances';
import { updateClashes } from '../src/villagewar';
import { calm, giveBuilding, newWorld } from './helpers';

function raise(world: World, realm: Realm, soldiers: number) {
  while (villagersOf(world, realm.id).length < 20) spawnVillager(world, realm);
  giveBuilding(world, realm, 'watchtower', 4, 0);
  expect(applyCommand(world, { type: 'SetWorkforce', actor: realm.owner, realmId: realm.id, jobs: { food: 20 - soldiers, guard: soldiers } }).ok).toBe(true);
}

function atWarWith(a = 5, b = 5) {
  const world = newWorld(21, 2, calm);
  const [r1, r2] = world.realms as [Realm, Realm];
  raise(world, r1, a);
  raise(world, r2, b);
  runTicks(world, 60);
  expect(applyCommand(world, { type: 'Alliance', actor: r1.owner, realmId: r1.id, to: r2.id, action: 'war' } as never).ok).toBe(true);
  return { world, r1, r2 };
}

const place = (s: Squad, x: number, y: number, facing: number) => Object.assign(s, { x, y, facing, path: [], state: 'holding', run: 0, morale: 1 });
const hpOf = (w: World, s: Squad) => squadMembers(w, s).reduce((a, v) => a + v.hp, 0);
const arm = (w: World, s: Squad, weapon: string, shield = '') => {
  for (const v of squadMembers(w, s)) v.kit = { weapon, armour: '', shield };
};
const cmd = (world: World, realm: Realm, c: Record<string, unknown>) => applyCommand(world, { actor: realm.owner, realmId: realm.id, ...c } as never);
const fakeUnit = (id: number, x: number, y: number, role: Unit['role'] = 'fighter', shield = false): Unit => ({ v: { id, hp: 1 } as Villager, squad: {} as Squad, x, y, reach: 5, ranged: role === 'archer', power: 1, role, shield });

describe('combat roles from gear', () => {
  it('the weapon sets the role: spears brace, axes/maces/swords break walls, bows shoot, slings skirmish', () => {
    const { world, r1 } = atWarWith();
    const v = squadMembers(world, r1.squads[0]!)[0]!;
    const roleWith = (weapon: string) => {
      v.kit = { weapon, armour: '', shield: '' };
      return roleOf(world, v);
    };
    expect(roleWith('spear')).toBe('spear');
    expect(roleWith('halberd')).toBe('spear');
    expect(roleWith('axe')).toBe('breaker');
    expect(roleWith('sword')).toBe('breaker');
    expect(roleWith('longbow')).toBe('archer');
    expect(roleWith('sling')).toBe('skirmisher');
    expect(roleWith('club')).toBe('fighter');
  });

  it('a shield stops arrows from the front only; breakers hit a shield wall harder', () => {
    const { world, r1 } = atWarWith();
    const s = r1.squads[0]!;
    const shielded = fakeUnit(1, 0, 0, 'fighter', true);
    expect(takenMultFor(world, s, shielded, 'front', true)).toBeCloseTo(world.config.squads.roles.shieldArrows);
    expect(takenMultFor(world, s, shielded, 'flank', true)).toBe(1);
    expect(takenMultFor(world, s, shielded, 'front', false)).toBe(1);
    s.formation = 'shieldwall';
    expect(wallBreak(world, fakeUnit(2, 0, 0, 'breaker'), s)).toBeCloseTo(world.config.squads.roles.breakWall);
    expect(wallBreak(world, fakeUnit(3, 0, 0, 'spear'), s)).toBe(1);
  });

  it("an archer's own side in his line of fire spoils the shot", () => {
    const { world } = atWarWith();
    const archer = fakeUnit(1, 0, 0, 'archer');
    const inTheWay = fakeUnit(2, 2, 0.1);
    const aside = fakeUnit(3, 2, 2);
    expect(lineOfFire(world, archer, { x: 4, y: 0 }, [archer, inTheWay])).toBeCloseTo(world.config.squads.roles.blockedShot);
    expect(lineOfFire(world, archer, { x: 4, y: 0 }, [archer, aside])).toBe(1);
  });

  it('set spears facing a charge blunt it: the charged squad loses far less than with clubs', () => {
    const takenByCharge = (weapon: string) => {
      const { world, r1, r2 } = atWarWith();
      const a = place(r1.squads[0]!, 40, 40, 0);
      const b = place(r2.squads[0]!, 41, 40, Math.PI);
      arm(world, b, weapon);
      for (const v of squadMembers(world, b)) v.kit = { weapon, armour: '', shield: '' };
      a.run = 5; // ran in: a charge
      expect(chargeLands(world, b, unitsOf(world, b, squadMembers(world, b))[0], 'front')).toBe(weapon === 'spear' ? world.config.squads.roles.braceCharge : 1);
      const before = hpOf(world, b);
      updateClashes(world);
      return before - hpOf(world, b);
    };
    const clubs = takenByCharge('club');
    const spears = takenByCharge('spear');
    expect(clubs).toBeGreaterThan(0);
    expect(spears).toBeLessThan(clubs * 0.6);
  });
});

describe('stances', () => {
  it('hold is the plain default: no change to damage', () => {
    const { world, r1 } = atWarWith();
    const s = r1.squads[0]!;
    expect(s.stance).toBeUndefined();
    expect(dealtMult(world, s, fakeUnit(1, 0, 0))).toBe(1);
    expect(takenMultFor(world, s, fakeUnit(1, 0, 0), 'front', false)).toBe(1);
    expect(cmd(world, r1, { type: 'SquadStance', squadId: s.id, stance: 'press' }).ok).toBe(true);
    expect(dealtMult(world, s, fakeUnit(1, 0, 0))).toBeCloseTo(world.config.squads.stances.defs.press.attack);
    expect(cmd(world, r1, { type: 'SquadStance', squadId: s.id, stance: 'dance' }).ok).toBe(false);
  });

  it('falling back from a melee costs a free blow, unless another squad covers', () => {
    const lost = (covered: boolean) => {
      const { world, r1, r2 } = atWarWith(10, 5);
      const [a, cover] = r1.squads as [Squad, Squad];
      expect(cover).toBeDefined();
      place(a, 40, 40, 0);
      place(r2.squads[0]!, 41, 40, Math.PI);
      place(cover, covered ? 40 : 10, covered ? 42 : 10, 0);
      const before = hpOf(world, a);
      expect(cmd(world, r1, { type: 'SquadStance', squadId: a.id, stance: 'fallback' }).ok).toBe(true);
      expect(a.order.kind).toBe('post');
      expect(a.stance).toBe('fallback');
      return before - hpOf(world, a);
    };
    expect(lost(false)).toBeGreaterThan(0);
    expect(lost(true)).toBe(0);
  });

  it('a falling-back squad does not strike', () => {
    const { world, r1, r2 } = atWarWith();
    const a = place(r1.squads[0]!, 40, 40, 0);
    const b = place(r2.squads[0]!, 41, 40, Math.PI);
    a.stance = 'fallback';
    const before = hpOf(world, b);
    updateClashes(world);
    expect(hpOf(world, b)).toBe(before);
  });

  it('rally stops a rout early when the enemy is not close, and refuses when it is', () => {
    const { world, r1, r2 } = atWarWith();
    const a = place(r1.squads[0]!, 40, 40, 0);
    place(r2.squads[0]!, 41, 40, Math.PI);
    a.routUntil = world.tick + 500;
    a.morale = 0.1;
    expect(cmd(world, r1, { type: 'SquadStance', squadId: a.id, stance: 'press' }).ok).toBe(false);
    expect(cmd(world, r1, { type: 'SquadStance', squadId: a.id, stance: 'rally' }).ok).toBe(false);
    place(r2.squads[0]!, 70, 70, Math.PI);
    expect(cmd(world, r1, { type: 'SquadStance', squadId: a.id, stance: 'rally' }).ok).toBe(true);
    expect(a.routUntil).toBeUndefined();
    const m = a.morale!;
    updateStances(world);
    expect(a.morale!).toBeGreaterThan(m);
  });

  it('skirmishers step back from melee enemies, keeping their face to them', () => {
    const { world, r1, r2 } = atWarWith();
    const a = place(r1.squads[0]!, 40, 40, 0);
    place(r2.squads[0]!, 41, 40, Math.PI);
    a.stance = 'skirmish';
    for (let i = 0; i < 5; i++) {
      updateStances(world);
      world.tick += 1;
    }
    expect(a.state).toBe('marching');
    expect(a.backstep).toBeCloseTo(0);
    expect(a.path[a.path.length - 1]!.x).toBeLessThan(40);
  });
});

describe('special moves', () => {
  it('a volley needs archers; a move cannot be used again until its wait is over', () => {
    const { world, r1 } = atWarWith();
    const s = r1.squads[0]!;
    arm(world, s, 'club');
    expect(cmd(world, r1, { type: 'SquadMove', squadId: s.id, move: 'volley' }).ok).toBe(false);
    arm(world, s, 'bow');
    expect(cmd(world, r1, { type: 'SquadMove', squadId: s.id, move: 'volley' }).ok).toBe(true);
    const archer = unitsOf(world, s, squadMembers(world, s))[0]!;
    expect(dealtMult(world, s, archer)).toBeCloseTo(world.config.squads.moves.volley.mult);
    expect(cmd(world, r1, { type: 'SquadMove', squadId: s.id, move: 'volley' }).ok).toBe(false);
    world.tick += world.config.squads.moves.volley.ticks;
    updateStances(world);
    expect(s.act).toBeUndefined();
    expect(dealtMult(world, s, archer)).toBe(1);
  });

  it('brace needs shields or spears, cuts damage taken, and ends when the squad is moved', () => {
    const { world, r1 } = atWarWith();
    const s = r1.squads[0]!;
    arm(world, s, 'club');
    expect(cmd(world, r1, { type: 'SquadMove', squadId: s.id, move: 'brace' }).ok).toBe(false);
    arm(world, s, 'club', 'buckler');
    expect(cmd(world, r1, { type: 'SquadMove', squadId: s.id, move: 'brace' }).ok).toBe(true);
    expect(takenMultFor(world, s, fakeUnit(1, 0, 0), 'front', false)).toBeCloseTo(world.config.squads.moves.brace.mult);
    expect(cmd(world, r1, { type: 'SquadOrder', squadId: s.id, order: { kind: 'move', x: s.x + 3, y: s.y } }).ok).toBe(true);
    expect(s.act).toBeUndefined();
  });

  it('the Charge move makes the next blow a charge without a run-in', () => {
    const dealt = (useCharge: boolean) => {
      const { world, r1, r2 } = atWarWith();
      const a = place(r1.squads[0]!, 40, 40, 0);
      const b = place(r2.squads[0]!, 41, 40, Math.PI);
      if (useCharge) expect(cmd(world, r1, { type: 'SquadMove', squadId: a.id, move: 'charge' }).ok).toBe(true);
      const before = hpOf(world, b);
      updateClashes(world);
      if (useCharge) expect(a.act).toBeUndefined();
      return before - hpOf(world, b);
    };
    expect(dealt(true)).toBeGreaterThan(dealt(false) * 5);
  });
});

describe('queued waypoints', () => {
  it('shift-queued stops are walked in turn', () => {
    const { world, r1 } = atWarWith();
    const s = r1.squads[0]!;
    const x = s.x;
    const y = s.y;
    expect(cmd(world, r1, { type: 'SquadOrder', squadId: s.id, order: { kind: 'move', x: x + 4, y } }).ok).toBe(true);
    expect(cmd(world, r1, { type: 'SquadOrder', squadId: s.id, order: { kind: 'move', x: x + 4, y: y + 4, queue: true } }).ok).toBe(true);
    expect(s.order.queue).toHaveLength(1);
    runTicks(world, 200);
    expect({ x: s.x, y: s.y }).toEqual({ x: x + 4, y: y + 4 });
    expect(s.order.queue).toBeUndefined();
  });

  it('the same orders give the same fight with stances and moves', () => {
    const run = () => {
      const { world, r1, r2 } = atWarWith(10, 5);
      for (const s of r1.squads) {
        applyCommand(world, { type: 'SquadStance', actor: r1.owner, realmId: r1.id, squadId: s.id, stance: 'press' } as never);
        applyCommand(world, { type: 'SquadOrder', actor: r1.owner, realmId: r1.id, squadId: s.id, order: { kind: 'attack', targetRealm: r2.id } } as never);
      }
      runTicks(world, world.config.time.ticksPerDay / 2);
      return serializeWorld(world);
    };
    expect(run()).toBe(run());
  });
});
