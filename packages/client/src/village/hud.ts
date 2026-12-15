// The top bar (HUD), speed buttons, market/unrest boxes, chat, goals box, and toasts.
import { type ChatLine, type Realm } from '@game/shared';
import { type Tab, TAB_INFO } from '../ui';
import { buildingHousing, buyPrice, dailyFoodNeed, dailyUpkeep, type EventOption, goalProgress, nextGoals, seasonOf, sellPrice, storageCap, storedNourishment, tradeable, unrestMultiplier, type World } from '@game/sim';
import { REALM_COLORS, RESOURCE_COLORS } from '../render';
import { S } from './state';
import { $, conn, speed, store } from './core';
import { openTab, renderLog, renderTabs } from './tabs';
import { realmPeople } from '../grand/ownedVillage';
import { grandView, myRealm, send, worldView } from '../main';
import { renderActivity, renderLeader, renderPeople, renderPolicy, workforceProblems } from './people';
import { renderBuild } from './build';
import { renderSecurity } from './security';
import { armouryTick, isArmouryOpen } from './armoury';
import { isExpeditionOpen, renderExpedition } from './expedition';
import { isVillageTalksOpen, refreshVillageTalks } from './peaceTalks';
import { renderCamp } from './camp';
import { renderDangers } from './dangers';
import { syncVillageWars } from './warAlerts';
import { renderCrownBox } from './leftStack';
import { isResearchOpen, renderResearch } from './researchWeb';
import { isTradeOpen, renderTrade } from './tradePopup';
import { renderFolk } from './folkPane';
import { renderTown } from './town';
import { renderCaravans, renderGoods } from './economy';
import { renderDiplo } from './diplomacy';
import { renderEventPopup, renderEvents } from './events';
import { refreshStatInfo } from './statinfo';
import { renderBattleBar, renderSelection } from './selection';

// ---- Chat (bottom right of the map) ----
const chatLines: ChatLine[] = [];
export function addChat(lines: ChatLine[]): void {
  chatLines.push(...lines);
  if (chatLines.length > 60) chatLines.splice(0, chatLines.length - 60);
  const box = $('chat-lines');
  box.innerHTML = chatLines
    .slice(-12)
    .map((l) => `<div data-at="${Date.now()}" style="border-left-color:${colorOf(l.realmId)}"><b style="color:${colorOf(l.realmId)}">${escapeHtml(l.from)}:</b> ${escapeHtml(l.text)}</div>`)
    .join('');
  // Only the newest lines stay visible while the chat is closed; they fade after a while.
  const rows = [...box.children] as HTMLElement[];
  rows.forEach((r, i) => r.classList.toggle('old', i < rows.length - 3));
  setTimeout(() => rows.forEach((r) => r.classList.add('old')), 15000);
}
export const chatInput = $<HTMLInputElement>('chat-input');
chatInput.addEventListener('focus', () => $('chat').classList.add('open'));
chatInput.addEventListener('blur', () => $('chat').classList.remove('open'));
chatInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    const text = chatInput.value.trim();
    if (text) conn.send({ t: 'chat', text });
    chatInput.value = '';
    chatInput.blur();
  } else if (e.key === 'Escape') chatInput.blur();
  e.stopPropagation();
});
// ---- Goals box (top left of the map) ----
let goalsKey = '';
let goalsOpen = store?.getItem('untitled-goals-open') !== '0';
/** The tab that the first open goal is done from (that tab's button glows until opened). */
function tabForGoal(kind: string): Tab | null {
  if (kind === 'build' || kind === 'food') return 'build';
  if (kind === 'soldiers' || kind === 'den') return 'security';
  if (kind === 'study' || kind === 'spell') return 'research';
  if (['pact', 'gift', 'hamlets'].includes(kind)) return 'diplo';
  if (kind === 'hall') return 'town';
  return null;
}
function renderGoals(world: World, realm: Realm): void {
  const list = nextGoals(world, realm, 3);
  const doneCount = realm.goals?.length ?? 0;
  const rows = list.map((g) => {
    const [now, need] = goalProgress(world, realm, g);
    return { g, now: Math.min(now, need), need };
  });
  S.goalTab = list[0] ? tabForGoal(list[0].check.kind) : null;
  const key = `${goalsOpen}|${doneCount}|${rows.map((r) => `${r.g.id}${r.now}`).join()}`;
  if (key === goalsKey) return;
  goalsKey = key;
  const el = $('goals');
  if (!list.length) {
    el.innerHTML = '';
    return;
  }
  el.classList.toggle('closed', !goalsOpen);
  el.innerHTML =
    `<div class="gh" title="Click to ${goalsOpen ? 'hide' : 'show'} goals">GOALS <span class="muted small">${doneCount}/${S.config!.goals.length} ${goalsOpen ? '▾' : '▸'}</span></div>` +
    rows
      .map(({ g, now, need }) => {
        const reward = Object.entries(g.reward)
          .map(([r, n]) => `${n} ${S.config!.resources[r]?.name.toLowerCase() ?? r}`)
          .join(', ');
        const gt = tabForGoal(g.check.kind);
        return `<div class="goal"${gt ? ` data-goto="${gt}" title="Click to open the ${TAB_INFO[gt].label} tab"` : ''}><b>${escapeHtml(g.text)}</b>${need > 1 ? ` <span class="muted">${now}/${need}</span>` : ''}<div class="ghint">${escapeHtml(g.hint)} Reward: ${escapeHtml(reward)}.</div>${need > 1 ? `<div class="bar"><div style="width:${Math.round((now / need) * 100)}%"></div></div>` : ''}</div>`;
      })
      .join('');
}
$('goals').addEventListener('click', (e) => {
  const go = (e.target as HTMLElement).closest<HTMLElement>('[data-goto]');
  if (go) return openTab(go.dataset.goto as Tab);
  if (!(e.target as HTMLElement).closest('.gh')) return;
  goalsOpen = !goalsOpen;
  store?.setItem('untitled-goals-open', goalsOpen ? '1' : '0');
  goalsKey = '';
});
// ---- HUD ----
export function colorOf(realmId: number): string {
  // Your realm is always the first colour.
  if (realmId === S.welcome?.realmId) return REALM_COLORS[0]!;
  const i = [...(S.snap?.realms ?? [])].filter((r) => r.id !== S.welcome?.realmId).findIndex((r) => r.id === realmId);
  return REALM_COLORS[(i + 1) % REALM_COLORS.length]!;
}
export function speedControls() {
  const el = $('speed');
  el.innerHTML = '<span class="muted">Speed</span>';
  if (!S.welcome?.isHost) {
    const label = document.createElement('span');
    label.id = 'speed-label';
    label.title = 'Only the host (the first player to join this world) can change the speed.';
    el.appendChild(label);
    return;
  }
  for (const s of [0, 1, 2, 4, 8, 16]) {
    const b = document.createElement('button');
    b.textContent = s === 0 ? 'II' : `${s}x`;
    b.dataset.speed = String(s);
    b.title = s === 0 ? 'Pause the world' : s === 1 ? 'Normal speed: one game day per real minute' : `${s} times faster`;
    b.onclick = () => {
      const id = speed.click(s, performance.now());
      updateSpeedButtons(); // highlight now, before the server answers
      conn.send({ t: 'setSpeed', speed: s, id });
    };
    el.appendChild(b);
  }
}
export function updateSpeedButtons() {
  const shown = speed.displayed();
  for (const b of document.querySelectorAll<HTMLButtonElement>('#speed button')) b.classList.toggle('on', Number(b.dataset.speed) === shown);
  const label = document.getElementById('speed-label');
  if (label) label.textContent = shown === 0 ? 'paused' : `${shown}x`;
}
export function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}
function setDelta(el: HTMLElement, d: number | undefined) {
  if (d === undefined || Math.abs(d) < 0.05) {
    el.textContent = '';
    el.className = 'delta';
    return;
  }
  const rounded = Math.abs(d) >= 10 ? Math.round(d) : Math.round(d * 10) / 10;
  el.textContent = `${rounded > 0 ? '+' : ''}${rounded}`;
  el.className = `delta ${rounded > 0 ? 'up' : 'down'}`;
}
let marketBuilt = false;
function renderMarket(world: World, realm: Realm) {
  const has = S.snap!.buildings.some((b) => b.realmId === realm.id && b.built && b.type === 'market');
  $('market-section').classList.toggle('hidden', !has);
  if (!has) return;
  const el = $('market');
  const ids = tradeable(S.config!);
  if (!marketBuilt) {
    marketBuilt = true;
    el.innerHTML = ids
      .map((r) => `<div class="mrow" id="m-${r}"><span><span class="sw" style="background:${RESOURCE_COLORS[r] ?? '#888'}"></span>${S.config!.resources[r]!.name} <span class="muted" id="m-t-${r}"></span></span><span class="small" id="m-p-${r}"></span><button data-r="${r}" data-a="-10" title="Sell 10">Sell</button><button data-r="${r}" data-a="10" title="Buy 10">Buy</button></div>`)
      .join('');
    el.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-r]');
      if (b) send({ type: 'Trade', realmId: S.welcome!.realmId, resource: b.dataset.r!, amount: Number(b.dataset.a) });
    });
  }
  for (const r of ids) {
    const h = S.snap!.market.history[r] ?? [];
    const prev = h.length >= 6 ? h[h.length - 6]! : h[0] ?? 0;
    const now = S.snap!.market.prices[r] ?? 0;
    const trend = $(`m-t-${r}`);
    trend.textContent = now > prev * 1.03 ? '▲' : now < prev * 0.97 ? '▼' : '–';
    trend.className = now > prev * 1.03 ? 'up' : now < prev * 0.97 ? 'down' : 'muted';
    $(`m-p-${r}`).textContent = `${sellPrice(world, r).toFixed(1)} / ${buyPrice(world, r).toFixed(1)}`;
    $(`m-p-${r}`).title = `Sell for ${sellPrice(world, r).toFixed(2)}, buy for ${buyPrice(world, r).toFixed(2)} coin each. You have ${Math.floor(realm.stock[r] ?? 0)}. Traded today: ${Math.abs(realm.tradedToday[r] ?? 0)} of ${S.config!.market.dailyLimitPerResource}.`;
  }
}
function renderUnrest(world: World, realm: Realm) {
  const u = Math.round(realm.unrest);
  const target = Object.values(realm.unrestParts).reduce((s, v) => s + v, 0);
  $('unrest').textContent = String(u);
  $('unrest').style.color = u >= S.config!.unrest.strikeAt ? 'var(--bad)' : u >= S.config!.unrest.penaltyFrom ? 'var(--accent)' : '';
  const d = $('unrest-delta');
  d.textContent = target > realm.unrest + 1 ? '▲' : target < realm.unrest - 1 ? '▼' : '';
  d.className = `delta ${target > realm.unrest + 1 ? 'down' : 'up'}`;
  const parts = Object.entries(realm.unrestParts)
    .filter(([, v]) => Math.abs(v) >= 0.5)
    .sort((a, b) => b[1] - a[1])
    .map(([k, v]) => `${S.config!.unrest.labels[k] ?? k} ${v > 0 ? '+' : ''}${Math.round(v)}`);
  const slow = Math.round((1 - unrestMultiplier(world, realm)) * 100);
  $('unreststat').title =
    `Unrest ${u} of 100, moving toward ${Math.round(Math.max(0, Math.min(100, target)))}. ` +
    `${parts.length ? `Causes (biggest first): ${parts.join(', ')}. ` : ''}` +
    `${slow > 0 ? `Work is ${slow}% slower. ` : `From ${S.config!.unrest.penaltyFrom} work slows down. `}Strikes from ${S.config!.unrest.strikeAt}, people leave from ${S.config!.unrest.desertAt}. Lower it with lower taxes, shorter work hours, bigger rations, varied food, houses and festivals.`;
}
/** The plain, visible effects of an event option (story twists stay a surprise). */
export function effectsText(e: EventOption['effects']): string {
  const out: string[] = [];
  for (const [r, n] of Object.entries(e.resources ?? {})) out.push(`${n > 0 ? '+' : ''}${n} ${S.config!.resources[r]?.name.toLowerCase() ?? r}`);
  if (e.unrest) out.push(e.unrest < 0 ? 'calms people' : 'people grumble');
  if (e.villagers) out.push(e.villagers > 0 ? `+${e.villagers} villager` : `${e.villagers} villager`);
  if (e.sicken) out.push(`${e.sicken} may fall sick`);
  if (e.cure) out.push('cures the sick');
  if (e.damage) out.push('a building will need repair');
  if (e.steal || e.loseShare) out.push('some stores lost');
  if (e.takeN) out.push(`the ${S.config!.resources[e.takeN]?.name.toLowerCase() ?? e.takeN} is yours`);
  if (e.regard) out.push(e.regard > 0 ? 'they will like you more' : 'they will resent you');
  if (e.myRegard && e.myRegard < -15) out.push('you will not forget it');
  if (e.giveThem) out.push('they get it');
  if (e.theirVillagers) out.push(e.theirVillagers > 0 ? `they lose ${e.theirVillagers === 1 ? 'one person' : `${e.theirVillagers} people`}` : `${-e.theirVillagers} go back to them`);
  if (e.theirUnrest || e.theirLoseShare) out.push('hurts them');
  if (e.theirEvent) out.push('they will answer');
  if (e.followUp) out.push('the story goes on');
  if (e.war) out.push('war');
  if (e.envoyDays) out.push(`you learn about them for ${e.envoyDays} days`);
  if (e.scheme) out.push('starts a scheme of your own');
  const car: Record<string, string> = { sell: 'coin comes home', trade: 'coin and goods come home', wait: 'a new offer in a few days, the road gets riskier', turnBack: 'the goods come home', press: 'twice the bandit risk', guards: 'no bandits will attack', detour: 'later, but half the bandit risk' };
  if (e.caravan) out.push(car[e.caravan] ?? '');
  if (e.cave) out.push(e.cave.hint);
  if (e.hunt) out.push(`your nearest free squad hunts ${e.hunt.count} ${S.config!.monsters.kinds[e.hunt.kind]?.monsters.toLowerCase() ?? e.hunt.kind} near the fields (you steer the fight)`);
  const text = out.join(', ');
  return text ? `${text[0]!.toUpperCase()}${text.slice(1)}.` : '';
}
export function updateHud() {
  const realm = myRealm();
  if (!realm || !S.snap || !S.config) return;
  const ticksPerDay = S.config.time.ticksPerDay;
  $('realm-name').textContent = realm.name;
  const world = worldView()!;
  const day = Math.floor(S.snap.tick / ticksPerDay);
  $('day').textContent = String(day + 1);
  const season = seasonOf(world, day);
  $('season').textContent = `${season.name} Y${season.year}`;
  const harvest = S.snap.harvestQuality === null ? 'Farmers will hint at the harvest a few days before autumn.' : `Farmers expect ${S.snap.harvestQuality >= 1 ? '+' : ''}${Math.round((S.snap.harvestQuality - 1) * 100)}% grain this harvest.`;
  $('calendar').title = `Day ${season.dayOfSeason} of 30 of ${season.name}; ${season.daysLeft} days until ${S.config.seasons.names[(season.index + 1) % 4]}. ${harvest} Winter: Fields make almost nothing, people eat ${Math.round((S.config.seasons.eatMultiplier[3]! - 1) * 100)}% more and burn firewood.`;
  const people = S.snap.villagers.filter((v) => v.realmId === realm.id);
  const housing = S.snap.buildings.filter((b) => b.realmId === realm.id && b.built).reduce((s, b) => s + buildingHousing(S.config!, b), 0);
  const sick = people.filter((v) => v.sick).length;
  const idle = people.filter((v) => v.role === null).length;
  $('pop').textContent = String(people.length);
  const realmPop = Math.round(realmPeople(grandView));
  $('housing').textContent = ` / ${housing}${realmPop ? ` + ${realmPop} in realm` : ''}`;
  $('popstat').title = `${people.length} villagers, housing for ${housing}.${realmPop ? ` Another ${realmPop} people live in the villages you own (Diplomacy tab, Your villages).` : ''}${idle ? ` ${idle} in the idle pool (People tab).` : ''}${sick ? ` ${sick} sick.` : ''} More housing (Houses) lets the village grow when food is plentiful.`;
  const need = dailyFoodNeed(world, people.length, realm);
  const stored = storedNourishment(world, realm);
  const days = need > 0 ? stored / need : 0;
  $('fooddays').textContent = days >= 100 ? '99+' : days.toFixed(1);
  $('foodstat').title = `All food in store would last about ${days.toFixed(1)} days (${Math.round(stored)} meals for ${people.length} people, ${need.toFixed(0)} a day this season). Food eaten yesterday: ${realm.foodVariety} kinds. Details in the Economy tab.`;
  for (const r of ['wood', 'stone'] as const) {
    const cap = storageCap(world, realm.id, r);
    $(r).textContent = `${Math.floor(realm.stock[r] ?? 0)}${cap === Infinity ? '' : `/${Math.round(cap)}`}`;
    setDelta($(`${r}-delta`), realm.lastDayChange?.[r]);
    $(`${r}stat`).title = `${S.config.resources[r]!.name}: ${Math.floor(realm.stock[r] ?? 0)} of ${Math.round(storageCap(world, realm.id, r))} storage. The small number is the change over the last full day.${r === 'wood' ? ' Also burned as firewood in cold seasons.' : ''}`;
  }
  $('coin').textContent = String(Math.floor(realm.stock.coin ?? 0));
  setDelta($('coin-delta'), realm.lastDayChange?.coin);
  $('coinstat').title = `Treasury. Building upkeep: ${dailyUpkeep(world, realm.id)} coin a day. Earn coin from taxes and by selling at a Market. In debt, all work is slower.`;
  $('coin').style.color = (realm.stock.coin ?? 0) < 0 ? 'var(--bad)' : '';
  renderUnrest(world, realm);
  const striking = people.filter((v) => v.striking).length;
  const raiding = (S.snap.battles ?? []).some((b) => b.kind === 'raid' && b.realmId === realm.id);
  const warn = raiding ? 'Raid! Monsters in your land' : striking > 0 ? `Strike! ${striking} refuse to work` : realm.daysWithoutFood > 0 ? 'Starving!' : days < 2 ? 'Food running low' : (realm.stock.coin ?? 0) < 0 ? 'In debt: work is slower' : people.length >= housing && days > 4 ? 'Housing full: build a House to grow' : '';
  // People problems come right after emergencies: idle hands and workers with nowhere to work are easy to miss.
  const probs = workforceProblems(world, realm);
  const peopleWarn = probs.idle ? `${probs.idle} idle: give them jobs (People)` : probs.stuckTotal ? `${probs.stuckTotal} workers have nowhere to work (People)` : '';
  const urgent = raiding || striking > 0 || realm.daysWithoutFood > 0 || days < 2;
  $('warn').textContent = urgent ? warn : peopleWarn || warn;
  $('warn').dataset.go = !urgent && peopleWarn ? 'people' : '';
  $('warn').style.color = urgent || peopleWarn || (realm.stock.coin ?? 0) < 0 ? 'var(--bad)' : 'var(--muted)';
  const ri = grandView.rankInfo();
  if (ri) {
    $('rank').textContent = ri.name;
    $('rank').title = `Your rank in the realm (click to open the world map).${ri.next ? ` Next: ${ri.next}.` : ''}\n\n${ri.ladder}`;
  }

  refreshStatInfo();
  updateSpeedButtons();
  renderTabs(realm);
  // Only the open tab is drawn (the others are hidden anyway).
  if (S.tab === 'build') renderBuild(world, realm);
  if (S.tab === 'people') {
    renderLeader();
    renderPeople(world, realm);
    renderPolicy(realm);
    renderFolk(world, realm);
    renderActivity(realm);
  }
  if (S.tab === 'security') renderSecurity(world, realm);
  if (isArmouryOpen()) armouryTick(world, realm);
  if (isExpeditionOpen()) renderExpedition(world, realm);
  if (isVillageTalksOpen()) refreshVillageTalks();
  renderCamp(world, realm);
  renderDangers();
  syncVillageWars();
  renderCrownBox();
  if (isResearchOpen()) renderResearch(world, realm);
  if (isTradeOpen()) renderTrade(world, realm);
  if (S.tab === 'town' || S.tab === 'research') renderTown(world, realm);
  if (S.tab === 'economy') {
    renderGoods(world, realm);
    renderMarket(world, realm);
    renderCaravans(world, realm);
  }
  if (S.tab === 'diplo') renderDiplo(world, realm);
  if (S.tab === 'events') renderEvents(world, realm);
  if (!grandView.visible) renderEventPopup(world, realm);
  else if (S.popupKey) {
    $('evpop').classList.add('hidden');
    S.popupKey = '#';
  }
  if (S.tab === 'log') renderLog();
  renderSelection(world, realm);
  renderBattleBar(world, realm);
  renderGoals(world, realm);
}
const toasts = $('toasts');
export function toast(text: string, ok = false) {
  const t = document.createElement('div');
  t.className = `toast${ok ? ' ok' : ''}`;
  t.textContent = text;
  toasts.appendChild(t);
  setTimeout(() => t.remove(), 3500);
}
