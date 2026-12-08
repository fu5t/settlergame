// Camera, mouse and keyboard input, hover tooltips, roads by drag, speed keys.
import { along, TILE } from '../render';
import { type Den, type Hamlet, type Squad } from '@game/shared';
import { covers, denLabel, denName, monstersName, placementProblem, threatLevel } from '@game/sim';
import { TAB_INFO, TABS } from '../ui';
import { S } from './state';
import { $, cam, canvas, conn, freshBuild, speed } from './core';
import { creative, grandView, myRealm, send, toggleMap, worldView } from '../main';
import { chatInput, escapeHtml, toast, updateHud, updateSpeedButtons } from './hud';
import { STATUS_LABEL } from './selection';
import { ORDER_TEXT } from './security';
import { laterEvents } from './events';
import { openTab } from './tabs';
import { shows } from './fog';
import { EDGE_DIRS, edgeAt } from './edges';
import { closeArmoury, isArmouryOpen, openArmoury } from './armoury';

// ---- Camera and input ----
function resize() {
  const view = $('view');
  canvas.width = view.clientWidth;
  canvas.height = view.clientHeight;
}
window.addEventListener('resize', resize);
new ResizeObserver(resize).observe($('view'));
resize();
export function centerOnHut() {
  const realm = myRealm();
  const hut = S.snap?.buildings.find((b) => b.id === realm?.hutId);
  if (!hut) return;
  cam.zoom = 3;
  cam.x = hut.x * TILE + 8 - canvas.width / 2 / cam.zoom;
  cam.y = hut.y * TILE + 8 - canvas.height / 2 / cam.zoom;
}
export function centerOn(x: number, y: number) {
  cam.zoom = Math.max(cam.zoom, 3);
  cam.x = x * TILE + 8 - canvas.width / 2 / cam.zoom;
  cam.y = y * TILE + 8 - canvas.height / 2 / cam.zoom;
}
function tileAt(clientX: number, clientY: number) {
  const rect = canvas.getBoundingClientRect();
  return { x: Math.floor(((clientX - rect.left) / cam.zoom + cam.x) / TILE), y: Math.floor(((clientY - rect.top) / cam.zoom + cam.y) / TILE) };
}
/** Where a squad is drawn right now (it may be between tiles). */
function squadNow(sq: Squad): { x: number; y: number } {
  if (sq.state !== 'marching' || !S.snap || !S.config) return sq;
  const since = Math.min(((performance.now() - S.snapAt) / 1000) * S.config.time.ticksPerSecond * S.snap.speed, 40);
  return along(sq.x, sq.y, sq.path, sq.moveTicks, since, S.config.squads.ticksPerTile);
}
/** What is under the mouse: one of your squads, a den you know, or a building. */
function thingAt(t: { x: number; y: number }, exact?: { x: number; y: number }): { kind: 'building' | 'squad' | 'den' | 'hamlet' | 'villager'; id: number } | null {
  const realm = myRealm();
  if (!S.snap || !realm) return null;
  const sq = realm.squads.find((s) => {
    const at = squadNow(s);
    return Math.abs(at.x - t.x) <= 0.6 && Math.abs(at.y - t.y) <= 0.6;
  });
  if (sq) return { kind: 'squad', id: sq.id };
  const den = denAt(t);
  if (den) return { kind: 'den', id: den.id };
  const h = hamletAt(t);
  if (h) return { kind: 'hamlet', id: h.id };
  // Other villages' buildings hidden in the fog cannot be picked.
  const b = S.snap.buildings.find((x) => x.type !== 'road' && covers(x, t.x, t.y) && shows(x) !== 'hidden');
  if (b) return { kind: 'building', id: b.id };
  // One of your people (not soldiers: those are picked as a squad).
  if (exact && S.config) {
    const since = Math.min(((performance.now() - S.snapAt) / 1000) * S.config.time.ticksPerSecond * S.snap.speed, 40);
    let best: { id: number; d: number } | null = null;
    for (const v of S.snap.villagers) {
      if (v.realmId !== S.welcome!.realmId || v.squadId !== null) continue;
      const at = along(v.x, v.y, v.path, v.mt, since, v.tpt ?? S.config.villager.ticksPerTile);
      const d = Math.hypot(at.x + 0.5 - exact.x, at.y + 0.4 - exact.y);
      if (d < 0.55 && (!best || d < best.d)) best = { id: v.id, d };
    }
    if (best) return { kind: 'villager', id: best.id };
  }
  const road = S.snap.buildings.find((x) => x.type === 'road' && x.x === t.x && x.y === t.y && shows(x) !== 'hidden');
  if (road) return { kind: 'building', id: road.id };
  return null;
}
/** The exact (fractional) tile position under the mouse. */
function exactAt(clientX: number, clientY: number): { x: number; y: number } {
  const rect = canvas.getBoundingClientRect();
  return { x: ((clientX - rect.left) / cam.zoom + cam.x) / TILE, y: ((clientY - rect.top) / cam.zoom + cam.y) / TILE };
}
function hamletAt(t: { x: number; y: number }): Hamlet | undefined {
  return myRealm()?.hamlets?.find((h) => Math.abs(h.x - t.x) <= 1 && t.y - h.y >= -1 && t.y - h.y <= 1);
}
function visitorAt(t: { x: number; y: number }) {
  return S.snap?.visitors?.find((v) => v.realmId === S.welcome?.realmId && !v.leaving && Math.abs(v.x - t.x) <= 1 && Math.abs(v.y - t.y) <= 0);
}
function denAt(t: { x: number; y: number }): Den | undefined {
  return S.snap?.dens.find((d) => d.discoveredBy.includes(S.welcome!.realmId) && Math.abs(d.x - t.x) <= 1 && Math.abs(d.y - t.y) <= 1);
}
let drag: { x: number; y: number; camX: number; camY: number; moved: boolean } | null = null;
/** A road being dragged out: the tiles it will cover. */
function addRoadTile(t: { x: number; y: number }): void {
  if (!S.roadDrag) return;
  const last = S.roadDrag.tiles[S.roadDrag.tiles.length - 1];
  if (last && last.x === t.x && last.y === t.y) return;
  // Fill the gap with straight steps (across, then down), so fast drags leave no holes.
  let x = last ? last.x : t.x;
  let y = last ? last.y : t.y;
  const push = () => {
    if (!S.roadDrag!.tiles.some((q) => q.x === x && q.y === y)) S.roadDrag!.tiles.push({ x, y });
  };
  if (!last) push();
  while (x !== t.x) {
    x += Math.sign(t.x - x);
    push();
  }
  while (y !== t.y) {
    y += Math.sign(t.y - y);
    push();
  }
}
canvas.addEventListener('mousedown', (e) => {
  if (e.button !== 0) return;
  if (S.placing === 'road') {
    S.roadDrag = { tiles: [] };
    addRoadTile(tileAt(e.clientX, e.clientY));
    return;
  }
  drag = { x: e.clientX, y: e.clientY, camX: cam.x, camY: cam.y, moved: false };
  canvas.style.cursor = 'grabbing';
});
window.addEventListener('mousemove', (e) => {
  if (drag) {
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
    if (drag.moved) {
      cam.x = drag.camX - dx / cam.zoom;
      cam.y = drag.camY - dy / cam.zoom;
    }
  }
  if (e.target === canvas) S.hover = tileAt(e.clientX, e.clientY);
  if (S.roadDrag && S.hover) addRoadTile(S.hover);
  showTip(e);
});
const tip = $('tip');
function showTip(e: MouseEvent) {
  if (e.target !== canvas || !S.hover || drag?.moved || S.placing || S.orderMode) {
    tip.classList.add('hidden');
    return;
  }
  const world = worldView();
  const realm = myRealm();
  const thing = thingAt(S.hover);
  let html = '';
  const vis = visitorAt(S.hover);
  if (vis) {
    html = vis.kind === 'merchant' ? '<b>A wandering merchant</b><br>He waits at your hut. Click him to see his offer.' : '<b>A trader\'s cart</b><br>In town for the market today: buy and sell in the Economy tab.';
  } else if (thing?.kind === 'building') {
    const b = S.snap!.buildings.find((x) => x.id === thing.id)!;
    const owner = S.snap!.realms.find((r) => r.id === b.realmId);
    const mine = b.realmId === S.welcome?.realmId;
    if (shows(b) === 'known') html = `<b>${escapeHtml(S.config?.buildings[b.type]?.name ?? b.type)}</b> <span class="muted">(${escapeHtml(owner?.name ?? '?')})</span><br><span class="muted">Out of sight: you only know it is there. Click to see what you know of ${escapeHtml(owner?.name ?? 'them')}.</span>`;
    else html = `<b>${escapeHtml(S.config?.buildings[b.type]?.name ?? b.type)}</b>${mine ? '' : ` <span class="muted">(${escapeHtml(owner?.name ?? '?')})</span>`}<br>${b.damaged ? STATUS_LABEL.damaged : (STATUS_LABEL[b.status] ?? b.status)}${mine && b.statusReason ? `<br><span class="muted">${escapeHtml(b.statusReason)}</span>` : ''}`;
  } else if (thing?.kind === 'squad' && realm) {
    const sq = realm.squads.find((s) => s.id === thing.id)!;
    html = `<b>${sq.name}</b><br>${ORDER_TEXT[sq.order.kind]}. Click to select.`;
  } else if (thing?.kind === 'den' && world) {
    const d = S.snap!.dens.find((x) => x.id === thing.id)!;
    html = `<b class="bad">${escapeHtml(denName(world, d))}</b><br>Threat ${threatLevel(world, d)}. Click for details.`;
  } else {
    const m = S.snap?.monsters.find((x) => Math.round(x.x) === S.hover!.x && Math.round(x.y) === S.hover!.y);
    const den = m && S.snap?.dens.find((d) => d.id === m.denId);
    if (m && den && world) html = `<b class="bad">${escapeHtml(monstersName(world, den))}</b><br>Raiders from ${escapeHtml(denLabel(world, den))}.`;
  }
  if (!html) {
    tip.classList.add('hidden');
    return;
  }
  tip.innerHTML = html;
  tip.style.left = `${e.clientX + 14}px`;
  tip.style.top = `${e.clientY + 14}px`;
  tip.classList.remove('hidden');
}
window.addEventListener('mouseup', (e) => {
  canvas.style.cursor = S.placing || S.orderMode ? 'crosshair' : 'grab';
  if (S.roadDrag) {
    const tiles = S.roadDrag.tiles;
    S.roadDrag = null;
    const world = worldView();
    const realm = myRealm();
    let laid = 0;
    let why = '';
    for (const t of tiles) {
      const problem = world && realm ? placementProblem(world, realm, 'road', t.x, t.y) : null;
      if (problem) {
        why ||= problem;
        continue;
      }
      send({ type: 'PlaceBuilding', realmId: S.welcome!.realmId, building: 'road', x: t.x, y: t.y });
      laid++;
    }
    if (!laid && why) toast(why);
    if (!e.shiftKey) S.placing = null;
    S.buildKey = '';
    updateHud();
    return;
  }
  const wasClick = drag && !drag.moved && e.target === canvas && e.button === 0;
  drag = null;
  if (!wasClick || !S.welcome) return;
  const t = tileAt(e.clientX, e.clientY);
  const world = worldView();
  const realm = myRealm();
  if (S.orderMode && S.sel?.kind === 'squad') {
    send({ type: 'SquadOrder', realmId: S.welcome.realmId, squadId: S.sel.id, order: { kind: S.orderMode, x: t.x, y: t.y } });
    if (!e.shiftKey) S.orderMode = null;
    S.securityKey = '';
    return updateHud();
  }
  if (S.placing) {
    if (world && realm) {
      const problem = placementProblem(world, realm, S.placing, t.x, t.y);
      if (problem) return toast(problem);
    }
    send({ type: 'PlaceBuilding', realmId: S.welcome.realmId, building: S.placing, x: t.x, y: t.y });
    freshBuild.delete(S.placing);
    if (!e.shiftKey) S.placing = null;
    S.buildKey = '';
    return updateHud();
  }
  // The merchant at the hut: clicking him brings his offer back up.
  const vis = visitorAt(t);
  if (vis && vis.eventUid !== null) {
    laterEvents.delete(vis.eventUid);
    S.popupKey = '#';
    return updateHud();
  }
  // Past the edge of the map: the neighbouring land.
  const edge = edgeAt(t);
  S.sel = edge ? { kind: 'edge', id: EDGE_DIRS.indexOf(edge) } : thingAt(t, exactAt(e.clientX, e.clientY));
  // Your Watchtower or Barracks opens the armoury (gear, loadouts, ranks).
  const selB = S.sel?.kind === 'building' ? S.snap?.buildings.find((x) => x.id === S.sel!.id) : undefined;
  if (selB && selB.built && selB.realmId === S.welcome.realmId && (selB.type === 'watchtower' || selB.type === 'barracks')) openArmoury();
  if (S.sel?.kind === 'hamlet' && S.tab !== 'diplo' && S.tab !== 'security') openTab('diplo');
  else if (S.sel && S.sel.kind !== 'building' && S.sel.kind !== 'villager' && S.sel.kind !== 'hamlet' && S.sel.kind !== 'edge' && S.tab !== 'security') openTab('security');
  S.securityKey = '';
  updateHud();
});
canvas.addEventListener('mouseleave', () => {
  S.hover = null;
  tip.classList.add('hidden');
});
canvas.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  if (S.placing || S.orderMode) {
    S.placing = null;
    S.orderMode = null;
    S.buildKey = '';
    return updateHud();
  }
  // With a squad selected: right-click a den to attack it, anywhere else to move there.
  if (S.sel?.kind === 'squad' && S.welcome) {
    const t = tileAt(e.clientX, e.clientY);
    const den = denAt(t);
    const h = hamletAt(t);
    // An enemy village's building (at war): march on it.
    const me = S.snap?.realms.find((r) => r.id === S.welcome!.realmId);
    const eb = S.snap?.buildings.find((x) => x.type !== 'road' && x.realmId !== S.welcome!.realmId && covers(x, t.x, t.y) && me?.wars?.some((w) => w.with === x.realmId));
    send({ type: 'SquadOrder', realmId: S.welcome.realmId, squadId: S.sel.id, order: eb ? { kind: 'attack', targetRealm: eb.realmId } : den ? { kind: 'attack', denId: den.id } : h && h.status !== 'yours' ? { kind: 'attack', hamletId: h.id } : { kind: 'move', x: t.x, y: t.y } });
    S.securityKey = '';
  }
});
canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const before = { x: mx / cam.zoom + cam.x, y: my / cam.zoom + cam.y };
    cam.zoom = Math.min(6, Math.max(1, cam.zoom + (e.deltaY < 0 ? 1 : -1)));
    cam.x = before.x - mx / cam.zoom;
    cam.y = before.y - my / cam.zoom;
  },
  { passive: false },
);
export const keys = new Set<string>();
let lastSpeed = 1;
function setSpeed(s: number) {
  if (!S.welcome?.isHost) return toast('Only the host (the first player to join this world) can change the speed.');
  const id = speed.click(s, performance.now());
  updateSpeedButtons();
  conn.send({ t: 'setSpeed', speed: s, id });
}
window.addEventListener('keydown', (e) => {
  if (e.key === 'F9' && creative.enabled) {
    e.preventDefault();
    return creative.toggle();
  }
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || !S.welcome) return;
  const k = e.key.toLowerCase();
  if (k === 'm' && !e.ctrlKey && !e.metaKey) return toggleMap();
  if (grandView.visible) {
    if (e.key === ' ') {
      e.preventDefault();
      const now = speed.displayed();
      if (now > 0) lastSpeed = now;
      setSpeed(now > 0 ? 0 : lastSpeed);
    } else if (k === '1' || k === '2' || k === '3') setSpeed({ '1': 1, '2': 2, '3': 4 }[k]);
    else if (grandView.key(e)) e.preventDefault();
    return;
  }
  keys.add(k);
  if (e.key === 'Escape') {
    if (isArmouryOpen()) return closeArmoury();
    S.placing = null;
    S.orderMode = null;
    if (!$('modal').classList.contains('hidden')) $('modal').classList.add('hidden');
    S.buildKey = '';
    if (S.sel) {
      S.sel = null;
      $("inspect").classList.add("hidden");
    }
    updateHud();
    return;
  }
  if (e.key === 'Enter') {
    e.preventDefault();
    chatInput.focus();
    return;
  }
  if (k === 'h') centerOnHut();
  if (e.key === ' ') {
    e.preventDefault();
    const now = speed.displayed();
    if (now > 0) lastSpeed = now;
    setSpeed(now > 0 ? 0 : lastSpeed);
  }
  // 1, 2, 3: normal, double and four times speed.
  if (k === '1' || k === '2' || k === '3') setSpeed({ '1': 1, '2': 2, '3': 4 }[k]);
  const t = TABS.find((x) => TAB_INFO[x].key === k);
  if (t && !e.ctrlKey && !e.metaKey) openTab(t);
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
