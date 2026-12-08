// Browser side of dev-reference.html (bundled by tools/build-dev-docs.ts).
import { sprite, SPRITE_NAMES } from '../packages/client/src/grand/sprites';
import { drawBuildingArt } from '../packages/client/src/sprites';
import { PX_ICON_NAMES, pxIconUrl } from '../packages/client/src/pixelui/icons';

/* eslint-disable @typescript-eslint/no-explicit-any */
declare const cytoscape: any;
const D = (window as any).DEVDATA;
const V = D.village, W = D.world;
const root = document.getElementById('root')!;
const esc = (s: unknown) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

function doc(docs: Record<string, string>, path: string): string {
  if (docs[path]) return docs[path];
  const p = path.split('.');
  if (p.length > 1) { const q = [...p]; q[1] = '*'; if (docs[q.join('.')]) return docs[q.join('.')]; }
  const q = p.map((s, i) => (i > 0 && !(`${p.slice(0, i).join('.')}.${s}` in docs) ? '*' : s));
  return docs[q.join('.')] ?? '';
}

function cell(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return String(Math.round(v * 1000) / 1000);
  if (typeof v !== 'object') return esc(v);
  if (Array.isArray(v)) return v.every((x) => typeof x !== 'object') ? esc(v.join(', ')) : `<small>${esc(JSON.stringify(v))}</small>`;
  const e = Object.entries(v as object);
  if (!e.length) return '';
  return e.map(([k, x]) => `${esc(k)}: ${typeof x === 'object' ? `<small>${esc(JSON.stringify(x))}</small>` : cell(x)}`).join('<br>');
}

function table(side: 'village' | 'world', path: string, rows: Array<[string, any]>, docs: Record<string, string>): string {
  const cols: string[] = [];
  for (const [, r] of rows) if (r && typeof r === 'object') for (const k of Object.keys(r)) if (!cols.includes(k)) cols.push(k);
  const head = cols.map((c) => `<th title="${esc(doc(docs, `${path}.*.${c}`))}">${esc(c)}</th>`).join('');
  const body = rows.map(([id, r]) => `<tr><td class="n">${esc(id)}</td>${cols.map((c) => `<td>${cell(r?.[c])}</td>`).join('')}</tr>`).join('');
  const used = (D.usedIn[path] ?? []) as string[];
  return `<h3>${esc(side)}: ${esc(path)}</h3><div class="doc">${esc(doc(docs, path))}</div>${used.length ? `<div class="used">Used in: ${esc(used.join('; '))}</div>` : ''}<table><tr><th>id</th>${head}</tr>${body}</table>`;
}

const get = (o: any, path: string) => path.split('.').reduce((a, k) => a?.[k], o);
function section(side: 'village' | 'world', path: string): string {
  const v = get(side === 'village' ? V : W, path);
  if (!v) return '';
  const rows: Array<[string, any]> = Array.isArray(v) ? v.map((x: any, i: number) => [x?.name ?? String(i), typeof x === 'object' ? x : { value: x }]) : Object.entries(v).map(([k, x]: [string, any]) => [k, typeof x === 'object' && x ? x : { value: x }]);
  return table(side, path, rows, side === 'village' ? D.villageDocs : D.worldDocs);
}

/* ---------- 1. mind maps ---------- */
function graph(id: string, elements: any[], layout: any): void {
  const el = document.getElementById(id)!;
  if (typeof cytoscape === 'undefined') { el.innerHTML = '<p>Graph library failed to load (needs internet for the CDN).</p>'; return; }
  const cy = cytoscape({
    container: el, elements, layout,
    style: [
      { selector: 'node', style: { label: 'data(label)', 'background-color': 'data(color)', color: '#eadfc6', 'font-size': 9, 'text-valign': 'bottom', 'text-margin-y': 3, 'text-wrap': 'wrap', 'text-max-width': 90, width: 16, height: 16 } },
      { selector: 'edge', style: { width: 1.5, 'line-color': '#7a6a4a', 'target-arrow-color': '#7a6a4a', 'target-arrow-shape': 'triangle', 'curve-style': 'bezier' } },
      { selector: 'edge.unlock', style: { 'line-style': 'dashed', 'line-color': '#6a9ad0', 'target-arrow-color': '#6a9ad0' } },
    ],
  });
  const info = document.getElementById(`${id}-info`)!;
  cy.on('tap', 'node', (e: any) => { info.innerHTML = e.target.data('html'); });
}

function maps(): string {
  let h = '<h2 id="maps">Research &amp; knowledge maps</h2><p class="doc">Click a node for cost, effects and unlocks. Solid arrows: prerequisite. Dashed blue: unlocks a building, unit or decision.</p>';
  h += '<h3>Village research (growth.research)</h3><div id="g-v-info"></div><div id="g-v" class="graph"></div>';
  h += '<h3>World knowledge (knowledge.fields)</h3><div id="g-w-info"></div><div id="g-w" class="graph"></div>';
  return h;
}
function drawMaps(): void {
  const research = V.growth.research as Record<string, any>;
  const colH = ['', '', '#8ab060', '#d0a040', '#d06040'];
  const ve: any[] = [];
  for (const [id, r] of Object.entries(research)) {
    ve.push({ data: { id, label: `${r.name} (${r.cost})`, color: colH[r.hall] ?? '#aaa', html: `<b>${esc(r.name)}</b> id ${esc(id)} · cost ${r.cost} study · needs hall level ${r.hall}<br>${esc(r.desc)}<br>Effects: ${cell(r.effects)}` } });
    for (const q of r.requires) ve.push({ data: { source: q, target: id } });
  }
  graph('g-v', ve, { name: 'breadthfirst', directed: true, spacingFactor: 1.2 });

  const K = W.knowledge, we: any[] = [];
  const unlocks = (field: string, lvl: number): string[] => {
    const out: string[] = [];
    for (const [set, grp] of [['buildings', W.buildings], ['units', W.units], ['decisions', W.decisions]] as const)
      for (const [id, d] of Object.entries<any>(grp)) { const n = set === 'decisions' ? d.needs?.levels : d.needs; if (n && n[field] === lvl) out.push(`${set}:${id}`); }
    return out;
  };
  const seen = new Set<string>();
  for (const [field, levels] of Object.entries<any[]>(K.fields)) {
    levels.forEach((lv, i) => {
      const id = `${field}${i + 1}`, cost = Math.round(K.base * Math.pow(K.growth, i));
      const un = unlocks(field, i + 1);
      we.push({ data: { id, label: `${field} ${i + 1}: ${lv.name}`, color: '#7aa0d0', html: `<b>${esc(field)} level ${i + 1}: ${esc(lv.name)}</b> · ~${cost} points (base ${K.base} × ${K.growth}^${i}; neighbours ahead make it cheaper)<br>${esc(lv.desc)}<br>Mods: ${cell(lv.mods)}<br>Unlocks: ${esc(un.join(', ') || 'none')}` } });
      if (i > 0) we.push({ data: { source: `${field}${i}`, target: id } });
      for (const u of un) { if (!seen.has(u)) { seen.add(u); we.push({ data: { id: u, label: u, color: '#c08a4a', html: esc(u) } }); } we.push({ data: { source: id, target: u }, classes: 'unlock' }); }
    });
  }
  graph('g-w', we, { name: 'cose', animate: false, nodeRepulsion: 9000, idealEdgeLength: 60 });
}

/* ---------- 2. stats & modifiers ---------- */
function modifiers(): string {
  const rows = new Map<string, string[]>();
  const walk = (src: string, o: any, key: string) => {
    if (!o || typeof o !== 'object') return;
    for (const [k, v] of Object.entries(o)) {
      if ((key === 'mods' || key === 'loyalMods') && typeof v === 'number') { const a = rows.get(k) ?? []; a.push(`${src} (${v > 0 ? '+' : ''}${Math.round(v * 1000) / 1000})`); rows.set(k, a); }
      else if (typeof v === 'object') walk(src, v, k);
    }
  };
  const top = (root: any, tag: string) => { for (const [sec, group] of Object.entries<any>(root)) if (group && typeof group === 'object') for (const [id, d] of Object.entries<any>(group)) walk(`${tag}.${sec}.${id}`, d, ''); };
  top(W, 'world');
  walk('world.knowledge', W.knowledge.fields, '');
  const body = [...rows.entries()].sort().map(([k, srcs]) => `<tr><td class="n">${esc(k)}</td><td>${srcs.length}</td><td>${esc(srcs.join('; '))}</td></tr>`).join('');
  const used = (D.usedIn.mods ?? []) as string[];
  return `<h3>All modifiers (mods on governments, policies, traits, religions, buildings, knowledge…)</h3><div class="doc">${esc(doc(D.worldDocs, 'mods'))}</div>${used.length ? `<div class="used">Used in: ${esc(used.join('; '))}</div>` : ''}<table><tr><th>modifier</th><th>#</th><th>given by (value)</th></tr>${body}</table>`;
}
function stats(): string {
  let h = '<h2 id="stats">Stats &amp; modifiers</h2><p class="doc">Hover a column title for its help text.</p><h2>Village</h2>';
  for (const p of ['buildings', 'jobs', 'resources', 'growth.hall', 'growth.research', 'growth.spells', 'growth.works', 'troops.gear', 'troops.designs', 'troops.ranks', 'monsters.kinds', 'goals']) h += section('village', p);
  h += '<h2>World</h2>';
  for (const p of ['terrains', 'buildings', 'units', 'governments', 'policies', 'traits', 'religions', 'schools', 'estates', 'privileges', 'wonders', 'goods', 'ages', 'ranks', 'decisions', 'lairs']) h += section('world', p);
  return h + modifiers();
}

/* ---------- 3. sprites & icons ---------- */
function art(): string {
  return '<h2 id="art">All sprites &amp; icons</h2><h3>Village buildings (with cost)</h3><div id="a-b" class="sprites"></div><h3>World-map sprites</h3><div id="a-s" class="sprites"></div><h3>HUD icons (12×12)</h3><div id="a-i" class="sprites"></div>';
}
function card(host: string, name: string, c: HTMLElement | null, extra = ''): void {
  const d = document.createElement('div'); d.className = 'sp';
  if (c) d.appendChild(c);
  d.insertAdjacentHTML('beforeend', `<b>${esc(name)}</b>${extra ? `<br><span class="doc">${extra}</span>` : ''}`);
  document.getElementById(host)!.appendChild(d);
}
function drawArt(): void {
  for (const [id, b] of Object.entries<any>(V.buildings)) {
    const c = document.createElement('canvas'); c.width = 88; c.height = 88;
    const g = c.getContext('2d')!; g.imageSmoothingEnabled = false; g.scale(2, 2);
    try { drawBuildingArt(g, id, 0, 0, '#a06a32', 1); } catch { /* some types need state */ }
    card('a-b', b.name ?? id, c, `${esc(id)}<br>${esc(JSON.stringify(b.cost ?? {}))}`);
  }
  for (const n of SPRITE_NAMES) card('a-s', n, sprite(n, '#c0c0c0', 4));
  for (const n of PX_ICON_NAMES) { const i = new Image(48, 48); i.src = pxIconUrl(n); i.style.imageRendering = 'pixelated'; i.style.margin = '0 auto'; i.style.display = 'block'; card('a-i', n, i as any); }
}

root.innerHTML = maps() + stats() + art();
drawMaps();
drawArt();
