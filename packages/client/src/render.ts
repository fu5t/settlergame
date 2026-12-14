// Drawing the world on a canvas with placeholder pixel art.
import { Terrain, type Building, type Den, type Hamlet, type Snapshot, type Squad, type TerrainCode, type Tile, type VillagerView } from '@game/shared';
import { drawBuildingArt, setBuildingEra } from './sprites';
import { drawOrderFx } from './orderFx';
import { drawBattleFx, drawFacingDrag, formationSlot, lungeOf } from './battlefx';

export const TILE = 16;

/** The square a building covers (same rule as the game: x, y is the door, the bottom-middle tile). */
export function footprint(b: { x: number; y: number; size?: number }): { x0: number; y0: number; s: number } {
  const s = b.size ?? 1;
  return { x0: b.x - Math.floor((s - 1) / 2), y0: b.y - (s - 1), s };
}
/** Realm colours. No red: red is kept for danger only (monsters, dens, raids). */
export const REALM_COLORS = ['#4a8fe0', '#e0c04a', '#a55ae0', '#4ac48a', '#e0884a', '#4ad0d0', '#e04aa8', '#8ae04a'];
/** Colours for carried goods (filled in from the game config on join). */
export const RESOURCE_COLORS: Record<string, string> = {};

/** Small deterministic hash for per-pixel variation. */
function hash(x: number, y: number, s = 0): number {
  let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function px(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

/** Smooth value noise (0..1) for patches of colour across many tiles. */
function noise(x: number, y: number, scale: number, s = 0): number {
  const gx = x / scale;
  const gy = y / scale;
  const x0 = Math.floor(gx);
  const y0 = Math.floor(gy);
  const fx = gx - x0;
  const fy = gy - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = hash(x0, y0, s);
  const b = hash(x0 + 1, y0, s);
  const c = hash(x0, y0 + 1, s);
  const d = hash(x0 + 1, y0 + 1, s);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

/** Mix two #rrggbb colours. */
function mix(c1: string, c2: string, t: number): string {
  const p = (c: string, i: number) => parseInt(c.slice(1 + i * 2, 3 + i * 2), 16);
  const v = [0, 1, 2].map((i) => Math.round(p(c1, i) + (p(c2, i) - p(c1, i)) * Math.max(0, Math.min(1, t))));
  return `#${v.map((n) => n.toString(16).padStart(2, '0')).join('')}`;
}

const GRASS = ['#4a7a36', '#5a8a3e', '#6b9644'];
const FLOWERS = ['#e8d86a', '#e89ac8', '#f0f0e8', '#a8b8f0'];

/** Paint the whole terrain once into an offscreen canvas (1 tile = 16 px). Own pixel art. */
export function paintTerrain(width: number, height: number, terrain: TerrainCode[]): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width * TILE;
  canvas.height = height * TILE;
  const ctx = canvas.getContext('2d')!;
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= width || y >= height ? Terrain.Water : terrain[y * width + x]);
  // Distance to land for water (for shallows), up to 3 tiles.
  const shore = (x: number, y: number) => {
    for (let r = 1; r <= 3; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (at(x + dx, y + dy) !== Terrain.Water) return r;
    return 4;
  };
  // Pass 1: ground (grass, rock, water) per pixel block of 2x2 for soft patches.
  for (let ty = 0; ty < height; ty++) {
    for (let tx = 0; tx < width; tx++) {
      const t = at(tx, ty);
      const ox = tx * TILE;
      const oy = ty * TILE;
      if (t === Terrain.Water) {
        const d = shore(tx, ty);
        const deep = mix('#3f86b0', '#24527e', (d - 1) / 3);
        for (let y = 0; y < TILE; y += 2)
          for (let x = 0; x < TILE; x += 2) {
            const n = noise(ox + x, oy + y, 24, 3);
            px(ctx, ox + x, oy + y, 2, 2, mix(deep, '#1c4670', n * 0.35));
          }
        for (let i = 0; i < 3; i++) if (hash(tx, ty, i) < 0.5) px(ctx, ox + Math.floor(hash(tx, ty, i + 9) * 11), oy + Math.floor(hash(tx, ty, i + 19) * 14), 3 + Math.floor(hash(tx, ty, i + 29) * 3), 1, '#6aa6cc');
        continue;
      }
      for (let y = 0; y < TILE; y += 2)
        for (let x = 0; x < TILE; x += 2) {
          const n = noise(ox + x, oy + y, 40, 1) * 0.7 + noise(ox + x, oy + y, 9, 2) * 0.3;
          const c = n < 0.42 ? GRASS[0]! : n < 0.62 ? GRASS[1]! : GRASS[2]!;
          px(ctx, ox + x, oy + y, 2, 2, c);
        }
      // Grass tufts and the odd flower.
      for (let i = 0; i < 5; i++) {
        const gx = ox + Math.floor(hash(tx, ty, i) * 15);
        const gy = oy + Math.floor(hash(tx, ty, i + 70) * 14);
        px(ctx, gx, gy, 1, 2, '#3d6a2c');
        px(ctx, gx + 1, gy + 1, 1, 1, '#7aa64e');
      }
      if (t === Terrain.Grass && hash(tx, ty, 77) < 0.12) {
        const fx = ox + 2 + Math.floor(hash(tx, ty, 78) * 11);
        const fy = oy + 2 + Math.floor(hash(tx, ty, 79) * 11);
        const fc = FLOWERS[Math.floor(hash(tx, ty, 80) * FLOWERS.length)]!;
        px(ctx, fx, fy, 1, 1, fc);
        px(ctx, fx + 2, fy + 1, 1, 1, fc);
        px(ctx, fx + 1, fy + 2, 1, 1, fc);
      }
      if (t === Terrain.Rock) {
        // Rocky ground with boulders, lit from the top left; darker deeper in.
        const inner = [at(tx - 1, ty), at(tx + 1, ty), at(tx, ty - 1), at(tx, ty + 1)].filter((n) => n === Terrain.Rock).length;
        const base = mix('#7a756b', '#5e5a52', inner / 4);
        for (let y = 0; y < TILE; y += 2) for (let x = 0; x < TILE; x += 2) px(ctx, ox + x, oy + y, 2, 2, mix(base, '#4e4a44', noise(ox + x, oy + y, 7, 5) * 0.5));
        for (let i = 0; i < 3; i++) {
          const rx = ox + Math.floor(hash(tx, ty, i + 300) * 10);
          const ry = oy + Math.floor(hash(tx, ty, i + 400) * 10);
          const w = 4 + Math.floor(hash(tx, ty, i + 500) * 3);
          px(ctx, rx + 1, ry + 4, w, 2, 'rgba(20,18,16,0.45)');
          px(ctx, rx, ry, w, 4, '#948e82');
          px(ctx, rx, ry, w - 1, 1, '#b8b0a2');
          px(ctx, rx, ry + 1, 1, 2, '#aaa396');
          px(ctx, rx + w - 1, ry + 1, 1, 3, '#6a655c');
        }
      }
      // Sandy shore with a line of foam on the water side.
      const sand = '#d6c58a';
      const foam = '#e8f0f0';
      if (at(tx, ty - 1) === Terrain.Water) {
        px(ctx, ox, oy, TILE, 2, sand);
        px(ctx, ox, oy - 1, TILE, 1, foam);
      }
      if (at(tx, ty + 1) === Terrain.Water) {
        px(ctx, ox, oy + 14, TILE, 2, sand);
        px(ctx, ox, oy + 16, TILE, 1, foam);
      }
      if (at(tx - 1, ty) === Terrain.Water) {
        px(ctx, ox, oy, 2, TILE, sand);
        px(ctx, ox - 1, oy, 1, TILE, foam);
      }
      if (at(tx + 1, ty) === Terrain.Water) {
        px(ctx, ox + 14, oy, 2, TILE, sand);
        px(ctx, ox + 16, oy, 1, TILE, foam);
      }
    }
  }
  // Pass 2: trees, drawn top to bottom so lower trees overlap higher ones, with shadows.
  for (let ty = 0; ty < height; ty++) {
    for (let tx = 0; tx < width; tx++) {
      if (at(tx, ty) !== Terrain.Forest) continue;
      const ox = tx * TILE;
      const oy = ty * TILE;
      const n = 2 + Math.floor(hash(tx, ty, 5) * 2);
      for (let i = 0; i < n; i++) {
        const cx = ox + 1 + Math.floor(hash(tx, ty, i + 100) * 11);
        const cy = oy - 2 + Math.floor(hash(tx, ty, i + 200) * 9);
        const leafy = noise(ox, oy, 60, 9) > 0.55;
        // Shadow on the ground.
        ctx.fillStyle = 'rgba(16,32,12,0.35)';
        ctx.fillRect(cx, cy + 10, 8, 2);
        px(ctx, cx + 3, cy + 8, 2, 3, '#5a3a22');
        if (leafy) {
          // Broadleaf: a round canopy with light on top.
          px(ctx, cx + 1, cy + 1, 6, 7, '#2f6a2a');
          px(ctx, cx, cy + 3, 8, 4, '#2f6a2a');
          px(ctx, cx + 2, cy + 1, 3, 2, '#4a8a3a');
          px(ctx, cx + 1, cy + 3, 2, 2, '#3f7a32');
          px(ctx, cx + 5, cy + 6, 2, 2, '#245222');
        } else {
          // Pine: stacked tiers.
          px(ctx, cx + 3, cy, 2, 2, '#2d5a2a');
          px(ctx, cx + 2, cy + 2, 4, 2, '#27502a');
          px(ctx, cx + 1, cy + 4, 6, 2, '#22482a');
          px(ctx, cx, cy + 6, 8, 3, '#1d4026');
          px(ctx, cx + 3, cy + 1, 1, 1, '#4a8a3a');
          px(ctx, cx + 2, cy + 4, 1, 1, '#3d7a3a');
        }
      }
    }
  }
  return canvas;
}

/** A winter (snow) or autumn version of the terrain, painted once from the summer one. */
export function tintTerrain(base: HTMLCanvasElement, season: 'autumn' | 'winter'): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = base.width;
  c.height = base.height;
  const g = c.getContext('2d')!;
  g.drawImage(base, 0, 0);
  const img = g.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i]!;
    const gr = d[i + 1]!;
    const b = d[i + 2]!;
    const green = gr > r + 12 && gr > b + 12;
    const water = b > r + 30 && b > gr;
    const pxi = i / 4;
    const x = pxi % c.width;
    const y = Math.floor(pxi / c.width);
    if (season === 'autumn') {
      if (green && gr < 112) {
        // Tree leaves turn gold and red in patches (pines mostly stay green).
        const n = noise(x, y, 14, 11);
        if (n > 0.35) {
          d[i] = Math.min(255, r + 90 + n * 50);
          d[i + 1] = Math.max(0, gr - 10 + n * 20);
          d[i + 2] = Math.max(0, b - 20);
        }
      } else if (green) {
        // Grass dries a little.
        d[i] = Math.min(255, r + 22);
        d[i + 1] = Math.max(0, gr - 4);
      }
    } else {
      if (water) {
        // Ice near the shore look: lighter and greyer.
        d[i] = Math.min(255, r + 70);
        d[i + 1] = Math.min(255, gr + 60);
        d[i + 2] = Math.min(255, b + 40);
      } else {
        // Trees keep their dark green under a dusting; open grass is white.
        const snow = green ? (gr < 112 ? 0.3 : 0.75) : 0.45;
        const n = hash(x >> 1, y >> 1, 12) * 0.2;
        d[i] = Math.round(r + (236 - r) * (snow + n - 0.1));
        d[i + 1] = Math.round(gr + (240 - gr) * (snow + n - 0.1));
        d[i + 2] = Math.round(b + (248 - b) * (snow + n - 0.1));
      }
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

function drawBuildingSprite(ctx: CanvasRenderingContext2D, b: Building, ox: number, oy: number, color: string, hall = 1) {
  drawBuildingArt(ctx, b.type, ox, oy, color, hall);
}

export interface Camera {
  x: number; // world pixel at the left edge
  y: number;
  zoom: number;
}

export interface Ghost {
  x: number;
  y: number;
  ok: boolean;
  /** Footprint side in tiles. */
  size?: number;
  /** Extra tiles (a road being dragged out). */
  tiles?: { x: number; y: number; ok: boolean }[];
}

export interface DrawOptions {
  colorOf: (realmId: number) => string;
  /** Game ticks since the snapshot arrived (for smooth movement). */
  sinceTicks: number;
  villagerTicksPerTile: number;
  squadTicksPerTile: number;
  /** Visitors' carts: ticks per tile. */
  visitorTicksPerTile?: number;
  ticksPerDay: number;
  ghost: Ghost | null;
  myRealmId: number;
  selectedSquad: number | null;
  /** More squads picked with shift-click (they take orders together). */
  selectedGroup?: number[];
  /** Right-drag in progress: where the squads will stand and which way they will face. */
  facingDrag?: { from: { x: number; y: number }; to: { x: number; y: number }; spots: { x: number; y: number }[] } | null;
  selectedDen: number | null;
  /** A den's living camp: where each occupant is now (sim campSpot), for drawing. */
  camps?: (d: Den, tick: number) => { id: number; role: string; x: number; y: number; state: string }[];
  selectedHamlet: number | null;
  selectedBuilding: number | null;
  /** A selected person: an arrow over their head. */
  selectedVillager?: number | null;
  /** Spotlight: dim everything except this building (tile) and point out these people (its workers). */
  focus?: { x: number; y: number; w: number; h: number; people: number[] } | null;
  /** A "look here" marker after Locate, until this time (performance.now()). */
  flash: { x: number; y: number; until: number } | null;
  /** Land you can stand on (walls are not drawn over water). */
  walkable?: (tx: number, ty: number) => boolean;
  /** Fog of war: is this map spot in your sight now? Missing = you see everything (creative mode, old callers). */
  sees?: (x: number, y: number) => boolean;
  /** How another village's building shows: seen exactly, known (faded, under the fog), or hidden. */
  shows?: (b: Building) => 'seen' | 'known' | 'hidden';
  /** The fog itself: one pixel per tile, dark where you cannot see (drawn stretched, so its edges are soft). */
  fog?: HTMLCanvasElement | null;
}

/** Where something walking along a path is between tiles right now. */
export function along(x: number, y: number, path: Tile[] | number[], moveTicks: number, sinceTicks: number, ticksPerTile: number): { x: number; y: number } {
  const flat: number[] = path.length && typeof path[0] === 'number' ? (path as number[]) : (path as Tile[]).flatMap((t) => [t.x, t.y]);
  if (flat.length === 0) return { x, y };
  let progress = Math.max(0, (moveTicks + sinceTicks) / ticksPerTile);
  let cx = x;
  let cy = y;
  for (let i = 0; i < flat.length; i += 2) {
    const nx = flat[i]!;
    const ny = flat[i + 1]!;
    if (progress >= 1) {
      cx = nx;
      cy = ny;
      progress -= 1;
      continue;
    }
    return { x: cx + (nx - cx) * progress, y: cy + (ny - cy) * progress };
  }
  return { x: cx, y: cy };
}

export function drawWorld(ctx: CanvasRenderingContext2D, terrainImage: HTMLCanvasElement, snap: Snapshot, cam: Camera, o: DrawOptions) {
  const { colorOf, sinceTicks: ticksSinceSnapshot, ghost, myRealmId } = o;
  const ticksPerTile = o.villagerTicksPerTile;
  const now = snap.tick + ticksSinceSnapshot;
  const { width, height } = ctx.canvas;
  const sees = o.sees ?? (() => true);
  const shows = o.shows ?? (() => 'seen' as const);
  ctx.imageSmoothingEnabled = false;
  // Beyond the edge of the map: open sea.
  ctx.fillStyle = '#1c4670';
  ctx.fillRect(0, 0, width, height);
  ctx.save();
  ctx.scale(cam.zoom, cam.zoom);
  ctx.translate(-cam.x, -cam.y);
  ctx.drawImage(terrainImage, 0, 0);

  // Territory hint: faint ring around each hut.
  for (const b of snap.buildings) {
    if (b.type !== 'hut') continue;
    ctx.strokeStyle = colorOf(b.realmId) + '55';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.arc(b.x * TILE + 8, b.y * TILE + 8, 16 * TILE, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Town works you can see: paved lanes from the hall to each building, and a ring of walls.
  for (const r of snap.realms) {
    const hut = snap.buildings.find((b) => b.realmId === r.id && b.type === 'hut');
    if (!hut) continue;
    const roads = r.works?.roads ?? 0;
    if (roads > 0) {
      const lane = roads >= 2 ? '#a8a294' : '#b89a6a';
      const edge = roads >= 2 ? '#7e786c' : '#8a7048';
      const hx = hut.x * TILE + 6;
      const hy = hut.y * TILE + 12;
      for (const b of snap.buildings) {
        if (b.realmId !== r.id || !b.built || b === hut || Math.hypot(b.x - hut.x, b.y - hut.y) > 14 || shows(b) === 'hidden') continue;
        const bx = b.x * TILE + 6;
        const by = b.y * TILE + 12;
        // Across, then down: an L-shaped lane, 4 pixels wide with a darker kerb.
        ctx.fillStyle = edge;
        ctx.fillRect(Math.min(hx, bx) - 1, hy - 1, Math.abs(bx - hx) + 6, 6);
        ctx.fillRect(bx - 1, Math.min(hy, by) - 1, 6, Math.abs(by - hy) + 6);
        ctx.fillStyle = lane;
        ctx.fillRect(Math.min(hx, bx), hy, Math.abs(bx - hx) + 4, 4);
        ctx.fillRect(bx, Math.min(hy, by), 4, Math.abs(by - hy) + 4);
      }
    }
    const walls = r.works?.walls ?? 0;
    if (walls > 0) {
      const cx = hut.x * TILE + 8;
      const cy = hut.y * TILE + 8;
      // The wall hugs the village: just outside its farthest building.
      const far = snap.buildings.reduce((m, b) => (b.realmId === r.id && b.built && Math.hypot(b.x - hut.x, b.y - hut.y) <= 14 ? Math.max(m, Math.hypot(b.x - hut.x, b.y - hut.y)) : m), 3);
      const rad = (far + 1.6) * TILE;
      const steps = Math.round((2 * Math.PI * rad) / 5);
      for (let i = 0; i < steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        const x = Math.round(cx + Math.cos(a) * rad);
        const y = Math.round(cy + Math.sin(a) * rad);
        if (o.walkable && !o.walkable(Math.floor(x / TILE), Math.floor(y / TILE))) continue;
        if (walls === 1) {
          px(ctx, x - 1, y - 5, 3, 7, '#1c140e');
          px(ctx, x, y - 4, 2, 5, '#8a6238');
          px(ctx, x, y - 4, 1, 1, '#c8a070');
        } else {
          px(ctx, x - 3, y - 6, 6, 8, '#1c140e');
          px(ctx, x - 2, y - 5, 5, 6, '#a8a294');
          px(ctx, x - 2, y - 5, 5, 1, '#c8c2b4');
          if (walls >= 3 && i % 12 === 0) {
            px(ctx, x - 4, y - 11, 8, 12, '#1c140e');
            px(ctx, x - 3, y - 10, 6, 10, '#b4ae9e');
            px(ctx, x - 3, y - 10, 2, 2, '#7e786c');
            px(ctx, x + 1, y - 10, 2, 2, '#7e786c');
          }
        }
      }
    }
  }

  const halls = new Map(snap.realms.map((r) => [r.id, r.hall ?? 1]));
  // Draw from the top of the map down so taller sprites overlap correctly.
  // Roads first, flat on the ground, joined to their neighbours.
  const roadAt = new Set<number>();
  const roads = snap.buildings.filter((b) => b.type === 'road' && shows(b) !== 'hidden');
  for (const b of roads) roadAt.add(b.y * 10000 + b.x);
  for (const b of roads) {
    drawRoad(ctx, b.x, b.y, b.built, (dx, dy) => roadAt.has((b.y + dy) * 10000 + b.x + dx));
  }
  const ordered = snap.buildings.filter((b) => b.type !== 'road' && shows(b) !== 'hidden').sort((p, q) => p.y - q.y || p.x - q.x);
  for (const b of ordered) {
    const f = footprint(b);
    const s = f.s;
    // The sprite is drawn for one tile and scaled up to cover the whole footprint.
    const ox = f.x0 * TILE;
    const oy = f.y0 * TILE;
    const color = colorOf(b.realmId);
    const art = (alpha: number) => {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(ox, oy);
      ctx.scale(s, s);
      drawBuildingSprite(ctx, b, 0, 0, color, halls.get(b.realmId));
      ctx.restore();
    };
    if (shows(b) === 'known' && b.realmId !== myRealmId) {
      // Known by report only: a faded outline of it, no detail of how it is doing.
      art(b.built ? 0.75 : 0.35);
      continue;
    }
    if (b.built) {
      // A soft shadow to the lower right gives buildings some depth.
      ctx.fillStyle = 'rgba(10,16,6,0.28)';
      ctx.fillRect(ox + 3 * s, oy + 13 * s, 14 * s, 4 * s);
      art(1);
      // Upgraded workplaces: one gold pip per level above 1.
      for (let l = 1; l < (b.level ?? 1); l++) {
        px(ctx, ox + 1 + (l - 1) * 4, oy + s * TILE - 4, 3, 3, '#1a1406');
        px(ctx, ox + 1 + (l - 1) * 4, oy + s * TILE - 4, 2, 2, '#f0c850');
      }
    } else {
      art(0.45);
      ctx.strokeStyle = color;
      ctx.setLineDash([2, 2]);
      ctx.strokeRect(ox + 0.5, oy + 0.5, s * TILE - 1, s * TILE - 1);
      ctx.setLineDash([]);
      const p = b.workNeeded > 0 ? b.workDone / b.workNeeded : 0;
      const w = s * TILE - 2;
      px(ctx, ox + 1, oy + s * TILE - 3, w, 2, '#000000aa');
      px(ctx, ox + 1, oy + s * TILE - 3, Math.round(w * p), 2, '#7cc46a');
      if (b.damaged) {
        // Scorch marks and a red cross: needs repair.
        px(ctx, ox + 3 * s, oy + 4 * s, 3 * s, 2 * s, '#1a1a1a');
        px(ctx, ox + 9 * s, oy + 7 * s, 4 * s, 2 * s, '#1a1a1a');
        for (let i = 0; i < 5 * s; i++) {
          px(ctx, ox + 1 + i, oy + 1 + i, 1, 1, '#e06a5a');
          px(ctx, ox + 5 * s - i, oy + 1 + i, 1, 1, '#e06a5a');
        }
      }
    }
  }

  // Monster dens your realm has found: a cave with a red danger sign (grey once cleared).
  const day = Math.floor(snap.tick / o.ticksPerDay);
  for (const d of snap.dens) {
    if (!d.discoveredBy.includes(myRealmId)) continue;
    drawDen(ctx, d, day < d.quietUntil, d.id === o.selectedDen);
  }
  // Who lives at each camp: those at home show at a den you have found, those out and about only where you can see.
  if (o.camps) {
    for (const d of snap.dens) {
      if (d.cleared) continue;
      const known = d.discoveredBy.includes(myRealmId);
      for (const c of o.camps(d, now)) {
        if (c.state === 'away') continue;
        const seen = o.sees ? o.sees(Math.round(c.x), Math.round(c.y)) : true;
        if (c.state === 'out' ? !seen : !known && !seen) continue;
        drawOccupant(ctx, d.kind, c, now);
      }
    }
  }

  // Neighbour villages around yours: a few small houses with a flag (grey free, gold trading, your colour once yours).
  const mine = snap.realms.find((r) => r.id === myRealmId);
  for (const h of mine?.hamlets ?? []) drawHamlet(ctx, h, h.status === 'yours' ? o.colorOf(myRealmId) : h.status === 'pact' ? '#e8c252' : '#9a9a9a', h.id === o.selectedHamlet);

  // Fog of war: land you cannot see now is darker. Buildings you only know of sit under it;
  // people, squads and carts out there are not drawn at all (only raiders coming for you).
  if (o.fog) {
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(o.fog, 0, 0, o.fog.width * TILE, o.fog.height * TILE);
    ctx.restore();
  }

  // Raids, fires and storms of the last day: pulsing rings. Raid warnings: a red "!" marker.
  const pulse = (performance.now() / 600) % 1;
  for (const inc of snap.incidents) {
    if (inc.realmId !== myRealmId) continue;
    const cx = inc.x * TILE + 8;
    const cy = inc.y * TILE + 8;
    if (inc.kind === 'warning') {
      drawDanger(ctx, cx, cy - 10, 1 + pulse * 0.15);
      ctx.strokeStyle = DANGER;
      ctx.globalAlpha = 0.6 * (1 - pulse);
      ctx.beginPath();
      ctx.arc(cx, cy, 8 + pulse * 10, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
      continue;
    }
    if (inc.kind === 'loot' || inc.kind === 'order') continue; // drawn later, on top
    const color = inc.kind === 'raid' ? DANGER : inc.kind === 'fire' ? '#ff9a30' : '#6ab0e8';
    ctx.strokeStyle = color;
    ctx.globalAlpha = 1 - pulse;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 6 + pulse * 18, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // Status dots on your own buildings.
  // Only problems are marked (working buildings show their workers instead).
  const STATUS_COLORS: Record<string, string> = { idle: '#e0b450', waiting: '#e0b450', noInput: '#e06a5a', outputFull: '#e06a5a' };
  for (const b of snap.buildings) {
    const c = b.realmId === myRealmId && b.type !== 'road' ? STATUS_COLORS[b.status] : undefined;
    if (!c) continue;
    const f = footprint(b);
    px(ctx, (f.x0 + f.s) * TILE - 4, f.y0 * TILE + 1, 4, 4, '#000000');
    px(ctx, (f.x0 + f.s) * TILE - 4, f.y0 * TILE + 1, 3, 3, c);
  }


  // Squads: where each one is right now, a ring in the realm's colour and a banner.
  const squadAt = new Map<number, { x: number; y: number }>();
  for (const realm of snap.realms) {
    for (const sq of realm.squads ?? []) {
      const at = sq.state === 'marching' ? along(sq.x, sq.y, sq.path, sq.moveTicks, ticksSinceSnapshot, o.squadTicksPerTile) : { x: sq.x, y: sq.y };
      squadAt.set(sq.id, at);
      const mine = realm.id === myRealmId;
      if (!mine && !sees(at.x, at.y)) continue;
      const picked = mine && (sq.id === o.selectedSquad || (o.selectedGroup ?? []).includes(sq.id));
      if (picked) drawOrder(ctx, sq, at);
      drawSquadBase(ctx, sq, at, colorOf(realm.id), picked);
    }
  }
  // Live fights: where each monster is now, and where each soldier stands in its squad's formation (lunging as it strikes).
  const nowTick = snap.tick + ticksSinceSnapshot;
  const foeAt = new Map<number, { x: number; y: number }>();
  for (const b of snap.battles ?? []) for (const f of b.foes) foeAt.set(f.id, along(f.x, f.y, f.path, f.moveTicks, ticksSinceSnapshot, 4));
  const slotOf = new Map<number, { x: number; y: number }>();
  {
    const bySquad = new Map<number, VillagerView[]>();
    for (const v of snap.villagers) if (v.squadId !== null && v.hp >= 0.3) (bySquad.get(v.squadId) ?? bySquad.set(v.squadId, []).get(v.squadId)!).push(v);
    for (const realm of snap.realms) {
      for (const sq of realm.squads ?? []) {
        const members = (bySquad.get(sq.id) ?? []).sort((a, b) => a.id - b.id);
        const lunge = lungeOf(snap.battles, sq, foeAt, nowTick);
        members.forEach((v, i) => {
          const p = formationSlot(sq.formation, sq.facing, i, members.length);
          slotOf.set(v.id, { x: p.x + lunge.x, y: p.y + lunge.y });
        });
      }
    }
  }

  // Wars between villages: enemy squads get a red marker, and squads close to an enemy show their health.
  const me = snap.realms.find((r) => r.id === myRealmId);
  const foes = new Set((me?.wars ?? []).map((w) => w.with));
  if (snap.realms.some((r) => r.wars?.length)) {
    const all = snap.realms.flatMap((r) => (r.squads ?? []).map((sq) => ({ r, sq, at: squadAt.get(sq.id) ?? sq })));
    for (const a of all) {
      if (a.r.id !== myRealmId && !sees(a.at.x, a.at.y)) continue;
      if (foes.has(a.r.id)) {
        px(ctx, Math.round(a.at.x * TILE + 6), Math.round(a.at.y * TILE - 12), 4, 4, DANGER);
        px(ctx, Math.round(a.at.x * TILE + 7), Math.round(a.at.y * TILE - 11), 2, 2, '#fff');
      }
      const near = all.some((b) => b.r.wars?.some((w) => w.with === a.r.id) && Math.hypot(b.at.x - a.at.x, b.at.y - a.at.y) <= 6);
      if (!near) continue;
      const hp = snap.villagers.filter((v) => v.squadId === a.sq.id);
      const avg = hp.length ? hp.reduce((s2, v) => s2 + Math.max(0, v.hp), 0) / hp.length : 0;
      healthBar(ctx, a.at.x * TILE - 2, a.at.y * TILE - 8, 20, avg, a.r.id === myRealmId ? '#7cc46a' : DANGER);
    }
  }

  // Villagers, smoothly walking along their next few tiles. Soldiers stand with their squad.
  const sorted = [...snap.villagers].sort((a, b) => a.y - b.y);
  for (const v of sorted) {
    if (v.realmId !== myRealmId && !sees(v.x, v.y)) continue;
    const sq = v.squadId !== null ? squadAt.get(v.squadId) : undefined;
    drawVillager(ctx, v, colorOf(v.realmId), ticksSinceSnapshot, v.tpt ?? ticksPerTile, v.realmId === myRealmId, sq && v.hp >= 0.3 ? sq : undefined, slotOf.get(v.id));
  }

  // Visitors: a merchant with his mule cart, a trader's wagon at the market.
  for (const vis of snap.visitors ?? []) {
    const at = along(vis.x, vis.y, vis.path, vis.moveTicks, ticksSinceSnapshot, o.visitorTicksPerTile ?? 14);
    if (!sees(at.x, at.y)) continue;
    const next = vis.path[0];
    drawCart(ctx, at, vis.kind, next ? next.x < vis.x : vis.leaving, now, vis.realmId === myRealmId && !vis.leaving && vis.path.length === 0);
  }

  // Live den fights: each defender with a health bar; your squads in reach get a health bar too.
  for (const b of snap.battles ?? []) {
    for (const f of b.foes) {
      const at0 = foeAt.get(f.id)!;
      // Lunge at the squad it just struck.
      const hit = [...(b.hits ?? [])].reverse().find((h) => h.by === 'foe' && h.from === f.id && nowTick - h.tick <= 4 && nowTick >= h.tick);
      const k = hit ? 0.15 * (1 - (nowTick - hit.tick) / 4) : 0;
      const at = { x: at0.x + Math.cos(f.facing ?? 0) * k, y: at0.y + Math.sin(f.facing ?? 0) * k };
      const left = Math.cos(f.facing ?? 0) < -0.1;
      ctx.save();
      if (f.fleeing) ctx.globalAlpha = 0.6;
      if (left) {
        // Face left: mirror the sprite around its tile's middle.
        ctx.translate((at.x * TILE + 8) * 2, 0);
        ctx.scale(-1, 1);
      }
      if (f.boss) {
        // The cave's boss: half again as big, grown from its feet.
        const fx = at.x * TILE + 8;
        const fy = at.y * TILE + 15;
        ctx.translate(fx, fy);
        ctx.scale(1.5, 1.5);
        ctx.translate(-fx, -fy);
      }
      drawMonster(ctx, f, at, now);
      ctx.restore();
      if (f.boss) healthBar(ctx, at.x * TILE - 4, at.y * TILE - 10, 24, f.hp / f.maxHp, '#e0a020');
      else healthBar(ctx, at.x * TILE + 2, at.y * TILE - 2, 12, f.hp / f.maxHp, DANGER);
    }
    if (b.realmId !== myRealmId) continue;
    const realm = snap.realms.find((r) => r.id === b.realmId);
    for (const sq of realm?.squads ?? []) {
      if (Math.hypot(sq.x - b.x, sq.y - b.y) > 9) continue;
      const hp = snap.villagers.filter((v) => v.squadId === sq.id);
      const avg = hp.length ? hp.reduce((a, v) => a + Math.max(0, v.hp), 0) / hp.length : 0;
      const at = squadAt.get(sq.id) ?? sq;
      healthBar(ctx, at.x * TILE - 2, at.y * TILE - 8, 20, avg, '#7cc46a');
    }
  }

  drawBattleFx(ctx, snap, squadAt, foeAt, nowTick, myRealmId, new Set([...(o.selectedSquad !== null ? [o.selectedSquad] : []), ...(o.selectedGroup ?? [])]));
  drawOrderFx(ctx, snap, squadAt, foeAt, myRealmId, new Set([...(o.selectedSquad !== null ? [o.selectedSquad] : []), ...(o.selectedGroup ?? [])]), nowTick);
  if (o.facingDrag) drawFacingDrag(ctx, o.facingDrag.from, o.facingDrag.to, o.facingDrag.spots);

  // Loot floating up, order markers flashing.
  for (const inc of snap.incidents) {
    if (inc.realmId !== myRealmId) continue;
    const age = now - inc.tick;
    if (inc.kind === 'loot' && inc.text && age < 240) {
      ctx.globalAlpha = Math.max(0, 1 - age / 240);
      ctx.font = '6px ui-monospace, Menlo, Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#000';
      ctx.fillText(inc.text, inc.x * TILE + 8.5, inc.y * TILE - age / 12 + 0.5);
      ctx.fillStyle = '#f0d060';
      ctx.fillText(inc.text, inc.x * TILE + 8, inc.y * TILE - age / 12);
      ctx.globalAlpha = 1;
    }
    if (inc.kind === 'order' && age < 90) {
      ctx.strokeStyle = '#f0e8c0';
      ctx.globalAlpha = 1 - age / 90;
      ctx.beginPath();
      ctx.arc(inc.x * TILE + 8, inc.y * TILE + 8, 3 + age / 10, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  if (o.flash && performance.now() < o.flash.until) {
    const t = (o.flash.until - performance.now()) / 1500;
    ctx.strokeStyle = '#f0e8c0';
    ctx.lineWidth = 1.5;
    ctx.globalAlpha = Math.min(1, t);
    ctx.beginPath();
    ctx.arc(o.flash.x * TILE + 8, o.flash.y * TILE + 8, 6 + (1 - (t % 0.5) * 2) * 10, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.lineWidth = 1;
  }

  // Spotlight on a selected building: the rest of the village dims, its workers are pointed out.
  if (o.focus) {
    const f = o.focus;
    const hx = f.x * TILE - 3;
    const hy = f.y * TILE - 6;
    const hw = f.w * TILE + 6;
    const hh = f.h * TILE + 8;
    ctx.fillStyle = 'rgba(6, 8, 12, 0.55)';
    ctx.beginPath();
    ctx.rect(cam.x - 50, cam.y - 50, width / cam.zoom + 100, height / cam.zoom + 100);
    ctx.rect(hx, hy, hw, hh);
    ctx.fill('evenodd');
    corners(ctx, hx, hy, hw, hh, '#f6e7a8');
    for (const v of snap.villagers) if (f.people.includes(v.id)) pointAt(ctx, along(v.x, v.y, v.path, v.mt, ticksSinceSnapshot, v.tpt ?? ticksPerTile), '#f6e7a8', now, false);
  }
  if (o.selectedVillager != null) {
    const v = snap.villagers.find((x) => x.id === o.selectedVillager);
    if (v) {
      const at = along(v.x, v.y, v.path, v.mt, ticksSinceSnapshot, v.tpt ?? ticksPerTile);
      // Everything else dims; the chosen person sits in a crisp square window (no circle), framed by pixel corners.
      const hx = Math.round(at.x * TILE) - 8;
      const hy = Math.round(at.y * TILE) - 10;
      ctx.fillStyle = 'rgba(6, 8, 12, 0.55)';
      ctx.beginPath();
      ctx.rect(cam.x - 50, cam.y - 50, width / cam.zoom + 100, height / cam.zoom + 100);
      ctx.rect(hx, hy, 32, 32);
      ctx.fill('evenodd');
      corners(ctx, hx, hy, 32, 32, '#f6e7a8');
      pointAt(ctx, at, '#ffffff', now, true);
    }
  }

  if (ghost) {
    const f = footprint({ x: ghost.x, y: ghost.y, size: ghost.size ?? 1 });
    const all = ghost.tiles?.length ? ghost.tiles.map((t) => ({ x0: t.x, y0: t.y, s: 1, ok: t.ok })) : [{ ...f, ok: ghost.ok }];
    for (const g of all) {
      ctx.fillStyle = g.ok ? '#7cc46a55' : '#e06a5a55';
      ctx.fillRect(g.x0 * TILE, g.y0 * TILE, g.s * TILE, g.s * TILE);
      ctx.strokeStyle = g.ok ? '#7cc46a' : '#e06a5a';
      ctx.lineWidth = 1;
      ctx.strokeRect(g.x0 * TILE + 0.5, g.y0 * TILE + 0.5, g.s * TILE - 1, g.s * TILE - 1);
    }
  }
  ctx.restore();

  // Realm names above huts (drawn unscaled so text stays crisp).
  ctx.font = "11px 'Pixelify Sans', ui-monospace, Menlo, Consolas, monospace";
  ctx.textAlign = 'center';
  for (const realm of snap.realms) {
    const hut = snap.buildings.find((b) => b.id === realm.hutId);
    if (!hut) continue;
    const hf = footprint(hut);
    const sx = ((hf.x0 + hf.s / 2) * TILE - cam.x) * cam.zoom;
    const sy = (hf.y0 * TILE - cam.y) * cam.zoom - 10;
    ctx.fillStyle = '#000000aa';
    const w = ctx.measureText(realm.name).width + 8;
    ctx.fillRect(sx - w / 2, sy - 12, w, 15);
    ctx.fillStyle = colorOf(realm.id);
    ctx.fillText(realm.name, sx, sy);
  }
}

/** A dirt road tile (paler while still being laid), with joins toward neighbouring road tiles. */
function drawRoad(ctx: CanvasRenderingContext2D, x: number, y: number, built: boolean, has: (dx: number, dy: number) => boolean): void {
  const ox = x * TILE;
  const oy = y * TILE;
  const edge = built ? '#7a5e3a' : '#7a5e3a88';
  const fill = built ? '#b89868' : '#b8986888';
  const dots = built ? '#a08050' : '#a0805088';
  ctx.fillStyle = edge;
  ctx.fillRect(ox + 2, oy + 2, 12, 12);
  if (has(-1, 0)) ctx.fillRect(ox, oy + 2, 3, 12);
  if (has(1, 0)) ctx.fillRect(ox + 13, oy + 2, 3, 12);
  if (has(0, -1)) ctx.fillRect(ox + 2, oy, 12, 3);
  if (has(0, 1)) ctx.fillRect(ox + 2, oy + 13, 12, 3);
  ctx.fillStyle = fill;
  ctx.fillRect(ox + 3, oy + 3, 10, 10);
  if (has(-1, 0)) ctx.fillRect(ox, oy + 3, 3, 10);
  if (has(1, 0)) ctx.fillRect(ox + 13, oy + 3, 3, 10);
  if (has(0, -1)) ctx.fillRect(ox + 3, oy, 10, 3);
  if (has(0, 1)) ctx.fillRect(ox + 3, oy + 13, 10, 3);
  ctx.fillStyle = dots;
  ctx.fillRect(ox + 5, oy + 6, 1, 1);
  ctx.fillRect(ox + 10, oy + 9, 1, 1);
  ctx.fillRect(ox + 7, oy + 11, 1, 1);
}

/** How each people looks (set from the game config on joining). */
export interface LookDef { skin: string[]; hair: string[]; height: number; build: number; ears: string; tusks: boolean; beard: number }
let LOOKS: Record<string, LookDef> = {};
let ERA = 0;
/** The age of the world, for how soldiers look. */
export function setEra(age: number | undefined): void {
  ERA = age ?? 0;
  setBuildingEra(age);
}
export function setPeopleLooks(looks: Record<string, LookDef>): void {
  LOOKS = looks;
}
/** Skin, hair and features for one villager. */
export function lookOf(v: { people: string; looks: number }): { skin: string; hair: string; beard: boolean; def: LookDef | undefined } {
  const def = LOOKS[v.people];
  if (!def) return { skin: '#f0c8a0', hair: '#5a3a1e', beard: false, def };
  return {
    skin: def.skin[v.looks % def.skin.length]!,
    hair: def.hair[Math.floor(v.looks / 7) % def.hair.length]!,
    beard: (v.looks % 100) / 100 < def.beard,
    def,
  };
}

function drawVillager(ctx: CanvasRenderingContext2D, v: VillagerView, color: string, sinceTicks: number, ticksPerTile: number, mine: boolean, squadAt?: { x: number; y: number }, slot?: { x: number; y: number }) {
  if (v.role === 'guard') return drawSoldier(ctx, v, color, squadAt, squadAt ? slot : undefined);
  // Where along the path are we now?
  let fx = v.x;
  let fy = v.y;
  if (v.path.length > 0) {
    let progress = (v.mt + sinceTicks) / ticksPerTile;
    let cx = v.x;
    let cy = v.y;
    for (let i = 0; i < v.path.length; i += 2) {
      const nx = v.path[i]!;
      const ny = v.path[i + 1]!;
      if (progress >= 1) {
        cx = nx;
        cy = ny;
        progress -= 1;
        continue;
      }
      cx = cx + (nx - cx) * progress;
      cy = cy + (ny - cy) * progress;
      break;
    }
    fx = cx;
    fy = cy;
  }
  // Spread people standing on the same tile a little.
  const jx = ((v.id * 7) % 7) - 3;
  const jy = ((v.id * 5) % 5) - 2;
  const look = lookOf(v);
  const tall = look.def && look.def.height >= 1.1 ? 1 : 0;
  const short = look.def && look.def.height <= 0.8 ? 2 : 0;
  const wide = look.def && look.def.build >= 1.25 ? 1 : 0;
  const x = Math.round(fx * TILE + 5 + (v.path.length ? 0 : jx));
  const y = Math.round(fy * TILE + 2 + (v.path.length ? 0 : jy)) + short - tall;
  const resting = v.state === 'resting';
  ctx.globalAlpha = resting ? 0.55 : 1;
  const walking = v.path.length > 0;
  const step = walking ? Math.floor((v.mt + sinceTicks) * 2) % 2 : 0;
  const legs = 3 - (short ? 1 : 0);
  const body = v.sick ? '#7aa860' : color;
  const dark = 'rgba(14,12,10,0.85)';
  // Shadow, then a dark outline so people read against grass and buildings.
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.fillRect(x, y + 8 + legs, 6 + wide, 1);
  px(ctx, x, y - 1, 6, 6, dark);
  px(ctx, x - 1 - wide, y + 3, 8 + wide * 2, 6, dark);
  // Legs (walking: they swap).
  px(ctx, x + 1, y + 8, 1, legs - step, '#3a2a1a');
  px(ctx, x + 4, y + 8, 1, legs - (1 - step) * (walking ? 1 : 0), '#3a2a1a');
  // Body in the realm's colour, a belt, and arms.
  px(ctx, x - wide, y + 4, 6 + wide * 2, 4, body);
  px(ctx, x - wide, y + 6, 6 + wide * 2, 1, 'rgba(40,24,12,0.6)');
  px(ctx, x - 1 - wide, y + 4, 1, 3, body);
  px(ctx, x + 6 + wide, y + 4, 1, 3, body);
  px(ctx, x - 1 - wide, y + 7, 1, 1, look.skin);
  px(ctx, x + 6 + wide, y + 7, 1, 1, look.skin);
  // Head: face, hair, eyes.
  px(ctx, x + 1, y, 4, 4, look.skin);
  px(ctx, x + 1, y - 1, 4, 1, look.hair);
  px(ctx, x + 1, y, 1, 2, look.hair);
  px(ctx, x + 2, y + 1, 1, 1, '#1a1410');
  px(ctx, x + 4, y + 1, 1, 1, '#1a1410');
  if (look.def?.ears === 'pointed' || look.def?.ears === 'long') {
    px(ctx, x, y, 1, 2, look.skin);
    px(ctx, x + 5, y, 1, 2, look.skin);
    if (look.def.ears === 'long') {
      px(ctx, x - 1, y - 1, 1, 1, look.skin);
      px(ctx, x + 6, y - 1, 1, 1, look.skin);
    }
  }
  if (look.def?.tusks) {
    px(ctx, x + 1, y + 3, 1, 1, '#f4efe0');
    px(ctx, x + 4, y + 3, 1, 1, '#f4efe0');
  } else if (look.beard) px(ctx, x + 1, y + 3, 4, 2, look.hair);
  // What they carry home, on their back.
  // A sack (or bundle) big enough to read: dark outline, the goods' colour, a light top.
  if (v.carrying) {
    const c = RESOURCE_COLORS[v.carrying] ?? '#ffffff';
    px(ctx, x - 5 - wide, y + 1, 5, 6, '#2a1e14');
    px(ctx, x - 4 - wide, y + 2, 3, 4, c);
    px(ctx, x - 4 - wide, y + 2, 3, 1, '#ffffff88');
    px(ctx, x - 4 - wide, y, 3, 1, '#2a1e14');
  }
  // A tool for the job, swinging while working.
  if (v.state === 'working' || walking) {
    const swing = v.state === 'working' ? Math.floor(sinceTicks / 2) % 2 : 0;
    const hx = x + 7 + wide;
    const hy = y + 3 + swing;
    const job = v.job ?? v.role;
    if (job === 'wood') {
      px(ctx, hx, hy, 1, 5, '#6a4a2a');
      px(ctx, hx + 1, hy, 2, 2, '#b8bcc4');
    } else if (job === 'stone' || job === 'mining') {
      px(ctx, hx, hy, 1, 5, '#6a4a2a');
      px(ctx, hx - 1, hy, 4, 1, '#9aa0a8');
    } else if (job === 'food' || job === 'herbs') {
      px(ctx, hx, hy - 1, 1, 6, '#7a5a32');
      px(ctx, hx + 1, hy - 1, 2, 1, '#c8c8b8');
    } else if (job === 'fishing') {
      px(ctx, hx, hy - 2, 1, 2, '#7a5a32');
      px(ctx, hx + 1, hy - 4, 1, 2, '#7a5a32');
      px(ctx, hx + 2, hy - 3, 1, 6, 'rgba(230,230,230,0.5)');
    } else if (job === 'build') {
      px(ctx, hx, hy, 1, 4, '#6a4a2a');
      px(ctx, hx - 1, hy - 1, 3, 2, '#8a8a8a');
    } else if (v.state === 'working') {
      px(ctx, hx, hy + 1, 1, 3, '#e7e3d8');
    }
  }
  if (mine && v.state !== 'resting') px(ctx, x + 2, y - 3, 2, 1, v.striking ? '#e06a5a' : '#ffffffaa');
  if (v.striking) px(ctx, x + 7, y - 2, 2, 5, '#e06a5a'); // a raised fist
  ctx.globalAlpha = 1;
}

/** The one colour used for danger: monsters, dens, raids and warnings. */
export const DANGER = '#e8402a';

/** Red warning triangle with "!" (dens, raiding monsters, raid warnings). */
function drawDanger(ctx: CanvasRenderingContext2D, cx: number, cy: number, scale = 1) {
  const s = 6 * scale;
  ctx.fillStyle = '#000';
  ctx.beginPath();
  ctx.moveTo(cx, cy - s - 1);
  ctx.lineTo(cx + s + 1, cy + s * 0.8 + 1);
  ctx.lineTo(cx - s - 1, cy + s * 0.8 + 1);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = DANGER;
  ctx.beginPath();
  ctx.moveTo(cx, cy - s);
  ctx.lineTo(cx + s, cy + s * 0.8);
  ctx.lineTo(cx - s, cy + s * 0.8);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.fillRect(Math.round(cx) - 0.5, cy - s * 0.4, 1, s * 0.6);
  ctx.fillRect(Math.round(cx) - 0.5, cy + s * 0.35, 1, 1);
}

/** Pixel corner brackets around a box (a crisp selection frame). */
function corners(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string) {
  const L = 4;
  ctx.fillStyle = '#000';
  for (const [cx, cy, dx, dy] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]] as const) {
    ctx.fillRect(cx - (dx < 0 ? L + 1 : 0) - 0.5, cy - (dy < 0 ? 2 : 0) - 0.5, L + 2, 2);
    ctx.fillRect(cx - (dx < 0 ? 2 : 0) - 0.5, cy - (dy < 0 ? L + 1 : 0) - 0.5, 2, L + 2);
  }
  ctx.fillStyle = color;
  for (const [cx, cy, dx, dy] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]] as const) {
    ctx.fillRect(cx - (dx < 0 ? L : 0), cy - (dy < 0 ? 1 : 0), L, 1);
    ctx.fillRect(cx - (dx < 0 ? 1 : 0), cy - (dy < 0 ? L : 0), 1, L);
  }
}

/** A little bobbing arrow over someone's head. */
function pointAt(ctx: CanvasRenderingContext2D, at: { x: number; y: number }, color: string, now: number, big: boolean) {
  const bob = Math.round(Math.sin(now / 6) * 1.5);
  const x = Math.round(at.x * TILE + 8);
  const y = Math.round(at.y * TILE) - 6 + bob - (big ? 2 : 0);
  const s = big ? 3 : 2;
  ctx.fillStyle = '#000';
  for (let i = 0; i <= s; i++) ctx.fillRect(x - s + i - 1, y + i - 1, (s - i) * 2 + 3, 1);
  ctx.fillStyle = color;
  for (let i = 0; i < s; i++) ctx.fillRect(x - s + i + 1 - 1, y + i, (s - i) * 2 - 1, 1);
}

function selectionRing(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  ctx.strokeStyle = '#f0e8c0';
  ctx.lineWidth = 1;
  ctx.setLineDash([2, 2]);
  ctx.lineDashOffset = -(performance.now() / 80) % 4;
  ctx.beginPath();
  ctx.ellipse(cx, cy, r, r * 0.6, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
}

function healthBar(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, share: number, color: string): void {
  px(ctx, x - 1, y - 1, w + 2, 4, '#000000cc');
  px(ctx, x, y, Math.max(0, Math.round(w * Math.min(1, share))), 2, color);
}

/** A mule (or ox) pulling a covered cart, with a little coin sign when it is waiting for you. */
function drawCart(ctx: CanvasRenderingContext2D, at: { x: number; y: number }, kind: 'merchant' | 'trader', faceLeft: boolean, now: number, waiting: boolean): void {
  const x = Math.round(at.x * TILE);
  const y = Math.round(at.y * TILE);
  ctx.save();
  if (faceLeft) {
    ctx.translate(x * 2 + 16, 0);
    ctx.scale(-1, 1);
  }
  const bob = Math.floor(now / 250) % 2;
  const cover = kind === 'merchant' ? '#d8c8a0' : '#c87a4a';
  const stripe = kind === 'merchant' ? '#8a3a6a' : '#e8d070';
  // shadow
  ctx.fillStyle = 'rgba(10,16,6,0.3)';
  ctx.fillRect(x - 6, y + 13, 26, 3);
  // cart body + cover
  px(ctx, x - 7, y + 2, 15, 9, '#1c140e');
  px(ctx, x - 6, y + 6, 13, 4, '#8a5a32');
  px(ctx, x - 6, y + 2, 13, 4, cover);
  px(ctx, x - 6, y + 3, 13, 1, stripe);
  // wheels
  px(ctx, x - 5, y + 10, 4, 4, '#1c140e');
  px(ctx, x - 4, y + 11, 2, 2, '#6a4a2a');
  px(ctx, x + 3, y + 10, 4, 4, '#1c140e');
  px(ctx, x + 4, y + 11, 2, 2, '#6a4a2a');
  // shafts and mule
  px(ctx, x + 8, y + 8, 3, 1, '#5a3a1a');
  px(ctx, x + 10, y + 5 + bob, 8, 5, '#1c140e');
  px(ctx, x + 11, y + 6 + bob, 6, 3, '#7a6a5a');
  px(ctx, x + 16, y + 3 + bob, 3, 4, '#7a6a5a');
  px(ctx, x + 16, y + 2 + bob, 1, 2, '#5a4a3a');
  px(ctx, x + 11, y + 9 + bob, 1, 3, '#3a2a1a');
  px(ctx, x + 15, y + 9 + bob, 1, 3, '#3a2a1a');
  // the driver
  px(ctx, x - 2, y - 3, 4, 5, '#1c140e');
  px(ctx, x - 1, y - 2, 2, 2, '#e0b090');
  px(ctx, x - 1, y, 2, 2, stripe);
  ctx.restore();
  if (waiting) {
    // A small gold coin bubble: "I am here to trade".
    const t = Math.floor(now / 400) % 2;
    px(ctx, x + 1, y - 12 - t, 9, 8, '#1c140e');
    px(ctx, x + 2, y - 11 - t, 7, 6, '#f0d060');
    px(ctx, x + 4, y - 10 - t, 3, 4, '#c8a030');
  }
}

function drawHamlet(ctx: CanvasRenderingContext2D, h: Hamlet, flag: string, selected: boolean) {
  const ox = h.x * TILE;
  const oy = h.y * TILE;
  // Three small cottages: walls and roofs.
  for (const [dx, dy] of [[-10, 2], [2, -4], [8, 6]] as const) {
    px(ctx, ox + dx, oy + dy + 4, 9, 6, '#c8b08a');
    px(ctx, ox + dx - 1, oy + dy + 1, 11, 3, '#8a4a32');
    px(ctx, ox + dx + 3, oy + dy + 6, 2, 4, '#4a3020');
  }
  // Flag pole.
  px(ctx, ox + 1, oy - 12, 1, 12, '#3a2a1a');
  px(ctx, ox + 2, oy - 12, 6, 4, flag);
  if (selected) selectionRing(ctx, ox + 4, oy + 6, 16);
  ctx.font = '6px ui-monospace, Menlo, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  const w = ctx.measureText(h.name).width + 4;
  ctx.fillRect(ox + 4 - w / 2, oy + 17, w, 8);
  ctx.fillStyle = '#f0e8d0';
  ctx.fillText(h.name, ox + 4, oy + 23);
}

function drawDen(ctx: CanvasRenderingContext2D, d: Den, quiet: boolean, selected: boolean) {
  const ox = d.x * TILE;
  const oy = d.y * TILE;
  if (d.cleared) return drawClearedDen(ctx, d, ox, oy, selected);
  px(ctx, ox + 2, oy + 5, 12, 10, '#2a2420');
  px(ctx, ox + 4, oy + 3, 8, 2, '#2a2420');
  px(ctx, ox + 5, oy + 8, 6, 7, '#0a0806');
  if (!quiet) {
    px(ctx, ox + 6, oy + 10, 1, 1, DANGER);
    px(ctx, ox + 9, oy + 10, 1, 1, DANGER);
  }
  for (let i = 0; i < 3; i++) px(ctx, ox + 3 + i * 4, oy + 14, 2, 1, '#e8e0c8');
  if (selected) selectionRing(ctx, ox + 8, oy + 10, 11);
  if (quiet) {
    // Cleared: a grey marker, no danger.
    px(ctx, ox + 7, oy - 3, 3, 3, '#8a8a8a');
  } else drawDanger(ctx, ox + 8, oy - 4, 0.9);
}

/** A den cleared for good: the cave mouth propped with timber, your banner over it, and what it yields piled in front. */
function drawClearedDen(ctx: CanvasRenderingContext2D, d: Den, ox: number, oy: number, selected: boolean) {
  px(ctx, ox + 2, oy + 5, 12, 10, '#4a4036');
  px(ctx, ox + 4, oy + 3, 8, 2, '#4a4036');
  px(ctx, ox + 5, oy + 8, 6, 7, '#1a1410');
  // Timber frame.
  px(ctx, ox + 4, oy + 7, 1, 8, '#8a6a3a');
  px(ctx, ox + 11, oy + 7, 1, 8, '#8a6a3a');
  px(ctx, ox + 4, oy + 7, 8, 1, '#a07a44');
  // What it yields.
  const pile = d.kind === 'trolls' ? ['#9a9a9a', '#b07a4a'] : d.kind === 'drowners' ? ['#5aa04a', '#9a6ad0'] : ['#a0784a', '#e8e0c8'];
  px(ctx, ox + 1, oy + 13, 3, 2, pile[0]!);
  px(ctx, ox + 12, oy + 13, 3, 2, pile[1]!);
  // Banner.
  px(ctx, ox + 13, oy - 4, 1, 10, '#3a2a1a');
  px(ctx, ox + 14, oy - 4, 5, 4, '#5a9a3a');
  for (let i = 0; i < (d.tier ?? 1); i++) px(ctx, ox + 15 + i, oy - 3, 1, 1, '#f0d060');
  if (selected) selectionRing(ctx, ox + 8, oy + 10, 11);
}

function drawSquadBase(ctx: CanvasRenderingContext2D, sq: Squad, at: { x: number; y: number }, color: string, selected: boolean) {
  const cx = at.x * TILE + 8;
  const cy = at.y * TILE + 11;
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.ellipse(cx, cy, 9, 4, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 1;
  if (selected) selectionRing(ctx, cx, cy, 12);
  // Banner: pole and a flag with the squad number.
  px(ctx, cx + 8, cy - 16, 1, 12, '#3a2a1a');
  px(ctx, cx + 9, cy - 16, 6, 5, color);
  ctx.fillStyle = '#fff';
  ctx.font = '5px ui-monospace, Menlo, Consolas, monospace';
  ctx.textAlign = 'left';
  ctx.fillText(sq.name.replace(/\D/g, ''), cx + 10, cy - 12);
}

/** The selected squad's path (dotted) and destination marker: a flag (move), crosshair (attack) or ring (guard). */
function drawOrder(ctx: CanvasRenderingContext2D, sq: Squad, at: { x: number; y: number }) {
  const o = sq.order;
  ctx.strokeStyle = '#f0e8c0';
  ctx.setLineDash([2, 3]);
  ctx.beginPath();
  ctx.moveTo(at.x * TILE + 8, at.y * TILE + 8);
  let started = false;
  for (const t of sq.path) {
    if (!started && Math.abs(t.x - at.x) + Math.abs(t.y - at.y) < 0.01) continue;
    started = true;
    ctx.lineTo(t.x * TILE + 8, t.y * TILE + 8);
  }
  ctx.stroke();
  ctx.setLineDash([]);
  const dx = o.x * TILE + 8;
  const dy = o.y * TILE + 8;
  if (o.kind === 'attack') {
    ctx.strokeStyle = DANGER;
    ctx.beginPath();
    ctx.arc(dx, dy, 5, 0, Math.PI * 2);
    ctx.moveTo(dx - 8, dy);
    ctx.lineTo(dx + 8, dy);
    ctx.moveTo(dx, dy - 8);
    ctx.lineTo(dx, dy + 8);
    ctx.stroke();
  } else if (o.kind === 'guard') {
    ctx.strokeStyle = '#f0e8c0';
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.arc(dx, dy, 4 * TILE, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  } else {
    px(ctx, dx, dy - 9, 1, 10, '#3a2a1a');
    px(ctx, dx + 1, dy - 9, 5, 4, '#f0e8c0');
  }
}

function drawSoldier(ctx: CanvasRenderingContext2D, v: VillagerView, color: string, squadAt?: { x: number; y: number }, place?: { x: number; y: number }) {
  const base = squadAt ?? { x: v.x, y: v.y };
  // Each soldier has a place in the squad's formation (a line across the way it faces, a tight wall, a wedge...).
  const slot = v.id % 5;
  const offs = place ? [place.x - 5, place.y - 2] : [
    [0, 0],
    [-4, 2],
    [4, 2],
    [-3, -3],
    [3, -3],
  ][slot]!;
  const x = Math.round(base.x * TILE + 5 + offs[0]!);
  const y = Math.round(base.y * TILE + 2 + offs[1]!);
  const wounded = v.hp < 0.3;
  const look = lookOf(v);
  ctx.globalAlpha = wounded ? 0.55 : 1;
  const dark = 'rgba(14,12,10,0.85)';
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.fillRect(x - 1, y + 11, 8, 1);
  px(ctx, x, y - 2, 6, 7, dark);
  px(ctx, x - 1, y + 3, 8, 6, dark);
  px(ctx, x + 1, y + 8, 1, 3, '#2a2a2a'); // legs
  px(ctx, x + 4, y + 8, 1, 3, '#2a2a2a');
  // The age of the world changes the kit: spear, helmet and shield; then a broad steel hat and a musket; then a shako and a rifle.
  const era = ERA >= 4 ? 2 : ERA >= 2 ? 1 : 0;
  const kit = v.kit ?? { weapon: 'club', armour: '', shield: '' };
  if (era === 0) {
    // Armour shows on the body: tunic, padded coat, mail or plate; the tabard is always the realm's colour.
    const body = kit.armour === 'plate' ? '#d0d4dc' : kit.armour === 'mail' ? '#6a6e76' : kit.armour === 'padded' ? '#8a6a48' : '#7a6a58';
    px(ctx, x, y + 4, 6, 4, body);
    px(ctx, x + 2, y + 4, 2, 4, color);
    if (kit.armour === 'plate') px(ctx, x, y + 4, 1, 1, '#f0f2f6');
  } else if (era === 1) {
    px(ctx, x, y + 4, 6, 4, '#b89868'); // buff coat
    px(ctx, x, y + 5, 6, 1, color); // sash in the realm's colour
  } else {
    px(ctx, x, y + 4, 6, 4, color); // coat in the realm's colour
    px(ctx, x + 1, y + 4, 1, 1, '#f0f0f0'); // white cross-belt
    px(ctx, x + 2, y + 5, 1, 1, '#f0f0f0');
    px(ctx, x + 3, y + 6, 1, 1, '#f0f0f0');
  }
  px(ctx, x, y + 6, 6, 1, '#3a2a1a'); // belt
  px(ctx, x + 1, y, 4, 4, look.skin); // face
  px(ctx, x + 2, y + 1, 1, 1, '#1a1410');
  px(ctx, x + 4, y + 1, 1, 1, '#1a1410');
  if (look.def?.tusks) px(ctx, x + 1, y + 3, 1, 1, '#f4efe0');
  if (era === 0) {
    px(ctx, x + 1, y - 1, 4, 2, '#a8aeb8'); // grey helmet: soldiers stand out from villagers
    px(ctx, x + 1, y - 2, 4, 1, '#c8ccd4');
    px(ctx, x + 3, y + 1, 1, 2, '#a8aeb8'); // nose guard
    // Shield on the left arm, weapon in the right hand: what the soldier actually carries.
    if (kit.shield === 'kite') {
      px(ctx, x - 3, y + 2, 4, 7, dark);
      px(ctx, x - 2, y + 3, 3, 5, color);
      px(ctx, x - 2, y + 3, 3, 1, '#a8aeb8');
      px(ctx, x - 1, y + 5, 1, 2, '#f0e8c0');
    } else if (kit.shield === 'buckler') {
      px(ctx, x - 3, y + 4, 3, 3, dark);
      px(ctx, x - 2, y + 4, 2, 3, '#9a6a3a');
    }
    const w = kit.weapon;
    if (w === 'spear') {
      px(ctx, x + 7, y - 4, 1, 14, '#c8b088');
      px(ctx, x + 7, y - 6, 1, 2, '#e8e8f0');
    } else if (w === 'sword') {
      px(ctx, x + 7, y - 1, 1, 7, '#e8e8f0');
      px(ctx, x + 6, y + 5, 3, 1, '#c8a040');
    } else if (w === 'axe') {
      px(ctx, x + 7, y - 1, 1, 9, '#8a5a30');
      px(ctx, x + 8, y - 1, 2, 3, '#c8ccd4');
    } else if (w === 'bow') {
      px(ctx, x + 7, y - 2, 1, 1, '#9a6a3a');
      px(ctx, x + 8, y - 1, 1, 8, '#9a6a3a');
      px(ctx, x + 7, y + 7, 1, 1, '#9a6a3a');
      px(ctx, x + 7, y - 1, 1, 8, 'rgba(240,240,220,0.6)');
    } else if (w === 'crossbow') {
      px(ctx, x + 6, y + 3, 4, 1, '#6a4a2a');
      px(ctx, x + 9, y + 1, 1, 5, '#a8aeb8');
    } else {
      px(ctx, x + 7, y + 1, 1, 6, '#7a5030'); // club
      px(ctx, x + 7, y, 2, 2, '#7a5030');
    }
  } else if (era === 1) {
    px(ctx, x - 1, y - 1, 8, 1, '#a8aeb8'); // broad steel hat, still grey
    px(ctx, x + 1, y - 3, 4, 2, '#c8ccd4');
    px(ctx, x + 7, y - 5, 1, 11, '#2e2e30'); // musket
    px(ctx, x + 7, y + 6, 1, 3, '#7a5030');
  } else {
    px(ctx, x + 1, y - 4, 4, 4, '#4a4e56'); // shako
    px(ctx, x + 1, y - 1, 4, 1, '#a8aeb8');
    px(ctx, x + 3, y - 6, 1, 2, color); // plume
    px(ctx, x + 7, y - 3, 1, 11, '#2a2a2c'); // rifle
    px(ctx, x + 7, y + 8, 1, 2, '#7a5030');
    px(ctx, x + 7, y - 6, 1, 3, '#e8e8f0'); // bayonet
  }
  // Rank: one gold pip per rank above recruit.
  for (let i = 0; i < (v.rank ?? 0); i++) px(ctx, x + 6 - i * 2, y + 9, 1, 1, '#f0d060');
  if (v.hp < 1) {
    px(ctx, x - 1, y - 5, 8, 1, '#000');
    px(ctx, x - 1, y - 5, Math.max(1, Math.round(8 * v.hp)), 1, v.hp < 0.3 ? DANGER : '#7cc46a');
  }
  ctx.globalAlpha = 1;
}

/** A camp occupant: the same beast as in a fight, small for young, big for a chief, lying down asleep. */
function drawOccupant(ctx: CanvasRenderingContext2D, kind: string, c: { id: number; role: string; x: number; y: number; state: string }, now: number) {
  const scale = c.role === 'young' ? 0.6 : c.role === 'chief' ? 1.25 : 1;
  const sleep = c.state === 'sleep';
  const fx = c.x * TILE + 8;
  const fy = c.y * TILE + 15;
  ctx.save();
  if (sleep) ctx.globalAlpha = 0.8;
  ctx.translate(fx, fy);
  ctx.scale(scale, sleep ? scale * 0.6 : scale);
  ctx.translate(-fx, -fy);
  drawMonster(ctx, { id: c.id, kind }, c, sleep ? 0 : now);
  ctx.restore();
  if (sleep && Math.floor(now / 40 + c.id) % 3 === 0) {
    ctx.fillStyle = 'rgba(230,230,255,0.8)';
    ctx.font = '6px monospace';
    ctx.fillText('z', fx + 4, fy - 12);
  }
}

/** Monsters: dark beasts with red eyes, each kind with its own shape. */
function drawMonster(ctx: CanvasRenderingContext2D, m: { id: number; kind: string }, at: { x: number; y: number }, now: number) {
  const slot = m.id % 6;
  const x = Math.round(at.x * TILE + 4 + ((slot * 5) % 9));
  const y = Math.round(at.y * TILE + 4 + ((slot * 3) % 7));
  const step = Math.floor(now / 3 + m.id) % 2;
  if (m.kind === 'trolls') {
    px(ctx, x - 1, y - 1, 7, 7, '#4a5a3a');
    px(ctx, x, y - 3, 4, 3, '#5a6a48');
    px(ctx, x + 1, y - 2, 1, 1, DANGER);
    px(ctx, x + 3, y - 2, 1, 1, DANGER);
    px(ctx, x - 2, y + 1, 1, 4, '#4a5a3a');
    px(ctx, x + 6, y + 1, 1, 4, '#4a5a3a');
    px(ctx, x, y + 6, 2, 2 - step, '#2a3020');
    px(ctx, x + 3, y + 6, 2, 1 + step, '#2a3020');
  } else if (m.kind === 'bandits') {
    // Bandit: hooded, cloaked, a knife out.
    px(ctx, x + 1, y - 3, 4, 3, '#3a3228');
    px(ctx, x + 2, y - 1, 2, 1, '#c89a70');
    px(ctx, x + 2, y - 1, 1, 1, DANGER);
    px(ctx, x, y, 6, 5, '#4a3e30');
    px(ctx, x + 1, y + 1, 4, 1, '#6a4a2a');
    px(ctx, x + 6, y + 1, 1, 3, '#c8ccd4');
    px(ctx, x + 1, y + 5, 1, 2 + step, '#2a2420');
    px(ctx, x + 4, y + 5, 1, 3 - step, '#2a2420');
  } else if (m.kind === 'drowners') {
    px(ctx, x + 1, y - 2, 3, 3, '#3a6a6a');
    px(ctx, x + 1, y - 1, 1, 1, DANGER);
    px(ctx, x + 3, y - 1, 1, 1, DANGER);
    px(ctx, x, y + 1, 5, 4, '#2a5050');
    px(ctx, x - 1, y + 2, 1, 3, '#2a5050');
    px(ctx, x + 5, y + 2, 1, 3, '#2a5050');
    px(ctx, x + 1, y + 5, 1, 2 + step, '#1a3838');
    px(ctx, x + 3, y + 5, 1, 3 - step, '#1a3838');
  } else {
    // Wolf: long low body, four legs, tail.
    px(ctx, x - 1, y + 1, 7, 3, '#4a4038');
    px(ctx, x + 5, y - 1, 3, 3, '#4a4038');
    px(ctx, x + 7, y, 1, 1, '#000');
    px(ctx, x + 6, y - 1, 1, 1, DANGER);
    px(ctx, x - 2, y, 1, 2, '#4a4038');
    px(ctx, x, y + 4, 1, 2 - step, '#2a2420');
    px(ctx, x + 2, y + 4, 1, 1 + step, '#2a2420');
    px(ctx, x + 4, y + 4, 1, 2 - step, '#2a2420');
  }
}
