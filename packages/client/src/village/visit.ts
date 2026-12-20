// Looking inside any province: double-click it on the world map (or "Look inside" in its card). You see its real
// tile village, live: the same map, buildings and people as your own village. A friend's or a computer
// neighbour's village is watched on the shared village map; any other province's village is built by the server
// while you look. Read-only, except for your own war band: when it stands in the province it is there as squads
// (click one, right-click to move it or attack a den, Shift queues stops). How much you see depends on how well
// you know the land (world-map fog); your band on the ground sees it for you.
import { Terrain, type ServerMessage, type Snapshot, type VisitView } from '@game/shared';
import { knowledgeWord, seasonOf, sightGrid, seesTile, type World } from '@game/sim';
import { laneCostOf } from '../laneRoute';
import { drawWorld, footprint, paintTerrain, tintTerrain, type Camera } from '../render';
import { centerCam, screenToTile } from '../iso';
import { grandView, toggleMap } from '../main';
import { esc } from '../grand/common';
import { ownedCard } from '../grand/ownedVillage';
import { conn } from './core';
import { fogCanvas, sees as homeSees, shows as homeShows, updateFog } from './fog';
import { colorOf, toast } from './hud';
import { S } from './state';

type Visit = { view: VisitView; snap: Snapshot; snapAt: number; terrain: number[]; width: number; height: number; image: HTMLCanvasElement };
const V = {
  /** The province asked for (until the answer arrives), and where to go back to. */
  asked: null as number | null,
  from: 'map' as 'map' | 'village',
  open: null as Visit | null,
  cam: { x: 0, y: 0, zoom: 2 } as Camera,
  drag: null as { x: number; y: number; cx: number; cy: number } | null,
  hover: null as { x: number; y: number } | null,
  tints: {} as Record<string, HTMLCanvasElement>,
  /** Live views: what the watched village sees (worked out once per server update). */
  sight: null as { snap: Snapshot; grid: Uint8Array } | null,
  /** Walking on past an edge: the side we come in from in the next province, and where along it the view was. */
  enter: null as { province: number; side: Side; along: number } | null,
  /** Your war band's camp realm here (null when it is not here), the squad you picked, and the last order id. */
  band: null as number | null,
  squad: null as number | null,
  orderId: 0,
};
type Side = 'n' | 'e' | 's' | 'w';
const OPP: Record<Side, Side> = { n: 's', e: 'w', s: 'n', w: 'e' };
const ARROW: Record<Side, string> = { n: '▲', e: '▶', s: '▼', w: '◀' };
const SIDE_NAME: Record<Side, string> = { n: 'north', e: 'east', s: 'south', w: 'west' };

const box = document.createElement('div');
box.id = 'visit';
box.className = 'hidden';
box.innerHTML = `<canvas id="visit-canvas"></canvas><div class="vbar px-panel"><div class="vtitle"></div><div class="vbtns"><button class="px-btn" data-vback>Back</button></div></div><div class="vtip hidden"></div><div class="vedges"></div><div class="vowned px-panel hidden"></div>`;
document.body.appendChild(box);
const style = document.createElement('style');
style.textContent = `
#visit { position: fixed; inset: 0; z-index: 12; background: #10141a; }
#visit.hidden { display: none; }
#visit canvas { position: absolute; inset: 0; width: 100%; height: 100%; image-rendering: pixelated; cursor: grab; }
#visit .vbar { position: absolute; top: 8px; left: 50%; transform: translateX(-50%); display: flex; gap: 12px; align-items: center; padding: 6px 10px; color: #e6d8b0; font: bold 13px/1.3 'Courier New', monospace; background: #1e1a12; border: 2px solid #8a7448; box-shadow: 0 6px 20px rgba(0,0,0,.6); max-width: 94vw; }
#visit .vtitle small { display: block; color: #b8a878; font-weight: normal; }
#visit .vbtns { display: flex; gap: 6px; flex-shrink: 0; }
#visit button { font: bold 12px 'Courier New', monospace; color: #2a2014; background: #d6c494; padding: 4px 10px; cursor: pointer; border: 2px solid; border-color: #f4ead0 #5a4a2a #5a4a2a #f4ead0; border-radius: 0; white-space: nowrap; }
#visit .vtip { position: absolute; pointer-events: none; background: #e6d8b0; color: #2a2014; padding: 2px 6px; font: bold 12px 'Courier New', monospace; border: 2px solid #5a4a2a; }
#visit .vowned { position: absolute; left: 8px; top: 70px; width: 270px; padding: 6px 10px; color: #e6d8b0; font: 12px/1.4 'Courier New', monospace; background: #1e1a12; border: 2px solid #8a7448; }
#visit .vowned.hidden { display: none; }
#visit .vowned h3 { margin: 0 0 4px; font-size: 13px; color: #f4ead0; }
#visit .vowned .bar { height: 5px; background: #000; margin: 2px 0 4px; }
#visit .vowned .bar i { display: block; height: 100%; background: #6a9a3a; }
#visit .vowned .muted { color: #b8a878; }
#visit .vowned .bad { color: #e07060; }
#visit .vtip.hidden { display: none; }
#visit .vedge { position: absolute; max-width: 30vw; overflow: hidden; text-overflow: ellipsis; opacity: .85; }
#visit .vedge:hover { opacity: 1; }
#visit .vedge[data-side=n] { top: 64px; left: 50%; transform: translateX(-50%); }
#visit .vedge[data-side=s] { bottom: 12px; left: 50%; transform: translateX(-50%); }
#visit .vedge[data-side=w] { left: 8px; top: 50%; transform: translateY(-50%); }
#visit .vedge[data-side=e] { right: 8px; top: 50%; transform: translateY(-50%); }
`;
document.head.appendChild(style);
const canvas = box.querySelector<HTMLCanvasElement>('#visit-canvas')!;
const g = canvas.getContext('2d')!;
const tip = box.querySelector<HTMLElement>('.vtip')!;

export function isVisitOpen(): boolean {
  return V.open !== null;
}

/** Ask to look inside a province. `from` is where the Back button returns to. */
export function openVisit(province: number, from: 'map' | 'village' = 'map'): void {
  V.asked = province;
  V.from = from;
  conn.send({ t: 'visit', province });
}

/** Stop looking and go back where you came from (or to your own village). */
export function closeVisit(to: 'back' | 'village' = 'back'): void {
  if (V.open || V.asked !== null) conn.send({ t: 'visit', province: null });
  V.open = null;
  V.asked = null;
  V.sight = null;
  V.enter = null;
  box.classList.add('hidden');
  tip.classList.add('hidden');
  if (to === 'village' || V.from === 'village') toggleMap(false);
  else grandView.show();
}

/** The server's answers: what you are looking at, and the village as it is now. */
export function onVisitMessage(msg: ServerMessage): void {
  if (msg.t === 'vresult') {
    if (!msg.ok && msg.error) toast(msg.error);
    return;
  }
  if (msg.t === 'vstate') {
    if (V.open?.view.mode === 'sim' && V.open.view.province === msg.province) {
      V.open.snap = msg.snapshot;
      V.open.snapAt = performance.now();
      setBand(msg.band ?? null);
    }
    return;
  }
  if (msg.t !== 'visit') return;
  if (!msg.view) {
    if (msg.error) toast(msg.error);
    if (V.asked !== null && !V.open) V.asked = null;
    else if (V.open && V.asked !== V.open.view.province) {
      // Could not walk on: keep watching where you are.
      V.enter = null;
      V.asked = V.open.view.province;
      conn.send({ t: 'visit', province: V.asked });
    }
    return;
  }
  const view = msg.view;
  if (V.asked !== view.province) return; // an old answer
  if (view.mode === 'home') {
    V.asked = null;
    conn.send({ t: 'visit', province: null });
    toast('This is your own village.', true);
    return toggleMap(false);
  }
  if (!S.welcome || !S.snap) return;
  const same = V.open?.view.province === view.province;
  const live = view.mode === 'live';
  const width = live ? S.welcome.width : view.width!;
  const height = live ? S.welcome.height : view.height!;
  const terrain = live ? S.welcome.terrain : view.terrain!;
  V.open = { view, snap: live ? S.snap : view.snapshot!, snapAt: performance.now(), terrain, width, height, image: live && S.terrainImage ? S.terrainImage : paintTerrain(width, height, terrain) };
  V.tints = {};
  V.sight = null;
  grandView.hide();
  box.classList.remove('hidden');
  V.band = null;
  setBand(view.band ?? null);
  if (V.enter?.province === view.province && view.mode === 'sim') enterFrom(V.enter.side, V.enter.along);
  else if (!same) centre();
  V.enter = null;
  renderBar();
}

/** Your band came or went: the bar says so, and a lost squad is no longer picked. */
function setBand(band: number | null): void {
  const was = V.band;
  V.band = band;
  const squads = bandSquads();
  if (V.squad !== null && !squads.some((s) => s.id === V.squad)) V.squad = null;
  if (V.squad === null && squads[0]) V.squad = squads[0].id;
  if (was !== band) renderBar();
}

function bandSquads() {
  const o = V.open;
  if (!o || V.band === null) return [];
  return o.snap.realms.find((r) => r.id === V.band)?.squads ?? [];
}

function tileAt(e: MouseEvent): { x: number; y: number } {
  const t = screenToTile(V.cam, e.clientX, e.clientY);
  return { x: Math.round(t.x), y: Math.round(t.y) };
}

/** Left click: pick one of your band's squads under the pointer. */
function pickSquad(e: MouseEvent): boolean {
  const t = tileAt(e);
  const hit = bandSquads().find((s) => Math.abs(s.x - t.x) <= 1 && Math.abs(s.y - t.y) <= 1);
  if (hit) V.squad = hit.id;
  return !!hit;
}

/** Right click: the picked squad attacks a den there, or walks there (Shift: one more stop). */
function orderSquad(e: MouseEvent): void {
  const o = V.open;
  if (!o || V.band === null || V.squad === null) return;
  const t = tileAt(e);
  const den = o.snap.dens.find((d) => Math.abs(d.x - t.x) <= 1 && Math.abs(d.y - t.y) <= 1);
  const order = den ? { kind: 'attack' as const, denId: den.id } : { kind: 'move' as const, x: t.x, y: t.y, ...(e.shiftKey ? { queue: true } : {}) };
  conn.send({ t: 'vcmd', id: ++V.orderId, cmd: { type: 'SquadOrder', realmId: V.band, squadId: V.squad, order } });
}

/** Walk on past one side of the map into the province next door, keeping your place along the border. */
function walkOn(side: Side): void {
  const o = V.open;
  const next = o?.view.edges?.[side];
  if (!o || !next) return;
  size();
  const mid = screenToTile(V.cam, canvas.width / 2, canvas.height / 2);
  const along = Math.max(0, Math.min(1, side === 'n' || side === 's' ? (mid.x + 0.5) / o.width : (mid.y + 0.5) / o.height));
  V.enter = { province: next.province, side: OPP[side], along: next.joined ? along : 0.5 };
  openVisit(next.province, V.from);
}

/** Start at the side you walked in from, at the same place along it. */
function enterFrom(side: Side, along: number): void {
  const o = V.open!;
  size();
  V.cam.zoom = 2;
  // A few tiles in from that side, at the same place along it.
  const x = side === 'w' ? 3 : side === 'e' ? o.width - 4 : Math.floor(along * o.width);
  const y = side === 'n' ? 3 : side === 's' ? o.height - 4 : Math.floor(along * o.height);
  centerCam(V.cam, canvas.width, canvas.height, x, y);
}

function renderBar(): void {
  const o = V.open;
  if (!o) return;
  const v = o.view;
  const whose = v.mode === 'live' ? (S.snap?.players.find((p) => p.realmId === v.realmId) ?? null) : null;
  const who = whose ? (whose.bot ? 'a computer neighbour' : `${esc(whose.name)}'s village${whose.online ? ' (online)' : ''}`) : 'a village of the world';
  const sight = v.know >= v.seeAt ? (v.know >= v.clearAt ? 'You see it clearly.' : 'You see it through a haze.') : 'You know too little to see its people: only its buildings, by report.';
  const band = V.band !== null ? ' <b>Your war band is here:</b> click one of its squads, right-click to move it or attack a den (Shift adds a stop).' : '';
  box.querySelector('.vtitle')!.innerHTML = `Inside ${esc(v.name)} <small>${who} · ${esc(knowledgeWord(v.know))}. ${sight}${band} Drag to look around, Esc to go back.</small>`;
  const ob = box.querySelector('.vowned')!;
  const gp = grandView.world?.provinces[v.province];
  const card = gp && v.mode !== 'home' ? ownedCard(grandView, gp, false) : '';
  ob.innerHTML = card;
  ob.classList.toggle('hidden', !card);
  const edges = v.mode === 'home' ? {} : (v.edges ?? {});
  box.querySelector('.vedges')!.innerHTML = (Object.keys(edges) as Side[])
    .map((side) => {
      const e = edges[side]!;
      const how = e.joined ? 'the land runs on across the border' : 'a road leads that way';
      return `<button class="vedge" data-side="${side}" data-vwalk="${side}" title="Walk on ${SIDE_NAME[side]} into ${esc(e.name)}: ${how}.">${ARROW[side]} ${esc(e.name)}</button>`;
    })
    .join('');
  box.querySelector('.vbtns')!.innerHTML = `<button data-vback>${V.from === 'village' ? 'Back to your village' : 'Back to the world map'}</button>${V.from === 'map' ? '<button data-vhome>Your village</button>' : ''}`;
}

/** Start with the village's hall in the middle of the screen. */
function centre(): void {
  const o = V.open!;
  const hut = o.snap.buildings.find((b) => b.realmId === o.view.realmId && b.type === 'hut') ?? o.snap.buildings.find((b) => b.realmId === o.view.realmId);
  const x = hut ? hut.x : o.width / 2;
  const y = hut ? hut.y : o.height / 2;
  size();
  V.cam.zoom = 2;
  centerCam(V.cam, canvas.width, canvas.height, x, y);
}

function size(): void {
  if (canvas.width !== window.innerWidth || canvas.height !== window.innerHeight) {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
  }
}

function terrainImage(o: Visit, tick: number): HTMLCanvasElement {
  if (!S.config) return o.image;
  const idx = seasonOf({ tick, config: S.config } as unknown as World).index;
  const key = idx === 2 ? 'autumn' : idx === 3 ? 'winter' : 'summer';
  if (key === 'summer') return o.image;
  return (V.tints[key] ??= tintTerrain(o.image, key));
}

/** Live views: the watched village's own sight, when you know the land well enough; else only yours. */
function liveSees(o: Visit): ((x: number, y: number) => boolean) | undefined {
  if (o.view.know < o.view.seeAt || !S.config) return homeSees;
  if (V.sight?.snap !== o.snap) {
    const input = { width: o.width, height: o.height, realms: o.snap.realms, buildings: o.snap.buildings, villagers: o.snap.villagers, terrain: o.terrain };
    const day = Math.floor(o.snap.tick / S.config.time.ticksPerDay);
    V.sight = { snap: o.snap, grid: sightGrid(S.config, input, o.view.realmId, day) };
  }
  const grid = V.sight.grid;
  return (x, y) => seesTile(grid, o.width, x + 0.5, y + 0.5) || homeSees(x, y);
}

/** Draw one frame (called from the main loop while a visit is open). */
export function visitFrame(now: number): void {
  const o = V.open;
  if (!o || !S.config || !S.welcome) return;
  size();
  if (o.view.mode === 'live' && S.snap) {
    if (o.snap !== S.snap) {
      o.snap = S.snap;
      o.snapAt = S.snapAt;
    }
    updateFog();
  }
  const live = o.view.mode === 'live';
  const clear = o.view.know >= o.view.seeAt;
  const sinceTicks = Math.min(((now - o.snapAt) / 1000) * S.config.time.ticksPerSecond * (o.snap.speed || 0), 40);
  g.fillStyle = '#10141a';
  g.fillRect(0, 0, canvas.width, canvas.height);
  drawWorld(g, terrainImage(o, o.snap.tick), o.snap, V.cam, {
    colorOf,
    sinceTicks,
    villagerTicksPerTile: S.config.villager.ticksPerTile,
    squadTicksPerTile: S.config.squads.ticksPerTile,
    visitorTicksPerTile: S.config.visitors?.ticksPerTile,
    ticksPerDay: S.config.time.ticksPerDay,
    ghost: null,
    // Seen through their eyes when you know them well; otherwise as a stranger.
    myRealmId: V.band ?? (clear ? o.view.realmId : S.welcome.realmId),
    selectedSquad: V.band !== null ? V.squad : null,
    selectedDen: null,
    selectedHamlet: null,
    selectedBuilding: null,
    flash: null,
    walkable: (x, y) => {
      const t = o.terrain[y * o.width + x];
      return t !== undefined && t !== Terrain.Water;
    },
    laneCost: (x, y) => (x < 0 || y < 0 || x >= o.width ? Infinity : laneCostOf(o.terrain[y * o.width + x])),
    ...(live ? { sees: liveSees(o), shows: clear ? undefined : homeShows, fog: clear ? null : fogCanvas } : {}),
  });
  // A haze over land you only know by report.
  const haze = o.view.know >= o.view.clearAt ? 0 : Math.min(0.6, ((o.view.clearAt - o.view.know) / o.view.clearAt) * 0.7);
  if (haze > 0 && !live) {
    g.fillStyle = `rgba(150,160,175,${haze.toFixed(2)})`;
    g.fillRect(0, 0, canvas.width, canvas.height);
  }
}

function hoverTip(e: MouseEvent): void {
  const o = V.open;
  if (!o || !S.config) return;
  const { x, y } = tileAt(e);
  const b = o.snap.buildings.find((b) => {
    const f = footprint(b);
    return x >= f.x0 && x < f.x0 + f.s && y >= f.y0 && y < f.y0 + f.s;
  });
  const name = b && b.type !== 'road' ? (S.config.buildings[b.type]?.name ?? b.type) : '';
  tip.classList.toggle('hidden', !name);
  if (name) {
    tip.textContent = b!.built ? name : `${name} (being built)`;
    tip.style.left = `${e.clientX + 14}px`;
    tip.style.top = `${e.clientY + 10}px`;
  }
}

canvas.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  orderSquad(e);
});
canvas.addEventListener('mousedown', (e) => {
  if (e.button !== 0) return;
  if (pickSquad(e)) return;
  V.drag = { x: e.clientX, y: e.clientY, cx: V.cam.x, cy: V.cam.y };
  canvas.style.cursor = 'grabbing';
});
window.addEventListener('mousemove', (e) => {
  if (!V.open) return;
  if (V.drag) {
    V.cam.x = V.drag.cx - (e.clientX - V.drag.x) / V.cam.zoom;
    V.cam.y = V.drag.cy - (e.clientY - V.drag.y) / V.cam.zoom;
  }
  if (e.target === canvas) hoverTip(e);
  else tip.classList.add('hidden');
});
window.addEventListener('mouseup', () => {
  V.drag = null;
  canvas.style.cursor = 'grab';
});
canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    const wx = e.clientX / V.cam.zoom + V.cam.x;
    const wy = e.clientY / V.cam.zoom + V.cam.y;
    // Whole steps only, so every art pixel stays the same size on screen.
    V.cam.zoom = Math.max(1, Math.min(6, V.cam.zoom + (e.deltaY < 0 ? 1 : -1)));
    V.cam.x = wx - e.clientX / V.cam.zoom;
    V.cam.y = wy - e.clientY / V.cam.zoom;
  },
  { passive: false },
);
box.addEventListener('click', (e) => {
  const t = e.target as HTMLElement;
  if (t.closest('[data-vback]')) closeVisit('back');
  else if (t.closest('[data-vhome]')) closeVisit('village');
  else if (t.closest('[data-vwalk]')) walkOn(t.closest<HTMLElement>('[data-vwalk]')!.dataset.vwalk as Side);
});
// While looking inside, keys move the view or close it; they never reach the village or world map behind.
window.addEventListener(
  'keydown',
  (e) => {
    if (!V.open || e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    const k = e.key.toLowerCase();
    if (k === 'escape' || k === 'm') closeVisit('back');
    else if (k === 'h') closeVisit('village');
    else if (e.shiftKey && k.startsWith('arrow')) walkOn(({ arrowup: 'n', arrowright: 'e', arrowdown: 's', arrowleft: 'w' } as Record<string, Side>)[k]!);
    else if (k === 'arrowleft') V.cam.x -= 48 / V.cam.zoom;
    else if (k === 'arrowright') V.cam.x += 48 / V.cam.zoom;
    else if (k === 'arrowup') V.cam.y -= 48 / V.cam.zoom;
    else if (k === 'arrowdown') V.cam.y += 48 / V.cam.zoom;
    else if (e.key === 'F9') return;
    else return void e.stopImmediatePropagation();
    e.preventDefault();
    e.stopImmediatePropagation();
  },
  { capture: true },
);
