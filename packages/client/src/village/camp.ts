// Camp pop-up: what your scouts know of a living camp, and the ways to deal with it (scout, attack, wait for
// the patrol to leave, ambush, lure, pay off, trade). Opened from a den card in the Soldiers tab.
// The server checks everything again when you press a button; this only shows the options.
import { type Den, type Realm } from '@game/shared';
import { campOptions, campSummary, denLabel, scoutLine, type World } from '@game/sim';
import { send, worldView, myRealm } from '../main';
import { escapeHtml } from './hud';
import { openExpedition } from './expedition';

const C = { open: false, denId: -1, key: '' };

const box = document.createElement('div');
box.id = 'campopts';
box.className = 'hidden';
document.body.appendChild(box);
const style = document.createElement('style');
style.textContent = `
#campopts { position: fixed; inset: 0; z-index: 13; display: flex; align-items: center; justify-content: center; background: rgba(8, 9, 12, 0.55); }
#campopts.hidden { display: none; }
#campopts .win { width: 560px; max-width: calc(100vw - 20px); max-height: calc(100vh - 30px); overflow-y: auto; padding: 10px; }
#campopts .head { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 8px; }
#campopts .head h2 { margin: 0; font-size: 20px; }
#campopts .px-parchment { padding: 8px; margin-bottom: 8px; }
#campopts .opt { display: grid; grid-template-columns: 1fr auto; gap: 8px; align-items: center; padding: 5px 0; border-top: 1px solid rgba(0,0,0,.15); }
#campopts .opt:first-child { border-top: 0; }
#campopts .opt .why { color: #a02818; font-size: 12px; }
#campopts .opt .cost { font-size: 12px; opacity: .8; }
`;
document.head.appendChild(style);

export function isCampOpen(): boolean {
  return C.open;
}

export function openCamp(denId: number): void {
  C.open = true;
  C.denId = denId;
  C.key = '';
  box.classList.remove('hidden');
  const w = worldView();
  const realm = myRealm();
  if (w && realm) renderCamp(w, realm);
}

export function closeCamp(): void {
  C.open = false;
  box.classList.add('hidden');
}

function body(w: World, realm: Realm, den: Den): string {
  const known = scoutLine(w, den, realm.id);
  const opts = campOptions(w, realm, den)
    .map(
      (o) => `<div class="opt"><div><b>${escapeHtml(o.label)}</b>${o.cost ? ` <span class="cost">(${escapeHtml(o.cost)})</span>` : ''}<div class="small">${escapeHtml(o.desc)}</div>${o.problem ? `<div class="why">${escapeHtml(o.problem)}</div>` : ''}</div><button data-opt="${o.id}" ${o.problem ? 'disabled' : ''}>${escapeHtml(o.label)}</button></div>`,
    )
    .join('');
  const deal = den.truce && den.truce.realmId === realm.id ? `<div class="small">A deal is in force (${den.truce.kind === 'paid' ? 'paid off' : 'trading'}).</div>` : '';
  const plan = den.plan && den.plan.realmId === realm.id ? `<div class="small">Plan: ${den.plan.kind}.</div>` : '';
  return `
    <div class="head"><h2>${escapeHtml(denLabel(w, den))}</h2><button data-close>Close</button></div>
    <div class="px-parchment">
      <div class="small"><b>Seen now:</b> ${escapeHtml(campSummary(w, den) || 'no camp here')}.</div>
      <div class="small"><b>Scout report:</b> ${known ? escapeHtml(known) : '<span class="muted">none yet. Scout it to learn how many live there, who leads them and when they go out.</span>'}</div>
      ${deal}${plan}
    </div>
    <div class="px-parchment">${opts}
      <div class="opt"><div><b>Cave expedition</b><div class="small">Clear it for good: stages and a boss.</div></div><button data-exp>Plan expedition</button></div>
    </div>`;
}

export function renderCamp(w: World, realm: Realm): void {
  if (!C.open) return;
  const den = w.dens.find((d) => d.id === C.denId);
  if (!den) return closeCamp();
  const squads = realm.squads.map((s) => `${s.id}${s.state}${s.order.kind}`).join();
  const key = `${JSON.stringify([den.scout, den.truce, den.plan, den.threat])}|${squads}|${Math.round(realm.stock.coin ?? 0)}|${Math.round(w.tick / 60)}`;
  if (key === C.key) return;
  C.key = key;
  box.innerHTML = `<div class="win px-panel">${body(w, realm, den)}</div>`;
}

box.addEventListener('click', (e) => {
  const t = e.target as HTMLElement;
  if (t === box || t.closest('button[data-close]')) return closeCamp();
  if (t.closest('button[data-exp]')) {
    closeCamp();
    return openExpedition(C.denId);
  }
  const b = t.closest<HTMLButtonElement>('button[data-opt]');
  if (b && !b.disabled) {
    send({ type: 'CampOption', realmId: myRealm()!.id, denId: C.denId, option: b.dataset.opt! });
    C.key = '';
  }
});
