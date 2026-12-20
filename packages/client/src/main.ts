// The browser client entry point: connects, joins, routes server messages, and runs the frame loop.
// The server is the boss: everything here is display plus requests.
// The village view's panels and input live in ./village/ (see CLAUDE.md for the map).
import { chooseName, choosePeople, chosenPeople, gameLink, rememberGame, showHub } from './hub';
import { hasLocalSave, resetLocal } from './connection';
import { GrandView } from './grand/view';
import { adminKey, CreativePanel } from './creative';
import { campSpot, defaultConfig, type GameConfig, placementProblem, type World } from '@game/sim';
import { type ClientCommand, type Den, type GameInfo, type Realm, type ServerMessage, type Snapshot, Terrain } from '@game/shared';
import { laneCostOf } from './laneRoute';
import { along, drawWorld, type Ghost, paintTerrain, RESOURCE_COLORS, setEra, setPeopleLooks } from './render';
import { preloadPeople } from './peopleArt';
import { musicOn, play, setMusic, setSound, soundOn, unlockSound } from './sound';
import { S } from './village/state';
import { isVisitOpen, onVisitMessage, visitFrame } from './village/visit';
import { $, cam, conn, ctx, gameId, inviteCode, speed, standalone, store, terrainFor, tokenKey } from './village/core';
import { addChat, colorOf, escapeHtml, speedControls, toast, updateHud, updateSpeedButtons } from './village/hud';
import { newLogLines, tabControls } from './village/tabs';
import { checkWinterPopup } from './village/winter';
import { policyControls } from './village/people';
import { centerOnHut, keys } from './village/input';
import { focusOf } from './village/selection';
import { facingDragView } from './village/tactics';
import { drawDaylight, drawWeather } from './village/sky';
import { dangerFocus } from './village/dangers';
import { fogCanvas, sees, shows, updateFog } from './village/fog';
import { drawEdges, drawEdgeLines } from './village/edges';
import { drawWoods, resetWoods, woodsFrame, woodsFromSnapshot } from './village/woods';
import './pixelui/theme';

if (!gameId) {
  $('join').classList.add('hidden');
  showHub({ standalone, hasLocalSave: hasLocalSave(), resetLocal });
}
export const grandView = new GrandView({
  send: (id, cmd) => conn.send({ t: 'gcmd', id, cmd }),
  toVillage: () => toggleMap(false),
});
/** Switch between the village and the world map (M). */
/** The map button and M cycle: village, then your kingdom, then the whole world, then back. */
export function toggleMap(show?: boolean) {
  if (show === undefined) {
    if (!grandView.visible) return grandView.showScope('kingdom');
    if (grandView.scope === 'kingdom') return grandView.showScope('world');
    show = false;
  }
  if (show) grandView.showScope('kingdom');
  else {
    grandView.hide();
    window.dispatchEvent(new Event('resize'));
  }
}
// ---- Joining ----
const joinStatus = $('join-status');
conn.onStatus((s) => {
  if (s === 'open') {
    joinStatus.textContent = standalone ? 'Single-player in your browser, with two computer neighbours.' : 'Connected to the server.';
    const saved = store?.getItem(tokenKey);
    if (saved && !S.welcome) {
      joinStatus.textContent = 'Returning to your realm...';
      conn.send({ t: 'join', name: '', token: saved, game: gameId ?? undefined, code: inviteCode, admin: adminKey() });
    }
  } else {
    joinStatus.textContent = 'Lost connection. Retrying...';
    if (S.welcome) toast('Lost connection to the server. Retrying...');
    S.welcome = null;
  }
});
const picked = chosenPeople();
let joinPeople = picked.people;
let joinSub = picked.sub;
$<HTMLInputElement>('join-name').value = picked.name;
function renderJoinPeoples(): void {
  const kinds = defaultConfig().peoples.kinds;
  const kind = kinds[joinPeople];
  const subs = Object.entries(kind?.subraces ?? {});
  if (!subs.some(([id]) => id === joinSub)) joinSub = subs[0]?.[0] ?? '';
  $('join-peoples').innerHTML = Object.entries(kinds)
    .map(([id, p]) => `<button type="button" data-people="${id}" class="${id === joinPeople ? 'on' : ''}">${p.name}</button>`)
    .join('');
  $('join-subs').innerHTML = subs.map(([id, sub]) => `<button type="button" data-sub="${id}" class="${id === joinSub ? 'on' : ''}">${sub.name}</button>`).join('');
  $('join-people-desc').textContent = `${kind?.desc ?? ''} ${kind?.subraces[joinSub]?.desc ?? ''}`.trim();
}
$('join-peoples').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-people]');
  if (!b) return;
  joinPeople = b.dataset.people!;
  joinSub = '';
  renderJoinPeoples();
});
$('join-subs').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-sub]');
  if (!b) return;
  joinSub = b.dataset.sub!;
  renderJoinPeoples();
});
renderJoinPeoples();
$('join-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const name = $<HTMLInputElement>('join-name').value.trim();
  if (!name) {
    $('join-error').textContent = 'Pick a name for your village.';
    return;
  }
  chooseName(name);
  choosePeople(joinPeople, joinSub);
  conn.send({ t: 'join', name, people: joinPeople, sub: joinSub, game: gameId ?? undefined, code: inviteCode, admin: adminKey() });
});
conn.onMessage((msg: ServerMessage) => {
  switch (msg.t) {
    case 'welcome':
      S.welcome = msg;
      S.config = msg.config as GameConfig;
      setPeopleLooks(Object.fromEntries(Object.entries(S.config.peoples.kinds).map(([k, p]) => [k, { ...p.look, subs: Object.fromEntries(Object.entries(p.subraces).map(([sk, sr]) => [sk, { dress: sr.dress, skin: sr.skin, hair: sr.hair }])) }])));
      for (const [r, def] of Object.entries(S.config.resources)) RESOURCE_COLORS[r] = def.color;
      store?.setItem(tokenKey, msg.token);
      if (gameId && msg.game) rememberGame({ id: msg.game.id, name: msg.game.name, solo: msg.game.solo, code: msg.game.code, at: Date.now() });
      gameInfo = msg.game ?? null;
      preloadPeople();
      S.terrainImage = paintTerrain(msg.width, msg.height, msg.terrain);
      resetWoods(msg.snapshot);
      setSnapshot(msg.snapshot);
      $('join').classList.add('hidden');
      speedControls();
      tabControls();
      policyControls();
      S.seenLogId = Math.max(-1, ...msg.snapshot.log.map((e) => e.id));
      setSnapshot(msg.snapshot);
      centerOnHut();
      grandView.setWorld(msg.grand, msg.playerId);
      $('to-map').onclick = () => toggleMap();
      $('menu').onclick = showMenu;
      if (!standalone && !creative.enabled) void creative.init();
      break;
    case 'visit':
    case 'vstate':
    case 'vresult':
      onVisitMessage(msg);
      break;
    case 'gstate':
      grandView.setState(msg.state);
      break;
    case 'gvillages':
      grandView.setVillages(msg.villages);
      break;
    case 'devresult':
      creative.onResult(msg);
      break;
    case 'config':
      // A setting was changed in creative mode.
      S.config = msg.config as GameConfig;
      grandView.setConfig(msg.grandConfig);
      creative.onConfig();
      break;
    case 'chat':
      addChat(msg.lines);
      break;
    case 'gresult':
      grandView.onResult(msg.ok, msg.error, msg.message, msg.id);
      break;
    case 'state':
      setSnapshot(msg.snapshot);
      break;
    case 'result': {
      const cb = onResults.get(msg.id);
      onResults.delete(msg.id);
      if (cb) cb(msg.ok, msg.error);
      else if (!msg.ok) toast(msg.error ?? 'That did not work.');
      break;
    }
    case 'speed': {
      const error = speed.onReply(msg);
      if (error) toast(error);
      updateSpeedButtons();
      break;
    }
    case 'error':
      if (!S.welcome) {
        $('join-error').textContent = msg.error;
        store?.removeItem(tokenKey);
      } else toast(msg.error);
      break;
  }
});
let gameInfo: GameInfo | null = null;
/** Private testing tools: only with a creative key the server accepts. */
export const creative = new CreativePanel({
  send: (m) => conn.send(m),
  config: () => S.config,
  grandConfig: () => grandView.world?.config ?? null,
  game: () => gameInfo,
  toast: (t) => toast(t),
});
let lanAddress = '';
if (gameId && !standalone)
  fetch('/api/info')
    .then((r) => r.json() as Promise<{ lan: string[] }>)
    .then((i) => (lanAddress = i.lan.find((a) => a.startsWith('192.168.')) ?? i.lan[0] ?? ''))
    .catch(() => {});
/** The game menu: back to the launcher, and the invite link for friends. */
function showMenu(): void {
  const m = $('modal');
  let link = gameInfo && !standalone ? gameLink(gameInfo.id, gameInfo.code) : '';
  // "localhost" only works on this computer: use its home-network address instead.
  if (link && /^(localhost|127\.0\.0\.1)$/.test(location.hostname) && lanAddress) link = link.replace(location.hostname, lanAddress);
  m.innerHTML = `<div class="box"><b>${escapeHtml(gameInfo?.name ?? (standalone ? 'Single-player' : 'Main world'))}</b>${
    link && !gameInfo?.solo ? `<div>Invite friends: send them this link.</div><input id="invite-link" readonly value="${escapeHtml(link)}" /><button id="copy-link">Copy invite link</button><div class="muted small" style="margin-top:6px">This works for friends on your home network. For friends elsewhere, run PLAY-ONLINE.bat on the host PC, open the trycloudflare.com address it shows in your own browser, and copy the invite link from there: it will work from anywhere (see How to play, Playing with friends).</div>` : gameInfo?.solo ? '<div class="muted small">A single-player game: it pauses while you are away.</div>' : ''
  }<div style="margin-top:8px"><label><input type="checkbox" id="sound-on"${soundOn() ? ' checked' : ''}> Sound</label> <label style="margin-left:12px"><input type="checkbox" id="music-on"${musicOn() ? ' checked' : ''}> Music</label></div><div class="btns"><button id="to-hub">Back to the launcher</button><button id="close-menu" class="on">Back to the game</button></div></div>`;
  m.classList.remove('hidden');
  m.onclick = (e) => {
    const t = e.target as HTMLElement;
    if (t.id === 'close-menu' || t === m) m.classList.add('hidden');
    if (t.id === 'to-hub') location.href = location.pathname;
    if (t.id === 'music-on') {
      unlockSound();
      setMusic((t as HTMLInputElement).checked);
    }
    if (t.id === 'sound-on') {
      setSound((t as HTMLInputElement).checked);
      unlockSound();
      play('click');
    }
    if (t.id === 'copy-link') {
      void navigator.clipboard?.writeText(link).then(() => toast('Invite link copied.', true));
      $<HTMLInputElement>('invite-link').select();
    }
  };
}
function setSnapshot(s: Snapshot) {
  S.snap = s;
  S.snapAt = performance.now();
  woodsFromSnapshot(s);
  speed.onSnapshot(s.speed, S.snapAt);
  newLogLines();
  checkWinterPopup(myRealm());
  updateHud();
}
export function myRealm(): Realm | undefined {
  return S.snap?.realms.find((r) => r.id === S.welcome?.realmId);
}
const onResults = new Map<number, (ok: boolean, error?: string) => void>();
/** Send a command; `onResult` hears whether the server took it (and why not). */
export function send(cmd: ClientCommand, onResult?: (ok: boolean, error?: string) => void) {
  const id = S.nextCmdId++;
  if (onResult) onResults.set(id, onResult);
  conn.send({ t: 'cmd', id, cmd });
}
// ---- Facade so the client can preview placement with the sim's own rules ----
export function worldView(): World | null {
  if (!S.welcome || !S.snap || !S.config) return null;
  return { config: S.config, terrain: S.welcome.terrain, width: S.welcome.width, height: S.welcome.height, buildings: S.snap.buildings, realms: S.snap.realms, tick: S.snap.tick, market: S.snap.market, harvestQuality: S.snap.harvestQuality ?? 1, villagers: S.snap.villagers, dens: S.snap.dens, incidents: S.snap.incidents, battles: S.snap.battles ?? [] } as unknown as World;
}
/** Where each camp occupant stands: out-goers walk their real path (smoothed between tiles), the rest keep to the den. */
function campsOf(sinceTicks: number): ((d: Den, tick: number) => { id: number; role: string; x: number; y: number; state: string; facing?: number }[]) | undefined {
  const wv = worldView();
  if (!wv) return undefined;
  const step = S.config!.monsters.camps.ticksPerTile;
  return (d) => {
    if (!d.camp) return [];
    return d.camp.occupants.map((o) => {
      const s = campSpot(wv, d, o, S.snap!.tick);
      const at = s.state === 'out' && o.path?.length ? along(s.x, s.y, o.path, o.moveTicks ?? 0, sinceTicks, step) : s;
      return { id: o.id, role: o.role, state: s.state, x: at.x, y: at.y, ...(o.facing !== undefined ? { facing: o.facing } : {}) };
    });
  };
}
// ---- Main loop ----
let lastFrame = performance.now();
function frame(now: number) {
  const dt = (now - lastFrame) / 1000;
  lastFrame = now;
  if (isVisitOpen()) {
    visitFrame(now);
    requestAnimationFrame(frame);
    return;
  }
  if (grandView.visible) {
    grandView.frame(now);
    requestAnimationFrame(frame);
    return;
  }
  const pan = (600 * dt) / cam.zoom;
  if (keys.has('arrowleft')) cam.x -= pan;
  if (keys.has('arrowright')) cam.x += pan;
  if (keys.has('arrowup')) cam.y -= pan;
  if (keys.has('arrowdown')) cam.y += pan;
  if (S.welcome && S.snap && S.terrainImage && S.config) {
    const sinceTicks = Math.min(((now - S.snapAt) / 1000) * S.config.time.ticksPerSecond * S.snap.speed, 40);
    let ghost: Ghost | null = null;
    if (S.placing && S.hover) {
      const world = worldView();
      const realm = myRealm();
      const ok = (x: number, y: number) => !!world && !!realm && placementProblem(world, realm, S.placing!, x, y) === null;
      ghost = { ...S.hover, ok: ok(S.hover.x, S.hover.y), size: S.config.buildings[S.placing]?.size ?? 1 };
      if (S.roadDrag) ghost.tiles = S.roadDrag.tiles.map((t) => ({ ...t, ok: ok(t.x, t.y) }));
    }
    setEra(S.snap.realms.find((r) => r.id === S.welcome!.realmId)?.age);
    updateFog();
    woodsFrame(now);
    drawWorld(ctx, terrainFor(S.snap.tick), S.snap, cam, {
      sees,
      shows,
      underThings: (g) => {
        drawEdgeLines(g);
        drawWoods(g);
      },
      fog: fogCanvas,
      colorOf,
      sinceTicks,
      villagerTicksPerTile: S.config.villager.ticksPerTile,
      squadTicksPerTile: S.config.squads.ticksPerTile,
      visitorTicksPerTile: S.config.visitors?.ticksPerTile,
      ticksPerDay: S.config.time.ticksPerDay,
      ghost,
      myRealmId: S.welcome.realmId,
      selectedSquad: S.sel?.kind === 'squad' ? S.sel.id : null,
      selectedGroup: S.sel?.kind === 'squad' ? S.group : [],
      facingDrag: facingDragView(),
      selectedDen: S.sel?.kind === 'den' ? S.sel.id : null,
      camps: campsOf(sinceTicks),
      selectedBeast: S.sel?.kind === 'beast' ? S.sel.id : null,
      selectedHamlet: S.sel?.kind === 'hamlet' ? S.sel.id : null,
      selectedBuilding: S.sel?.kind === 'building' ? S.sel.id : null,
      selectedVillager: S.sel?.kind === 'villager' ? S.sel.id : null,
      focus: focusOf(),
      flash: S.flash,
      danger: dangerFocus(),
      walkable: (x, y) => {
        const t = S.welcome!.terrain[y * S.welcome!.width + x];
        return t !== undefined && t !== Terrain.Water;
      },
      laneCost: (x, y) => (x < 0 || y < 0 || x >= S.welcome!.width ? Infinity : laneCostOf(S.welcome!.terrain[y * S.welcome!.width + x])),
    });
    drawEdges(ctx);
    drawDaylight(sinceTicks);
    drawWeather(now);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
// Browsers allow sound only after a click or key press.
window.addEventListener('pointerdown', unlockSound, { capture: true });
window.addEventListener('keydown', unlockSound, { capture: true });
