// Fog of war on the village map: what one village can see right now, and what it only knows by report.
// Pure functions over plain state, so the client (drawing) and tests use the same rules.
import type { Building, Realm } from '@game/shared';
import type { GameConfig } from './configTypes';
import { sightFactor, thickness } from './forest';
import { intelAccuracy, networkBonus } from './intel';

/** The parts of a world (or a client snapshot) that sight depends on. */
export interface SightInput {
  width: number;
  height: number;
  realms: Realm[];
  buildings: Building[];
  villagers: { x: number; y: number; realmId: number }[];
  /** Terrain codes: thick woods block sight (see config.forest.sight). Missing = open ground everywhere. */
  terrain?: ArrayLike<number>;
}

/** Every tile one realm sees now: 1 = in sight, 0 = fog. Row by row (index = y * width + x). */
export function sightGrid(c: GameConfig, s: SightInput, realmId: number, day: number): Uint8Array {
  const f = c.fog;
  const grid = new Uint8Array(s.width * s.height);
  if (!f) return grid.fill(1);
  // How far sight reaches into each tile: 1 on open ground, less the thicker the woods.
  const woods = c.forest && s.terrain ? new Float32Array(s.width * s.height) : null;
  if (woods) for (let y = 0; y < s.height; y++) for (let x = 0; x < s.width; x++) woods[y * s.width + x] = sightFactor(c.forest, thickness(s.terrain!, s.width, s.height, x, y));
  const near2 = (c.forest?.sight.near ?? 0) ** 2;
  const reveal = (cx: number, cy: number, r: number) => {
    const x0 = Math.max(0, Math.floor(cx - r));
    const x1 = Math.min(s.width - 1, Math.ceil(cx + r));
    const y0 = Math.max(0, Math.floor(cy - r));
    const y1 = Math.min(s.height - 1, Math.ceil(cy + r));
    const r2 = r * r;
    for (let y = y0; y <= y1; y++) {
      const dy = y - cy;
      for (let x = x0; x <= x1; x++) {
        const dx = x - cx;
        const d2 = dx * dx + dy * dy;
        if (d2 > r2) continue;
        const i = y * s.width + x;
        if (woods && d2 > near2 && d2 > r2 * woods[i]! * woods[i]!) continue;
        grid[i] = 1;
      }
    }
  };
  const me = s.realms.find((r) => r.id === realmId);
  // Whose eyes count: yours, and your allies' when allies share.
  const eyes = new Set([realmId, ...(f.shareAllies ? (me?.allies ?? []) : [])]);
  for (const b of s.buildings) {
    if (!eyes.has(b.realmId) || b.type === 'road') continue;
    // x, y is the door (bottom middle): look out from the middle of the footprint.
    const half = ((b.size ?? 1) - 1) / 2;
    const r = b.type === 'hut' ? f.hut : !b.built ? f.person : b.type === 'watchtower' ? f.watchtower : f.building;
    reveal(b.x, b.y - half, r);
  }
  for (const v of s.villagers) if (eyes.has(v.realmId)) reveal(v.x, v.y, f.person);
  for (const r of s.realms) {
    if (!eyes.has(r.id)) continue;
    for (const sq of r.squads ?? []) reveal(sq.x, sq.y, (sq.order?.kind === 'scout' ? f.scout : f.squad) + (((sq.stats?.sight ?? 1) - 1) * (c.troops?.training?.sightTilesPerUnit ?? 0)));
  }
  if (me) {
    for (const h of me.hamlets ?? []) {
      if (h.status === 'yours') reveal(h.x, h.y, f.hamletYours);
      else if (h.status === 'pact' || (h.envoyUntil ?? -1) >= day) reveal(h.x, h.y, f.hamletPact);
    }
    // An envoy living in another village sees the middle of it.
    for (const [id, until] of Object.entries(me.envoys ?? {})) {
      if (until < day) continue;
      const other = s.realms.find((r) => r.id === Number(id));
      const hut = other && s.buildings.find((b) => b.id === other.hutId);
      if (hut) reveal(hut.x, hut.y, f.envoy);
    }
  }
  return grid;
}

/** Is this tile in sight? Outside the map counts as fog. */
export function seesTile(grid: Uint8Array, width: number, x: number, y: number): boolean {
  const tx = Math.floor(x);
  const ty = Math.floor(y);
  if (tx < 0 || ty < 0 || tx >= width) return false;
  return grid[ty * width + tx] === 1;
}

/** How well a realm knows another village (0..1), the same number the Diplomacy tab shows. */
export function realmIntel(c: GameConfig, s: SightInput, me: Realm, other: Realm, day: number): number {
  if (other.id === me.id) return 1;
  const myHut = s.buildings.find((b) => b.id === me.hutId);
  const hut = s.buildings.find((b) => b.id === other.hutId);
  if (!myHut || !hut) return c.intel?.min ?? 0.25;
  return intelAccuracy(c, myHut, hut, { ally: !!me.allies?.includes(other.id), envoy: (me.envoys?.[other.id] ?? -1) >= day, network: networkBonus(c, me, other.id) });
}

/**
 * How one of another village's buildings shows when you look at the map:
 * seen (in sight, exactly as it is), known (in fog, but you know it is there: drawn faded), hidden.
 * Town halls are always known: everyone knows where their neighbours live.
 */
export function buildingVisibility(c: GameConfig, b: Building, mine: boolean, inSight: boolean, intel: number): 'seen' | 'known' | 'hidden' {
  if (mine || inSight) return 'seen';
  if (b.type === 'hut') return 'known';
  const f = c.fog;
  if (!f) return 'seen';
  if (!b.built) return intel >= f.knowSitesAt ? 'known' : 'hidden';
  return intel >= f.knowBuildingsAt ? 'known' : 'hidden';
}
