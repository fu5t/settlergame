// Town tab: town hall, research, magic, steward rules.
import { unburiedSicknessFactor, castProblem, festivalProblem, hallName, hallProblem, studyProblem, workLevel, workProblem, type World } from '@game/sim';
import { type Realm } from '@game/shared';
import { S } from './state';
import { escapeHtml, toast } from './hud';
import { $ } from './core';
import { hamletClick } from './diplomacy';
import { myRealm, send } from '../main';

// ---- Town tab: hall, research, magic ----
export const resText = (cost: Record<string, number>) =>
  Object.entries(cost)
    .filter(([, n]) => n > 0)
    .map(([r, n]) => `${n} ${S.config!.resources[r]?.name.toLowerCase() ?? r}`)
    .join(', ');
export function renderTown(world: World, realm: Realm) {
  const g = S.config!.growth;
  const day = Math.floor(S.snap!.tick / S.config!.time.ticksPerDay);
  const key = `${realm.steward}|${JSON.stringify(realm.stewardRules ?? {})}|${festivalProblem(world, realm)}|${S.sel?.kind}${S.sel?.id}|${JSON.stringify(realm.hamlets)}|${realm.stock.coin! >= S.config!.hamlets.gift.coin}|${realm.hall}|${JSON.stringify(realm.research)}|${JSON.stringify(realm.spells)}|${Math.floor(realm.stock.mana ?? 0)}|${hallProblem(world, realm)}|${day}|${Object.keys(g.research).map((id) => studyProblem(world, realm, id)).join()}|${Object.keys(g.works).map((id) => workProblem(world, realm, id)).join()}`;
  renderDead(world, realm);
  if (key === S.townKey) return;
  S.townKey = key;
  const built = (t: string) => S.snap!.buildings.some((b) => b.realmId === realm.id && b.built && b.type === t);
  // Hall.
  const cur = g.hall[realm.hall - 1];
  const next = g.hall[realm.hall];
  const hp = hallProblem(world, realm);
  let hall = `<div><b>${escapeHtml(hallName(world, realm))}</b> (level ${realm.hall} of ${g.hall.length}). <span class="muted">${escapeHtml(cur?.desc ?? '')}</span></div>`;
  if (next) {
    const unlocks = [
      ...Object.values(S.config!.buildings).filter((d) => d.hall === realm.hall + 1).map((d) => d.name),
      ...Object.values(g.research).filter((r) => r.hall === realm.hall + 1).map((r) => r.name),
    ];
    hall += `<div style="margin-top:6px">Next: <b>${escapeHtml(next.name)}</b>. Costs ${resText(next.cost)}, needs ${next.minPop} people.${unlocks.length ? ` Unlocks: ${escapeHtml(unlocks.join(', '))}.` : ''} Every building can then be upgraded one more level, and storage grows.</div>`;
    hall += `<button data-hall="1" ${hp ? `data-short="1" title="${escapeHtml(hp)}"` : ''} style="margin-top:4px">Upgrade to ${escapeHtml(next.name)}</button>${hp ? ` <span class="muted small">${escapeHtml(hp)}</span>` : ''}`;
  }
  const sm = realm.steward ?? 'off';
  const sbtn = (m: string, label: string) => `<button data-steward="${m}"${sm === m ? ' class="on"' : ''}>${label}</button>`;
  hall += `<div style="margin-top:8px">Steward: ${sbtn('off', 'Off')}${sbtn('away', 'When I am away')}${sbtn('always', 'Always')}<div class="muted small">${sm === 'off' ? 'Nobody runs the village but you.' : sm === 'away' ? 'While you are not in the game, the steward runs the village within the orders below.' : 'The steward runs the village within the orders below, even while you play. Your own orders still work, but the steward may change them back.'}</div>${sm === 'off' ? '' : stewardRulesHtml(realm)}</div>`;
  const fp = festivalProblem(world, realm);
  const fc = S.config!.festival;
  hall += `<div style="margin-top:8px"><button data-festival="1"${fp ? ` data-short="1" title="${escapeHtml(fp)}"` : ''}>Hold a festival (${fc.coin} coin, ${fc.food} food)</button> <span class="muted small">${fp ? escapeHtml(fp) : `Unrest falls (${fc.grievance}). Once every ${fc.everyDays} days.`}</span></div>`;
  // Town works: village-wide projects that soak up spare stone, wood and coin.
  hall += `<h4 style="margin:10px 0 4px">Town works</h4><div class="muted small">Big projects for the whole village, paid for with what piles up in store. Each has levels.</div>`;
  hall += Object.entries(g.works)
    .map(([id, wd]) => {
      const lvl = workLevel(realm, id);
      const cost = wd.levels[lvl];
      const p = workProblem(world, realm, id);
      const pips = wd.levels.map((_, i) => (i < lvl ? '■' : '□')).join('');
      const btn = !cost ? '<span class="good">finished</span>' : `<button data-work="${id}"${p ? ` data-short="1" title="${escapeHtml(p)}"` : ''}>${lvl ? 'Add level' : 'Build'} (${escapeHtml(resText(cost))})</button>`;
      return `<div style="margin:4px 0"><b>${escapeHtml(wd.name)}</b> <span class="muted">${pips}</span> ${btn}<div class="muted small">${escapeHtml(wd.desc)}${p && cost ? ` <span class="warn">${escapeHtml(p)}</span>` : ''}</div></div>`;
    })
    .join('');
  hall += `<div class="muted small" style="margin-top:6px">Workplaces can be upgraded too: click one on the map and press Upgrade (each level +${Math.round(g.upgrade.outputPerLevel * 100)}% work). A building cannot be a higher level than your hall.</div>`;
  $('hall').innerHTML = hall;
  // Research.
  const rs = realm.research;
  let res = '';
  if (!built('school')) res += `<div class="muted">Build a <b>School</b> (Build tab, Civic; needs a ${escapeHtml(g.hall[1]?.name ?? 'Village hall')}) and put Scholars in it (People tab, Crafting). Scholars make study points every day. You can pick a study now; it starts once you have scholars.</div>`;
  if (rs.current) {
    const r = g.research[rs.current]!;
    res += `<div style="margin:6px 0">Studying <b>${escapeHtml(r.name)}</b>: ${Math.floor(rs.progress)} / ${r.cost}</div>`;
  } else res += `<div style="margin:6px 0" class="warn">Nothing being studied: pick one below.</div>`;
  res += Object.entries(g.research)
    .map(([id, r]) => {
      const done = rs.done.includes(id);
      const p = done ? null : studyProblem(world, realm, id);
      const status = done ? '<span class="good">learned</span>' : rs.current === id ? '<span class="good">studying</span>' : p ? `<span class="muted">${escapeHtml(p)}</span>` : `<button data-study="${id}">Study (${r.cost})</button>`;
      return `<div class="row" style="margin:3px 0"><b>${escapeHtml(r.name)}</b> ${status}<div class="muted small">${escapeHtml(r.desc)}</div></div>`;
    })
    .join('');
  $('research').innerHTML = res;
  // Magic.
  const m = realm.magic ?? { school: 'none', power: 1 };
  const powerWord = ['none', 'weak', 'steady', 'strong'][m.power] ?? 'steady';
  let mg = `<div>The land here has <b>${powerWord}</b> magic${m.school && m.school !== 'none' ? ` (${escapeHtml(m.school)})` : ''}: a Shrine makes ${g.manaByPower[m.power] ?? 1}x mana here.</div>`;
  mg += `<div>Mana: <b>${Math.floor(realm.stock.mana ?? 0)}</b> / ${g.manaCap}</div>`;
  if (!built('shrine')) mg += `<div class="muted">Build a <b>Shrine</b> (Build tab, Civic; needs a ${escapeHtml(g.hall[1]?.name ?? 'Village hall')}) and put Mystics in it to gather mana.</div>`;
  const own = Object.values(g.spells).find((s) => s.school && s.school === m.school);
  mg += `<div class="muted small">${own ? `This land's ${escapeHtml(m.school)} also teaches <b>${escapeHtml(own.name)}</b>.` : 'Land with one strong kind of magic (Verdant, Rune, Divine, Elemental, Shadow, Artifice) teaches one extra spell of its own.'}</div>`;
  mg += Object.entries(g.spells)
    .filter(([, s]) => !s.school || s.school === m.school)
    .map(([id, s]) => {
      const until = realm.spells[id] ?? -1;
      const on = until >= day;
      const p = castProblem(world, realm, id);
      const status = on ? `<span class="good">in effect, ${until - day + 1} days left</span>` : p ? `<span class="muted">${escapeHtml(p)}</span>` : `<button data-cast="${id}">Cast (${s.mana} mana)</button>`;
      return `<div style="margin:3px 0"><b>${escapeHtml(s.name)}</b> ${status}<div class="muted small">${escapeHtml(s.desc)}${s.days ? ` Lasts ${s.days} days.` : ''}</div></div>`;
    })
    .join('');
  $('magic').innerHTML = mg;
}
const STEWARD_RULES: [string, string, string][] = [
  ['build', 'Place new buildings', 'Starts building sites from its plan (only the kinds ticked below).'],
  ['jobs', 'Move people between jobs', 'Sets how many work at each job as the seasons change.'],
  ['trade', 'Buy and sell', 'Sells surplus at the market, buys food when short, sends caravans.'],
  ['events', 'Answer events', 'Picks an answer to events for you. Off: events wait for you (or decide themselves at the deadline).'],
  ['soldiers', 'Command soldiers', 'Guards where raids will strike and clears dens it can beat.'],
  ['policy', 'Set tax, rations and work hours', 'Up to the highest tax you allow below.'],
  ['growth', 'Hall, research, upgrades, spells, town works', 'Spends on growing the village, keeping a reserve.'],
  ['neighbours', 'Deal with neighbour villages', 'Gifts, trade pacts and invitations to join.'],
];
function stewardRulesHtml(realm: Realm): string {
  const r = realm.stewardRules ?? {};
  const on = (k: string) => (r as Record<string, unknown>)[k] !== false;
  const rows = STEWARD_RULES.map(([k, name, tip]) => `<div title="${escapeHtml(tip)}"><button data-srule="${k}" class="${on(k) ? 'on' : ''}" style="min-width:42px">${on(k) ? 'Yes' : 'No'}</button> ${name}</div>`).join('');
  const coin = [0, 50, 100, 200, 500].map((v) => `<button data-srule="keepCoin" data-v="${v}" class="${(r.keepCoin ?? 0) === v ? 'on' : ''}">${v}</button>`).join('');
  const levels = S.config!.policy.levels;
  const tax = levels.map((l, i) => `<button data-srule="maxTax" data-v="${i}" class="${(r.maxTax ?? 4) === i ? 'on' : ''}">${escapeHtml(l)}</button>`).join('');
  const types = Object.entries(S.config!.buildings).filter(([, d]) => d.placeable && d.name !== 'Road');
  const only = (t: string) => !r.only || r.only.includes(t);
  const build = on('build') ? `<details style="margin-top:4px"><summary class="small">Which buildings it may place</summary>${types.map(([t, d]) => `<button data-srule="only" data-type="${t}" class="${only(t) ? 'on' : ''}" style="margin:1px">${escapeHtml(d.name)}</button>`).join('')}</details>` : '';
  return `<div class="steward-rules" style="margin-top:6px;padding:6px;border:1px solid #3a3226;border-radius:4px"><b class="small">The steward's orders</b> <span class="muted small">(hover for what each means)</span>${rows}${build}<div class="small" style="margin-top:4px">Always keep at least this much coin: ${coin}</div>${on('policy') ? `<div class="small" style="margin-top:4px">Highest tax it may set: ${tax}</div>` : ''}</div>`;
}
$('pane-town').addEventListener('click', (e) => {
  if (hamletClick(e)) return;
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
  if (!b || !S.welcome) return;
  if (b.dataset.short) return toast(b.title);
  const realmId = S.welcome.realmId;
  if (b.dataset.hall) send({ type: 'Growth', realmId, action: 'hall' });
  if (b.dataset.festival) send({ type: 'Growth', realmId, action: 'festival' });
  if (b.dataset.steward) send({ type: 'Growth', realmId, action: 'steward', id: b.dataset.steward });
  if (b.dataset.srule) {
    const realm = myRealm();
    if (realm) {
      const rules = { ...(realm.stewardRules ?? {}) } as Record<string, unknown>;
      const k = b.dataset.srule;
      if (k === 'only') {
        const t = b.dataset.type!;
        const all = Object.keys(S.config!.buildings).filter((x) => S.config!.buildings[x]!.placeable);
        const cur = new Set((rules.only as string[] | undefined) ?? all);
        if (cur.has(t)) cur.delete(t);
        else cur.add(t);
        rules.only = cur.size === all.length ? undefined : [...cur];
      } else if (k === 'keepCoin' || k === 'maxTax') rules[k] = Number(b.dataset.v);
      else rules[k] = rules[k] === false;
      send({ type: 'Growth', realmId, action: 'stewardRules', rules: JSON.parse(JSON.stringify(rules)) });
    }
  }
  if (b.dataset.work) send({ type: 'Growth', realmId, action: 'work', id: b.dataset.work });
  if (b.dataset.study) send({ type: 'Growth', realmId, action: 'study', id: b.dataset.study });
  if (b.dataset.cast) send({ type: 'Growth', realmId, action: 'cast', id: b.dataset.cast });
  S.townKey = '';
});
$('selbar').addEventListener('click', (e) => {
  if (hamletClick(e)) return;
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-upgrade]');
  if (!b || !S.welcome) return;
  if (b.dataset.short) return toast(b.title);
  send({ type: 'Growth', realmId: S.welcome.realmId, action: 'upgrade', buildingId: Number(b.dataset.upgrade) });
  S.selKey = '';
});

// ---- The departed: names of the dead, and whether they are buried ----
let deadKey = '';
function renderDead(world: World, realm: Realm) {
  const dead = realm.dead ?? [];
  const day = Math.floor(S.snap!.tick / S.config!.time.ticksPerDay);
  const house = S.snap!.buildings.some((b) => b.realmId === realm.id && b.built && b.type === 'funeralhouse');
  const open = dead.filter((d) => !d.buried).length;
  const key = `${dead.length}|${open}|${house}|${day}`;
  if (key === deadKey) return;
  deadKey = key;
  const f = S.config!.funeral;
  const factor = unburiedSicknessFactor(world, realm);
  let h = `<div>${dead.length} ${dead.length === 1 ? 'person has' : 'people have'} died here so far. ${open} unburied.</div>`;
  if (!house) h += `<div class="${open > f.freeUnburied ? 'warn' : 'muted'} small" style="margin:4px 0">No Funeral house. ${open > f.freeUnburied ? `Unburied dead make sickness ${Math.round((factor - 1) * 100)}% more likely. ` : ''}Build one in the Build tab (Civic) to bury them.</div>`;
  else h += `<div class="muted small" style="margin:4px 0">The Funeral house buries up to ${f.buryPerDay} a day.</div>`;
  if (dead.length) {
    h += '<div style="max-height:180px;overflow:auto">' + [...dead].reverse().slice(0, 60).map((d) => `<div class="small"><b>${escapeHtml(d.name)}</b> <span class="muted">${d.age !== undefined ? `lived ${d.age} days, ` : ''}day ${d.day}, ${escapeHtml(d.cause)}</span> ${d.buried ? '<span class="good">buried</span>' : '<span class="warn">unburied</span>'}</div>`).join('') + '</div>';
  }
  $('dead').innerHTML = h;
}
