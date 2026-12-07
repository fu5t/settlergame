// Creative mode: the owner's private testing tools. Nothing here shows unless
// this browser holds a creative key that the server accepts, and the server
// checks the key again on every request, so hiding the buttons is not the lock.
//   Stats:    every number behind your village, and where it comes from.
//   Cheats:   goods, people, soldiers, buildings, research, events, raids, time.
//   World:    your character and realm on the world map, ages, years ahead.
//   Settings: every number in the game's settings, with what it does, live.
//   Keys:     give friends their own key, take it back (owner only).
import type { GameInfo, ServerMessage } from '@game/shared';
import { defaultConfig, defaultGrandConfig, USED_IN, VILLAGE_DOCS, VILLAGE_LISTS, WORLD_DOCS, WORLD_LISTS, type GameConfig, type StatSection } from '@game/sim';

const KEY = 'untitled-admin-key';
const esc = (s: unknown) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const store = (() => {
  try {
    localStorage.setItem('__t', '1');
    return localStorage;
  } catch {
    return null;
  }
})();

/** A creative key in the address (?admin=...) is kept in this browser and taken out of the address bar. */
export function captureAdminKey(): void {
  const u = new URL(location.href);
  const k = u.searchParams.get('admin');
  if (k === null) return;
  if (k) store?.setItem(KEY, k.trim());
  else store?.removeItem(KEY);
  u.searchParams.delete('admin');
  history.replaceState(null, '', u.toString());
}

export function adminKey(): string | undefined {
  return store?.getItem(KEY) ?? undefined;
}

async function api<T>(what: string, body: Record<string, unknown> = {}): Promise<{ ok: boolean; status: number; body: T }> {
  const r = await fetch(`/api/admin/${what}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...body, key: adminKey() }) });
  return { ok: r.ok, status: r.status, body: (await r.json()) as T };
}

/** Does the server accept this browser's key? (null: no key, wrong key, or no server.) */
export async function checkAdmin(): Promise<{ name: string; owner: boolean } | null> {
  if (!adminKey()) return null;
  try {
    const r = await api<{ name: string; owner: boolean }>('check');
    return r.ok ? r.body : null;
  } catch {
    return null;
  }
}

const CSS = `
#cr { position: fixed; top: 40px; right: 8px; bottom: 44px; width: 600px; max-width: calc(100vw - 16px); z-index: 15; background: var(--panel); border: 1px solid #b07ce0; display: flex; flex-direction: column; box-shadow: 0 6px 30px rgba(0,0,0,.6); }
#cr.hidden { display: none; }
#cr header { display: flex; align-items: center; gap: 6px; padding: 6px 8px; background: #2a2236; border-bottom: 1px solid #4a3a5e; }
#cr header b { color: #d2a8ff; letter-spacing: 1px; }
#cr header .tabs { display: flex; gap: 2px; margin-left: 8px; }
#cr header .tabs button { padding: 3px 8px; font-size: 12px; }
#cr header .tabs button.on { background: #b07ce0; border-color: #b07ce0; color: #160e20; }
#cr .x { margin-left: auto; }
#cr .body { overflow-y: auto; padding: 10px 12px; flex: 1; display: flex; flex-direction: column; gap: 12px; font-size: 12px; }
#cr h4 { margin: 4px 0 4px; color: #d2a8ff; font-size: 12px; text-transform: uppercase; letter-spacing: 1px; }
#cr table { border-collapse: collapse; width: 100%; }
#cr td { padding: 2px 6px 2px 0; vertical-align: top; border-bottom: 1px solid rgba(255,255,255,.05); }
#cr td.v { white-space: nowrap; color: var(--accent); text-align: right; padding-right: 10px; }
#cr td.n { color: var(--muted); font-size: 11px; }
#cr .row { display: flex; gap: 4px; flex-wrap: wrap; align-items: center; }
#cr .row > .lbl { min-width: 110px; color: var(--muted); }
#cr input[type=text], #cr input:not([type]) { font: inherit; background: var(--bg); color: var(--text); border: 1px solid var(--line); padding: 3px 5px; width: 90px; }
#cr input.wide { width: 220px; }
#cr button { padding: 3px 7px; font-size: 12px; }
#cr .warnbox { border: 1px solid var(--bad); padding: 6px 8px; color: #f2b4aa; }
#cr .okbox { border: 1px solid #b07ce0; padding: 6px 8px; color: #e2cdfa; }
#cr .leaf { padding: 4px 0; border-bottom: 1px solid rgba(255,255,255,.05); }
#cr .leaf .top { display: flex; gap: 6px; align-items: center; }
#cr .leaf .name { flex: 1; }
#cr .leaf code { color: var(--muted); font-size: 10px; }
#cr .leaf.changed .name { color: #d2a8ff; }
#cr .leaf.changed input { border-color: #b07ce0; }
#cr .leaf .help { color: var(--muted); font-size: 11px; margin-top: 2px; }
#cr details { margin-left: 4px; }
#cr details > summary { cursor: pointer; padding: 2px 0; color: var(--text); }
#cr details > summary .muted { font-size: 11px; }
#cr details > .kids { margin-left: 10px; border-left: 1px solid var(--line); padding-left: 8px; }
#cr .last { color: #e2cdfa; min-height: 1.2em; }
#cr .last.bad { color: var(--bad); }
#cr-open { border-color: #b07ce0 !important; color: #d2a8ff; }
.hub-creative { border-color: #b07ce0 !important; }
.hub-creative h2 { color: #d2a8ff !important; }
`;

/** What the creative panel needs from the game page. */
export interface CreativeHost {
  send(msg: { t: 'dev'; id: number; key: string; action: string; args?: Record<string, unknown> }): void;
  config(): GameConfig | null;
  grandConfig(): unknown;
  game(): GameInfo | null;
  toast(text: string): void;
}

type CTab = 'stats' | 'cheats' | 'world' | 'settings' | 'keys';
interface StatsData {
  village: StatSection[];
  world: StatSection[];
  creative: boolean;
  speed: number;
  dens: { id: number; kind: string; threat: number }[];
}

export class CreativePanel {
  private el: HTMLElement | null = null;
  private tab: CTab = 'stats';
  private who: { name: string; owner: boolean } | null = null;
  private nextId = 1;
  private pending = new Map<number, (m: Extract<ServerMessage, { t: 'devresult' }>) => void>();
  private stats: StatsData | null = null;
  private timer = 0;
  private scope: 'village' | 'world' = 'village';
  private search = '';
  private last = '';
  private lastBad = false;

  constructor(private host: CreativeHost) {}

  get enabled(): boolean {
    return this.who !== null;
  }

  /** Ask the server about this browser's key; show the panel button only if it says yes. */
  async init(): Promise<void> {
    this.who = await checkAdmin();
    if (!this.who) return;
    const style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);
    const btn = document.createElement('button');
    btn.id = 'cr-open';
    btn.textContent = 'Creative';
    btn.title = 'Your private testing tools (F9). Only people with a creative key see this.';
    btn.onclick = () => this.toggle();
    document.getElementById('menu')?.before(btn);
  }

  toggle(show?: boolean): void {
    if (!this.who) return;
    if (!this.el) this.build();
    const open = show ?? this.el!.classList.contains('hidden');
    this.el!.classList.toggle('hidden', !open);
    window.clearInterval(this.timer);
    if (open) {
      this.refresh();
      this.timer = window.setInterval(() => {
        if (this.tab === 'stats' || this.tab === 'world') this.refresh();
      }, 2000);
    }
  }

  get open(): boolean {
    return !!this.el && !this.el.classList.contains('hidden');
  }

  onResult(m: Extract<ServerMessage, { t: 'devresult' }>): void {
    const cb = this.pending.get(m.id);
    this.pending.delete(m.id);
    cb?.(m);
  }

  /** New settings arrived (someone changed one): redraw the settings view. */
  onConfig(): void {
    if (this.open && this.tab === 'settings' && !(document.activeElement instanceof HTMLInputElement && this.el!.contains(document.activeElement))) this.render();
  }

  private dev(action: string, args: Record<string, unknown> = {}, then?: (m: Extract<ServerMessage, { t: 'devresult' }>) => void): void {
    const key = adminKey();
    if (!key) return;
    const id = this.nextId++;
    this.pending.set(id, (m) => {
      if (action !== 'stats') {
        this.last = m.ok ? (m.message ?? 'Done.') : (m.error ?? 'That did not work.');
        this.lastBad = !m.ok;
        const l = this.el?.querySelector('.last');
        if (l) {
          l.textContent = this.last;
          l.classList.toggle('bad', this.lastBad);
        }
        if (m.ok) this.refresh();
      }
      then?.(m);
    });
    this.host.send({ t: 'dev', id, key, action, args });
  }

  private refresh(): void {
    this.dev('stats', {}, (m) => {
      if (!m.ok) return;
      this.stats = m.data as StatsData;
      if (this.tab === 'stats' || this.tab === 'world') this.renderBodyKeepScroll();
    });
  }

  private build(): void {
    const el = document.createElement('div');
    el.id = 'cr';
    el.className = 'hidden';
    document.body.appendChild(el);
    this.el = el;
    el.addEventListener('click', (e) => this.click(e));
    el.addEventListener('change', (e) => this.change(e));
    el.addEventListener('keydown', (e) => {
      if (e.key === 'F9') return; // let the page toggle the panel
      // Typing in the panel must not trigger the game's keys; buttons may.
      if (!(e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement)) return;
      e.stopPropagation();
      const t = e.target as HTMLInputElement;
      if (e.key === 'Enter' && t.dataset.set !== undefined) t.blur();
      if (e.key === 'Escape') this.toggle(false);
    });
    el.addEventListener('input', (e) => {
      const t = e.target as HTMLInputElement;
      if (t.id === 'cr-search') {
        this.search = t.value;
        const list = this.el!.querySelector('#cr-tree');
        if (list) list.innerHTML = this.treeHtml();
      }
    });
    el.addEventListener('toggle', (e) => this.expand(e.target as HTMLElement), true);
    this.render();
  }

  private render(): void {
    if (!this.el) return;
    const tabs: [CTab, string][] = [
      ['stats', 'Stats'],
      ['cheats', 'Cheats'],
      ['world', 'World map'],
      ['settings', 'Settings'],
      ...(this.who?.owner ? ([['keys', 'Keys']] as [CTab, string][]) : []),
    ];
    this.el.innerHTML = `<header><b>CREATIVE</b><span class="muted small">${esc(this.who?.name ?? '')}</span><div class="tabs">${tabs.map(([id, t]) => `<button data-tab="${id}" class="${id === this.tab ? 'on' : ''}">${t}</button>`).join('')}</div><button class="x" data-close="1" title="Close (F9)">×</button></header><div class="body">${this.bodyHtml()}</div>`;
    if (this.tab === 'keys') void this.loadKeys();
  }

  private renderBodyKeepScroll(): void {
    const body = this.el?.querySelector('.body');
    if (!body) return;
    // Don't redraw under someone typing.
    if (document.activeElement instanceof HTMLInputElement && body.contains(document.activeElement)) return;
    if (document.activeElement instanceof HTMLSelectElement && body.contains(document.activeElement)) return;
    const top = body.scrollTop;
    body.innerHTML = this.bodyHtml();
    body.scrollTop = top;
  }

  private bodyHtml(): string {
    const game = this.host.game();
    const warn = game?.creative ? '' : `<div class="warnbox">This is a normal game: changes here affect everyone playing it, and stay in its save. To try things safely, make a creative world in the launcher.</div>`;
    const last = `<div class="last${this.lastBad ? ' bad' : ''}">${esc(this.last)}</div>`;
    switch (this.tab) {
      case 'stats':
        return `${warn}${this.sections(this.stats?.village)}`;
      case 'cheats':
        return `${warn}${last}${this.cheatsHtml()}`;
      case 'world':
        return `${warn}${last}${this.worldHtml()}${this.sections(this.stats?.world)}`;
      case 'settings':
        return `${warn}${last}${this.settingsHtml()}`;
      case 'keys':
        return `<div class="okbox">A key lets someone use creative mode in every game on this server: see all numbers, cheat, change settings and make creative worlds. Give one only to people you trust; you can take it back any time. They open the link once and their browser remembers it.</div><div class="row"><input id="cr-keyname" class="wide" placeholder="Whose key? (a name)" maxlength="32" /><button data-addkey="1">Make a key</button></div><div id="cr-newkey"></div><div id="cr-keys" class="muted">Loading...</div>`;
    }
  }

  private sections(list: StatSection[] | undefined): string {
    if (!list) return '<div class="muted">Loading...</div>';
    return list
      .map((s) => `<div><h4>${esc(s.title)}</h4><table>${s.rows.map((r) => `<tr><td>${esc(r.label)}</td><td class="v">${esc(r.value)}</td><td class="n">${esc(r.note ?? '')}</td></tr>`).join('')}</table></div>`)
      .join('');
  }

  private cheatsHtml(): string {
    const c = this.host.config();
    if (!c) return '';
    const res = Object.entries(c.resources);
    const speeds = [0, 1, 2, 4, 8, 16, 32, 64, 128];
    const now = this.stats?.speed;
    return `
    <div><h4>Time</h4>
      <div class="row"><span class="lbl">Speed</span>${speeds.map((s) => `<button data-a="speed" data-speed="${s}" class="${now === s ? 'on' : ''}">${s === 0 ? 'Pause' : `${s}x`}</button>`).join('')}</div>
      <div class="row"><span class="lbl">Skip ahead</span>${[1, 7, 30, 90].map((d) => `<button data-a="skipDays" data-days="${d}">${d} day${d > 1 ? 's' : ''}</button>`).join('')}<span class="muted small">(the whole game runs; long skips take a few seconds)</span></div>
    </div>
    <div><h4>Goods</h4>
      <div class="row"><span class="lbl">Give</span><select id="cr-res"><option value="all">every good</option>${res.map(([id, r]) => `<option value="${id}">${esc(r.name)}</option>`).join('')}</select>${[10, 100, 1000, -100].map((n) => `<button data-a="give" data-amount="${n}">${n > 0 ? '+' : ''}${n}</button>`).join('')}</div>
      <div class="row"><span class="lbl"></span><button data-a="fill">Fill every store to its limit</button></div>
    </div>
    <div><h4>People</h4>
      <div class="row"><span class="lbl">Villagers</span>${[1, 5, 20].map((n) => `<button data-a="villagers" data-count="${n}">+${n}</button>`).join('')}</div>
      <div class="row"><span class="lbl">Soldiers</span>${[1, 5, 20].map((n) => `<button data-a="soldiers" data-count="${n}">+${n}</button>`).join('')}<span class="muted small">skill</span><input id="cr-skill" value="50" /></div>
      <div class="row"><span class="lbl">Everyone</span><button data-a="skill" data-skill="100">Skill 100</button><button data-a="skill" data-skill="0">Skill 0</button><button data-a="heal">Heal all</button></div>
      <div class="row"><span class="lbl">Unrest</span>${[0, 30, 60, 100].map((n) => `<button data-a="unrest" data-value="${n}">${n}</button>`).join('')}</div>
    </div>
    <div><h4>Town</h4>
      <div class="row"><span class="lbl">Town hall</span>${c.growth.hall.map((h, i) => `<button data-a="hall" data-level="${i + 1}" title="${esc(h.name)}">${i + 1}</button>`).join('')}</div>
      <div class="row"><span class="lbl">Research</span><select id="cr-study">${Object.entries(c.growth.research).map(([id, r]) => `<option value="${id}">${esc(r.name)}</option>`).join('')}</select><button data-a="research" data-from="cr-study">Learn</button><button data-a="research" data-id="all">Learn all</button></div>
      <div class="row"><span class="lbl">Building</span><button data-a="finishBuilds">Finish all construction</button><button data-a="unlockAll">Unlock everything</button></div>
      <div class="row"><span class="lbl">Neighbours</span><button data-a="addNeighbour">Add a computer village</button></div>
    </div>
    <div><h4>Monsters</h4>
      <div class="row"><span class="lbl">Raid now</span><select id="cr-den">${(this.stats?.dens ?? []).map((d) => `<option value="${d.id}">${esc(c.monsters.kinds[d.kind]?.name ?? d.kind)} (threat ${d.threat})</option>`).join('')}</select><span class="muted small">threat</span><input id="cr-threat" placeholder="as is" /><button data-a="raid">Send raid</button></div>
      <div class="row"><span class="lbl">All dens</span>${[0, 10, 30, 80].map((n) => `<button data-a="threat" data-threat="${n}">threat ${n}</button>`).join('')}<button data-a="clearMonsters">Remove monsters</button><button data-a="revealDens">Reveal all dens</button></div>
    </div>
    <div><h4>Events</h4>
      <div class="row"><span class="lbl">Open event</span><select id="cr-event">${Object.entries(c.events.list)
        .sort((a, b) => a[1].title.localeCompare(b[1].title))
        .map(([id, e]) => `<option value="${id}">${esc(e.title)}</option>`)
        .join('')}</select><button data-a="event" data-from="cr-event">Open</button></div>
      <div class="row"><span class="lbl">Story flag</span><input id="cr-flag" class="wide" placeholder="flag name, e.g. hall_clock" /><button data-a="flag" data-from="cr-flag">Set</button><button data-a="flag" data-from="cr-flag" data-remove="1">Remove</button></div>
    </div>`;
  }

  private worldHtml(): string {
    const g = this.host.grandConfig() as { ages?: { name: string }[]; events?: Record<string, { title?: string }> } | null;
    return `
    <div><h4>You</h4>
      <div class="row"><span class="lbl">Gold</span><input id="cr-gold" value="1000" /><button data-a="gold" data-from="cr-gold" data-key="value">Set</button></div>
      <div class="row"><span class="lbl">Prestige</span><input id="cr-prestige" value="200" /><button data-a="prestige" data-from="cr-prestige" data-key="value">Set</button></div>
      <div class="row"><span class="lbl">Favour</span><input id="cr-favour" value="80" /><button data-a="favour" data-from="cr-favour" data-key="value">Set</button><span class="muted small">-100 to 100</span></div>
      <div class="row"><span class="lbl">Rank</span><button data-a="rankUp">Next rank up</button><span class="muted small">(the last step makes you ruler)</span></div>
    </div>
    <div><h4>Your realm and the world</h4>
      <div class="row"><span class="lbl">Treasury</span><input id="cr-treasury" value="2000" /><button data-a="treasury" data-from="cr-treasury" data-key="value">Set</button><button data-a="peace">End all its wars</button></div>
      <div class="row"><span class="lbl">Age</span>${(g?.ages ?? []).map((a, i) => `<button data-a="age" data-value="${i}">${esc(a.name)}</button>`).join('')}</div>
      <div class="row"><span class="lbl">World event</span><select id="cr-gevent">${Object.entries(g?.events ?? {})
        .map(([id, e]) => `<option value="${id}">${esc(e.title ?? id)}</option>`)
        .join('')}</select><button data-a="worldEvent" data-from="cr-gevent">Fire</button></div>
      <div class="row"><span class="lbl">Run ahead</span>${[1, 5, 10, 25].map((y) => `<button data-a="runYears" data-years="${y}">${y} year${y > 1 ? 's' : ''}</button>`).join('')}<span class="muted small">(world map only; the village waits)</span></div>
    </div>`;
  }

  // ---- Settings ----

  private cfg(): Record<string, unknown> {
    return ((this.scope === 'world' ? this.host.grandConfig() : this.host.config()) ?? {}) as Record<string, unknown>;
  }
  private normal = { village: defaultConfig() as unknown as Record<string, unknown>, world: defaultGrandConfig() as unknown as Record<string, unknown> };

  private settingsHtml(): string {
    const changed = [...this.changes('village'), ...this.changes('world')];
    return `
    <div class="okbox">Every number the game runs on. Change one and it takes effect at once, for everyone in this game, and is kept in its save. Purple = changed from normal. Press Enter to apply.</div>
    ${
      changed.length
        ? `<div><h4>Changed (${changed.length})</h4>${changed.map((c) => `<div class="row"><code>${c.scope === 'world' ? 'world: ' : ''}${esc(c.path)}</code> = <b>${esc(JSON.stringify(c.value))}</b> <span class="muted">(normal ${esc(JSON.stringify(c.normal))})</span><button data-reset="${esc(c.path)}" data-scope="${c.scope}">Reset</button></div>`).join('')}<div class="row"><button data-resetall="village">Reset all village settings</button><button data-resetall="world">Reset all world map settings</button></div></div>`
        : ''
    }
    <div class="row"><button data-scope-to="village" class="${this.scope === 'village' ? 'on' : ''}">Village</button><button data-scope-to="world" class="${this.scope === 'world' ? 'on' : ''}">World map</button><input id="cr-search" class="wide" placeholder="Search settings (name or help)" value="${esc(this.search)}" /></div>
    <div id="cr-tree">${this.treeHtml()}</div>`;
  }

  private changes(scope: 'village' | 'world'): { scope: 'village' | 'world'; path: string; value: unknown; normal: unknown }[] {
    const out: { scope: 'village' | 'world'; path: string; value: unknown; normal: unknown }[] = [];
    const live = (scope === 'world' ? this.host.grandConfig() : this.host.config()) as unknown;
    const walk = (a: unknown, b: unknown, path: string) => {
      if (out.length > 200) return;
      if (a && b && typeof a === 'object' && typeof b === 'object' && !isLeaf(a)) {
        for (const k of Object.keys(a as object)) walk((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], path ? `${path}.${k}` : k);
        return;
      }
      if (JSON.stringify(a) !== JSON.stringify(b)) out.push({ scope, path, value: a, normal: b });
    };
    if (live) walk(live, this.normal[scope], '');
    return out;
  }

  private docs() {
    return this.scope === 'world' ? { docs: WORLD_DOCS, lists: new Set(WORLD_LISTS) } : { docs: VILLAGE_DOCS, lists: new Set(VILLAGE_LISTS) };
  }

  private treeHtml(): string {
    const root = this.cfg();
    const q = this.search.trim().toLowerCase();
    if (q.length >= 2) {
      // Search: every matching setting, flat.
      const hits: string[] = [];
      const walk = (node: unknown, path: string, tp: string) => {
        if (hits.length >= 150) return;
        if (isLeaf(node)) {
          const help = this.help(path, tp);
          if (path.toLowerCase().includes(q) || help.toLowerCase().includes(q)) hits.push(this.leafHtml(path, tp, node));
          return;
        }
        for (const [k, v] of Object.entries(node as object)) walk(v, path ? `${path}.${k}` : k, this.childType(tp, k));
      };
      walk(root, '', '');
      return hits.length ? hits.join('') + (hits.length >= 150 ? '<div class="muted">First 150 shown: search for something narrower.</div>' : '') : '<div class="muted">Nothing matches.</div>';
    }
    return this.kidsHtml(root, '', '');
  }

  private childType(tp: string, key: string): string {
    const { lists } = this.docs();
    return lists.has(tp) ? `${tp}.*` : tp ? `${tp}.${key}` : key;
  }

  private kidsHtml(node: unknown, path: string, tp: string): string {
    return Object.entries(node as object)
      .map(([k, v]) => {
        const p = path ? `${path}.${k}` : k;
        const t = this.childType(tp, k);
        if (isLeaf(v)) return this.leafHtml(p, t, v);
        const n = countLeaves(v);
        const help = this.help(p, t);
        const label = (v as { name?: unknown }).name ? `${k} <span class="muted">(${esc((v as { name: unknown }).name)})</span>` : esc(k);
        return `<details data-path="${esc(p)}" data-tp="${esc(t)}"><summary>${label} <span class="muted">${n} setting${n === 1 ? '' : 's'}${help ? ` · ${esc(help.slice(0, 90))}${help.length > 90 ? '...' : ''}` : ''}</span></summary><div class="kids"></div></details>`;
      })
      .join('');
  }

  private expand(d: HTMLElement): void {
    if (!(d instanceof HTMLDetailsElement) || !d.open || !d.dataset.path) return;
    const kids = d.querySelector(':scope > .kids');
    if (!kids || kids.childElementCount) return;
    const node = d.dataset.path.split('.').reduce<unknown>((n, k) => (n as Record<string, unknown>)?.[k], this.cfg());
    kids.innerHTML = this.kidsHtml(node, d.dataset.path, d.dataset.tp ?? '');
  }

  private help(path: string, tp: string): string {
    const { docs } = this.docs();
    return docs[path] ?? docs[tp] ?? '';
  }

  private leafHtml(path: string, tp: string, value: unknown): string {
    const normal = path.split('.').reduce<unknown>((n, k) => (n as Record<string, unknown>)?.[k], this.normal[this.scope]);
    const changed = JSON.stringify(value) !== JSON.stringify(normal);
    const name = path.split('.').pop()!;
    const help = this.help(path, tp);
    const used = USED_IN[name] && USED_IN[name].length <= 5 ? USED_IN[name] : undefined;
    const input =
      typeof value === 'boolean'
        ? `<input type="checkbox" data-set="${esc(path)}"${value ? ' checked' : ''} />`
        : `<input data-set="${esc(path)}" value="${esc(Array.isArray(value) ? value.join(', ') : value)}" class="${typeof value === 'string' || Array.isArray(value) ? 'wide' : ''}" />`;
    return `<div class="leaf${changed ? ' changed' : ''}"><div class="top"><span class="name">${esc(words(name))} <code>${esc(path)}</code></span>${input}${changed ? `<button data-reset="${esc(path)}" data-scope="${this.scope}" title="Back to ${esc(JSON.stringify(normal))}">Reset</button>` : ''}</div><div class="help">${esc(help || 'No description yet.')}${used ? ` <i>Used by: ${esc(used.join(', '))}.</i>` : ''}${changed ? ` Normal: ${esc(JSON.stringify(normal))}.` : ''}</div></div>`;
  }

  // ---- Keys ----

  private async loadKeys(): Promise<void> {
    try {
      const r = await api<{ name: string; owner: boolean; prefix: string; created: string }[]>('keys');
      const box = this.el?.querySelector('#cr-keys');
      if (!box || !r.ok) return;
      box.innerHTML = `<h4>Keys</h4><table>${r.body.map((k) => `<tr><td>${esc(k.name)}${k.owner ? ' (you, the owner)' : ''}</td><td class="n">${esc(k.prefix)}... made ${esc(k.created.slice(0, 10))}</td><td>${k.owner ? '' : `<button data-delkey="${esc(k.name)}" data-prefix="${esc(k.prefix)}">Take back</button>`}</td></tr>`).join('')}</table>`;
    } catch {
      // the server will say so on the next try
    }
  }

  // ---- Clicks ----

  private click(e: Event): void {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!b) return;
    const d = b.dataset;
    if (d.close) return this.toggle(false);
    if (d.tab) {
      this.tab = d.tab as CTab;
      this.render();
      if (this.tab !== 'settings') this.refresh();
      return;
    }
    if (d.scopeTo) {
      this.scope = d.scopeTo as 'village' | 'world';
      this.render();
      return;
    }
    if (d.reset !== undefined) return this.dev('resetConfig', { scope: d.scope, path: d.reset }, () => this.render());
    if (d.resetall) return this.dev('resetConfig', { scope: d.resetall }, () => this.render());
    if (d.addkey) return void this.addKey();
    if (d.delkey) {
      void api('keys', { action: 'remove', name: d.delkey, prefix: d.prefix }).then(() => this.loadKeys());
      return;
    }
    if (!d.a) return;
    const val = (id: string) => (this.el!.querySelector<HTMLInputElement | HTMLSelectElement>(`#${id}`)?.value ?? '').trim();
    const args: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(d)) if (k !== 'a' && k !== 'from' && k !== 'key') args[k] = v;
    if (d.from) args[d.key ?? (d.a === 'flag' || d.a === 'event' || d.a === 'worldEvent' || d.a === 'research' ? 'id' : 'value')] = val(d.from);
    if (d.a === 'give') args.resource = val('cr-res');
    if (d.a === 'soldiers') args.skill = val('cr-skill') || 0;
    if (d.a === 'raid') {
      args.denId = val('cr-den');
      if (val('cr-threat')) args.threat = val('cr-threat');
    }
    if (d.remove) args.remove = true;
    if (d.a === 'skipDays' && Number(d.days) >= 30) {
      this.last = `Skipping ${d.days} days...`;
      const l = this.el?.querySelector('.last');
      if (l) l.textContent = this.last;
    }
    this.dev(d.a, args, () => {
      if (this.tab === 'cheats' && d.a === 'speed') this.renderBodyKeepScroll();
    });
  }

  private change(e: Event): void {
    const t = e.target as HTMLInputElement;
    if (t.dataset.set === undefined) return;
    const value = t.type === 'checkbox' ? t.checked : t.value;
    this.dev('setConfig', { scope: this.scope, path: t.dataset.set, value }, (m) => {
      if (!m.ok) this.host.toast(m.error ?? 'Not changed.');
    });
  }

  private async addKey(): Promise<void> {
    const name = (this.el!.querySelector<HTMLInputElement>('#cr-keyname')?.value ?? '').trim();
    const out = this.el!.querySelector('#cr-newkey')!;
    if (!name) {
      out.textContent = 'Type whose key it is first.';
      return;
    }
    const r = await api<{ key?: string; error?: string }>('keys', { action: 'add', name });
    if (!r.ok || !r.body.key) {
      out.textContent = r.body.error ?? 'The server said no.';
      return;
    }
    const link = `${location.origin}/?admin=${r.body.key}`;
    out.innerHTML = `<div class="okbox">Key for ${esc(name)}. Send them this link (it is shown only now): <input class="wide" style="width:100%" readonly value="${esc(link)}" onclick="this.select()" /> For friends outside your home network, use the online address (PLAY-ONLINE.bat) instead of this one, with the same <code>?admin=...</code> ending.</div>`;
    void this.loadKeys();
  }
}

/** A single value (number, text, yes/no, or a list of numbers), not a group. */
function isLeaf(v: unknown): boolean {
  return v === null || typeof v !== 'object' || (Array.isArray(v) && v.every((x) => typeof x !== 'object'));
}
function countLeaves(v: unknown): number {
  if (isLeaf(v)) return 1;
  return Object.values(v as object).reduce((s: number, x) => s + countLeaves(x), 0);
}
/** "daysPerBirth" -> "days per birth". */
function words(k: string): string {
  return k.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
}

// ---- Launcher section (only with an accepted key) ----

export async function creativeHub(before: HTMLElement, go: (id: string) => void): Promise<void> {
  const who = await checkAdmin();
  if (!who) return;
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  const card = document.createElement('section');
  card.className = 'hub-card hub-creative';
  card.style.marginTop = '16px';
  card.innerHTML = `<h2>Creative</h2><div class="muted small">Your private testing worlds. Only people with a creative key see this section (signed in as ${esc(who.name)}). Inside any game, the Creative button or F9 opens the tools: every stat, cheats, time skips and every setting.</div><div class="row" style="display:flex;gap:6px;margin:8px 0"><input id="cr-wname" maxlength="32" placeholder="World name" /><button id="cr-new" class="on">New creative world</button></div><div id="cr-worlds" class="muted small">Looking...</div><div id="cr-herr" class="error"></div>`;
  before.after(card);
  const list = async () => {
    const r = await api<GameInfo[]>('games');
    const box = card.querySelector('#cr-worlds')!;
    box.innerHTML = r.ok && r.body.length ? r.body.map((g) => `<div class="hub-game"><span><b>${esc(g.name)}</b> <span class="muted small">day ${g.day}, ${g.players} in it</span></span><span><button data-crgo="${esc(g.id)}" class="on">Open</button> <button data-crdel="${esc(g.id)}" class="small" title="Delete this creative world">Delete</button></span></div>`).join('') : 'No creative worlds yet.';
  };
  void list();
  card.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!b) return;
    if (b.id === 'cr-new') {
      void api<GameInfo & { error?: string }>('newgame', { name: (card.querySelector<HTMLInputElement>('#cr-wname')?.value ?? '').trim() }).then((r) => {
        if (!r.ok) card.querySelector('#cr-herr')!.textContent = r.body.error ?? 'Could not make a world.';
        else go(r.body.id);
      });
    } else if (b.dataset.crgo) go(b.dataset.crgo);
    else if (b.dataset.crdel) {
      if (b.textContent !== 'Sure?') {
        b.textContent = 'Sure?';
        return;
      }
      void api('deletegame', { id: b.dataset.crdel }).then(() => list());
    }
  });
}
