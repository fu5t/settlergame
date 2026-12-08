// Day/night tint and weather drawn over the village map.
import { TILE } from '../render';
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
  if (dark < 0.3) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const r = Math.max(7, 8 * cam.zoom);
  for (const b of S.snap.buildings) {
    if (!b.built || !LIT.has(b.type)) continue;
    const x = (b.x * TILE + 8 - cam.x) * cam.zoom;
    const y = (b.y * TILE + 9 - cam.y) * cam.zoom;
    if (x < -r || y < -r || x > w + r || y > h + r) continue;
    // A slow flicker per house so the village feels lived in.
    const flick = 0.85 + 0.15 * Math.sin(performance.now() / 300 + b.id * 1.7);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(255,200,110,${0.6 * dark * flick})`);
    g.addColorStop(1, 'rgba(255,170,80,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  ctx.restore();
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
      ctx.strokeStyle = 'rgba(180,200,230,0.45)';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - 3, y - 12);
      ctx.stroke();
    } else if (kind === 'snow') {
      const speed = 25 + r2 * 35;
      const y = (r1 * h + t * speed) % h;
      const x = (r2 * w + Math.sin(t * 0.8 + i) * 12) % w;
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      const size = r2 > 0.6 ? 4 : 3;
      ctx.fillRect(Math.round(x), Math.round(y), size, size);
    } else {
      const speed = 30 + r2 * 30;
      const y = (r1 * h + t * speed) % h;
      const x = (r2 * w + Math.sin(t * 1.2 + i) * 30 + t * 15) % w;
      ctx.fillStyle = ['#c8742a', '#d8a040', '#a8502a'][i % 3]!;
      ctx.fillRect(Math.round(x), Math.round(y), 4, 3);
    }
  }
}
