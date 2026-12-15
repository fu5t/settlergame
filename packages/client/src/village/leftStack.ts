// The left stack under the Goals box: the "Starving!"-type warning, the crown's orders (with the same
// buttons as the world map's You tab), and (from their own modules) war and raid chips. Nothing here floats
// over the map or the top bar.
import { taskProblem } from '@game/sim';
import type { GrandConfig } from '@game/sim';
import { grandView } from '../main';
import { escapeHtml as esc, toast } from './hud';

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
const rbox = document.createElement('div');
rbox.id = 'rankbox';
stack.insertBefore(rbox, box);
style.textContent += `
#rankbox:empty { display: none; }
#rankbox { background-color: rgba(43, 33, 23, 0.95); border: 4px solid #8a6a2e; font-size: 12px; padding: 4px 8px 6px; }
#rankbox .rh { color: var(--px-gold, #e0b050); font-weight: bold; letter-spacing: 1px; }
#rankbox .acts { margin-top: 4px; }
`;
document.head.appendChild(style);
let rankKey = '';
let seenRank = localStorage.getItem('untitled-last-rank') ?? '';

/** What your rank gives you here: the title, last month's province taxes, and the levy button (at war). */
function renderRankBox(): void {
  const w = grandView.world;
  const me = w ? grandView.me() : undefined;
  const def = me && w ? (w.config as GrandConfig).ranks[me.rank] : undefined;
  if (!w || !me || !def || def.tier < 1 || !me.village) {
    if (rankKey) rbox.innerHTML = '';
    rankKey = '';
    return;
  }
  if (seenRank && seenRank !== me.rank) toast(`You are now ${def.name}! See the rank box on the left for what it gives you.`, true);
  if (seenRank !== me.rank) localStorage.setItem('untitled-last-rank', me.rank);
  seenRank = me.rank;
  const n = me.nation === null ? undefined : w.nations[me.nation];
  const atWar = !!n && w.wars.some((x) => x.attackers.includes(n.id) || x.defenders.includes(n.id));
  const prov = w.provinces[me.village.province]?.name ?? '';
  const inc = Math.round(me.rankIncome ?? 0);
  const mult = def.levyMult ?? 1;
  const key = JSON.stringify([me.rank, inc, Math.floor(me.gold), atWar, me.levy !== null, me.village.men]);
  if (key === rankKey) return;
  rankKey = key;
  const levy =
    me.levy !== null
      ? `<button data-r="home" title="Costs 8 favour">Call the levy home</button>`
      : atWar
        ? `<button data-r="levy"${me.village.men < 3 ? ' disabled title="Needs 3 soldiers in the village"' : ''}>Raise the levy (x${mult})</button>`
        : `<span class="muted">Levy: the realm is at peace.</span>`;
  rbox.innerHTML = `<div class="rh">${esc(def.name.toUpperCase())} OF ${esc(prov.toUpperCase())}</div>
    <div>Province taxes: <b>+${inc} gold</b> last month (you keep ${Math.round(def.taxShare * 100)}%). Purse: ${Math.floor(me.gold)} gold.</div>
    <div class="muted">You may raise ${mult === 1 ? 'your village\'s men' : mult + 'x your village\'s men'} for the realm's wars.</div>
    <div class="acts">${levy}</div>`;
}
rbox.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-r]');
  if (!b || b.disabled) return;
  grandView.command({ type: 'SendLevy', send: b.dataset.r === 'levy' } as never);
});

let open = localStorage.getItem('untitled-crown-open') !== '0';
let lastKey = '';

export function renderCrownBox(): void {
  renderRankBox();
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
