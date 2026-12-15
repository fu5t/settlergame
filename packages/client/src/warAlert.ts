// "War has been declared on you": a pop-up that stays until dismissed, plus a lasting button in a strip
// at the top of the screen for as long as the war lasts. Fed by the village view (village wars) and the
// world map (nation wars). The button reopens the card, which can open the Peace talks.
import { escapeHtml } from './village/hud';

export interface WarEntry {
  /** Stable id, e.g. `v12` (village war with realm 12) or `g5` (world war 5). */
  key: string;
  /** Who declared it. */
  who: string;
  /** The reason (casus belli) in plain words. */
  why: string;
  /** Opens the Peace talks for this war. */
  talks: () => void;
  /** Looks at the enemy (optional). */
  look?: () => void;
}

const sources = new Map<string, WarEntry[]>();
const seen = new Set<string>();
let open: string | null = null;
let lastKey = '';

const bar = document.createElement('div');
bar.id = 'warbar';
(document.getElementById('lstack') ?? document.body).prepend(bar);
const pop = document.createElement('div');
pop.id = 'warpop';
pop.className = 'px-panel hidden';
document.body.appendChild(pop);
const style = document.createElement('style');
style.textContent = `
#warbar { display: flex; flex-direction: column; gap: 4px; }
#warbar:empty { display: none; }
#warbar button { background: #5a0f0a; color: #fff; border: 2px solid #ff5a3c; padding: 3px 8px; font-size: 12px; cursor: pointer; border-radius: 0; text-align: left; }
#warpop { position: fixed; top: 22%; left: 50%; transform: translateX(-50%); z-index: 40; width: 340px; padding: 12px; font-size: 13px; border: 4px solid #ff5a3c; }
#warpop.hidden { display: none; }
#warpop h2 { margin: 0 0 6px; font-size: 18px; color: #c0301a; }
#warpop .row { margin: 4px 0; }
#warpop .btns { display: flex; gap: 6px; margin-top: 10px; }
#warpop button { cursor: pointer; border-radius: 0; }
`;
document.head.appendChild(style);

/** A view reports every war against the player it knows of (replaces that view's earlier list). */
export function syncWars(source: string, entries: WarEntry[]): void {
  sources.set(source, entries);
  const all = [...sources.values()].flat();
  for (const e of all) {
    if (!seen.has(e.key)) {
      seen.add(e.key);
      if (!open) open = e.key;
    }
  }
  render(all);
}

function render(all: WarEntry[]): void {
  if (open && !all.some((e) => e.key === open)) open = null;
  const key = JSON.stringify([all.map((e) => [e.key, e.who, e.why]), open]);
  if (key === lastKey) return;
  lastKey = key;
  bar.innerHTML = all.map((e) => `<button data-war="${e.key}" title="War was declared on you: click for details">⚔ At war: ${escapeHtml(e.who)}</button>`).join('');
  const e = all.find((x) => x.key === open);
  if (!e) return void pop.classList.add('hidden');
  pop.classList.remove('hidden');
  pop.innerHTML = `<h2>⚔ ${escapeHtml(e.who)} declared war on you!</h2>
    <div class="row"><b>Their reason:</b> ${escapeHtml(e.why)}.</div>
    <div class="row">Raise your soldiers and guard your village, or ask for peace.</div>
    <div class="btns"><button class="px-btn" data-act="talks">Peace talks</button>${e.look ? '<button class="px-btn" data-act="look">Look at them</button>' : ''}<button class="px-btn" data-act="close">Dismiss</button></div>`;
}

function current(): WarEntry | undefined {
  return [...sources.values()].flat().find((x) => x.key === open);
}

bar.addEventListener('click', (ev) => {
  const b = (ev.target as HTMLElement).closest<HTMLButtonElement>('button[data-war]');
  if (!b) return;
  open = open === b.dataset.war ? null : b.dataset.war!;
  lastKey = '';
  render([...sources.values()].flat());
});
pop.addEventListener('click', (ev) => {
  const a = (ev.target as HTMLElement).closest<HTMLElement>('[data-act]')?.dataset.act;
  if (!a) return;
  const e = current();
  if (a === 'talks') e?.talks();
  if (a === 'look') e?.look?.();
  if (a === 'close' || a === 'talks') open = null;
  lastKey = '';
  render([...sources.values()].flat());
});
