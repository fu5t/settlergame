// Economy tab: goods list and caravans.
import { fleetOf, storageCap, tradeRepOf, tradeTierOf, type World } from '@game/sim';
import { openTrade } from './tradePopup';
import { type Realm } from '@game/shared';
import { S } from './state';
import { escapeHtml } from './hud';
import { $ } from './core';

// ---- Economy tab ----
export function renderGoods(world: World, realm: Realm) {
  const rows = Object.entries(S.config!.resources)
    .filter(([r]) => (realm.stock[r] ?? 0) >= 0.5 || realm.lastDayChange?.[r] || ['grain', 'wood', 'stone', 'tools', 'coin'].includes(r))
    .map(([r, def]) => {
      const amount = realm.stock[r] ?? 0;
      const cap = r === 'coin' ? Infinity : storageCap(world, realm.id, r);
      const d = realm.lastDayChange?.[r] ?? 0;
      const delta = Math.abs(d) < 0.05 ? '' : `<span class="${d > 0 ? 'up' : 'down'}">${d > 0 ? '+' : ''}${Math.abs(d) >= 10 ? Math.round(d) : d.toFixed(1)}</span>`;
      const kind = def.nourishment > 0 ? `food, ${def.nourishment} meal${def.nourishment === 1 ? '' : 's'} each` : def.storage === 'food' ? 'kept with food' : r === 'coin' ? 'money' : 'material';
      const full = cap !== Infinity && amount >= cap - 0.5;
      const inUse = r === 'tools' ? ` (+${S.snap!.villagers.filter((v) => v.realmId === realm.id && v.hasTool).length} in use)` : '';
      return `<tr title="${escapeHtml(`${def.name}: ${kind}${def.spoilPerDay ? `, spoils ${(def.spoilPerDay * 100).toFixed(1)}% a day` : ''}.`)}"><td><span class="swatch" style="display:inline-block;width:8px;height:8px;background:${def.color}"></span> ${def.name}</td><td style="text-align:right${full ? ';color:var(--accent)' : ''}">${Math.floor(amount)}${inUse}</td><td class="muted">${cap === Infinity ? '' : `/ ${Math.round(cap)}`}</td><td style="text-align:right">${delta}</td></tr>`;
    })
    .join('');
  const html = `<table style="width:100%;border-collapse:collapse">${rows}</table><div class="muted small" style="margin-top:4px">Amount, storage, and the change over the last full day. Yellow means storage is full: build a Storehouse or Granary.</div>`;
  const el = $('goods');
  if (el.dataset.html !== html) {
    el.dataset.html = html;
    el.innerHTML = html;
  }
}
// ---- Caravans (Economy tab) ----
const resName = (r: string) => escapeHtml(S.config!.resources[r]?.name.toLowerCase() ?? r);
/** One line per caravan: where it is, a progress bar for the whole trip, what it carries and how safe the road is. */
export function caravanRows(realm: Realm, day: number): string {
  const cc = S.config!.caravan;
  return (realm.caravans ?? [])
    .map((c) => {
      const start = c.start ?? c.back - cc.days;
      const total = Math.max(1, c.back - start);
      const pct = Math.max(2, Math.min(100, Math.round(((day - start) / total) * 100)));
      const stage = c.stage ?? 'home';
      const goods = `${c.amount} ${resName(c.resource)}`;
      let where: string;
      if (stage === 'going') where = `On the road to ${escapeHtml(c.to)} with ${goods}: reaches the market in ${Math.max(0, (c.arrive ?? day) - day)} day${(c.arrive ?? day) - day === 1 ? '' : 's'}${c.waited ? ' (waiting for a better price)' : ''}.`;
      else if (stage === 'market') where = `<b>At ${escapeHtml(c.to)}</b> with ${goods}: they offer ${c.offer ?? c.coin} coin. Your answer is waiting in the Events tab.`;
      else {
        const load = [c.coin > 0 ? `${c.coin} coin` : '', c.wares ? `${c.wares.amount} ${resName(c.wares.resource)}` : ''].filter(Boolean).join(' and ') || 'nothing';
        where = `Coming home from ${escapeHtml(c.to)} with ${load}: ${Math.max(0, c.back - day)} day${c.back - day === 1 ? '' : 's'} left.`;
      }
      const risk = c.risk ?? 1;
      const road = risk === 0 ? '<span class="good">guarded</span>' : risk < 1 ? 'quiet road' : risk > 1.2 ? '<span class="bad">dangerous road</span>' : 'usual road';
      return `<div class="small caravan" style="margin:3px 0">${where} <span class="muted">(${road})</span><div class="bar" title="Day ${Math.max(0, day - start)} of about ${total}"><div style="width:${pct}%"></div></div></div>`;
    })
    .join('');
}
let caravanKey = '';
export function renderCaravans(world: World, realm: Realm) {
  const has = S.snap!.buildings.some((b) => b.realmId === realm.id && b.built && b.type === 'market');
  $('caravan-section').classList.toggle('hidden', !has);
  if (!has) return;
  const day = Math.floor(S.snap!.tick / S.config!.time.ticksPerDay);
  const key = `${day}|${JSON.stringify(realm.caravans ?? [])}|${fleetOf(world, realm)}`;
  if (key === caravanKey) return;
  caravanKey = key;
  const out = caravanRows(realm, day);
  const mc = document.getElementById('market-caravans');
  if (mc) mc.innerHTML = out ? `<div class="muted small" style="margin:4px 0 2px">Caravans on the road</div>${out}` : '';
  $('caravans').innerHTML =
    `<button data-trade="1">Open the Trade pop-up</button> <span class="muted small">${(realm.caravans ?? []).length} of ${fleetOf(world, realm)} caravans out · Trade name: ${tradeTierOf(world, realm).name} (${tradeRepOf(realm)})</span>` +
    (out || '<div class="muted small" style="margin-top:4px">No caravans on the road.</div>');
}
$('caravans').addEventListener('click', (e) => {
  if ((e.target as HTMLElement).closest('button[data-trade]')) openTrade();
});
