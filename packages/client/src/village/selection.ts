// Selection bar, inspector card (building, person, town hall ledger), and the live den-fight bar.
import { intentSummary } from '../foeIntent';
import { buildingHousing, campSummary, denLabel, groundOf, levelMaintenance, levelOutput, maxLevelOf, threatLevel, upgradeCost, upgradeProblem, type World } from '@game/sim';
import { type Realm } from '@game/shared';
import { footprint } from '../render';
import { buildingCard, ledgerCard, personCard } from '../inspect';
import { S } from './state';
import { clearing, setClearing } from './woods';
import { escapeHtml, toast, updateHud } from './hud';
import { resText } from './town';
import { ORDER_TEXT, squadPlace } from './security';
import { diploClick, hamletButtons, hamletLine, realmCard } from './diplomacy';
import { $ } from './core';
import { beastLine } from './beasts';
import { paintPerson } from './people';
import { orderedSquads, setFormation, toggleGroup } from './tactics';
import { moveButtons, rolesText, stanceButtons, stanceClick } from './stanceBar';
import { locate } from './tabs';
import type { DenBattle, Formation } from '@game/shared';
import { send } from '../main';
import { centerOn } from './input';
import { laterEvents } from './events';
import { EDGE_DIRS, edgeCard, edgeLine, openEdgeOnMap, type EdgeDir } from './edges';
import { openNeighbour } from './neighbour';
import { shows } from './fog';

// ---- Selection bar ----
export const STATUS_LABEL: Record<string, string> = { damaged: 'Damaged: needs repair', working: 'Working', idle: 'Idle', noInput: 'Blocked: missing input', outputFull: 'Blocked: storage full', noForest: 'Stopped: no forest left in reach', waiting: 'Waiting for builders', construction: 'Under construction', ok: 'OK' };
export function renderSelection(world: World, realm: Realm) {
  let html = '';
  if (S.orderMode) html = `<b>${S.orderMode === 'move' ? 'Move' : S.orderMode === 'guard' ? 'Guard' : 'Scout'}:</b> click a place on the map. Esc or right-click cancels.`;
  else if (S.placing) html = `<b>Placing ${escapeHtml(S.config!.buildings[S.placing]?.name ?? S.placing)}:</b> ${S.placing === 'road' ? 'click and drag along the ground to lay a road' : `click open grass near your town hall (it covers ${S.config!.buildings[S.placing]?.size ?? 1} by ${S.config!.buildings[S.placing]?.size ?? 1} tiles; green = fits)`}. Hold Shift to place several. Esc or right-click cancels.`;
  else if (S.sel?.kind === 'building') {
    const b = S.snap!.buildings.find((x) => x.id === S.sel!.id);
    if (b) {
      const owner = S.snap!.realms.find((r) => r.id === b.realmId);
      html = `<b>${escapeHtml(S.config!.buildings[b.type]?.name ?? b.type)}</b>${b.realmId === realm.id ? '' : ` <span class="muted">(${escapeHtml(owner?.name ?? '?')})</span>`} <span>${b.damaged ? STATUS_LABEL.damaged : (STATUS_LABEL[b.status] ?? b.status)}</span>${b.realmId === realm.id && b.statusReason ? ` <span class="muted">${escapeHtml(b.statusReason)}</span>` : ''}`;
      const bdef = S.config!.buildings[b.type];
      if (b.realmId === realm.id && b.built && ((bdef?.output && bdef.workers) || bdef?.housingLevels)) {
        html += ` ${levelText(world, b)} ${upgradeButton(world, realm, b)}`;
      }
    }
  } else if (S.sel?.kind === 'squad') {
    const sq = realm.squads.find((s) => s.id === S.sel!.id);
    const more = S.group.filter((id) => id !== sq?.id && realm.squads.some((s) => s.id === id)).length;
    const form = sq ? S.config!.squads.tactics.formations[sq.formation ?? 'line'] : undefined;
    const routing = sq && (sq.routUntil ?? -1) > S.snap!.tick;
    const ground = sq ? groundOf(world, sq) : null;
    const groundText = ground ? ` <span class="good" title="Ground under this squad">${escapeHtml(groundNote(ground))}</span>` : '';
    if (sq) html = `<b>${sq.name}</b>${more ? ` <b>+${more} more</b>` : ''} ${S.snap!.villagers.filter((v) => v.squadId === sq.id).length} soldiers, ${routing ? '<span class="bad">running away!</span>' : sq.state === 'fighting' ? '<span class="bad">fighting</span>' : ORDER_TEXT[sq.order.kind]}, ${squadPlace(world, realm, sq)}. ${form?.name ?? 'Line'}, spirit ${Math.round((sq.morale ?? 1) * 100)}%.${groundText} ${formationButtons(sq.formation ?? 'line')}<br>${stanceButtons(sq)} ${moveButtons(sq)} <span class="muted small">${rolesText(sq)}</span> <span class="muted">Right-click to move or attack; right-drag to move and face that way; shift + right-click to add a stop; shift-click more squads.</span>`;
  } else if (S.sel?.kind === 'den') {
    const d = S.snap!.dens.find((x) => x.id === S.sel!.id);
    if (d) html = `<b>${escapeHtml(denLabel(world, d))}</b> threat ${threatLevel(world, d)}.${campSummary(world, d) ? ` ${escapeHtml(campSummary(world, d))}.` : ''} <span class="muted">Details in the Soldiers tab. Select a squad, then right-click the den to attack.</span>`;
  }
  else if (S.sel?.kind === 'beast') html = beastLine(world, S.sel.id);
  else if (S.sel?.kind === 'hamlet') {
    const h = realm.hamlets.find((x) => x.id === S.sel!.id);
    if (h) html = `<b>${escapeHtml(h.name)}</b> ${hamletLine(world, realm, h)} ${hamletButtons(world, realm, h)}`;
  }
  else if (S.sel?.kind === 'edge') html = edgeLine(EDGE_DIRS[S.sel.id]!);
  else if (S.sel?.kind === 'villager') {
    const v = S.snap!.villagers.find((x) => x.id === S.sel!.id);
    if (v) html = `<b>${escapeHtml(v.name ?? 'Villager')}</b> <span class="muted">Click another person or building, or Esc to close.</span>`;
    else S.sel = null;
  }
  renderInspector(world, realm);
  if (!html) html = '<span class="muted">Click a building, a person, a squad or a den on the map to see what it is doing. Click your town hall for the village ledger. Drag to move the map, scroll to zoom, H for home.</span>';
  if (html !== S.selKey) {
    S.selKey = html;
    $('selbar').innerHTML = html;
  }
  $('ordermode').classList.toggle('hidden', !S.orderMode);
  if (S.orderMode) $('ordermode').textContent = `Click where the squad should ${S.orderMode === 'move' ? 'go' : S.orderMode === 'guard' ? 'stand guard' : 'scout'}. Esc cancels.`;
}
// ---- The inspector card (selected building, person, or the town hall's ledger) ----
let ledgerSort = 'job';
export function focusOf(): { x: number; y: number; w: number; h: number; people: number[] } | null {
  if (S.sel?.kind !== 'building' || !S.snap) return null;
  const b = S.snap.buildings.find((x) => x.id === S.sel!.id);
  if (!b) return null;
  const f = footprint(b);
  return { x: f.x0, y: f.y0, w: f.s, h: f.s, people: b.type === 'hut' ? [] : S.snap.villagers.filter((v) => v.bid === b.id).map((v) => v.id) };
}
function renderInspector(world: World, realm: Realm): void {
  const el = $('inspect');
  let html = '';
  if (S.sel?.kind === 'building') {
    const b = S.snap!.buildings.find((x) => x.id === S.sel!.id);
    const otherRealm = b && b.realmId !== realm.id ? S.snap!.realms.find((r) => r.id === b.realmId) : undefined;
    if (b && otherRealm) {
      // Another village: what you know of it (seen or by report), never its ledgers.
      const what = b.type === 'hut' ? 'their town hall' : `their ${escapeHtml((S.config!.buildings[b.type]?.name ?? b.type).toLowerCase())}${b.built ? '' : ' (being built)'}${shows(b) === 'known' ? ', out of sight' : ''}`;
      html = `<div class="ins-title"><b>${escapeHtml(otherRealm.name)}</b>: ${what}</div>${realmCard(world, realm, otherRealm, true)}`;
    } else if (b && b.type === 'hut' && b.realmId === realm.id) {
      const people = S.snap!.villagers.filter((v) => v.realmId === realm.id);
      const housing = S.snap!.buildings.filter((x) => x.realmId === realm.id && x.built).reduce((n, x) => n + buildingHousing(S.config!, x), 0);
      html = ledgerCard(S.snap!, S.config!, realm, people, housing, ledgerSort);
    } else if (b) {
      let up = '';
      const bdef = S.config!.buildings[b.type];
      if (b.realmId === realm.id && b.built && ((bdef?.output && bdef.workers) || bdef?.housingLevels)) up = upgradeButton(world, realm, b);
      if (b.realmId === realm.id && b.type === 'woodcutter' && b.built && S.config!.forest) up += ` ${clearButton(b.level)}`;
      if (b.realmId === realm.id && b.type !== 'hut') up += ` <button data-demolish="${b.id}" title="${b.type === 'road' ? 'Remove this road tile.' : 'Pull it down for good. Nothing is paid back.'}">${b.type === 'road' ? 'Remove road' : 'Pull down'}</button>`;
      html = buildingCard(world, S.snap!, S.config!, realm, b, up);
    }
  } else if (S.sel?.kind === 'edge') {
    html = edgeCard(EDGE_DIRS[S.sel.id]!);
  } else if (S.sel?.kind === 'villager') {
    const v = S.snap!.villagers.find((x) => x.id === S.sel!.id);
    const pop = S.snap!.villagers.filter((x) => x.realmId === realm.id).length;
    const housing = S.snap!.buildings.filter((x) => x.realmId === realm.id && x.built).reduce((n, x) => n + buildingHousing(S.config!, x), 0);
    if (v) html = personCard(S.snap!, S.config!, realm, v, pop >= housing);
  }
  if (html) html = `<button class="ins-x" data-ins-close="1" title="Close (Esc)">×</button>${html}`;
  if (html === S.inspectKey) return;
  S.inspectKey = html;
  el.innerHTML = html;
  el.classList.toggle('hidden', !html);
  const pic = document.getElementById('ins-pic') as HTMLCanvasElement | null;
  const pv = S.sel?.kind === 'villager' ? S.snap!.villagers.find((x) => x.id === S.sel!.id) : undefined;
  if (pic && pv) paintPerson(pic, pv.people, pv.sub);
}
$('inspect').addEventListener('click', (e) => {
  const t = e.target as HTMLElement;
  if (t.closest('button[data-ally], button[data-give], button[data-hamlet]')) {
    diploClick(e);
    return;
  }
  const el = t.closest<HTMLButtonElement>('button[data-edge-look]');
  if (el) return openNeighbour(el.dataset.edgeLook as EdgeDir);
  const em = t.closest<HTMLButtonElement>('button[data-edge-map]');
  if (em) return openEdgeOnMap(Number(em.dataset.edgeMap));
  if (t.closest('[data-ins-close]')) {
    S.sel = null;
    return updateHud();
  }
  const cf = t.closest<HTMLButtonElement>('button[data-clear-forest]');
  if (cf) {
    if (cf.dataset.short) return toast(cf.title);
    setClearing(!clearing());
    if (clearing()) toast('Clear forest: click or drag over trees to mark them. Your woodcutters cut marked trees first and the ground stays open for building. Click a marked tree to take the mark off. Esc to stop.', true);
    S.inspectKey = '';
    return updateHud();
  }
  const up = t.closest<HTMLButtonElement>('button[data-upgrade]');
  if (up && S.welcome) {
    if (up.dataset.short) return toast(up.title);
    send({ type: 'Growth', realmId: S.welcome.realmId, action: 'upgrade', buildingId: Number(up.dataset.upgrade) });
    S.inspectKey = '';
    return;
  }
  const dem = t.closest<HTMLButtonElement>('button[data-demolish]');
  if (dem && S.welcome) {
    if (dem.dataset.sure !== '1' && !dem.textContent?.startsWith('Remove')) {
      dem.dataset.sure = '1';
      dem.textContent = 'Click again to pull it down';
      return;
    }
    send({ type: 'Demolish', realmId: S.welcome.realmId, buildingId: Number(dem.dataset.demolish) });
    S.sel = null;
    return updateHud();
  }
  const sort = t.closest<HTMLElement>('[data-sort]');
  if (sort) {
    ledgerSort = sort.dataset.sort!;
    return updateHud();
  }
  const row = t.closest<HTMLElement>('[data-person]');
  if (row) {
    const v = S.snap?.villagers.find((x) => x.id === Number(row.dataset.person));
    if (v) {
      S.sel = { kind: 'villager', id: v.id };
      centerOn(v.x, v.y);
    }
    return updateHud();
  }
  const gb = t.closest<HTMLElement>('[data-goto-b]');
  if (gb) {
    const b = S.snap?.buildings.find((x) => x.id === Number(gb.dataset.gotoB));
    if (b) {
      S.sel = { kind: 'building', id: b.id };
      centerOn(b.x, b.y);
    }
    return updateHud();
  }
});
/** F1-F4 formation buttons (they act on every squad you have picked). */
export function formationButtons(current: string): string {
  const f = S.config!.squads.tactics.formations;
  return (['line', 'shieldwall', 'loose', 'wedge'] as const).map((k, i) => `<button data-formation="${k}" class="${current === k ? 'on' : ''}" title="F${i + 1}: ${escapeHtml(f[k].help)}">F${i + 1} ${escapeHtml(f[k].name)}</button>`).join('');
}
// ---- Live den fights: a bar at the top while one is on ----
let battleKey = '';
export function renderBattleBar(world: World, realm: Realm): void {
  const el = $('battlebar');
  const b = (S.snap!.battles ?? []).find((x) => x.realmId === realm.id);
  if (!b) {
    if (battleKey) {
      el.classList.add('hidden');
      battleKey = '';
    }
    return;
  }
  const den = b.kind === 'pack' ? undefined : S.snap!.dens.find((d) => d.id === b.denId);
  const pickedSq = realm.squads.find((s) => S.sel?.kind === 'squad' && (s.id === S.sel.id || S.group.includes(s.id)));
  const answering = new Set(b.raid?.answering ?? []);
  const nearby = realm.squads.filter((s) => answering.has(s.id) || Math.hypot(s.x - b.x, s.y - b.y) <= 12 || s.order.battleId === b.id || (s.order.kind === 'attack' && s.order.denId === b.denId && b.kind !== 'pack'));
  // If none of your squads is near the fight, still list them all so the bar shows what they are doing.
  const squads = nearby.length ? nearby : realm.squads;
  const nearFoe = (s: { x: number; y: number }) => b.foes.some((f) => Math.hypot(f.x - s.x, f.y - s.y) <= 4);
  const picked = new Set(S.sel?.kind === 'squad' ? [S.sel.id, ...S.group] : []);
  const sqHtml = squads
    .map((s) => {
      const m = S.snap!.villagers.filter((v) => v.squadId === s.id);
      const hp = m.length ? m.reduce((a, v) => a + Math.max(0, v.hp), 0) / m.length : 0;
      const routing = (s.routUntil ?? -1) > S.snap!.tick;
      const form = S.config!.squads.tactics.formations[s.formation ?? 'line'];
      return `<span class="sq${picked.has(s.id) ? ' on' : ''}${routing ? ' run' : ''}" data-bsq="${s.id}" title="Click to select, shift-click to add, double-click to look. Green: health. Yellow: spirit (at the bottom they run).">${escapeHtml(s.name)} <span class="muted small">${routing ? 'RUNNING' : s.state === 'fighting' || nearFoe(s) ? escapeHtml(form?.name ?? '') : answering.has(s.id) || s.order.battleId === b.id ? 'on the way' : 'staying put'}</span><span class="hb"><i style="width:${Math.round(hp * 100)}%"></i></span><span class="hb mb"><i style="width:${Math.round((s.morale ?? 1) * 100)}%"></i></span></span>`;
    })
    .join('');
  const label = b.kind === 'raid' ? `${b.label ?? 'the raid'}, heading for ${b.raid?.what ?? 'the village'}${b.raid?.at !== undefined ? ' (plundering!)' : ''}` : den ? denLabel(world, den) : b.label ?? 'the enemy';
  const running = b.foes.filter((f) => f.fleeing).length;
  const boss = b.foes.find((f) => f.boss);
  const stage = b.stage !== undefined && b.stages ? ` <span class="good">Expedition stage ${b.stage + 1} of ${b.stages}${boss ? `: the boss, ${escapeHtml(S.config!.monsters.kinds[boss.kind]?.boss ?? 'the master')}, ${Math.round((boss.hp / boss.maxHp) * 100)}% health` : ''}</span>` : '';
  const contact = squads.some((s) => s.state === 'fighting' || nearFoe(s));
  const html0 = `<b>${b.kind === 'raid' && !contact ? 'Raid:' : 'Fight with'} ${escapeHtml(label)}</b>${stage}: ${b.foes.length} of ${b.total} still standing${running ? `, ${running} running` : ''}.<br><span class="bad">Them:</span> ${escapeHtml(intentSummary(b, realm.squads, new Map(realm.squads.map((q) => [q.id, { x: q.x, y: q.y }])), S.snap!.tick))}.<br><span class="good">You:</span> ${sqHtml}${noneAnswering(world, realm, b, squads)}${pickedSq ? `<div>${formationButtons(pickedSq.formation ?? 'line')}</div><div>${stanceButtons(pickedSq)} ${moveButtons(pickedSq)}</div>` : ''}<div class="small muted">Right-click a monster: go for that one. Right-drag: move and face that way. Side hits x1.5, from behind x2; run in from 3 tiles to charge. Shift-click to command several squads.</div>`;
  const html = b.pause ? `<b>Expedition into ${escapeHtml(label)}</b>: stage ${(b.stage ?? 0) + 1} of ${b.stages ?? '?'} taken. <span class="good">The party waits for your decision.</span> <button data-later-open="1">Show the choice</button>` : html0;
  if (html === battleKey) return;
  battleKey = html;
  el.innerHTML = html;
  el.classList.remove('hidden');
}
$('battlebar').addEventListener('click', (e) => {
  if (formationClick(e)) return;
  if ((e.target as HTMLElement).closest('[data-later-open]')) {
    laterEvents.clear();
    S.popupKey = '#';
    return;
  }
  const t = (e.target as HTMLElement).closest<HTMLElement>('[data-bsq]');
  if (!t) return;
  const id = Number(t.dataset.bsq);
  if ((e as MouseEvent).shiftKey) toggleGroup(id);
  else {
    S.sel = { kind: 'squad', id };
    S.group = [];
  }
  battleKey = '';
  updateHud();
});

/** An honest line when none of your squads is in or heading for the fight, saying why. */
function noneAnswering(world: World, realm: Realm, b: DenBattle, listed: Realm['squads']): string {
  const going = listed.filter((s) => (b.raid?.answering ?? []).includes(s.id) || s.order.battleId === b.id || s.state === 'fighting');
  if (going.length) return '';
  if (b.foes.length && b.foes.every((f) => f.fleeing)) return '<span class="good">The rest are running home.</span>';
  const fit = realm.squads.filter((s) => S.snap!.villagers.some((v) => v.squadId === s.id && !v.sick && v.hp >= world.config.squads.fitHp));
  let why: string;
  if (b.kind !== 'raid') {
    const far = Math.round(Math.min(...listed.map((s) => Math.hypot(s.x - b.x, s.y - b.y))));
    why = !fit.length ? 'You have no soldiers fit to fight.' : `Your squads are not in this fight${Number.isFinite(far) ? ` (the nearest is ${far} tiles away)` : ''}. Select a squad and right-click the enemy to send it.`;
  }
  else if (!realm.squads.length) why = 'You have no soldiers. Put villagers on the Soldiers job (People or Security tab).';
  else if (!fit.length) why = 'Your soldiers are too hurt to fight.';
  else if (!fit.some((s) => s.order.kind === 'post' || s.order.kind === 'guard')) why = 'Your squads have other orders. Select one and right-click a raider, or send it back to its post.';
  else if (b.raid?.at !== undefined) why = `They are at ${b.raid.what}, too far from your squads' post for them to go on their own: select a squad and right-click a raider to send it.`;
  else why = 'The raiders are not in your land yet: your squads at their post or on Guard go out when they come near.';
  return `<span class="bad">Nobody is answering.</span> <span class="muted">${why}</span>`;
}

/** A formation button (battle bar or selection bar). */
export function formationClick(e: Event): boolean {
  if (stanceClick(e)) {
    battleKey = '';
    return true;
  }
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-formation]');
  if (!b) return false;
  setFormation(orderedSquads(), b.dataset.formation as Formation);
  battleKey = '';
  return true;
}
// Double-click a squad in the fight bar: look at it.
$('battlebar').addEventListener('dblclick', (e) => {
  const t = (e.target as HTMLElement).closest<HTMLElement>('[data-bsq]');
  const sq = t && S.snap?.realms.find((r) => r.id === S.welcome?.realmId)?.squads.find((s) => s.id === Number(t.dataset.bsq));
  if (sq) locate(sq.x, sq.y);
});

type B = World['buildings'][number];
const pctUp = (world: World, lvl: number) => Math.round((levelOutput(world, lvl) - 1) * 100);

/** "Level 2/3: +40% per worker, 0.5 coin a day". */
function levelText(world: World, b: B): string {
  const lvl = b.level ?? 1;
  const up = lvl > 1 ? `: ${S.config!.buildings[b.type]?.housingLevels ? `houses ${buildingHousing(S.config!, b)}` : `+${pctUp(world, lvl)}% per worker`}, ${levelMaintenance(world, lvl)} coin a day` : '';
  return `<span class="muted">level ${lvl}/${maxLevelOf(world, b.type)}${up}</span>`;
}

/** Clear forest tool button (needs a Woodcutter camp at the clearing level). */
function clearButton(level: number): string {
  const need = S.config!.forest!.clearLevel;
  if (level < need) return `<button data-clear-forest="1" data-short="1" title="Upgrade this camp to level ${need}: its crew can then clear forest for good, to make room for building.">Clear forest (level ${need})</button>`;
  return `<button data-clear-forest="1" title="Mark trees for clearing: cut first, and the ground stays open for building.">${clearing() ? 'Stop marking trees' : 'Clear forest'}</button>`;
}

/** Upgrade button with its cost, what the next level gives and what it costs every day (empty at the top level). */
function upgradeButton(world: World, realm: World['realms'][number], b: B): string {
  const lvl = b.level ?? 1;
  if (lvl >= maxLevelOf(world, b.type)) return '';
  const p = upgradeProblem(world, realm, b);
  const gain = `${S.config!.buildings[b.type]?.housingLevels ? `houses ${buildingHousing(S.config!, { type: b.type, level: lvl + 1 })} people` : `+${pctUp(world, lvl + 1)}% per worker`}, upkeep ${levelMaintenance(world, lvl + 1)} coin a day`;
  return `<button data-upgrade="${b.id}"${p ? ` data-short="1"` : ''} title="${escapeHtml(p ?? `Level ${lvl + 1}: ${gain}. A new level-1 building is cheaper but needs more workers and land.`)}">Upgrade to level ${lvl + 1} (${resText(upgradeCost(world, b))})</button> <span class="muted small">${escapeHtml(p ?? gain)}</span>`;
}

/** "In woods: arrows -40%, charges -60%, walking x1.5" from the ground's numbers. */
export function groundNote(g: { name: string; move: number; taken: number; rangedTaken: number; charge: number }): string {
  const pct = (m: number) => `${m < 1 ? '-' : '+'}${Math.round(Math.abs(1 - m) * 100)}%`;
  const parts: string[] = [];
  if (g.rangedTaken !== 1) parts.push(`arrows taken ${pct(g.rangedTaken)}`);
  if (g.taken !== 1) parts.push(`blows taken ${pct(g.taken)}`);
  if (g.charge !== 1) parts.push(`charges ${pct(g.charge)}`);
  if (g.move !== 1) parts.push(`marching x${g.move}`);
  return `On ${g.name.toLowerCase()}: ${parts.join(', ')}.`;
}
