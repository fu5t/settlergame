// Province tile worlds that join at their borders (phase 10).
import { describe, expect, it } from 'vitest';
import { Terrain } from '@game/shared';
import { defaultConfig } from '../src/config';
import { defaultGrandConfig } from '../src/grand/config';
import { borderTile, OPPOSITE, sideLinks, SIDES } from '../src/grand/borders';
import { hydrateProvince, visitCfg } from '../src/grand/hydrate';
import { ensureVillages } from '../src/grand/village';
import { createGrandWorld } from '../src/grand/world';

const grand = createGrandWorld(7, defaultGrandConfig());
ensureVillages(grand);
const cfg = defaultConfig();
const c = { ...visitCfg(grand), border: visitCfg(grand).border ?? 6 };

/** A province with a joined east side, and the one past it. */
function joinedPair(): [number, number] {
  for (const p of grand.provinces) {
    const e = sideLinks(grand, p.id).e;
    if (e?.joined) return [p.id, e.province];
  }
  throw new Error('no joined pair');
}

describe('province borders', () => {
  it('a joined side is joined from both provinces, and sea leads nowhere', () => {
    let joined = 0;
    for (const p of grand.provinces) {
      const links = sideLinks(grand, p.id);
      for (const side of SIDES) {
        const l = links[side];
        if (!l) continue;
        expect(grand.provinces[l.province]!.sea).toBe(false);
        if (!l.joined) continue;
        joined++;
        expect(sideLinks(grand, l.province)[OPPOSITE[side]]).toEqual({ province: p.id, joined: true });
      }
    }
    expect(joined).toBeGreaterThan(20);
    const sea = grand.provinces.find((p) => p.sea)!;
    expect(Object.values(sideLinks(grand, sea.id)).every((x) => x === null)).toBe(true);
  });

  it('both maps lay the same border land, with the crossing open at the same spot on each', () => {
    const [a, b] = joinedPair();
    const A = hydrateProvince(grand, cfg, a, 0)!.world;
    const B = hydrateProvince(grand, cfg, b, 0)!.world;
    const n = A.width;
    let forest = 0;
    const openA: number[] = [];
    const openB: number[] = [];
    // Corners belong to two borders at once (the last laid wins), so only the sides between them are compared.
    for (let y = c.border; y < n - c.border; y++) {
      // A's east edge and B's west edge come from the one strip across the border.
      for (let d = 0; d < c.border; d++) {
        expect(A.terrain[y * n + (n - 1 - d)]).toBe(borderTile(grand, c, a, b, y, d));
        expect(B.terrain[y * n + d]).toBe(borderTile(grand, c, b, a, y, d));
      }
      if (A.terrain[y * n + n - 1] === Terrain.Forest) forest++;
      // Open all the way through the strip on each side.
      if ([...Array(c.border).keys()].every((d) => A.terrain[y * n + (n - 1 - d)] === Terrain.Grass)) openA.push(y);
      if ([...Array(c.border).keys()].every((d) => B.terrain[y * n + d] === Terrain.Grass)) openB.push(y);
    }
    expect(openA.filter((y) => openB.includes(y)).length).toBeGreaterThanOrEqual(3);
    expect(forest).toBeLessThan(n - 2 * c.border);
    // Repeatable.
    expect(hydrateProvince(grand, cfg, a, 0)!.world.terrain).toEqual(A.terrain);
  });

  it('turns off with border 0', () => {
    const [a, b] = joinedPair();
    const off = { ...c, border: 0 };
    const g2 = { ...grand, config: { ...grand.config, villages: { ...grand.config.villages!, visit: off } } };
    const A = hydrateProvince(g2, cfg, a, 0)!.world;
    const n = A.width;
    let same = 0;
    for (let y = 0; y < n; y++) if (A.terrain[y * n + n - 1] === borderTile(grand, c, a, b, y, 0)) same++;
    expect(same).toBeLessThan(n);
  });
});
