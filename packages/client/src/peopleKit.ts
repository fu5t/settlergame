// Dress the owner's character base: recolour skin and hair for each people, and layer clothes, hats and
// armour onto its 8 facings in the same pixel style. Pure functions on RGBA pixels (no canvas), so they
// can be tested. Clothes keep the owner's shading: every pixel's lightness is carried over to the new colour.

/** One facing of a sheet: 32 x 64 art pixels. */
export const ART_W = 32;
export const ART_H = 64;
/** Rows added above the head so hats and plumes fit. */
const TOP = 6;
/** A dressed frame, padded so it shrinks by 2 or 3 without losing a row or column: 36 x 72 -> 18 x 36 px. */
export const FW = 36;
export const FH = 72;

/** Body rows of the owner's base (the same rig in every facing, and in the Farmer and VillageLeader sheets). */
export const ROW = { headTop: 2, chin: 11, neck: 12, shoulder: 13, waist: 29, crotch: 38, knee: 46, ankle: 53, sole: 61 } as const;

/** Facings that show the face (front, front-right, right, left, front-left). */
const FACE_SEEN = new Set([0, 1, 2, 6, 7]);

export type Hat = { kind: 'cap' | 'hood' | 'helmet' | 'broad' | 'shako' | 'kerchief'; color: string; plume?: string };

/** What a person wears and how their people looks. Colours are '#rrggbb'. */
export interface Outfit {
  skin: string;
  hair: string;
  /** Tunic, coat or armour on the body and arms. */
  top?: string;
  /** Last row the top reaches (default 33: just past the belt). */
  hem?: number;
  /** A robe or skirt: the gap between the legs is filled down to the hem. */
  robe?: boolean;
  legs?: string;
  boots?: string;
  belt?: string;
  hat?: Hat;
  /** A strip in this colour down the middle of the chest (a soldier's tabard). */
  tabard?: string;
  /** A band round the waist. */
  sash?: string;
  /** A belt over one shoulder. */
  crossbelt?: string;
  /** 0 none, 1 short beard, 2 long beard down the chest. */
  beard?: number;
  ears?: 'pointed' | 'round';
  tusks?: boolean;
  /** Taller (+) or shorter (-), in art rows. */
  height?: number;
  /** Broader, in art columns. */
  widen?: number;
}

type RGB = [number, number, number];

export function hexRgb(hex: string): RGB {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h.slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const lum = (r: number, g: number, b: number): number => 0.299 * r + 0.587 * g + 0.114 * b;

function hsl(r: number, g: number, b: number): [number, number, number] {
  const R = r / 255, G = g / 255, B = b / 255;
  const mx = Math.max(R, G, B), mn = Math.min(R, G, B);
  const l = (mx + mn) / 2;
  if (mx === mn) return [0, 0, l];
  const d = mx - mn;
  const s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  let h = mx === R ? (G - B) / d + (G < B ? 6 : 0) : mx === G ? (B - R) / d + 2 : (R - G) / d + 4;
  h *= 60;
  return [h, s, l];
}

/** Pixel classes. */
export const NONE = 0, OUTLINE = 1, SKIN = 2, HAIR = 3, CLOTH = 4, OTHER = 5;

/**
 * Which part of the body a pixel is, from its colour and row. `dressed` sheets (Farmer, VillageLeader)
 * have clothes of many colours, so skin is read more strictly there.
 */
export function classify(r: number, g: number, b: number, a: number, row: number, dressed: boolean): number {
  if (a < 128) return NONE;
  if (lum(r, g, b) < 34) return OUTLINE;
  const [h, s, l] = hsl(r, g, b);
  const warm = h >= 335 || h <= 32;
  if (row <= ROW.chin + 1 && h >= 9 && h <= 34 && s >= 0.45 && ((h >= 14 && l < 0.56) || l < 0.33)) return HAIR;
  if (dressed) return warm && s >= 0.5 && l >= 0.3 && l <= 0.8 ? SKIN : OTHER;
  if (s < 0.25) return CLOTH;
  return warm ? SKIN : OTHER;
}

/** The new colour for a pixel of lightness L, when `ref` is the lightness that maps to `target` itself. */
function tone(t: RGB, L: number, ref: number): RGB {
  const k = L / ref;
  if (k <= 1) return [t[0] * k, t[1] * k, t[2] * k];
  const u = Math.min(1, (k - 1) / (255 / ref - 1)) * 0.6;
  return [t[0] + (255 - t[0]) * u, t[1] + (255 - t[1]) * u, t[2] + (255 - t[2]) * u];
}
const REF = { [SKIN]: 112, [HAIR]: 100, [CLOTH]: 84, [OTHER]: 110 } as Record<number, number>;
/** The base sheets' average skin colour. */
const SKIN_RGB: RGB = [215, 100, 72];
/**
 * Recolour skin keeping the owner's own hue shifts (redder shadows, warmer lights): each channel is scaled
 * from the base's average skin to the person's skin, instead of one flat colour ramp.
 */
function keepHue(t: RGB, p: RGB, L: number): RGB {
  // The person's skin on a plain light-and-shade ramp, plus how far the owner's pixel strays from that ramp
  // on the base skin (the reds in the shadows, the warm lights).
  const flat = tone(t, L, REF[SKIN]!), base = tone(SKIN_RGB, L, REF[SKIN]!);
  const c = (i: number): number => Math.max(0, Math.min(255, flat[i]! + (p[i]! - base[i]!) * 0.7));
  return [c(0), c(1), c(2)];
}
/** Cloth is drawn low in contrast on the base: its light and shade are spread a little when recoloured. */
const clothL = (L: number): number => Math.max(20, Math.min(230, 84 + (L - 80) * 1.5));

/** Leftmost and rightmost solid column of a row (or null). */
function span(px: Uint8ClampedArray, w: number, y: number): [number, number] | null {
  let lo = -1, hi = -1;
  for (let x = 0; x < w; x++) if ((px[(y * w + x) * 4 + 3] ?? 0) >= 128) { if (lo < 0) lo = x; hi = x; }
  return lo < 0 ? null : [lo, hi];
}

/**
 * Dress one facing. `src` is a whole sheet (8 facings side by side, sheetW wide, 64 high).
 * Returns FW x FH pixels, feet on the same rows as the base, the figure centred.
 */
export function dressFrame(src: Uint8ClampedArray, sheetW: number, facing: number, o: Outfit, dressed: boolean): Uint8ClampedArray {
  return shapeFrame(dressRaw(src, sheetW, facing, o, dressed), RAW_W, RAW_H, 0, 0, o, FW, FH);
}

/** Width and height of a dressed facing before its shape (height/width) is applied: the art plus TOP rows. */
export const RAW_W = ART_W;
export const RAW_H = ART_H + TOP;
/** Rows added above the head (exported for the rig). */
export const RAW_TOP = TOP;

/** Dress one facing without changing its shape: RAW_W x RAW_H pixels, the art's own rows plus TOP on top. */
export function dressRaw(src: Uint8ClampedArray, sheetW: number, facing: number, o: Outfit, dressed: boolean): Uint8ClampedArray {
  const W = ART_W;
  const H = ART_H + TOP;
  const px = new Uint8ClampedArray(W * H * 4);
  const cls = new Uint8Array(W * H);
  const set = (x: number, y: number, c: RGB, k?: number): void => {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const i = (y * W + x) * 4;
    px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2]; px[i + 3] = 255;
    if (k !== undefined) cls[y * W + x] = k;
  };
  const C = (hex: string | undefined): RGB | null => (hex ? hexRgb(hex) : null);
  const skin = hexRgb(o.skin), hair = hexRgb(o.hair);
  const top = C(o.top), legs = C(o.legs), boots = C(o.boots), belt = C(o.belt);
  const hatC = o.hat ? hexRgb(o.hat.color) : null;
  const hem = o.hem ?? 33;
  const face = FACE_SEEN.has(facing);
  const hatRows = !o.hat ? -1 : o.hat.kind === 'hood' ? ROW.chin + 1 : o.hat.kind === 'helmet' ? 6 : o.hat.kind === 'kerchief' ? 4 : 5;

  // 1. Copy the facing, recolouring each pixel by what it is and where it is.
  for (let y = 0; y < ART_H; y++) {
    for (let x = 0; x < W; x++) {
      const si = (y * sheetW + facing * ART_W + x) * 4;
      const r = src[si] ?? 0, g = src[si + 1] ?? 0, b = src[si + 2] ?? 0, a = src[si + 3] ?? 0;
      const k = classify(r, g, b, a, y, dressed);
      if (k === NONE) continue;
      const L = lum(r, g, b);
      const Y = y + TOP;
      let out: RGB = [r, g, b];
      if (k === HAIR) {
        out = hatC && (y <= hatRows || o.hat!.kind === 'hood' || (o.hat!.kind === 'helmet' && y <= 8)) ? tone(hatC, L, REF[HAIR]!) : tone(hair, L, REF[HAIR]!);
      } else if (k === SKIN) {
        out = keepHue(skin, [r, g, b], L);
        if (hatC && y <= hatRows && (o.hat!.kind !== 'hood' || y <= 4 || !face)) out = tone(hatC, L, REF[SKIN]!);
        else if (!dressed) {
          if (top && y >= ROW.neck && (y <= ROW.waist || (y >= ROW.crotch && y <= hem))) out = tone(top, L, REF[SKIN]!);
          else if (legs && y >= ROW.crotch && y < ROW.ankle) out = tone(legs, L, REF[SKIN]!);
          else if (boots && y >= ROW.ankle) out = tone(boots, L, REF[SKIN]!);
        }
        if (o.beard && face && y >= ROW.chin - 2 && y <= ROW.neck) out = tone(hair, L, REF[SKIN]!);
      } else if (k === CLOTH && !dressed) {
        const cl = clothL(L);
        out = tone([118, 124, 128], cl, REF[CLOTH]!);
        if (top && y <= hem) out = tone(top, cl, REF[CLOTH]!);
        else if (legs) out = tone(legs, cl, REF[CLOTH]!);
        if (belt && (y === ROW.waist || y === ROW.waist + 1)) out = tone(belt, cl, REF[CLOTH]!);
      }
      set(x, Y, out, k);
    }
  }

  // 2. A robe or skirt fills the gap between the legs down to the hem; the hem gets a dark edge.
  if (top && o.robe && !dressed) {
    for (let y = ROW.crotch - 2; y <= hem; y++) {
      const sp = span(px, W, y + TOP);
      if (!sp) continue;
      for (let x = sp[0] + 1; x < sp[1]; x++) {
        const k = cls[(y + TOP) * W + x];
        if (y === hem) set(x, y + TOP, [14, 10, 12], OUTLINE);
        else if (k === NONE) set(x, y + TOP, tone(top, 84 + ((x + y) % 3) * 6, 105), CLOTH);
        else if (k === OUTLINE) set(x, y + TOP, tone(top, 62, 105), CLOTH);
      }
    }
  }

  // 3. A tabard down the chest, a sash, a cross-belt.
  const middle = (y: number, fn: (x: number) => void, frac = 1 / 3): void => {
    const sp = span(px, W, y + TOP);
    if (!sp) return;
    const w = sp[1] - sp[0];
    const a = Math.round(sp[0] + w * frac), b = Math.round(sp[1] - w * frac);
    for (let x = a; x <= b; x++) if (cls[(y + TOP) * W + x] !== OUTLINE && (px[((y + TOP) * W + x) * 4 + 3] ?? 0) >= 128) fn(x);
  };
  if (o.tabard) {
    const t = hexRgb(o.tabard);
    for (let y = ROW.shoulder + 2; y <= Math.max(hem, ROW.crotch); y++) middle(y, (x) => set(x, y + TOP, tone(t, y === Math.max(hem, ROW.crotch) ? 60 : 100 - (x % 2) * 6, 105)), facing === 2 || facing === 6 ? 0.3 : 0.36);
  }
  if (o.sash) {
    const t = hexRgb(o.sash);
    for (let y = ROW.waist - 3; y <= ROW.waist - 1; y++) middle(y, (x) => set(x, y + TOP, tone(t, y === ROW.waist - 1 ? 80 : 105, 105)), 0.2);
  }
  if (o.crossbelt && facing !== 2 && facing !== 6) {
    const t = hexRgb(o.crossbelt);
    for (let y = ROW.shoulder + 1; y <= ROW.waist - 1; y++) {
      const sp = span(px, W, y + TOP);
      if (!sp) continue;
      const x = Math.round(sp[0] + 4 + ((y - ROW.shoulder) * (sp[1] - sp[0] - 8)) / (ROW.waist - ROW.shoulder));
      for (const d of [0, 1]) if (cls[(y + TOP) * W + x + d] !== OUTLINE) set(x + d, y + TOP, t);
    }
  }

  // 4. Hats that stick out of the head: a brim, a tall shako and its plume.
  const head = span(px, W, 6 + TOP);
  if (o.hat && hatC && head) {
    const [l, r] = head;
    if (o.hat.kind === 'broad') {
      for (let x = l - 3; x <= r + 3; x++) { set(x, 5 + TOP, tone(hatC, 90, 105), CLOTH); set(x, 6 + TOP, tone(hatC, 60, 105), CLOTH); }
    } else if (o.hat.kind === 'cap') {
      for (let x = l - 1; x <= r + 1; x++) set(x, 5 + TOP, tone(hatC, 80, 105), CLOTH);
    } else if (o.hat.kind === 'shako') {
      for (let y = -4; y <= 4; y++) for (let x = l + 1; x <= r - 1; x++) set(x, y + TOP, tone(hatC, y === 4 ? 150 : x === l + 1 ? 120 : 95, 105), CLOTH);
      if (o.hat.plume) {
        const p = hexRgb(o.hat.plume), m = Math.round((l + r) / 2);
        for (let y = -6; y <= -5; y++) for (let x = m - 1; x <= m + 1; x++) set(x, y + TOP, p, CLOTH);
      }
    } else if (o.hat.kind === 'helmet' && face) {
      const m = Math.round((l + r) / 2) + (facing === 2 ? 2 : facing === 6 ? -2 : 0);
      for (let y = 6; y <= 9; y++) set(m, y + TOP, tone(hatC, 80, 105), CLOTH); // nose guard
    }
  }

  // 5. Pointed ears and tusks, 3 art pixels big so they survive the shrink.
  if (head && o.ears === 'pointed' && facing !== 2 && facing !== 6) {
    const [l, r] = head;
    const c = tone(skin, 120, 150);
    for (const [ex, dir] of [[l, -1], [r, 1]] as const) {
      for (const [y, a, b] of [[5, 3, 3], [6, 2, 3], [7, 1, 2], [8, 1, 1]] as const) for (let d = a; d <= b; d++) set(ex + dir * d, y + TOP, c, SKIN);
    }
  }
  if (head && o.tusks && face) {
    const m = Math.round((head[0] + head[1]) / 2) + (facing === 2 ? 3 : facing === 6 ? -3 : 0);
    for (const x of facing === 2 || facing === 6 ? [m] : [m - 3, m + 2]) for (let y = 9; y <= 11; y++) for (let d = 0; d < 2; d++) set(x + d, y + TOP, [240, 236, 220], CLOTH);
  }
  if (o.beard === 2 && face && !dressed) {
    const h = hair;
    for (let y = ROW.neck; y <= ROW.neck + 6; y++) middle(y, (x) => set(x, y + TOP, tone(h, 100 - (y - ROW.neck) * 6 - (x % 2) * 8, 112)), 0.36 + (y - ROW.neck) * 0.015);
  }

  // 6. A dark outline round anything that now sticks out of the old silhouette.
  const solid = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < W && y < H && (px[(y * W + x) * 4 + 3] ?? 0) >= 128;
  const edge: number[] = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (solid(x, y)) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      if (solid(x + dx, y + dy) && cls[(y + dy) * W + x + dx] !== OUTLINE) { edge.push(x, y); break; }
    }
  }
  for (let i = 0; i < edge.length; i += 2) set(edge[i]!, edge[i + 1]!, [14, 10, 12], OUTLINE);

  return px;
}

/**
 * Shape a picture that holds a dressed body (its raw frame's top-left at (bx, by)): taller or shorter (rows of
 * the legs, then the body), broader (columns in the middle). Returns ow x oh pixels, bottom rows aligned (the
 * feet stay where they were), the figure centred sideways the same way.
 */
export function shapeFrame(px: Uint8ClampedArray, w: number, h: number, bx: number, by: number, o: Outfit, ow: number, oh: number): Uint8ClampedArray {
  const H = h;
  const W = w;
  const span = (yy: number): [number, number] | null => {
    let l = -1, r = -1;
    for (let x = 0; x < W; x++) if ((px[(yy * W + x) * 4 + 3] ?? 0) >= 128) { if (l < 0) l = x; r = x; }
    return l < 0 ? null : [l, r];
  };
  let rows = Array.from({ length: H }, (_, i) => i);
  const dh = Math.round(o.height ?? 0);
  if (dh < 0) {
    const drop = [41, 49, 43, 51, 45, 21, 23, 19, 25, 47, 39, 17].slice(0, -dh).map((r) => r + TOP + by);
    rows = rows.filter((r) => !drop.includes(r));
  } else if (dh > 0) {
    const dup = [48, 42, 50, 44, 22, 20].slice(0, dh).map((r) => r + TOP + by);
    rows = rows.flatMap((r) => (dup.includes(r) ? [r, r] : [r]));
  }
  let cols = Array.from({ length: W }, (_, i) => i);
  const dw = Math.max(0, Math.round(o.widen ?? 0));
  if (dw > 0) {
    const sp = span(20 + TOP + by);
    const mid = sp ? Math.round((sp[0] + sp[1]) / 2) : 16 + bx;
    cols = cols.flatMap((c) => (c === mid ? Array(dw + 1).fill(c) : [c]));
  }
  const out = new Uint8ClampedArray(ow * oh * 4);
  const ox = Math.floor((ow - cols.length) / 2);
  const oy = oh - rows.length;
  rows.forEach((sy, y) => {
    if (y + oy < 0 || y + oy >= oh) return;
    cols.forEach((sx, x) => {
      const i = (sy * W + sx) * 4;
      if ((px[i + 3] ?? 0) < 128 || x + ox < 0 || x + ox >= ow) return;
      const o2 = ((y + oy) * ow + x + ox) * 4;
      out[o2] = px[i]!; out[o2 + 1] = px[i + 1]!; out[o2 + 2] = px[i + 2]!; out[o2 + 3] = 255;
    });
  });
  return out;
}

/** A short key for caching a dressed sheet. */
export function outfitKey(o: Outfit): string {
  return JSON.stringify(o);
}

/** Outline colour of the small figures: a warm near-black like the owner's own outline, not pure black. */
/** The outline colour of the small figures. */
export const LINE: RGB = [38, 24, 20];

/**
 * Shrink a dressed frame by k for the village view. Each k x k block keeps one of its own pixels (the coloured
 * pixel closest to the block's average), so the owner's colours and shading stay crisp instead of being
 * blended to mud; a block that is mostly the owner's dark lines stays a dark line (keeps arms apart from the
 * body). No outline yet (see outlineSmall): poses move parts of this small picture by whole pixels, and the
 * outline is drawn once, round the final shape. The result is one pixel wider on each side than w / k.
 */
export function shrinkCore(src: Uint8ClampedArray, w: number, h: number, k: number): { data: Uint8ClampedArray; w: number; h: number } {
  const iw = Math.floor(w / k), ih = Math.floor(h / k);
  const ow = iw + 2, oh = ih;
  const out = new Uint8ClampedArray(ow * oh * 4);
  for (let y = 0; y < ih; y++) {
    for (let x = 0; x < iw; x++) {
      let n = 0, m = 0, r = 0, g = 0, b = 0;
      const cols: number[] = [];
      for (let dy = 0; dy < k; dy++) for (let dx = 0; dx < k; dx++) {
        const i = ((y * k + dy) * w + x * k + dx) * 4;
        if ((src[i + 3] ?? 0) < 128) continue;
        n++;
        const pr = src[i]!, pg = src[i + 1]!, pb = src[i + 2]!;
        if (lum(pr, pg, pb) >= 34) { m++; r += pr; g += pg; b += pb; cols.push(i); }
      }
      if (n * 2 < k * k) continue;
      const o = (y * ow + x + 1) * 4;
      if (m === 0 || (n - m) * 4 >= k * k * 3) {
        out[o] = LINE[0]; out[o + 1] = LINE[1]; out[o + 2] = LINE[2];
      } else {
        r /= m; g /= m; b /= m;
        let best = cols[0]!, bd = Infinity;
        for (const i of cols) {
          const d = (src[i]! - r) ** 2 * 0.3 + (src[i + 1]! - g) ** 2 * 0.59 + (src[i + 2]! - b) ** 2 * 0.11;
          if (d < bd) { bd = d; best = i; }
        }
        out[o] = src[best]!; out[o + 1] = src[best + 1]!; out[o + 2] = src[best + 2]!;
      }
      out[o + 3] = 255;
    }
  }
  return { data: out, w: ow, h: oh };
}

/** True for the outline colour (the owner's dark lines after shrinking, and the fresh outline). */
function isLine(d: Uint8ClampedArray, i: number): boolean {
  return d[i + 3]! > 0 && d[i] === LINE[0] && d[i + 1] === LINE[1] && d[i + 2] === LINE[2];
}

/**
 * Give a small figure a clean outline exactly one pixel wide. The owner's own dark edge lines that sit on the
 * outside of the shape are taken off first (they would double up with the fresh outline into a 2-3 pixel
 * smudge; two layers at most), single stray pixels are dropped, then one warm line goes round the shape (4-neighbours only, so
 * corners stay crisp). Lines inside the figure (between arm and body, between the legs) are kept.
 */
export function outlineSmall(d: Uint8ClampedArray, w: number, h: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(d);
  const solid = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < w && y < h && out[(y * w + x) * 4 + 3]! > 0;
  // Outside = transparent pixels reachable from the frame's edge.
  for (let pass = 0; pass < 2; pass++) {
    const outside = new Uint8Array(w * h);
    const stack: number[] = [];
    for (let x = 0; x < w; x++) { stack.push(x, 0, x, h - 1); }
    for (let y = 0; y < h; y++) { stack.push(0, y, w - 1, y); }
    while (stack.length) {
      const y = stack.pop()!, x = stack.pop()!;
      if (x < 0 || y < 0 || x >= w || y >= h || outside[y * w + x] || solid(x, y)) continue;
      outside[y * w + x] = 1;
      stack.push(x + 1, y, x - 1, y, x, y + 1, x, y - 1);
    }
    const touchesOutside = (x: number, y: number): boolean =>
      (x > 0 && outside[y * w + x - 1] === 1) || (x < w - 1 && outside[y * w + x + 1] === 1) || (y > 0 && outside[(y - 1) * w + x] === 1) || (y < h - 1 && outside[(y + 1) * w + x] === 1) ||
      x === 0 || y === 0 || x === w - 1 || y === h - 1;
    // Peel the owner's dark lines off the outside edge (one layer), and loose single pixels.
    const peel: number[] = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (!solid(x, y)) continue;
      const nb = (solid(x - 1, y) ? 1 : 0) + (solid(x + 1, y) ? 1 : 0) + (solid(x, y - 1) ? 1 : 0) + (solid(x, y + 1) ? 1 : 0);
      if (nb === 0 || (isLine(out, i) && touchesOutside(x, y) && nb < 4)) peel.push(i);
    }
    for (const i of peel) out[i + 3] = 0;
  }
  // A fresh line round whatever is left.
  const edge: number[] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (solid(x, y)) continue;
    if (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1)) edge.push((y * w + x) * 4);
  }
  for (const i of edge) { out[i] = LINE[0]; out[i + 1] = LINE[1]; out[i + 2] = LINE[2]; out[i + 3] = 255; }
  return out;
}

/** Shrink and outline a standing frame (see shrinkCore and outlineSmall). */
export function shrinkPerson(src: Uint8ClampedArray, w: number, h: number, k: number): { data: Uint8ClampedArray; w: number; h: number } {
  const s = shrinkCore(src, w, h, k);
  return { data: outlineSmall(s.data, s.w, s.h), w: s.w, h: s.h };
}
