// Peace deal editor in a war card: pick the provinces you hold (take, hand back to an ally, or set
// free), add gold and other terms, and see what it costs and whether they would sign, before you send
// it. The numbers come from the sim (evaluatePeaceDeal), so the preview matches what happens.
import type { PeaceDeal, War } from '@game/shared';
import { evaluatePeaceDeal, PEACE_CLAUSES, peaceDemandable, peaceLiberateProblem, peaceReturnTo, type ClauseCtx } from '@game/sim';
import { esc } from './common';
import { btn } from './paneYou';
import type { GrandView } from './view';

/** What happens to a province you hold: you take it, it goes back to an ally with a core, or it is set free. */
type Mode = 'take' | 'return' | 'free';
interface Draft {
  provinces: Map<number, Mode>;
  gold: number;
  clauses: Set<string>;
}
const picked = new Map<number, Draft>();
const dealOf = (warId: number) => {
  let d = picked.get(warId);
  if (!d) picked.set(warId, (d = { provinces: new Map(), gold: 0, clauses: new Set() }));
  return d;
};
const MODE_TEXT: Record<Mode, string> = { take: '✔ take ', return: '↩ return ', free: '✦ free ' };

function toDeal(d: Draft): PeaceDeal {
  const of = (m: Mode) => [...d.provinces].filter(([, x]) => x === m).map(([id]) => id);
  return { provinces: of('take'), gold: d.gold, returns: of('return'), liberate: of('free'), clauses: [...d.clauses] };
}

/** The deal editor for a war `side` leads (0 attackers, 1 defenders). */
export function dealEditor(gv: GrandView, war: War, side: 0 | 1): string {
  const w = gv.world!;
  const d = dealOf(war.id);
  const held = peaceDemandable(w, war, side);
  for (const id of [...d.provinces.keys()]) if (!held.some((p) => p.id === id)) d.provinces.delete(id);
  const deal = toDeal(d);
  const v = evaluatePeaceDeal(w, war, side, deal);
  const loser = w.nations[side === 0 ? war.defenders[0]! : war.attackers[0]!]!;
  const provs = held.length
    ? held
        .map((p) => {
          const m = d.provinces.get(p.id);
          const to = peaceReturnTo(w, war, side, p);
          const tip = `Click: take it${to !== null ? `, then return it to ${w.nations[to]!.name}` : ''}${peaceLiberateProblem(w, loser, p) ? '' : ', then set it free'}, then drop it`;
          return `<button data-peace="${war.id}:p:${p.id}" class="${m ? 'on' : ''}" title="${esc(tip)}">${m ? MODE_TEXT[m] : ''}${esc(p.name)}</button>`;
        })
        .join('')
    : '<span class="muted small">You hold none of their provinces yet: occupy some to ask for land.</span>';
  const winner = w.nations[side === 0 ? war.attackers[0]! : war.defenders[0]!]!;
  const ctx = { world: w, cfg: w.config as ClauseCtx['cfg'], war, winner, loser };
  const clauses = Object.entries(PEACE_CLAUSES)
    .map(([k, c]) => {
      const cost = c.cost(ctx);
      const label = typeof cost === 'number' ? `${c.label} (${cost})` : c.label;
      return `<button data-peace="${war.id}:c:${k}" class="${d.clauses.has(k) ? 'on' : ''}" title="${esc(c.help(ctx) + (typeof cost === 'string' ? ' ' + cost : ''))}">${d.clauses.has(k) ? '✔ ' : ''}${esc(label)}</button>`;
    })
    .join('');
  const reasons = v.reasons.map((r) => `<div class="small">${esc(r.text)}: <b class="${r.value >= 0 ? 'up' : 'bad'}">${r.value > 0 ? '+' : ''}${Math.round(r.value)}</b></div>`).join('');
  const problems = v.problems.map((p) => `<div class="small bad">${esc(p)}</div>`).join('');
  const verdict = v.problems.length ? '' : v.accept ? '<div class="small up"><b>They would sign this.</b></div>' : '<div class="small bad"><b>They would refuse this.</b></div>';
  const empty = !d.provinces.size && !d.gold && !d.clauses.size;
  return `<div class="gcard" style="margin-top:6px"><b>Peace deal</b> <span class="muted small">(costs ${v.cost} of your war score ${v.score})</span>
    <div class="small muted" style="margin-top:4px">Land you hold of theirs (click to take, return or set free):</div><div class="row-btns">${provs}</div>
    <div class="small" style="margin-top:4px">Gold: <b>${d.gold}</b> <button data-peace="${war.id}:g:-50">-50</button><button data-peace="${war.id}:g:-10">-10</button><button data-peace="${war.id}:g:10">+10</button><button data-peace="${war.id}:g:50">+50</button></div>
    <div class="small muted" style="margin-top:4px">Other terms (war score cost):</div><div class="row-btns">${clauses}</div>
    ${reasons}${problems}${verdict}
    <div class="row-btns">${btn(gv, empty ? 'Offer white peace' : 'Offer this deal', { type: 'OfferPeace', war: war.id, terms: 'deal', provinces: deal.provinces, gold: deal.gold, returns: deal.returns, liberate: deal.liberate, clauses: deal.clauses }, v.problems.join(' '))}</div></div>`;
}

/** Clicks on the deal editor's toggles (installed once on the side panel). */
export function installPeaceInput(gv: GrandView): void {
  gv.panel.addEventListener('click', (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-peace]');
    if (!el) return;
    const [warId, kind, val] = el.dataset.peace!.split(':');
    const d = dealOf(Number(warId));
    if (kind === 'p') cycle(gv, Number(warId), d, Number(val));
    else if (kind === 'c') {
      if (d.clauses.has(val!)) d.clauses.delete(val!);
      else d.clauses.add(val!);
    } else d.gold = Math.max(0, d.gold + Number(val));
    gv.panelDirty = true;
  });
}

/** Next mode for a province: take, then return (if an ally has a core), then free (if allowed), then none. */
function cycle(gv: GrandView, warId: number, d: Draft, id: number): void {
  const w = gv.world!;
  const war = w.wars.find((x) => x.id === warId);
  const p = w.provinces[id];
  if (!war || !p) return;
  const side = war.attackers[0] === gv.myNation()?.id ? 0 : 1;
  const loser = w.nations[side === 0 ? war.defenders[0]! : war.attackers[0]!]!;
  const order: Mode[] = ['take'];
  if (peaceReturnTo(w, war, side, p) !== null) order.push('return');
  if (!peaceLiberateProblem(w, loser, p)) order.push('free');
  const now = d.provinces.get(id);
  const next = now ? order[order.indexOf(now) + 1] : order[0];
  if (next) d.provinces.set(id, next);
  else d.provinces.delete(id);
}
