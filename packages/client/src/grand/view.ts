// The world map screen: the continent, its realms, and you (a village leader
// inside one of them). Everything here is display plus requests to the server.
import type { Army, Character, GrandCommand, GrandState, GrandWorld, Nation, Province, War } from '@game/shared';
import {
  acceptance,
  ageOf,
  armyMen,
  atWarWith,
  baseOpinion,
  buildCost,
  DIPLO_ACTIONS,
  eventOptions,
  eventText,
  forceLimit,
  regimentCount,
  retrainCost,
  retrainOptions,
  unitsFor,
  warProblem,
  buildProblem,
  calendar,
  crownStrength,
  decisionCooldown,
  decisionProblem,
  developCost,
  devOf,
  factionPower,
  hopsFromCapital,
  knowledgeCost,
  lairStrength,
  bandPower,
  bandProblem,
  gmod,
  nationMods,
  controlOf,
  petitionProblem,
  rankTier,
  taskProblem,
  type GrandConfig,
} from '@game/sim';
import { drawSprite, LAIR_SPRITE, soldierSprite } from './sprites';
import { MAP_MODES, nationLabels, paintDim, paintHighlight, paintMap, provinceAt, RACE_COLORS, S, shortName, type MapCamera, type MapMode } from './map';

type GTab = 'you' | 'realm' | 'province' | 'learn' | 'army' | 'world';

const TABS: { id: GTab; icon: string; name: string; key: string }[] = [
  { id: 'you', icon: '☗', name: 'You', key: 'Y' },
  { id: 'realm', icon: '♛', name: 'Realm', key: 'R' },
  { id: 'province', icon: '⌖', name: 'Place', key: 'I' },
  { id: 'learn', icon: '✦', name: 'Learn', key: 'K' },
  { id: 'army', icon: '⚔', name: 'Troops', key: 'T' },
  { id: 'world', icon: '◎', name: 'World', key: 'W' },
];

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const num = (n: number) => (Math.abs(n) >= 100 ? Math.round(n).toString() : (Math.round(n * 10) / 10).toString());
const signed = (n: number) => (n > 0 ? '+' : '') + num(n);
const SKILLS: [keyof Character & ('adm' | 'dip' | 'mil' | 'mag'), string][] = [
  ['adm', 'Rule'],
  ['dip', 'Talk'],
  ['mil', 'War'],
  ['mag', 'Magic'],
];

export interface GrandViewHost {
  send(id: number, cmd: GrandCommand): void;
  /** Leave the map and go back to the village. */
  toVillage(): void;
}

export class GrandView {
  world: GrandWorld | null = null;
  cfg: GrandConfig | null = null;
  playerId = '';
  visible = false;
  private mode: MapMode = 'political';
  private base: HTMLCanvasElement | null = null;
  private baseKey = '';
  private highlight: { id: number; img: HTMLCanvasElement } | null = null;
  private labels: ReturnType<typeof nationLabels> = [];
  private cam: MapCamera = { x: 0, y: 0, zoom: 6 };
  private selected: number | null = null;
  private tab: GTab = 'you';
  private nextId = 1;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private panel: HTMLElement;
  private tip: HTMLElement;
  private drag: { x: number; y: number; cx: number; cy: number; moved: boolean } | null = null;
  private hover: { x: number; y: number } | null = null;
  private panelDirty = true;
  /** Your army picked for orders (rulers): right-click a province to march. */
  private army: number | null = null;
  /** Your own war band is selected (right-click marches it). */
  private bandSel = false;

  constructor(private host: GrandViewHost) {
    this.canvas = document.getElementById('gmap') as HTMLCanvasElement;
    this.ctx = this.canvas.getContext('2d')!;
    this.panel = document.getElementById('gpanel')!;
    this.tip = document.getElementById('gtip')!;
    this.wire();
  }

  // ---- Data ----

  setWorld(world: GrandWorld, playerId: string): void {
    this.world = world;
    this.cfg = world.config as GrandConfig;
    this.playerId = playerId;
    this.baseKey = '';
    const me = this.me();
    const home = me?.village ? world.provinces[me.village.province] : undefined;
    if (home) {
      this.selected = home.id;
      this.centerOn(home.cx, home.cy);
    }
    this.renderTabs();
    this.renderLegend();
    this.panelDirty = true;
  }

  /** The key for the current map mode, bottom left above the mode buttons. */
  private renderLegend(): void {
    const el = document.getElementById('glegend');
    if (!el || !this.world || !this.cfg) return;
    const cfg = this.cfg;
    const world = this.world;
    const sw = (color: string, label: string, shape = '') => `<span class="lg"><i class="${shape}" style="background:${color}"></i>${esc(label)}</span>`;
    const present = <T,>(f: (p: GrandWorld['provinces'][number]) => T) => new Set(world.provinces.filter((p) => !p.sea).map(f));
    let html = '';
    switch (this.mode) {
      case 'political':
        html = sw('#a49e90', 'Capital (castle)', 'sq') + sw('#f2eee2', 'Monster lair (beast)', 'sq') + sw('#a080ff', 'Place of power (crystal)', 'dia') + sw('#c4c6cc', 'Rebels (pitchfork)', 'sq') + sw('#7a5030', 'People on the move (wagon)', 'sq') + sw('#5a5a5a', 'Wild land') + sw('#c8402c', 'Your village (house)', 'sq');
        break;
      case 'terrain':
        html = [...present((p) => p.terrain)].map((t) => sw(cfg.terrains[t]?.color ?? '#888', cfg.terrains[t]?.name ?? t)).join('');
        break;
      case 'peoples':
        html = [...present((p) => p.race)].map((r) => sw(RACE_COLORS[r] ?? '#888', cfg.peoples.kinds[r]?.name ?? r)).join('') + '<span class="lg dim">lighter / darker: subraces</span>';
        break;
      case 'faith':
        html = [...present((p) => p.religion)].map((r) => sw(cfg.religions[r]?.color ?? '#888', cfg.religions[r]?.name ?? r)).join('');
        break;
      case 'magic':
        html = Object.entries(cfg.schools).filter(([, d]) => d.kind === 'magic').map(([, d]) => sw(d.color, d.name)).join('') + '<span class="lg dim">brighter = stronger</span>';
        break;
      case 'development':
        html = '<span class="lg"><i class="bar"></i>poor → rich</span>';
        break;
      case 'unrest':
        html = `<span class="lg"><i class="bar"></i>restless → calm</span>${sw('#eb281e', 'Rebels hold it')}${sw('#3a3a40', 'Wild land')}`;
        break;
    }
    el.innerHTML = html;
  }

  /** New world map settings (changed in creative mode). */
  setConfig(config: unknown): void {
    if (!this.world) return;
    this.world.config = config as GrandWorld['config'];
    this.cfg = config as GrandConfig;
    this.panelDirty = true;
  }

  setState(state: GrandState): void {
    if (!this.world) return;
    Object.assign(this.world, state);
    this.panelDirty = true;
    this.renderTabs();
  }

  /** Your rank, the next one and the whole ladder in plain words (for the village bar). */
  rankInfo(): { name: string; next: string; ladder: string } | null {
    const me = this.me();
    if (!me || !this.cfg) return null;
    const ranks = Object.entries(this.cfg.ranks).sort((a, b) => a[1].tier - b[1].tier);
    const tier = this.cfg.ranks[me.rank]?.tier ?? 0;
    const next = ranks.find(([, r]) => r.tier === tier + 1)?.[1];
    const ladder = ranks.map(([id, r]) => `${id === me.rank ? '▶ ' : '   '}${r.name}: ${r.desc}${r.tier > 0 && id !== 'ruler' ? ` (needs prestige ${r.prestige}, favour ${r.favour})` : ''}`).join('\n');
    return { name: this.cfg.ranks[me.rank]?.name ?? me.rank, next: next ? `${next.name}: prestige ${Math.floor(me.prestige)}/${next.prestige}, favour ${Math.floor(me.favour)}/${next.favour}` : '', ladder };
  }

  me(): Character | undefined {
    return this.world?.characters.find((c) => c.player === this.playerId && c.alive);
  }

  myNation(): Nation | undefined {
    const c = this.me();
    return c && c.nation !== null ? this.world!.nations[c.nation] : undefined;
  }

  private command(cmd: Omit<GrandCommand, 'actor'> & { type: GrandCommand['type'] }): void {
    this.host.send(this.nextId++, { ...cmd, actor: '' } as GrandCommand);
  }

  onResult(ok: boolean, error?: string, message?: string): void {
    this.toast(ok ? message ?? 'Done.' : error ?? 'That did not work.', ok);
    this.panelDirty = true;
  }

  toast(text: string, ok = false): void {
    const box = document.getElementById('gtoasts')!;
    const el = document.createElement('div');
    el.className = 'toast' + (ok ? ' ok' : '');
    el.textContent = text;
    box.appendChild(el);
    setTimeout(() => el.remove(), 4500);
  }

  // ---- Showing ----

  show(): void {
    this.visible = true;
    document.body.classList.add('grand');
    document.getElementById('grand')!.classList.remove('hidden');
    this.panelDirty = true;
  }

  hide(): void {
    this.visible = false;
    document.body.classList.remove('grand');
    document.getElementById('grand')!.classList.add('hidden');
    this.tip.classList.add('hidden');
  }

  /** Kingdom: zoomed onto your realm, everything else dimmed, more detail per province. World: the whole map. */
  scope: 'kingdom' | 'world' = 'kingdom';
  private dimImg: { key: string; img: HTMLCanvasElement } | null = null;
  showScope(scope: 'kingdom' | 'world'): void {
    this.scope = scope;
    if (!this.visible) this.show();
    this.hudKey = '';
    const world = this.world;
    if (!world) return;
    // The canvas may not be sized yet: measure the box it fills.
    const w = this.canvas.parentElement?.clientWidth || this.canvas.clientWidth || 800;
    const h = this.canvas.parentElement?.clientHeight || this.canvas.clientHeight || 600;
    const n = this.myNation();
    if (scope === 'world' || !n) {
      this.cam.zoom = 2; // clamped up to "whole map fits" when drawn
      this.cam.x = 0;
      this.cam.y = 0;
      return;
    }
    const mine = world.provinces.filter((p) => p.owner === n.id);
    const xs = mine.map((p) => p.cx);
    const ys = mine.map((p) => p.cy);
    const [x0, x1, y0, y1] = [Math.min(...xs) - 6, Math.max(...xs) + 6, Math.min(...ys) - 6, Math.max(...ys) + 6];
    this.cam.zoom = Math.max(4, Math.min(22, 0.95 * Math.min(w / (x1 - x0), h / (y1 - y0))));
    this.centerOn((x0 + x1) / 2, (y0 + y1) / 2);
    this.setTab('realm');
  }

  private centerOn(cx: number, cy: number): void {
    const w = this.canvas.parentElement?.clientWidth || this.canvas.clientWidth || 800;
    const h = this.canvas.parentElement?.clientHeight || this.canvas.clientHeight || 600;
    this.cam.x = cx - w / this.cam.zoom / 2;
    this.cam.y = cy - h / this.cam.zoom / 2;
  }

  select(id: number | null, focus = false): void {
    this.selected = id;
    if (id !== null) {
      this.setTab('province');
      if (focus) {
        const p = this.world!.provinces[id]!;
        this.centerOn(p.cx, p.cy);
      }
    }
    this.panelDirty = true;
  }

  setTab(tab: GTab): void {
    this.tab = tab;
    this.renderTabs();
    this.panelDirty = true;
  }

  /** Keys while the map is open. Returns true when handled. */
  key(e: KeyboardEvent): boolean {
    const k = e.key.toLowerCase();
    const step = 40 / this.cam.zoom;
    if (k === 'arrowleft') this.cam.x -= step;
    else if (k === 'arrowright') this.cam.x += step;
    else if (k === 'arrowup') this.cam.y -= step;
    else if (k === 'arrowdown') this.cam.y += step;
    else if (k === 'h') {
      const p = this.me()?.village;
      if (p) this.select(p.province, true);
    } else if (k === 'escape') this.select(null);
    else {
      const t = TABS.find((x) => x.key.toLowerCase() === k);
      if (!t) return false;
      this.setTab(t.id);
    }
    return true;
  }

  // ---- Drawing ----

  frame(now: number): void {
    if (!this.visible || !this.world || !this.cfg) return;
    const world = this.world;
    const parent = this.canvas.parentElement!;
    if (this.canvas.width !== parent.clientWidth || this.canvas.height !== parent.clientHeight) {
      this.canvas.width = parent.clientWidth;
      this.canvas.height = parent.clientHeight;
    }
    // Repaint the map only when what it shows has changed.
    const key = this.mode + '|' + world.provinces.map((p) => (this.mode === 'development' ? devOf(p) : this.mode === 'political' ? `${p.owner}/${p.controller}` : this.mode === 'faith' ? p.religion : this.mode === 'peoples' ? p.sub : this.mode === 'unrest' ? `${Math.round(p.unrest)}${p.revolt ? 'r' : ''}` : 0)).join(',');
    if (key !== this.baseKey) {
      this.base = paintMap(world, this.cfg, this.mode);
      this.baseKey = key;
      this.labels = nationLabels(world);
    }
    const g = this.ctx;
    const z = this.cam.zoom;
    // Keep the map in view, and never smaller than the screen.
    const minZoom = Math.max(this.canvas.width / world.map.w, this.canvas.height / world.map.h);
    if (this.cam.zoom < minZoom) this.cam.zoom = minZoom;
    this.cam.x = Math.max(0, Math.min(world.map.w - this.canvas.width / this.cam.zoom, this.cam.x));
    this.cam.y = Math.max(0, Math.min(world.map.h - this.canvas.height / this.cam.zoom, this.cam.y));
    g.fillStyle = this.cfg.terrains.ocean?.color ?? '#0b1622';
    g.fillRect(0, 0, this.canvas.width, this.canvas.height);
    g.imageSmoothingEnabled = z < S;
    const sx = (cx: number) => (cx - this.cam.x) * z;
    const sy = (cy: number) => (cy - this.cam.y) * z;
    g.drawImage(this.base!, sx(0), sy(0), world.map.w * z, world.map.h * z);
    if (this.selected !== null) {
      if (this.highlight?.id !== this.selected) this.highlight = { id: this.selected, img: paintHighlight(world, new Set([this.selected]), '#fff6d0') };
      g.drawImage(this.highlight.img, sx(0), sy(0), world.map.w * z, world.map.h * z);
    }
    const myN = this.myNation();
    if (this.scope === 'kingdom' && myN) {
      const dk = `${myN.id}|${world.provinces.map((p) => (p.owner === myN.id ? 1 : 0)).join('')}`;
      if (this.dimImg?.key !== dk) this.dimImg = { key: dk, img: paintDim(world, new Set(world.provinces.filter((p) => p.owner === myN.id).map((p) => p.id))) };
      g.drawImage(this.dimImg.img, sx(0), sy(0), world.map.w * z, world.map.h * z);
    }
    g.imageSmoothingEnabled = false;
    // Realm names.
    if (this.mode === 'political' && z < 11) {
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      // Biggest realms first; a name that would sit on top of another is left out.
      const placed: [number, number, number, number][] = [];
      for (const l of this.labels) {
        const n = world.nations[l.nation]!;
        if (this.scope === 'kingdom' && myN && n.id === myN.id) continue;
        const text = shortName(n.name).toUpperCase();
        // Fit the name to the realm's width (monospace letters are about 0.62 of the size wide).
        const size = Math.round(Math.min(l.size * z * 1.1, (l.span * z * 1.05) / (text.length * 0.62 + 1)));
        if (size < 9) continue;
        const w = text.length * size * 0.62 * Math.cos(l.angle) + 6;
        const h = size * (1 + Math.abs(Math.sin(l.angle)) * text.length * 0.4);
        const box: [number, number, number, number] = [sx(l.x) - w / 2, sy(l.y) - h / 2, w, h];
        if (placed.some((b) => box[0] < b[0] + b[2] && b[0] < box[0] + box[2] && box[1] < b[1] + b[3] && b[1] < box[1] + box[3])) continue;
        placed.push(box);
        g.save();
        g.translate(sx(l.x), sy(l.y));
        g.rotate(l.angle);
        g.font = `bold ${size}px ui-monospace, Menlo, Consolas, monospace`;
        g.lineWidth = Math.max(2, size / 6);
        g.strokeStyle = 'rgba(20,16,12,0.7)';
        g.fillStyle = 'rgba(245,238,220,0.9)';
        g.strokeText(text, 0, 0);
        g.fillText(text, 0, 0);
        g.restore();
      }
    }
    // Kingdom view: each of your realm's provinces with its lord, wealth and troubles.
    if (this.scope === 'kingdom' && myN) {
      g.textAlign = 'center';
      g.textBaseline = 'top';
      for (const p of world.provinces) {
        if (p.owner !== myN.id) continue;
        const x = sx(p.cx);
        const y = sy(p.cy) + 6;
        const lord = p.lord !== null ? world.characters.find((c) => c.id === p.lord) : undefined;
        const lines = [p.name, `${lord ? `Lord ${lord.name}` : p.id === myN.capital ? 'Capital' : 'Crown land'} · dev ${devOf(p)}`];
        if (p.unrest >= 5 || p.revolt) lines.push(p.revolt ? 'REVOLT' : `unrest ${Math.round(p.unrest)}`);
        if (p.controller !== null && p.controller !== p.owner) lines.push('OCCUPIED');
        lines.forEach((t, i) => {
          g.font = i === 0 ? 'bold 12px ui-monospace, Menlo, Consolas, monospace' : '10px ui-monospace, Menlo, Consolas, monospace';
          g.lineWidth = 3;
          g.strokeStyle = 'rgba(0,0,0,0.7)';
          g.fillStyle = i === 0 ? '#f3ecd8' : t === 'REVOLT' || t === 'OCCUPIED' || t.startsWith('unrest') ? '#ff9a8a' : '#d8d0b8';
          g.strokeText(t, x, y + i * 12);
          g.fillText(t, x, y + i * 12);
        });
      }
    }
    // Province names when close.
    if (z >= 11) {
      g.font = `${Math.min(13, Math.round(z * 0.9))}px ui-monospace, Menlo, Consolas, monospace`;
      g.textAlign = 'center';
      g.textBaseline = 'top';
      for (const p of world.provinces) {
        if (p.sea && z < 16) continue;
        if (this.scope === 'kingdom' && myN && p.owner === myN.id) continue;
        const x = sx(p.cx);
        const y = sy(p.cy) + z * 0.9;
        if (x < -80 || y < -20 || x > this.canvas.width + 80 || y > this.canvas.height + 20) continue;
        g.lineWidth = 3;
        g.strokeStyle = 'rgba(0,0,0,0.6)';
        g.fillStyle = p.sea ? '#9fc3e0' : '#f3ecd8';
        g.strokeText(p.name, x, y);
        g.fillText(p.name, x, y);
      }
    }
    // Markers: capitals, places of power, lairs, your village, as little pixel sprites.
    const m = Math.max(4, Math.round(z * 0.9));
    const sc = z < 4 ? 1 : z < 10 ? 2 : 3;
    for (const n of world.nations) {
      if (!n.alive) continue;
      const p = world.provinces[n.capital]!;
      drawSprite(g, 'castle', sx(p.cx), sy(p.cy), sc, n.color);
    }
    for (const p of world.provinces) {
      if (p.site) drawSprite(g, 'crystal', sx(p.cx) + 6 * sc, sy(p.cy) - 4 * sc, sc, this.cfg.schools[this.cfg.wonders[p.site]?.school ?? '']?.color ?? '#b07cff');
      if (p.lair) {
        // Bigger threat, bigger beast.
        const big = p.lair.threat >= 8 && sc < 3 ? sc + 1 : sc;
        drawSprite(g, LAIR_SPRITE[p.lair.kind] ?? 'skull', sx(p.cx), sy(p.cy), big);
      }
      if (p.revolt) drawSprite(g, p.revolt.kind === 'horde' ? (LAIR_SPRITE[p.revolt.lair ?? ''] ?? 'skull') : 'rebels', sx(p.cx) - 6 * sc, sy(p.cy) + 2 * sc, sc + (Math.floor(now / 400) % 2));
    }
    // Peoples on the move: a wagon, and a dotted trail to where they mean to settle.
    for (const mg of world.migrations ?? []) {
      const at = world.provinces[mg.at]!;
      g.save();
      g.setLineDash([3, 4]);
      g.strokeStyle = RACE_COLORS[mg.race] ?? '#f2eee2';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(sx(at.cx), sy(at.cy));
      for (const id of mg.path) g.lineTo(sx(world.provinces[id]!.cx), sy(world.provinces[id]!.cy));
      g.stroke();
      g.restore();
      drawSprite(g, 'wagon', sx(at.cx) + 5 * sc, sy(at.cy) - 6 * sc + (Math.floor(now / 500) % 2), sc);
    }
    this.drawArmies(g, sx, sy, m, now);
    const me = this.me();
    if (me?.village) {
      const p = world.provinces[me.village.province]!;
      const x = sx(p.cx);
      const y = sy(p.cy);
      const pulse = 1 + Math.sin(now / 300) * 0.15;
      g.strokeStyle = '#fff';
      g.lineWidth = 2;
      g.beginPath();
      g.arc(x, y, m * 1.4 * pulse, 0, Math.PI * 2);
      g.stroke();
      // Your village: a little house (beside the castle if you share the province with the capital).
      const isCap = world.nations.some((o) => o.alive && o.capital === p.id);
      drawSprite(g, 'house', x + (isCap ? 8 * sc : 0), y + (isCap ? 3 * sc : 0), sc);
      g.font = `bold 12px ui-monospace, Menlo, Consolas, monospace`;
      g.textAlign = 'center';
      g.textBaseline = 'bottom';
      g.lineWidth = 3;
      g.strokeStyle = 'rgba(0,0,0,0.75)';
      g.fillStyle = '#ffffff';
      const label = `${me.village.name} (you)`;
      g.strokeText(label, x, y - m * 1.6);
      g.fillText(label, x, y - m * 1.6);
    }
    this.renderHud();
    if (this.panelDirty) {
      this.panelDirty = false;
      this.renderPanel();
    }
  }

  private drawArmies(g: CanvasRenderingContext2D, sx: (x: number) => number, sy: (y: number) => number, m: number, now: number): void {
    const w = this.world!;
    const z = this.cam.zoom;
    // Where each army stands, part way along its march.
    const stacks = new Map<number, number>();
    for (const a of w.armies) {
      // Players' war bands are drawn as bands (banner and men), not as a second army.
      if (a.ledBy !== undefined) continue;
      const here = w.provinces[a.at]!;
      let x = here.cx;
      let y = here.cy;
      if (a.path.length && !a.battle) {
        const next = w.provinces[a.path[0]!]!;
        const t = Math.min(1, a.progress / Math.max(2, Math.round(8 * (this.cfg!.terrains[next.terrain]?.move ?? 1))));
        x += (next.cx - here.cx) * t;
        y += (next.cy - here.cy) * t;
        // The planned march, dashed.
        if (a.id === this.army || a.nation === this.myNation()?.id) {
          g.strokeStyle = a.retreating ? 'rgba(224,106,90,0.8)' : 'rgba(255,255,255,0.7)';
          g.setLineDash([4, 4]);
          g.lineWidth = 1.5;
          g.beginPath();
          g.moveTo(sx(x), sy(y));
          for (const id of a.path) g.lineTo(sx(w.provinces[id]!.cx), sy(w.provinces[id]!.cy));
          g.stroke();
          g.setLineDash([]);
        }
      }
      const k = stacks.get(a.at) ?? 0;
      stacks.set(a.at, k + 1);
      const n = w.nations[a.nation]!;
      const men = armyMen(a);
      const label = men >= 1000 ? `${Math.round(men / 100) / 10}k` : String(men);
      const bw = Math.max(22, label.length * 7 + 8);
      const bh = 13;
      const px = Math.round(sx(x) - bw / 2);
      const py = Math.round(sy(y) - m * 2.2 - bh - k * (bh + 2));
      g.fillStyle = '#120e0a';
      g.fillRect(px - 1, py - 1, bw + 2, bh + 2);
      g.fillStyle = n.color;
      g.fillRect(px, py, bw, bh);
      if (a.retreating) {
        g.fillStyle = 'rgba(0,0,0,0.45)';
        g.fillRect(px, py, bw, bh);
      }
      if (a.id === this.army) {
        g.strokeStyle = '#fff';
        g.lineWidth = 2;
        g.strokeRect(px - 2.5, py - 2.5, bw + 5, bh + 5);
      }
      g.font = 'bold 10px ui-monospace, Menlo, Consolas, monospace';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = '#fff';
      g.strokeStyle = 'rgba(0,0,0,0.8)';
      g.lineWidth = 3;
      g.strokeText(label, px + bw / 2, py + bh / 2 + 1);
      g.fillText(label, px + bw / 2, py + bh / 2 + 1);
      // A little pole down to a soldier in the realm's colours.
      g.fillStyle = '#120e0a';
      g.fillRect(Math.round(sx(x)) - 1, py + bh, 2, Math.max(2, m * 2.2 - k * (bh + 2)));
      if (k === 0) drawSprite(g, soldierSprite(w.age), sx(x), sy(y) - 2, z < 4 ? 1 : 2, n.color);
      if (a.siege) {
        const t = a.siege.progress / Math.max(1, a.siege.days);
        g.strokeStyle = '#e8c252';
        g.lineWidth = 3;
        g.beginPath();
        g.arc(sx(x), sy(y), m * 1.2, -Math.PI / 2, -Math.PI / 2 + t * Math.PI * 2);
        g.stroke();
      }
    }
    // Your war band (and other players' bands): a small banner over a soldier.
    for (const c of w.characters) {
      const band = c.band;
      if (!band) continue;
      const here = w.provinces[band.at]!;
      let x = here.cx;
      let y = here.cy;
      const mine = c.id === this.me()?.id;
      if (band.path.length) {
        const next = w.provinces[band.path[0]!]!;
        const need = Math.max(1, Math.round(this.cfg!.band.daysPerProvince * (this.cfg!.terrains[next.terrain]?.move ?? 1)));
        const t = Math.min(1, band.progress / need);
        x += (next.cx - here.cx) * t;
        y += (next.cy - here.cy) * t;
        if (mine) {
          g.strokeStyle = 'rgba(255,230,120,0.85)';
          g.setLineDash([3, 3]);
          g.lineWidth = 1.5;
          g.beginPath();
          g.moveTo(sx(x), sy(y));
          for (const id of band.path) g.lineTo(sx(w.provinces[id]!.cx), sy(w.provinces[id]!.cy));
          g.stroke();
          g.setLineDash([]);
        }
      }
      const label = `${band.men}`;
      const bw = Math.max(26, label.length * 7 + 16);
      const bh = 13;
      const px = Math.round(sx(x) + m * 1.2);
      const py = Math.round(sy(y) - m * 1.5 - bh);
      g.fillStyle = '#120e0a';
      g.fillRect(px - 1, py - 1, bw + 2, bh + 2);
      g.fillStyle = mine ? '#e8c252' : '#a0a0a0';
      g.fillRect(px, py, bw, bh);
      if (mine && this.bandSel) {
        g.strokeStyle = '#fff';
        g.lineWidth = 2;
        g.strokeRect(px - 2.5, py - 2.5, bw + 5, bh + 5);
      }
      g.font = 'bold 10px ui-monospace, Menlo, Consolas, monospace';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = '#120e0a';
      g.fillText(`⚑${label}`, px + bw / 2, py + bh / 2 + 1);
      drawSprite(g, soldierSprite(this.world!.age), sx(x) + m * 1.2, sy(y), z < 4 ? 1 : 2, mine ? '#e8c252' : '#a0a0a0');
      if (band.fighting) drawSprite(g, 'swords', sx(here.cx), sy(here.cy) - Math.round(Math.sin(now / 150) * 2), z < 4 ? 2 : 3);
    }
    // Battles: crossed swords that bob.
    const bsc = z < 4 ? 2 : 3;
    for (const b of w.battles) {
      const p = w.provinces[b.province]!;
      drawSprite(g, 'swords', sx(p.cx), sy(p.cy) - Math.round(Math.sin(now / 150) * 2), bsc);
    }
  }

  // ---- Input ----

  private toCell(e: MouseEvent): { x: number; y: number } {
    const r = this.canvas.getBoundingClientRect();
    return { x: this.cam.x + (e.clientX - r.left) / this.cam.zoom, y: this.cam.y + (e.clientY - r.top) / this.cam.zoom };
  }

  private wire(): void {
    const c = this.canvas;
    c.addEventListener('mousedown', (e) => {
      this.drag = { x: e.clientX, y: e.clientY, cx: this.cam.x, cy: this.cam.y, moved: false };
    });
    window.addEventListener('mousemove', (e) => {
      if (!this.visible) return;
      if (this.drag) {
        const dx = e.clientX - this.drag.x;
        const dy = e.clientY - this.drag.y;
        if (Math.abs(dx) + Math.abs(dy) > 4) this.drag.moved = true;
        if (this.drag.moved) {
          this.cam.x = this.drag.cx - dx / this.cam.zoom;
          this.cam.y = this.drag.cy - dy / this.cam.zoom;
        }
      }
      if (e.target === c) {
        this.hover = { x: e.clientX, y: e.clientY };
        this.showTip(e);
      } else if (this.hover) {
        this.hover = null;
        this.tip.classList.add('hidden');
      }
    });
    window.addEventListener('mouseup', (e) => {
      if (!this.visible || !this.drag) return;
      const moved = this.drag.moved;
      this.drag = null;
      if (!moved && e.target === c && this.world) {
        const cell = this.toCell(e);
        const p = provinceAt(this.world, cell.x, cell.y);
        this.select(p ? p.id : null);
      }
    });
    c.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (!this.world) return;
      const cell = this.toCell(e);
      const p = provinceAt(this.world, cell.x, cell.y);
      if (this.bandSel && this.me()?.band) {
        if (p && !p.sea) this.command({ type: 'Band', action: 'move', to: p.id } as GrandCommand);
        return;
      }
      if (this.army === null) return;
      if (p && !p.sea) this.command({ type: 'MoveArmy', army: this.army, to: p.id } as GrandCommand);
    });
    c.addEventListener('mouseleave', () => {
      this.hover = null;
      this.tip.classList.add('hidden');
    });
    c.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const before = this.toCell(e);
        const z = Math.max(2, Math.min(24, this.cam.zoom * (e.deltaY < 0 ? 1.2 : 1 / 1.2)));
        this.cam.zoom = z;
        const r = c.getBoundingClientRect();
        this.cam.x = before.x - (e.clientX - r.left) / z;
        this.cam.y = before.y - (e.clientY - r.top) / z;
      },
      { passive: false },
    );
    this.panel.addEventListener('click', (e) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-cmd],[data-goto],[data-tab],[data-army]');
      if (!el || (el as HTMLButtonElement).disabled) return;
      if (el.dataset.army === 'band') {
        this.bandSel = !this.bandSel;
        this.army = null;
        this.panelDirty = true;
        if (this.bandSel) this.toast('War band selected: right-click a province to march there. Stop on a lair to attack it.', true);
      } else if (el.dataset.army) {
        this.bandSel = false;
        const id = Number(el.dataset.army);
        this.army = this.army === id ? null : id;
        this.panelDirty = true;
        if (this.army !== null) this.toast('Right-click a province on the map to march there.', true);
      } else if (el.dataset.cmd) this.command(JSON.parse(el.dataset.cmd) as GrandCommand);
      else if (el.dataset.goto) this.select(Number(el.dataset.goto), true);
      else if (el.dataset.tab) this.setTab(el.dataset.tab as GTab);
    });
    document.getElementById('gtabs')!.addEventListener('click', (e) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-tab]');
      if (el) this.setTab(el.dataset.tab as GTab);
    });
    const modes = document.getElementById('gmodes')!;
    modes.innerHTML = MAP_MODES.map((m) => `<button data-mode="${m.id}" title="${esc(m.desc)}">${m.name}</button>`).join('');
    modes.addEventListener('click', (e) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-mode]');
      if (!el) return;
      this.mode = el.dataset.mode as MapMode;
      for (const b of modes.querySelectorAll('button')) b.classList.toggle('on', b === el);
      this.renderLegend();
    });
    modes.querySelector('button')!.classList.add('on');
    document.getElementById('ghud')!.addEventListener('click', (e) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
      if (el?.dataset.act === 'village') this.host.toVillage();
      else if (el?.dataset.act === 'kingdom') this.showScope('kingdom');
      else if (el?.dataset.act === 'world') this.showScope('world');
      else if (el?.dataset.act === 'events') this.setTab('you');
      else if (el?.dataset.act === 'wars') this.setTab('world');
      else if (el?.dataset.act === 'home') this.key(new KeyboardEvent('keydown', { key: 'h' }));
    });
  }

  private showTip(e: MouseEvent): void {
    if (!this.world || !this.cfg || this.drag?.moved) return this.tip.classList.add('hidden');
    const cell = this.toCell(e);
    const p = provinceAt(this.world, cell.x, cell.y);
    if (!p) return this.tip.classList.add('hidden');
    this.tip.innerHTML = this.provinceTip(p);
    this.tip.classList.remove('hidden');
    const r = this.tip.getBoundingClientRect();
    this.tip.style.left = Math.min(window.innerWidth - r.width - 8, e.clientX + 14) + 'px';
    this.tip.style.top = Math.min(window.innerHeight - r.height - 8, e.clientY + 14) + 'px';
  }

  private provinceTip(p: Province): string {
    const cfg = this.cfg!;
    const w = this.world!;
    if (p.sea) return `<b>${esc(p.name)}</b><div class="muted">Sea</div>`;
    const owner = p.owner === null ? null : w.nations[p.owner]!;
    const people = cfg.peoples.kinds[p.race];
    const lines = [
      `<b>${esc(p.name)}</b> <span class="muted">${cfg.terrains[p.terrain]?.name ?? p.terrain}</span>`,
      owner ? `<span class="dot" style="background:${owner.color}"></span> ${esc(owner.name)}${owner.capital === p.id ? ' (capital)' : ''}` : '<span class="muted">Wild land: no realm rules here</span>',
      `${esc(people?.subraces[p.sub]?.name ?? p.race)}, ${esc(cfg.religions[p.religion]?.name ?? p.religion)}`,
      `Wealth ${devOf(p)} <span class="muted">(tax ${p.dev.tax}, goods ${p.dev.prod}, men ${p.dev.man})</span> · ${esc(cfg.goods[p.good]?.name ?? p.good)}`,
    ];
    if (p.lair) lines.push(`<span class="bad">${esc(cfg.lairs[p.lair.kind]?.name ?? 'Lair')}: threat ${Math.ceil(p.lair.threat)}</span>`);
    for (const mg of this.world!.migrations ?? []) if (mg.at === p.id) lines.push(`<span>${mg.people} ${esc(this.cfg!.peoples.kinds[mg.race]?.subraces[mg.sub]?.name ?? mg.race)} on the move, heading for ${esc(this.world!.provinces[mg.path[mg.path.length - 1] ?? mg.at]!.name)}</span>`);
    if (p.revolt) lines.push(`<span class="bad">${p.revolt.kind === 'horde' ? `A horde of ${esc(this.cfg!.lairs[p.revolt.lair ?? '']?.monsters ?? 'monsters')}: ${p.revolt.men} strong` : `Rebels hold it: ${p.revolt.men} ${p.revolt.kind === 'separatists' ? 'separatists' : 'angry peasants'}`}</span>`);
    for (const a of w.armies.filter((x) => x.at === p.id)) lines.push(`<span class="dot" style="background:${w.nations[a.nation]!.color}"></span> ${esc(a.name)}: ${armyMen(a)} men${a.battle !== null ? ' <span class="bad">in battle</span>' : a.siege ? ` besieging (${Math.round((a.siege.progress / a.siege.days) * 100)}%)` : a.retreating ? ' retreating' : ''}`);
    if (p.controller !== null && p.controller !== p.owner) lines.push(`<span class="bad">Occupied by ${esc(w.nations[p.controller]?.name ?? '?')}</span>`);
    if (p.site) lines.push(`<span style="color:#c9a0ff">${esc(cfg.wonders[p.site]?.name ?? p.site)}</span>`);
    const me = this.me();
    if (me?.village?.province === p.id) lines.push(`<b>Your village: ${esc(me.village.name)}</b>`);
    return lines.join('<br>');
  }

  // ---- HUD and panels ----

  private renderTabs(): void {
    const box = document.getElementById('gtabs')!;
    const waiting = this.world ? this.myEvents().length : 0;
    box.innerHTML = TABS.map((t) => `<button data-tab="${t.id}" class="${t.id === this.tab ? 'on' : ''}${t.id === 'you' && waiting ? ' lit' : ''}" title="${t.name} (${t.key})"><span class="ic">${t.icon}</span>${t.name}<span class="badge">${t.id === 'you' && waiting ? waiting : ''}</span></button>`).join('');
  }

  private hudKey = '';
  private renderHud(): void {
    const w = this.world!;
    const me = this.me();
    const n = this.myNation();
    const cal = calendar(w);
    const waiting = this.myEvents().length;
    const wars = n ? w.wars.filter((x) => x.attackers.includes(n.id) || x.defenders.includes(n.id)).length : 0;
    const key = `${this.scope}|${waiting}|${wars}|${cal.text}|${me?.rank}|${Math.floor(me?.gold ?? 0)}|${Math.floor(me?.prestige ?? 0)}|${Math.floor(me?.favour ?? 0)}|${n?.id}`;
    if (key === this.hudKey) return;
    this.hudKey = key;
    const rank = me ? this.cfg!.ranks[me.rank]?.name ?? me.rank : '-';
    document.getElementById('ghud')!.innerHTML =
      `<b>${esc(cal.text)}</b>` +
      (this.cfg!.ages?.[w.age ?? 0] ? `<span class="muted" title="${esc(this.cfg!.ages[w.age ?? 0]!.desc)} A new age begins when any realm learns enough engineering.">${esc(this.cfg!.ages[w.age ?? 0]!.name)}</span>` : '') +
      (n ? `<span><span class="dot" style="background:${n.color}"></span> ${esc(n.name)}</span>` : '<span class="muted">No realm</span>') +
      (me ? `<span title="Your rank">${esc(rank)}</span><span title="Your own gold">Gold <b>${Math.floor(me.gold)}</b></span><span title="Prestige: your renown. Grows with your village, victories and deeds.">Prestige <b>${Math.floor(me.prestige)}</b></span><span title="Favour: how much the ruler likes you (-100 to 100). Tribute, gifts and service raise it.">Favour <b class="${me.favour < 0 ? 'bad' : ''}">${Math.floor(me.favour)}</b></span>` : '') +
      this.nextRankHtml() +
      (n && wars ? `<button data-act="wars" class="danger" title="Your realm is at war: see the World tab">⚔ At war (${wars})</button>` : '') +
      (waiting ? `<button data-act="events" class="danger" title="Events waiting for your choice">! ${waiting} waiting</button>` : '') +
      `<button data-act="home" title="Show your village on the map (H)">Find me</button><span class="scopes"><button data-act="village" title="Your village (M cycles: village, kingdom, world)">Village</button><button data-act="kingdom" class="${this.scope === 'kingdom' ? 'on' : ''}" title="Your realm up close: its provinces, lords, wealth and troubles">Kingdom</button><button data-act="world" class="${this.scope === 'world' ? 'on' : ''}" title="The whole world">World</button></span>`;
  }

  /** "Next: Reeve 12/20 prestige, 4/10 favour" so the climb is always in sight. */
  private nextRankHtml(): string {
    const me = this.me();
    if (!me || !this.cfg) return '';
    const ranks = Object.entries(this.cfg.ranks).sort((a, b) => a[1].tier - b[1].tier);
    const tier = this.cfg.ranks[me.rank]?.tier ?? 0;
    const next = ranks.find(([, r]) => r.tier === tier + 1);
    if (!next || next[0] === 'ruler') return '';
    const [, r] = next;
    const pOk = me.prestige >= r.prestige;
    const fOk = me.favour >= r.favour;
    const pct = Math.round(100 * Math.min(1, (Math.min(1, me.prestige / Math.max(1, r.prestige)) + Math.min(1, Math.max(0, me.favour) / Math.max(1, r.favour))) / 2));
    return `<span class="nextrank" title="Next rank: ${esc(r.name)}. Needs prestige ${r.prestige} and favour ${r.favour}, then petition the crown (You tab).">▲ ${esc(r.name)} <span class="minibar"><i style="width:${pct}%"></i></span> <span class="${pOk ? 'good' : 'muted'}">${Math.floor(me.prestige)}/${r.prestige}P</span> <span class="${fOk ? 'good' : 'muted'}">${Math.floor(me.favour)}/${r.favour}F</span></span>`;
  }

  private renderPanel(): void {
    if (!this.world) return;
    let html: string;
    if (this.tab === 'you') html = this.youPane();
    else if (this.tab === 'realm') html = this.realmPane(this.myNation());
    else if (this.tab === 'province') html = this.provincePane();
    else if (this.tab === 'learn') html = this.learnPane();
    else if (this.tab === 'army') html = this.troopsPane();
    else html = this.worldPane();
    const scroll = this.panel.scrollTop;
    this.panel.innerHTML = html;
    this.panel.scrollTop = scroll;
  }

  private btn(label: string, cmd: object | null, problem = '', extra = ''): string {
    const data = cmd ? ` data-cmd="${esc(JSON.stringify(cmd))}"` : '';
    return `<button${data}${problem ? ` disabled title="${esc(problem)}"` : ''} ${extra}>${label}</button>`;
  }

  private charLine(c: Character | undefined, role = ''): string {
    if (!c) return '<span class="muted">nobody</span>';
    const cfg = this.cfg!;
    const skills = SKILLS.map(([k, name]) => `${name} ${c[k]}`).join(' · ');
    const traits = c.traits.map((t) => `<span class="chip" title="${esc(cfg.traits[t]?.desc ?? '')}">${esc(cfg.traits[t]?.name ?? t)}</span>`).join(' ');
    return `<div class="gchar"><b>${esc(c.name)} ${esc(c.dynasty)}</b>${role ? ` <span class="muted">${role}</span>` : ''}${c.player ? ' <span class="chip">player</span>' : ''}<div class="muted small">${esc(cfg.peoples.kinds[c.race]?.subraces[c.sub]?.name ?? c.race)}, age ${ageOf(this.world!, c)} · ${skills}</div>${traits ? `<div>${traits}</div>` : ''}</div>`;
  }

  private myEvents(): GrandWorld['events'] {
    const me = this.me();
    const w = this.world!;
    if (!me) return [];
    return w.events.filter((e) => (e.character !== null ? e.character === me.id : w.nations[e.nation]?.ruler === me.id));
  }

  private eventCards(): string {
    const w = this.world!;
    const cfg = this.cfg!;
    return this.myEvents()
      .map((ev) => {
        const def = cfg.events[ev.event];
        if (!def) return '';
        const opts = eventOptions(w, ev)
          .map(({ option, index, problem }) => {
            const cost = option.cost ? [option.cost.gold ? `${option.cost.gold} gold from the treasury` : '', option.cost.charGold ? `${option.cost.charGold} of your gold` : '', option.cost.authority ? `${option.cost.authority} authority` : '', option.cost.manpower ? `${option.cost.manpower} men` : ''].filter(Boolean).join(', ') : '';
            return `<button data-cmd="${esc(JSON.stringify({ type: 'ChooseEvent', uid: ev.uid, option: index }))}"${problem ? ` disabled title="${esc(problem)}"` : ''} class="${option.safe ? 'safe' : ''}">${esc(eventText(w, ev, option.label))}<span class="c">${cost ? `Costs ${esc(cost)}. ` : ''}${esc(problem)}</span></button>`;
          })
          .join('');
        const left = Math.max(0, ev.deadline - w.day);
        return `<div class="card"><h4>${esc(eventText(w, ev, def.title))}</h4><p>${esc(eventText(w, ev))}</p><div class="opts">${opts}</div><div class="left muted">${left} days to decide, then the dashed choice is taken for you.</div></div>`;
      })
      .join('');
  }

  /** What each knowledge level opens: buildings, units, decisions. */
  private unlocks(field: string, level: number): string[] {
    const cfg = this.cfg!;
    const out: string[] = [];
    for (const b of Object.values(cfg.buildings)) if (b.needs[field] === level) out.push(`building: ${b.name}`);
    for (const u of Object.values(cfg.units)) if (!u.wild && u.needs[field] === level) out.push(`troops: ${u.name}${u.races.length ? ` (${u.races.map((r) => cfg.peoples.kinds[r]?.name ?? r).join(', ')})` : ''}`);
    for (const d of Object.values(cfg.decisions)) if (d.needs?.levels?.[field] === level) out.push(`decision: ${d.name}`);
    for (const e of Object.values(cfg.events)) for (const o of e.options) if (o.needs?.[field] === level) out.push(`choice in "${e.title.replace(/\{.*?\}/g, '...')}"`);
    return out;
  }

  private learnPane(): string {
    const w = this.world!;
    const cfg = this.cfg!;
    const n = this.myNation();
    const fieldsOf = (kind: 'tech' | 'magic') => Object.entries(cfg.schools).filter(([, s]) => s.kind === kind);
    const tree = (kind: 'tech' | 'magic') =>
      fieldsOf(kind)
        .map(([id, sch]) => {
          const lvl = n ? (n.levels[id] ?? 0) : 0;
          const levels = cfg.knowledge.fields[id] ?? [];
          const cost = knowledgeCost(w, lvl);
          const pts = n ? (n.research[id] ?? 0) : 0;
          const rows = levels
            .map((l, i) => {
              const state = i < lvl ? 'done' : i === lvl ? 'next' : 'later';
              const opens = this.unlocks(id, i + 1);
              return `<div class="knode ${state}" title="${esc(l.desc + (opens.length ? '\nOpens ' + opens.join(', ') : ''))}"><span class="kl">${i + 1}</span><span class="kn">${esc(l.name)}</span>${opens.length ? `<span class="ko">${opens.length} new</span>` : ''}${state === 'next' ? this.bar(pts, 0, cost, sch.color) : ''}</div>`;
            })
            .join('');
          return `<div class="kcol"><div class="kh" title="${esc(sch.desc)}"><span class="dot" style="background:${sch.color}"></span> <b>${esc(sch.name)}</b>${n?.focus === id ? ' <span class="chip">focus</span>' : ''}</div>${rows}</div>`;
        })
        .join('');
    return `<section><h3>Knowledge of ${esc(n?.name ?? 'your realm')}</h3><div class="muted small">Levels come with time: from the realm's wealth, its ruler, libraries and estates. Magic grows only where the land is attuned to it, so each corner of the world learns different schools. Hover a level for what it does and what it opens. The ruler can choose a focus in the Realm tab.</div></section><section><h3>Learning and craft</h3><div class="ktree">${tree('tech')}</div></section><section><h3>Schools of magic</h3><div class="ktree">${tree('magic')}</div></section>`;
  }

  private troopsPane(): string {
    const cfg = this.cfg!;
    const w = this.world!;
    const n = this.myNation();
    const can = new Set(n ? unitsFor(w, n).map(([id]) => id) : []);
    const roles: [string, string][] = [
      ['infantry', 'Foot: the battle line'],
      ['spear', 'Spears: the wall against horse'],
      ['ranged', 'Shooters: behind the line'],
      ['cavalry', 'Horse: flanks and pursuit'],
      ['mage', 'Mages: fire from the rear, or faith that steadies the line'],
      ['monster', 'Beasts and constructs'],
    ];
    const stat = (v: number) => '■'.repeat(Math.max(0, Math.round(v * 2))) || '·';
    const groups = roles
      .map(([role, title]) => {
        const inRole = Object.entries(cfg.units).filter(([, u]) => !u.wild && u.role === role);
        if (!inRole.length) return '';
        // Tree order: each unit followed by what it can be retrained into, indented.
        const units: [string, (typeof inRole)[number][1], number][] = [];
        const visit = (id: string, depth: number) => {
          const u = cfg.units[id]!;
          units.push([id, u, depth]);
          for (const [cid] of inRole.filter(([, c]) => c.from === id)) visit(cid, depth + 1);
        };
        for (const [id, u] of inRole) if (!u.from || cfg.units[u.from]?.role !== role) visit(id, 0);
        const cards = units
          .map(([id, u, depth]) => {
            const needs = Object.entries(u.needs).map(([f, l]) => `${cfg.schools[f]?.name ?? f} ${l}`);
            const race = u.races.length ? u.races.map((r) => cfg.peoples.kinds[r]?.name ?? r).join(', ') + ' only' : '';
            const ok = can.has(id);
            const grows = u.from ? `<div class="small muted">↳ retrained from ${esc(cfg.units[u.from]?.name ?? u.from)}</div>` : '';
            return `<div class="gcard unit ${ok ? 'ok' : 'locked'}" style="margin-left:${depth * 14}px"><div><b>${esc(u.name)}</b> <span class="muted small">${u.cost} gold, ${u.men} men</span></div>${grows}<div class="muted small">${esc(u.desc)}</div><div class="ustats small"><span title="Melee">Melee ${stat(u.melee)}</span><span title="Ranged">Shot ${stat(u.ranged)}</span><span title="Defence">Armour ${stat(u.defence)}</span><span title="Morale">Nerve ${stat(Math.min(3, u.morale))}</span></div><div class="small ${ok ? 'up' : 'muted'}">${ok ? 'Your realm can raise these.' : `Needs ${[...needs, race].filter(Boolean).join(', ') || 'nothing'}.`}</div></div>`;
          })
          .join('');
        return `<details class="cat" open><summary>${esc(title)}</summary>${cards}</details>`;
      })
      .join('');
    let gear = '';
    if (n) {
      const m = nationMods(w, n);
      const pct = (k: string) => Math.round(gmod(m, k) * 100);
      const rows: [string, string, number][] = [
        ['melee', 'Weapons (melee damage)', pct('melee')],
        ['ranged', 'Bows and guns (ranged damage)', pct('ranged')],
        ['defence', 'Armour (losses taken)', pct('defence')],
        ['morale', 'Drill and nerve (morale)', pct('morale')],
        ['enemyMorale', 'Terror (enemy morale)', -pct('enemyMorale')],
        ['move', 'Marching speed', pct('move')],
        ['siege', 'Siege craft', pct('siege')],
        ['recover', 'Recovery after battle', pct('recover')],
      ];
      gear = `<section><h3>Gear and drill of ${esc(n.name)}</h3><div class="muted small" style="margin-bottom:4px">From knowledge levels, government and rulers. Hover for where each comes from.</div>${rows
        .map(([k, label, v]) => `<div class="small" style="display:flex;justify-content:space-between" title="${esc((m.sources[k] ?? []).map(([src, a]) => `${src}: ${a > 0 ? '+' : ''}${Math.round(a * 100)}%`).join('\n') || 'Nothing yet.')}"><span>${label}</span><b class="${v > 0 ? 'up' : v < 0 ? 'bad' : 'muted'}">${v > 0 ? '+' : ''}${v}%</b></div>`)
        .join('')}</section>`;
    }
    return `${gear}<section><h3>Troops</h3><div class="muted small">How battles go: shooters do most of the killing on the first two days, then the lines meet. Spare horsemen ride round the flank, where they hurt and frighten more, unless pikes stand in the line. Regiments break when their nerve runs out, and a side whose line breaks runs; the winner's horse cuts down the fleeing. Hills, forests and mountains help the defender.</div></section>${groups}`;
  }

  private youPane(): string {
    const w = this.world!;
    const cfg = this.cfg!;
    const me = this.me();
    if (!me) return '<div class="muted">You have no character on the world map yet. Wait a moment.</div>';
    const n = this.myNation();
    const home = me.village ? w.provinces[me.village.province]! : undefined;
    const parts: string[] = [];
    const cards = this.eventCards();
    if (cards) parts.push(`<section><h3>Waiting for your answer</h3>${cards}</section>`);
    if (home?.revolt?.kind === 'horde') {
      parts.push(`<section><div class="den"><b class="bad">A monster horde in ${esc(home.name)}</b><div class="rows">${home.revolt.men} ${esc(cfg.lairs[home.revolt.lair ?? '']?.monsters ?? 'monsters')} burn farms here. The dens around your village grow bolder each month it stays. The realm's army must drive it off; hordes also move on after a few months.</div></div></section>`);
    } else if (home?.revolt) {
      const months = Math.max(0, Math.ceil((cfg.revolt.winMonths * 30 - (w.day - home.revolt.since)) / 30));
      const led = home.revolt.leader === me.id;
      parts.push(`<section><div class="den"><b class="bad">${led ? 'You lead the rising in' : 'Rebels hold'} ${esc(home.name)}</b><div class="rows">${home.revolt.men} rebels (${home.revolt.kind === 'separatists' ? 'they want to rule themselves' : 'angry peasants'}). ${led ? `Hold out ${months} more months and you win${home.revolt.kind === 'separatists' ? ': your own realm' : ''}. If the crown's army comes and wins, you are fined and disgraced.` : `If nobody crushes them, they win in ${months} months.`}</div></div></section>`);
    }
    const tier = rankTier(w, me.rank);
    parts.push(`<section><h3>You</h3>${this.charLine(me)}<div class="small" style="margin-top:6px">${esc(cfg.ranks[me.rank]?.name ?? me.rank)} of ${home ? `<a data-goto="${home.id}">${esc(home.name)}</a>` : '-'}${n ? ` in <span class="dot" style="background:${n.color}"></span> ${esc(n.name)}` : ''}</div>${
      me.village ? `<div class="muted small">Village of ${esc(me.village.name)}: ${me.village.pop} people, ${me.village.men} soldiers, ${Math.floor(me.village.wealth)} coin in store.</div>` : ''
    }</section>`);
    if (me.village) {
      const rate = cfg.player.coinPerGold ?? 4;
      parts.push(
        `<section><h3>Your purse</h3><div class="small">You have <b>${Math.floor(me.gold)} gold</b>. Gold pays for gifts to the crown, petitions and your war band. Your village's coin can be turned into gold and back (${rate} coin = 1 gold).</div><div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:4px">${this.btn(`Take 10 gold from the village (${10 * rate} coin)`, { type: 'Purse', action: 'deposit', gold: 10 }, me.village.wealth < 10 * rate ? `The village has only ${Math.floor(me.village.wealth)} coin.` : '')}${this.btn(`Take 50 gold (${50 * rate} coin)`, { type: 'Purse', action: 'deposit', gold: 50 }, me.village.wealth < 50 * rate ? `The village has only ${Math.floor(me.village.wealth)} coin.` : '')}${this.btn(`Send 10 gold home (${10 * rate} coin)`, { type: 'Purse', action: 'withdraw', gold: 10 }, me.gold < 10 ? 'You have less than 10 gold.' : '')}</div></section>`,
      );
    }
    if (me.task) {
      const t = me.task;
      const days = Math.max(0, t.due - w.day);
      const tp = taskProblem(w, me);
      const deliver = t.kind === 'lair' ? (t.province !== undefined ? `<a data-goto="${t.province}">Show the lair</a>` : '') : this.btn(t.kind === 'gold' ? `Pay ${t.amount} gold` : `Report ${t.amount} soldiers`, { type: 'CrownTask', action: 'deliver' }, tp ?? '');
      const reward = `favour +${t.reward.favour}, prestige +${t.reward.prestige}${t.reward.gold ? `, ${t.reward.gold} gold` : ''}`;
      parts.push(
        `<section><h3>The crown asks</h3><div class="den"><b>${esc(t.text)}</b><div class="rows small">Reward: ${reward}. ${days} days left (about ${Math.ceil(days / 30)} months); if it lapses, favour -4.${tp && t.kind !== 'lair' ? ` <span class="muted">${esc(tp)}</span>` : ''}</div><div style="display:flex;gap:4px;margin-top:4px">${deliver}${this.btn('Refuse (favour -2)', { type: 'CrownTask', action: 'refuse' })}</div></div></section>`,
      );
    }
    if (tier === 0)
      parts.push(
        `<div class="hint">You are a village elder: the crown barely knows your name. To rise:<br>· grow your village (prestige every month)<br>· pay tribute or send gifts (favour)<br>· clear monster lairs nearby (prestige, favour and loot)<br>Then petition the crown to be made Reeve, then Lord, then a seat on the council. The throne itself is won through a faction.</div>`,
      );
    // The ladder.
    const ranks = Object.entries(cfg.ranks).sort((a, b) => a[1].tier - b[1].tier);
    const ladder = ranks
      .map(([id, r]) => {
        const here = id === me.rank;
        const next = r.tier === tier + 1;
        let action = '';
        if (next && id !== 'ruler') {
          const problem = petitionProblem(w, me, id);
          action = `<div class="small ${problem ? 'muted' : ''}">${problem ? esc(problem) : 'You may petition now. More favour makes a yes likelier.'}</div>` + this.btn('Petition the crown', { type: 'Petition', rank: id }, problem);
        }
        return `<div class="rung ${here ? 'here' : r.tier < tier ? 'past' : ''}"><b>${esc(r.name)}</b> <span class="muted small">${r.tier > 0 && id !== 'ruler' ? `prestige ${r.prestige}, favour ${r.favour}` : ''}</span><div class="muted small">${esc(r.desc)}</div>${action}</div>`;
      })
      .join('');
    parts.push(`<section><h3>Your climb</h3>${ladder}</section>`);
    // Tribute and gifts.
    if (n && n.ruler !== me.id) {
      parts.push(
        `<section><h3>The crown</h3>${this.charLine(w.characters.find((c) => c.id === n.ruler), this.cfg!.governments[n.government]?.ruler ?? 'Ruler')}<div class="small" style="margin:6px 0">${
          me.tribute ? `You pay tribute (${Math.round(cfg.player.tribute * 100)}% of your income): +${cfg.player.tributeFavour} favour a month.` : `<span class="bad">You withhold tribute: -${cfg.player.withholdFavour} favour a month.</span>`
        }</div><div class="row-btns">${this.btn(me.tribute ? 'Stop paying tribute' : 'Pay tribute again', { type: 'Tribute', pay: !me.tribute })}${[10, 25, 50]
          .map((g) => this.btn(`Gift ${g} gold`, { type: 'Gift', gold: g }, me.gold < g ? `You have ${Math.floor(me.gold)} gold.` : '', `title="+${num(g * cfg.player.giftFavour)} favour (half when favour is over 30)"`))
          .join('')}</div></section>`,
      );
    }
    // The realm's wars, and your men in them.
    if (n && n.ruler !== me.id) {
      const wars = w.wars.filter((x) => x.attackers.includes(n.id) || x.defenders.includes(n.id));
      if (wars.length) {
        const serving = me.levy !== null;
        const btn = serving ? this.btn('Call your men home', { type: 'SendLevy', send: false }, '', 'title="Costs 8 favour"') : '';
        const howTo = me.band
          ? 'Your war band is in the field: select it below and right-click a province. March into an enemy army to fight it (a battle lasts days, one side breaks), onto an enemy town to besiege it. March away to pull out.'
          : `Fight it yourself: muster your war band below. Each of your village's soldiers brings about ${cfg.band.menPerSoldier ?? 60} men of the district; their rank and gear make the band better. You march it on the map, meet enemy armies, besiege their towns. Wins bring renown and the crown's favour.`;
        parts.push(`<section><h3 class="bad">${esc(n.name)} is at war</h3>${wars.map((x) => this.warCard(x)).join('')}<div class="small">${howTo}</div>${btn}</section>`);
      }
    }
    // Decisions a leader of your rank can take.
    const decisions = Object.entries(cfg.decisions).filter(([, d]) => d.by === 'lord' || (n && n.ruler === me.id));
    if (decisions.length) parts.push(`<section><h3>Your decisions</h3>${decisions.map(([id, d]) => this.decisionCard(me, id, d)).join('')}</section>`);
    // Lairs nearby.
    if (home) {
      const near = w.provinces.filter((p) => p.lair && Math.hypot(p.cx - home.cx, p.cy - home.cy) <= 40).sort((a, b) => Math.hypot(a.cx - home.cx, a.cy - home.cy) - Math.hypot(b.cx - home.cx, b.cy - home.cy));
      const band = me.band ?? null;
      const power = bandPower(w, me, band ? band.men : (me.village?.men ?? 0));
      let bandHtml: string;
      if (!band) {
        const p = bandProblem(w, me, 'muster');
        bandHtml = `<div class="muted small">Gather your village's soldiers into a war band, then march it yourself: select it, right-click a province, and stop on a lair to attack. Fights last several days; march away to pull out.</div>${this.btn(`Muster war band (${me.village?.men ?? 0} soldiers)`, { type: 'Band', action: 'muster' }, p ?? '')}${p ? `<div class="muted small">${esc(p)}</div>` : ''}`;
      } else {
        const where = w.provinces[band.at]!;
        const army = band.army !== undefined ? w.armies.find((a) => a.id === band.army) : undefined;
        const fight = army ? (army.battle !== null ? '<span class="bad">in battle</span>' : army.siege ? `besieging (${Math.round((army.siege.progress / army.siege.days) * 100)}%)` : army.retreating ? '<span class="bad">retreating</span>' : '') : '';
        const state = fight || (band.fighting ? '<span class="bad">fighting</span>' : band.returning ? 'marching home' : band.path.length ? `marching (${band.path.length} provinces to go)` : 'waiting');
        bandHtml = `<div class="gcard${this.bandSel ? ' sel' : ''}"><div><b>⚑ Your war band</b> <span class="small">${band.men} of ${band.mustered} men</span></div><div class="small muted">${state} in <a data-goto="${where.id}">${esc(where.name)}</a> · ${army ? `at war: ${armyMen(army)} men under your banner (${esc(cfg.units[army.regiments[0]?.unit ?? '']?.name ?? '')}, morale ${Math.round((army.regiments[0]?.morale ?? 0) * 100)}%, experience ${Math.round(army.regiments[0]?.xp ?? 0)})` : `strength ${Math.round(power)} · breaks below ${Math.ceil(band.mustered * cfg.band.breakAt)} men`}</div><button data-army="band">${this.bandSel ? 'Selected: right-click the map' : 'Select and give orders'}</button>${this.btn('Bring them home', { type: 'Band', action: 'home' })}${this.btn(`Hire ${cfg.band.mercBatch ?? 5} swords (${(cfg.band.mercBatch ?? 5) * (cfg.band.mercCost ?? 6)} gold)`, { type: 'Band', action: 'hire' }, bandProblem(w, me, 'hire') ?? '')}${band.mercs ? `<div class="small muted">${band.mercs} of them are hired swords: they fall first and leave when the band stands down.</div>` : ''}</div>`;
      }
      const rows = near
        .map((p) => {
          const need = lairStrength(w, p);
          const lair = cfg.lairs[p.lair!.kind]!;
          const ratio = power > 0 ? power / need : 0;
          const word = ratio >= 1.5 ? '<span class="good">you should win</span>' : ratio >= 0.8 ? 'a hard fight' : '<span class="bad">too strong for you</span>';
          return `<div class="den"><div class="top"><a data-goto="${p.id}">${esc(lair.name)}, ${esc(p.name)}</a><span class="bad">threat ${Math.ceil(p.lair!.threat)}</span></div><div class="rows">${esc(lair.monsters)} · strength ${need} vs your ${Math.round(power)}: ${word} · loot about ${lair.loot} gold</div></div>`;
        })
        .join('');
      parts.push(`<section><h3>Your war band</h3>${bandHtml}</section>`);
      parts.push(`<section><h3>Monster lairs near you</h3>${rows || '<div class="muted small">None within reach. The wild land on the map is where they live.</div>'}</section>`);
    }
    // Factions.
    if (n) parts.push(this.factionsSection(me, n));
    return parts.join('');
  }

  private decisionCard(me: Character, id: string, d: GrandConfig['decisions'][string]): string {
    const cfg = this.cfg!;
    const w = this.world!;
    const problem = decisionProblem(w, me, id);
    const cost = [d.cost.gold ? `${d.cost.gold} gold` : '', d.cost.authority ? `${d.cost.authority} authority` : '', d.cost.prestige ? `${d.cost.prestige} prestige` : ''].filter(Boolean).join(', ');
    const shift = Object.entries(d.shift)
      .map(([pid, v]) => {
        const p = cfg.policies[pid];
        return p ? `${p.name} toward "${v > 0 ? p.high : p.low}" (${signed(v)})` : '';
      })
      .filter(Boolean)
      .join('; ');
    const cd = decisionCooldown(w, me, id);
    return `<div class="gcard"><b>${esc(d.name)}</b><div class="muted small">${esc(d.desc)}</div>${shift ? `<div class="small">Shifts: ${esc(shift)}</div>` : ''}<div class="small muted">${cost ? `Costs ${cost}. ` : ''}${cd ? `Again in ${cd} days.` : ''}</div>${this.btn('Decide', { type: 'Decision', decision: id }, problem)}</div>`;
  }

  private factionsSection(me: Character, n: Nation): string {
    const w = this.world!;
    const cfg = this.cfg!;
    const crown = crownStrength(w, n);
    const list = w.factions.filter((f) => f.nation === n.id);
    const rows = list
      .map((f) => {
        const leader = w.characters.find((c) => c.id === f.leader);
        const power = factionPower(w, f);
        const mine = me.faction === f.id;
        return `<div class="gcard"><b>${esc(cfg.factionGoals[f.goal]?.name ?? f.goal)}</b> <span class="muted small">led by ${esc(leader ? `${leader.name} ${leader.dynasty}` : '?')}, ${f.members.length + 1} members</span><div class="bar"><i style="width:${Math.min(100, (power / crown) * 100)}%;background:var(--accent)"></i></div><div class="small muted">Strength ${Math.round(power)} against the crown's ${Math.round(crown)}. ${f.ultimatum !== null ? '<span class="bad">Ultimatum sent!</span>' : 'At full strength it sends the ruler an ultimatum.'}</div>${
          mine ? this.btn('Leave faction', { type: 'LeaveFaction' }) : me.faction === null ? this.btn('Join', { type: 'JoinFaction', faction: f.id }, '', 'title="Joining costs 5 favour"') : ''
        }</div>`;
      })
      .join('');
    const canStart = me.faction === null && rankTier(w, me.rank) >= 1 && n.ruler !== me.id;
    const start = canStart
      ? `<details class="cat"><summary>Start a faction</summary>${Object.entries(cfg.factionGoals)
          .map(([id, g]) => `<div class="gcard"><b>${esc(g.name)}</b><div class="muted small">${esc(g.desc)} If the crown gives in: ${esc(g.concession)}</div>${this.btn('Gather supporters', { type: 'StartFaction', goal: id }, '', 'title="Costs 10 favour"')}</div>`)
          .join('')}</details>`
      : `<div class="muted small">${rankTier(w, me.rank) < 1 ? 'Nobody follows a village elder: become a Reeve to start a faction.' : ''}</div>`;
    return `<section><h3>Factions in ${esc(n.name)}</h3>${rows || '<div class="muted small">No factions right now: the lords are content.</div>'}${start}</section>`;
  }

  private bar(v: number, min: number, max: number, color = 'var(--accent)'): string {
    const t = Math.max(0, Math.min(1, (v - min) / (max - min)));
    if (min < 0) {
      const mid = (0 - min) / (max - min);
      const left = Math.min(t, mid) * 100;
      const width = Math.abs(t - mid) * 100;
      return `<div class="pbar"><i class="mid" style="left:${mid * 100}%"></i><i style="left:${left}%;width:${width}%;background:${color}"></i></div>`;
    }
    return `<div class="bar"><i style="width:${t * 100}%;background:${color}"></i></div>`;
  }

  /** For a player who rules: what needs attention now, most urgent first, each with a link. */
  private rulerTodo(n: Nation): string {
    const w = this.world!;
    const cfg = this.cfg!;
    const items: string[] = [];
    const go = (id: number, label: string) => `<a data-goto="${id}">${esc(label)}</a>`;
    const waiting = w.events.filter((e) => e.nation === n.id).length;
    if (waiting) items.push(`<b>${waiting} event${waiting === 1 ? '' : 's'}</b> wait for your answer (top of the screen).`);
    if (n.treasury < 0) items.push('<b class="bad">The treasury is in debt.</b> Lower army upkeep or raise taxes (decisions).');
    for (const p of w.provinces) {
      if (p.owner !== n.id || !p.revolt) continue;
      items.push(`<span class="bad">${p.revolt.kind === 'horde' ? 'A monster horde' : 'Rebels'} hold</span> ${go(p.id, p.name)} (${p.revolt.men}): send an army.`);
    }
    for (const war of w.wars) {
      const side = war.attackers[0] === n.id ? 1 : war.defenders[0] === n.id ? -1 : 0;
      if (!side) continue;
      const score = Math.round(war.score * side);
      if (score >= 25) items.push(`You are winning the <b>${esc(war.name)}</b> (score ${score}): offer peace on your terms (World tab).`);
      else if (score <= -25) items.push(`<span class="bad">You are losing the <b>${esc(war.name)}</b></span> (score ${score}): a white peace may be wise.`);
    }
    for (const e of n.estates) {
      if (e.loyalty < 30) items.push(`The <b>${esc(cfg.estates[e.id]?.name ?? e.id)}</b> are disloyal (loyalty ${Math.round(e.loyalty)}${e.influence > 70 ? `, influence ${Math.round(e.influence)}: dangerous` : ''}): grant a privilege or win them over.`);
    }
    if (n.heir === null) items.push('<b>No heir.</b> If you die, the realm falls into a succession crisis.');
    if (!n.focus) items.push('No knowledge focus chosen: pick one in the Learn tab for faster progress.');
    if (n.authority >= 80) items.push(`Authority is piling up (${Math.round(n.authority)}): take a decision or reform.`);
    const atWar = w.wars.some((x) => x.attackers.includes(n.id) || x.defenders.includes(n.id));
    if (atWar && !w.armies.some((a) => a.nation === n.id)) items.push('<span class="bad">At war with no army in the field.</span> Recruit in the Troops tab.');
    return `<section><h3>The realm needs you</h3>${items.length ? `<ol class="small" style="margin:0;padding-left:18px">${items.map((i) => `<li style="margin:3px 0">${i}</li>`).join('')}</ol>` : '<div class="muted small">Nothing urgent. A good time to build, develop provinces or plan a war.</div>'}</section>`;
  }

  private realmPane(n: Nation | undefined): string {
    const w = this.world!;
    const cfg = this.cfg!;
    if (!n) return '<div class="muted">You serve no realm: you are free.</div>';
    const me = this.me();
    const ruler = w.characters.find((c) => c.id === n.ruler);
    const heir = w.characters.find((c) => c.id === n.heir);
    const gov = cfg.governments[n.government];
    const provs = w.provinces.filter((p) => p.owner === n.id);
    const dev = provs.reduce((s, p) => s + devOf(p), 0);
    const mods = nationMods(w, n);
    const parts: string[] = [];
    parts.push(
      `<section><h3><span class="dot" style="background:${n.color}"></span> ${esc(n.name)}</h3><div class="small">${esc(gov?.name ?? n.government)} of the ${esc(cfg.peoples.kinds[n.race]?.subraces[n.sub]?.name ?? n.race)}, faith: ${esc(cfg.religions[n.religion]?.name ?? n.religion)}</div><div class="muted small">${esc(gov?.desc ?? '')}</div><div class="small">${provs.length} provinces, wealth ${dev}. Capital <a data-goto="${n.capital}">${esc(w.provinces[n.capital]!.name)}</a>.</div></section>`,
    );
    if (me && n.ruler === me.id) parts.push(this.rulerTodo(n));
    parts.push(`<section><h3>Court</h3>${this.charLine(ruler, gov?.ruler ?? 'Ruler')}${heir ? this.charLine(heir, 'Heir') : '<div class="muted small">No heir: if the ruler dies, the realm faces a crisis.</div>'}${n.council.map((id) => this.charLine(w.characters.find((c) => c.id === id), 'Council')).join('')}</section>`);
    const stat = (label: string, v: string, tip: string) => `<div class="gstat" title="${esc(tip)}"><span class="muted">${label}</span><b>${v}</b></div>`;
    parts.push(
      `<section><h3>State of the realm</h3><div class="gstats">${stat('Treasury', num(n.treasury), 'Gold in the crown\'s purse.')}${stat('Manpower', num(n.manpower), 'Men who could be called to arms.')}${stat('Stability', signed(n.stability), '-3 to +3. Low stability means unrest and rebels.')}${stat('Legitimacy', num(n.legitimacy), 'How accepted the ruler is (0-100). Factions grow when it is low.')}${stat('Authority', num(n.authority), 'Political capital the ruler spends on decisions.')}${stat('Prestige', num(n.prestige), 'The realm\'s standing among nations.')}</div>${this.ledger(n)}</section>`,
    );
    // Government values: never set directly.
    const lean = (pid: string) => cfg.policies[pid]?.raceLean[n.race] ?? 0;
    const values = Object.entries(n.policies)
      .map(([pid, v]) => {
        const p = cfg.policies[pid];
        if (!p) return '';
        return `<div class="gval" title="${esc(p.desc)} Your people lean ${signed(lean(pid))}. Values change only through decisions and events, and drift slowly back toward that lean."><div class="small"><b>${esc(p.name)}</b> <span class="muted">${Math.round(v)}</span></div>${this.bar(v, -100, 100)}<div class="ends muted small"><span>${esc(p.low)}</span><span>${esc(p.high)}</span></div></div>`;
      })
      .join('');
    parts.push(`<section><h3>Government values</h3><div class="muted small" style="margin-bottom:6px">Nobody sets these directly. Decisions and events push them; over time they drift back toward what the founding people lean to.</div>${values}</section>`);
    // Estates.
    const estates = n.estates
      .map((e) => {
        const def = cfg.estates[e.id];
        const danger = e.influence > 80 && e.loyalty < 40;
        return `<div class="gcard${danger ? ' danger' : ''}"><b>${esc(def?.name ?? e.id)}</b> <span class="muted small">${esc(def?.desc ?? '')}</span><div class="small">Loyalty ${Math.round(e.loyalty)}</div>${this.bar(e.loyalty, 0, 100, e.loyalty < 30 ? 'var(--bad)' : 'var(--good)')}<div class="small">Influence ${Math.round(e.influence)}</div>${this.bar(e.influence, 0, 100)}${
          e.privileges.length ? `<div class="small muted">Privileges: ${e.privileges.map((pr) => esc(cfg.privileges[pr]?.name ?? pr)).join(', ')}</div>` : ''
        }</div>`;
      })
      .join('');
    parts.push(`<section><h3>Estates</h3>${estates}</section>`);
    // Knowledge.
    const fields = Object.entries(cfg.schools)
      .map(([id, s]) => {
        const lvl = n.levels[id] ?? 0;
        const levels = cfg.knowledge.fields[id] ?? [];
        const next = levels[lvl];
        const cost = knowledgeCost(w, lvl);
        const pts = n.research[id] ?? 0;
        return `<div class="kfield" title="${esc(s.desc)}"><div class="small"><span class="dot" style="background:${s.color}"></span> <b>${esc(s.name)}</b> level ${lvl}/${levels.length}${n.focus === id ? ' <span class="chip">focus</span>' : ''}</div>${next ? `${this.bar(pts, 0, cost, s.color)}<div class="muted small">Next: ${esc(next.name)}: ${esc(next.desc)}</div>` : '<div class="muted small">All learned.</div>'}${
          me && me.id === n.ruler ? this.btn(n.focus === id ? 'Stop focusing' : 'Focus here', { type: 'SetFocus', field: n.focus === id ? null : id }) : ''
        }</div>`;
      })
      .join('');
    parts.push(`<section><h3>Knowledge</h3><div class="muted small" style="margin-bottom:6px">Tech fields on one side, schools of magic on the other. Magic grows where the land is attuned to it.</div>${fields}</section>`);
    // Ruler's decisions (read only unless it is you).
    const rulerDecisions = Object.entries(cfg.decisions).filter(([, d]) => d.by === 'ruler');
    if (me && me.id === n.ruler) parts.push(`<section><h3>Decisions of the crown</h3>${rulerDecisions.map(([id, d]) => this.decisionCard(me, id, d)).join('')}</section>`);
    else parts.push(`<details class="cat"><summary>What the crown may decide</summary><div class="muted small">${rulerDecisions.map(([, d]) => `<b>${esc(d.name)}</b>: ${esc(d.desc)}`).join('<br>')}</div></details>`);
    // Neighbours.
    const rel = Object.entries(n.relations)
      .map(([id, r]) => ({ o: w.nations[Number(id)]!, r }))
      .filter((x) => x.o?.alive)
      .sort((a, b) => b.r.opinion - a.r.opinion)
      .map(({ o, r }) => `<div class="small"><span class="dot" style="background:${o.color}"></span> <a data-goto="${o.capital}">${esc(o.name)}</a> <span class="${r.opinion < 0 ? 'bad' : 'up'}">${signed(Math.round(r.opinion))}</span>${r.alliance ? ' <span class="chip">ally</span>' : ''}${r.rival ? ' <span class="chip bad">rival</span>' : ''}</div>`)
      .join('');
    const wars = w.wars.filter((x) => x.attackers.includes(n.id) || x.defenders.includes(n.id));
    parts.push(`<section><h3>Wars</h3>${wars.map((x) => this.warCard(x)).join('') || '<div class="muted small">At peace.</div>'}</section>`);
    const armies = w.armies.filter((a) => a.nation === n.id);
    parts.push(`<section><h3>Armies (${regimentCount(w, n.id)}/${forceLimit(w, n)} regiments)</h3>${armies.map((a) => this.armyCard(a)).join('') || '<div class="muted small">No standing army.</div>'}</section>`);
    parts.push(`<section><h3>Neighbours</h3>${rel || '<div class="muted small">None.</div>'}</section>`);
    const modRows = Object.entries(mods.total)
      .filter(([, v]) => Math.abs(v) > 0.001)
      .map(([k, v]) => `<div class="small" title="${esc((mods.sources[k] ?? []).map(([s, a]) => `${s}: ${signed(a)}`).join('\n'))}">${esc(k)} <b>${signed(Math.round(v * 100) / 100)}</b></div>`)
      .join('');
    parts.push(`<details class="cat"><summary>All modifiers (hover for sources)</summary>${modRows}</details>`);
    return parts.join('');
  }

  private ledger(n: Nation): string {
    const entries = Object.entries(n.ledger).filter(([, v]) => Math.abs(v) >= 0.05);
    if (!entries.length) return '';
    const total = entries.reduce((s, [, v]) => s + v, 0);
    return `<details class="cat"><summary>Last month: ${signed(Math.round(total * 10) / 10)} gold</summary>${entries
      .sort((a, b) => b[1] - a[1])
      .map(([k, v]) => `<div class="small" style="display:flex;justify-content:space-between"><span>${esc(k)}</span><span class="${v < 0 ? 'bad' : 'up'}">${signed(Math.round(v * 10) / 10)}</span></div>`)
      .join('')}</details>`;
  }

  private isRuler(): boolean {
    const me = this.me();
    const n = this.myNation();
    return !!me && !!n && n.ruler === me.id;
  }

  private armyCard(a: Army): string {
    const w = this.world!;
    const cfg = this.cfg!;
    const n = w.nations[a.nation]!;
    const counts: Record<string, number> = {};
    for (const r of a.regiments) counts[r.unit] = (counts[r.unit] ?? 0) + 1;
    const morale = a.regiments.reduce((s, r) => s + r.morale * r.men, 0) / Math.max(1, armyMen(a));
    const gen = w.characters.find((c) => c.id === a.general);
    const state = a.battle !== null ? '<span class="bad">in battle</span>' : a.retreating ? '<span class="bad">retreating</span>' : a.siege ? `besieging ${esc(w.provinces[a.siege.province]!.name)} (${Math.round((a.siege.progress / a.siege.days) * 100)}%)` : a.path.length ? `marching to ${esc(w.provinces[a.path[a.path.length - 1]!]!.name)}` : `at ${esc(w.provinces[a.at]!.name)}`;
    const mine = this.isRuler() && a.nation === this.myNation()!.id;
    // The soldier tree: retrain a regiment into the next unit when standing at home.
    let retrainHtml = '';
    if (mine && a.battle === null && !a.path.length && w.provinces[a.at]!.owner === n.id) {
      const done = new Set<string>();
      for (const r of a.regiments) {
        if (done.has(r.unit)) continue;
        done.add(r.unit);
        for (const [id, u] of retrainOptions(w, n, r.unit)) {
          const cost = retrainCost(w, r.unit, id);
          retrainHtml += this.btn(`${cfg.units[r.unit]?.name ?? r.unit} → ${u.name} (${cost}g)`, { type: 'Retrain', army: a.id, regiment: r.id, unit: id }, n.treasury < cost ? `Costs ${cost} gold.` : '', `title="${esc(`Retrain one regiment. ${u.desc} Half its experience is lost.`)}"`);
        }
      }
      if (retrainHtml) retrainHtml = `<div class="small muted">Retrain (one regiment each):</div><div class="row-btns">${retrainHtml}</div>`;
    }
    return `<div class="gcard${a.id === this.army ? ' sel' : ''}"><div><span class="dot" style="background:${n.color}"></span> <b>${esc(a.name)}</b> <span class="small">${armyMen(a).toLocaleString()} men</span></div><div class="small muted">${state}${gen ? ` · general ${esc(gen.name)} (war ${gen.mil})` : ''}</div><div class="small">${Object.entries(counts)
      .map(([u, k]) => `<span class="chip" title="${esc(cfg.units[u]?.desc ?? '')}">${k}× ${esc(cfg.units[u]?.name ?? u)}</span>`)
      .join(' ')}</div><div class="small muted">Morale</div>${this.bar(morale, 0, 1, morale < 0.3 ? 'var(--bad)' : 'var(--good)')}${retrainHtml}${mine ? `<button data-army="${a.id}">${a.id === this.army ? 'Selected: right-click the map' : 'Give orders'}</button>` : ''}</div>`;
  }

  private warCard(war: War): string {
    const w = this.world!;
    const side = (ids: number[]) => ids.map((id) => w.nations[id]).filter(Boolean).map((n) => `<span class="dot" style="background:${n!.color}"></span> ${esc(n!.name)}`).join(', ');
    const goal = war.goal.province === null ? null : w.provinces[war.goal.province]!;
    const me = this.me();
    const n = this.myNation();
    let peace = '';
    if (me && n && n.ruler === me.id && (war.attackers[0] === n.id || war.defenders[0] === n.id)) {
      peace = `<div class="row-btns">${this.btn('Offer white peace', { type: 'OfferPeace', war: war.id, terms: 'white', provinces: [] })}${this.btn('Demand land', { type: 'OfferPeace', war: war.id, terms: 'conquer', provinces: [] })}${this.btn('Demand gold', { type: 'OfferPeace', war: war.id, terms: 'tribute', provinces: [] })}</div>`;
    }
    return `<div class="gcard"><b>${esc(war.name)}</b><div class="small">Attackers: ${side(war.attackers)}</div><div class="small">Defenders: ${side(war.defenders)}</div>${goal ? `<div class="small">War goal: <a data-goto="${goal.id}">${esc(goal.name)}</a></div>` : ''}<div class="small">War score ${war.score > 0 ? '+' : ''}${war.score} <span class="muted">(positive favours the attackers)</span></div>${this.bar(war.score, -100, 100, war.score >= 0 ? 'var(--bad)' : 'var(--good)')}<div class="muted small">Since ${esc(this.dateOf(war.started))}. Battles won ${war.battles.map((x) => Math.round(x * 10) / 10).join(' to ')}.</div>${peace}</div>`;
  }

  private relationsSection(other: Nation): string {
    const w = this.world!;
    const mine = this.myNation();
    if (!mine || mine.id === other.id) return '';
    const rel = other.relations[String(mine.id)];
    const op = rel?.opinion ?? 0;
    const base = baseOpinion(w, other, mine);
    const reasons = base.reasons.map(([r, v]) => `${r}: ${v > 0 ? '+' : ''}${v}`).join('\n');
    const flags = [rel?.alliance ? 'allies' : '', rel?.rival || mine.relations[String(other.id)]?.rival ? 'rivals' : '', rel?.marriage ? 'royal marriage' : '', rel?.trade ? 'trade pact' : '', atWarWith(w, mine.id, other.id) ? 'AT WAR' : '', (rel?.truceUntil ?? 0) > w.day ? `truce ${(rel?.truceUntil ?? 0) - w.day} days` : ''].filter(Boolean);
    let actions = '';
    if (this.isRuler()) {
      const myRel = mine.relations[String(other.id)];
      const fits = (id: string) =>
        id === 'ally' ? !rel?.alliance : id === 'break' ? !!rel?.alliance : id === 'marry' ? !rel?.marriage : id === 'rival' ? !myRel?.rival && !rel?.alliance : id === 'unrival' ? !!myRel?.rival : id === 'access' ? !rel?.access && !rel?.alliance : id === 'trade' ? !rel?.trade : id === 'untrade' ? !!rel?.trade : true;
      const btns = Object.entries(DIPLO_ACTIONS)
        .filter(([id]) => fits(id) && !atWarWith(w, mine.id, other.id))
        .map(([id, d]) => {
          const acc = ['ally', 'marry', 'access', 'trade'].includes(id) ? acceptance(w, mine, other, id) : { yes: true, reasons: [] as string[] };
          return this.btn(d.name, { type: 'Diplomacy', action: id, target: other.id }, '', `title="${esc(d.desc + (acc.yes ? '' : ' They would refuse: ' + acc.reasons.join(' ')))}"`);
        })
        .join('');
      const problem = warProblem(w, mine, other);
      actions = `<div class="row-btns">${btns}</div><div style="margin-top:6px">${this.btn('Declare war', { type: 'DeclareWar', target: other.id, goal: 'conquest', province: this.selected }, problem, 'class="danger"')}</div>`;
    }
    return `<section><h3>${esc(other.name)} and you</h3><div class="small" title="${esc(reasons)}">Their opinion of ${esc(mine.name)}: <b class="${op < 0 ? 'bad' : 'up'}">${Math.round(op)}</b> <span class="muted">(settling toward ${base.value}; hover for why)</span></div>${flags.length ? `<div class="small">${flags.join(' · ')}</div>` : ''}${actions}</section>`;
  }

  private provincePane(): string {
    const w = this.world!;
    const cfg = this.cfg!;
    if (this.selected === null) return '<div class="muted">Click a province on the map.</div>';
    const p = w.provinces[this.selected]!;
    if (p.sea) return `<section><h3>${esc(p.name)}</h3><div class="muted small">Open sea.</div></section>`;
    const owner = p.owner === null ? undefined : w.nations[p.owner];
    const lord = w.characters.find((c) => c.id === p.lord);
    const people = cfg.peoples.kinds[p.race];
    const parts: string[] = [];
    const magic = Object.entries(p.magic)
      .filter(([, v]) => v > 0)
      .map(([s, v]) => `<span class="chip" style="border-color:${cfg.schools[s]?.color}">${esc(cfg.schools[s]?.name ?? s)} ${'●'.repeat(v)}</span>`)
      .join(' ');
    let control = '';
    if (owner) {
      const hops = hopsFromCapital(w, owner).get(p.id);
      control = `Crown control ${Math.round(controlOf(w, nationMods(w, owner), hops) * 100)}% <span class="muted">(${hops ?? '?'} provinces from the capital: orders arrive late and taxes thin out)</span>`;
    }
    parts.push(
      `<section><h3>${esc(p.name)}</h3><div class="small">${esc(cfg.terrains[p.terrain]?.name ?? p.terrain)}${p.coastal ? ', on the coast' : ''}</div><div class="small">${
        owner ? `<span class="dot" style="background:${owner.color}"></span> <a data-goto="${owner.capital}">${esc(owner.name)}</a>${owner.capital === p.id ? ' (capital)' : ''}` : '<span class="muted">Wild land: no realm rules here.</span>'
      }</div>${owner ? `<div class="small">${lord ? `Held by Lord ${esc(lord.name)} ${esc(lord.dynasty)}${lord.player ? ' (player)' : ''}` : 'Crown land (no lord)'}</div><div class="small">${control}</div>` : ''}</section>`,
    );
    parts.push(
      `<section><h3>Land and people</h3><div class="small"><span class="dot" style="background:${RACE_COLORS[p.race] ?? '#888'}"></span> ${esc(people?.subraces[p.sub]?.name ?? p.race)} <span class="muted">(${esc(people?.name ?? p.race)})</span></div><div class="small">Faith: ${esc(cfg.religions[p.religion]?.name ?? p.religion)}</div><div class="small">Produces ${esc(cfg.goods[p.good]?.name ?? p.good)}</div><div class="small">Wealth ${devOf(p)}: tax ${p.dev.tax}, goods ${p.dev.prod}, men ${p.dev.man}</div>${
        p.unrest > 0 ? `<div class="small ${p.unrest > 5 ? 'bad' : ''}">Unrest ${num(p.unrest)}</div>` : ''
      }${p.devastation > 0 ? `<div class="small bad">Devastation ${Math.round(p.devastation)}</div>` : ''}${magic ? `<div class="small">Magic: ${magic}</div>` : ''}${
        p.site ? `<div class="gcard"><b style="color:#c9a0ff">${esc(cfg.wonders[p.site]?.name ?? p.site)}</b><div class="muted small">${esc(cfg.wonders[p.site]?.desc ?? '')}</div></div>` : ''
      }${p.revolt?.kind === 'horde' ? `<div class="den"><b class="bad">Horde: ${p.revolt.men} ${esc(cfg.lairs[p.revolt.lair ?? '']?.monsters ?? 'monsters')}</b><div class="rows">Out of a lair that grew too strong. It burns the land (devastation) and stirs up monsters nearby. After a few months it moves to a neighbouring province or scatters. Armies that beat it take loot and prestige.</div></div>` : p.revolt ? `<div class="den"><b class="bad">Rising: ${p.revolt.men} rebels</b><div class="rows">${p.revolt.kind === 'separatists' ? 'Its people want to rule themselves. Left alone for a year and a half, they break free.' : 'Peasants angry at taxes and lords. Left alone for a year and a half, they force the crown to give way.'} No taxes or soldiers come from here while they hold it. Send an army to put them down.</div></div>` : ''}${p.lair ? `<div class="den"><b class="bad">${esc(cfg.lairs[p.lair.kind]?.name ?? 'Lair')}</b> <span class="small">threat ${p.lair.threat}</span><div class="rows">${esc(cfg.lairs[p.lair.kind]?.monsters ?? '')} live here.</div></div>` : ''}</section>`,
    );
    const built = p.buildings.map((b) => `<span class="chip" title="${esc(cfg.buildings[b]?.desc ?? '')}">${esc(cfg.buildings[b]?.name ?? b)}</span>`).join(' ');
    parts.push(`<section><h3>Buildings</h3>${built || '<span class="muted small">None.</span>'}${p.building ? `<div class="small">Building ${esc(cfg.buildings[p.building.type]?.name ?? p.building.type)}: ${Math.max(0, p.building.done - w.day)} days left</div>` : ''}</section>`);
    // Actions for whoever holds it.
    const me = this.me();
    if (me && owner && (owner.ruler === me.id || p.lord === me.id)) {
      const pays = owner.ruler === me.id ? `the treasury (${Math.floor(owner.treasury)} gold)` : `your own gold (${Math.floor(me.gold)})`;
      const dc = developCost(w, p);
      const dev = (['tax', 'prod', 'man'] as const).map((k) => this.btn(`+1 ${k === 'tax' ? 'tax' : k === 'prod' ? 'goods' : 'men'}`, { type: 'Develop', province: p.id, kind: k })).join('');
      const builds = Object.entries(cfg.buildings)
        .filter(([id]) => !p.buildings.includes(id))
        .map(([id, b]) => {
          const problem = buildProblem(w, owner, p, id);
          return `<div class="gcard"><b>${esc(b.name)}</b> <span class="muted small">${buildCost(w, owner, id)} gold, ${b.days} days</span><div class="muted small">${esc(b.desc)}</div>${this.btn('Build', { type: 'Build', province: p.id, building: id }, problem)}</div>`;
        })
        .join('');
      let raise = '';
      if (owner.ruler === me.id) {
        raise = `<details class="cat"><summary>Raise soldiers (${regimentCount(w, owner.id)}/${forceLimit(w, owner)} regiments, ${Math.floor(owner.manpower)} men ready)</summary>${unitsFor(w, owner)
          .map(([id, u]) => `<div class="gcard"><b>${esc(u.name)}</b> <span class="muted small">${u.cost} gold, ${u.men} men</span><div class="muted small">${esc(u.desc)}</div>${this.btn('Raise', { type: 'Recruit', province: p.id, unit: id, count: 1 }, owner.treasury < u.cost ? `Costs ${u.cost} gold.` : owner.manpower < u.men ? 'Not enough men.' : '')}</div>`)
          .join('')}</details>`;
      }
      parts.push(`<section><h3>Your orders here</h3><div class="muted small">Paid from ${pays}.</div><div class="small">Develop (${dc} gold each):</div><div class="row-btns">${dev}</div><details class="cat"><summary>Build</summary>${builds}</details>${raise}</section>`);
    }
    if (!owner && !p.lair && this.isRuler() && p.neighbors.some((id) => w.provinces[id]!.owner === this.myNation()!.id)) {
      parts.push(`<section><h3>Settle</h3><div class="muted small">No monsters live here any more. Your people could make it part of the realm.</div>${this.btn(`Settle (${this.cfg!.army.settleCost} gold)`, { type: 'Settle', province: p.id })}</section>`);
    }
    const here = w.armies.filter((a) => a.at === p.id);
    if (here.length) parts.push(`<section><h3>Armies here</h3>${here.map((a) => this.armyCard(a)).join('')}</section>`);
    const battle = w.battles.find((b) => b.province === p.id);
    if (battle) parts.push(`<section><h3 class="bad">Battle of ${esc(p.name)}</h3><div class="small">Day ${battle.round}. Losses so far ${battle.lost[0]} and ${battle.lost[1]}.</div><div class="muted small">${battle.story.map(esc).join('<br>')}</div></section>`);
    if (owner) parts.push(this.relationsSection(owner));
    return parts.join('');
  }

  private worldPane(): string {
    const w = this.world!;
    const cfg = this.cfg!;
    const me = this.me();
    const nations = w.nations
      .filter((n) => n.alive)
      .map((n) => {
        const provs = w.provinces.filter((p) => p.owner === n.id);
        return { n, provs: provs.length, dev: provs.reduce((s, p) => s + devOf(p), 0) };
      })
      .sort((a, b) => b.dev - a.dev);
    const rows = nations
      .map(
        ({ n, provs, dev }) =>
          `<div class="nrow${me?.nation === n.id ? ' mine' : ''}" data-goto="${n.capital}"><span class="dot" style="background:${n.color}"></span><span class="nm">${esc(n.name)}</span><span class="muted small">${esc(cfg.peoples.kinds[n.race]?.name ?? n.race)}</span><span class="small">${provs}p · ${dev}</span></div>`,
      )
      .join('');
    const log = w.log
      .slice(-80)
      .reverse()
      .map((e) => {
        const mine = me && (e.nation === me.nation || e.kind === 'player');
        return `<div class="${mine ? '' : 'muted'}"><span class="d">${esc(this.dateOf(e.day))}</span><span class="m">${esc(e.text)}</span>${e.province !== undefined ? `<button data-goto="${e.province}">Locate</button>` : ''}</div>`;
      })
      .join('');
    const wars = w.wars.map((x) => this.warCard(x)).join('');
    return `<section><h3>Wars (${w.wars.length})</h3>${wars || '<div class="muted small">The world is at peace.</div>'}</section><section><h3>Realms of the world</h3><div class="muted small" style="margin-bottom:4px">By wealth. Click one to see it.</div>${rows}</section><section><h3>News</h3><div id="glog">${log}</div></section>`;
  }

  private dateOf(day: number): string {
    const y = this.world!.startYear + Math.floor(day / 360);
    const m = Math.floor((day % 360) / 30) + 1;
    return `${y}.${m}`;
  }
}
