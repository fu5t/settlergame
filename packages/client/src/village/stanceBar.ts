// Stance and special-move buttons for the selected squads (selection bar and fight bar), and the
// line that says what roles a squad has (from its soldiers' gear). The sim checks every order.
import type { Squad, SquadMoveKind, Stance } from '@game/shared';
import { S } from './state';
import { send } from '../main';
import { escapeHtml, toast, updateHud } from './hud';
import { orderedSquads } from './tactics';

const STANCES: Stance[] = ['hold', 'press', 'skirmish', 'fallback', 'rally'];
const MOVES: SquadMoveKind[] = ['volley', 'brace', 'charge'];

/** "2 spearmen, 3 archers, 1 with shield": what this squad's soldiers are good at. */
export function rolesText(sq: Squad): string {
  const roles = S.config!.squads.roles;
  const count: Record<string, number> = {};
  let shields = 0;
  for (const v of S.snap!.villagers) {
    if (v.squadId !== sq.id) continue;
    const r = roles.weapons[v.kit?.weapon ?? 'club'] ?? 'fighter';
    count[r] = (count[r] ?? 0) + 1;
    if (v.kit?.shield) shields += 1;
  }
  const parts = Object.entries(count).map(([r, n]) => {
    const name = roles.names[r as keyof typeof roles.names]?.name ?? r;
    return `<span title="${escapeHtml(roles.names[r as keyof typeof roles.names]?.help ?? '')}">${n} ${escapeHtml(name.toLowerCase())}${n === 1 ? '' : 's'}</span>`;
  });
  if (shields) parts.push(`<span title="A shield takes some of the sting out of arrows from the front.">${shields} with shields</span>`);
  return parts.join(', ');
}

/** Stance buttons; the squad's current one is lit. */
export function stanceButtons(sq: Squad): string {
  const defs = S.config!.squads.stances.defs;
  const cur = sq.stance ?? 'hold';
  return STANCES.map((k) => `<button data-stance="${k}" class="${cur === k ? 'on' : ''}" title="${escapeHtml(defs[k].help)}">${escapeHtml(defs[k].name)}</button>`).join('');
}

/** Special-move buttons with the seconds left on their wait. */
export function moveButtons(sq: Squad): string {
  const defs = S.config!.squads.moves;
  const tick = S.snap!.tick;
  const tps = S.config!.time.ticksPerSecond;
  return MOVES.map((k) => {
    const wait = Math.max(0, (sq.moveReady?.[k] ?? 0) - tick);
    const live = sq.act?.move === k && sq.act.until > tick;
    const label = `${defs[k].name}${live ? '!' : wait ? ` ${Math.ceil(wait / tps)}s` : ''}`;
    return `<button data-smove="${k}" class="${live ? 'on' : ''}"${wait && !live ? ' disabled' : ''} title="${escapeHtml(defs[k].help)}">${escapeHtml(label)}</button>`;
  }).join('');
}

/** A stance or move button was clicked: send it for every squad you have picked. Returns true if handled. */
export function stanceClick(e: Event): boolean {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-stance], button[data-smove]');
  if (!b || !S.welcome) return false;
  const ids = orderedSquads();
  if (b.dataset.stance) {
    const stance = b.dataset.stance as Stance;
    for (const id of ids) send({ type: 'SquadStance', realmId: S.welcome.realmId, squadId: id, stance });
    const def = S.config!.squads.stances.defs[stance];
    if (def) toast(`${def.name}: ${def.help}`);
  } else {
    const move = b.dataset.smove as SquadMoveKind;
    for (const id of ids) send({ type: 'SquadMove', realmId: S.welcome.realmId, squadId: id, move });
  }
  S.selKey = '';
  updateHud();
  return true;
}
