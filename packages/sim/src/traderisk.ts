// How dangerous the road to a caravan destination is today: war with the destination's village, live monster camps
// near the road, unrest at home and the season. Pure and hash-based (no world random stream).
import type { Realm } from '@game/shared';
import { atWar } from './villagewar';
import { embargoBetween, hasPact } from './tradeterms';
import { destOf, strHash, trand, dayOf } from './tradedest';
import { seasonOf } from './economy';
import { hutOf, type World } from './world';

export interface RoadRisk { mult: number; reasons: { text: string; add: number }[]; dens: number; war: boolean }

/** The far end of the road as a point (a neighbour's Hut, or a hashed direction for the far markets). */
function routeEnd(world: World, realm: Realm, destId: string, from: { x: number; y: number }): { x: number; y: number } {
  const len = world.config.caravan.trade.road.routeLen;
  if (/^r\d+$/.test(destId)) {
    const o = world.realms.find((r) => r.id === Number(destId.slice(1)));
    if (o) { const h = hutOf(world, o); return { x: h.x, y: h.y }; }
  }
  const ang = trand(world, `route:${destId}`) * Math.PI * 2 + (strHash(String(realm.id)) % 7) * 0.01;
  return { x: from.x + Math.cos(ang) * len, y: from.y + Math.sin(ang) * len };
}

function segDist(px: number, py: number, a: { x: number; y: number }, b: { x: number; y: number }): number {
  const dx = b.x - a.x, dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / l2));
  return Math.hypot(px - (a.x + t * dx), py - (a.y + t * dy));
}

export function roadRisk(world: World, realm: Realm, destId: string): RoadRisk {
  const cfg = world.config.caravan.trade.road;
  const d = destOf(world, destId, realm);
  const base = d?.risk ?? 1;
  const reasons: { text: string; add: number }[] = [];
  let war = false;
  const other = /^r\d+$/.test(destId) ? world.realms.find((r) => r.id === Number(destId.slice(1))) : undefined;
  if (other && atWar(realm, other)) {
    war = true;
    reasons.push({ text: `At war with ${other.name}: their riders watch the road`, add: cfg.warAdd });
  }
  if (other && hasPact(realm, other.id)) reasons.push({ text: `Trade pact with ${other.name}: their guards keep the road`, add: -world.config.caravan.trade.terms.pactRisk });
  if (other && embargoBetween(world, realm, other.id)) reasons.push({ text: `Embargo with ${other.name}: the road is shut`, add: 0 });
  const hut = hutOf(world, realm);
  let dens = 0;
  if (hut) {
    const end = routeEnd(world, realm, destId, hut);
    const today = dayOf(world);
    for (const den of world.dens) {
      if (den.cleared || den.quietUntil > today) continue;
      if (segDist(den.x, den.y, hut, end) <= cfg.denRange) dens++;
    }
    dens = Math.min(dens, cfg.denMax);
    if (dens > 0) reasons.push({ text: `${dens} monster camp${dens > 1 ? 's' : ''} near the road`, add: cfg.denAdd * dens });
  }
  const over = Math.max(0, realm.unrest - cfg.unrestFrom) / 100;
  if (over > 0.03) reasons.push({ text: 'Unrest at home: poor drivers and few guards', add: cfg.unrestAdd * over });
  const s = seasonOf(world);
  const sadd = cfg.season[s.index] ?? 0;
  if (sadd > 0) reasons.push({ text: s.index === 3 ? 'Winter roads' : `${s.name} roads`, add: sadd });
  const mult = base * (1 + reasons.reduce((a, r) => a + r.add, 0));
  return { mult, reasons, dens, war };
}
