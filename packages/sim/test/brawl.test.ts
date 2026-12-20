// Blow by blow: fighters swing on their own rhythm, blows vary and shove, a mate covers the wounded.
import { describe, expect, it } from 'vitest';
import type { DenBattle, GameConfig } from '@game/shared';
import { applyCommand, runTicks, serializeWorld, type World } from '../src/index';
import { startHunt, updateBattles } from '../src/battle';
import { nearUnit, slotOffset, unitsOf } from '../src/engage';
import { separate } from '../src/brawl';
import { squadMembers } from '../src/squads';
import { calm, giveBuilding, newWorld } from './helpers';

function withSquad(tweak?: (c: GameConfig) => void) {
  const w = newWorld(8, 1, (c) => {
    calm(c);
    tweak?.(c);
  });
  const r = w.realms[0]!;
  giveBuilding(w, r, 'watchtower');
  applyCommand(w, { type: 'SetWorkforce', actor: r.owner, realmId: r.id, jobs: { food: 13, build: 2, guard: 5 } });
  runTicks(w, 60);
  return { w, r, sq: r.squads[0]! };
}

/** One tough, harmless monster right in front of the squad. */
function dummy(w: World, power = 0.0001): DenBattle {
  const sq = w.realms[0]!.squads[0]!;
  sq.facing = Math.PI;
  const b: DenBattle = { id: 7000, realmId: w.realms[0]!.id, denId: -1, kind: 'pack', label: 'the test pack', x: sq.x, y: sq.y, start: w.tick, total: 1, lastContact: w.tick, hits: [],
    foes: [{ id: 7001, kind: 'wolves', x: sq.x - 1, y: sq.y, path: [], moveTicks: 0, hp: 1000, maxHp: 1000, power, target: null, facing: 0, morale: 1 }] };
  w.battles = [b];
  return b;
}

describe('blow by blow', () => {
  it('blows come in swings: nothing lands on the first tick, then single blows are listed', () => {
    const { w } = withSquad();
    const b = dummy(w);
    updateBattles(w);
    expect(b.foes[0]!.hp).toBe(1000);
    for (let i = 0; i < 40; i++) {
      updateBattles(w);
      w.tick++;
    }
    const mine = (b.blows ?? []).filter((x) => x.by === 'squad');
    expect(mine.length).toBeGreaterThan(0);
    // Each soldier swings at most once in a 16-tick cycle (plus jitter).
    const perSoldier = new Map<number, number>();
    for (const x of mine) perSoldier.set(x.u, (perSoldier.get(x.u) ?? 0) + 1);
    for (const n of perSoldier.values()) expect(n).toBeLessThanOrEqual(2);
  });

  it('over a long fight the damage is the same as the old steady drip (within 15%)', () => {
    const dealt = (on: boolean) => {
      const { w } = withSquad((c) => (c.squads.brawl.on = on));
      const b = dummy(w);
      for (let i = 0; i < 600; i++) {
        updateBattles(w);
        w.tick++;
      }
      return 1000 - b.foes[0]!.hp;
    };
    const steady = dealt(false);
    const swings = dealt(true);
    expect(swings).toBeGreaterThan(steady * 0.85);
    expect(swings).toBeLessThan(steady * 1.15);
  });

  it('some blows miss and some land heavy', () => {
    const { w } = withSquad();
    const b = dummy(w);
    const outs = new Set<string>();
    for (let i = 0; i < 900; i++) {
      updateBattles(w);
      for (const x of b.blows ?? []) outs.add(x.out);
      w.tick++;
    }
    expect(outs.has('miss')).toBe(true);
    expect(outs.has('crit')).toBe(true);
    expect(outs.has('hit')).toBe(true);
  });

  it('a monster blow shoves the soldier it hits, and he walks back to his spot', () => {
    const { w, sq } = withSquad();
    const b = dummy(w, 6);
    let shoved = 0;
    for (let i = 0; i < 60 && !shoved; i++) {
      updateBattles(w);
      w.tick++;
      shoved = Math.max(0, ...squadMembers(w, sq).map((v) => Math.hypot(v.fx?.ox ?? 0, v.fx?.oy ?? 0)));
    }
    expect(shoved).toBeGreaterThan(0.05);
    // Pushed away from the monster (it stands west, so east).
    const pushed = squadMembers(w, sq).find((v) => Math.hypot(v.fx?.ox ?? 0, v.fx?.oy ?? 0) > 0.05)!;
    expect(pushed.fx!.ox).toBeGreaterThan(0);
    w.battles = [];
    b.foes = [];
    for (let i = 0; i < 200; i++) runTicks(w, 1);
    expect(pushed.fx).toBeUndefined();
  });

  it('a badly hurt soldier is covered by a fresh mate beside him', () => {
    const { w, sq } = withSquad();
    const units = unitsOf(w, sq, squadMembers(w, sq));
    const from = { x: units[0]!.x - 1, y: units[0]!.y };
    const near = nearUnit(from, units, 2, 0.4, 1)!;
    expect(near.covered).toBe(false);
    near.unit.v.hp = 0.35;
    const again = nearUnit(from, units, 2, 0.4, 1)!;
    expect(again.covered).toBe(true);
    expect(again.unit.v.id).not.toBe(near.unit.v.id);
  });

  it('a real hunt is deterministic', () => {
    const run = () => {
      const { w, r } = withSquad();
      startHunt(w, r, 'wolves', 4, 3.5);
      runTicks(w, 900);
      return serializeWorld(w);
    };
    expect(run()).toBe(run());
  });

  it('nobody stands on top of anyone: formation slots keep their room and the press pushes bodies apart', () => {
    for (const form of ['line', 'shieldwall', 'loose', 'wedge'] as const) {
      const pts = Array.from({ length: 10 }, (_, i) => slotOffset(form, 0.7, i, 10));
      for (let a = 0; a < pts.length; a++) for (let b = a + 1; b < pts.length; b++) expect(Math.hypot(pts[a]!.x - pts[b]!.x, pts[a]!.y - pts[b]!.y)).toBeGreaterThan(0.55);
    }
    const { w } = withSquad();
    const bodies = Array.from({ length: 6 }, () => ({ x: 10, y: 10, st: { ox: 0, oy: 0, next: 0 }, mass: 1 }));
    for (let i = 0; i < 20; i++) separate(w, bodies);
    for (let a = 0; a < bodies.length; a++) for (let b = a + 1; b < bodies.length; b++) expect(Math.hypot(bodies[a]!.x - bodies[b]!.x, bodies[a]!.y - bodies[b]!.y)).toBeGreaterThan(0.45);
  });
});
