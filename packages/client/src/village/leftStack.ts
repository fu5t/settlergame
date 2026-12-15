// The left stack under the Goals box: the "Starving!"-type warning, the crown's orders (with the same
// buttons as the world map's You tab), and (from their own modules) war and raid chips. Nothing here floats
// over the map or the top bar.
import { taskProblem } from '@game/sim';
import { grandView } from '../main';
import { escapeHtml as esc } from './hud';

const stack = document.getElementById('lstack')!;
const warn = document.getElementById('warn');
if (warn) stack.appendChild(warn);
const box = document.createElement('div');
box.id = 'crownbox';
stack.appendChild(box);
const style = document.createElement('style');
style.textContent = `
#crownbox:empty { display: none; }
#crownbox { background-color: rgba(43, 33, 23, 0.95); border: 4px solid #6b4f2e; font-size: 12px; }
#crownbox .ch { display: flex; justify-content: space-between; padding: 4px 8px; cursor: pointer; color: var(--px-gold, #e0b050); font-weight: bold; letter-spacing: 1px; }
#crownbox .cb { padding: 4px 8px 6px; border-top: 2px solid rgba(0,0,0,0.4); }
#crownbox .cb .acts { display: flex; gap: 4px; margin-top: 4px; flex-wrap: wrap; }
#crownbox.closed .cb { display: none; }
`;
document.head.appendChild(style);

let open = localStorage.getItem('untitled-crown-open') !== '0';
let lastKey = '';

export function renderCrownBox(): void {
  const w = grandView.world;
  const me = w ? grandView.me() : undefined;
  const t = me?.task;
  if (!w || !me || !t) {
    if (lastKey !== '') box.innerHTML = '';
    lastKey = '';
    return;
  }
  const days = Math.max(0, t.due - w.day);
  const tp = taskProblem(w, me) ?? '';
  const key = JSON.stringify([open, t.text, days, tp]);
  if (key === lastKey) return;
  lastKey = key;
  box.classList.toggle('closed', !open);
  const reward = `favour +${t.reward.favour}, prestige +${t.reward.prestige}${t.reward.gold ? `, ${t.reward.gold} gold` : ''}`;
  const first =
    t.kind === 'lair'
      ? t.province !== undefined ? `<button data-c="look">Show the lair</button>` : ''
      : `<button data-c="deliver"${tp ? ` disabled title="${esc(tp)}"` : ''}>${t.kind === 'gold' ? `Pay ${t.amount} gold` : `Report ${t.amount} soldiers`}</button>`;
  box.innerHTML = `<div class="ch" title="Click to ${open ? 'hide' : 'show'}">CROWN ORDERS <span>${open ? '▾' : '▸'}</span></div>
    <div class="cb"><b>${esc(t.text)}</b><div class="muted">Reward: ${reward}. ${Math.ceil(days / 30)} months left; if it lapses, favour -4.${tp && t.kind !== 'lair' ? ` ${esc(tp)}` : ''}</div>
    <div class="acts">${first}<button data-c="refuse">Refuse (favour -2)</button></div></div>`;
}

box.addEventListener('click', (e) => {
  const el = e.target as HTMLElement;
  if (el.closest('.ch')) {
    open = !open;
    localStorage.setItem('untitled-crown-open', open ? '1' : '0');
    lastKey = '';
    return renderCrownBox();
  }
  const b = el.closest<HTMLButtonElement>('button[data-c]');
  if (!b || b.disabled) return;
  const t = grandView.me()?.task;
  if (b.dataset.c === 'look' && t?.province !== undefined) {
    grandView.showScope('world');
    grandView.select(t.province, true);
  } else if (b.dataset.c === 'deliver' || b.dataset.c === 'refuse') {
    grandView.command({ type: 'CrownTask', action: b.dataset.c } as never);
  }
});
