// People tab: village factions (size and mood) and village laws (enact / repeal).
// Moved here from the old Hut screen; jobs are set only with the Workforce + and − buttons above.
import { FOLK_DEFAULTS, factionApproval, lawCooldownLeft, lawsOf, type World } from '@game/sim';
import type { Realm } from '@game/shared';
import { S } from './state';
import { send } from '../main';
import { feelings } from '../inspect';
import { $ } from './core';
import { escapeHtml as esc } from './hud';

let lastKey = '';

export function renderFolk(world: World, realm: Realm): void {
  if (!S.snap) return;
  const c = world.config;
  const cfg = FOLK_DEFAULTS;
  const people = S.snap.villagers.filter((v) => v.realmId === realm.id && !c.jobs[v.role ?? '']?.soldier);
  const moods = people.map((v) => ({ fac: v.fac, score: feelings(c, realm, v, false).score }));
  const lawsOn = lawsOf(realm);
  const appr = factionApproval(world, realm);
  const facs = Object.entries(cfg.factions).map(([id, def]) => {
    const m = moods.filter((x) => x.fac === id);
    const mood = m.length ? Math.round(m.reduce((s, x) => s + x.score, 0) / m.length) : null;
    const share = Math.round((m.length / Math.max(1, moods.length)) * 100);
    const a = appr[id]?.approval ?? 0;
    return { id, def, n: m.length, share, mood, a };
  });
  const lawRows = Object.entries(c.laws.defs).map(([id, d]) => {
    const on = lawsOn.includes(id);
    const left = lawCooldownLeft(world, realm, id);
    const clash = !on && lawsOn.some((l) => d.excludes.includes(l) || c.laws.defs[l]?.excludes.includes(id));
    return { id, d, on, left, clash };
  });
  const key = JSON.stringify([facs.map((f) => [f.n, f.mood, f.a]), lawRows.map((l) => [l.on, l.left, l.clash])]);
  if (key === lastKey) return;
  lastKey = key;
  const facHtml = facs
    .map(
      (f) =>
        `<div title="${esc(f.def.desc)}"><b>${esc(f.def.name)}</b> ${f.n} <span class="muted">(${f.share}%)</span> · ${f.mood === null ? '<span class="muted">no members</span>' : `mood ${f.mood}`} · laws <span class="${f.a > 0 ? 'good' : f.a < 0 ? 'bad' : ''}">${f.a > 0 ? '+' : ''}${f.a}</span></div>`,
    )
    .join('');
  const lawHtml = lawRows
    .map(({ id, d, on, left, clash }) => {
      const likes = Object.entries(d.approval)
        .filter(([, n]) => n !== 0)
        .map(([f, n]) => `<span class="${n > 0 ? 'good' : 'bad'}">${esc(cfg.factions[f]?.name ?? f)} ${n > 0 ? '+' : ''}${n}</span>`)
        .join(', ');
      const btn = left > 0 ? `<button disabled>${left}d wait</button>` : clash ? '<button disabled>Conflicts</button>' : `<button data-law="${esc(id)}" data-on="${on ? 0 : 1}">${on ? 'Repeal' : 'Enact'}</button>`;
      return `<div style="margin:4px 0"><b>${esc(d.name)}</b>${on ? ' <span class="good">in force</span>' : ''} ${btn}<div class="muted small" style="white-space:normal;text-align:left">${esc(d.desc)}${likes ? ` (${likes})` : ''}</div></div>`;
    })
    .join('');
  $('folk').innerHTML = `${facHtml}<div class="muted small" style="white-space:normal;text-align:left;margin-top:6px">Laws can change again after ${c.laws.cooldownDays} days.</div>${lawHtml}`;
}

$('folk').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-law]');
  if (!b || !S.welcome) return;
  send({ type: 'SetLaw', realmId: S.welcome.realmId, law: b.dataset.law!, on: b.dataset.on === '1' });
  lastKey = '';
});
