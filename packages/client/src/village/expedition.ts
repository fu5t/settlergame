// Cave expedition pop-up: what lies down a monster den stage by stage, what it takes to go,
// and what clearing it for good brings. Opened from a den card in the Security tab.
// The server checks everything again when you press Launch; this only shows the plan.
import { type Den, type Realm } from '@game/shared';
import { denName, directionFrom, expeditionPlan, hutOf, monstersName, type World } from '@game/sim';
import { send, worldView, myRealm } from '../main';
import { escapeHtml } from './hud';

const E = { open: false, denId: -1, key: '' };

const box = document.createElement('div');
box.id = 'expedition';
box.className = 'hidden';
document.body.appendChild(box);
const style = document.createElement('style');
style.textContent = `
#expedition { position: fixed; inset: 0; z-index: 13; display: flex; align-items: center; justify-content: center; background: rgba(8, 9, 12, 0.55); }
#expedition.hidden { display: none; }
#expedition .win { width: 620px; max-width: calc(100vw - 20px); max-height: calc(100vh - 30px); overflow-y: auto; padding: 10px; }
#expedition .head { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 8px; }
#expedition .head h2 { margin: 0; font-size: 20px; }
#expedition .cols { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
#expedition .px-parchment { padding: 8px; }
#expedition h3 { margin: 0 0 6px; font-size: 14px; }
#expedition .stage { display: grid; grid-template-columns: 70px 1fr 44px; gap: 6px; align-items: center; margin: 3px 0; font-size: 12px; }
#expedition .stage .bar { height: 10px; background: #5a4e38; border: 1px solid #1e1a12; position: relative; }
#expedition .stage .bar i { position: absolute; inset: 0 auto 0 0; background: #c84030; }
#expedition .stage.done { opacity: .5; text-decoration: line-through; }
#expedition .stage.boss b { color: #a02818; }
#expedition .tier { display: inline-flex; gap: 2px; vertical-align: middle; }
#expedition .tier i { width: 8px; height: 10px; background: #5a4e38; border: 1px solid #1e1a12; }
#expedition .tier i.f { background: #c84030; }
#expedition .foot { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-top: 8px; }
#expedition .err { color: #ff9a7a; font-size: 12px; }
#expedition .ok { color: #9ad07a; font-size: 12px; }
#expedition button.go { font-weight: bold; padding: 4px 14px; }
`;
document.head.appendChild(style);

export function isExpeditionOpen(): boolean {
  return E.open;
}

export function openExpedition(denId: number): void {
  E.open = true;
  E.denId = denId;
  E.key = '';
  box.classList.remove('hidden');
  const w = worldView();
  const realm = myRealm();
  if (w && realm) renderExpedition(w, realm);
}

export function closeExpedition(): void {
  E.open = false;
  box.classList.add('hidden');
}

const resName = (w: World, r: string) => (r === 'food' ? 'food' : (w.config.resources[r]?.name.toLowerCase() ?? r));
const list = (w: World, rec: Record<string, number>, mult = 1, digits = 0) =>
  Object.entries(rec)
    .map(([r, n]) => `${(n * mult).toFixed(digits)} ${resName(w, r)}`)
    .join(', ');

function tierPips(n: number): string {
  return `<span class="tier" title="Tier ${n}">${[1, 2, 3].map((i) => `<i class="${i <= n ? 'f' : ''}"></i>`).join('')}</span>`;
}

function body(w: World, realm: Realm, den: Den): string {
  const m = w.config.monsters;
  const kind = m.kinds[den.kind];
  const plan = expeditionPlan(w, realm, den);
  const dir = directionFrom(hutOf(w, realm), den);
  const title = `${escapeHtml(denName(w, den))} <span class="muted small">to the ${dir}</span>`;
  if (den.cleared) {
    return `<div class="head"><h2 class="px-title">${title}</h2><button data-close>✕</button></div>
      <div class="px-parchment"><h3>Cleared for good on day ${den.cleared.day + 1}</h3>
      It is now your <b>${escapeHtml(den.cleared.site)}</b>: ${escapeHtml(kind?.site.desc ?? '')}<br>
      Every day: ${list(w, kind?.site.perDay ?? {}, plan.tier.siteMult, 1)}. No raids come from it any more.</div>`;
  }
  const top = Math.max(...plan.stages.map((s) => s.strength));
  const stages = plan.stages
    .map((s, i) => {
      const done = i < plan.from || (den.expedition && i < den.expedition.stage);
      const label = s.boss ? `<b>${escapeHtml(kind?.boss ?? 'The master')}</b>` : `Stage ${i + 1}`;
      return `<div class="stage${done ? ' done' : ''}${s.boss ? ' boss' : ''}"><span>${s.boss ? 'Boss' : label}</span><span class="bar" title="Strength ${s.strength.toFixed(0)}"><i style="width:${Math.round((s.strength / top) * 100)}%"></i></span><span>${s.strength.toFixed(0)}</span></div>${s.boss ? `<div class="small muted">${label} and a few ${escapeHtml(monstersName(w, den).toLowerCase())}. The boss never loses heart.</div>` : ''}`;
    })
    .join('');
  const left = plan.stages.slice(plan.from).reduce((a, s) => a + s.strength, 0);
  const odds = plan.power >= left * 1.3 ? '<span class="ok">Your force should see it through.</span>' : plan.power >= left ? '<span class="muted">A close thing: expect losses, maybe a retreat.</span>' : '<span class="err">Too weak to reach the bottom in one go.</span>';
  const status = den.expedition ? `<span class="ok">Expedition under way: fighting stage ${den.expedition.stage + 1} of ${plan.tier.stages}.</span>` : plan.error ? `<span class="err">${escapeHtml(plan.error)}</span>` : odds;
  const held = (den.depth ?? 0) > 0 && !den.expedition ? `<div class="small">You still hold ${den.depth} stage${den.depth === 1 ? '' : 's'}: the monsters take one back every ${plan.tier.regrowDays} days.</div>` : '';
  const relic = plan.tier.relics > 0 ? `<br>A relic: every soldier +${Math.round(m.relicPower * 100 * plan.tier.relics)}% for good.` : '';
  return `<div class="head"><h2 class="px-title">${title}</h2><span>${tierPips(plan.tierNo)} <b>${escapeHtml(plan.tier.name)}</b> <button data-close>✕</button></span></div>
    <div class="cols">
      <div class="px-parchment"><h3>Down the cave</h3>${stages}
        <div class="small muted" style="margin-top:4px">One fight after another; wounds carry over. Win them all to clear the cave for good. Pull back and you keep the stages you took, for a while.</div>${held}</div>
      <div class="px-parchment"><h3>What it takes</h3>
        <div class="small">Soldiers: at least <b>${plan.tier.minSoldiers}</b> fit, in free squads (you have ${plan.soldiers}, power ${plan.power.toFixed(0)} against ${left.toFixed(0)} in all).</div>
        <div class="small">Supplies, paid when they set out: <b>${list(w, plan.supplies)}</b>.</div>
        <div class="small muted">Every free squad goes. Raids from other dens still come while they are away.</div>
        <h3 style="margin-top:8px">The reward</h3>
        <div class="small">Loot: ${list(w, plan.tier.loot) || 'none'}, plus the monsters' ${Object.keys(kind?.drops ?? {}).map((r) => resName(w, r)).join(' and ')}.${relic}</div>
        <div class="small">It becomes your <b>${escapeHtml(kind?.site.name ?? 'site')}</b>: ${list(w, kind?.site.perDay ?? {}, plan.tier.siteMult, 1)} every day, and no more raids.</div>
      </div>
    </div>
    <div class="foot"><span>${status}</span><button class="go" data-go ${plan.error || den.expedition ? 'disabled' : ''} title="Pay the supplies and send every free squad down the cave.">⚔ Launch expedition</button></div>`;
}

export function renderExpedition(w: World, realm: Realm): void {
  if (!E.open) return;
  const den = w.dens.find((d) => d.id === E.denId);
  if (!den) return closeExpedition();
  const squads = realm.squads.map((s) => `${s.id}${s.state}${s.order.kind}`).join();
  const key = `${JSON.stringify(den)}|${squads}|${Math.round(realm.stock.coin ?? 0)}|${Math.round(realm.stock.grain ?? 0)}`;
  if (key === E.key) return;
  E.key = key;
  box.innerHTML = `<div class="win px-panel">${body(w, realm, den)}</div>`;
}

box.addEventListener('click', (e) => {
  const t = e.target as HTMLElement;
  if (t === box || t.closest('button[data-close]')) return closeExpedition();
  if (t.closest('button[data-go]')) {
    send({ type: 'ClearDen', realmId: myRealm()!.id, denId: E.denId, mode: 'expedition' });
    E.key = '';
  }
});
