// The browser client: draws the world, shows the HUD, and sends the player's commands.
// The server is the boss: everything here is display plus requests.
import { cueFor, musicOn, play, setMusic, setMusicSeason, setSound, soundOn, unlockSound } from './sound';
import type { BuildingType, ChatLine, ClientCommand, Den, GameInfo, Hamlet, Headcounts, LogEntry, Realm, ServerMessage, Snapshot, Squad, Welcome } from '@game/shared';
import { Terrain } from '@game/shared';
import {
  buyPrice,
  caravanProblem,
  caravanValue,
  costText,
  dailyFoodNeed,
  dailyUpkeep,
  denLabel,
  denName,
  denStrength,
  directionFrom,
  groupOfJob,
  lockDaysLeft,
  missingForCost,
  missingForOption,
  monstersName,
  moveCost,
  nextFromIdle,
  placementProblem,
  raidStrength,
  seasonOf,
  sellPrice,
  soldiersNeeded,
  storageCap,
  storedNourishment,
  threatLevel,
  tradeable,
  unrestMultiplier,
  type EventOption,
  type GameConfig,
  type World,
  defaultConfig,
  hallName,
  hallProblem,
  upgradeCost,
  upgradeProblem,
  studyProblem,
  castProblem,
  festivalProblem,
  workLevel,
  workProblem,
  goalProgress,
  nextGoals,
  hamletProblem,
  ageOf,
  familyOf,
  covers,
  intelAccuracy,
  estimate,
  type GrandConfig,
  kitOf,
  rankOf,
  readyToPromote,
  designOf,
  gearProblem,
  equipPlan,
  costLabel,
  promoteCost,
  forgeCost,
  soldierDefence,
  soldierEdge,
} from '@game/sim';
import { connectLocal, connectWebSocket, hasLocalSave, resetLocal, type Connection } from './connection';
import { along, footprint, drawWorld, setEra, setPeopleLooks, paintTerrain, tintTerrain, REALM_COLORS, RESOURCE_COLORS, TILE, type Camera, type Ghost } from './render';
import { SpeedControl } from './speed';
import { chooseName, choosePeople, chosenPeople, drawPortrait, gameLink, rememberGame, showHub } from './hub';
import { GrandView } from './grand/view';
import { buildingCard, ledgerCard, personCard } from './inspect';
import { applyStep, buildCategories, costText as retrainText, lockedCount, openJobs, peopleTraits, TAB_INFO, tabForLog, TABS, type Tab } from './ui';

import { adminKey, captureAdminKey, CreativePanel } from './creative';

declare const __STANDALONE__: boolean;
captureAdminKey();
const standalone = __STANDALONE__ || new URLSearchParams(location.search).has('local');
// Which game to play: none means the launcher (hub) is shown.
const params = new URLSearchParams(location.search);
const gameId: string | null = params.get('game') ?? (params.has('local') ? 'local' : null);
const inviteCode = params.get('code') ?? undefined;

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('game');
const ctx = canvas.getContext('2d')!;

const speed = new SpeedControl();
const idle: Connection = { send() {}, onMessage() {}, onStatus() {} };
const conn: Connection = !gameId ? idle : standalone ? connectLocal() : connectWebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
if (!gameId) {
  $('join').classList.add('hidden');
  showHub({ standalone, hasLocalSave: hasLocalSave(), resetLocal });
}
const grandView = new GrandView({
  send: (id, cmd) => conn.send({ t: 'gcmd', id, cmd }),
  toVillage: () => toggleMap(false),
});
/** Switch between the village and the world map (M). */
/** The map button and M cycle: village, then your kingdom, then the whole world, then back. */
function toggleMap(show?: boolean) {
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
// ---- State ----
let welcome: Welcome | null = null;
let config: GameConfig | null = null;
let snap: Snapshot | null = null;
let snapAt = 0;
let terrainImage: HTMLCanvasElement | null = null;
/** The terrain per season (autumn and winter painted from the summer one when first needed). */
const seasonImages: Record<string, HTMLCanvasElement> = {};
function terrainFor(tick: number): HTMLCanvasElement {
  const idx = seasonOf({ tick, config: config! } as unknown as World).index;
  const key = idx === 2 ? 'autumn' : idx === 3 ? 'winter' : 'summer';
  if (key === 'summer') return terrainImage!;
  return (seasonImages[key] ??= tintTerrain(terrainImage!, key));
}
const cam: Camera = { x: 0, y: 0, zoom: 2 };
/** Building type being placed (Build tab), or null. */
let placing: BuildingType | null = null;
/** What is selected on the map. */
let sel: { kind: 'building' | 'squad' | 'den' | 'hamlet' | 'villager'; id: number } | null = null;
/** A squad order waiting for a click on the map. */
let orderMode: 'move' | 'guard' | 'scout' | null = null;
let hover: { x: number; y: number } | null = null;
let nextCmdId = 1;
let flash: { x: number; y: number; until: number } | null = null;
let tab: Tab = 'build';
const lit = new Set<Tab>();
const openGroups = new Set<string>();
let skipConfirm = false;
/** Headcounts just sent, shown until the server's next update catches up. */
let pendingJobs: { jobs: Headcounts; at: number } | null = null;
const jobsNow = (realm: Realm): Headcounts => (pendingJobs && performance.now() - pendingJobs.at < 1500 ? pendingJobs.jobs : realm.workforce.jobs);
let seenLogId = -1;
const freshBuild = new Set<string>();

const tokenKey = standalone ? 'untitled-token-local' : gameId === 'main' || !gameId ? `untitled-token-${location.host}` : `untitled-token-${location.host}-${gameId}`;
const store = (() => {
  try {
    localStorage.setItem('__t', '1');
    return localStorage;
  } catch {
    return null;
  }
})();


// ---- Joining ----
const joinStatus = $('join-status');
conn.onStatus((s) => {
  if (s === 'open') {
    joinStatus.textContent = standalone ? 'Single-player in your browser, with two computer neighbours.' : 'Connected to the server.';
    const saved = store?.getItem(tokenKey);
    if (saved && !welcome) {
      joinStatus.textContent = 'Returning to your realm...';
      conn.send({ t: 'join', name: '', token: saved, game: gameId ?? undefined, code: inviteCode, admin: adminKey() });
    }
  } else {
    joinStatus.textContent = 'Lost connection. Retrying...';
    if (welcome) toast('Lost connection to the server. Retrying...');
    welcome = null;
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
      welcome = msg;
      config = msg.config as GameConfig;
      setPeopleLooks(Object.fromEntries(Object.entries(config.peoples.kinds).map(([k, p]) => [k, p.look])));
      for (const [r, def] of Object.entries(config.resources)) RESOURCE_COLORS[r] = def.color;
      store?.setItem(tokenKey, msg.token);
      if (gameId && msg.game) rememberGame({ id: msg.game.id, name: msg.game.name, solo: msg.game.solo, code: msg.game.code, at: Date.now() });
      gameInfo = msg.game ?? null;
      terrainImage = paintTerrain(msg.width, msg.height, msg.terrain);
      setSnapshot(msg.snapshot);
      $('join').classList.add('hidden');
      speedControls();
      tabControls();
      policyControls();
      seenLogId = Math.max(-1, ...msg.snapshot.log.map((e) => e.id));
      setSnapshot(msg.snapshot);
      centerOnHut();
      grandView.setWorld(msg.grand, msg.playerId);
      $('to-map').onclick = () => toggleMap();
      $('menu').onclick = showMenu;
      if (!standalone && !creative.enabled) void creative.init();
      break;
    case 'gstate':
      grandView.setState(msg.state);
      break;
    case 'devresult':
      creative.onResult(msg);
      break;
    case 'config':
      // A setting was changed in creative mode.
      config = msg.config as GameConfig;
      grandView.setConfig(msg.grandConfig);
      creative.onConfig();
      break;
    case 'chat':
      addChat(msg.lines);
      break;
    case 'gresult':
      grandView.onResult(msg.ok, msg.error, msg.message);
      break;
    case 'state':
      setSnapshot(msg.snapshot);
      break;
    case 'result':
      if (!msg.ok) toast(msg.error ?? 'That did not work.');
      break;
    case 'speed': {
      const error = speed.onReply(msg);
      if (error) toast(error);
      updateSpeedButtons();
      break;
    }
    case 'error':
      if (!welcome) {
        $('join-error').textContent = msg.error;
        store?.removeItem(tokenKey);
      } else toast(msg.error);
      break;
  }
});

let gameInfo: GameInfo | null = null;
/** Private testing tools: only with a creative key the server accepts. */
const creative = new CreativePanel({
  send: (m) => conn.send(m),
  config: () => config,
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

// ---- Chat (bottom right of the map) ----
const chatLines: ChatLine[] = [];
function addChat(lines: ChatLine[]): void {
  chatLines.push(...lines);
  if (chatLines.length > 60) chatLines.splice(0, chatLines.length - 60);
  const box = $('chat-lines');
  box.innerHTML = chatLines
    .slice(-12)
    .map((l) => `<div data-at="${Date.now()}" style="border-left-color:${colorOf(l.realmId)}"><b style="color:${colorOf(l.realmId)}">${escapeHtml(l.from)}:</b> ${escapeHtml(l.text)}</div>`)
    .join('');
  // Only the newest lines stay visible while the chat is closed; they fade after a while.
  const rows = [...box.children] as HTMLElement[];
  rows.forEach((r, i) => r.classList.toggle('old', i < rows.length - 3));
  setTimeout(() => rows.forEach((r) => r.classList.add('old')), 15000);
}
const chatInput = $<HTMLInputElement>('chat-input');
chatInput.addEventListener('focus', () => $('chat').classList.add('open'));
chatInput.addEventListener('blur', () => $('chat').classList.remove('open'));
chatInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    const text = chatInput.value.trim();
    if (text) conn.send({ t: 'chat', text });
    chatInput.value = '';
    chatInput.blur();
  } else if (e.key === 'Escape') chatInput.blur();
  e.stopPropagation();
});

// ---- Goals box (top left of the map) ----
let goalsKey = '';
let goalsOpen = store?.getItem('untitled-goals-open') !== '0';
/** The tab that the first open goal is done from (that tab's button glows until opened). */
let goalTab: Tab | null = null;
function tabForGoal(kind: string): Tab | null {
  if (kind === 'build' || kind === 'food') return 'build';
  if (kind === 'soldiers' || kind === 'den') return 'security';
  if (kind === 'study' || kind === 'spell') return 'research';
  if (['pact', 'gift', 'hamlets'].includes(kind)) return 'diplo';
  if (kind === 'hall') return 'town';
  return null;
}
function renderGoals(world: World, realm: Realm): void {
  const list = nextGoals(world, realm, 3);
  const doneCount = realm.goals?.length ?? 0;
  const rows = list.map((g) => {
    const [now, need] = goalProgress(world, realm, g);
    return { g, now: Math.min(now, need), need };
  });
  goalTab = list[0] ? tabForGoal(list[0].check.kind) : null;
  const key = `${goalsOpen}|${doneCount}|${rows.map((r) => `${r.g.id}${r.now}`).join()}`;
  if (key === goalsKey) return;
  goalsKey = key;
  const el = $('goals');
  if (!list.length) {
    el.innerHTML = '';
    return;
  }
  el.classList.toggle('closed', !goalsOpen);
  el.innerHTML =
    `<div class="gh" title="Click to ${goalsOpen ? 'hide' : 'show'} goals">GOALS <span class="muted small">${doneCount}/${config!.goals.length} ${goalsOpen ? '▾' : '▸'}</span></div>` +
    rows
      .map(({ g, now, need }) => {
        const reward = Object.entries(g.reward)
          .map(([r, n]) => `${n} ${config!.resources[r]?.name.toLowerCase() ?? r}`)
          .join(', ');
        const gt = tabForGoal(g.check.kind);
        return `<div class="goal"${gt ? ` data-goto="${gt}" title="Click to open the ${TAB_INFO[gt].label} tab"` : ''}><b>${escapeHtml(g.text)}</b>${need > 1 ? ` <span class="muted">${now}/${need}</span>` : ''}<div class="ghint">${escapeHtml(g.hint)} Reward: ${escapeHtml(reward)}.</div>${need > 1 ? `<div class="bar"><div style="width:${Math.round((now / need) * 100)}%"></div></div>` : ''}</div>`;
      })
      .join('');
}
$('goals').addEventListener('click', (e) => {
  const go = (e.target as HTMLElement).closest<HTMLElement>('[data-goto]');
  if (go) return openTab(go.dataset.goto as Tab);
  if (!(e.target as HTMLElement).closest('.gh')) return;
  goalsOpen = !goalsOpen;
  store?.setItem('untitled-goals-open', goalsOpen ? '1' : '0');
  goalsKey = '';
});

function setSnapshot(s: Snapshot) {
  snap = s;
  snapAt = performance.now();
  speed.onSnapshot(s.speed, snapAt);
  newLogLines();
  updateHud();
}

function myRealm(): Realm | undefined {
  return snap?.realms.find((r) => r.id === welcome?.realmId);
}

function send(cmd: ClientCommand) {
  conn.send({ t: 'cmd', id: nextCmdId++, cmd });
}

// ---- Facade so the client can preview placement with the sim's own rules ----
function worldView(): World | null {
  if (!welcome || !snap || !config) return null;
  return { config, terrain: welcome.terrain, width: welcome.width, height: welcome.height, buildings: snap.buildings, realms: snap.realms, tick: snap.tick, market: snap.market, harvestQuality: snap.harvestQuality ?? 1, villagers: snap.villagers, dens: snap.dens, incidents: snap.incidents, monsters: snap.monsters, fights: snap.fights } as unknown as World;
}

// ---- HUD ----
function colorOf(realmId: number): string {
  // Your realm is always the first colour.
  if (realmId === welcome?.realmId) return REALM_COLORS[0]!;
  const i = [...(snap?.realms ?? [])].filter((r) => r.id !== welcome?.realmId).findIndex((r) => r.id === realmId);
  return REALM_COLORS[(i + 1) % REALM_COLORS.length]!;
}

function speedControls() {
  const el = $('speed');
  el.innerHTML = '<span class="muted">Speed</span>';
  if (!welcome?.isHost) {
    const label = document.createElement('span');
    label.id = 'speed-label';
    label.title = 'Only the host (the first player to join this world) can change the speed.';
    el.appendChild(label);
    return;
  }
  for (const s of [0, 1, 2, 4, 8, 16]) {
    const b = document.createElement('button');
    b.textContent = s === 0 ? 'II' : `${s}x`;
    b.dataset.speed = String(s);
    b.title = s === 0 ? 'Pause the world' : s === 1 ? 'Normal speed: one game day per real minute' : `${s} times faster`;
    b.onclick = () => {
      const id = speed.click(s, performance.now());
      updateSpeedButtons(); // highlight now, before the server answers
      conn.send({ t: 'setSpeed', speed: s, id });
    };
    el.appendChild(b);
  }
}

function updateSpeedButtons() {
  const shown = speed.displayed();
  for (const b of document.querySelectorAll<HTMLButtonElement>('#speed button')) b.classList.toggle('on', Number(b.dataset.speed) === shown);
  const label = document.getElementById('speed-label');
  if (label) label.textContent = shown === 0 ? 'paused' : `${shown}x`;
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

function setDelta(el: HTMLElement, d: number | undefined) {
  if (d === undefined || Math.abs(d) < 0.05) {
    el.textContent = '';
    el.className = 'delta';
    return;
  }
  const rounded = Math.abs(d) >= 10 ? Math.round(d) : Math.round(d * 10) / 10;
  el.textContent = `${rounded > 0 ? '+' : ''}${rounded}`;
  el.className = `delta ${rounded > 0 ? 'up' : 'down'}`;
}

let marketBuilt = false;
function renderMarket(world: World, realm: Realm) {
  const has = snap!.buildings.some((b) => b.realmId === realm.id && b.built && b.type === 'market');
  $('market-section').classList.toggle('hidden', !has);
  if (!has) return;
  const el = $('market');
  const ids = tradeable(config!);
  if (!marketBuilt) {
    marketBuilt = true;
    el.innerHTML = ids
      .map((r) => `<div class="mrow" id="m-${r}"><span><span class="sw" style="background:${RESOURCE_COLORS[r] ?? '#888'}"></span>${config!.resources[r]!.name} <span class="muted" id="m-t-${r}"></span></span><span class="small" id="m-p-${r}"></span><button data-r="${r}" data-a="-10" title="Sell 10">Sell</button><button data-r="${r}" data-a="10" title="Buy 10">Buy</button></div>`)
      .join('');
    el.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-r]');
      if (b) send({ type: 'Trade', realmId: welcome!.realmId, resource: b.dataset.r!, amount: Number(b.dataset.a) });
    });
  }
  for (const r of ids) {
    const h = snap!.market.history[r] ?? [];
    const prev = h.length >= 6 ? h[h.length - 6]! : h[0] ?? 0;
    const now = snap!.market.prices[r] ?? 0;
    const trend = $(`m-t-${r}`);
    trend.textContent = now > prev * 1.03 ? '▲' : now < prev * 0.97 ? '▼' : '–';
    trend.className = now > prev * 1.03 ? 'up' : now < prev * 0.97 ? 'down' : 'muted';
    $(`m-p-${r}`).textContent = `${sellPrice(world, r).toFixed(1)} / ${buyPrice(world, r).toFixed(1)}`;
    $(`m-p-${r}`).title = `Sell for ${sellPrice(world, r).toFixed(2)}, buy for ${buyPrice(world, r).toFixed(2)} coin each. You have ${Math.floor(realm.stock[r] ?? 0)}. Traded today: ${Math.abs(realm.tradedToday[r] ?? 0)} of ${config!.market.dailyLimitPerResource}.`;
  }
}

function renderUnrest(world: World, realm: Realm) {
  const u = Math.round(realm.unrest);
  const target = Object.values(realm.unrestParts).reduce((s, v) => s + v, 0);
  $('unrest').textContent = String(u);
  $('unrest').style.color = u >= config!.unrest.strikeAt ? 'var(--bad)' : u >= config!.unrest.penaltyFrom ? 'var(--accent)' : '';
  const d = $('unrest-delta');
  d.textContent = target > realm.unrest + 1 ? '▲' : target < realm.unrest - 1 ? '▼' : '';
  d.className = `delta ${target > realm.unrest + 1 ? 'down' : 'up'}`;
  const parts = Object.entries(realm.unrestParts)
    .filter(([, v]) => Math.abs(v) >= 0.5)
    .sort((a, b) => b[1] - a[1])
    .map(([k, v]) => `${config!.unrest.labels[k] ?? k} ${v > 0 ? '+' : ''}${Math.round(v)}`);
  const slow = Math.round((1 - unrestMultiplier(world, realm)) * 100);
  $('unreststat').title =
    `Unrest ${u} of 100, moving toward ${Math.round(Math.max(0, Math.min(100, target)))}. ` +
    `${parts.length ? `Causes (biggest first): ${parts.join(', ')}. ` : ''}` +
    `${slow > 0 ? `Work is ${slow}% slower. ` : `From ${config!.unrest.penaltyFrom} work slows down. `}Strikes from ${config!.unrest.strikeAt}, people leave from ${config!.unrest.desertAt}. Lower it with lower taxes, shorter work hours, bigger rations, varied food, houses and festivals.`;
}

/** The plain, visible effects of an event option (story twists stay a surprise). */
function effectsText(e: EventOption['effects']): string {
  const out: string[] = [];
  for (const [r, n] of Object.entries(e.resources ?? {})) out.push(`${n > 0 ? '+' : ''}${n} ${config!.resources[r]?.name.toLowerCase() ?? r}`);
  if (e.unrest) out.push(e.unrest < 0 ? 'calms people' : 'people grumble');
  if (e.villagers) out.push(e.villagers > 0 ? `+${e.villagers} villager` : `${e.villagers} villager`);
  if (e.sicken) out.push(`${e.sicken} may fall sick`);
  if (e.cure) out.push('cures the sick');
  if (e.damage) out.push('a building will need repair');
  if (e.steal || e.loseShare) out.push('some stores lost');
  const text = out.join(', ');
  return text ? `${text[0]!.toUpperCase()}${text.slice(1)}.` : '';
}

function updateHud() {
  const realm = myRealm();
  if (!realm || !snap || !config) return;
  const ticksPerDay = config.time.ticksPerDay;
  $('realm-name').textContent = realm.name;
  const world = worldView()!;
  const day = Math.floor(snap.tick / ticksPerDay);
  $('day').textContent = String(day + 1);
  const season = seasonOf(world, day);
  $('season').textContent = `${season.name} Y${season.year}`;
  const harvest = snap.harvestQuality === null ? 'Farmers will hint at the harvest a few days before autumn.' : `Farmers expect ${snap.harvestQuality >= 1 ? '+' : ''}${Math.round((snap.harvestQuality - 1) * 100)}% grain this harvest.`;
  $('calendar').title = `Day ${season.dayOfSeason} of 30 of ${season.name}; ${season.daysLeft} days until ${config.seasons.names[(season.index + 1) % 4]}. ${harvest} Winter: farms make almost nothing, people eat ${Math.round((config.seasons.eatMultiplier[3]! - 1) * 100)}% more and burn firewood.`;
  const people = snap.villagers.filter((v) => v.realmId === realm.id);
  const housing = snap.buildings.filter((b) => b.realmId === realm.id && b.built).reduce((s, b) => s + (config!.buildings[b.type]?.housing ?? 0), 0);
  const sick = people.filter((v) => v.sick).length;
  const idle = people.filter((v) => v.role === null).length;
  $('pop').textContent = String(people.length);
  $('housing').textContent = ` / ${housing}`;
  $('popstat').title = `${people.length} villagers, housing for ${housing}.${idle ? ` ${idle} in the idle pool (People tab).` : ''}${sick ? ` ${sick} sick.` : ''} More housing (Houses) lets the village grow when food is plentiful.`;
  const need = dailyFoodNeed(world, people.length, realm);
  const stored = storedNourishment(world, realm);
  const days = need > 0 ? stored / need : 0;
  $('fooddays').textContent = days >= 100 ? '99+' : days.toFixed(1);
  $('foodstat').title = `All food in store would last about ${days.toFixed(1)} days (${Math.round(stored)} meals for ${people.length} people, ${need.toFixed(0)} a day this season). Food eaten yesterday: ${realm.foodVariety} kinds. Details in the Economy tab.`;
  for (const r of ['wood', 'stone'] as const) {
    $(r).textContent = String(Math.floor(realm.stock[r] ?? 0));
    setDelta($(`${r}-delta`), realm.lastDayChange?.[r]);
    $(`${r}stat`).title = `${config.resources[r]!.name}: ${Math.floor(realm.stock[r] ?? 0)} of ${Math.round(storageCap(world, realm.id, r))} storage. The small number is the change over the last full day.${r === 'wood' ? ' Also burned as firewood in cold seasons.' : ''}`;
  }
  $('coin').textContent = String(Math.floor(realm.stock.coin ?? 0));
  setDelta($('coin-delta'), realm.lastDayChange?.coin);
  $('coinstat').title = `Treasury. Building upkeep: ${dailyUpkeep(world, realm.id)} coin a day. Earn coin from taxes and by selling at a Market. In debt, all work is slower.`;
  $('coin').style.color = (realm.stock.coin ?? 0) < 0 ? 'var(--bad)' : '';
  renderUnrest(world, realm);
  const striking = people.filter((v) => v.striking).length;
  const raiding = snap.monsters.some((m) => m.realmId === realm.id);
  const warn = raiding ? 'Raid! Monsters in your land' : striking > 0 ? `Strike! ${striking} refuse to work` : realm.daysWithoutFood > 0 ? 'Starving!' : days < 2 ? 'Food running low' : (realm.stock.coin ?? 0) < 0 ? 'In debt: work is slower' : people.length >= housing && days > 4 ? 'Housing full: build a House to grow' : '';
  // People problems come right after emergencies: idle hands and workers with nowhere to work are easy to miss.
  const probs = workforceProblems(world, realm);
  const peopleWarn = probs.idle ? `${probs.idle} idle: give them jobs (People)` : probs.stuckTotal ? `${probs.stuckTotal} workers have nowhere to work (People)` : '';
  const urgent = raiding || striking > 0 || realm.daysWithoutFood > 0 || days < 2;
  $('warn').textContent = urgent ? warn : peopleWarn || warn;
  $('warn').dataset.go = !urgent && peopleWarn ? 'people' : '';
  $('warn').style.color = urgent || peopleWarn || (realm.stock.coin ?? 0) < 0 ? 'var(--bad)' : 'var(--muted)';
  const ri = grandView.rankInfo();
  if (ri) {
    $('rank').textContent = ri.name;
    $('rank').title = `Your rank in the realm (click to open the world map).${ri.next ? ` Next: ${ri.next}.` : ''}\n\n${ri.ladder}`;
  }

  updateSpeedButtons();
  renderTabs(realm);
  // Only the open tab is drawn (the others are hidden anyway).
  if (tab === 'build') renderBuild(world, realm);
  if (tab === 'people') {
    renderLeader();
    renderPeople(world, realm);
    renderPolicy(realm);
    renderActivity(realm);
  }
  if (tab === 'security') renderSecurity(world, realm);
  if (tab === 'town' || tab === 'research') renderTown(world, realm);
  if (tab === 'economy') {
    renderGoods(world, realm);
    renderMarket(world, realm);
    renderCaravans(world, realm);
  }
  if (tab === 'diplo') renderDiplo(world, realm);
  if (tab === 'events') renderEvents(world, realm);
  if (!grandView.visible) renderEventPopup(world, realm);
  else if (popupKey) {
    $('evpop').classList.add('hidden');
    popupKey = '#';
  }
  if (tab === 'log') renderLog();
  renderSelection(world, realm);
  renderBattleBar(world, realm);
  renderGoals(world, realm);
}

// ---- Tabs ----
function tabControls() {
  const el = $('tabs');
  el.innerHTML = TABS.map((t) => `<button data-tab="${t}" title="${TAB_INFO[t].help}"><span class="ic">${TAB_INFO[t].icon}</span>${TAB_INFO[t].label}<span class="badge" id="badge-${t}"></span></button>`).join('');
  el.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-tab]');
    if (b) openTab(b.dataset.tab as Tab);
  });
  const saved = store?.getItem('untitled-tab') as Tab | null;
  openTab(saved && TABS.includes(saved) ? saved : 'build');
}

function openTab(t: Tab) {
  const mine = myRealm();
  if (t === 'security' && mine && !mine.unlocked.includes('job:guard')) {
    toast('Soldiers open when you build a Watchtower (Build tab, Defence).');
    return;
  }
  tab = t;
  store?.setItem('untitled-tab', t);
  lit.delete(t);
  for (const b of document.querySelectorAll<HTMLButtonElement>('#tabs button')) b.classList.toggle('on', b.dataset.tab === t);
  for (const p of document.querySelectorAll<HTMLElement>('.pane')) p.classList.toggle('on', p.id === `pane-${t}`);
  // Force a fresh draw of the tab's contents.
  peopleKey = '';
  securityKey = '';
  townKey = '';
  buildKey = '';
  lastLogKey = '';
  eventKey = '';
  showHints();
  updateHud();
}

function renderTabs(realm: Realm) {
  const events = realm.events.length;
  for (const t of TABS) {
    const b = document.querySelector<HTMLButtonElement>(`#tabs button[data-tab="${t}"]`);
    const badge = document.getElementById(`badge-${t}`);
    if (!b || !badge) continue;
    let on = lit.has(t) && t !== tab;
    b.classList.toggle('goalhint', goalTab === t && t !== tab);
    let text = '';
    let danger = false;
    if (t === 'events' && events > 0) {
      on = true;
      text = String(events);
    }
    if (t === 'security' && snap!.monsters.some((m) => m.realmId === realm.id)) {
      on = true;
      danger = true;
      text = '!';
    }
    if (t === 'security') {
      const open = realm.unlocked.includes('job:guard');
      b.style.display = open ? '' : 'none';
      if (!open && tab === 'security') setTimeout(() => openTab('build'), 0);
    }
    b.classList.toggle('lit', on);
    badge.textContent = text;
    badge.classList.toggle('danger', danger);
  }
}

// ---- New log lines: tab highlights and alerts on the map ----
function newLogLines() {
  if (!snap || !welcome) return;
  const fresh = snap.log.filter((e) => e.id > seenLogId && (e.realmId === welcome!.realmId || e.realmId === null));
  if (fresh.length === 0) return;
  seenLogId = Math.max(seenLogId, ...fresh.map((e) => e.id));
  for (const e of fresh) {
    if (e.realmId === welcome.realmId) {
      const cue = cueFor(e.type, e.message);
      if (cue) play(cue);
    }
    const t = tabForLog(e);
    if (t && t !== tab) lit.add(t);
    if (e.type === 'unlock') {
      const m = /^New: (.+) now available/.exec(e.message);
      const type = m && Object.entries(config!.buildings).find(([, d]) => d.name === m[1])?.[0];
      if (type) freshBuild.add(type);
    }
    if (['raid', 'den', 'squad', 'unlock', 'death', 'starvation'].includes(e.type)) alert(e);
  }
}

function alert(e: LogEntry) {
  const box = $('alerts');
  const div = document.createElement('div');
  const danger = e.type === 'raid' || e.type === 'death' || e.type === 'starvation' || /beaten back|died/.test(e.message);
  div.className = `alert${danger ? ' danger' : ''}`;
  div.innerHTML = `<span>${escapeHtml(e.message)}</span>${e.x !== undefined ? `<button data-x="${e.x}" data-y="${e.y}"${e.denId !== undefined ? ` data-den="${e.denId}"` : ''}>Locate</button>` : ''}<button data-close="1" title="Dismiss">✕</button>`;
  box.prepend(div);
  while (box.childElementCount > 3) box.lastElementChild!.remove();
  setTimeout(() => div.remove(), danger ? 12000 : 7000);
}
$('alerts').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
  if (!b) return;
  if (b.dataset.x) locate(Number(b.dataset.x), Number(b.dataset.y), b.dataset.den ? Number(b.dataset.den) : undefined);
  b.closest('.alert')?.remove();
});

/** Centre the map on a place and flash a marker there. Dens get selected. */
function locate(x: number, y: number, denId?: number) {
  cam.x = x * TILE + 8 - canvas.width / 2 / cam.zoom;
  cam.y = y * TILE + 8 - canvas.height / 2 / cam.zoom;
  flash = { x, y, until: performance.now() + 1500 };
  if (denId !== undefined && snap?.dens.some((d) => d.id === denId && d.discoveredBy.includes(welcome!.realmId))) {
    sel = { kind: 'den', id: denId };
    if (tab !== 'security') openTab('security');
  }
}

// ---- First-use hints (dismissible, remembered) ----
const HINTS: Partial<Record<Tab, string>> = {
  build:
    'Pick a building, then click a grass tile near your town hall. Only what you can build now is listed: new buildings appear as you build (a Mill unlocks the Bakery). Red costs are what you are missing.',
  people:
    'Every villager has one job. + takes someone from the idle pool; − sends someone there. Moving people costs retraining time: a little inside a group, more between groups, and more again while a group is locked (30 days after you change it). People get better at their group over time (up to +25%).',
  security:
    'Monster dens only hurt you through raids, and you get a warning about 3 days before each raid. Put people into Security (People tab) to get soldiers; every 5 form a squad. Select a squad, then right-click the map to move it or right-click a den to attack. A squad on Guard meets raids near its spot.',
};
function showHints() {
  for (const t of Object.keys(HINTS) as Tab[]) {
    const el = document.getElementById(`hint-${t}`);
    if (!el) continue;
    const seen = store?.getItem(`untitled-hint-${t}`);
    el.innerHTML = seen ? '' : `<div class="hint">${HINTS[t]}<button data-hint="${t}" title="Got it">✕</button></div>`;
  }
}
document.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-hint]');
  if (!b) return;
  store?.setItem(`untitled-hint-${b.dataset.hint}`, '1');
  showHints();
});

// ---- Build tab ----
let buildKey = '';
function renderBuild(world: World, realm: Realm) {
  const cats = buildCategories(config!, realm.unlocked);
  const affordKey = cats.flatMap((c) => c.types.map((t) => missingForCost(world, realm, t).join(','))).join('|');
  const key = `${realm.unlocked.join(',')}#${affordKey}#${placing}#${[...freshBuild].join(',')}`;
  if (key === buildKey) return;
  buildKey = key;
  const el = $('build');
  const openCats = new Set([...el.querySelectorAll<HTMLDetailsElement>('details[data-cat]')].filter((d) => d.open).map((d) => d.dataset.cat!));
  const first = el.childElementCount === 0;
  el.innerHTML =
    cats
      .map((c) => {
        const items = c.types
          .map((type) => {
            const def = config!.buildings[type]!;
            const missing = new Set(missingForCost(world, realm, type).map((m) => m.split(' ').slice(1).join(' ')));
            const cost = Object.entries(def.cost)
              .filter(([, n]) => n > 0)
              .map(([r, n]) => {
                const name = config!.resources[r]?.name.toLowerCase() ?? r;
                return missing.has(name) ? `<span class="need">${n} ${name}</span>` : `${n} ${name}`;
              })
              .join(', ');
            const extra = [def.workers ? `${def.workers} workers` : '', def.upkeep ? `upkeep ${def.upkeep} coin/day` : ''].filter(Boolean).join(', ');
            const need = missingForCost(world, realm, type);
            const cls = [placing === type ? 'on' : '', freshBuild.has(type) ? 'fresh' : ''].filter(Boolean).join(' ');
            const title = need.length ? `${def.name}: need ${need.join(', ')} more.` : `Click, then click a grass tile near your town hall. Costs ${costText(world, type) || 'nothing'}, paid when placed. Hold Shift to place several.`;
            return `<button data-build="${type}" class="${cls}" title="${escapeHtml(title)}"${need.length ? ' data-short="1"' : ''}><span>${def.name}${freshBuild.has(type) ? ' <span class="small" style="color:var(--accent)">NEW</span>' : ''}</span><span class="cost">${cost || 'free'}</span><span class="desc">${def.desc}${extra ? ` (${extra})` : ''}</span></button>`;
          })
          .join('');
        const open = first || openCats.has(c.name) || c.types.some((t) => freshBuild.has(t));
        return `<details class="cat" data-cat="${c.name}"${open ? ' open' : ''}><summary>${c.name} (${c.types.length})</summary><div class="build">${items}</div></details>`;
      })
      .join('') + `<div class="muted small" style="margin-top:8px">${lockedCount(config!, realm.unlocked, realm.founders)} more buildings unlock as you build.</div>`;
  if (standalone) el.insertAdjacentHTML('beforeend', `<button id="reset-world" class="small" style="margin-top:8px" title="Throw this world away and start again.">Start a new world</button>`);
}
$('build').addEventListener('click', (e) => {
  const t = e.target as HTMLElement;
  if (t.id === 'reset-world') {
    resetLocal();
    store?.removeItem(tokenKey);
    location.reload();
    return;
  }
  const b = t.closest<HTMLButtonElement>('button[data-build]');
  if (!b) return;
  const type = b.dataset.build!;
  freshBuild.delete(type);
  if (b.dataset.short) return toast(b.title);
  placing = placing === type ? null : type;
  orderMode = null;
  updateHud();
});

// ---- People tab ----
let peopleKey = '';
// ---- The village leader (People tab): portrait, and a card with family and values ----
let leaderKey = '';
function renderLeader(): void {
  const gw = grandView.world;
  const me = grandView.me();
  const el = $('leader');
  if (!gw || !me) {
    el.innerHTML = '';
    leaderKey = '';
    return;
  }
  const g = gw.config as GrandConfig;
  const key = `${me.id}|${me.rank}|${ageOf(gw, me)}|${Math.floor(me.prestige)}|${Math.floor(me.favour)}`;
  if (key === leaderKey) return;
  leaderKey = key;
  el.innerHTML = `<button id="leader-open" class="leader" title="Your leader: family, skills and values"><canvas width="64" height="96" id="leader-pic"></canvas><span><b>${escapeHtml(me.name)} ${escapeHtml(me.dynasty)}</b><br>${escapeHtml(g.ranks[me.rank]?.name ?? me.rank)}, age ${ageOf(gw, me)}<br><span class="muted small">${escapeHtml(g.peoples.kinds[me.race]?.subraces[me.sub]?.name ?? '')} (${escapeHtml(g.peoples.kinds[me.race]?.name ?? me.race)}). Click for family and values.</span></span></button>`;
  paintPerson($<HTMLCanvasElement>('leader-pic'), me.race, me.sub);
}
function paintPerson(canvas: HTMLCanvasElement, race: string, sub: string): void {
  const k = config!.peoples.kinds[race] ?? Object.values(config!.peoples.kinds)[0]!;
  const sd = k.subraces[sub] ?? Object.values(k.subraces)[0]!;
  drawPortrait(canvas, k.look, sd.dress, sd.skin, sd.hair);
}
function showLeader(): void {
  const gw = grandView.world;
  const me = grandView.me();
  if (!gw || !me) return;
  const g = gw.config as GrandConfig;
  const skill = (n: number) => '●'.repeat(n) + '○'.repeat(Math.max(0, 6 - n));
  const fam = familyOf(gw, me);
  const nation = me.nation !== null ? gw.nations[me.nation] : undefined;
  const m = $('modal');
  m.innerHTML = `<div class="box wide"><div class="leader-top"><canvas width="64" height="96" id="leader-big"></canvas><div><b style="font-size:15px">${escapeHtml(me.name)} ${escapeHtml(me.dynasty)}</b><div>${escapeHtml(g.ranks[me.rank]?.name ?? me.rank)} of ${escapeHtml(me.village?.name ?? 'no village')}${nation ? `, in ${escapeHtml(nation.name)}` : ''}</div><div class="muted">Age ${ageOf(gw, me)}. ${escapeHtml(g.peoples.kinds[me.race]?.subraces[me.sub]?.name ?? '')} (${escapeHtml(g.peoples.kinds[me.race]?.name ?? me.race)}).</div><div class="muted small">Gold ${Math.floor(me.gold)}, prestige ${Math.floor(me.prestige)}, favour with the crown ${Math.floor(me.favour)}.</div></div></div>
  <div><h3>Skills</h3><div class="small">Rule ${skill(me.adm)} <span class="muted">running lands and taxes</span><br>Talk ${skill(me.dip)} <span class="muted">dealing with other rulers</span><br>War ${skill(me.mil)} <span class="muted">leading men in battle</span><br>Magic ${skill(me.mag)} <span class="muted">the arcane arts</span></div></div>
  <div><h3>Values</h3><div class="small"><b>${escapeHtml(g.ambitions[me.ambition]?.name ?? me.ambition)}:</b> ${escapeHtml(g.ambitions[me.ambition]?.desc ?? '')}${me.traits.map((t) => `<br><b>${escapeHtml(g.traits[t]?.name ?? t)}:</b> ${escapeHtml(g.traits[t]?.desc ?? '')}`).join('')}</div></div>
  <div><h3>Children: house ${escapeHtml(me.dynasty)}</h3>${fam.length ? fam.map((f) => `<div class="fam"><canvas width="64" height="96" data-fam="${f.id}"></canvas><span><b>${escapeHtml(f.name)}</b>, age ${ageOf(gw, f)}<br><span class="muted small">${f.rank === 'heir' ? (ageOf(gw, f) < 16 ? 'child' : 'grown, at home') : escapeHtml(g.ranks[f.rank]?.name ?? f.rank)}. ${f.traits.map((t) => escapeHtml(g.traits[t]?.name ?? t)).join(', ')}</span></span></div>`).join('') : '<div class="muted small">No living children.</div>'}</div>
  <div class="btns"><button id="close-menu" class="on">Close</button></div></div>`;
  m.classList.remove('hidden');
  paintPerson($<HTMLCanvasElement>('leader-big'), me.race, me.sub);
  for (const c of m.querySelectorAll<HTMLCanvasElement>('canvas[data-fam]')) {
    const f = gw.characters.find((x) => x.id === Number(c.dataset.fam));
    if (f) paintPerson(c, f.race, f.sub);
  }
  $('close-menu').onclick = () => m.classList.add('hidden');
}
$('leader').addEventListener('click', (e) => {
  if ((e.target as HTMLElement).closest('#leader-open')) showLeader();
});

function renderPeople(world: World, realm: Realm) {
  const c = config!;
  const people = snap!.villagers.filter((v) => v.realmId === realm.id);
  const groups = openJobs(c, realm.unlocked);
  const jobs = jobsNow(realm);
  const day = Math.floor(snap!.tick / c.time.ticksPerDay);
  const idle = people.filter((v) => v.role === null).length;
  const key = `${JSON.stringify(jobs)}|${idle}|${people.length}|${Math.round(realm.familiarity * 100)}|${people.map((v) => v.people[0]).join('')}|${realm.unlocked.length}|${day}|${[...openGroups].join(',')}|${realm.workforce.autoAssign}|${people.map((v) => `${v.role}${v.job}${v.skill}${v.eff}`).join('')}`;
  if (key === peopleKey) return;
  peopleKey = key;
  const total = (g: string) => (c.workforce.groups[g]?.jobs ?? []).reduce((s, j) => s + (jobs[j] ?? 0), 0);
  const plusTitle = (job: string | undefined, g: string) => {
    const target = job ?? groups.find((x) => x.group === g)!.jobs.slice().sort((a, b) => (jobs[b] ?? 0) - (jobs[a] ?? 0))[0]!;
    const who = nextFromIdle(world, realm, target);
    const name = c.jobs[target]?.name ?? target;
    if (!who) return job ? `No one is idle: takes one person from the biggest other ${c.workforce.groups[g]!.name} job (${retrainText(moveCost(world, realm, g, g), true)}).` : 'Nobody is idle: press − on another group first.';
    if (!who.prevRole || who.prevRole === target) return `+1 ${name} from the idle pool: ${who.prevRole ? 'back to their old job, ' : ''}no retraining needed.`;
    const from = groupOfJob(c, who.prevRole)!;
    const cost = moveCost(world, realm, from, g);
    const locked = from !== g && lockDaysLeft(world, realm, from) > 0 ? ` ${c.workforce.groups[from]!.name} is still locked for ${lockDaysLeft(world, realm, from)} days, so this costs extra.` : '';
    return `+1 ${name} from the idle pool (used to be ${c.jobs[who.prevRole]?.name ?? who.prevRole}): ${retrainText(cost, from === g)}.${locked}`;
  };
  const minusTitle = (name: string, g: string) => `−1 ${name}: the least skilled one goes to the idle pool (no cost now). Giving them another job later costs retraining.${lockDaysLeft(world, realm, g) > 0 ? '' : ` This locks ${c.workforce.groups[g]!.name} for ${c.workforce.lockDays} days.`}`;
  const rows = groups
    .filter(({ group }) => group !== 'security')
    .map(({ group, jobs: open }) => {
      const def = c.workforce.groups[group]!;
      const members = people.filter((v) => v.role && groupOfJob(c, v.role) === group);
      const avg = members.length ? Math.round(members.reduce((s, v) => s + v.skill, 0) / members.length) : 0;
      const training = members.filter((v) => v.eff < 1).length;
      const lock = lockDaysLeft(world, realm, group);
      const jobRows = open
        .map((j) => {
          const n = jobs[j] ?? 0;
          const atWork = people.filter((v) => v.role === j && v.job === j).length;
          const stuckHere = workforceProblems(world, realm).stuck[j] ?? 0;
          const name = c.jobs[j]?.name ?? j;
          return `<div class="job" title="${escapeHtml(c.jobs[j]?.help ?? '')}"><span>${name} <span class="muted small">${j === 'guard' ? '' : `${atWork} at work`}</span>${stuckHere ? ` <span class="bad small" title="These people have the job but no free workplace: build one, or move them.">${stuckHere} with nowhere to work</span>` : ''}</span><button class="step" data-step="-1" data-g="${group}" data-j="${j}" title="${escapeHtml(minusTitle(name, group))}">−</button><span class="n">${n}</span><button class="step" data-step="1" data-g="${group}" data-j="${j}" title="${escapeHtml(plusTitle(j, group))}">+</button></div>`;
        })
        .join('');
      const lockText = lock > 0 ? `<span class="lock" title="Changed recently: moving people out of ${def.name} costs extra for ${lock} more days.">🔒 ${lock}d</span>` : '<span title="Not locked: moves cost the normal amount.">unlocked</span>';
      const speed = Math.round((avg / 100) * c.workforce.proficiencyBonus * 100);
      return (
        `<div class="grp${openGroups.has(group) ? ' open' : ''}">` +
        `<div class="row"><span class="name">${def.name} <button class="toggle" data-toggle="${group}" title="Show the jobs in this group">${openGroups.has(group) ? '▾' : '▸'}</button></span><button class="step" data-step="-1" data-g="${group}" title="${escapeHtml(minusTitle(def.name, group))}">−</button><span class="n">${total(group)}</span><button class="step" data-step="1" data-g="${group}" title="${escapeHtml(plusTitle(undefined, group))}">+</button></div>` +
        `<div class="meta"><span title="Average skill in this group (0 to 100; at 100 they work 25% faster). Grows by 1 every 3 days of work.">skill ${avg}/100 <span class="${speed ? 'up' : 'muted'}">(+${speed}% speed)</span></span>${training ? `<span title="People still retraining after a move: they work slower for a while.">${training} retraining</span>` : ''}${lockText}</div>` +
        `<div class="jobs">${jobRows}</div></div>`
      );
    })
    .join('');
  const auto = realm.workforce.autoAssign;
  const mix = new Map<string, number>();
  for (const v of people) mix.set(v.people, (mix.get(v.people) ?? 0) + 1);
  const mixHtml = [...mix.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([id, n]) => `<span class="chip" title="${escapeHtml(peopleTraits(c, id))}">${n} ${c.peoples.kinds[id]?.name ?? id}</span>`)
    .join(' ');
  const strangers = realm.unrestParts.strangers ?? 0;
  $('people').innerHTML =
    `<div class="peoples" style="margin-bottom:8px"><div><b>Peoples</b> ${mixHtml}</div>` +
    (mix.size > 1
      ? `<div class="small muted" title="A mixed village learns from every people in it, but strangers grumble until they get used to each other (familiarity grows every day).">Getting used to each other: ${Math.round(realm.familiarity * 100)}%${strangers >= 0.5 ? ` · unrest +${strangers.toFixed(0)} from strangers` : ''}</div>`
      : `<div class="small muted" title="A village of one people learns a little faster (close-knit). Migrant bands of other peoples sometimes ask to join: they bring their own strengths.">One people: close-knit, learns a little faster.</div>`) +
    `</div>` +
    problemsHtml(world, realm) +
    `<div style="margin-bottom:8px">Idle pool: <b class="${idle ? 'bad' : ''}">${idle}</b> <span class="muted small">${idle ? 'doing nothing: press + on a job, or use the button above' : 'everyone has a job'}</span></div>` +
    `<details class="small" style="margin-bottom:8px"><summary>How jobs, skill and tools work</summary><div class="muted">` +
    `<p><b>Jobs:</b> every villager has one job. Press + on a job to give it one more person (from the idle pool first), − to send one back to the idle pool. Workshop jobs (Milling, Sawing, Smithing...) need their building: without a Mill, a miller has nothing to do. Farming, Wood, Stone, Fishing and Herbs work by hand when no building is free.</p>` +
    `<p><b>Skill (0 to 100):</b> each of the four groups gets better with practice, +1 every ${Math.round(1 / c.workforce.proficiencyPerDay)} days of work. At 100 they work ${Math.round(c.workforce.proficiencyBonus * 100)}% faster. Moving someone to another group keeps only ${Math.round(c.workforce.switchKeep * 100)}% of their skill and they work at half speed for ${c.workforce.switchDays} days while they learn. Moving inside a group (Farming to Wood) is cheap.</p>` +
    `<p><b>🔒 Lock:</b> after you change a group it is locked for ${c.workforce.lockDays} days. You can still move people, it just costs more. Plan changes, don't shuffle every day.</p>` +
    `<p><b>Tools:</b> a worker with tools works ${Math.round((c.tools.bonus - 1) * 100)}% faster. Tools are handed out from the store automatically and wear out after ${c.tools.lifeWorkDays} working days. Make more at a Smithy (Mine → Smelter → Smithy: ore and wood become metal, metal and wood become tools) or buy them at a Market.</p>` +
    `</div></details>` +
    rows +
    `<label class="small" title="Where newborns and newcomers go.">New villagers join: <select id="autoassign">${[`<option value=""${auto === null ? ' selected' : ''}>the idle pool</option>`, ...groups.map((g) => `<option value="${g.group}"${auto === g.group ? ' selected' : ''}>${c.workforce.groups[g.group]!.name}</option>`)].join('')}</select></label>` +
    `${openJobs(c, realm.unlocked).some((g) => g.group === 'security') ? `<div class="muted small" style="margin-top:6px">Soldiers: ${jobsNow(realm).guard ?? 0}, raised in the Soldiers tab.</div>` : '<div class="muted small" style="margin-top:6px">Soldiers open when you build a Watchtower (Defence).</div>'}`;
}

$('warn').addEventListener('click', () => {
  if ($('warn').dataset.go === 'people') openTab('people');
});
$('rank').addEventListener('click', () => toggleMap(true));
function peopleClick(e: Event) {
  const t = e.target as HTMLElement;
  if (t.closest('#fix-workforce')) {
    const realm = myRealm();
    const world = worldView();
    if (realm && world) fixWorkforce(world, realm);
    return;
  }
  const toggle = t.closest<HTMLButtonElement>('button[data-toggle]');
  if (toggle) {
    const g = toggle.dataset.toggle!;
    if (openGroups.has(g)) openGroups.delete(g);
    else openGroups.add(g);
    peopleKey = '';
    updateHud();
    return;
  }
  const b = t.closest<HTMLButtonElement>('button[data-step]');
  const realm = myRealm();
  const world = worldView();
  if (!b || !realm || !world || !config) return;
  const group = b.dataset.g!;
  const job = b.dataset.j;
  const people = snap!.villagers.filter((v) => v.realmId === realm.id).length;
  const result = applyStep(config, jobsNow(realm), people, openJobs(config, realm.unlocked), job ? { group, job } : { group }, Number(b.dataset.step) as 1 | -1);
  if ('error' in result) return toast(result.error);
  // An early switch between groups asks first.
  const added = Object.keys(result.jobs).find((j) => (result.jobs[j] ?? 0) > (jobsNow(realm)[j] ?? 0));
  const who = added ? nextFromIdle(world, realm, added) : undefined;
  const from = who?.prevRole ? groupOfJob(config, who.prevRole) : null;
  const send = () => sendWorkforce(result.jobs);
  if (added && from && from !== group && lockDaysLeft(world, realm, from) > 0 && !skipConfirm) {
    const cost = moveCost(world, realm, from, group);
    return confirmModal(
      `Early switch: ${config.workforce.groups[from]!.name} was changed recently and stays locked for ${lockDaysLeft(world, realm, from)} more days. Moving this person to ${config.jobs[added]?.name ?? added} now: ${retrainText(cost, false)}. Waiting until the lock ends makes it cheaper.`,
      'Move them anyway',
      send,
    );
  }
  send();
}
$('people').addEventListener('click', peopleClick);
$('raise').addEventListener('click', peopleClick);
$('people').addEventListener('change', (e) => {
  const t = e.target as HTMLSelectElement;
  const realm = myRealm();
  if (t.id !== 'autoassign' || !realm) return;
  send({ type: 'SetWorkforce', realmId: realm.id, jobs: jobsNow(realm), autoAssign: t.value || null });
});

/** Idle people, people whose job has no workplace, and workers without tools. */
function workforceProblems(world: World, realm: Realm): { idle: number; stuck: Record<string, number>; stuckTotal: number; noTools: number; workers: number } {
  const people = snap!.villagers.filter((v) => v.realmId === realm.id);
  // Structural, so it doesn't flicker: workshop jobs (no gathering by hand) beyond their built workplaces.
  void world;
  const jobs = jobsNow(realm);
  const cap: Record<string, number> = {};
  for (const b of snap!.buildings) {
    if (b.realmId !== realm.id || !b.built) continue;
    const def = config!.buildings[b.type];
    if (def?.job && def.workers) cap[def.job] = (cap[def.job] ?? 0) + def.workers;
  }
  const stuck: Record<string, number> = {};
  for (const [j, n] of Object.entries(jobs)) {
    const def = config!.jobs[j];
    if (!def || def.gather || def.soldier || j === 'build' || !n) continue;
    const over = n - (cap[j] ?? 0);
    if (over > 0) stuck[j] = over;
  }
  const workers = people.filter((v) => v.role && !config!.jobs[v.role]?.soldier);
  return {
    idle: people.filter((v) => v.role === null).length,
    stuck,
    stuckTotal: Object.values(stuck).reduce((s, n) => s + n, 0),
    noTools: workers.filter((v) => !v.hasTool).length,
    workers: workers.length,
  };
}

/** Free workplace slots per job: built workplaces minus the people already assigned to that job. */
function freeSlots(realm: Realm, jobs: Headcounts): Record<string, number> {
  const cap: Record<string, number> = {};
  for (const b of snap!.buildings) {
    if (b.realmId !== realm.id || !b.built) continue;
    const def = config!.buildings[b.type];
    if (def?.job && def.workers) cap[def.job] = (cap[def.job] ?? 0) + def.workers;
  }
  const out: Record<string, number> = {};
  for (const [j, n] of Object.entries(cap)) out[j] = Math.max(0, n - (jobs[j] ?? 0));
  return out;
}

function problemsHtml(world: World, realm: Realm): string {
  const p = workforceProblems(world, realm);
  const lines: string[] = [];
  if (p.idle) lines.push(`<b>${p.idle} ${p.idle === 1 ? 'person is' : 'people are'} idle</b>: they eat but don't work.`);
  for (const [j, n] of Object.entries(p.stuck)) {
    const where = Object.values(config!.buildings).find((b) => b.job === j)?.name;
    lines.push(`<b>${n} ${config!.jobs[j]?.name ?? j}</b> ${n === 1 ? 'has' : 'have'} nowhere to work${where ? `: build a ${where} or move them` : ''}.`);
  }
  if (p.noTools && (realm.stock.tools ?? 0) < 1) lines.push(`${p.noTools} of ${p.workers} workers have no tools (they work slower). See "How jobs, skill and tools work" below.`);
  if (!lines.length) return '';
  const fixable = p.idle + p.stuckTotal > 0;
  return `<div class="den" style="margin-bottom:8px"><b class="bad">Needs your attention</b><div class="rows">${lines.join('<br>')}</div>${fixable ? `<button id="fix-workforce" title="Idle people and workers with nowhere to work go to free workplaces first, the rest to Farming. You can change it after.">Put everyone to work</button>` : ''}</div>`;
}

/** One click: idle people and stuck workers go where there are free workplaces, the rest to farming. */
function fixWorkforce(world: World, realm: Realm) {
  const probs = workforceProblems(world, realm);
  const jobs: Headcounts = { ...jobsNow(realm) };
  let spare = probs.idle;
  for (const [j, n] of Object.entries(probs.stuck)) {
    jobs[j] = Math.max(0, (jobs[j] ?? 0) - n);
    spare += n;
  }
  const open = new Set(openJobs(config!, realm.unlocked).flatMap((g) => g.jobs));
  const free = freeSlots(realm, jobs);
  for (const [j, n] of Object.entries(free).sort((a, b) => b[1] - a[1])) {
    if (!open.has(j) || config!.jobs[j]?.soldier) continue;
    const take = Math.min(n, spare);
    jobs[j] = (jobs[j] ?? 0) + take;
    spare -= take;
  }
  if (spare > 0) jobs.food = (jobs.food ?? 0) + spare;
  sendWorkforce(jobs);
  toast('Done: everyone has somewhere to work.');
}

function sendWorkforce(jobs: Headcounts) {
  const realm = myRealm();
  if (!realm) return;
  // Show it straight away; the next update from the server confirms it.
  pendingJobs = { jobs, at: performance.now() };
  peopleKey = '';
  send({ type: 'SetWorkforce', realmId: realm.id, jobs });
  updateHud();
}

function confirmModal(text: string, yes: string, onYes: () => void) {
  const m = $('modal');
  m.innerHTML = `<div class="box"><div>${escapeHtml(text)}</div><label class="small"><input type="checkbox" id="modal-skip"> Don't ask again this session</label><div class="btns"><button id="modal-no">Cancel</button><button id="modal-yes" class="on">${escapeHtml(yes)}</button></div></div>`;
  m.classList.remove('hidden');
  $('modal-no').onclick = () => m.classList.add('hidden');
  $('modal-yes').onclick = () => {
    skipConfirm = ($('modal-skip') as HTMLInputElement).checked;
    m.classList.add('hidden');
    onYes();
  };
}

function renderActivity(realm: Realm) {
  const people = snap!.villagers.filter((v) => v.realmId === realm.id);
  const counts = { working: 0, walking: 0, carrying: 0, resting: 0, idle: 0, sick: 0, striking: 0, soldiers: 0 };
  for (const v of people) {
    if (v.role === 'guard') counts.soldiers++;
    else if (v.sick) counts.sick++;
    else if (v.striking) counts.striking++;
    else if (v.state === 'working') counts.working++;
    else if (v.state === 'toStore' || v.state === 'toFetch') counts.carrying++;
    else if (v.state === 'resting' || v.state === 'toRest') counts.resting++;
    else if (v.state === 'toWork') counts.walking++;
    else counts.idle++;
  }
  const sites = snap!.buildings.filter((b) => b.realmId === realm.id && !b.built).length;
  $('activity').innerHTML =
    `${counts.working} working, ${counts.walking} walking to work, ${counts.carrying} carrying goods home, ${counts.resting} resting, ${counts.idle} standing around${counts.soldiers ? `, ${counts.soldiers} soldiers` : ''}${counts.sick ? `, <span class="down">${counts.sick} sick</span>` : ''}${counts.striking ? `, <span class="down">${counts.striking} on strike</span>` : ''}.` +
    `<br><span class="muted">${sites ? `${sites} building site(s) waiting for builders.` : 'Nothing under construction.'} Births so far: ${realm.births}. Deaths: ${realm.deaths}.</span>`;
}


// ---- Troops: designs, gear, ranks, forge ----
let editingDesign: number | 'new' | null = null;
const sq_stock = (realm: Realm) => ['metal', 'wood', 'planks', 'hide', 'tools', 'coin'].map((r) => Math.floor(realm.stock[r] ?? 0)).join(',');
const SLOT_NAMES = { weapon: 'Weapon', armour: 'Armour', shield: 'Shield' } as const;

function gearName(id: string): string {
  return id ? (config!.troops.gear[id]?.name ?? id) : 'none';
}

function gearTip(id: string): string {
  const g = config!.troops.gear[id];
  if (!g) return '';
  const bits = [g.attack ? `+${Math.round(g.attack * 100)}% attack` : '', g.defence ? `${Math.round(g.defence * 100)}% fewer wounds` : '', g.ranged ? 'strikes from a distance' : '', Object.keys(g.cost).length ? `costs ${costLabel(worldView()!, g.cost)} each` : 'free', g.needs ? `needs a ${config!.buildings[g.needs]?.name ?? g.needs}` : ''].filter(Boolean);
  return `${g.name}: ${g.desc} ${bits.join(', ')}.`;
}

function squadTroops(world: World, realm: Realm, sq: Squad, members: Snapshot['villagers']): string {
  const c = config!;
  const designs = realm.troopDesigns ?? [];
  const pick = `<select data-assign="${sq.id}" title="Which kind of soldier this squad is.">${designs.map((d) => `<option value="${d.id}"${d.id === sq.design ? ' selected' : ''}>${escapeHtml(d.name)}</option>`).join('')}</select>`;
  const plan = equipPlan(world, realm, sq);
  const equip = plan.problem
    ? `<span class="muted small">${escapeHtml(plan.problem)}</span>`
    : plan.changes === 0
      ? '<span class="muted small">All carry their gear.</span>'
      : `<button data-equip="${sq.id}" title="Hand out the design's gear. Spare gear in the armoury is used first; old gear goes back to the armoury.">Equip (${escapeHtml(costLabel(world, plan.cost))})</button>`;
  const ready = members.filter((v) => readyToPromote(world, v as never));
  const promote = ready.length ? `<button data-promote="${sq.id}" title="Soldiers with enough experience rise a rank: stronger in every fight.">Promote ${ready.length} (${promoteCost(world, ready as never)} coin)</button>` : '';
  const rows = members
    .map((v) => {
      const r = rankOf(v as never);
      const next = c.troops.ranks[r + 1];
      const xp = v.xp ?? 0;
      const prev = c.troops.ranks[r]!.xp;
      const pct = next ? Math.min(100, Math.round(((xp - prev) / (next.xp - prev)) * 100)) : 100;
      const k = kitOf(v as never);
      const kit = [k.weapon, k.armour, k.shield].filter((g) => g && g !== 'club').map(gearName).join(', ') || 'club only';
      const power = Math.round(soldierEdge(world, v as never) * 100);
      const def = Math.round(soldierDefence(world, v as never) * 100);
      return `<div class="trooper" title="${escapeHtml(`${v.name ?? 'Soldier'}: ${c.troops.ranks[r]!.name}, ${Math.floor(xp)} experience${next ? ` (${next.name} at ${next.xp})` : ''}. Power ${power}% from rank and gear, ${def}% fewer wounds.`)}"><span>${'★'.repeat(r)}${'☆'.repeat(Math.max(0, c.troops.ranks.length - 1 - r))} ${escapeHtml(v.name?.split(' ')[0] ?? 'Soldier')}</span><span class="muted">${escapeHtml(kit)}</span><span class="xpbar"><i style="width:${pct}%"></i></span></div>`;
    })
    .join('');
  return `<div class="trooprow">Design ${pick} ${equip} ${promote}</div><div class="troopers">${rows}</div>`;
}

function troopsPanel(world: World, realm: Realm): string {
  const c = config!;
  const designs = realm.troopDesigns ?? [];
  const slotSelect = (slot: 'weapon' | 'armour' | 'shield', value: string) => {
    const opts = Object.entries(c.troops.gear).filter(([, g]) => g.slot === slot);
    const none = slot === 'weapon' ? '' : `<option value=""${value === '' ? ' selected' : ''}>none</option>`;
    return `<label>${SLOT_NAMES[slot]} <select data-slot="${slot}">${none}${opts.map(([id, g]) => `<option value="${id}"${id === value ? ' selected' : ''}${gearProblem(world, realm, id, slot) ? ' class="muted"' : ''} title="${escapeHtml(gearTip(id))}">${g.name}${gearProblem(world, realm, id, slot) ? ' (locked)' : ''}</option>`).join('')}</select></label>`;
  };
  const list = designs
    .map((d) => {
      if (editingDesign === d.id) {
        return `<div class="design editing" data-design="${d.id}"><input data-dname value="${escapeHtml(d.name)}" maxlength="24"> ${slotSelect('weapon', d.weapon)} ${slotSelect('armour', d.armour)} ${slotSelect('shield', d.shield)} <button data-dsave="${d.id}">Save</button> <button data-dcancel>Cancel</button> <button data-ddelete="${d.id}" title="Squads using it keep their gear but have no design.">Delete</button></div>`;
      }
      const used = realm.squads.filter((s) => s.design === d.id).length;
      const locked = (['weapon', 'armour', 'shield'] as const).map((s) => gearProblem(world, realm, d[s], s)).find(Boolean);
      return `<div class="design" data-design="${d.id}"><b>${escapeHtml(d.name)}</b> <span class="muted">${[d.weapon, d.armour, d.shield].filter(Boolean).map((g) => `<span title="${escapeHtml(gearTip(g))}">${gearName(g)}</span>`).join(', ')}</span>${used ? ` <span class="muted small">· ${used} squad${used === 1 ? '' : 's'}</span>` : ''}${locked ? ` <span class="bad small">${escapeHtml(locked)}</span>` : ''} <button data-dedit="${d.id}">Edit</button></div>`;
    })
    .join('');
  const add =
    editingDesign === 'new'
      ? `<div class="design editing" data-design="new"><input data-dname placeholder="Name, e.g. Shield wall" maxlength="24"> ${slotSelect('weapon', 'spear')} ${slotSelect('armour', 'padded')} ${slotSelect('shield', '')} <button data-dsave="new">Add</button> <button data-dcancel>Cancel</button></div>`
      : designs.length < c.troops.maxDesigns
        ? '<button data-dnew>New design</button>'
        : '';
  const armoury = Object.entries(realm.armoury ?? {}).filter(([, n]) => n > 0).map(([g, n]) => `${n} ${gearName(g).toLowerCase()}`).join(', ');
  const forge = Object.entries(c.troops.gear)
    .filter(([id]) => id !== 'club')
    .map(([id, g]) => {
      const lvl = realm.forge?.[id] ?? 0;
      const locked = gearProblem(world, realm, id, g.slot);
      const max = lvl >= c.troops.forgeLevels;
      return `<div class="forge"><span title="${escapeHtml(gearTip(id))}">${g.name} ${'▮'.repeat(lvl)}${'▯'.repeat(c.troops.forgeLevels - lvl)}</span>${locked ? `<span class="muted small">${escapeHtml(locked)}</span>` : max ? '<span class="muted small">best it gets</span>' : `<button data-forge="${id}" title="+${Math.round(c.troops.forgeBonus * 100)}% for every soldier carrying it. Needs a Smithy.">Improve (${escapeHtml(costLabel(world, forgeCost(world, realm, id)))})</button>`}</div>`;
    })
    .join('');
  const ranks = c.troops.ranks.map((r, i) => `${'★'.repeat(i) || '–'} ${r.name}${i ? ` (${r.xp} xp, ${r.cost} coin)` : ''}: power x${r.power}`).join('<br>');
  return `<div class="muted small" style="margin-bottom:4px">Design the kinds of soldier you want, give each squad a design, then press Equip on the squad. Soldiers earn experience in every fight (and drilling at a Barracks, up to ${c.troops.ranks[c.troops.drillCap]?.name}); promote them for coin.</div>${list}${add}<details style="margin-top:6px"><summary>Ranks</summary><div class="small">${ranks}</div></details><details><summary>Forge: improve gear</summary>${forge}</details><div class="muted small" style="margin-top:4px">Armoury: ${armoury || 'empty'}</div>`;
}

$('troops').addEventListener('click', (e) => {
  const t = e.target as HTMLElement;
  const realmId = welcome!.realmId;
  const b = t.closest<HTMLButtonElement>('button');
  if (!b) return;
  if (b.dataset.dnew !== undefined) editingDesign = 'new';
  else if (b.dataset.dedit) editingDesign = Number(b.dataset.dedit);
  else if (b.dataset.dcancel !== undefined) editingDesign = null;
  else if (b.dataset.ddelete) {
    send({ type: 'Troops', realmId, action: 'deleteDesign', designId: Number(b.dataset.ddelete) });
    editingDesign = null;
  } else if (b.dataset.dsave) {
    const box = b.closest<HTMLElement>('[data-design]')!;
    const val = (sel: string) => box.querySelector<HTMLInputElement | HTMLSelectElement>(sel)?.value ?? '';
    const design = { name: val('[data-dname]'), weapon: val('[data-slot="weapon"]'), armour: val('[data-slot="armour"]'), shield: val('[data-slot="shield"]') };
    send({ type: 'Troops', realmId, action: 'design', design, ...(b.dataset.dsave === 'new' ? {} : { designId: Number(b.dataset.dsave) }) });
    editingDesign = null;
  } else if (b.dataset.forge) send({ type: 'Troops', realmId, action: 'forge', gear: b.dataset.forge });
  securityKey = '';
  updateHud();
});
$('squads').addEventListener('change', (e) => {
  const t = e.target as HTMLSelectElement;
  if (t.dataset.assign) send({ type: 'Troops', realmId: welcome!.realmId, action: 'assign', squadId: Number(t.dataset.assign), designId: Number(t.value) });
});

// ---- Security tab ----
let securityKey = '';
const ORDER_TEXT: Record<string, string> = { post: 'at its post', move: 'moving', attack: 'attacking', guard: 'guarding an area', scout: 'scouting' };
function squadPlace(world: World, realm: Realm, sq: { x: number; y: number }): string {
  const hut = snap!.buildings.find((b) => b.id === realm.hutId);
  if (!hut) return '';
  const d = Math.round(Math.hypot(sq.x - hut.x, sq.y - hut.y));
  return d <= 1 ? 'at the town hall' : `${d} tiles ${directionFrom(hut, sq)} of the town hall`;
}

function renderSecurity(world: World, realm: Realm) {
  const c = config!;
  const day = Math.floor(snap!.tick / c.time.ticksPerDay);
  const soldiers = snap!.villagers.filter((v) => v.realmId === realm.id && v.role === 'guard');
  const dens = snap!.dens.filter((d) => d.discoveredBy.includes(realm.id));
  const key = `${JSON.stringify(realm.squads.map((s) => [s.id, s.x, s.y, s.state, s.order.kind, s.order.x, s.order.y]))}|${soldiers.map((v) => `${v.hp}${v.eff}${v.squadId}${v.xp}${v.rank}${JSON.stringify(v.kit)}`).join('')}|${JSON.stringify([realm.troopDesigns, realm.armoury, realm.forge, sq_stock(realm), editingDesign])}|${dens.map((d) => `${d.id}${d.threat.toFixed(1)}${d.quietUntil}${d.raidAt?.x}`).join(',')}|${sel?.kind}${sel?.id}|${day}|${orderMode}`;
  if (key === securityKey) return;
  securityKey = key;
  const open = realm.unlocked.includes('job:guard');
  let html: string;
  if (!open) html = '<div class="muted">Build a <b>Watchtower</b> to open Security. Then put people into Security on the People tab: every 5 soldiers form a squad that you command here.</div>';
  else if (soldiers.length === 0) html = '<div class="muted">No soldiers yet. Press + above: every 5 soldiers form a squad that you move yourself.</div>';
  else {
    const fit = soldiers.filter((v) => v.hp >= c.squads.fitHp && !v.sick).length;
    html = `<div style="margin-bottom:6px">${soldiers.length} soldiers, ${fit} fit to fight. <span class="muted">Click a squad, then right-click the map.</span></div>`;
    html += realm.squads
      .map((sq) => {
        const members = soldiers.filter((v) => v.squadId === sq.id);
        const hp = members.length ? members.reduce((s, v) => s + v.hp, 0) / members.length : 0;
        const wounded = members.filter((v) => v.hp < 1).length;
        const training = members.filter((v) => v.eff < 1).length;
        const cond = [wounded ? `${wounded} wounded` : 'all healthy', training ? `${training} still training` : ''].filter(Boolean).join(', ');
        const state = sq.state === 'fighting' ? '<span class="bad">fighting!</span>' : sq.state === 'marching' ? `${ORDER_TEXT[sq.order.kind]} (on the way)` : ORDER_TEXT[sq.order.kind];
        const isSel = sel?.kind === 'squad' && sel.id === sq.id;
        const orders = isSel
          ? `<div class="orders">` +
            `<button data-order="move" class="${orderMode === 'move' ? 'on' : ''}" title="Then click a place on the map (or right-click the map any time).">Move</button>` +
            `<button data-order="guard" class="${orderMode === 'guard' ? 'on' : ''}" title="Then click a place: the squad waits there and meets any raid aimed within ${c.squads.guardRadius} tiles.">Guard / patrol</button>` +
            `<button data-order="scout" class="${orderMode === 'scout' ? 'on' : ''}" title="Then click a place: the squad walks there and finds dens within ${c.squads.scoutRadius} tiles of its path.">Scout</button>` +
            `<button data-order="post" title="Back to the Barracks, Watchtower or town hall to rest and heal.">Return to post</button>` +
            `</div><div class="muted small" style="margin-top:4px">Attack: right-click a den on the map, or press "Attack with..." on a den below.</div>`
          : '';
        const design = designOf(world, realm, sq);
        const ranks = c.troops.ranks.map((r, i) => [r.name, members.filter((v) => rankOf(v as never) === i).length] as const).filter(([, n]) => n > 0).map(([n, k]) => `${k} ${n.toLowerCase()}${k === 1 ? '' : 's'}`).join(', ');
        const troopInfo = `<div class="muted small">${design ? `<b>${escapeHtml(design.name)}</b>` : 'No design'} · ${ranks || 'recruits'}</div>${isSel ? squadTroops(world, realm, sq, members) : ''}`;
        return `<div class="squad${isSel ? ' sel' : ''}" data-squad="${sq.id}"><div class="top"><b>${sq.name}</b><span>${members.length} soldiers</span></div>${troopInfo}<div class="bar" title="Health ${Math.round(hp * 100)}%"><i style="width:${Math.round(hp * 100)}%;background:${hp < 0.5 ? 'var(--bad)' : 'var(--good)'}"></i></div><div>${state}, ${squadPlace(world, realm, sq)}</div><div class="muted small">${cond}${sq.order.by ? ` · last order by ${escapeHtml(sq.order.by)}` : ''}</div>${orders}</div>`;
      })
      .join('');
  }
  $('squads').innerHTML = html;
  $('troops').innerHTML = open ? troopsPanel(world, realm) : '<div class="muted small">Soldiers open with a Watchtower.</div>';
  const nGuard = jobsNow(realm).guard ?? 0;
  const idleNow = snap!.villagers.filter((v) => v.realmId === realm.id && v.role === null).length;
  $('raise').innerHTML = open
    ? `<div class="job"><span>Soldiers <span class="muted small">${idleNow ? `${idleNow} idle can join` : 'none idle: + takes a worker from the biggest job'}</span></span><button class="step" data-step="-1" data-g="security" data-j="guard" title="One soldier back to the idle pool.">−</button><span class="n">${nGuard}</span><button class="step" data-step="1" data-g="security" data-j="guard" title="One more soldier, from the idle pool first.">+</button></div><div class="muted small">Every 5 soldiers form a squad. Soldiers train like any group: skill grows with time, and they fight better at full skill.</div>`
    : '';
  $('dens').innerHTML = dens.length
    ? dens
        .map((d) => {
          const quiet = day < d.quietUntil;
          const level = threatLevel(world, d);
          const steps = ['Low', 'Medium', 'High', 'Severe'].indexOf(level) + 1;
          const meter = `<span class="meter" title="Threat: ${level}">${[1, 2, 3, 4].map((i) => `<i class="${i <= steps && !quiet ? 'f' : ''}"></i>`).join('')}</span>`;
          const isSel = sel?.kind === 'den' && sel.id === d.id;
          const drops = Object.entries(c.monsters.kinds[d.kind]?.drops ?? {})
            .map(([r, per]) => `${Math.floor(denStrength(world, d) * 1.5 * per)} ${c.resources[r]?.name.toLowerCase() ?? r}`)
            .join(', ');
          const activity = quiet
            ? `Cleared: quiet for ${d.quietUntil - day} more days.`
            : d.raidAt
              ? `<span class="bad">Raid coming in about ${Math.max(1, d.nextRaidDay - day)} days, aimed at ${escapeHtml(d.raidAt.what)}.</span>`
              : d.lastRaidDay >= 0
                ? `Last raid on day ${d.lastRaidDay + 1}. You will be warned about 3 days before the next.`
                : 'No raids yet. You will be warned about 3 days before one.';
          const details = isSel
            ? `<div class="rows">${activity}<br>Inside: about ${Math.max(1, Math.round(raidStrength(world, d) / c.monsters.strengthPerMonster))} ${monstersName(world, d).toLowerCase()} (raid strength ${raidStrength(world, d).toFixed(0)}).<br>To clear it: strength ${denStrength(world, d).toFixed(0)}, about ${soldiersNeeded(world, d)} fully trained soldiers.<br>Reward: ${drops || 'nothing much'}, and no raids from it for ${c.monsters.quietDays} days.</div>`
            : `<div class="rows">${activity}</div>`;
          const btns = `<span><button data-locate="${d.id}" title="Show it on the map">Locate</button>${quiet || sel?.kind !== 'squad' ? '' : ` <button data-deal="${d.id}" title="Order the selected squad to march there and attack. You can also right-click the den on the map.">Attack with ${escapeHtml(realm.squads.find((s) => s.id === sel!.id)?.name ?? 'squad')}</button>`}</span>`;
          return `<div class="den${quiet ? ' quiet' : ''}${isSel ? ' sel' : ''}" data-den="${d.id}"><div class="top"><span><b>${escapeHtml(denName(world, d))}</b> ${meter} ${quiet ? 'cleared' : level}</span>${btns}</div>${details}</div>`;
        })
        .join('')
    : '<div class="muted small">No dens found yet. Villagers find them when they work nearby, a squad on Scout finds them, and the first raid from a den reveals it.</div>';
}

$('squads').addEventListener('click', (e) => {
  const t = e.target as HTMLElement;
  if (t.closest('select')) return;
  const tb = t.closest<HTMLButtonElement>('button[data-equip], button[data-promote]');
  if (tb) {
    if (tb.dataset.equip) send({ type: 'Troops', realmId: welcome!.realmId, action: 'equip', squadId: Number(tb.dataset.equip) });
    else send({ type: 'Troops', realmId: welcome!.realmId, action: 'promote', squadId: Number(tb.dataset.promote) });
    securityKey = '';
    return;
  }
  const b = t.closest<HTMLButtonElement>('button[data-order]');
  const card = t.closest<HTMLElement>('[data-squad]');
  if (!card) return;
  const id = Number(card.dataset.squad);
  if (b) {
    const kind = b.dataset.order as 'move' | 'guard' | 'scout' | 'post';
    if (kind === 'post') {
      orderMode = null;
      send({ type: 'SquadOrder', realmId: welcome!.realmId, squadId: id, order: { kind: 'post' } });
    } else {
      orderMode = orderMode === kind ? null : kind;
      placing = null;
    }
  } else {
    sel = sel?.kind === 'squad' && sel.id === id ? null : { kind: 'squad', id };
    orderMode = null;
  }
  securityKey = '';
  updateHud();
});
$('dens').addEventListener('click', (e) => {
  const t = e.target as HTMLElement;
  const den = snap?.dens.find((d) => d.id === Number(t.closest<HTMLElement>('[data-den]')?.dataset.den));
  if (!den) return;
  if (t.closest('button[data-deal]') && sel?.kind === 'squad') send({ type: 'SquadOrder', realmId: welcome!.realmId, squadId: sel.id, order: { kind: 'attack', denId: den.id } });
  else if (t.closest('button[data-locate]')) locate(den.x, den.y, den.id);
  else sel = sel?.kind === 'den' && sel.id === den.id ? null : { kind: 'den', id: den.id };
  securityKey = '';
  updateHud();
});

// ---- Economy tab ----
function renderGoods(world: World, realm: Realm) {
  const rows = Object.entries(config!.resources)
    .filter(([r]) => (realm.stock[r] ?? 0) >= 0.5 || realm.lastDayChange?.[r] || ['grain', 'wood', 'stone', 'tools', 'coin'].includes(r))
    .map(([r, def]) => {
      const amount = realm.stock[r] ?? 0;
      const cap = r === 'coin' ? Infinity : storageCap(world, realm.id, r);
      const d = realm.lastDayChange?.[r] ?? 0;
      const delta = Math.abs(d) < 0.05 ? '' : `<span class="${d > 0 ? 'up' : 'down'}">${d > 0 ? '+' : ''}${Math.abs(d) >= 10 ? Math.round(d) : d.toFixed(1)}</span>`;
      const kind = def.nourishment > 0 ? `food, ${def.nourishment} meal${def.nourishment === 1 ? '' : 's'} each` : def.storage === 'food' ? 'kept with food' : r === 'coin' ? 'money' : 'material';
      const full = cap !== Infinity && amount >= cap - 0.5;
      const inUse = r === 'tools' ? ` (+${snap!.villagers.filter((v) => v.realmId === realm.id && v.hasTool).length} in use)` : '';
      return `<tr title="${escapeHtml(`${def.name}: ${kind}${def.spoilPerDay ? `, spoils ${(def.spoilPerDay * 100).toFixed(1)}% a day` : ''}.`)}"><td><span class="swatch" style="display:inline-block;width:8px;height:8px;background:${def.color}"></span> ${def.name}</td><td style="text-align:right${full ? ';color:var(--accent)' : ''}">${Math.floor(amount)}${inUse}</td><td class="muted">${cap === Infinity ? '' : `/ ${Math.round(cap)}`}</td><td style="text-align:right">${delta}</td></tr>`;
    })
    .join('');
  const html = `<table style="width:100%;border-collapse:collapse">${rows}</table><div class="muted small" style="margin-top:4px">Amount, storage, and the change over the last full day. Yellow means storage is full: build a Storehouse or Granary.</div>`;
  const el = $('goods');
  if (el.dataset.html !== html) {
    el.dataset.html = html;
    el.innerHTML = html;
  }
}

// ---- Caravans (Economy tab) ----
let caravanKey = '';
let caravanRes = 'wood';
function renderCaravans(world: World, realm: Realm) {
  const has = snap!.buildings.some((b) => b.realmId === realm.id && b.built && b.type === 'market');
  $('caravan-section').classList.toggle('hidden', !has);
  if (!has) return;
  const cc = config!.caravan;
  const day = Math.floor(snap!.tick / config!.time.ticksPerDay);
  const ids = tradeable(config!);
  const have = Math.floor(realm.stock[caravanRes] ?? 0);
  const amounts = [...new Set([50, 100, 200, Math.min(cc.maxAmount, have)])].filter((n) => n >= cc.minAmount && n <= cc.maxAmount && n <= have).sort((a, b) => a - b);
  const key = `${caravanRes}|${have}|${day}|${JSON.stringify(realm.caravans ?? [])}|${Math.round(sellPrice(world, caravanRes) * 10)}`;
  if (key === caravanKey) return;
  caravanKey = key;
  const out = (realm.caravans ?? []).map((c) => `<div class="small">${c.amount} ${escapeHtml(config!.resources[c.resource]?.name.toLowerCase() ?? c.resource)} to ${escapeHtml(c.to)}: back in ${Math.max(0, c.back - day)} days with about ${c.coin} coin.</div>`).join('');
  const buttons = amounts
    .map((n) => {
      const p = caravanProblem(world, realm, caravanRes, n);
      return `<button data-caravan="${n}"${p ? ` data-short="1" title="${escapeHtml(p)}"` : ` title="About ${caravanValue(world, caravanRes, n)} coin (selling here: ${Math.round(sellPrice(world, caravanRes) * n)})"`}>${n === have && ![50, 100, 200].includes(n) ? `All ${n}` : n}</button>`;
    })
    .join(' ');
  $('caravans').innerHTML =
    `<div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap"><select id="caravan-res">${ids.map((r) => `<option value="${r}"${r === caravanRes ? ' selected' : ''}>${escapeHtml(config!.resources[r]?.name ?? r)} (${Math.floor(realm.stock[r] ?? 0)})</option>`).join('')}</select>${buttons || `<span class="muted small">You need at least ${cc.minAmount} of it.</span>`}</div>` +
    `<div class="muted small" style="margin:4px 0">Pays about ${Math.round(cc.priceMult * 100 - 100)}% more than selling here, comes back in ${cc.days} days. ${Math.round(cc.lossChance * 100)}% chance bandits take half. At most ${cc.maxOut} on the road.${realm.allies?.length ? ` Your allies' roads: +${Math.min(2, realm.allies.length) * 10}% coin and half the bandits (the ally takes a 5% toll).` : ' Allied villages make caravans pay more and travel safer.'}</div>` +
    (out || '<div class="muted small">No caravans on the road.</div>');
}
$('caravans').addEventListener('change', (e) => {
  const s = e.target as HTMLSelectElement;
  if (s.id === 'caravan-res') {
    caravanRes = s.value;
    caravanKey = '';
  }
});
$('caravans').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-caravan]');
  if (!b || !welcome) return;
  if (b.dataset.short) return toast(b.title);
  send({ type: 'Caravan', realmId: welcome.realmId, resource: caravanRes, amount: Number(b.dataset.caravan) });
  caravanKey = '';
});

const GIFT_GOODS = ['grain', 'bread', 'fish', 'wood', 'stone', 'planks', 'tools', 'metal', 'coin'];
/** Buttons in the Diplomacy tab and on another village's card: alliances, envoys, gifts, fly-to. */
function diploClick(e: Event): boolean {
  if (hamletClick(e)) return true;
  const t = e.target as HTMLElement;
  const m = t.closest<HTMLButtonElement>('button[data-march]');
  if (m && welcome && sel?.kind === 'squad') {
    send({ type: 'SquadOrder', realmId: welcome.realmId, squadId: sel.id, order: { kind: 'attack', targetRealm: Number(m.dataset.march) } });
    diploKey = '';
    inspectKey = '';
    return true;
  }
  const a = t.closest<HTMLButtonElement>('button[data-ally]');
  if (a && welcome) {
    if (a.dataset.short) {
      toast(a.title);
      return true;
    }
    send({ type: 'Alliance', realmId: welcome.realmId, to: Number(a.dataset.to), action: a.dataset.ally as 'propose' | 'accept' | 'decline' | 'break' | 'envoy' | 'war' | 'peace' | 'acceptPeace' });
    diploKey = '';
    inspectKey = '';
    return true;
  }
  const g = t.closest<HTMLButtonElement>('button[data-give]');
  if (g && welcome) {
    const to = Number(g.dataset.give);
    const s2 = g.parentElement?.querySelector<HTMLSelectElement>('select[data-give-res]');
    send({ type: 'Give', realmId: welcome.realmId, to, resource: s2?.value ?? 'grain', amount: Number(g.dataset.n) });
    return true;
  }
  if (t.closest('select, button')) return false;
  const card = t.closest<HTMLElement>('[data-dcard]');
  if (card) {
    const [kind, idText] = card.dataset.dcard!.split(':');
    const id = Number(idText);
    if (kind === 'h') {
      const h = myRealm()?.hamlets.find((x) => x.id === id);
      if (h) {
        locate(h.x, h.y);
        sel = { kind: 'hamlet', id };
      }
    } else {
      const r = snap?.realms.find((x) => x.id === id);
      const hut = snap?.buildings.find((x) => x.id === r?.hutId);
      if (hut) {
        locate(hut.x, hut.y);
        sel = { kind: 'building', id: hut.id };
      }
    }
    diploKey = '';
    updateHud();
    return true;
  }
  return false;
}
$('diplo').addEventListener('click', (e) => {
  diploClick(e);
});

let diploKey = '';
/** One other player (or computer) village: what you know of it and what you can do. */
function realmCard(world: World, realm: Realm, other: Realm, full: boolean): string {
  const hut = snap!.buildings.find((x) => x.id === other.hutId);
  if (!hut) return '';
  const me = myHutAt();
  const ally = !!realm.allies?.includes(other.id);
  const envoy = (realm.envoys?.[other.id] ?? -1) >= today();
  const acc = intelAccuracy(config!, me, hut, { ally, envoy });
  const people = snap!.villagers.filter((v) => v.realmId === other.id);
  const fighters = people.filter((v) => v.squadId !== null).length;
  const pop = estimate(people.length, acc, other.id * 5 + 1, today());
  const men = estimate(fighters, acc, other.id * 5 + 2, today());
  const player = snap!.players.find((p) => p.realmId === other.id);
  const dist = Math.round(Math.hypot(hut.x - me.x, hut.y - me.y));
  const where = `${dist} tiles ${compass(hut.x - me.x, hut.y - me.y)}`;
  let acts = '';
  const war = realm.wars?.find((w) => w.with === other.id);
  if (war) {
    const theirs = other.wars?.find((w) => w.with === realm.id);
    acts += `<div class="warline"><span class="bad"><b>At war</b></span> <span class="small">since day ${war.since + 1} · killed ${war.kills}, lost ${war.losses} · sacked them ${war.sacked}x, sacked by them ${war.wasSacked}x</span></div>`;
    acts += `<div class="muted small">Select a squad and right-click their town hall to march on it. Squads at their post or on guard fight raiders who come near.</div>`;
    if (sel?.kind === 'squad') acts += `<button data-march="${other.id}" title="March the selected squad to their town hall. If nobody defends it, your soldiers sack it.">March ${escapeHtml(realm.squads.find((q) => q.id === sel!.id)?.name ?? 'squad')} on ${escapeHtml(other.name)}</button> `;
    if (war.peaceOffer) acts += `<span class="good small">They offer peace</span> <button data-ally="acceptPeace" data-to="${other.id}">Accept peace</button>`;
    else if (theirs?.peaceOffer) acts += '<span class="muted small">Peace offered, waiting for an answer.</span>';
    else acts += `<button data-ally="peace" data-to="${other.id}" title="Ask for peace. Computer villages agree when the war goes badly for them, or after a while.">Offer peace</button>`;
  } else if (ally) acts += `<span class="good small">Allied</span> <button data-ally="break" data-to="${other.id}" title="End the alliance">Break alliance</button>`;
  else if (realm.allyOffers?.includes(other.id)) acts += `<span class="good small">Offers you an alliance</span> <button data-ally="accept" data-to="${other.id}">Accept</button><button data-ally="decline" data-to="${other.id}">Decline</button>`;
  else if (other.allyOffers?.includes(realm.id)) acts += '<span class="muted small">Alliance offered, waiting for an answer.</span>';
  else acts += `<button data-ally="propose" data-to="${other.id}" title="Allies send riders when raiders come, and each ally makes your study 10% faster (up to 3 allies).">Offer alliance</button>`;
  if (!war && !ally) acts += ` <button class="danger" data-ally="war" data-to="${other.id}" title="Declare war: from then on your squads and theirs fight wherever they meet, and you can march on their town hall to sack it.">Declare war</button>`;
  const k = config!.intel;
  acts += envoy ? ` <span class="muted small">Your envoy is there until day ${(realm.envoys?.[other.id] ?? 0) + 1}.</span>` : ` <button data-ally="envoy" data-to="${other.id}" title="Your envoy stays ${k.envoyDays} days: you see their numbers much more clearly.">Send an envoy (${Object.entries(k.envoyCost).map(([r, n]) => `${n} ${r}`).join(', ')})</button>`;
  if (full) acts += `<div style="margin-top:3px"><select data-give-res="${other.id}">${GIFT_GOODS.map((g) => `<option value="${g}">${config!.resources[g]?.name ?? g}</option>`).join('')}</select> <button data-give="${other.id}" data-n="10">Send 10</button><button data-give="${other.id}" data-n="50">Send 50</button></div>`;
  const on = sel?.kind === 'building' && sel.id === hut.id;
  void world;
  return `<div class="dcard${on ? ' on' : ''}" data-dcard="r:${other.id}" title="Click to fly there"><div class="top"><span class="dot" style="background:${colorOf(other.id)}"></span><b>${escapeHtml(other.name)}</b><span class="muted small">${!player || player.bot ? 'computer' : player.online ? 'online' : 'away'}</span></div>
    <div class="small">${rangeText(pop)} people · ${rangeText(men)} soldiers · ${escapeHtml(hallName(world, other))}</div>
    <div class="muted small">${where}</div>
    <div class="kn">What you know: ${Math.round(acc * 100)}%${envoy ? ' (envoy)' : ally ? ' (ally)' : ''}</div><div class="bar"><div style="width:${Math.round(acc * 100)}%"></div></div>
    <div class="acts">${acts}</div></div>`;
}
function hamletCard(world: World, realm: Realm, h: Hamlet): string {
  const me = myHutAt();
  const k = hamletIntel(h);
  const dist = Math.round(Math.hypot(h.x - me.x, h.y - me.y));
  const on = sel?.kind === 'hamlet' && sel.id === h.id;
  return `<div class="dcard${on ? ' on' : ''}" data-dcard="h:${h.id}" title="Click to fly there"><div class="top"><span class="dot" style="background:${h.status === 'yours' ? colorOf(realm.id) : h.status === 'pact' ? '#e8c252' : '#9a9a9a'}"></span><b>${escapeHtml(h.name)}</b><span class="muted small">small village</span></div>
    <div class="small">${hamletLine(world, realm, h)}</div>
    <div class="muted small">${dist} tiles ${compass(h.x - me.x, h.y - me.y)}</div>
    <div class="kn">What you know: ${Math.round(k.acc * 100)}%${(h.envoyUntil ?? -1) >= today() ? ' (envoy)' : ''}</div><div class="bar"><div style="width:${Math.round(k.acc * 100)}%"></div></div>
    <div class="acts">${hamletButtons(world, realm, h)}</div></div>`;
}
function compass(dx: number, dy: number): string {
  if (Math.abs(dx) < 2 && Math.abs(dy) < 2) return 'away';
  const a = (Math.atan2(-dy, dx) * 180) / Math.PI;
  const names = ['east', 'north-east', 'north', 'north-west', 'west', 'south-west', 'south', 'south-east'];
  return names[(Math.round(a / 45) + 8) % 8]!;
}
function renderDiplo(world: World, realm: Realm) {
  const others = snap!.realms.filter((r) => r.id !== realm.id);
  const key = JSON.stringify([others.map((r) => [r.id, r.allyOffers, r.wars, snap!.villagers.filter((v) => v.realmId === r.id).length]), realm.wars, realm.allies, realm.allyOffers, realm.envoys, realm.hamlets, today(), sel, snap!.players.map((p) => p.online), Math.floor((realm.stock.coin ?? 0) / 5)]);
  if (key === diploKey) return;
  diploKey = key;
  const me = myHutAt();
  const d = (p: { x: number; y: number }) => Math.hypot(p.x - me.x, p.y - me.y);
  const cards: [number, string][] = [];
  for (const o of others) {
    const hut = snap!.buildings.find((x) => x.id === o.hutId);
    if (hut) cards.push([d(hut), realmCard(world, realm, o, true)]);
  }
  for (const h of realm.hamlets ?? []) cards.push([d(h), hamletCard(world, realm, h)]);
  cards.sort((a, b) => a[0] - b[0]);
  $('diplo').innerHTML =
    `<div class="muted small" style="margin-bottom:6px">Every village in this land, nearest first: other players and computer-run villages. Click one to fly there. Their numbers are your best guess: the further away, the vaguer. An alliance or an envoy makes them sharper.</div>` +
    (cards.length ? cards.map((c) => c[1]).join('') : '<div class="muted">No other villages nearby.</div>');
}

// ---- Events: a pop-up in the middle of the screen, and the Events tab ----
let eventKey = '';
/** One event card: title, story, and a button per choice with its cost and effects. */
function eventCard(world: World, realm: Realm, pending: Realm['events'][number], popup = false): string {
  const def = config!.events.list[pending.event];
  if (!def) return '';
  const cost = (c: Record<string, number> | undefined) =>
    Object.entries(c ?? {})
      .map(([r, n]) => `${n} ${config!.resources[r]?.name.toLowerCase() ?? r}`)
      .join(', ');
  return (
    `<div class="card" data-uid="${pending.uid}"><h4>${escapeHtml(def.title)}</h4><p>${escapeHtml(def.text)}</p><div class="opts">` +
    def.options
      .map((o, i) => {
        const missing = missingForOption(world, realm, def, i);
        const c = cost(o.cost);
        const note = [c ? `Costs ${c}.` : 'Free.', effectsText(o.effects), o.safe ? 'Safe choice: taken by itself if nobody decides.' : '', missing.length ? `Need ${missing.join(', ')} more.` : ''].filter(Boolean).join(' ');
        return `<button data-opt="${i}" class="${o.safe ? 'safe' : ''}"${missing.length ? ' disabled' : ''}>${escapeHtml(o.label)}<span class="c">${escapeHtml(note)}</span></button>`;
      })
      .join('') +
    `</div><div class="left muted" id="${popup ? 'pleft' : 'left'}-${pending.uid}"></div>${popup ? `<div class="later"><button data-later="${pending.uid}">Decide later</button><span class="muted small">It waits in the Story tab (V).${realm.events.length > 1 ? ` ${realm.events.length - 1} more waiting.` : ''}</span></div>` : ''}</div>`
  );
}
/** Events the player pushed aside with "Decide later" (they stay in the Events tab). */
const laterEvents = new Set<number>();
let popupKey = '';
function renderEventPopup(world: World, realm: Realm): void {
  const el = $('evpop');
  const pending = realm.events.find((p) => !laterEvents.has(p.uid));
  const def = pending ? config!.events.list[pending.event] : undefined;
  const key = pending && def ? `${pending.uid}:${def.options.map((_, i) => missingForOption(world, realm, def, i).join(',')).join('|')}:${realm.events.length}` : '';
  if (key !== popupKey) {
    if (pending && !popupKey.startsWith(`${pending.uid}:`)) play('event');
    popupKey = key;
    el.innerHTML = pending ? `<div class="evbox"><div class="evhead">A decision for ${escapeHtml(realm.name)}</div>${eventCard(world, realm, pending, true)}</div>` : '';
    el.classList.toggle('hidden', !pending);
  }
  if (pending) {
    const left = document.getElementById(`pleft-${pending.uid}`);
    const daysLeft = Math.max(0, (pending.deadline - snap!.tick) / config!.time.ticksPerDay);
    if (left) left.textContent = `${daysLeft.toFixed(1)} game days to decide${snap!.speed === 0 ? ' (paused: the clock is stopped)' : ''}.`;
  }
}
$('evpop').addEventListener('click', (e) => {
  const t = e.target as HTMLElement;
  const later = t.closest<HTMLElement>('[data-later]');
  if (later) {
    laterEvents.add(Number(later.dataset.later));
    popupKey = '#';
    return;
  }
  const b = t.closest<HTMLButtonElement>('button[data-opt]');
  const card = t.closest<HTMLElement>('[data-uid]');
  if (b && card && !b.disabled) {
    send({ type: 'ChooseEvent', realmId: welcome!.realmId, uid: Number(card.dataset.uid), option: Number(b.dataset.opt) });
    laterEvents.add(Number(card.dataset.uid));
    popupKey = '#';
  }
});
function renderEvents(world: World, realm: Realm) {
  const el = $('events');
  // Rebuild the buttons only when something on them changes (rebuilding eats clicks).
  const key = realm.events.map((p) => `${p.uid}:${(config!.events.list[p.event]?.options ?? []).map((_, i) => missingForOption(world, realm, config!.events.list[p.event]!, i).join(',')).join('|')}`).join(';');
  if (key !== eventKey) {
    eventKey = key;
    el.innerHTML = realm.events.length
      ? realm.events
          .map((pending) => eventCard(world, realm, pending))
          .join('')
      : '<div class="muted">Nothing to decide right now. When something happens that needs you, it shows up here and the tab lights up. Play never stops for it: if you do not decide in time, the safe choice is taken.</div>';
  }
  renderStory(world, realm);
  for (const p of realm.events) {
    const left = document.getElementById(`left-${p.uid}`);
    const daysLeft = Math.max(0, (p.deadline - snap!.tick) / config!.time.ticksPerDay);
    if (left) left.textContent = `${daysLeft.toFixed(1)} game days to decide${snap!.speed === 0 ? ' (paused: the clock is stopped)' : ''}.`;
  }
}
/** Below the decisions: stories still unfolding, every goal, and recent events. */
let storyKey = '';
function renderStory(world: World, realm: Realm): void {
  const el = $('story');
  const day = Math.floor(snap!.tick / config!.time.ticksPerDay);
  const coming = realm.scheduled.map((x) => ({ title: config!.events.list[x.event]?.title ?? x.event, days: Math.max(0, x.day - day) }));
  const past = snap!.log.filter((e) => e.realmId === realm.id && e.type === 'event').slice(-8).reverse();
  const goals = config!.goals;
  const key = `${coming.map((c) => c.title + c.days).join()}|${past.map((e) => e.id).join()}|${realm.goals.length}|${nextGoals(world, realm, 1)[0]?.id ?? ''}`;
  if (key === storyKey) return;
  storyKey = key;
  const done = new Set(realm.goals);
  const next = new Set(nextGoals(world, realm, 3).map((g) => g.id));
  el.innerHTML = `
    <div><h3>Stories in progress</h3>${
      coming.length
        ? coming.map((c) => `<div class="srow"><b>${escapeHtml(c.title)}</b> <span class="muted">continues in about ${c.days} day${c.days === 1 ? '' : 's'}</span></div>`).join('')
        : '<div class="muted small">No story is waiting to continue. Some choices start a chain: the next part arrives days later.</div>'
    }</div>
    <div><h3>Goals <span class="muted small">${realm.goals.length}/${goals.length}</span></h3>${goals
      .map((g) => {
        const state = done.has(g.id) ? 'done' : next.has(g.id) ? 'now' : 'later';
        const [now, need] = state === 'now' ? goalProgress(world, realm, g) : [0, 0];
        return `<div class="srow g-${state}">${state === 'done' ? '✓' : state === 'now' ? '▸' : '·'} ${escapeHtml(g.text)}${state === 'now' && need > 1 ? ` <span class="muted">${Math.min(now, need)}/${need}</span>` : ''}${state === 'now' ? `<div class="muted small">${escapeHtml(g.hint)}</div>` : ''}</div>`;
      })
      .join('')}</div>
    <div><h3>Recent events</h3>${past.length ? past.map((e) => `<div class="srow small">${escapeHtml(e.message)}</div>`).join('') : '<div class="muted small">Nothing yet.</div>'}</div>`;
}
$('events').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-opt]');
  const card = (e.target as HTMLElement).closest<HTMLElement>('[data-uid]');
  if (b && card && !b.disabled) send({ type: 'ChooseEvent', realmId: welcome!.realmId, uid: Number(card.dataset.uid), option: Number(b.dataset.opt) });
});

// ---- Log tab ----
let lastLogKey = '';
function renderLog() {
  if (!snap || !config || !welcome) return;
  const mine = snap.log.filter((e) => e.realmId === welcome!.realmId || e.realmId === null);
  const key = `${mine.length}:${mine[mine.length - 1]?.id ?? 0}`;
  if (key === lastLogKey) return;
  lastLogKey = key;
  const cls: Record<string, string> = { death: 'bad', starvation: 'bad', blocked: 'bad', raid: 'bad', shortage: 'warn', idle: 'warn', unrest: 'warn', sickness: 'warn', den: 'warn', event: 'warn', birth: 'good', built: 'good', unlock: 'good', squad: 'warn' };
  const ticksPerDay = config.time.ticksPerDay;
  $('log').innerHTML = mine
    .slice()
    .reverse()
    .map((e) => {
      const day = `Day ${Math.floor(e.tick / ticksPerDay) + 1}`;
      const btn = e.x !== undefined ? `<button data-x="${e.x}" data-y="${e.y}"${e.denId !== undefined ? ` data-den="${e.denId}"` : ''} title="Centre the map here">Locate</button>` : '';
      return `<div><span class="d">${day}</span><span class="m ${cls[e.type] ?? ''}">${escapeHtml(e.message)}</span>${btn}</div>`;
    })
    .join('');
}
$('log').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-x]');
  if (b) locate(Number(b.dataset.x), Number(b.dataset.y), b.dataset.den ? Number(b.dataset.den) : undefined);
});
$('more-goods').addEventListener('click', () => openTab('economy'));

// ---- Selection bar ----
const STATUS_LABEL: Record<string, string> = { damaged: 'Damaged: needs repair', working: 'Working', idle: 'Idle', noInput: 'Blocked: missing input', outputFull: 'Blocked: storage full', waiting: 'Waiting for builders', construction: 'Under construction', ok: 'OK' };
let selKey = '';
function renderSelection(world: World, realm: Realm) {
  let html = '';
  if (orderMode) html = `<b>${orderMode === 'move' ? 'Move' : orderMode === 'guard' ? 'Guard' : 'Scout'}:</b> click a place on the map. Esc or right-click cancels.`;
  else if (placing) html = `<b>Placing ${escapeHtml(config!.buildings[placing]?.name ?? placing)}:</b> ${placing === 'road' ? 'click and drag along the ground to lay a road' : `click open grass near your town hall (it covers ${config!.buildings[placing]?.size ?? 1} by ${config!.buildings[placing]?.size ?? 1} tiles; green = fits)`}. Hold Shift to place several. Esc or right-click cancels.`;
  else if (sel?.kind === 'building') {
    const b = snap!.buildings.find((x) => x.id === sel!.id);
    if (b) {
      const owner = snap!.realms.find((r) => r.id === b.realmId);
      html = `<b>${escapeHtml(config!.buildings[b.type]?.name ?? b.type)}</b>${b.realmId === realm.id ? '' : ` <span class="muted">(${escapeHtml(owner?.name ?? '?')})</span>`} <span>${b.damaged ? STATUS_LABEL.damaged : (STATUS_LABEL[b.status] ?? b.status)}</span>${b.realmId === realm.id && b.statusReason ? ` <span class="muted">${escapeHtml(b.statusReason)}</span>` : ''}`;
      const bdef = config!.buildings[b.type];
      if (b.realmId === realm.id && b.built && bdef?.output && bdef.workers) {
        const lvl = b.level ?? 1;
        if (lvl > 1) html += ` <span class="muted">level ${lvl} (+${Math.round((lvl - 1) * config!.growth.upgrade.outputPerLevel * 100)}% work)</span>`;
        if (lvl < config!.growth.upgrade.maxLevel) {
          const p = upgradeProblem(world, realm, b);
          html += ` <button data-upgrade="${b.id}"${p ? ` data-short="1" title="${escapeHtml(p)}"` : ''}>Upgrade to level ${lvl + 1} (${resText(upgradeCost(world, b))})</button>${p ? ` <span class="muted small">${escapeHtml(p)}</span>` : ''}`;
        }
      }
    }
  } else if (sel?.kind === 'squad') {
    const sq = realm.squads.find((s) => s.id === sel!.id);
    if (sq) html = `<b>${sq.name}</b> ${snap!.villagers.filter((v) => v.squadId === sq.id).length} soldiers, ${sq.state === 'fighting' ? '<span class="bad">fighting</span>' : ORDER_TEXT[sq.order.kind]}, ${squadPlace(world, realm, sq)}. <span class="muted">Right-click the map to move; right-click a den to attack. Orders in the Security tab.</span>`;
  } else if (sel?.kind === 'den') {
    const d = snap!.dens.find((x) => x.id === sel!.id);
    if (d) html = `<b>${escapeHtml(denLabel(world, d))}</b> threat ${threatLevel(world, d)}. <span class="muted">Details in the Soldiers tab. Select a squad, then right-click the den to attack.</span>`;
  }
  else if (sel?.kind === 'hamlet') {
    const h = realm.hamlets.find((x) => x.id === sel!.id);
    if (h) html = `<b>${escapeHtml(h.name)}</b> ${hamletLine(world, realm, h)} ${hamletButtons(world, realm, h)}`;
  }
  else if (sel?.kind === 'villager') {
    const v = snap!.villagers.find((x) => x.id === sel!.id);
    if (v) html = `<b>${escapeHtml(v.name ?? 'Villager')}</b> <span class="muted">Click another person or building, or Esc to close.</span>`;
    else sel = null;
  }
  renderInspector(world, realm);
  if (!html) html = '<span class="muted">Click a building, a person, a squad or a den on the map to see what it is doing. Click your town hall for the village ledger. Drag to move the map, scroll to zoom, H for home.</span>';
  if (html !== selKey) {
    selKey = html;
    $('selbar').innerHTML = html;
  }
  $('ordermode').classList.toggle('hidden', !orderMode);
  if (orderMode) $('ordermode').textContent = `Click where the squad should ${orderMode === 'move' ? 'go' : orderMode === 'guard' ? 'stand guard' : 'scout'}. Esc cancels.`;
}


// ---- The inspector card (selected building, person, or the town hall's ledger) ----
let inspectKey = '';
let ledgerSort = 'job';
function focusOf(): { x: number; y: number; w: number; h: number; people: number[] } | null {
  if (sel?.kind !== 'building' || !snap) return null;
  const b = snap.buildings.find((x) => x.id === sel!.id);
  if (!b) return null;
  const f = footprint(b);
  return { x: f.x0, y: f.y0, w: f.s, h: f.s, people: b.type === 'hut' ? [] : snap.villagers.filter((v) => v.bid === b.id).map((v) => v.id) };
}
function renderInspector(world: World, realm: Realm): void {
  const el = $('inspect');
  let html = '';
  if (sel?.kind === 'building') {
    const b = snap!.buildings.find((x) => x.id === sel!.id);
    const otherRealm = b && b.type === 'hut' && b.realmId !== realm.id ? snap!.realms.find((r) => r.id === b.realmId) : undefined;
    if (otherRealm) {
      html = `<div class="ins-title"><b>${escapeHtml(otherRealm.name)}</b>: their town hall</div>${realmCard(world, realm, otherRealm, true)}`;
    } else if (b && b.type === 'hut' && b.realmId === realm.id) {
      const people = snap!.villagers.filter((v) => v.realmId === realm.id);
      const housing = snap!.buildings.filter((x) => x.realmId === realm.id && x.built).reduce((n, x) => n + (config!.buildings[x.type]?.housing ?? 0), 0);
      html = ledgerCard(snap!, config!, realm, people, housing, ledgerSort);
    } else if (b) {
      let up = '';
      const bdef = config!.buildings[b.type];
      if (b.realmId === realm.id && b.built && bdef?.output && bdef.workers && (b.level ?? 1) < config!.growth.upgrade.maxLevel) {
        const p = upgradeProblem(world, realm, b);
        up = `<button data-upgrade="${b.id}"${p ? ` data-short="1" title="${escapeHtml(p)}"` : ''}>Upgrade to level ${(b.level ?? 1) + 1} (${resText(upgradeCost(world, b))})</button>${p ? ` <span class="muted small">${escapeHtml(p)}</span>` : ''}`;
      }
      if (b.realmId === realm.id && b.type !== 'hut') up += ` <button data-demolish="${b.id}" title="${b.type === 'road' ? 'Remove this road tile.' : 'Pull it down for good. Nothing is paid back.'}">${b.type === 'road' ? 'Remove road' : 'Pull down'}</button>`;
      html = buildingCard(world, snap!, config!, realm, b, up);
    }
  } else if (sel?.kind === 'villager') {
    const v = snap!.villagers.find((x) => x.id === sel!.id);
    const pop = snap!.villagers.filter((x) => x.realmId === realm.id).length;
    const housing = snap!.buildings.filter((x) => x.realmId === realm.id && x.built).reduce((n, x) => n + (config!.buildings[x.type]?.housing ?? 0), 0);
    if (v) html = personCard(snap!, config!, realm, v, pop >= housing);
  }
  if (html) html = `<button class="ins-x" data-ins-close="1" title="Close (Esc)">×</button>${html}`;
  if (html === inspectKey) return;
  inspectKey = html;
  el.innerHTML = html;
  el.classList.toggle('hidden', !html);
  const pic = document.getElementById('ins-pic') as HTMLCanvasElement | null;
  const pv = sel?.kind === 'villager' ? snap!.villagers.find((x) => x.id === sel!.id) : undefined;
  if (pic && pv) paintPerson(pic, pv.people, pv.sub);
}
$('inspect').addEventListener('click', (e) => {
  const t = e.target as HTMLElement;
  if (t.closest('button[data-ally], button[data-give], button[data-hamlet]')) {
    diploClick(e);
    return;
  }
  if (t.closest('[data-ins-close]')) {
    sel = null;
    return updateHud();
  }
  const up = t.closest<HTMLButtonElement>('button[data-upgrade]');
  if (up && welcome) {
    if (up.dataset.short) return toast(up.title);
    send({ type: 'Growth', realmId: welcome.realmId, action: 'upgrade', buildingId: Number(up.dataset.upgrade) });
    inspectKey = '';
    return;
  }
  const dem = t.closest<HTMLButtonElement>('button[data-demolish]');
  if (dem && welcome) {
    if (dem.dataset.sure !== '1' && !dem.textContent?.startsWith('Remove')) {
      dem.dataset.sure = '1';
      dem.textContent = 'Click again to pull it down';
      return;
    }
    send({ type: 'Demolish', realmId: welcome.realmId, buildingId: Number(dem.dataset.demolish) });
    sel = null;
    return updateHud();
  }
  const sort = t.closest<HTMLElement>('[data-sort]');
  if (sort) {
    ledgerSort = sort.dataset.sort!;
    return updateHud();
  }
  const row = t.closest<HTMLElement>('[data-person]');
  if (row) {
    const v = snap?.villagers.find((x) => x.id === Number(row.dataset.person));
    if (v) {
      sel = { kind: 'villager', id: v.id };
      centerOn(v.x, v.y);
    }
    return updateHud();
  }
  const gb = t.closest<HTMLElement>('[data-goto-b]');
  if (gb) {
    const b = snap?.buildings.find((x) => x.id === Number(gb.dataset.gotoB));
    if (b) {
      sel = { kind: 'building', id: b.id };
      centerOn(b.x, b.y);
    }
    return updateHud();
  }
});

// ---- Live den fights: a bar at the top while one is on ----
let battleKey = '';
function renderBattleBar(world: World, realm: Realm): void {
  const el = $('battlebar');
  const b = (snap!.battles ?? []).find((x) => x.realmId === realm.id);
  if (!b) {
    if (battleKey) {
      el.classList.add('hidden');
      battleKey = '';
    }
    return;
  }
  const den = snap!.dens.find((d) => d.id === b.denId);
  const squads = realm.squads.filter((s) => Math.hypot(s.x - b.x, s.y - b.y) <= 9 || (s.order.kind === 'attack' && s.order.denId === b.denId));
  const sqHtml = squads
    .map((s) => {
      const m = snap!.villagers.filter((v) => v.squadId === s.id);
      const hp = m.length ? m.reduce((a, v) => a + Math.max(0, v.hp), 0) / m.length : 0;
      return `<span class="sq${sel?.kind === 'squad' && sel.id === s.id ? ' on' : ''}" data-bsq="${s.id}" title="Select ${escapeHtml(s.name)}, then right-click on the map to move it">${escapeHtml(s.name)}<span class="hb"><i style="width:${Math.round(hp * 100)}%"></i></span></span>`;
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
  sel = { kind: 'squad', id: Number(t.dataset.bsq) };
  battleKey = '';
  updateHud();
});

// ---- Neighbour villages (hamlets) ----
const HAMLET_STATUS = { free: 'independent', pact: '<span class="good">trading with you</span>', yours: '<span class="good">yours</span>' } as const;
/** Where your hut is (for distances and how well you know a place). */
function myHutAt(): { x: number; y: number } {
  const r = myRealm();
  const b = snap?.buildings.find((x) => x.id === r?.hutId);
  return b ? { x: b.x, y: b.y } : { x: 0, y: 0 };
}
const today = () => (snap && config ? Math.floor(snap.tick / config.time.ticksPerDay) : 0);
/** What you know of a neighbour village: accuracy 0..1 and guesses of its people and defenders. */
function hamletIntel(h: Hamlet) {
  const acc = intelAccuracy(config!, myHutAt(), h, { opinion: h.opinion, pact: h.status === 'pact', envoy: (h.envoyUntil ?? -1) >= today(), yours: h.status === 'yours' });
  return { acc, pop: estimate(h.pop, acc, h.id * 3 + 1, today()), men: estimate(h.men, acc, h.id * 3 + 2, today()) };
}
const rangeText = (r: [number, number]) => (r[0] === r[1] ? `${r[0]}` : `about ${r[0]}-${r[1]}`);
function hamletLine(world: World, realm: Realm, h: Hamlet): string {
  const c = config!.hamlets;
  const op = Math.round(h.opinion);
  const mood = op >= c.inviteOpinion ? 'they admire you' : op >= c.pactOpinion ? 'friendly' : op >= 0 ? 'wary' : '<span class="bad">they resent you</span>';
  const income = h.status === 'yours' ? ` · sends ${(h.pop * c.yoursFoodPerPop).toFixed(1)} grain and ${(h.pop * c.yoursCoinPerPop).toFixed(1)} coin a day` : h.status === 'pact' ? ` · trade brings ${(h.pop * c.pactCoinPerPop).toFixed(1)} coin a day` : '';
  const k = hamletIntel(h);
  void world;
  void realm;
  return `<span class="muted">${rangeText(k.pop)} people, ${HAMLET_STATUS[h.status]}, opinion ${op} (${mood})${h.status === 'yours' ? '' : `, ${rangeText(k.men)} defenders`}${income}</span>`;
}
function hamletButtons(world: World, realm: Realm, h: Hamlet): string {
  if (h.status === 'yours') return '';
  const c = config!.hamlets;
  const b = (action: 'gift' | 'pact' | 'invite' | 'aid' | 'envoy', label: string, help: string) => {
    if (action === 'pact' && h.status === 'pact') return '';
    const p = hamletProblem(world, realm, h, action);
    return `<button data-hamlet="${h.id}" data-haction="${action}" title="${escapeHtml(p ?? help)}"${p ? ' data-short="1" class="dim"' : ''}>${label}</button>`;
  };
  const squad = sel?.kind === 'squad' ? realm.squads.find((s) => s.id === sel!.id) : undefined;
  const k = config!.intel;
  const envoy = b('envoy', `Send an envoy (${Object.entries(k.envoyCost).map(([r, n]) => `${n} ${r}`).join(', ')})`, `They live there ${k.envoyDays} days: you see their numbers much more clearly, and they like you a little more.`);
  return `${envoy} ${b('gift', `Send a gift (${c.gift.coin} coin, ${c.gift.grain} grain)`, `Opinion +${c.gift.opinion}.`)} ${b('pact', 'Offer a trade pact', 'Both villages earn coin every day.')} ${b('aid', 'Ask for food', `In hard times they send about ${Math.round(h.pop * c.aid.grainPerPop)} grain. Costs ${c.aid.opinion} opinion.`)} ${b('invite', 'Ask them to join you', 'They become part of your lands: food and coin every day, and their people count toward your standing.')} ${squad ? `<button data-hamlet="${h.id}" data-haction="attack" title="March ${escapeHtml(squad.name)} there and take the village by force.">Take by force with ${escapeHtml(squad.name)}</button>` : '<span class="muted small">Or take it by force: select a squad, then right-click the village.</span>'}`;
}
function hamletClick(e: Event): boolean {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-hamlet]');
  if (!b || !welcome) return false;
  const realm = myRealm();
  const hamletId = Number(b.dataset.hamlet);
  if (b.dataset.locate) {
    const h = realm?.hamlets.find((x) => x.id === hamletId);
    if (h) {
      locate(h.x, h.y);
      sel = { kind: 'hamlet', id: h.id };
    }
    return true;
  }
  if (b.dataset.short) {
    toast(b.title);
    return true;
  }
  const action = b.dataset.haction as 'gift' | 'pact' | 'invite' | 'aid' | 'envoy' | 'attack';
  if (action === 'attack') {
    if (sel?.kind === 'squad') send({ type: 'SquadOrder', realmId: welcome.realmId, squadId: sel.id, order: { kind: 'attack', hamletId } });
  } else send({ type: 'Hamlet', realmId: welcome.realmId, hamletId, action });
  selKey = '';
  townKey = '';
  return true;
}

// ---- Town tab: hall, research, magic ----
let townKey = '';
const resText = (cost: Record<string, number>) =>
  Object.entries(cost)
    .filter(([, n]) => n > 0)
    .map(([r, n]) => `${n} ${config!.resources[r]?.name.toLowerCase() ?? r}`)
    .join(', ');
function renderTown(world: World, realm: Realm) {
  const g = config!.growth;
  const day = Math.floor(snap!.tick / config!.time.ticksPerDay);
  const key = `${realm.steward}|${JSON.stringify(realm.stewardRules ?? {})}|${festivalProblem(world, realm)}|${sel?.kind}${sel?.id}|${JSON.stringify(realm.hamlets)}|${realm.stock.coin! >= config!.hamlets.gift.coin}|${realm.hall}|${JSON.stringify(realm.research)}|${JSON.stringify(realm.spells)}|${Math.floor(realm.stock.mana ?? 0)}|${hallProblem(world, realm)}|${day}|${Object.keys(g.research).map((id) => studyProblem(world, realm, id)).join()}|${Object.keys(g.works).map((id) => workProblem(world, realm, id)).join()}`;
  if (key === townKey) return;
  townKey = key;
  const built = (t: string) => snap!.buildings.some((b) => b.realmId === realm.id && b.built && b.type === t);
  // Hall.
  const cur = g.hall[realm.hall - 1];
  const next = g.hall[realm.hall];
  const hp = hallProblem(world, realm);
  let hall = `<div><b>${escapeHtml(hallName(world, realm))}</b> (level ${realm.hall} of ${g.hall.length}). <span class="muted">${escapeHtml(cur?.desc ?? '')}</span></div>`;
  if (next) {
    const unlocks = [
      ...Object.values(config!.buildings).filter((d) => d.hall === realm.hall + 1).map((d) => d.name),
      ...Object.values(g.research).filter((r) => r.hall === realm.hall + 1).map((r) => r.name),
    ];
    hall += `<div style="margin-top:6px">Next: <b>${escapeHtml(next.name)}</b>. Costs ${resText(next.cost)}, needs ${next.minPop} people.${unlocks.length ? ` Unlocks: ${escapeHtml(unlocks.join(', '))}.` : ''} Every building can then be upgraded one more level, and storage grows.</div>`;
    hall += `<button data-hall="1" ${hp ? `data-short="1" title="${escapeHtml(hp)}"` : ''} style="margin-top:4px">Upgrade to ${escapeHtml(next.name)}</button>${hp ? ` <span class="muted small">${escapeHtml(hp)}</span>` : ''}`;
  }
  const sm = realm.steward ?? 'off';
  const sbtn = (m: string, label: string) => `<button data-steward="${m}"${sm === m ? ' class="on"' : ''}>${label}</button>`;
  hall += `<div style="margin-top:8px">Steward: ${sbtn('off', 'Off')}${sbtn('away', 'When I am away')}${sbtn('always', 'Always')}<div class="muted small">${sm === 'off' ? 'Nobody runs the village but you.' : sm === 'away' ? 'While you are not in the game, the steward runs the village within the orders below.' : 'The steward runs the village within the orders below, even while you play. Your own orders still work, but the steward may change them back.'}</div>${sm === 'off' ? '' : stewardRulesHtml(realm)}</div>`;
  const fp = festivalProblem(world, realm);
  const fc = config!.festival;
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
  const levels = config!.policy.levels;
  const tax = levels.map((l, i) => `<button data-srule="maxTax" data-v="${i}" class="${(r.maxTax ?? 4) === i ? 'on' : ''}">${escapeHtml(l)}</button>`).join('');
  const types = Object.entries(config!.buildings).filter(([, d]) => d.placeable && d.name !== 'Road');
  const only = (t: string) => !r.only || r.only.includes(t);
  const build = on('build') ? `<details style="margin-top:4px"><summary class="small">Which buildings it may place</summary>${types.map(([t, d]) => `<button data-srule="only" data-type="${t}" class="${only(t) ? 'on' : ''}" style="margin:1px">${escapeHtml(d.name)}</button>`).join('')}</details>` : '';
  return `<div class="steward-rules" style="margin-top:6px;padding:6px;border:1px solid #3a3226;border-radius:4px"><b class="small">The steward's orders</b> <span class="muted small">(hover for what each means)</span>${rows}${build}<div class="small" style="margin-top:4px">Always keep at least this much coin: ${coin}</div>${on('policy') ? `<div class="small" style="margin-top:4px">Highest tax it may set: ${tax}</div>` : ''}</div>`;
}

$('pane-town').addEventListener('click', (e) => {
  if (hamletClick(e)) return;
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
  if (!b || !welcome) return;
  if (b.dataset.short) return toast(b.title);
  const realmId = welcome.realmId;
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
        const all = Object.keys(config!.buildings).filter((x) => config!.buildings[x]!.placeable);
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
  townKey = '';
});

$('selbar').addEventListener('click', (e) => {
  if (hamletClick(e)) return;
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-upgrade]');
  if (!b || !welcome) return;
  if (b.dataset.short) return toast(b.title);
  send({ type: 'Growth', realmId: welcome.realmId, action: 'upgrade', buildingId: Number(b.dataset.upgrade) });
  selKey = '';
});

// ---- Policies (People tab) ----
const POLICY_INFO = {
  tax: { name: 'Tax rate', fx: (i: number) => `${config!.policy.tax.coinPerVillager[i]} coin per person a day, unrest ${signed(config!.policy.tax.unrest[i]!)}` },
  rations: { name: 'Rations', fx: (i: number) => `people eat ${Math.round(config!.policy.rations.eat[i]! * 100)}%, unrest ${signed(config!.policy.rations.unrest[i]!)}, sickness x${config!.policy.rations.sickness[i]}` },
  workHours: { name: 'Work hours', fx: (i: number) => `work ${Math.round(config!.policy.workHours.output[i]! * 100)}%, unrest ${signed(config!.policy.workHours.unrest[i]!)}, sickness x${config!.policy.workHours.sickness[i]}` },
} as const;
type PolicyKey = keyof typeof POLICY_INFO;
const signed = (n: number) => (n > 0 ? `+${n}` : String(n));
let policyDirty = 0;

function policyControls() {
  const el = $('policy');
  el.innerHTML = (Object.keys(POLICY_INFO) as PolicyKey[])
    .map((k) => `<label title="${POLICY_INFO[k].name}: drag to change. Effects show below."><span>${POLICY_INFO[k].name}</span><input id="pol-${k}" type="range" min="0" max="${config!.policy.levels.length - 1}" step="1"><span class="lv" id="pol-l-${k}"></span></label><div class="fx" id="pol-f-${k}"></div>`)
    .join('');
  el.addEventListener('input', () => {
    policyDirty = performance.now();
    const policy = { tax: 0, rations: 0, workHours: 0 };
    for (const k of Object.keys(POLICY_INFO) as PolicyKey[]) policy[k] = Number(($(`pol-${k}`) as HTMLInputElement).value);
    showPolicy(policy);
    send({ type: 'SetPolicy', realmId: welcome!.realmId, policy });
  });
}

function showPolicy(policy: Realm['policy']) {
  for (const k of Object.keys(POLICY_INFO) as PolicyKey[]) {
    $(`pol-l-${k}`).textContent = config!.policy.levels[policy[k]] ?? '';
    $(`pol-f-${k}`).textContent = POLICY_INFO[k].fx(policy[k]);
  }
}

function renderPolicy(realm: Realm) {
  if (!document.getElementById('pol-tax') || performance.now() - policyDirty < 1500) return;
  for (const k of Object.keys(POLICY_INFO) as PolicyKey[]) {
    const input = $(`pol-${k}`) as HTMLInputElement;
    if (document.activeElement !== input) input.value = String(realm.policy[k]);
  }
  showPolicy(realm.policy);
}

const toasts = $('toasts');
function toast(text: string, ok = false) {
  const t = document.createElement('div');
  t.className = `toast${ok ? ' ok' : ''}`;
  t.textContent = text;
  toasts.appendChild(t);
  setTimeout(() => t.remove(), 3500);
}

// ---- Camera and input ----
function resize() {
  const view = $('view');
  canvas.width = view.clientWidth;
  canvas.height = view.clientHeight;
}
window.addEventListener('resize', resize);
new ResizeObserver(resize).observe($('view'));
resize();

function centerOnHut() {
  const realm = myRealm();
  const hut = snap?.buildings.find((b) => b.id === realm?.hutId);
  if (!hut) return;
  cam.zoom = 3;
  cam.x = hut.x * TILE + 8 - canvas.width / 2 / cam.zoom;
  cam.y = hut.y * TILE + 8 - canvas.height / 2 / cam.zoom;
}

function centerOn(x: number, y: number) {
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
  if (sq.state !== 'marching' || !snap || !config) return sq;
  const since = Math.min(((performance.now() - snapAt) / 1000) * config.time.ticksPerSecond * snap.speed, 40);
  return along(sq.x, sq.y, sq.path, sq.moveTicks, since, config.squads.ticksPerTile);
}

/** What is under the mouse: one of your squads, a den you know, or a building. */
function thingAt(t: { x: number; y: number }, exact?: { x: number; y: number }): { kind: 'building' | 'squad' | 'den' | 'hamlet' | 'villager'; id: number } | null {
  const realm = myRealm();
  if (!snap || !realm) return null;
  const sq = realm.squads.find((s) => {
    const at = squadNow(s);
    return Math.abs(at.x - t.x) <= 0.6 && Math.abs(at.y - t.y) <= 0.6;
  });
  if (sq) return { kind: 'squad', id: sq.id };
  const den = denAt(t);
  if (den) return { kind: 'den', id: den.id };
  const h = hamletAt(t);
  if (h) return { kind: 'hamlet', id: h.id };
  const b = snap.buildings.find((x) => x.type !== 'road' && covers(x, t.x, t.y));
  if (b) return { kind: 'building', id: b.id };
  // One of your people (not soldiers: those are picked as a squad).
  if (exact && config) {
    const since = Math.min(((performance.now() - snapAt) / 1000) * config.time.ticksPerSecond * snap.speed, 40);
    let best: { id: number; d: number } | null = null;
    for (const v of snap.villagers) {
      if (v.realmId !== welcome!.realmId || v.squadId !== null) continue;
      const at = along(v.x, v.y, v.path, v.mt, since, v.tpt ?? config.villager.ticksPerTile);
      const d = Math.hypot(at.x + 0.5 - exact.x, at.y + 0.4 - exact.y);
      if (d < 0.55 && (!best || d < best.d)) best = { id: v.id, d };
    }
    if (best) return { kind: 'villager', id: best.id };
  }
  const road = snap.buildings.find((x) => x.type === 'road' && x.x === t.x && x.y === t.y);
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
  return snap?.visitors?.find((v) => v.realmId === welcome?.realmId && !v.leaving && Math.abs(v.x - t.x) <= 1 && Math.abs(v.y - t.y) <= 0);
}
function denAt(t: { x: number; y: number }): Den | undefined {
  return snap?.dens.find((d) => d.discoveredBy.includes(welcome!.realmId) && Math.abs(d.x - t.x) <= 1 && Math.abs(d.y - t.y) <= 1);
}

let drag: { x: number; y: number; camX: number; camY: number; moved: boolean } | null = null;
/** A road being dragged out: the tiles it will cover. */
let roadDrag: { tiles: { x: number; y: number }[] } | null = null;
function addRoadTile(t: { x: number; y: number }): void {
  if (!roadDrag) return;
  const last = roadDrag.tiles[roadDrag.tiles.length - 1];
  if (last && last.x === t.x && last.y === t.y) return;
  // Fill the gap with straight steps (across, then down), so fast drags leave no holes.
  let x = last ? last.x : t.x;
  let y = last ? last.y : t.y;
  const push = () => {
    if (!roadDrag!.tiles.some((q) => q.x === x && q.y === y)) roadDrag!.tiles.push({ x, y });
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
  if (placing === 'road') {
    roadDrag = { tiles: [] };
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
  if (e.target === canvas) hover = tileAt(e.clientX, e.clientY);
  if (roadDrag && hover) addRoadTile(hover);
  showTip(e);
});

const tip = $('tip');
function showTip(e: MouseEvent) {
  if (e.target !== canvas || !hover || drag?.moved || placing || orderMode) {
    tip.classList.add('hidden');
    return;
  }
  const world = worldView();
  const realm = myRealm();
  const thing = thingAt(hover);
  let html = '';
  const vis = visitorAt(hover);
  if (vis) {
    html = vis.kind === 'merchant' ? '<b>A wandering merchant</b><br>He waits at your hut. Click him to see his offer.' : '<b>A trader\'s cart</b><br>In town for the market today: buy and sell in the Economy tab.';
  } else if (thing?.kind === 'building') {
    const b = snap!.buildings.find((x) => x.id === thing.id)!;
    const owner = snap!.realms.find((r) => r.id === b.realmId);
    const mine = b.realmId === welcome?.realmId;
    html = `<b>${escapeHtml(config?.buildings[b.type]?.name ?? b.type)}</b>${mine ? '' : ` <span class="muted">(${escapeHtml(owner?.name ?? '?')})</span>`}<br>${b.damaged ? STATUS_LABEL.damaged : (STATUS_LABEL[b.status] ?? b.status)}${mine && b.statusReason ? `<br><span class="muted">${escapeHtml(b.statusReason)}</span>` : ''}`;
  } else if (thing?.kind === 'squad' && realm) {
    const sq = realm.squads.find((s) => s.id === thing.id)!;
    html = `<b>${sq.name}</b><br>${ORDER_TEXT[sq.order.kind]}. Click to select.`;
  } else if (thing?.kind === 'den' && world) {
    const d = snap!.dens.find((x) => x.id === thing.id)!;
    html = `<b class="bad">${escapeHtml(denName(world, d))}</b><br>Threat ${threatLevel(world, d)}. Click for details.`;
  } else {
    const m = snap?.monsters.find((x) => Math.round(x.x) === hover!.x && Math.round(x.y) === hover!.y);
    const den = m && snap?.dens.find((d) => d.id === m.denId);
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
  canvas.style.cursor = placing || orderMode ? 'crosshair' : 'grab';
  if (roadDrag) {
    const tiles = roadDrag.tiles;
    roadDrag = null;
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
      send({ type: 'PlaceBuilding', realmId: welcome!.realmId, building: 'road', x: t.x, y: t.y });
      laid++;
    }
    if (!laid && why) toast(why);
    if (!e.shiftKey) placing = null;
    buildKey = '';
    updateHud();
    return;
  }
  const wasClick = drag && !drag.moved && e.target === canvas && e.button === 0;
  drag = null;
  if (!wasClick || !welcome) return;
  const t = tileAt(e.clientX, e.clientY);
  const world = worldView();
  const realm = myRealm();
  if (orderMode && sel?.kind === 'squad') {
    send({ type: 'SquadOrder', realmId: welcome.realmId, squadId: sel.id, order: { kind: orderMode, x: t.x, y: t.y } });
    if (!e.shiftKey) orderMode = null;
    securityKey = '';
    return updateHud();
  }
  if (placing) {
    if (world && realm) {
      const problem = placementProblem(world, realm, placing, t.x, t.y);
      if (problem) return toast(problem);
    }
    send({ type: 'PlaceBuilding', realmId: welcome.realmId, building: placing, x: t.x, y: t.y });
    freshBuild.delete(placing);
    if (!e.shiftKey) placing = null;
    buildKey = '';
    return updateHud();
  }
  // The merchant at the hut: clicking him brings his offer back up.
  const vis = visitorAt(t);
  if (vis && vis.eventUid !== null) {
    laterEvents.delete(vis.eventUid);
    popupKey = '#';
    return updateHud();
  }
  sel = thingAt(t, exactAt(e.clientX, e.clientY));
  if (sel?.kind === 'hamlet' && tab !== 'diplo' && tab !== 'security') openTab('diplo');
  else if (sel && sel.kind !== 'building' && sel.kind !== 'villager' && sel.kind !== 'hamlet' && tab !== 'security') openTab('security');
  securityKey = '';
  updateHud();
});
canvas.addEventListener('mouseleave', () => {
  hover = null;
  tip.classList.add('hidden');
});
canvas.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  if (placing || orderMode) {
    placing = null;
    orderMode = null;
    buildKey = '';
    return updateHud();
  }
  // With a squad selected: right-click a den to attack it, anywhere else to move there.
  if (sel?.kind === 'squad' && welcome) {
    const t = tileAt(e.clientX, e.clientY);
    const den = denAt(t);
    const h = hamletAt(t);
    // An enemy village's building (at war): march on it.
    const me = snap?.realms.find((r) => r.id === welcome!.realmId);
    const eb = snap?.buildings.find((x) => x.type !== 'road' && x.realmId !== welcome!.realmId && covers(x, t.x, t.y) && me?.wars?.some((w) => w.with === x.realmId));
    send({ type: 'SquadOrder', realmId: welcome.realmId, squadId: sel.id, order: eb ? { kind: 'attack', targetRealm: eb.realmId } : den ? { kind: 'attack', denId: den.id } : h && h.status !== 'yours' ? { kind: 'attack', hamletId: h.id } : { kind: 'move', x: t.x, y: t.y } });
    securityKey = '';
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

const keys = new Set<string>();
let lastSpeed = 1;
function setSpeed(s: number) {
  if (!welcome?.isHost) return toast('Only the host (the first player to join this world) can change the speed.');
  const id = speed.click(s, performance.now());
  updateSpeedButtons();
  conn.send({ t: 'setSpeed', speed: s, id });
}
window.addEventListener('keydown', (e) => {
  if (e.key === 'F9' && creative.enabled) {
    e.preventDefault();
    return creative.toggle();
  }
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || !welcome) return;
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
    placing = null;
    orderMode = null;
    if (!$('modal').classList.contains('hidden')) $('modal').classList.add('hidden');
    buildKey = '';
    if (sel) {
      sel = null;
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

// ---- Main loop ----
let lastFrame = performance.now();
function frame(now: number) {
  const dt = (now - lastFrame) / 1000;
  lastFrame = now;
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
  if (welcome && snap && terrainImage && config) {
    const sinceTicks = Math.min(((now - snapAt) / 1000) * config.time.ticksPerSecond * snap.speed, 40);
    let ghost: Ghost | null = null;
    if (placing && hover) {
      const world = worldView();
      const realm = myRealm();
      const ok = (x: number, y: number) => !!world && !!realm && placementProblem(world, realm, placing!, x, y) === null;
      ghost = { ...hover, ok: ok(hover.x, hover.y), size: config.buildings[placing]?.size ?? 1 };
      if (roadDrag) ghost.tiles = roadDrag.tiles.map((t) => ({ ...t, ok: ok(t.x, t.y) }));
    }
    setEra(snap.realms.find((r) => r.id === welcome!.realmId)?.age);
    drawWorld(ctx, terrainFor(snap.tick), snap, cam, {
      colorOf,
      sinceTicks,
      villagerTicksPerTile: config.villager.ticksPerTile,
      squadTicksPerTile: config.squads.ticksPerTile,
      monsterTicksPerTile: config.monsters.monsterTicksPerTile,
      visitorTicksPerTile: config.visitors?.ticksPerTile,
      ticksPerDay: config.time.ticksPerDay,
      ghost,
      myRealmId: welcome.realmId,
      selectedSquad: sel?.kind === 'squad' ? sel.id : null,
      selectedDen: sel?.kind === 'den' ? sel.id : null,
      selectedHamlet: sel?.kind === 'hamlet' ? sel.id : null,
      selectedBuilding: sel?.kind === 'building' ? sel.id : null,
      selectedVillager: sel?.kind === 'villager' ? sel.id : null,
      focus: focusOf(),
      flash,
      walkable: (x, y) => {
        const t = welcome!.terrain[y * welcome!.width + x];
        return t !== undefined && t !== Terrain.Water;
      },
    });
    drawDaylight(sinceTicks);
    drawWeather(now);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

/** Weather over the map: snow in winter, rain while a storm flag is set, falling leaves in autumn. Screen space, no state. */
// Day and night: dusk and dawn tint the land, and at night windows glow. Off at the fastest speeds, where days flash by.
const LIT = new Set(['hut', 'house', 'tavern', 'school', 'shrine', 'market', 'smithy', 'bakery', 'healer', 'guildhall', 'runeforge', 'moongrove', 'pantry', 'barracks', 'watchtower', 'smelter', 'mill']);
function drawDaylight(sinceTicks: number): void {
  if (!snap || !config || snap.speed >= 8) return;
  const tpd = config.time.ticksPerDay;
  const f = ((snap.tick + sinceTicks) % tpd) / tpd;
  // Darkness 0..1: night from 80% of the day, dusk from 70%, dawn until 5%.
  const dark = f < 0.05 ? 1 - f / 0.05 : f < 0.7 ? 0 : f < 0.8 ? (f - 0.7) / 0.1 : 1;
  if (dark <= 0) return;
  const w = canvas.width;
  const h = canvas.height;
  // Dusk glows orange on the way down; dawn is cool and short.
  const dusk = f >= 0.7 && f < 0.85 ? Math.sin(((f - 0.7) / 0.15) * Math.PI) : 0;
  if (dusk > 0) {
    ctx.fillStyle = `rgba(255,130,50,${0.14 * dusk})`;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.fillStyle = `rgba(12,18,52,${0.42 * dark})`;
  ctx.fillRect(0, 0, w, h);
  if (dark < 0.3) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const r = Math.max(7, 8 * cam.zoom);
  for (const b of snap.buildings) {
    if (!b.built || !LIT.has(b.type)) continue;
    const x = (b.x * TILE + 8 - cam.x) * cam.zoom;
    const y = (b.y * TILE + 9 - cam.y) * cam.zoom;
    if (x < -r || y < -r || x > w + r || y > h + r) continue;
    // A slow flicker per house so the village feels lived in.
    const flick = 0.85 + 0.15 * Math.sin(performance.now() / 300 + b.id * 1.7);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(255,200,110,${0.6 * dark * flick})`);
    g.addColorStop(1, 'rgba(255,170,80,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  ctx.restore();
}

function drawWeather(now: number): void {
  const realm = myRealm();
  const season = seasonOf({ tick: snap!.tick, config: config! } as unknown as World).index;
  setMusicSeason(season);
  const storm = realm ? (realm.flags.storm ?? -1) >= 0 : false;
  const kind = storm ? 'rain' : season === 3 ? 'snow' : season === 2 ? 'leaves' : null;
  if (!kind) return;
  const w = canvas.width;
  const h = canvas.height;
  const count = kind === 'rain' ? 200 : kind === 'snow' ? 220 : 40;
  const t = now / 1000;
  for (let i = 0; i < count; i++) {
    // Each particle has a fixed lane and speed from its index: smooth, endless, no memory.
    const a = Math.sin(i * 12.9898) * 43758.5453;
    const r1 = a - Math.floor(a);
    const b = Math.sin(i * 78.233) * 12345.678;
    const r2 = b - Math.floor(b);
    if (kind === 'rain') {
      const speed = 500 + r2 * 300;
      const y = (r1 * h + t * speed) % (h + 20);
      const x = (r2 * w + y * 0.25) % w;
      ctx.strokeStyle = 'rgba(180,200,230,0.45)';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - 3, y - 12);
      ctx.stroke();
    } else if (kind === 'snow') {
      const speed = 25 + r2 * 35;
      const y = (r1 * h + t * speed) % h;
      const x = (r2 * w + Math.sin(t * 0.8 + i) * 12) % w;
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      const size = r2 > 0.6 ? 4 : 3;
      ctx.fillRect(Math.round(x), Math.round(y), size, size);
    } else {
      const speed = 30 + r2 * 30;
      const y = (r1 * h + t * speed) % h;
      const x = (r2 * w + Math.sin(t * 1.2 + i) * 30 + t * 15) % w;
      ctx.fillStyle = ['#c8742a', '#d8a040', '#a8502a'][i % 3]!;
      ctx.fillRect(Math.round(x), Math.round(y), 4, 3);
    }
  }
}

// Browsers allow sound only after a click or key press.
window.addEventListener('pointerdown', unlockSound, { capture: true });
window.addEventListener('keydown', unlockSound, { capture: true });
