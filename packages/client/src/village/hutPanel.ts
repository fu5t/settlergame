// The Hut screen: a big pop-up that opens when you click your Hut (town hall). It lists everyone in the
// village as a person: age, job, best skills, traits, faction and mood. Pick a job for anyone to place
// them there by hand (they stay put until you free them); sort by who is best for a job; see each
// faction's size and mood along the top.
import { FOLK_DEFAULTS, factionApproval, lawCooldownLeft, lawsOf, unlockedJobs, type GameConfig, type World } from '@game/sim';
import type { Realm, Snapshot, VillagerView } from '@game/shared';
import { S } from './state';
import { send, worldView, myRealm } from '../main';
import { feelings } from '../inspect';
import { escapeHtml as esc, toast } from './hud';

const H = { open: false, key: '', sort: 'name' as string };

const box = document.createElement('div');
box.id = 'hutpanel';
box.className = 'hidden';
document.body.appendChild(box);
const style = document.createElement('style');
style.textContent = `
#hutpanel { position: fixed; inset: 0; z-index: 13; display: flex; align-items: center; justify-content: center; background: rgba(8, 9, 12, 0.6);
  --ink: #2a2014; --parch: #e6d8b0; --parch2: #d6c494; --frame: #1e1a12; --edge: #8a7448; --hi: #f4ead0; }
#hutpanel.hidden { display: none; }
#hutpanel .win { width: min(1100px, calc(100vw - 40px)); height: calc(100vh - 60px); display: flex; flex-direction: column; background: var(--frame); color: var(--parch); padding: 6px;
  border: 2px solid var(--edge); box-shadow: inset 0 0 0 2px var(--frame), inset 0 0 0 3px var(--edge), 0 12px 40px rgba(0,0,0,.8); font: bold 12px/1.35 'Courier New', ui-monospace, monospace; }
#hutpanel .head { display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 4px 6px 8px; border-bottom: 2px solid var(--edge); }
#hutpanel h2 { margin: 0; font: bold 16px Georgia, serif; letter-spacing: 2px; text-transform: uppercase; text-shadow: 2px 2px 0 #000; }
#hutpanel .facs { display: flex; gap: 6px; margin: 6px 0; }
#hutpanel .fac { flex: 1; background: var(--parch); color: var(--ink); border: 2px solid var(--edge); padding: 4px 6px; }
#hutpanel .fac small { display: block; font-weight: normal; color: #5a4a2a; }
#hutpanel .laws { flex-wrap: wrap; } #hutpanel .laws .fac { flex: 1 1 30%; } #hutpanel .fac.lawon { border-color: #4a8a2a; } #hutpanel button:disabled { opacity: .5; cursor: default; }
#hutpanel .list { flex: 1; overflow-y: auto; background: var(--parch); color: var(--ink); border: 2px solid var(--edge); }
#hutpanel table { width: 100%; border-collapse: collapse; }
#hutpanel th { position: sticky; top: 0; background: var(--parch2); text-align: left; padding: 3px 6px; border-bottom: 2px solid var(--edge); }
#hutpanel td { padding: 2px 6px; border-bottom: 1px solid #b8a674; vertical-align: top; }
#hutpanel tr.pin td:first-child { border-left: 4px solid #4a8a2a; }
#hutpanel .muted { color: #7a6a4a; font-weight: normal; } #hutpanel .good { color: #2a6a1a; } #hutpanel .bad { color: #a02818; }
#hutpanel button, #hutpanel select { font: bold 12px 'Courier New', monospace; color: var(--ink); background: var(--parch2); padding: 2px 6px; cursor: pointer;
  border: 2px solid; border-color: var(--hi) #5a4a2a #5a4a2a var(--hi); border-radius: 0; outline: 1px solid var(--frame); }
#hutpanel .head button { background: #6a2a1a; color: var(--parch); border-color: #a0503a #3a1208 #3a1208 #a0503a; }
`;
document.head.appendChild(style);

export function isHutOpen(): boolean {
  return H.open;
}
export function openHut(): void {
  H.open = true;
  H.key = '';
  box.classList.remove('hidden');
  const w = worldView();
  const realm = myRealm();
  if (w && realm) renderHut(w, realm);
}
export function closeHut(): void {
  H.open = false;
  box.classList.add('hidden');
}

/** The skill group a job belongs to (for "best for this job"). */
function groupOf(c: GameConfig, job: string): string | null {
  for (const [g, def] of Object.entries(c.workforce.groups)) if (def.jobs.includes(job)) return g;
  return null;
}

function topSkills(c: GameConfig, v: { skill: Record<string, number> }): string {
  const s = Object.entries(v.skill).filter(([, n]) => n >= 5).sort((a, b) => b[1] - a[1]).slice(0, 2);
  return s.length ? s.map(([g, n]) => `${esc(c.workforce.groups[g]?.name ?? g)} ${Math.round(n)}`).join(', ') : '<span class="muted">untrained</span>';
}

export function renderHut(world: World, realm: Realm): void {
  if (!H.open || !S.snap) return;
  const snap: Snapshot = S.snap;
  const c = world.config;
  // A job list is being picked: do not rebuild the page under the player's hand.
  if (box.contains(document.activeElement) && document.activeElement?.tagName === 'SELECT') return;
  const mine = world.villagers.filter((v) => v.realmId === realm.id && !c.jobs[v.role ?? '']?.soldier);
  const views = new Map<number, VillagerView>(snap.villagers.filter((v) => v.realmId === realm.id).map((v) => [v.id, v]));
  const open = unlockedJobs(world, realm).filter((j) => !c.jobs[j]?.soldier);
  const pop = world.villagers.filter((v) => v.realmId === realm.id).length;
  const housingFull = false;
  const rows = mine
    .map((v) => {
      const view = views.get(v.id);
      return view ? { v, view, f: feelings(c, realm, view, housingFull) } : null;
    })
    .filter((x): x is NonNullable<typeof x> => !!x);
  const sortJob = H.sort.startsWith('job:') ? H.sort.slice(4) : null;
  const grp = sortJob ? groupOf(c, sortJob) : null;
  if (grp) rows.sort((a, b) => (b.v.skill[grp] ?? 0) - (a.v.skill[grp] ?? 0) || a.v.id - b.v.id);
  else if (H.sort === 'mood') rows.sort((a, b) => a.f.score - b.f.score || a.v.id - b.v.id);
  else rows.sort((a, b) => (a.v.name ?? '').localeCompare(b.v.name ?? '') || a.v.id - b.v.id);
  const key = JSON.stringify([H.sort, lawsOf(realm), Object.keys(realm.lawDay ?? {}).map((l) => lawCooldownLeft(world, realm, l)), rows.map((r) => [r.v.id, r.v.role, r.v.pinned, r.f.score, r.view.sick]), open]);
  if (key === H.key) return;
  H.key = key;
  const cfg = FOLK_DEFAULTS;
  const facs = Object.entries(cfg.factions).map(([id, def]) => {
    const members = rows.filter((r) => r.view.fac === id);
    const mood = members.length ? Math.round(members.reduce((s, r) => s + r.f.score, 0) / members.length) : null;
    return `<div class="fac"><b>${esc(def.name)}</b> ${members.length}${pop ? ` <span class="muted">(${Math.round((members.length / Math.max(1, rows.length)) * 100)}%)</span>` : ''}<small>${esc(def.desc)}</small><small>${mood === null ? 'no members' : `mood ${mood}/100`}</small></div>`;
  });
  const jobOpts = (cur: string | null) => `<option value="">No job (idle)</option>${open.map((j) => `<option value="${esc(j)}"${j === cur ? ' selected' : ''}>${esc(c.jobs[j]?.name ?? j)}</option>`).join('')}`;
  const body = rows
    .map(({ v, view, f }) => {
      const fac = view.fac ? (cfg.factions[view.fac]?.name ?? view.fac) : '<span class="muted">none</span>';
      const traits = (v.traits ?? []).map((t) => `<span title="${esc(cfg.traits[t]?.desc ?? '')}">${esc(cfg.traits[t]?.name ?? t)}</span>`).join(', ');
      const age = Math.floor((snap.tick / c.time.ticksPerDay - (v.born ?? 0)) / (c.seasons.daysPerSeason * 4));
      return `<tr class="${v.pinned ? 'pin' : ''}"><td><b>${esc(v.name ?? 'Villager')}</b> <span class="muted">${v.female ? 'W' : 'M'}, ${age}</span></td>
        <td><select data-hut-job="${v.id}">${jobOpts(v.role)}</select>${v.pinned ? ` <button data-hut-free="${v.id}" title="Let the sliders move them again">Free</button>` : ''}</td>
        <td>${topSkills(c, v)}</td><td>${traits || '<span class="muted">-</span>'}</td><td>${fac}</td>
        <td class="${f.score >= 50 ? 'good' : f.score >= 30 ? '' : 'bad'}">${f.label} <span class="muted">${f.score}</span></td></tr>`;
    })
    .join('');
  const lawsOn = lawsOf(realm);
  const appr = factionApproval(world, realm);
  const lawCards = Object.entries(c.laws.defs)
    .map(([id, d]) => {
      const on = lawsOn.includes(id);
      const left = lawCooldownLeft(world, realm, id);
      const clash = !on && lawsOn.some((l) => d.excludes.includes(l) || c.laws.defs[l]?.excludes.includes(id));
      const likes = Object.entries(d.approval).filter(([, n]) => n !== 0).map(([f, n]) => `<span class="${n > 0 ? 'good' : 'bad'}">${esc(cfg.factions[f]?.name ?? f)} ${n > 0 ? '+' : ''}${n}</span>`).join(', ');
      const btn = left > 0 ? `<button disabled>${left}d wait</button>` : clash ? '<button disabled>Conflicts</button>' : `<button data-law="${esc(id)}" data-on="${on ? 0 : 1}">${on ? 'Repeal' : 'Enact'}</button>`;
      return `<div class="fac${on ? ' lawon' : ''}"><b>${esc(d.name)}</b> ${on ? '<span class="good">in force</span>' : ''} ${btn}<small>${esc(d.desc)}</small><small>${likes}</small></div>`;
    })
    .join('');
  const moods = Object.entries(appr).map(([f, a]) => `${esc(cfg.factions[f]?.name ?? f)} ${a.approval > 0 ? '+' : ''}${a.approval}`).join(' · ');
  const sortOpts = `<option value="name">Name</option><option value="mood">Mood (unhappiest first)</option>${open.map((j) => `<option value="job:${esc(j)}">Best for ${esc(c.jobs[j]?.name ?? j)}</option>`).join('')}`;
  box.innerHTML = `<div class="win"><div class="head"><h2>The Hut: your people (${rows.length})</h2><span>Sort <select data-hut-sort>${sortOpts.replace(`value="${esc(H.sort)}"`, `value="${esc(H.sort)}" selected`)}</select> <button data-hut-close>Close</button></div>
    <div class="facs">${facs.join('')}</div>
    <div class="muted" style="padding:0 6px">Village laws (each can change again after ${c.laws.cooldownDays} days). What the factions think of your laws: ${moods}</div>
    <div class="facs laws">${lawCards}</div>
    <div class="list"><table><tr><th>Person</th><th>Job (pick to place them)</th><th>Best skills</th><th>Traits</th><th>Faction</th><th>Mood</th></tr>${body}</table></div>
    <div class="muted" style="padding:4px 6px">People you place by hand (green edge) stay in their job until you free them. Soldiers are managed in the Armoury.</div></div>`;
}

box.addEventListener('change', (e) => {
  const t = e.target as HTMLSelectElement;
  if (t.dataset.hutSort !== undefined) {
    H.sort = t.value;
    H.key = '';
  } else if (t.dataset.hutJob && S.welcome) {
    send({ type: 'AssignPerson', realmId: S.welcome.realmId, villagerId: Number(t.dataset.hutJob), job: t.value || null });
    H.key = '';
  }
  t.blur();
  const w = worldView();
  const realm = myRealm();
  if (w && realm) renderHut(w, realm);
});
box.addEventListener('click', (e) => {
  const t = e.target as HTMLElement;
  if (t === box || t.closest('[data-hut-close]')) return closeHut();
  const law = t.closest<HTMLElement>('[data-law]');
  if (law && S.welcome) {
    send({ type: 'SetLaw', realmId: S.welcome.realmId, law: law.dataset.law!, on: law.dataset.on === '1' });
    H.key = '';
    return;
  }
  const free = t.closest<HTMLElement>('[data-hut-free]');
  if (free && S.welcome) {
    const v = worldView()?.villagers.find((x) => x.id === Number(free.dataset.hutFree));
    if (v) send({ type: 'AssignPerson', realmId: S.welcome.realmId, villagerId: v.id, job: v.role, pin: false });
    toast('Freed: the sliders may move them again.');
    H.key = '';
  }
});
