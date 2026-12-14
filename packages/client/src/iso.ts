// Isometric projection for the village view: every tile is a 32x16 pixel diamond (2:1), drawn
// pixel by pixel (no rotated or stretched art). Tile (x, y) has its middle at iso(x, y); x runs
// down to the right on screen, y down to the left. The camera works in these iso pixels.

/** Half the width of a tile diamond, in art pixels. */
export const HW = 16;
/** Half the height of a tile diamond, in art pixels. */
export const HH = 8;

export interface Pt {
  x: number;
  y: number;
}

/** The middle of tile position (x, y) in iso pixels (x and y may be fractional, e.g. someone walking). */
export function iso(x: number, y: number): Pt {
  return { x: (x - y) * HW, y: (x + y + 1) * HH };
}

/** Inverse of iso: the (fractional) tile position under an iso pixel. Round it to get the tile. */
export function unIso(px: number, py: number): Pt {
  const a = px / HW;
  const b = py / HH - 1;
  return { x: (a + b) / 2, y: (b - a) / 2 };
}

/** The tile under an iso pixel. */
export function tileOfIso(px: number, py: number): Pt {
  const t = unIso(px, py);
  return { x: Math.round(t.x), y: Math.round(t.y) };
}

/** A pixel offset on flat ground (dx across, dy down, as on the old square map) turned to iso. */
export function isoVec(dx: number, dy: number): Pt {
  return { x: dx - dy, y: (dx + dy) / 2 };
}

/**
 * Shift needed to draw a sprite written for the old square map (tile top-left at x*16, y*16, feet near
 * y*16+12) so that it stands upright in the middle of its iso tile. Whole pixels only, so art stays sharp.
 */
export function liftOf(x: number, y: number): Pt {
  const p = iso(x, y);
  return { x: Math.round(p.x - (x * 16 + 8)), y: Math.round(p.y - (y * 16 + 12)) };
}

/** Run a draw call for the old square-map sprite at (x, y), lifted onto its iso tile. */
export function lifted(ctx: CanvasRenderingContext2D, x: number, y: number, draw: () => void): void {
  const d = liftOf(x, y);
  ctx.save();
  ctx.translate(d.x, d.y);
  draw();
  ctx.restore();
}

/** Point the camera (iso pixels at the screen's top-left) so tile (x, y) is in the middle of the screen. */
export function centerCam(cam: { x: number; y: number; zoom: number }, w: number, h: number, x: number, y: number): void {
  const p = iso(x, y);
  cam.x = p.x - w / 2 / cam.zoom;
  cam.y = p.y - h / 2 / cam.zoom;
}

/** The fractional tile position under a point on the screen (canvas pixels). */
export function screenToTile(cam: { x: number; y: number; zoom: number }, sx: number, sy: number): Pt {
  return unIso(sx / cam.zoom + cam.x, sy / cam.zoom + cam.y);
}

/** Where a tile position shows on the screen (canvas pixels). */
export function tileToScreen(cam: { x: number; y: number; zoom: number }, x: number, y: number): Pt {
  const p = iso(x, y);
  return { x: (p.x - cam.x) * cam.zoom, y: (p.y - cam.y) * cam.zoom };
}

/** Half-width of row k (k from -hh to hh-1, counted from the middle) of a diamond hw wide on each side. */
function rowHalf(hw: number, k: number): number {
  return hw - Math.abs(2 * k + 1);
}

/**
 * Fill a pixel diamond centred on iso point (cx, cy), hw pixels to each side (16 = one tile, 16*s = s tiles).
 * Diamonds of neighbouring tiles fit together with no gaps or overlaps.
 */
export function diamond(ctx: CanvasRenderingContext2D, cx: number, cy: number, hw: number, color: string): void {
  ctx.fillStyle = color;
  const hh = hw / 2;
  cx = Math.round(cx);
  cy = Math.round(cy);
  for (let k = -hh; k < hh; k++) {
    const w = rowHalf(hw, k);
    if (w > 0) ctx.fillRect(cx - w, cy + k, w * 2, 1);
  }
}

/** The outline of a pixel diamond (one pixel wide), optionally dashed (n on, n off). */
export function diamondEdge(ctx: CanvasRenderingContext2D, cx: number, cy: number, hw: number, color: string, dash = 0): void {
  ctx.fillStyle = color;
  const hh = hw / 2;
  cx = Math.round(cx);
  cy = Math.round(cy);
  for (let k = -hh; k < hh; k++) {
    const w = rowHalf(hw, k);
    if (w <= 0) continue;
    if (dash && Math.floor((k + hh) / dash) % 2 === 1) continue;
    ctx.fillRect(cx - w, cy + k, 2, 1);
    ctx.fillRect(cx + w - 2, cy + k, 2, 1);
  }
}

/** A footprint of whole tiles (top-left x0, y0, s tiles a side) as one diamond: its middle in iso pixels. */
export function footIso(x0: number, y0: number, s: number): Pt {
  return iso(x0 + (s - 1) / 2, y0 + (s - 1) / 2);
}

/**
 * A marker on the ground: a diamond outline (one iso tile wide for r = 0.5) around tile position (x, y),
 * plotted one pixel at a time. dash = pixels on, then off. No circles: everything is pixel-art lines.
 */
export function groundRing(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, dash = 0): void {
  const c = iso(x, y);
  diamondOutline(ctx, c.x, c.y, r * HW * Math.SQRT2, color, dash);
}

/** A pixel diamond outline around a pixel point: rx pixels to each side, half that up and down (2:1 iso). */
export function diamondOutline(ctx: CanvasRenderingContext2D, cx: number, cy: number, rx: number, color: string, dash = 0): void {
  const w = Math.max(2, Math.round(rx));
  const h = Math.max(1, Math.round(rx / 2));
  const cx0 = Math.round(cx);
  const cy0 = Math.round(cy);
  pixelLine(ctx, cx0, cy0 - h, cx0 + w, cy0, color, dash);
  pixelLine(ctx, cx0 + w, cy0, cx0, cy0 + h, color, dash);
  pixelLine(ctx, cx0, cy0 + h, cx0 - w, cy0, color, dash);
  pixelLine(ctx, cx0 - w, cy0, cx0, cy0 - h, color, dash);
}

/** A straight pixel line between two iso points (stair-stepped, one pixel wide). dash = pixels on, then off. */
export function pixelLine(ctx: CanvasRenderingContext2D, ax: number, ay: number, bx: number, by: number, color: string, dash = 0): void {
  ctx.fillStyle = color;
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(by - ay))));
  for (let i = 0; i <= n; i++) {
    if (dash && Math.floor(i / dash) % 2 === 1) continue;
    ctx.fillRect(Math.round(ax + ((bx - ax) * i) / n), Math.round(ay + ((by - ay) * i) / n), 1, 1);
  }
}
