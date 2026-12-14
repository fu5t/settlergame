// The world map: provinces painted cell by cell, with borders, map modes and
// markers. Painted once per map mode into an offscreen picture, then drawn
// with the camera (like the village map).
import type { GrandWorld, Province } from '@game/shared';
import { devOf, type GrandConfig } from '@game/sim';

export type MapMode = 'political' | 'terrain' | 'peoples' | 'faith' | 'magic' | 'development' | 'unrest';

export const MAP_MODES: { id: MapMode; name: string; desc: string }[] = [
  { id: 'political', name: 'Realms', desc: 'Who owns each province. Grey land is wild: monsters and free folk.' },
  { id: 'terrain', name: 'Terrain', desc: 'Plains, forests, hills, mountains, marsh, desert, steppe and tundra.' },
  { id: 'peoples', name: 'Peoples', desc: 'Which people live in each province (lighter and darker shades are subraces).' },
  { id: 'faith', name: 'Faiths', desc: 'What each province believes.' },
  { id: 'magic', name: 'Magic', desc: 'The strongest school of magic in each province, brighter where it is strong.' },
  { id: 'development', name: 'Wealth', desc: 'Development: how built-up and rich each province is.' },
  { id: 'unrest', name: 'Unrest', desc: 'How restless each province is. Above 5, rebels may rise; bright red means they already have.' },
];

export const RACE_COLORS: Record<string, string> = {
  humans: '#d2a45c',
  dwarves: '#b0603a',
  elves: '#4f9a5a',
  orcs: '#8f3434',
  halflings: '#cfc45a',
};

/** Pixels per cell in the painted picture. */
export const S = 6;
/** Most screen pixels per art pixel on the world map. Zoom moves in whole art pixels: zoom = pixel * S. */
export const MAX_PIXEL = 4;
/** The art-pixel size (whole screen pixels) for a zoom, at least `min`. */
export function pixelOf(zoom: number, min = 1): number {
  return Math.max(min, Math.min(Math.max(MAX_PIXEL, min), Math.round(zoom / S)));
}

export interface MapCamera {
  /** Top-left, in cells. */
  x: number;
  y: number;
  /** Screen pixels per cell. */
  zoom: number;
}

function hex(c: string): [number, number, number] {
  const hsl = /hsl\((\d+),\s*(\d+)%,\s*(\d+)%\)/.exec(c);
  if (hsl) {
    const h = Number(hsl[1]) / 360;
    const s = Number(hsl[2]) / 100;
    const l = Number(hsl[3]) / 100;
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    const f = (t: number) => {
      t = (t + 1) % 1;
      const v = t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p;
      return Math.round(v * 255);
    };
    return [f(h + 1 / 3), f(h), f(h - 1 / 3)];
  }
  const n = parseInt(c.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mix(a: [number, number, number], b: [number, number, number], t: number): [number, number, number] {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function shade(c: [number, number, number], f: number): [number, number, number] {
  return [c[0] * f, c[1] * f, c[2] * f];
}

/** Same number for the same cell every time (a little texture without randomness). */
function grain(x: number, y: number): number {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) & 255) / 255;
}

/** The colour a province gets in a map mode. */
export function provinceColor(world: GrandWorld, cfg: GrandConfig, p: Province, mode: MapMode): [number, number, number] {
  const terrain = hex(cfg.terrains[p.terrain]?.color ?? '#555555');
  if (p.sea) return terrain;
  switch (mode) {
    case 'terrain':
      return terrain;
    case 'political': {
      if (p.owner === null) return mix(shade(terrain, 0.75), [90, 90, 90], 0.55);
      const n = world.nations[p.owner]!;
      return mix(hex(n.color), terrain, 0.15);
    }
    case 'peoples': {
      const base = hex(RACE_COLORS[p.race] ?? '#888888');
      const subs = Object.keys(cfg.peoples.kinds[p.race]?.subraces ?? {});
      const i = Math.max(0, subs.indexOf(p.sub));
      return shade(base, 0.8 + (i / Math.max(1, subs.length - 1)) * 0.4);
    }
    case 'faith':
      return hex(cfg.religions[p.religion]?.color ?? '#888888');
    case 'magic': {
      let best = '';
      let lvl = 0;
      for (const [s, v] of Object.entries(p.magic)) if (v > lvl) {
        best = s;
        lvl = v;
      }
      if (!best) return [58, 58, 64];
      return mix([58, 58, 64], hex(cfg.schools[best]?.color ?? '#aaaaaa'), 0.35 + lvl * 0.2);
    }
    case 'unrest': {
      if (p.owner === null) return [58, 58, 64];
      if (p.revolt) return [235, 40, 30];
      const t = Math.max(0, Math.min(1, (p.unrest + 2) / 9));
      return t < 0.5 ? mix([60, 150, 80], [210, 190, 60], t * 2) : mix([210, 190, 60], [170, 50, 40], (t - 0.5) * 2);
    }
    case 'development': {
      const t = Math.max(0, Math.min(1, (devOf(p) - 3) / 24));
      return t < 0.5 ? mix([120, 40, 30], [210, 190, 60], t * 2) : mix([210, 190, 60], [60, 190, 80], (t - 0.5) * 2);
    }
  }
}

/** Paint the whole map for a map mode, with province, coast and realm borders. */
export function paintMap(world: GrandWorld, cfg: GrandConfig, mode: MapMode): HTMLCanvasElement {
  const { w, h, prov } = world.map;
  const canvas = document.createElement('canvas');
  canvas.width = w * S;
  canvas.height = h * S;
  const g = canvas.getContext('2d')!;
  const img = g.createImageData(w * S, h * S);
  const data = img.data;
  const colors = world.provinces.map((p) => provinceColor(world, cfg, p, mode));
  const ownerOf = (id: number) => {
    const p = world.provinces[id]!;
    return p.sea ? -2 : p.owner ?? -1;
  };
  const put = (px: number, py: number, c: [number, number, number]) => {
    const i = (py * w * S + px) * 4;
    data[i] = c[0];
    data[i + 1] = c[1];
    data[i + 2] = c[2];
    data[i + 3] = 255;
  };
  // Distance (in cells) from each sea cell to land, and from each land cell to its realm's edge.
  const dist = new Int16Array(w * h).fill(99);
  const queue: number[] = [];
  for (let i = 0; i < w * h; i++) {
    const x = i % w;
    const y = (i - x) / w;
    const o = ownerOf(prov[i]!);
    const edge = [x + 1 < w ? i + 1 : -1, x > 0 ? i - 1 : -1, y + 1 < h ? i + w : -1, y > 0 ? i - w : -1].some((j) => j >= 0 && (o === -2 ? ownerOf(prov[j]!) !== -2 : ownerOf(prov[j]!) !== o));
    if (edge) {
      dist[i] = 1;
      queue.push(i);
    }
  }
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q]!;
    const d = dist[i]!;
    if (d >= 8) continue;
    const x = i % w;
    const sea = ownerOf(prov[i]!) === -2;
    for (const j of [x + 1 < w ? i + 1 : -1, x > 0 ? i - 1 : -1, i + w < w * h ? i + w : -1, i - w >= 0 ? i - w : -1]) {
      if (j < 0 || dist[j]! <= d + 1 || (ownerOf(prov[j]!) === -2) !== sea) continue;
      dist[j] = d + 1;
      queue.push(j);
    }
  }
  const shallow: [number, number, number] = [58, 128, 160];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const id = prov[y * w + x]!;
      const p = world.provinces[id]!;
      const g0 = grain(x, y);
      const d = dist[y * w + x]!;
      let base = shade(colors[id]!, 0.94 + g0 * 0.1);
      if (p.sea && p.terrain !== 'lake') {
        // Shallows near the coast, deeper blue further out.
        base = d <= 3 ? mix(base, shallow, (4 - d) * 0.18) : shade(base, Math.max(0.78, 1 - (d - 3) * 0.04));
      } else if (!p.sea && mode === 'political' && p.owner !== null) {
        // A soft dark band just inside each realm's border, as on a painted map.
        if (d === 2) base = shade(base, 0.86);
        else if (d === 3) base = shade(base, 0.93);
      }
      // Occupied in war: stripes of the occupier's colour.
      const occ = mode === 'political' && !p.sea && p.controller !== null && p.controller !== p.owner ? hex(world.nations[p.controller]?.color ?? '#000000') : null;
      // Neighbours: right, down, left, up.
      const nb = [x + 1 < w ? prov[y * w + x + 1]! : id, y + 1 < h ? prov[(y + 1) * w + x]! : id, x > 0 ? prov[y * w + x - 1]! : id, y > 0 ? prov[(y - 1) * w + x]! : id];
      const kind = nb.map((o) => {
        if (o === id) return 0;
        const q = world.provinces[o]!;
        if (q.sea !== p.sea) return 3; // coastline
        if (p.sea) return 1; // between sea zones
        return ownerOf(o) !== ownerOf(id) ? 2 : 1; // realm border or province border
      });
      for (let dy = 0; dy < S; dy++) {
        for (let dx = 0; dx < S; dx++) {
          let c = base;
          // Mountains and hills get a little relief; forests a few darker dots.
          if (!p.sea && (mode === 'terrain' || mode === 'political')) {
            if (p.terrain === 'mountains' && dy === 1 && (dx === 2 || dx === 3)) c = shade(base, 1.25);
            else if (p.terrain === 'mountains' && dy >= 2 && dy <= 3 && dx >= 1 && dx <= 4) c = shade(base, dx < 3 ? 1.1 : 0.8);
            else if (p.terrain === 'forest' && (dx + dy * 3 + x + y) % 7 === 0) c = shade(base, 0.78);
            else if (p.terrain === 'hills' && dy === 3 && dx >= 1 && dx <= 4 && (x + y) % 2 === 0) c = shade(base, 0.85);
          }
          if (p.sea && (dx + dy + x * 3) % 11 === 0 && g0 > 0.6) c = shade(base, 1.08);
          // Surf: a broken pale line on the water right next to the shore.
          if (p.sea && d === 1 && (dx + dy * 2 + x + y) % 4 === 0) c = mix(c, [220, 236, 240], 0.5);
          // Snow on the highest peaks.
          if (!p.sea && p.terrain === 'mountains' && (mode === 'terrain' || mode === 'political') && dy === 1 && (dx === 2 || dx === 3) && g0 > 0.55) c = [236, 238, 240];
          if (occ && (x * S + dx + y * S + dy) % 6 < 2) c = occ;
          // Borders on the cell edges.
          const edge = [dx === S - 1 ? kind[0]! : 0, dy === S - 1 ? kind[1]! : 0, dx === 0 ? kind[2]! : 0, dy === 0 ? kind[3]! : 0];
          const e = Math.max(...edge);
          if (e === 1) c = shade(c, p.sea ? 0.9 : 0.72);
          else if (e === 2) c = [24, 20, 18];
          else if (e === 3) c = p.sea ? shade(c, 0.75) : [30, 26, 22];
          // Realm borders are two pixels wide.
          if (!p.sea && e !== 2) {
            const inner = [dx === S - 2 ? kind[0]! : 0, dy === S - 2 ? kind[1]! : 0, dx === 1 ? kind[2]! : 0, dy === 1 ? kind[3]! : 0];
            if (Math.max(...inner) === 2) c = shade(c, 0.6);
          }
          put(x * S + dx, y * S + dy, c);
        }
      }
    }
  }
  g.putImageData(img, 0, 0);
  return canvas;
}

/** A highlight for one province (or several): a light fill and a bright edge. */
export function paintHighlight(world: GrandWorld, ids: Set<number>, color: string): HTMLCanvasElement {
  const { w, h, prov } = world.map;
  const canvas = document.createElement('canvas');
  canvas.width = w * S;
  canvas.height = h * S;
  const g = canvas.getContext('2d')!;
  g.fillStyle = color;
  g.globalAlpha = 0.18;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (ids.has(prov[y * w + x]!)) g.fillRect(x * S, y * S, S, S);
  g.globalAlpha = 1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!ids.has(prov[y * w + x]!)) continue;
      const out = (xx: number, yy: number) => xx < 0 || yy < 0 || xx >= w || yy >= h || !ids.has(prov[yy * w + xx]!);
      if (out(x + 1, y)) g.fillRect(x * S + S - 2, y * S, 2, S);
      if (out(x - 1, y)) g.fillRect(x * S, y * S, 2, S);
      if (out(x, y + 1)) g.fillRect(x * S, y * S + S - 2, S, 2);
      if (out(x, y - 1)) g.fillRect(x * S, y * S, S, 2);
    }
  }
  return canvas;
}

/** Darken everything outside these provinces (the kingdom view). */
export function paintDim(world: GrandWorld, keep: Set<number>): HTMLCanvasElement {
  const { w, h, prov } = world.map;
  const canvas = document.createElement('canvas');
  canvas.width = w * S;
  canvas.height = h * S;
  const g = canvas.getContext('2d')!;
  g.fillStyle = 'rgba(8,10,14,0.62)';
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!keep.has(prov[y * w + x]!)) g.fillRect(x * S, y * S, S, S);
  g.fillStyle = '#f2d27a';
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!keep.has(prov[y * w + x]!)) continue;
      const out = (xx: number, yy: number) => xx < 0 || yy < 0 || xx >= w || yy >= h || !keep.has(prov[yy * w + xx]!);
      if (out(x + 1, y)) g.fillRect(x * S + S - 2, y * S, 2, S);
      if (out(x - 1, y)) g.fillRect(x * S, y * S, 2, S);
      if (out(x, y + 1)) g.fillRect(x * S, y * S + S - 2, S, 2);
      if (out(x, y - 1)) g.fillRect(x * S, y * S, S, 2);
    }
  }
  return canvas;
}

/** Where to write each nation's name: the middle of its land, sized by its area. */
/** "Kingdom of Redonley" -> "Redonley": the map shows the short name, like a real atlas. */
export function shortName(name: string): string {
  const m = /^(?:[A-Z][a-z]+ )+of (?:the )?(.+)$/.exec(name);
  return m ? m[1]! : name;
}

export function nationLabels(world: GrandWorld): { nation: number; x: number; y: number; size: number; angle: number; span: number }[] {
  const out: { nation: number; x: number; y: number; size: number; angle: number; span: number }[] = [];
  for (const n of world.nations) {
    if (!n.alive) continue;
    let sx = 0;
    let sy = 0;
    let cells = 0;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of world.provinces) {
      if (p.owner !== n.id) continue;
      sx += p.cx * p.cells;
      sy += p.cy * p.cells;
      cells += p.cells;
      minX = Math.min(minX, p.cx);
      maxX = Math.max(maxX, p.cx);
      minY = Math.min(minY, p.cy);
      maxY = Math.max(maxY, p.cy);
    }
    if (!cells) continue;
    const wide = maxX - minX;
    const tall = maxY - minY;
    out.push({ nation: n.id, x: sx / cells, y: sy / cells, size: Math.max(1.6, Math.min(5, Math.sqrt(cells) / 7)), angle: tall > wide * 1.6 ? -0.35 : 0, span: Math.max(6, tall > wide * 1.6 ? Math.hypot(wide, tall) : wide) });
  }
  out.sort((a, b) => b.size - a.size);
  return out;
}
export function provinceAt(world: GrandWorld, cx: number, cy: number): Province | undefined {
  const x = Math.floor(cx);
  const y = Math.floor(cy);
  if (x < 0 || y < 0 || x >= world.map.w || y >= world.map.h) return undefined;
  return world.provinces[world.map.prov[y * world.map.w + x]!];
}
