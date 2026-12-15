// Where caravans can go: the five far markets from config, plus neighbour villages. Demand for each good
// swings by day using a hash only (never the world's random stream, so old seeds stay the same).
import type { Realm } from '@game/shared';
import { alliesOf } from './alliance';
import { hasPact } from './tradeterms';
import type { World } from './world';
import { buildingsOf } from './world';

export interface Dest { id: string; name: string; days: number; risk: number; priceMult: number; wants: string[]; sells: string; hamlet?: number }

export function strHash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
/** A repeatable 0..1 number from the world seed and some words. */
export function trand(world: World, salt: string): number {
  let h = (Math.imul(world.seed | 0, 0x9e3779b1) ^ strHash(salt)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
export const dayOf = (world: World): number => Math.floor(world.tick / world.config.time.ticksPerDay);

/** Price factor for a good in a destination today (1 = normal). */
export function demandMult(world: World, destId: string, resource: string): number {
  const d = world.config.caravan.trade.demand;
  const week = Math.floor(dayOf(world) / d.weekDays);
  return 1 + (trand(world, `demand:${destId}:${resource}:${week}`) * 2 - 1) * d.swing;
}

/** Neighbour villages you can send a caravan to: the other villages of this world (players or computer ones), and any old-style hamlets. */
export function hamletDests(world: World, realm?: Realm): Dest[] {
  if (!realm) return [];
  const h = world.config.caravan.trade.hamlet;
  const hutOf = (id: number) => buildingsOf(world, id).find((b) => b.type === 'hut');
  const hut = hutOf(realm.id);
  const out: Dest[] = [];
  const make = (id: string, name: string, x: number, y: number, pact: boolean): Dest => {
    const dist = hut ? Math.hypot(x - hut.x, y - hut.y) : 40;
    const goods = [...h.goods].sort((a, b) => trand(world, `hw:${id}:${a}`) - trand(world, `hw:${id}:${b}`));
    return { id, name, days: Math.max(2, Math.round(h.baseDays + h.perTile * dist)), risk: h.risk, priceMult: h.priceMult * (pact ? h.pactMult : 1) * (id[0] === 'r' && hasPact(realm, Number(id.slice(1))) ? world.config.caravan.trade.terms.pactMult : 1), wants: goods.slice(0, 3), sells: goods[3]! };
  };
  for (const o of world.realms) {
    const oh = o.id === realm.id ? undefined : hutOf(o.id);
    if (oh) out.push(make(`r${o.id}`, o.name, oh.x, oh.y, alliesOf(world, realm).some((a) => a.id === o.id)));
  }
  for (const x of realm.hamlets ?? []) if (x.status !== 'yours') out.push(make(`h${x.id}`, x.name, x.x, x.y, x.status === 'pact'));
  return out;
}

export function destsOf(world: World, realm?: Realm): Dest[] {
  return [...world.config.caravan.trade.destinations, ...hamletDests(world, realm)];
}
export function destOf(world: World, id: string, realm?: Realm): Dest | undefined {
  return destsOf(world, realm).find((d) => d.id === id);
}
