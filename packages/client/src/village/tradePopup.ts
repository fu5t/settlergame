// The Trade pop-up: a big window (like the research web) that opens when you click your Market or press the
// button in the Economy tab. Left: the Market's own store (separate from the village stores). Middle: set up a
// caravan (what to carry, where to, escort) with the pay, days and road risk shown before you send. Right: caravans
// on the road and buying another one.
import { type Realm } from '@game/shared';
import { caravanQuote, fleetOf, marketStockOf, tradeCaravanProblem, tradeable, type World } from '@game/sim';
import { S } from './state';
import { escapeHtml, toast } from './hud';
import { caravanRows } from './economy';
import { send, worldView, myRealm } from '../main';

const T = { open: false, key: '', res: 'wood', amount: 100, dest: '', guard: false };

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

export function renderTrade(world: World, realm: Realm): void {
  const cfg = world.config.caravan;
  const tc = cfg.trade;
  const day = Math.floor(world.tick / world.config.time.ticksPerDay);
  if (!tc.destinations.some((d) => d.id === T.dest)) T.dest = tc.destinations[0]!.id;
  const goods = tradeable(world.config).filter((r) => num(realm.stock[r] ?? 0) > 0 || marketStockOf(realm, r) > 0);
  const store = goods.map((r) => `${r}:${num(realm.stock[r] ?? 0)}:${marketStockOf(realm, r)}`).join(',');
  const key = `${store}|${T.res}|${T.amount}|${T.dest}|${T.guard}|${day}|${Math.floor(realm.stock.coin ?? 0)}|${JSON.stringify(realm.caravans ?? [])}|${fleetOf(world, realm)}`;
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
  const dests = tc.destinations
    .map((d) => {
      const q = caravanQuote(world, T.res, T.amount, d.id, T.guard);
      const cls = q.label === 'Safe' ? 'good' : q.label === 'Dangerous' ? 'bad' : '';
      return `<div class="dest ${d.id === T.dest ? 'on' : ''}" data-dest="${d.id}"><b>${escapeHtml(d.name)}</b> <span class="muted">${d.days} days</span><br>` +
        `Pays about <b>${q.coin}</b> coin${q.wanted ? ' <span class="good">(they want ' + rn(T.res).toLowerCase() + ')</span>' : ''} · road: <span class="${cls}">${q.label}</span><br>` +
        `<span class="muted">Wants: ${d.wants.map(rn).join(', ')}. Sells cheaply: ${rn(d.sells).toLowerCase()}.</span></div>`;
    })
    .join('');
  const problem = tradeCaravanProblem(world, realm, T.res, T.amount, T.guard);
  const mid =
    `<div class="muted">What to carry (from the Market store)</div>${pick || '<div class="muted">The Market store is empty: move goods in on the left.</div>'}` +
    `<div class="muted" style="margin-top:6px">How much</div>${amounts.map((n) => `<button data-amt="${n}" class="${n === T.amount ? 'on' : ''}">${n}</button>`).join('')}` +
    `<div class="muted" style="margin-top:6px">Where to</div>${dests}` +
    `<button data-guard="1" class="${T.guard ? 'on' : ''}">Escort: ${T.guard ? 'hired' : 'none'}</button> <span class="muted">${tc.guardCost} coin, much safer road</span><br>` +
    `<button class="go${problem ? ' off' : ''}" data-send="1"${problem ? ` data-short="1" title="${escapeHtml(problem)}"` : ''}>Send caravan</button>` +
    (problem ? `<div class="bad" style="margin-top:4px">${escapeHtml(problem)}</div>` : '');
  // Right: on the road.
  const owned = fleetOf(world, realm);
  const cost = tc.fleetCost + tc.fleetCostStep * (owned - tc.startFleet);
  const road = caravanRows(realm, day);
  const right =
    `<div>You run <b>${owned}</b> caravan${owned === 1 ? '' : 's'}; <b>${(realm.caravans ?? []).length}</b> on the road.</div>` +
    (owned < tc.maxFleet ? `<button data-fleet="1">Buy another caravan (${cost} coin)</button>` : '<div class="muted">You run as many caravans as you can keep.</div>') +
    `<h3 style="margin-top:8px">On the road</h3>${road || '<div class="muted">None. Set one up in the middle.</div>'}` +
    `<div class="muted" style="margin-top:8px">Caravans come home to the Market store. Bring goods back to the village with All out.</div>`;
  box.innerHTML =
    `<div class="win"><div class="head"><h2>Trade</h2><span class="muted">Market store holds up to ${tc.marketCap} of each good</span><button data-close="1">Close (Esc)</button></div>` +
    `<div class="body"><div class="col"><h3>Market store</h3><div class="row muted"><span class="n"></span><span class="q">Village</span><span class="q">Market</span></div>${left || '<div class="muted">No goods yet.</div>'}</div>` +
    `<div class="col" style="flex:1.4"><h3>Send a caravan</h3>${mid}</div><div class="col"><h3>Caravans</h3>${right}</div></div></div>`;
}

box.addEventListener('click', (e) => {
  const t = e.target as HTMLElement;
  const realm = myRealm();
  if (!S.welcome || !realm) return;
  const realmId = S.welcome.realmId;
  const hit = (sel: string) => t.closest<HTMLElement>(sel);
  if (t === box || hit('[data-close]')) return closeTrade();
  let b: HTMLElement | null;
  if ((b = hit('[data-mv]'))) {
    const [resource, amount] = b.dataset.mv!.split(':');
    send({ type: 'MarketMove', realmId, resource: resource!, amount: Number(amount) });
  } else if ((b = hit('[data-res]'))) T.res = b.dataset.res!;
  else if ((b = hit('[data-amt]'))) T.amount = Number(b.dataset.amt);
  else if ((b = hit('[data-dest]'))) T.dest = b.dataset.dest!;
  else if (hit('[data-guard]')) T.guard = !T.guard;
  else if (hit('[data-fleet]')) send({ type: 'MarketMove', realmId, resource: 'fleet', amount: 1 });
  else if ((b = hit('[data-send]'))) {
    if (b.dataset.short) return toast(b.title);
    send({ type: 'Caravan', realmId, resource: T.res, amount: T.amount, dest: T.dest, guard: T.guard });
  }
  T.key = '';
  const w = worldView();
  if (w) renderTrade(w, realm);
});
