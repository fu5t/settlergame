// Peace deals between villages, two-sided: each side can pay coin, reparations or shame, or (computer
// villages) hand over the whole village. Priced in war score; computer villages sign or counter at once,
// players accept, refuse or counter in the peace talks pop-up.
import { forgetRealmTerms, setEmbargo } from './tradeterms';
const tc = (world: World) => world.config.caravan.trade.terms;
import type { Realm, VillagePeaceDeal, VillageTerms } from '@game/shared';
import { counterSearch } from './counter';
import { dayNumber } from './economy';
import { log } from './log';
import { makePeace, warCfg, warScore, warWith } from './villagewar';
import { villagersOf, type World } from './world';

export interface VillagePeaceVerdict {
  /** Net war score the deal costs them: what you ask, less what you give. */
  cost: number;
  score: number;
  accept: boolean;
  /** War score the deal is short of being signed (0 when they would sign). */
  want: number;
  reasons: { text: string; value: number }[];
  problems: string[];
}

const NOTHING: VillageTerms = { coin: 0, takeover: false };
const isEmpty = (t: VillageTerms | undefined) => !t || (!t.takeover && !t.coin && !t.reparations && !t.humiliate && !t.embargo && !t.pact);

/** What one side's terms are worth in war score when `payer` hands them to `payee` (whose war score is `score`). */
function priceTerms(world: World, payee: Realm, payer: Realm, t: VillageTerms, score: number): { cost: number; items: { text: string; value: number }[]; problems: string[] } {
  const wc = warCfg(world);
  const problems: string[] = [];
  if (t.takeover) {
    if (!payer.computer) problems.push('Only computer-run villages can be taken over (for now).');
    if (score < wc.takeoverScore) problems.push(`Taking over ${payer.name} needs a war score of ${wc.takeoverScore} (${payee.name} has ${score}).`);
    return { cost: wc.takeoverScore, items: [{ text: `The whole village of ${payer.name}`, value: wc.takeoverScore }], problems };
  }
  const coin = Math.max(0, Math.floor(t.coin || 0));
  if (coin > Math.floor(payer.stock.coin ?? 0)) problems.push(`${payer.name} has only ${Math.floor(payer.stock.coin ?? 0)} coin.`);
  const items: { text: string; value: number }[] = [];
  if (coin) items.push({ text: `${coin} coin`, value: Math.round(coin / Math.max(0.1, wc.peaceCoinPerScore)) });
  if (t.reparations) items.push({ text: `Reparations (${wc.reparationsPerDay} coin a day for ${wc.truceDays} days)`, value: wc.reparationsScore });
  if (t.humiliate) items.push({ text: 'Humiliation', value: wc.humiliateScore });
  if (t.embargo) items.push({ text: `Trade embargo (${tc(world).embargoDays} days)`, value: wc.embargoScore });
  if (t.pact) items.push({ text: 'Trade pact (cheaper tariffs, shared orders)', value: wc.pactScore });
  return { cost: items.reduce((n, i) => n + i.value, 0), items, problems };
}

/**
 * What `from` asking `to` for `deal` (and giving `deal.give` in return) costs in war score, and whether
 * `to` would sign. They sign when the net cost (asked less given) fits the war score: a side that is
 * winning gives up to its war score, a side that is losing wants about its lead paid back.
 */
export function evaluateVillagePeace(world: World, from: Realm, to: Realm, deal: VillagePeaceDeal): VillagePeaceVerdict {
  const wc = warCfg(world);
  const score = warScore(world, from, to.id);
  const problems: string[] = [];
  if (!warWith(from, to.id)) problems.push(`You are not at war with ${to.name}.`);
  const ask = priceTerms(world, from, to, deal, score);
  const give = priceTerms(world, to, from, deal.give ?? NOTHING, -score);
  problems.push(...ask.problems, ...give.problems.map((p) => `You give: ${p}`));
  if ((deal.takeover && !isEmpty(deal.give)) || (deal.give?.takeover && !isEmpty(deal))) problems.push('A village taken over is gone: nothing else can be traded with it.');
  const reasons = [{ text: score >= 0 ? 'Your war score' : 'They are winning', value: score }];
  for (const i of ask.items) reasons.push({ text: i.text, value: -i.value });
  for (const i of give.items) reasons.push({ text: `You give: ${i.text}`, value: i.value });
  const cost = ask.cost - give.cost;
  // A beaten village can always end the war by handing over all it can: every coin, reparations and
  // humiliation, asking nothing back. Without this a village sacked a few times could never buy peace.
  const g = deal.give ?? NOTHING;
  const surrender = score < 0 && isEmpty(deal) && !g.takeover && !!g.reparations && !!g.humiliate && g.coin >= Math.floor(from.stock.coin ?? 0);
  const allowance = surrender ? Math.max(cost, Math.min(0, score + wc.peaceWhiteMax)) : score > 0 ? score : Math.min(0, score + wc.peaceWhiteMax);
  const accept = cost <= allowance;
  if (surrender) reasons.push({ text: 'You give all you have: they take it', value: allowance - cost });
  else if (accept) reasons.push({ text: 'They would sign', value: allowance - cost });
  else if (cost <= 0 && isEmpty(deal.give)) reasons.push({ text: `They take a white peace only if they lead by ${wc.peaceWhiteMax} or less`, value: allowance - cost });
  else reasons.push({ text: score > 0 ? 'Asks for more than your war score' : 'They want more for peace', value: allowance - cost });
  return { cost, score, accept: accept && !problems.length, want: Math.max(0, cost - allowance), reasons, problems };
}

/** Clean terms from a command: whole coin, flags only when set; takeover leaves nothing else. */
export function cleanTerms(t: Partial<VillageTerms> | undefined): VillageTerms {
  const out: VillageTerms = { coin: Math.max(0, Math.floor(Number(t?.coin) || 0)), takeover: t?.takeover === true };
  if (out.takeover) out.coin = 0;
  else {
    if (t?.reparations === true) out.reparations = true;
    if (t?.humiliate === true) out.humiliate = true;
    if (t?.embargo === true) out.embargo = true;
    if (t?.pact === true && !out.embargo) out.pact = true;
  }
  return out;
}

export function cleanVillageDeal(d: Partial<VillagePeaceDeal>): VillagePeaceDeal {
  const out: VillagePeaceDeal = cleanTerms(d);
  const give = cleanTerms(d.give);
  if (!isEmpty(give)) out.give = give;
  return out;
}

/** The same deal seen from the other side: what was asked is now given, and the other way round. */
export function mirrorVillageDeal(d: VillagePeaceDeal): VillagePeaceDeal {
  const out: VillagePeaceDeal = cleanTerms(d.give);
  const give = cleanTerms(d);
  if (!isEmpty(give)) out.give = give;
  return out;
}

/** The deal `to` would sign that stays closest to `deal`: ask less, then give coin or terms in return. Null when none. */
export function villageCounter(world: World, from: Realm, to: Realm, deal: VillagePeaceDeal): VillagePeaceDeal | null {
  const wc = warCfg(world);
  const judge = (d: VillagePeaceDeal) => evaluateVillagePeace(world, from, to, d);
  const drops = (d: VillagePeaceDeal): VillagePeaceDeal[] => {
    const out: VillagePeaceDeal[] = [];
    const v = judge(d);
    if (d.takeover) out.push({ ...d, takeover: false });
    if (d.coin) {
      const cut = Math.ceil(v.want * wc.peaceCoinPerScore) + 1;
      out.push({ ...d, coin: Math.max(0, d.coin - cut) }, { ...d, coin: 0 });
    }
    if (d.reparations) out.push({ ...d, reparations: false });
    if (d.humiliate) out.push({ ...d, humiliate: false });
    if (d.embargo) out.push({ ...d, embargo: false });
    if (d.pact) out.push({ ...d, pact: false });
    return out.map(cleanVillageDeal);
  };
  const adds = (d: VillagePeaceDeal, want: number): VillagePeaceDeal[] => {
    const g = d.give ?? NOTHING;
    if (g.takeover) return [];
    const purse = Math.floor(from.stock.coin ?? 0);
    const out: VillagePeaceDeal[] = [];
    const more = Math.min(purse, g.coin + Math.ceil(want * wc.peaceCoinPerScore) + 1);
    if (more > g.coin) out.push({ ...d, give: { ...g, coin: more } });
    if (!g.reparations) out.push({ ...d, give: { ...g, reparations: true } });
    if (!g.humiliate) out.push({ ...d, give: { ...g, humiliate: true } });
    if (!g.pact && !g.embargo) out.push({ ...d, give: { ...g, pact: true } });
    return out.map(cleanVillageDeal);
  };
  return counterSearch(cleanVillageDeal(deal), judge, drops, adds);
}

/**
 * Put a deal to the enemy. A player gets it in their Diplomacy tab to accept, refuse or counter. A
 * computer village answers at once: it signs, or it counters with the nearest deal it would sign.
 */
export function proposeVillagePeace(world: World, from: Realm, toId: number, deal: VillagePeaceDeal): string | null {
  const to = world.realms.find((r) => r.id === toId);
  if (!to || to.id === from.id) return 'Pick another village.';
  const clean = cleanVillageDeal(deal);
  const v = evaluateVillagePeace(world, from, to, clean);
  if (v.problems.length) return v.problems.join(' ');
  // Making an offer answers theirs: an offer of theirs still waiting is set aside.
  const mine = warWith(from, to.id)!;
  delete mine.peaceOffer;
  delete mine.peaceDeal;
  if (to.computer) {
    if (v.accept) {
      signVillagePeace(world, from, to, clean);
      return null;
    }
    const counter = villageCounter(world, from, to, clean);
    const why = v.reasons.filter((r) => r.value < 0).map((r) => r.text).join('; ') || 'not enough war score';
    if (!counter) {
      log(world, from.id, 'trade', `${to.name} refuses your terms: ${why}.`);
      return null;
    }
    mine.peaceOffer = true;
    mine.peaceDeal = mirrorVillageDeal(counter);
    log(world, from.id, 'trade', `${to.name} refuses your terms and counters: ${dealText(world, mine.peaceDeal)}. Answer in the peace talks (Diplomacy tab).`);
    return null;
  }
  const theirs = warWith(to, from.id)!;
  theirs.peaceOffer = true;
  theirs.peaceDeal = clean;
  log(world, from.id, 'trade', `You put your terms to ${to.name}. They answer in their Diplomacy tab.`);
  log(world, to.id, 'trade', `${from.name} offers peace: ${dealText(world, clean)}. Answer in the Diplomacy tab (D).`);
  return null;
}

/** Turn down the peace offer waiting from `otherId`: the war goes on. */
export function refuseVillagePeace(world: World, realm: Realm, otherId: number): string | null {
  const w = warWith(realm, otherId);
  const other = world.realms.find((r) => r.id === otherId);
  if (!w || !other) return 'You are not at war with that village.';
  if (!w.peaceOffer) return `${other.name} has not offered peace.`;
  delete w.peaceOffer;
  delete w.peaceDeal;
  log(world, realm.id, 'trade', `You turn down the peace ${other.name} offered.`);
  log(world, other.id, 'trade', `${realm.name} turns down your peace offer. The war goes on.`);
  return null;
}

function termsText(world: World, t: VillageTerms, you: boolean): string {
  if (t.takeover) return you ? 'your village becomes theirs' : 'their village becomes yours';
  const wc = warCfg(world);
  const who = you ? 'you pay' : 'they pay you';
  return [t.coin ? `${who} ${t.coin} coin` : '', t.reparations ? `${who} ${wc.reparationsPerDay} coin a day for ${wc.truceDays} days` : '', t.humiliate ? (you ? 'you are humiliated' : 'they are humiliated') : '', t.embargo ? (you ? 'you are embargoed' : 'they are embargoed') : '', t.pact ? 'a trade pact' : ''].filter(Boolean).join(', ');
}

/** An offer in words, for the village it was put to. */
export function dealText(world: World, d: VillagePeaceDeal): string {
  const ask = termsText(world, d, true);
  const give = d.give ? termsText(world, d.give, false) : '';
  if (ask && give) return `${ask}; in return ${give}`;
  return ask || give || 'a white peace';
}

/** One side hands its terms over: coin now, reparations and shame after the peace. */
function payTerms(world: World, payer: Realm, payee: Realm, t: VillageTerms, until: number): void {
  const wc = warCfg(world);
  const coin = Math.min(Math.max(0, Math.floor(t.coin)), Math.floor(payer.stock.coin ?? 0));
  if (coin) {
    payer.stock.coin = (payer.stock.coin ?? 0) - coin;
    payee.stock.coin = (payee.stock.coin ?? 0) + coin;
    log(world, payee.id, 'trade', `${payer.name} pays you ${coin} coin for peace.`);
    log(world, payer.id, 'trade', `You pay ${payee.name} ${coin} coin for peace.`);
  }
  if (t.reparations) {
    payer.reparations = (payer.reparations ?? []).filter((r) => r.to !== payee.id);
    payer.reparations.push({ to: payee.id, perDay: wc.reparationsPerDay, until });
    log(world, payer.id, 'trade', `You must pay ${payee.name} ${wc.reparationsPerDay} coin a day for ${wc.truceDays} days in war reparations.`);
  }
  if (t.embargo) setEmbargo(world, payee, payer, wc.truceDays > tc(world).embargoDays ? wc.truceDays : tc(world).embargoDays);
  if (t.pact) {
    delete payer.embargo?.[payee.id];
    delete payee.embargo?.[payer.id];
    for (const [a, b] of [[payer, payee], [payee, payer]] as const) if (!(a.tradePacts ??= []).includes(b.id)) a.tradePacts.push(b.id);
    log(world, payer.id, 'trade', `You sign a trade pact with ${payee.name}.`);
  }
  if (t.humiliate) {
    payer.grievance += wc.humiliateGrievance;
    log(world, payer.id, 'unrest', `Your people are shamed by the peace with ${payee.name}.`);
  }
}

/** Peace on these terms, put by `winner` (the side that made the offer) to `loser`: both halves are carried out, and both get a truce. */
export function signVillagePeace(world: World, winner: Realm, loser: Realm, deal: VillagePeaceDeal): void {
  const wc = warCfg(world);
  if (deal.takeover) {
    takeOver(world, winner, loser);
    return;
  }
  if (deal.give?.takeover) {
    takeOver(world, loser, winner);
    return;
  }
  makePeace(world, winner, loser);
  const until = dayNumber(world) + wc.truceDays;
  payTerms(world, loser, winner, deal, until);
  if (deal.give) payTerms(world, winner, loser, deal.give, until);
  for (const [a, b] of [
    [winner, loser],
    [loser, winner],
  ] as const) {
    a.truceUntil ??= {};
    a.truceUntil[b.id] = until;
  }
}

/** The loser's village becomes the winner's: its people, buildings and stores. It plays no more. */
export function takeOver(world: World, winner: Realm, loser: Realm): void {
  makePeace(world, winner, loser);
  for (const b of world.buildings) if (b.realmId === loser.id) b.realmId = winner.id;
  const people = villagersOf(world, loser.id);
  for (const v of people) {
    v.realmId = winner.id;
    v.job = null;
    v.squadId = null;
    v.path = [];
    v.state = 'idle';
  }
  for (const [r, n] of Object.entries(loser.stock)) winner.stock[r] = (winner.stock[r] ?? 0) + (n ?? 0);
  loser.stock = {};
  loser.squads = [];
  // The dens around the conquered land are the winner's problem now (they must not keep raiding a village that no longer plays).
  for (const d of world.dens) if (d.realmId === loser.id) d.realmId = winner.id;
  for (const b of world.battles ?? []) if (b.realmId === loser.id) b.realmId = winner.id;
  // Every other village forgets its wars, pacts and offers with the conquered one.
  for (const r of world.realms) {
    r.wars = (r.wars ?? []).filter((w) => w.with !== loser.id);
    r.allies = (r.allies ?? []).filter((x) => x !== loser.id);
    r.allyOffers = (r.allyOffers ?? []).filter((x) => x !== loser.id);
  }
  forgetRealmTerms(world, loser.id);
  loser.wars = [];
  loser.allies = [];
  loser.conqueredBy = winner.id;
  log(world, winner.id, 'unlock', `${loser.name} is yours! Its ${people.length} people, its buildings and its stores now belong to your village.`);
  log(world, loser.id, 'raid', `${winner.name} has taken over your village.`);
  for (const r of world.realms) if (r.id !== winner.id && r.id !== loser.id) log(world, r.id, 'trade', `${winner.name} has taken over ${loser.name}.`);
}

/** End of day: villages owing war reparations pay what they can; debts end with the truce. */
export function reparationsEndOfDay(world: World, realm: Realm): void {
  if (!realm.reparations?.length) return;
  const today = dayNumber(world);
  realm.reparations = realm.reparations.filter((r) => {
    const to = world.realms.find((x) => x.id === r.to);
    if (!to || to.conqueredBy !== undefined || today > r.until) return false;
    const pay = Math.min(r.perDay, Math.floor(realm.stock.coin ?? 0));
    if (pay > 0) {
      realm.stock.coin = (realm.stock.coin ?? 0) - pay;
      to.stock.coin = (to.stock.coin ?? 0) + pay;
    }
    return true;
  });
  if (!realm.reparations.length) delete realm.reparations;
}
