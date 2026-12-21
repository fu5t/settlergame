// The owner's people art: each sheet is 8 facings of 32 x 64 art pixels (made from the owner's sheets
// by scripts/people-art.py). Farmers wear the Farmer art, the village's leader the VillageLeader art;
// everyone else (workers, soldiers, bandits, merchants) is the Base body dressed by peopleKit.ts.
// Every sheet gets its people's skin and hair. Drawn at half size (see PEOPLE_SHRINK).
import base_f from './art/people/base_f.png';
import base_m from './art/people/base_m.png';
import farmer1_f from './art/people/farmer1_f.png';
import farmer1_m from './art/people/farmer1_m.png';
import farmer2_f from './art/people/farmer2_f.png';
import farmer2_m from './art/people/farmer2_m.png';
import farmer3_f from './art/people/farmer3_f.png';
import farmer3_m from './art/people/farmer3_m.png';
import leader1_f from './art/people/leader1_f.png';
import leader1_m from './art/people/leader1_m.png';
import leader2_f from './art/people/leader2_f.png';
import leader3_f from './art/people/leader3_f.png';
import leader3_m from './art/people/leader3_m.png';
import { poseKey, type Pose } from './peopleAnim';
import { dressRaw, type Outfit, outfitKey, shapeFrame } from './peopleKit';
import { AX, AY, BX, BY, buildRig, type Holding, poseRig, PW, PH, type Rig } from './peopleRig';
import { walkDataOf, WALK_MAP_H, WALK_MAP_W } from './peopleWalk';
import { WALK_MAPS } from './peopleWalkMaps';

export type PersonKind = 'base' | 'farmer' | 'leader';

/** Sheet name by its url (the walk maps are found by name). */
const SHEET_NAME = new Map<string, string>(Object.entries({
  base_f, base_m, farmer1_f, farmer1_m, farmer2_f, farmer2_m, farmer3_f, farmer3_m,
  leader1_f, leader1_m, leader2_f, leader3_f, leader3_m,
}).map(([n, u]) => [u, n]));

const SHEETS: Record<PersonKind, { f: string[]; m: string[] }> = {
  base: { f: [base_f], m: [base_m] },
  farmer: { f: [farmer1_f, farmer2_f, farmer3_f], m: [farmer1_m, farmer2_m, farmer3_m] },
  leader: { f: [leader1_f, leader2_f, leader3_f], m: [leader1_m, leader3_m] },
};

/** Jobs that wear the Farmer art. */
const FARM_JOBS = new Set(['food', 'herding']);

/** Which art a villager wears: the leader's, a farmer's (fields and herds), or the plain base. */
export function personKindOf(job: string | null, leader: boolean): PersonKind {
  if (leader) return 'leader';
  return job !== null && FARM_JOBS.has(job) ? 'farmer' : 'base';
}

/** The sheet for a kind, woman or man, picked steadily by the villager's id. */
export function sheetOf(kind: PersonKind, female: boolean, id: number): string {
  const list = SHEETS[kind][female ? 'f' : 'm'];
  return list[Math.abs(id) % list.length]!;
}

/**
 * Which of the 8 facings to show when walking by (dx, dy) tiles. Sheet order (as seen on screen):
 * 0 front (down the screen), 1 down-right, 2 right, 3 up-right, 4 back (up the screen), 5 up-left,
 * 6 left, 7 down-left. Tile +x goes down-right on screen, tile +y goes down-left.
 */
export function facingOf(dx: number, dy: number): number {
  const sx = (dx - dy) * 2;
  const sy = dx + dy;
  if (sx === 0 && sy === 0) return 0;
  const k = ((Math.round(Math.atan2(sy, sx) / (Math.PI / 4)) % 8) + 8) % 8; // 0 right, 2 down, 4 left, 6 up
  return (10 - k) % 8;
}

/**
 * People are drawn at the owner's own art size: one art pixel is half a world pixel (a person stands about
 * 32 world pixels tall, the size they always had), so at the usual zoom every pixel of the owner's drawing
 * shows, and nothing is shrunk or re-sampled. At odd zoom levels the figure is scaled by the nearest whole
 * number of screen pixels per art pixel (crisp, never uneven pixels).
 */
export const PERSON_W = 18;
export const PERSON_H = 36;
/** World pixels per art pixel. */
const ART_SCALE = 0.5;

/** Every sheet's pixels once loaded (null while loading). */
const sheets = new Map<string, Uint8ClampedArray | null>();
function sheetPixels(url: string, w = 256, h = 64): Uint8ClampedArray | null {
  if (sheets.has(url)) return sheets.get(url)!;
  sheets.set(url, null);
  const im = new Image();
  im.onload = () => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(im, 0, 0);
    sheets.set(url, g.getImageData(0, 0, w, h).data);
  };
  im.src = url;
  return null;
}

/** Rigs by sheet and outfit (each the 8 dressed facings cut into parts). */
const rigs = new Map<string, Rig>();
/** Posed frames, by sheet, outfit, facing, pose and what is in the hands. */
type Frame = { img: HTMLCanvasElement; tip: [number, number] | null };
const frames = new Map<string, Frame>();

/** The rig for a sheet in an outfit (null while the sheet loads). `dressed`: Farmer/Leader art. */
export function personRig(url: string, outfit: Outfit, dressed: boolean): Rig | null {
  const key = `${url}|${outfitKey(outfit)}`;
  const hit = rigs.get(key);
  if (hit) return hit;
  const src = sheetPixels(url);
  if (!src) return null;
  // The drawn walk (not for robes: their legs stay hidden under the hem).
  const name = SHEET_NAME.get(url);
  const walkData = name ? walkDataOf(name) : null;
  const walkMap = walkData ? sheetPixels(WALK_MAPS[name!]!, WALK_MAP_W, WALK_MAP_H) : null;
  if (walkData && !walkMap) return null;
  if (rigs.size > 400) { rigs.clear(); frames.clear(); }
  const rig = buildRig(Array.from({ length: 8 }, (_, f) => dressRaw(src, 256, f, outfit, dressed)));
  if (walkData && walkMap) rig.walk = { map: walkMap, data: walkData, robe: !!outfit.robe };
  rigs.set(key, rig);
  return rig;
}

/** True once a person's art is ready to draw. */
export function personFrames(url: string, outfit: Outfit, dressed: boolean): boolean {
  return personRig(url, outfit, dressed) !== null;
}

/** A posed frame's pixels (PW x PH, feet at AX, AY), shaped for the outfit's height and build. */
export function posedPixels(rig: Rig, outfit: Outfit, facing: number, pose: Pose, hold?: Holding): { data: Uint8ClampedArray; tip: [number, number] | null } {
  const p = poseRig(rig, facing, pose, hold);
  const shaped = outfit.height || outfit.widen ? shapeFrame(p.data, PW, PH, BX, BY, outfit, PW, PH) : p.data;
  return { data: shaped, tip: p.tip };
}

function toCanvas(d: Uint8ClampedArray, w: number, h: number): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  out.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(d), w, h), 0, 0);
  return out;
}

function holdKey(h?: Holding): string {
  if (!h) return '';
  const t = h.tool;
  return `${t ? `${t.kind}:${t.angle}` : ''}|${h.held ?? ''}`;
}

/** A facing in a pose with what is in the hands, cached. */
function frameOf(url: string, outfit: Outfit, facing: number, pose: Pose, hold?: Holding): Frame | null {
  const rig = personRig(url, outfit, !isBase(url));
  if (!rig) return null;
  const key = `${url}|${outfitKey(outfit)}|${facing}|${poseKey(pose)}|${holdKey(hold)}`;
  let f = frames.get(key);
  if (!f) {
    if (frames.size > 8000) frames.clear();
    const p = posedPixels(rig, outfit, facing, pose, hold);
    f = { img: toCanvas(p.data, PW, PH), tip: p.tip };
    frames.set(key, f);
  }
  return f;
}

/** Start loading every sheet now, so people show in their art from the first frames. */
export function preloadPeople(): void {
  for (const k of Object.values(SHEETS)) for (const url of [...k.f, ...k.m]) sheetPixels(url);
  for (const url of Object.values(WALK_MAPS)) sheetPixels(url, WALK_MAP_W, WALK_MAP_H);
}

/**
 * Draw a person with their feet's middle at (fx, fy) (world pixels). Returns null while the art is still
 * loading (the caller draws the stand-in instead), otherwise where the tool's tip is (world pixels).
 * Drawn in screen pixels at a whole number of screen pixels per art pixel, so every pixel stays square.
 */
export function drawPerson(ctx: CanvasRenderingContext2D, url: string, outfit: Outfit, facing: number, fx: number, fy: number, pose: Pose = {}, hold?: Holding): { tip: { x: number; y: number } | null } | null {
  const f = frameOf(url, outfit, facing, pose, hold);
  if (!f) return null;
  const m = ctx.getTransform();
  const zoom = Math.abs(m.a) || 1;
  const want = zoom * ART_SCALE;
  // Whole screen pixels per art pixel, never more than the map's own scale (people stay in proportion).
  const k = want >= 1 ? Math.floor(want) : want;
  const sx = m.a * fx + m.c * fy + m.e;
  const sy = m.b * fx + m.d * fy + m.f;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(f.img, Math.round(sx - AX * k), Math.round(sy - AY * k), PW * k, PH * k);
  ctx.restore();
  const tip = f.tip ? { x: fx + ((f.tip[0] - AX) * k) / zoom, y: fy + ((f.tip[1] - AY) * k) / zoom } : null;
  return { tip };
}

/** The plain base body (dressed in code) for a woman or a man. */
export function baseSheet(female: boolean): string {
  return female ? base_f : base_m;
}
function isBase(url: string): boolean {
  return url === base_f || url === base_m;
}

/**
 * Each village's leader for the art: its eldest person who is not a soldier (earliest birth day, then
 * lowest id). Returns their ids.
 */
export function villageLeaders(people: readonly { id: number; realmId: number; role: string | null; born?: number }[]): Set<number> {
  const best = new Map<number, { id: number; born: number }>();
  for (const p of people) {
    if (p.role === 'guard') continue;
    const born = p.born ?? Infinity;
    const b = best.get(p.realmId);
    if (!b || born < b.born || (born === b.born && p.id < b.id)) best.set(p.realmId, { id: p.id, born });
  }
  return new Set([...best.values()].map((b) => b.id));
}
