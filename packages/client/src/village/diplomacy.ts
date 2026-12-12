// Diplomacy tab and neighbour villages (hamlets): gifts, pacts, takeovers.
import { estimate, hallName, hamletProblem, intelAccuracy, networkBonus, villageWarScore, evaluateVillagePeace, villageDealText, villageWarCfg, type World } from '@game/sim';

/** Peace terms being drafted, per enemy village. */
const drafts = new Map<number, VillagePeaceDeal>();
import { type Hamlet, type Realm, type VillagePeaceDeal } from '@game/shared';
import { S } from './state';
import { myRealm, send } from '../main';
import { colorOf, escapeHtml, toast, updateHud } from './hud';
import { locate } from './tabs';
import { $ } from './core';
import { schemeButtons, schemeClick } from './schemes';
import { shows } from './fog';

const GIFT_GOODS = ['grain', 'bread', 'fish', 'wood', 'stone', 'planks', 'tools', 'metal', 'coin'];
/** Buttons in the Diplomacy tab and on another village's card: alliances, envoys, gifts, fly-to. */
export function diploClick(e: Event): boolean {
  if (hamletClick(e)) return true;
  if (schemeClick(e)) {
    diploKey = '';
    S.inspectKey = '';
    return true;
  }
  const t = e.target as HTMLElement;
  const m = t.closest<HTMLButtonElement>('button[data-march]');
  if (m && S.welcome && S.sel?.kind === 'squad') {
    send({ type: 'SquadOrder', realmId: S.welcome.realmId, squadId: S.sel.id, order: { kind: 'attack', targetRealm: Number(m.dataset.march) } });
    diploKey = '';
    S.inspectKey = '';
    return true;
  }
  const pd = t.closest<HTMLElement>('[data-pdeal]');
  if (pd && S.welcome) {
    const to = Number(pd.dataset.to);
    const d = drafts.get(to) ?? { coin: 0, takeover: false };
    if (pd.dataset.pdeal === 'coin') d.coin = Math.max(0, d.coin + Number(pd.dataset.step ?? 0));
    else if (pd.dataset.pdeal === 'takeover') d.takeover = !d.takeover;
    else if (pd.dataset.pdeal === 'reparations') d.reparations = !d.reparations;
    else if (pd.dataset.pdeal === 'humiliate') d.humiliate = !d.humiliate;
    else if (pd.dataset.pdeal === 'send') {
      send({ type: 'PeaceDeal', realmId: S.welcome.realmId, to, coin: d.takeover ? 0 : d.coin, takeover: d.takeover, reparations: !d.takeover && !!d.reparations, humiliate: !d.takeover && !!d.humiliate });
      drafts.delete(to);
    }
    if (pd.dataset.pdeal !== 'send') drafts.set(to, d);
    diploKey = '';
    S.inspectKey = '';
    return true;
  }
  const a = t.closest<HTMLButtonElement>('button[data-ally]');
  if (a && S.welcome) {
    if (a.dataset.short) {
      toast(a.title);
      return true;
    }
    send({ type: 'Alliance', realmId: S.welcome.realmId, to: Number(a.dataset.to), action: a.dataset.ally as 'propose' | 'accept' | 'decline' | 'break' | 'envoy' | 'spy' | 'war' | 'peace' | 'acceptPeace' });
    diploKey = '';
    S.inspectKey = '';
    return true;
  }
  const g = t.closest<HTMLButtonElement>('button[data-give]');
  if (g && S.welcome) {
    const to = Number(g.dataset.give);
    const s2 = g.parentElement?.querySelector<HTMLSelectElement>('select[data-give-res]');
    send({ type: 'Give', realmId: S.welcome.realmId, to, resource: s2?.value ?? 'grain', amount: Number(g.dataset.n) });
    return true;
  }
  if (t.closest('select, button')) return false;
  const card = t.closest<HTMLElement>('[data-dcard]');
  if (card) {
    const [kind, idText] = card.dataset.dcard!.split(':');
    const id = Number(idText);
    if (kind === 'h') {
      const h = myRealm()?.hamlets.find((x) => x.id === id);
      if (h) {
        locate(h.x, h.y);
        S.sel = { kind: 'hamlet', id };
      }
    } else {
      const r = S.snap?.realms.find((x) => x.id === id);
      const hut = S.snap?.buildings.find((x) => x.id === r?.hutId);
      if (hut) {
        locate(hut.x, hut.y);
        S.sel = { kind: 'building', id: hut.id };
      }
    }
    diploKey = '';
    updateHud();
    return true;
  }
  return false;
}
$('diplo').addEventListener('click', (e) => {
  diploClick(e);
});
let diploKey = '';
/** One other player (or computer) village: what you know of it and what you can do. */
export function realmCard(world: World, realm: Realm, other: Realm, full: boolean): string {
  const hut = S.snap!.buildings.find((x) => x.id === other.hutId);
  if (!hut) return '';
  const me = myHutAt();
  const ally = !!realm.allies?.includes(other.id);
  const envoy = (realm.envoys?.[other.id] ?? -1) >= today();
  const spies = realm.spies?.[other.id] ?? 0;
  const acc = intelAccuracy(S.config!, me, hut, { ally, envoy, network: networkBonus(S.config!, realm, other.id) });
  const people = S.snap!.villagers.filter((v) => v.realmId === other.id);
  const fighters = people.filter((v) => v.squadId !== null).length;
  const pop = estimate(people.length, acc, other.id * 5 + 1, today());
  const men = estimate(fighters, acc, other.id * 5 + 2, today());
  const player = S.snap!.players.find((p) => p.realmId === other.id);
  const dist = Math.round(Math.hypot(hut.x - me.x, hut.y - me.y));
  const where = `${dist} tiles ${compass(hut.x - me.x, hut.y - me.y)}`;
  let acts = '';
  const war = realm.wars?.find((w) => w.with === other.id);
  if (war) {
    const theirs = other.wars?.find((w) => w.with === realm.id);
    acts += `<div class="warline"><span class="bad"><b>At war</b></span> <span class="small">since day ${war.since + 1} · killed ${war.kills}, lost ${war.losses} · sacked them ${war.sacked}x, sacked by them ${war.wasSacked}x · raided ${war.raided ?? 0}, raided by them ${war.wasRaided ?? 0}</span></div>`;
    const score = villageWarScore(world, realm, other.id);
    acts += `<div class="small">War score: <b class="${score >= 0 ? 'good' : 'bad'}">${score > 0 ? '+' : ''}${score}</b> <span class="muted">(kills, sacks and raids; -100 to 100)</span></div>`;
    acts += `<div class="muted small">Select a squad and right-click their town hall to march on it, or any other building of theirs to raid it. A squad standing still makes passing enemies fight it first. Squads at their post or on guard fight raiders who come near.</div>`;
    if (S.sel?.kind === 'squad') acts += `<button data-march="${other.id}" title="March the selected squad to their town hall. If nobody defends it, your soldiers sack it.">March ${escapeHtml(realm.squads.find((q) => q.id === S.sel!.id)?.name ?? 'squad')} on ${escapeHtml(other.name)}</button> `;
    if (war.peaceOffer) acts += `<span class="good small">They offer peace${war.peaceDeal ? `: ${escapeHtml(villageDealText(world, war.peaceDeal))}` : ''}</span> <button data-ally="acceptPeace" data-to="${other.id}">Accept peace</button>`;
    else if (theirs?.peaceOffer) acts += '<span class="muted small">Peace offered, waiting for an answer.</span>';
    else acts += peaceEditor(world, realm, other);
  } else if (ally) acts += `<span class="good small">Allied</span> <button data-ally="break" data-to="${other.id}" title="End the alliance">Break alliance</button>`;
  else if (realm.allyOffers?.includes(other.id)) acts += `<span class="good small">Offers you an alliance</span> <button data-ally="accept" data-to="${other.id}">Accept</button><button data-ally="decline" data-to="${other.id}">Decline</button>`;
  else if (other.allyOffers?.includes(realm.id)) acts += '<span class="muted small">Alliance offered, waiting for an answer.</span>';
  else acts += `<button data-ally="propose" data-to="${other.id}" title="Allies send riders when raiders come, and each ally makes your study 10% faster (up to 3 allies).">Offer alliance</button>`;
  if (!war && !ally) acts += ` <button class="danger" data-ally="war" data-to="${other.id}" title="Declare war: from then on your squads and theirs fight wherever they meet, and you can march on their town hall to sack it.">Declare war</button>`;
  const k = S.config!.intel;
  acts += envoy ? ` <span class="muted small">Your envoy is there until day ${(realm.envoys?.[other.id] ?? 0) + 1}.</span>` : ` <button data-ally="envoy" data-to="${other.id}" title="Your envoy stays ${k.envoyDays} days: you see their numbers much more clearly.">Send an envoy (${Object.entries(k.envoyCost).map(([r, n]) => `${n} ${r}`).join(', ')})</button>`;
  const net = k.network;
  acts += ` <button data-ally="spy" data-to="${other.id}" title="${Math.round(Math.max(0.1, net.spyChance - other.squads.length * net.spyPerSquad) * 100)}% chance (less for every squad they keep): your spy network there grows by ${Math.round(net.spyGain * 100)}%. If caught, they like you ${-net.caughtRegard} less. Squads of yours near their hall also watch them. A full network adds +${Math.round(net.weight * 100)}% to what you know.">Send a spy (${Object.entries(net.spyCost).map(([r, n]) => `${n} ${r}`).join(', ')})</button>`;
  acts += schemeButtons(world, realm, other);
  if (full) acts += `<div style="margin-top:3px"><select data-give-res="${other.id}">${GIFT_GOODS.map((g) => `<option value="${g}">${S.config!.resources[g]?.name ?? g}</option>`).join('')}</select> <button data-give="${other.id}" data-n="10">Send 10</button><button data-give="${other.id}" data-n="50">Send 50</button></div>`;
  const on = S.sel?.kind === 'building' && S.sel.id === hut.id;
  const look = full ? villageLook(other, acc) : '';
  void world;
  return `<div class="dcard${on ? ' on' : ''}" data-dcard="r:${other.id}" title="Click to fly there"><div class="top"><span class="dot" style="background:${colorOf(other.id)}"></span><b>${escapeHtml(other.name)}</b><span class="muted small">${!player || player.bot ? 'computer' : player.online ? 'online' : 'away'}</span></div>
    <div class="small">${rangeText(pop)} people · ${rangeText(men)} soldiers · ${escapeHtml(hallName(world, other))}</div>
    <div class="muted small">${where}</div>
    <div class="kn">What you know: ${Math.round(acc * 100)}%${envoy ? ' (envoy)' : ally ? ' (ally)' : ''}${spies > 0 ? ` · spy network ${Math.round(spies * 100)}%` : ''}</div><div class="bar"><div style="width:${Math.round(acc * 100)}%"></div></div>${look}
    <div class="acts">${acts}</div></div>`;
}
/** Their buildings as far as you can see or know them, and what they are building now. */
function villageLook(other: Realm, acc: number): string {
  const counts = new Map<string, number>();
  const sites: string[] = [];
  let unseen = 0;
  for (const b of S.snap!.buildings) {
    if (b.realmId !== other.id || b.type === 'road' || b.type === 'hut') continue;
    const v = shows(b);
    if (v === 'hidden') {
      unseen++;
      continue;
    }
    const name = S.config!.buildings[b.type]?.name ?? b.type;
    if (b.built) counts.set(name, (counts.get(name) ?? 0) + 1);
    else sites.push(name);
  }
  const f = S.config!.fog;
  const known = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([n, c]) => `${escapeHtml(n)}${c > 1 ? ` ×${c}` : ''}`).join(', ');
  let html = `<div class="small" style="margin-top:3px"><b>Buildings you know of:</b> ${known || '<span class="muted">none</span>'}${unseen && acc < (f?.knowBuildingsAt ?? 0) ? ' <span class="muted">(more out of sight)</span>' : ''}</div>`;
  if (sites.length) html += `<div class="small"><b>Building now:</b> ${sites.map(escapeHtml).join(', ')}</div>`;
  else if (f && acc < f.knowSitesAt) html += '<div class="small muted">What they are building now: you cannot tell from here. A watchtower nearby, an envoy or an alliance would show you.</div>';
  return html;
}
function hamletCard(world: World, realm: Realm, h: Hamlet): string {
  const me = myHutAt();
  const k = hamletIntel(h);
  const dist = Math.round(Math.hypot(h.x - me.x, h.y - me.y));
  const on = S.sel?.kind === 'hamlet' && S.sel.id === h.id;
  return `<div class="dcard${on ? ' on' : ''}" data-dcard="h:${h.id}" title="Click to fly there"><div class="top"><span class="dot" style="background:${h.status === 'yours' ? colorOf(realm.id) : h.status === 'pact' ? '#e8c252' : '#9a9a9a'}"></span><b>${escapeHtml(h.name)}</b><span class="muted small">small village</span></div>
    <div class="small">${hamletLine(world, realm, h)}</div>
    <div class="muted small">${dist} tiles ${compass(h.x - me.x, h.y - me.y)}</div>
    <div class="kn">What you know: ${Math.round(k.acc * 100)}%${(h.envoyUntil ?? -1) >= today() ? ' (envoy)' : ''}</div><div class="bar"><div style="width:${Math.round(k.acc * 100)}%"></div></div>
    <div class="acts">${hamletButtons(world, realm, h)}</div></div>`;
}
function compass(dx: number, dy: number): string {
  if (Math.abs(dx) < 2 && Math.abs(dy) < 2) return 'away';
  const a = (Math.atan2(-dy, dx) * 180) / Math.PI;
  const names = ['east', 'north-east', 'north', 'north-west', 'west', 'south-west', 'south', 'south-east'];
  return names[(Math.round(a / 45) + 8) % 8]!;
}
/** Peace terms: ask for coin or (computer villages) the whole village, with a live verdict. */
function peaceEditor(world: World, realm: Realm, other: Realm): string {
  const d = drafts.get(other.id) ?? { coin: 0, takeover: false };
  const v = evaluateVillagePeace(world, realm, other, d);
  const id = other.id;
  const coinBtns = [-50, -10, 10, 50].map((n) => `<button data-pdeal="coin" data-to="${id}" data-step="${n}"${d.takeover ? ' disabled' : ''}>${n > 0 ? '+' : ''}${n}</button>`).join('');
  const take = other.computer
    ? ` <label class="small" title="Their buildings, people and stores become yours, and the village is gone from the map of rivals."><input type="checkbox" data-pdeal="takeover" data-to="${id}"${d.takeover ? ' checked' : ''}> Take over their village</label>`
    : '';
  const wc = villageWarCfg(world);
  const extras = `<label class="small" title="They pay you ${wc.reparationsPerDay} coin a day until the truce ends."><input type="checkbox" data-pdeal="reparations" data-to="${id}"${d.reparations ? ' checked' : ''}${d.takeover ? ' disabled' : ''}> Reparations</label> <label class="small" title="Their people are shamed and grow angry."><input type="checkbox" data-pdeal="humiliate" data-to="${id}"${d.humiliate ? ' checked' : ''}${d.takeover ? ' disabled' : ''}> Humiliate</label>`;
  const lines = v.reasons.map((r) => `${escapeHtml(r.text)} <b class="${r.value >= 0 ? 'good' : 'bad'}">${r.value > 0 ? '+' : ''}${r.value}</b>`).join(' · ');
  const verdict = v.problems.length ? `<span class="bad">${escapeHtml(v.problems.join(' '))}</span>` : v.accept ? '<span class="good">They would sign.</span>' : '<span class="bad">They would refuse.</span>';
  return `<div class="peacedeal small"><b>Peace terms</b>: ${d.takeover ? 'their whole village' : d.coin ? `${d.coin} coin` : 'white peace'} ${coinBtns}${take} ${extras}
    <div class="muted">${lines}</div><div>${verdict} <button data-pdeal="send" data-to="${id}"${v.problems.length ? ' disabled' : ''} title="Computer villages answer at once; a player answers in their Diplomacy tab.">Offer these terms</button></div></div>`;
}
export function renderDiplo(world: World, realm: Realm) {
  const others = S.snap!.realms.filter((r) => r.id !== realm.id && r.conqueredBy === undefined);
  const key = JSON.stringify([others.map((r) => [r.id, r.allyOffers, r.wars, S.snap!.villagers.filter((v) => v.realmId === r.id).length]), realm.wars, realm.allies, realm.allyOffers, realm.envoys, realm.spies, realm.hamlets, realm.regard, realm.schemeDay, today(), S.sel, S.snap!.players.map((p) => p.online), Math.floor((realm.stock.coin ?? 0) / 5), [...drafts]]);
  if (key === diploKey) return;
  diploKey = key;
  const me = myHutAt();
  const d = (p: { x: number; y: number }) => Math.hypot(p.x - me.x, p.y - me.y);
  const cards: [number, string][] = [];
  for (const o of others) {
    const hut = S.snap!.buildings.find((x) => x.id === o.hutId);
    if (hut) cards.push([d(hut), realmCard(world, realm, o, true)]);
  }
  for (const h of realm.hamlets ?? []) cards.push([d(h), hamletCard(world, realm, h)]);
  cards.sort((a, b) => a[0] - b[0]);
  $('diplo').innerHTML =
    `<div class="muted small" style="margin-bottom:6px">Every village in this land, nearest first: other players and computer-run villages. Click one to fly there. Their numbers are your best guess: the further away, the vaguer. An alliance or an envoy makes them sharper.</div>` +
    (cards.length ? cards.map((c) => c[1]).join('') : '<div class="muted">No other villages nearby.</div>');
}
// ---- Neighbour villages (hamlets) ----
const HAMLET_STATUS = { free: 'independent', pact: '<span class="good">trading with you</span>', yours: '<span class="good">yours</span>' } as const;
/** Where your hut is (for distances and how well you know a place). */
function myHutAt(): { x: number; y: number } {
  const r = myRealm();
  const b = S.snap?.buildings.find((x) => x.id === r?.hutId);
  return b ? { x: b.x, y: b.y } : { x: 0, y: 0 };
}
const today = () => (S.snap && S.config ? Math.floor(S.snap.tick / S.config.time.ticksPerDay) : 0);
/** What you know of a neighbour village: accuracy 0..1 and guesses of its people and defenders. */
function hamletIntel(h: Hamlet) {
  const acc = intelAccuracy(S.config!, myHutAt(), h, { opinion: h.opinion, pact: h.status === 'pact', envoy: (h.envoyUntil ?? -1) >= today(), yours: h.status === 'yours' });
  return { acc, pop: estimate(h.pop, acc, h.id * 3 + 1, today()), men: estimate(h.men, acc, h.id * 3 + 2, today()) };
}
const rangeText = (r: [number, number]) => (r[0] === r[1] ? `${r[0]}` : `about ${r[0]}-${r[1]}`);
export function hamletLine(world: World, realm: Realm, h: Hamlet): string {
  const c = S.config!.hamlets;
  const op = Math.round(h.opinion);
  const mood = op >= c.inviteOpinion ? 'they admire you' : op >= c.pactOpinion ? 'friendly' : op >= 0 ? 'wary' : '<span class="bad">they resent you</span>';
  const income = h.status === 'yours' ? ` · sends ${(h.pop * c.yoursFoodPerPop).toFixed(1)} grain and ${(h.pop * c.yoursCoinPerPop).toFixed(1)} coin a day` : h.status === 'pact' ? ` · trade brings ${(h.pop * c.pactCoinPerPop).toFixed(1)} coin a day` : '';
  const k = hamletIntel(h);
  void world;
  void realm;
  return `<span class="muted">${rangeText(k.pop)} people, ${HAMLET_STATUS[h.status]}, opinion ${op} (${mood})${h.status === 'yours' ? '' : `, ${rangeText(k.men)} defenders`}${income}</span>`;
}
export function hamletButtons(world: World, realm: Realm, h: Hamlet): string {
  if (h.status === 'yours') return '';
  const c = S.config!.hamlets;
  const b = (action: 'gift' | 'pact' | 'invite' | 'aid' | 'envoy', label: string, help: string) => {
    if (action === 'pact' && h.status === 'pact') return '';
    const p = hamletProblem(world, realm, h, action);
    return `<button data-hamlet="${h.id}" data-haction="${action}" title="${escapeHtml(p ?? help)}"${p ? ' data-short="1" class="dim"' : ''}>${label}</button>`;
  };
  const squad = S.sel?.kind === 'squad' ? realm.squads.find((s) => s.id === S.sel!.id) : undefined;
  const k = S.config!.intel;
  const envoy = b('envoy', `Send an envoy (${Object.entries(k.envoyCost).map(([r, n]) => `${n} ${r}`).join(', ')})`, `They live there ${k.envoyDays} days: you see their numbers much more clearly, and they like you a little more.`);
  return `${envoy} ${b('gift', `Send a gift (${c.gift.coin} coin, ${c.gift.grain} grain)`, `Opinion +${c.gift.opinion}.`)} ${b('pact', 'Offer a trade pact', 'Both villages earn coin every day.')} ${b('aid', 'Ask for food', `In hard times they send about ${Math.round(h.pop * c.aid.grainPerPop)} grain. Costs ${c.aid.opinion} opinion.`)} ${b('invite', 'Ask them to join you', 'They become part of your lands: food and coin every day, and their people count toward your standing.')} ${squad ? `<button data-hamlet="${h.id}" data-haction="attack" title="March ${escapeHtml(squad.name)} there and take the village by force.">Take by force with ${escapeHtml(squad.name)}</button>` : '<span class="muted small">Or take it by force: select a squad, then right-click the village.</span>'}`;
}
export function hamletClick(e: Event): boolean {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-hamlet]');
  if (!b || !S.welcome) return false;
  const realm = myRealm();
  const hamletId = Number(b.dataset.hamlet);
  if (b.dataset.locate) {
    const h = realm?.hamlets.find((x) => x.id === hamletId);
    if (h) {
      locate(h.x, h.y);
      S.sel = { kind: 'hamlet', id: h.id };
    }
    return true;
  }
  if (b.dataset.short) {
    toast(b.title);
    return true;
  }
  const action = b.dataset.haction as 'gift' | 'pact' | 'invite' | 'aid' | 'envoy' | 'attack';
  if (action === 'attack') {
    if (S.sel?.kind === 'squad') send({ type: 'SquadOrder', realmId: S.welcome.realmId, squadId: S.sel.id, order: { kind: 'attack', hamletId } });
  } else send({ type: 'Hamlet', realmId: S.welcome.realmId, hamletId, action });
  S.selKey = '';
  S.townKey = '';
  return true;
}
