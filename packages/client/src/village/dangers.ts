// Danger markers: every raid that is gathering or on its way is a lasting, clickable marker. A strip of
// buttons (top of the map) lists them, clicking one (or the red sign on the map) highlights the threat and
// opens a small card: what is coming, roughly how many, where from, what it goes for and when.
// Sizes are rough words on purpose: no exact numbers.
import { type DenBattle, type Incident } from '@game/shared';
import { directionFrom, hutOf } from '@game/sim';
import { S } from './state';
import { worldView, myRealm } from '../main';
import { escapeHtml } from './hud';
import { centerCam } from '../iso';
import { canvas, cam } from './core';

export interface Danger {
  key: string;
  /** Gathering (warning) or on its way / at the target (raid). */
  phase: 'gathering' | 'marching' | 'plundering';
  /** Where the red sign sits. */
  x: number;
  y: number;
  /** What it goes for, and where. */
  what: string;
  tx: number;
  ty: number;
  who: string;
  count: number;
  from: string;
  /** Ticks until it sets off (gathering) or null. */
  dueIn: number | null;
  denId: number | undefined;
}

/** A rough size in words. */
export function sizeWord(n: number): string {
  return n <= 2 ? 'a few' : n <= 4 ? 'a small band' : n <= 6 ? 'a big band' : 'a horde';
}

export function activeDangers(): Danger[] {
  const snap = S.snap;
  const realm = myRealm();
  const world = worldView();
  if (!snap || !realm || !world) return [];
  const tpd = world.config.time.ticksPerDay;
  const hut = hutOf(world, realm);
  const out: Danger[] = [];
  const onDen = new Set<number>();
  for (const b of (snap.battles ?? []) as DenBattle[]) {
    if (b.kind !== 'raid' || !b.raid || b.realmId !== realm.id || b.foes.length === 0) continue;
    const den = snap.dens.find((d) => d.id === b.denId);
    onDen.add(b.denId);
    const lead = b.foes[0]!;
    out.push({
      key: `raid${b.id}`, phase: b.raid.at !== undefined ? 'plundering' : 'marching', x: Math.round(lead.x), y: Math.round(lead.y),
      what: b.raid.what, tx: b.raid.tx, ty: b.raid.ty, who: b.label ?? 'Raiders', count: b.foes.length,
      from: den ? directionFrom(hut, den) : directionFrom(hut, lead), dueIn: null, denId: b.denId,
    });
  }
  for (const i of snap.incidents as Incident[]) {
    if (i.kind !== 'warning' || i.realmId !== realm.id || i.denId === undefined || onDen.has(i.denId) || i.tx === undefined) continue;
    out.push({
      key: `warn${i.denId}`, phase: 'gathering', x: i.x, y: i.y, what: i.what ?? 'the village', tx: i.tx, ty: i.ty!, who: i.who ?? 'Monsters',
      count: i.count ?? 3, from: i.from ?? 'nearby', dueIn: Math.max(0, (i.due ?? i.tick) - snap.tick), denId: i.denId,
    });
  }
  void tpd;
  return out;
}

/** The danger picked now, if it is still active. */
export function pickedDanger(): Danger | null {
  if (!S.dangerKey) return null;
  return activeDangers().find((d) => d.key === S.dangerKey) ?? null;
}

/** What the map highlights. */
export function dangerFocus(): { x: number; y: number; tx: number; ty: number } | null {
  const d = pickedDanger();
  return d ? { x: d.x, y: d.y, tx: d.tx, ty: d.ty } : null;
}

/** A click on the map near a red sign picks that danger. */
export function dangerAt(t: { x: number; y: number }): Danger | null {
  return activeDangers().find((d) => Math.abs(d.x - t.x) <= 1.6 && Math.abs(d.y - t.y) <= 2.2) ?? null;
}

export function pickDanger(key: string | null, look = false): void {
  S.dangerKey = key;
  const d = pickedDanger();
  if (d && look) centerCam(cam, canvas.width, canvas.height, d.x, d.y);
  if (d) S.flash = { x: d.x, y: d.y, until: performance.now() + 1200 };
  lastKey = '';
}

const PHASE: Record<Danger['phase'], string> = { gathering: 'Gathering', marching: 'On the march', plundering: 'At your village' };

function timing(d: Danger, tpd: number): string {
  if (d.phase === 'plundering') return 'Now: they are plundering.';
  if (d.phase === 'marching') return 'Already on the way: they will reach it soon.';
  const days = (d.dueIn ?? 0) / tpd;
  return days < 0.5 ? 'Very soon, within hours.' : days < 1.5 ? 'About a day away.' : `About ${Math.round(days)} days away.`;
}

const bar = document.createElement('div');
bar.id = 'dangerbar';
(document.getElementById('lstack') ?? document.body).appendChild(bar);
const card = document.createElement('div');
card.id = 'dangercard';
card.className = 'px-panel hidden';
document.body.appendChild(card);
const style = document.createElement('style');
style.textContent = `
#dangerbar { display: flex; flex-direction: column; gap: 4px; }
#dangerbar:empty { display: none; }
#dangerbar button { background: #3a1410; color: #ffd9cf; border: 2px solid #e8402a; padding: 3px 8px; font-size: 12px; cursor: pointer; border-radius: 0; text-align: left; }
#dangerbar button.sel { background: #e8402a; color: #fff; }
#dangercard { position: fixed; top: 60px; left: 292px; z-index: 11; width: 300px; padding: 8px; font-size: 12px; }
#dangercard.hidden { display: none; }
#dangercard h3 { margin: 0 0 4px; font-size: 15px; color: #e8402a; display: flex; justify-content: space-between; }
#dangercard .row { margin: 2px 0; }
`;
document.head.appendChild(style);

let lastKey = '';
export function renderDangers(): void {
  const world = worldView();
  if (!world) return;
  const list = activeDangers();
  if (S.dangerKey && !list.some((d) => d.key === S.dangerKey)) S.dangerKey = null;
  const tpd = world.config.time.ticksPerDay;
  const key = JSON.stringify([list.map((d) => [d.key, d.phase, d.count, Math.round((d.dueIn ?? 0) / (tpd / 4))]), S.dangerKey]);
  if (key === lastKey) return;
  lastKey = key;
  bar.innerHTML = list.map((d) => `<button data-danger="${d.key}" class="${d.key === S.dangerKey ? 'sel' : ''}" title="Click to look at this threat">⚠ ${escapeHtml(d.who)}: ${PHASE[d.phase]}</button>`).join('');
  const d = list.find((x) => x.key === S.dangerKey);
  if (!d) return card.classList.add('hidden');
  card.classList.remove('hidden');
  card.innerHTML = `<h3><span>${escapeHtml(d.who)} raid</span><button data-close>Close</button></h3>
    <div class="row"><b>${PHASE[d.phase]}.</b> ${timing(d, tpd)}</div>
    <div class="row"><b>Size:</b> ${sizeWord(d.count)}</div>
    <div class="row"><b>Coming from:</b> the ${escapeHtml(d.from)}</div>
    <div class="row"><b>Going for:</b> ${escapeHtml(d.what)}</div>
    <div class="row muted">Put a squad on Guard near ${escapeHtml(d.what)}, or meet them on the road.</div>`;
}

bar.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-danger]');
  if (b) pickDanger(S.dangerKey === b.dataset.danger ? null : b.dataset.danger!, true);
  renderDangers();
});
card.addEventListener('click', (e) => {
  if ((e.target as HTMLElement).closest('button[data-close]')) {
    pickDanger(null);
    renderDangers();
  }
});
