// Click a number in the top bar to see where it comes from: resources show what was made and used,
// unrest shows what raises and what lowers it.
import type { Realm } from '@game/shared';
import { dailyFoodNeed, storageCap, storedNourishment, unrestMultiplier, type World } from '@game/sim';
import { S } from './state';
import { $ } from './core';
import { myRealm, worldView } from '../main';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const fmt = (n: number) => (Math.abs(n) < 10 ? n.toFixed(1) : String(Math.round(n)));
const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${fmt(Math.abs(n))}`;

let open: string | null = null;

/** Hints on how to lower each cause of unrest. */
const UNREST_HINT: Record<string, string> = {
  tax: 'Lower the tax in the People tab.',
  rations: 'Bigger rations in the People tab.',
  workHours: 'Shorter work hours in the People tab.',
  hunger: 'Get more food into the store.',
  variety: 'Grow or buy more kinds of food.',
  housing: 'Build more Houses.',
  cold: 'Keep wood for the winter.',
  debt: 'Sell goods at a Market to clear the debt.',
  sickness: 'Build a healer; keep people fed and warm.',
  events: 'Fades with time; festivals help.',
  flags: 'Ongoing trouble from events; it ends on its own.',
  strangers: 'Fades as the peoples get used to each other.',
  comforts: 'Build Taverns, monuments and gardens.',
};

function row(label: string, value: number, hint = '', invert = false): string {
  const good = invert ? value < 0 : value > 0;
  return `<div class="srow" title="${esc(hint)}"><span>${esc(label)}</span><b class="${good ? 'up' : 'down'}">${signed(value)}</b></div>`;
}

/** Flow rows for some resources: what came in and what went out in the last full day. */
function flowHtml(realm: Realm, ids: string[]): string {
  const flows = realm.lastDayFlow ?? {};
  const sums: Record<string, number> = {};
  for (const r of ids) for (const [cause, v] of Object.entries(flows[r] ?? {})) sums[cause] = (sums[cause] ?? 0) + v;
  const net = ids.reduce((s, r) => s + (realm.lastDayChange?.[r] ?? 0), 0);
  const known = Object.values(sums).reduce((s, v) => s + v, 0);
  const other = net - known;
  if (Math.abs(other) >= 0.5) sums['Other (events, loot, gifts, builders)'] = other;
  const entries = Object.entries(sums).filter(([, v]) => Math.abs(v) >= 0.05);
  const inn = entries.filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const out = entries.filter(([, v]) => v < 0).sort((a, b) => a[1] - b[1]);
  if (!realm.lastDayChange) return '<div class="muted small">Check back after the first full day.</div>';
  return (
    `<div class="small muted">Coming in (last full day)</div>${inn.map(([k, v]) => row(k, v)).join('') || '<div class="muted small">Nothing.</div>'}` +
    `<div class="small muted">Going out</div>${out.map(([k, v]) => row(k, v)).join('') || '<div class="muted small">Nothing.</div>'}` +
    `<div class="srow total"><span>Net change per day</span><b class="${net >= 0 ? 'up' : 'down'}">${signed(net)}</b></div>`
  );
}

function body(world: World, realm: Realm, what: string): { title: string; html: string } {
  const cfg = S.config!;
  if (what === 'unrest') {
    const u = Math.round(realm.unrest);
    const parts = Object.entries(realm.unrestParts).filter(([, v]) => Math.abs(v) >= 0.5);
    const target = Math.max(0, Math.min(100, parts.reduce((s, [, v]) => s + v, 0)));
    const up = parts.filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
    const down = parts.filter(([, v]) => v < 0).sort((a, b) => a[1] - b[1]);
    const slow = Math.round((1 - unrestMultiplier(world, realm)) * 100);
    const line = ([k, v]: [string, number]) => row(cfg.unrest.labels[k] ?? k, v, UNREST_HINT[k] ?? '', true) + (UNREST_HINT[k] && v > 0 ? `<div class="hint">${esc(UNREST_HINT[k]!)}</div>` : '');
    return {
      title: `Unrest ${u} / 100`,
      html:
        `<div class="small muted">Moving toward ${Math.round(target)}. ${slow > 0 ? `Work is ${slow}% slower. ` : `From ${cfg.unrest.penaltyFrom} work slows. `}Strikes from ${cfg.unrest.strikeAt}, people leave from ${cfg.unrest.desertAt}.</div>` +
        `<div class="small muted">Makes it worse</div>${up.map(line).join('') || '<div class="muted small">Nothing.</div>'}` +
        `<div class="small muted">Calms people</div>${down.map(line).join('') || '<div class="muted small">Nothing yet.</div>'}`,
    };
  }
  if (what === 'food') {
    const foods = Object.keys(cfg.resources).filter((r) => (cfg.resources[r]!.nourishment ?? 0) > 0);
    const need = dailyFoodNeed(world, S.snap!.villagers.filter((v) => v.realmId === realm.id).length, realm);
    const stored = storedNourishment(world, realm);
    const stock = foods
      .filter((r) => (realm.stock[r] ?? 0) >= 0.5)
      .map((r) => `<div class="srow"><span>${esc(cfg.resources[r]!.name)}</span><b>${Math.floor(realm.stock[r] ?? 0)} / ${fmt(storageCap(world, realm.id, r))}</b></div>`)
      .join('');
    return {
      title: 'Food',
      html: `<div class="small muted">${Math.round(stored)} meals in store, ${Math.round(need)} eaten a day: about ${need > 0 ? (stored / need).toFixed(1) : '∞'} days.</div>${stock}${flowHtml(realm, foods)}`,
    };
  }
  if (what === 'pop') {
    const people = S.snap!.villagers.filter((v) => v.realmId === realm.id);
    return { title: `People ${people.length}`, html: `<div class="small muted">Open the People tab (P) for jobs, skills and the idle pool.</div>` };
  }
  const name = cfg.resources[what]?.name ?? what;
  const cap = storageCap(world, realm.id, what);
  const have = Math.floor(realm.stock[what] ?? 0);
  const capText = cap === Infinity ? '' : ` / ${Math.round(cap)}`;
  const note = what === 'coin' ? ((realm.stock.coin ?? 0) < 0 ? '<div class="small bad">In debt: work is slower. The lowest the treasury can usefully go is 0.</div>' : '<div class="small muted">Minimum: 0. Below it you are in debt.</div>') : cap !== Infinity ? `<div class="small muted">Minimum: 0. Storage holds up to ${Math.round(cap)}; anything beyond is wasted and its workers wait.</div>` : '';
  return { title: `${name} ${have}${capText}`, html: note + flowHtml(realm, [what]) };
}

function render() {
  const realm = myRealm();
  const world = worldView();
  const m = $('modal');
  if (!open || !realm || !world || !S.config) return;
  const { title, html } = body(world, realm, open);
  m.innerHTML = `<div class="box statbox"><div class="head"><b>${esc(title)}</b><button id="stat-close">✕</button></div>${html}</div>`;
  m.classList.remove('hidden');
  $('stat-close').onclick = closeStatInfo;
}
export function closeStatInfo() {
  if (!open) return;
  open = null;
  $('modal').classList.add('hidden');
}
/** Refresh the open breakdown (called with the HUD). */
export function refreshStatInfo() {
  if (open) render();
}
for (const [id, what] of [['woodstat', 'wood'], ['stonestat', 'stone'], ['coinstat', 'coin'], ['foodstat', 'food'], ['unreststat', 'unrest'], ['popstat', 'pop']] as const) {
  const el = $(id);
  el.style.cursor = 'pointer';
  el.addEventListener('click', () => {
    open = open === what ? null : what;
    if (open) render();
    else $('modal').classList.add('hidden');
  });
}
$('modal').addEventListener('click', (e) => {
  if (open && e.target === $('modal')) closeStatInfo();
});
