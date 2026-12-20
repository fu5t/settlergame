// Fog of war on the village map (client side): what your village sees now, worked out once per server update.
// The rules are in the sim (fog.ts); this only caches them and paints the dark overlay.
import { buildingVisibility, realmIntel, seesTile, sightGrid } from '@game/sim';
import { type Building, type Snapshot } from '@game/shared';
import { S } from './state';

let forSnap: Snapshot | null = null;
let grid: Uint8Array | null = null;
let width = 0;
const intel = new Map<number, number>();
/** One pixel per tile: dark where you cannot see. */
export let fogCanvas: HTMLCanvasElement | null = null;

function today(): number {
  return S.snap && S.config ? Math.floor(S.snap.tick / S.config.time.ticksPerDay) : 0;
}

/** Recompute sight when a new server update has arrived. */
export function updateFog(): void {
  if (!S.snap || !S.config || !S.welcome || S.snap === forSnap) return;
  forSnap = S.snap;
  width = S.welcome.width;
  const height = S.welcome.height;
  const input = { width, height, realms: S.snap.realms, buildings: S.snap.buildings, villagers: S.snap.villagers, terrain: S.welcome.terrain };
  grid = sightGrid(S.config, input, S.welcome.realmId, today());
  intel.clear();
  const me = S.snap.realms.find((r) => r.id === S.welcome!.realmId);
  if (me) for (const r of S.snap.realms) intel.set(r.id, realmIntel(S.config, input, me, r, today()));
  if (!fogCanvas) fogCanvas = document.createElement('canvas');
  if (fogCanvas.width !== width || fogCanvas.height !== height) {
    fogCanvas.width = width;
    fogCanvas.height = height;
  }
  const g = fogCanvas.getContext('2d')!;
  const img = g.createImageData(width, height);
  const shade = Math.round((S.config.fog?.shade ?? 0.55) * 255);
  for (let i = 0; i < grid.length; i++) {
    if (grid[i]) continue;
    img.data[i * 4] = 8;
    img.data[i * 4 + 1] = 12;
    img.data[i * 4 + 2] = 22;
    img.data[i * 4 + 3] = shade;
  }
  g.putImageData(img, 0, 0);
}

/** Is this map spot in your sight now? */
export function sees(x: number, y: number): boolean {
  if (!grid) return true;
  return seesTile(grid, width, x + 0.5, y + 0.5);
}

/** How well you know a village (0..1). */
export function intelOf(realmId: number): number {
  return intel.get(realmId) ?? 1;
}

/** How another village's building shows on your map. */
export function shows(b: Building): 'seen' | 'known' | 'hidden' {
  if (!S.config || !S.welcome) return 'seen';
  const mine = b.realmId === S.welcome.realmId;
  return buildingVisibility(S.config, b, mine, mine || sees(b.x, b.y), intelOf(b.realmId));
}
