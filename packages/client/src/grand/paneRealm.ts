// World map side panel: the Realm, Troops, Place and World tabs.
import type { Army, Nation, War } from '@game/shared';
import { GRAND_SCHEMES, grandSchemeProblem, loyaltyTarget, SUBJECT_ACTIONS, subjectActionsFor, subjectOf, vassalAcceptance, acceptance, armyMen, atWarWith, baseOpinion, buildCost, DIPLO_ACTIONS, forceLimit, regimentCount, retrainCost, retrainOptions, unitsFor, warProblem, buildProblem, developCost, devOf, hopsFromCapital, knowledgeCost, gmod, nationMods, controlOf } from '@game/sim';
import { RACE_COLORS } from './map';
import { villageSection } from './paneVillages';
import { ownedCard } from './ownedVillage';
import type { GrandView } from './view';
import { esc, num, signed } from './common';
import { btn, charLine, decisionCard, bar, rulerTodo } from './paneYou';
import { talksButton } from './peace';
import { guess, knowBar, knowOf } from './knowledge';

export function troopsPane(gv: GrandView): string {
  const cfg = gv.cfg!;
  const w = gv.world!;
  const n = gv.myNation();
  const can = new Set(n ? unitsFor(w, n).map(([id]) => id) : []);
  const roles: [string, string][] = [
    ['infantry', 'Foot: the battle line'],
    ['spear', 'Spears: the wall against horse'],
    ['ranged', 'Shooters: behind the line'],
    ['cavalry', 'Horse: flanks and pursuit'],
    ['mage', 'Mages: fire from the rear, or faith that steadies the line'],
    ['monster', 'Beasts and constructs'],
  ];
  const stat = (v: number) => '■'.repeat(Math.max(0, Math.round(v * 2))) || '·';
  const groups = roles
    .map(([role, title]) => {
      const inRole = Object.entries(cfg.units).filter(([, u]) => !u.wild && u.role === role);
      if (!inRole.length) return '';
      // Tree order: each unit followed by what it can be retrained into, indented.
      const units: [string, (typeof inRole)[number][1], number][] = [];
      const visit = (id: string, depth: number) => {
        const u = cfg.units[id]!;
        units.push([id, u, depth]);
        for (const [cid] of inRole.filter(([, c]) => c.from === id)) visit(cid, depth + 1);
      };
      for (const [id, u] of inRole) if (!u.from || cfg.units[u.from]?.role !== role) visit(id, 0);
      const cards = units
        .map(([id, u, depth]) => {
          const needs = Object.entries(u.needs).map(([f, l]) => `${cfg.schools[f]?.name ?? f} ${l}`);
          const race = u.races.length ? u.races.map((r) => cfg.peoples.kinds[r]?.name ?? r).join(', ') + ' only' : '';
          const ok = can.has(id);
          const grows = u.from ? `<div class="small muted">↳ retrained from ${esc(cfg.units[u.from]?.name ?? u.from)}</div>` : '';
          return `<div class="gcard unit ${ok ? 'ok' : 'locked'}" style="margin-left:${depth * 14}px"><div><b>${esc(u.name)}</b> <span class="muted small">${u.cost} gold, ${u.men} men</span></div>${grows}<div class="muted small">${esc(u.desc)}</div><div class="ustats small"><span title="Melee">Melee ${stat(u.melee)}</span><span title="Ranged">Shot ${stat(u.ranged)}</span><span title="Defence">Armour ${stat(u.defence)}</span><span title="Morale">Nerve ${stat(Math.min(3, u.morale))}</span></div><div class="small ${ok ? 'up' : 'muted'}">${ok ? 'Your realm can raise these.' : `Needs ${[...needs, race].filter(Boolean).join(', ') || 'nothing'}.`}</div></div>`;
        })
        .join('');
      return `<details class="cat" open><summary>${esc(title)}</summary>${cards}</details>`;
    })
    .join('');
  let gear = '';
  if (n) {
    const m = nationMods(w, n);
    const pct = (k: string) => Math.round(gmod(m, k) * 100);
    const rows: [string, string, number][] = [
      ['melee', 'Weapons (melee damage)', pct('melee')],
      ['ranged', 'Bows and guns (ranged damage)', pct('ranged')],
      ['defence', 'Armour (losses taken)', pct('defence')],
      ['morale', 'Drill and nerve (morale)', pct('morale')],
      ['enemyMorale', 'Terror (enemy morale)', -pct('enemyMorale')],
      ['move', 'Marching speed', pct('move')],
      ['siege', 'Siege craft', pct('siege')],
      ['recover', 'Recovery after battle', pct('recover')],
    ];
    gear = `<section><h3>Gear and drill of ${esc(n.name)}</h3><div class="muted small" style="margin-bottom:4px">From knowledge levels, government and rulers. Hover for where each comes from.</div>${rows
      .map(([k, label, v]) => `<div class="small" style="display:flex;justify-content:space-between" title="${esc((m.sources[k] ?? []).map(([src, a]) => `${src}: ${a > 0 ? '+' : ''}${Math.round(a * 100)}%`).join('\n') || 'Nothing yet.')}"><span>${label}</span><b class="${v > 0 ? 'up' : v < 0 ? 'bad' : 'muted'}">${v > 0 ? '+' : ''}${v}%</b></div>`)
      .join('')}</section>`;
  }
  return `${gear}<section><h3>Troops</h3><div class="muted small">How battles go: shooters do most of the killing on the first two days, then the lines meet. Spare horsemen ride round the flank, where they hurt and frighten more, unless pikes stand in the line. Regiments break when their nerve runs out, and a side whose line breaks runs; the winner's horse cuts down the fleeing. Hills, forests and mountains help the defender.</div></section>${groups}`;
}

export function realmPane(gv: GrandView, n: Nation | undefined): string {
  const w = gv.world!;
  const cfg = gv.cfg!;
  if (!n) return '<div class="muted">You serve no realm: you are free.</div>';
  const me = gv.me();
  const ruler = w.characters.find((c) => c.id === n.ruler);
  const heir = w.characters.find((c) => c.id === n.heir);
  const gov = cfg.governments[n.government];
  const provs = w.provinces.filter((p) => p.owner === n.id);
  const dev = provs.reduce((s, p) => s + devOf(p), 0);
  const mods = nationMods(w, n);
  const parts: string[] = [];
  parts.push(
    `<section><h3><span class="dot" style="background:${n.color}"></span> ${esc(n.name)}</h3><div class="small">${esc(gov?.name ?? n.government)} of the ${esc(cfg.peoples.kinds[n.race]?.subraces[n.sub]?.name ?? n.race)}, faith: ${esc(cfg.religions[n.religion]?.name ?? n.religion)}</div><div class="muted small">${esc(gov?.desc ?? '')}</div><div class="small">${provs.length} provinces, wealth ${dev}. Capital <a data-goto="${n.capital}">${esc(w.provinces[n.capital]!.name)}</a>.</div></section>`,
  );
  if (me && n.ruler === me.id) parts.push(rulerTodo(gv, n));
  parts.push(`<section><h3>Court</h3>${charLine(gv, ruler, gov?.ruler ?? 'Ruler')}${heir ? charLine(gv, heir, 'Heir') : '<div class="muted small">No heir: if the ruler dies, the realm faces a crisis.</div>'}${n.council.map((id) => charLine(gv, w.characters.find((c) => c.id === id), 'Council')).join('')}</section>`);
  const stat = (label: string, v: string, tip: string) => `<div class="gstat" title="${esc(tip)}"><span class="muted">${label}</span><b>${v}</b></div>`;
  parts.push(
    `<section><h3>State of the realm</h3><div class="gstats">${stat('Treasury', num(n.treasury), 'Gold in the crown\'s purse.')}${stat('Manpower', num(n.manpower), 'Men who could be called to arms.')}${stat('Stability', signed(n.stability), '-3 to +3. Low stability means unrest and rebels.')}${stat('Legitimacy', num(n.legitimacy), 'How accepted the ruler is (0-100). Factions grow when it is low.')}${stat('Authority', num(n.authority), 'Political capital the ruler spends on decisions.')}${stat('Prestige', num(n.prestige), 'The realm\'s standing among nations.')}</div>${ledger(gv, n)}</section>`,
  );
  // Government values: never set directly.
  const lean = (pid: string) => cfg.policies[pid]?.raceLean[n.race] ?? 0;
  const values = Object.entries(n.policies)
    .map(([pid, v]) => {
      const p = cfg.policies[pid];
      if (!p) return '';
      return `<div class="gval" title="${esc(p.desc)} Your people lean ${signed(lean(pid))}. Values change only through decisions and events, and drift slowly back toward that lean."><div class="small"><b>${esc(p.name)}</b> <span class="muted">${Math.round(v)}</span></div>${bar(gv, v, -100, 100)}<div class="ends muted small"><span>${esc(p.low)}</span><span>${esc(p.high)}</span></div></div>`;
    })
    .join('');
  parts.push(`<section><h3>Government values</h3><div class="muted small" style="margin-bottom:6px">Nobody sets these directly. Decisions and events push them; over time they drift back toward what the founding people lean to.</div>${values}</section>`);
  // Estates.
  const estates = n.estates
    .map((e) => {
      const def = cfg.estates[e.id];
      const danger = e.influence > 80 && e.loyalty < 40;
      return `<div class="gcard${danger ? ' danger' : ''}"><b>${esc(def?.name ?? e.id)}</b> <span class="muted small">${esc(def?.desc ?? '')}</span><div class="small">Loyalty ${Math.round(e.loyalty)}</div>${bar(gv, e.loyalty, 0, 100, e.loyalty < 30 ? 'var(--bad)' : 'var(--good)')}<div class="small">Influence ${Math.round(e.influence)}</div>${bar(gv, e.influence, 0, 100)}${
        e.privileges.length ? `<div class="small muted">Privileges: ${e.privileges.map((pr) => esc(cfg.privileges[pr]?.name ?? pr)).join(', ')}</div>` : ''
      }</div>`;
    })
    .join('');
  parts.push(`<section><h3>Estates</h3>${estates}</section>`);
  // Knowledge.
  const fields = Object.entries(cfg.schools)
    .map(([id, s]) => {
      const lvl = n.levels[id] ?? 0;
      const levels = cfg.knowledge.fields[id] ?? [];
      const next = levels[lvl];
      const cost = knowledgeCost(w, lvl);
      const pts = n.research[id] ?? 0;
      return `<div class="kfield" title="${esc(s.desc)}"><div class="small"><span class="dot" style="background:${s.color}"></span> <b>${esc(s.name)}</b> level ${lvl}/${levels.length}${n.focus === id ? ' <span class="chip">focus</span>' : ''}</div>${next ? `${bar(gv, pts, 0, cost, s.color)}<div class="muted small">Next: ${esc(next.name)}: ${esc(next.desc)}</div>` : '<div class="muted small">All learned.</div>'}${
        me && me.id === n.ruler ? btn(gv, n.focus === id ? 'Stop focusing' : 'Focus here', { type: 'SetFocus', field: n.focus === id ? null : id }) : ''
      }</div>`;
    })
    .join('');
  parts.push(`<section><h3>Knowledge</h3><div class="muted small" style="margin-bottom:6px">Tech fields on one side, schools of magic on the other. Magic grows where the land is attuned to it.</div>${fields}</section>`);
  // Ruler's decisions (read only unless it is you).
  const rulerDecisions = Object.entries(cfg.decisions).filter(([, d]) => d.by === 'ruler');
  if (me && me.id === n.ruler) parts.push(`<section><h3>Decisions of the crown</h3>${rulerDecisions.map(([id, d]) => decisionCard(gv, me, id, d)).join('')}</section>`);
  else parts.push(`<details class="cat"><summary>What the crown may decide</summary><div class="muted small">${rulerDecisions.map(([, d]) => `<b>${esc(d.name)}</b>: ${esc(d.desc)}`).join('<br>')}</div></details>`);
  // Neighbours.
  const rel = Object.entries(n.relations)
    .map(([id, r]) => ({ o: w.nations[Number(id)]!, r }))
    .filter((x) => x.o?.alive)
    .sort((a, b) => b.r.opinion - a.r.opinion)
    .map(({ o, r }) => `<div class="small"><span class="dot" style="background:${o.color}"></span> <a data-goto="${o.capital}">${esc(o.name)}</a> <span class="${r.opinion < 0 ? 'bad' : 'up'}">${signed(Math.round(r.opinion))}</span>${r.alliance ? ' <span class="chip">ally</span>' : ''}${r.rival ? ' <span class="chip bad">rival</span>' : ''}</div>`)
    .join('');
  const wars = w.wars.filter((x) => x.attackers.includes(n.id) || x.defenders.includes(n.id));
  parts.push(`<section><h3>Wars</h3>${wars.map((x) => warCard(gv, x)).join('') || '<div class="muted small">At peace.</div>'}</section>`);
  const armies = w.armies.filter((a) => a.nation === n.id);
  parts.push(`<section><h3>Armies (${regimentCount(w, n.id)}/${forceLimit(w, n)} regiments)</h3>${armies.map((a) => armyCard(gv, a)).join('') || '<div class="muted small">No standing army.</div>'}</section>`);
  parts.push(`<section><h3>Neighbours</h3>${rel || '<div class="muted small">None.</div>'}</section>`);
  const modRows = Object.entries(mods.total)
    .filter(([, v]) => Math.abs(v) > 0.001)
    .map(([k, v]) => `<div class="small" title="${esc((mods.sources[k] ?? []).map(([s, a]) => `${s}: ${signed(a)}`).join('\n'))}">${esc(k)} <b>${signed(Math.round(v * 100) / 100)}</b></div>`)
    .join('');
  parts.push(`<details class="cat"><summary>All modifiers (hover for sources)</summary>${modRows}</details>`);
  return parts.join('');
}

export function ledger(gv: GrandView, n: Nation): string {
  const entries = Object.entries(n.ledger).filter(([, v]) => Math.abs(v) >= 0.05);
  if (!entries.length) return '';
  const total = entries.reduce((s, [, v]) => s + v, 0);
  return `<details class="cat"><summary>Last month: ${signed(Math.round(total * 10) / 10)} gold</summary>${entries
    .sort((a, b) => b[1] - a[1])
    .map(([k, v]) => `<div class="small" style="display:flex;justify-content:space-between"><span>${esc(k)}</span><span class="${v < 0 ? 'bad' : 'up'}">${signed(Math.round(v * 10) / 10)}</span></div>`)
    .join('')}</details>`;
}

export function isRuler(gv: GrandView): boolean {
  const me = gv.me();
  const n = gv.myNation();
  return !!me && !!n && n.ruler === me.id;
}

export function armyCard(gv: GrandView, a: Army): string {
  const w = gv.world!;
  const cfg = gv.cfg!;
  const n = w.nations[a.nation]!;
  const counts: Record<string, number> = {};
  for (const r of a.regiments) counts[r.unit] = (counts[r.unit] ?? 0) + 1;
  const morale = a.regiments.reduce((s, r) => s + r.morale * r.men, 0) / Math.max(1, armyMen(a));
  const gen = w.characters.find((c) => c.id === a.general);
  const state = a.battle !== null ? '<span class="bad">in battle</span>' : a.retreating ? '<span class="bad">retreating</span>' : a.siege ? `besieging ${esc(w.provinces[a.siege.province]!.name)} (${Math.round((a.siege.progress / a.siege.days) * 100)}%)` : a.path.length ? `marching to ${esc(w.provinces[a.path[a.path.length - 1]!]!.name)}` : `at ${esc(w.provinces[a.at]!.name)}`;
  const mine = isRuler(gv) && a.nation === gv.myNation()!.id;
  // The soldier tree: retrain a regiment into the next unit when standing at home.
  let retrainHtml = '';
  if (mine && a.battle === null && !a.path.length && w.provinces[a.at]!.owner === n.id) {
    const done = new Set<string>();
    for (const r of a.regiments) {
      if (done.has(r.unit)) continue;
      done.add(r.unit);
      for (const [id, u] of retrainOptions(w, n, r.unit)) {
        const cost = retrainCost(w, r.unit, id);
        retrainHtml += btn(gv, `${cfg.units[r.unit]?.name ?? r.unit} → ${u.name} (${cost}g)`, { type: 'Retrain', army: a.id, regiment: r.id, unit: id }, n.treasury < cost ? `Costs ${cost} gold.` : '', `title="${esc(`Retrain one regiment. ${u.desc} Half its experience is lost.`)}"`);
      }
    }
    if (retrainHtml) retrainHtml = `<div class="small muted">Retrain (one regiment each):</div><div class="row-btns">${retrainHtml}</div>`;
  }
  return `<div class="gcard${a.id === gv.army ? ' sel' : ''}"><div><span class="dot" style="background:${n.color}"></span> <b>${esc(a.name)}</b> <span class="small">${armyMen(a).toLocaleString()} men</span></div><div class="small muted">${state}${gen ? ` · general ${esc(gen.name)} (war ${gen.mil})` : ''}</div><div class="small">${Object.entries(counts)
    .map(([u, k]) => `<span class="chip" title="${esc(cfg.units[u]?.desc ?? '')}">${k}× ${esc(cfg.units[u]?.name ?? u)}</span>`)
    .join(' ')}</div><div class="small muted">Morale</div>${bar(gv, morale, 0, 1, morale < 0.3 ? 'var(--bad)' : 'var(--good)')}${retrainHtml}${mine ? `<button data-army="${a.id}">${a.id === gv.army ? 'Selected: right-click the map' : 'Give orders'}</button>` : ''}</div>`;
}

export function warCard(gv: GrandView, war: War): string {
  const w = gv.world!;
  const side = (ids: number[]) => ids.map((id) => w.nations[id]).filter(Boolean).map((n) => `<span class="dot" style="background:${n!.color}"></span> ${esc(n!.name)}`).join(', ');
  const goal = war.goal.province === null ? null : w.provinces[war.goal.province]!;
  const me = gv.me();
  const n = gv.myNation();
  let peace = '';
  if (me && n && n.ruler === me.id && (war.attackers[0] === n.id || war.defenders[0] === n.id)) {
    peace = `<div class="row-btns">${btn(gv, 'Quick: white peace', { type: 'OfferPeace', war: war.id, terms: 'white', provinces: [] })}${btn(gv, 'Quick: demand land', { type: 'OfferPeace', war: war.id, terms: 'conquer', provinces: [] })}${btn(gv, 'Quick: demand gold', { type: 'OfferPeace', war: war.id, terms: 'tribute', provinces: [] })}</div>${talksButton(gv, war, n.id)}`;
  }
  return `<div class="gcard"><b>${esc(war.name)}</b><div class="small">Attackers: ${side(war.attackers)}</div><div class="small">Defenders: ${side(war.defenders)}</div>${goal ? `<div class="small">War goal: <a data-goto="${goal.id}">${esc(goal.name)}</a></div>` : ''}<div class="small">War score ${war.score > 0 ? '+' : ''}${war.score} <span class="muted">(positive favours the attackers)</span></div>${bar(gv, war.score, -100, 100, war.score >= 0 ? 'var(--bad)' : 'var(--good)')}<div class="muted small">Since ${esc(dateOf(gv, war.started))}. Battles won ${war.battles.map((x) => Math.round(x * 10) / 10).join(' to ')}.</div>${peace}</div>`;
}

export function relationsSection(gv: GrandView, other: Nation): string {
  const w = gv.world!;
  const mine = gv.myNation();
  if (!mine || mine.id === other.id) return '';
  const rel = other.relations[String(mine.id)];
  const op = rel?.opinion ?? 0;
  const base = baseOpinion(w, other, mine);
  const reasons = base.reasons.map(([r, v]) => `${r}: ${v > 0 ? '+' : ''}${v}`).join('\n');
  const myRel0 = mine.relations[String(other.id)];
  const flags = [rel?.alliance ? 'allies' : '', rel?.rival || mine.relations[String(other.id)]?.rival ? 'rivals' : '', rel?.marriage ? 'royal marriage' : '', rel?.trade ? 'trade pact' : '', myRel0?.embargo && myRel0.embargo > w.day ? 'YOUR EMBARGO' : '', rel?.embargo && rel.embargo > w.day ? 'EMBARGOED BY THEM' : '', atWarWith(w, mine.id, other.id) ? 'AT WAR' : '', (rel?.truceUntil ?? 0) > w.day ? `truce ${(rel?.truceUntil ?? 0) - w.day} days` : ''].filter(Boolean);
  let actions = '';
  if (isRuler(gv)) {
    const myRel = mine.relations[String(other.id)];
    const fits = (id: string) =>
      id === 'ally' ? !rel?.alliance : id === 'break' ? !!rel?.alliance : id === 'marry' ? !rel?.marriage : id === 'rival' ? !myRel?.rival && !rel?.alliance : id === 'unrival' ? !!myRel?.rival : id === 'access' ? !rel?.access && !rel?.alliance : id === 'trade' ? !rel?.trade : id === 'untrade' ? !!rel?.trade : id === 'embargo' ? !(myRel?.embargo && myRel.embargo > w.day) && !myRel?.alliance : id === 'lift' ? !!(myRel?.embargo && myRel.embargo > w.day) : true;
    const btns = Object.entries(DIPLO_ACTIONS)
      .filter(([id]) => fits(id) && !atWarWith(w, mine.id, other.id))
      .map(([id, d]) => {
        const acc = ['ally', 'marry', 'access', 'trade'].includes(id) ? acceptance(w, mine, other, id) : { yes: true, reasons: [] as string[] };
        return btn(gv, d.name, { type: 'Diplomacy', action: id, target: other.id }, '', `title="${esc(d.desc + (acc.yes ? '' : ' They would refuse: ' + acc.reasons.join(' ')))}"`);
      })
      .join('');
    const problem = warProblem(w, mine, other);
    const subBtns = subjectActionsFor(w, mine, other)
      .map((id) => {
        const d = SUBJECT_ACTIONS[id]!;
        const acc = id === 'vassalize' ? vassalAcceptance(w, mine, other) : { yes: true, reasons: [] as string[] };
        return btn(gv, d.name, { type: 'Diplomacy', action: id, target: other.id }, '', `title="${esc(d.desc + (acc.yes ? '' : ' They would refuse: ' + acc.reasons.join(' ')))}"`);
      })
      .join('');
    actions = `<div class="row-btns">${btns}</div>${subBtns ? `<div class="row-btns" style="margin-top:4px">${subBtns}</div>` : ''}<div style="margin-top:6px">${btn(gv, 'Declare war', { type: 'DeclareWar', target: other.id, goal: 'conquest', province: gv.selected }, problem, 'class="danger"')}</div>`;
  }
  const me = gv.me();
  const net = (w.config as unknown as { intel?: { network?: { gold: number; gain: number; caught: number; weight: number } } }).intel?.network;
  if (me && net) {
    const have = me.spies?.[String(other.id)] ?? 0;
    actions += `<div style="margin-top:6px" class="small">Your spies in ${esc(other.name)}: <b>${Math.round(have * 100)}%</b> ${btn(gv, `Send spies (${net.gold} gold)`, { type: 'Spy', target: other.id }, me.gold < net.gold ? `You have ${Math.floor(me.gold)} gold.` : '', `title="From your own purse. Network +${Math.round(net.gain * 100)}% (fades a little each month); ${Math.round(net.caught * 100)}% chance they are caught and ${esc(other.name)} likes your realm less. A full network adds +${Math.round(net.weight * 100)}% to what you know of their lands: armies, buildings, wealth."`)}</div>`;
    const sch = (w.config as unknown as { schemes?: Record<string, { need: number; gold: number; use: number }> }).schemes;
    if (sch) {
      const plots = Object.entries(GRAND_SCHEMES)
        .filter(([id]) => id !== 'stir' || subjectOf(w, other.id))
        .map(([id, d]) => {
          const c = sch[id];
          return btn(gv, `${d.name} (${c?.gold ?? 0} gold)`, { type: 'Scheme', target: other.id, scheme: id }, grandSchemeProblem(w, me, other.id, id), `title="${esc(`${d.desc} Needs a ${Math.round((c?.need ?? 0) * 100)}% network and uses ${Math.round((c?.use ?? 0) * 100)}% of it.`)}"`);
        })
        .join('');
      actions += `<div class="row-btns" style="margin-top:4px">${plots}</div>`;
    }
  }
  const bond = subjectOf(w, other.id);
  const mineBond = subjectOf(w, mine.id);
  if (bond?.overlord === mine.id) {
    const t = loyaltyTarget(w, bond);
    flags.push(`your subject: loyalty <b title="${esc(t.reasons.map(([r, v]) => `${r}: ${v > 0 ? '+' : ''}${v}`).join('\n'))}">${Math.round(bond.loyalty)}</b> (settling toward ${Math.round(t.value)}), tribute ${Math.round(bond.tribute * 100)}%${bond.integrate !== null ? `, integrating ${Math.floor(bond.integrate)}%` : ''}`);
  } else if (bond) flags.push(`subject of ${esc(w.nations[bond.overlord]?.name ?? '?')}`);
  if (mineBond?.overlord === other.id) flags.push(`your overlord (you pay ${Math.round(mineBond.tribute * 100)}% tribute)`);
  return `<section><h3>${esc(other.name)} and you</h3><div class="small" title="${esc(reasons)}">Their opinion of ${esc(mine.name)}: <b class="${op < 0 ? 'bad' : 'up'}">${Math.round(op)}</b> <span class="muted">(settling toward ${base.value}; hover for why)</span></div>${flags.length ? `<div class="small">${flags.join(' · ')}</div>` : ''}${actions}</section>`;
}

export function provincePane(gv: GrandView): string {
  const w = gv.world!;
  const cfg = gv.cfg!;
  if (gv.selected === null) return '<div class="muted">Click a province on the map.</div>';
  const p = w.provinces[gv.selected]!;
  if (p.sea) return `<section><h3>${esc(p.name)}</h3><div class="muted small">Open sea.</div></section>`;
  const owner = p.owner === null ? undefined : w.nations[p.owner];
  // Fog of war: what you know of this land. Your own realm is known exactly.
  const know = knowOf(w, gv.me(), p.id);
  const k = cfg.intel;
  const fogged = know < 1;
  const lord = fogged && know < k.showLord ? undefined : w.characters.find((c) => c.id === p.lord);
  const people = cfg.peoples.kinds[p.race];
  const parts: string[] = [];
  const magic = Object.entries(p.magic)
    .filter(([, v]) => v > 0)
    .map(([s, v]) => `<span class="chip" style="border-color:${cfg.schools[s]?.color}">${esc(cfg.schools[s]?.name ?? s)} ${'●'.repeat(v)}</span>`)
    .join(' ');
  let control = '';
  if (owner && (!fogged || know >= k.showLord)) {
    const hops = hopsFromCapital(w, owner).get(p.id);
    control = `Crown control ${Math.round(controlOf(w, nationMods(w, owner), hops) * 100)}% <span class="muted">(${hops ?? '?'} provinces from the capital: orders arrive late and taxes thin out)</span>`;
  }
  parts.push(
    `<section><h3>${esc(p.name)}</h3><div class="small">${esc(cfg.terrains[p.terrain]?.name ?? p.terrain)}${p.coastal ? ', on the coast' : ''}</div><div class="small">${
      owner ? `<span class="dot" style="background:${owner.color}"></span> <a data-goto="${owner.capital}">${esc(owner.name)}</a>${owner.capital === p.id ? ' (capital)' : ''}` : '<span class="muted">Wild land: no realm rules here.</span>'
    }</div>${fogged ? knowBar(know) : ''}<div class="small"><button data-visit="${p.id}" title="See its village on the tile map, live (or double-click the province)">Look inside the village</button></div>${owner ? `<div class="small">${fogged && know < k.showLord ? '<span class="muted">Who holds it: not known</span>' : lord ? `Held by Lord ${esc(lord.name)} ${esc(lord.dynasty)}${lord.player ? ' (player)' : ''}` : 'Crown land (no lord)'}</div><div class="small">${control}</div>` : ''}</section>`,
  );
  parts.push(
    `<section><h3>Land and people</h3><div class="small"><span class="dot" style="background:${RACE_COLORS[p.race] ?? '#888'}"></span> ${esc(people?.subraces[p.sub]?.name ?? p.race)} <span class="muted">(${esc(people?.name ?? p.race)})</span></div><div class="small">Faith: ${esc(cfg.religions[p.religion]?.name ?? p.religion)}</div><div class="small">Produces ${esc(cfg.goods[p.good]?.name ?? p.good)}</div><div class="small">${fogged && know < k.exactAt ? `Wealth about ${guess(devOf(p), know, p.id * 7 + 1, w.day, k.exactAt)}` : `Wealth ${devOf(p)}: tax ${p.dev.tax}, goods ${p.dev.prod}, men ${p.dev.man}`}</div>${
      fogged && know < 0.5 ? '' : p.unrest > 0 ? `<div class="small ${p.unrest > 5 ? 'bad' : ''}">Unrest ${num(p.unrest)}</div>` : ''
    }${p.devastation > 0 ? `<div class="small bad">Devastation ${Math.round(p.devastation)}</div>` : ''}${magic ? `<div class="small">Magic: ${magic}</div>` : ''}${
      p.site ? `<div class="gcard"><b style="color:#c9a0ff">${esc(cfg.wonders[p.site]?.name ?? p.site)}</b><div class="muted small">${esc(cfg.wonders[p.site]?.desc ?? '')}</div></div>` : ''
    }${p.revolt?.kind === 'horde' ? `<div class="den"><b class="bad">Horde: ${p.revolt.men} ${esc(cfg.lairs[p.revolt.lair ?? '']?.monsters ?? 'monsters')}</b><div class="rows">Out of a lair that grew too strong. It burns the land (devastation) and stirs up monsters nearby. After a few months it moves to a neighbouring province or scatters. Armies that beat it take loot and prestige.</div></div>` : p.revolt ? `<div class="den"><b class="bad">Rising: ${p.revolt.men} rebels</b><div class="rows">${p.revolt.kind === 'separatists' ? 'Its people want to rule themselves. Left alone for a year and a half, they break free.' : 'Peasants angry at taxes and lords. Left alone for a year and a half, they force the crown to give way.'} No taxes or soldiers come from here while they hold it. Send an army to put them down.</div></div>` : ''}${p.lair ? `<div class="den"><b class="bad">${esc(cfg.lairs[p.lair.kind]?.name ?? 'Lair')}</b> <span class="small">threat ${fogged ? guess(p.lair.threat, know, p.id * 7 + 3, w.day, k.exactAt) : p.lair.threat}</span><div class="rows">${esc(cfg.lairs[p.lair.kind]?.monsters ?? '')} live here.</div></div>` : ''}</section>`,
  );
  const built = p.buildings.map((b) => `<span class="chip" title="${esc(cfg.buildings[b]?.desc ?? '')}">${esc(cfg.buildings[b]?.name ?? b)}</span>`).join(' ');
  const project = !p.building ? '' : fogged && know < k.showProject ? '<div class="small muted">Something is being built there: you cannot tell what.</div>' : `<div class="small">Building ${esc(cfg.buildings[p.building.type]?.name ?? p.building.type)}: ${Math.max(0, p.building.done - w.day)} days left</div>`;
  parts.push(`<section><h3>Buildings</h3>${fogged && know < k.showBuildings ? '<span class="muted small">Not known: you know too little of this land.</span>' : built || '<span class="muted small">None.</span>'}${project}</section>`);
  // Actions for whoever holds it.
  const me = gv.me();
  if (me && owner && (owner.ruler === me.id || p.lord === me.id)) {
    const pays = owner.ruler === me.id ? `the treasury (${Math.floor(owner.treasury)} gold)` : `your own gold (${Math.floor(me.gold)})`;
    const dc = developCost(w, p);
    const dev = (['tax', 'prod', 'man'] as const).map((k) => btn(gv, `+1 ${k === 'tax' ? 'tax' : k === 'prod' ? 'goods' : 'men'}`, { type: 'Develop', province: p.id, kind: k })).join('');
    const builds = Object.entries(cfg.buildings)
      .filter(([id]) => !p.buildings.includes(id))
      .map(([id, b]) => {
        const problem = buildProblem(w, owner, p, id);
        return `<div class="gcard"><b>${esc(b.name)}</b> <span class="muted small">${buildCost(w, owner, id)} gold, ${b.days} days</span><div class="muted small">${esc(b.desc)}</div>${btn(gv, 'Build', { type: 'Build', province: p.id, building: id }, problem)}</div>`;
      })
      .join('');
    let raise = '';
    if (owner.ruler === me.id) {
      raise = `<details class="cat"><summary>Raise soldiers (${regimentCount(w, owner.id)}/${forceLimit(w, owner)} regiments, ${Math.floor(owner.manpower)} men ready)</summary>${unitsFor(w, owner)
        .map(([id, u]) => `<div class="gcard"><b>${esc(u.name)}</b> <span class="muted small">${u.cost} gold, ${u.men} men</span><div class="muted small">${esc(u.desc)}</div>${btn(gv, 'Raise', { type: 'Recruit', province: p.id, unit: id, count: 1 }, owner.treasury < u.cost ? `Costs ${u.cost} gold.` : owner.manpower < u.men ? 'Not enough men.' : '')}</div>`)
        .join('')}</details>`;
    }
    parts.push(`<section><h3>Your orders here</h3><div class="muted small">Paid from ${pays}.</div><div class="small">Develop (${dc} gold each):</div><div class="row-btns">${dev}</div><details class="cat"><summary>Build</summary>${builds}</details>${raise}</section>`);
  }
  if (!owner && !p.lair && isRuler(gv) && p.neighbors.some((id) => w.provinces[id]!.owner === gv.myNation()!.id)) {
    parts.push(`<section><h3>Settle</h3><div class="muted small">No monsters live here any more. Your people could make it part of the realm.</div>${btn(gv, `Settle (${gv.cfg!.army.settleCost} gold)`, { type: 'Settle', province: p.id })}</section>`);
  }
  const here = w.armies.filter((a) => a.at === p.id);
  const myId = gv.myNation()?.id;
  if (fogged && know < k.showArmies) parts.push('<section><h3>Armies here</h3><span class="muted small">Not known: your scouts and friends do not reach this far.</span></section>');
  else if (here.length) parts.push(`<section><h3>Armies here</h3>${here.map((a) => (!fogged || know >= k.exactAt || a.nation === myId ? armyCard(gv, a) : `<div class="gcard"><b>${esc(a.name)}</b> <span class="muted small">${esc(w.nations[a.nation]?.name ?? '?')}</span><div class="small">About ${guess(armyMen(a), know, a.id * 11, w.day, k.exactAt)} men</div></div>`)).join('')}</section>`);
  const battle = w.battles.find((b) => b.province === p.id);
  if (battle) parts.push(`<section><h3 class="bad">Battle of ${esc(p.name)}</h3><div class="small">Day ${battle.round}. Losses so far ${battle.lost[0]} and ${battle.lost[1]}.</div><div class="muted small">${battle.story.map(esc).join('<br>')}</div></section>`);
  if (owner) parts.push(relationsSection(gv, owner));
  parts.unshift(ownedCard(gv, p, true));
  parts.push(villageSection(gv, p));
  return parts.join('');
}

export function worldPane(gv: GrandView): string {
  const w = gv.world!;
  const cfg = gv.cfg!;
  const me = gv.me();
  const nations = w.nations
    .filter((n) => n.alive)
    .map((n) => {
      const provs = w.provinces.filter((p) => p.owner === n.id);
      return { n, provs: provs.length, dev: provs.reduce((s, p) => s + devOf(p), 0) };
    })
    .sort((a, b) => b.dev - a.dev);
  const rows = nations
    .map(
      ({ n, provs, dev }) =>
        `<div class="nrow${me?.nation === n.id ? ' mine' : ''}" data-goto="${n.capital}"><span class="dot" style="background:${n.color}"></span><span class="nm">${esc(n.name)}</span><span class="muted small">${esc(cfg.peoples.kinds[n.race]?.name ?? n.race)}</span><span class="small">${provs}p · ${dev}</span></div>`,
    )
    .join('');
  const log = w.log
    .slice(-80)
    .reverse()
    .map((e) => {
      const mine = me && (e.nation === me.nation || e.kind === 'player');
      return `<div class="${mine ? '' : 'muted'}"><span class="d">${esc(dateOf(gv, e.day))}</span><span class="m">${esc(e.text)}</span>${e.province !== undefined ? `<button data-goto="${e.province}">Locate</button>` : ''}</div>`;
    })
    .join('');
  const wars = w.wars.map((x) => warCard(gv, x)).join('');
  return `<section><h3>Wars (${w.wars.length})</h3>${wars || '<div class="muted small">The world is at peace.</div>'}</section><section><h3>Realms of the world</h3><div class="muted small" style="margin-bottom:4px">By wealth. Click one to see it.</div>${rows}</section><section><h3>News</h3><div id="glog">${log}</div></section>`;
}

export function dateOf(gv: GrandView, day: number): string {
  const y = gv.world!.startYear + Math.floor(day / 360);
  const m = Math.floor((day % 360) / 30) + 1;
  return `${y}.${m}`;
}
