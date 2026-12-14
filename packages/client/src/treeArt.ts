// The owner's pine art: four pictures of pines on a patch of ground, each 256 x 256 art pixels (made from
// the owner's JPEGs by scripts/building-art.py). Each covers a 2 x 2 block of forest tiles, drawn shrunk
// by the same whole number as the buildings; no smoothing.
import pine1 from './art/trees/pine1.png';
import pine2 from './art/trees/pine2.png';
import pine3 from './art/trees/pine3.png';
import pine4 from './art/trees/pine4.png';
import { ART_SHRINK, shrinkPixels } from './buildingArt';

const SOURCES = [pine1, pine2, pine3, pine4];
export const PINE_COUNT = SOURCES.length;

type Pine = { img: HTMLCanvasElement; ax: number; ay: number };
let pines: Pine[] | null = null;
let failed = false;
const waiting: (() => void)[] = [];

/** The middle of the ground patch: halfway across, and a quarter of its width up from its bottom tip. */
export function groundMiddle(data: Uint8ClampedArray, w: number, h: number): { x: number; y: number } {
  let l = w, r = -1, b = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if ((data[(y * w + x) * 4 + 3] ?? 0) < 128) continue;
      if (x < l) l = x;
      if (x > r) r = x;
      if (y > b) b = y;
    }
  }
  if (r < 0) return { x: w / 2, y: h / 2 };
  return { x: (l + r + 1) / 2, y: b + 1 - (r + 1 - l) / 4 };
}

function loadAll(): void {
  let left = SOURCES.length;
  const out: Pine[] = [];
  SOURCES.forEach((url, i) => {
    const im = new Image();
    im.onload = () => {
      const c = document.createElement('canvas');
      c.width = im.width;
      c.height = im.height;
      const g = c.getContext('2d')!;
      g.drawImage(im, 0, 0);
      const s = shrinkPixels(g.getImageData(0, 0, im.width, im.height).data, im.width, im.height, ART_SHRINK);
      const img = document.createElement('canvas');
      img.width = s.w;
      img.height = s.h;
      img.getContext('2d')!.putImageData(new ImageData(s.data, s.w, s.h), 0, 0);
      const m = groundMiddle(s.data, s.w, s.h);
      out[i] = { img, ax: Math.round(m.x), ay: Math.round(m.y) };
      if (--left === 0) done(out);
    };
    im.onerror = () => {
      failed = true;
      if (--left === 0) done(out);
    };
    im.src = url;
  });
}

function done(out: Pine[]): void {
  pines = failed ? null : out;
  for (const cb of waiting.splice(0)) cb();
}

/** Run cb once the pine art has loaded (or failed: then pinesReady() stays false). Starts loading on first use. */
export function whenPinesLoaded(cb: () => void): void {
  if (pines || failed) return cb();
  waiting.push(cb);
  if (waiting.length === 1) loadAll();
}

export function pinesReady(): boolean {
  return pines !== null;
}

/** How far the tallest picture reaches above the middle of its ground (px), for room above the map. */
export const PINE_REACH = Math.ceil(200 / ART_SHRINK);

/** Draw pine picture i with the middle of its ground at (cx, cy). */
export function drawPine(ctx: CanvasRenderingContext2D, i: number, cx: number, cy: number): void {
  const p = pines?.[i % PINE_COUNT];
  if (p) ctx.drawImage(p.img, Math.round(cx - p.ax), Math.round(cy - p.ay));
}
