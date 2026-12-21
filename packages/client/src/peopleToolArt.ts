// Tools and things held in the hands, drawn into a person's frame at the art's own size (so they move with
// the hands and share the figure's pixel size). Pure drawing on a put(x, y, colour) callback.
//
// How a tool is drawn, as a pixel artist would at 32x64:
//  - The handle is a clean pixel line (Bresenham, never a smeared sub-pixel stroke): two pixels wide, light
//    wood on the lit side (up / left) and dark wood on the other. It stops short of the grip so the owner's
//    fist stays visible round it, with only the butt end peeping out behind the hand.
//  - The head is a small shape described in the tool's own space (along the handle, across it toward the
//    blade) and filled pixel by pixel: every pixel whose centre lies in the shape gets the shape's colour.
//    So a head stays solid at any angle (no holes, no doubled dots) and keeps a bright cutting edge.
//  - The rig (peopleRig.ts) adds a 1-pixel ink outline round tools (`toolOutlined`); the fishing rod is too
//    thin for one and is drawn bare.
// Things held (a fish, a log, a basket) are small pictures with their own outline, placed between the hands.
import type { PropKind, ToolKind } from './peopleRoutines';

export type RGBA = [number, number, number, number];
type Put = (x: number, y: number, c: RGBA) => void;

const hex = (h: string): RGBA => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16), 255];
const WOOD_L = hex('#b98a55'), WOOD = hex('#8a5d33'), WOOD_D = hex('#5c3b1f');
const STEEL_L = hex('#f2f6fa'), STEEL = hex('#b8bfc9'), STEEL_D = hex('#7c838f'), STEEL_DD = hex('#4c525c');
const IRON = hex('#55595f'), IRON_L = hex('#8d939c');
const STRING = hex('#e8e0c8');
const ROD_D = hex('#6a4626'), ROD_L = hex('#c49a62');
const PAGE = hex('#f2e8cc'), PAGE_D = hex('#c8b890'), COVER = hex('#8a3a2a'), COVER_D = hex('#5a2418');

/** How long a tool is from the grip to the head (art pixels). */
export function toolLength(kind: ToolKind): number {
  return ({ axe: 15, pick: 14, hammer: 9, hoe: 24, sickle: 4, rod: 27, staff: 27, saw: 13, bow: 9, book: 0, none: 0 } as Record<ToolKind, number>)[kind];
}
/** Whether the rig gives the tool a 1-pixel outline (everything but the thin fishing rod). */
export function toolOutlined(kind: ToolKind): boolean {
  return kind !== 'rod';
}

/** Pixels of a straight line, end to end (Bresenham). */
function linePx(x0: number, y0: number, x1: number, y1: number): [number, number][] {
  const out: [number, number][] = [];
  let x = Math.round(x0), y = Math.round(y0);
  const ex = Math.round(x1), ey = Math.round(y1);
  const dx = Math.abs(ex - x), dy = -Math.abs(ey - y);
  const sx = x < ex ? 1 : -1, sy = y < ey ? 1 : -1;
  let err = dx + dy;
  for (let i = 0; i < 80; i++) {
    out.push([x, y]);
    if (x === ex && y === ey) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x += sx; }
    if (e2 <= dx) { err += dx; y += sy; }
  }
  return out;
}

/** A head shape in tool space: the colour at (a along the handle, b across toward the blade), or null. */
type Shape = (a: number, b: number) => RGBA | null;

/**
 * Paint a tool. (gx, gy) is the grip, (dx, dy) the handle's direction on screen (shorter than 1 when the tool
 * points toward or away from the viewer), `side` which way the blade or head faces across the handle (+1 or
 * -1). Returns the far end (the tip).
 */
export function paintTool(kind: ToolKind, put: Put, gx: number, gy: number, dx: number, dy: number, side: number): [number, number] {
  const k = Math.hypot(dx, dy) || 1;
  const ux = dx / k, uy = dy / k;
  // Across the handle, toward the blade (not foreshortened: a head seen end-on keeps its width).
  const nx = -uy * side, ny = ux * side;
  const len = toolLength(kind);
  const P = (a: number, b = 0): [number, number] => [gx + ux * a * k + nx * b, gy + uy * a * k + ny * b];
  const done = new Set<number>();
  const set = (x: number, y: number, c: RGBA): void => { done.add(y * 4096 + x); put(x, y, c); };
  const gxR = Math.round(gx), gyR = Math.round(gy);

  /** A 2-pixel handle from a0 to a1 along the tool (lit side light, the other dark), clear of the fist. */
  const handle = (a0: number, a1: number, wide = true, fist = 1.5): void => {
    const [x0, y0] = P(a0), [x1, y1] = P(a1);
    const steep = Math.abs(y1 - y0) > Math.abs(x1 - x0);
    const near = (x: number, y: number): boolean => Math.hypot(x - gxR, y - gyR) < fist;
    for (const [x, y] of linePx(x0, y0, x1, y1)) {
      if (near(x, y)) continue;
      set(x, y, WOOD_L);
      if (wide) {
        const [ox, oy] = steep ? [x + 1, y] : [x, y + 1];
        if (!near(ox, oy) && !done.has(oy * 4096 + ox)) set(ox, oy, WOOD_D);
      }
    }
  };
  /** Fill a head: every pixel whose centre is inside the shape (searched within r pixels of a = at). */
  const head = (at: number, r: number, shape: Shape): void => {
    const [cx, cy] = P(at);
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
      const rx = x - gx, ry = y - gy;
      const a = (rx * ux + ry * uy) / k, b = rx * nx + ry * ny;
      const c = shape(a, b);
      if (c) set(x, y, c);
    }
  };

  switch (kind) {
    case 'axe': {
      handle(-3, len - 1);
      // A bearded felling-axe head: an iron eye round the handle, a short poll behind, and a blade that
      // flares toward a bright curved edge.
      const L = len;
      head(L, 7, (a, b) => {
        if (b > -1.6 && b < 1.6 && a > L - 2.6 && a < L + 0.6) return a > L - 0.4 ? IRON_L : IRON;
        if (b <= -1.6 && b > -2.7 && a > L - 2.1 && a < L + 0.1) return STEEL_D;
        if (b >= 1.6 && b < 5.6) {
          const lo = L - 2.6 - (b - 1.6) * 0.55, hi = L + 0.6 + (b - 1.6) * 0.25;
          if (a < lo || a > hi) return null;
          if (b > 4.5) return STEEL_L;
          return a > hi - 0.9 ? STEEL_L : a < lo + 0.9 ? STEEL_D : STEEL;
        }
        return null;
      });
      break;
    }
    case 'pick': {
      handle(-3, len - 1);
      // A curved crossbar: thick at the eye, both points swept back toward the hand and bright at the tips.
      const L = len;
      head(L, 9, (a, b) => {
        const ab = Math.abs(b);
        if (ab > 7.2) return null;
        const mid = L - 0.07 * b * b;
        const half = ab < 1.6 ? 1.3 : ab < 4.5 ? 0.85 : 0.55;
        if (Math.abs(a - mid) > half) return null;
        if (ab < 1.6) return a > mid ? IRON_L : IRON;
        if (ab > 6) return STEEL_L;
        return a > mid ? STEEL : STEEL_D;
      });
      break;
    }
    case 'hammer': {
      handle(-2, len - 1);
      // A block head: dark iron with a bright striking face on the blade side.
      const L = len;
      head(L, 6, (a, b) => {
        if (a < L - 1.6 || a > L + 1.6 || b < -2.6 || b > 3.6) return null;
        if (b > 2.5) return IRON_L;
        return a > L + 0.5 ? IRON : STEEL_DD;
      });
      break;
    }
    case 'hoe': {
      handle(-3, len);
      // A flat blade set across the handle's end, its edge bright.
      const L = len;
      head(L, 7, (a, b) => {
        if (b > -1.6 && b < 1.6 && a > L - 1.6 && a < L + 0.6) return IRON;
        // The blade sweeps a little back toward the hand as it reaches the edge.
        const back = (b - 1.6) * 0.3;
        if (b >= 1.6 && b < 6.6 && a > L - 1.1 - back && a < L + 1.4 - back) return b > 5.5 ? STEEL_L : a > L + 0.3 - back ? STEEL : STEEL_D;
        return null;
      });
      break;
    }
    case 'sickle': {
      handle(-2, len, true, 1.2);
      // A crescent blade curving round from the handle's end and back toward the hand.
      const L = len;
      head(L + 3, 8, (a, b) => {
        const ra = Math.hypot(a - (L + 3), b - 1.6), rb = Math.hypot(a - (L + 2.2), b - 2.6);
        if (a < L - 0.4 || ra > 4.6 || rb < 3.1) return null;
        return ra > 3.8 ? STEEL_L : STEEL;
      });
      break;
    }
    case 'rod': {
      // A thin rod (no outline): dark at the butt with a reel just above the hand, lighter toward the tip.
      // It starts at the fist: a butt end poking out behind the hand would thicken the figure's outline.
      const [x0, y0] = P(1), [x1, y1] = P(len);
      for (const [x, y] of linePx(x0, y0, x1, y1)) set(x, y, Math.hypot(x - gx, y - gy) < 7 ? ROD_D : ROD_L);
      const [rx, ry] = P(3, -1.4);
      set(Math.round(rx), Math.round(ry), IRON);
      break;
    }
    case 'staff': {
      handle(-7, len);
      const L = len;
      head(L, 4, (a, b) => (a > L - 1.6 && a < L + 1.4 && Math.abs(b) < 1.7 ? (b < 0 ? WOOD : WOOD_L) : null));
      break;
    }
    case 'saw': {
      handle(-2, 1.5, true, 1);
      // A tapering blade with teeth along the cutting edge and a bright back.
      const L = len;
      head(L / 2 + 1, L / 2 + 4, (a, b) => {
        if (a < 2 || a > L + 0.5) return null;
        const top = -1.6, bot = 3.6 - (a - 2) * 0.12;
        if (b < top || b > bot) return null;
        // Teeth: every other pixel along the edge is cut away, so the outline zigzags.
        if (b > bot - 1) return Math.round(a) % 2 === 0 ? null : STEEL_D;
        return b < top + 1 ? STEEL_L : STEEL;
      });
      break;
    }
    case 'bow': {
      // Held in the middle, the limbs bending back from the arrow's way.
      for (let b = -9; b <= 9; b += 0.5) {
        const [x, y] = P(-(b * b) / 22 / k, b);
        set(Math.round(x), Math.round(y), Math.abs(b) > 7 ? WOOD_D : WOOD_L);
      }
      const [s0x, s0y] = P(-(8.5 * 8.5) / 22 / k - 0.5, -8.5), [s1x, s1y] = P(-(8.5 * 8.5) / 22 / k - 0.5, 8.5);
      for (const [x, y] of linePx(s0x, s0y, s1x, s1y)) if (!done.has(y * 4096 + x)) set(x, y, STRING);
      break;
    }
    case 'book': {
      for (let a = -3; a <= 3; a++) for (let b = -2; b <= 3; b++) put(Math.round(gx + a), Math.round(gy - 2 + b), b === -2 || b === 3 ? COVER_D : a === 0 ? PAGE_D : a === -3 || a === 3 ? COVER : PAGE);
      break;
    }
    case 'none':
      break;
  }
  return P(len);
}

const PAL: Record<string, RGBA> = {
  k: [6, 4, 8, 255], s: hex('#c8d4dc'), S: hex('#8aa0b0'), w: hex('#f4f8f8'), o: hex('#b0683a'), O: hex('#7a4426'),
  g: hex('#8a8a8a'), G: hex('#b4b4ae'), b: hex('#c09858'), B: hex('#8a6838'), l: hex('#9a6a3a'), L: hex('#c89a60'),
  r: hex('#e8c890'), p: hex('#c8a066'), P: hex('#9a7444'), y: hex('#d8b850'), Y: hex('#a88a30'), h: hex('#5a9a4a'),
  H: hex('#3a7a34'), d: hex('#f0dcb0'), D: hex('#c8a878'), n: hex('#d8c8a8'), m: hex('#a89878'), i: hex('#e07040'),
  I: hex('#ffb070'), e: hex('#2a2a30'), f: hex('#6a8a9a'), c: hex('#d8b070'),
};
/** Things held, at the art's own pixel size. Letters are colours ('.' empty); drawn mirrored facing left. */
const PROPS: Record<PropKind, string[]> = {
  fish: ['...kkkk...k', '.kkwsssk.kk', 'kesssSSsksk', '.kSSSSSSkSk', '..kkkkkk..k'],
  ore: ['.kkkk.', 'kOoOOk', 'koOoOk', 'kOOoOk', '.kkkk.'],
  stone: ['.kkkk.', 'kGgGgk', 'kgGggk', 'kgggGk', '.kkkk.'],
  log: ['.kkkkkkkkkkkk.', 'kLlLllLlllLlck', 'klLllllllllldk', 'klllllllllldDk', '.kkkkkkkkkkkk.'],
  plank: ['kkkkkkkkkkkkkkkk', 'kpPppPppPppPppPk', 'kPpPPpPPpPPpPPpk', 'kkkkkkkkkkkkkkkk'],
  sheaf: ['y.y.y', 'kyYyk', 'kYyYk', '.kYk.', '.kYk.'],
  herb: ['h.H.h', 'kHhHk', '.hHh.', '.kHk.', '.kHk.'],
  seed: ['kk', 'Yk'],
  dough: ['.kkkk.', 'kddddk', 'kdDddk', '.kkkk.'],
  bowl: ['k.nn.k', 'kmmmmk', 'kmmmmk', '.kkkk.'],
  ingot: ['.kkkk.', 'kiIIik', 'kiiiik', '.kkkk.'],
  sack: ['..kk..', '.knnk.', 'knnnnk', 'knmnnk', 'knmmnk', '.kkkk.'],
  basket: ['kkkkkkkkkk', 'kbBbBbBbBk', 'kBbBbBbBbk', 'kbBbBbBbBk', '.kkkkkkkk.'],
};

/** Paint a held thing centred at (x, y) (between the hands). */
export function paintProp(kind: PropKind, put: Put, x: number, y: number, flip: boolean): void {
  const rows = PROPS[kind];
  const w = Math.max(...rows.map((r) => r.length)), h = rows.length;
  const x0 = Math.round(x - w / 2), y0 = Math.round(y - h / 2);
  rows.forEach((row, r) => {
    for (let c = 0; c < row.length; c++) {
      const col = PAL[row[c]!];
      if (col) put(flip ? x0 + w - 1 - c : x0 + c, y0 + r, col);
    }
  });
}
