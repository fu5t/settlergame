// The world map screen: the continent, its realms, and you (a village leader
// inside one of them). Everything here is display plus requests to the server.
import { syncGrandWars } from './warAlerts';
import type { Character, GrandCommand, GrandState, GrandWorld, Nation, Village } from '@game/shared';
import { calendar, devOf, type GrandConfig } from '@game/sim';
import { drawSprite, LAIR_SPRITE } from './sprites';
import { MAX_PIXEL, nationLabels, paintDim, paintHighlight, paintMap, pixelOf, RACE_COLORS, S, shortName, type MapCamera, type MapMode } from './map';
import { pxPath, pxRing } from './pixdraw';
import { type GTab, TABS, esc } from './common';
import { drawArmies } from './draw';
import { pxIcon } from '../pixelui/icons';

/** Pixel icon for each world-map tab. */
const GTAB_ICONS: Partial<Record<GTab, string>> = { you: 'people', realm: 'crown', province: 'place', learn: 'learn', army: 'army', world: 'world' };
import { wire } from './input';
import { nextRankHtml, myEvents, learnPane, youPane } from './paneYou';
import { troopsPane, realmPane, provincePane, worldPane } from './paneRealm';
import { fogImage } from './knowledge';
import { refreshGrandTalks } from './peace';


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
  mode: MapMode = 'political';
  base: HTMLCanvasElement | null = null;
  baseKey = '';
  highlight: { id: number; img: HTMLCanvasElement } | null = null;
  labels: ReturnType<typeof nationLabels> = [];
  cam: MapCamera = { x: 0, y: 0, zoom: 6 };
  selected: number | null = null;
  tab: GTab = 'you';
  nextId = 1;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  panel: HTMLElement;
  tip: HTMLElement;
  drag: { x: number; y: number; cx: number; cy: number; moved: boolean } | null = null;
  hover: { x: number; y: number } | null = null;
  panelDirty = true;
  /** Your army picked for orders (rulers): right-click a province to march. */
  army: number | null = null;
  /** Your own war band is selected (right-click marches it). */
  bandSel = false;

  constructor(public host: GrandViewHost) {
    this.canvas = document.getElementById('gmap') as HTMLCanvasElement;
    this.ctx = this.canvas.getContext('2d')!;
    this.panel = document.getElementById('gpanel')!;
    this.tip = document.getElementById('gtip')!;
    wire(this);
  }

  // ---- Data ----

  setWorld(world: GrandWorld, playerId: string): void {
    this.world = world;
    this.cfg = world.config as GrandConfig;
    this.playerId = playerId;
    syncGrandWars(this);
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
  renderLegend(): void {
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

  /** The villages this player may see (own village, and a ruler's realm). */
  setVillages(villages: Village[]): void {
    if (this.world) this.world.villages = villages;
  }

  setState(state: GrandState): void {
    if (!this.world) return;
    Object.assign(this.world, state);
    syncGrandWars(this);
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

  /** Send a command; `onResult` (if given) hears the answer instead of the usual toast. */
  command(cmd: Omit<GrandCommand, 'actor'> & { type: GrandCommand['type'] }, onResult?: (ok: boolean, error?: string, message?: string) => void): void {
    const id = this.nextId++;
    if (onResult) this.onResults.set(id, onResult);
    this.host.send(id, { ...cmd, actor: '' } as GrandCommand);
  }

  private onResults = new Map<number, (ok: boolean, error?: string, message?: string) => void>();

  onResult(ok: boolean, error?: string, message?: string, id?: number): void {
    const cb = id !== undefined ? this.onResults.get(id) : undefined;
    if (cb) {
      this.onResults.delete(id!);
      cb(ok, error, message);
    } else this.toast(ok ? message ?? 'Done.' : error ?? 'That did not work.', ok);
    this.panelDirty = true;
  }

  toast(text: string, ok = false): void {
    document.dispatchEvent(new CustomEvent('grand-toast', { detail: { text, ok } }));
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
  dimImg: { key: string; img: HTMLCanvasElement } | null = null;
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
      this.cam.zoom = S; // clamped up to "map fills the screen" when drawn
      this.cam.x = 0;
      this.cam.y = 0;
      return;
    }
    const mine = world.provinces.filter((p) => p.owner === n.id);
    const xs = mine.map((p) => p.cx);
    const ys = mine.map((p) => p.cy);
    const [x0, x1, y0, y1] = [Math.min(...xs) - 6, Math.max(...xs) + 6, Math.min(...ys) - 6, Math.max(...ys) + 6];
    this.cam.zoom = S * Math.max(1, Math.min(MAX_PIXEL, Math.floor((0.95 * Math.min(w / (x1 - x0), h / (y1 - y0))) / S)));
    this.centerOn((x0 + x1) / 2, (y0 + y1) / 2);
    this.setTab('realm');
  }

  centerOn(cx: number, cy: number): void {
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
    // Keep the map in view, never smaller than the screen, and zoomed in whole art pixels (P screen pixels each).
    const minZoom = Math.max(this.canvas.width / world.map.w, this.canvas.height / world.map.h);
    const P = pixelOf(this.cam.zoom, Math.ceil(minZoom / S - 1e-9));
    this.cam.zoom = P * S;
    const z = this.cam.zoom;
    this.cam.x = Math.max(0, Math.min(world.map.w - this.canvas.width / z, this.cam.x));
    this.cam.y = Math.max(0, Math.min(world.map.h - this.canvas.height / z, this.cam.y));
    g.fillStyle = this.cfg.terrains.ocean?.color ?? '#0b1622';
    g.fillRect(0, 0, this.canvas.width, this.canvas.height);
    g.imageSmoothingEnabled = false;
    // Everything lands on the art-pixel grid of the map, so sprites and map pixels line up.
    const ox = Math.round((this.cam.x * z) / P) * P;
    const oy = Math.round((this.cam.y * z) / P) * P;
    const sx = (cx: number) => Math.round((cx * z - ox) / P) * P;
    const sy = (cy: number) => Math.round((cy * z - oy) / P) * P;
    g.drawImage(this.base!, sx(0), sy(0), world.map.w * z, world.map.h * z);
    if (this.selected !== null) {
      if (this.highlight?.id !== this.selected) this.highlight = { id: this.selected, img: paintHighlight(world, new Set([this.selected]), '#fff6d0') };
      g.drawImage(this.highlight.img, sx(0), sy(0), world.map.w * z, world.map.h * z);
    }
    const myN = this.myNation();
    // Fog of war: lands you know little of are darker.
    const fog = this.scope === 'kingdom' && myN ? null : fogImage(world, this.me());
    if (fog) g.drawImage(fog, sx(0), sy(0), world.map.w * z, world.map.h * z);
    if (this.scope === 'kingdom' && myN) {
      const dk = `${myN.id}|${world.provinces.map((p) => (p.owner === myN.id ? 1 : 0)).join('')}`;
      if (this.dimImg?.key !== dk) this.dimImg = { key: dk, img: paintDim(world, new Set(world.provinces.filter((p) => p.owner === myN.id).map((p) => p.id))) };
      g.drawImage(this.dimImg.img, sx(0), sy(0), world.map.w * z, world.map.h * z);
    }
    // Realm names (zoomed out).
    if (this.mode === 'political' && P <= 2) {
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
        g.font = `bold ${size}px Pixelify Sans, ui-monospace, Menlo, Consolas, monospace`;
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
          g.font = i === 0 ? 'bold 12px Pixelify Sans, ui-monospace, Menlo, Consolas, monospace' : '10px Pixelify Sans, ui-monospace, Menlo, Consolas, monospace';
          g.lineWidth = 3;
          g.strokeStyle = 'rgba(0,0,0,0.7)';
          g.fillStyle = i === 0 ? '#f3ecd8' : t === 'REVOLT' || t === 'OCCUPIED' || t.startsWith('unrest') ? '#ff9a8a' : '#d8d0b8';
          g.strokeText(t, x, y + i * 12);
          g.fillText(t, x, y + i * 12);
        });
      }
    }
    // Province names when close.
    if (P >= 3) {
      g.font = `${Math.min(13, Math.round(z * 0.9))}px Pixelify Sans, ui-monospace, Menlo, Consolas, monospace`;
      g.textAlign = 'center';
      g.textBaseline = 'top';
      for (const p of world.provinces) {
        if (p.sea && P < 4) continue;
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
    // Every map sprite is drawn at the map's own art-pixel size.
    const m = 5 * P;
    const sc = P;
    for (const n of world.nations) {
      if (!n.alive) continue;
      const p = world.provinces[n.capital]!;
      drawSprite(g, 'castle', sx(p.cx), sy(p.cy), sc, n.color);
    }
    for (const p of world.provinces) {
      if (p.site) drawSprite(g, 'crystal', sx(p.cx) + 6 * sc, sy(p.cy) - 4 * sc, sc, this.cfg.schools[this.cfg.wonders[p.site]?.school ?? '']?.color ?? '#b07cff');
      if (p.lair) {
        drawSprite(g, LAIR_SPRITE[p.lair.kind] ?? 'skull', sx(p.cx), sy(p.cy), sc);
      }
      if (p.revolt) drawSprite(g, p.revolt.kind === 'horde' ? (LAIR_SPRITE[p.revolt.lair ?? ''] ?? 'skull') : 'rebels', sx(p.cx) - 6 * sc, sy(p.cy) + 2 * sc - (Math.floor(now / 400) % 2) * sc, sc);
    }
    // Peoples on the move: a wagon, and a dotted trail to where they mean to settle.
    for (const mg of world.migrations ?? []) {
      const at = world.provinces[mg.at]!;
      const trail: [number, number][] = [[sx(at.cx), sy(at.cy)], ...mg.path.map((id): [number, number] => [sx(world.provinces[id]!.cx), sy(world.provinces[id]!.cy)])];
      pxPath(g, trail, P, RACE_COLORS[mg.race] ?? '#f2eee2', 3);
      drawSprite(g, 'wagon', sx(at.cx) + 5 * sc, sy(at.cy) - 6 * sc + (Math.floor(now / 500) % 2) * sc, sc);
    }
    drawArmies(this, g, sx, sy, P, now);
    const me = this.me();
    if (me?.village) {
      const p = world.provinces[me.village.province]!;
      const x = sx(p.cx);
      const y = sy(p.cy);
      // A white pixel ring that breathes by one art pixel.
      pxRing(g, x, y, m * 1.4 + (Math.floor(now / 400) % 2) * P, P, '#fff');
      // Your village: a little house (beside the castle if you share the province with the capital).
      const isCap = world.nations.some((o) => o.alive && o.capital === p.id);
      drawSprite(g, 'house', x + (isCap ? 8 * sc : 0), y + (isCap ? 3 * sc : 0), sc);
      g.font = `bold 12px Pixelify Sans, ui-monospace, Menlo, Consolas, monospace`;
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

  // ---- Input ----

  toCell(e: MouseEvent): { x: number; y: number } {
    const r = this.canvas.getBoundingClientRect();
    return { x: this.cam.x + (e.clientX - r.left) / this.cam.zoom, y: this.cam.y + (e.clientY - r.top) / this.cam.zoom };
  }

  // ---- HUD and panels ----

  renderTabs(): void {
    const box = document.getElementById('gtabs')!;
    const waiting = this.world ? myEvents(this).length : 0;
    box.innerHTML = TABS.map((t) => `<button data-tab="${t.id}" class="${t.id === this.tab ? 'on' : ''}${t.id === 'you' && waiting ? ' lit' : ''}" title="${t.name} (${t.key})"><span class="ic">${pxIcon(GTAB_ICONS[t.id] ?? t.id)}</span>${t.name}<span class="badge">${t.id === 'you' && waiting ? waiting : ''}</span></button>`).join('');
  }

  hudKey = '';
  renderHud(): void {
    const w = this.world!;
    const me = this.me();
    const n = this.myNation();
    const cal = calendar(w);
    const waiting = myEvents(this).length;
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
      nextRankHtml(this) +
      (n && wars ? `<button data-act="wars" class="danger" title="Your realm is at war: see the World tab">⚔ At war (${wars})</button>` : '') +
      (waiting ? `<button data-act="events" class="danger" title="Events waiting for your choice">! ${waiting} waiting</button>` : '') +
      `<button data-act="home" title="Show your village on the map (H)">Find me</button><span class="scopes"><button data-act="village" title="Your village (M cycles: village, kingdom, world)">Village</button><button data-act="kingdom" class="${this.scope === 'kingdom' ? 'on' : ''}" title="Your realm up close: its provinces, lords, wealth and troubles">Kingdom</button><button data-act="world" class="${this.scope === 'world' ? 'on' : ''}" title="The whole world">World</button></span>`;
  }

  renderPanel(): void {
    if (!this.world) return;
    let html: string;
    if (this.tab === 'you') html = youPane(this);
    else if (this.tab === 'realm') html = realmPane(this, this.myNation());
    else if (this.tab === 'province') html = provincePane(this);
    else if (this.tab === 'learn') html = learnPane(this);
    else if (this.tab === 'army') html = troopsPane(this);
    else html = worldPane(this);
    const scroll = this.panel.scrollTop;
    this.panel.innerHTML = html;
    this.panel.scrollTop = scroll;
    refreshGrandTalks(this);
  }
}
