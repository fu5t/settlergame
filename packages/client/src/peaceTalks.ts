// Peace talks pop-up, shared by village wars and world-map wars: two columns ("You give", "They give")
// of the terms the game already has, a live answer from the other side (from the same sim numbers the
// server uses), their counter-offer, and an offer waiting from them to accept, refuse or counter.
// Each war system builds a TalkView and handles the acts; this module only draws and passes clicks on.

export interface TalkRow {
  /** Sent to the owner on click. */
  act: string;
  label: string;
  on: boolean;
  tip?: string;
  /** Why it cannot be picked (shown greyed out), if so. */
  off?: string;
}

export interface TalkCol {
  title: string;
  /** Gold or coin paid at once, with -/+ steps (acts `${act}:-50` and so on). */
  amount?: { label: string; value: number; act: string; max: number };
  rows: TalkRow[];
  /** Line shown when there are no rows to pick. */
  empty?: string;
}

export interface TalkView {
  title: string;
  /** War score of your side (-100..100), and a word on what it means. */
  score: number;
  scoreNote: string;
  /** You give, they give. */
  cols: [TalkCol, TalkCol];
  /** Their offer waiting for your answer: acts accept, refuse, counter. */
  offer?: { from: string; give: string[]; get: string[] };
  /** Your offer waiting for their answer. */
  waiting?: string;
  verdict: { ok: boolean; head: string; reasons: { text: string; value: number }[]; problems: string[] };
  /** The nearest deal they would sign, in words (act usecounter loads it). */
  counter?: string;
  /** Label of the send button, and why it is off. */
  send: { label: string; off?: string };
  /** Their answer to the offer you last sent (or the server's reason it did not go), shown at the top. */
  answer?: TalkAnswer;
  /** Why you cannot make peace here at all (you look, but cannot send or answer). */
  locked?: string;
}

export interface TalkAnswer {
  tone: 'good' | 'bad' | 'wait';
  text: string;
}

const box = document.createElement('div');
box.id = 'peacetalks';
box.className = 'hidden';
document.body.appendChild(box);
const style = document.createElement('style');
style.textContent = `
#peacetalks { position: fixed; inset: 0; z-index: 14; display: flex; align-items: center; justify-content: center; background: rgba(8, 9, 12, 0.6); }
#peacetalks.hidden { display: none; }
#peacetalks .win { width: 760px; max-width: calc(100vw - 20px); max-height: calc(100vh - 30px); overflow-y: auto; padding: 10px; }
#peacetalks .head { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 6px; }
#peacetalks .head h2 { margin: 0; font-size: 20px; }
#peacetalks .score { display: grid; grid-template-columns: auto 1fr auto; gap: 8px; align-items: center; margin-bottom: 8px; font-size: 13px; }
#peacetalks .sbar { position: relative; height: 12px; background: #3a2a1a; border: 2px solid #1e1a12; }
#peacetalks .sbar i { position: absolute; top: 0; bottom: 0; }
#peacetalks .sbar u { position: absolute; left: 50%; top: -2px; bottom: -2px; width: 2px; background: #1e1a12; }
#peacetalks .cols { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
#peacetalks .px-parchment { padding: 8px; }
#peacetalks h3 { margin: 0 0 6px; font-size: 14px; }
#peacetalks .amt { display: flex; align-items: center; gap: 3px; flex-wrap: wrap; margin-bottom: 6px; font-size: 13px; }
#peacetalks .amt b { min-width: 44px; display: inline-block; }
#peacetalks .rows { display: flex; flex-direction: column; gap: 3px; }
#peacetalks .rows button { text-align: left; font-size: 12px; padding: 3px 6px; }
#peacetalks .rows button.on { background: #6a8a3a; color: #fff6d8; }
#peacetalks .rows button.on::before { content: '✔ '; }
#peacetalks .rows button:disabled { opacity: 0.45; }
#peacetalks .offer, #peacetalks .verdict, #peacetalks .counter { margin-top: 8px; padding: 8px; }
#peacetalks .offer { border: 4px solid #c8a040; background: #2a2010; }
#peacetalks .offer ul { margin: 2px 0 6px 16px; padding: 0; font-size: 12px; }
#peacetalks .verdict .big { font-size: 15px; margin-bottom: 4px; }
#peacetalks .verdict .r { display: flex; justify-content: space-between; font-size: 12px; border-bottom: 1px solid rgba(0,0,0,0.25); }
#peacetalks .good { color: #2f6a1a; }
#peacetalks .bad { color: #a02818; }
#peacetalks .offer .good, #peacetalks .offer .bad { color: inherit; }
#peacetalks .foot { display: flex; justify-content: flex-end; align-items: center; gap: 8px; margin-top: 8px; }
#peacetalks button.go { font-weight: bold; padding: 4px 14px; }
#peacetalks .answer { margin-bottom: 8px; padding: 8px 10px; border: 4px solid #1e1a12; font-size: 14px; }
#peacetalks .answer.good { background: #3e5a22; color: #fff6d8; border-color: #8ab04a; }
#peacetalks .answer.bad { background: #5a2216; color: #fff6d8; border-color: #c8603a; }
#peacetalks .answer.wait { background: #2a2010; color: #fff6d8; border-color: #c8a040; }
#peacetalks .locked { margin-bottom: 8px; padding: 6px 8px; border: 4px solid #8a6a3a; background: #2a2010; color: #fff6d8; font-size: 13px; }
#peacetalks .done { text-align: center; }
#peacetalks .done .answer { font-size: 16px; margin: 10px 0; }
`;
document.head.appendChild(style);

let onAct: ((act: string) => void) | null = null;
let onClose: (() => void) | null = null;
let lastHtml = '';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

box.addEventListener('click', (e) => {
  const t = e.target as HTMLElement;
  if (t === box) return closeTalks();
  const el = t.closest<HTMLButtonElement>('[data-talk]');
  if (!el || el.disabled) return;
  if (el.dataset.talk === 'close') return closeTalks();
  onAct?.(el.dataset.talk!);
});

window.addEventListener(
  'keydown',
  (e) => {
    if (e.key !== 'Escape' || !isTalksOpen()) return;
    e.stopImmediatePropagation();
    closeTalks();
  },
  { capture: true },
);

export function isTalksOpen(): boolean {
  return !box.classList.contains('hidden');
}

/** Show (or refresh) the pop-up. `act` gets every click; `close` runs when it is shut. */
export function showTalks(view: TalkView, act: (a: string) => void, close?: () => void): void {
  paint(render(view), act, close);
}

/** The talks are over (peace signed): one line saying so, and a Close button. */
export function showTalksDone(title: string, answer: TalkAnswer, act: (a: string) => void, close?: () => void): void {
  paint(
    `<div class="win px-panel done"><div class="head"><h2 class="px-title">${esc(title)}</h2><button data-talk="close" title="Close (Esc)">✕</button></div><div class="answer ${answer.tone}"><b>${esc(answer.text)}</b></div><button class="go" data-talk="close">Close</button></div>`,
    act,
    close,
  );
}

function paint(html: string, act: (a: string) => void, close?: () => void): void {
  // Another war's talks take the pop-up over: the old owner hears it is closed.
  if (onAct && onAct !== act) {
    const c = onClose;
    onClose = null;
    lastHtml = '';
    c?.();
  }
  onAct = act;
  onClose = close ?? null;
  box.classList.remove('hidden');
  if (html !== lastHtml) {
    const scroll = box.firstElementChild?.scrollTop ?? 0;
    box.innerHTML = html;
    lastHtml = html;
    if (box.firstElementChild) box.firstElementChild.scrollTop = scroll;
  }
}

export function closeTalks(): void {
  if (!isTalksOpen()) return;
  box.classList.add('hidden');
  lastHtml = '';
  const c = onClose;
  onAct = onClose = null;
  c?.();
}

const tip = (s?: string) => (s ? ` title="${esc(s)}"` : '');

function column(c: TalkCol): string {
  const amt = c.amount
    ? `<div class="amt">${esc(c.amount.label)}: <b>${c.amount.value}</b>${[-50, -10, 10, 50]
        .map((n) => `<button data-talk="${c.amount!.act}:${n}"${(n < 0 && c.amount!.value <= 0) || (n > 0 && c.amount!.value >= c.amount!.max) ? ' disabled' : ''}>${n > 0 ? '+' : ''}${n}</button>`)
        .join('')} <span class="muted small">(has ${c.amount.max})</span></div>`
    : '';
  const rows = c.rows.length
    ? c.rows.map((r) => `<button data-talk="${esc(r.act)}" class="${r.on ? 'on' : ''}"${tip([r.tip, r.off].filter(Boolean).join(' '))}${r.off && !r.on ? ' disabled' : ''}>${esc(r.label)}</button>`).join('')
    : `<span class="muted small">${esc(c.empty ?? 'Nothing to pick.')}</span>`;
  return `<div class="px-parchment"><h3>${esc(c.title)}</h3>${amt}<div class="rows">${rows}</div></div>`;
}

function render(v: TalkView): string {
  const lock = v.locked ? ' disabled' : '';
  const s = Math.max(-100, Math.min(100, v.score));
  const fill = s >= 0 ? `left:50%;width:${s / 2}%;background:#6a9a3a` : `left:${50 + s / 2}%;width:${-s / 2}%;background:#b8402a`;
  const offer = v.offer
    ? `<div class="offer"><b>${esc(v.offer.from)} offers peace.</b>${v.offer.give.length || v.offer.get.length ? `<div class="cols"><div>You give:<ul>${v.offer.give.map((x) => `<li>${esc(x)}</li>`).join('') || '<li>nothing</li>'}</ul></div><div>You get:<ul>${v.offer.get.map((x) => `<li>${esc(x)}</li>`).join('') || '<li>nothing</li>'}</ul></div></div>` : '<div class="small" style="margin:4px 0 6px">A white peace: nothing changes hands.</div>'}
      <button class="go" data-talk="accept"${lock}>Accept</button> <button data-talk="refuse"${lock}>Refuse</button> <button data-talk="counter" title="Load their offer below to change it and send it back."${lock}>Counter</button></div>`
    : '';
  const reasons = v.verdict.reasons.map((r) => `<div class="r"><span>${esc(r.text)}</span><b class="${r.value >= 0 ? 'good' : 'bad'}">${r.value > 0 ? '+' : ''}${Math.round(r.value)}</b></div>`).join('');
  const problems = v.verdict.problems.map((p) => `<div class="bad small">${esc(p)}</div>`).join('');
  const counter = v.counter ? `<div class="counter px-inset small">They would rather: ${esc(v.counter)} <button data-talk="usecounter">Use their counter</button></div>` : '';
  const waiting = v.waiting ? `<div class="muted small" style="margin-top:6px">${esc(v.waiting)}</div>` : '';
  return `<div class="win px-panel"><div class="head"><h2 class="px-title">${esc(v.title)}</h2><button data-talk="close" title="Close (Esc)">✕</button></div>
    <div class="score"><span>War score <b>${s > 0 ? '+' : ''}${s}</b></span><div class="sbar"><u></u><i style="${fill}"></i></div><span class="muted small">${esc(v.scoreNote)}</span></div>
    ${v.answer ? `<div class="answer ${v.answer.tone}" role="status"><b>${esc(v.answer.text)}</b></div>` : ''}
    ${v.locked ? `<div class="locked">${esc(v.locked)}</div>` : ''}
    ${offer}
    <div class="cols">${column(v.cols[0])}${column(v.cols[1])}</div>
    <div class="verdict px-parchment"><div class="big ${v.verdict.ok ? 'good' : 'bad'}"><b>${esc(v.verdict.head)}</b></div>${reasons}${problems}</div>
    ${counter}${waiting}
    <div class="foot"><button data-talk="clear">Clear</button><button class="go" data-talk="send"${v.locked || v.send.off ? ` disabled title="${esc(v.locked ?? v.send.off ?? '')}"` : ''}>${esc(v.send.label)}</button></div></div>`;
}
