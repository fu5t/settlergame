// World-map peace talks: fills the shared peace pop-up for a war your realm leads. Both columns hold the
// terms the game already has: land one side holds of the other (take, hand back to an ally with a core,
// or set free), gold and other terms (reparations, tolls, annul, humiliate, subjugate). The answer,
// their counter and their offers come from the sim (evaluatePeaceDeal, peaceCounter), as on the server.
import type { Nation, PeaceDeal, War } from '@game/shared';
import { evaluatePeaceDeal, mirrorPeaceDeal, PEACE_CLAUSES, peaceCounter, peaceDemandable, peaceLiberateProblem, peaceReturnTo, type ClauseCtx } from '@game/sim';
import { closeTalks, showTalks, showTalksDone, type TalkAnswer, type TalkCol, type TalkRow, type TalkView } from '../peaceTalks';
import type { GrandView } from './view';

/** What happens to a province: the other side takes it, it goes back to an ally with a core, or it is set free. */
type Mode = 'take' | 'return' | 'free';
interface Half {
  provinces: Map<number, Mode>;
  gold: number;
  clauses: Set<string>;
}
const empty = (): Half => ({ provinces: new Map(), gold: 0, clauses: new Set() });
const T: { war: number; name: string; ask: Half; give: Half; gv: GrandView | null; answer?: TalkAnswer; signed?: string } = { war: -1, name: '', ask: empty(), give: empty(), gv: null };

function toHalf(h: Half): PeaceDeal {
  const of = (m: Mode) => [...h.provinces].filter(([, x]) => x === m).map(([id]) => id);
  return { provinces: of('take'), gold: h.gold, returns: of('return'), liberate: of('free'), clauses: [...h.clauses] };
}
function fromHalf(d: PeaceDeal | undefined): Half {
  const h = empty();
  if (!d) return h;
  for (const id of d.provinces) h.provinces.set(id, 'take');
  for (const id of d.returns ?? []) h.provinces.set(id, 'return');
  for (const id of d.liberate ?? []) h.provinces.set(id, 'free');
  h.gold = d.gold;
  for (const k of d.clauses ?? []) h.clauses.add(k);
  return h;
}
function toDeal(): PeaceDeal {
  const d = toHalf(T.ask);
  const g = toHalf(T.give);
  if (g.provinces.length || g.gold || g.returns!.length || g.liberate!.length || g.clauses!.length) d.give = g;
  return d;
}
function load(d: PeaceDeal): void {
  T.ask = fromHalf(d);
  T.give = fromHalf(d.give);
}

const lead = (war: War, side: 0 | 1) => (side === 0 ? war.attackers[0]! : war.defenders[0]!);

export function openGrandTalks(gv: GrandView, warId: number): void {
  T.gv = gv;
  if (T.war !== warId) {
    T.ask = empty();
    T.give = empty();
    T.answer = T.signed = undefined;
  }
  T.war = warId;
  T.name = gv.world?.wars.find((x) => x.id === warId)?.name ?? 'the war';
  refreshGrandTalks(gv);
}

/** Redraw (called with every panel redraw while open). Closes itself when the war is over. */
export function refreshGrandTalks(gv: GrandView): void {
  if (T.war < 0) return;
  const w = gv.world;
  const n = gv.myNation();
  const war = w?.wars.find((x) => x.id === T.war);
  const gone = () => {
    T.war = -1;
  };
  if (!w || !n) {
    gone();
    return closeTalks();
  }
  // The war is over: say so (and on what terms, when it was our deal) instead of vanishing.
  if (!war || (!war.attackers.includes(n.id) && !war.defenders.includes(n.id))) return showTalksDone(`Peace: ${T.name}`, { tone: 'good', text: T.signed ?? `${T.name} is over.` }, act, gone);
  showTalks(view(gv, war, n), act, gone);
}

/** Why you cannot make peace in this war yourself, or undefined when you can. */
function lockedWhy(gv: GrandView, war: War, n: Nation): string | undefined {
  const w = gv.world!;
  const me = gv.me();
  const leader = w.nations[war.attackers.includes(n.id) ? war.attackers[0]! : war.defenders[0]!]!;
  if (leader.id !== n.id) return `${leader.name} leads your side of this war: only its ruler can make peace. You can see the terms here.`;
  if (!me || n.ruler !== me.id) {
    const ruler = w.characters.find((c) => c.id === n.ruler);
    return `Only the ruler of ${n.name}${ruler ? ` (${ruler.name})` : ''} can make peace. Climb the ranks to rule, or press them in the You tab.`;
  }
  return undefined;
}

/** One column: land, gold and terms that `payer` hands to the leader of `side`. */
function column(gv: GrandView, war: War, side: 0 | 1, h: Half, title: string, key: 'ask' | 'give', you: boolean): TalkCol {
  const w = gv.world!;
  const payer = w.nations[lead(war, side === 0 ? 1 : 0)]!;
  const getter = w.nations[lead(war, side)]!;
  const held = peaceDemandable(w, war, side);
  for (const id of [...h.provinces.keys()]) if (!held.some((p) => p.id === id)) h.provinces.delete(id);
  const rows: TalkRow[] = held.map((p) => {
    const m = h.provinces.get(p.id);
    const to = peaceReturnTo(w, war, side, p);
    const word = m === 'take' ? `${getter.name} takes` : m === 'return' ? `Back to ${w.nations[to!]?.name ?? '?'}:` : m === 'free' ? 'Set free:' : 'Land:';
    const tip = `Click to cycle: ${getter.name} takes it${to !== null ? `, it goes back to ${w.nations[to]!.name}` : ''}${peaceLiberateProblem(w, payer, p) ? '' : ', it is set free'}, then left out.`;
    return { act: `${key}:p:${p.id}`, label: `${word} ${p.name}`, on: !!m, tip };
  });
  const ctx: ClauseCtx = { world: w, cfg: w.config as ClauseCtx['cfg'], war, winner: getter, loser: payer };
  for (const [k, c] of Object.entries(PEACE_CLAUSES)) {
    const cost = c.cost(ctx);
    const label = you ? c.giveLabel : c.label;
    rows.push({ act: `${key}:c:${k}`, label: typeof cost === 'number' ? `${label} (${cost})` : label, on: h.clauses.has(k), tip: c.help(ctx), off: typeof cost === 'string' ? cost : undefined });
  }
  return {
    title,
    amount: { label: 'Gold now', value: h.gold, act: `${key}:g`, max: Math.max(0, Math.floor(payer.treasury)) },
    rows,
    empty: you ? 'They hold none of your land.' : 'You hold none of their land yet.',
  };
}

function halfList(gv: GrandView, d: PeaceDeal | undefined): string[] {
  if (!d) return [];
  const w = gv.world!;
  const names = (l: number[] | undefined) => (l ?? []).map((id) => w.provinces[id]?.name ?? '?').join(', ');
  return [
    d.provinces.length ? `Land: ${names(d.provinces)}` : '',
    d.returns?.length ? `Land back to allies: ${names(d.returns)}` : '',
    d.liberate?.length ? `Land set free: ${names(d.liberate)}` : '',
    d.gold ? `${d.gold} gold` : '',
    ...(d.clauses ?? []).map((k) => PEACE_CLAUSES[k]?.label ?? k),
  ].filter(Boolean);
}

function view(gv: GrandView, war: War, n0: Nation): TalkView {
  const w = gv.world!;
  // Talks are between the two leaders: a member of a side looks at its leader's war.
  const n = w.nations[war.attackers.includes(n0.id) ? war.attackers[0]! : war.defenders[0]!]!;
  const side: 0 | 1 = war.attackers[0] === n.id ? 0 : 1;
  const other = w.nations[lead(war, side === 0 ? 1 : 0)]!;
  const deal = toDeal();
  const v = evaluatePeaceDeal(w, war, side, deal);
  const counter = !v.accept && !v.problems.length ? peaceCounter(w, war, side, deal) : null;
  const cfg = w.config as ClauseCtx['cfg'];
  const need = Math.ceil(v.want * cfg.war.peaceGoldPerScore);
  const head = v.problems.length ? 'This deal cannot be made.' : v.accept ? 'They would sign this.' : `They would refuse: they want about ${need} more gold, or other terms.`;
  const offer = war.offer?.from === other.id ? war.offer.deal : null;
  const human = !!w.characters.find((c) => c.id === other.ruler)?.player;
  const counterText = counter ? [halfList(gv, counter).join(', ') ? `they give ${halfList(gv, counter).join(', ')}` : '', counter.give ? `you give ${halfList(gv, counter.give).join(', ')}` : ''].filter(Boolean).join('; ') || 'a white peace' : undefined;
  const score = side === 0 ? war.score : -war.score;
  return {
    title: `Peace talks: ${war.name}`,
    score,
    scoreNote: `${score >= 0 ? 'you are ahead of' : 'you are behind'} ${other.name}`,
    cols: [column(gv, war, side === 0 ? 1 : 0, T.give, 'You give', 'give', true), column(gv, war, side, T.ask, 'They give', 'ask', false)],
    offer: offer ? { from: other.name, give: halfList(gv, offer), get: halfList(gv, offer.give) } : undefined,
    waiting: war.offer?.from === n.id ? 'Your offer is waiting for their answer. Sending a new one replaces it.' : human ? 'A player rules there: they answer when they can.' : 'Computer rulers answer at once: they sign or counter.',
    verdict: { ok: v.accept, head, reasons: v.reasons, problems: v.problems },
    counter: counterText,
    answer: T.answer,
    locked: lockedWhy(gv, war, n0),
    send: { label: deal.provinces.length || deal.gold || deal.clauses!.length || deal.returns!.length || deal.liberate!.length || deal.give ? 'Offer this deal' : 'Offer white peace', off: v.problems.join(' ') || undefined },
  };
}

function act(a: string): void {
  const gv = T.gv;
  const w = gv?.world;
  const war = w?.wars.find((x) => x.id === T.war);
  const n = gv?.myNation();
  if (!gv || !w || !war || !n) return;
  const side: 0 | 1 = war.attackers.includes(n.id) ? 0 : 1;
  // The server's answer, shown at the top of the pop-up (and kept as the last word if the war ends).
  const answered = (ok: boolean, error?: string, message?: string) => {
    T.answer = ok ? { tone: message?.startsWith('Peace') ? 'good' : /refuse|turn down/i.test(message ?? '') ? 'bad' : 'wait', text: message ?? 'Done.' } : { tone: 'bad', text: error ?? 'That did not work.' };
    if (ok && message?.startsWith('Peace')) T.signed = message;
    refreshGrandTalks(gv);
  };
  if (a === 'accept' || a === 'refuse') {
    T.answer = { tone: 'wait', text: a === 'accept' ? 'Accepting their offer...' : 'Turning their offer down...' };
    gv.command({ type: 'OfferPeace', war: war.id, terms: a, provinces: [] } as Parameters<GrandView['command']>[0], answered);
    refreshGrandTalks(gv);
    return;
  }
  if (a === 'send') {
    const d = toDeal();
    T.answer = { tone: 'wait', text: 'Offer sent...' };
    gv.command({ type: 'OfferPeace', war: war.id, terms: 'deal', provinces: d.provinces, gold: d.gold, returns: d.returns, liberate: d.liberate, clauses: d.clauses, give: d.give } as Parameters<GrandView['command']>[0], answered);
    T.ask = empty();
    T.give = empty();
  } else if (a === 'clear') {
    T.ask = empty();
    T.give = empty();
  } else if (a === 'counter' && war.offer) load(mirrorPeaceDeal(war.offer.deal));
  else if (a === 'usecounter') {
    const c = peaceCounter(w, war, side, toDeal());
    if (c) load(c);
  } else {
    const [key, kind, val] = a.split(':');
    const h = key === 'give' ? T.give : T.ask;
    if (kind === 'g') h.gold = Math.max(0, h.gold + Number(val));
    else if (kind === 'c') {
      if (h.clauses.has(val!)) h.clauses.delete(val!);
      else h.clauses.add(val!);
    } else if (kind === 'p') cycle(w, war, key === 'give' ? (side === 0 ? 1 : 0) : side, h, Number(val));
  }
  refreshGrandTalks(gv);
}

/** Next mode for a province: taken, then returned (if an ally has a core), then freed (if allowed), then none. */
function cycle(w: NonNullable<GrandView['world']>, war: War, side: 0 | 1, h: Half, id: number): void {
  const p = w.provinces[id];
  if (!p) return;
  const payer = w.nations[lead(war, side === 0 ? 1 : 0)]!;
  const order: Mode[] = ['take'];
  if (peaceReturnTo(w, war, side, p) !== null) order.push('return');
  if (!peaceLiberateProblem(w, payer, p)) order.push('free');
  const now = h.provinces.get(id);
  const next = now ? order[order.indexOf(now) + 1] : order[0];
  if (next) h.provinces.set(id, next);
  else h.provinces.delete(id);
}

/** The war card's way in: a button, and a line when they have an offer waiting for you. */
export function talksButton(gv: GrandView, war: War, me: number): string {
  const theirs = war.offer && war.offer.from !== me;
  const mine = war.offer?.from === me;
  const note = theirs ? '<div class="small up"><b>They offer peace.</b> Open the talks to accept, refuse or counter.</div>' : mine ? '<div class="small muted">Your peace offer is waiting for their answer.</div>' : '';
  return `${note}<div class="row-btns"><button data-gtalks="${war.id}" title="Open the peace talks: what you give, what they give, and their answer.">Peace talks</button></div>`;
}

/** Clicks on "Peace talks" buttons in war cards (installed once on the side panel). */
export function installPeaceInput(gv: GrandView): void {
  gv.panel.addEventListener('click', (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-gtalks]');
    if (el) openGrandTalks(gv, Number(el.dataset.gtalks));
  });
}
