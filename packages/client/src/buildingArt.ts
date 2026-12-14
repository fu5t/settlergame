// The owner's own building art (mine, quarry, woodcutter camp): picture 0 is the building going up,
// pictures 1-3 are levels 1-3. Each picture is 256 x 256 art pixels (made from the owner's JPEGs by
// scripts/building-art.py). Drawn shrunk by a whole number so it sits on its plot; no smoothing.
import mine0 from './art/buildings/mine0.png';
import mine1 from './art/buildings/mine1.png';
import mine2 from './art/buildings/mine2.png';
import mine3 from './art/buildings/mine3.png';
import quarry0 from './art/buildings/quarry0.png';
import quarry1 from './art/buildings/quarry1.png';
import quarry2 from './art/buildings/quarry2.png';
import quarry3 from './art/buildings/quarry3.png';
import woodcutter0 from './art/buildings/woodcutter0.png';
import woodcutter1 from './art/buildings/woodcutter1.png';
import woodcutter2 from './art/buildings/woodcutter2.png';
import woodcutter3 from './art/buildings/woodcutter3.png';

const SOURCES: Record<string, string[]> = {
  mine: [mine0, mine1, mine2, mine3],
  quarry: [quarry0, quarry1, quarry2, quarry3],
  woodcutter: [woodcutter0, woodcutter1, woodcutter2, woodcutter3],
};

/** Art pixels per screen pixel at zoom 1 for a 2-tile building (256 art px -> about 85 px; the plot is 64 px wide). */
export const ART_SHRINK = 3;
/** Where the middle of the plot sits in the 256 x 256 picture (the middle of its ground). */
const ANCHOR_X = 128;
const ANCHOR_Y = 158;

type Loaded = { img: HTMLCanvasElement | null; failed: boolean };
const cache = new Map<string, Loaded>();

/** Does this building type have the owner's art? */
export function hasBuildingArt(type: string): boolean {
  return type in SOURCES;
}

/**
 * Shrink a picture by a whole number k: each k x k block becomes one pixel (the average colour of its
 * solid pixels; solid if at least half the block is). Keeps hard pixel edges, never blurs across them.
 */
export function shrinkPixels(src: Uint8ClampedArray, w: number, h: number, k: number): { data: Uint8ClampedArray<ArrayBuffer>; w: number; h: number } {
  const ow = Math.floor(w / k);
  const oh = Math.floor(h / k);
  const out = new Uint8ClampedArray(new ArrayBuffer(ow * oh * 4));
  for (let y = 0; y < oh; y++) {
    for (let x = 0; x < ow; x++) {
      let r = 0, g = 0, b = 0, n = 0;
      for (let dy = 0; dy < k; dy++) {
        for (let dx = 0; dx < k; dx++) {
          const i = ((y * k + dy) * w + (x * k + dx)) * 4;
          if ((src[i + 3] ?? 0) < 128) continue;
          r += src[i] ?? 0; g += src[i + 1] ?? 0; b += src[i + 2] ?? 0; n++;
        }
      }
      if (n * 2 < k * k) continue;
      const o = (y * ow + x) * 4;
      out[o] = Math.round(r / n);
      out[o + 1] = Math.round(g / n);
      out[o + 2] = Math.round(b / n);
      out[o + 3] = 255;
    }
  }
  return { data: out, w: ow, h: oh };
}

function load(key: string, url: string): Loaded {
  const entry: Loaded = { img: null, failed: false };
  cache.set(key, entry);
  const im = new Image();
  im.onload = () => {
    const c = document.createElement('canvas');
    c.width = im.width;
    c.height = im.height;
    const g = c.getContext('2d')!;
    g.drawImage(im, 0, 0);
    const s = shrinkPixels(g.getImageData(0, 0, im.width, im.height).data, im.width, im.height, ART_SHRINK);
    const out = document.createElement('canvas');
    out.width = s.w;
    out.height = s.h;
    out.getContext('2d')!.putImageData(new ImageData(s.data, s.w, s.h), 0, 0);
    entry.img = out;
  };
  im.onerror = () => { entry.failed = true; };
  im.src = url;
  return entry;
}

/**
 * Draw the owner's art for a building with its plot middle at (cx, cy) in iso pixels.
 * stage 0 = going up, 1-3 = level. Returns false when this type has no art (or it is still loading),
 * so the caller draws the stand-in instead.
 */
export function drawBuildingPicture(ctx: CanvasRenderingContext2D, type: string, stage: number, cx: number, cy: number): boolean {
  const list = SOURCES[type];
  if (!list) return false;
  const i = Math.max(0, Math.min(list.length - 1, stage));
  const key = `${type}${i}`;
  const url = list[i];
  if (!url) return false;
  const e = cache.get(key) ?? load(key, url);
  if (!e.img) return false;
  ctx.drawImage(e.img, Math.round(cx - ANCHOR_X / ART_SHRINK), Math.round(cy - ANCHOR_Y / ART_SHRINK));
  return true;
}
