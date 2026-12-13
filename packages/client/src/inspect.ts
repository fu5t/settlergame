// The inspector: a card over the map for whatever is selected.
//   A building: who works there, how good they are, what it is doing, damage.
//   The town hall (hut): the village ledger, where everyone is and what they do.
//   A person: name, age, gender, people, job, what they are doing, how they feel.
import type { Building, Realm, Snapshot, VillagerView } from '@game/shared';
import { FOLK_DEFAULTS, levelMaintenance, levelOutput, maxLevelOf, seasonMultiplier, villagerAge, type GameConfig, type World } from '@game/sim';

const esc = (s: unknown) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const pct = (n: number) => `${Math.round(n * 100)}%`;

export const DOING: Record<string, string> = {
  idle: 'standing around',
  toWork: 'walking to work',
  working: 'working',
  toStore: 'carrying goods to the store',
  toFetch: 'fetching materials from the store',
  toRest: 'going home to rest',
  resting: 'resting at home',
};

export const STATUS_TEXT: Record<string, string> = { working: 'Working', idle: 'Idle: nobody works here', noInput: 'Blocked: missing an ingredient', outputFull: 'Blocked: storage is full', waiting: 'Waiting for builders', construction: 'Under construction', ok: 'Fine (needs no workers)' };

function jobName(c: GameConfig, v: VillagerView): string {
  if (v.role && c.jobs[v.role]?.soldier) return 'Soldier';
  return v.role ? (c.jobs[v.role]?.name ?? v.role) : 'No job (idle pool)';
}

function ageOf(snap: Snapshot, c: GameConfig, v: VillagerView): number {
  return villagerAge({ tick: snap.tick, config: c } as unknown as World, v as never);
}

/** How a person feels about living here, and why (from what the village and they are going through). */
export function feelings(c: GameConfig, realm: Realm, v: VillagerView, housingFull: boolean): { score: number; label: string; why: string[] } {
  let score = 75 - realm.unrest * 0.5;
  const why: string[] = [];
  const add = (n: number, text: string) => {
    score += n;
    why.push(`${n > 0 ? '+' : ''}${n} ${text}`);
  };
  if (realm.daysWithoutFood > 0) add(-20, 'hungry: the stores are empty');
  if (v.sick) add(-15, 'sick');
  if (v.hp < 0.6) add(-12, 'wounded');
  if (v.striking) add(-10, 'on strike with the others');
  if (v.eff < 0.99) add(-6, 'still learning a new job');
  if (housingFull) add(-6, 'crowded homes');
  if (v.skill >= 60) add(8, 'good at their work');
  if (v.people !== realm.founders) add(-4, 'a newcomer among strangers');
  if ((v.energy ?? 1) < 0.25) add(-4, 'tired');
  const top = Object.entries(realm.unrestParts ?? {})
    .filter(([k, n]) => n > 4 && k !== 'base')
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([k]) => (c.unrest.labels[k] ?? k).toLowerCase());
  if (top.length) why.push(`the village grumbles about ${top.join(' and ')}`);
  score = Math.max(0, Math.min(100, Math.round(score)));
  const label = score >= 70 ? 'Happy here' : score >= 50 ? 'Content' : score >= 30 ? 'Uneasy' : 'Thinking of leaving';
  return { score, label, why };
}

export function personCard(snap: Snapshot, c: GameConfig, realm: Realm, v: VillagerView, housingFull: boolean): string {
  const kind = c.peoples.kinds[v.people];
  const sub = kind?.subraces[v.sub];
  const f = feelings(c, realm, v, housingFull);
  const work = snap.buildings.find((b) => b.id === v.bid);
  const doing = v.state === 'working' && work ? `working at the ${c.buildings[work.type]?.name ?? work.type}` : (DOING[v.state] ?? v.state);
  const health = v.sick ? '<span class="bad">sick</span>' : v.hp < 0.3 ? '<span class="bad">badly wounded</span>' : v.hp < 0.95 ? `wounded (${pct(v.hp)} health)` : 'healthy';
  return `<div class="ins-h"><canvas width="64" height="96" id="ins-pic"></canvas><div><b>${esc(v.name ?? 'Villager')}</b><div class="muted">${v.female ? 'Woman' : 'Man'}, ${ageOf(snap, c, v)} years old</div><div class="muted">${esc(sub?.name ?? '')} (${esc(kind?.name ?? v.people)})</div></div></div>
  <table>
    <tr><td>Job</td><td>${esc(jobName(c, v))}${v.role && v.role !== 'guard' ? ` <span class="muted">skill ${v.skill}/100</span>` : ''}</td></tr>
    <tr><td>Doing</td><td>${esc(doing)}${v.carrying ? ` <span class="muted">(carrying ${esc(c.resources[v.carrying]?.name.toLowerCase() ?? v.carrying)})</span>` : ''}</td></tr>
    <tr><td>Health</td><td>${health}${v.hasTool ? ' <span class="muted">· has a tool</span>' : ''}</td></tr>
    <tr><td>Work speed</td><td>${pct(v.eff * (1 + (c.workforce.proficiencyBonus * v.skill) / 100))} <span class="muted">(skill and retraining)</span></td></tr>
    <tr><td>Traits</td><td>${(v.traits ?? []).map((t) => `<span title="${esc(FOLK_DEFAULTS.traits[t]?.desc ?? '')}">${esc(FOLK_DEFAULTS.traits[t]?.name ?? t)}</span>`).join(', ') || '<span class="muted">none</span>'}</td></tr>
    <tr><td>Faction</td><td>${v.fac ? esc(FOLK_DEFAULTS.factions[v.fac]?.name ?? v.fac) : '<span class="muted">none yet</span>'}${v.pin ? ' <span class="muted">· placed by you</span>' : ''}</td></tr>
    <tr><td>Feels</td><td><b class="${f.score >= 50 ? 'good' : f.score >= 30 ? '' : 'bad'}">${f.label}</b> <span class="muted">${f.score}/100</span></td></tr>
  </table>
  <div class="muted small">${f.why.map((w) => esc(w)).join('<br>')}</div>`;
}

export function buildingCard(world: World, snap: Snapshot, c: GameConfig, realm: Realm, b: Building, upgrade: string): string {
  const def = c.buildings[b.type];
  if (!def) return '';
  const mine = b.realmId === realm.id;
  const owner = snap.realms.find((r) => r.id === b.realmId);
  const workers = snap.villagers.filter((v) => v.bid === b.id);
  let html = `<div class="ins-title"><b>${esc(def.name)}</b>${mine ? '' : ` <span class="muted">(${esc(owner?.name ?? '?')})</span>`}${def.output && def.workers ? ` <span class="muted">level ${b.level ?? 1}/${maxLevelOf(world, b.type)}</span>` : ''}</div><div class="muted small">${esc(def.desc)}</div>`;
  const status = b.damaged ? `<span class="bad">Damaged (${esc(b.damaged)}): builders must repair it</span>` : esc(STATUS_TEXT[b.status] ?? b.status);
  html += `<table><tr><td>Now</td><td>${status}${mine && b.statusReason && !b.damaged ? `<br><span class="muted">${esc(b.statusReason)}</span>` : ''}</td></tr>`;
  if (!b.built) html += `<tr><td>Building</td><td>${pct(b.workDone / Math.max(1, b.workNeeded))} done</td></tr>`;
  if (def.output && def.workers) {
    const s = seasonMultiplier(world, def.output.season);
    const inputs = Object.entries(def.inputs ?? {});
    const lv = levelOutput(world, b.level ?? 1);
    const extra = Object.entries(def.byproduct ?? {});
    html += `<tr><td>Makes</td><td>${Math.round(def.output.perDay * lv * 100) / 100} ${esc(c.resources[def.output.resource]?.name ?? def.output.resource)} per worker a day <span class="muted">(base ${def.output.perDay}; season x${Math.round(s * 100) / 100}${lv > 1 ? `, level ${b.level} +${Math.round((lv - 1) * 100)}%` : ''})</span>${extra.length ? `<br><span class="muted">plus ${extra.map(([r, n]) => `${n} ${esc(c.resources[r]?.name.toLowerCase() ?? r)}`).join(' + ')} for each one</span>` : ''}${inputs.length ? `<br><span class="muted">uses ${inputs.map(([r, n]) => `${n} ${esc(c.resources[r]?.name.toLowerCase() ?? r)}`).join(' + ')} for each one</span>` : ''}</td></tr>`;
  }
  if (def.defence) html += `<tr><td>Defence</td><td>+${def.defence} against raids nearby</td></tr>`;
  const store = Object.entries(def.storage ?? {}).filter(([, n]) => n);
  if (store.length) html += `<tr><td>Storage</td><td>${store.map(([k, n]) => `+${n} ${k}`).join(', ')}</td></tr>`;
  const upkeep = (def.upkeep ?? 0) + levelMaintenance(world, b.level ?? 1);
  if (upkeep) html += `<tr><td>Upkeep</td><td>${Math.round(upkeep * 100) / 100} coin a day${(b.level ?? 1) > 1 ? ` <span class="muted">(level ${b.level} maintenance ${levelMaintenance(world, b.level ?? 1)})</span>` : ''}</td></tr>`;
  html += '</table>';
  if (def.workers) {
    html += `<div class="ins-sub">Workers ${workers.length}/${def.workers}</div>`;
    html += workers.length
      ? `<table class="ppl">${workers.map((v) => `<tr data-person="${v.id}"><td>${esc(v.name ?? 'Villager')}</td><td class="muted">skill ${v.skill}${v.eff < 0.99 ? `, retraining ${pct(v.eff)}` : ''}</td><td class="muted">${esc(DOING[v.state] ?? v.state)}</td></tr>`).join('')}</table>`
      : `<div class="muted small">Nobody works here. Add people to the ${esc(c.jobs[def.job ?? '']?.name ?? 'right')} job in the People tab.</div>`;
  }
  if (upgrade) html += `<div style="margin-top:6px">${upgrade}</div>`;
  return html;
}

/** The town hall's ledger: everyone in the village, where they are and what they do. */
export function ledgerCard(snap: Snapshot, c: GameConfig, realm: Realm, people: VillagerView[], housing: number, sortBy: string): string {
  const byJob: Record<string, number> = {};
  const byState: Record<string, number> = {};
  for (const v of people) {
    const j = jobName(c, v);
    byJob[j] = (byJob[j] ?? 0) + 1;
    byState[v.state] = (byState[v.state] ?? 0) + 1;
  }
  const sick = people.filter((v) => v.sick).length;
  const hurt = people.filter((v) => v.hp < 0.6).length;
  const list = [...people].sort((a, b) => (sortBy === 'job' ? jobName(c, a).localeCompare(jobName(c, b)) : sortBy === 'age' ? (a.born ?? 0) - (b.born ?? 0) : sortBy === 'doing' ? a.state.localeCompare(b.state) : (a.name ?? '').localeCompare(b.name ?? '')));
  const built = snap.buildings.filter((b) => b.realmId === realm.id);
  const problems = built.filter((b) => b.damaged || b.status === 'noInput' || b.status === 'outputFull' || b.status === 'idle');
  return `<div class="ins-title"><b>${esc(realm.name)}: the village ledger</b></div>
  <table>
    <tr><td>People</td><td>${people.length} <span class="muted">(homes for ${housing})</span>${sick ? `, <span class="bad">${sick} sick</span>` : ''}${hurt ? `, ${hurt} wounded` : ''}</td></tr>
    <tr><td>Jobs</td><td>${Object.entries(byJob).sort((a, b) => b[1] - a[1]).map(([j, n]) => `${esc(j)} ${n}`).join(', ')}</td></tr>
    <tr><td>Right now</td><td>${Object.entries(byState).sort((a, b) => b[1] - a[1]).map(([s, n]) => `${n} ${esc(DOING[s] ?? s)}`).join(', ')}</td></tr>
    <tr><td>Buildings</td><td>${built.filter((b) => b.built).length} standing, ${built.filter((b) => !b.built && !b.damaged).length} being built${problems.length ? `, <span class="bad">${problems.length} with a problem</span>` : ''}</td></tr>
    <tr><td>Unrest</td><td>${Math.round(realm.unrest)}/100</td></tr>
  </table>
  ${problems.length ? `<div class="ins-sub">Needs attention</div>${problems.slice(0, 6).map((b) => `<div class="small" data-goto-b="${b.id}">${esc(c.buildings[b.type]?.name ?? b.type)}: <span class="muted">${esc(b.damaged ? 'damaged' : (STATUS_TEXT[b.status] ?? b.status))}</span></div>`).join('')}` : ''}
  <div class="ins-sub">Everyone <span class="muted small">sort: ${['name', 'job', 'age', 'doing'].map((k) => `<a data-sort="${k}" class="${k === sortBy ? 'on' : ''}">${k}</a>`).join(' ')}</span></div>
  <div class="ledger"><table class="ppl">${list.map((v) => `<tr data-person="${v.id}"><td><b>${esc(v.name ?? 'Villager')}</b> <span class="muted">${ageOf(snap, c, v)}</span><br><span class="small">${esc(jobName(c, v))}</span> <span class="muted small">${esc(DOING[v.state] ?? v.state)}${v.sick ? ' (sick)' : ''}</span></td></tr>`).join('')}</table></div>`;
}
