// The browser client: draws the world, shows the HUD, and sends the player's commands.
// The server is the boss: everything here is display plus requests.
import { JOB_KINDS, PLACEABLE_BUILDINGS, type BuildingType, type ClientCommand, type JobKind, type Priorities, type Realm, type ServerMessage, type Snapshot, type Welcome } from '@game/shared';
import { placementProblem, type GameConfig, type World } from '@game/sim';
import { connectLocal, connectWebSocket, resetLocal, type Connection } from './connection';
import { drawWorld, paintTerrain, REALM_COLORS, TILE, type Camera, type Ghost } from './render';
import { SpeedControl } from './speed';

declare const __STANDALONE__: boolean;
const standalone = __STANDALONE__ || new URLSearchParams(location.search).has('local');

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('game');
const ctx = canvas.getContext('2d')!;

const speed = new SpeedControl();
const JOB_TIPS: Record<JobKind, string> = {
  food: 'Villagers working farms, or foraging near the hut when no farm has room.',
  wood: 'Villagers working woodcutter camps, or chopping forest by hand.',
  stone: 'Villagers working quarries, or picking stone from rock by hand.',
  build: 'Villagers building your construction sites, oldest first.',
};
const BUILD_INFO: Record<BuildingType, { name: string; desc: string }> = {
  hut: { name: 'Hut', desc: '' },
  farm: { name: 'Farm', desc: '3 workers, 2 food/day each' },
  woodcutter: { name: 'Woodcutter camp', desc: '3 workers, 2 wood/day each. Near forest.' },
  quarry: { name: 'Quarry', desc: '3 workers, 1.5 stone/day each. Near rock.' },
  house: { name: 'House', desc: '+6 housing, so the village can grow' },
};
const JOB_NAMES: Record<JobKind, string> = { food: 'Food', wood: 'Wood', stone: 'Stone', build: 'Build' };

// ---- State ----
let welcome: Welcome | null = null;
let config: GameConfig | null = null;
let snap: Snapshot | null = null;
let snapAt = 0;
let terrainImage: HTMLCanvasElement | null = null;
const cam: Camera = { x: 0, y: 0, zoom: 2 };
let selected: BuildingType | null = null;
let hover: { x: number; y: number } | null = null;
let nextCmdId = 1;
let prioDirty = 0;

const tokenKey = standalone ? 'untitled-token-local' : `untitled-token-${location.host}`;
const store = (() => {
  try {
    localStorage.setItem('__t', '1');
    return localStorage;
  } catch {
    return null;
  }
})();

const conn: Connection = standalone ? connectLocal() : connectWebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);

// ---- Joining ----
const joinStatus = $('join-status');
conn.onStatus((s) => {
  if (s === 'open') {
    joinStatus.textContent = standalone ? 'Single-player in your browser, with two computer neighbours.' : 'Connected to the server.';
    const saved = store?.getItem(tokenKey);
    if (saved && !welcome) {
      joinStatus.textContent = 'Returning to your realm...';
      conn.send({ t: 'join', name: '', token: saved });
    }
  } else {
    joinStatus.textContent = 'Lost connection. Retrying...';
    if (welcome) toast('Lost connection to the server. Retrying...');
    welcome = null;
  }
});
$('join-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const name = $<HTMLInputElement>('join-name').value.trim();
  if (!name) {
    $('join-error').textContent = 'Pick a name for your realm.';
    return;
  }
  conn.send({ t: 'join', name });
});

conn.onMessage((msg: ServerMessage) => {
  switch (msg.t) {
    case 'welcome':
      welcome = msg;
      config = msg.config as GameConfig;
      store?.setItem(tokenKey, msg.token);
      terrainImage = paintTerrain(msg.width, msg.height, msg.terrain);
      setSnapshot(msg.snapshot);
      $('join').classList.add('hidden');
      speedControls();
      buildMenu();
      priorityControls();
      centerOnHut();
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

function setSnapshot(s: Snapshot) {
  snap = s;
  snapAt = performance.now();
  speed.onSnapshot(s.speed, snapAt);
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
  return { config, terrain: welcome.terrain, width: welcome.width, height: welcome.height, buildings: snap.buildings, realms: snap.realms } as unknown as World;
}

// ---- HUD ----
function colorOf(realmId: number): string {
  // Your realm is always the first colour.
  if (realmId === welcome?.realmId) return REALM_COLORS[0]!;
  const i = [...(snap?.realms ?? [])].filter((r) => r.id !== welcome?.realmId).findIndex((r) => r.id === realmId);
  return REALM_COLORS[(i + 1) % REALM_COLORS.length]!;
}

function updateHud() {
  const realm = myRealm();
  if (!realm || !snap || !config) return;
  const ticksPerDay = config.time.ticksPerDay;
  $('realm-name').textContent = realm.name;
  $('day').textContent = String(Math.floor(snap.tick / ticksPerDay) + 1);
  const people = snap.villagers.filter((v) => v.realmId === realm.id);
  const housing = snap.buildings.filter((b) => b.realmId === realm.id && b.built).reduce((s, b) => s + config!.buildings[b.type].housing, 0);
  $('pop').textContent = String(people.length);
  $('housing').textContent = ` / ${housing}`;
  for (const r of ['food', 'wood', 'stone'] as const) {
    $(r).textContent = String(Math.floor(realm.stock[r]));
    const d = realm.lastDayChange?.[r];
    const el = $(`${r}-delta`);
    if (d === undefined) {
      el.textContent = '';
    } else {
      const rounded = Math.round(d * 10) / 10;
      el.textContent = `${rounded > 0 ? '+' : ''}${rounded}/day`;
      el.className = `delta ${rounded > 0 ? 'up' : rounded < 0 ? 'down' : ''}`;
    }
  }
  const daysOfFood = realm.stock.food / Math.max(1, people.length);
  $('warn').textContent = realm.daysWithoutFood > 0 ? 'Starving!' : daysOfFood < 2 ? 'Food running low' : people.length >= housing && realm.stock.food > 2 * people.length ? 'Housing full: build a House to grow' : '';
  $('warn').style.color = realm.daysWithoutFood > 0 || daysOfFood < 2 ? 'var(--bad)' : 'var(--muted)';

  updateSpeedButtons();
  renderLog();

  // Build buttons: dim the ones you cannot afford.
  for (const type of PLACEABLE_BUILDINGS) {
    const btn = document.getElementById(`build-${type}`) as HTMLButtonElement | null;
    if (!btn) continue;
    const c = config.buildings[type].cost;
    btn.disabled = realm.stock.wood < c.wood || realm.stock.stone < c.stone || realm.stock.food < c.food;
    btn.classList.toggle('on', selected === type);
  }

  // Priorities: reflect the server unless the player is dragging.
  if (performance.now() - prioDirty > 1500) {
    for (const k of JOB_KINDS) {
      const input = document.getElementById(`prio-${k}`) as HTMLInputElement | null;
      if (input && document.activeElement !== input) input.value = String(realm.priorities[k]);
    }
  }
  for (const k of JOB_KINDS) {
    const n = document.getElementById(`prio-n-${k}`);
    if (n) n.textContent = `${people.filter((v) => v.job === k).length} doing`;
  }

  // Activity
  const counts = { working: 0, walking: 0, carrying: 0, resting: 0, idle: 0 };
  for (const v of people) {
    if (v.state === 'working') counts.working++;
    else if (v.state === 'toStore') counts.carrying++;
    else if (v.state === 'resting' || v.state === 'toRest') counts.resting++;
    else if (v.state === 'toWork') counts.walking++;
    else counts.idle++;
  }
  const sites = snap.buildings.filter((b) => b.realmId === realm.id && !b.built).length;
  $('activity').innerHTML =
    `${counts.working} working, ${counts.walking} walking to work, ${counts.carrying} carrying goods home, ${counts.resting} resting, ${counts.idle} idle.` +
    `<br><span class="muted">${sites ? `${sites} building site(s) waiting for builders.` : 'Nothing under construction.'} Births so far: ${realm.births}. Deaths: ${realm.deaths}.</span>`;

  // Players
  $('players').innerHTML = snap.players
    .map((p) => {
      const r = snap!.realms.find((x) => x.id === p.realmId);
      const pop = snap!.villagers.filter((v) => v.realmId === p.realmId).length;
      return `<div><span class="dot" style="background:${colorOf(p.realmId)}"></span>${escapeHtml(r?.name ?? p.name)}${p.realmId === welcome?.realmId ? ' (you)' : ''}<span class="muted">${pop} people, ${p.online ? 'online' : 'offline'}</span></div>`;
    })
    .join('');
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

let lastLogKey = '';
function renderLog() {
  if (!snap || !config || !welcome) return;
  const mine = snap.log.filter((e) => e.realmId === welcome!.realmId || e.realmId === null);
  const key = `${mine.length}:${mine[mine.length - 1]?.id ?? 0}`;
  if (key === lastLogKey) return;
  lastLogKey = key;
  const cls: Record<string, string> = { death: 'bad', starvation: 'bad', blocked: 'bad', shortage: 'warn', idle: 'warn', birth: 'good', built: 'good' };
  const ticksPerDay = config.time.ticksPerDay;
  $('log').innerHTML = mine
    .slice()
    .reverse()
    .map((e) => {
      const day = `Day ${Math.floor(e.tick / ticksPerDay) + 1}`;
      const at = e.x !== undefined ? ` data-x="${e.x}" data-y="${e.y}" title="Click to look"` : '';
      return `<div${at}><span class="d">${day}</span><span class="${cls[e.type] ?? ''}">${escapeHtml(e.message)}</span></div>`;
    })
    .join('');
}
$('log').addEventListener('click', (e) => {
  const line = (e.target as HTMLElement).closest<HTMLElement>('[data-x]');
  if (!line) return;
  cam.x = Number(line.dataset.x) * TILE + 8 - canvas.width / 2 / cam.zoom;
  cam.y = Number(line.dataset.y) * TILE + 8 - canvas.height / 2 / cam.zoom;
});

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

function buildMenu() {
  const el = $('build');
  el.innerHTML = '';
  for (const type of PLACEABLE_BUILDINGS) {
    const c = config!.buildings[type].cost;
    const cost = [c.wood && `${c.wood} wood`, c.stone && `${c.stone} stone`].filter(Boolean).join(', ');
    const b = document.createElement('button');
    b.id = `build-${type}`;
    b.innerHTML = `<span>${BUILD_INFO[type].name}</span><span class="cost">${cost}</span><span class="desc">${BUILD_INFO[type].desc}</span>`;
    b.title = `Click, then click a grass tile near your hut. Costs ${cost}, paid when placed. Builders then put it up. Hold Shift to place several.`;
    b.onclick = () => {
      selected = selected === type ? null : type;
      updateHud();
    };
    el.appendChild(b);
  }
  if (standalone) {
    const reset = document.createElement('button');
    reset.textContent = 'Start a new world';
    reset.className = 'small';
    reset.onclick = () => {
      resetLocal();
      store?.removeItem(tokenKey);
      location.reload();
    };
    el.appendChild(reset);
  }
}

function priorityControls() {
  const el = $('prio');
  el.innerHTML = '';
  for (const k of JOB_KINDS) {
    const label = document.createElement('label');
    label.innerHTML = `<span>${JOB_NAMES[k]}</span><input id="prio-${k}" type="range" min="0" max="100" step="5"><span class="n" id="prio-n-${k}"></span>`;
    label.title = `${JOB_TIPS[k]} The slider sets this job's share of all villagers compared with the other sliders.`;
    el.appendChild(label);
  }
  let timer = 0;
  el.addEventListener('input', () => {
    prioDirty = performance.now();
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      const priorities = Object.fromEntries(JOB_KINDS.map((k) => [k, Number(($(`prio-${k}`) as HTMLInputElement).value)])) as Priorities;
      if (JOB_KINDS.every((k) => priorities[k] === 0)) return toast('At least one job needs some priority.');
      send({ type: 'SetPriorities', realmId: welcome!.realmId, priorities });
    }, 150);
  });
}

const toasts = $('toasts');
function toast(text: string, ok = false) {
  const t = document.createElement('div');
  t.className = `toast${ok ? ' ok' : ''}`;
  t.textContent = text;
  toasts.appendChild(t);
  setTimeout(() => t.remove(), 3000);
}

// ---- Camera and input ----
function resize() {
  const view = $('view');
  canvas.width = view.clientWidth;
  canvas.height = view.clientHeight;
}
window.addEventListener('resize', resize);
resize();

function centerOnHut() {
  const realm = myRealm();
  const hut = snap?.buildings.find((b) => b.id === realm?.hutId);
  if (!hut) return;
  cam.zoom = 3;
  cam.x = hut.x * TILE + 8 - canvas.width / 2 / cam.zoom;
  cam.y = hut.y * TILE + 8 - canvas.height / 2 / cam.zoom;
}

function tileAt(clientX: number, clientY: number) {
  const rect = canvas.getBoundingClientRect();
  return { x: Math.floor(((clientX - rect.left) / cam.zoom + cam.x) / TILE), y: Math.floor(((clientY - rect.top) / cam.zoom + cam.y) / TILE) };
}

let drag: { x: number; y: number; camX: number; camY: number; moved: boolean } | null = null;
canvas.addEventListener('mousedown', (e) => {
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
  showBuildingTip(e);
});

const tip = $('tip');
const STATUS_LABEL: Record<string, string> = { working: 'Working', idle: 'Idle', noInput: 'Blocked: missing input', outputFull: 'Blocked: storage full', waiting: 'Waiting for builders', construction: 'Under construction', ok: 'OK' };
function showBuildingTip(e: MouseEvent) {
  const b = e.target === canvas && hover && !drag?.moved ? snap?.buildings.find((x) => x.x === hover!.x && x.y === hover!.y) : undefined;
  if (!b) {
    tip.classList.add('hidden');
    return;
  }
  const owner = snap!.realms.find((r) => r.id === b.realmId);
  const mine = b.realmId === welcome?.realmId;
  tip.innerHTML = `<b>${escapeHtml(BUILD_INFO[b.type].name)}</b>${mine ? '' : ` <span class="muted">(${escapeHtml(owner?.name ?? '?')})</span>`}<br>${STATUS_LABEL[b.status] ?? b.status}${mine && b.statusReason ? `<br><span class="muted">${escapeHtml(b.statusReason)}</span>` : ''}`;
  tip.style.left = `${e.clientX + 14}px`;
  tip.style.top = `${e.clientY + 14}px`;
  tip.classList.remove('hidden');
}
window.addEventListener('mouseup', (e) => {
  canvas.style.cursor = selected ? 'crosshair' : 'grab';
  const wasClick = drag && !drag.moved && e.target === canvas && e.button === 0;
  drag = null;
  if (!wasClick || !selected || !welcome) return;
  const t = tileAt(e.clientX, e.clientY);
  const world = worldView();
  const realm = myRealm();
  if (world && realm) {
    const problem = placementProblem(world, realm, selected, t.x, t.y);
    if (problem) return toast(problem);
  }
  send({ type: 'PlaceBuilding', realmId: welcome.realmId, building: selected, x: t.x, y: t.y });
  if (!e.shiftKey) selected = null;
  updateHud();
});
canvas.addEventListener('mouseleave', () => {
  hover = null;
  tip.classList.add('hidden');
});
canvas.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  selected = null;
  updateHud();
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
window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement) return;
  keys.add(e.key.toLowerCase());
  if (e.key === 'Escape') {
    selected = null;
    updateHud();
  }
  if (e.key.toLowerCase() === 'h') centerOnHut();
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));

// ---- Main loop ----
let lastFrame = performance.now();
function frame(now: number) {
  const dt = (now - lastFrame) / 1000;
  lastFrame = now;
  const pan = (600 * dt) / cam.zoom;
  if (keys.has('a') || keys.has('arrowleft')) cam.x -= pan;
  if (keys.has('d') || keys.has('arrowright')) cam.x += pan;
  if (keys.has('w') || keys.has('arrowup')) cam.y -= pan;
  if (keys.has('s') || keys.has('arrowdown')) cam.y += pan;
  if (welcome && snap && terrainImage && config) {
    const sinceTicks = Math.min(((now - snapAt) / 1000) * config.time.ticksPerSecond * snap.speed, 40);
    let ghost: Ghost | null = null;
    if (selected && hover) {
      const world = worldView();
      const realm = myRealm();
      ghost = { ...hover, ok: !!world && !!realm && placementProblem(world, realm, selected, hover.x, hover.y) === null };
    }
    drawWorld(ctx, terrainImage, snap, cam, colorOf, sinceTicks, config.villager.ticksPerTile, ghost, welcome.realmId);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
