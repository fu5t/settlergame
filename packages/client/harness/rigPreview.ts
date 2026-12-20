// Rig preview: the owner's art next to the rig's rest pose, and test poses, at full art size.
//   npx tsx packages/client/harness/rigPreview.ts [outDir]
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dressRaw, RAW_H, RAW_W, type Outfit } from '../src/peopleKit';
import { workerOutfit } from '../src/peopleLooks';
import { buildRig, poseRig, PW, PH, BX, BY, type Pose } from '../src/peopleRig';

const here = dirname(fileURLToPath(import.meta.url));
const out = process.argv[2] ?? '/tmp/rig';
mkdirSync(out, { recursive: true });
const py = join(here, 'png.py');
function loadSheet(name: string): Uint8ClampedArray {
  const tmp = join(out, `${name}.rgba`);
  execFileSync('python3', [py, 'decode', join(here, '../src/art/people', `${name}.png`), tmp]);
  return new Uint8ClampedArray(readFileSync(tmp));
}
const body = { skin: '#e8b890', hair: '#4a2e18', beard: 0, dress: '#7a6a58' };

function rigFor(sheet: string, job: string | null, dressed = false) {
  const src = loadSheet(sheet);
  const o: Outfit = dressed ? { skin: body.skin, hair: body.hair } : workerOutfit(body, job, sheet.endsWith('_f'));
  const frames = Array.from({ length: 8 }, (_, f) => dressRaw(src, 256, f, o, dressed));
  return { rig: buildRig(frames), frames };
}

class Img {
  data: Uint8ClampedArray;
  constructor(public w: number, public h: number) {
    this.data = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) { this.data[i * 4] = 94; this.data[i * 4 + 1] = 122; this.data[i * 4 + 2] = 58; this.data[i * 4 + 3] = 255; }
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
  save(name: string, k: number): void {
    const raw = join(out, `${name}.rgba`);
    writeFileSync(raw, this.data);
    execFileSync('python3', [py, 'encode', raw, String(this.w), String(this.h), String(k), join(out, `${name}.png`)]);
  }
  gif(name: string, cw: number, ch: number, k: number, ms: number): void {
    const raw = join(out, `${name}.rgba`);
    writeFileSync(raw, this.data);
    execFileSync('python3', [py, 'gif', raw, String(this.w), String(this.h), String(cw), String(ch), String(k), String(ms), join(out, `${name}.gif`)]);
  }
}

export function walkPose(step: number): Pose {
  // Right foot through one cycle: contact (heel), down, pass under, up (heel rising), toe-off, lift, pass, reach.
  const ff = [6, 3, 0, -3, -6, -3, 1, 5];
  const fu = [0, 0, 0, 0.5, 2, 4, 5, 2];
  const ft = [-15, 0, 0, 10, 30, 40, 15, -10];
  const bob = [1, 2, 0, -1, 1, 2, 0, -1];
  const hf = [-6, -7, -5, 0, 5, 7, 5, 0];
  const i = step % 8, j = (step + 4) % 8;
  const hu = (f: number): number => Math.abs(f) * 0.3 + (f > 0 ? 1 : 0);
  return {
    bob: bob[i], lean: 1,
    fR: [ff[i]!, fu[i]!, -2], fL: [ff[j]!, fu[j]!, -2], tR: ft[i], tL: ft[j],
    hR: [hf[i]!, hu(hf[i]!), 0], hL: [hf[j]!, hu(hf[j]!), 0],
  };
}

const CW = 48, CH = 80;
for (const [sheet, job, dressed] of [['base_m', null, false], ['base_m', 'wood', false], ['farmer1_m', null, true], ['farmer1_f', null, true], ['leader1_m', null, true], ['base_f', 'fishing', false]] as const) {
  const { rig, frames } = rigFor(sheet, job, dressed);
  const name = `${sheet}${job ? '_' + job : ''}`;
  // Row 1: owner's art; row 2: rig at rest.
  const g = new Img(8 * CW, 2 * CH);
  for (let f = 0; f < 8; f++) {
    g.blit(frames[f]!, RAW_W, RAW_H, f * CW + (CW - RAW_W) / 2, 4);
    const p = poseRig(rig, f, {});
    g.blit(p.data, PW, PH, f * CW + (CW - RAW_W) / 2 - BX, CH + 4 - BY);
  }
  g.save(`rest_${name}`, 4);
  // Walk: 8 facings x 8 frames.
  const w = new Img(8 * CW, 8 * CH);
  for (let f = 0; f < 8; f++) for (let s = 0; s < 8; s++) {
    const p = poseRig(rig, f, walkPose(s));
    w.blit(p.data, PW, PH, s * CW + (CW - RAW_W) / 2 - BX, f * CH + 4 - BY);
  }
  w.save(`walk_${name}`, 3);
  // GIF: time across, facings down.
  w.gif(`walk_${name}`, CW, CH, 3, 110);
}
console.log('ok', out);
