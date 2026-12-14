// What the enemy is doing, shown on the map and in the fight bar: a red dotted line from each raider or
// monster to what it is going for (one of your squads, or the raid's target with a red cross on it), and
// a red word under each enemy group ("Raiding the Field", "Fighting Squad 1", "Running home"). Also works
// out which of your squads are really in the thick of it, so their own label says "Fighting" (not "Holding").
import type { DenBattle, Foe, Snapshot, Squad } from '@game/shared';
import { iso, pixelLine } from './iso';

type P = { x: number; y: number };

/** One foe's intent in a word. */
export type Intent = { kind: 'fighting' | 'chasing' | 'raiding' | 'plundering' | 'fleeing' | 'guarding' | 'coming'; squad?: number };

const near = (a: P, b: P, d: number) => Math.hypot(a.x - b.x, a.y - b.y) <= d;

/** What this foe is doing right now, as far as the screen can tell. */
export function intentOf(f: Foe, b: DenBattle, squadAt: Map<number, P>, nowTick: number): Intent {
  if (f.fleeing) return { kind: 'fleeing' };
  if (f.target !== null) {
    const at = squadAt.get(f.target);
    const struck = (b.hits ?? []).some((h) => h.by === 'foe' && h.from === f.id && nowTick - h.tick <= 10);
    if (struck || (at && near(f, at, (f.reach ?? 1) + 0.9))) return { kind: 'fighting', squad: f.target };
    return { kind: 'chasing', squad: f.target };
  }
  if (b.kind === 'raid' && b.raid) return near(f, { x: b.raid.tx, y: b.raid.ty }, 2.5) ? { kind: 'plundering' } : { kind: 'raiding' };
  if (b.kind === 'hamlet') return { kind: 'guarding' };
  return f.path.length ? { kind: 'coming' } : { kind: 'guarding' };
}

/** "2 fighting Squad 1, 1 going for the Field, 1 running home": the fight bar's line about the enemy. */
export function intentSummary(b: DenBattle, squads: Squad[], squadAt: Map<number, P>, nowTick: number): string {
  const name = (id?: number) => squads.find((s) => s.id === id)?.name ?? 'a squad';
  const what = b.raid?.what ?? 'the village';
  const counts = new Map<string, number>();
  for (const f of b.foes) {
    const i = intentOf(f, b, squadAt, nowTick);
    const text =
      i.kind === 'fighting'
        ? `fighting ${name(i.squad)}`
        : i.kind === 'chasing'
          ? `going for ${name(i.squad)}`
          : i.kind === 'raiding'
            ? `heading for ${what}`
            : i.kind === 'plundering'
              ? `plundering ${what}`
              : i.kind === 'fleeing'
                ? 'running home'
                : i.kind === 'coming'
                  ? 'on the move'
                  : b.kind === 'hamlet'
                    ? 'holding their ground'
                    : 'guarding the den';
    counts.set(text, (counts.get(text) ?? 0) + 1);
  }
  return [...counts].map(([t, n]) => `${n} ${t}`).join(', ');
}

/** Squads of yours that are trading blows right now (struck or been struck lately, or a foe on top of them). */
export function engagedSquads(snap: Snapshot, squadAt: Map<number, P>, nowTick: number, myRealmId: number): Set<number> {
  const out = new Set<number>();
  for (const b of snap.battles ?? []) {
    if (b.realmId !== myRealmId) continue;
    for (const h of b.hits ?? []) {
      if (nowTick - h.tick > 12 || h.tag === 'break') continue;
      out.add(h.by === 'squad' ? h.from : h.to);
    }
    for (const f of b.foes) if (intentOf(f, b, squadAt, nowTick).kind === 'fighting') out.add(f.target!);
  }
  return out;
}

/** Squads of yours heading out to a fight (sent at it, or answering a raid) but not in it yet. */
export function answeringSquads(snap: Snapshot, myRealmId: number): Set<number> {
  const out = new Set<number>();
  for (const b of snap.battles ?? []) {
    if (b.realmId !== myRealmId) continue;
    for (const id of b.raid?.answering ?? []) out.add(id);
  }
  for (const sq of snap.realms.find((r) => r.id === myRealmId)?.squads ?? []) if (sq.order.battleId !== undefined) out.add(sq.id);
  return out;
}

const RED = '#e8402a';

/** A red cross on the ground where the raid is going (blinks while it is being plundered). */
function crossAt(ctx: CanvasRenderingContext2D, x: number, y: number, blink: boolean): void {
  if (blink && Math.floor(performance.now() / 300) % 2) return;
  for (let k = -3; k <= 3; k++) {
    ctx.fillStyle = '#000';
    ctx.fillRect(x + k + 1, y + k + 1, 1, 1);
    ctx.fillRect(x + k + 1, y - k + 1, 1, 1);
    ctx.fillStyle = RED;
    ctx.fillRect(x + k, y + k, 1, 1);
    ctx.fillRect(x + k, y - k, 1, 1);
  }
}

function label(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color: string): void {
  ctx.font = 'bold 5px ui-monospace, Menlo, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#000';
  ctx.fillText(text, Math.round(x) + 1, Math.round(y) + 1);
  ctx.fillStyle = color;
  ctx.fillText(text, Math.round(x), Math.round(y));
}

/** Red intent lines, target crosses and labels for every fight in your village. */
export function drawFoeIntent(ctx: CanvasRenderingContext2D, snap: Snapshot, squadAt: Map<number, P>, foeAt: Map<number, P>, nowTick: number, myRealmId: number): void {
  const squads = snap.realms.find((r) => r.id === myRealmId)?.squads ?? [];
  ctx.save();
  for (const b of snap.battles ?? []) {
    if (b.realmId !== myRealmId || !b.foes.length) continue;
    const groups = new Map<string, P[]>();
    const raiders: P[] = [];
    for (const f of b.foes) {
      const at = foeAt.get(f.id) ?? f;
      const i = intentOf(f, b, squadAt, nowTick);
      const key = i.kind === 'fighting' || i.kind === 'chasing' ? `${i.kind}:${i.squad}` : i.kind;
      (groups.get(key) ?? groups.set(key, []).get(key)!).push(at);
      if (i.kind === 'chasing') {
        // Coming for one of your squads: a red dotted line with a head at the squad's feet.
        const to = squadAt.get(i.squad!);
        if (!to) continue;
        const a = iso(at.x, at.y);
        const c = iso(to.x, to.y);
        ctx.globalAlpha = 0.85;
        pixelLine(ctx, a.x, a.y, c.x, c.y, RED, 2);
        const ang = Math.atan2(c.y - a.y, c.x - a.x);
        pixelLine(ctx, c.x, c.y, c.x - Math.cos(ang - 0.6) * 5, c.y - Math.sin(ang - 0.6) * 5, RED);
        pixelLine(ctx, c.x, c.y, c.x - Math.cos(ang + 0.6) * 5, c.y - Math.sin(ang + 0.6) * 5, RED);
        ctx.globalAlpha = 1;
      } else if (i.kind === 'raiding' || i.kind === 'coming') raiders.push(at);
    }
    // Raiders on their way: one line from the middle of the pack to the target, and a cross on it.
    if (b.kind === 'raid' && b.raid) {
      const t = iso(b.raid.tx, b.raid.ty);
      if (raiders.length) {
        const m = mid(raiders);
        const a = iso(m.x, m.y);
        ctx.globalAlpha = 0.7;
        pixelLine(ctx, a.x, a.y, t.x, t.y, RED, 3);
        ctx.globalAlpha = 1;
      }
      crossAt(ctx, Math.round(t.x), Math.round(t.y), b.raid.at !== undefined);
      label(ctx, b.raid.at !== undefined ? 'PLUNDERING!' : 'RAID TARGET', t.x, t.y + 10, RED);
    }
    // A word under each group of foes (your squads have theirs above): what they are doing.
    for (const [key, pts] of groups) {
      const kind = key.split(':')[0] as Intent['kind'];
      const id = Number(key.split(':')[1]);
      const name = squads.find((s) => s.id === id)?.name ?? 'your squad';
      const text =
        kind === 'fighting'
          ? `Fighting ${name}`
          : kind === 'chasing'
            ? `After ${name}`
            : kind === 'raiding'
              ? 'Raiding'
              : kind === 'plundering'
                ? 'Plundering'
                : kind === 'fleeing'
                  ? 'Running home'
                  : kind === 'coming'
                    ? 'Coming'
                    : b.kind === 'hamlet'
                      ? 'Defending'
                      : 'Guarding den';
      const m = mid(pts);
      const p = iso(m.x, m.y);
      label(ctx, pts.length > 1 ? `${text} (${pts.length})` : text, p.x, p.y + 9, kind === 'fleeing' ? '#c8c0b0' : RED);
    }
  }
  ctx.restore();
}

function mid(pts: P[]): P {
  return { x: pts.reduce((s, p) => s + p.x, 0) / pts.length, y: pts.reduce((s, p) => s + p.y, 0) / pts.length };
}
