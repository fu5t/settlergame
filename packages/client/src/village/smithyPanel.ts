// The Smithy part of the armoury pop-up: spare items by quality tier, standing orders, selling.
import type { Realm } from '@game/shared';
import { autoRepairOn, itemCost, itemValue, repairQuote, tierName, traderPrice } from '@game/sim';
import { escapeHtml } from './hud';
import { costLabel, type World } from '@game/sim';

/** What the "new order" form currently shows (kept between redraws). */
export const SM = { type: 'sword', tier: 1, qty: 5 };

export function smithyKey(realm: Realm): string {
  return JSON.stringify([realm.items, realm.smithOrders, realm.traderGear, realm.autoRepair, SM]);
}

export function smithyHtml(world: World, realm: Realm): string {
  const c = world.config;
  const gname = (t: string) => c.troops.gear[t]?.name ?? t;
  const groups = new Map<string, { type: string; tier: number; maker: string; ids: number[]; value: number; dur: number }>();
  for (const it of realm.items ?? []) {
    const k = `${it.type}|${it.tier}|${it.maker ?? ''}`;
    const g = groups.get(k) ?? { type: it.type, tier: it.tier, maker: it.maker ?? '', ids: [], value: itemValue(world, it), dur: it.dur };
    g.dur = Math.min(g.dur, it.dur);
    g.ids.push(it.id);
    groups.set(k, g);
  }
  const stock = [...groups.values()]
    .sort((a, b) => b.tier - a.tier || a.type.localeCompare(b.type))
    .map((g) => `<div class="smrow"><span><b>${g.ids.length}</b> × ${escapeHtml(tierName(world, g.tier))} ${escapeHtml(gname(g.type))}${g.maker === 'dwarves' ? ' <span class="note">(dwarven)</span>' : ''}${g.dur < 100 ? ` <span class="note">(worn ${Math.round(100 - g.dur)}%)</span>` : ''}</span><span>${g.value} coin each <button data-smsell="${g.ids[0]}" title="Sell one at a Market.">Sell 1</button></span></div>`)
    .join('') || '<div class="note">Nothing spare. Order gear below.</div>';
  const worn = (realm.items ?? []).filter((i) => i.dur < 100);
  const repairCost = worn.reduce((a, i) => a + repairQuote(world, i).coin, 0);
  const repairs = `<div class="smrow"><span>${worn.length ? `${worn.length} worn spare item${worn.length === 1 ? '' : 's'} (about ${repairCost} coin plus materials).` : 'All spare gear is in good repair.'}</span><span><button data-repair="armoury">Repair spare</button> <button data-repair="all" title="Spare gear and everything soldiers carry.">Repair all</button> <label><input type="checkbox" data-autorepair ${autoRepairOn(realm) ? 'checked' : ''}> auto</label></span></div>`;
  const cart = (realm.traderGear ?? [])
    .map((it) => `<div class="smrow"><span>${escapeHtml(tierName(world, it.tier))} ${escapeHtml(gname(it.type))}${it.dur < 100 ? ` <span class="note">(worn ${Math.round(100 - it.dur)}%)</span>` : ''}</span><span>${traderPrice(world, it)} coin <button data-smbuy="${it.id}">Buy</button></span></div>`)
    .join('');
  const orders = (realm.smithOrders ?? [])
    .map((o, i) => `<div class="smrow"><span>${i === 0 ? '▶ ' : ''}${o.done}/${o.qty} × ${escapeHtml(tierName(world, o.tier))} ${escapeHtml(gname(o.type))}</span><button data-smcancel="${o.id}">Cancel</button></div>`)
    .join('') || '<div class="note">No orders: the smiths make plain tools.</div>';
  const types = Object.entries(c.troops.gear).map(([id, g]) => `<option value="${id}"${id === SM.type ? ' selected' : ''}>${escapeHtml(g.name)}</option>`).join('');
  const tiers = c.troops.tiers.map((t, i) => (t.craftable ? `<option value="${i}"${i === SM.tier ? ' selected' : ''}>${escapeHtml(t.name)}</option>` : '')).join('');
  const t = c.troops.tiers[SM.tier]!;
  const need = c.troops.gear[SM.type] ? costLabel(world, itemCost(world, SM.type, SM.tier)) : '';
  return `<h3>Smithy</h3><div class="well" style="padding:6px">
    <div class="note">Spare gear and tools in the armoury:</div>${stock}
    ${repairs}
    ${cart ? `<div class="note" style="margin-top:6px">The trader's cart at the market:</div>${cart}` : ''}
    <div class="note" style="margin-top:6px">Orders (done, the smiths go back to plain tools):</div>${orders}
    <div class="smrow" style="margin-top:6px"><span>New order:
      <select data-smtype>${types}</select> <select data-smtier>${tiers}</select>
      × <input data-smqty type="number" min="1" max="${c.troops.smithing.maxQty}" value="${SM.qty}" style="width:48px"></span>
      <button data-smorder>Order</button></div>
    <div class="note">Each costs ${escapeHtml(need)}. ${escapeHtml(t.name)}: needs a level ${t.minSmithy} forge (Rune forge counts +1), crafter skill ${t.minSkill}, and soldiers of rank ${t.minRank}+ to use it without penalty. Dwarves forge better and their quality tools sell for more.</div></div>`;
}
