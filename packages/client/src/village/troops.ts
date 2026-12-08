// Troops: designs, gear, ranks, forge (shown in the Security tab).
import { type Realm, type Snapshot, type Squad } from '@game/shared';
import { costLabel, equipPlan, forgeCost, gearProblem, kitOf, promoteCost, rankOf, readyToPromote, soldierDefence, soldierEdge, type World } from '@game/sim';
import { S } from './state';
import { send, worldView } from '../main';
import { escapeHtml, updateHud } from './hud';
import { $ } from './core';

// ---- Troops: designs, gear, ranks, forge ----
export const sq_stock = (realm: Realm) => ['metal', 'wood', 'planks', 'hide', 'tools', 'coin'].map((r) => Math.floor(realm.stock[r] ?? 0)).join(',');
const SLOT_NAMES = { weapon: 'Weapon', armour: 'Armour', shield: 'Shield' } as const;
function gearName(id: string): string {
  return id ? (S.config!.troops.gear[id]?.name ?? id) : 'none';
}
function gearTip(id: string): string {
  const g = S.config!.troops.gear[id];
  if (!g) return '';
  const bits = [g.attack ? `+${Math.round(g.attack * 100)}% attack` : '', g.defence ? `${Math.round(g.defence * 100)}% fewer wounds` : '', g.ranged ? 'strikes from a distance' : '', Object.keys(g.cost).length ? `costs ${costLabel(worldView()!, g.cost)} each` : 'free', g.needs ? `needs a ${S.config!.buildings[g.needs]?.name ?? g.needs}` : ''].filter(Boolean);
  return `${g.name}: ${g.desc} ${bits.join(', ')}.`;
}
export function squadTroops(world: World, realm: Realm, sq: Squad, members: Snapshot['villagers']): string {
  const c = S.config!;
  const designs = realm.troopDesigns ?? [];
  const pick = `<select data-assign="${sq.id}" title="Which kind of soldier this squad is.">${designs.map((d) => `<option value="${d.id}"${d.id === sq.design ? ' selected' : ''}>${escapeHtml(d.name)}</option>`).join('')}</select>`;
  const plan = equipPlan(world, realm, sq);
  const equip = plan.problem
    ? `<span class="muted small">${escapeHtml(plan.problem)}</span>`
    : plan.changes === 0
      ? '<span class="muted small">All carry their gear.</span>'
      : `<button data-equip="${sq.id}" title="Hand out the design's gear. Spare gear in the armoury is used first; old gear goes back to the armoury.">Equip (${escapeHtml(costLabel(world, plan.cost))})</button>`;
  const ready = members.filter((v) => readyToPromote(world, v as never));
  const promote = ready.length ? `<button data-promote="${sq.id}" title="Soldiers with enough experience rise a rank: stronger in every fight.">Promote ${ready.length} (${promoteCost(world, ready as never)} coin)</button>` : '';
  const rows = members
    .map((v) => {
      const r = rankOf(v as never);
      const next = c.troops.ranks[r + 1];
      const xp = v.xp ?? 0;
      const prev = c.troops.ranks[r]!.xp;
      const pct = next ? Math.min(100, Math.round(((xp - prev) / (next.xp - prev)) * 100)) : 100;
      const k = kitOf(v as never);
      const kit = [k.weapon, k.armour, k.shield].filter((g) => g && g !== 'club').map(gearName).join(', ') || 'club only';
      const power = Math.round(soldierEdge(world, v as never) * 100);
      const def = Math.round(soldierDefence(world, v as never) * 100);
      return `<div class="trooper" title="${escapeHtml(`${v.name ?? 'Soldier'}: ${c.troops.ranks[r]!.name}, ${Math.floor(xp)} experience${next ? ` (${next.name} at ${next.xp})` : ''}. Power ${power}% from rank and gear, ${def}% fewer wounds.`)}"><span>${'★'.repeat(r)}${'☆'.repeat(Math.max(0, c.troops.ranks.length - 1 - r))} ${escapeHtml(v.name?.split(' ')[0] ?? 'Soldier')}</span><span class="muted">${escapeHtml(kit)}</span><span class="xpbar"><i style="width:${pct}%"></i></span></div>`;
    })
    .join('');
  return `<div class="trooprow">Design ${pick} ${equip} ${promote}</div><div class="troopers">${rows}</div>`;
}
export function troopsPanel(world: World, realm: Realm): string {
  const c = S.config!;
  const designs = realm.troopDesigns ?? [];
  const slotSelect = (slot: 'weapon' | 'armour' | 'shield', value: string) => {
    const opts = Object.entries(c.troops.gear).filter(([, g]) => g.slot === slot);
    const none = slot === 'weapon' ? '' : `<option value=""${value === '' ? ' selected' : ''}>none</option>`;
    return `<label>${SLOT_NAMES[slot]} <select data-slot="${slot}">${none}${opts.map(([id, g]) => `<option value="${id}"${id === value ? ' selected' : ''}${gearProblem(world, realm, id, slot) ? ' class="muted"' : ''} title="${escapeHtml(gearTip(id))}">${g.name}${gearProblem(world, realm, id, slot) ? ' (locked)' : ''}</option>`).join('')}</select></label>`;
  };
  const list = designs
    .map((d) => {
      if (S.editingDesign === d.id) {
        return `<div class="design editing" data-design="${d.id}"><input data-dname value="${escapeHtml(d.name)}" maxlength="24"> ${slotSelect('weapon', d.weapon)} ${slotSelect('armour', d.armour)} ${slotSelect('shield', d.shield)} <button data-dsave="${d.id}">Save</button> <button data-dcancel>Cancel</button> <button data-ddelete="${d.id}" title="Squads using it keep their gear but have no design.">Delete</button></div>`;
      }
      const used = realm.squads.filter((s) => s.design === d.id).length;
      const locked = (['weapon', 'armour', 'shield'] as const).map((s) => gearProblem(world, realm, d[s], s)).find(Boolean);
      return `<div class="design" data-design="${d.id}"><b>${escapeHtml(d.name)}</b> <span class="muted">${[d.weapon, d.armour, d.shield].filter(Boolean).map((g) => `<span title="${escapeHtml(gearTip(g))}">${gearName(g)}</span>`).join(', ')}</span>${used ? ` <span class="muted small">· ${used} squad${used === 1 ? '' : 's'}</span>` : ''}${locked ? ` <span class="bad small">${escapeHtml(locked)}</span>` : ''} <button data-dedit="${d.id}">Edit</button></div>`;
    })
    .join('');
  const add =
    S.editingDesign === 'new'
      ? `<div class="design editing" data-design="new"><input data-dname placeholder="Name, e.g. Shield wall" maxlength="24"> ${slotSelect('weapon', 'spear')} ${slotSelect('armour', 'padded')} ${slotSelect('shield', '')} <button data-dsave="new">Add</button> <button data-dcancel>Cancel</button></div>`
      : designs.length < c.troops.maxDesigns
        ? '<button data-dnew>New design</button>'
        : '';
  const armoury = Object.entries(realm.armoury ?? {}).filter(([, n]) => n > 0).map(([g, n]) => `${n} ${gearName(g).toLowerCase()}`).join(', ');
  const forge = Object.entries(c.troops.gear)
    .filter(([id]) => id !== 'club')
    .map(([id, g]) => {
      const lvl = realm.forge?.[id] ?? 0;
      const locked = gearProblem(world, realm, id, g.slot);
      const max = lvl >= c.troops.forgeLevels;
      return `<div class="forge"><span title="${escapeHtml(gearTip(id))}">${g.name} ${'▮'.repeat(lvl)}${'▯'.repeat(c.troops.forgeLevels - lvl)}</span>${locked ? `<span class="muted small">${escapeHtml(locked)}</span>` : max ? '<span class="muted small">best it gets</span>' : `<button data-forge="${id}" title="+${Math.round(c.troops.forgeBonus * 100)}% for every soldier carrying it. Needs a Smithy.">Improve (${escapeHtml(costLabel(world, forgeCost(world, realm, id)))})</button>`}</div>`;
    })
    .join('');
  const ranks = c.troops.ranks.map((r, i) => `${'★'.repeat(i) || '–'} ${r.name}${i ? ` (${r.xp} xp, ${r.cost} coin)` : ''}: power x${r.power}`).join('<br>');
  return `<div class="muted small" style="margin-bottom:4px">Design the kinds of soldier you want, give each squad a design, then press Equip on the squad. Soldiers earn experience in every fight (and drilling at a Barracks, up to ${c.troops.ranks[c.troops.drillCap]?.name}); promote them for coin.</div>${list}${add}<details style="margin-top:6px"><summary>Ranks</summary><div class="small">${ranks}</div></details><details><summary>Forge: improve gear</summary>${forge}</details><div class="muted small" style="margin-top:4px">Armoury: ${armoury || 'empty'}</div>`;
}
$('troops').addEventListener('click', (e) => {
  const t = e.target as HTMLElement;
  const realmId = S.welcome!.realmId;
  const b = t.closest<HTMLButtonElement>('button');
  if (!b) return;
  if (b.dataset.dnew !== undefined) S.editingDesign = 'new';
  else if (b.dataset.dedit) S.editingDesign = Number(b.dataset.dedit);
  else if (b.dataset.dcancel !== undefined) S.editingDesign = null;
  else if (b.dataset.ddelete) {
    send({ type: 'Troops', realmId, action: 'deleteDesign', designId: Number(b.dataset.ddelete) });
    S.editingDesign = null;
  } else if (b.dataset.dsave) {
    const box = b.closest<HTMLElement>('[data-design]')!;
    const val = (sel: string) => box.querySelector<HTMLInputElement | HTMLSelectElement>(sel)?.value ?? '';
    const design = { name: val('[data-dname]'), weapon: val('[data-slot="weapon"]'), armour: val('[data-slot="armour"]'), shield: val('[data-slot="shield"]') };
    send({ type: 'Troops', realmId, action: 'design', design, ...(b.dataset.dsave === 'new' ? {} : { designId: Number(b.dataset.dsave) }) });
    S.editingDesign = null;
  } else if (b.dataset.forge) send({ type: 'Troops', realmId, action: 'forge', gear: b.dataset.forge });
  S.securityKey = '';
  updateHud();
});
$('squads').addEventListener('change', (e) => {
  const t = e.target as HTMLSelectElement;
  if (t.dataset.assign) send({ type: 'Troops', realmId: S.welcome!.realmId, action: 'assign', squadId: Number(t.dataset.assign), designId: Number(t.value) });
});
