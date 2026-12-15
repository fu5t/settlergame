// The village ground: painted once as pixel art on the square tile grid, then laid out as isometric
// diamonds (pixel by pixel, no smoothing), with trees and the map's earth edge drawn upright on top.
import { Terrain, type TerrainCode } from '@game/shared';
import { HH, HW, iso, unIso } from './iso';
import { drawPine, PINE_COUNT, PINE_REACH, pinesReady, whenPinesLoaded } from './treeArt';

const TILE = 16;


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
const FLOOR = ['#3c6a30', '#355f2c', '#2e5427'];
const STONE = ['#8f897a', '#7d7767', '#6a6455'];
const FLOWERS = ['#e8d86a', '#e89ac8', '#f0f0e8', '#a8b8f0'];

/** Paint the ground once on the square grid (1 tile = 16 px). Own pixel art. Trees come later, upright. */
function paintFlat(width: number, height: number, terrain: TerrainCode[]): HTMLCanvasElement {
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
  // How much of kind `k` is around a point, among land tiles only (bilinear on tile centres): 0 to 1.
  const blend = (gx: number, gy: number, k: TerrainCode) => {
    const x0 = Math.floor(gx);
    const y0 = Math.floor(gy);
    let sum = 0;
    let tot = 0;
    for (let j = 0; j < 2; j++)
      for (let i = 0; i < 2; i++) {
        const t = at(x0 + i, y0 + j);
        if (t === Terrain.Water) continue;
        const wt = (i ? gx - x0 : 1 - (gx - x0)) * (j ? gy - y0 : 1 - (gy - y0));
        tot += wt;
        if (t === k) sum += wt;
      }
    return tot > 0 ? sum / tot : 0;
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
          const gx = (ox + x + 1) / TILE - 0.5;
          const gy = (oy + y + 1) / TILE - 0.5;
          const jit = (hash(ox + x, oy + y, 41) - 0.5) * 0.35 + (noise(ox + x, oy + y, 12, 6) - 0.5) * 0.3;
          const n = noise(ox + x, oy + y, 40, 1) * 0.7 + noise(ox + x, oy + y, 9, 2) * 0.3;
          let c = n < 0.42 ? GRASS[0]! : n < 0.62 ? GRASS[1]! : GRASS[2]!;
          if (blend(gx, gy, Terrain.Forest) + jit > 0.5) c = n < 0.45 ? FLOOR[0]! : n < 0.7 ? FLOOR[1]! : FLOOR[2]!;
          if (blend(gx, gy, Terrain.Rock) + jit > 0.5) {
            const m = noise(ox + x, oy + y, 6, 8);
            c = m > 0.74 ? '#62804a' : n < 0.4 ? STONE[2]! : n < 0.64 ? STONE[1]! : STONE[0]!;
          }
          px(ctx, ox + x, oy + y, 2, 2, c);
        }
      // Grass tufts and the odd flower.
      for (let i = 0; i < (t === Terrain.Rock ? 1 : 5); i++) {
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
        // A few small mossy stones in the middle of the rocky ground, lit from the top left.
        const inner = [at(tx - 1, ty), at(tx + 1, ty), at(tx, ty - 1), at(tx, ty + 1)].filter((n) => n === Terrain.Rock).length;
        for (let i = 0; i < 2; i++) {
          if (inner < 3 || hash(tx, ty, i + 600) < 0.4) continue;
          const rx = ox + 3 + Math.floor(hash(tx, ty, i + 300) * 7);
          const ry = oy + 3 + Math.floor(hash(tx, ty, i + 400) * 7);
          const w = 3 + Math.floor(hash(tx, ty, i + 500) * 2);
          px(ctx, rx + 1, ry + 3, w, 1, 'rgba(30,28,22,0.4)');
          px(ctx, rx, ry, w, 3, '#9a9482');
          px(ctx, rx, ry, w - 1, 1, '#bdb6a2');
          px(ctx, rx + w - 1, ry + 1, 1, 2, '#6c6656');
          if (hash(tx, ty, i + 700) < 0.5) px(ctx, rx + 1, ry, 1, 1, '#6f8c52');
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
  return canvas;
}

/** A winter (snow) or autumn version of the terrain, painted once from the summer one. */
export function tintTerrain(base: HTMLCanvasElement, season: 'autumn' | 'winter'): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = base.width;
  c.height = base.height;
  ORIGIN.set(c, terrainOrigin(base));
  const g = c.getContext('2d')!;
  tint(g, base, season);
  // The base gets its trees once the pine art loads: tint again then.
  if (!pinesReady()) whenPinesLoaded(() => tint(g, base, season));
  return c;
}

function tint(g: CanvasRenderingContext2D, base: HTMLCanvasElement, season: 'autumn' | 'winter'): void {
  const c = g.canvas;
  g.clearRect(0, 0, c.width, c.height);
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
}

/** Room above the map's top corner for trees, and below its bottom edge for the earth bank. */
const TOP = Math.max(24, PINE_REACH);
const BANK = 8;

/** Where each iso terrain canvas sits in iso pixels (its top-left corner). */
const ORIGIN = new WeakMap<HTMLCanvasElement, { x: number; y: number }>();

/** The iso pixel where a terrain canvas from paintTerrain or tintTerrain must be drawn. */
export function terrainOrigin(c: HTMLCanvasElement): { x: number; y: number } {
  return ORIGIN.get(c) ?? { x: 0, y: 0 };
}

/**
 * Paint the whole terrain once as isometric diamonds (32x16 px a tile). The ground is painted on the square
 * grid and copied across pixel by pixel; trees stand upright on top, back to front; the map ends in an earth bank.
 */
export function paintTerrain(width: number, height: number, terrain: TerrainCode[]): HTMLCanvasElement {
  const flat = paintFlat(width, height, terrain);
  const fw = flat.width;
  const fh = flat.height;
  const src = flat.getContext('2d')!.getImageData(0, 0, fw, fh).data;
  const ox = -height * HW;
  const oy = -TOP;
  const c = document.createElement('canvas');
  c.width = (width + height) * HW;
  c.height = (width + height) * HH + TOP + BANK;
  ORIGIN.set(c, { x: ox, y: oy });
  const g = c.getContext('2d')!;
  const img = g.createImageData(c.width, c.height);
  const d = img.data;
  // Ground: each iso pixel takes the colour of the square-map pixel under it.
  const bottom = new Int32Array(c.width).fill(-1);
  for (let py = 0; py < c.height; py++) {
    for (let pxi = 0; pxi < c.width; pxi++) {
      const t = unIso(pxi + ox + 0.5, py + oy + 0.5);
      const u = t.x + 0.5;
      const v = t.y + 0.5;
      if (u < 0 || v < 0 || u >= width || v >= height) continue;
      const sx = Math.min(fw - 1, Math.floor(u * TILE));
      const sy = Math.min(fh - 1, Math.floor(v * TILE));
      const si = (sy * fw + sx) * 4;
      const di = (py * c.width + pxi) * 4;
      d[di] = src[si]!;
      d[di + 1] = src[si + 1]!;
      d[di + 2] = src[si + 2]!;
      d[di + 3] = 255;
      bottom[pxi] = py;
    }
  }
  // The earth bank under the map's two lower edges: lit on the left face, in shade on the right.
  const mid = -ox;
  for (let pxi = 0; pxi < c.width; pxi++) {
    const b = bottom[pxi]!;
    if (b < 0) continue;
    const top = (b * c.width + pxi) * 4;
    const sea = d[top + 2]! > d[top]! + 30;
    for (let k = 1; k <= BANK && b + k < c.height; k++) {
      const di = ((b + k) * c.width + pxi) * 4;
      const left = pxi < mid;
      const [r, gr, bl] = sea ? (left ? [40, 92, 130] : [28, 68, 100]) : k <= 2 ? (left ? [104, 78, 48] : [82, 60, 38]) : left ? (k % 3 === 0 ? [92, 66, 42] : [118, 88, 56]) : k % 3 === 0 ? [62, 44, 28] : [84, 62, 40];
      d[di] = r!;
      d[di + 1] = gr!;
      d[di + 2] = bl!;
      d[di + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  // Trees go on once the owner's pine art has loaded (the same canvas, so callers need do nothing).
  whenPinesLoaded(() => {
    g.save();
    g.translate(-ox, -oy);
    drawTrees(g, width, height, terrain);
    g.restore();
  });
  return c;
}

/**
 * Trees, upright, from the back of the map to the front so nearer ones overlap farther ones. A 2 x 2 block
 * with at least 3 forest tiles gets one of the owner's pine pictures; other forest tiles get stand-in trees.
 */
function drawTrees(g: CanvasRenderingContext2D, width: number, height: number, terrain: TerrainCode[]): void {
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= width || y >= height ? Terrain.Water : terrain[y * width + x]);
  const forest = (x: number, y: number) => at(x, y) === Terrain.Forest;
  const items: { k: number; draw: () => void }[] = [];
  const art = pinesReady();
  for (let by = 0; by < height; by += 2) {
    for (let bx = 0; bx < width; bx += 2) {
      const cells = [[bx, by], [bx + 1, by], [bx, by + 1], [bx + 1, by + 1]] as const;
      const n = cells.filter(([x, y]) => forest(x, y)).length;
      if (n === 0) continue;
      if (art && n >= 3) {
        const p = iso(bx + 0.5, by + 0.5);
        const pick = Math.floor(hash(bx, by, 7) * PINE_COUNT);
        items.push({ k: bx + by + 1, draw: () => drawPine(g, pick, p.x, p.y) });
        continue;
      }
      for (const [tx, ty] of cells) if (forest(tx, ty)) items.push({ k: tx + ty, draw: () => standInTrees(g, tx, ty) });
    }
  }
  // Undergrowth where the forest meets the grass: bushes and the odd sapling, so the edge is ragged.
  for (let ty = 0; ty < height; ty++)
    for (let tx = 0; tx < width; tx++) {
      if (at(tx, ty) !== Terrain.Grass) continue;
      const near = forest(tx - 1, ty) || forest(tx + 1, ty) || forest(tx, ty - 1) || forest(tx, ty + 1);
      if (!near || hash(tx, ty, 900) > 0.55) continue;
      const a = 0.2 + hash(tx, ty, 901) * 0.6;
      const b = 0.2 + hash(tx, ty, 902) * 0.6;
      const p = iso(tx - 0.5 + a, ty - 0.5 + b);
      const sapling = hash(tx, ty, 903) < 0.25;
      items.push({ k: tx + ty + a + b - 1, draw: () => (sapling ? drawTree(g, Math.round(p.x) - 4, Math.round(p.y) - 11, false) : drawBush(g, Math.round(p.x), Math.round(p.y), hash(tx, ty, 904) < 0.5)) });
    }
  items.sort((a, b) => a.k - b.k);
  for (const it of items) it.draw();
}

/** Two or three stand-in trees spread over one forest tile. */
function standInTrees(g: CanvasRenderingContext2D, tx: number, ty: number): void {
  const n = 2 + Math.floor(hash(tx, ty, 5) * 2);
  const spots: { a: number; b: number; i: number }[] = [];
  for (let i = 0; i < n; i++) spots.push({ a: 0.15 + hash(tx, ty, i + 100) * 0.7, b: 0.15 + hash(tx, ty, i + 200) * 0.7, i });
  spots.sort((p, q) => p.a + p.b - (q.a + q.b));
  const leafy = noise(tx * TILE, ty * TILE, 60, 9) > 0.55;
  for (const sp of spots) {
    const p = iso(tx - 0.5 + sp.a, ty - 0.5 + sp.b);
    drawTree(g, Math.round(p.x) - 4, Math.round(p.y) - 11, leafy);
  }
}

/** One stand-in tree, its trunk foot at (cx + 4, cy + 11). */
function drawTree(ctx: CanvasRenderingContext2D, cx: number, cy: number, leafy: boolean): void {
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

/** A low bush (or a fern clump) with its foot at (x, y). */
function drawBush(ctx: CanvasRenderingContext2D, x: number, y: number, fern: boolean): void {
  ctx.fillStyle = 'rgba(16,32,12,0.3)';
  ctx.fillRect(x - 3, y, 7, 1);
  if (fern) {
    px(ctx, x - 3, y - 2, 1, 2, '#3f7a34');
    px(ctx, x - 1, y - 4, 1, 4, '#4a8a3a');
    px(ctx, x + 1, y - 3, 1, 3, '#3f7a34');
    px(ctx, x + 3, y - 2, 1, 2, '#4a8a3a');
    return;
  }
  px(ctx, x - 3, y - 3, 7, 3, '#2f6a2a');
  px(ctx, x - 2, y - 4, 5, 1, '#2f6a2a');
  px(ctx, x - 2, y - 4, 2, 1, '#4a8a3a');
  px(ctx, x - 3, y - 3, 2, 1, '#4a8a3a');
  px(ctx, x + 2, y - 1, 2, 1, '#245222');
}
