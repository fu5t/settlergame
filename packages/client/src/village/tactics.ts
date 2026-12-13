// Commanding squads in a fight: several squads at once (shift-click), right-drag to place them in a
// line facing the way you drag, right-click a monster to send them after that one, F1-F4 formations.
import { pingOrder } from '../orderFx';
import type { Formation } from '@game/shared';
import { lineSpots } from '../battlefx';
import { S } from './state';
import { send } from '../main';
import { toast, updateHud } from './hud';

type P = { x: number; y: number };

/** The squads that take your orders: the selected one plus any picked with shift-click. */
export function orderedSquads(): number[] {
  if (S.sel?.kind !== 'squad') return [];
  const mine = S.snap?.realms.find((r) => r.id === S.welcome?.realmId);
  const ids = [S.sel.id, ...S.group.filter((id) => id !== S.sel!.id)];
  return ids.filter((id) => mine?.squads.some((s) => s.id === id));
}

/** Shift-click on a squad: add it to (or take it out of) the group. Returns true if handled. */
export function toggleGroup(id: number): void {
  if (S.sel?.kind !== 'squad') {
    S.sel = { kind: 'squad', id };
    S.group = [];
    return;
  }
  if (S.sel.id === id) return;
  S.group = S.group.includes(id) ? S.group.filter((x) => x !== id) : [...S.group, id];
}

/** The monster in a live fight under the mouse (exact tile position), if any. */
export function foeUnder(exact: P): number | null {
  let best: { id: number; d: number } | null = null;
  for (const b of S.snap?.battles ?? []) {
    if (b.realmId !== S.welcome?.realmId) continue;
    for (const f of b.foes) {
      const d = Math.hypot(f.x + 0.5 - exact.x, f.y + 0.5 - exact.y);
      if (d < 0.9 && (!best || d < best.d)) best = { id: f.id, d };
    }
  }
  return best?.id ?? null;
}

/** Where each ordered squad will stand for a move to `to` facing `facing` (side by side, across the facing). */
export function spotsFor(to: P, facing: number): P[] {
  return lineSpots(to, facing, Math.max(1, orderedSquads().length));
}

/** Middle of the ordered squads. */
function centreOf(ids: number[]): P {
  const mine = S.snap?.realms.find((r) => r.id === S.welcome?.realmId);
  const at = ids.map((id) => mine?.squads.find((s) => s.id === id)).filter((s) => s !== undefined);
  if (!at.length) return { x: 0, y: 0 };
  return { x: at.reduce((a, s) => a + s.x, 0) / at.length, y: at.reduce((a, s) => a + s.y, 0) / at.length };
}

/** Move the ordered squads to a spot: in a line across the facing (dragged, or the way they walk). */
/** queue: add the spot as one more stop after the current move (shift + right-click). */
export function moveSquads(to: P, face?: number, queue = false): void {
  const ids = orderedSquads();
  if (!ids.length || !S.welcome) return;
  pingOrder(to.x, to.y);
  const c = centreOf(ids);
  const facing = face ?? Math.atan2(to.y - c.y, to.x - c.x);
  const spots = lineSpots(to, facing, ids.length);
  // The squad furthest along the line's "right" takes the right-hand spot, so they do not cross over.
  const rx = -Math.sin(facing);
  const ry = Math.cos(facing);
  const mine = S.snap?.realms.find((r) => r.id === S.welcome!.realmId);
  const sorted = [...ids].sort((a, b) => {
    const sa = mine?.squads.find((s) => s.id === a);
    const sb = mine?.squads.find((s) => s.id === b);
    return (sa ? sa.x * rx + sa.y * ry : 0) - (sb ? sb.x * rx + sb.y * ry : 0);
  });
  sorted.forEach((id, i) => {
    const t = spots[i]!;
    send({ type: 'SquadOrder', realmId: S.welcome!.realmId, squadId: id, order: { kind: 'move', x: t.x, y: t.y, ...(face !== undefined ? { face } : {}), ...(queue ? { queue: true } : {}) } });
  });
}

/** Send the ordered squads after one monster. */
export function engageFoe(foeId: number): void {
  const f = S.snap?.battles?.flatMap((b) => b.foes).find((x) => x.id === foeId);
  if (f) pingOrder(f.x, f.y, true);
  for (const id of orderedSquads()) send({ type: 'SquadOrder', realmId: S.welcome!.realmId, squadId: id, order: { kind: 'engage', foeId } });
}

const FORMATION_KEYS: Record<string, Formation> = { F1: 'line', F2: 'shieldwall', F3: 'loose', F4: 'wedge' };

/** F1-F4: formation for the ordered squads. Returns true if the key was used. */
export function formationKey(e: KeyboardEvent): boolean {
  const f = FORMATION_KEYS[e.key];
  if (!f) return false;
  e.preventDefault();
  const ids = orderedSquads();
  if (!ids.length) {
    toast('Select a squad first (click it), then F1 line, F2 shield wall, F3 loose, F4 wedge.');
    return true;
  }
  setFormation(ids, f);
  return true;
}

export function setFormation(ids: number[], f: Formation): void {
  for (const id of ids) send({ type: 'SquadFormation', realmId: S.welcome!.realmId, squadId: id, formation: f });
  const def = S.config?.squads.tactics.formations[f];
  if (def) toast(`${def.name}: ${def.help}`);
  S.selKey = '';
  updateHud();
}

/** What the map draws while you right-drag. */
export function facingDragView(): { from: P; to: P; spots: P[] } | null {
  const d = S.rdrag;
  if (!d || !d.moved || !orderedSquads().length) return null;
  const facing = Math.atan2(d.cur.y - (d.start.y + 0.5), d.cur.x - (d.start.x + 0.5));
  return { from: d.start, to: d.cur, spots: spotsFor(d.start, facing) };
}
