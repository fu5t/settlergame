// Hand tools, things carried, the basket or pile at a worker's feet and small work effects (chips, sparks,
// splashes), drawn pixel by pixel next to the figure in step with its routine (peopleRoutines.ts).
// Angles are in degrees from straight out toward the way the person faces; positive swings downward.
import { handOf, type Pose, sideOf } from './peopleAnim';
import type { Act, Fx, PropKind, ToolKind, ToolPose } from './peopleRoutines';

export { toolOf } from './peopleRoutines';

type Ctx = CanvasRenderingContext2D;

const OUT = '#261814';
const WOOD = '#6a4a2a';
const WOOD_D = '#4a321c';
const STEEL = '#b8bcc4';
const STEEL_L = '#e8ecf2';
const STEEL_D = '#7a7e86';

function dot(ctx: Ctx, x: number, y: number, c: string): void {
  ctx.fillStyle = c;
  ctx.fillRect(Math.round(x), Math.round(y), 1, 1);
}

/** A one-pixel line (Bresenham). */
function line(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, c: string): void {
  let x = Math.round(x0), y = Math.round(y0);
  const ex = Math.round(x1), ey = Math.round(y1);
  const dx = Math.abs(ex - x), dy = -Math.abs(ey - y);
  const sx = x < ex ? 1 : -1, sy = y < ey ? 1 : -1;
  let err = dx + dy;
  for (let i = 0; i < 64; i++) {
    dot(ctx, x, y, c);
    if (x === ex && y === ey) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x += sx; }
    if (e2 <= dx) { err += dx; y += sy; }
  }
}

/**
 * Small pixel pictures for things in hand or in the basket. Letters are colours (k outline, lower case
 * shades); '.' is empty. Drawn mirrored when the person faces left.
 */
const PAL: Record<string, string> = {
  k: OUT, s: '#c8d4dc', S: '#8aa0b0', w: '#f4f8f8', o: '#b0683a', O: '#7a4426', g: '#8a8a8a', G: '#b4b4ae',
  b: '#c09858', B: '#8a6838', l: '#9a6a3a', L: '#c89a60', r: '#e8c890', p: '#c8a066', P: '#9a7444',
  y: '#d8b850', Y: '#a88a30', h: '#5a9a4a', H: '#3a7a34', d: '#f0dcb0', c: '#a8a8b0', i: '#e07040', I: '#ffb070',
  n: '#d8c8a8', m: '#a89878', f: '#4a7a8a', x: '#ffffff', e: '#e06a5a',
};
const PROPS: Record<PropKind, string[]> = {
  fish: ['.kkk.k', 'kSsswkk', '.kkk.k'],
  ore: ['.kk.', 'kOok', 'kOOk', '.kk.'],
  stone: ['.kk.', 'kGgk', 'kggk', '.kk.'],
  log: ['kkkkkkk', 'llllllLk', 'kkkkkkk'],
  plank: ['kkkkkkkk', 'pPpPpPpk', 'kkkkkkkk'],
  sheaf: ['.y.y.', 'kyYyk', '.kyk.', '.kYk.'],
  herb: ['h.H.h', 'kHhHk', '.kHk.', '.kHk.'],
  seed: ['Y'],
  dough: ['.kkk.', 'kdddk', '.kkk.'],
  bowl: ['k.n.k', 'kmmmk', '.kkk.'],
  ingot: ['.kkk', 'kiIik', 'kkkk.'],
  sack: ['.kk.', 'knnk', 'knmk', 'kmmk', '.kk.'],
  basket: ['kkkkkk', 'kbBbBk', 'kBbBbk', '.kkkk.'],
};

function sprite(ctx: Ctx, rows: string[], x: number, y: number, flip: boolean): void {
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r]!;
    for (let c = 0; c < row.length; c++) {
      const ch = row[c]!;
      if (ch === '.') continue;
      const col = PAL[ch];
      if (!col) continue;
      dot(ctx, flip ? x + row.length - 1 - c : x + c, y + r, col);
    }
  }
}

/** Width of a prop picture. */
function propW(k: PropKind): number {
  return Math.max(...PROPS[k].map((r) => r.length));
}

/** True when the hand and tool are behind the body (facing away), so they are drawn before the figure. */
export function toolBehind(facing: number): boolean {
  return facing >= 3 && facing <= 5;
}

/**
 * Draw the tool for a pose. `tool` null means none; otherwise the angle says where it points from the hand.
 * Returns the tool's far end (for effects).
 */
export function drawTool(ctx: Ctx, tool: ToolPose, facing: number, fx: number, fy: number, pose: Pose): { x: number; y: number } {
  const h = handOf(facing, pose);
  const hx = fx + h.x, hy = fy + h.y;
  const s = h.s;
  const a = (tool.angle * Math.PI) / 180;
  const ca = Math.cos(a) * s, sa = Math.sin(a);
  const kind: ToolKind = tool.kind;
  if (kind === 'staff') {
    // A tall staff held upright beside the body, tipped by the angle.
    const top = { x: hx + s + Math.round(-sa * 8 * s), y: hy - 15 + Math.round(Math.abs(sa) * 2) };
    line(ctx, hx + s, hy + 14, top.x, top.y, WOOD);
    dot(ctx, top.x, top.y - 1, '#8a6a3a');
    return top;
  }
  if (kind === 'book') {
    // An open book held in front at chest height.
    const bx = hx - s * 3, by = hy - 4;
    ctx.fillStyle = OUT; ctx.fillRect(bx - 3, by - 1, 7, 4);
    ctx.fillStyle = '#f0e6cc'; ctx.fillRect(bx - 2, by, 2, 2); ctx.fillRect(bx + 1, by, 2, 2);
    ctx.fillStyle = '#7a3a2a'; ctx.fillRect(bx, by, 1, 3);
    return { x: bx, y: by };
  }
  if (kind === 'bow') {
    // Held out (angle 0 = drawn and aimed, 1 = loosed) or lowered (angle > 0).
    const aimed = tool.angle <= 1;
    const bx = hx + s * (aimed ? 4 : 1), by = hy - (aimed ? 5 : 0);
    for (let i = -4; i <= 4; i++) dot(ctx, bx + s * (Math.abs(i) > 2 ? -1 : 0), by + i, WOOD);
    const pull = tool.angle === 0 ? 3 : 0;
    line(ctx, bx - s, by - 4, bx - s - s * pull, by, '#e8e0d0');
    line(ctx, bx - s - s * pull, by, bx - s, by + 4, '#e8e0d0');
    if (tool.angle === 0) line(ctx, bx - s * pull, by, bx + s * 3, by, '#d8c8a0');
    return { x: bx + s * 3, y: by };
  }
  if (kind === 'saw') {
    const ex = hx + s * 9, ey = hy + 3;
    line(ctx, hx, hy, ex, ey, STEEL);
    for (let i = 2; i <= 8; i += 2) dot(ctx, hx + s * i, hy + 1 + Math.round(i / 3), STEEL_D);
    dot(ctx, hx, hy, WOOD); dot(ctx, hx - s, hy, WOOD);
    return { x: ex, y: ey };
  }
  if (kind === 'rod') {
    const len = 13;
    const tx = hx + ca * len, ty = hy + sa * len;
    line(ctx, hx, hy, tx, ty, WOOD);
    const r = tool.rod;
    if (r) {
      if (r.out > 0) {
        // The line sags to the float out on the water.
        // A thin, faint line: out from the tip, then down to the float.
        const flx = tx + s * r.out, fly = fy + 2 + r.dip;
        const kx = tx + s * Math.round(r.out * 0.7), ky = ty + Math.round((fly - ty) * 0.35);
        line(ctx, tx, ty, kx, ky, 'rgba(230,232,228,0.55)');
        line(ctx, kx, ky, flx, fly - 1, 'rgba(230,232,228,0.55)');
        if (r.fish) sprite(ctx, PROPS.fish, flx - (s > 0 ? 0 : 5), fly - 1 + (r.dip ? 1 : 0), s < 0);
        else {
          if (r.dip < 2) dot(ctx, flx, fly - 1, '#e06a5a');
          dot(ctx, flx, fly, r.dip >= 2 ? '#bfe3f2' : '#f4f4f4');
        }
      } else if (r.fish) {
        // Fish dangling from the rod tip.
        line(ctx, tx, ty, tx, ty + 3, 'rgba(230,232,228,0.55)');
        sprite(ctx, ['.k.', 'kwk', 'kSk', 'kSk', 'ksk', '.k.', 'k.k'], tx - 1, ty + 3, false);
      }
    }
    return { x: tx, y: ty };
  }
  // Swung tools: handle from the hand, head across the end.
  const len = kind === 'axe' || kind === 'pick' ? 9 : kind === 'hoe' ? 11 : kind === 'sickle' ? 4 : 6;
  const ex = hx + ca * len, ey = hy + sa * len;
  line(ctx, hx, hy, ex, ey, toolBehind(facing) ? WOOD_D : WOOD);
  const nx = -Math.sin(a) * s, ny = Math.cos(a);
  const put = (k: number, c: string, back = 0): void => dot(ctx, ex + nx * k - ca * back, ey + ny * k - sa * back, c);
  if (kind === 'axe') {
    put(0, STEEL); put(1, STEEL); put(2, STEEL_L); put(-1, STEEL_D); put(1, STEEL, 1); put(2, STEEL_L, 1);
  } else if (kind === 'pick') {
    for (let k = -3; k <= 3; k++) put(k, k === 0 ? OUT : Math.abs(k) === 3 ? STEEL_L : '#9aa0a8');
  } else if (kind === 'hammer') {
    put(-1, STEEL_D); put(0, '#9aa0a8'); put(1, '#9aa0a8'); put(-1, STEEL_D, 1); put(0, '#9aa0a8', 1); put(1, STEEL_D, 1);
  } else if (kind === 'hoe') {
    put(0, STEEL); put(1, STEEL); put(2, STEEL_D);
  } else if (kind === 'sickle') {
    put(0, STEEL); put(1, STEEL_L); put(2, STEEL_L, -1); put(2, STEEL, -2);
  }
  return { x: ex, y: ey };
}

/** The tool carried while walking: on the shoulder. */
export function carryTool(kind: ToolKind): ToolPose | null {
  if (kind === 'none') return null;
  if (kind === 'book') return { kind, angle: 0 };
  if (kind === 'staff' || kind === 'bow') return { kind, angle: kind === 'bow' ? 60 : 0 };
  return { kind, angle: kind === 'rod' ? -75 : -70 };
}

/** Something held in both hands, in front of the body. */
export function drawHeld(ctx: Ctx, held: PropKind, facing: number, fx: number, fy: number, pose: Pose): void {
  const h = handOf(facing, pose);
  const rows = PROPS[held];
  const w = propW(held);
  const side = sideOf(facing);
  const x = side === 0 ? fx - Math.floor(w / 2) + (pose.sway ?? 0) : fx + h.x - (h.s > 0 ? 1 : w - 2);
  const y = held === 'basket' || held === 'sack' || held === 'log' || held === 'plank' ? fy + h.y - rows.length - 2 : fy + h.y - 1;
  sprite(ctx, rows, x, y, h.s < 0);
}

/** The basket (or a woodpile) at a worker's feet, on the side behind them, filled to `fill` (0-4). */
export function drawBasket(ctx: Ctx, b: NonNullable<Act['basket']>, facing: number, fx: number, fy: number): void {
  const s = sideOf(facing) || 1;
  const x = fx - s * 9 - 3;
  const y = fy - 3;
  if (b.kind === 'pile') {
    // Logs stacked: two along the bottom, then one on top.
    const spots = [[0, 0], [0, -2], [2, -4], [-1, -4]];
    for (let i = 0; i < Math.min(4, b.fill); i++) sprite(ctx, PROPS.log, x - 2 + spots[i]![0]!, y + spots[i]![1]!, false);
    return;
  }
  const item = PAL[{ fish: 's', ore: 'O', stone: 'g', herb: 'h', sheaf: 'y' }[b.of as string] ?? 'n']!;
  const light = PAL[{ fish: 'w', ore: 'o', stone: 'G', herb: 'H', sheaf: 'Y' }[b.of as string] ?? 'm']!;
  for (let i = 0; i < Math.min(4, b.fill); i++) {
    const col = i % 2 ? light : item;
    if (i < 2) { dot(ctx, x + 1 + i * 2, y - 1, col); dot(ctx, x + 2 + i * 2, y - 1, col); }
    else { dot(ctx, x + 2 + (i - 2) * 2, y - 2, col); dot(ctx, x + 1 + (i - 2) * 2, y - 2, OUT); }
  }
  sprite(ctx, PROPS.basket, x, y, false);
}

/** A small effect at the tool's end (or at the feet): chips, sparks, dust, a splash, a glow. */
export function drawFx(ctx: Ctx, fx: Fx, at: { x: number; y: number }, s: number, now: number): void {
  const k = Math.floor(now / 90) % 2;
  switch (fx) {
    case 'chips':
      dot(ctx, at.x + s * 2, at.y - 1 - k, '#c8ccd4'); dot(ctx, at.x - s, at.y - 2, '#9aa0a8'); dot(ctx, at.x + s * 3, at.y + k, '#c8ccd4');
      break;
    case 'woodchips':
      dot(ctx, at.x + s * 2, at.y - 2 - k, '#e8c890'); dot(ctx, at.x + s, at.y - 3, '#c89a60'); dot(ctx, at.x + s * 3, at.y + k, '#e8c890');
      break;
    case 'sparks':
      dot(ctx, at.x + s * 2, at.y - 2 - k, '#ffe080'); dot(ctx, at.x - s, at.y - 3 + k, '#ffb050'); dot(ctx, at.x + s * 3, at.y - k, '#fff4c0'); dot(ctx, at.x, at.y - 4 - k, '#ff9040');
      break;
    case 'dust':
      dot(ctx, at.x + s, at.y - k, 'rgba(160,130,90,0.8)'); dot(ctx, at.x - s * 2, at.y - 1, 'rgba(160,130,90,0.6)'); dot(ctx, at.x + s * 3, at.y - 1 - k, 'rgba(160,130,90,0.5)');
      break;
    case 'splash':
      dot(ctx, at.x - 1, at.y - k, '#bfe3f2'); dot(ctx, at.x + 1, at.y - 1 + k, '#ffffff'); dot(ctx, at.x, at.y - 2, '#bfe3f2');
      break;
    case 'glow':
      dot(ctx, at.x, at.y - 1, '#d8f0ff'); dot(ctx, at.x - 1, at.y - 2 - k, '#a8c8ff'); dot(ctx, at.x + 1, at.y - 3 + k, '#c8a8ff'); dot(ctx, at.x, at.y - 4, '#ffffff');
      break;
    case 'steam':
      dot(ctx, at.x, at.y - 3 - k, 'rgba(230,230,230,0.8)'); dot(ctx, at.x + 1, at.y - 5 + k, 'rgba(230,230,230,0.6)'); dot(ctx, at.x - 1, at.y - 6, 'rgba(230,230,230,0.4)');
      break;
    case 'page':
      dot(ctx, at.x, at.y - 2, '#ffffff'); dot(ctx, at.x + s, at.y - 3, '#f0e6cc');
      break;
  }
}

/**
 * Draw everything that goes with a person for one moment of their routine, except the figure itself.
 * `layer` 'back' draws what is behind the figure (a tool held facing away, the basket), 'front' the rest.
 */
export function drawActExtras(ctx: Ctx, act: Act, facing: number, fx: number, fy: number, layer: 'back' | 'front', now: number): void {
  const behind = toolBehind(facing);
  if (layer === 'back' && act.basket && act.held !== 'basket') drawBasket(ctx, act.basket, facing, fx - (act.ox ?? 0), fy - (act.oy ?? 0));
  let end: { x: number; y: number } | null = null;
  if (act.tool && (layer === 'back') === behind) end = drawTool(ctx, act.tool, facing, fx, fy, act.pose);
  if (layer !== 'front') return;
  if (act.held) drawHeld(ctx, act.held, facing, fx, fy, act.pose);
  if (act.fx) {
    const s = sideOf(facing) || 1;
    const at = end && act.fx !== 'dust' && act.fx !== 'steam' ? end : { x: fx + s * 6, y: fy };
    drawFx(ctx, act.fx, at, s, now);
  }
}
