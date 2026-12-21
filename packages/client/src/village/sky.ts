// Day/night tint and weather drawn over the village map.
import { tileToScreen } from '../iso';
import { seasonOf, type World } from '@game/sim';
import { setMusicSeason } from '../sound';
import { S } from './state';
import { cam, canvas, ctx } from './core';
import { myRealm } from '../main';

/** Weather over the map: snow in winter, rain while a storm flag is set, falling leaves in autumn. Screen space, no state. */
// Day and night: dusk and dawn tint the land, and at night windows glow. Off at the fastest speeds, where days flash by.
const LIT = new Set(['hut', 'house', 'tavern', 'school', 'shrine', 'market', 'smithy', 'bakery', 'healer', 'guildhall', 'runeforge', 'moongrove', 'pantry', 'barracks', 'watchtower', 'smelter', 'mill']);
export function drawDaylight(sinceTicks: number): void {
  if (!S.snap || !S.config || S.snap.speed >= 8) return;
  const tpd = S.config.time.ticksPerDay;
  const f = ((S.snap.tick + sinceTicks) % tpd) / tpd;
  // Darkness 0..1: night from 80% of the day, dusk from 70%, dawn until 5%.
  const dark = f < 0.05 ? 1 - f / 0.05 : f < 0.7 ? 0 : f < 0.8 ? (f - 0.7) / 0.1 : 1;
  if (dark <= 0) return;
  const w = canvas.width;
  const h = canvas.height;
  // Dusk glows orange on the way down; dawn is cool and short.
  const dusk = f >= 0.7 && f < 0.85 ? Math.sin(((f - 0.7) / 0.15) * Math.PI) : 0;
  if (dusk > 0) {
    ctx.fillStyle = `rgba(255,130,50,${0.14 * dusk})`;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.fillStyle = `rgba(12,18,52,${0.42 * dark})`;
  ctx.fillRect(0, 0, w, h);
}
/** How dark the night is now (0 day .. 1 night), for the window glow; 0 at the fastest speeds. */
export function nightDark(): number {
  if (!S.snap || !S.config || S.snap.speed >= 8) return 0;
  const f = (S.snap.tick % S.config.time.ticksPerDay) / S.config.time.ticksPerDay;
  return f < 0.05 ? 1 - f / 0.05 : f < 0.7 ? 0 : f < 0.8 ? (f - 0.7) / 0.1 : 1;
}
export function isLit(type: string): boolean {
  return LIT.has(type);
}
/**
 * A lit building's window glow, drawn straight after the building in the depth order (so people standing
 * in front of it are not washed out by the light). Screen space; three stepped bands of whole art pixels.
 */
export function drawWindowGlow(b: { id: number; x: number; y: number }, dark: number): void {
  if (dark < 0.3) return;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'lighter';
  const p = pixelSize();
  const at = tileToScreen(cam, b.x, b.y);
  const x = snapX(at.x);
  const y = snapY(at.y - 6 * cam.zoom);
  // A slow flicker per house so the village feels lived in.
  const flick = 0.85 + 0.15 * Math.sin(performance.now() / 300 + b.id * 1.7);
  ctx.fillStyle = `rgba(255,185,95,${0.2 * dark * flick})`;
  for (const R of [8, 5, 3]) {
    const c = Math.max(1, Math.round(R / 3)); // cut corners
    ctx.fillRect(x - R * p, y - (R - c) * p, 2 * R * p, 2 * (R - c) * p);
    ctx.fillRect(x - (R - c) * p, y - R * p, 2 * (R - c) * p, c * p);
    ctx.fillRect(x - (R - c) * p, y + (R - c) * p, 2 * (R - c) * p, c * p);
  }
  ctx.restore();
}
/** One art pixel on screen: the village camera's whole-number zoom. */
function pixelSize(): number {
  return Math.max(1, Math.round(cam.zoom));
}
/** Snap a screen position onto the art-pixel grid of the village map. */
function snapX(v: number): number {
  const p = pixelSize();
  const o = (((-Math.round(cam.x * cam.zoom)) % p) + p) % p;
  return Math.round((v - o) / p) * p + o;
}
function snapY(v: number): number {
  const p = pixelSize();
  const o = (((-Math.round(cam.y * cam.zoom)) % p) + p) % p;
  return Math.round((v - o) / p) * p + o;
}

export function drawWeather(now: number): void {
  const realm = myRealm();
  const season = seasonOf({ tick: S.snap!.tick, config: S.config! } as unknown as World).index;
  setMusicSeason(season);
  const storm = realm ? (realm.flags.storm ?? -1) >= 0 : false;
  const kind = storm ? 'rain' : season === 3 ? 'snow' : season === 2 ? 'leaves' : null;
  if (!kind) return;
  const w = canvas.width;
  const h = canvas.height;
  const count = kind === 'rain' ? 200 : kind === 'snow' ? 220 : 40;
  const t = now / 1000;
  const p = pixelSize();
  for (let i = 0; i < count; i++) {
    // Each particle has a fixed lane and speed from its index: smooth, endless, no memory.
    const a = Math.sin(i * 12.9898) * 43758.5453;
    const r1 = a - Math.floor(a);
    const b = Math.sin(i * 78.233) * 12345.678;
    const r2 = b - Math.floor(b);
    if (kind === 'rain') {
      const speed = 500 + r2 * 300;
      const y = (r1 * h + t * speed) % (h + 20);
      const x = (r2 * w + y * 0.25) % w;
      // A short streak of whole art pixels, slanting like the wind.
      ctx.fillStyle = 'rgba(180,200,230,0.45)';
      for (let k = 0; k < 3; k++) ctx.fillRect(snapX(x - k * p), snapY(y - k * 3 * p), p, 3 * p);
    } else if (kind === 'snow') {
      const speed = 25 + r2 * 35;
      const y = (r1 * h + t * speed) % h;
      const x = (r2 * w + Math.sin(t * 0.8 + i) * 12) % w;
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      const size = r2 > 0.6 ? 2 * p : p;
      ctx.fillRect(snapX(x), snapY(y), size, size);
    } else {
      const speed = 30 + r2 * 30;
      const y = (r1 * h + t * speed) % h;
      const x = (r2 * w + Math.sin(t * 1.2 + i) * 30 + t * 15) % w;
      ctx.fillStyle = ['#c8742a', '#d8a040', '#a8502a'][i % 3]!;
      ctx.fillRect(snapX(x), snapY(y), 2 * p, p);
    }
  }
}
