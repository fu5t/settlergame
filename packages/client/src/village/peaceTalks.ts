// Village peace talks: fills the shared peace pop-up for a war with another village. You pick what you
// give and what they give (coin, reparations, humiliation, a whole computer village), see their answer
// live, use their counter, and answer an offer of theirs. The server checks it all again.
import type { Realm, VillagePeaceDeal, VillageTerms } from '@game/shared';
import { cleanVillageDeal, evaluateVillagePeace, mirrorVillageDeal, villageCounter, villageWarCfg, villageWarScore, type World } from '@game/sim';
import { myRealm, send, worldView } from '../main';
import { closeTalks, showTalks, type TalkCol, type TalkView } from '../peaceTalks';
import { S } from './state';

const T: { to: number; deal: VillagePeaceDeal } = { to: -1, deal: { coin: 0, takeover: false } };

export function openVillageTalks(to: number): void {
  T.to = to;
  T.deal = { coin: 0, takeover: false };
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
  if (!w || !realm || !other || !realm.wars?.some((x) => x.with === T.to)) return closeTalks();
  showTalks(view(w, realm, other), act, () => {
    T.to = -1;
  });
}

function termsList(w: World, t: VillageTerms, payer: string): string[] {
  const wc = villageWarCfg(w);
  if (t.takeover) return [`The whole village of ${payer}`];
  return [t.coin ? `${t.coin} coin` : '', t.reparations ? `Reparations: ${wc.reparationsPerDay} coin a day for ${wc.truceDays} days` : '', t.humiliate ? 'Humiliation' : ''].filter(Boolean);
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
    counter: counter ? counterWords(w, counter, realm, other) : undefined,
    send: { label: isEmpty(d) ? 'Offer white peace' : 'Offer this deal', off: v.problems.join(' ') || undefined },
  };
}

const isEmpty = (d: VillagePeaceDeal) => !d.takeover && !d.coin && !d.reparations && !d.humiliate && !d.give;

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
    send({ type: 'Alliance', realmId, to: T.to, action: a === 'accept' ? 'acceptPeace' : 'refusePeace' });
    return;
  }
  if (a === 'send') {
    const d = cleanVillageDeal(T.deal);
    send({ type: 'PeaceDeal', realmId, to: T.to, coin: d.coin, takeover: d.takeover, reparations: d.reparations, humiliate: d.humiliate, give: d.give });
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
    else if (key === 'reparations' || key === 'humiliate' || key === 'takeover') t[key] = !t[key];
    T.deal = cleanVillageDeal(d);
  }
  refreshVillageTalks();
}
