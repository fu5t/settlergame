// People tab: village leader card, workforce (jobs), villagers list, policies.
import { AUTO_FILL, ageOf, familyOf, type GrandConfig, groupOfJob, lockDaysLeft, moveCost, nextFromIdle, type World } from '@game/sim';
import { drawPortrait } from '../hub';
import { type Headcounts, type Realm } from '@game/shared';
import { applyStep, costText as retrainText, openJobs, peopleTraits } from '../ui';
import { S } from './state';
import { grandView, myRealm, send, toggleMap, worldView } from '../main';
import { $, jobsNow, openGroups } from './core';
import { escapeHtml, toast, updateHud } from './hud';
import { openTab } from './tabs';

// ---- People tab ----
// ---- The village leader (People tab): portrait, and a card with family and values ----
let leaderKey = '';
export function renderLeader(): void {
  const gw = grandView.world;
  const me = grandView.me();
  const el = $('leader');
  if (!gw || !me) {
    el.innerHTML = '';
    leaderKey = '';
    return;
  }
  const g = gw.config as GrandConfig;
  const key = `${me.id}|${me.rank}|${ageOf(gw, me)}|${Math.floor(me.prestige)}|${Math.floor(me.favour)}`;
  if (key === leaderKey) return;
  leaderKey = key;
  el.innerHTML = `<button id="leader-open" class="leader" title="Your leader: family, skills and values"><canvas width="64" height="96" id="leader-pic"></canvas><span><b>${escapeHtml(me.name)} ${escapeHtml(me.dynasty)}</b><br>${escapeHtml(g.ranks[me.rank]?.name ?? me.rank)}, age ${ageOf(gw, me)}<br><span class="muted small">${escapeHtml(g.peoples.kinds[me.race]?.subraces[me.sub]?.name ?? '')} (${escapeHtml(g.peoples.kinds[me.race]?.name ?? me.race)}). Click for family and values.</span></span></button>`;
  paintPerson($<HTMLCanvasElement>('leader-pic'), me.race, me.sub);
}
export function paintPerson(canvas: HTMLCanvasElement, race: string, sub: string): void {
  const k = S.config!.peoples.kinds[race] ?? Object.values(S.config!.peoples.kinds)[0]!;
  const sd = k.subraces[sub] ?? Object.values(k.subraces)[0]!;
  drawPortrait(canvas, k.look, sd.dress, sd.skin, sd.hair);
}
function showLeader(): void {
  const gw = grandView.world;
  const me = grandView.me();
  if (!gw || !me) return;
  const g = gw.config as GrandConfig;
  const skill = (n: number) => '●'.repeat(n) + '○'.repeat(Math.max(0, 6 - n));
  const fam = familyOf(gw, me);
  const nation = me.nation !== null ? gw.nations[me.nation] : undefined;
  const m = $('modal');
  m.innerHTML = `<div class="box wide"><div class="leader-top"><canvas width="64" height="96" id="leader-big"></canvas><div><b style="font-size:15px">${escapeHtml(me.name)} ${escapeHtml(me.dynasty)}</b><div>${escapeHtml(g.ranks[me.rank]?.name ?? me.rank)} of ${escapeHtml(me.village?.name ?? 'no village')}${nation ? `, in ${escapeHtml(nation.name)}` : ''}</div><div class="muted">Age ${ageOf(gw, me)}. ${escapeHtml(g.peoples.kinds[me.race]?.subraces[me.sub]?.name ?? '')} (${escapeHtml(g.peoples.kinds[me.race]?.name ?? me.race)}).</div><div class="muted small">Gold ${Math.floor(me.gold)}, prestige ${Math.floor(me.prestige)}, favour with the crown ${Math.floor(me.favour)}.</div></div></div>
  <div><h3>Skills</h3><div class="small">Rule ${skill(me.adm)} <span class="muted">running lands and taxes</span><br>Talk ${skill(me.dip)} <span class="muted">dealing with other rulers</span><br>War ${skill(me.mil)} <span class="muted">leading men in battle</span><br>Magic ${skill(me.mag)} <span class="muted">the arcane arts</span></div></div>
  <div><h3>Values</h3><div class="small"><b>${escapeHtml(g.ambitions[me.ambition]?.name ?? me.ambition)}:</b> ${escapeHtml(g.ambitions[me.ambition]?.desc ?? '')}${me.traits.map((t) => `<br><b>${escapeHtml(g.traits[t]?.name ?? t)}:</b> ${escapeHtml(g.traits[t]?.desc ?? '')}`).join('')}</div></div>
  <div><h3>Children: house ${escapeHtml(me.dynasty)}</h3>${fam.length ? fam.map((f) => `<div class="fam"><canvas width="64" height="96" data-fam="${f.id}"></canvas><span><b>${escapeHtml(f.name)}</b>, age ${ageOf(gw, f)}<br><span class="muted small">${f.rank === 'heir' ? (ageOf(gw, f) < 16 ? 'child' : 'grown, at home') : escapeHtml(g.ranks[f.rank]?.name ?? f.rank)}. ${f.traits.map((t) => escapeHtml(g.traits[t]?.name ?? t)).join(', ')}</span></span></div>`).join('') : '<div class="muted small">No living children.</div>'}</div>
  <div class="btns"><button id="close-menu" class="on">Close</button></div></div>`;
  m.classList.remove('hidden');
  paintPerson($<HTMLCanvasElement>('leader-big'), me.race, me.sub);
  for (const c of m.querySelectorAll<HTMLCanvasElement>('canvas[data-fam]')) {
    const f = gw.characters.find((x) => x.id === Number(c.dataset.fam));
    if (f) paintPerson(c, f.race, f.sub);
  }
  $('close-menu').onclick = () => m.classList.add('hidden');
}
$('leader').addEventListener('click', (e) => {
  if ((e.target as HTMLElement).closest('#leader-open')) showLeader();
});
export function renderPeople(world: World, realm: Realm) {
  const c = S.config!;
  const people = S.snap!.villagers.filter((v) => v.realmId === realm.id);
  const groups = openJobs(c, realm.unlocked);
  const jobs = jobsNow(realm);
  const day = Math.floor(S.snap!.tick / c.time.ticksPerDay);
  const idle = people.filter((v) => v.role === null).length;
  const key = `${JSON.stringify(jobs)}|${idle}|${people.length}|${Math.round(realm.familiarity * 100)}|${people.map((v) => v.people[0]).join('')}|${realm.unlocked.length}|${day}|${[...openGroups].join(',')}|${realm.workforce.autoAssign}|${people.map((v) => `${v.role}${v.job}${v.skill}${v.eff}`).join('')}`;
  if (key === S.peopleKey) return;
  S.peopleKey = key;
  const total = (g: string) => (c.workforce.groups[g]?.jobs ?? []).reduce((s, j) => s + (jobs[j] ?? 0), 0);
  const plusTitle = (job: string | undefined, g: string) => {
    const target = job ?? groups.find((x) => x.group === g)!.jobs.slice().sort((a, b) => (jobs[b] ?? 0) - (jobs[a] ?? 0))[0]!;
    const who = nextFromIdle(world, realm, target);
    const name = c.jobs[target]?.name ?? target;
    if (!who) return job ? `No one is idle: takes one person from the biggest other ${c.workforce.groups[g]!.name} job (${retrainText(moveCost(world, realm, g, g), true)}).` : 'Nobody is idle: press − on another group first.';
    if (!who.prevRole || who.prevRole === target) return `+1 ${name} from the idle pool: ${who.prevRole ? 'back to their old job, ' : ''}no retraining needed.`;
    const from = groupOfJob(c, who.prevRole)!;
    const cost = moveCost(world, realm, from, g);
    const locked = from !== g && lockDaysLeft(world, realm, from) > 0 ? ` ${c.workforce.groups[from]!.name} is still locked for ${lockDaysLeft(world, realm, from)} days, so this costs extra.` : '';
    return `+1 ${name} from the idle pool (used to be ${c.jobs[who.prevRole]?.name ?? who.prevRole}): ${retrainText(cost, from === g)}.${locked}`;
  };
  const minusTitle = (name: string, g: string) => `−1 ${name}: the least skilled one goes to the idle pool (no cost now). Giving them another job later costs retraining.${lockDaysLeft(world, realm, g) > 0 ? '' : ` This locks ${c.workforce.groups[g]!.name} for ${c.workforce.lockDays} days.`}`;
  const rows = groups
    .filter(({ group }) => group !== 'security')
    .map(({ group, jobs: open }) => {
      const def = c.workforce.groups[group]!;
      const members = people.filter((v) => v.role && groupOfJob(c, v.role) === group);
      const avg = members.length ? Math.round(members.reduce((s, v) => s + v.skill, 0) / members.length) : 0;
      const training = members.filter((v) => v.eff < 1).length;
      const lock = lockDaysLeft(world, realm, group);
      const jobRows = open
        .map((j) => {
          const n = jobs[j] ?? 0;
          const atWork = people.filter((v) => v.role === j && v.job === j).length;
          const stuckHere = workforceProblems(world, realm).stuck[j] ?? 0;
          const name = c.jobs[j]?.name ?? j;
          return `<div class="job" title="${escapeHtml(c.jobs[j]?.help ?? '')}"><span>${name} <span class="muted small">${j === 'guard' ? '' : `${atWork} at work`}</span>${stuckHere ? ` <span class="bad small" title="These people have the job but no free workplace: build one, or move them.">${stuckHere} with nowhere to work</span>` : ''}</span><button class="step" data-step="-1" data-g="${group}" data-j="${j}" title="${escapeHtml(minusTitle(name, group))}">−</button><span class="n">${n}</span><button class="step" data-step="1" data-g="${group}" data-j="${j}" title="${escapeHtml(plusTitle(j, group))}">+</button></div>`;
        })
        .join('');
      const lockText = lock > 0 ? `<span class="lock" title="Changed recently: moving people out of ${def.name} costs extra for ${lock} more days.">🔒 ${lock}d</span>` : '<span title="Not locked: moves cost the normal amount.">unlocked</span>';
      const speed = Math.round((avg / 100) * c.workforce.proficiencyBonus * 100);
      return (
        `<div class="grp${openGroups.has(group) ? ' open' : ''}">` +
        `<div class="row"><span class="name">${def.name} <button class="toggle" data-toggle="${group}" title="Show the jobs in this group">${openGroups.has(group) ? '▾' : '▸'}</button></span><button class="step" data-step="-1" data-g="${group}" title="${escapeHtml(minusTitle(def.name, group))}">−</button><span class="n">${total(group)}</span><button class="step" data-step="1" data-g="${group}" title="${escapeHtml(plusTitle(undefined, group))}">+</button></div>` +
        `<div class="meta"><span title="Average skill in this group (0 to 100; at 100 they work 25% faster). Grows by 1 every 3 days of work.">skill ${avg}/100 <span class="${speed ? 'up' : 'muted'}">(+${speed}% speed)</span></span>${training ? `<span title="People still retraining after a move: they work slower for a while.">${training} retraining</span>` : ''}${lockText}</div>` +
        `<div class="jobs">${jobRows}</div></div>`
      );
    })
    .join('');
  const auto = realm.workforce.autoAssign;
  const mix = new Map<string, number>();
  for (const v of people) mix.set(v.people, (mix.get(v.people) ?? 0) + 1);
  const mixHtml = [...mix.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([id, n]) => `<span class="chip" title="${escapeHtml(peopleTraits(c, id))}">${n} ${c.peoples.kinds[id]?.name ?? id}</span>`)
    .join(' ');
  const strangers = realm.unrestParts.strangers ?? 0;
  $('people').innerHTML =
    `<div class="peoples" style="margin-bottom:8px"><div><b>Peoples</b> ${mixHtml}</div>` +
    (mix.size > 1
      ? `<div class="small muted" title="A mixed village learns from every people in it, but strangers grumble until they get used to each other (familiarity grows every day).">Getting used to each other: ${Math.round(realm.familiarity * 100)}%${strangers >= 0.5 ? ` · unrest +${strangers.toFixed(0)} from strangers` : ''}</div>`
      : `<div class="small muted" title="A village of one people learns a little faster (close-knit). Migrant bands of other peoples sometimes ask to join: they bring their own strengths.">One people: close-knit, learns a little faster.</div>`) +
    `</div>` +
    problemsHtml(world, realm) +
    `<div style="margin-bottom:8px">Idle pool: <b class="${idle ? 'bad' : ''}">${idle}</b> <span class="muted small">${idle ? 'doing nothing: press + on a job, or use the button above' : 'everyone has a job'}</span>${idle && Object.keys(freeSlots(realm, jobsNow(realm))).length ? ` <button id="fill-empty" title="Idle people go to empty workplaces (most free slots first), the rest to Farming. Choose auto-fill below to keep doing this on its own.">Fill empty workplaces</button>` : ''}</div>` +
    `<details class="small" style="margin-bottom:8px"><summary>How jobs, skill and tools work</summary><div class="muted">` +
    `<p><b>Jobs:</b> every villager has one job. Press + on a job to give it one more person (from the idle pool first), − to send one back to the idle pool. Workshop jobs (Milling, Sawing, Smithing...) need their building: without a Mill, a miller has nothing to do. Farming, Wood, Stone, Fishing and Herbs work by hand when no building is free.</p>` +
    `<p><b>Skill (0 to 100):</b> each of the four groups gets better with practice, +1 every ${Math.round(1 / c.workforce.proficiencyPerDay)} days of work. At 100 they work ${Math.round(c.workforce.proficiencyBonus * 100)}% faster. Moving someone to another group keeps only ${Math.round(c.workforce.switchKeep * 100)}% of their skill and they work at half speed for ${c.workforce.switchDays} days while they learn. Moving inside a group (Farming to Wood) is cheap.</p>` +
    `<p><b>🔒 Lock:</b> after you change a group it is locked for ${c.workforce.lockDays} days. You can still move people, it just costs more. Plan changes, don't shuffle every day.</p>` +
    `<p><b>Tools:</b> a worker with tools works ${Math.round((c.tools.bonus - 1) * 100)}% faster. Tools are handed out from the store automatically and wear out after ${c.tools.lifeWorkDays} working days. Make more at a Smithy (Mine → Smelter → Smithy: ore and wood become metal, metal and wood become tools) or buy them at a Market.</p>` +
    `</div></details>` +
    rows +
    `<label class="small" title="Where newborns and newcomers go. Auto-fill also puts idle people into empty workplaces every day, in any group.">New villagers join: <select id="autoassign">${[`<option value=""${auto === null ? ' selected' : ''}>the idle pool</option>`, `<option value="${AUTO_FILL}"${auto === AUTO_FILL ? ' selected' : ''}>empty workplaces anywhere (auto-fill)</option>`, ...groups.map((g) => `<option value="${g.group}"${auto === g.group ? ' selected' : ''}>${c.workforce.groups[g.group]!.name}</option>`)].join('')}</select></label>` +
    `${openJobs(c, realm.unlocked).some((g) => g.group === 'security') ? `<div class="muted small" style="margin-top:6px">Soldiers: ${jobsNow(realm).guard ?? 0}, raised in the Soldiers tab.</div>` : '<div class="muted small" style="margin-top:6px">Soldiers open when you build a Watchtower (Defence).</div>'}`;
}
$('warn').addEventListener('click', () => {
  if ($('warn').dataset.go === 'people') openTab('people');
});
$('rank').addEventListener('click', () => toggleMap(true));
function peopleClick(e: Event) {
  const t = e.target as HTMLElement;
  if (t.closest('#fix-workforce, #fill-empty')) {
    const realm = myRealm();
    const world = worldView();
    if (realm && world) fixWorkforce(world, realm);
    return;
  }
  const toggle = t.closest<HTMLButtonElement>('button[data-toggle]');
  if (toggle) {
    const g = toggle.dataset.toggle!;
    if (openGroups.has(g)) openGroups.delete(g);
    else openGroups.add(g);
    S.peopleKey = '';
    updateHud();
    return;
  }
  const b = t.closest<HTMLButtonElement>('button[data-step]');
  const realm = myRealm();
  const world = worldView();
  if (!b || !realm || !world || !S.config) return;
  const group = b.dataset.g!;
  const job = b.dataset.j;
  const people = S.snap!.villagers.filter((v) => v.realmId === realm.id).length;
  const result = applyStep(S.config, jobsNow(realm), people, openJobs(S.config, realm.unlocked), job ? { group, job } : { group }, Number(b.dataset.step) as 1 | -1, workforceProblems(world, realm).stuck);
  if ('error' in result) return toast(result.error);
  // An early switch between groups asks first.
  const added = Object.keys(result.jobs).find((j) => (result.jobs[j] ?? 0) > (jobsNow(realm)[j] ?? 0));
  const who = added ? nextFromIdle(world, realm, added) : undefined;
  const from = who?.prevRole ? groupOfJob(S.config, who.prevRole) : null;
  const send = () => sendWorkforce(result.jobs);
  if (added && from && from !== group && lockDaysLeft(world, realm, from) > 0 && !S.skipConfirm) {
    const cost = moveCost(world, realm, from, group);
    return confirmModal(
      `Early switch: ${S.config.workforce.groups[from]!.name} was changed recently and stays locked for ${lockDaysLeft(world, realm, from)} more days. Moving this person to ${S.config.jobs[added]?.name ?? added} now: ${retrainText(cost, false)}. Waiting until the lock ends makes it cheaper.`,
      'Move them anyway',
      send,
    );
  }
  send();
}
$('people').addEventListener('click', peopleClick);
$('raise').addEventListener('click', peopleClick);
$('people').addEventListener('change', (e) => {
  const t = e.target as HTMLSelectElement;
  const realm = myRealm();
  if (t.id !== 'autoassign' || !realm) return;
  send({ type: 'SetWorkforce', realmId: realm.id, jobs: jobsNow(realm), autoAssign: t.value || null });
});
/** Idle people, people whose job has no workplace, and workers without tools. */
export function workforceProblems(world: World, realm: Realm): { idle: number; stuck: Record<string, number>; stuckTotal: number; noTools: number; workers: number } {
  const people = S.snap!.villagers.filter((v) => v.realmId === realm.id);
  // Structural, so it doesn't flicker: workshop jobs (no gathering by hand) beyond their built workplaces.
  void world;
  const jobs = jobsNow(realm);
  const cap: Record<string, number> = {};
  for (const b of S.snap!.buildings) {
    if (b.realmId !== realm.id || !b.built) continue;
    const def = S.config!.buildings[b.type];
    if (def?.job && def.workers) cap[def.job] = (cap[def.job] ?? 0) + def.workers;
  }
  const stuck: Record<string, number> = {};
  for (const [j, n] of Object.entries(jobs)) {
    const def = S.config!.jobs[j];
    if (!def || def.gather || def.soldier || j === 'build' || !n) continue;
    const over = n - (cap[j] ?? 0);
    if (over > 0) stuck[j] = over;
  }
  const workers = people.filter((v) => v.role && !S.config!.jobs[v.role]?.soldier);
  return {
    idle: people.filter((v) => v.role === null).length,
    stuck,
    stuckTotal: Object.values(stuck).reduce((s, n) => s + n, 0),
    noTools: workers.filter((v) => !v.hasTool).length,
    workers: workers.length,
  };
}
/** Free workplace slots per job: built workplaces minus the people already assigned to that job. */
function freeSlots(realm: Realm, jobs: Headcounts): Record<string, number> {
  const cap: Record<string, number> = {};
  for (const b of S.snap!.buildings) {
    if (b.realmId !== realm.id || !b.built) continue;
    const def = S.config!.buildings[b.type];
    if (def?.job && def.workers) cap[def.job] = (cap[def.job] ?? 0) + def.workers;
  }
  const out: Record<string, number> = {};
  for (const [j, n] of Object.entries(cap)) out[j] = Math.max(0, n - (jobs[j] ?? 0));
  return out;
}
function problemsHtml(world: World, realm: Realm): string {
  const p = workforceProblems(world, realm);
  const lines: string[] = [];
  if (p.idle) lines.push(`<b>${p.idle} ${p.idle === 1 ? 'person is' : 'people are'} idle</b>: they eat but don't work.`);
  for (const [j, n] of Object.entries(p.stuck)) {
    const where = Object.values(S.config!.buildings).find((b) => b.job === j)?.name;
    lines.push(`<b>${n} ${S.config!.jobs[j]?.name ?? j}</b> ${n === 1 ? 'has' : 'have'} nowhere to work${where ? `: build a ${where} or move them` : ''}.`);
  }
  if (p.noTools && (realm.stock.tools ?? 0) < 1) lines.push(`${p.noTools} of ${p.workers} workers have no tools (they work slower). See "How jobs, skill and tools work" below.`);
  if (!lines.length) return '';
  const fixable = p.idle + p.stuckTotal > 0;
  return `<div class="den" style="margin-bottom:8px"><b class="bad">Needs your attention</b><div class="rows">${lines.join('<br>')}</div>${fixable ? `<button id="fix-workforce" title="Idle people and workers with nowhere to work go to free workplaces first, the rest to Farming. You can change it after.">Put everyone to work</button>` : ''}</div>`;
}
/** One click: idle people and stuck workers go where there are free workplaces, the rest to farming. */
function fixWorkforce(world: World, realm: Realm) {
  const probs = workforceProblems(world, realm);
  const jobs: Headcounts = { ...jobsNow(realm) };
  let spare = probs.idle;
  for (const [j, n] of Object.entries(probs.stuck)) {
    jobs[j] = Math.max(0, (jobs[j] ?? 0) - n);
    spare += n;
  }
  const open = new Set(openJobs(S.config!, realm.unlocked).flatMap((g) => g.jobs));
  const free = freeSlots(realm, jobs);
  for (const [j, n] of Object.entries(free).sort((a, b) => b[1] - a[1])) {
    if (!open.has(j) || S.config!.jobs[j]?.soldier) continue;
    const take = Math.min(n, spare);
    jobs[j] = (jobs[j] ?? 0) + take;
    spare -= take;
  }
  if (spare > 0) jobs.food = (jobs.food ?? 0) + spare;
  sendWorkforce(jobs);
  toast('Done: everyone has somewhere to work.');
}
function sendWorkforce(jobs: Headcounts) {
  const realm = myRealm();
  if (!realm) return;
  // Show it straight away; the next update from the server confirms it.
  S.pendingJobs = { jobs, at: performance.now() };
  S.peopleKey = '';
  send({ type: 'SetWorkforce', realmId: realm.id, jobs });
  updateHud();
}
function confirmModal(text: string, yes: string, onYes: () => void) {
  const m = $('modal');
  m.innerHTML = `<div class="box"><div>${escapeHtml(text)}</div><label class="small"><input type="checkbox" id="modal-skip"> Don't ask again this session</label><div class="btns"><button id="modal-no">Cancel</button><button id="modal-yes" class="on">${escapeHtml(yes)}</button></div></div>`;
  m.classList.remove('hidden');
  $('modal-no').onclick = () => m.classList.add('hidden');
  $('modal-yes').onclick = () => {
    S.skipConfirm = ($('modal-skip') as HTMLInputElement).checked;
    m.classList.add('hidden');
    onYes();
  };
}
export function renderActivity(realm: Realm) {
  const people = S.snap!.villagers.filter((v) => v.realmId === realm.id);
  const counts = { working: 0, walking: 0, carrying: 0, resting: 0, idle: 0, sick: 0, striking: 0, soldiers: 0 };
  for (const v of people) {
    if (v.role === 'guard') counts.soldiers++;
    else if (v.sick) counts.sick++;
    else if (v.striking) counts.striking++;
    else if (v.state === 'working') counts.working++;
    else if (v.state === 'toStore' || v.state === 'toFetch') counts.carrying++;
    else if (v.state === 'resting' || v.state === 'toRest') counts.resting++;
    else if (v.state === 'toWork') counts.walking++;
    else counts.idle++;
  }
  const sites = S.snap!.buildings.filter((b) => b.realmId === realm.id && !b.built).length;
  $('activity').innerHTML =
    `${counts.working} working, ${counts.walking} walking to work, ${counts.carrying} carrying goods home, ${counts.resting} resting, ${counts.idle} standing around${counts.soldiers ? `, ${counts.soldiers} soldiers` : ''}${counts.sick ? `, <span class="down">${counts.sick} sick</span>` : ''}${counts.striking ? `, <span class="down">${counts.striking} on strike</span>` : ''}.` +
    `<br><span class="muted">${sites ? `${sites} building site(s) waiting for builders.` : 'Nothing under construction.'} Births so far: ${realm.births}. Deaths: ${realm.deaths}.</span>`;
}
// ---- Policies (People tab) ----
const POLICY_INFO = {
  tax: { name: 'Tax rate', fx: (i: number) => `${S.config!.policy.tax.coinPerVillager[i]} coin per person a day, unrest ${signed(S.config!.policy.tax.unrest[i]!)}` },
  rations: { name: 'Rations', fx: (i: number) => `people eat ${Math.round(S.config!.policy.rations.eat[i]! * 100)}%, unrest ${signed(S.config!.policy.rations.unrest[i]!)}, sickness x${S.config!.policy.rations.sickness[i]}` },
  workHours: { name: 'Work hours', fx: (i: number) => `work ${Math.round(S.config!.policy.workHours.output[i]! * 100)}%, unrest ${signed(S.config!.policy.workHours.unrest[i]!)}, sickness x${S.config!.policy.workHours.sickness[i]}` },
} as const;
type PolicyKey = keyof typeof POLICY_INFO;
const signed = (n: number) => (n > 0 ? `+${n}` : String(n));
let policyDirty = 0;
export function policyControls() {
  const el = $('policy');
  el.innerHTML = (Object.keys(POLICY_INFO) as PolicyKey[])
    .map((k) => `<label title="${POLICY_INFO[k].name}: drag to change. Effects show below."><span>${POLICY_INFO[k].name}</span><input id="pol-${k}" type="range" min="0" max="${S.config!.policy.levels.length - 1}" step="1"><span class="lv" id="pol-l-${k}"></span></label><div class="fx" id="pol-f-${k}"></div>`)
    .join('');
  el.addEventListener('input', () => {
    policyDirty = performance.now();
    const policy = { tax: 0, rations: 0, workHours: 0 };
    for (const k of Object.keys(POLICY_INFO) as PolicyKey[]) policy[k] = Number(($(`pol-${k}`) as HTMLInputElement).value);
    showPolicy(policy);
    send({ type: 'SetPolicy', realmId: S.welcome!.realmId, policy });
  });
}
function showPolicy(policy: Realm['policy']) {
  for (const k of Object.keys(POLICY_INFO) as PolicyKey[]) {
    $(`pol-l-${k}`).textContent = S.config!.policy.levels[policy[k]] ?? '';
    $(`pol-f-${k}`).textContent = POLICY_INFO[k].fx(policy[k]);
  }
}
export function renderPolicy(realm: Realm) {
  if (!document.getElementById('pol-tax') || performance.now() - policyDirty < 1500) return;
  for (const k of Object.keys(POLICY_INFO) as PolicyKey[]) {
    const input = $(`pol-${k}`) as HTMLInputElement;
    if (document.activeElement !== input) input.value = String(realm.policy[k]);
  }
  showPolicy(realm.policy);
}
