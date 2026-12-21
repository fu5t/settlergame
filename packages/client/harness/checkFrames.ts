// Frame checker run: poses the owner's base characters (walk, idle, a few work loops, every facing) in both rig
// modes (exact drawing / jointed rig), checks every frame with src/frameCheck.ts against the dressed drawing of
// the same facing, prints a compact table, writes a JSON summary and PNGs of the worst frames (failures in red).
//   npx tsx packages/client/harness/checkFrames.ts [outDir] [--lenient] [--json path]
// --lenient: allow the rig's darker far-limb shades (x0.8 / x0.85) as on-model colours.
// Needs python3 with Pillow (harness/png.py for decoding).
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkFrame, markFailures, type FrameReport, type Img, type Zone } from '../src/frameCheck';
import { walkPose, WALK_STEPS } from '../src/peopleAnim';
import { dressRaw, RAW_H, RAW_W, type Outfit } from '../src/peopleKit';
import { workerOutfit } from '../src/peopleLooks';
import { BX, BY, buildRig, INK, poseRig, PW, PH, rigMode, type Pose, type Rig } from '../src/peopleRig';
import { type Act, idleActAt, workActAt } from '../src/peopleRoutines';

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const flag = (f: string): boolean => args.includes(f);
const jsonAt = args.includes('--json') ? args[args.indexOf('--json') + 1]! : '/tmp/framecheck.json';
const out = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--json') ?? '/mnt/project-files/art/anim-audit/checker/';
mkdirSync(out, { recursive: true });
const tmp = '/tmp/framecheck-tmp';
mkdirSync(tmp, { recursive: true });
const py = join(here, 'png.py');

function loadSheet(name: string): Uint8ClampedArray {
  const f = join(tmp, `${name}.rgba`);
  execFileSync('python3', [py, 'decode', join(here, '../src/art/people', `${name}.png`), f]);
  return new Uint8ClampedArray(readFileSync(f));
}

const body = { skin: '#e8b890', hair: '#4a2e18', beard: 0, dress: '#7a6a58' };
type Kit = { rig: Rig; refs: Img[] };
const kits = new Map<string, Kit>();
const sheets = new Map<string, Uint8ClampedArray>();
function kitOf(sheet: string, job: string | null): Kit {
  const k = `${sheet}|${job}`;
  let r = kits.get(k);
  if (!r) {
    if (!sheets.has(sheet)) sheets.set(sheet, loadSheet(sheet));
    const o: Outfit = workerOutfit(body as never, job, sheet.endsWith('_f'));
    const frames = Array.from({ length: 8 }, (_, f) => dressRaw(sheets.get(sheet)!, 256, f, o, false));
    r = { rig: buildRig(frames), refs: frames.map((data) => ({ w: RAW_W, h: RAW_H, data })) };
    kits.set(k, r);
  }
  return r;
}

type Sample = { anim: string; frame: number; job: string | null; act: Act; facing: number };
const sampleList = (f: number): Sample[] => {
  const s: Sample[] = [];
  for (let i = 0; i < WALK_STEPS; i++) s.push({ anim: 'walk', frame: i, job: null, act: { pose: walkPose(f, i) }, facing: f });
  for (let i = 0; i < 6; i++) {
    const a = idleActAt(3 + f * 7 + i * 13, f, 1100 + i * 1700);
    s.push({ anim: 'idle', frame: i, job: null, act: a, facing: a.face ?? (a.turn ? (((f + a.turn) % 8) + 8) % 8 : f) });
  }
  for (const job of ['wood', 'mining', 'food', 'fishing']) for (let i = 0; i < 2; i++) {
    const a = workActAt(job, 3, f, 450 + i * 700);
    s.push({ anim: `work-${job}`, frame: i, job, act: a, facing: a.face ?? (a.turn ? (((f + a.turn) % 8) + 8) % 8 : f) });
  }
  return s;
};

type Row = { mode: string; sheet: string; facing: number; anim: string; frame: number; score: number; failures: string[]; report: FrameReport; img: Img; ref: Img };
const rows: Row[] = [];
const zone = (x: number, y: number): Rect4 => [Math.round(x) - 3, Math.round(y) - 3, Math.round(x) + 3, Math.round(y) + 3];
type Rect4 = [number, number, number, number];

for (const exact of [true, false]) {
  rigMode.exact = exact;
  const mode = exact ? 'exact' : 'rig';
  for (const sheet of ['base_m', 'base_f']) for (let f0 = 0; f0 < 8; f0++) for (const s of sampleList(f0)) {
    const { rig, refs } = kitOf(sheet, s.job);
    const f = s.facing;
    const pose: Pose = s.act.pose;
    const hold = { tool: s.act.tool, held: s.act.held };
    const posed = poseRig(rig, f, pose, hold);
    const img: Img = { w: PW, h: PH, data: posed.data };
    let mask: Uint8Array | null = null;
    if (hold.tool || hold.held) {
      // Tool and prop pixels: what changes when the same pose is drawn with empty hands.
      const bare = poseRig(rig, f, pose).data;
      mask = new Uint8Array(PW * PH);
      for (let i = 0; i < PW * PH; i++) {
        const o = i * 4;
        if (bare[o]! !== posed.data[o]! || bare[o + 1]! !== posed.data[o + 1]! || bare[o + 2]! !== posed.data[o + 2]! || bare[o + 3]! !== posed.data[o + 3]!) mask[i] = 1;
      }
    }
    const zones: Zone[] = [];
    const fr = (rig.facings[f] as unknown as { hand: Record<'R' | 'L', [number, number] | undefined> }).hand;
    for (const side of ['R', 'L'] as const) {
      const h = posed.hands[side], rh = fr[side];
      if (h && rh) zones.push({ name: `hand${side}`, frame: zone(h[0], h[1] + 2), ref: zone(rh[0], rh[1]) });
    }
    const report = checkFrame(img, refs[f]!, {
      ox: BX, oy: BY, mask, zones, heads: refs, facing: f,
      planted: s.anim !== 'walk' && !pose.hop && !pose.lift,
      extraColours: [[INK[0], INK[1], INK[2]]],
      shadeScales: flag('--lenient') ? [0.8, 0.85] : [],
    });
    const codes = [...new Set(report.failures.map((x) => x.check + (x.band ? `:${x.band}` : '')))];
    rows.push({ mode, sheet, facing: f, anim: s.anim, frame: s.frame, score: report.score, failures: codes, report, img, ref: refs[f]! });
  }
}
rigMode.exact = true;

// ---- table: one line per (mode, sheet, facing, anim): failing frames and how many frames broke each check ----
const pad = (s: string, n: number): string => (s + ' '.repeat(n)).slice(0, n);
const short: Record<string, string> = {
  offModel: 'off', invented: 'inv', components: 'pieces', neck: 'neck', headTurn: 'head', ankle: 'ankle',
  shading: 'shade', outline: 'line', noise: 'noise', limbMissing: 'limb', holes: 'holes', ground: 'ground',
};
console.log(`${pad('mode', 6)}${pad('sheet', 7)}${pad('fac', 4)}${pad('anim', 13)}${pad('fail', 6)}${pad('score', 6)}failures (check x frames) [frames]`);
const groups = new Map<string, Row[]>();
for (const r of rows) {
  const k = `${pad(r.mode, 6)}${pad(r.sheet, 7)}${pad(String(r.facing), 4)}${pad(r.anim, 13)}`;
  if (!groups.has(k)) groups.set(k, []);
  groups.get(k)!.push(r);
}
for (const [k, rs] of groups) {
  const bad = rs.filter((r) => r.failures.length);
  if (!bad.length && !flag('--all')) continue;
  const n: Record<string, number> = {};
  for (const r of bad) for (const c of new Set(r.report.failures.map((f) => f.check))) n[c] = (n[c] ?? 0) + 1;
  const mean = Math.round(rs.reduce((a, r) => a + r.score, 0) / rs.length);
  console.log(`${k}${pad(`${bad.length}/${rs.length}`, 6)}${pad(String(mean), 6)}${Object.entries(n).map(([c, m]) => `${short[c] ?? c}x${m}`).join(' ') || 'ok'}${bad.length < rs.length ? ` [${bad.map((r) => r.frame).join(',')}]` : ''}`);
}

// ---- summary ----
type Sum = { frames: number; failing: number; meanScore: number; byCheck: Record<string, number> };
const summary: Record<string, Sum> = {};
for (const r of rows) {
  const s = (summary[r.mode] ??= { frames: 0, failing: 0, meanScore: 0, byCheck: {} });
  s.frames++;
  s.meanScore += r.score;
  if (r.failures.length) s.failing++;
  for (const c of new Set(r.report.failures.map((f) => f.check))) s.byCheck[c] = (s.byCheck[c] ?? 0) + 1;
}
for (const [m, s] of Object.entries(summary)) {
  s.meanScore = +(s.meanScore / s.frames).toFixed(1);
  console.log(`${m}: ${s.failing}/${s.frames} frames fail, mean score ${s.meanScore}; frames failing each check: ${Object.entries(s.byCheck).map(([c, n]) => `${c} ${n}`).join(', ') || 'none'}`);
}
const worst = [...rows].filter((r) => r.failures.length).sort((a, b) => a.score - b.score || b.report.failures.length - a.report.failures.length).slice(0, 12);
writeFileSync(jsonAt, JSON.stringify({
  summary,
  frames: rows.map((r) => ({
    mode: r.mode, sheet: r.sheet, facing: r.facing, anim: r.anim, frame: r.frame, score: r.score,
    failures: r.report.failures.map((f) => ({ check: f.check, band: f.band, msg: f.msg, value: f.value, limit: f.limit })),
    fits: r.report.fits, metrics: r.report.metrics,
  })),
}, null, 1));
console.log(`summary: ${jsonAt}`);

// ---- worst frames: drawing | frame | frame with failures in red ----
const label = `
import sys
from PIL import Image, ImageDraw
raw, w, h, k, text, dst = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4]), sys.argv[5], sys.argv[6]
im = Image.frombytes('RGBA', (w, h), open(raw, 'rb').read()).resize((w * k, h * k), Image.NEAREST)
lines = text.split('\\n')
c = Image.new('RGBA', (w * k, h * k + 12 * len(lines) + 6), (30, 30, 30, 255))
c.paste(im, (0, 12 * len(lines) + 6))
d = ImageDraw.Draw(c)
for i, t in enumerate(lines): d.text((4, 3 + 12 * i), t, fill=(255, 230, 120, 255))
c.save(dst)
`;
// Old sheets from an earlier run (only this script's own file names in this one folder).
for (const f of readdirSync(out)) if (/^\d\d_(exact|rig)_.*\.png$/.test(f)) rmSync(join(out, f));
worst.forEach((r, i) => {
  const W = PW * 3, BG = [94, 122, 58, 255];
  const canvas = new Uint8ClampedArray(W * PH * 4);
  for (let p = 0; p < W * PH; p++) canvas.set(BG, p * 4);
  const blit = (src: Uint8ClampedArray, sw: number, sh: number, x: number, y: number): void => {
    for (let j = 0; j < sh; j++) for (let q = 0; q < sw; q++) {
      const s = (j * sw + q) * 4;
      if (!src[s + 3]) continue;
      canvas.set(src.subarray(s, s + 4), ((y + j) * W + x + q) * 4);
    }
  };
  blit(r.ref.data, RAW_W, RAW_H, BX, BY);
  blit(r.img.data, PW, PH, PW, 0);
  // Third panel: the frame greyed out, failures in red on top.
  const grey = new Uint8ClampedArray(r.img.data);
  for (let p = 0; p < PW * PH; p++) { const l = (grey[p * 4]! + grey[p * 4 + 1]! + grey[p * 4 + 2]!) / 3; grey.set([l * 0.6 + 60, l * 0.6 + 60, l * 0.6 + 60], p * 4); }
  blit(markFailures({ w: PW, h: PH, data: grey }, r.report).data, PW, PH, PW * 2, 0);
  const rawF = join(tmp, `worst${i}.rgba`);
  writeFileSync(rawF, canvas);
  const name = `${String(i + 1).padStart(2, '0')}_${r.mode}_${r.sheet}_f${r.facing}_${r.anim}_${r.frame}.png`;
  const text = [`${r.mode} ${r.sheet} facing ${r.facing} ${r.anim} #${r.frame}  score ${r.score}   (drawing | frame | failures red)`,
    ...[...new Set(r.report.failures.map((f) => f.check))].slice(0, 8).map((c) => {
      const fs = r.report.failures.filter((f) => f.check === c);
      return (c === 'invented' ? `invented: ${fs.map((f) => `${f.band} ${Math.round(f.value * 100)}%`).join(', ')}` : `${c}: ${fs[0]!.msg}`).slice(0, 100);
    })].join('\n');
  execFileSync('python3', ['-c', label, rawF, String(W), String(PH), '4', text, join(out, name)]);
});
console.log(`worst ${worst.length} frames: ${out}`);
