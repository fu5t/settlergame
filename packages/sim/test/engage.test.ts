// The combat engine: soldiers as units with their own spot, health and target; one set of rules for every fight.
import { describe, expect, it } from 'vitest';
import type { DenBattle, Realm, Squad, Villager } from '@game/shared';
import { applyCommand, restoreWorld, runTicks, serializeWorld, spawnVillager, villagersOf, type World } from '../src/index';
import { updateBattles } from '../src/battle';
import { frontUnit, slotOffset, unitsOf, type Unit } from '../src/engage';
import { squadMembers } from '../src/squads';
import { updateClashes } from '../src/villagewar';
import { calm, giveBuilding, newWorld } from './helpers';

/** These check the rule maths tick by tick, so damage drips steadily here (blow by blow is tested in brawl.test.ts). */
const steady = (c: Parameters<typeof calm>[0]) => {
  calm(c);
  c.squads.brawl.on = false;
};

function raise(world: World, realm: Realm, soldiers: number) {
  while (villagersOf(world, realm.id).length < 20) spawnVillager(world, realm);
  giveBuilding(world, realm, 'watchtower', 4, 0);
  expect(applyCommand(world, { type: 'SetWorkforce', actor: realm.owner, realmId: realm.id, jobs: { food: 20 - soldiers, guard: soldiers } }).ok).toBe(true);
}

function atWarWith(a = 5, b = 5) {
  const world = newWorld(21, 2, steady);
  const [r1, r2] = world.realms as [Realm, Realm];
  raise(world, r1, a);
  raise(world, r2, b);
  runTicks(world, 60);
  expect(applyCommand(world, { type: 'Alliance', actor: r1.owner, realmId: r1.id, to: r2.id, action: 'war' } as never).ok).toBe(true);
  return { world, r1, r2 };
}

const place = (s: Squad, x: number, y: number, facing: number) => Object.assign(s, { x, y, facing, path: [], state: 'holding', run: 0, morale: 1 });
const hpOf = (w: World, s: Squad) => squadMembers(w, s).reduce((a, v) => a + v.hp, 0);

describe('soldiers as units', () => {
  it('a line spreads its soldiers across the way it faces, each on his own spot', () => {
    const east = [0, 1, 2, 3].map((i) => slotOffset('line', 0, i, 4));
    expect(new Set(east.map((p) => p.y.toFixed(3))).size).toBe(4); // spread north-south when facing east
    for (const p of east) expect(Math.abs(p.x)).toBeLessThan(1e-9);
    const north = slotOffset('line', -Math.PI / 2, 0, 4);
    expect(Math.abs(north.y)).toBeLessThan(1e-9);
    expect(slotOffset('wedge', 0, 0, 5)).toEqual({ x: 0, y: 0 }); // the tip leads
  });

  it('only fit soldiers stand in the line, in id order', () => {
    const { world, r1 } = atWarWith();
    const s = r1.squads[0]!;
    const members = squadMembers(world, s);
    members[0]!.hp = 0.1;
    const units = unitsOf(world, s, members);
    expect(units).toHaveLength(members.length - 1);
    expect(units.map((u) => u.v.id)).toEqual([...units.map((u) => u.v.id)].sort((a, b) => a - b));
  });

  it('the freshest soldier in reach steps up to take a blow; with nobody in reach, the nearest', () => {
    const u = (id: number, x: number, hp: number): Unit => ({ v: { id, hp } as Villager, squad: {} as Squad, x, y: 0, reach: 1, ranged: false, power: 1, role: 'fighter', shield: false });
    const line = [u(1, 0, 0.5), u(2, 0.3, 0.9), u(3, 3, 1)];
    expect(frontUnit({ x: 0.5, y: 0 }, line, 1)!.v.id).toBe(2);
    expect(frontUnit({ x: 10, y: 0 }, line, 1)!.v.id).toBe(3);
  });

  it("a monster's blow lands on one soldier, not spread over the squad", () => {
    const { world, r1 } = atWarWith();
    world.realms[0]!.wars = [];
    world.realms[1]!.wars = [];
    const sq = place(r1.squads[0]!, r1.squads[0]!.x, r1.squads[0]!.y, Math.PI);
    const b: DenBattle = { id: 9000, realmId: r1.id, denId: -1, kind: 'pack', label: 'the test pack', x: sq.x, y: sq.y, start: world.tick, total: 1, lastContact: world.tick, hits: [],
      foes: [{ id: 9001, kind: 'wolves', x: sq.x - 1, y: sq.y, path: [], moveTicks: 0, hp: 500, maxHp: 500, power: 5, target: null, facing: 0, morale: 1 }] };
    world.battles = [b];
    const before = new Map(squadMembers(world, sq).map((v) => [v.id, v.hp]));
    updateBattles(world);
    const hurt = squadMembers(world, sq).filter((v) => v.hp < before.get(v.id)!);
    expect(hurt).toHaveLength(1);
  });
});

describe('one set of rules for every fight', () => {
  it('in a fight between villages, a blow in the back beats an equal one in the face', () => {
    const taken = (backTurned: boolean) => {
      const { world, r1, r2 } = atWarWith();
      const a = r1.squads[0]!;
      const b = r2.squads[0]!;
      place(a, 40, 40, 0);
      place(b, 41, 40, backTurned ? 0 : Math.PI);
      b.formation = 'shieldwall'; // holds its facing
      const before = hpOf(world, b);
      updateClashes(world);
      return before - hpOf(world, b);
    };
    const front = taken(false);
    const back = taken(true);
    expect(front).toBeGreaterThan(0);
    expect(back).toBeGreaterThan(front * 1.5);
  });

  it('the same seed and the same orders give the same fight', () => {
    const run = () => {
      const { world, r1, r2 } = atWarWith(10, 5);
      for (const s of r1.squads) applyCommand(world, { type: 'SquadOrder', actor: r1.owner, realmId: r1.id, squadId: s.id, order: { kind: 'attack', targetRealm: r2.id } } as never);
      runTicks(world, world.config.time.ticksPerDay);
      return serializeWorld(world);
    };
    expect(run()).toBe(run());
  });

  it('200 soldiers in one fight stay quick', () => {
    const { world, r1, r2 } = atWarWith(0, 0);
    let id = 100000;
    const army = (realm: Realm, x: number, facing: number) => {
      realm.squads = [];
      for (let k = 0; k < 20; k++) {
        const s = { id: id++, name: `S${k}`, order: { kind: 'move', x, y: 10 + k * 2, by: '', tick: 0 }, x, y: 10 + k * 2, path: [], moveTicks: 0, state: 'holding', facing } as Squad;
        realm.squads.push(s);
        for (let n = 0; n < 5; n++) {
          const v = spawnVillager(world, realm);
          Object.assign(v, { squadId: s.id, role: 'guard', hp: 1, sick: 0 });
        }
      }
    };
    army(r1, 30, 0);
    army(r2, 31, Math.PI);
    updateClashes(world);
    const t0 = performance.now();
    for (let i = 0; i < 20; i++) {
      updateClashes(world);
      world.tick += 1;
    }
    const each = (performance.now() - t0) / 20;
    expect(each).toBeLessThan(25);
  });

  it('a save from before the engine loads: fights settled up front are dropped and their squads freed', () => {
    const { world, r1 } = atWarWith();
    const old = JSON.parse(serializeWorld(world));
    old.monsters = [{ id: 1 }];
    old.fights = [{ id: 2 }];
    old.realms[0].squads[0].state = 'fighting';
    const back = restoreWorld(JSON.stringify(old)) as World & { monsters?: unknown; fights?: unknown };
    expect(back.monsters).toBeUndefined();
    expect(back.fights).toBeUndefined();
    expect(back.realms.find((r) => r.id === r1.id)!.squads[0]!.state).toBe('holding');
  });
});
