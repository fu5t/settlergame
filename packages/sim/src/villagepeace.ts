// Peace deals between villages: coin from the loser, or (for computer villages) the whole village
// taken over. Priced in war score; computer villages answer at once, players answer in Diplomacy.
import type { Realm, VillagePeaceDeal } from '@game/shared';
import { dayNumber } from './economy';
import { log } from './log';
import { makePeace, warCfg, warScore, warWith } from './villagewar';
import { villagersOf, type World } from './world';

export interface VillagePeaceVerdict {
  cost: number;
  score: number;
  accept: boolean;
  reasons: { text: string; value: number }[];
  problems: string[];
}

/** What `from` asking `to` for `deal` costs in war score, and whether `to` would sign. */
export function evaluateVillagePeace(world: World, from: Realm, to: Realm, deal: VillagePeaceDeal): VillagePeaceVerdict {
  const wc = warCfg(world);
  const score = warScore(world, from, to.id);
  const problems: string[] = [];
  if (!warWith(from, to.id)) problems.push(`You are not at war with ${to.name}.`);
  const coin = Math.max(0, Math.floor(deal.coin || 0));
  if (!deal.takeover && coin > Math.floor(to.stock.coin ?? 0)) problems.push(`${to.name} has only ${Math.floor(to.stock.coin ?? 0)} coin.`);
  if (deal.takeover && !to.computer) problems.push('Only computer-run villages can be taken over (for now).');
  if (deal.takeover && score < wc.takeoverScore) problems.push(`Taking over ${to.name} needs a war score of ${wc.takeoverScore} (you have ${score}).`);
  const cost = deal.takeover ? wc.takeoverScore : Math.round(coin / Math.max(0.1, wc.peaceCoinPerScore));
  const reasons = [{ text: score >= 0 ? 'Your war score' : 'They are winning', value: score }];
  if (deal.takeover) reasons.push({ text: `Their whole village`, value: -cost });
  else if (coin) reasons.push({ text: `${coin} coin`, value: -cost });
  let accept: boolean;
  if (!cost) {
    accept = score >= -wc.peaceWhiteMax;
    if (!accept) reasons.push({ text: `They take a white peace only if they lead by ${wc.peaceWhiteMax} or less`, value: score + wc.peaceWhiteMax });
  } else {
    accept = score > 0 && cost <= score;
    reasons.push({ text: accept ? 'They would sign' : 'Asks for more than your war score', value: score - cost });
  }
  return { cost, score, accept: accept && !problems.length, reasons, problems };
}

/** Put a deal to the enemy: a computer village answers now; a player gets it in their Diplomacy tab. */
export function proposeVillagePeace(world: World, from: Realm, toId: number, deal: VillagePeaceDeal): string | null {
  const to = world.realms.find((r) => r.id === toId);
  if (!to || to.id === from.id) return 'Pick another village.';
  const clean = { coin: Math.max(0, Math.floor(deal.coin || 0)), takeover: !!deal.takeover };
  const v = evaluateVillagePeace(world, from, to, clean);
  if (v.problems.length) return v.problems.join(' ');
  if (to.computer) {
    if (!v.accept) {
      log(world, from.id, 'trade', `${to.name} refuses your terms: ${v.reasons.filter((r) => r.value < 0).map((r) => r.text).join('; ') || 'not enough war score'}.`);
      return null;
    }
    signVillagePeace(world, from, to, clean);
    return null;
  }
  const theirs = warWith(to, from.id)!;
  theirs.peaceOffer = true;
  theirs.peaceDeal = clean;
  log(world, from.id, 'trade', `You put your terms to ${to.name}. They answer in their Diplomacy tab.`);
  log(world, to.id, 'trade', `${from.name} offers peace: ${dealText(world, clean)}. Answer in the Diplomacy tab (D).`);
  return null;
}

export function dealText(world: World, d: VillagePeaceDeal): string {
  void world;
  return d.takeover ? 'your village becomes theirs' : d.coin ? `you pay ${d.coin} coin` : 'a white peace';
}

/** Peace on these terms: `winner` gets the coin (or the whole village), and both get a truce. */
export function signVillagePeace(world: World, winner: Realm, loser: Realm, deal: VillagePeaceDeal): void {
  const wc = warCfg(world);
  if (deal.takeover) {
    takeOver(world, winner, loser);
    return;
  }
  const coin = Math.min(Math.max(0, Math.floor(deal.coin)), Math.floor(loser.stock.coin ?? 0));
  if (coin) {
    loser.stock.coin = (loser.stock.coin ?? 0) - coin;
    winner.stock.coin = (winner.stock.coin ?? 0) + coin;
    log(world, winner.id, 'trade', `${loser.name} pays you ${coin} coin for peace.`);
    log(world, loser.id, 'trade', `You pay ${winner.name} ${coin} coin for peace.`);
  }
  makePeace(world, winner, loser);
  const until = dayNumber(world) + wc.truceDays;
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
  loser.wars = [];
  loser.allies = [];
  loser.conqueredBy = winner.id;
  log(world, winner.id, 'unlock', `${loser.name} is yours! Its ${people.length} people, its buildings and its stores now belong to your village.`);
  log(world, loser.id, 'raid', `${winner.name} has taken over your village.`);
  for (const r of world.realms) if (r.id !== winner.id && r.id !== loser.id) log(world, r.id, 'trade', `${winner.name} has taken over ${loser.name}.`);
}
