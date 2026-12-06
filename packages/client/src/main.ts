// The browser client: draws the world, shows the HUD, and sends the player's commands.
// The server is the boss: everything here is display plus requests.
import type { BuildingType, ClientCommand, Priorities, Realm, ServerMessage, Snapshot, Welcome } from '@game/shared';
import { buyPrice, costText, dailyFoodNeed, dailyUpkeep, denName, denStrength, missingForCost, missingForOption, placementProblem, raidStrength, seasonOf, sellPrice, storageCap, storedNourishment, tradeable, unrestMultiplier, type EventOption, type GameConfig, type World } from '@game/sim';
import { connectLocal, connectWebSocket, resetLocal, type Connection } from './connection';
import { drawWorld, paintTerrain, REALM_COLORS, RESOURCE_COLORS, TILE, type Camera, type Ghost } from './render';
import { SpeedControl } from './speed';

declare const __STANDALONE__: boolean;
const standalone = __STANDALONE__ || new URLSearchParams(location.search).has('local');

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('game');
const ctx = canvas.getContext('2d')!;

const speed = new SpeedControl();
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
      for (const [r, def] of Object.entries(config.resources)) RESOURCE_COLORS[r] = def.color;
      store?.setItem(tokenKey, msg.token);
      terrainImage = paintTerrain(msg.width, msg.height, msg.terrain);
      setSnapshot(msg.snapshot);
      $('join').classList.add('hidden');
      speedControls();
      buildMenu();
      priorityControls();
      policyControls();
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
  return { config, terrain: welcome.terrain, width: welcome.width, height: welcome.height, buildings: snap.buildings, realms: snap.realms, tick: snap.tick, market: snap.market, harvestQuality: snap.harvestQuality ?? 1, villagers: [], dens: snap.dens, incidents: snap.incidents } as unknown as World;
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
  const world = worldView()!;
  const day = Math.floor(snap.tick / ticksPerDay);
  $('day').textContent = String(day + 1);
  const season = seasonOf(world, day);
  $('season').textContent = `${season.name}, year ${season.year}`;
  const harvest = snap.harvestQuality === null ? 'Farmers will hint at the harvest a few days before autumn.' : `Farmers expect ${snap.harvestQuality >= 1 ? '+' : ''}${Math.round((snap.harvestQuality - 1) * 100)}% grain this harvest.`;
  $('calendar').title = `Day ${season.dayOfSeason} of 30 of ${season.name}; ${season.daysLeft} days until ${config.seasons.names[(season.index + 1) % 4]}. ${harvest} Winter: farms make almost nothing, people eat ${Math.round((config.seasons.eatMultiplier[3]! - 1) * 100)}% more and burn firewood.`;
  const people = snap.villagers.filter((v) => v.realmId === realm.id);
  const housing = snap.buildings.filter((b) => b.realmId === realm.id && b.built).reduce((s, b) => s + (config!.buildings[b.type]?.housing ?? 0), 0);
  $('pop').textContent = String(people.length);
  $('housing').textContent = ` / ${housing}`;
  // Food in days, coin with its daily change
  const need = dailyFoodNeed(world, people.length, realm);
  const stored = storedNourishment(world, realm);
  const days = need > 0 ? stored / need : 0;
  $('fooddays').textContent = days >= 100 ? '99+' : days.toFixed(1);
  $('foodstat').title = `All food in store would last about ${days.toFixed(1)} days (${Math.round(stored)} meals for ${people.length} people, ${need.toFixed(0)} a day this season). Food eaten yesterday: ${realm.foodVariety} kinds.`;
  $('coin').textContent = String(Math.floor(realm.stock.coin ?? 0));
  setDelta($('coin-delta'), realm.lastDayChange?.coin);
  $('coinstat').title = `Treasury. Building upkeep: ${dailyUpkeep(world, realm.id)} coin a day. Earn coin by selling at a Market. In debt, all work is slower.`;
  $('coin').style.color = (realm.stock.coin ?? 0) < 0 ? 'var(--bad)' : '';
  renderResources(world, realm);
  renderUnrest(world, realm);
  const sick = people.filter((v) => v.sick).length;
  const striking = people.filter((v) => v.striking).length;
  $('housing').textContent = ` / ${housing}${sick ? `, ${sick} sick` : ''}`;
  const warn = striking > 0 ? `Strike! ${striking} refuse to work` : realm.daysWithoutFood > 0 ? 'Starving!' : days < 2 ? 'Food running low' : (realm.stock.coin ?? 0) < 0 ? 'In debt: work is slower' : people.length >= housing && days > 4 ? 'Housing full: build a House to grow' : '';
  $('warn').textContent = warn;
  $('warn').style.color = striking > 0 || realm.daysWithoutFood > 0 || days < 2 || (realm.stock.coin ?? 0) < 0 ? 'var(--bad)' : 'var(--muted)';
  renderEvent(world, realm);
  renderPolicy(realm);
  renderDefence(world, realm);

  updateSpeedButtons();
  renderLog();

  // Build buttons: dim the ones you cannot afford.
  for (const type of Object.keys(config.buildings)) {
    const btn = document.getElementById(`build-${type}`) as HTMLButtonElement | null;
    if (!btn) continue;
    const missing = missingForCost(world, realm, type);
    btn.disabled = missing.length > 0;
    btn.dataset.missing = missing.length ? `Need ${missing.join(', ')} more.` : '';
    btn.classList.toggle('on', selected === type);
  }
  renderMarket(world, realm);

  // Priorities: reflect the server unless the player is dragging.
  if (performance.now() - prioDirty > 1500) {
    for (const k of Object.keys(config.jobs)) {
      const input = document.getElementById(`prio-${k}`) as HTMLInputElement | null;
      if (input && document.activeElement !== input) input.value = String(realm.priorities[k] ?? 0);
    }
  }
  for (const k of Object.keys(config.jobs)) {
    const n = document.getElementById(`prio-n-${k}`);
    if (n) n.textContent = `${people.filter((v) => v.job === k).length} doing`;
  }

  // Activity
  const counts = { working: 0, walking: 0, carrying: 0, resting: 0, idle: 0, sick: 0, striking: 0 };
  for (const v of people) {
    if (v.sick) counts.sick++;
    else if (v.striking) counts.striking++;
    else if (v.state === 'working') counts.working++;
    else if (v.state === 'toStore') counts.carrying++;
    else if (v.state === 'resting' || v.state === 'toRest') counts.resting++;
    else if (v.state === 'toWork') counts.walking++;
    else counts.idle++;
  }
  const sites = snap.buildings.filter((b) => b.realmId === realm.id && !b.built).length;
  $('activity').innerHTML =
    `${counts.working} working, ${counts.walking} walking to work, ${counts.carrying} carrying goods home, ${counts.resting} resting, ${counts.idle} idle${counts.sick ? `, <span class="down">${counts.sick} sick</span>` : ''}${counts.striking ? `, <span class="down">${counts.striking} on strike</span>` : ''}.` +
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
  const cls: Record<string, string> = { death: 'bad', starvation: 'bad', blocked: 'bad', raid: 'bad', shortage: 'warn', idle: 'warn', unrest: 'warn', sickness: 'warn', den: 'warn', event: 'warn', birth: 'good', built: 'good' };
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

/** The resource strip: every resource you have (or have had), with storage and daily change. */
function renderResources(world: World, realm: Realm) {
  const el = $('res');
  const ids = Object.keys(config!.resources).filter((r) => r !== 'coin');
  if (el.childElementCount === 0) {
    el.innerHTML = ids
      .map((r) => {
        const def = config!.resources[r]!;
        const kind = def.nourishment > 0 ? `Food: ${def.nourishment} meal${def.nourishment === 1 ? '' : 's'} each, spoils ${(def.spoilPerDay * 100).toFixed(1)}% a day.` : def.storage === 'food' ? `Kept in food storage, spoils ${(def.spoilPerDay * 100).toFixed(1)}% a day.` : 'Material.';
        return `<span class="chip" id="chip-${r}" data-help="${escapeHtml(kind)}"><span class="swatch" style="background:${def.color}"></span>${def.name} <b id="res-${r}">0</b><span class="delta" id="res-d-${r}"></span></span>`;
      })
      .join('');
  }
  for (const r of ids) {
    const amount = realm.stock[r] ?? 0;
    const chip = document.getElementById(`chip-${r}`)!;
    const cap = storageCap(world, realm.id, r);
    chip.classList.toggle('hidden', amount < 0.5 && !(realm.lastDayChange?.[r]) && !['grain', 'wood', 'stone', 'tools'].includes(r));
    chip.classList.toggle('full', amount >= cap - 0.5);
    $(`res-${r}`).textContent = String(Math.floor(amount));
    if (r === 'tools') {
      const inUse = snap!.villagers.filter((v) => v.realmId === realm.id && v.hasTool).length;
      $(`res-${r}`).textContent = `${Math.floor(amount)} +${inUse} in use`;
    }
    setDelta($(`res-d-${r}`), realm.lastDayChange?.[r]);
    chip.title = `${config!.resources[r]!.name}: ${Math.floor(amount)} of ${Math.round(cap)} storage. ${chip.dataset.help} The small number is the change over the last full day.`;
  }
}

function buildMenu() {
  const el = $('build');
  el.innerHTML = '';
  const world = worldView()!;
  const groups = new Map<string, string[]>();
  for (const [type, def] of Object.entries(config!.buildings)) {
    if (!def.placeable) continue;
    if (!groups.has(def.group)) groups.set(def.group, []);
    groups.get(def.group)!.push(type);
  }
  for (const [group, types] of groups) {
    const title = document.createElement('div');
    title.className = 'group-title';
    title.textContent = group;
    el.appendChild(title);
    for (const type of types) {
      const def = config!.buildings[type]!;
      const cost = costText(world, type);
      const b = document.createElement('button');
      b.id = `build-${type}`;
      const extra = [def.workers ? `${def.workers} workers` : '', def.upkeep ? `upkeep ${def.upkeep} coin/day` : ''].filter(Boolean).join(', ');
      b.innerHTML = `<span>${def.name}</span><span class="cost">${cost}</span><span class="desc">${def.desc}${extra ? ` (${extra})` : ''}</span>`;
      b.title = `Click, then click a grass tile near your hut. Costs ${cost}, paid when placed. Builders then put it up. Hold Shift to place several.`;
      b.onclick = () => {
        selected = selected === type ? null : type;
        updateHud();
      };
      // Disabled buttons get no clicks; explain why on hover instead.
      b.addEventListener('mouseenter', () => {
        if (b.disabled && b.dataset.missing) b.title = `${def.name}: ${b.dataset.missing}`;
      });
      el.appendChild(b);
    }
  }
  if (standalone) {
    const reset = document.createElement('button');
    reset.textContent = 'Start a new world';
    reset.className = 'small';
    reset.style.marginTop = '8px';
    reset.title = 'Throw this world away and start again.';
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
  let lastGroup = '';
  for (const [k, job] of Object.entries(config!.jobs)) {
    if (job.group !== lastGroup) {
      lastGroup = job.group;
      const t = document.createElement('div');
      t.className = 'group-title';
      t.textContent = job.group;
      el.appendChild(t);
    }
    const label = document.createElement('label');
    label.innerHTML = `<span>${job.name}</span><input id="prio-${k}" type="range" min="0" max="100" step="5"><span class="n" id="prio-n-${k}"></span>`;
    label.title = `${job.help} The slider sets this job's share of all villagers compared with the other sliders. Jobs with nowhere to work pass their share on.`;
    el.appendChild(label);
  }
  let timer = 0;
  el.addEventListener('input', () => {
    prioDirty = performance.now();
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      const priorities = Object.fromEntries(Object.keys(config!.jobs).map((k) => [k, Number(($(`prio-${k}`) as HTMLInputElement).value)])) as Priorities;
      if (Object.values(priorities).every((v) => v === 0)) return toast('At least one job needs some priority.');
      send({ type: 'SetPriorities', realmId: welcome!.realmId, priorities });
    }, 150);
  });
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
      .map((r) => `<div class="mrow" id="m-${r}"><span>${config!.resources[r]!.name} <span class="muted" id="m-t-${r}"></span></span><span class="small" id="m-p-${r}"></span><button data-r="${r}" data-a="-10" title="Sell 10">Sell</button><button data-r="${r}" data-a="10" title="Buy 10">Buy</button></div>`)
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

// ---- Unrest, policies, events, defence (M7) ----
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

let eventKey = '';
function renderEvent(world: World, realm: Realm) {
  const card = $('eventcard');
  const pending = realm.events[0];
  if (!pending) {
    card.classList.add('hidden');
    eventKey = '';
    return;
  }
  const def = config!.events.list[pending.event];
  if (!def) return;
  const daysLeft = Math.max(0, (pending.deadline - snap!.tick) / config!.time.ticksPerDay);
  // Rebuild the buttons only when something on them changes (rebuilding eats clicks).
  const key = `${pending.uid}:${def.options.map((_, i) => missingForOption(world, realm, def, i).join(',')).join('|')}`;
  if (key !== eventKey) {
    eventKey = key;
    const cost = (c: Record<string, number> | undefined) =>
      Object.entries(c ?? {})
        .map(([r, n]) => `${n} ${config!.resources[r]?.name.toLowerCase() ?? r}`)
        .join(', ');
    card.innerHTML =
      `<h4>${escapeHtml(def.title)}</h4><p>${escapeHtml(def.text)}</p><div class="opts">` +
      def.options
        .map((o, i) => {
          const missing = missingForOption(world, realm, def, i);
          const c = cost(o.cost);
          const note = [c ? `Costs ${c}.` : 'Free.', effectsText(o.effects), o.safe ? 'Safe choice: taken by itself if nobody decides.' : '', missing.length ? `Need ${missing.join(', ')} more.` : ''].filter(Boolean).join(' ');
          return `<button data-opt="${i}" class="${o.safe ? 'safe' : ''}"${missing.length ? ' disabled' : ''}>${escapeHtml(o.label)}<span class="c">${escapeHtml(note)}</span></button>`;
        })
        .join('') +
      `</div><div class="more muted" id="event-left"></div>`;
    card.onclick = (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-opt]');
      if (b && !b.disabled) send({ type: 'ChooseEvent', realmId: welcome!.realmId, uid: pending.uid, option: Number(b.dataset.opt) });
    };
  }
  card.classList.remove('hidden');
  const left = document.getElementById('event-left');
  if (left) left.textContent = `${daysLeft.toFixed(1)} game days to decide${snap!.speed === 0 ? ' (paused: the clock is stopped)' : ''}.${realm.events.length > 1 ? ` ${realm.events.length - 1} more waiting.` : ''}`;
}

function renderDefence(world: World, realm: Realm) {
  const people = snap!.villagers.filter((v) => v.realmId === realm.id);
  const guards = people.filter((v) => v.job === 'guard' && !v.sick && !v.striking).length;
  let fromBuildings = 0;
  let warned = false;
  for (const b of snap!.buildings) {
    if (b.realmId !== realm.id || !b.built) continue;
    fromBuildings += config!.buildings[b.type]?.defence ?? 0;
    if (config!.buildings[b.type]?.earlyWarning) warned = true;
  }
  const power = guards * config!.monsters.guardPower;
  const total = power + fromBuildings;
  const day = Math.floor(snap!.tick / config!.time.ticksPerDay);
  const dens = snap!.dens.filter((d) => d.discoveredBy.includes(realm.id));
  const rows = dens
    .map((d) => {
      const quiet = day < d.quietUntil;
      const strength = denStrength(world, d);
      const raid = raidStrength(world, d);
      const status = quiet ? `cleared, quiet for ${d.quietUntil - day} more days` : `raids hit with about ${raid.toFixed(0)} (you defend with ${total})`;
      const btn = quiet ? '' : `<button data-den="${d.id}" title="Send your ${guards} guards (power ${power}) against the den (strength ${strength.toFixed(0)}). If they are too few, some come back hurt."${guards === 0 ? ' disabled' : ''}>Clear (${power} vs ${strength.toFixed(0)})</button>`;
      return `<div class="den" data-x="${d.x}" data-y="${d.y}"><span>${escapeHtml(denName(world, d))}, threat ${d.threat.toFixed(0)}</span>${btn}<span class="muted">${status}</span></div>`;
    })
    .join('');
  const html =
    `<div>Defence <b>${total}</b>: ${guards} guard${guards === 1 ? '' : 's'} x ${config!.monsters.guardPower}${fromBuildings ? ` + towers ${fromBuildings}` : ''}${warned ? ', early warning' : ''}.</div>` +
    `<div class="muted" style="margin:4px 0 8px">Raids steal stores, damage buildings and kill people when they beat your defence. Raise the Guard priority, build Watchtowers, clear dens.</div>` +
    (rows || `<div class="muted">No dens found yet. Villagers find them when they wander near; raids also leave tracks.</div>`);
  const el = $('defence');
  if (el.dataset.html !== html) {
    el.dataset.html = html;
    el.innerHTML = html;
  }
}
$('defence').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-den]');
  if (b) {
    send({ type: 'ClearDen', realmId: welcome!.realmId, denId: Number(b.dataset.den) });
    return;
  }
  const row = (e.target as HTMLElement).closest<HTMLElement>('.den[data-x]');
  if (row) {
    cam.x = Number(row.dataset.x) * TILE + 8 - canvas.width / 2 / cam.zoom;
    cam.y = Number(row.dataset.y) * TILE + 8 - canvas.height / 2 / cam.zoom;
  }
});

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
const STATUS_LABEL: Record<string, string> = { damaged: 'Damaged: needs repair', working: 'Working', idle: 'Idle', noInput: 'Blocked: missing input', outputFull: 'Blocked: storage full', waiting: 'Waiting for builders', construction: 'Under construction', ok: 'OK' };
function showBuildingTip(e: MouseEvent) {
  const b = e.target === canvas && hover && !drag?.moved ? snap?.buildings.find((x) => x.x === hover!.x && x.y === hover!.y) : undefined;
  if (!b) {
    tip.classList.add('hidden');
    return;
  }
  const owner = snap!.realms.find((r) => r.id === b.realmId);
  const mine = b.realmId === welcome?.realmId;
  tip.innerHTML = `<b>${escapeHtml(config?.buildings[b.type]?.name ?? b.type)}</b>${mine ? '' : ` <span class="muted">(${escapeHtml(owner?.name ?? '?')})</span>`}<br>${b.damaged ? STATUS_LABEL.damaged : STATUS_LABEL[b.status] ?? b.status}${mine && b.statusReason ? `<br><span class="muted">${escapeHtml(b.statusReason)}</span>` : ''}`;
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
