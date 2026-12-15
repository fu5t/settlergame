// Camp out-goers meet your people. A prowling pack that comes within sight of villagers scares them home and
// may catch one (falls sick); if soldiers stand near, they drive the prowlers back to the den for a while.
// Walls block sight. No draws from the world's random stream: chance comes from a hash of seed, den and tick.
import type { Camp, Den, Tile, Villager } from '@game/shared';
import { campSpot, isOutRole } from './camps';
import { log } from './log';
import { distance } from './map';
import { denLabel, monstersName } from './monsters';
import { routeFor } from './roads';
import { isSoldier } from './squads';
import { wallTiles } from './walls';
import { getBuilding, getRealm, villagersOf, type World } from './world';

function roll(world: World, den: Den, salt: number): number {
  let h = (Math.imul(world.seed | 0, 0x9e3779b1) ^ Math.imul(den.id + 1, 0x85ebca6b) ^ Math.imul(world.tick + salt, 0xc2b2ae35)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0;
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/** Straight line between two tiles crosses a wall tile? */
function blocked(a: Tile, b: Tile, walls: Set<number>, width: number): boolean {
  const n = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y));
  for (let i = 1; i < n; i++) {
    const x = Math.round(a.x + ((b.x - a.x) * i) / n);
    const y = Math.round(a.y + ((b.y - a.y) * i) / n);
    if (walls.has(y * width + x)) return true;
  }
  return false;
}

/** Only the people the prowlers can see run home (they go back to work after). */
function scare(world: World, realm: { id: number }, folk: Villager[], hut: Tile | undefined): void {
  if (!hut) return;
  for (const v of folk) {
    if (isSoldier(world, v) || v.state === 'resting' || v.state === 'toRest') continue;
    // They drop what they were doing and run for the hut; the daily job sort puts them back to work.
    v.progress = 0;
    v.moveTicks = 0;
    v.path = routeFor(world, v, hut) ?? [];
    v.state = 'toStore';
  }
}

export function meetVillagers(world: World, den: Den, camp: Camp): void {
  const cfg = world.config.monsters.camps.meet;
  if (cfg.sight <= 0 || world.tick % 10 !== 5) return;
  if (camp.calmUntil && world.tick < camp.calmUntil) return;
  if (camp.metAt !== undefined && world.tick - camp.metAt < cfg.every) return;
  const realm = getRealm(world, den.realmId);
  if (!realm) return;
  const prowlers = camp.occupants.map((o) => ({ o, s: campSpot(world, den, o, world.tick) })).filter((x) => x.s.state === 'out' && isOutRole(x.o.role));
  if (!prowlers.length) return;
  const hut = getBuilding(world, realm.hutId);
  const walls = new Set<number>();
  if (hut) for (const t of wallTiles(world.buildings, hut, realm.id, realm.works?.walls ?? 0)) walls.add(t.y * world.width + t.x);
  const folk = villagersOf(world, realm.id);
  for (const { s } of prowlers) {
    const seen = folk.filter((v) => distance(v, s) <= cfg.sight && !blocked(s, v, walls, world.width));
    if (!seen.length) continue;
    camp.metAt = world.tick;
    const name = monstersName(world, den);
    const soldier = seen.find((v) => isSoldier(world, v));
    if (soldier) {
      camp.calmUntil = world.tick + cfg.calmTicks;
      den.threat = Math.max(0, den.threat - cfg.beatenThreat);
      world.incidents.push({ kind: 'loot', realmId: realm.id, x: s.x, y: s.y, tick: world.tick, text: 'Driven off!' });
      log(world, realm.id, 'raid', `Your soldiers drove ${name.toLowerCase()} from ${denLabel(world, den)} back from the village edge.`, { x: s.x, y: s.y, denId: den.id });
      return;
    }
    const workers = seen.filter((v) => v.sick === 0);
    scare(world, realm, (workers.length ? workers : seen).slice(0, 2), hut);
    let hurt = '';
    if (workers.length && roll(world, den, 1) < cfg.hurtChance) {
      const v = workers[Math.floor(roll(world, den, 2) * workers.length) % workers.length]!;
      v.sick = world.config.sickness.days[0];
      hurt = ` ${v.name ?? 'A villager'} was caught and hurt.`;
    }
    world.incidents.push({ kind: 'loot', realmId: realm.id, x: s.x, y: s.y, tick: world.tick, text: 'Beasts!' });
    log(world, realm.id, 'raid', `${name} from ${denLabel(world, den)} came prowling at the village edge; workers ran home.${hurt} Station soldiers there to drive them off.`, { x: s.x, y: s.y, denId: den.id });
    return;
  }
}
