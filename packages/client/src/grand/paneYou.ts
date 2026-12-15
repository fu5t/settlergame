// World map side panel: the You and Learn tabs (your character, decisions, factions, events, knowledge).
import type { Character, GrandWorld, Nation } from '@game/shared';
import { ageOf, armyMen, eventOptions, eventText, crownStrength, decisionCooldown, decisionProblem, factionPower, knowledgeCost, lairStrength, bandPower, bandProblem, petitionProblem, rankTier, taskProblem, defectProblem, type GrandConfig } from '@game/sim';
import type { GrandView } from './view';
import { esc, num, signed, SKILLS } from './common';
import { warCard } from './paneRealm';

/** "Next: Reeve 12/20 prestige, 4/10 favour" so the climb is always in sight. */
export function nextRankHtml(gv: GrandView): string {
  const me = gv.me();
  if (!me || !gv.cfg) return '';
  const ranks = Object.entries(gv.cfg.ranks).sort((a, b) => a[1].tier - b[1].tier);
  const tier = gv.cfg.ranks[me.rank]?.tier ?? 0;
  const next = ranks.find(([, r]) => r.tier === tier + 1);
  if (!next || next[0] === 'ruler') return '';
  const [, r] = next;
  const pOk = me.prestige >= r.prestige;
  const fOk = me.favour >= r.favour;
  const pct = Math.round(100 * Math.min(1, (Math.min(1, me.prestige / Math.max(1, r.prestige)) + Math.min(1, Math.max(0, me.favour) / Math.max(1, r.favour))) / 2));
  return `<span class="nextrank" title="Next rank: ${esc(r.name)}. Needs prestige ${r.prestige} and favour ${r.favour}, then petition the crown (You tab).">▲ ${esc(r.name)} <span class="minibar"><i style="width:${pct}%"></i></span> <span class="${pOk ? 'good' : 'muted'}">${Math.floor(me.prestige)}/${r.prestige}P</span> <span class="${fOk ? 'good' : 'muted'}">${Math.floor(me.favour)}/${r.favour}F</span></span>`;
}

export function btn(gv: GrandView, label: string, cmd: object | null, problem = '', extra = ''): string {
  const data = cmd ? ` data-cmd="${esc(JSON.stringify(cmd))}"` : '';
  return `<button${data}${problem ? ` disabled title="${esc(problem)}"` : ''} ${extra}>${label}</button>`;
}

export function charLine(gv: GrandView, c: Character | undefined, role = ''): string {
  if (!c) return '<span class="muted">nobody</span>';
  const cfg = gv.cfg!;
  const skills = SKILLS.map(([k, name]) => `${name} ${c[k]}`).join(' · ');
  const traits = c.traits.map((t) => `<span class="chip" title="${esc(cfg.traits[t]?.desc ?? '')}">${esc(cfg.traits[t]?.name ?? t)}</span>`).join(' ');
  return `<div class="gchar"><b>${esc(c.name)} ${esc(c.dynasty)}</b>${role ? ` <span class="muted">${role}</span>` : ''}${c.player ? ' <span class="chip">player</span>' : ''}<div class="muted small">${esc(cfg.peoples.kinds[c.race]?.subraces[c.sub]?.name ?? c.race)}, age ${ageOf(gv.world!, c)} · ${skills}</div>${traits ? `<div>${traits}</div>` : ''}</div>`;
}

export function myEvents(gv: GrandView): GrandWorld['events'] {
  const me = gv.me();
  const w = gv.world!;
  if (!me) return [];
  return w.events.filter((e) => (e.character !== null ? e.character === me.id : w.nations[e.nation]?.ruler === me.id));
}

export function eventCards(gv: GrandView): string {
  const w = gv.world!;
  const cfg = gv.cfg!;
  return myEvents(gv)
    .map((ev) => {
      const def = cfg.events[ev.event];
      if (!def) return '';
      const opts = eventOptions(w, ev)
        .map(({ option, index, problem }) => {
          const cost = option.cost ? [option.cost.gold ? `${option.cost.gold} gold from the treasury` : '', option.cost.charGold ? `${option.cost.charGold} of your gold` : '', option.cost.authority ? `${option.cost.authority} authority` : '', option.cost.manpower ? `${option.cost.manpower} men` : ''].filter(Boolean).join(', ') : '';
          return `<button data-cmd="${esc(JSON.stringify({ type: 'ChooseEvent', uid: ev.uid, option: index }))}"${problem ? ` disabled title="${esc(problem)}"` : ''} class="${option.safe ? 'safe' : ''}">${esc(eventText(w, ev, option.label))}<span class="c">${cost ? `Costs ${esc(cost)}. ` : ''}${esc(problem)}</span></button>`;
        })
        .join('');
      const left = Math.max(0, ev.deadline - w.day);
      return `<div class="card"><h4>${esc(eventText(w, ev, def.title))}</h4><p>${esc(eventText(w, ev))}</p><div class="opts">${opts}</div><div class="left muted">${left} days to decide, then the dashed choice is taken for you.</div></div>`;
    })
    .join('');
}

/** What each knowledge level opens: buildings, units, decisions. */
export function unlocks(gv: GrandView, field: string, level: number): string[] {
  const cfg = gv.cfg!;
  const out: string[] = [];
  for (const b of Object.values(cfg.buildings)) if (b.needs[field] === level) out.push(`building: ${b.name}`);
  for (const u of Object.values(cfg.units)) if (!u.wild && u.needs[field] === level) out.push(`troops: ${u.name}${u.races.length ? ` (${u.races.map((r) => cfg.peoples.kinds[r]?.name ?? r).join(', ')})` : ''}`);
  for (const d of Object.values(cfg.decisions)) if (d.needs?.levels?.[field] === level) out.push(`decision: ${d.name}`);
  for (const e of Object.values(cfg.events)) for (const o of e.options) if (o.needs?.[field] === level) out.push(`choice in "${e.title.replace(/\{.*?\}/g, '...')}"`);
  return out;
}

export function learnPane(gv: GrandView): string {
  const w = gv.world!;
  const cfg = gv.cfg!;
  const n = gv.myNation();
  const fieldsOf = (kind: 'tech' | 'magic') => Object.entries(cfg.schools).filter(([, s]) => s.kind === kind);
  const tree = (kind: 'tech' | 'magic') =>
    fieldsOf(kind)
      .map(([id, sch]) => {
        const lvl = n ? (n.levels[id] ?? 0) : 0;
        const levels = cfg.knowledge.fields[id] ?? [];
        const cost = knowledgeCost(w, lvl);
        const pts = n ? (n.research[id] ?? 0) : 0;
        const rows = levels
          .map((l, i) => {
            const state = i < lvl ? 'done' : i === lvl ? 'next' : 'later';
            const opens = unlocks(gv, id, i + 1);
            return `<div class="knode ${state}" title="${esc(l.desc + (opens.length ? '\nOpens ' + opens.join(', ') : ''))}"><span class="kl">${i + 1}</span><span class="kn">${esc(l.name)}</span>${opens.length ? `<span class="ko">${opens.length} new</span>` : ''}${state === 'next' ? bar(gv, pts, 0, cost, sch.color) : ''}</div>`;
          })
          .join('');
        return `<div class="kcol"><div class="kh" title="${esc(sch.desc)}"><span class="dot" style="background:${sch.color}"></span> <b>${esc(sch.name)}</b>${n?.focus === id ? ' <span class="chip">focus</span>' : ''}</div>${rows}</div>`;
      })
      .join('');
  return `<section><h3>Knowledge of ${esc(n?.name ?? 'your realm')}</h3><div class="muted small">Levels come with time: from the realm's wealth, its ruler, libraries and estates. Magic grows only where the land is attuned to it, so each corner of the world learns different schools. Hover a level for what it does and what it opens. The ruler can choose a focus in the Realm tab.</div></section><section><h3>Learning and craft</h3><div class="ktree">${tree('tech')}</div></section><section><h3>Schools of magic</h3><div class="ktree">${tree('magic')}</div></section>`;
}

export function youPane(gv: GrandView): string {
  const w = gv.world!;
  const cfg = gv.cfg!;
  const me = gv.me();
  if (!me) return '<div class="muted">You have no character on the world map yet. Wait a moment.</div>';
  const n = gv.myNation();
  const home = me.village ? w.provinces[me.village.province]! : undefined;
  const parts: string[] = [];
  const cards = eventCards(gv);
  if (cards) parts.push(`<section><h3>Waiting for your answer</h3>${cards}</section>`);
  if (home?.revolt?.kind === 'horde') {
    parts.push(`<section><div class="den"><b class="bad">A monster horde in ${esc(home.name)}</b><div class="rows">${home.revolt.men} ${esc(cfg.lairs[home.revolt.lair ?? '']?.monsters ?? 'monsters')} burn farms here. The dens around your village grow bolder each month it stays. The realm's army must drive it off; hordes also move on after a few months.</div></div></section>`);
  } else if (home?.revolt) {
    const months = Math.max(0, Math.ceil((cfg.revolt.winMonths * 30 - (w.day - home.revolt.since)) / 30));
    const led = home.revolt.leader === me.id;
    parts.push(`<section><div class="den"><b class="bad">${led ? 'You lead the rising in' : 'Rebels hold'} ${esc(home.name)}</b><div class="rows">${home.revolt.men} rebels (${home.revolt.kind === 'separatists' ? 'they want to rule themselves' : 'angry peasants'}). ${led ? `Hold out ${months} more months and you win${home.revolt.kind === 'separatists' ? ': your own realm' : ''}. If the crown's army comes and wins, you are fined and disgraced.` : `If nobody crushes them, they win in ${months} months.`}</div></div></section>`);
  }
  const tier = rankTier(w, me.rank);
  parts.push(`<section><h3>You</h3>${charLine(gv, me)}<div class="small" style="margin-top:6px">${esc(cfg.ranks[me.rank]?.name ?? me.rank)} of ${home ? `<a data-goto="${home.id}">${esc(home.name)}</a>` : '-'}${n ? ` in <span class="dot" style="background:${n.color}"></span> ${esc(n.name)}` : ''}</div>${
    me.village ? `<div class="muted small">Village of ${esc(me.village.name)}: ${me.village.pop} people, ${me.village.men} soldiers, ${Math.floor(me.village.wealth)} coin in store.</div>` : ''
  }</section>`);
  if (me.village) {
    const rate = cfg.player.coinPerGold ?? 4;
    parts.push(
      `<section><h3>Your purse</h3><div class="small">You have <b>${Math.floor(me.gold)} gold</b>. Gold pays for gifts to the crown, petitions and your war band. Your village's coin can be turned into gold and back (${rate} coin = 1 gold).</div><div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:4px">${btn(gv, `Take 10 gold from the village (${10 * rate} coin)`, { type: 'Purse', action: 'deposit', gold: 10 }, me.village.wealth < 10 * rate ? `The village has only ${Math.floor(me.village.wealth)} coin.` : '')}${btn(gv, `Take 50 gold (${50 * rate} coin)`, { type: 'Purse', action: 'deposit', gold: 50 }, me.village.wealth < 50 * rate ? `The village has only ${Math.floor(me.village.wealth)} coin.` : '')}${btn(gv, `Send 10 gold home (${10 * rate} coin)`, { type: 'Purse', action: 'withdraw', gold: 10 }, me.gold < 10 ? 'You have less than 10 gold.' : '')}</div></section>`,
    );
  }
  if (me.nation !== null && w.nations[me.nation]?.ruler !== me.id) {
    const dp = defectProblem(w, me);
    const mood = me.favour >= 30 ? 'The king thinks well of you.' : me.favour > -20 ? 'The king has no great quarrel with you.' : 'You have lost faith in the king.';
    parts.push(
      `<section><h3>The king's favour</h3><div class="small">Favour <b class="${me.favour < 0 ? 'bad' : ''}">${Math.floor(me.favour)}</b> of 100. ${mood} Orders from the king arrive as events: obey (favour up, a price paid), stall or refuse (favour down). Unjust wars and an undefended land wear it away.</div><div style="margin-top:4px">${btn(gv, 'Defect: join the other side of the war', { type: 'Defect' }, dp ?? '', 'title="Break with the king: your village becomes its own realm and fights his enemies. He will come for you."')}${dp ? ` <span class="muted small">${esc(dp)}</span>` : ''}</div></section>`,
    );
  }
  if (me.task) {
    const t = me.task;
    const days = Math.max(0, t.due - w.day);
    const tp = taskProblem(w, me);
    const deliver = t.kind === 'lair' ? (t.province !== undefined ? `<a data-goto="${t.province}">Show the lair</a>` : '') : btn(gv, t.kind === 'gold' ? `Pay ${t.amount} gold` : `Report ${t.amount} soldiers`, { type: 'CrownTask', action: 'deliver' }, tp ?? '');
    const reward = `favour +${t.reward.favour}, prestige +${t.reward.prestige}${t.reward.gold ? `, ${t.reward.gold} gold` : ''}`;
    parts.push(
      `<section><h3>The crown asks</h3><div class="den"><b>${esc(t.text)}</b><div class="rows small">Reward: ${reward}. ${days} days left (about ${Math.ceil(days / 30)} months); if it lapses, favour -4.${tp && t.kind !== 'lair' ? ` <span class="muted">${esc(tp)}</span>` : ''}</div><div style="display:flex;gap:4px;margin-top:4px">${deliver}${btn(gv, 'Refuse (favour -2)', { type: 'CrownTask', action: 'refuse' })}</div></div></section>`,
    );
  }
  if (tier === 0)
    parts.push(
      `<div class="hint">You are a village elder: the crown barely knows your name. To rise:<br>· grow your village (prestige every month)<br>· pay tribute or send gifts (favour)<br>· clear monster lairs nearby (prestige, favour and loot)<br>Then petition the crown to be made Reeve, then Lord, then a seat on the council. The throne itself is won through a faction.</div>`,
    );
  // The ladder.
  const ranks = Object.entries(cfg.ranks).sort((a, b) => a[1].tier - b[1].tier);
  const ladder = ranks
    .map(([id, r]) => {
      const here = id === me.rank;
      const next = r.tier === tier + 1;
      let action = '';
      if (next && id !== 'ruler') {
        const problem = petitionProblem(w, me, id);
        action = `<div class="small ${problem ? 'muted' : ''}">${problem ? esc(problem) : 'You may petition now. More favour makes a yes likelier.'}</div>` + btn(gv, 'Petition the crown', { type: 'Petition', rank: id }, problem);
      }
      return `<div class="rung ${here ? 'here' : r.tier < tier ? 'past' : ''}"><b>${esc(r.name)}</b> <span class="muted small">${r.tier > 0 && id !== 'ruler' ? `prestige ${r.prestige}, favour ${r.favour}` : ''}</span><div class="muted small">${esc(r.desc)}</div>${action}</div>`;
    })
    .join('');
  parts.push(`<section><h3>Your climb</h3>${ladder}</section>`);
  // Tribute and gifts.
  if (n && n.ruler !== me.id) {
    parts.push(
      `<section><h3>The crown</h3>${charLine(gv, w.characters.find((c) => c.id === n.ruler), gv.cfg!.governments[n.government]?.ruler ?? 'Ruler')}<div class="small" style="margin:6px 0">${
        me.tribute ? `You pay tribute (${Math.round(cfg.player.tribute * 100)}% of your income): +${cfg.player.tributeFavour} favour a month.` : `<span class="bad">You withhold tribute: -${cfg.player.withholdFavour} favour a month.</span>`
      }</div><div class="row-btns">${btn(gv, me.tribute ? 'Stop paying tribute' : 'Pay tribute again', { type: 'Tribute', pay: !me.tribute })}${[10, 25, 50]
        .map((g) => btn(gv, `Gift ${g} gold`, { type: 'Gift', gold: g }, me.gold < g ? `You have ${Math.floor(me.gold)} gold.` : '', `title="+${num(g * cfg.player.giftFavour)} favour (half when favour is over 30)"`))
        .join('')}</div></section>`,
    );
  }
  // The realm's wars, and your men in them.
  if (n && n.ruler !== me.id) {
    const wars = w.wars.filter((x) => x.attackers.includes(n.id) || x.defenders.includes(n.id));
    if (wars.length) {
      const serving = me.levy !== null;
      const homeBtn = serving ? btn(gv, 'Call your men home', { type: 'SendLevy', send: false }, '', 'title="Costs 8 favour"') : '';
      const howTo = me.band
        ? 'Your war band is in the field: select it below and right-click a province. March into an enemy army to fight it (a battle lasts days, one side breaks), onto an enemy town to besiege it. March away to pull out.'
        : `Fight it yourself: muster your war band below. Each of your village's soldiers brings about ${cfg.band.menPerSoldier ?? 60} men of the district; their rank and gear make the band better. You march it on the map, meet enemy armies, besiege their towns. Wins bring renown and the crown's favour.`;
      parts.push(`<section><h3 class="bad">${esc(n.name)} is at war</h3>${wars.map((x) => warCard(gv, x)).join('')}<div class="small">${howTo}</div>${homeBtn}</section>`);
    }
  }
  // Decisions a leader of your rank can take.
  const decisions = Object.entries(cfg.decisions).filter(([, d]) => d.by === 'lord' || (n && n.ruler === me.id));
  if (decisions.length) parts.push(`<section><h3>Your decisions</h3>${decisions.map(([id, d]) => decisionCard(gv, me, id, d)).join('')}</section>`);
  // Lairs nearby.
  if (home) {
    const near = w.provinces.filter((p) => p.lair && Math.hypot(p.cx - home.cx, p.cy - home.cy) <= 40).sort((a, b) => Math.hypot(a.cx - home.cx, a.cy - home.cy) - Math.hypot(b.cx - home.cx, b.cy - home.cy));
    const band = me.band ?? null;
    const power = bandPower(w, me, band ? band.men : (me.village?.men ?? 0));
    let bandHtml: string;
    if (!band) {
      const p = bandProblem(w, me, 'muster');
      bandHtml = `<div class="muted small">Gather your village's soldiers into a war band, then march it yourself: select it, right-click a province, and stop on a lair to attack. Fights last several days; march away to pull out.</div>${btn(gv, `Muster war band (${me.village?.men ?? 0} soldiers)`, { type: 'Band', action: 'muster' }, p ?? '')}${p ? `<div class="muted small">${esc(p)}</div>` : ''}`;
    } else {
      const where = w.provinces[band.at]!;
      const army = band.army !== undefined ? w.armies.find((a) => a.id === band.army) : undefined;
      const fight = army ? (army.battle !== null ? '<span class="bad">in battle</span>' : army.siege ? `besieging (${Math.round((army.siege.progress / army.siege.days) * 100)}%)` : army.retreating ? '<span class="bad">retreating</span>' : '') : '';
      const state = fight || (band.fighting ? '<span class="bad">fighting</span>' : band.returning ? 'marching home' : band.path.length ? `marching (${band.path.length} provinces to go)` : 'waiting');
      bandHtml = `<div class="gcard${gv.bandSel ? ' sel' : ''}"><div><b>⚑ Your war band</b> <span class="small">${band.men} of ${band.mustered} men</span></div><div class="small muted">${state} in <a data-goto="${where.id}">${esc(where.name)}</a> · ${army ? `at war: ${armyMen(army)} men under your banner (${esc(cfg.units[army.regiments[0]?.unit ?? '']?.name ?? '')}, morale ${Math.round((army.regiments[0]?.morale ?? 0) * 100)}%, experience ${Math.round(army.regiments[0]?.xp ?? 0)})` : `strength ${Math.round(power)} · breaks below ${Math.ceil(band.mustered * cfg.band.breakAt)} men`}</div><button data-army="band">${gv.bandSel ? 'Selected: right-click the map' : 'Select and give orders'}</button>${btn(gv, 'Bring them home', { type: 'Band', action: 'home' })}${btn(gv, `Hire ${cfg.band.mercBatch ?? 5} swords (${(cfg.band.mercBatch ?? 5) * (cfg.band.mercCost ?? 6)} gold)`, { type: 'Band', action: 'hire' }, bandProblem(w, me, 'hire') ?? '')}${band.mercs ? `<div class="small muted">${band.mercs} of them are hired swords: they fall first and leave when the band stands down.</div>` : ''}</div>`;
    }
    const rows = near
      .map((p) => {
        const need = lairStrength(w, p);
        const lair = cfg.lairs[p.lair!.kind]!;
        const ratio = power > 0 ? power / need : 0;
        const word = ratio >= 1.5 ? '<span class="good">you should win</span>' : ratio >= 0.8 ? 'a hard fight' : '<span class="bad">too strong for you</span>';
        return `<div class="den"><div class="top"><a data-goto="${p.id}">${esc(lair.name)}, ${esc(p.name)}</a><span class="bad">threat ${Math.ceil(p.lair!.threat)}</span></div><div class="rows">${esc(lair.monsters)} · strength ${need} vs your ${Math.round(power)}: ${word} · loot about ${lair.loot} gold</div></div>`;
      })
      .join('');
    parts.push(`<section><h3>Your war band</h3>${bandHtml}</section>`);
    parts.push(`<section><h3>Monster lairs near you</h3>${rows || '<div class="muted small">None within reach. The wild land on the map is where they live.</div>'}</section>`);
  }
  // Factions.
  if (n) parts.push(factionsSection(gv, me, n));
  return parts.join('');
}

export function decisionCard(gv: GrandView, me: Character, id: string, d: GrandConfig['decisions'][string]): string {
  const cfg = gv.cfg!;
  const w = gv.world!;
  const problem = decisionProblem(w, me, id);
  const cost = [d.cost.gold ? `${d.cost.gold} gold` : '', d.cost.authority ? `${d.cost.authority} authority` : '', d.cost.prestige ? `${d.cost.prestige} prestige` : ''].filter(Boolean).join(', ');
  const shift = Object.entries(d.shift)
    .map(([pid, v]) => {
      const p = cfg.policies[pid];
      return p ? `${p.name} toward "${v > 0 ? p.high : p.low}" (${signed(v)})` : '';
    })
    .filter(Boolean)
    .join('; ');
  const cd = decisionCooldown(w, me, id);
  return `<div class="gcard"><b>${esc(d.name)}</b><div class="muted small">${esc(d.desc)}</div>${shift ? `<div class="small">Shifts: ${esc(shift)}</div>` : ''}<div class="small muted">${cost ? `Costs ${cost}. ` : ''}${cd ? `Again in ${cd} days.` : ''}</div>${btn(gv, 'Decide', { type: 'Decision', decision: id }, problem)}</div>`;
}

export function factionsSection(gv: GrandView, me: Character, n: Nation): string {
  const w = gv.world!;
  const cfg = gv.cfg!;
  const crown = crownStrength(w, n);
  const list = w.factions.filter((f) => f.nation === n.id);
  const rows = list
    .map((f) => {
      const leader = w.characters.find((c) => c.id === f.leader);
      const power = factionPower(w, f);
      const mine = me.faction === f.id;
      return `<div class="gcard"><b>${esc(cfg.factionGoals[f.goal]?.name ?? f.goal)}</b> <span class="muted small">led by ${esc(leader ? `${leader.name} ${leader.dynasty}` : '?')}, ${f.members.length + 1} members</span><div class="bar"><i style="width:${Math.min(100, (power / crown) * 100)}%;background:var(--accent)"></i></div><div class="small muted">Strength ${Math.round(power)} against the crown's ${Math.round(crown)}. ${f.ultimatum !== null ? '<span class="bad">Ultimatum sent!</span>' : 'At full strength it sends the ruler an ultimatum.'}</div>${
        mine ? btn(gv, 'Leave faction', { type: 'LeaveFaction' }) : me.faction === null ? btn(gv, 'Join', { type: 'JoinFaction', faction: f.id }, '', 'title="Joining costs 5 favour"') : ''
      }</div>`;
    })
    .join('');
  const canStart = me.faction === null && rankTier(w, me.rank) >= 1 && n.ruler !== me.id;
  const start = canStart
    ? `<details class="cat"><summary>Start a faction</summary>${Object.entries(cfg.factionGoals)
        .map(([id, g]) => `<div class="gcard"><b>${esc(g.name)}</b><div class="muted small">${esc(g.desc)} If the crown gives in: ${esc(g.concession)}</div>${btn(gv, 'Gather supporters', { type: 'StartFaction', goal: id }, '', 'title="Costs 10 favour"')}</div>`)
        .join('')}</details>`
    : `<div class="muted small">${rankTier(w, me.rank) < 1 ? 'Nobody follows a village elder: become a Reeve to start a faction.' : ''}</div>`;
  return `<section><h3>Factions in ${esc(n.name)}</h3>${rows || '<div class="muted small">No factions right now: the lords are content.</div>'}${start}</section>`;
}

export function bar(gv: GrandView, v: number, min: number, max: number, color = 'var(--accent)'): string {
  const t = Math.max(0, Math.min(1, (v - min) / (max - min)));
  if (min < 0) {
    const mid = (0 - min) / (max - min);
    const left = Math.min(t, mid) * 100;
    const width = Math.abs(t - mid) * 100;
    return `<div class="pbar"><i class="mid" style="left:${mid * 100}%"></i><i style="left:${left}%;width:${width}%;background:${color}"></i></div>`;
  }
  return `<div class="bar"><i style="width:${t * 100}%;background:${color}"></i></div>`;
}

/** For a player who rules: what needs attention now, most urgent first, each with a link. */
export function rulerTodo(gv: GrandView, n: Nation): string {
  const w = gv.world!;
  const cfg = gv.cfg!;
  const items: string[] = [];
  const go = (id: number, label: string) => `<a data-goto="${id}">${esc(label)}</a>`;
  const waiting = w.events.filter((e) => e.nation === n.id).length;
  if (waiting) items.push(`<b>${waiting} event${waiting === 1 ? '' : 's'}</b> wait for your answer (top of the screen).`);
  if (n.treasury < 0) items.push('<b class="bad">The treasury is in debt.</b> Lower army upkeep or raise taxes (decisions).');
  for (const p of w.provinces) {
    if (p.owner !== n.id || !p.revolt) continue;
    items.push(`<span class="bad">${p.revolt.kind === 'horde' ? 'A monster horde' : 'Rebels'} hold</span> ${go(p.id, p.name)} (${p.revolt.men}): send an army.`);
  }
  for (const war of w.wars) {
    const side = war.attackers[0] === n.id ? 1 : war.defenders[0] === n.id ? -1 : 0;
    if (!side) continue;
    const score = Math.round(war.score * side);
    if (score >= 25) items.push(`You are winning the <b>${esc(war.name)}</b> (score ${score}): offer peace on your terms (World tab).`);
    else if (score <= -25) items.push(`<span class="bad">You are losing the <b>${esc(war.name)}</b></span> (score ${score}): a white peace may be wise.`);
  }
  for (const e of n.estates) {
    if (e.loyalty < 30) items.push(`The <b>${esc(cfg.estates[e.id]?.name ?? e.id)}</b> are disloyal (loyalty ${Math.round(e.loyalty)}${e.influence > 70 ? `, influence ${Math.round(e.influence)}: dangerous` : ''}): grant a privilege or win them over.`);
  }
  if (n.heir === null) items.push('<b>No heir.</b> If you die, the realm falls into a succession crisis.');
  if (!n.focus) items.push('No knowledge focus chosen: pick one in the Learn tab for faster progress.');
  if (n.authority >= 80) items.push(`Authority is piling up (${Math.round(n.authority)}): take a decision or reform.`);
  const atWar = w.wars.some((x) => x.attackers.includes(n.id) || x.defenders.includes(n.id));
  if (atWar && !w.armies.some((a) => a.nation === n.id)) items.push('<span class="bad">At war with no army in the field.</span> Recruit in the Troops tab.');
  return `<section><h3>The realm needs you</h3>${items.length ? `<ol class="small" style="margin:0;padding-left:18px">${items.map((i) => `<li style="margin:3px 0">${i}</li>`).join('')}</ol>` : '<div class="muted small">Nothing urgent. A good time to build, develop provinces or plan a war.</div>'}</section>`;
}
