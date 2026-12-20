// Tools and things held in the hands, drawn into a person's frame at the art's own size (so they move with
// the hands and share the figure's pixel size). A tool is painted from the grip along its handle; the rig
// gives it a clean outline like any limb. Things held (a fish, a log, a basket) are small pictures placed
// between the hands. Pure drawing on a put(x, y, colour) callback.
import type { PropKind, ToolKind } from './peopleRoutines';

export type RGBA = [number, number, number, number];
type Put = (x: number, y: number, c: RGBA) => void;

const hex = (h: string): RGBA => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16), 255];
const WOOD_L = hex('#b08250'), WOOD = hex('#80572f'), WOOD_D = hex('#553820');
const STEEL_L = hex('#eef2f6'), STEEL = hex('#b6bcc6'), STEEL_D = hex('#7a808c'), STEEL_DD = hex('#4e545e');
const IRON = hex('#5a5e66'), IRON_L = hex('#8a909a');
const STRING = hex('#e8e0c8');
const PAGE = hex('#f2e8cc'), PAGE_D = hex('#c8b890'), COVER = hex('#8a3a2a'), COVER_D = hex('#5a2418');

/** How a tool is painted: its length from the grip and whether it gets an outline. */
export function toolLength(kind: ToolKind): number {
  return ({ axe: 16, pick: 15, hammer: 10, hoe: 20, sickle: 9, rod: 27, staff: 27, saw: 14, bow: 9, book: 0, none: 0 } as Record<ToolKind, number>)[kind];
}
export function toolOutlined(kind: ToolKind): boolean {
  return kind !== 'rod';
}

/**
 * Paint a tool. (gx, gy) is the grip, (dx, dy) the handle's direction on screen (unit), `side` which way the
 * blade or head faces across the handle (+1 or -1). Returns the far end (the tip).
 */
export function paintTool(kind: ToolKind, put: Put, gx: number, gy: number, dx: number, dy: number, side: number): [number, number] {
  // Across the handle, toward the blade.
  const nx = -dy * side, ny = dx * side;
  const at = (a: number, b: number, c: RGBA): void => put(Math.round(gx + dx * a + nx * b), Math.round(gy + dy * a + ny * b), c);
  const handle = (from: number, to: number, two: boolean): void => {
    for (let a = from; a <= to; a += 0.5) {
      at(a, 0, a > to - 3 ? WOOD : WOOD_L);
      if (two) at(a, -0.6, WOOD_D);
    }
  };
  const len = toolLength(kind);
  switch (kind) {
    case 'axe': {
      handle(-2, len, true);
      // Head: a wedge widening toward the cutting edge, the edge bright.
      for (let a = len - 5; a <= len; a += 0.5) {
        const reach = Math.min(5, 1 + (a - (len - 5)) * 0.9);
        for (let b = 0.5; b <= reach; b += 0.5) at(a, b, b > reach - 1 ? STEEL_L : a > len - 1.5 ? STEEL_D : STEEL);
        at(a, -1, STEEL_DD);
      }
      break;
    }
    case 'pick': {
      handle(-2, len - 1, true);
      // A crossbar curving back at both points.
      for (let b = -7; b <= 7; b += 0.5) {
        const back = Math.abs(b) > 4 ? (Math.abs(b) - 4) * 0.6 : 0;
        at(len - back, b, Math.abs(b) > 6 ? STEEL_L : STEEL);
        at(len - 1 - back, b, STEEL_D);
      }
      break;
    }
    case 'hammer': {
      handle(-1, len - 1, true);
      for (let a = len - 2; a <= len + 1; a += 0.5) for (let b = -2; b <= 3; b += 0.5) at(a, b, b > 2 ? IRON_L : a > len ? IRON : STEEL_DD);
      break;
    }
    case 'hoe': {
      handle(-2, len, true);
      for (let a = len - 1; a <= len + 0.5; a += 0.5) for (let b = 0.5; b <= 4.5; b += 0.5) at(a, b, b > 3.5 ? STEEL_L : STEEL_D);
      break;
    }
    case 'sickle': {
      handle(-1, 3, true);
      // A hooked blade: an arc out from the handle and back.
      for (let t = 0; t <= Math.PI * 1.05; t += 0.08) {
        const a = 3 + Math.sin(t) * 5, b = (1 - Math.cos(t)) * 3;
        at(a, b, STEEL);
        at(a + 0.6, b, STEEL_L);
      }
      break;
    }
    case 'rod': {
      for (let a = -2; a <= len; a += 0.5) at(a, 0, a < 6 ? WOOD : WOOD_L);
      break;
    }
    case 'staff': {
      handle(-6, len, true);
      for (let a = len - 1; a <= len + 1; a += 0.5) for (let b = -1.5; b <= 1.5; b += 0.5) at(a, b, b < 0 ? WOOD : WOOD_L);
      break;
    }
    case 'saw': {
      handle(-2, 1, true);
      for (let a = 1.5; a <= len; a += 0.5) {
        for (let b = -1; b <= 1.5; b += 0.5) at(a, b, b > 1 ? STEEL_L : STEEL);
        if (Math.round(a) % 2 === 0) at(a, 2.5, STEEL_D);
      }
      break;
    }
    case 'bow': {
      // Held in the middle, the limbs bending back from the arrow's way.
      for (let b = -9; b <= 9; b += 0.5) at(-(b * b) / 22, b, Math.abs(b) > 7 ? WOOD_D : WOOD_L);
      for (let b = -8.5; b <= 8.5; b += 0.5) at(-(8.5 * 8.5) / 22 - 0.5, b, STRING);
      break;
    }
    case 'book': {
      for (let a = -3; a <= 3; a++) for (let b = -2; b <= 3; b++) put(Math.round(gx + a), Math.round(gy - 2 + b), b === -2 || b === 3 ? COVER_D : a === 0 ? PAGE_D : a === -3 || a === 3 ? COVER : PAGE);
      break;
    }
    case 'none':
      break;
  }
  return [gx + dx * len, gy + dy * len];
}

const PAL: Record<string, RGBA> = {
  k: [6, 4, 8, 255], s: hex('#c8d4dc'), S: hex('#8aa0b0'), w: hex('#f4f8f8'), o: hex('#b0683a'), O: hex('#7a4426'),
  g: hex('#8a8a8a'), G: hex('#b4b4ae'), b: hex('#c09858'), B: hex('#8a6838'), l: hex('#9a6a3a'), L: hex('#c89a60'),
  r: hex('#e8c890'), p: hex('#c8a066'), P: hex('#9a7444'), y: hex('#d8b850'), Y: hex('#a88a30'), h: hex('#5a9a4a'),
  H: hex('#3a7a34'), d: hex('#f0dcb0'), D: hex('#c8a878'), n: hex('#d8c8a8'), m: hex('#a89878'), i: hex('#e07040'),
  I: hex('#ffb070'), e: hex('#2a2a30'),
};
/** Things held, at the art's own pixel size. Letters are colours ('.' empty); drawn mirrored facing left. */
const PROPS: Record<PropKind, string[]> = {
  fish: ['..kkkkk...k', '.kwssssk.kk', 'kesSSSssksk', '.kSSSSSSk.k', '..kkkkk...k'],
  ore: ['.kkk.', 'kOoOk', 'koOok', 'kOOOk', '.kkk.'],
  stone: ['.kkk.', 'kGggk', 'kgGgk', 'kgggk', '.kkk.'],
  log: ['.kkkkkkkkkkkk.', 'kLlllllllllldk', 'klLllllllllLDk', 'klllllllllldDk', '.kkkkkkkkkkkk.'],
  plank: ['kkkkkkkkkkkkkkkk', 'kpPppPppPppPppPk', 'kPpPPpPPpPPpPPpk', 'kkkkkkkkkkkkkkkk'],
  sheaf: ['y.y.y', 'kyYyk', 'kYyYk', '.kYk.', '.kYk.'],
  herb: ['h.H.h', 'kHhHk', '.hHh.', '.kHk.', '.kHk.'],
  seed: ['kk', 'Yk'],
  dough: ['.kkkk.', 'kddddk', 'kdDddk', '.kkkk.'],
  bowl: ['k.nn.k', 'kmmmmk', 'kmMmmk'.replace('M', 'm'), '.kkkk.'],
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
