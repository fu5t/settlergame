// Village peace talks: fills the shared peace pop-up for a war with another village. You pick what you
// give and what they give (coin, reparations, humiliation, a whole computer village), see their answer
// live, use their counter, and answer an offer of theirs. The server checks it all again.
import type { Realm, VillagePeaceDeal, VillageTerms } from '@game/shared';
import { cleanVillageDeal, evaluateVillagePeace, mirrorVillageDeal, villageCounter, villageWarCfg, villageWarScore, type World } from '@game/sim';
import { myRealm, send, worldView } from '../main';
import { closeTalks, showTalks, showTalksDone, type TalkAnswer, type TalkCol, type TalkView } from '../peaceTalks';
import { S } from './state';

const T: { to: number; name: string; deal: VillagePeaceDeal; answer?: TalkAnswer; signed?: string } = { to: -1, name: '', deal: { coin: 0, takeover: false } };

export function openVillageTalks(to: number): void {
  T.to = to;
  T.name = worldView()?.realms.find((r) => r.id === to)?.name ?? 'them';
  T.deal = { coin: 0, takeover: false };
  T.answer = T.signed = undefined;
  refreshVillageTalks();
}

export function isVillageTalksOpen(): boolean {
  return T.to >= 0;
}

/** Redraw (called with every new snapshot while open). Closes itself when the war is over. */
export function refreshVillageTalks(): void {
  if (T.to < 0) return;
  const w = worldView();
  const realm = myRealm();
  const other = w?.realms.find((r) => r.id === T.to);
  const gone = () => {
    T.to = -1;
  };
  if (!w || !realm) return closeTalks();
  // The war is over (peace signed, by you or by them): say so instead of vanishing.
  if (!other || !realm.wars?.some((x) => x.with === T.to)) {
    return showTalksDone(`Peace with ${T.name}`, { tone: 'good', text: T.signed ?? `The war with ${T.name} is over.` }, act, gone);
  }
  showTalks(view(w, realm, other), act, gone);
}

/** What the other side will say to `d`, worked out with the same rules the server uses. */
function predict(w: World, realm: Realm, other: Realm, d: VillagePeaceDeal): { answer: TalkAnswer; signed?: string } {
  if (!other.computer) return { answer: { tone: 'wait', text: `Sent to ${other.name}. A player answers when they can: you will see it here.` } };
  const v = evaluateVillagePeace(w, realm, other, d);
  if (v.problems.length) return { answer: { tone: 'bad', text: v.problems.join(' ') } };
  if (v.accept) return { answer: { tone: 'good', text: `${other.name} accepts.` }, signed: `${other.name} accepts: peace is signed (${counterWords(w, d, realm, other)}).` };
  const why = v.reasons.filter((r) => r.value < 0).map((r) => r.text).join('; ') || 'not enough war score';
  if (villageCounter(w, realm, other, d)) return { answer: { tone: 'wait', text: `${other.name} refuses (${why}) and counters. Their offer is in the gold box below: accept, refuse or change it.` } };
  return { answer: { tone: 'bad', text: `${other.name} refuses: ${why}. They want about ${Math.ceil(v.want * villageWarCfg(w).peaceCoinPerScore)} more coin's worth.` } };
}

function termsList(w: World, t: VillageTerms, payer: string): string[] {
  const wc = villageWarCfg(w);
  if (t.takeover) return [`The whole village of ${payer}`];
  return [t.coin ? `${t.coin} coin` : '', t.reparations ? `Reparations: ${wc.reparationsPerDay} coin a day for ${wc.truceDays} days` : '', t.humiliate ? 'Humiliation' : '', t.embargo ? `Trade embargo (${w.config.caravan.trade.terms.embargoDays} days)` : '', t.pact ? 'Trade pact' : ''].filter(Boolean);
}

function column(w: World, title: string, side: 'give' | 'ask', t: VillageTerms, payer: Realm, takeOff: string): TalkCol {
  const wc = villageWarCfg(w);
  const who = side === 'give' ? 'You pay' : 'They pay';
  return {
    title,
    amount: t.takeover ? undefined : { label: 'Coin now', value: t.coin, act: `${side}:coin`, max: Math.floor(payer.stock.coin ?? 0) },
    rows: [
      { act: `${side}:reparations`, label: `Reparations (${wc.reparationsPerDay} coin a day)`, on: !!t.reparations, tip: `${who} ${wc.reparationsPerDay} coin a day until the truce ends (${wc.truceDays} days).`, off: t.takeover ? 'Not with a takeover.' : undefined },
      { act: `${side}:humiliate`, label: 'Humiliation', on: !!t.humiliate, tip: side === 'give' ? 'Your people are shamed and grow angry.' : 'Their people are shamed and grow angry.', off: t.takeover ? 'Not with a takeover.' : undefined },
      { act: `${side}:embargo`, label: 'Trade embargo', on: !!t.embargo, tip: `${side === 'give' ? 'They bar your caravans and traders' : 'You bar their caravans and traders'} for ${w.config.caravan.trade.terms.embargoDays} days.`, off: t.takeover ? 'Not with a takeover.' : t.pact ? 'Not together with a pact.' : undefined },
      { act: `${side}:pact`, label: 'Trade pact', on: !!t.pact, tip: 'Both villages sign a trade pact: cheaper tariffs, safer roads, orders from each other first. Lifts any embargo.', off: t.takeover ? 'Not with a takeover.' : t.embargo ? 'Not together with an embargo.' : undefined },
      { act: `${side}:takeover`, label: side === 'give' ? 'Your whole village' : 'Their whole village', on: t.takeover, tip: 'Buildings, people and stores change hands; the village is gone from the map of rivals.', off: takeOff || undefined },
    ],
  };
}

function view(w: World, realm: Realm, other: Realm): TalkView {
  const wc = villageWarCfg(w);
  const d = T.deal;
  const v = evaluateVillagePeace(w, realm, other, d);
  const score = villageWarScore(w, realm, other.id);
  const mine = realm.wars!.find((x) => x.with === other.id)!;
  const theirs = other.wars?.find((x) => x.with === realm.id);
  const counter = !v.accept && !v.problems.length ? villageCounter(w, realm, other, d) : null;
  const need = Math.ceil(v.want * wc.peaceCoinPerScore);
  const head = v.problems.length ? 'This deal cannot be made.' : v.accept ? 'They would sign this.' : `They would refuse: they want about ${need} more coin, or other terms.`;
  const ask = (x: VillageTerms) => termsList(w, x, realm.name);
  return {
    title: `Peace talks with ${other.name}`,
    score,
    scoreNote: score >= 0 ? 'you are ahead (kills, sacks, raids)' : 'they are ahead (kills, sacks, raids)',
    cols: [
      column(w, 'You give', 'give', d.give ?? { coin: 0, takeover: false }, realm, realm.computer ? '' : 'Only computer-run villages can be taken over.'),
      column(w, 'They give', 'ask', d, other, !other.computer ? 'Only computer-run villages can be taken over.' : score < wc.takeoverScore ? `Needs a war score of ${wc.takeoverScore}.` : ''),
    ],
    offer: mine.peaceOffer ? { from: other.name, give: ask(mine.peaceDeal ?? { coin: 0, takeover: false }), get: mine.peaceDeal?.give ? termsList(w, mine.peaceDeal.give, other.name) : [] } : undefined,
    waiting: theirs?.peaceOffer ? 'Your offer is waiting for their answer. Sending a new one replaces it.' : other.computer ? 'Computer villages answer at once: they sign or counter.' : 'A player answers when they can: accept, refuse or counter.',
    verdict: { ok: v.accept, head, reasons: v.reasons, problems: v.problems },
    answer: T.answer,
    counter: counter ? counterWords(w, counter, realm, other) : undefined,
    send: { label: isEmpty(d) ? 'Offer white peace' : 'Offer this deal', off: v.problems.join(' ') || undefined },
  };
}

const isEmpty = (d: VillagePeaceDeal) => !d.takeover && !d.coin && !d.reparations && !d.humiliate && !d.embargo && !d.pact && !d.give;

function counterWords(w: World, d: VillagePeaceDeal, realm: Realm, other: Realm): string {
  const get = termsList(w, d, other.name);
  const give = d.give ? termsList(w, d.give, realm.name) : [];
  return [get.length ? `they give ${get.join(', ')}` : '', give.length ? `you give ${give.join(', ')}` : ''].filter(Boolean).join('; ') || 'a white peace';
}

function act(a: string): void {
  if (!S.welcome || T.to < 0) return;
  const realmId = S.welcome.realmId;
  const w = worldView();
  const realm = myRealm();
  const other = w?.realms.find((r) => r.id === T.to);
  if (!w || !realm || !other) return;
  if (a === 'accept' || a === 'refuse') {
    const offer = realm.wars?.find((x) => x.with === T.to)?.peaceDeal;
    T.answer = { tone: 'wait', text: a === 'accept' ? 'Accepting their offer...' : 'Turning their offer down...' };
    if (a === 'accept') T.signed = `You accept ${other.name}'s offer: peace is signed (${offer ? counterWords(w, mirrorVillageDeal(offer), realm, other) : 'a white peace'}).`;
    send({ type: 'Alliance', realmId, to: T.to, action: a === 'accept' ? 'acceptPeace' : 'refusePeace' }, (ok, error) => {
      T.answer = !ok ? { tone: 'bad', text: error ?? 'That did not work.' } : a === 'refuse' ? { tone: 'bad', text: `You turn down ${other.name}'s offer. The war goes on.` } : { tone: 'good', text: 'Peace is signed.' };
      refreshVillageTalks();
    });
    refreshVillageTalks();
    return;
  }
  if (a === 'send') {
    const d = cleanVillageDeal(T.deal);
    const p = predict(w, realm, other, d);
    T.answer = { tone: 'wait', text: `Offer sent to ${other.name}...` };
    T.signed = p.signed;
    send({ type: 'PeaceDeal', realmId, to: T.to, coin: d.coin, takeover: d.takeover, reparations: d.reparations, humiliate: d.humiliate, embargo: d.embargo, pact: d.pact, give: d.give }, (ok, error) => {
      T.answer = ok ? p.answer : { tone: 'bad', text: error ?? 'That did not work.' };
      refreshVillageTalks();
    });
    T.deal = { coin: 0, takeover: false };
  } else if (a === 'clear') T.deal = { coin: 0, takeover: false };
  else if (a === 'counter') {
    const offer = realm.wars?.find((x) => x.with === T.to)?.peaceDeal;
    T.deal = mirrorVillageDeal(offer ?? { coin: 0, takeover: false });
  } else if (a === 'usecounter') T.deal = villageCounter(w, realm, other, T.deal) ?? T.deal;
  else {
    const [side, key, step] = a.split(':');
    const d = { ...T.deal, give: { ...(T.deal.give ?? { coin: 0, takeover: false }) } };
    const t: VillageTerms = side === 'give' ? d.give : d;
    if (key === 'coin') t.coin = Math.max(0, t.coin + Number(step));
    else if (key === 'reparations' || key === 'humiliate' || key === 'takeover' || key === 'embargo' || key === 'pact') t[key] = !t[key];
    T.deal = cleanVillageDeal(d);
  }
  refreshVillageTalks();
}
