// Side-panel tabs, new-log alerts, first-use hints, and the Log tab.
import { type Tab, TAB_INFO, tabForLog, TABS } from '../ui';
import { type LogEntry, type Realm } from '@game/shared';
import { cueFor, play } from '../sound';
import { TILE } from '../render';
import { S } from './state';
import { pxIcon } from '../pixelui/icons';
import { $, cam, canvas, freshBuild, lit, store } from './core';
import { myRealm } from '../main';
import { escapeHtml, toast, updateHud } from './hud';

// ---- Tabs ----
export function tabControls() {
  const el = $('tabs');
  el.innerHTML = TABS.map((t) => `<button data-tab="${t}" title="${TAB_INFO[t].help}"><span class="ic">${pxIcon(t)}</span>${TAB_INFO[t].label}<span class="badge" id="badge-${t}"></span></button>`).join('');
  el.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-tab]');
    if (b) openTab(b.dataset.tab as Tab);
  });
  const saved = store?.getItem('untitled-tab') as Tab | null;
  openTab(saved && TABS.includes(saved) ? saved : 'build');
}
export function openTab(t: Tab) {
  const mine = myRealm();
  if (t === 'security' && mine && !mine.unlocked.includes('job:guard')) {
    toast('Soldiers open when you build a Watchtower (Build tab, Defence).');
    return;
  }
  S.tab = t;
  store?.setItem('untitled-tab', t);
  lit.delete(t);
  for (const b of document.querySelectorAll<HTMLButtonElement>('#tabs button')) b.classList.toggle('on', b.dataset.tab === t);
  for (const p of document.querySelectorAll<HTMLElement>('.pane')) p.classList.toggle('on', p.id === `pane-${t}`);
  // Force a fresh draw of the tab's contents.
  S.peopleKey = '';
  S.securityKey = '';
  S.townKey = '';
  S.buildKey = '';
  lastLogKey = '';
  S.eventKey = '';
  showHints();
  updateHud();
}
export function renderTabs(realm: Realm) {
  const events = realm.events.length;
  for (const t of TABS) {
    const b = document.querySelector<HTMLButtonElement>(`#tabs button[data-tab="${t}"]`);
    const badge = document.getElementById(`badge-${t}`);
    if (!b || !badge) continue;
    let on = lit.has(t) && t !== S.tab;
    b.classList.toggle('goalhint', S.goalTab === t && t !== S.tab);
    let text = '';
    let danger = false;
    if (t === 'events' && events > 0) {
      on = true;
      text = String(events);
    }
    if (t === 'security' && (S.snap!.monsters.some((m) => m.realmId === realm.id) || (S.snap!.battles ?? []).some((b) => b.kind === 'raid' && b.realmId === realm.id))) {
      on = true;
      danger = true;
      text = '!';
    }
    if (t === 'security') {
      const open = realm.unlocked.includes('job:guard');
      b.style.display = open ? '' : 'none';
      if (!open && S.tab === 'security') setTimeout(() => openTab('build'), 0);
    }
    b.classList.toggle('lit', on);
    badge.textContent = text;
    badge.classList.toggle('danger', danger);
  }
}
// ---- New log lines: tab highlights and alerts on the map ----
export function newLogLines() {
  if (!S.snap || !S.welcome) return;
  const fresh = S.snap.log.filter((e) => e.id > S.seenLogId && (e.realmId === S.welcome!.realmId || e.realmId === null));
  if (fresh.length === 0) return;
  S.seenLogId = Math.max(S.seenLogId, ...fresh.map((e) => e.id));
  for (const e of fresh) {
    if (e.realmId === S.welcome.realmId) {
      const cue = cueFor(e.type, e.message);
      if (cue) play(cue);
    }
    const t = tabForLog(e);
    if (t && t !== S.tab) lit.add(t);
    if (e.type === 'unlock') {
      const m = /^New: (.+) now available/.exec(e.message);
      const type = m && Object.entries(S.config!.buildings).find(([, d]) => d.name === m[1])?.[0];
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
export function locate(x: number, y: number, denId?: number) {
  cam.x = x * TILE + 8 - canvas.width / 2 / cam.zoom;
  cam.y = y * TILE + 8 - canvas.height / 2 / cam.zoom;
  S.flash = { x, y, until: performance.now() + 1500 };
  if (denId !== undefined && S.snap?.dens.some((d) => d.id === denId && d.discoveredBy.includes(S.welcome!.realmId))) {
    S.sel = { kind: 'den', id: denId };
    if (S.tab !== 'security') openTab('security');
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
// ---- Log tab ----
let lastLogKey = '';
export function renderLog() {
  if (!S.snap || !S.config || !S.welcome) return;
  const mine = S.snap.log.filter((e) => e.realmId === S.welcome!.realmId || e.realmId === null);
  const key = `${mine.length}:${mine[mine.length - 1]?.id ?? 0}`;
  if (key === lastLogKey) return;
  lastLogKey = key;
  const cls: Record<string, string> = { death: 'bad', starvation: 'bad', blocked: 'bad', raid: 'bad', shortage: 'warn', idle: 'warn', unrest: 'warn', sickness: 'warn', den: 'warn', event: 'warn', birth: 'good', built: 'good', unlock: 'good', squad: 'warn' };
  const ticksPerDay = S.config.time.ticksPerDay;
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
