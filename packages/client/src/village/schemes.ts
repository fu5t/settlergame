// Schemes and courtesies on another village's card (Diplomacy tab): hold a feast,
// steal food, spread rumours, lure their people, demand tribute. The rules are in
// sim/src/schemes.ts; the answers come back as event cards days later.
import { regardOf, schemeChance, schemeCost, schemeProblem, stealAmount, type World } from '@game/sim';
import type { Realm, SchemeKind } from '@game/shared';
import { S } from './state';
import { escapeHtml, toast } from './hud';
import { send } from '../main';

const LABELS: Record<SchemeKind, [string, string]> = {
  feast: ['Hold a feast for them', 'Their elders come to feast with you: they like you more, and the feast may bring a marriage or loose tongues.'],
  steal: ['Steal food', 'Send two of your people by night to fill sacks in their granary. If they are caught, the other village decides their fate.'],
  rumours: ['Spread rumours', 'Pay a stranger to spread ugly tales there: their people grow restless. If he is caught, they will know who sent him.'],
  lure: ['Lure their people', 'Tempt a family of theirs to move to you with coin and tales of good land. Works better when they like you.'],
  tribute: ['Demand tribute', 'Send armed riders to demand coin and grain. They may pay, or refuse, and then it is up to you.'],
};

/** How the other village feels about you, in words. */
export function regardText(realm: Realm, otherId: number): string {
  const r = Math.round(regardOf(realm, otherId));
  const word = r >= 40 ? '<span class="good">warm</span>' : r >= 10 ? 'friendly' : r > -10 ? 'neutral' : r > -40 ? '<span class="bad">wary</span>' : '<span class="bad">hostile</span>';
  return `They feel ${word} toward you (${r > 0 ? '+' : ''}${r})`;
}

export function schemeButtons(world: World, realm: Realm, other: Realm): string {
  const cost = (k: SchemeKind) =>
    Object.entries(schemeCost(world, k))
      .map(([r, n]) => `${n} ${S.config!.resources[r]?.name.toLowerCase() ?? r}`)
      .join(', ');
  const btn = (k: SchemeKind) => {
    const p = schemeProblem(world, realm, other.id, k);
    const c = cost(k);
    const chance = k === 'steal' || k === 'rumours' || k === 'lure' ? ` ${Math.round(schemeChance(world, realm, other, k) * 100)}% chance it works.` : '';
    const extra = k === 'steal' && !p ? ` About ${stealAmount(world, other)} grain.` : '';
    const help = `${LABELS[k][1]}${chance}${extra}${c ? ` Costs ${c}.` : ''}`;
    return `<button data-scheme="${k}" data-to="${other.id}" title="${escapeHtml(p ?? help)}"${p ? ' data-short="1" class="dim"' : ''}>${LABELS[k][0]}${c ? ` (${c})` : ''}</button>`;
  };
  return `<div class="schemes" style="margin-top:3px"><div class="muted small">${regardText(realm, other.id)}. Schemes and courtesies: the news comes back by event cards.</div>${(['feast', 'steal', 'rumours', 'lure', 'tribute'] as SchemeKind[]).map(btn).join(' ')}</div>`;
}

/** A click on a scheme button. Returns true when it was one. */
export function schemeClick(e: Event): boolean {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-scheme]');
  if (!b || !S.welcome) return false;
  if (b.dataset.short) {
    toast(b.title);
    return true;
  }
  send({ type: 'Scheme', realmId: S.welcome.realmId, to: Number(b.dataset.to), kind: b.dataset.scheme as SchemeKind });
  return true;
}
