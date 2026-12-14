// Building pictures, one per stage: picture 0 is the building going up, pictures 1-3 are levels 1-3
// (the Hut goes by hall level instead).
// - The owner's own art (mine, quarry, woodcutter camp, Field, fishing hut, chicken farm, house, and the
//   Hut at hall 1): 256 x 256 art pixels made from the owner's pictures by scripts/building-art.py,
//   shrunk by a whole number on load so it sits on its plot; no smoothing.
// - Every other building: drawn in the owner's style by scripts/building-gen.py (art/buildings/gen), already
//   at screen size (one pixel = one screen pixel, the same as the owner's art after shrinking).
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
import field0 from './art/buildings/field0.png';
import field1 from './art/buildings/field1.png';
import field2 from './art/buildings/field2.png';
import field3 from './art/buildings/field3.png';
import fishinghut0 from './art/buildings/fishinghut0.png';
import fishinghut1 from './art/buildings/fishinghut1.png';
import fishinghut2 from './art/buildings/fishinghut2.png';
import fishinghut3 from './art/buildings/fishinghut3.png';
import chickenfarm0 from './art/buildings/chickenfarm0.png';
import chickenfarm2 from './art/buildings/chickenfarm2.png';
import chickenfarm3 from './art/buildings/chickenfarm3.png';
import house1 from './art/buildings/house1.png';
import house2 from './art/buildings/house2.png';
import house3 from './art/buildings/house3.png';
import house4 from './art/buildings/house4.png';

/** Art pixels per screen pixel at zoom 1 for a 2-tile building (256 art px -> about 85 px; the plot is 64 px wide). */
export const ART_SHRINK = 3;

/** One picture: where it comes from, how much it shrinks, and where the middle of the plot sits in it. */
type Pic = { url: string; shrink: number; ax: number; ay: number };

/**
 * The owner's picture: ay is where the middle of the plot sits (art pixels, before shrinking). Most stand
 * at 158; the Field is flat ground drawn higher, the fishing hut and the house stand lower in their pictures.
 */
const own = (url: string, ay = 158, shrink = ART_SHRINK): Pic => ({ url, shrink, ax: 128, ay });

/** Pictures drawn by scripts/building-gen.py, by file name (e.g. "mill2"). */
const GEN: Record<string, string> = Object.fromEntries(
  Object.entries(import.meta.glob('./art/buildings/gen/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>)
    .map(([path, url]) => [path.slice(path.lastIndexOf('/') + 1, -4), url]),
);
/** Plot size of the generated pictures that are not 2 x 2. */
const GEN_SIZE: Record<string, number> = { well: 1, hut: 3 };
/** A generated picture: (48*size + 32) wide, the plot middle at (width / 2, height - 12*size - 16). */
const gen = (url: string, size: number): Pic => ({ url, shrink: 1, ax: -1, ay: -(12 * size + 16) });

const SOURCES: Record<string, Pic[]> = {
  mine: [mine0, mine1, mine2, mine3].map((u) => own(u)),
  quarry: [quarry0, quarry1, quarry2, quarry3].map((u) => own(u)),
  woodcutter: [woodcutter0, woodcutter1, woodcutter2, woodcutter3].map((u) => own(u)),
  // The Field (type id "farm"): bare posts and seedlings while going up, then ever fuller wheat.
  farm: [field0, field1, field2, field3].map((u) => own(u, 135)),
  // Fishing hut: the run-down shack is the building site, then levels 1-3.
  fishinghut: [fishinghut0, fishinghut1, fishinghut2, fishinghut3].map((u) => own(u, 167)),
  // Chicken farm has 2 levels: the small shelter going up, the fenced pen, the full farm.
  chickenfarm: [chickenfarm0, chickenfarm2, chickenfarm3].map((u) => own(u)),
};
// House: no building-site picture from the owner, so it uses a drawn one; levels 1-3 are the owner's.
SOURCES.house = [gen(GEN.house0 ?? '', 2), ...[house1, house2, house3].map((u) => own(u, 182))];
// The Hut (the village hall) by hall level: the owner's biggest house at hall 1 (shrunk by 2 to fill its
// 3 x 3 plot), then drawn halls: a bigger hall, a stone hall with a bell tower, a keep.
const HUT: Pic[] = [own(house4, 182, 2), ...[2, 3, 4].map((h) => gen(GEN[`hut${h}`] ?? '', 3))];
for (const [name, url] of Object.entries(GEN)) {
  const m = /^([a-z]+)(\d)$/.exec(name);
  if (!m || m[1] === 'hut' || m[1] === 'house') continue;
  const type = m[1]!;
  const list = (SOURCES[type] ??= []);
  list[Number(m[2])] = gen(url, GEN_SIZE[type] ?? 2);
}

type Loaded = { img: HTMLCanvasElement | null; failed: boolean; ax: number; ay: number };
const cache = new Map<string, Loaded>();

/** Does this building type have a picture (the owner's art or one drawn in its style)? */
export function hasBuildingArt(type: string): boolean {
  return type === 'hut' || type in SOURCES;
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

/** "#rrggbb" (or any CSS colour) to [r, g, b]; the realm colour for banner cloth. */
function rgbOf(color: string): [number, number, number] {
  const c = document.createElement('canvas').getContext('2d')!;
  c.fillStyle = color;
  const hex = String(c.fillStyle);
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  return m ? [parseInt(m[1]!, 16), parseInt(m[2]!, 16), parseInt(m[3]!, 16)] : [200, 60, 50];
}

/** Paint banner cloth (pure magenta, and dark magenta for its shade) in the realm colour. */
export function paintBanners(data: Uint8ClampedArray, rgb: [number, number, number]): void {
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 1] !== 0 || data[i] !== data[i + 2] || (data[i + 3] ?? 0) === 0) continue;
    const f = data[i] === 255 ? 1 : data[i] === 170 ? 0.66 : -1;
    if (f < 0) continue;
    data[i] = Math.round(rgb[0] * f);
    data[i + 1] = Math.round(rgb[1] * f);
    data[i + 2] = Math.round(rgb[2] * f);
  }
}

function load(key: string, pic: Pic, color: string): Loaded {
  const entry: Loaded = { img: null, failed: false, ax: 0, ay: 0 };
  cache.set(key, entry);
  const im = new Image();
  im.onload = () => {
    const c = document.createElement('canvas');
    c.width = im.width;
    c.height = im.height;
    const g = c.getContext('2d')!;
    g.drawImage(im, 0, 0);
    const s = pic.shrink > 1
      ? shrinkPixels(g.getImageData(0, 0, im.width, im.height).data, im.width, im.height, pic.shrink)
      : { data: g.getImageData(0, 0, im.width, im.height).data, w: im.width, h: im.height };
    if (pic.shrink === 1) paintBanners(s.data, rgbOf(color));
    const out = document.createElement('canvas');
    out.width = s.w;
    out.height = s.h;
    out.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(s.data), s.w, s.h), 0, 0);
    entry.img = out;
    entry.ax = pic.ax < 0 ? Math.floor(s.w / 2) : pic.ax / pic.shrink;
    entry.ay = pic.ay < 0 ? s.h + pic.ay : pic.ay / pic.shrink;
  };
  im.onerror = () => { entry.failed = true; };
  im.src = pic.url;
  return entry;
}

/**
 * Draw the picture for a building with its plot middle at (cx, cy) in iso pixels.
 * stage 0 = going up, 1-3 = level (for the Hut: its hall level). color = the owner realm's colour, for
 * banners on drawn pictures. Returns false when this type has no picture (or it is still loading),
 * so the caller draws the stand-in instead.
 */
export function drawBuildingPicture(ctx: CanvasRenderingContext2D, type: string, stage: number, cx: number, cy: number, color = '#c0392b', hall = 1): boolean {
  const list = type === 'hut' ? HUT : SOURCES[type];
  if (!list) return false;
  const want = type === 'hut' ? Math.max(1, hall) - 1 : stage;
  // A level past the last picture shows the last; a gap shows the nearest lower one.
  let i = Math.max(0, Math.min(list.length - 1, want));
  while (i > 0 && !list[i]?.url) i--;
  const pic = list[i];
  if (!pic?.url) return false;
  const key = `${type}${i}|${pic.shrink === 1 ? color : ''}`;
  const e = cache.get(key) ?? load(key, pic, color);
  if (!e.img) return false;
  ctx.drawImage(e.img, Math.round(cx - e.ax), Math.round(cy - e.ay));
  return true;
}
