// Security tab: raising soldiers, squads and their orders, monster dens.
import { campSummary, denName, denStrength, tierOf, tierNumber, designOf, directionFrom, monstersName, raidStrength, rankOf, soldiersNeeded, threatLevel, type World } from '@game/sim';
import { type Realm } from '@game/shared';
import { S } from './state';
import { openArmoury } from './armoury';
import { openExpedition } from './expedition';
import { openCamp } from './camp';
import { escapeHtml, updateHud } from './hud';
import { $, jobsNow } from './core';
import { send } from '../main';
import { locate } from './tabs';

// ---- Security tab ----
export const ORDER_TEXT: Record<string, string> = { post: 'at its post', move: 'moving', attack: 'attacking', guard: 'guarding an area', scout: 'scouting', engage: 'going for one enemy' };
export function squadPlace(world: World, realm: Realm, sq: { x: number; y: number }): string {
  const hut = S.snap!.buildings.find((b) => b.id === realm.hutId);
  if (!hut) return '';
  const d = Math.round(Math.hypot(sq.x - hut.x, sq.y - hut.y));
  return d <= 1 ? 'at the town hall' : `${d} tiles ${directionFrom(hut, sq)} of the town hall`;
}
export function renderSecurity(world: World, realm: Realm) {
  const c = S.config!;
  const day = Math.floor(S.snap!.tick / c.time.ticksPerDay);
  const soldiers = S.snap!.villagers.filter((v) => v.realmId === realm.id && v.role === 'guard');
  const dens = S.snap!.dens.filter((d) => d.discoveredBy.includes(realm.id));
  const key = `${JSON.stringify(realm.squads.map((s) => [s.id, s.x, s.y, s.state, s.order.kind, s.order.x, s.order.y]))}|${soldiers.map((v) => `${v.hp}${v.eff}${v.squadId}${v.xp}${v.rank}${JSON.stringify(v.kit)}`).join('')}|${JSON.stringify([realm.troopDesigns, realm.armoury])}|${dens.map((d) => `${d.id}${d.threat.toFixed(1)}${d.quietUntil}${d.raidAt?.x}${d.depth}${d.cleared?.day}${d.expedition?.stage}`).join(',')}|${S.sel?.kind}${S.sel?.id}|${day}|${S.orderMode}`;
  if (key === S.securityKey) return;
  S.securityKey = key;
  const open = realm.unlocked.includes('job:guard');
  let html: string;
  if (!open) html = '<div class="muted">The Soldiers tab is open from the start so you can see what is coming. Build a <b>Watchtower</b> (Build tab, Defence) to raise soldiers. Then put people into Security on the People tab: every 5 soldiers form a squad that you command here.</div>';
  else if (soldiers.length === 0) html = '<div class="muted">No soldiers yet. Press + above: every 5 soldiers form a squad that you move yourself.</div>';
  else {
    const fit = soldiers.filter((v) => v.hp >= c.squads.fitHp && !v.sick).length;
    html = `<div style="margin-bottom:6px">${soldiers.length} soldiers, ${fit} fit to fight. <span class="muted">Click a squad, then right-click the map.</span></div>`;
    html += realm.squads
      .map((sq) => {
        const members = soldiers.filter((v) => v.squadId === sq.id);
        const hp = members.length ? members.reduce((s, v) => s + v.hp, 0) / members.length : 0;
        const wounded = members.filter((v) => v.hp < 1).length;
        const training = members.filter((v) => v.eff < 1).length;
        const cond = [wounded ? `${wounded} wounded` : 'all healthy', training ? `${training} still training` : ''].filter(Boolean).join(', ');
        const state = sq.state === 'fighting' ? '<span class="bad">fighting!</span>' : sq.state === 'marching' ? `${ORDER_TEXT[sq.order.kind]} (on the way)` : ORDER_TEXT[sq.order.kind];
        const isSel = S.sel?.kind === 'squad' && S.sel.id === sq.id;
        const orders = isSel
          ? `<div class="orders">` +
            `<button data-order="move" class="${S.orderMode === 'move' ? 'on' : ''}" title="Then click a place on the map (or right-click the map any time).">Move</button>` +
            `<button data-order="guard" class="${S.orderMode === 'guard' ? 'on' : ''}" title="Then click a place: the squad waits there and meets any raid aimed within ${c.squads.guardRadius} tiles.">Guard / patrol</button>` +
            `<button data-order="scout" class="${S.orderMode === 'scout' ? 'on' : ''}" title="Then click a place: the squad walks there and finds dens within ${c.squads.scoutRadius} tiles of its path.">Scout</button>` +
            `<button data-order="post" title="Back to the Barracks, Watchtower or town hall to rest and heal.">Return to post</button>` +
            `</div><div class="muted small" style="margin-top:4px">Attack: right-click a den on the map, or press "Attack with..." on a den below.</div>`
          : '';
        const design = designOf(world, realm, sq);
        const ranks = c.troops.ranks.map((r, i) => [r.name, members.filter((v) => rankOf(v as never) === i).length] as const).filter(([, n]) => n > 0).map(([n, k]) => `${k} ${n.toLowerCase()}${k === 1 ? '' : 's'}`).join(', ');
        const troopInfo = `<div class="muted small">${design ? `<b>${escapeHtml(design.name)}</b>` : 'No design'} · ${ranks || 'recruits'}</div>${isSel ? `<div style="margin:4px 0"><button data-armoury title="Pick weapons and armour, equip and promote this squad.">⚔ Gear and ranks…</button></div>` : ''}`;
        return `<div class="squad${isSel ? ' sel' : ''}" data-squad="${sq.id}"><div class="top"><b>${sq.name}</b><span>${members.length} soldiers</span></div>${troopInfo}<div class="bar" title="Health ${Math.round(hp * 100)}%"><i style="width:${Math.round(hp * 100)}%;background:${hp < 0.5 ? 'var(--bad)' : 'var(--good)'}"></i></div><div>${state}, ${squadPlace(world, realm, sq)}</div><div class="muted small">${cond}${sq.order.by ? ` · last order by ${escapeHtml(sq.order.by)}` : ''}</div>${orders}</div>`;
      })
      .join('');
  }
  $('squads').innerHTML = html;
  $('troops').innerHTML = open
    ? '<button data-armoury title="Opens the armoury: kit your soldiers out, equip squads, forge better gear, promote.">⚔ Open the armoury</button><div class="muted small" style="margin-top:4px">Or click your Watchtower or Barracks on the map.</div>'
    : '<div class="muted small">Soldiers open with a Watchtower.</div>';
  const nGuard = jobsNow(realm).guard ?? 0;
  const idleNow = S.snap!.villagers.filter((v) => v.realmId === realm.id && v.role === null).length;
  $('raise').innerHTML = open
    ? `<div class="job"><span>Soldiers <span class="muted small">${idleNow ? `${idleNow} idle can join` : 'none idle: + takes a worker from the biggest job'}</span></span><button class="step" data-step="-1" data-g="security" data-j="guard" title="One soldier back to the idle pool.">−</button><span class="n">${nGuard}</span><button class="step" data-step="1" data-g="security" data-j="guard" title="One more soldier, from the idle pool first.">+</button></div><div class="muted small">Every 5 soldiers form a squad. Soldiers train like any group: skill grows with time, and they fight better at full skill.</div>`
    : '';
  $('dens').innerHTML = dens.length
    ? dens
        .map((d) => {
          const quiet = day < d.quietUntil;
          const level = threatLevel(world, d);
          const steps = ['Low', 'Medium', 'High', 'Severe'].indexOf(level) + 1;
          const meter = `<span class="meter" title="Threat: ${level}">${[1, 2, 3, 4].map((i) => `<i class="${i <= steps && !quiet ? 'f' : ''}"></i>`).join('')}</span>`;
          const isSel = S.sel?.kind === 'den' && S.sel.id === d.id;
          const drops = Object.entries(c.monsters.kinds[d.kind]?.drops ?? {})
            .map(([r, per]) => `${Math.floor(denStrength(world, d) * 1.5 * per)} ${c.resources[r]?.name.toLowerCase() ?? r}`)
            .join(', ');
          const tier = tierOf(world, d);
          const tierTag = `<span class="muted small" title="Cave tier ${tierNumber(d)}: deeper tiers have more stages, a stronger boss and better rewards.">${'▮'.repeat(tierNumber(d))} ${escapeHtml(tier.name)}</span>`;
          if (d.cleared) {
            const site = c.monsters.kinds[d.kind]?.site;
            const yields = Object.entries(site?.perDay ?? {}).map(([r, n]) => `${(n * tier.siteMult).toFixed(1)} ${c.resources[r]?.name.toLowerCase() ?? r}`).join(', ');
            return `<div class="den quiet" data-den="${d.id}"><div class="top"><span><b>${escapeHtml(d.cleared.site)}</b> ${tierTag} <span class="good">cleared for good</span></span><span><button data-locate="${d.id}" title="Show it on the map">Locate</button></span></div><div class="rows">Once ${escapeHtml(denName(world, d))}. Gives ${yields} every day.</div></div>`;
          }
          const going = d.expedition ? `<span class="good">Expedition: stage ${d.expedition.stage + 1} of ${tier.stages}.</span> ` : (d.depth ?? 0) > 0 ? `You hold ${d.depth} of ${tier.stages} stages. ` : '';
          const activity = going + (quiet
            ? `Cleared: quiet for ${d.quietUntil - day} more days.`
            : d.raidAt
              ? `<span class="bad">Raid coming in about ${Math.max(1, d.nextRaidDay - day)} days, aimed at ${escapeHtml(d.raidAt.what)}.</span>`
              : d.lastRaidDay >= 0
                ? `Last raid on day ${d.lastRaidDay + 1}. You will be warned about 3 days before the next.`
                : 'No raids yet. You will be warned about 3 days before one.');
          const details = isSel
            ? `<div class="rows">${activity}<br>${campSummary(world, d) ? `Camp: ${campSummary(world, d)}.<br>` : ''}A raid would send about ${Math.max(1, Math.round(raidStrength(world, d) / c.monsters.strengthPerMonster))} ${monstersName(world, d).toLowerCase()} (raid strength ${raidStrength(world, d).toFixed(0)}). Attack while some are out and fewer fight.<br>To clear it: strength ${denStrength(world, d).toFixed(0)}, about ${soldiersNeeded(world, d)} fully trained soldiers.<br>Reward: ${drops || 'nothing much'}, and no raids from it for ${c.monsters.quietDays} days.</div>`
            : `<div class="rows">${activity}</div>`;
          const btns = `<span><button data-locate="${d.id}" title="Show it on the map">Locate</button> <button data-camp="${d.id}" title="Scout the camp and pick how to deal with it: wait, ambush, lure, pay off or trade.">Camp options</button> <button data-expedition="${d.id}" title="Plan an expedition to clear this ${escapeHtml(tier.name.toLowerCase())} for good: ${tier.stages} stages and a boss.">⚔ Expedition</button>${quiet || S.sel?.kind !== 'squad' ? '' : ` <button data-deal="${d.id}" title="Order the selected squad to march there and attack. You can also right-click the den on the map.">Attack with ${escapeHtml(realm.squads.find((s) => s.id === S.sel!.id)?.name ?? 'squad')}</button>`}</span>`;
          return `<div class="den${quiet ? ' quiet' : ''}${isSel ? ' sel' : ''}" data-den="${d.id}"><div class="top"><span><b>${escapeHtml(denName(world, d))}</b> ${tierTag} ${meter} ${quiet ? 'cleared' : level}</span>${btns}</div>${details}</div>`;
        })
        .join('')
    : '<div class="muted small">No dens found yet. Villagers find them when they work nearby, a squad on Scout finds them, and the first raid from a den reveals it.</div>';
}
$('squads').addEventListener('click', (e) => {
  const t = e.target as HTMLElement;
  if (t.closest('select')) return;
  if (t.closest('button[data-armoury]')) return openArmoury();
  const tb = t.closest<HTMLButtonElement>('button[data-equip], button[data-promote]');
  if (tb) {
    if (tb.dataset.equip) send({ type: 'Troops', realmId: S.welcome!.realmId, action: 'equip', squadId: Number(tb.dataset.equip) });
    else send({ type: 'Troops', realmId: S.welcome!.realmId, action: 'promote', squadId: Number(tb.dataset.promote) });
    S.securityKey = '';
    return;
  }
  const b = t.closest<HTMLButtonElement>('button[data-order]');
  const card = t.closest<HTMLElement>('[data-squad]');
  if (!card) return;
  const id = Number(card.dataset.squad);
  if (b) {
    const kind = b.dataset.order as 'move' | 'guard' | 'scout' | 'post';
    if (kind === 'post') {
      S.orderMode = null;
      send({ type: 'SquadOrder', realmId: S.welcome!.realmId, squadId: id, order: { kind: 'post' } });
    } else {
      S.orderMode = S.orderMode === kind ? null : kind;
      S.placing = null;
    }
  } else {
    S.sel = S.sel?.kind === 'squad' && S.sel.id === id ? null : { kind: 'squad', id };
    S.orderMode = null;
  }
  S.securityKey = '';
  updateHud();
});
$('dens').addEventListener('click', (e) => {
  const t = e.target as HTMLElement;
  const den = S.snap?.dens.find((d) => d.id === Number(t.closest<HTMLElement>('[data-den]')?.dataset.den));
  if (!den) return;
  if (t.closest('button[data-deal]') && S.sel?.kind === 'squad') send({ type: 'SquadOrder', realmId: S.welcome!.realmId, squadId: S.sel.id, order: { kind: 'attack', denId: den.id } });
  else if (t.closest('button[data-locate]')) locate(den.x, den.y, den.id);
  else if (t.closest('button[data-expedition]')) openExpedition(den.id);
  else if (t.closest('button[data-camp]')) openCamp(den.id);
  else S.sel = S.sel?.kind === 'den' && S.sel.id === den.id ? null : { kind: 'den', id: den.id };
  S.securityKey = '';
  updateHud();
});
$('troops').addEventListener('click', (e) => {
  if ((e.target as HTMLElement).closest('button[data-armoury]')) openArmoury();
});
