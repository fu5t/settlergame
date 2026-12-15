// Village walls drawn as solid isometric pixel pieces: a log palisade (level 1), a stone wall (2) and a
// stone wall with square towers (3). Each wall tile links to its neighbours along the ring, the tiles
// beside a gate gap get tall gate posts with a crossbeam, and corners get a thicker post. All pixel
// rectangles, same warm outline and palette family as the building art. No circles.
import { iso } from './iso';

type Ctx = CanvasRenderingContext2D;
const OUT = '#2a1c12';
const WOOD = { top: '#c8a070', lit: '#9a6e40', dark: '#6e4a28', grain: '#4a3018' };
const STONE = { top: '#cfc9bb', lit: '#a8a294', dark: '#7e786c', grain: '#5e5a50' };

function px(ctx: Ctx, x: number, y: number, w: number, h: number, c: string) {
  ctx.fillStyle = c;
  ctx.fillRect(x, y, w, h);
}

/** One 1-px column of wall `h` tall standing on ground row y. */
function column(ctx: Ctx, x: number, y: number, h: number, level: number, axisX: boolean, idx: number) {
  const pal = level === 1 ? WOOD : STONE;
  const face = axisX ? pal.lit : pal.dark;
  if (level === 1) {
    // Pointed logs: every third column a little taller; dark seam between logs.
    const seam = idx % 3 === 2;
    const tall = idx % 3 === 1 ? 2 : 0;
    const top = y - h - tall;
    px(ctx, x, top - 1, 1, 1, OUT);
    px(ctx, x, top, 1, y - top, seam ? pal.grain : face);
    px(ctx, x, top, 1, 1, pal.top);
    px(ctx, x, y, 1, 1, OUT);
    return;
  }
  const top = y - h;
  px(ctx, x, top - 1, 1, h + 2, OUT);
  px(ctx, x, top, 1, 2, pal.top);
  px(ctx, x, top + 2, 1, h - 2, face);
  // Stone courses: a darker line every 4 rows, shifted every other column pair.
  for (let r = top + 5 + (Math.floor(idx / 3) % 2) * 2; r < y; r += 4) px(ctx, x, r, 1, 1, pal.grain);
}

const DIRS = [
  { dx: 1, dy: 0, sx: 1, sy: 0.5, axisX: true },
  { dx: -1, dy: 0, sx: -1, sy: -0.5, axisX: true },
  { dx: 0, dy: 1, sx: -1, sy: 0.5, axisX: false },
  { dx: 0, dy: -1, sx: 1, sy: -0.5, axisX: false },
];

/** A plain post block `w` wide, `h` tall, with a top face; used for corners, gate posts and towers. */
function block(ctx: Ctx, cx: number, cy: number, w: number, h: number, level: number, cap: boolean) {
  const pal = level === 1 ? WOOD : STONE;
  const hw = Math.floor(w / 2);
  px(ctx, cx - hw - 1, cy - h - 3, w + 2, h + 5, OUT);
  px(ctx, cx - hw, cy - h - 2, w, 3, pal.top);
  px(ctx, cx - hw, cy - h + 1, hw, h, pal.lit);
  px(ctx, cx, cy - h + 1, w - hw, h, pal.dark);
  px(ctx, cx - 1, cy - h + 1, 1, h, pal.grain);
  if (level >= 2) for (let r = cy - h + 5; r < cy; r += 4) px(ctx, cx - hw, r, w, 1, pal.grain);
  if (cap) {
    // Battlements: little teeth along the top.
    for (let t = -hw; t < w - hw; t += 3) {
      px(ctx, cx + t - 1, cy - h - 5, 3, 3, OUT);
      px(ctx, cx + t, cy - h - 4, 2, 2, pal.top);
    }
  }
}

/** Draw the wall tile (tx, ty). `has` tells whether another wall tile stands at an offset. */
export function drawWallPiece(ctx: Ctx, tx: number, ty: number, level: number, has: (dx: number, dy: number) => boolean, tower: boolean) {
  const p = iso(tx, ty);
  const cx = Math.round(p.x);
  const cy = Math.round(p.y);
  const h = level === 1 ? 8 : level === 2 ? 11 : 13;
  let links = 0;
  for (const d of DIRS) {
    if (!has(d.dx, d.dy)) continue;
    links++;
    for (let i = 0; i <= 15; i++) column(ctx, cx + Math.round(d.sx * i), cy + Math.round(d.sy * i), h, level, d.axisX, i);
  }
  // Gate posts: a wall end (one link or none) gets a tall post with a crossbeam toward the gap.
  const end = links <= 1;
  const corner = links === 2 && DIRS.filter((d) => has(d.dx, d.dy)).every((d, _i, a) => a[0]!.axisX !== d.axisX);
  if (tower) block(ctx, cx, cy, 10, h + 7, Math.max(level, 2), true);
  else if (end) {
    block(ctx, cx, cy, 6, h + 4, level, level >= 2);
    for (const d of DIRS) {
      if (has(d.dx, d.dy) || has(-d.dx, -d.dy) === false) continue;
      // Beam reaching a little into the gap on the open side.
      for (let i = 1; i <= 6; i++) {
        const bx = cx + Math.round(d.sx * i);
        const by = cy + Math.round(d.sy * i) - h - 2;
        px(ctx, bx, by - 1, 1, 4, OUT);
        px(ctx, bx, by, 1, 2, WOOD.lit);
        px(ctx, bx, by, 1, 1, WOOD.top);
      }
    }
  } else if (corner) block(ctx, cx, cy, 6, h + 2, level, false);
  else column(ctx, cx, cy, h + 1, level, true, 1);
}
