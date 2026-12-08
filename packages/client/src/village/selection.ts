// Selection bar, inspector card (building, person, town hall ledger), and the live den-fight bar.
import { denLabel, threatLevel, upgradeCost, upgradeProblem, type World } from '@game/sim';
import { type Realm } from '@game/shared';
import { footprint } from '../render';
import { buildingCard, ledgerCard, personCard } from '../inspect';
import { S } from './state';
import { escapeHtml, toast, updateHud } from './hud';
import { resText } from './town';
import { ORDER_TEXT, squadPlace } from './security';
import { diploClick, hamletButtons, hamletLine, realmCard } from './diplomacy';
import { $ } from './core';
import { paintPerson } from './people';
import { send } from '../main';
import { centerOn } from './input';
import { EDGE_DIRS, edgeCard, edgeLine, openEdgeOnMap } from './edges';
import { shows } from './fog';

// ---- Selection bar ----
export const STATUS_LABEL: Record<string, string> = { damaged: 'Damaged: needs repair', working: 'Working', idle: 'Idle', noInput: 'Blocked: missing input', outputFull: 'Blocked: storage full', waiting: 'Waiting for builders', construction: 'Under construction', ok: 'OK' };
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
      if (b.realmId === realm.id && b.built && bdef?.output && bdef.workers) {
        const lvl = b.level ?? 1;
        if (lvl > 1) html += ` <span class="muted">level ${lvl} (+${Math.round((lvl - 1) * S.config!.growth.upgrade.outputPerLevel * 100)}% work)</span>`;
        if (lvl < S.config!.growth.upgrade.maxLevel) {
          const p = upgradeProblem(world, realm, b);
          html += ` <button data-upgrade="${b.id}"${p ? ` data-short="1" title="${escapeHtml(p)}"` : ''}>Upgrade to level ${lvl + 1} (${resText(upgradeCost(world, b))})</button>${p ? ` <span class="muted small">${escapeHtml(p)}</span>` : ''}`;
        }
      }
    }
  } else if (S.sel?.kind === 'squad') {
    const sq = realm.squads.find((s) => s.id === S.sel!.id);
    if (sq) html = `<b>${sq.name}</b> ${S.snap!.villagers.filter((v) => v.squadId === sq.id).length} soldiers, ${sq.state === 'fighting' ? '<span class="bad">fighting</span>' : ORDER_TEXT[sq.order.kind]}, ${squadPlace(world, realm, sq)}. <span class="muted">Right-click the map to move; right-click a den to attack. Orders in the Security tab.</span>`;
  } else if (S.sel?.kind === 'den') {
    const d = S.snap!.dens.find((x) => x.id === S.sel!.id);
    if (d) html = `<b>${escapeHtml(denLabel(world, d))}</b> threat ${threatLevel(world, d)}. <span class="muted">Details in the Soldiers tab. Select a squad, then right-click the den to attack.</span>`;
  }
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
      const housing = S.snap!.buildings.filter((x) => x.realmId === realm.id && x.built).reduce((n, x) => n + (S.config!.buildings[x.type]?.housing ?? 0), 0);
      html = ledgerCard(S.snap!, S.config!, realm, people, housing, ledgerSort);
    } else if (b) {
      let up = '';
      const bdef = S.config!.buildings[b.type];
      if (b.realmId === realm.id && b.built && bdef?.output && bdef.workers && (b.level ?? 1) < S.config!.growth.upgrade.maxLevel) {
        const p = upgradeProblem(world, realm, b);
        up = `<button data-upgrade="${b.id}"${p ? ` data-short="1" title="${escapeHtml(p)}"` : ''}>Upgrade to level ${(b.level ?? 1) + 1} (${resText(upgradeCost(world, b))})</button>${p ? ` <span class="muted small">${escapeHtml(p)}</span>` : ''}`;
      }
      if (b.realmId === realm.id && b.type !== 'hut') up += ` <button data-demolish="${b.id}" title="${b.type === 'road' ? 'Remove this road tile.' : 'Pull it down for good. Nothing is paid back.'}">${b.type === 'road' ? 'Remove road' : 'Pull down'}</button>`;
      html = buildingCard(world, S.snap!, S.config!, realm, b, up);
    }
  } else if (S.sel?.kind === 'edge') {
    html = edgeCard(EDGE_DIRS[S.sel.id]!);
  } else if (S.sel?.kind === 'villager') {
    const v = S.snap!.villagers.find((x) => x.id === S.sel!.id);
    const pop = S.snap!.villagers.filter((x) => x.realmId === realm.id).length;
    const housing = S.snap!.buildings.filter((x) => x.realmId === realm.id && x.built).reduce((n, x) => n + (S.config!.buildings[x.type]?.housing ?? 0), 0);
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
  const em = t.closest<HTMLButtonElement>('button[data-edge-map]');
  if (em) return openEdgeOnMap(Number(em.dataset.edgeMap));
  if (t.closest('[data-ins-close]')) {
    S.sel = null;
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
  const den = S.snap!.dens.find((d) => d.id === b.denId);
  const squads = realm.squads.filter((s) => Math.hypot(s.x - b.x, s.y - b.y) <= 9 || (s.order.kind === 'attack' && s.order.denId === b.denId));
  const sqHtml = squads
    .map((s) => {
      const m = S.snap!.villagers.filter((v) => v.squadId === s.id);
      const hp = m.length ? m.reduce((a, v) => a + Math.max(0, v.hp), 0) / m.length : 0;
      return `<span class="sq${S.sel?.kind === 'squad' && S.sel.id === s.id ? ' on' : ''}" data-bsq="${s.id}" title="Select ${escapeHtml(s.name)}, then right-click on the map to move it">${escapeHtml(s.name)}<span class="hb"><i style="width:${Math.round(hp * 100)}%"></i></span></span>`;
    })
    .join('');
  const html = `<b>Fight at ${escapeHtml(den ? denLabel(world, den) : 'the den')}</b>: ${b.foes.length} of ${b.total} still standing.<br>${sqHtml || '<span class="muted">None of your squads are there.</span>'}<div class="small muted">Click a squad, then right-click the map to move it. Pull back the wounded, gang up on one monster at a time.</div>`;
  if (html === battleKey) return;
  battleKey = html;
  el.innerHTML = html;
  el.classList.remove('hidden');
}
$('battlebar').addEventListener('click', (e) => {
  const t = (e.target as HTMLElement).closest<HTMLElement>('[data-bsq]');
  if (!t) return;
  S.sel = { kind: 'squad', id: Number(t.dataset.bsq) };
  battleKey = '';
  updateHud();
});
