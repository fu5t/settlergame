// Dress the owner's character base: recolour skin and hair for each people, and layer clothes, hats and
// armour onto its 8 facings in the same pixel style. Pure functions on RGBA pixels (no canvas), so they
// can be tested. Skin and hair keep the owner's shading pixel by pixel (hair is found by where it is on the
// head, see sheetInfo); clothes keep the body's light and shade smoothed into a few cloth bands, so muscles
// don't show through like body paint. The owner's outline and silhouette are never changed.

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
/** Facings that show the chest: a shirt's neck opening and a belt buckle are drawn there. */
const OPEN_FRONT = new Set([0, 1, 7]);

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

/** Lightest and darkest a recoloured pixel may get (darker reads as the outline, lighter as a glint). */
const LMIN = 38, LMAX = 242;

/** A colour of the same hue as `t` at luminance L: darker by scaling it, lighter by scaling then whitening. */
function shadeTo(t: RGB, L: number): RGB {
  const s: RGB = [Math.max(3, t[0]), Math.max(3, t[1]), Math.max(3, t[2])];
  const k = L / lum(s[0], s[1], s[2]);
  let c: RGB = [s[0] * k, s[1] * k, s[2] * k];
  const mx = Math.max(c[0], c[1], c[2]);
  if (mx > 255) {
    c = [(c[0] * 255) / mx, (c[1] * 255) / mx, (c[2] * 255) / mx];
    const cl = lum(c[0], c[1], c[2]);
    const u = Math.max(0, Math.min(1, (L - cl) / (255 - cl)));
    c = [c[0] + (255 - c[0]) * u, c[1] + (255 - c[1]) * u, c[2] + (255 - c[2]) * u];
  }
  return c;
}

/** A region's colour on the owner's sheet: average colour and luminance, and its darkest and lightest luminance. */
interface Tone { rgb: RGB; L: number; lo: number; hi: number }

/**
 * Recolour a pixel of a region (hair, a recoloured cloth) to `t`, keeping the owner's light and shade pixel by
 * pixel: the region's spread of luminance is kept (squeezed for a very dark or light colour, to 76% at
 * least), and a share of each pixel's own hue shift (redder shadows, warmer lights) is added back.
 */
function keepShade(p: RGB, t: RGB, st: Tone, hueKeep = 0.5): RGB {
  const L = lum(p[0], p[1], p[2]), T = lum(t[0], t[1], t[2]);
  const below = Math.max(1, st.L - st.lo), above = Math.max(1, st.hi - st.L);
  const g = Math.max(0.76, Math.min(1, (LMAX - LMIN) / (below + above), (T - LMIN) / below, (LMAX - T) / above));
  const c = Math.max(LMIN + below * g, Math.min(LMAX - above * g, T));
  const Lo = Math.max(35, Math.min(252, c + (L - st.L) * g));
  const flat = shadeTo(t, Lo), base = shadeTo(st.rgb, L);
  const ch = (i: number): number => Math.max(0, Math.min(255, Math.round(flat[i]! + (p[i]! - base[i]!) * hueKeep)));
  return [ch(0), ch(1), ch(2)];
}

/** Body classes without the hair test (hair is found by `hairMask`, by where it is on the head). */
function bodyClass(r: number, g: number, b: number, a: number, y: number, dressed: boolean): number {
  const k = classify(r, g, b, a, ROW.sole + 99, dressed);
  // The base's shorts have a pale cream waistband: cloth, though warm.
  if (k === SKIN && !dressed && y >= ROW.waist && y < ROW.crotch && hsl(r, g, b)[1] < 0.5) return CLOTH;
  return k;
}

/** Rows of the head that are hair in every facing (the crown), used to learn a sheet's hair colours. */
const CROWN = [2, 3, 4] as const;
/** Last row a patch of dark hair may start on (above the eyes). */
const SEED_LAST = 8;

/** A colour that can be the owner's hair: a strong warm red-brown, not grey cloth, not a cream kerchief. */
function hairish(r: number, g: number, b: number): boolean {
  const [h, s, l] = hsl(r, g, b);
  return (h >= 330 || h <= 32) && s >= 0.45 && l <= 0.8;
}
/** Darker hair (deep red-brown and red-purple shadows), taken when it joins the hair on the head. */
function darkStrand(r: number, g: number, b: number): boolean {
  const [h, s, l] = hsl(r, g, b);
  return (l < 0.3 && (h >= 300 || h <= 40)) || (l < 0.42 && s >= 0.3 && (h >= 330 || h <= 32));
}

interface SheetInfo { hair: Uint8Array[]; tone: Record<number, Tone> }
const sheetInfos = new WeakMap<Uint8ClampedArray, Map<string, SheetInfo>>();

/**
 * Facts about a sheet worked out once: which pixels of each facing are hair, and each region's colours.
 * Hair is found by place, not colour alone (the owner's hair and skin share hues and even the same light
 * tones): the sheet's hair colours are learned from the crown rows of all facings, then each facing's hair is
 * the connected patch of those colours (and darker strands) grown from the crown, inside the outline, down to
 * the neck; small holes in it are filled.
 */
function sheetInfo(src: Uint8ClampedArray, sheetW: number, dressed: boolean): SheetInfo {
  let per = sheetInfos.get(src);
  if (!per) { per = new Map(); sheetInfos.set(src, per); }
  const key = `${sheetW}|${dressed ? 1 : 0}`;
  const hit = per.get(key);
  if (hit) return hit;
  const facings = Math.max(1, Math.floor(sheetW / ART_W));
  const rgbAt = (f: number, x: number, y: number): [number, number, number, number] => {
    const i = (y * sheetW + f * ART_W + x) * 4;
    return [src[i] ?? 0, src[i + 1] ?? 0, src[i + 2] ?? 0, src[i + 3] ?? 0];
  };
  const pack = (r: number, g: number, b: number): number => (r << 16) | (g << 8) | b;
  const pal = new Set<number>();
  for (let f = 0; f < facings; f++) for (const y of CROWN) for (let x = 0; x < ART_W; x++) {
    const [r, g, b, a] = rgbAt(f, x, y);
    if (a >= 128 && lum(r, g, b) >= 34 && hairish(r, g, b)) pal.add(pack(r, g, b));
  }
  const hair: Uint8Array[] = [];
  const lastRow = ROW.neck + 1;
  for (let f = 0; f < facings; f++) {
    const m = new Uint8Array(ART_W * ART_H);
    const pass = (x: number, y: number): boolean => {
      if (x < 0 || x >= ART_W || y < 0 || y > lastRow) return false;
      const [r, g, b, a] = rgbAt(f, x, y);
      if (a < 128 || lum(r, g, b) < 34) return false;
      return pal.has(pack(r, g, b)) || (y < ROW.chin && darkStrand(r, g, b));
    };
    const stack: number[] = [];
    // Seeds: hair colours on the crown, and dark strands above the eyes (hair showing under a kerchief).
    for (let y = 0; y <= SEED_LAST; y++) for (let x = 0; x < ART_W; x++) {
      const [r, g, b] = rgbAt(f, x, y);
      if (pass(x, y) && (y <= CROWN[CROWN.length - 1]! + 1 ? pal.has(pack(r, g, b)) : darkStrand(r, g, b))) stack.push(x, y);
    }
    while (stack.length) {
      const y = stack.pop()!, x = stack.pop()!;
      if (m[y * ART_W + x] || !pass(x, y)) continue;
      m[y * ART_W + x] = 1;
      stack.push(x + 1, y, x - 1, y, x, y + 1, x, y - 1);
    }
    // Fill single-pixel holes (a stray light or dark pixel inside the hair).
    for (let it = 0; it < 2; it++) {
      const add: number[] = [];
      for (let y = 1; y <= ROW.chin; y++) for (let x = 1; x < ART_W - 1; x++) {
        const i = y * ART_W + x;
        if (m[i]) continue;
        const [r, g, b, a] = rgbAt(f, x, y);
        if (a < 128 || lum(r, g, b) < 34) continue;
        if ((m[i - 1] ?? 0) + (m[i + 1] ?? 0) + (m[i - ART_W] ?? 0) + (m[i + ART_W] ?? 0) >= 3) add.push(i);
      }
      for (const i of add) m[i] = 1;
    }
    hair.push(m);
  }
  // Each region's colours over the whole sheet.
  const acc: Record<number, { r: number; g: number; b: number; Ls: number[] }> = {};
  for (let f = 0; f < facings; f++) for (let y = 0; y < ART_H; y++) for (let x = 0; x < ART_W; x++) {
    const [r, g, b, a] = rgbAt(f, x, y);
    const k = hair[f]![y * ART_W + x] ? HAIR : bodyClass(r, g, b, a, y, dressed);
    if (k === NONE || k === OUTLINE) continue;
    const e = (acc[k] ??= { r: 0, g: 0, b: 0, Ls: [] });
    e.r += r; e.g += g; e.b += b; e.Ls.push(lum(r, g, b));
  }
  const tone: Record<number, Tone> = {};
  for (const [k, e] of Object.entries(acc)) {
    const n = e.Ls.length;
    const Ls = e.Ls.sort((p, q) => p - q);
    tone[Number(k)] = { rgb: [e.r / n, e.g / n, e.b / n], L: Ls.reduce((s, v) => s + v, 0) / n, lo: Ls[0]!, hi: Ls[n - 1]! };
  }
  const info = { hair, tone };
  per.set(key, info);
  return info;
}

/** Which pixels of one facing (32 x 64, 1 = hair) are hair (see sheetInfo). */
export function hairMask(src: Uint8ClampedArray, sheetW: number, facing: number, dressed: boolean): Uint8Array {
  return sheetInfo(src, sheetW, dressed).hair[facing] ?? new Uint8Array(ART_W * ART_H);
}

/** Stand-in tone for a region a sheet doesn't have. */
const NO_TONE: Tone = { rgb: [150, 80, 50], L: 100, lo: 60, hi: 160 };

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

/** What a clothed pixel is made of: each piece gets its own light and shade. */
const F_TOP = 1, F_LEGS = 2, F_BOOTS = 3, F_BELT = 4, F_HAT = 5, F_TABARD = 6, F_SASH = 7;
/** Share of a piece's pixels at or below shadow, mid and light (the rest is highlight). */
const BAND_SPLIT = [0.22, 0.68, 0.92] as const;
/** Smallest luminance steps between cloth bands (fold-shadow, shadow-mid, mid-light, light-highlight). */
const BAND_STEP = [24, 14, 12, 10] as const;
/** Cloth bands used when a piece has no shading to read (deep fold, shadow, mid, light, highlight). */
export const BAND_OFF = [-56, -30, 0, 20, 34] as const;

/**
 * The 5 shades of a cloth colour (deep fold, shadow, mid, light, highlight), `off` the luminance of each band
 * from the middle one, which is the colour itself (moved a little, or the steps squeezed to 80% at most, when
 * it is too dark or light to have shades round it). Shadows lean cool, lights warm, as in the owner's art.
 */
export function clothRamp(t: RGB, off: readonly number[] = BAND_OFF): RGB[] {
  const T = lum(t[0], t[1], t[2]);
  const lo = Math.max(1, -off[0]!), hi = Math.max(1, off[4]!);
  const g = Math.max(0.8, Math.min(1, (LMAX - LMIN) / (lo + hi), (T - LMIN) / lo, (LMAX - T) / hi));
  const c = Math.max(LMIN + lo * g, Math.min(LMAX - hi * g, T));
  return off.map((d, i) => {
    const s = shadeTo(t, Math.max(35, Math.min(252, c + d * g)));
    const w = i < 2 ? [0.97, 0.98, 1.06] : i > 2 ? [1.03, 1.01, 0.96] : [1, 1, 1];
    return [0, 1, 2].map((j) => Math.max(0, Math.min(255, Math.round(s[j]! * w[j]!)))) as RGB;
  });
}

/**
 * Band levels for one piece of cloth from the owner's smoothed shading: each band sits at the average light
 * of its own pixels (so the large-scale light and shade of the body is kept at full strength), with steps
 * no smaller than BAND_STEP so every band shows.
 */
function bandLevels(vals: number[], cut: readonly number[]): number[] {
  const sum = [0, 0, 0, 0, 0], n = [0, 0, 0, 0, 0];
  for (const v of vals) {
    const b = 1 + (v > cut[0]! ? 1 : 0) + (v > cut[1]! ? 1 : 0) + (v > cut[2]! ? 1 : 0);
    sum[b] = sum[b]! + v; n[b] = n[b]! + 1;
  }
  const mid = n[2] ? sum[2]! / n[2]! : 0;
  const lv = [0, 0, 0, 0, 0].map((_, b) => (n[b] ? sum[b]! / n[b]! - mid : BAND_OFF[b]!));
  lv[2] = 0;
  lv[1] = Math.min(lv[1]!, -BAND_STEP[1]);
  lv[3] = Math.max(lv[3]!, BAND_STEP[2]);
  lv[4] = Math.max(lv[4]!, lv[3]! + BAND_STEP[3]);
  lv[0] = lv[1]! - BAND_STEP[0];
  return lv;
}

/** Dress one facing without changing its shape: RAW_W x RAW_H pixels, the art's own rows plus TOP on top. */
export function dressRaw(src: Uint8ClampedArray, sheetW: number, facing: number, o: Outfit, dressed: boolean): Uint8ClampedArray {
  const W = ART_W;
  const H = ART_H + TOP;
  const px = new Uint8ClampedArray(W * H * 4);
  const cls = new Uint8Array(W * H);
  /** Cloth piece of each pixel (F_*), the owner's light and shade there, and a band forced by a fold or hem. */
  const fab = new Uint8Array(W * H);
  const shade = new Float32Array(W * H);
  const force = new Int8Array(W * H).fill(-1);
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
  const info = sheetInfo(src, sheetW, dressed);
  const hm = info.hair[facing] ?? new Uint8Array(ART_W * ART_H);
  const toneOf = (k: number): Tone => info.tone[k] ?? NO_TONE;
  // The middle of the throat (under the chin), for the neck opening of a shirt seen from the front.
  let neckMid = -99;
  if (OPEN_FRONT.has(facing)) {
    let lo = W, hi = -1;
    for (let x = 0; x < W; x++) {
      const si = (ROW.chin * sheetW + facing * ART_W + x) * 4;
      if ((src[si + 3] ?? 0) >= 128 && lum(src[si] ?? 0, src[si + 1] ?? 0, src[si + 2] ?? 0) >= 34) { lo = Math.min(lo, x); hi = Math.max(hi, x); }
    }
    if (hi >= lo) neckMid = (lo + hi) / 2;
  }

  // 1. Copy the facing: skin and hair recoloured keeping the owner's shading; clothed parts marked for step 4.
  for (let y = 0; y < ART_H; y++) {
    for (let x = 0; x < W; x++) {
      const si = (y * sheetW + facing * ART_W + x) * 4;
      const r = src[si] ?? 0, g = src[si + 1] ?? 0, b = src[si + 2] ?? 0, a = src[si + 3] ?? 0;
      let k = bodyClass(r, g, b, a, y, dressed);
      if (k === NONE) continue;
      if (k !== OUTLINE && hm[y * ART_W + x]) k = HAIR;
      const p: RGB = [r, g, b];
      const L = lum(r, g, b);
      const Y = y + TOP, i = Y * W + x;
      let out: RGB = p;
      let f = 0;
      if (k === HAIR) {
        if (hatC && (y <= hatRows || o.hat!.kind === 'hood' || (o.hat!.kind === 'helmet' && y <= 8))) f = F_HAT;
        else out = keepShade(p, hair, toneOf(HAIR));
      } else if (k === SKIN) {
        out = keepHue(skin, p, L);
        if (hatC && y <= hatRows && (o.hat!.kind !== 'hood' || y <= 4 || !face)) f = F_HAT;
        else if (!dressed) {
          if (top && y >= ROW.shoulder && (y <= ROW.waist || (y >= ROW.crotch && y <= hem)) && !(y - ROW.shoulder < 2 && Math.abs(x - neckMid) <= 1.5 - (y - ROW.shoulder))) f = F_TOP;
          else if (legs && y >= ROW.crotch && y < ROW.ankle) f = F_LEGS;
          else if (boots && y >= ROW.ankle) f = F_BOOTS;
        }
        if (o.beard && face && y >= ROW.chin - 2 && y <= ROW.neck) { f = 0; out = keepShade(p, hair, toneOf(SKIN)); }
      } else if (k === CLOTH && !dressed) {
        // With nothing to wear over them, the owner's own shorts and top stay as drawn.
        if (belt && (y === ROW.waist || y === ROW.waist + 1)) f = F_BELT;
        else if (top && y <= hem) f = F_TOP;
        else if (legs) f = F_LEGS;
      }
      set(x, Y, out, k);
      if (f) { fab[i] = f; shade[i] = L - toneOf(k).L; }
    }
  }

  // Bare thigh between the shorts and the crotch (the women's shorts are short) goes under the legs' or the
  // robe's cloth too: skin inside the shorts' width there. The hands hanging beside the hips stay bare.
  let hipL = W, hipR = -1;
  for (let y = ROW.waist + 2; y < ROW.crotch; y++) for (let x = 0; x < W; x++) if (cls[(y + TOP) * W + x] === CLOTH) { hipL = Math.min(hipL, x); hipR = Math.max(hipR, x); }
  if (!dressed && (top || legs)) {
    for (let y = ROW.waist + 1; y < ROW.crotch; y++) for (let x = hipL + 1; x < hipR; x++) {
      const i = (y + TOP) * W + x;
      if (cls[i] !== SKIN || fab[i]) continue;
      const f = top && y <= hem ? F_TOP : legs ? F_LEGS : 0;
      if (!f) continue;
      fab[i] = f;
      const si = (y * sheetW + facing * ART_W + x) * 4;
      shade[i] = lum(src[si] ?? 0, src[si + 1] ?? 0, src[si + 2] ?? 0) - toneOf(SKIN).L;
    }
  }

  // 2. A robe or skirt: one piece of cloth from the belt to the hem. It fills the gap between the legs, the old
  // leg lines become folds, and it is shaded across like the body above it (the torso's light from side to
  // side, carried down), not leg by leg. The hem is the darkest band, with a dark edge where the gap was open.
  if (top && o.robe && !dressed) {
    const prof = new Map<number, number>();
    let pl = W, pr = -1;
    {
      const sum = new Float32Array(W), n = new Float32Array(W);
      for (let y = ROW.waist - 8; y < ROW.waist; y++) for (let x = 0; x < W; x++) {
        const i = (y + TOP) * W + x;
        if (fab[i] !== F_TOP) continue;
        sum[x] = sum[x]! + shade[i]!; n[x] = n[x]! + 1;
      }
      for (let x = 0; x < W; x++) if (n[x]) { prof.set(x, sum[x]! / n[x]!); pl = Math.min(pl, x); pr = Math.max(pr, x); }
    }
    const across = (x: number, sp: [number, number]): number => {
      if (pr < pl) return 0;
      const t = sp[1] > sp[0] ? (x - sp[0]) / (sp[1] - sp[0]) : 0.5;
      const sx = Math.round(pl + t * (pr - pl));
      for (let d = 0; d < W; d++) { const v = prof.get(sx - d) ?? prof.get(sx + d); if (v !== undefined) return v; }
      return 0;
    };
    for (let y = ROW.waist + 2; y <= hem; y++) {
      const sp = span(px, W, y + TOP);
      if (!sp) continue;
      for (let x = sp[0] + 1; x < sp[1]; x++) {
        const i = (y + TOP) * W + x;
        const k = cls[i];
        if (y === hem) {
          if (k === NONE) set(x, y + TOP, [14, 10, 12], OUTLINE);
          else if (k !== OUTLINE) { fab[i] = F_TOP; force[i] = 0; }
          continue;
        }
        if (k === NONE && y >= ROW.crotch - 2) { set(x, y + TOP, top, CLOTH); fab[i] = F_TOP; }
        else if (k === OUTLINE && (y > ROW.crotch || (y >= ROW.crotch - 2 && x > hipL && x < hipR))) { set(x, y + TOP, top, CLOTH); fab[i] = F_TOP; force[i] = 1; continue; }
        if (fab[i] === F_TOP) shade[i] = across(x, sp) - (k === NONE ? 4 : 0);
      }
    }
  }

  // 3. A tabard down the chest, a sash: cloth pieces over the top, shaded the same way.
  const middle = (y: number, fn: (x: number) => void, frac = 1 / 3): void => {
    const sp = span(px, W, y + TOP);
    if (!sp) return;
    const w = sp[1] - sp[0];
    const a = Math.round(sp[0] + w * frac), b = Math.round(sp[1] - w * frac);
    for (let x = a; x <= b; x++) if (cls[(y + TOP) * W + x] !== OUTLINE && (px[((y + TOP) * W + x) * 4 + 3] ?? 0) >= 128) fn(x);
  };
  if (o.tabard) {
    const last = Math.max(hem, ROW.crotch);
    for (let y = ROW.shoulder + 2; y <= last; y++) middle(y, (x) => { const i = (y + TOP) * W + x; fab[i] = F_TABARD; if (y === last) force[i] = 0; }, facing === 2 || facing === 6 ? 0.3 : 0.36);
  }
  if (o.sash) {
    for (let y = ROW.waist - 3; y <= ROW.waist - 1; y++) middle(y, (x) => { const i = (y + TOP) * W + x; fab[i] = F_SASH; if (y === ROW.waist - 1) force[i] = 1; }, 0.2);
  }

  // 4. Cloth: the owner's light and shade, smoothed over a few pixels (muscles and seams of the bare body go)
  // and cut into a few bands (lit side lighter, shadow side darker); darker under the belt and at a hem.
  const colourOf: Record<number, RGB | null> = { [F_TOP]: top, [F_LEGS]: legs, [F_BOOTS]: boots, [F_BELT]: belt, [F_HAT]: hatC, [F_TABARD]: C(o.tabard), [F_SASH]: C(o.sash) };
  for (const f of [F_TOP, F_LEGS, F_BOOTS, F_BELT, F_HAT, F_TABARD, F_SASH]) {
    const col = colourOf[f];
    if (!col) continue;
    const idx: number[] = [];
    for (let i = 0; i < W * H; i++) if (fab[i] === f) idx.push(i);
    if (!idx.length) continue;
    const blur = new Map<number, number>();
    for (const i of idx) {
      if (force[i]! >= 0) continue;
      const x = i % W, y = (i - x) / W;
      let s = 0, n = 0;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const j = (y + dy) * W + x + dx;
        if (x + dx < 0 || x + dx >= W || y + dy < 0 || y + dy >= H || fab[j] !== f || force[j]! >= 0) continue;
        const wgt = Math.abs(dx) + Math.abs(dy) <= 1 ? 2 : Math.abs(dx) === 2 && Math.abs(dy) === 2 ? 0.5 : 1;
        s += shade[j]! * wgt; n += wgt;
      }
      blur.set(i, s / n);
    }
    const vals = [...blur.values()].sort((p, q) => p - q);
    const cut = BAND_SPLIT.map((q) => vals[Math.min(vals.length - 1, Math.floor(vals.length * q))] ?? 0);
    const ramp = clothRamp(col, bandLevels(vals, cut));
    for (const i of idx) {
      const x = i % W, y = (i - x) / W - TOP;
      let band = force[i]!;
      if (band < 0) {
        const v = blur.get(i) ?? 0;
        band = 1 + (v > cut[0]! ? 1 : 0) + (v > cut[1]! ? 1 : 0) + (v > cut[2]! ? 1 : 0);
        if (f === F_TOP && belt && y === ROW.waist + 2) band = Math.min(band, 1);
        if (f === F_TOP && !o.robe && y === hem && hem < ROW.crotch) band = Math.min(band, 1);
        if (f === F_LEGS && boots && y === ROW.ankle - 1) band = Math.min(band, 1);
        if (f === F_BELT) band = y === ROW.waist ? 2 : 1;
        if (f === F_LEGS || f === F_BOOTS) band = Math.min(band, 3); // no shine on trousers and boots
      }
      set(x, y + TOP, ramp[band]!);
    }
  }
  // A buckle on the front of the belt.
  if (belt && OPEN_FRONT.has(facing)) {
    const row: number[] = [];
    for (let x = 0; x < W; x++) if (fab[(ROW.waist + TOP) * W + x] === F_BELT) row.push(x);
    if (row.length >= 4) {
      const m = Math.round((row[0]! + row[row.length - 1]!) / 2) + (facing === 1 ? 2 : facing === 7 ? -2 : 0);
      for (const d of [0, 1]) {
        if (fab[(ROW.waist + TOP) * W + m + d] === F_BELT) set(m + d, ROW.waist + TOP, [200, 164, 88]);
        if (fab[(ROW.waist + 1 + TOP) * W + m + d] === F_BELT) set(m + d, ROW.waist + 1 + TOP, [150, 112, 58]);
      }
    }
  }

  // 5. A cross-belt over one shoulder.
  if (o.crossbelt && facing !== 2 && facing !== 6) {
    const t = hexRgb(o.crossbelt);
    for (let y = ROW.shoulder + 1; y <= ROW.waist - 1; y++) {
      const sp = span(px, W, y + TOP);
      if (!sp) continue;
      const x = Math.round(sp[0] + 4 + ((y - ROW.shoulder) * (sp[1] - sp[0] - 8)) / (ROW.waist - ROW.shoulder));
      for (const d of [0, 1]) if (cls[(y + TOP) * W + x + d] !== OUTLINE) set(x + d, y + TOP, t);
    }
  }

  // 6. Hats that stick out of the head: a brim, a tall shako and its plume.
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

  // 7. Pointed ears and tusks, 3 art pixels big so they survive the shrink.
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

  // 8. A dark outline round anything that now sticks out of the old silhouette (only there: the owner's own
  // edge, drawn with diagonal steps, is left exactly as drawn).
  const solid = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < W && y < H && (px[(y * W + x) * 4 + 3] ?? 0) >= 128;
  const owners = (x: number, y: number): boolean => y >= TOP && y < ART_H + TOP && (src[((y - TOP) * sheetW + facing * ART_W + x) * 4 + 3] ?? 0) >= 128;
  const edge: number[] = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (solid(x, y)) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      if (solid(x + dx, y + dy) && cls[(y + dy) * W + x + dx] !== OUTLINE && !owners(x + dx, y + dy)) { edge.push(x, y); break; }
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
