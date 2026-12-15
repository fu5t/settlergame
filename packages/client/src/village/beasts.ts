// Den creatures out in the open: pick one to see who it is and what it is doing, and right-click one with
// squads selected to hunt it down (sim roam.ts follows it and starts the fight where they catch it).
import type { Den, Occupant } from '@game/shared';
import { campSpot, denLabel, monstersName, type World } from '@game/sim';
import { along } from '../render';
import { iso } from '../iso';
import { pingOrder } from '../orderFx';
import { S } from './state';
import { escapeHtml } from './hud';
import { sees } from './fog';
import { send } from '../main';

/** One number for a creature: its den and its camp id. */
export const beastKey = (denId: number, occId: number): number => denId * 10000 + occId;

const ROLE: Record<string, string> = { young: 'pup', guard: 'guard', sentry: 'sentry', chief: 'chief', hunter: 'hunter', patrol: 'patrol' };

function sinceTicks(): number {
  if (!S.snap || !S.config) return 0;
  return Math.min(((performance.now() - S.snapAt) / 1000) * S.config.time.ticksPerSecond * S.snap.speed, 40);
}

/** Where a creature is drawn right now. */
function beastNow(world: World, d: Den, o: Occupant): { x: number; y: number; state: string } {
  const s = campSpot(world, d, o, S.snap!.tick);
  const at = s.state === 'out' && o.path?.length ? along(s.x, s.y, o.path, o.moveTicks ?? 0, sinceTicks(), S.config!.monsters.camps.ticksPerTile) : s;
  return { x: at.x, y: at.y, state: s.state };
}

/** Can you see it there? Out-goers only where you can see; home ones at a den you know. */
function visible(d: Den, at: { x: number; y: number; state: string }): boolean {
  if (at.state === 'away') return false;
  const seen = sees(Math.round(at.x), Math.round(at.y));
  return at.state === 'out' ? seen : d.discoveredBy.includes(S.welcome!.realmId) || seen;
}

/** The creature under the mouse (exact tile position), if any. outOnly: only those out of the den. */
export function beastUnder(world: World, exact: { x: number; y: number }, outOnly = false): { den: Den; occ: Occupant; state: string } | null {
  let best: { den: Den; occ: Occupant; state: string; d: number } | null = null;
  for (const d of S.snap?.dens ?? []) {
    if (d.cleared || !d.camp) continue;
    for (const o of d.camp.occupants) {
      const at = beastNow(world, d, o);
      if ((outOnly && at.state !== 'out') || !visible(d, at)) continue;
      // Compare on the screen, as for people: a beast stands up off its tile, about 7 px to its middle.
      const p = iso(at.x, at.y);
      const m = iso(exact.x - 0.5, exact.y - 0.5);
      const dist = Math.hypot((p.x - m.x) / 16, (p.y - 7 - m.y) / 8);
      if (dist < 0.7 && (!best || dist < best.d)) best = { den: d, occ: o, state: at.state, d: dist };
    }
  }
  return best ? { den: best.den, occ: best.occ, state: best.state } : null;
}

export function findBeast(key: number): { den: Den; occ: Occupant } | null {
  const den = S.snap?.dens.find((d) => d.id === Math.floor(key / 10000));
  const occ = den?.camp?.occupants.find((o) => o.id === key % 10000);
  return den && occ ? { den, occ } : null;
}

function doing(world: World, den: Den, occ: Occupant, state: string): string {
  const out = world.config.monsters.kinds[den.kind]?.camp?.outText ?? 'out';
  if (state === 'out') return occ.trip === 'back' ? 'heading back to its den' : out;
  if (state === 'sleep') return 'asleep at the den';
  if (state === 'away') return 'in a fight';
  return 'at the den';
}

/** One line for the selection bar (and hover tip). */
export function beastLine(world: World, key: number): string {
  const hit = findBeast(key);
  if (!hit) return '<span class="muted">It is gone.</span>';
  const { den, occ } = hit;
  const state = campSpot(world, den, occ, S.snap!.tick).state;
  const what = monstersName(world, den).toLowerCase().replace(/ves$/, 'f').replace(/s$/, '');
  const known = den.discoveredBy.includes(S.welcome!.realmId);
  const from = known ? escapeHtml(denLabel(world, den)) : 'a den you have not found yet';
  const hint = state === 'out' ? 'Select a squad, then right-click it to hunt it down out here (it fights with the others near it).' : 'Select a squad, then right-click the den to attack it.';
  return `<b>${escapeHtml(occ.name)}</b>, ${escapeHtml(what)} ${ROLE[occ.role] ?? occ.role} from ${from}: <b>${doing(world, den, occ, state)}</b>. <span class="muted">${hint}</span>`;
}

/** Right-click on a creature out in the open with squads selected: hunt it. */
export function huntBeast(den: Den, occ: Occupant, squads: number[], realmId: number): void {
  if (occ.x !== undefined && occ.y !== undefined) pingOrder(occ.x + 0.5, occ.y + 0.5, true);
  for (const id of squads) send({ type: 'SquadOrder', realmId, squadId: id, order: { kind: 'attack', denId: den.id, occId: occ.id } });
}
