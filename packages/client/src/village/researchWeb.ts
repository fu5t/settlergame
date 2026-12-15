// The research web: a big pop-up that opens when you click your School (or the button in the
// Research tab). Every study is a node; lines join a study to the ones it needs. Learned studies
// glow gold, the one being studied fills up green, ones you can start now are bright, and
// undiscovered ones show as "?" until your village finds them. Click a node for details and Study.
import { type Realm } from '@game/shared';
import { buildingsUnlockedBy, isDiscovered, studyProblem, type World } from '@game/sim';
import { S } from './state';
import { escapeHtml, toast } from './hud';
import { send, worldView, myRealm } from '../main';

const R = { open: false, key: '', picked: null as string | null };

const box = document.createElement('div');
box.id = 'resweb';
box.className = 'hidden';
document.body.appendChild(box);
const style = document.createElement('style');
style.textContent = `
#resweb { position: fixed; inset: 0; z-index: 13; display: flex; align-items: center; justify-content: center; background: rgba(8, 9, 12, 0.6);
  --ink: #2a2014; --parch: #e6d8b0; --parch2: #d6c494; --frame: #1e1a12; --edge: #8a7448; --hi: #f4ead0; }
#resweb.hidden { display: none; }
#resweb .win { width: calc(100vw - 60px); height: calc(100vh - 60px); display: flex; flex-direction: column; background: var(--frame); color: var(--parch); padding: 6px;
  border: 2px solid var(--edge); box-shadow: inset 0 0 0 2px var(--frame), inset 0 0 0 3px var(--edge); font: bold 12px/1.35 'Courier New', ui-monospace, monospace; }
#resweb .head { display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 4px 6px 8px; border-bottom: 2px solid var(--edge); }
#resweb h2 { margin: 0; font: bold 16px Georgia, serif; letter-spacing: 2px; text-transform: uppercase; text-shadow: 2px 2px 0 #000; }
#resweb .body { flex: 1; display: flex; gap: 6px; min-height: 0; margin-top: 6px; }
#resweb .web { flex: 1; min-width: 0; background: #1c1810; border: 2px solid var(--edge); }
#resweb .web svg { width: 100%; height: 100%; display: block; }
#resweb .side { width: 270px; background: var(--parch); color: var(--ink); border: 2px solid var(--edge); padding: 8px; overflow-y: auto; }
#resweb .side h3 { margin: 0 0 4px; font: bold 14px Georgia, serif; }
#resweb .muted { color: #7a6a4a; } #resweb .good { color: #2a6a1a; } #resweb .bad { color: #a02818; }
#resweb button { font: bold 12px 'Courier New', monospace; color: var(--ink); background: var(--parch2); padding: 3px 8px; cursor: pointer;
  border: 2px solid; border-color: var(--hi) #5a4a2a #5a4a2a var(--hi); border-radius: 0; outline: 1px solid var(--frame); }
#resweb button:disabled { color: #8a7a5a; cursor: default; }
#resweb .head button { background: #6a2a1a; color: var(--parch); border-color: #a0503a #3a1208 #3a1208 #a0503a; }
#resweb .node { cursor: pointer; }
#resweb .node text { font: bold 13px 'Courier New', monospace; pointer-events: none; }
#resweb .bar { height: 8px; background: #8a7a5a; margin: 4px 0; } #resweb .bar i { display: block; height: 100%; background: #4a8a2a; }
`;
document.head.appendChild(style);

export function isResearchOpen(): boolean {
  return R.open;
}
export function openResearch(): void {
  R.open = true;
  R.key = '';
  box.classList.remove('hidden');
  const w = worldView();
  const realm = myRealm();
  if (w && realm) renderResearch(w, realm);
}
export function closeResearch(): void {
  R.open = false;
  box.classList.add('hidden');
}

const ringR = (d: number) => 210 + d * 140;
/** Where each study sits: rings around the centre by how many studies lead up to it. */
function layout(world: World): Map<string, { x: number; y: number; depth: number }> {
  const all = world.config.growth.research;
  const ids = Object.keys(all);
  const depth = new Map<string, number>();
  const depthOf = (id: string, seen = new Set<string>()): number => {
    if (depth.has(id)) return depth.get(id)!;
    if (seen.has(id)) return 0;
    seen.add(id);
    const reqs = (all[id]?.requires ?? []).filter((r) => all[r]);
    const d = reqs.length ? 1 + Math.max(...reqs.map((r) => depthOf(r, seen))) : 0;
    depth.set(id, d);
    return d;
  };
  ids.forEach((id) => depthOf(id));
  const angle = new Map<string, number>();
  const maxD = Math.max(0, ...depth.values());
  for (let d = 0; d <= maxD; d++) {
    const ring = ids.filter((id) => depth.get(id) === d);
    const want = ring.map((id) => {
      const reqs = all[id]!.requires.filter((r) => angle.has(r));
      if (!reqs.length) return { id, a: (ring.indexOf(id) / ring.length) * Math.PI * 2 - Math.PI / 2 };
      // average of the parents' angles, on the circle
      const sx = reqs.reduce((s, r) => s + Math.cos(angle.get(r)!), 0);
      const sy = reqs.reduce((s, r) => s + Math.sin(angle.get(r)!), 0);
      return { id, a: Math.atan2(sy, sx) };
    });
    want.sort((p, q) => p.a - q.a);
    // keep nodes on one ring apart
    const gap = Math.min((Math.PI * 2) / Math.max(1, want.length), 110 / ringR(d));
    for (let pass = 0; pass < 3; pass++)
      for (let i = 1; i < want.length; i++) if (want[i]!.a - want[i - 1]!.a < gap) want[i]!.a = want[i - 1]!.a + gap;
    want.forEach((w) => angle.set(w.id, w.a));
  }
  const pos = new Map<string, { x: number; y: number; depth: number }>();
  for (const id of ids) {
    const d = depth.get(id)!;
    const r = ringR(d);
    pos.set(id, { x: Math.cos(angle.get(id)!) * r, y: Math.sin(angle.get(id)!) * r, depth: d });
  }
  return pos;
}

type State = 'done' | 'current' | 'ready' | 'blocked' | 'hidden';
function stateOf(world: World, realm: Realm, id: string): State {
  if (realm.research.done.includes(id)) return 'done';
  if (!isDiscovered(world, realm, id)) return 'hidden';
  if (realm.research.current === id) return 'current';
  return studyProblem(world, realm, id) ? 'blocked' : 'ready';
}

// Pixel drawing helpers: everything is made of whole 4-unit blocks (no curves, no slanted edges).
const G = 4;
const snap = (v: number) => Math.round(v / G);
const cell = (cx: number, cy: number, w = 1, h = 1) => `M${cx * G} ${cy * G}h${w * G}v${h * G}h${-w * G}z`;
/** Stair-stepped line between two points; `dash` > 0 skips every other run of that many blocks. */
function pixLine(ax: number, ay: number, bx: number, by: number, thick: number, dash = 0): string {
  let x = snap(ax), y = snap(ay);
  const x1 = snap(bx), y1 = snap(by);
  const dx = Math.abs(x1 - x), dy = -Math.abs(y1 - y), sx = x < x1 ? 1 : -1, sy = y < y1 ? 1 : -1;
  let err = dx + dy, n = 0, d = '';
  for (;;) {
    if (!dash || Math.floor(n / dash) % 2 === 0) d += cell(x, y) + (thick > 1 ? cell(x + 1, y) + cell(x, y + 1) : '');
    n++;
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x += sx; }
    if (e2 <= dx) { err += dx; y += sy; }
  }
  return d;
}
/** Pixel diamond of n blocks per side, as a filled stroke layer plus an inner fill layer. */
function pixDiamond(n: number, fill: string, stroke: string): string {
  let o = '', i = '';
  for (let r = -n; r <= n; r++) {
    const w = n - Math.abs(r);
    o += cell(-w, r, 2 * w + 1);
    if (w >= 2) i += cell(-w + 1, r, 2 * w - 1);
  }
  return `<path d="${o}" fill="${stroke}"/><path d="${i}" fill="${fill}"/>`;
}
function pixDiamondOutline(n: number, color: string): string {
  let d = '';
  for (let r = -n; r <= n; r++) {
    const w = n - Math.abs(r);
    d += w === 0 ? cell(0, r) : cell(-w, r) + cell(w, r);
  }
  return `<path d="${d}" fill="${color}"/>`;
}
/** Stepped progress bar of 10 blocks. */
function pixBar(frac: number, y: number): string {
  const on = Math.round(Math.max(0, Math.min(1, frac)) * 10);
  let d = '', e = '';
  for (let k = 0; k < 10; k++) {
    const c = `M${-30 + k * 6} ${y}h5v4h-5z`;
    if (k < on) d += c; else e += c;
  }
  return `<path d="${e}" fill="#26221a"/><path d="${d}" fill="#9adc6a"/>`;
}

const LOOK: Record<State, { fill: string; stroke: string; text: string }> = {
  done: { fill: '#c8a040', stroke: '#f4dc80', text: '#2a2014' },
  current: { fill: '#3a6a22', stroke: '#9adc6a', text: '#f4ead0' },
  ready: { fill: '#e6d8b0', stroke: '#f4ead0', text: '#2a2014' },
  blocked: { fill: '#4a4230', stroke: '#7a6a4a', text: '#b8a880' },
  hidden: { fill: '#26221a', stroke: '#4a4230', text: '#6a5e44' },
};

export function renderResearch(world: World, realm: Realm): void {
  if (!R.open) return;
  const all = world.config.growth.research;
  const ids = Object.keys(all);
  const states = ids.map((id) => stateOf(world, realm, id));
  const key = JSON.stringify([states, R.picked, Math.floor(realm.research.progress), realm.hall, ids.map((id) => studyProblem(world, realm, id))]);
  if (key === R.key) return;
  R.key = key;
  const pos = layout(world);
  const st = new Map(ids.map((id, i) => [id, states[i]!]));
  const edges = ids.flatMap((id) =>
    all[id]!.requires.filter((r) => pos.has(r)).map((r) => {
      const a = pos.get(r)!;
      const b = pos.get(id)!;
      const lit = st.get(r) === 'done';
      return `<path d="${pixLine(a.x, a.y, b.x, b.y, lit ? 2 : 1)}" fill="${lit ? '#c8a040' : '#4a4230'}"/>`;
    }),
  );
  // spokes from the School in the middle to the first ring
  const spokes = ids.filter((id) => pos.get(id)!.depth === 0).map((id) => {
    const p = pos.get(id)!;
    return `<path d="${pixLine(0, 0, p.x, p.y, 1, 2)}" fill="#3a3324"/>`;
  });
  const cur = realm.research.current;
  const nodes = ids.map((id) => {
    const p = pos.get(id)!;
    const s = st.get(id)!;
    const L = LOOK[s];
    const r = all[id]!;
    const name = s === 'hidden' ? '?' : r.name;
    const ring = s === 'current' ? pixBar(realm.research.progress / r.cost, 58) : '';
    const sel = R.picked === id ? pixDiamondOutline(11, '#f4ead0') : '';
    return `<g class="node" data-node="${id}" transform="translate(${p.x},${p.y})"><title>${escapeHtml(s === 'hidden' ? 'Not discovered yet' : r.name)}</title>${sel}
      ${pixDiamond(9, L.fill, L.stroke)}${ring}
      <text y="${s === 'hidden' ? 5 : 52}" text-anchor="middle" fill="${s === 'hidden' ? L.text : '#e6d8b0'}" ${s === 'hidden' ? 'font-size="18"' : ''}>${escapeHtml(name)}</text>
      ${s !== 'hidden' ? `<text y="4" text-anchor="middle" fill="${L.text}">${s === 'done' ? '✔' : r.cost}</text>` : ''}</g>`;
  });
  const ps = [...pos.values()];
  const x0 = Math.min(-80, ...ps.map((p) => p.x)) - 70;
  const x1 = Math.max(80, ...ps.map((p) => p.x)) + 70;
  const y0 = Math.min(-80, ...ps.map((p) => p.y)) - 50;
  const y1 = Math.max(80, ...ps.map((p) => p.y)) + 70;
  const hub = `<g>${pixDiamond(14, '#3a2e1c', '#c8a040')}<text y="-4" text-anchor="middle" fill="#f4dc80" style="font:bold 13px Georgia,serif">SCHOOL</text>
    <text y="14" text-anchor="middle" fill="#e6d8b0" style="font:bold 11px 'Courier New',monospace">${realm.research.done.length}/${ids.length}</text></g>`;
  const svg = `<svg shape-rendering="crispEdges" viewBox="${x0} ${y0} ${x1 - x0} ${y1 - y0}" preserveAspectRatio="xMidYMid meet">${spokes.join('')}${edges.join('')}${hub}${nodes.join('')}</svg>`;
  const curLine = cur && all[cur]
    ? `Studying <b>${escapeHtml(all[cur]!.name)}</b>: ${Math.floor(realm.research.progress)} / ${all[cur]!.cost}`
    : '<span style="color:#e0b040">Nothing being studied: click a bright node, then Study.</span>';
  const noSchool = !world.buildings.some((b) => b.realmId === realm.id && b.type === 'school' && b.built);
  box.innerHTML = `<div class="win"><div class="head"><h2>Research</h2><span>${noSchool ? 'Build a School and put Scholars in it to study.' : curLine}</span><button data-rclose="1">Close (Esc)</button></div>
    <div class="body"><div class="web">${svg}</div><div class="side">${sideHtml(world, realm)}</div></div></div>`;
}

function sideHtml(world: World, realm: Realm): string {
  const all = world.config.growth.research;
  const id = R.picked;
  const legend = `<div class="muted" style="margin-top:10px">Gold = learned · green = studying · pale = ready to study · dark = needs something first · ? = not discovered yet (grow and upgrade your buildings to find more).</div>`;
  if (!id || !all[id]) return `<h3>The research web</h3><div>Click a node to see what it does. Lines join a study to the ones it needs first.</div>${legend}`;
  const r = all[id]!;
  const s = stateOf(world, realm, id);
  if (s === 'hidden') return `<h3>Undiscovered</h3><div>Your village has not found this study yet. Grow your village and upgrade your buildings to discover it.</div>${legend}`;
  const p = s === 'ready' || s === 'blocked' ? studyProblem(world, realm, id) : null;
  const needs = r.requires.map((q) => `${realm.research.done.includes(q) ? '✔' : '✗'} ${escapeHtml(all[q]?.name ?? q)}`).join('<br>');
  const opens = buildingsUnlockedBy(world, id).map((t) => S.config!.buildings[t]?.name ?? t);
  let act: string;
  if (s === 'done') act = '<div class="good">Learned.</div>';
  else if (s === 'current') act = `<div class="good">Studying now.</div><div class="bar"><i style="width:${Math.min(100, Math.round((realm.research.progress / r.cost) * 100))}%"></i></div>`;
  else if (p) act = `<div class="bad">${escapeHtml(p)}</div>`;
  else act = `<button data-rstudy="${id}">Study (${r.cost} study points)</button>${realm.research.current ? '<div class="muted small">Switching loses the progress on the current study.</div>' : ''}`;
  return `<h3>${escapeHtml(r.name)}</h3><div>${escapeHtml(r.desc)}</div>
    <div style="margin-top:6px">Cost: <b>${r.cost}</b> study points · needs hall level ${r.hall}</div>
    ${needs ? `<div style="margin-top:6px">Needs first:<br>${needs}</div>` : ''}
    ${opens.length ? `<div style="margin-top:6px">Unlocks: ${escapeHtml(opens.join(', '))}</div>` : ''}
    <div style="margin-top:8px">${act}</div>${legend}`;
}

box.addEventListener('click', (e) => {
  const t = e.target as HTMLElement;
  if (t === box || t.closest('[data-rclose]')) return closeResearch();
  const n = t.closest<SVGGElement>('[data-node]');
  if (n) R.picked = n.dataset.node ?? null;
  const b = t.closest<HTMLButtonElement>('button[data-rstudy]');
  if (b && S.welcome) {
    if (b.disabled) return toast('Not yet.');
    send({ type: 'Growth', realmId: S.welcome.realmId, action: 'study', id: b.dataset.rstudy! });
  }
  R.key = '';
  const w = worldView();
  const realm = myRealm();
  if (w && realm) renderResearch(w, realm);
});
