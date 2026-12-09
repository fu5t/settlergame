// The village behind a province: who leads it, how firmly you hold it (physical and leadership control),
// orders you can send (a ruler), ways to win its leaders, and what is likely to happen there.
import type { Province } from '@game/shared';
import { complianceScore, directiveProblem, eventOdds, leaderIf, leadershipProblem, nKey, cKey, villageControl } from '@game/sim';
import { esc } from './common';
import { btn } from './paneYou';
import type { GrandView } from './view';

export function villageSection(gv: GrandView, p: Province): string {
  const w = gv.world!;
  const v = w.villages?.find((x) => x.id === p.id);
  const me = gv.me();
  if (!v || !me) return '';
  const nation = gv.myNation();
  const ruler = !!nation && nation.ruler === me.id;
  const key = ruler ? nKey(nation!.id) : cKey(me.id);
  const cfg = gv.cfg?.villages;
  const c = villageControl(w, v, key);
  const leader = leaderIf(w, v);
  const bar = (label: string, x: number, tip: string) => `<div class="small" title="${esc(tip)}">${label} ${Math.round(x)}<div class="bar"><i style="width:${x}%"></i></div></div>`;
  const parts: string[] = [
    `<div class="small">${Math.round(v.pop)} people, ${Math.round(v.men)} fighters, food ${Math.round(v.food)}%. Leader: ${leader ? `${esc(leader.name)} ${esc(leader.dynasty)}` : '<span class="muted">none yet</span>'}${v.backer === key ? ' (your backing)' : ''}.</div>`,
    bar('Physical control', c.physical, 'Garrisons, armies, forts and your writ: hard power over the whole village.'),
    bar('Leadership control', c.leadership, 'How much the village leaders like, trust and respect you. Orders pass through them.'),
  ];
  if (v.pending) parts.push(`<div class="small bad">The village refused your ${esc(v.pending.kind)} order. Answer by day ${v.pending.deadline}.</div><div class="row-btns">${btn(gv, 'Enforce', { type: 'Directive', province: p.id, kind: v.pending.kind, action: 'enforce' }, '', 'title="Costs unrest, goodwill, legitimacy and men"')}${btn(gv, 'Let it pass', { type: 'Directive', province: p.id, kind: v.pending.kind, action: 'ignore' }, '', 'title="Costs standing here and spreads defiance"')}</div>`);
  else if (ruler && p.owner === nation!.id) {
    const kinds: [string, string][] = [['tribute', 'Tribute'], ['levy', 'Levy men'], ['aid', 'Send aid'], ['garrison', 'Post garrison']];
    parts.push(`<div class="small">Orders (${kinds.map(([k]) => `${k} ${(complianceScore(w, v, nation!, k) * 100).toFixed(0)}%`).join(', ')} willing):</div><div class="row-btns">${kinds.map(([k, label]) => btn(gv, label, { type: 'Directive', province: p.id, kind: k, action: 'send' }, directiveProblem(w, nation!, p.id, k) ?? '')).join('')}</div>`);
  }
  if (me.village?.province !== p.id) {
    const acts: [string, string][] = [['gift', 'Gift 30 gold'], ['sponsor', 'Back a local figure'], ['install', 'Install your figure'], ['remove', 'Push the leader out']];
    parts.push(`<div class="small">Win the leaders:</div><div class="row-btns">${acts.map(([a, label]) => btn(gv, label, { type: 'Leadership', province: p.id, action: a, gold: 30 }, leadershipProblem(w, me.id, p.id, a, 30) ?? '')).join('')}</div>`);
  }
  if (cfg) {
    const odds = eventOdds(w, v).filter((o) => o.chance >= 0.005).sort((a, b) => b.chance - a.chance).slice(0, 3);
    if (odds.length) parts.push(`<div class="muted small">Likely: ${odds.map((o) => `${esc(o.name)} ${(o.chance * 100).toFixed(1)}%/month`).join(', ')}</div>`);
  }
  return `<section><h3>The village</h3>${parts.join('')}</section>`;
}
