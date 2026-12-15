// Diplomacy: what realms think of each other and the treaties between them.
// Opinion drifts toward what kinship, faith, borders and treaties make it, so a
// gift or an insult fades with time. Computer rulers make friends with those
// who like them, take rivals among their equals and marry into allied houses.
import type { GrandResult, GrandWorld, Nation } from '@game/shared';
import { mod, modsToday } from './mods';
import { neighboursOf, relationOf } from './nations';
import { cfgOf, charOf, devOf, glog, grandRandom } from './world';

const devCache = new WeakMap<GrandWorld, { day: number; dev: number[] }>();
/** Total development of each realm, worked out once a day. */
export function realmDev(world: GrandWorld): number[] {
  const c = devCache.get(world);
  if (c && c.day === world.day && c.dev.length === world.nations.length) return c.dev;
  const dev = world.nations.map(() => 0);
  for (const p of world.provinces) if (p.owner !== null) dev[p.owner] = (dev[p.owner] ?? 0) + devOf(p);
  devCache.set(world, { day: world.day, dev });
  return dev;
}

/** A big realm that borders both and dwarfs each of them: a reason to stand together. */
export function commonThreat(world: GrandWorld, a: Nation, b: Nation): Nation | undefined {
  const dev = realmDev(world);
  const nb = neighboursOf(world, b.id);
  const big = Math.max(dev[a.id] ?? 0, dev[b.id] ?? 0) * 1.6;
  return neighboursOf(world, a.id)
    .filter((id) => id !== b.id && nb.includes(id) && (dev[id] ?? 0) > big && !relationOf(a, id).alliance && !relationOf(b, id).alliance)
    .map((id) => world.nations[id]!)
    .sort((x, y) => (dev[y.id] ?? 0) - (dev[x.id] ?? 0))[0];
}

export const DIPLO_ACTIONS: Record<string, { name: string; desc: string }> = {
  ally: { name: 'Propose an alliance', desc: 'Each will join the other\'s defensive wars. Needs a good opinion of you.' },
  break: { name: 'Break the alliance', desc: 'Ends the alliance. They will not forget.' },
  marry: { name: 'Royal marriage', desc: 'Ties the two houses: better opinion, and a claim if their line dies out.' },
  improve: { name: 'Send an envoy', desc: 'Spend authority to raise their opinion of you. It fades slowly.' },
  insult: { name: 'Insult them', desc: 'Their opinion of you falls; your prestige rises a little.' },
  rival: { name: 'Declare them a rival', desc: 'Prestige while you outdo them; easier to justify war against them.' },
  unrival: { name: 'Drop the rivalry', desc: 'They are no longer your rival.' },
  access: { name: 'Ask for military access', desc: 'Your armies may march through their land.' },
  trade: { name: 'Propose a trade pact', desc: 'Merchants of both realms trade freely: both earn gold every month from it, more if they sell goods you lack.' },
  embargo: { name: 'Embargo them', desc: 'Bars their merchants from your markets for a time: no trade pact income either way, and their income suffers. They will resent it.' },
  lift: { name: 'Lift the embargo', desc: 'Opens your markets to them again.' },
  untrade: { name: 'End the trade pact', desc: 'Closes your markets to them. They will be annoyed.' },
};

/** Has `from` barred `toId` from its markets? */
export function embargoed(world: GrandWorld, from: Nation, toId: number): boolean {
  return (from.relations[String(toId)]?.embargo ?? 0) > world.day;
}
/** Is trade between the two shut by an embargo from either side? */
export function embargoBetween(world: GrandWorld, a: Nation, b: Nation): boolean {
  return embargoed(world, a, b.id) || embargoed(world, b, a.id);
}

export function atWarWith(world: GrandWorld, a: number, b: number): boolean {
  return world.wars.some((w) => (w.attackers.includes(a) && w.defenders.includes(b)) || (w.defenders.includes(a) && w.attackers.includes(b)));
}

export function atWar(world: GrandWorld, a: number): boolean {
  return world.wars.some((w) => w.attackers.includes(a) || w.defenders.includes(a));
}

export function alliesOf(world: GrandWorld, n: Nation): Nation[] {
  return Object.entries(n.relations)
    .filter(([, r]) => r.alliance)
    .map(([id]) => world.nations[Number(id)]!)
    .filter((o) => o?.alive);
}

/** What one realm's opinion of another settles toward, with the reasons (for tooltips). */
export function baseOpinion(world: GrandWorld, a: Nation, b: Nation): { value: number; reasons: [string, number][] } {
  const reasons: [string, number][] = [];
  const rel = relationOf(a, b.id);
  reasons.push(a.race === b.race ? ['Same people', 25] : ['Other people', -10]);
  reasons.push(a.religion === b.religion ? ['Same faith', 20] : ['Other faith', -15]);
  if (rel.alliance) reasons.push(['Allies', 40]);
  if (rel.marriage) reasons.push(['Royal marriage', 20]);
  if (rel.trade) reasons.push(['Trade pact', 15]);
  if (rel.rival || relationOf(b, a.id).rival) reasons.push(['Rivals', -60]);
  if (neighboursOf(world, a.id).includes(b.id)) reasons.push(['Shared border', -10]);
  if (atWarWith(world, a.id, b.id)) reasons.push(['At war', -100]);
  const threat = commonThreat(world, a, b);
  if (threat) reasons.push([`Both fear ${threat.name}`, 25]);
  const claims = world.provinces.filter((p) => p.owner === a.id && (p.claims.includes(b.id) || p.cores.includes(b.id))).length;
  if (claims) reasons.push(['Claims on our land', -15 * Math.min(3, claims)]);
  const diplomats = Math.round(mod(modsToday(world, b), 'opinion'));
  if (diplomats) reasons.push([diplomats > 0 ? 'Their envoys and embassies' : 'Their spies', diplomats]);
  return { value: reasons.reduce((s, [, v]) => s + v, 0), reasons };
}

/** Would a computer ruler say yes? With the reasons, so the player can see why not. */
export function acceptance(world: GrandWorld, from: Nation, to: Nation, action: string): { yes: boolean; reasons: string[] } {
  const cfg = cfgOf(world).diplomacy;
  const op = relationOf(to, from.id).opinion;
  const reasons: string[] = [];
  if (action === 'ally') {
    if (op < cfg.allyOpinion) reasons.push(`Their opinion of you is ${Math.round(op)} (needs ${cfg.allyOpinion}).`);
    if (alliesOf(world, to).length >= cfg.maxAllies) reasons.push('They have as many allies as they want.');
    if (relationOf(to, from.id).rival) reasons.push('You are their rival.');
    if (atWar(world, from.id) && !atWar(world, to.id)) reasons.push('They will not join a realm at war.');
    if (world.subjects?.some((s) => s.subject === to.id || s.subject === from.id)) reasons.push('A subject makes no alliances of its own.');
  } else if (action === 'marry') {
    if (op < cfg.marryOpinion) reasons.push(`Their opinion of you is ${Math.round(op)} (needs ${cfg.marryOpinion}).`);
    if (from.religion !== to.religion && op < 60) reasons.push('Different faiths: they need a very good opinion of you.');
  } else if (action === 'trade') {
    if (embargoBetween(world, from, to)) reasons.push('A trade embargo is in force.');
    if (op < cfg.tradeOpinion) reasons.push(`Their opinion of you is ${Math.round(op)} (needs ${cfg.tradeOpinion}).`);
    if (relationOf(to, from.id).rival) reasons.push('You are their rival.');
    if (Object.values(to.relations).filter((r) => r.trade).length >= cfg.maxTrade) reasons.push('They have as many trade pacts as they want.');
  } else if (action === 'access') {
    if (op < 0) reasons.push(`Their opinion of you is ${Math.round(op)} (needs 0).`);
  }
  return { yes: reasons.length === 0, reasons };
}

/** Do it (from the ruler of `from`, a player or the computer). */
export function diplomacy(world: GrandWorld, from: Nation, targetId: number, action: string): GrandResult {
  const cfg = cfgOf(world).diplomacy;
  const to = world.nations[targetId];
  if (!to || !to.alive || to.id === from.id) return { ok: false, error: 'No such realm.' };
  const mine = relationOf(from, to.id);
  const theirs = relationOf(to, from.id);
  if (atWarWith(world, from.id, to.id) && action !== 'insult') return { ok: false, error: 'You are at war with them.' };
  switch (action) {
    case 'ally': {
      if (mine.alliance) return { ok: false, error: 'You are already allies.' };
      const a = acceptance(world, from, to, 'ally');
      if (!a.yes) {
        theirs.opinion -= 5;
        return { ok: true, message: `${to.name} refuses: ${a.reasons.join(' ')}` };
      }
      mine.alliance = theirs.alliance = true;
      glog(world, from.id, 'diplomacy', `${from.name} and ${to.name} are now allies.`);
      glog(world, to.id, 'diplomacy', `${from.name} and ${to.name} are now allies.`);
      return { ok: true, message: `${to.name} accepts the alliance.` };
    }
    case 'break':
      if (!mine.alliance) return { ok: false, error: 'You are not allies.' };
      mine.alliance = theirs.alliance = false;
      theirs.opinion -= 40;
      glog(world, from.id, 'diplomacy', `${from.name} breaks its alliance with ${to.name}.`);
      return { ok: true, message: 'The alliance is over.' };
    case 'marry': {
      if (mine.marriage) return { ok: false, error: 'Your houses are already joined.' };
      const a = acceptance(world, from, to, 'marry');
      if (!a.yes) return { ok: true, message: `${to.name} refuses: ${a.reasons.join(' ')}` };
      mine.marriage = theirs.marriage = true;
      theirs.opinion += 15;
      mine.opinion += 15;
      glog(world, from.id, 'diplomacy', `A royal wedding joins the houses of ${from.name} and ${to.name}.`);
      return { ok: true, message: 'The houses are joined by marriage.' };
    }
    case 'trade': {
      if (mine.trade) return { ok: false, error: 'You already trade freely.' };
      if (Object.values(from.relations).filter((r) => r.trade).length >= cfg.maxTrade) return { ok: false, error: `You already have ${cfg.maxTrade} trade pacts.` };
      const a = acceptance(world, from, to, 'trade');
      if (!a.yes) return { ok: true, message: `${to.name} refuses: ${a.reasons.join(' ')}` };
      mine.trade = theirs.trade = true;
      theirs.opinion += 10;
      mine.opinion += 10;
      glog(world, from.id, 'diplomacy', `${from.name} and ${to.name} sign a trade pact.`);
      return { ok: true, message: 'The trade pact is signed: merchants are already on the road.' };
    }
    case 'embargo': {
      if (embargoed(world, from, to.id)) return { ok: false, error: 'Your embargo is already in force.' };
      if (mine.alliance) return { ok: false, error: 'Not against your own ally.' };
      mine.embargo = world.day + cfg.embargoDays;
      mine.trade = theirs.trade = false;
      theirs.opinion -= cfg.embargoOpinion;
      glog(world, from.id, 'diplomacy', `${from.name} puts a trade embargo on ${to.name}.`);
      glog(world, to.id, 'diplomacy', `${from.name} puts a trade embargo on ${to.name}.`);
      return { ok: true, message: `Embargo on ${to.name} for ${cfg.embargoDays} days.` };
    }
    case 'lift':
      if (!embargoed(world, from, to.id)) return { ok: false, error: 'You have no embargo on them.' };
      delete mine.embargo;
      return { ok: true, message: `Your markets are open to ${to.name} again.` };
    case 'untrade':
      if (!mine.trade) return { ok: false, error: 'You have no trade pact.' };
      mine.trade = theirs.trade = false;
      theirs.opinion -= 15;
      return { ok: true, message: 'The trade pact is over.' };
    case 'improve':
      if (from.authority < cfg.improveAuthority) return { ok: false, error: `Costs ${cfg.improveAuthority} authority.` };
      from.authority -= cfg.improveAuthority;
      theirs.opinion = Math.min(200, theirs.opinion + cfg.improveOpinion);
      return { ok: true, message: `Your envoy is well received in ${to.name}.` };
    case 'insult':
      theirs.opinion = Math.max(-200, theirs.opinion - cfg.insultOpinion);
      from.prestige = Math.min(100, from.prestige + cfg.insultPrestige);
      glog(world, to.id, 'diplomacy', `${from.name} insults ${to.name}.`);
      return { ok: true, message: `${to.name} is furious.` };
    case 'rival':
      if (mine.rival) return { ok: false, error: 'Already your rival.' };
      if (mine.alliance) return { ok: false, error: 'Not your own ally.' };
      mine.rival = true;
      glog(world, from.id, 'diplomacy', `${from.name} names ${to.name} its rival.`);
      return { ok: true, message: `${to.name} is now your rival.` };
    case 'unrival':
      if (!mine.rival) return { ok: false, error: 'Not your rival.' };
      mine.rival = false;
      return { ok: true, message: 'Rivalry dropped.' };
    case 'access': {
      const a = acceptance(world, from, to, 'access');
      if (!a.yes) return { ok: true, message: `${to.name} refuses: ${a.reasons.join(' ')}` };
      theirs.access = true;
      return { ok: true, message: `Your armies may march through ${to.name}.` };
    }
  }
  return { ok: false, error: 'Unknown action.' };
}

/** Monthly: opinions drift; computer rulers make and break friends. */
export function diplomacyMonth(world: GrandWorld): void {
  const cfg = cfgOf(world);
  for (const n of world.nations) {
    if (!n.alive) continue;
    // Keep relations with neighbours and anyone we have dealings with.
    for (const o of neighboursOf(world, n.id)) relationOf(n, o);
    for (const [id, rel] of Object.entries(n.relations)) {
      const o = world.nations[Number(id)];
      if (!o || !o.alive) {
        delete n.relations[id];
        continue;
      }
      const base = baseOpinion(world, n, o).value;
      rel.opinion += (base - rel.opinion) * cfg.diplomacy.drift;
      // Rivals: prestige for holding your own against them.
      if (rel.rival) n.prestige = Math.min(100, n.prestige + 0.05);
    }
  }
  for (const n of world.nations) {
    if (!n.alive || grandRandom(world) > 0.25) continue;
    const ruler = charOf(world, n.ruler);
    if (!ruler || ruler.player) continue;
    const pers = cfg.personalities[n.ai] ?? cfg.personalities.builder!;
    const near = new Set(neighboursOf(world, n.id));
    // Friends of friends and neighbours' neighbours are worth knowing too.
    for (const id of [...near]) for (const x of neighboursOf(world, id)) if (x !== n.id) near.add(x);
    const others = [...near].map((id) => world.nations[id]!).filter((o) => o.alive);
    // Break alliances that went sour.
    for (const a of alliesOf(world, n)) if (relationOf(n, a.id).opinion < 0) diplomacy(world, n, a.id, 'break');
    // Ambitious rulers turn on a much weaker neighbour, even an ally, when they have a claim on its land.
    if (pers.war > 1.2 && grandRandom(world) < 0.12) {
      const land = (id: number) => world.provinces.reduce((s, p) => s + (p.owner === id ? devOf(p) : 0), 0);
      const mine = land(n.id);
      const prey = alliesOf(world, n).find((a) => near.has(a.id) && neighboursOf(world, n.id).includes(a.id) && land(a.id) * 2 < mine && world.provinces.some((p) => p.owner === a.id && p.claims.includes(n.id)));
      if (prey) {
        diplomacy(world, n, prey.id, 'break');
        relationOf(prey, n.id).opinion -= 40;
        glog(world, null, 'diplomacy', `${n.name} turns its back on its ally ${prey.name}: old claims matter more than old friends.`);
      }
    }
    // Seek an ally: someone who likes us, ideally against a rival.
    if (alliesOf(world, n).length < Math.round(cfg.diplomacy.maxAllies * pers.ally * 0.7)) {
      const pick = others
        .filter((o) => !relationOf(n, o.id).alliance && !relationOf(n, o.id).rival && relationOf(o, n.id).opinion >= cfg.diplomacy.allyOpinion)
        .sort((a, b) => relationOf(b, n.id).opinion - relationOf(a, n.id).opinion)[0];
      if (pick && acceptance(world, n, pick, 'ally').yes && !charOf(world, pick.ruler)?.player) diplomacy(world, n, pick.id, 'ally');
      // Court a promising partner with an envoy.
      const court = others.filter((o) => !relationOf(n, o.id).rival && relationOf(o, n.id).opinion > 10 && relationOf(o, n.id).opinion < cfg.diplomacy.allyOpinion).sort((a, b) => relationOf(b, n.id).opinion - relationOf(a, n.id).opinion)[0];
      if (court && n.authority > 80) diplomacy(world, n, court.id, 'improve');
    }
    // Trade with anyone friendly enough.
    if (Object.values(n.relations).filter((r) => r.trade).length < Math.min(cfg.diplomacy.maxTrade, Math.round(1 + pers.build + pers.ally))) {
      const t = others.find((o) => !relationOf(n, o.id).trade && !embargoBetween(world, n, o) && !atWarWith(world, n.id, o.id) && acceptance(world, n, o, 'trade').yes && !charOf(world, o.ruler)?.player);
      if (t) diplomacy(world, n, t.id, 'trade');
    }
    // Embargo rivals we have come to loathe, and lift it once the anger fades (no random numbers: the same world, the same choices).
    for (const o of others) {
      const rel = relationOf(n, o.id);
      if (embargoed(world, n, o.id)) {
        if (!rel.rival && relationOf(o, n.id).opinion >= cfg.diplomacy.liftAbove) diplomacy(world, n, o.id, 'lift');
      } else if (rel.rival && !rel.alliance && relationOf(n, o.id).opinion < cfg.diplomacy.embargoBelow && !atWarWith(world, n.id, o.id) && !charOf(world, o.ruler)?.player) diplomacy(world, n, o.id, 'embargo');
    }
    // A rival among neighbours we dislike.
    if (!Object.values(n.relations).some((r) => r.rival)) {
      const r = [...neighboursOf(world, n.id)].map((id) => world.nations[id]!).filter((o) => !relationOf(n, o.id).alliance && relationOf(n, o.id).opinion < -20).sort((a, b) => relationOf(n, a.id).opinion - relationOf(n, b.id).opinion)[0];
      if (r) diplomacy(world, n, r.id, 'rival');
    }
    // Marriages between friendly houses.
    if (grandRandom(world) < 0.2) {
      const m = others.find((o) => !relationOf(n, o.id).marriage && relationOf(o, n.id).opinion >= cfg.diplomacy.marryOpinion + 10 && o.race === n.race);
      if (m && !charOf(world, m.ruler)?.player) diplomacy(world, n, m.id, 'marry');
    }
  }
}
