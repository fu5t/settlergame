// Fog of war in the isometric view. The fog comes as one pixel per tile (dark where you cannot see);
// it is laid out as diamonds at a quarter of the art's resolution, with soft edges made of an
// ordered dither (no blurring), and drawn four times bigger so its pixels stay square and sharp.
import { HH, HW, unIso } from './iso';

/** Each fog pixel covers this many art pixels a side. */
const STEP = 4;
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

let cache: { key: string; canvas: HTMLCanvasElement; x0: number } | null = null;

/** Draw the fog (call inside the camera transform, after the ground and everything on it). */
export function drawIsoFog(ctx: CanvasRenderingContext2D, fog: HTMLCanvasElement): void {
  const w = fog.width;
  const h = fog.height;
  if (!w || !h) return;
  const src = fog.getContext('2d')!.getImageData(0, 0, w, h).data;
  // Only the alpha (and colour of the first dark pixel) matters; rebuild when it changes.
  let key = `${w}x${h}:`;
  let sum = 0;
  for (let i = 3; i < src.length; i += 4) sum = (sum * 31 + src[i]!) | 0;
  key += sum;
  if (!cache || cache.key !== key) cache = { key, ...build(src, w, h) };
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(cache.canvas, cache.x0, 0, cache.canvas.width * STEP, cache.canvas.height * STEP);
  ctx.restore();
}

function build(src: Uint8ClampedArray, w: number, h: number): { canvas: HTMLCanvasElement; x0: number } {
  const x0 = -h * HW;
  const cw = Math.ceil(((w + h) * HW) / STEP);
  const ch = Math.ceil(((w + h) * HH) / STEP);
  const c = document.createElement('canvas');
  c.width = cw;
  c.height = ch;
  const g = c.getContext('2d')!;
  const img = g.createImageData(cw, ch);
  const d = img.data;
  // The fog's colour: that of its darkest pixel.
  let best = 0;
  for (let i = 3; i < src.length; i += 4) if (src[i]! > src[best + 3]!) best = i - 3;
  const r = src[best]!;
  const gr = src[best + 1]!;
  const b = src[best + 2]!;
  const top = src[best + 3]! / 255 || 1;
  const alpha = (x: number, y: number) => {
    const cx = Math.max(0, Math.min(w - 1, x));
    const cy = Math.max(0, Math.min(h - 1, y));
    return src[(cy * w + cx) * 4 + 3]! / 255;
  };
  for (let py = 0; py < ch; py++) {
    for (let px = 0; px < cw; px++) {
      const t = unIso(x0 + px * STEP + STEP / 2, py * STEP + STEP / 2);
      if (t.x < -0.5 || t.y < -0.5 || t.x >= w - 0.5 || t.y >= h - 0.5) continue;
      // Blend the four nearest tiles, then dither to a few steps.
      const fx = Math.floor(t.x);
      const fy = Math.floor(t.y);
      const ax = t.x - fx;
      const ay = t.y - fy;
      const a = alpha(fx, fy) * (1 - ax) * (1 - ay) + alpha(fx + 1, fy) * ax * (1 - ay) + alpha(fx, fy + 1) * (1 - ax) * ay + alpha(fx + 1, fy + 1) * ax * ay;
      const levels = 4;
      const q = (Math.floor((a / top) * levels + BAYER[(py % 4) * 4 + (px % 4)]! / 16) / levels) * top;
      if (q <= 0) continue;
      const i = (py * cw + px) * 4;
      d[i] = r;
      d[i + 1] = gr;
      d[i + 2] = b;
      d[i + 3] = Math.round(Math.min(1, q) * 255);
    }
  }
  g.putImageData(img, 0, 0);
  return { canvas: c, x0 };
}
