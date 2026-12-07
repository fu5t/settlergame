// Drawing the world on a canvas with placeholder pixel art.
import { Terrain, type Building, type Den, type Hamlet, type Fight, type Monster, type Snapshot, type Squad, type TerrainCode, type Tile, type VillagerView } from '@game/shared';

export const TILE = 16;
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

/** The town hall as it grows: a timber hall, a stone town hall with a bell tower, a keep. Bigger than one tile. */
function drawHall(ctx: CanvasRenderingContext2D, ox: number, oy: number, level: number, color: string) {
  const stone = level >= 3;
  const wall = stone ? '#a8a294' : '#c9a878';
  const wallDark = stone ? '#7e786c' : '#a08458';
  const roof = level >= 4 ? '#4a4e5a' : stone ? '#6a3a2a' : '#8a5a2a';
  if (level >= 4) {
    // Keep: a square stone tower with battlements and two side walls.
    px(ctx, ox - 6, oy + 6, 28, 10, wallDark);
    for (let i = 0; i < 7; i++) px(ctx, ox - 6 + i * 4, oy + 4, 2, 2, wallDark);
    px(ctx, ox + 1, oy - 8, 14, 24, wall);
    for (let i = 0; i < 4; i++) px(ctx, ox + 1 + i * 4, oy - 10, 2, 2, wall);
    px(ctx, ox + 6, oy + 9, 4, 7, '#2a1a10');
    px(ctx, ox + 4, oy - 3, 2, 3, '#1a1a22');
    px(ctx, ox + 10, oy - 3, 2, 3, '#1a1a22');
    px(ctx, ox + 14, oy - 8, 1, 24, wallDark);
    px(ctx, ox + 7, oy - 18, 1, 8, '#2a2a2a');
    px(ctx, ox + 8, oy - 18, 6, 4, color);
    return;
  }
  // Hall body, wider than a tile.
  px(ctx, ox - 4, oy + 5, 24, 11, wall);
  px(ctx, ox - 4, oy + 14, 24, 2, wallDark);
  for (let i = 0; i < 5; i++) px(ctx, ox - 2 + i * 5, oy + 8, 2, 3, '#2a2018');
  px(ctx, ox + 6, oy + 10, 4, 6, '#4a2f1a');
  // Roof.
  px(ctx, ox - 6, oy + 3, 28, 3, roof);
  px(ctx, ox - 4, oy + 1, 24, 2, roof);
  px(ctx, ox - 2, oy - 1, 20, 2, roof);
  px(ctx, ox - 6, oy + 3, 28, 1, 'rgba(255,255,255,0.15)');
  if (stone) {
    // Bell tower.
    px(ctx, ox + 5, oy - 10, 6, 10, wall);
    px(ctx, ox + 7, oy - 7, 2, 3, '#2a2018');
    px(ctx, ox + 4, oy - 13, 8, 3, roof);
    px(ctx, ox + 7, oy - 16, 2, 3, roof);
  }
  px(ctx, ox + 18, oy - 6, 1, 9, '#2a2a2a');
  px(ctx, ox + 19, oy - 6, 5, 3, color);
}

function drawBuildingSprite(ctx: CanvasRenderingContext2D, b: Building, ox: number, oy: number, color: string, hall = 1) {
  if (b.type === 'hut' && hall >= 2) return drawHall(ctx, ox, oy, hall, color);
  switch (b.type) {
    default:
      px(ctx, ox + 2, oy + 2, 12, 12, '#8a7a6a');
      px(ctx, ox + 1, oy + 1, 3, 2, color);
      break;
    case 'hut':
    case 'house': {
      const roof = b.type === 'hut' ? '#8a5a2a' : '#a8432f';
      px(ctx, ox + 3, oy + 8, 10, 7, '#c9a878');
      px(ctx, ox + 7, oy + 11, 3, 4, '#4a2f1a');
      px(ctx, ox + 2, oy + 6, 12, 2, roof);
      px(ctx, ox + 3, oy + 4, 10, 2, roof);
      px(ctx, ox + 5, oy + 2, 6, 2, roof);
      px(ctx, ox + 7, oy + 1, 2, 1, roof);
      // Realm flag
      px(ctx, ox + 12, oy, 1, 5, '#2a2a2a');
      px(ctx, ox + 13, oy, 3, 2, color);
      break;
    }
    case 'farm':
      px(ctx, ox + 1, oy + 1, 14, 14, '#7a5a32');
      for (let r = 0; r < 4; r++) px(ctx, ox + 2, oy + 2 + r * 3 + 1, 12, 2, r % 2 ? '#d8c04a' : '#9ab84a');
      px(ctx, ox + 1, oy + 1, 3, 2, color);
      break;
    case 'woodcutter':
      px(ctx, ox + 2, oy + 4, 7, 6, '#8a6a42');
      px(ctx, ox + 1, oy + 2, 9, 2, '#5a3a22');
      for (let i = 0; i < 3; i++) px(ctx, ox + 9, oy + 9 + i * 2, 6, 2, i % 2 ? '#a87a4a' : '#7a5230');
      px(ctx, ox + 9, oy + 9, 1, 6, '#d8b080');
      px(ctx, ox + 1, oy + 1, 3, 2, color);
      break;
    case 'fishinghut':
      px(ctx, ox + 2, oy + 5, 9, 7, '#8a6a42');
      px(ctx, ox + 1, oy + 3, 11, 2, '#5a3a22');
      px(ctx, ox + 11, oy + 9, 4, 1, '#c8b080');
      px(ctx, ox + 14, oy + 10, 1, 4, '#c8b080');
      px(ctx, ox + 4, oy + 12, 5, 2, '#7ab8d8');
      px(ctx, ox + 1, oy + 1, 3, 2, color);
      break;
    case 'mine':
      px(ctx, ox + 1, oy + 4, 14, 11, '#6e6a62');
      px(ctx, ox + 5, oy + 7, 6, 8, '#1a1612');
      px(ctx, ox + 4, oy + 6, 8, 1, '#8a6a42');
      px(ctx, ox + 4, oy + 6, 1, 9, '#8a6a42');
      px(ctx, ox + 11, oy + 6, 1, 9, '#8a6a42');
      px(ctx, ox + 12, oy + 12, 3, 2, '#8a6a5a');
      px(ctx, ox + 1, oy + 1, 3, 2, color);
      break;
    case 'mill':
      px(ctx, ox + 4, oy + 6, 8, 9, '#d8c8a8');
      px(ctx, ox + 3, oy + 4, 10, 2, '#8a5a2a');
      px(ctx, ox + 7, oy + 0, 2, 9, '#5a3a22');
      px(ctx, ox + 2, oy + 4, 12, 1, '#5a3a22');
      px(ctx, ox + 7, oy + 11, 2, 4, '#4a2f1a');
      px(ctx, ox + 1, oy + 1, 3, 2, color);
      break;
    case 'bakery':
      px(ctx, ox + 2, oy + 6, 12, 9, '#c9a878');
      px(ctx, ox + 1, oy + 4, 14, 2, '#a8432f');
      px(ctx, ox + 11, oy + 1, 2, 4, '#6e6a62');
      px(ctx, ox + 5, oy + 9, 6, 4, '#2a1a10');
      px(ctx, ox + 6, oy + 10, 4, 2, '#e08a30');
      px(ctx, ox + 1, oy + 1, 3, 2, color);
      break;
    case 'sawmill':
      px(ctx, ox + 1, oy + 5, 10, 8, '#8a6a42');
      px(ctx, ox + 0, oy + 3, 12, 2, '#5a3a22');
      for (let i = 0; i < 3; i++) px(ctx, ox + 11, oy + 7 + i * 3, 5, 2, '#d8a868');
      px(ctx, ox + 4, oy + 8, 4, 4, '#c9cbcf');
      px(ctx, ox + 1, oy + 1, 3, 2, color);
      break;
    case 'smelter':
      px(ctx, ox + 3, oy + 5, 10, 10, '#6e6a62');
      px(ctx, ox + 5, oy + 1, 4, 4, '#55524b');
      px(ctx, ox + 6, oy + 9, 4, 4, '#e0602a');
      px(ctx, ox + 7, oy + 10, 2, 2, '#f0c040');
      px(ctx, ox + 1, oy + 1, 3, 2, color);
      break;
    case 'smithy':
      px(ctx, ox + 2, oy + 5, 12, 10, '#7a6a5a');
      px(ctx, ox + 1, oy + 3, 14, 2, '#3d3b36');
      px(ctx, ox + 5, oy + 10, 6, 2, '#b8c8d8');
      px(ctx, ox + 7, oy + 12, 2, 3, '#3d3b36');
      px(ctx, ox + 12, oy + 1, 2, 3, '#55524b');
      px(ctx, ox + 1, oy + 1, 3, 2, color);
      break;
    case 'storehouse':
      px(ctx, ox + 1, oy + 5, 14, 10, '#9a7a4a');
      px(ctx, ox + 0, oy + 3, 16, 2, '#6a4a2a');
      px(ctx, ox + 5, oy + 9, 6, 6, '#4a2f1a');
      px(ctx, ox + 5, oy + 11, 6, 1, '#9a7a4a');
      px(ctx, ox + 1, oy + 1, 3, 2, color);
      break;
    case 'granary':
      px(ctx, ox + 3, oy + 4, 10, 11, '#d8c088');
      px(ctx, ox + 4, oy + 1, 8, 3, '#8a5a2a');
      px(ctx, ox + 3, oy + 8, 10, 1, '#b89858');
      px(ctx, ox + 3, oy + 12, 10, 1, '#b89858');
      px(ctx, ox + 7, oy + 12, 2, 3, '#4a2f1a');
      px(ctx, ox + 1, oy + 1, 3, 2, color);
      break;
    case 'market':
      px(ctx, ox + 1, oy + 4, 14, 3, '#c04040');
      for (let i = 0; i < 4; i++) px(ctx, ox + 1 + i * 4, oy + 4, 2, 3, '#f0e8d0');
      px(ctx, ox + 2, oy + 7, 1, 8, '#5a3a22');
      px(ctx, ox + 13, oy + 7, 1, 8, '#5a3a22');
      px(ctx, ox + 3, oy + 10, 10, 2, '#8a6a42');
      px(ctx, ox + 4, oy + 9, 2, 1, '#e8c547');
      px(ctx, ox + 8, oy + 9, 2, 1, '#c0406a');
      px(ctx, ox + 1, oy + 1, 3, 2, color);
      break;
    case 'healer':
      px(ctx, ox + 3, oy + 7, 10, 8, '#d8d0b8');
      px(ctx, ox + 2, oy + 5, 12, 2, '#5a7a4a');
      px(ctx, ox + 4, oy + 3, 8, 2, '#5a7a4a');
      px(ctx, ox + 7, oy + 9, 2, 5, '#c04040');
      px(ctx, ox + 5, oy + 11, 6, 2, '#c04040');
      px(ctx, ox + 1, oy + 1, 3, 2, color);
      break;
    case 'well':
      px(ctx, ox + 4, oy + 8, 8, 6, '#8a857b');
      px(ctx, ox + 5, oy + 9, 6, 3, '#2a4a6a');
      px(ctx, ox + 4, oy + 3, 1, 5, '#5a3a22');
      px(ctx, ox + 11, oy + 3, 1, 5, '#5a3a22');
      px(ctx, ox + 3, oy + 2, 10, 2, '#8a5a2a');
      px(ctx, ox + 1, oy + 1, 3, 2, color);
      break;
    case 'watchtower':
      px(ctx, ox + 5, oy + 5, 6, 10, '#7a5a3a');
      px(ctx, ox + 6, oy + 7, 1, 8, '#5a3a22');
      px(ctx, ox + 9, oy + 7, 1, 8, '#5a3a22');
      px(ctx, ox + 3, oy + 2, 10, 3, '#9a7a52');
      px(ctx, ox + 4, oy + 1, 2, 1, '#9a7a52');
      px(ctx, ox + 10, oy + 1, 2, 1, '#9a7a52');
      px(ctx, ox + 12, oy, 1, 4, '#2a2a2a');
      px(ctx, ox + 13, oy, 3, 2, color);
      break;
    case 'quarry':
      px(ctx, ox + 1, oy + 3, 14, 11, '#55524b');
      px(ctx, ox + 3, oy + 5, 10, 7, '#3d3b36');
      px(ctx, ox + 4, oy + 7, 4, 3, '#a59f93');
      px(ctx, ox + 9, oy + 8, 3, 2, '#8a857b');
      px(ctx, ox + 1, oy + 1, 3, 2, color);
      break;
  }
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
}

export interface DrawOptions {
  colorOf: (realmId: number) => string;
  /** Game ticks since the snapshot arrived (for smooth movement). */
  sinceTicks: number;
  villagerTicksPerTile: number;
  squadTicksPerTile: number;
  monsterTicksPerTile: number;
  ticksPerDay: number;
  ghost: Ghost | null;
  myRealmId: number;
  selectedSquad: number | null;
  selectedDen: number | null;
  selectedHamlet: number | null;
  selectedBuilding: number | null;
  /** A "look here" marker after Locate, until this time (performance.now()). */
  flash: { x: number; y: number; until: number } | null;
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

  const halls = new Map(snap.realms.map((r) => [r.id, r.hall ?? 1]));
  for (const b of snap.buildings) {
    const ox = b.x * TILE;
    const oy = b.y * TILE;
    const color = colorOf(b.realmId);
    if (b.built) {
      // A soft shadow to the lower right gives buildings some depth.
      ctx.fillStyle = 'rgba(10,16,6,0.28)';
      ctx.fillRect(ox + 3, oy + 13, 14, 4);
      drawBuildingSprite(ctx, b, ox, oy, color, halls.get(b.realmId));
      // Upgraded workplaces: one gold pip per level above 1.
      for (let l = 1; l < (b.level ?? 1); l++) {
        px(ctx, ox + 1 + (l - 1) * 4, oy + 12, 3, 3, '#1a1406');
        px(ctx, ox + 1 + (l - 1) * 4, oy + 12, 2, 2, '#f0c850');
      }
    } else {
      ctx.globalAlpha = 0.45;
      drawBuildingSprite(ctx, b, ox, oy, color);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = color;
      ctx.setLineDash([2, 2]);
      ctx.strokeRect(ox + 0.5, oy + 0.5, TILE - 1, TILE - 1);
      ctx.setLineDash([]);
      const p = b.workNeeded > 0 ? b.workDone / b.workNeeded : 0;
      px(ctx, ox + 1, oy + TILE - 3, TILE - 2, 2, '#000000aa');
      px(ctx, ox + 1, oy + TILE - 3, Math.round((TILE - 2) * p), 2, '#7cc46a');
      if (b.damaged) {
        // Scorch marks and a red cross: needs repair.
        px(ctx, ox + 3, oy + 4, 3, 2, '#1a1a1a');
        px(ctx, ox + 9, oy + 7, 4, 2, '#1a1a1a');
        for (let i = 0; i < 5; i++) {
          px(ctx, ox + 1 + i, oy + 1 + i, 1, 1, '#e06a5a');
          px(ctx, ox + 5 - i, oy + 1 + i, 1, 1, '#e06a5a');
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

  // Neighbour villages around yours: a few small houses with a flag (grey free, gold trading, your colour once yours).
  const mine = snap.realms.find((r) => r.id === myRealmId);
  for (const h of mine?.hamlets ?? []) drawHamlet(ctx, h, h.status === 'yours' ? o.colorOf(myRealmId) : h.status === 'pact' ? '#e8c252' : '#9a9a9a', h.id === o.selectedHamlet);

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
    const c = b.realmId === myRealmId ? STATUS_COLORS[b.status] : undefined;
    if (!c) continue;
    px(ctx, b.x * TILE + 12, b.y * TILE + 1, 3, 3, '#000000');
    px(ctx, b.x * TILE + 12, b.y * TILE + 1, 2, 2, c);
  }

  const selB = o.selectedBuilding === null ? undefined : snap.buildings.find((b) => b.id === o.selectedBuilding);
  if (selB) selectionRing(ctx, selB.x * TILE + 8, selB.y * TILE + 9, 11);

  // Squads: where each one is right now, a ring in the realm's colour and a banner.
  const squadAt = new Map<number, { x: number; y: number }>();
  for (const realm of snap.realms) {
    for (const sq of realm.squads ?? []) {
      const at = sq.state === 'marching' ? along(sq.x, sq.y, sq.path, sq.moveTicks, ticksSinceSnapshot, o.squadTicksPerTile) : { x: sq.x, y: sq.y };
      squadAt.set(sq.id, at);
      const mine = realm.id === myRealmId;
      if (mine && sq.id === o.selectedSquad) drawOrder(ctx, sq, at);
      drawSquadBase(ctx, sq, at, colorOf(realm.id), mine && sq.id === o.selectedSquad);
    }
  }

  // Villagers, smoothly walking along their next few tiles. Soldiers stand with their squad.
  const sorted = [...snap.villagers].sort((a, b) => a.y - b.y);
  for (const v of sorted) {
    const sq = v.squadId !== null ? squadAt.get(v.squadId) : undefined;
    drawVillager(ctx, v, colorOf(v.realmId), ticksSinceSnapshot, ticksPerTile, v.realmId === myRealmId, sq && v.hp >= 0.3 ? sq : undefined);
  }

  // Monsters walking in from their den.
  for (const m of snap.monsters ?? []) {
    const at = m.state === 'fighting' ? { x: m.x, y: m.y } : along(m.x, m.y, m.path, m.moveTicks, ticksSinceSnapshot, o.monsterTicksPerTile);
    drawMonster(ctx, m, at, now);
  }
  // One red danger sign over each raiding band.
  const bands = new Set<number>();
  for (const m of snap.monsters ?? []) {
    if (bands.has(m.raidId) || m.realmId !== myRealmId) continue;
    bands.add(m.raidId);
    const at = m.state === 'fighting' ? { x: m.x, y: m.y } : along(m.x, m.y, m.path, m.moveTicks, ticksSinceSnapshot, o.monsterTicksPerTile);
    drawDanger(ctx, at.x * TILE + 8, at.y * TILE - 6, 0.8);
  }

  // Fights: crossed swords and two health bars that run down over the fight.
  for (const f of snap.fights ?? []) drawFight(ctx, f, now, colorOf(f.realmId));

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

  if (ghost) {
    ctx.fillStyle = ghost.ok ? '#7cc46a55' : '#e06a5a55';
    ctx.fillRect(ghost.x * TILE, ghost.y * TILE, TILE, TILE);
    ctx.strokeStyle = ghost.ok ? '#7cc46a' : '#e06a5a';
    ctx.lineWidth = 1;
    ctx.strokeRect(ghost.x * TILE + 0.5, ghost.y * TILE + 0.5, TILE - 1, TILE - 1);
  }
  ctx.restore();

  // Realm names above huts (drawn unscaled so text stays crisp).
  ctx.font = '11px ui-monospace, Menlo, Consolas, monospace';
  ctx.textAlign = 'center';
  for (const realm of snap.realms) {
    const hut = snap.buildings.find((b) => b.id === realm.hutId);
    if (!hut) continue;
    const sx = (hut.x * TILE + 8 - cam.x) * cam.zoom;
    const sy = (hut.y * TILE - cam.y) * cam.zoom - 6;
    ctx.fillStyle = '#000000aa';
    const w = ctx.measureText(realm.name).width + 8;
    ctx.fillRect(sx - w / 2, sy - 12, w, 15);
    ctx.fillStyle = colorOf(realm.id);
    ctx.fillText(realm.name, sx, sy);
  }
}

/** How each people looks (set from the game config on joining). */
export interface LookDef { skin: string[]; hair: string[]; height: number; build: number; ears: string; tusks: boolean; beard: number }
let LOOKS: Record<string, LookDef> = {};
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

function drawVillager(ctx: CanvasRenderingContext2D, v: VillagerView, color: string, sinceTicks: number, ticksPerTile: number, mine: boolean, squadAt?: { x: number; y: number }) {
  if (v.role === 'guard') return drawSoldier(ctx, v, color, squadAt);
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
  if (v.carrying) {
    px(ctx, x - 3 - wide, y + 3, 3, 4, '#2a1e14');
    px(ctx, x - 3 - wide, y + 3, 2, 3, RESOURCE_COLORS[v.carrying] ?? '#ffffff');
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

function drawSoldier(ctx: CanvasRenderingContext2D, v: VillagerView, color: string, squadAt?: { x: number; y: number }) {
  const base = squadAt ?? { x: v.x, y: v.y };
  // Five places around the squad's tile, so a squad reads as a group.
  const slot = v.id % 5;
  const offs = [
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
  px(ctx, x, y + 4, 6, 4, '#6a6e76'); // mail
  px(ctx, x + 2, y + 4, 2, 4, color); // tabard in the realm's colour
  px(ctx, x, y + 6, 6, 1, '#3a2a1a'); // belt
  px(ctx, x + 1, y, 4, 4, look.skin); // face
  px(ctx, x + 1, y - 1, 4, 2, '#a8aeb8'); // grey helmet: soldiers stand out from villagers
  px(ctx, x + 1, y - 2, 4, 1, '#c8ccd4');
  px(ctx, x + 3, y + 1, 1, 2, '#a8aeb8'); // nose guard
  px(ctx, x + 2, y + 1, 1, 1, '#1a1410');
  px(ctx, x + 4, y + 1, 1, 1, '#1a1410');
  if (look.def?.tusks) px(ctx, x + 1, y + 3, 1, 1, '#f4efe0');
  // Shield on the left arm, spear in the right hand.
  px(ctx, x - 3, y + 3, 4, 5, dark);
  px(ctx, x - 2, y + 4, 3, 4, color);
  px(ctx, x - 1, y + 5, 1, 2, '#f0e8c0');
  px(ctx, x + 7, y - 4, 1, 14, '#c8b088');
  px(ctx, x + 7, y - 6, 1, 2, '#e8e8f0');
  if (v.hp < 1) {
    px(ctx, x - 1, y - 5, 8, 1, '#000');
    px(ctx, x - 1, y - 5, Math.max(1, Math.round(8 * v.hp)), 1, v.hp < 0.3 ? DANGER : '#7cc46a');
  }
  ctx.globalAlpha = 1;
}

/** Monsters: dark beasts with red eyes, each kind with its own shape. */
function drawMonster(ctx: CanvasRenderingContext2D, m: Monster, at: { x: number; y: number }, now: number) {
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

function drawFight(ctx: CanvasRenderingContext2D, f: Fight, now: number, color: string) {
  const t = Math.max(0, Math.min(1, (now - f.start) / Math.max(1, f.end - f.start)));
  const cx = f.x * TILE + 8;
  const cy = f.y * TILE - 2;
  // Crossed swords, flashing.
  if (Math.floor(now / 4) % 2 === 0) {
    ctx.strokeStyle = '#e8e8f0';
    ctx.beginPath();
    ctx.moveTo(cx - 4, cy - 4);
    ctx.lineTo(cx + 4, cy + 4);
    ctx.moveTo(cx + 4, cy - 4);
    ctx.lineTo(cx - 4, cy + 4);
    ctx.stroke();
  }
  const hp = (a: [number, number]) => a[0] + (a[1] - a[0]) * t;
  // In a den fight the squad attacks; in a raid the monsters do.
  const mine = f.kind === 'den' ? hp(f.attacker) : hp(f.defender);
  const theirs = f.kind === 'den' ? hp(f.defender) : hp(f.attacker);
  px(ctx, cx - 10, cy - 11, 20, 2, '#000');
  px(ctx, cx - 10, cy - 11, Math.round(20 * theirs), 2, DANGER);
  px(ctx, cx - 10, cy - 8, 20, 2, '#000');
  px(ctx, cx - 10, cy - 8, Math.round(20 * mine), 2, color);
}
