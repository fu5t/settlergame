// "You own this village": how you came to own it, how firmly you hold it, what it gives you and what you can do.
// One card, used in the world-map province pane (with buttons) and in the look-inside overlay (read only).
import type { GrandWorld, Province } from '@game/shared';
import { cKey, leaderIf, nKey, subjectOf, villageControl, garrisonOf } from '@game/sim';
import { esc, num } from './common';
import { btn } from './paneYou';
import type { GrandView } from './view';

export interface Owned {
  /** Short label of how it is yours. */
  how: string;
  /** One plain sentence on what that means. */
  note: string;
}

/** How the player holds this province's village, or null when they do not. */
export function ownership(gv: GrandView, p: Province): Owned | null {
  const w = gv.world;
  const me = gv.me();
  const mine = gv.myNation();
  if (!w || !me) return null;
  const v = w.villages?.[p.id];
  if (me.village?.province === p.id) return { how: 'Your home village', note: 'You lead it yourself.' };
  if (mine) {
    if (p.controller === mine.id && p.owner !== mine.id) return { how: 'Occupied', note: 'Your army holds it in the war. It pays you part of its tax until peace is made or it is freed.' };
    if (p.owner === mine.id) {
      if (p.lord === me.id) return { how: 'Held by you for the crown', note: 'You hold this land as its lord.' };
      return p.cores.includes(mine.id)
        ? { how: 'Realm land', note: 'Part of your realm; its people count it as theirs to serve.' }
        : { how: 'Conquered', note: 'Taken by force and not yet a core of your realm, so its people are restless and pay less willingly.' };
    }
    const sub = p.owner === null ? undefined : subjectOf(w, p.owner);
    if (sub && sub.overlord === mine.id) return { how: 'Vassal land', note: `Ruled by your vassal ${w.nations[sub.subject]?.name ?? ''}; it sends you tribute.` };
  }
  if (v?.backer === cKey(me.id) && v.leader !== null) return { how: 'Your figure leads it', note: 'You installed or backed its leader. Orders pass through them, but you do not own the land.' };
  return null;
}

/** Monthly gold the player gets from here, with its source, or null. */
function income(gv: GrandView, w: GrandWorld, p: Province, how: string): string | null {
  const cfg = gv.cfg!;
  const base = p.dev.tax * cfg.economy.taxPerDev * (1 - p.devastation / 100);
  if (how === 'Occupied') return `about ${num(base * (cfg.occupation?.taxShare ?? 0))} gold a month (occupation share of its tax)`;
  if (how === 'Realm land' || how === 'Conquered') return `about ${num(base)} gold a month in tax`;
  if (how === 'Vassal land') {
    const s = p.owner === null ? undefined : subjectOf(w, p.owner);
    return s ? `${Math.round(s.tribute * 100)}% of ${esc(w.nations[s.subject]?.name ?? '')}'s income as tribute` : null;
  }
  return null;
}

export function ownedCard(gv: GrandView, p: Province, actions: boolean): string {
  const w = gv.world!;
  const me = gv.me()!;
  const o = ownership(gv, p);
  const v = w.villages?.[p.id];
  if (!o || !v) return '';
  const mine = gv.myNation();
  const ruler = !!mine && mine.ruler === me.id;
  const key = ruler ? nKey(mine!.id) : cKey(me.id);
  const c = villageControl(w, v, key);
  const leader = leaderIf(w, v);
  const pay = income(gv, w, p, o.how);
  const men = Math.round(garrisonOf(w, v, key));
  const sub = o.how === 'Vassal land' && p.owner !== null ? subjectOf(w, p.owner) : undefined;
  const bar = (label: string, x: number, bad = false) => `<div class="small">${label} ${Math.round(x)}<div class="bar"><i style="width:${x}%${bad ? ';background:var(--bad,#c44)' : ''}"></i></div></div>`;
  const rows = [
    `<div class="small"><b>${esc(o.how)}.</b> ${esc(o.note)}</div>`,
    `<div class="small">${Math.round(v.pop)} people, ${Math.round(v.men)} fighters, <b>${men}</b> of your men here. Leader: ${leader ? `${esc(leader.name)} ${esc(leader.dynasty)}` : '<span class="muted">none yet</span>'}.</div>`,
    bar('Physical control', c.physical),
    bar('Leadership control', c.leadership),
    bar('Food', v.food),
    bar('Unrest', p.unrest, p.unrest > 50),
    pay ? `<div class="small">You receive: ${pay}.</div>` : `<div class="small muted">It pays you nothing directly.</div>`,
    p.revolt ? '<div class="small bad">Rebels hold it right now: no tax or men come from here.</div>' : '',
    sub ? `<div class="small">Vassal loyalty ${Math.round(sub.loyalty)}${sub.integrate !== null ? `, being absorbed ${Math.round(sub.integrate)}%` : ''}.</div>` : '',
  ];
  if (actions) {
    const btns: string[] = [];
    if (ruler && p.owner === mine!.id) {
      const kinds: [string, string][] = [['tribute', 'Collect tribute'], ['levy', 'Levy men'], ['aid', 'Send aid'], ['garrison', 'Post garrison']];
      for (const [k, label] of kinds) {
        btns.push(btn(gv, label, { type: 'Directive', province: p.id, kind: k, action: 'send' }, ''));
      }
    }
    if (sub) btns.push(btn(gv, 'Release vassal', { type: 'Diplomacy', action: 'release', target: sub.subject }, '', 'title="Let them go free."'));
    if (btns.length) rows.push(`<div class="row-btns">${btns.join('')}</div>`);
    rows.push('<div class="muted small">More orders and ways to win its leaders are below.</div>');
  }
  return `<section class="owned"><h3>Yours: ${esc(v.name)}</h3>${rows.join('')}</section>`;
}

/** Every other village the player owns (not their home village), nearest the top by people. */
export function ownedList(gv: GrandView): { p: Province; o: Owned }[] {
  const w = gv.world;
  if (!w || !gv.me()) return [];
  const out: { p: Province; o: Owned }[] = [];
  for (const p of w.provinces) {
    const o = ownership(gv, p);
    if (o && o.how !== 'Your home village' && w.villages?.[p.id]) out.push({ p, o });
  }
  return out.sort((a, b) => (w.villages![b.p.id]?.pop ?? 0) - (w.villages![a.p.id]?.pop ?? 0));
}

/** People in the villages you own, not counting your home village. Vassal land is theirs, so it does not count. */
export function realmPeople(gv: GrandView): number {
  const w = gv.world;
  return ownedList(gv).reduce((s, { p, o }) => s + (o.how === 'Vassal land' || o.how === 'Your figure leads it' ? 0 : (w!.villages![p.id]?.pop ?? 0)), 0);
}

/** Diplomacy-tab section for villages you own: a short line each, with a button that opens the full card with its orders on the world map. */
export function ownedDiploHtml(gv: GrandView): string {
  const w = gv.world;
  const list = ownedList(gv);
  if (!w || !list.length) return '';
  const rows = list.map(({ p, o }) => {
    const v = w.villages![p.id]!;
    const c = villageControl(w, v, gv.myNation() && gv.myNation()!.ruler === gv.me()!.id ? nKey(gv.myNation()!.id) : cKey(gv.me()!.id));
    return `<div class="gcard"><b>${esc(v.name)}</b> <span class="muted small">${esc(o.how)}</span><div class="small">${Math.round(v.pop)} people · control ${Math.round(c.physical)}/${Math.round(c.leadership)} · food ${Math.round(v.food)} · unrest ${Math.round(p.unrest)}</div><button data-ownedgo="${p.id}" title="Open its card on the world map: orders, tribute, aid, leadership, release.">Orders and details</button></div>`;
  });
  return `<div class="gcard"><b>Your villages</b> <span class="muted small">Inside your realm: orders, tribute, aid and leadership.</span>${rows.join('')}</div>`;
}
