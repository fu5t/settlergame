// Events: the pop-up in the middle of the screen, the Events tab, and the story.
import { goalProgress, missingForOption, nextGoals, villageEventText, type World } from '@game/sim';
import { type Realm } from '@game/shared';
import { play } from '../sound';
import { S } from './state';
import { effectsText, escapeHtml } from './hud';
import { $ } from './core';
import { send } from '../main';

// ---- Events: a pop-up in the middle of the screen, and the Events tab ----
/** One event card: title, story, and a button per choice with its cost and effects. */
function eventCard(world: World, realm: Realm, pending: Realm['events'][number], popup = false): string {
  const def = S.config!.events.list[pending.event];
  if (!def) return '';
  const tx = (s: string) => villageEventText(world, realm, s, pending.ctx);
  const cost = (c: Record<string, number> | undefined) =>
    Object.entries(c ?? {})
      .map(([r, n]) => `${n} ${S.config!.resources[r]?.name.toLowerCase() ?? r}`)
      .join(', ');
  return (
    `<div class="card" data-uid="${pending.uid}"><h4>${escapeHtml(tx(def.title))}</h4><p>${escapeHtml(tx(def.text))}</p><div class="opts">` +
    def.options
      .map((o, i) => {
        const missing = missingForOption(world, realm, def, i);
        const c = cost(o.cost);
        const note = [c ? `Costs ${c}.` : 'Free.', effectsText(o.effects), o.safe ? 'Safe choice: taken by itself if nobody decides.' : '', missing.length ? `Need ${missing.join(', ')}.` : ''].filter(Boolean).join(' ');
        return `<button data-opt="${i}" class="${o.safe ? 'safe' : ''}"${missing.length ? ' disabled' : ''}>${escapeHtml(tx(o.label))}<span class="c">${escapeHtml(note)}</span></button>`;
      })
      .join('') +
    `</div><div class="left muted" id="${popup ? 'pleft' : 'left'}-${pending.uid}"></div>${popup ? `<div class="later"><button data-later="${pending.uid}">Decide later</button><span class="muted small">It waits in the Story tab (V).${realm.events.length > 1 ? ` ${realm.events.length - 1} more waiting.` : ''}</span></div>` : ''}</div>`
  );
}
/** Events the player pushed aside with "Decide later" (they stay in the Events tab). */
export const laterEvents = new Set<number>();
export function renderEventPopup(world: World, realm: Realm): void {
  const el = $('evpop');
  const pending = realm.events.find((p) => !laterEvents.has(p.uid));
  const def = pending ? S.config!.events.list[pending.event] : undefined;
  const key = pending && def ? `${pending.uid}:${def.options.map((_, i) => missingForOption(world, realm, def, i).join(',')).join('|')}:${realm.events.length}` : '';
  if (key !== S.popupKey) {
    if (pending && !S.popupKey.startsWith(`${pending.uid}:`)) play('event');
    S.popupKey = key;
    el.innerHTML = pending ? `<div class="evbox"><div class="evhead">${def?.cave ? 'Down in the cave' : `A decision for ${escapeHtml(realm.name)}`}</div>${eventCard(world, realm, pending, true)}</div>` : '';
    el.classList.toggle('hidden', !pending);
  }
  if (pending) {
    const left = document.getElementById(`pleft-${pending.uid}`);
    const daysLeft = Math.max(0, (pending.deadline - S.snap!.tick) / S.config!.time.ticksPerDay);
    if (left) left.textContent = `${daysLeft.toFixed(1)} game days to decide${S.snap!.speed === 0 ? ' (paused: the clock is stopped)' : ''}.`;
  }
}
$('evpop').addEventListener('click', (e) => {
  const t = e.target as HTMLElement;
  const later = t.closest<HTMLElement>('[data-later]');
  if (later) {
    laterEvents.add(Number(later.dataset.later));
    S.popupKey = '#';
    return;
  }
  const b = t.closest<HTMLButtonElement>('button[data-opt]');
  const card = t.closest<HTMLElement>('[data-uid]');
  if (b && card && !b.disabled) {
    send({ type: 'ChooseEvent', realmId: S.welcome!.realmId, uid: Number(card.dataset.uid), option: Number(b.dataset.opt) });
    laterEvents.add(Number(card.dataset.uid));
    S.popupKey = '#';
  }
});
export function renderEvents(world: World, realm: Realm) {
  const el = $('events');
  // Rebuild the buttons only when something on them changes (rebuilding eats clicks).
  const key = realm.events.map((p) => `${p.uid}:${(S.config!.events.list[p.event]?.options ?? []).map((_, i) => missingForOption(world, realm, S.config!.events.list[p.event]!, i).join(',')).join('|')}`).join(';');
  if (key !== S.eventKey) {
    S.eventKey = key;
    el.innerHTML = realm.events.length
      ? realm.events
          .map((pending) => eventCard(world, realm, pending))
          .join('')
      : '<div class="muted">Nothing to decide right now. When something happens that needs you, it shows up here and the tab lights up. Play never stops for it: if you do not decide in time, the safe choice is taken.</div>';
  }
  renderStory(world, realm);
  for (const p of realm.events) {
    const left = document.getElementById(`left-${p.uid}`);
    const daysLeft = Math.max(0, (p.deadline - S.snap!.tick) / S.config!.time.ticksPerDay);
    if (left) left.textContent = `${daysLeft.toFixed(1)} game days to decide${S.snap!.speed === 0 ? ' (paused: the clock is stopped)' : ''}.`;
  }
}
/** Below the decisions: stories still unfolding, every goal, and recent events. */
let storyKey = '';
function renderStory(world: World, realm: Realm): void {
  const el = $('story');
  const day = Math.floor(S.snap!.tick / S.config!.time.ticksPerDay);
  // News about another village stays a surprise: only who it is about shows.
  const coming = realm.scheduled.map((x) => ({ title: x.ctx?.realm !== undefined ? villageEventText(world, realm, 'News about {realm}', x.ctx) : (S.config!.events.list[x.event]?.title ?? x.event), days: Math.max(0, x.day - day) }));
  const past = S.snap!.log.filter((e) => e.realmId === realm.id && e.type === 'event').slice(-8).reverse();
  const goals = S.config!.goals;
  const key = `${coming.map((c) => c.title + c.days).join()}|${past.map((e) => e.id).join()}|${realm.goals.length}|${nextGoals(world, realm, 1)[0]?.id ?? ''}`;
  if (key === storyKey) return;
  storyKey = key;
  const done = new Set(realm.goals);
  const next = new Set(nextGoals(world, realm, 3).map((g) => g.id));
  el.innerHTML = `
    <div><h3>Stories in progress</h3>${
      coming.length
        ? coming.map((c) => `<div class="srow"><b>${escapeHtml(c.title)}</b> <span class="muted">continues in about ${c.days} day${c.days === 1 ? '' : 's'}</span></div>`).join('')
        : '<div class="muted small">No story is waiting to continue. Some choices start a chain: the next part arrives days later.</div>'
    }</div>
    <div><h3>Goals <span class="muted small">${realm.goals.length}/${goals.length}</span></h3>${goals
      .map((g) => {
        const state = done.has(g.id) ? 'done' : next.has(g.id) ? 'now' : 'later';
        const [now, need] = state === 'now' ? goalProgress(world, realm, g) : [0, 0];
        return `<div class="srow g-${state}">${state === 'done' ? '✓' : state === 'now' ? '▸' : '·'} ${escapeHtml(g.text)}${state === 'now' && need > 1 ? ` <span class="muted">${Math.min(now, need)}/${need}</span>` : ''}${state === 'now' ? `<div class="muted small">${escapeHtml(g.hint)}</div>` : ''}</div>`;
      })
      .join('')}</div>
    <div><h3>Recent events</h3>${past.length ? past.map((e) => `<div class="srow small">${escapeHtml(e.message)}</div>`).join('') : '<div class="muted small">Nothing yet.</div>'}</div>`;
}
$('events').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-opt]');
  const card = (e.target as HTMLElement).closest<HTMLElement>('[data-uid]');
  if (b && card && !b.disabled) send({ type: 'ChooseEvent', realmId: S.welcome!.realmId, uid: Number(card.dataset.uid), option: Number(b.dataset.opt) });
});
