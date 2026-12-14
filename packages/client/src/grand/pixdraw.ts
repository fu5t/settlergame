// World map: lines, rings and frames drawn as whole art pixels (p screen pixels each), never as smooth vector strokes.

/** A dotted path through points: one p-sized pixel every `gap` pixels along it. */
export function pxPath(g: CanvasRenderingContext2D, pts: [number, number][], p: number, color: string, gap = 2): void {
  g.fillStyle = color;
  let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1]!;
    const [x1, y1] = pts[i]!;
    const len = Math.hypot(x1 - x0, y1 - y0);
    const step = p * gap;
    for (let d = carry; d < len; d += step) {
      const t = d / len;
      g.fillRect(snap(x0 + (x1 - x0) * t, p), snap(y0 + (y1 - y0) * t, p), p, p);
    }
    carry = len > 0 ? (carry - len) % step : carry;
    if (carry < 0) carry += step;
  }
}

/** A pixel square outline of half-size r around (cx, cy); `share` of it (0..1) clockwise from the top-left, for progress markers. */
export function pxRing(g: CanvasRenderingContext2D, cx: number, cy: number, r: number, p: number, color: string, share = 1): void {
  g.fillStyle = color;
  const s = Math.max(2, Math.round(r / p));
  const per = 8 * s; // pixels round the square
  const end = Math.round(per * Math.max(0, Math.min(1, share)));
  for (let i = 0; i < end; i++) {
    const side = Math.floor(i / (2 * s));
    const k = i % (2 * s);
    const [dx, dy] = side === 0 ? [-s + k, -s] : side === 1 ? [s, -s + k] : side === 2 ? [s - k, s] : [-s, s - k];
    g.fillRect(snap(cx, p) + dx * p, snap(cy, p) + dy * p, p, p);
  }
}

/** A square frame t pixels thick around a box. */
export function pxFrame(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, t: number, color: string): void {
  g.fillStyle = color;
  g.fillRect(x - t, y - t, w + 2 * t, t);
  g.fillRect(x - t, y + h, w + 2 * t, t);
  g.fillRect(x - t, y, t, h);
  g.fillRect(x + w, y, t, h);
}

function snap(v: number, p: number): number {
  return Math.round(v / p) * p;
}
