// Animation preview: renders villagers walking, idling and at every job's work loop to PNG sheets and GIFs,
// with the same pixel code the game uses (peopleKit, peopleAnim, peopleRoutines, peopleTools), so poses can
// be checked by eye without starting the game.
//   npx tsx packages/client/harness/animPreview.ts [outDir]
// Needs python3 with Pillow (harness/png.py does the PNG/GIF work).
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { walkPose, WALK_STEPS, poseSmall, type Pose } from '../src/peopleAnim';
import { dressFrame, FH, FW, outlineSmall, shrinkCore } from '../src/peopleKit';
import { workerOutfit } from '../src/peopleLooks';
import { type Act, idleActAt, toolOf, workActAt } from '../src/peopleRoutines';
import { carryTool, drawActExtras } from '../src/peopleTools';

const here = dirname(fileURLToPath(import.meta.url));
const out = process.argv[2] ?? '/tmp/anim';
mkdirSync(out, { recursive: true });
const py = join(here, 'png.py');

function loadSheet(name: string): Uint8ClampedArray {
  const tmp = join(out, `${name}.rgba`);
  execFileSync('python3', [py, 'decode', join(here, '../src/art/people', `${name}.png`), tmp]);
  return new Uint8ClampedArray(readFileSync(tmp));
}

/** A tiny stand-in for a canvas 2D context: fillStyle + fillRect onto RGBA pixels (alpha blended). */
class Pix {
  data: Uint8ClampedArray;
  private col: [number, number, number, number] = [0, 0, 0, 1];
  constructor(public w: number, public h: number, bg: string) {
    this.data = new Uint8ClampedArray(w * h * 4);
    this.fillStyle = bg;
    this.fillRect(0, 0, w, h);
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
  fillRect(x: number, y: number, w: number, h: number): void {
    for (let j = Math.round(y); j < Math.round(y + h); j++) for (let i = Math.round(x); i < Math.round(x + w); i++) {
      if (i < 0 || j < 0 || i >= this.w || j >= this.h) continue;
      const o = (j * this.w + i) * 4;
      const a = this.col[3];
      for (let k = 0; k < 3; k++) this.data[o + k] = this.data[o + k]! * (1 - a) + this.col[k]! * a;
      this.data[o + 3] = 255;
    }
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

const sheet = loadSheet('base_m');
const sheetF = loadSheet('base_f');
const farmer = loadSheet('farmer1_m');
const body = { skin: '#e8b890', hair: '#4a2e18', beard: 0, dress: '#7a6a58' };

type Core = { data: Uint8ClampedArray; w: number; h: number };
const cores = new Map<string, Core>();
function core(src: Uint8ClampedArray, job: string | null, facing: number, dressed: boolean, female = false): Core {
  const k = `${src === sheet ? 'm' : src === sheetF ? 'f' : 'farm'}|${job}|${facing}`;
  let c = cores.get(k);
  if (!c) {
    const outfit = dressed ? { skin: body.skin, hair: body.hair } : workerOutfit(body, job, female);
    c = shrinkCore(dressFrame(src, 256, facing, outfit, dressed), FW, FH, 2);
    cores.set(k, c);
  }
  return c;
}

/** Draw one person into a cell, feet at (fx, fy). */
function person(g: Pix, src: Uint8ClampedArray, job: string | null, facing: number, act: Act, fx: number, fy: number, dressed: boolean, female = false): void {
  const c = core(src, job, facing, dressed, female);
  const posed = outlineSmall(poseSmall(c.data, c.w, c.h, facing, act.pose), c.w, c.h);
  const x = fx + (act.ox ?? 0), y = fy + (act.oy ?? 0);
  const ctx = g as unknown as CanvasRenderingContext2D;
  g.fillStyle = 'rgba(0,0,0,0.3)';
  g.fillRect(x - 4, y + 1, 9, 1);
  drawActExtras(ctx, act, facing, x, y, 'back', 0);
  g.blit(posed, c.w, c.h, Math.round(x - c.w / 2), Math.round(y - c.h + 1));
  drawActExtras(ctx, act, facing, x, y, 'front', 0);
}

const CW = 48, CH = 48;
const BG = '#5e7a3a';

/** A strip of frames: rows of cells, each drawn by `draw(cellIndex)`. Saves a PNG sheet and a GIF. */
function save(name: string, frames: ((g: Pix, fx: number, fy: number) => void)[][], gifMs = 0): void {
  const rows = frames.length, cols = Math.max(...frames.map((r) => r.length));
  const g = new Pix(cols * CW, rows * CH, BG);
  frames.forEach((row, r) => row.forEach((draw, c) => draw(g, c * CW + CW / 2, r * CH + CH - 8)));
  const raw = join(out, `${name}.rgba`);
  writeFileSync(raw, g.data);
  // The PNG sheet keeps at most 24 frames per row (the GIF has them all).
  const pw = Math.min(g.w, 24 * CW);
  const sheetRaw = new Uint8ClampedArray(pw * g.h * 4);
  for (let y = 0; y < g.h; y++) sheetRaw.set(g.data.subarray(y * g.w * 4, (y * g.w + pw) * 4), y * pw * 4);
  writeFileSync(raw + '.sheet', sheetRaw);
  execFileSync('python3', [py, 'encode', raw + '.sheet', String(pw), String(g.h), '3', join(out, `${name}.png`)]);
  if (gifMs) {
    // One GIF: each row is one person, columns are time.
    execFileSync('python3', [py, 'gif', raw, String(g.w), String(g.h), String(CW), String(CH), '3', String(gifMs), join(out, `${name}.gif`)]);
  }
}

// Walk cycles for all 8 facings.
save('walk', [0, 1, 2, 3, 4, 5, 6, 7].map((f) =>
  Array.from({ length: WALK_STEPS }, (_, s) => (g: Pix, x: number, y: number) =>
    person(g, sheet, 'wood', f, { pose: walkPose(f, s) as Pose, tool: carryTool(toolOf('wood')) }, x, y, false))), 110);

// Work loops: sample each job every 120 ms.
const jobs = ['fishing', 'mining', 'stone', 'food', 'wood', 'herbs', 'build', 'smithing', 'sawing', 'baking', 'herding', 'hunting', 'scholar', 'mystic', 'healing'];
const frames = 120, step = 120;
const work = jobs.map((job) => {
  const farm = job === 'food' || job === 'herding';
  return Array.from({ length: frames }, (_, i) => (g: Pix, x: number, y: number) =>
    person(g, farm ? farmer : sheet, farm ? null : job, 1, workActAt(job, 3, 1, i * step), x, y, farm));
});
save('work', work, step);
// Idle people, several of them.
save('idle', [0, 1, 2, 3, 4, 5].map((id) =>
  Array.from({ length: 90 }, (_, i) => (g: Pix, x: number, y: number) => {
    const f = [0, 1, 7, 2, 6, 0][id]!;
    const a = idleActAt(id * 17, f, i * 120);
    const face = a.face ?? (a.turn ? (f + a.turn + 8) % 8 : f);
    person(g, id % 2 ? sheetF : sheet, null, face, a, x, y, false, id % 2 === 1);
  })), 120);
console.log(`wrote ${out}/walk.png, work.png, idle.png (+ .gif)`);
