// Peace deal editor in a war card: pick the provinces you hold, add gold, see what it costs and
// whether they would sign, before you send it. The numbers come from the sim (evaluatePeaceDeal).
import type { War } from '@game/shared';
import { evaluatePeaceDeal, peaceDemandable } from '@game/sim';
import { esc } from './common';
import { btn } from './paneYou';
import type { GrandView } from './view';

const picked = new Map<number, { provinces: Set<number>; gold: number }>();
const dealOf = (warId: number) => {
  let d = picked.get(warId);
  if (!d) picked.set(warId, (d = { provinces: new Set(), gold: 0 }));
  return d;
};

/** The deal editor for a war `side` leads (0 attackers, 1 defenders). */
export function dealEditor(gv: GrandView, war: War, side: 0 | 1): string {
  const w = gv.world!;
  const d = dealOf(war.id);
  const held = peaceDemandable(w, war, side);
  for (const id of [...d.provinces]) if (!held.some((p) => p.id === id)) d.provinces.delete(id);
  const deal = { provinces: [...d.provinces], gold: d.gold };
  const v = evaluatePeaceDeal(w, war, side, deal);
  const provs = held.length
    ? held.map((p) => `<button data-peace="${war.id}:p:${p.id}" class="${d.provinces.has(p.id) ? 'on' : ''}" title="Click to add or remove">${d.provinces.has(p.id) ? '✔ ' : ''}${esc(p.name)}</button>`).join('')
    : '<span class="muted small">You hold none of their provinces yet: occupy some to ask for land.</span>';
  const reasons = v.reasons.map((r) => `<div class="small">${esc(r.text)}: <b class="${r.value >= 0 ? 'up' : 'bad'}">${r.value > 0 ? '+' : ''}${Math.round(r.value)}</b></div>`).join('');
  const problems = v.problems.map((p) => `<div class="small bad">${esc(p)}</div>`).join('');
  const verdict = v.problems.length ? '' : v.accept ? '<div class="small up"><b>They would sign this.</b></div>' : '<div class="small bad"><b>They would refuse this.</b></div>';
  return `<div class="gcard" style="margin-top:6px"><b>Peace deal</b> <span class="muted small">(costs ${v.cost} of your war score ${v.score})</span>
    <div class="small muted" style="margin-top:4px">Land you hold of theirs:</div><div class="row-btns">${provs}</div>
    <div class="small" style="margin-top:4px">Gold: <b>${d.gold}</b> <button data-peace="${war.id}:g:-50">-50</button><button data-peace="${war.id}:g:-10">-10</button><button data-peace="${war.id}:g:10">+10</button><button data-peace="${war.id}:g:50">+50</button></div>
    ${reasons}${problems}${verdict}
    <div class="row-btns">${btn(gv, deal.provinces.length || deal.gold ? 'Offer this deal' : 'Offer white peace', { type: 'OfferPeace', war: war.id, terms: 'deal', provinces: deal.provinces, gold: deal.gold }, v.problems.join(' '))}</div></div>`;
}

/** Clicks on the deal editor's toggles (installed once on the side panel). */
export function installPeaceInput(gv: GrandView): void {
  gv.panel.addEventListener('click', (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-peace]');
    if (!el) return;
    const [warId, kind, val] = el.dataset.peace!.split(':');
    const d = dealOf(Number(warId));
    if (kind === 'p') {
      const id = Number(val);
      if (d.provinces.has(id)) d.provinces.delete(id);
      else d.provinces.add(id);
    } else d.gold = Math.max(0, d.gold + Number(val));
    gv.panelDirty = true;
  });
}
