// Animate a creature built on the owner's body with the same pixel-shift method as the villagers
// (src/peopleShift.ts): legs lift, body hops/dips, head nods. Only the sheet's own pixels move.
// Usage: npx tsx onbody_anim.ts IN.rgba OUT_PREFIX   (IN = 256x64 RGBA, 8 facings of 32x64)
// Writes OUT_PREFIX.walk.rgba (6 frames) and OUT_PREFIX.idle.rgba (4 frames): rows = facings, each frame 32x70.
import { readFileSync, writeFileSync } from 'node:fs';
import { cutShift, drawShift, findLegs, walkShift, BREATH_STEP, type ShiftPose } from '../../src/peopleShift';
import { RAW_TOP, RAW_W, RAW_H } from '../../src/peopleKit';

const [inp, out] = process.argv.slice(2) as [string, string];
const sheet = new Uint8ClampedArray(readFileSync(inp));
const SW = 256;
const facings: Uint8ClampedArray[] = [];
for (let f = 0; f < 8; f++) {
  const d = new Uint8ClampedArray(RAW_W * RAW_H * 4);
  for (let y = 0; y < 64; y++) for (let x = 0; x < 32; x++) {
    const s = (y * SW + f * 32 + x) * 4, t = ((y + RAW_TOP) * RAW_W + x) * 4;
    for (let k = 0; k < 4; k++) d[t + k] = sheet[s + k]!;
  }
  facings.push(d);
}
const fc = findLegs(facings[0]!, RAW_W, RAW_H);
const legTop = fc ? fc.crotch + 2 : 44 + RAW_TOP;
const cuts = facings.map((d, f) => cutShift(d, RAW_W, RAW_H, f === 2 || f === 6, legTop));

function render(poses: (f: number, i: number) => ShiftPose, n: number): Uint8ClampedArray {
  const W = RAW_W * n, H = RAW_H * 8;
  const o = new Uint8ClampedArray(W * H * 4);
  for (let f = 0; f < 8; f++) for (let i = 0; i < n; i++) {
    drawShift(cuts[f]!, poses(f, i), (x, y, c) => {
      if (x < 0 || y < 0 || x >= RAW_W || y >= RAW_H) return;
      const t = ((f * RAW_H + y) * W + i * RAW_W + x) * 4;
      o[t] = c[0]; o[t + 1] = c[1]; o[t + 2] = c[2]; o[t + 3] = c[3];
    });
  }
  return o;
}
writeFileSync(out + '.walk.rgba', render((f, i) => walkShift(f, i), 6));
writeFileSync(out + '.idle.rgba', render((_f, i) => {
  const b = BREATH_STEP[i]!;
  return { torso: b >= 2 ? 1 : 0, head: b >= 1 ? 1 : 0 };
}, 4));
console.log('ok', RAW_W, RAW_H);
