// Subject realms (vassals): won in a peace deal or offered in peace. A subject pays a share of its
// income to its overlord, joins its wars and opens its roads. Its loyalty settles toward a level set by
// tribute, its size and the overlord's prestige; a weak bond with a strong subject breaks. The overlord
// can raise or lower tribute, call levies, integrate it (it becomes the overlord's land) or let it go.
// Also here: pressure without war (offer vassalage, demand tribute) and occupation income.
import type { GrandResult, GrandWorld, Nation, Subject, War } from '@game/shared';
import { atWarWith, realmDev } from './diplomacy';
import { neighboursOf, relationOf } from './nations';
import { cfgOf, charOf, devOf, glog, grandRandom } from './world';

/** The bond that makes `id` a subject, if any. */
export function subjectOf(world: GrandWorld, id: number): Subject | undefined {
  return world.subjects?.find((s) => s.subject === id);
}

/** Subjects of an overlord. */
export function subjectsOf(world: GrandWorld, overlord: number): Subject[] {
  return (world.subjects ?? []).filter((s) => s.overlord === overlord);
}

/** Size of `a` as a share of `b` (development). */
export function sizeShare(world: GrandWorld, a: number, b: number): number {
  const dev = realmDev(world);
  return (dev[a] ?? 0) / Math.max(1, dev[b] ?? 0);
}

/** Why `loser` cannot become `winner`'s subject, or null when it can. */
export function subjugateProblem(world: GrandWorld, winner: Nation, loser: Nation): string | null {
  const cfg = cfgOf(world).subjects;
  const over = subjectOf(world, winner.id);
  if (over) return `${winner.name} is itself a subject and cannot take subjects.`;
  const mine = subjectOf(world, loser.id);
  if (mine?.overlord === winner.id) return `${loser.name} is already your subject.`;
  if (sizeShare(world, loser.id, winner.id) > cfg.maxSize) return `${loser.name} is too big to be your subject (more than ${Math.round(cfg.maxSize * 100)}% of your size).`;
  if (world.characters.some((c) => c.alive && c.player && c.nation === loser.id && world.nations[loser.id]?.ruler === c.id)) return `${loser.name} is ruled by a player.`;
  return null;
}

/** War score it costs to make `loser` a subject. */
export function subjugateCost(world: GrandWorld, winner: Nation, loser: Nation): number {
  const cfg = cfgOf(world).subjects;
  return Math.round(cfg.score + cfg.scorePerSize * sizeShare(world, loser.id, winner.id));
}

/** Bind `subject` to `overlord`. Its own subjects go free, its other alliances end. */
export function makeSubject(world: GrandWorld, overlord: Nation, subject: Nation): void {
  const cfg = cfgOf(world).subjects;
  world.subjects = (world.subjects ?? []).filter((s) => s.subject !== subject.id && s.overlord !== subject.id);
  for (const [id, r] of Object.entries(subject.relations)) {
    if (!r.alliance || Number(id) === overlord.id) continue;
    r.alliance = false;
    const o = world.nations[Number(id)];
    if (o) relationOf(o, subject.id).alliance = false;
  }
  relationOf(subject, overlord.id).rival = relationOf(overlord, subject.id).rival = false;
  relationOf(subject, overlord.id).access = relationOf(overlord, subject.id).access = true;
  world.subjects.push({ subject: subject.id, overlord: overlord.id, since: world.day, loyalty: cfg.loyaltyStart, tribute: cfg.tribute, integrate: null });
  glog(world, overlord.id, 'diplomacy', `${subject.name} becomes a subject of ${overlord.name}.`, subject.capital);
  glog(world, subject.id, 'diplomacy', `${subject.name} now answers to ${overlord.name}: tribute, levies and open roads.`, subject.capital);
}

function endBond(world: GrandWorld, s: Subject): void {
  world.subjects = (world.subjects ?? []).filter((x) => x !== s);
}

/** What a subject's loyalty settles toward, with the reasons (for tooltips). */
export function loyaltyTarget(world: GrandWorld, s: Subject): { value: number; reasons: [string, number][] } {
  const cfg = cfgOf(world).subjects;
  const over = world.nations[s.overlord];
  const reasons: [string, number][] = [['Base', cfg.loyaltyBase]];
  reasons.push(['Tribute', -Math.round(s.tribute * 10 * cfg.loyaltyPerTribute)]);
  reasons.push(['Their size', -Math.round(sizeShare(world, s.subject, s.overlord) * cfg.loyaltyPerSize)]);
  if (over) reasons.push(["Overlord's prestige", Math.round(over.prestige * cfg.loyaltyPrestige)]);
  if (s.integrate !== null) reasons.push(['Being integrated', -cfg.loyaltyIntegrating]);
  const value = Math.max(0, Math.min(100, reasons.reduce((a, [, v]) => a + v, 0)));
  return { value, reasons };
}

/** Monthly: tribute, loyalty, integration, breaking free, open roads. */
export function subjectsMonth(world: GrandWorld): void {
  const list = world.subjects;
  if (!list?.length) return;
  const cfg = cfgOf(world).subjects;
  for (const s of [...list]) {
    const sub = world.nations[s.subject];
    const over = world.nations[s.overlord];
    if (!sub?.alive || !over?.alive || s.subject === s.overlord) {
      endBond(world, s);
      continue;
    }
    // A war of independence: nothing flows while they fight.
    if (atWarWith(world, s.subject, s.overlord)) continue;
    relationOf(sub, over.id).access = relationOf(over, sub.id).access = true;
    payTribute(s, sub, over);
    s.loyalty += (loyaltyTarget(world, s).value - s.loyalty) * cfg.loyaltyDrift;
    s.loyalty = Math.max(0, Math.min(100, s.loyalty));
    if (s.integrate !== null) {
      const dev = Math.max(1, realmDev(world)[sub.id] ?? 1);
      const months = Math.max(1, (dev / 10) * cfg.integrateYearsPer10Dev * 12);
      if (over.authority >= cfg.integrateAuthority) {
        over.authority -= cfg.integrateAuthority;
        s.integrate += 100 / months;
      }
      if (s.integrate >= 100) {
        integrate(world, s, over, sub);
        continue;
      }
    }
    if (s.loyalty < cfg.breakLoyalty && sizeShare(world, sub.id, over.id) >= cfg.breakSize && grandRandom(world) < cfg.breakChance) {
      endBond(world, s);
      relationOf(sub, over.id).opinion -= 50;
      relationOf(sub, over.id).rival = true;
      relationOf(sub, over.id).access = relationOf(over, sub.id).access = false;
      glog(world, null, 'diplomacy', `${sub.name} throws off the rule of ${over.name} and stands alone again.`, sub.capital);
      continue;
    }
    // Computer overlords absorb loyal subjects when they can afford it.
    const ruler = charOf(world, over.ruler);
    if (s.integrate === null && !ruler?.player && s.loyalty >= cfg.integrateLoyalty + 15 && over.authority > 120) s.integrate = 0;
  }
}

function payTribute(s: Subject, from: Nation, to: Nation): void {
  const l = from.ledger;
  const base = (l.Taxes ?? 0) + (l['Goods and trade'] ?? 0);
  const amount = Math.round(Math.max(0, base) * s.tribute * 10) / 10;
  if (amount <= 0) return;
  const label = 'Subject tribute';
  from.treasury -= amount;
  to.treasury += amount;
  from.ledger = { ...l, [label]: (l[label] ?? 0) - amount, Balance: (l.Balance ?? 0) - amount };
  const tl = to.ledger;
  to.ledger = { ...tl, [label]: (tl[label] ?? 0) + amount, Balance: (tl.Balance ?? 0) + amount };
}

/** The subject's land becomes the overlord's. Players' villages keep their leader and change crown. */
function integrate(world: GrandWorld, s: Subject, over: Nation, sub: Nation): void {
  endBond(world, s);
  for (const p of world.provinces) {
    if (p.owner !== sub.id) continue;
    p.owner = over.id;
    p.controller = null;
    if (!p.cores.includes(over.id)) p.cores.push(over.id);
  }
  for (const c of world.characters) if (c.alive && c.nation === sub.id) {
    c.nation = c.village ? over.id : null;
    if (c.village && c.rank !== 'elder') c.rank = 'reeve';
  }
  for (const a of world.armies) if (a.nation === sub.id) a.nation = over.id;
  sub.alive = false;
  glog(world, null, 'diplomacy', `${sub.name} is integrated into ${over.name}: its lands are now ${over.adjective}.`, sub.capital);
}

/** Overlord's and pressure actions, shown on another realm's card. */
export const SUBJECT_ACTIONS: Record<string, { name: string; desc: string }> = {
  tribute_up: { name: 'Raise tribute', desc: 'They send you a bigger share of their income. Loyalty falls.' },
  tribute_down: { name: 'Lower tribute', desc: 'They keep more of their income. Loyalty rises.' },
  levy: { name: 'Call their levies', desc: 'Part of their manpower joins yours. Loyalty falls; once a year.' },
  integrate: { name: 'Integrate', desc: 'Over the years their land becomes yours. Costs authority every month; loyalty falls while it runs.' },
  stop_integrate: { name: 'Stop integrating', desc: 'Stop absorbing them (progress is lost).' },
  release: { name: 'Release', desc: 'They go free and think much better of you.' },
  vassalize: { name: 'Offer vassalage', desc: 'Ask them to become your subject without a war. A much smaller realm that likes you, or fears a neighbour, may say yes.' },
  demand: { name: 'Demand tribute', desc: 'Threaten a much smaller realm into paying gold. If they refuse, they hate you and you gain a claim on their land.' },
};

/** Which subject actions fit between `from` and `to` right now (for the UI and checks). */
export function subjectActionsFor(world: GrandWorld, from: Nation, to: Nation): string[] {
  const s = subjectOf(world, to.id);
  if (s?.overlord === from.id) {
    const out = ['tribute_up', 'tribute_down', 'levy', s.integrate === null ? 'integrate' : 'stop_integrate', 'release'];
    return out;
  }
  if (subjectOf(world, from.id)) return [];
  return s ? ['demand'] : ['vassalize', 'demand'];
}

/** Would they accept vassalage? With reasons. */
export function vassalAcceptance(world: GrandWorld, from: Nation, to: Nation): { yes: boolean; reasons: string[] } {
  const cfg = cfgOf(world).subjects;
  const reasons: string[] = [];
  const why = subjugateProblem(world, from, to);
  if (why) reasons.push(why);
  if (subjectOf(world, to.id)) reasons.push(`They already answer to ${world.nations[subjectOf(world, to.id)!.overlord]?.name}.`);
  const big = sizeShare(world, from.id, to.id);
  if (big < cfg.offerSize) reasons.push(`Your realm must be ${cfg.offerSize} times their size (it is ${Math.round(big * 10) / 10}).`);
  const op = relationOf(to, from.id).opinion;
  const dev = realmDev(world);
  const fear = neighboursOf(world, to.id).some((id) => id !== from.id && (dev[id] ?? 0) > (dev[to.id] ?? 0) * cfg.offerSize && relationOf(to, id).opinion < 0);
  if (op < cfg.offerOpinion && !fear) reasons.push(`Their opinion of you is ${Math.round(op)} (needs ${cfg.offerOpinion}, unless they fear a big neighbour).`);
  if (atWarWith(world, from.id, to.id)) reasons.push('You are at war with them.');
  return { yes: reasons.length === 0, reasons };
}

/** Do one of the SUBJECT_ACTIONS (from the ruler of `from`). */
export function subjectAction(world: GrandWorld, from: Nation, targetId: number, action: string): GrandResult {
  const cfg = cfgOf(world);
  const sc = cfg.subjects;
  const to = world.nations[targetId];
  if (!to || !to.alive || to.id === from.id) return { ok: false, error: 'No such realm.' };
  if (!subjectActionsFor(world, from, to).includes(action)) return { ok: false, error: 'You cannot do that with them now.' };
  const s = subjectOf(world, to.id);
  switch (action) {
    case 'tribute_up':
    case 'tribute_down': {
      const up = action === 'tribute_up';
      const next = Math.round((s!.tribute + (up ? sc.tributeStep : -sc.tributeStep)) * 100) / 100;
      if (next > sc.tributeMax + 1e-9 || next < sc.tributeMin - 1e-9) return { ok: false, error: `Tribute stays between ${Math.round(sc.tributeMin * 100)}% and ${Math.round(sc.tributeMax * 100)}%.` };
      s!.tribute = next;
      s!.loyalty = Math.max(0, Math.min(100, s!.loyalty + (up ? -sc.tributeLoyalty : sc.tributeLoyalty)));
      return { ok: true, message: `${to.name} now pays ${Math.round(next * 100)}% of its income.` };
    }
    case 'levy': {
      if ((s!.levyReady ?? 0) > world.day) return { ok: false, error: `Their levies can be called again in ${s!.levyReady! - world.day} days.` };
      const men = Math.floor(to.manpower * sc.levyShare);
      if (men <= 0) return { ok: false, error: 'They have no men to send.' };
      to.manpower -= men;
      from.manpower += men;
      s!.loyalty = Math.max(0, s!.loyalty - sc.levyLoyalty);
      s!.levyReady = world.day + sc.levyDays;
      return { ok: true, message: `${to.name} sends ${men.toLocaleString()} men to your musters.` };
    }
    case 'integrate':
      if (s!.loyalty < sc.integrateLoyalty) return { ok: false, error: `Their loyalty is ${Math.round(s!.loyalty)} (needs ${sc.integrateLoyalty}).` };
      s!.integrate = 0;
      glog(world, from.id, 'diplomacy', `${from.name} begins to integrate ${to.name}.`, to.capital);
      return { ok: true, message: `You begin to integrate ${to.name}. It costs ${sc.integrateAuthority} authority a month.` };
    case 'stop_integrate':
      s!.integrate = null;
      return { ok: true, message: 'Integration stopped.' };
    case 'release':
      endBond(world, s!);
      relationOf(to, from.id).opinion = Math.min(200, relationOf(to, from.id).opinion + sc.releaseOpinion);
      glog(world, null, 'diplomacy', `${from.name} releases ${to.name} from its rule.`, to.capital);
      return { ok: true, message: `${to.name} is free.` };
    case 'vassalize': {
      if (from.authority < sc.offerAuthority) return { ok: false, error: `Costs ${sc.offerAuthority} authority.` };
      from.authority -= sc.offerAuthority;
      const a = vassalAcceptance(world, from, to);
      if (!a.yes) {
        relationOf(to, from.id).opinion -= 10;
        return { ok: true, message: `${to.name} refuses: ${a.reasons.join(' ')}` };
      }
      makeSubject(world, from, to);
      return { ok: true, message: `${to.name} accepts: it is now your subject.` };
    }
    case 'demand':
      return demandTribute(world, from, to);
  }
  return { ok: false, error: 'Unknown action.' };
}

/** Pressure: threaten a smaller realm into paying gold. */
export function demandTribute(world: GrandWorld, from: Nation, to: Nation): GrandResult {
  const pc = cfgOf(world).pressure;
  if (atWarWith(world, from.id, to.id)) return { ok: false, error: 'You are at war with them.' };
  const flag = `demanded_${to.id}`;
  if ((from.flags[flag] ?? 0) > world.day) return { ok: false, error: `You demanded tribute from them lately (again in ${from.flags[flag]! - world.day} days).` };
  if (from.authority < pc.authority) return { ok: false, error: `Costs ${pc.authority} authority.` };
  from.authority -= pc.authority;
  from.flags[flag] = world.day + pc.days;
  const rel = relationOf(to, from.id);
  const big = sizeShare(world, from.id, to.id);
  const overlord = subjectOf(world, to.id);
  const protectedBy = overlord && overlord.overlord !== from.id ? world.nations[overlord.overlord] : undefined;
  const yes = big >= pc.size && rel.opinion > pc.minOpinion && !(protectedBy && sizeShare(world, protectedBy.id, from.id) >= 1);
  if (yes) {
    const gold = Math.max(1, Math.floor(Math.max(0, to.treasury) * pc.share));
    to.treasury -= gold;
    from.treasury += gold;
    rel.opinion -= pc.refuseOpinion / 2;
    glog(world, to.id, 'diplomacy', `${to.name} bows to ${from.name}'s threats and pays ${gold} gold.`, to.capital);
    return { ok: true, message: `${to.name} pays ${gold} gold.` };
  }
  rel.opinion -= pc.refuseOpinion;
  const border = world.provinces.filter((p) => p.owner === to.id && !p.claims.includes(from.id) && !p.cores.includes(from.id) && p.neighbors.some((id) => world.provinces[id]!.owner === from.id)).sort((a, b) => devOf(b) - devOf(a))[0];
  if (border) border.claims.push(from.id);
  glog(world, to.id, 'diplomacy', `${to.name} refuses ${from.name}'s demand for tribute.`, to.capital);
  return { ok: true, message: `${to.name} refuses${protectedBy ? ` (${protectedBy.name} stands behind them)` : ''}.${border ? ` You now have a claim on ${border.name}.` : ''}` };
}

/** Overlords and subjects called into a war that touches their bond: subjects fight with their overlord, overlords defend their subjects. */
export function callSubjects(world: GrandWorld, war: War): void {
  for (const side of [war.attackers, war.defenders]) {
    const other = side === war.attackers ? war.defenders : war.attackers;
    const lead = side[0]!;
    const calls: number[] = [];
    // Subjects of the leader (not if they are the ones being fought).
    for (const s of subjectsOf(world, lead)) if (!other.includes(s.subject)) calls.push(s.subject);
    // A defending subject's overlord comes to its aid.
    const over = subjectOf(world, lead);
    if (side === war.defenders && over && !other.includes(over.overlord)) calls.push(over.overlord);
    for (const id of calls) {
      const n = world.nations[id];
      if (!n?.alive || side.includes(id)) continue;
      if (world.wars.some((w) => w !== war && (w.attackers.includes(id) || w.defenders.includes(id)) && other.some((o) => w.attackers.includes(o) || w.defenders.includes(o)))) continue;
      side.push(id);
      glog(world, id, 'war', `${n.name} is called into the ${war.name} by its bond to ${world.nations[lead === id ? over!.overlord : lead]?.name ?? 'its lord'}.`);
    }
  }
}

/** After a peace: a subject that won a war against its overlord is free. */
export function subjectsAfterPeace(world: GrandWorld, war: War, winner: 0 | 1 | null): void {
  if (winner === null) return;
  const won = winner === 0 ? war.attackers : war.defenders;
  const lost = winner === 0 ? war.defenders : war.attackers;
  for (const s of [...(world.subjects ?? [])]) {
    if (won.includes(s.subject) && lost.includes(s.overlord)) {
      endBond(world, s);
      glog(world, null, 'diplomacy', `${world.nations[s.subject]?.name} wins its freedom from ${world.nations[s.overlord]?.name}.`);
    }
  }
}

/** Why `a` cannot declare war on `b` because of a subject bond, or ''. */
export function subjectWarProblem(world: GrandWorld, a: Nation, b: Nation): string {
  const mine = subjectOf(world, a.id);
  if (mine && mine.overlord !== b.id) return `You answer to ${world.nations[mine.overlord]?.name}: a subject cannot start wars of its own (only one for its freedom).`;
  if (subjectOf(world, b.id)?.overlord === a.id) return 'They are your subject.';
  return '';
}

/** Monthly: a side that holds enemy provinces in a war takes a share of their taxes. */
export function occupationMonth(world: GrandWorld): void {
  const cfg = cfgOf(world);
  const share = cfg.occupation?.taxShare ?? 0;
  if (share <= 0) return;
  for (const p of world.provinces) {
    if (p.controller === null || p.owner === null || p.controller === p.owner) continue;
    const occ = world.nations[p.controller];
    if (!occ?.alive || !atWarWith(world, p.owner, p.controller)) continue;
    const amount = Math.round(p.dev.tax * cfg.economy.taxPerDev * share * (1 - p.devastation / 100) * 100) / 100;
    if (amount <= 0) continue;
    occ.treasury += amount;
    occ.ledger = { ...occ.ledger, Occupation: (occ.ledger.Occupation ?? 0) + amount, Balance: (occ.ledger.Balance ?? 0) + amount };
  }
}
