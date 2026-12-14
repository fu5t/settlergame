// Looking into a neighbouring village from the edge of your map. The village is not kept as tiles anywhere: the
// world simulates it as numbers in the background, and this pop-up "hydrates" a small picture of it from those
// numbers only while you look (more detail the better you know it). From here you can also send things its way.
import type { Province } from '@game/shared';
import { bandProblem, dispatchProblem, leadershipProblem, type GrandConfig } from '@game/sim';
import { grandView } from '../main';
import { esc } from '../grand/common';
import { glimpse, guess, knowOf } from '../grand/knowledge';
import { toast } from './hud';
import { openVisit } from './visit';
import { edgeProvinces, EDGE_DIRS, type EdgeDir } from './edges';

const R = { open: false, dir: null as EdgeDir | null };
const box = document.createElement('div');
box.id = 'nbview';
box.className = 'hidden';
document.body.appendChild(box);
const style = document.createElement('style');
style.textContent = `
#nbview { position: fixed; inset: 0; z-index: 13; display: flex; align-items: center; justify-content: center; background: rgba(8,9,12,.6); }
#nbview.hidden { display: none; }
#nbview .win { width: min(520px, 94vw); max-height: 92vh; overflow-y: auto; background: #1e1a12; border: 2px solid #8a7448; padding: 8px; box-shadow: 0 12px 40px rgba(0,0,0,.8); color: #2a2014; font: bold 12px/1.35 'Courier New', monospace; }
#nbview .head { display: flex; justify-content: space-between; align-items: center; color: #e6d8b0; padding: 2px 4px 6px; }
#nbview canvas { width: 100%; image-rendering: pixelated; border: 2px solid #8a7448; display: block; }
#nbview .parch { background: #e6d8b0; padding: 8px; margin-top: 6px; }
#nbview .muted { color: #7a6a4a; } #nbview .bad { color: #a02818; } #nbview .good { color: #2a6a1a; }
#nbview .acts { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 6px; }
#nbview button { font: bold 12px 'Courier New', monospace; color: #2a2014; background: #d6c494; padding: 3px 8px; cursor: pointer; border: 2px solid; border-color: #f4ead0 #5a4a2a #5a4a2a #f4ead0; border-radius: 0; }
#nbview button:disabled { color: #8a7a5a; cursor: default; }
#nbview .head button { background: #6a2a1a; color: #e6d8b0; }
`;
document.head.appendChild(style);

export const isNeighbourOpen = (): boolean => R.open;
export function closeNeighbour(): void {
  R.open = false;
  box.classList.add('hidden');
}
export function openNeighbour(dir: EdgeDir): void {
  if (!edgeProvinces()[dir]) return;
  R.open = true;
  R.dir = dir;
  box.classList.remove('hidden');
  render();
}

function hash(a: number, b: number): number {
  let h = (a * 374761393 + b * 668265263) >>> 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Hydrate a picture of the village from its numbers (drawn only while the pop-up is open). */
function paint(c: HTMLCanvasElement, p: Province, know: number): void {
  const w = grandView.world!;
  const cfg = w.config as GrandConfig;
  const g = c.getContext('2d')!;
  const W = (c.width = 240);
  const H = (c.height = 130);
  const v = w.villages?.find((x) => x.id === p.id);
  const dev = p.dev.tax + p.dev.prod + p.dev.man;
  const pop = v ? v.pop : dev * 14;
  const men = v ? v.men : pop * 0.18;
  const food = v ? v.food : 60;
  g.imageSmoothingEnabled = false;
  // Sky in flat pixel bands, darker overhead.
  ['#6a8fb8', '#7e9fc4', '#92afcc', '#a6c0d6', '#b8d0e0'].forEach((c, i) => {
    g.fillStyle = c;
    g.fillRect(0, i * 10, W, 10);
  });
  g.fillStyle = cfg.terrains[p.terrain]?.color ?? '#5a7a3a';
  g.fillRect(0, 50, W, H - 50);
  g.fillStyle = 'rgba(0,0,0,.15)';
  for (let i = 0; i < 80; i++) g.fillRect(Math.floor(hash(p.id, i) * W), 52 + Math.floor(hash(i, p.id) * (H - 54)), 2, 1);
  // Fields grow with how well fed they are.
  const fields = Math.round(2 + (food / 100) * 5);
  for (let i = 0; i < fields; i++) {
    const x = 8 + Math.floor(hash(p.id, 100 + i) * (W - 50));
    const y = 84 + Math.floor(hash(p.id, 200 + i) * (H - 100));
    g.fillStyle = food > 40 ? '#c8b050' : '#8a7a40';
    g.fillRect(x, y, 26, 10);
    g.fillStyle = 'rgba(90,70,20,.5)';
    for (let k = 0; k < 26; k += 4) g.fillRect(x + k, y, 1, 10);
  }
  // Houses: one per ~12 villagers.
  const houses = Math.max(2, Math.min(26, Math.round(pop / 12)));
  for (let i = 0; i < houses; i++) {
    const x = 12 + Math.floor(hash(p.id, i) * (W - 36));
    const y = 56 + Math.floor(hash(i, p.id + 9) * 40);
    g.fillStyle = '#8a6a44';
    g.fillRect(x, y + 6, 14, 9);
    g.fillStyle = hash(i, p.id) > 0.5 ? '#8a3a2a' : '#6a4a2a';
    g.fillRect(x - 1, y + 2, 16, 5);
  }
  // Soldiers (only if you can tell).
  if (know >= cfgIntel(cfg).showArmies) {
    const shown = Math.min(20, Math.round(men / 3));
    g.fillStyle = '#e8e8e8';
    for (let i = 0; i < shown; i++) g.fillRect(20 + Math.floor(hash(p.id, 300 + i) * (W - 40)), 100 + Math.floor(hash(300 + i, p.id) * 22), 2, 4);
  }
  if (p.lair && know >= cfgIntel(cfg).showArmies) {
    g.fillStyle = '#2a1a20';
    g.fillRect(W - 40, 56, 30, 14);
    g.fillStyle = '#a02818';
    g.fillRect(W - 30, 60, 4, 4);
  }
  const owner = p.owner === null ? null : w.nations[p.owner];
  if (owner) {
    g.fillStyle = '#4a3a22';
    g.fillRect(10, 30, 2, 26);
    g.fillStyle = owner.color;
    g.fillRect(12, 30, 14, 9);
  }
  // The less you know, the thicker the haze (a fixed pattern, so it does not flicker).
  const haze = 1 - Math.min(1, know);
  for (let y = 0; y < H; y += 4) for (let x = 0; x < W; x += 4) {
    if (hash(x + p.id, y) < haze * 0.9) {
      g.fillStyle = `rgba(190,196,204,${0.35 + haze * 0.5})`;
      g.fillRect(x, y, 4, 4);
    }
  }
}
const cfgIntel = (cfg: GrandConfig) => cfg.intel;

function cmdBtn(label: string, cmd: object, problem: string | null, tip = ''): string {
  return `<button data-nbcmd="${esc(JSON.stringify(cmd))}"${problem ? ` disabled title="${esc(problem)}"` : tip ? ` title="${esc(tip)}"` : ''}>${label}</button>`;
}

export function renderNeighbour(): void {
  if (R.open) render();
}

function render(): void {
  const w = grandView.world;
  const me = grandView.me();
  const p = R.dir ? edgeProvinces()[R.dir] : null;
  if (!w || !p || !me) return closeNeighbour();
  const cfg = w.config as GrandConfig;
  const know = knowOf(w, me, p.id);
  const v = w.villages?.find((x) => x.id === p.id);
  const name = p.sea ? 'the sea' : p.name;
  let acts = '';
  if (!p.sea) {
    acts += cmdBtn('Send envoy (gift 30 gold)', { type: 'Leadership', province: p.id, action: 'gift', gold: 30 }, leadershipProblem(w, me.id, p.id, 'gift', 30), 'Wins goodwill with the village leaders');
    acts += cmdBtn('Send caravan', { type: 'Dispatch', province: p.id, kind: 'caravan' }, dispatchProblem(w, me.id, p.id), 'Food and goods: a fuller larder and goodwill');
    if (p.owner !== null && p.owner !== me.nation) acts += cmdBtn('Send spies', { type: 'Spy', target: p.owner }, null, 'Learn more of that realm');
    acts += me.band
      ? cmdBtn('March war band here', { type: 'Band', action: 'move', to: p.id }, bandProblem(w, me, 'move', p.id))
      : cmdBtn('Muster war band', { type: 'Band', action: 'muster' }, bandProblem(w, me, 'muster'));
  }
  const people = v && know >= cfg.intel.showBuildings ? `<div class="small">${Math.round(v.pop)} people, about ${Math.round(v.men)} fighters, food ${Math.round(v.food)}%.</div>` : `<div class="small">About ${guess((p.dev.tax + p.dev.prod + p.dev.man) * 14, know, p.id * 7 + 5, w.day, cfg.intel.exactAt)} people (a guess).</div>`;
  const tabs = EDGE_DIRS.filter((d) => edgeProvinces()[d] && d !== R.dir).map((d) => `<button data-nbdir="${d}">${edgeProvinces()[d]!.sea ? 'the sea' : esc(edgeProvinces()[d]!.name)} (${d.toUpperCase()})</button>`).join('');
  box.innerHTML = `<div class="win"><div class="head"><b>${esc(name)}</b><button data-nbclose="1">Close (Esc)</button></div>
    <canvas id="nbpic"></canvas>
    <div class="parch">${people}${glimpse(w, me, p, know)}
      <div class="muted small" style="margin-top:4px">The village is simulated as numbers while you are away; this picture is drawn from them when you look.</div>
      <div class="acts">${acts}</div>
      <div class="acts"><button data-nbvisit="${p.id}">Walk over and look</button><button data-nbmap="${p.id}">Show on the world map</button>${tabs}</div></div></div>`;
  paint(box.querySelector<HTMLCanvasElement>('#nbpic')!, p, know);
}

box.addEventListener('click', (e) => {
  const t = e.target as HTMLElement;
  if (t === box || t.closest('[data-nbclose]')) return closeNeighbour();
  const dir = t.closest<HTMLElement>('[data-nbdir]')?.dataset.nbdir as EdgeDir | undefined;
  if (dir) return openNeighbour(dir);
  const look = t.closest<HTMLElement>('[data-nbvisit]');
  if (look) {
    closeNeighbour();
    return openVisit(Number(look.dataset.nbvisit), 'village');
  }
  const m = t.closest<HTMLElement>('[data-nbmap]');
  if (m) {
    closeNeighbour();
    return void import('./edges').then((x) => x.openEdgeOnMap(Number(m.dataset.nbmap)));
  }
  const b = t.closest<HTMLButtonElement>('button[data-nbcmd]');
  if (b && !b.disabled) {
    grandView.command(JSON.parse(b.dataset.nbcmd!));
    setTimeout(() => R.open && render(), 400);
  }
});
document.addEventListener('grand-toast', (e) => {
  if (R.open) toast((e as CustomEvent<{ text: string; ok: boolean }>).detail.text, (e as CustomEvent<{ ok: boolean }>).detail.ok);
});
