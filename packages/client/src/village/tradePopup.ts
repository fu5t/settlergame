// The Trade pop-up: a big window (like the research web) that opens when you click your Market or press the
// button in the Economy tab. Left: the Market's own store (separate from the village stores). Middle: set up a
// caravan (what to carry, where to, escort) with the pay, days and road risk shown before you send. Right: caravans
// on the road and buying another one.
import { type Realm } from '@game/shared';
import { caravanQuote, demandMult, destsOf, embargoBetween, embargoes, hasPact, fleetOf, guardCostOf, marketStockOf, maxFleetOf, nextTradeTier, tradeCaravanProblem, tradeRepOf, tradeTierOf, tradeable, traderPrices, type HubTier, type World } from '@game/sim';
import { S } from './state';
import { escapeHtml, toast } from './hud';
import { caravanRows } from './economy';
import { buyBody, buyClick, buyKey } from './tradeBuy';
import { send, worldView, myRealm } from '../main';

const T = { open: false, tab: 'send' as 'send' | 'orders' | 'buy' | 'traders' | 'name', key: '', res: 'wood', amount: 100, dest: '', guard: false };

const box = document.createElement('div');
box.id = 'tradepop';
box.className = 'hidden';
document.body.appendChild(box);
const style = document.createElement('style');
style.textContent = `
#tradepop { position: fixed; inset: 0; z-index: 13; display: flex; align-items: center; justify-content: center; background: rgba(8, 9, 12, 0.6);
  --ink: #2a2014; --parch: #e6d8b0; --parch2: #d6c494; --frame: #1e1a12; --edge: #8a7448; --hi: #f4ead0; }
#tradepop.hidden { display: none; }
#tradepop .win { width: calc(100vw - 60px); height: calc(100vh - 60px); display: flex; flex-direction: column; background: var(--frame); color: var(--parch); padding: 6px;
  border: 2px solid var(--edge); box-shadow: inset 0 0 0 2px var(--frame), inset 0 0 0 3px var(--edge); font: bold 12px/1.35 'Courier New', ui-monospace, monospace; }
#tradepop .head { display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 4px 6px 8px; border-bottom: 2px solid var(--edge); }
#tradepop h2 { margin: 0; font: bold 16px Georgia, serif; letter-spacing: 2px; text-transform: uppercase; text-shadow: 2px 2px 0 #000; }
#tradepop .body { flex: 1; display: flex; gap: 6px; min-height: 0; margin-top: 6px; }
#tradepop .col { flex: 1; min-width: 0; background: var(--parch); color: var(--ink); border: 2px solid var(--edge); padding: 8px; overflow-y: auto; }
#tradepop .col h3 { margin: 0 0 4px; font: bold 14px Georgia, serif; }
#tradepop .muted { color: #7a6a4a; font-weight: normal; } #tradepop .good { color: #2a6a1a; } #tradepop .bad { color: #a02818; }
#tradepop button { font: bold 12px 'Courier New', monospace; color: var(--ink); background: var(--parch2); padding: 2px 6px; margin: 1px; cursor: pointer;
  border: 2px solid; border-color: var(--hi) #5a4a2a #5a4a2a var(--hi); border-radius: 0; outline: 1px solid var(--frame); }
#tradepop button:disabled, #tradepop button.off { color: #8a7a5a; cursor: default; }
#tradepop button.on { background: #a8c070; }
#tradepop .head button { background: #6a2a1a; color: var(--parch); border-color: #a0503a #3a1208 #3a1208 #a0503a; }
#tradepop .row { display: flex; align-items: center; gap: 4px; padding: 2px 0; border-bottom: 1px dotted #b8a672; }
#tradepop .row .n { flex: 1; } #tradepop .row .q { width: 44px; text-align: right; }
#tradepop .dest { border: 2px solid #8a7448; padding: 4px 6px; margin: 4px 0; cursor: pointer; background: #e0d09e; }
#tradepop .dest.on { background: #b8d080; border-color: #3a5a1a; }
#tradepop .head .tabs { display: flex; gap: 4px; } #tradepop .head .tabs button.on { background: var(--parch); color: var(--ink); }
#tradepop .go { font-size: 14px; padding: 4px 14px; margin-top: 6px; }
#tradepop .bar { height: 8px; background: #8a7a5a; margin: 3px 0; } #tradepop .bar > div { height: 100%; background: #4a8a2a; }
`;
document.head.appendChild(style);

export const isTradeOpen = () => T.open;
export function openTrade(): void {
  T.open = true;
  T.key = '';
  box.classList.remove('hidden');
  const w = worldView();
  const r = myRealm();
  if (w && r) renderTrade(w, r);
}
export function closeTrade(): void {
  T.open = false;
  box.classList.add('hidden');
}

const rn = (r: string) => escapeHtml(S.config!.resources[r]?.name ?? r);
const num = (n: number) => Math.floor(n);

/** Pact / embargo state of a neighbour village destination. */
function termsBadge(world: World, realm: Realm, destId: string): string {
  if (!/^r\d+$/.test(destId)) return '';
  const id = Number(destId.slice(1));
  const e = embargoBetween(world, realm, id);
  if (e) return ` <span class="bad">Embargo (${e.days} days${e.by === realm ? ', yours' : ', theirs'})</span>`;
  return hasPact(realm, id) ? ' <span class="good">Trade pact</span>' : '';
}
/** Pact and embargo buttons for a neighbour village (same actions as the Diplomacy tab). */
function termsButtons(world: World, realm: Realm, destId: string): string {
  if (!/^r\d+$/.test(destId)) return '';
  const id = Number(destId.slice(1));
  const other = world.realms.find((r) => r.id === id);
  if (!other) return '';
  const b = (act: string, label: string, tip: string, cls = '') => `<button data-term="${act}:${id}" class="${cls}" title="${escapeHtml(tip)}">${label}</button>`;
  let out = '';
  if (embargoes(world, realm, id)) out = b('lift', 'Lift embargo', 'Open your roads to them again.');
  else if (hasPact(realm, id)) out = b('breakPact', 'End pact', 'End the trade pact.') + b('embargo', 'Embargo', 'Bar their caravans and traders and yours for a time. Ends the pact.', 'danger');
  else if (realm.pactOffers?.includes(id)) out = b('acceptPact', 'Accept their pact', 'Cheaper tariffs, safer roads, orders from them first.') + b('declinePact', 'Decline', 'Turn it down.');
  else if (other.pactOffers?.includes(realm.id)) out = '<span class="muted small">Pact offered, waiting for an answer.</span>';
  else if (!embargoBetween(world, realm, id)) out = b('pact', 'Offer trade pact', 'A pact pays more per caravan, makes the road safer, and their orders come to you first.') + b('embargo', 'Embargo', 'Bar their caravans and traders and yours for a time.', 'danger');
  return out ? `<div class="terms">${out}</div>` : '';
}

export function renderTrade(world: World, realm: Realm): void {
  const cfg = world.config.caravan;
  const tc = cfg.trade;
  const day = Math.floor(world.tick / world.config.time.ticksPerDay);
  const dlist = destsOf(world, realm);
  if (!dlist.some((d) => d.id === T.dest)) T.dest = dlist[0]!.id;
  const goods = tradeable(world.config).filter((r) => num(realm.stock[r] ?? 0) > 0 || marketStockOf(realm, r) > 0);
  const store = goods.map((r) => `${r}:${num(realm.stock[r] ?? 0)}:${marketStockOf(realm, r)}`).join(',');
  const key = `${store}|${T.res}|${T.amount}|${T.dest}|${T.guard}|${day}|${Math.floor(realm.stock.coin ?? 0)}|${JSON.stringify(realm.caravans ?? [])}|${fleetOf(world, realm)}|${T.tab}|${JSON.stringify(realm.orders ?? [])}|${JSON.stringify(realm.traders ?? [])}|${tradeRepOf(realm)}|${buyKey(realm)}|${JSON.stringify([realm.tradePacts, realm.pactOffers, realm.embargo, world.realms.map((r) => [r.id, r.embargo, r.pactOffers])])}`;
  if (key === T.key) return;
  T.key = key;
  const inStore = marketStockOf(realm, T.res);
  T.amount = Math.min(Math.max(T.amount, cfg.minAmount), cfg.maxAmount);
  // Left: the Market store.
  const left = goods
    .map(
      (r) => `<div class="row"><span class="n">${rn(r)}</span><span class="q muted" title="In the village stores">${num(realm.stock[r] ?? 0)}</span><span class="q" title="In the Market store">${marketStockOf(realm, r)}</span>` +
        `<button data-mv="${r}:50">+50</button><button data-mv="${r}:100000">All in</button><button data-mv="${r}:-100000">All out</button></div>`,
    )
    .join('');
  // Middle: set up.
  const pick = goods.filter((r) => marketStockOf(realm, r) > 0).map((r) => `<button data-res="${r}" class="${r === T.res ? 'on' : ''}">${rn(r)} ${marketStockOf(realm, r)}</button>`).join('');
  const amounts = [...new Set([cfg.minAmount, 100, 200, cfg.maxAmount, Math.min(cfg.maxAmount, inStore)])].filter((n) => n >= cfg.minAmount && n <= cfg.maxAmount).sort((a, b) => a - b);
  const dests = dlist
    .map((d) => {
      const q = caravanQuote(world, T.res, T.amount, d.id, T.guard, realm);
      const dm = demandMult(world, d.id, T.res);
      const demand = dm > 1.08 ? '<span class="good">demand high</span>' : dm < 0.92 ? '<span class="bad">demand low</span>' : '<span class="muted">demand normal</span>';
      const cls = q.label === 'Safe' ? 'good' : q.label === 'Dangerous' ? 'bad' : '';
      return `<div class="dest ${d.id === T.dest ? 'on' : ''}" data-dest="${d.id}"><b>${escapeHtml(d.name)}</b> <span class="muted">${d.days} days</span>${termsBadge(world, realm, d.id)}<br>` +
        `Pays about <b>${q.coin}</b> coin${q.wanted ? ' <span class="good">(they want ' + rn(T.res).toLowerCase() + ')</span>' : ''} · ${demand} · road: <span class="${cls}">${q.label}</span>${q.reasons.length ? '<br><span class="muted">' + q.reasons.map((x) => escapeHtml(x.text)).join(' · ') + '</span>' : ''}<br>` +
        `<span class="muted">Wants: ${d.wants.map(rn).join(', ')}. Sells cheaply: ${rn(d.sells).toLowerCase()}.</span>${termsButtons(world, realm, d.id)}</div>`;
    })
    .join('');
  const problem = tradeCaravanProblem(world, realm, T.res, T.amount, T.guard);
  const mid =
    `<div class="muted">What to carry (from the Market store)</div>${pick || '<div class="muted">The Market store is empty: move goods in on the left.</div>'}` +
    `<div class="muted" style="margin-top:6px">How much</div>${amounts.map((n) => `<button data-amt="${n}" class="${n === T.amount ? 'on' : ''}">${n}</button>`).join('')}` +
    `<div class="muted" style="margin-top:6px">Where to</div>${dests}` +
    `<button data-guard="1" class="${T.guard ? 'on' : ''}">Escort: ${T.guard ? 'hired' : 'none'}</button> <span class="muted">${guardCostOf(world, realm)} coin, much safer road</span><br>` +
    `<button class="go${problem ? ' off' : ''}" data-send="1"${problem ? ` data-short="1" title="${escapeHtml(problem)}"` : ''}>Send caravan</button>` +
    (problem ? `<div class="bad" style="margin-top:4px">${escapeHtml(problem)}</div>` : '');
  // Right: on the road.
  const owned = fleetOf(world, realm);
  const cost = tc.fleetCost + tc.fleetCostStep * (owned - tc.startFleet);
  const road = caravanRows(realm, day);
  const right =
    `<div>You run <b>${owned}</b> caravan${owned === 1 ? '' : 's'}; <b>${(realm.caravans ?? []).length}</b> on the road.</div>` +
    (owned < maxFleetOf(world, realm) ? `<button data-fleet="1">Buy another caravan (${cost} coin)</button>` : '<div class="muted">You run as many caravans as you can keep.</div>') +
    `<h3 style="margin-top:8px">On the road</h3>${road || '<div class="muted">None. Set one up in the middle.</div>'}` +
    `<div class="muted" style="margin-top:8px">Caravans come home to the Market store. Bring goods back to the village with All out.</div>`;
  const tabs = (['send', 'orders', 'buy', 'traders', 'name'] as const)
    .map((t) => `<button data-tab="${t}" class="${T.tab === t ? 'on' : ''}">${t === 'send' ? 'Caravans' : t === 'name' ? `Name: ${tradeTierOf(world, realm).name}` : t === 'orders' ? `Orders (${(realm.orders ?? []).length})` : t === 'buy' ? `Buy requests (${(realm.buys ?? []).filter((x) => x.status === 'searching' || x.status === 'found' || x.status === 'road').length})` : `Traders (${(realm.traders ?? []).length})`}</button>`)
    .join('');
  const sendBody =
    `<div class="col"><h3>Market store</h3><div class="row muted"><span class="n"></span><span class="q">Village</span><span class="q">Market</span></div>${left || '<div class="muted">No goods yet.</div>'}</div>` +
    `<div class="col" style="flex:1.4"><h3>Send a caravan</h3>${mid}</div><div class="col"><h3>Caravans</h3>${right}</div>`;
  const body = T.tab === 'orders' ? ordersBody(world, realm, day) : T.tab === 'buy' ? buyBody(world, realm, day) : T.tab === 'traders' ? tradersBody(world, realm, day) : T.tab === 'name' ? nameBody(world, realm) : sendBody;
  box.innerHTML =
    `<div class="win"><div class="head"><h2>Trade</h2><span class="tabs">${tabs}</span><span class="muted">Market store holds up to ${tc.marketCap} of each good</span><button data-close="1">Close (Esc)</button></div>` +
    `<div class="body">${body}</div></div>`;
}

/** The reputation tab: score bar, current perks, and the ladder of tiers. */
function nameBody(world: World, realm: Realm): string {
  const h = world.config.caravan.trade.hub;
  const rep = tradeRepOf(realm);
  const cur = tradeTierOf(world, realm);
  const next = nextTradeTier(world, realm);
  const pct = (n: number) => `${Math.round(n * 100)}%`;
  const perks = (t: HubTier) =>
    [t.orders ? `+${t.orders} open order${t.orders > 1 ? 's' : ''}` : '', t.orderBonus ? `orders pay +${pct(t.orderBonus)}` : '', t.traders ? `+${t.traders} visiting trader` : '', t.traderDiscount ? `traders ${pct(t.traderDiscount)} fairer` : '', t.fleet ? `+${t.fleet} caravan slot${t.fleet > 1 ? 's' : ''}` : '', t.guardDiscount ? `escorts ${pct(t.guardDiscount)} cheaper` : ''].filter(Boolean).join(', ') || 'no perks yet';
  const span = 150; // -50..100
  const fill = Math.max(0, Math.min(100, ((rep + 50) / span) * 100));
  const marks = h.tiers.map((t) => `<span style="position:absolute;left:${((t.min + 50) / span) * 100}%;top:0;bottom:0;width:2px;background:#fff8"></span>`).join('');
  const ladder = h.tiers.map((t) => `<div class="dest${t === cur ? ' on' : ''}"><b>${escapeHtml(t.name)}</b> from ${t.min} · ${perks(t)}</div>`).join('');
  return `<div class="col" style="flex:1"><h3>${escapeHtml(cur.name)} (${rep})</h3>` +
    `<div style="position:relative;height:10px;background:#0006;margin:6px 0"><div style="height:100%;width:${fill}%;background:#c9a24a"></div>${marks}</div>` +
    `<div>${next ? `${next.min - rep} more to <b>${escapeHtml(next.name)}</b>.` : 'You are the top trade hub.'}</div>` +
    `<div class="muted" style="margin-top:6px">Now: ${perks(cur)}</div>` +
    `<div class="muted" style="margin-top:6px">Earn name: fill orders, bring caravans home safely (+${h.homeRep}). Lose it: let orders lapse, or lose a caravan to bandits (-${h.robbedRep}).</div></div>` +
    `<div class="col" style="flex:1"><h3>Ranks</h3>${ladder}</div>`;
}

function ordersBody(world: World, realm: Realm, day: number): string {
  const rows = (realm.orders ?? [])
    .map((o) => {
      const have = marketStockOf(realm, o.resource);
      const ok = have >= o.amount;
      return `<div class="dest"><b>${escapeHtml(o.from)}</b> want <b>${o.amount} ${rn(o.resource).toLowerCase()}</b><br>Pays <b>${o.reward}</b> coin (about ${Math.round(o.reward / o.amount * 10) / 10} each, market ${Math.round(world.market.prices[o.resource] ?? 0)}) · ${o.due - day} days left · name +${o.rep}<br>` +
        `<span class="${ok ? 'good' : 'bad'}">Market store holds ${have}${ok ? '' : ': move more in from the village'}</span><br>` +
        `<button data-fill="${o.id}" class="${ok ? '' : 'off'}"${ok ? '' : ' data-short="1"'}>Fill order</button><button data-refuse="${o.id}">Refuse</button></div>`;
    })
    .join('');
  return `<div class="col"><h3>Purchase orders</h3>${rows || '<div class="muted">No one is asking for anything right now. New orders turn up every few days.</div>'}</div>` +
    `<div class="col"><h3>How orders work</h3><div class="muted">Villages, far markets and the crown ask for goods by a day and pay above the market price. Fill an order from the Market store (move goods in on the Caravans tab). Filling raises your trade name, which brings better prices; letting an order lapse lowers it. Refusing costs nothing.</div></div>`;
}

function tradersBody(world: World, realm: Realm, day: number): string {
  const rows = (realm.traders ?? [])
    .map((t) => {
      const sells = Object.entries(t.sells).map(([r, n]) => {
        const p = traderPrices(world, realm, r);
        return `<div class="row"><span class="n">${rn(r)} <span class="muted">${Math.floor(n)} left</span></span><span class="q">${p.sell.toFixed(1)}c</span><button data-deal="${t.id}:${r}:25">Buy 25</button><button data-deal="${t.id}:${r}:100">Buy 100</button></div>`;
      }).join('');
      const buys = Object.entries(t.buys).map(([r, n]) => {
        const p = traderPrices(world, realm, r);
        return `<div class="row"><span class="n">${rn(r)} <span class="muted">wants ${Math.floor(n)}</span></span><span class="q">${p.buy.toFixed(1)}c</span><button data-deal="${t.id}:${r}:-25">Sell 25</button><button data-deal="${t.id}:${r}:-100000">Sell all</button></div>`;
      }).join('');
      return `<div class="dest"><b>${escapeHtml(t.name)}</b> <span class="muted">stays ${Math.max(0, t.leaves - day)} more days</span><div class="muted">They sell</div>${sells || '<div class="muted">nothing</div>'}<div class="muted">They buy</div>${buys || '<div class="muted">nothing</div>'}</div>`;
    })
    .join('');
  return `<div class="col"><h3>Visiting traders</h3>${rows || '<div class="muted">No trader is here now. Each people sends its own kind of trader to your Market every few days.</div>'}</div>` +
    `<div class="col"><h3>About traders</h3><div class="muted">Goods you buy go into the Market store. Goods you sell are taken from it. Dwarves bring metal and tools, elves herbs and essence, orcs hides and bone, halflings flour and bread, humans grain. A good trade name lowers their prices.</div></div>`;
}

box.addEventListener('click', (e) => {
  const t = e.target as HTMLElement;
  const realm = myRealm();
  if (!S.welcome || !realm) return;
  const realmId = S.welcome.realmId;
  const hit = (sel: string) => t.closest<HTMLElement>(sel);
  if (t === box || hit('[data-close]')) return closeTrade();
  let b: HTMLElement | null;
  if ((b = hit('[data-term]'))) {
    const [action, to] = b.dataset.term!.split(':');
    send({ type: 'Alliance', realmId, to: Number(to), action: action as 'pact' });
    T.key = '';
    return;
  }
  if ((b = hit('[data-mv]'))) {
    const [resource, amount] = b.dataset.mv!.split(':');
    send({ type: 'MarketMove', realmId, resource: resource!, amount: Number(amount) });
  } else if ((b = hit('[data-res]'))) T.res = b.dataset.res!;
  else if ((b = hit('[data-amt]'))) T.amount = Number(b.dataset.amt);
  else if ((b = hit('[data-dest]'))) T.dest = b.dataset.dest!;
  else if (hit('[data-guard]')) T.guard = !T.guard;
  else if ((b = hit('[data-by]'))) buyClick(b.dataset.by!, realmId);
  else if ((b = hit('[data-tab]'))) T.tab = b.dataset.tab as typeof T.tab;
  else if ((b = hit('[data-fill]'))) {
    if (b.dataset.short) return toast('The Market store does not hold enough yet.');
    send({ type: 'OrderAct', realmId, orderId: Number(b.dataset.fill), action: 'fill' });
  } else if ((b = hit('[data-refuse]'))) send({ type: 'OrderAct', realmId, orderId: Number(b.dataset.refuse), action: 'refuse' });
  else if ((b = hit('[data-deal]'))) {
    const [id, resource, amount] = b.dataset.deal!.split(':');
    send({ type: 'TraderDeal', realmId, traderId: Number(id), resource: resource!, amount: Number(amount) });
  } else if (hit('[data-fleet]')) send({ type: 'MarketMove', realmId, resource: 'fleet', amount: 1 });
  else if ((b = hit('[data-send]'))) {
    if (b.dataset.short) return toast(b.title);
    send({ type: 'Caravan', realmId, resource: T.res, amount: T.amount, dest: T.dest, guard: T.guard });
  }
  T.key = '';
  const w = worldView();
  if (w) renderTrade(w, realm);
});
