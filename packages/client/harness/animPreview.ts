// Animation preview: renders people walking, idling and at every job's work loop to PNG sheets and GIFs, with
// the same code the game uses (peopleKit, peopleRig, peopleAnim, peopleRoutines, peopleTools), so poses can be
// checked by eye without starting the game. Pixels are the owner's art pixels (1 art pixel = 1 image pixel
// before the zoom factor); things on the ground (baskets, chips, the fishing line) are at the world's pixel
// size (2 art pixels), as in the game at the usual zoom.
//   npx tsx packages/client/harness/animPreview.ts [outDir] [zoom]
// Needs python3 with Pillow (harness/png.py does the PNG/GIF work).
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { walkPose, WALK_STEPS } from '../src/peopleAnim';
import { dressRaw, type Outfit } from '../src/peopleKit';
import { dressedOutfit, workerOutfit } from '../src/peopleLooks';
import { walkDataOf } from '../src/peopleWalk';
import { AX, AY, buildRig, poseRig, PW, PH, type Rig } from '../src/peopleRig';
import { type Act, idleActAt, toolOf, workActAt } from '../src/peopleRoutines';
import { carryTool, drawActExtras, walkActOf } from '../src/peopleTools';

const here = dirname(fileURLToPath(import.meta.url));
const out = process.argv[2] ?? '/tmp/anim';
const ZOOM = Number(process.argv[3] ?? 3);
mkdirSync(out, { recursive: true });
const py = join(here, 'png.py');

function loadSheet(name: string): Uint8ClampedArray {
  const tmp = join(out, `${name.replace('/', '_')}.rgba`);
  execFileSync('python3', [py, 'decode', join(here, '../src/art/people', `${name}.png`), tmp]);
  return new Uint8ClampedArray(readFileSync(tmp));
}

/** RGBA canvas in art pixels, with a fillRect in world pixels (2 art pixels) for the ground things. */
class Pix {
  data: Uint8ClampedArray;
  private col: [number, number, number, number] = [0, 0, 0, 1];
  constructor(public w: number, public h: number, bg: string) {
    this.data = new Uint8ClampedArray(w * h * 4);
    this.fillStyle = bg;
    this.rect(0, 0, w, h);
  }
  set fillStyle(c: string) {
    if (c.startsWith('#')) {
      const n = c.length === 4 ? c.slice(1).split('').map((d) => d + d).join('') : c.slice(1, 7);
      const a = c.length === 9 ? parseInt(c.slice(7, 9), 16) / 255 : 1;
      this.col = [parseInt(n.slice(0, 2), 16), parseInt(n.slice(2, 4), 16), parseInt(n.slice(4, 6), 16), a];
    } else {
      const m = c.match(/rgba?\(([^)]+)\)/)!;
      const p = m[1]!.split(',').map(Number);
      this.col = [p[0]!, p[1]!, p[2]!, p[3] ?? 1];
    }
  }
  rect(x: number, y: number, w: number, h: number): void {
    for (let j = Math.round(y); j < Math.round(y + h); j++) for (let i = Math.round(x); i < Math.round(x + w); i++) {
      if (i < 0 || j < 0 || i >= this.w || j >= this.h) continue;
      const o = (j * this.w + i) * 4;
      const a = this.col[3];
      for (let k = 0; k < 3; k++) this.data[o + k] = this.data[o + k]! * (1 - a) + this.col[k]! * a;
      this.data[o + 3] = 255;
    }
  }
  /** A world-pixel view: (x, y) in world pixels round an origin (ox, oy) in art pixels. */
  world(ox: number, oy: number): CanvasRenderingContext2D {
    const setFill = (c: string): void => { this.fillStyle = c; };
    const rect = (x: number, y: number, w: number, h: number): void => this.rect(ox + x * 2, oy + y * 2, w * 2, h * 2);
    return {
      set fillStyle(c: string) { setFill(c); },
      fillRect(x: number, y: number, w: number, h: number) { rect(x, y, w, h); },
    } as unknown as CanvasRenderingContext2D;
  }
  blit(src: Uint8ClampedArray, sw: number, sh: number, x: number, y: number): void {
    for (let j = 0; j < sh; j++) for (let i = 0; i < sw; i++) {
      const s = (j * sw + i) * 4;
      if (src[s + 3]! === 0) continue;
      const dx = x + i, dy = y + j;
      if (dx < 0 || dy < 0 || dx >= this.w || dy >= this.h) continue;
      const o = (dy * this.w + dx) * 4;
      this.data[o] = src[s]!; this.data[o + 1] = src[s + 1]!; this.data[o + 2] = src[s + 2]!; this.data[o + 3] = 255;
    }
  }
}

const body = { skin: '#e8b890', hair: '#4a2e18', beard: 0, dress: '#7a6a58' };
const rigs = new Map<string, { rig: Rig; o: Outfit }>();
function rigOf(sheet: string, job: string | null): { rig: Rig; o: Outfit } {
  const k = `${sheet}|${job}`;
  let r = rigs.get(k);
  if (!r) {
    const src = loadSheet(sheet);
    const dressed = !sheet.startsWith('base');
    const o: Outfit = dressed ? dressedOutfit(body as never) : workerOutfit(body as never, job, sheet.endsWith('_f'));
    r = { rig: buildRig(Array.from({ length: 8 }, (_, f) => dressRaw(src, 256, f, o, dressed))), o };
    const wd = walkDataOf(sheet);
    if (wd) r.rig.walk = { map: loadSheet(`walk/walkmap_${sheet}`), data: wd, robe: !!o.robe };
    rigs.set(k, r);
  }
  return r;
}

/** Draw one person into a cell, feet at (fx, fy) (art pixels). */
function person(g: Pix, sheet: string, job: string | null, facing: number, act: Act, fx: number, fy: number, now: number): void {
  const { rig } = rigOf(sheet, job);
  const x = fx + (act.ox ?? 0) * 2, y = fy + (act.oy ?? 0) * 2;
  const w = g.world(x, y);
  g.fillStyle = 'rgba(0,0,0,0.3)';
  g.rect(x - 8, y + 1, 18, 2);
  drawActExtras(w, act, facing, 0, 0, 'back', now);
  const p = poseRig(rig, facing, act.pose, { tool: act.tool, held: act.held });
  g.blit(p.data, PW, PH, x - AX, y - AY);
  const tip = p.tip ? { x: (p.tip[0] - AX) / 2, y: (p.tip[1] - AY) / 2 } : null;
  drawActExtras(w, act, facing, 0, 0, 'front', now, tip);
}

const CW = 84, CH = 100;
const BG = '#5e7a3a';

/** Rows of cells (each drawn by a callback), saved as a PNG sheet (first `maxCols` columns) and a GIF. */
function save(name: string, cells: ((g: Pix, fx: number, fy: number) => void)[][], gifMs = 0, maxCols = 16): void {
  const rows = cells.length, cols = Math.max(...cells.map((r) => r.length));
  const g = new Pix(cols * CW, rows * CH, BG);
  cells.forEach((row, r) => row.forEach((draw, c) => draw(g, c * CW + CW / 2, r * CH + CH - 8)));
  const raw = join(out, `${name}.rgba`);
  writeFileSync(raw, g.data);
  const pw = Math.min(g.w, maxCols * CW);
  const sheetRaw = new Uint8ClampedArray(pw * g.h * 4);
  for (let y = 0; y < g.h; y++) sheetRaw.set(g.data.subarray(y * g.w * 4, (y * g.w + pw) * 4), y * pw * 4);
  writeFileSync(raw + '.sheet', sheetRaw);
  execFileSync('python3', [py, 'encode', raw + '.sheet', String(pw), String(g.h), String(ZOOM), join(out, `${name}.png`)]);
  if (gifMs) execFileSync('python3', [py, 'gif', raw, String(g.w), String(g.h), String(CW), String(CH), String(ZOOM), String(gifMs), join(out, `${name}.gif`)]);
}

const which = process.argv[4] ?? 'all';
// Walk cycles for all 8 facings (a woodcutter carrying the axe, and a plain walker).
if (which === 'all' || which === 'walk') {
  save('walk', [0, 1, 2, 3, 4, 5, 6, 7].map((f) =>
    Array.from({ length: WALK_STEPS * 2 }, (_, s) => (g: Pix, x: number, y: number) =>
      person(g, 'base_m', f % 2 ? 'wood' : null, f, f % 2 ? walkActOf(f, (s / WALK_STEPS) * 0.7 + 0.001, carryTool(toolOf('wood'))) : { pose: walkPose(f, s) }, x, y, 0))), 100, 8);
  // Women, farmers and leaders walking in profile and three-quarter.
  const who: [string, string | null][] = [['base_f', 'fishing'], ['farmer1_f', null], ['farmer2_m', null], ['leader1_m', null], ['leader2_f', null]];
  save('walk-people', who.flatMap(([sh, job]) => [1, 2].map((f) =>
    Array.from({ length: WALK_STEPS }, (_, s) => (g: Pix, x: number, y: number) => person(g, sh, job, f, { pose: walkPose(f, s) }, x, y, 0)))), 100, 8);
}

// Work loops: sample each job every 60 ms, two facings each.
const jobs = ['fishing', 'wood', 'mining', 'food', 'herbs', 'build', 'smithing', 'sawing', 'baking', 'herding', 'hunting', 'scholar', 'mystic', 'healing'];
if (which === 'all' || which === 'work') {
  for (const job of jobs) {
    const farm = job === 'food' || job === 'herding';
    const sheet = farm ? 'farmer1_m' : 'base_m';
    const n = job === 'fishing' ? 420 : 260;
    save(`work-${job}`, [2, 1].map((f) => Array.from({ length: n }, (_, i) => (g: Pix, x: number, y: number) => {
      const a = workActAt(job, 3, f, i * 60);
      const face = a.face ?? (a.turn ? (((f + a.turn) % 8) + 8) % 8 : f);
      person(g, sheet, farm ? null : job, face, a, x, y, i * 60);
    })), 60, 24);
  }
}

// Idle people.
if (which === 'all' || which === 'idle') {
  save('idle', [0, 1, 7, 2, 6, 3].map((f, id) => Array.from({ length: 300 }, (_, i) => (g: Pix, x: number, y: number) => {
    const a = idleActAt(id * 17 + 3, f, i * 60);
    const face = a.face ?? (a.turn ? (f + a.turn + 8) % 8 : f);
    person(g, id % 2 ? 'base_f' : 'base_m', null, face, a, x, y, i * 60);
  })), 60, 24);
}
console.log(`wrote ${out}`);
