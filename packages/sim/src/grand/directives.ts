// Orders from a realm to its villages: tribute, levies, building orders, aid and garrisons.
// Whether a village obeys depends on both kinds of control (see control.ts), the leader's traits and
// how afraid or defiant the village is. A refusal waits for an answer: enforce it (costs unrest,
// goodwill, legitimacy and men) or let it pass (costs standing here, and the defiance spreads).
import type { GrandResult, GrandWorld, Nation, PendingDirective, Province, Village } from '@game/shared';
import { buildProblem } from './actions';
import { bumpStanding, leadershipControl, physicalControl, villageControl } from './control';
import { clamp, leaderIf, nKey, vcfg, vrand } from './village';
import { cfgOf, charOf, glog } from './world';

export const DIRECTIVE_KINDS = ['tribute', 'levy', 'build', 'aid', 'garrison'] as const;

/** How likely a village is to obey (0..1 score; it obeys at the configured threshold, with a little luck). */
export function complianceScore(world: GrandWorld, v: Village, nation: Nation, kind: string): number {
  const k = vcfg(world).directives;
  const c = villageControl(world, v, nKey(nation.id));
  let x = (c.leadership * k.wLeadership + c.physical * k.wPhysical + v.fear * k.wFear + Math.min(100, nation.authority) * k.wAuthority - v.defiance * k.wDefiance) / 100;
  const leader = leaderIf(world, v);
  if (leader) for (const t of leader.traits) x += k.traits[t]?.[kind] ?? 0;
  return x;
}

function playerHere(world: GrandWorld, province: number): boolean {
  return world.characters.some((c) => c.alive && c.player && c.village?.province === province);
}

export function directiveProblem(world: GrandWorld, nation: Nation, province: number, kind: string): string | null {
  const p = world.provinces[province];
  const v = world.villages?.[province];
  if (!p || p.sea || !v) return 'There is no village there.';
  if (!(DIRECTIVE_KINDS as readonly string[]).includes(kind)) return 'Unknown order.';
  if (p.owner !== nation.id || (p.controller !== null && p.controller !== nation.id)) return 'You do not hold that village.';
  if (playerHere(world, province)) return 'A person leads that village: the crown asks them through tasks, not orders.';
  const k = vcfg(world).directives;
  if (v.pending) return 'The village has already answered an order: enforce it or let it pass first.';
  if (nation.authority < (k.cost[kind] ?? 1)) return `That needs ${k.cost[kind] ?? 1} authority.`;
  if (kind === 'aid' && nation.treasury < k.aidGold) return `Aid costs ${k.aidGold} gold.`;
  if (kind === 'garrison' && nation.manpower < k.garrisonMen * k.levyManpower) return 'You have too few men to spare.';
  if (kind === 'levy' && Math.floor(v.men * k.levyShare) < 1) return 'The village has no men to spare.';
  return null;
}

/** What the order does when it is carried out. */
function carryOut(world: GrandWorld, v: Village, p: Province, nation: Nation, d: { kind: string; building?: string }): string {
  const k = vcfg(world).directives;
  const key = nKey(nation.id);
  switch (d.kind) {
    case 'tribute': {
      const gold = Math.min(v.wealth, Math.round(v.pop * k.tributePerPop));
      v.wealth -= gold;
      nation.treasury += gold;
      bumpStanding(world, v, key, { opinion: k.complyOpinion });
      return `${gold} gold in tribute`;
    }
    case 'levy': {
      const men = Math.floor(v.men * k.levyShare);
      v.men -= men;
      if (v.realmId === null) v.pop = Math.max(5, v.pop - men);
      nation.manpower += men * k.levyManpower;
      bumpStanding(world, v, key, { opinion: k.complyOpinion });
      return `${men} men levied`;
    }
    case 'build': {
      const type = d.building ?? '';
      if (buildProblem(world, nation, p, type) === '') {
        const def = cfgOf(world).buildings[type]!;
        p.building = { type, done: world.day + def.days };
        v.wealth = Math.max(0, v.wealth - k.buildCost);
        return `${def.name} begun`;
      }
      return 'nothing could be built';
    }
    case 'aid': {
      nation.treasury -= k.aidGold;
      v.wealth += k.aidGold;
      v.food = clamp(v.food + 15, 0, 100);
      p.unrest = Math.max(0, p.unrest - 1);
      bumpStanding(world, v, key, { opinion: k.aidOpinion, trust: k.aidTrust });
      return `${k.aidGold} gold of aid`;
    }
    default: {
      nation.manpower -= k.garrisonMen * k.levyManpower;
      v.garrison[key] = (v.garrison[key] ?? 0) + k.garrisonMen;
      return `${k.garrisonMen} men posted`;
    }
  }
}

/** Defiance and lost fear travel to the realm's other villages nearby (more when the challenger is small and gets away with it). */
export function spread(world: GrandWorld, v: Village, nation: Nation, weight: number): void {
  const k = vcfg(world).directives;
  const seen = new Map<number, number>([[v.id, 0]]);
  const q = [v.id];
  for (let i = 0; i < q.length; i++) {
    const d = seen.get(q[i]!)!;
    if (d >= k.spreadHops) continue;
    for (const n of world.provinces[q[i]!]!.neighbors) {
      if (world.provinces[n]!.sea || seen.has(n)) continue;
      seen.set(n, d + 1);
      q.push(n);
    }
  }
  const w = weight * (v.pop < k.smallPop ? 1.5 : 1);
  for (const [id, hops] of seen) {
    if (id === v.id || world.provinces[id]!.owner !== nation.id) continue;
    const o = world.villages![id]!;
    o.defiance = clamp(o.defiance + (k.spreadDefiance * w) / (1 + hops), 0, 100);
    o.fear = clamp(o.fear + (k.spreadFear * w) / (1 + hops), 0, 100);
  }
}

/** The holder lets a refusal pass: standing, authority and fear erode here and elsewhere. */
function letPass(world: GrandWorld, v: Village, nation: Nation): void {
  const k = vcfg(world).directives;
  bumpStanding(world, v, nKey(nation.id), { respect: k.ignoreRespect, opinion: k.ignoreOpinion });
  v.defiance = clamp(v.defiance + 10, 0, 100);
  v.fear = clamp(v.fear + k.spreadFear, 0, 100);
  nation.authority = Math.max(0, nation.authority - k.ignoreAuthority);
  spread(world, v, nation, 1);
  v.pending = null;
}

/** Forcing it through: the order is carried out at a price. */
function force(world: GrandWorld, v: Village, p: Province, nation: Nation, d: PendingDirective): string {
  const k = vcfg(world).directives;
  const key = nKey(nation.id);
  const result = carryOut(world, v, p, nation, d);
  p.unrest += k.forceUnrest;
  bumpStanding(world, v, key, { opinion: k.forceOpinion, trust: k.forceTrust });
  nation.legitimacy = Math.max(0, nation.legitimacy - k.forceLegitimacy);
  const lost = Math.round((v.garrison[key] ?? 0) * k.forceLoss);
  if (lost) v.garrison[key] = Math.max(0, (v.garrison[key] ?? 0) - lost);
  nation.manpower = Math.max(0, nation.manpower - lost * k.levyManpower);
  v.fear = clamp(v.fear + k.forceFear, 0, 100);
  v.pending = null;
  return `${result}; the village was made to obey (unrest, ill will${lost ? `, ${lost} men lost` : ''})`;
}

export interface DirectiveOutcome extends GrandResult {
  /** The village refused and waits for the holder's answer. */
  refused?: boolean;
}

/** Send an order. Obeyed at once, or refused and left pending. */
export function sendDirective(world: GrandWorld, nation: Nation, province: number, kind: string, building?: string): DirectiveOutcome {
  const bad = directiveProblem(world, nation, province, kind);
  if (bad) return { ok: false, error: bad };
  const v = world.villages![province]!;
  const p = world.provinces[province]!;
  const k = vcfg(world).directives;
  if (kind === 'build' && (!building || buildProblem(world, nation, p, building) !== '')) return { ok: false, error: `Cannot build that here: ${building ? buildProblem(world, nation, p, building) : 'choose a building'}.` };
  nation.authority -= k.cost[kind] ?? 1;
  const score = complianceScore(world, v, nation, kind);
  const roll = vrand(world, province, `dir${kind}${nation.id}`);
  const obeys = kind === 'aid' || score + (roll - 0.5) * 2 * k.luck >= k.needed;
  if (obeys) {
    const what = carryOut(world, v, p, nation, { kind, building });
    return { ok: true, message: `${v.name} obeys: ${what}.` };
  }
  v.pending = { owner: nKey(nation.id), kind, amount: 0, building, day: world.day, deadline: world.day + k.answerDays };
  return { ok: true, refused: true, message: `${v.name} refuses. Enforce it (costly) or let it pass (your standing suffers).` };
}

/** Answer a refusal: enforce it, or let it pass. */
export function answerDirective(world: GrandWorld, nation: Nation, province: number, action: 'enforce' | 'ignore'): GrandResult {
  const v = world.villages?.[province];
  const p = world.provinces[province];
  if (!v || !p || !v.pending || v.pending.owner !== nKey(nation.id)) return { ok: false, error: 'That village has no refusal waiting for you.' };
  if (action === 'ignore') {
    letPass(world, v, nation);
    return { ok: true, message: `You let ${v.name}'s defiance pass. Others take note.` };
  }
  const k = vcfg(world).directives;
  const phys = physicalControl(world, v, nKey(nation.id));
  if (phys < k.forceMinPhysical) return { ok: false, error: `You lack the hard power to force it (physical control ${Math.round(phys)} of ${k.forceMinPhysical}). Post a garrison first, or let it pass.` };
  const text = force(world, v, p, nation, v.pending);
  glog(world, nation.id, 'village', `${nation.name} forces ${v.name} to obey: ${text}.`, province);
  return { ok: true, message: `${text}.` };
}

/** The directive command (players: only the ruler of the realm that holds the village). */
export function directiveCommand(world: GrandWorld, actor: number, province: number, kind: string, action: 'send' | 'enforce' | 'ignore', building?: string): GrandResult {
  const c = charOf(world, actor);
  const nation = c && c.nation !== null ? world.nations[c.nation] : undefined;
  if (!c || !nation || nation.ruler !== c.id) return { ok: false, error: 'Only a ruler can send orders to villages.' };
  if (action === 'send') return sendDirective(world, nation, province, kind, building);
  return answerDirective(world, nation, province, action);
}

/** Monthly: unanswered refusals count as let pass; computer realms send their own orders. */
export function directivesMonth(world: GrandWorld): void {
  const k = vcfg(world).directives;
  for (const v of world.villages!) {
    if (!v.pending || world.day < v.pending.deadline) continue;
    const nation = world.nations[Number(v.pending.owner.slice(1))];
    if (nation) letPass(world, v, nation);
    else v.pending = null;
  }
  for (const n of world.nations) {
    if (!n.alive || n.player) continue;
    if (vrand(world, n.id, 'aidir') >= k.aiChance) continue;
    const mine = world.provinces.filter((p) => !p.sea && p.owner === n.id && p.controller === null && !playerHere(world, p.id));
    if (!mine.length) continue;
    const pick = mine[Math.floor(vrand(world, n.id, 'aipick') * mine.length)]!;
    const v = world.villages![pick.id]!;
    const key = nKey(n.id);
    const weak = leadershipControl(world, v, key) < 40;
    const kind = weak && n.treasury > 120 ? 'aid' : n.treasury < 80 ? 'tribute' : n.manpower < 200 && v.men > 8 ? 'levy' : v.defiance > 40 && n.manpower > 400 ? 'garrison' : 'tribute';
    const r = sendDirective(world, n, pick.id, kind);
    if (r.refused) {
      // Rulers who can force it, do; the rest swallow the insult.
      if (physicalControl(world, v, key) >= 60) answerDirective(world, n, pick.id, 'enforce');
      else answerDirective(world, n, pick.id, 'ignore');
    }
  }
}
