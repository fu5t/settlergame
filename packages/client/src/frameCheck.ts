// Automatic frame checker for posed people frames: compares one posed frame against the owner's dressed
// drawing of the same facing and lists what an animator (or the owner) would reject, with pixel positions.
// Pure functions on RGBA pixels (no DOM), so tests and the harness (harness/checkFrames.ts) can run it.
//
// Checks (each failure names its check, a value, the limit it broke and the pixels to mark):
//  offModel     colours that are not in the drawing's palette (optionally allowing outline colours and
//               palette colours darkened by given factors).
//  invented     segment fidelity: each row band (head, torso, hips, legs, feet) is matched to the drawing at
//               its best whole-pixel shift; pixels that match nothing there (or one pixel round) are invented.
//  components   8-connected pieces: more pieces than the drawing has = something floating / detached.
//  neck         head not joined to the neck, or the head shifted sideways from the neck vs the drawing.
//  headTurn     the head matches another facing's head better than its own (head facing elsewhere).
//  ankle        a foot piece not joined to its leg (or joined by a single pixel where the drawing has more).
//  shading      a band lost > 40% of its colours or contrast, or has a big flat one-colour patch.
//  outline      dark (lum < 34) edge pixels forming lines thicker than 1 px where the drawing has none.
//  noise        isolated pixels (no neighbour of a similar colour), in hand zones or over the whole figure.
//  limbMissing  far fewer pixels left or right of the torso than the drawing (an arm vanished).
import { RAW_TOP, ROW } from './peopleKit';

export interface Img {
  w: number;
  h: number;
  data: Uint8ClampedArray;
}
/** Rows y0..y1 (inclusive) of the reference frame. `split`: fit the left and right halves on their own (legs). */
export interface Band {
  name: string;
  y0: number;
  y1: number;
  split?: boolean;
}
/** x0, y0, x1, y1 (inclusive). */
export type Rect = [number, number, number, number];
/** A zone to check for noise: where it is in the frame and where the same part is in the reference. */
export interface Zone {
  name: string;
  frame: Rect;
  ref: Rect;
}
export type CheckName =
  | 'offModel' | 'invented' | 'components' | 'neck' | 'headTurn' | 'ankle' | 'shading' | 'outline' | 'noise' | 'limbMissing'
  | 'holes' | 'ground';

export interface Limits {
  /** Largest share of off-palette pixels. */
  offModel: number;
  /** Largest share of invented pixels in one band. */
  invented: number;
  /** Most extra 8-connected pieces beyond the reference's count. */
  components: number;
  /** Most sideways change (px) of head centre vs neck centre, compared with the reference. */
  neckDx: number;
  /** Largest share of a band's colours or contrast that may be lost. */
  shadeLoss: number;
  /** A flat patch may be at most this many times the reference's largest flat patch (plus 8 px). */
  flatPatch: number;
  /** Most new thick-outline spots. */
  thickOutline: number;
  /** Most extra isolated pixels in a zone; over the whole figure it is 2x this. */
  noise: number;
  /** Smallest share of the reference's pixels left/right of the torso that must remain. */
  limbKeep: number;
  /** Another facing's head must beat the own one by this share to count as a turned head. */
  headMargin: number;
  /** Most enclosed see-through pixels beyond the reference's (slits between legs, gaps closed off). */
  holes: number;
}
export const DEFAULT_LIMITS: Limits = {
  offModel: 0.02, invented: 0.15, components: 0, neckDx: 1, shadeLoss: 0.4, flatPatch: 1.5,
  thickOutline: 3, noise: 2, limbKeep: 0.5, headMargin: 0.1, holes: 0,
};

export interface CheckOpts {
  /** Where the reference's (0, 0) sits in the frame when nothing moves (BX, BY for posed frames). */
  ox?: number;
  oy?: number;
  /** Row bands in reference rows (default: from peopleKit ROW + RAW_TOP). */
  bands?: Band[];
  /** Row (reference) just under the chin: the neck. */
  neckRow?: number;
  /** Colours allowed besides the palette (the outline ink). */
  extraColours?: [number, number, number][];
  /** Palette colours darkened by these factors are allowed too (e.g. [0.8, 0.85] for far limbs). */
  shadeScales?: number[];
  /** Frame-sized; non-zero = a tool or prop pixel (left out of every check, but it may join pieces). */
  mask?: Uint8Array | null;
  /** Segment fidelity: any outline-dark pixel (lum < 34) matches any other (a redrawn outline in a slightly
   *  different ink is not invented). Default true. */
  inkAlike?: boolean;
  /** Largest band shift searched (px). */
  maxShift?: number;
  /** Zones for the noise check (hands). */
  zones?: Zone[];
  /** Reference frames of all facings (same size as ref), for the head-direction check, and this facing. */
  heads?: (Img | null)[];
  facing?: number;
  /** Both feet are meant to stand on the ground (idle, work): the lowest row must be the drawing's lowest row. */
  planted?: boolean;
  limits?: Partial<Limits>;
}

export interface Failure {
  check: CheckName;
  band?: string;
  msg: string;
  value: number;
  limit: number;
  /** Frame pixels to mark (capped). */
  px: [number, number][];
  /** Share of the score this failure takes away (0.05-0.25). */
  penalty: number;
}
export interface BandFit {
  name: string;
  dx: number;
  dy: number;
  /** Opaque frame pixels in the band, how many matched exactly at the shift, how many matched nothing. */
  total: number;
  matched: number;
  invented: number;
}
export interface FrameReport {
  pass: boolean;
  /** 100 = no failures; each failure takes 5-25% off what is left. */
  score: number;
  failures: Failure[];
  fits: BandFit[];
  metrics: Record<string, number>;
}

const T = RAW_TOP;
/** Default bands of a dressed raw frame (32 x 70). */
export const DEFAULT_BANDS: Band[] = [
  { name: 'head', y0: 0, y1: ROW.chin + T },
  { name: 'torso', y0: ROW.neck + T, y1: ROW.waist + T - 1 },
  { name: 'hips', y0: ROW.waist + T, y1: ROW.crotch + T },
  { name: 'legs', y0: ROW.crotch + T + 1, y1: ROW.ankle + T - 1, split: true },
  { name: 'feet', y0: ROW.ankle + T, y1: 69, split: true },
];
const MAX_PX = 300;

export const lum = (r: number, g: number, b: number): number => 0.299 * r + 0.587 * g + 0.114 * b;
const DARK = 34;
const lumOf = (c: number): number => lum(c >> 16, (c >> 8) & 255, c & 255);

/** A tiny read helper around an RGBA image (and an optional ignore mask). */
class View {
  constructor(public img: Img, public mask: Uint8Array | null = null) {}
  on(x: number, y: number): boolean {
    const { w, h, data } = this.img;
    return x >= 0 && y >= 0 && x < w && y < h && data[(y * w + x) * 4 + 3]! > 0;
  }
  /** Opaque and not masked. */
  body(x: number, y: number): boolean {
    return this.on(x, y) && !(this.mask && this.mask[y * this.img.w + x]);
  }
  rgb(x: number, y: number): number {
    const i = (y * this.img.w + x) * 4, d = this.img.data;
    return (d[i]! << 16) | (d[i + 1]! << 8) | d[i + 2]!;
  }
  l(x: number, y: number): number {
    const i = (y * this.img.w + x) * 4, d = this.img.data;
    return lum(d[i]!, d[i + 1]!, d[i + 2]!);
  }
  dark(x: number, y: number): boolean {
    return this.body(x, y) && this.l(x, y) < DARK;
  }
}

const N8: [number, number][] = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];
const N4: [number, number][] = [[0, -1], [-1, 0], [1, 0], [0, 1]];
const cdist = (a: number, b: number): number =>
  Math.abs((a >> 16) - (b >> 16)) + Math.abs(((a >> 8) & 255) - ((b >> 8) & 255)) + Math.abs((a & 255) - (b & 255));

/** Connected pieces (8-neighbour) of the pixels `inside` accepts, within rows y0..y1. */
function pieces(w: number, y0: number, y1: number, inside: (x: number, y: number) => boolean): [number, number][][] {
  const seen = new Set<number>();
  const out: [number, number][][] = [];
  for (let y = y0; y <= y1; y++) for (let x = 0; x < w; x++) {
    const k = y * w + x;
    if (seen.has(k) || !inside(x, y)) continue;
    const comp: [number, number][] = [];
    const st = [k];
    seen.add(k);
    while (st.length) {
      const c = st.pop()!;
      const cx = c % w, cy = (c - cx) / w;
      comp.push([cx, cy]);
      for (const [dx, dy] of N8) {
        const X = cx + dx, Y = cy + dy;
        if (X < 0 || X >= w || Y < y0 || Y > y1) continue;
        const k2 = Y * w + X;
        if (seen.has(k2) || !inside(X, Y)) continue;
        seen.add(k2);
        st.push(k2);
      }
    }
    out.push(comp);
  }
  return out;
}

/** Fit pixels of the frame (rows fy0..fy1, columns fx0..fx1) onto the reference at the best whole-pixel shift. */
function fit(F: View, R: View, ox: number, oy: number, fy0: number, fy1: number, fx0: number, fx1: number, maxShift: number, inkAlike: boolean) {
  const same = (a: number, b: number): boolean => a === b || (inkAlike && lumOf(a) < DARK && lumOf(b) < DARK);
  const pts: [number, number, number][] = [];
  for (let y = Math.max(0, fy0); y <= Math.min(F.img.h - 1, fy1); y++)
    for (let x = Math.max(0, fx0); x <= Math.min(F.img.w - 1, fx1); x++) if (F.body(x, y)) pts.push([x, y, F.rgb(x, y)]);
  let best = { dx: 0, dy: 0, m: -1 };
  for (let dy = -maxShift; dy <= maxShift; dy++) for (let dx = -maxShift; dx <= maxShift; dx++) {
    let m = 0;
    for (const [x, y, c] of pts) {
      const rx = x - ox - dx, ry = y - oy - dy;
      if (R.on(rx, ry) && same(c, R.rgb(rx, ry))) m++;
    }
    const better = m > best.m || (m === best.m && Math.abs(dx) + Math.abs(dy) < Math.abs(best.dx) + Math.abs(best.dy));
    if (better) best = { dx, dy, m };
  }
  // Invented: no matching reference pixel at the shift or one pixel round it.
  const invented: [number, number][] = [];
  for (const [x, y, c] of pts) {
    let ok = false;
    for (let j = -1; j <= 1 && !ok; j++) for (let i = -1; i <= 1 && !ok; i++) {
      const rx = x - ox - best.dx + i, ry = y - oy - best.dy + j;
      if (R.on(rx, ry) && same(c, R.rgb(rx, ry))) ok = true;
    }
    if (!ok) invented.push([x, y]);
  }
  return { dx: best.dx, dy: best.dy, total: pts.length, matched: Math.max(0, best.m), invented };
}

/** Mean x of the pixels `inside` accepts in rows y0..y1, columns x0..x1 (NaN if none). */
function meanX(V: View, y0: number, y1: number, x0: number, x1: number): number {
  let s = 0, n = 0;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (V.body(x, y)) { s += x; n++; }
  return n ? s / n : NaN;
}
function extentX(V: View, y0: number, y1: number): [number, number] {
  let a = Infinity, b = -Infinity;
  for (let y = y0; y <= y1; y++) for (let x = 0; x < V.img.w; x++) if (V.body(x, y)) { a = Math.min(a, x); b = Math.max(b, x); }
  return [a, b];
}

/** Band stats for the shading check: colours (outline left out), luminance range, largest flat 4-connected patch. */
function shadeStats(V: View, y0: number, y1: number) {
  const cols = new Set<number>();
  let lo = Infinity, hi = -Infinity;
  const ys = Math.max(0, y0), ye = Math.min(V.img.h - 1, y1);
  for (let y = ys; y <= ye; y++) for (let x = 0; x < V.img.w; x++) {
    if (!V.body(x, y)) continue;
    const l = V.l(x, y);
    if (l < DARK) continue;
    cols.add(V.rgb(x, y));
    lo = Math.min(lo, l); hi = Math.max(hi, l);
  }
  let flat = 0;
  let flatPx: [number, number][] = [];
  const seen = new Set<number>();
  const w = V.img.w;
  for (let y = ys; y <= ye; y++) for (let x = 0; x < w; x++) {
    const k = y * w + x;
    if (seen.has(k) || !V.body(x, y) || V.l(x, y) < DARK) continue;
    const c = V.rgb(x, y);
    const comp: [number, number][] = [];
    const st = [k];
    seen.add(k);
    while (st.length) {
      const q = st.pop()!;
      const qx = q % w, qy = (q - qx) / w;
      comp.push([qx, qy]);
      for (const [dx, dy] of N4) {
        const X = qx + dx, Y = qy + dy;
        if (X < 0 || X >= w || Y < ys || Y > ye) continue;
        const k2 = Y * w + X;
        if (seen.has(k2) || !V.body(X, Y) || V.rgb(X, Y) !== c) continue;
        seen.add(k2);
        st.push(k2);
      }
    }
    if (comp.length > flat) { flat = comp.length; flatPx = comp; }
  }
  return { colours: cols.size, range: cols.size ? hi - lo : 0, flat, flatPx };
}

/** Dark silhouette-edge pixels with another dark pixel right behind them (an outline 2+ px thick). */
function thickSpots(V: View): [number, number][] {
  const out: [number, number][] = [];
  for (let y = 0; y < V.img.h; y++) for (let x = 0; x < V.img.w; x++) {
    if (!V.dark(x, y)) continue;
    for (const [dx, dy] of N4) {
      if (V.on(x + dx, y + dy)) continue;
      // Outside is at (x+dx, y+dy): walk inward over dark pixels. Two dark then colour = a thick outline;
      // an all-dark sliver 2 px wide is two outlines back to back (fine), 3+ px is a blob of ink. The pixel
      // behind must be inside the figure (no empty side): on a diagonal the line steps, which is still 1 px.
      const inner = (X: number, Y: number): boolean => N4.every(([a, b]) => V.on(X + a, Y + b));
      if (!V.dark(x - dx, y - dy) || !inner(x - dx, y - dy)) continue;
      let n = 1, ix = x - dx, iy = y - dy;
      while (n < 4 && V.dark(ix, iy)) { n++; ix -= dx; iy -= dy; }
      if (V.on(ix, iy) || n >= 3) { out.push([x, y]); break; }
    }
  }
  return out;
}

/** Isolated pixels: no 8-neighbour of a similar colour, inside rect r (or everywhere). */
function isolated(V: View, r?: Rect): [number, number][] {
  const [x0, y0, x1, y1] = (r ?? [0, 0, V.img.w - 1, V.img.h - 1]).map(Math.round) as Rect;
  const out: [number, number][] = [];
  for (let y = Math.max(0, y0); y <= Math.min(V.img.h - 1, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(V.img.w - 1, x1); x++) {
    if (!V.body(x, y)) continue;
    const c = V.rgb(x, y);
    let alike = false;
    for (const [dx, dy] of N8) {
      // Next to a tool pixel nothing can be said: count it as fine.
      if (V.on(x + dx, y + dy) && (!V.body(x + dx, y + dy) || cdist(V.rgb(x + dx, y + dy), c) <= 48)) { alike = true; break; }
    }
    if (!alike) out.push([x, y]);
  }
  return out;
}

/** Foot pieces (rows from `top` down) and how many of their top-row pixels touch the leg above. */
function feetContact(V: View, top: number): { contact: number; px: [number, number][]; size: number }[] {
  // Tool pixels join pieces (a hoe blade over the ankle does not cut the foot off), but a piece of tool alone is no foot.
  const ps = pieces(V.img.w, Math.max(0, top), V.img.h - 1, (x, y) => V.on(x, y));
  return ps.filter((p) => p.filter(([x, y]) => V.body(x, y)).length >= 4).map((p) => {
    let contact = 0;
    const row = p.filter(([, y]) => y === top);
    for (const [x, y] of row) if (V.on(x - 1, y - 1) || V.on(x, y - 1) || V.on(x + 1, y - 1)) contact++;
    return { contact, px: row.length ? row : p.slice(0, 6), size: p.length };
  });
}

/**
 * Check one posed frame against the reference frame of the same facing. See the file comment for the checks.
 */
export function checkFrame(frame: Img, ref: Img, opts: CheckOpts = {}): FrameReport {
  const lim: Limits = { ...DEFAULT_LIMITS, ...opts.limits };
  const ox = opts.ox ?? 0, oy = opts.oy ?? 0;
  const bands = opts.bands ?? DEFAULT_BANDS;
  const maxShift = opts.maxShift ?? 4;
  const ink = opts.inkAlike ?? true;
  const F = new View(frame, opts.mask ?? null);
  const R = new View(ref);
  const failures: Failure[] = [];
  const metrics: Record<string, number> = {};
  const fail = (check: CheckName, msg: string, value: number, limit: number, px: [number, number][], band?: string): void => {
    const excess = Math.min(2, Math.abs(value - limit) / Math.max(Math.abs(limit), 0.05));
    failures.push({ check, band, msg, value: +value.toFixed(3), limit, px: px.slice(0, MAX_PX), penalty: +(0.05 + 0.1 * excess).toFixed(3) });
  };

  // ---- off-model colours ----
  const palette = new Set<number>();
  for (let y = 0; y < ref.h; y++) for (let x = 0; x < ref.w; x++) if (R.on(x, y)) palette.add(R.rgb(x, y));
  const allowed = new Set(palette);
  for (const [r, g, b] of opts.extraColours ?? []) allowed.add((r << 16) | (g << 8) | b);
  for (const k of opts.shadeScales ?? []) for (const c of palette) {
    const s = (v: number): number => Math.round(v * k);
    allowed.add((s(c >> 16) << 16) | (s((c >> 8) & 255) << 8) | s(c & 255));
  }
  let opaque = 0;
  const off: [number, number][] = [];
  for (let y = 0; y < frame.h; y++) for (let x = 0; x < frame.w; x++) {
    if (!F.body(x, y)) continue;
    opaque++;
    if (!allowed.has(F.rgb(x, y))) off.push([x, y]);
  }
  metrics.opaque = opaque;
  metrics.offModel = opaque ? off.length / opaque : 0;
  if (metrics.offModel > lim.offModel) fail('offModel', `${off.length} of ${opaque} pixels are colours not in the drawing`, metrics.offModel, lim.offModel, off);

  // ---- segment fidelity (band fits) ----
  const fits: BandFit[] = [];
  const whole = new Map<string, { dx: number; dy: number }>();
  const refCx = meanX(R, 0, ref.h - 1, 0, ref.w - 1);
  for (const b of bands) {
    const fy0 = oy + b.y0, fy1 = oy + b.y1;
    const all = fit(F, R, ox, oy, fy0, fy1, 0, frame.w - 1, maxShift, ink);
    whole.set(b.name, { dx: all.dx, dy: all.dy });
    const parts = b.split && Number.isFinite(refCx)
      ? [fit(F, R, ox, oy, fy0, fy1, 0, Math.floor(ox + refCx), maxShift, ink), fit(F, R, ox, oy, fy0, fy1, Math.floor(ox + refCx) + 1, frame.w - 1, maxShift, ink)]
      : [all];
    const parts2 = parts.map((p, i) => ({ ...p, name: parts.length > 1 ? `${b.name}${i ? 'R' : 'L'}` : b.name }));
    for (const p of parts2) {
      fits.push({ name: p.name, dx: p.dx, dy: p.dy, total: p.total, matched: p.matched, invented: p.invented.length });
      const share = p.total ? p.invented.length / p.total : 0;
      metrics[`invented_${p.name}`] = +share.toFixed(3);
      if (p.total >= 6 && share > lim.invented)
        fail('invented', `${p.name}: ${p.invented.length} of ${p.total} pixels match no shifted drawing pixel (best shift ${p.dx},${p.dy})`, share, lim.invented, p.invented, p.name);
    }
  }
  const sh = (name: string): { dx: number; dy: number } => whole.get(name) ?? { dx: 0, dy: 0 };

  // ---- connectivity ----
  const refPieces = pieces(ref.w, 0, ref.h - 1, (x, y) => R.on(x, y)).length;
  const fp = pieces(frame.w, 0, frame.h - 1, (x, y) => F.on(x, y)).filter((p) => p.some(([x, y]) => F.body(x, y)));
  fp.sort((a, b) => b.length - a.length);
  metrics.components = fp.length;
  metrics.refComponents = refPieces;
  if (fp.length - refPieces > lim.components)
    fail('components', `${fp.length} separate pieces (drawing has ${refPieces}): ${fp.slice(1).map((p) => p.length).join(', ')} px floating`, fp.length - refPieces, lim.components, fp.slice(1).flat());

  // ---- neck ----
  const head = bands.find((b) => b.name === 'head'), torso = bands.find((b) => b.name === 'torso');
  if (head && torso) {
    const neckRow = opts.neckRow ?? ROW.neck + T;
    const hs = sh('head'), ts = sh('torso');
    const [rnx0, rnx1] = extentX(R, neckRow, neckRow);
    const [rhx0, rhx1] = extentX(R, head.y0, head.y1);
    if (Number.isFinite(rnx0) && Number.isFinite(rhx0)) {
      const refD = meanX(R, head.y0, head.y1, 0, ref.w - 1) - meanX(R, neckRow, neckRow, 0, ref.w - 1);
      const fn = oy + neckRow + ts.dy;
      const fNeck = meanX(F, fn, fn, ox + rnx0 + ts.dx - 2, ox + rnx1 + ts.dx + 2);
      const fh0 = oy + head.y0 + hs.dy, fh1 = oy + head.y1 + hs.dy;
      const fHead = meanX(F, fh0, fh1, ox + rhx0 + hs.dx - 3, ox + rhx1 + hs.dx + 3);
      const d = fHead - fNeck - refD;
      metrics.neckDx = Number.isFinite(d) ? +d.toFixed(2) : 99;
      const neckPx: [number, number][] = [];
      for (let x = ox + rnx0 + ts.dx - 2; x <= ox + rnx1 + ts.dx + 2; x++) if (F.body(x, fn)) neckPx.push([x, fn]);
      if (!Number.isFinite(d) || Math.abs(d) > lim.neckDx)
        fail('neck', `head centre ${Number.isFinite(d) ? d.toFixed(1) : '?'} px sideways from the neck vs the drawing`, Number.isFinite(d) ? Math.abs(d) : 99, lim.neckDx, neckPx);
      // Joined: the biggest piece of the head rows reaches the row under the neck through the head/neck rows.
      const slab = pieces(frame.w, Math.max(0, Math.min(fh0, fn)), Math.min(frame.h - 1, fn + 1), (x, y) => F.on(x, y));
      const headPieces = slab.filter((p) => p.some(([, y]) => y <= fh1 - 2)).sort((a, b) => b.length - a.length);
      const main = headPieces[0];
      const joined = !!main && main.some(([, y]) => y === fn + 1);
      metrics.neckJoined = joined ? 1 : 0;
      if (!joined) fail('neck', 'head not joined to the neck', 0, 1, main ? main.filter(([, y]) => y >= fh1 - 1) : neckPx);
    }
  }

  // ---- head facing ----
  if (head && opts.heads && opts.facing !== undefined) {
    let best = -1, bestShare = -1, own = 0;
    opts.heads.forEach((hr, k) => {
      if (!hr) return;
      const f = fit(F, new View(hr), ox, oy, oy + head.y0, oy + head.y1, 0, frame.w - 1, maxShift, ink);
      const share = f.total ? f.matched / f.total : 0;
      if (k === opts.facing) own = share;
      if (share > bestShare) { bestShare = share; best = k; }
    });
    metrics.headFacing = best;
    metrics.headOwnMatch = +own.toFixed(3);
    if (best !== opts.facing && bestShare - own > lim.headMargin) {
      const px: [number, number][] = [];
      for (let y = oy + head.y0; y <= oy + head.y1; y++) for (let x = 0; x < frame.w; x++) if (F.dark(x, y)) px.push([x, y]);
      fail('headTurn', `head looks like facing ${best} (${(bestShare * 100).toFixed(0)}% match) not facing ${opts.facing} (${(own * 100).toFixed(0)}%)`, bestShare - own, lim.headMargin, px);
    }
  }

  // ---- ankles ----
  const feet = bands.find((b) => b.name === 'feet');
  if (feet) {
    const rf = feetContact(R, feet.y0);
    const refMin = rf.length ? Math.min(...rf.map((f) => f.contact)) : 0;
    const ff = feetContact(F, oy + feet.y0 + sh('feet').dy);
    metrics.ankleContact = ff.length ? Math.min(...ff.map((f) => f.contact)) : -1;
    for (const f of ff) {
      const need = Math.min(2, refMin);
      if (f.contact < need)
        fail('ankle', f.contact ? `foot joined to the leg by ${f.contact} px (drawing ${refMin})` : 'foot not joined to the leg', f.contact, need, f.px);
    }
  }

  // ---- shading ----
  for (const b of bands) {
    const s = sh(b.name);
    const rs = shadeStats(R, b.y0, b.y1);
    const fs = shadeStats(F, oy + b.y0 + s.dy, oy + b.y1 + s.dy);
    if (rs.colours < 3) continue;
    const colLoss = 1 - fs.colours / rs.colours;
    const rangeLoss = rs.range > 0 ? 1 - fs.range / rs.range : 0;
    metrics[`colours_${b.name}`] = fs.colours;
    if (colLoss > lim.shadeLoss || rangeLoss > lim.shadeLoss)
      fail('shading', `${b.name}: ${fs.colours} colours (drawing ${rs.colours}), contrast ${fs.range.toFixed(0)} (drawing ${rs.range.toFixed(0)})`, Math.max(colLoss, rangeLoss), lim.shadeLoss, fs.flatPx, b.name);
    else if (fs.flat > rs.flat * lim.flatPatch + 8)
      fail('shading', `${b.name}: a flat one-colour patch of ${fs.flat} px (drawing's largest ${rs.flat})`, fs.flat / Math.max(1, rs.flat), lim.flatPatch, fs.flatPx, b.name);
  }

  // ---- outline thickness ----
  const refThick = new Set(thickSpots(R).map(([x, y]) => y * ref.w + x));
  const bandAt = (fy: number): { dx: number; dy: number } => {
    for (const b of bands) { const s = sh(b.name); if (fy - oy - s.dy >= b.y0 && fy - oy - s.dy <= b.y1) return s; }
    return { dx: 0, dy: 0 };
  };
  const newThick = thickSpots(F).filter(([x, y]) => {
    const s = bandAt(y);
    const rx = x - ox - s.dx, ry = y - oy - s.dy;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (refThick.has((ry + j) * ref.w + rx + i) && rx + i >= 0 && rx + i < ref.w) return false;
    return true;
  });
  metrics.thickOutline = newThick.length;
  if (newThick.length > lim.thickOutline) fail('outline', `${newThick.length} spots where the outline is 2+ px thick`, newThick.length, lim.thickOutline, newThick);

  // ---- noise ----
  const allNoise = isolated(F), refNoise = isolated(R).length;
  metrics.noise = allNoise.length;
  if (allNoise.length - refNoise > lim.noise * 2) fail('noise', `${allNoise.length} isolated pixels (drawing ${refNoise})`, allNoise.length - refNoise, lim.noise * 2, allNoise);
  for (const z of opts.zones ?? []) {
    const fz = isolated(F, z.frame), rz = isolated(R, z.ref).length;
    metrics[`noise_${z.name}`] = fz.length;
    if (fz.length - rz > lim.noise) fail('noise', `${z.name}: ${fz.length} isolated pixels (drawing ${rz})`, fz.length - rz, lim.noise, fz);
  }

  // ---- missing limbs (pixels beside the torso) ----
  const hips = bands.find((b) => b.name === 'hips');
  if (torso && hips) {
    const [rx0, rx1] = extentX(R, torso.y0, hips.y1);
    const rc = meanX(R, torso.y0, hips.y1, 0, ref.w - 1);
    if (Number.isFinite(rc)) {
      const core = Math.max(3, Math.round((rx1 - rx0) * 0.3));
      let rl = 0, rr = 0, fl = 0, fr = 0;
      for (let y = 0; y <= hips.y1; y++) for (let x = 0; x < ref.w; x++) if (R.on(x, y)) { if (x < rc - core) rl++; else if (x > rc + core) rr++; }
      const s = sh('torso');
      const fc = ox + rc + s.dx, last = oy + hips.y1 + sh('hips').dy;
      // Tool pixels count as present: an arm behind a held tool is hidden, not missing.
      for (let y = 0; y <= Math.min(frame.h - 1, last); y++) for (let x = 0; x < frame.w; x++) if (F.on(x, y)) { if (x < fc - core) fl++; else if (x > fc + core) fr++; }
      metrics.sideL = fl; metrics.sideR = fr;
      const mark = (left: boolean): [number, number][] => {
        const px: [number, number][] = [];
        const x = Math.round(left ? fc - core - 2 : fc + core + 2);
        for (let y = oy + torso.y0; y <= oy + hips.y1; y += 2) px.push([x, y]);
        return px;
      };
      if (rl >= 10 && fl < rl * lim.limbKeep) fail('limbMissing', `left of the torso: ${fl} px (drawing ${rl}) - an arm is missing`, fl / rl, lim.limbKeep, mark(true));
      if (rr >= 10 && fr < rr * lim.limbKeep) fail('limbMissing', `right of the torso: ${fr} px (drawing ${rr}) - an arm is missing`, fr / rr, lim.limbKeep, mark(false));
    }
  }

  // ---- see-through holes: empty pixels the outside can't reach (tool-made ones left out) ----
  const fh = enclosed(F), rh = enclosed(R).length;
  metrics.holes = fh.length;
  if (fh.length - rh > lim.holes) fail('holes', `${fh.length} enclosed see-through pixels (drawing ${rh}) - a slit or gap closed off`, fh.length - rh, lim.holes, fh);

  // ---- ground: nothing that stands on the ground moves when the feet are planted ----
  if (opts.planted) {
    const low = (V: View, w: number, h: number): number => {
      for (let y = h - 1; y >= 0; y--) for (let x = 0; x < w; x++) if (V.body(x, y)) return y;
      return -1;
    };
    const fl = low(F, frame.w, frame.h), rl = low(R, ref.w, ref.h) + oy;
    metrics.ground = fl - rl;
    if (fl !== rl) {
      const px: [number, number][] = [];
      for (let x = 0; x < frame.w; x++) if (F.body(x, fl)) px.push([x, fl]);
      fail('ground', `the lowest row is ${fl - rl > 0 ? 'below' : 'above'} the ground by ${Math.abs(fl - rl)} px while standing`, Math.abs(fl - rl), 0, px);
    }
  }

  const score = Math.round(100 * failures.reduce((s, f) => s * (1 - f.penalty), 1));
  return { pass: failures.length === 0, score, failures, fits, metrics };
}

/** Empty pixels not 4-connected to the image edge; a region touching a masked (tool) pixel is left out. */
function enclosed(V: View): [number, number][] {
  const { w, h } = V.img;
  const out = new Uint8Array(w * h);
  const st: number[] = [];
  const open = (x: number, y: number): void => {
    const i = y * w + x;
    if (!out[i] && !V.on(x, y)) { out[i] = 1; st.push(i); }
  };
  for (let x = 0; x < w; x++) { open(x, 0); open(x, h - 1); }
  for (let y = 0; y < h; y++) { open(0, y); open(w - 1, y); }
  const flood = (): void => {
    while (st.length) {
      const i = st.pop()!;
      const x = i % w, y = (i - x) / w;
      for (const [dx, dy] of N4) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < w && Y < h) open(X, Y); }
    }
  };
  flood();
  const res: [number, number][] = [];
  const seen = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (out[i] || seen[i] || V.on(i % w, (i - (i % w)) / w)) continue;
    // One enclosed region: keep it unless a tool pixel borders it.
    const reg: number[] = [i];
    seen[i] = 1;
    let tool = false;
    for (let k = 0; k < reg.length; k++) {
      const j = reg[k]!, x = j % w, y = (j - x) / w;
      for (const [dx, dy] of N4) {
        const X = x + dx, Y = y + dy;
        if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
        const n = Y * w + X;
        if (V.on(X, Y)) { if (V.mask && V.mask[n]) tool = true; continue; }
        if (!seen[n]) { seen[n] = 1; reg.push(n); }
      }
    }
    if (!tool) for (const j of reg) res.push([j % w, (j - (j % w)) / w]);
  }
  return res;
}

/** A copy of the frame with every failure's pixels painted red (for audit sheets). */
export function markFailures(frame: Img, report: FrameReport): Img {
  const data = new Uint8ClampedArray(frame.data);
  for (const f of report.failures) for (const [x, y] of f.px) {
    if (x < 0 || y < 0 || x >= frame.w || y >= frame.h) continue;
    data.set([255, 0, 0, 255], (y * frame.w + x) * 4);
  }
  return { w: frame.w, h: frame.h, data };
}
