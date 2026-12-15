// Peace deals: pick the provinces you hold (take them, hand them back to an ally, or set them free),
// gold, and other terms (reparations, tolls, broken alliances, humiliation). See what it costs in war
// score and whether they would sign, at any point in the war. Pure: the UI previews with the same numbers.
// Terms are a small registry (CLAUSES) so later systems (subjects/vassals) can add their own.
// Deals are two-sided: `give` holds what the side making the offer hands over in return.
import type { GrandWorld, Nation, PeaceDeal, Province, Treaty, War } from '@game/shared';
import { relationOf } from './nations';
import { cfgOf, devOf, glog } from './world';
import { makeSubject, subjugateCost, subjugateProblem } from './subjects';
import type { GrandConfig } from './config';
import { counterSearch } from '../counter';

export interface DealVerdict {
  /** War score the deal costs, and the war score the asking side has. */
  cost: number;
  score: number;
  accept: boolean;
  /** Why they would sign or refuse, with the points each reason is worth. */
  reasons: { text: string; value: number }[];
  /** Things that make the deal impossible (not theirs to give, and so on). */
  problems: string[];
  /** War score the deal is short of being signed (0 when they would sign). */
  want: number;
}

/** What a clause needs to know: the world, the winner and the loser of the deal. */
export interface ClauseCtx {
  world: GrandWorld;
  cfg: GrandConfig;
  war: War;
  winner: Nation;
  loser: Nation;
}

/** One peace term beyond land and gold. Add an entry to offer a new kind of term. */
export interface PeaceClause {
  /** Short name for the deal editor, and a line on what it does. */
  label: string;
  /** The same term seen by the side that hands it over (for the "You give" column). */
  giveLabel: string;
  help: (c: ClauseCtx) => string;
  /** War score it costs, or a reason it cannot be asked for. */
  cost: (c: ClauseCtx) => number | string;
  /** Carry it out when the peace is signed; returns the words for the peace message. */
  apply: (c: ClauseCtx) => string;
}

/** Ties of the loser that annulling would cut: its alliances, and its rivalry with the winner. */
function ties(c: ClauseCtx): { allies: number[]; rival: boolean } {
  const allies = Object.entries(c.loser.relations)
    .filter(([id, r]) => r.alliance && c.world.nations[Number(id)]?.alive)
    .map(([id]) => Number(id));
  const rival = !!(c.loser.relations[c.winner.id]?.rival || c.winner.relations[c.loser.id]?.rival);
  return { allies, rival };
}

/** Start a running treaty (replaces an older one of the same kind between the same two). */
function addTreaty(c: ClauseCtx, kind: string, share: number): void {
  const list = (c.world.treaties ??= []);
  c.world.treaties = list.filter((t) => !(t.kind === kind && t.from === c.loser.id && t.to === c.winner.id));
  c.world.treaties.push({ kind, from: c.loser.id, to: c.winner.id, share, until: c.world.day + c.cfg.war.truceDays });
}

export const CLAUSES: Record<string, PeaceClause> = {
  subjugate: {
    label: 'Make them your subject',
    giveLabel: 'Become their subject',
    help: (c) => `${c.loser.name} becomes your subject: it pays you ${Math.round(c.cfg.subjects.tribute * 100)}% of its income, joins your wars and opens its roads. Later you can integrate it or let it go.`,
    cost: (c) => subjugateProblem(c.world, c.winner, c.loser) ?? subjugateCost(c.world, c.winner, c.loser),
    apply: (c) => {
      makeSubject(c.world, c.winner, c.loser);
      return `becomes a subject of ${c.winner.name}`;
    },
  },
  reparations: {
    label: 'War reparations',
    giveLabel: 'Pay war reparations',
    help: (c) => `They pay you ${Math.round(c.cfg.peace.reparationsShare * 100)}% of their income every month until the truce ends.`,
    cost: (c) => c.cfg.peace.reparationsScore,
    apply: (c) => {
      addTreaty(c, 'reparations', c.cfg.peace.reparationsShare);
      return 'pays war reparations';
    },
  },
  tolls: {
    label: 'Trade and toll rights',
    giveLabel: 'Grant trade and toll rights',
    help: (c) => `Your merchants trade freely in their lands and take ${Math.round(c.cfg.peace.tollsShare * 100)}% of their goods and trade income every month until the truce ends.`,
    cost: (c) => c.cfg.peace.tollsScore,
    apply: (c) => {
      addTreaty(c, 'tolls', c.cfg.peace.tollsShare);
      relationOf(c.winner, c.loser.id).trade = relationOf(c.loser, c.winner.id).trade = true;
      return 'grants trade and toll rights';
    },
  },
  embargo: {
    label: 'Trade embargo',
    giveLabel: 'Accept their trade embargo',
    help: () => `You bar their merchants from your markets until the truce ends: no trade pact income either way, and their income suffers.`,
    cost: (c) => c.cfg.peace.embargoScore,
    apply: (c) => {
      const rel = relationOf(c.winner, c.loser.id);
      rel.embargo = c.world.day + c.cfg.war.truceDays;
      rel.trade = relationOf(c.loser, c.winner.id).trade = false;
      return 'is barred from their markets';
    },
  },
  openmarkets: {
    label: 'Open markets',
    giveLabel: 'Open your markets to them',
    help: () => 'Both sides lift any embargo and sign a trade pact: merchants of both trade freely and both earn from it.',
    cost: (c) => c.cfg.peace.openScore,
    apply: (c) => {
      const a = relationOf(c.winner, c.loser.id);
      const b = relationOf(c.loser, c.winner.id);
      delete a.embargo;
      delete b.embargo;
      a.trade = b.trade = true;
      return 'opens its markets';
    },
  },
  annul: {
    label: 'Annul alliances, end rivalry',
    giveLabel: 'Annul your alliances, end rivalry',
    help: () => 'They break every alliance they have and drop any rivalry with you.',
    cost: (c) => {
      const t = ties(c);
      const n = t.allies.length + (t.rival ? 1 : 0);
      return n ? c.cfg.peace.annulScore + n * c.cfg.peace.annulPerTie : 'They have no alliances or rivalry with you to break.';
    },
    apply: (c) => {
      const t = ties(c);
      for (const id of t.allies) {
        relationOf(c.loser, id).alliance = false;
        const o = c.world.nations[id];
        if (o) relationOf(o, c.loser.id).alliance = false;
      }
      relationOf(c.loser, c.winner.id).rival = relationOf(c.winner, c.loser.id).rival = false;
      return 'breaks its alliances';
    },
  },
  humiliate: {
    label: 'Humiliate',
    giveLabel: 'Be humiliated',
    help: (c) => `You gain ${c.cfg.peace.humiliatePrestige} prestige and they lose it; their people grow weary and restless.`,
    cost: (c) => c.cfg.peace.humiliateScore,
    apply: (c) => {
      const pc = c.cfg.peace;
      c.winner.prestige = Math.min(100, c.winner.prestige + pc.humiliatePrestige);
      c.loser.prestige = Math.max(0, c.loser.prestige - pc.humiliatePrestige);
      c.loser.weariness = Math.min(20, c.loser.weariness + pc.humiliateWeariness);
      for (const p of c.world.provinces) if (p.owner === c.loser.id) p.unrest += pc.humiliateUnrest;
      return 'is humiliated';
    },
  },
};

/** War score a set of provinces costs: bigger and richer land costs more, at least 8 each. */
export function landCost(provinces: Province[], loserDev: number): number {
  return provinces.reduce((s, p) => s + Math.max(8, (devOf(p) / Math.max(1, loserDev)) * 150), 0);
}

/** Provinces of the other side's leader that `side` holds and could ask for. */
export function demandable(world: GrandWorld, war: War, side: 0 | 1): Province[] {
  const loser = side === 0 ? war.defenders[0]! : war.attackers[0]!;
  const ours = side === 0 ? war.attackers : war.defenders;
  return world.provinces.filter((p) => p.owner === loser && p.controller !== null && ours.includes(p.controller));
}

/** The realm of `side` (other than its leader) a province would go back to: one with a core there, or null. */
export function returnTo(world: GrandWorld, war: War, side: 0 | 1, p: Province): number | null {
  const ours = side === 0 ? war.attackers : war.defenders;
  return ours.slice(1).find((id) => world.nations[id]?.alive && p.cores.includes(id)) ?? null;
}

/** Why a province cannot be set free, or null when it can. */
export function liberateProblem(world: GrandWorld, loser: Nation, p: Province): string | null {
  if (p.id === loser.capital) return `${p.name} is their capital and cannot be set free.`;
  if (world.characters.some((c) => c.alive && c.player && c.village?.province === p.id)) return `${p.name} has a player's village and cannot be set free.`;
  return null;
}

const ids = (world: GrandWorld, list: number[] | undefined) =>
  [...new Set(list ?? [])].map((id) => world.provinces[id]).filter((p): p is Province => !!p);

/** Nothing asked and nothing given: a white peace. */
export const isEmptyDeal = (d: PeaceDeal | undefined): boolean => !d || (!d.provinces.length && !d.gold && !d.returns?.length && !d.liberate?.length && !d.clauses?.length && isEmptyDeal(d.give));

/** A clean copy of a deal: whole numbers, known clauses, no doubles. What is given in return is cleaned the same way. */
export function cleanDeal(d: Partial<PeaceDeal>, nested = false): PeaceDeal {
  const list = (l: unknown) => (Array.isArray(l) ? [...new Set(l.filter((x): x is number => Number.isInteger(x)))] : []);
  const out: PeaceDeal = {
    provinces: list(d.provinces),
    gold: Math.max(0, Math.floor(Number(d.gold) || 0)),
    returns: list(d.returns),
    liberate: list(d.liberate),
    clauses: Array.isArray(d.clauses) ? [...new Set(d.clauses.filter((k): k is string => typeof k === 'string' && Object.hasOwn(CLAUSES, k)))] : [],
  };
  if (!nested && d.give && typeof d.give === 'object') {
    const give = cleanDeal(d.give, true);
    if (!isEmptyDeal(give)) out.give = give;
  }
  return out;
}

/** The same deal seen from the other side: what was asked is now given, and the other way round. */
export function mirrorDeal(d: PeaceDeal): PeaceDeal {
  const out = cleanDeal(d.give ?? { provinces: [], gold: 0 }, true);
  const give = cleanDeal({ ...d, give: undefined }, true);
  if (!isEmptyDeal(give)) out.give = give;
  return out;
}

interface Priced {
  cost: number;
  items: { text: string; value: number }[];
  problems: string[];
}

/** What `side` asking the other leader for one half of a deal (land, gold, terms) costs in war score, and what makes it impossible. */
function priceHalf(world: GrandWorld, war: War, side: 0 | 1, deal: PeaceDeal): Priced {
  const cfg = cfgOf(world);
  const score = side === 0 ? war.score : -war.score;
  const loserId = side === 0 ? war.defenders[0]! : war.attackers[0]!;
  const winner = world.nations[side === 0 ? war.attackers[0]! : war.defenders[0]!]!;
  const loser = world.nations[loserId]!;
  const ctx: ClauseCtx = { world, cfg, war, winner, loser };
  const problems: string[] = [];
  const held = new Set(demandable(world, war, side).map((p) => p.id));
  const provinces = ids(world, deal.provinces);
  const returns = ids(world, deal.returns);
  const freed = ids(world, deal.liberate);
  const all = [...provinces, ...returns, ...freed];
  for (const p of all) if (!held.has(p.id)) problems.push(`${p.name} is not theirs, or your side does not hold it.`);
  if (new Set(all.map((p) => p.id)).size < all.length) problems.push('A province can only be asked for once.');
  for (const p of returns) if (returnTo(world, war, side, p) === null) problems.push(`No realm on your side has a core in ${p.name}.`);
  for (const p of freed) {
    const why = liberateProblem(world, loser, p);
    if (why) problems.push(why);
  }
  const theirs = world.provinces.filter((p) => p.owner === loserId);
  const allOfIt = theirs.length > 0 && theirs.every((p) => all.includes(p));
  if (provinces.some((p) => p.id === loser.capital) && !allOfIt && score < cfg.war.capitalScore) problems.push(`Their capital needs a war score of ${cfg.war.capitalScore}.`);
  if (returns.some((p) => p.id === loser.capital) && !allOfIt && score < cfg.war.capitalScore) problems.push(`Their capital needs a war score of ${cfg.war.capitalScore}.`);
  if (allOfIt && freed.length) problems.push('Leave them some land of their own, or take it all: they cannot both lose everything and set land free.');
  if (allOfIt && deal.clauses?.includes('subjugate')) problems.push('Take all their land or make them your subject, not both.');
  if (allOfIt && score < cfg.war.annexScore) problems.push(`Taking all of ${loser.name} needs a war score of ${cfg.war.annexScore}.`);
  const gold = Math.max(0, Math.floor(deal.gold || 0));
  if (gold > Math.max(0, Math.floor(loser.treasury))) problems.push(`${loser.name} has only ${Math.max(0, Math.floor(loser.treasury))} gold.`);
  const loserDev = theirs.reduce((s, p) => s + devOf(p), 0);
  const land = provinces.length ? Math.round(landCost(provinces, loserDev)) : 0;
  const back = returns.length ? Math.round(landCost(returns, loserDev) * cfg.peace.returnCost) : 0;
  const free = freed.length ? Math.round(landCost(freed, loserDev) * cfg.peace.liberateCost) : 0;
  const coin = Math.round(gold / Math.max(0.1, cfg.war.peaceGoldPerScore));
  const items: { text: string; value: number }[] = [];
  if (land) items.push({ text: `Land: ${provinces.map((p) => p.name).join(', ')}`, value: land });
  if (back) items.push({ text: `Return to allies: ${returns.map((p) => p.name).join(', ')}`, value: back });
  if (free) items.push({ text: `Set free: ${freed.map((p) => p.name).join(', ')}`, value: free });
  if (coin) items.push({ text: `${gold} gold`, value: coin });
  let terms = 0;
  for (const k of deal.clauses ?? []) {
    const cl = CLAUSES[k];
    if (!cl) {
      problems.push(`Unknown term: ${k}.`);
      continue;
    }
    const c = cl.cost(ctx);
    if (typeof c === 'string') problems.push(c);
    else {
      terms += c;
      items.push({ text: cl.label, value: c });
    }
  }
  return { cost: land + back + free + coin + terms, items, problems };
}

/**
 * What `side` (0 attackers, 1 defenders) asking for `deal`, and giving `deal.give` in return, costs in
 * war score, and whether the other side would sign. They sign when the net cost (asked less given) fits
 * the war score: a winning side gives up to its war score (more when war-weary), a losing side wants
 * about its lead paid back (a white peace is fine while it leads by peaceWhiteMax or less).
 */
export function evaluatePeaceDeal(world: GrandWorld, war: War, side: 0 | 1, deal: PeaceDeal): DealVerdict {
  const cfg = cfgOf(world);
  const score = side === 0 ? war.score : -war.score;
  const loser = world.nations[side === 0 ? war.defenders[0]! : war.attackers[0]!]!;
  const ask = priceHalf(world, war, side, deal);
  const give = deal.give ? priceHalf(world, war, side === 0 ? 1 : 0, deal.give) : { cost: 0, items: [], problems: [] };
  const problems = [...ask.problems, ...give.problems.map((p) => `You give: ${p.replace('your side does not hold it', 'they do not hold it')}`)];
  if (deal.give) {
    const mine = new Set([...deal.provinces, ...(deal.returns ?? []), ...(deal.liberate ?? [])]);
    if ([...deal.give.provinces, ...(deal.give.returns ?? []), ...(deal.give.liberate ?? [])].some((id) => mine.has(id))) problems.push('A province cannot be both asked for and given.');
    for (const k of deal.give.clauses ?? []) if (deal.clauses?.includes(k)) problems.push(`${CLAUSES[k]?.label ?? k} cannot go both ways.`);
  }
  const reasons: { text: string; value: number }[] = [{ text: score >= 0 ? 'Your war score' : 'They are winning', value: score }];
  for (const i of ask.items) reasons.push({ text: i.text, value: -i.value });
  for (const i of give.items) reasons.push({ text: `You give: ${i.text}`, value: i.value });
  const cost = ask.cost - give.cost;
  // A war-weary loser gives a little more than the war score alone says.
  const weary = score > 0 && cost > 0 ? Math.round(loser.weariness * cfg.peace.wearinessGive) : 0;
  if (weary) reasons.push({ text: 'They are tired of war', value: weary });
  const allowance = score > 0 ? score + weary : Math.min(0, score + cfg.war.peaceWhiteMax);
  const accept = cost <= allowance;
  if (accept) reasons.push({ text: 'They would sign', value: allowance - cost });
  else if (cost <= 0 && !deal.give) reasons.push({ text: `They take a white peace only if they lead by ${cfg.war.peaceWhiteMax} or less`, value: allowance - cost });
  else reasons.push({ text: score > 0 ? 'Asks for more than your war score' : 'They want more for peace', value: allowance - cost });
  return { cost, score, accept: accept && !problems.length, want: Math.max(0, cost - allowance), reasons, problems };
}

/** The deal the other side would sign that stays closest to `deal`: ask less, then give gold or terms in return. Null when none. */
export function counterDeal(world: GrandWorld, war: War, side: 0 | 1, deal: PeaceDeal): PeaceDeal | null {
  const cfg = cfgOf(world);
  const me = world.nations[side === 0 ? war.attackers[0]! : war.defenders[0]!]!;
  const judge = (d: PeaceDeal) => evaluatePeaceDeal(world, war, side, d);
  const without = (l: number[] | undefined, id: number) => (l ?? []).filter((x) => x !== id);
  const drops = (d: PeaceDeal): PeaceDeal[] => {
    const out: PeaceDeal[] = [];
    for (const id of d.provinces) out.push({ ...d, provinces: without(d.provinces, id) });
    for (const id of d.returns ?? []) out.push({ ...d, returns: without(d.returns, id) });
    for (const id of d.liberate ?? []) out.push({ ...d, liberate: without(d.liberate, id) });
    for (const k of d.clauses ?? []) out.push({ ...d, clauses: (d.clauses ?? []).filter((x) => x !== k) });
    if (d.gold) {
      const cut = Math.ceil(judge(d).want * cfg.war.peaceGoldPerScore) + 1;
      out.push({ ...d, gold: Math.max(0, d.gold - cut) }, { ...d, gold: 0 });
    }
    return out.map((x) => cleanDeal(x));
  };
  const adds = (d: PeaceDeal, want: number): PeaceDeal[] => {
    const g = d.give ?? { provinces: [], gold: 0 };
    const out: PeaceDeal[] = [];
    const more = Math.min(Math.max(0, Math.floor(me.treasury)), g.gold + Math.ceil(want * cfg.war.peaceGoldPerScore) + 1);
    if (more > g.gold) out.push({ ...d, give: { ...g, gold: more } });
    for (const k of ['reparations', 'tolls']) if (!g.clauses?.includes(k) && !d.clauses?.includes(k)) out.push({ ...d, give: { ...g, clauses: [...(g.clauses ?? []), k] } });
    // Out of gold and terms: hand over land they could take, so a beaten realm can always find a deal.
    if (!out.length) {
      const used = new Set([...g.provinces, ...(g.returns ?? []), ...(g.liberate ?? []), ...d.provinces, ...(d.returns ?? []), ...(d.liberate ?? [])]);
      for (const p of demandable(world, war, side === 0 ? 1 : 0)) if (!used.has(p.id)) out.push({ ...d, give: { ...g, provinces: [...g.provinces, p.id] } });
    }
    return out.map((x) => cleanDeal(x));
  };
  return counterSearch(cleanDeal(deal), judge, drops, adds);
}

/** A deal in words, for the side it is put to ("you" = the side that would sign it). */
export function dealWords(world: GrandWorld, d: PeaceDeal): string {
  const half = (h: PeaceDeal, you: boolean) => {
    const names = (l: number[] | undefined) => (l ?? []).map((id) => world.provinces[id]?.name ?? '?').join(', ');
    return [
      h.provinces.length ? `${you ? 'you cede' : 'they cede'} ${names(h.provinces)}` : '',
      h.returns?.length ? `${you ? 'you return' : 'they return'} ${names(h.returns)}` : '',
      h.liberate?.length ? `${you ? 'you set' : 'they set'} ${names(h.liberate)} free` : '',
      h.gold ? `${you ? 'you pay' : 'they pay'} ${h.gold} gold` : '',
      ...(h.clauses ?? []).map((k) => `${you ? 'a term on you' : 'a term on them'}: ${CLAUSES[k]?.label.toLowerCase() ?? k}`),
    ].filter(Boolean);
  };
  const parts = [...half(d, true), ...(d.give ? half(d.give, false) : [])];
  return parts.length ? parts.join('; ') : 'a white peace';
}

/**
 * Carry out the non-land parts of a signed deal (returns, freed land, clauses). Land the winner takes
 * and gold are handled by makePeace. `cede` is passed in to avoid an import cycle with war.ts.
 */
export function applyPeaceTerms(world: GrandWorld, war: War, side: 0 | 1, deal: PeaceDeal, cede: (world: GrandWorld, p: Province, to: number) => void): string[] {
  const cfg = cfgOf(world);
  const winner = world.nations[side === 0 ? war.attackers[0]! : war.defenders[0]!]!;
  const loser = world.nations[side === 0 ? war.defenders[0]! : war.attackers[0]!]!;
  const parts: string[] = [];
  const back = ids(world, deal.returns).filter((p) => p.owner === loser.id);
  const given: string[] = [];
  for (const p of back) {
    const to = returnTo(world, war, side, p);
    if (to === null) continue;
    cede(world, p, to);
    given.push(`${p.name} to ${world.nations[to]!.name}`);
  }
  if (given.length) parts.push(`returns ${given.join(', ')}`);
  const freed = ids(world, deal.liberate).filter((p) => p.owner === loser.id && !liberateProblem(world, loser, p));
  for (const p of freed) {
    p.owner = null;
    p.controller = null;
    p.lord = null;
    if (!p.claims.includes(loser.id)) p.claims.push(loser.id);
    glog(world, loser.id, 'peace', `${p.name} is set free by the peace and now rules itself.`, p.id);
  }
  if (freed.length) parts.push(`sets ${freed.map((p) => p.name).join(', ')} free`);
  const ctx: ClauseCtx = { world, cfg, war, winner, loser };
  for (const k of deal.clauses ?? []) {
    const cl = CLAUSES[k];
    if (cl && typeof cl.cost(ctx) === 'number') parts.push(cl.apply(ctx));
  }
  return parts;
}

/** Monthly: running treaties pay out, and end when the truce does (or when the two fight again). */
export function treatiesMonth(world: GrandWorld): void {
  const list = world.treaties;
  if (!list?.length) return;
  world.treaties = list.filter((t) => {
    const from = world.nations[t.from];
    const to = world.nations[t.to];
    if (!from?.alive || !to?.alive || world.day > t.until) return false;
    if (world.wars.some((w) => (w.attackers.includes(t.from) && w.defenders.includes(t.to)) || (w.attackers.includes(t.to) && w.defenders.includes(t.from)))) return false;
    payTreaty(t, from, to);
    return true;
  });
}

function payTreaty(t: Treaty, from: Nation, to: Nation): void {
  const l = from.ledger;
  const base = t.kind === 'tolls' ? (l['Goods and trade'] ?? 0) : (l.Taxes ?? 0) + (l['Goods and trade'] ?? 0);
  const amount = Math.round(Math.max(0, base) * t.share * 10) / 10;
  if (amount <= 0) return;
  const label = t.kind === 'tolls' ? 'Tolls' : 'War reparations';
  from.treasury -= amount;
  to.treasury += amount;
  from.ledger = { ...l, [label]: (l[label] ?? 0) - amount, Balance: (l.Balance ?? 0) - amount };
  const tl = to.ledger;
  to.ledger = { ...tl, [label]: (tl[label] ?? 0) + amount, Balance: (tl.Balance ?? 0) + amount };
}
