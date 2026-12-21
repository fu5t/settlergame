// Camera, mouse and keyboard input, hover tooltips, roads by drag, speed keys.
import { pingOrder } from '../orderFx';
import { along } from '../render';
import { centerCam, iso, screenToTile } from '../iso';
import { type Den, type Hamlet, type Squad, type SquadOrderCommand } from '@game/shared';
import { dangerAt, pickDanger } from './dangers';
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
import { engageFoe, foeUnder, formationKey, moveSquads, orderedSquads, toggleGroup } from './tactics';
import { shows } from './fog';
import { clearDown, clearing, clearMove, clearUp, setClearing } from './woods';
import { beastKey, beastLine, beastUnder, huntBeast } from './beasts';
import { EDGE_DIRS, edgeAt } from './edges';
import { closeNeighbour, isNeighbourOpen } from './neighbour';
import { closeArmoury, isArmouryOpen, openArmoury } from './armoury';
import { closeExpedition, isExpeditionOpen } from './expedition';
import { closeCamp, isCampOpen } from './camp';
import { closeResearch, isResearchOpen, openResearch } from './researchWeb';
import { closeTrade, isTradeOpen, openTrade } from './tradePopup';

// ---- Camera and input ----
// The canvas has one pixel per device pixel (Windows display scaling 125%/150% included): otherwise the browser
// stretches it and pixel art gets uneven, one- or two-pixel-wide pixels.
const dpr = (): number => window.devicePixelRatio || 1;
function resize() {
  const view = $('view');
  const d = dpr();
  canvas.style.width = `${view.clientWidth}px`;
  canvas.style.height = `${view.clientHeight}px`;
  canvas.width = Math.round(view.clientWidth * d);
  canvas.height = Math.round(view.clientHeight * d);
}
/** A mouse position in canvas pixels. */
function local(clientX: number, clientY: number): [number, number] {
  const rect = canvas.getBoundingClientRect();
  return [(clientX - rect.left) * (canvas.width / (rect.width || 1)), (clientY - rect.top) * (canvas.height / (rect.height || 1))];
}
window.addEventListener('resize', resize);
new ResizeObserver(resize).observe($('view'));
resize();
export function centerOnHut() {
  const realm = myRealm();
  const hut = S.snap?.buildings.find((b) => b.id === realm?.hutId);
  if (!hut) return;
  cam.zoom = 4;
  centerCam(cam, canvas.width, canvas.height, hut.x, hut.y);
}
export function centerOn(x: number, y: number) {
  cam.zoom = Math.max(cam.zoom, 4);
  centerCam(cam, canvas.width, canvas.height, x, y);
}
function tileAt(clientX: number, clientY: number) {
  const t = screenToTile(cam, ...local(clientX, clientY));
  return { x: Math.round(t.x), y: Math.round(t.y) };
}
/** Where a squad is drawn right now (it may be between tiles). */
function squadNow(sq: Squad): { x: number; y: number } {
  if (sq.state !== 'marching' || !S.snap || !S.config) return sq;
  const since = Math.min(((performance.now() - S.snapAt) / 1000) * S.config.time.ticksPerSecond * S.snap.speed, 40);
  return along(sq.x, sq.y, sq.path, sq.moveTicks, since, S.config.squads.ticksPerTile);
}
/** What is under the mouse: one of your squads, a den you know, or a building. */
function thingAt(t: { x: number; y: number }, exact?: { x: number; y: number }): { kind: 'building' | 'squad' | 'den' | 'hamlet' | 'villager' | 'beast'; id: number } | null {
  const realm = myRealm();
  if (!S.snap || !realm) return null;
  const sq = realm.squads.find((s) => {
    const at = squadNow(s);
    return Math.abs(at.x - t.x) <= 0.6 && Math.abs(at.y - t.y) <= 0.6;
  });
  if (sq) return { kind: 'squad', id: sq.id };
  // A den creature out in the open (those at home are picked with their den).
  const wv = worldView();
  const beast = exact && wv ? beastUnder(wv, exact, true) : null;
  if (beast) return { kind: 'beast', id: beastKey(beast.den.id, beast.occ.id) };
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
      // Compare on the screen: a person stands upright above their tile, about 6 px tall to the middle.
      const p = iso(at.x, at.y);
      const m = iso(exact.x - 0.5, exact.y - 0.5);
      const d = Math.hypot((p.x - m.x) / 16, (p.y - 6 - m.y) / 8);
      if (d < 0.55 && (!best || d < best.d)) best = { id: v.id, d };
    }
    if (best) return { kind: 'villager', id: best.id };
  }
  // A building stands up off its plot, so clicking just above it (the tile behind it) picks it too.
  const tall = S.snap.buildings.find((x) => x.type !== 'road' && covers(x, t.x + 1, t.y + 1) && shows(x) !== 'hidden');
  if (tall) return { kind: 'building', id: tall.id };
  const road = S.snap.buildings.find((x) => x.type === 'road' && x.x === t.x && x.y === t.y && shows(x) !== 'hidden');
  if (road) return { kind: 'building', id: road.id };
  return null;
}
/** The exact (fractional) tile position under the mouse. */
function exactAt(clientX: number, clientY: number): { x: number; y: number } {
  // Tile t spans t .. t+1 here (as on the old square map), so floor() of it is the tile.
  const t = screenToTile(cam, ...local(clientX, clientY));
  return { x: t.x + 0.5, y: t.y + 0.5 };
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
  // Right button with squads selected: click to order, drag to place them in a line facing the way you drag.
  if (e.button === 2 && !S.placing && !S.orderMode && orderedSquads().length) {
    S.rdrag = { start: tileAt(e.clientX, e.clientY), cur: exactAt(e.clientX, e.clientY), moved: false };
    return;
  }
  if (e.button !== 0) return;
  if (clearing() && !S.placing) {
    clearDown(tileAt(e.clientX, e.clientY));
    return;
  }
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
    const dx = (e.clientX - drag.x) * dpr();
    const dy = (e.clientY - drag.y) * dpr();
    if (Math.abs(dx) + Math.abs(dy) > 4 * dpr()) drag.moved = true;
    if (drag.moved) {
      cam.x = drag.camX - dx / cam.zoom;
      cam.y = drag.camY - dy / cam.zoom;
    }
  }
  if (S.rdrag) {
    S.rdrag.cur = exactAt(e.clientX, e.clientY);
    if (Math.hypot(S.rdrag.cur.x - (S.rdrag.start.x + 0.5), S.rdrag.cur.y - (S.rdrag.start.y + 0.5)) > 1) S.rdrag.moved = true;
  }
  if (e.target === canvas) S.hover = tileAt(e.clientX, e.clientY);
  if (S.roadDrag && S.hover) addRoadTile(S.hover);
  if (S.hover && clearing()) clearMove(S.hover);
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
  const hoverBeast = world ? beastUnder(world, exactAt(e.clientX, e.clientY), true) : null;
  const thing = hoverBeast ? { kind: 'beast' as const, id: beastKey(hoverBeast.den.id, hoverBeast.occ.id) } : thingAt(S.hover);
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
  } else if (thing?.kind === 'beast' && world) {
    html = beastLine(world, thing.id);
  } else if (thing?.kind === 'den' && world) {
    const d = S.snap!.dens.find((x) => x.id === thing.id)!;
    html = `<b class="bad">${escapeHtml(denName(world, d))}</b><br>Threat ${threatLevel(world, d)}. Click for details.`;
  } else {
    const b = (S.snap?.battles ?? []).find((x) => x.kind === 'raid' && x.foes.some((f) => Math.round(f.x) === S.hover!.x && Math.round(f.y) === S.hover!.y));
    const den = b && S.snap?.dens.find((d) => d.id === b.denId);
    if (b && den && world) html = `<b class="bad">${escapeHtml(monstersName(world, den))}</b><br>Raiders from ${escapeHtml(denLabel(world, den))}.`;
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
  canvas.style.cursor = S.placing || S.orderMode || clearing() ? 'crosshair' : 'grab';
  if (e.button === 2 && S.rdrag) {
    const d = S.rdrag;
    S.rdrag = null;
    if (d.moved) moveSquads(d.start, Math.atan2(d.cur.y - (d.start.y + 0.5), d.cur.x - (d.start.x + 0.5)), e.shiftKey);
    else rightClickOrder(d.start, d.cur, e.shiftKey);
    S.securityKey = '';
    return updateHud();
  }
  if (e.button === 0 && clearing() && !S.placing) {
    const r = clearUp();
    if (r && S.welcome) send({ type: 'MarkClear', realmId: S.welcome.realmId, ...r }, (ok, error) => { if (!ok && error) toast(error); });
    return;
  }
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
    pingOrder(t.x, t.y);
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
  const dg = dangerAt(t);
  if (dg) {
    pickDanger(S.dangerKey === dg.key ? null : dg.key);
    return updateHud();
  }
  const picked = thingAt(t, exactAt(e.clientX, e.clientY));
  // Shift-click squads to command several at once.
  if (e.shiftKey && picked?.kind === 'squad') {
    toggleGroup(picked.id);
    S.securityKey = '';
    return updateHud();
  }
  S.group = [];
  // Past the edge of the map: the neighbouring land.
  const edge = edgeAt(t);
  S.sel = edge ? { kind: 'edge', id: EDGE_DIRS.indexOf(edge) } : picked;
  // Your Watchtower or Barracks opens the armoury (gear, loadouts, ranks).
  const selB = S.sel?.kind === 'building' ? S.snap?.buildings.find((x) => x.id === S.sel!.id) : undefined;
  if (selB && selB.built && selB.realmId === S.welcome.realmId && (selB.type === 'watchtower' || selB.type === 'barracks')) openArmoury();
  // Your School opens the research web.
  if (selB && selB.built && selB.realmId === S.welcome.realmId && selB.type === 'school') openResearch();
  // Your Market opens the Trade pop-up.
  if (selB && selB.built && selB.realmId === S.welcome.realmId && selB.type === 'market') openTrade();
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
  // Squad orders are given when the right button comes up (so a right-drag can set the facing).
});
/** Right-clicking another village: the first click asks, a second within a few seconds declares war and marches. */
let warAsk: { realmId: number; until: number } | null = null;
/** Right-click with squads selected: a monster in a fight (go for that one), a den, a neighbour village, or a place to move to. */
function rightClickOrder(t: { x: number; y: number }, exact: { x: number; y: number }, queue = false): void {
  if (!S.welcome) return;
  const ids = orderedSquads();
  if (!ids.length) return;
  const foe = foeUnder(exact);
  if (foe !== null) return engageFoe(foe);
  // A den creature out in the open: hunt it down.
  const wv = worldView();
  const beast = wv ? beastUnder(wv, exact, true) : null;
  if (beast) return huntBeast(beast.den, beast.occ, ids, S.welcome.realmId);
  const order = (o: SquadOrderCommand['order']) => {
    pingOrder(exact.x, exact.y, o.kind === 'attack');
    for (const id of ids) send({ type: 'SquadOrder', realmId: S.welcome!.realmId, squadId: id, order: o });
  };
  const den = denAt(t);
  if (den) return order({ kind: 'attack', denId: den.id });
  const h = hamletAt(t);
  if (h && h.status !== 'yours') return order({ kind: 'attack', hamletId: h.id });
  // Another village's building: march on it (at war), or declare war first (asks once).
  const me = S.snap?.realms.find((r) => r.id === S.welcome!.realmId);
  const eb = S.snap?.buildings.find((x) => x.type !== 'road' && x.realmId !== S.welcome!.realmId && covers(x, t.x, t.y));
  if (eb) {
    const them = S.snap?.realms.find((r) => r.id === eb.realmId);
    if (me?.wars?.some((w) => w.with === eb.realmId)) return order({ kind: 'attack', targetRealm: eb.realmId, ...(eb.id !== them?.hutId && eb.built ? { buildingId: eb.id } : {}) });
    if (me?.allies?.includes(eb.realmId)) {
      toast(`${them?.name ?? 'They'} are your allies. Break the alliance in the Diplomacy tab (D) before you attack them.`);
      return;
    }
    if (warAsk && warAsk.realmId === eb.realmId && performance.now() < warAsk.until) {
      warAsk = null;
      send({ type: 'Alliance', realmId: S.welcome.realmId, to: eb.realmId, action: 'war' });
      return order({ kind: 'attack', targetRealm: eb.realmId });
    }
    warAsk = { realmId: eb.realmId, until: performance.now() + 4000 };
    toast(`You are at peace with ${them?.name ?? 'that village'}. Right-click it again to declare war and march on it.`);
    return;
  }
  moveSquads(t, undefined, queue);
}
function zoomAt(mx: number, my: number, dir: number) {
    const before = { x: mx / cam.zoom + cam.x, y: my / cam.zoom + cam.y };
    // Even zoom steps only: people are drawn at half the map's pixel size, so 2, 4 and 6 keep every one of
    // their pixels whole and the same size as the buildings'.
    cam.zoom = Math.min(6, Math.max(2, cam.zoom + dir * 2));
    cam.x = before.x - mx / cam.zoom;
    cam.y = before.y - my / cam.zoom;
}
document.getElementById('vzoom')?.addEventListener('click', (e) => {
  const d = Number((e.target as HTMLElement).closest<HTMLElement>('[data-z]')?.dataset.z);
  if (d) zoomAt(canvas.width / 2, canvas.height / 2, d);
});
canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    const [mx, my] = local(e.clientX, e.clientY);
    zoomAt(mx, my, e.deltaY < 0 ? 1 : -1);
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
  if (!grandView.visible && formationKey(e)) return;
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
    if (isCampOpen()) return closeCamp();
    if (isExpeditionOpen()) return closeExpedition();
    if (isTradeOpen()) return closeTrade();
    if (isResearchOpen()) return closeResearch();
    if (isNeighbourOpen()) return closeNeighbour();
    S.placing = null;
    S.orderMode = null;
    if (clearing()) {
      setClearing(false);
      S.inspectKey = '';
    }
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
