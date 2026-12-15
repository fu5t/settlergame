// Trade pop-up, "Buy requests" tab: your shopping list. Pick a good, amount, most you will pay, days, and who finds it
// (visiting traders, or a caravan to a far market). Styling comes from tradePopup.ts.
import type { Realm } from '@game/shared';
import { buyPrice, buyQuote, destsOf, marketStockOf, tradeable } from '@game/sim';
import type { World } from '@game/sim';
import { S } from './state';
import { escapeHtml } from './hud';
import { send } from '../main';

export const B = { res: 'grain', amount: 50, mult: 1.25, days: 12, dest: '', guard: false };
const rn = (r: string) => escapeHtml(S.config!.resources[r]?.name ?? r);
const STATUS: Record<string, [string, string]> = {
  searching: ['Searching: waiting for a trader that has it', ''],
  found: ['Partly found: still looking', 'good'],
  road: ['On the road', ''],
  delivered: ['Delivered', 'good'],
  partial: ['Partly delivered', ''],
  failed: ['Failed', 'bad'],
};

export const buyKey = (realm: Realm): string => `${JSON.stringify(B)}|${JSON.stringify(realm.buys ?? [])}`;

export function buyBody(world: World, realm: Realm, day: number): string {
  const b = world.config.caravan.trade.buy;
  const goods = tradeable(world.config);
  if (!goods.includes(B.res)) B.res = goods[0]!;
  const dests = destsOf(world, realm);
  if (B.dest && !dests.some((d) => d.id === B.dest)) B.dest = '';
  const market = buyPrice(world, B.res);
  const chips = (items: [string, string, boolean][]) => items.map(([k, label, on]) => `<button data-by="${k}" class="${on ? 'on' : ''}">${label}</button>`).join('');
  const q = B.dest ? buyQuote(world, realm, B.res, B.amount, B.dest, B.guard) : undefined;
  const who = [
    ['dest:', 'Visiting traders (free)', !B.dest] as [string, string, boolean],
    ...dests.map((d) => [`dest:${d.id}`, `${escapeHtml(d.name)} (${d.days}d)`, d.id === B.dest] as [string, string, boolean]),
  ];
  const quote = q
    ? `<div class="dest on"><b>${escapeHtml(q.name)}</b> · ${q.days} days · about <b>${q.unit.toFixed(1)}</b> coin each${q.sells ? ' <span class="good">(they sell it cheaply)</span>' : ''}<br>` +
      `Up front: <b>${q.total}</b> coin = goods ${q.goods} + commission ${q.fee}${q.escort ? ` + escort ${q.escort}` : ''}<br>Road: <span class="${q.label === 'Safe' ? 'good' : q.label === 'Dangerous' ? 'bad' : ''}">${q.label}</span> (${Math.round(q.chance * 100)}% to be robbed of half)` +
      `${q.reasons.length ? '<br><span class="muted">' + q.reasons.map((x) => escapeHtml(x.text)).join(' · ') + '</span>' : ''}</div>` +
      `<button data-by="guard" class="${B.guard ? 'on' : ''}">Escort: ${B.guard ? 'hired' : 'none'}</button>`
    : `<div class="muted">Free to post. When a visiting trader carries it at or under your price, they bring it to the Market store and take ${Math.round(b.feePct * 100)}% commission (at least ${b.feeMin} coin).</div>`;
  const form =
    `<div class="muted">What you want</div>${chips(goods.map((r) => [`res:${r}`, `${rn(r)}`, r === B.res] as [string, string, boolean]))}` +
    `<div class="muted" style="margin-top:6px">How much</div>${chips([b.minAmount, 25, 50, 100, b.maxAmount].filter((n, i, a) => n >= b.minAmount && n <= b.maxAmount && a.indexOf(n) === i).map((n) => [`amt:${n}`, String(n), n === B.amount] as [string, string, boolean]))}` +
    `<div class="muted" style="margin-top:6px">Most you pay each (market ${market.toFixed(1)})</div>${chips([1, 1.25, 1.5, 2].map((m) => [`mult:${m}`, `${(Math.round(market * m * 10) / 10).toFixed(1)}c`, m === B.mult] as [string, string, boolean]))}` +
    `<div class="muted" style="margin-top:6px">Give it (days)</div>${chips([6, 12, 20, b.days[1]].filter((n, i, a) => a.indexOf(n) === i).map((n) => [`days:${n}`, String(n), n === B.days] as [string, string, boolean]))}` +
    `<div class="muted" style="margin-top:6px">Who finds it</div>${chips(who)}<div style="margin-top:6px">${quote}</div>` +
    `<button class="go" data-by="post">Post buy request</button>`;
  const rows = (realm.buys ?? [])
    .slice()
    .reverse()
    .map((r) => {
      const [label, cls] = STATUS[r.status]!;
      const left = r.due - day;
      const where = r.mode === 'traders' ? 'visiting traders' : escapeHtml(r.destName ?? r.mode);
      const when = r.status === 'road' ? `home in ${Math.max(0, (r.back ?? day) - day)} days` : r.status === 'searching' || r.status === 'found' ? `${Math.max(0, left)} days left` : '';
      return `<div class="dest"><b>${r.amount} ${rn(r.resource).toLowerCase()}</b> at ${r.maxPrice}c or less via ${where}<br><span class="${cls}">${label}</span>${when ? ` · ${when}` : ''}` +
        `${r.got ? `<br>Got ${r.got} for ${r.spent} coin` : ''}${r.fee ? ` + ${r.fee} fees` : ''}${r.note ? `<br><span class="muted">${escapeHtml(r.note)}</span>` : ''}` +
        `<br><button data-by="cancel:${r.id}">${r.status === 'searching' || r.status === 'found' ? 'Cancel' : r.status === 'road' ? 'Cancel (not possible)' : 'Clear'}</button></div>`;
    })
    .join('');
  const store = goods.filter((g) => marketStockOf(realm, g) > 0).map((g) => `${rn(g)} ${marketStockOf(realm, g)}`).join(', ');
  return `<div class="col" style="flex:1.3"><h3>New buy request</h3>${form}</div>` +
    `<div class="col"><h3>Your requests</h3>${rows || '<div class="muted">Nothing asked for yet. Tell traders what you need and they will look for it.</div>'}` +
    `<div class="muted" style="margin-top:8px">Goods go into the Market store${store ? ` (now: ${store})` : ''}. A request that finds nothing in time costs nothing but a little trade name.</div></div>`;
}

/** Handle a click on a [data-by] button; true if it changed anything to redraw. */
export function buyClick(by: string, realmId: number): void {
  const [k, v] = [by.split(':')[0]!, by.slice(by.indexOf(':') + 1)];
  if (k === 'res') B.res = v;
  else if (k === 'amt') B.amount = Number(v);
  else if (k === 'mult') B.mult = Number(v);
  else if (k === 'days') B.days = Number(v);
  else if (k === 'dest') B.dest = v;
  else if (k === 'guard') B.guard = !B.guard;
  else if (k === 'cancel') send({ type: 'BuyCancel', realmId, id: Number(v) });
  else if (k === 'post') {
    send({ type: 'BuyRequest', realmId, resource: B.res, amount: B.amount, maxPrice: Math.max(1, Math.round(buyPrice(worldOf(), B.res) * B.mult * 10) / 10), days: B.days, dest: B.dest, guard: B.guard });
  }
}
import { worldView } from '../main';
function worldOf(): World {
  return worldView()!;
}
