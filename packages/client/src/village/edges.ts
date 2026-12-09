// The edges of the village map: what lies beyond each side. The neighbouring provinces of the world map
// (by direction from your home province) show past the edge as land in their colours under the fog,
// with a signpost. Click past the edge to look at that land: you see only as much as you know of it.
import type { Character, GrandWorld, Province } from '@game/shared';
import { provincesAround, type GrandConfig } from '@game/sim';
import { TILE } from '../render';
import { grandView, toggleMap } from '../main';
import { glimpse, knowOf, standing } from '../grand/knowledge';
import { esc } from '../grand/common';
import { S } from './state';
import { cam } from './core';

export type EdgeDir = 'n' | 'e' | 's' | 'w';
export const EDGE_DIRS: EdgeDir[] = ['n', 'e', 's', 'w'];
const DIR_NAME: Record<EdgeDir, string> = { n: 'North', e: 'East', s: 'South', w: 'West' };
/** How deep the land beyond the edge is drawn, in tiles. */
const BAND = 7;

/** Which province sits past each edge, and the other neighbours that lean the same way (by province id). */
let around: { key: string; at: Record<EdgeDir, number | null>; extra: Record<EdgeDir, number[]> } | null = null;

function me(): Character | undefined {
  return grandView.me();
}

function layout(): NonNullable<typeof around> | null {
  const w = grandView.world;
  const c = me();
  const home = c?.village ? w?.provinces[c.village.province] : undefined;
  if (!w || !home) return null;
  const key = `${home.id}:${w.provinces.length}`;
  if (around?.key !== key) {
    const main = provincesAround(w, home);
    const at = { n: main.n?.id ?? null, e: main.e?.id ?? null, s: main.s?.id ?? null, w: main.w?.id ?? null } as Record<EdgeDir, number | null>;
    const extra = { n: [], e: [], s: [], w: [] } as Record<EdgeDir, number[]>;
    const shown = new Set(Object.values(at).filter((x): x is number => x !== null));
    // Neighbours that no edge shows (diagonals, crowded sides) go to the side they lean to most, so every neighbour can be looked at.
    for (const id of home.neighbors) {
      const p = w.provinces[id];
      if (!p || shown.has(id)) continue;
      const vx = p.cx - home.cx;
      const vy = p.cy - home.cy;
      const d: EdgeDir = Math.abs(vx) > Math.abs(vy) ? (vx > 0 ? 'e' : 'w') : vy > 0 ? 's' : 'n';
      extra[d].push(id);
    }
    // A side with nothing of its own but a leaning neighbour shows that one.
    for (const d of EDGE_DIRS) if (at[d] === null && extra[d].length) at[d] = extra[d].shift()!;
    around = { key, at, extra };
  }
  return around;
}

/** The province past each edge, read fresh from the latest world (null where none, e.g. before the world map has loaded). */
export function edgeProvinces(): Record<EdgeDir, Province | null> {
  const w = grandView.world;
  const l = layout();
  const out = { n: null, e: null, s: null, w: null } as Record<EdgeDir, Province | null>;
  if (!w || !l) return out;
  for (const d of EDGE_DIRS) out[d] = l.at[d] !== null ? (w.provinces[l.at[d]!] ?? null) : null;
  return out;
}

/** Other neighbours leaning towards an edge (shown in its card). */
function edgeExtras(d: EdgeDir): Province[] {
  const w = grandView.world;
  return (w ? (layout()?.extra[d] ?? []).map((id) => w.provinces[id]).filter((p): p is Province => !!p) : []);
}

/** Which edge a tile past the map's border belongs to, if any. */
export function edgeAt(t: { x: number; y: number }): EdgeDir | null {
  if (!S.welcome) return null;
  const W = S.welcome.width;
  const H = S.welcome.height;
  const out = { w: -t.x, e: t.x - (W - 1), n: -t.y, s: t.y - (H - 1) };
  let best: EdgeDir | null = null;
  for (const d of EDGE_DIRS) if (out[d] > 0 && out[d] <= BAND + 2 && (!best || out[d] > out[best])) best = d;
  return best && edgeProvinces()[best] ? best : null;
}

function hash(x: number, y: number): number {
  let h = (x * 374761393 + y * 668265263) >>> 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function shadeOf(hex: string, f: number): string {
  const n = parseInt(hex.slice(1, 7), 16);
  const r = Math.round(((n >> 16) & 255) * f);
  const g = Math.round(((n >> 8) & 255) * f);
  const b = Math.round((n & 255) * f);
  return `rgb(${Math.min(255, r)},${Math.min(255, g)},${Math.min(255, b)})`;
}

/** Draw the lands beyond the edges and their signposts (after the village map, before the sky). */
export function drawEdges(g: CanvasRenderingContext2D): void {
  const w = grandView.world;
  if (!w || !S.welcome) return;
  const cfg = w.config as GrandConfig;
  const W = S.welcome.width;
  const H = S.welcome.height;
  const at = edgeProvinces();
  const sel = S.sel?.kind === 'edge' ? EDGE_DIRS[S.sel.id] : null;
  g.save();
  g.imageSmoothingEnabled = false;
  g.scale(cam.zoom, cam.zoom);
  g.translate(-cam.x, -cam.y);
  const view = { x0: Math.floor(cam.x / TILE) - 1, y0: Math.floor(cam.y / TILE) - 1, x1: Math.ceil((cam.x + g.canvas.width / cam.zoom) / TILE) + 1, y1: Math.ceil((cam.y + g.canvas.height / cam.zoom) / TILE) + 1 };
  for (const d of EDGE_DIRS) {
    const p = at[d];
    if (!p) continue;
    const base = cfg.terrains[p.terrain]?.color ?? '#556644';
    const [x0, x1, y0, y1] = d === 'n' ? [0, W, -BAND, 0] : d === 's' ? [0, W, H, H + BAND] : d === 'w' ? [-BAND, 0, 0, H] : [W, W + BAND, 0, H];
    for (let y = Math.max(y0, view.y0); y < Math.min(y1, view.y1); y++) {
      for (let x = Math.max(x0, view.x0); x < Math.min(x1, view.x1); x++) {
        // Fades out with distance from the border: the far land is hazy.
        const depth = d === 'n' ? -y : d === 's' ? y - H + 1 : d === 'w' ? -x : x - W + 1;
        const f = (0.55 + hash(x, y) * 0.12) * (1 - depth / (BAND + 3));
        g.fillStyle = shadeOf(base, f);
        g.fillRect(x * TILE, y * TILE, TILE, TILE);
      }
    }
    // The border line: dashed, in the owner's colour (grey for wild land).
    const owner = p.owner === null ? null : w.nations[p.owner];
    g.strokeStyle = sel === d ? '#f6e7a8' : (owner?.color ?? '#9a9a9a');
    g.lineWidth = sel === d ? 2 : 1;
    g.setLineDash([4, 4]);
    g.beginPath();
    if (d === 'n' || d === 's') {
      const yy = d === 'n' ? 0 : H * TILE;
      g.moveTo(0, yy);
      g.lineTo(W * TILE, yy);
    } else {
      const xx = d === 'w' ? 0 : W * TILE;
      g.moveTo(xx, 0);
      g.lineTo(xx, H * TILE);
    }
    g.stroke();
    g.setLineDash([]);
    // A wooden signpost just past the border, in the middle of the side.
    const sx = d === 'n' || d === 's' ? (W / 2) * TILE : d === 'w' ? -1.5 * TILE : (W + 1.5) * TILE;
    const sy = d === 'w' || d === 'e' ? (H / 2) * TILE : d === 'n' ? -1.5 * TILE : (H + 1.5) * TILE;
    g.fillStyle = '#1c140e';
    g.fillRect(sx - 2, sy - 10, 4, 16);
    g.fillStyle = '#8a6238';
    g.fillRect(sx - 1, sy - 9, 2, 15);
    g.fillStyle = '#1c140e';
    g.fillRect(sx - 9, sy - 14, 18, 8);
    g.fillStyle = '#b48a52';
    g.fillRect(sx - 8, sy - 13, 16, 6);
    g.fillStyle = owner?.color ?? '#9a9a9a';
    g.fillRect(sx - 6, sy - 11, 12, 2);
  }
  g.restore();
  // Names on the signposts, drawn at screen size so they stay sharp.
  g.save();
  g.font = '11px ui-monospace, Menlo, Consolas, monospace';
  g.textAlign = 'center';
  for (const d of EDGE_DIRS) {
    const p = at[d];
    if (!p) continue;
    const sx = d === 'n' || d === 's' ? (W / 2) * TILE : d === 'w' ? -1.5 * TILE : (W + 1.5) * TILE;
    const sy = d === 'w' || d === 'e' ? (H / 2) * TILE : d === 'n' ? -1.5 * TILE : (H + 1.5) * TILE;
    const x = (sx - cam.x) * cam.zoom;
    const y = (sy - cam.y) * cam.zoom + (d === 'n' ? -16 * cam.zoom : 10 * cam.zoom);
    if (x < -200 || y < -40 || x > g.canvas.width + 200 || y > g.canvas.height + 40) continue;
    const st = standing(w, me(), p);
    const line1 = `${DIR_NAME[d]}: ${p.sea ? 'the sea' : p.name}`;
    const line2 = p.sea ? 'open water' : st.text;
    const bw = Math.max(g.measureText(line1).width, g.measureText(line2).width) + 10;
    g.fillStyle = sel === d ? '#2a2410dd' : '#000000aa';
    g.fillRect(x - bw / 2, y - 12, bw, 28);
    g.fillStyle = '#f0e8c0';
    g.fillText(line1, x, y);
    g.fillStyle = st.cls === 'bad' ? '#e06a5a' : st.cls === 'good' ? '#7cc46a' : '#b0b0b0';
    g.fillText(line2, x, y + 13);
  }
  g.restore();
}

/** The inspector card for the land past one edge. */
export function edgeCard(dir: EdgeDir): string {
  const w = grandView.world as GrandWorld | null;
  const p = edgeProvinces()[dir];
  if (!w || !p) return '';
  const know = knowOf(w, me(), p.id);
  const extras = edgeExtras(dir).map((q) => `<div class="dcard"><b>Also this way: ${esc(q.sea ? 'the sea' : q.name)}</b>${glimpse(w, me(), q, knowOf(w, me(), q.id))}<div class="acts" style="margin-top:4px"><button data-edge-map="${q.id}">Show on the world map</button></div></div>`).join('');
  return `<div class="ins-title"><b>${DIR_NAME[dir]} of your village: ${esc(p.sea ? 'the sea' : p.name)}</b></div>
    <div class="dcard">${glimpse(w, me(), p, know)}
    <div class="muted small" style="margin-top:4px">${know >= 1 ? 'Your own realm: you know it well.' : 'To know more: ally with its realm, trade with it, marry into it, or win its people over. Watchtowers and envoys show you more of the villages on your own map.'}</div>
    <div class="acts" style="margin-top:4px"><button data-edge-look="${dir}" title="Look into the village there, or send an envoy, caravan, spies or soldiers">Look in / send</button> <button data-edge-map="${p.id}" title="Open the world map on this land">Show on the world map</button></div></div>${extras}`;
}

/** The selection bar line for an edge. */
export function edgeLine(dir: EdgeDir): string {
  const p = edgeProvinces()[dir];
  if (!p) return '';
  return `<b>${DIR_NAME[dir]}: ${esc(p.sea ? 'the sea' : p.name)}</b> <span class="muted">The land past this edge of your map. What you see of it depends on how well you know it.</span>`;
}

/** "Show on the world map": open the map on that province. */
export function openEdgeOnMap(id: number): void {
  toggleMap(true);
  grandView.select(id, true);
}
