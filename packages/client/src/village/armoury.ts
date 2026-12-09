// The armoury screen: pops up when you click your Watchtower or Barracks. A chunky pixel-art
// inventory: the soldier in the middle wearing the chosen loadout, three gear slots, and a list of
// every item with its icon and stats, so you can see the differences and kit your troops out.
import { type Realm } from '@game/shared';
import { TRAIN_STATS, costLabel, designOf, levelPrice, nextLevelPoints, soldierKeep, trainLevel, equipPlan, forgeCost, gearProblem, kitOf, promoteCost, rankOf, readyToPromote, soldierDefence, soldierEdge, type World } from '@game/sim';
import { S } from './state';
import { send, worldView, myRealm } from '../main';
import { colorOf, escapeHtml, toast } from './hud';
import { lookOf } from '../render';
import { gearIcon, soldierFigure } from './gearArt';
import { SM, smithyHtml, smithyKey } from './smithyPanel';

type Slot = 'weapon' | 'armour' | 'shield';
const SLOTS: Slot[] = ['weapon', 'armour', 'shield'];
const SLOT_LABEL: Record<Slot, string> = { weapon: 'Weapon', armour: 'Armour', shield: 'Shield' };
const SLOT_PLURAL: Record<Slot, string> = { weapon: 'Weapons', armour: 'Armour', shield: 'Shields' };

/** Screen state (only this module uses it). */
const A = {
  open: false,
  /** The loadout (troop design) on the figure. */
  design: null as number | null,
  /** Which slot's items the list shows. */
  slot: 'weapon' as Slot,
  /** Renaming the shown loadout. */
  renaming: false,
  key: '',
};

const box = document.createElement('div');
box.id = 'armoury';
box.className = 'hidden';
document.body.appendChild(box);
const style = document.createElement('style');
style.textContent = `
#armoury { position: fixed; inset: 0; z-index: 13; display: flex; align-items: center; justify-content: center; background: rgba(8, 9, 12, 0.55);
  --ink: #2a2014; --parch: #e6d8b0; --parch2: #d6c494; --frame: #1e1a12; --edge: #8a7448; --slot: #2c2618; --hi: #f4ead0; }
#armoury.hidden { display: none; }
#armoury .inv { width: 840px; max-width: calc(100vw - 20px); max-height: calc(100vh - 30px); overflow-y: auto; background: var(--frame); color: var(--parch); padding: 6px;
  border: 2px solid var(--edge); outline: 2px solid var(--frame); box-shadow: inset 0 0 0 2px var(--frame), inset 0 0 0 3px var(--edge), 0 12px 40px rgba(0,0,0,.8);
  font: bold 12px/1.35 'Courier New', ui-monospace, monospace; image-rendering: pixelated; }
#armoury .parch { background: var(--parch); color: var(--ink); border: 2px solid var(--edge); box-shadow: inset 0 0 0 1px var(--hi), inset 0 0 0 3px var(--parch2); padding: 8px; }
#armoury h2 { margin: 0; font: bold 16px Georgia, 'Times New Roman', serif; color: var(--parch); letter-spacing: 2px; text-transform: uppercase; text-shadow: 2px 2px 0 #000; }
#armoury .head { display: flex; justify-content: space-between; align-items: center; padding: 4px 6px 8px; border-bottom: 2px solid var(--edge); margin-bottom: 6px; }
#armoury button { font: bold 12px 'Courier New', ui-monospace, monospace; color: var(--ink); background: var(--parch2); padding: 3px 8px; cursor: pointer;
  border: 2px solid; border-color: var(--hi) #5a4a2a #5a4a2a var(--hi); border-radius: 0; outline: 1px solid var(--frame); }
#armoury button:hover:not(:disabled) { background: #ecdcae; }
#armoury button:disabled { color: #8a7a5a; cursor: default; }
#armoury button.on { background: #5a7a3a; color: #f4ead0; border-color: #8aac5a #2a3a1a #2a3a1a #8aac5a; }
#armoury .head button { background: #6a2a1a; color: var(--parch); border-color: #a0503a #3a1208 #3a1208 #a0503a; }
#armoury .well { background: var(--parch2); border: 2px solid; border-color: #7a6440 var(--hi) var(--hi) #7a6440; }
#armoury .tabs { display: flex; gap: 4px; flex-wrap: wrap; margin-bottom: 8px; align-items: center; }
#armoury .main { display: grid; grid-template-columns: 280px 1fr; gap: 8px; }
#armoury .doll { display: grid; grid-template-columns: 52px 1fr; gap: 6px; }
#armoury .slots { display: flex; flex-direction: column; gap: 6px; }
#armoury .slotbox { width: 48px; height: 48px; padding: 0; display: flex; align-items: center; justify-content: center; position: relative; background: var(--slot);
  border: 2px solid; border-color: #0e0c08 var(--edge) var(--edge) #0e0c08; outline: none; cursor: pointer; }
#armoury .slotbox:hover:not(:disabled) { background: #3e3420; }
#armoury .slotbox.on { background: #4a3c1c; box-shadow: inset 0 0 0 2px #e0b040; }
#armoury .slotbox img { width: 32px; height: 32px; image-rendering: pixelated; }
#armoury .slotbox span { position: absolute; bottom: -1px; left: 2px; font-size: 9px; color: var(--parch); text-shadow: 1px 1px 0 #000; }
#armoury .fig { background: linear-gradient(#3a5a7a 0%, #7a9ab0 55%, #4a6a32 56%, #2e4a22 100%); border: 2px solid; border-color: #0e0c08 var(--edge) var(--edge) #0e0c08; display: flex; align-items: center; justify-content: center; height: 170px; }
#armoury .fig img { width: 160px; height: 192px; image-rendering: pixelated; margin-top: 10px; }
#armoury .stats { margin-top: 8px; padding: 6px 8px; background: var(--slot); color: var(--parch); border: 2px solid; border-color: #0e0c08 var(--edge) var(--edge) #0e0c08; }
#armoury .stats div { display: flex; justify-content: space-between; gap: 6px; }
#armoury .pips { display: inline-flex; gap: 1px; vertical-align: middle; }
#armoury .pips i { width: 6px; height: 8px; background: #5a4e38; display: inline-block; }
#armoury .pips.atk i.f { background: #c84030; }
#armoury .pips.def i.f { background: #3a70c0; }
#armoury .list { display: flex; flex-direction: column; gap: 4px; padding: 5px; max-height: 360px; overflow-y: auto; }
#armoury .item { display: grid; grid-template-columns: 44px 1fr auto; gap: 8px; align-items: center; padding: 4px 6px; background: var(--parch); cursor: pointer;
  border: 2px solid; border-color: var(--hi) #8a7448 #8a7448 var(--hi); }
#armoury .item:hover { background: #f0e4c0; }
#armoury .item.eq { background: #c8d8a0; border-color: #e4f0c8 #4a6a2a #4a6a2a #e4f0c8; }
#armoury .item.locked { opacity: .55; cursor: not-allowed; }
#armoury .item .ic { width: 40px; height: 40px; background: var(--slot); border: 2px solid; border-color: #0e0c08 var(--edge) var(--edge) #0e0c08; display: flex; align-items: center; justify-content: center; }
#armoury .item .ic img { width: 32px; height: 32px; image-rendering: pixelated; }
#armoury .item .nm { font-size: 13px; color: var(--ink); }
#armoury .item .ds { font-weight: normal; font-size: 11px; color: #4a3c24; }
#armoury .item .st { display: grid; grid-template-columns: auto auto; gap: 1px 6px; font-size: 11px; text-align: right; align-items: center; }
#armoury .up { color: #2a6a1a; } #armoury .dn { color: #a02818; } #armoury .lk { color: #a02818; }
#armoury .tag { font-size: 10px; background: #4a6a2a; color: #f4ead0; padding: 0 4px; margin-left: 4px; }
#armoury .squads { margin-top: 6px; padding: 6px; display: flex; flex-direction: column; gap: 6px; }
#armoury .sq { background: var(--parch); padding: 5px 7px; border: 2px solid; border-color: var(--hi) #8a7448 #8a7448 var(--hi); }
#armoury .sq .top { display: flex; justify-content: space-between; align-items: center; gap: 6px; flex-wrap: wrap; }
#armoury .train { margin-top: 4px; border-top: 1px dashed #8a7448; padding-top: 3px; }
#armoury .stats { display: flex; flex-wrap: wrap; gap: 3px 8px; font-size: 12px; }
#armoury .stat button { margin-left: 3px; padding: 0 4px; }
#armoury .men { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 4px; }
#armoury .man { display: flex; align-items: center; gap: 3px; background: var(--slot); color: var(--parch); padding: 1px 4px; font-size: 11px; border: 1px solid #0e0c08; }
#armoury .man img { width: 16px; height: 16px; image-rendering: pixelated; }
#armoury .xp { width: 30px; height: 4px; background: #5a4e38; display: inline-block; } #armoury .xp i { display: block; height: 100%; background: #e0b040; }
#armoury .note { font-weight: normal; font-size: 11px; color: #4a3c24; }
#armoury .smrow { display: flex; justify-content: space-between; align-items: center; gap: 6px; padding: 2px 0; font-size: 12px; }
#armoury select, #armoury input[type=number] { font: 12px 'Courier New', monospace; }
#armoury input { font: bold 12px 'Courier New', monospace; background: var(--hi); color: var(--ink); border: 2px solid; border-color: #7a6440 var(--hi) var(--hi) #7a6440; padding: 2px 4px; width: 140px; }
#armoury h3 { margin: 10px 0 4px; font: bold 13px Georgia, serif; text-transform: uppercase; letter-spacing: 1px; color: var(--ink); border-bottom: 1px solid var(--edge); }
`;
document.head.appendChild(style);

export function isArmouryOpen(): boolean {
  return A.open;
}
export function openArmoury(): void {
  const realm = myRealm();
  if (!realm?.unlocked.includes('job:guard')) return toast('Build a Watchtower first: it opens the armoury.');
  A.open = true;
  A.key = '';
  box.classList.remove('hidden');
  const w = worldView();
  if (w) renderArmoury(w, realm);
}
export function closeArmoury(): void {
  A.open = false;
  A.renaming = false;
  box.classList.add('hidden');
}

const pct = (n: number) => `${Math.round(n * 100)}%`;
function pips(value: number, kind: 'atk' | 'def'): string {
  const n = Math.max(0, Math.min(10, Math.round(value * 20)));
  return `<span class="pips ${kind}">${Array.from({ length: 10 }, (_, i) => `<i class="${i < n ? 'f' : ''}"></i>`).join('')}</span>`;
}
function delta(d: number, label: string): string {
  if (Math.abs(d) < 0.005) return '';
  return `<span class="${d > 0 ? 'up' : 'dn'}">${d > 0 ? '+' : '−'}${Math.round(Math.abs(d) * 100)}% ${label}</span>`;
}

export function renderArmoury(world: World, realm: Realm): void {
  if (!A.open) return;
  const c = S.config!;
  const designs = realm.troopDesigns ?? [];
  if (!designs.some((d) => d.id === A.design)) A.design = designs[0]?.id ?? null;
  const design = designs.find((d) => d.id === A.design);
  const soldiers = S.snap!.villagers.filter((v) => v.realmId === realm.id && v.role === 'guard');
  const key = JSON.stringify([A.design, A.slot, A.renaming, designs, smithyKey(realm), realm.forge, realm.squads.map((s) => [s.id, s.design, s.name, s.drill]), soldiers.map((v) => [v.id, v.squadId, v.kit, v.rank, Math.floor(v.xp ?? 0), v.train]), ['metal', 'wood', 'planks', 'hide', 'tools', 'coin'].map((r) => Math.floor(realm.stock[r] ?? 0)), S.snap!.buildings.filter((b) => b.realmId === realm.id && b.built).length]);
  if (key === A.key) return;
  A.key = key;
  const team = colorOf(realm.id);
  const forgeMult = (id: string) => 1 + c.troops.forgeBonus * (realm.forge?.[id] ?? 0);
  const gearOf = (id: string) => (id ? c.troops.gear[id] : undefined);

  // ---- Loadout tabs ----
  const tabs = designs.map((d) => `<button data-ld="${d.id}" class="${d.id === A.design ? 'on' : ''}" title="Show this loadout on the soldier.">${escapeHtml(d.name)}</button>`).join('') + (designs.length < c.troops.maxDesigns ? '<button data-ldnew title="A new loadout, starting as a copy of this one.">+ New</button>' : '');
  const nameRow = !design
    ? ''
    : A.renaming
      ? `<input data-ldname value="${escapeHtml(design.name)}" maxlength="24"> <button data-ldsave>Save name</button>`
      : `<button data-ldrename title="Rename this loadout.">Rename</button>${designs.length > 1 ? ' <button data-lddel title="Squads using it keep their gear but have no loadout.">Delete</button>' : ''}`;

  // ---- The soldier and their slots ----
  const kit = design ? { weapon: design.weapon, armour: design.armour, shield: design.shield } : { weapon: 'club', armour: '', shield: '' };
  const sample = soldiers.find((v) => realm.squads.find((s) => s.id === v.squadId)?.design === A.design) ?? soldiers[0];
  const look = sample ? lookOf(sample) : { skin: '#e0b090', hair: '#5a3a20' };
  const slots = SLOTS.map((s) => {
    const g = gearOf(kit[s]);
    return `<button class="slotbox${A.slot === s ? ' on' : ''}" data-slot="${s}" title="${SLOT_LABEL[s]}: ${g ? escapeHtml(g.name) : 'empty'}. Click to see every ${SLOT_LABEL[s].toLowerCase()} on the right.">${kit[s] ? `<img src="${gearIcon(kit[s], s, team)}" alt="">` : ''}<span>${SLOT_LABEL[s]}</span></button>`;
  }).join('');
  let atk = 0;
  let def = 0;
  for (const s of SLOTS) {
    const g = gearOf(kit[s]);
    if (g) {
      atk += g.attack * forgeMult(kit[s]);
      def += g.defence * forgeMult(kit[s]);
    }
  }
  def = Math.min(0.75, def);
  const ranged = !!gearOf(kit.weapon)?.ranged;
  const perSoldier: Record<string, number> = {};
  for (const s of SLOTS) for (const [r, n] of Object.entries(gearOf(kit[s])?.cost ?? {})) perSoldier[r] = (perSoldier[r] ?? 0) + n;
  const stats = `<div class="stats">
    <div><span>Attack</span><span>${pips(atk, 'atk')} +${pct(atk)}</span></div>
    <div><span>Defence</span><span>${pips(def, 'def')} ${pct(def)}</span></div>
    <div><span>Fights</span><span>${ranged ? 'from a distance' : 'up close'}</span></div>
    <div><span>Kit costs</span><span>${escapeHtml(costLabel(world, perSoldier))}</span></div></div>`;
  const doll = `<div><div class="doll"><div class="slots">${slots}</div><div class="fig"><img src="${soldierFigure(kit, look, team)}" alt="Soldier"></div></div>${stats}
    <div class="note" style="margin-top:6px">Attack: extra damage. Defence: share of wounds turned aside. Rank adds on top. Forge levels add ${pct(c.troops.forgeBonus)} each.</div></div>`;

  // ---- Every item for the chosen slot ----
  const cur = gearOf(kit[A.slot]);
  const curAtk = (cur?.attack ?? 0) * forgeMult(kit[A.slot]);
  const curDef = (cur?.defence ?? 0) * forgeMult(kit[A.slot]);
  const items = Object.entries(c.troops.gear).filter(([, g]) => g.slot === A.slot);
  type Entry = [string, (typeof items)[number][1] | null];
  const entries: Entry[] = [...(A.slot === 'weapon' ? [] : [['', null] as Entry]), ...items];
  const rows = entries.map(([id, gd]) => {
    const a = (gd?.attack ?? 0) * forgeMult(id);
    const d = (gd?.defence ?? 0) * forgeMult(id);
    const locked = design ? gearProblem(world, realm, id, A.slot) : 'No loadout.';
    const eq = kit[A.slot] === id;
    const lvl = realm.forge?.[id] ?? 0;
    const inStore = realm.armoury?.[id] ?? 0;
    const forge =
      !gd || id === 'club'
        ? ''
        : `<span>Forge ${'▮'.repeat(lvl)}${'▯'.repeat(c.troops.forgeLevels - lvl)}</span><span>${lvl >= c.troops.forgeLevels || locked ? '' : `<button data-forge="${id}" title="+${pct(c.troops.forgeBonus)} for every soldier carrying it. Needs a Smithy.">Improve: ${escapeHtml(costLabel(world, forgeCost(world, realm, id)))}</button>`}</span>`;
    const cmp = eq ? '<span class="tag">EQUIPPED</span>' : [delta(a - curAtk, 'atk'), delta(d - curDef, 'def')].filter(Boolean).join(' ');
    return `<div class="item${eq ? ' eq' : ''}${locked ? ' locked' : ''}" data-item="${id}" title="${locked ? escapeHtml(locked) : eq ? 'Already in this loadout.' : 'Click to put it in this loadout.'}">
      <div class="ic">${id ? `<img src="${gearIcon(id, A.slot, team)}" alt="">` : ''}</div>
      <div><div class="nm">${gd ? escapeHtml(gd.name) : 'Nothing'}${gd?.ranged ? ' <span class="note">(ranged)</span>' : ''} ${cmp}</div>
        <div class="ds">${gd ? escapeHtml(gd.desc) : `No ${SLOT_LABEL[A.slot].toLowerCase()}: costs nothing, guards nothing.`}</div>
        <div class="ds">${gd && Object.keys(gd.cost).length ? `Each: ${escapeHtml(costLabel(world, gd.cost))}` : 'Free'}${inStore ? ` · ${inStore} in the armoury` : ''}${locked ? ` · <span class="lk">${escapeHtml(locked)}</span>` : ''}</div></div>
      <div class="st"><span>Atk</span><span>${pips(a, 'atk')}</span><span>Def</span><span>${pips(d, 'def')}</span>${forge}</div></div>`;
  }).join('');
  const slotTabs = SLOTS.map((s) => `<button data-slot="${s}" class="${A.slot === s ? 'on' : ''}">${SLOT_PLURAL[s]}</button>`).join(' ');
  const list = `<div><div class="tabs">${slotTabs}</div><div class="list well">${rows}</div></div>`;

  // ---- Squads: give them this loadout, hand out the gear, promote ----
  const squads = realm.squads.length
    ? realm.squads
        .map((sq) => {
          const members = soldiers.filter((v) => v.squadId === sq.id);
          const sd = designOf(world, realm, sq);
          const plan = equipPlan(world, realm, sq);
          const uses = sq.design === A.design;
          const assign = uses ? '<span class="tag">uses this loadout</span>' : design ? `<button data-assign="${sq.id}" title="This squad will use ${escapeHtml(design.name)}. Then press Equip.">Give ${escapeHtml(design.name)}</button>` : '';
          const equip = plan.problem ? `<span class="note">${escapeHtml(plan.problem)}</span>` : plan.changes === 0 ? '<span class="note">all kitted out</span>' : `<button data-equip="${sq.id}" title="Hand out the gear. Spare gear in the armoury is used first; old gear goes back to the armoury.">Equip ${plan.changes}: ${escapeHtml(costLabel(world, plan.cost))}</button>`;
          const ready = members.filter((v) => readyToPromote(world, v as never));
          const promote = ready.length ? `<button data-promote="${sq.id}" title="Soldiers with enough experience rise a rank: stronger in every fight.">Promote ${ready.length}: ${promoteCost(world, ready as never)} coin</button>` : '';
          const tr = c.troops.training;
          const maxLvl = tr.levelPoints.length;
          const drillOpts = `<option value="">no drill focus</option>${TRAIN_STATS.map((s) => `<option value="${s}"${sq.drill === s ? ' selected' : ''}>${escapeHtml(tr.stats[s].name)}</option>`).join('')}`;
          const trainBtns = TRAIN_STATS.map((s) => {
            const lv = members.map((v) => trainLevel(world, v as never, s));
            const avg = lv.length ? lv.reduce((a, b) => a + b, 0) / lv.length : 0;
            const price = members.reduce((a, v) => a + levelPrice(world, v as never, s), 0);
            const tip = `${tr.stats[s].name}: ${tr.stats[s].desc} +${Math.round(tr.stats[s].perLevel * 100)}% a level, up to level ${maxLvl}. Squad average ${avg.toFixed(1)}.`;
            return `<span class="stat" title="${escapeHtml(tip)}">${escapeHtml(tr.stats[s].name)} <b>${avg.toFixed(1)}/${maxLvl}</b>${price ? `<button data-train="${sq.id}:${s}" title="Pay ${price} coin to raise this stat one level for everyone below the top.">+1: ${price}c</button>` : ''}</span>`;
          }).join('');
          const keepSum = members.reduce((a, v) => { const k = soldierKeep(world, v as never); return { coin: a.coin + k.coin, meals: a.meals + k.meals }; }, { coin: 0, meals: 0 });
          const trainRow = `<div class="train"><div class="note">Training: <select data-drill="${sq.id}" title="Soldiers resting at their post (Barracks needed) train this stat a little each day.">${drillOpts}</select> · keep ${keepSum.coin.toFixed(1)} coin + ${keepSum.meals.toFixed(1)} extra meals a day (grows with rank, gear and training)</div><div class="stats">${trainBtns}</div></div>`;
          const men = members
            .map((v) => {
              const r = rankOf(v as never);
              const next = c.troops.ranks[r + 1];
              const prev = c.troops.ranks[r]!.xp;
              const xp = v.xp ?? 0;
              const fill = next ? Math.min(100, Math.round(((xp - prev) / (next.xp - prev)) * 100)) : 100;
              const k = kitOf(v as never);
              const icons = SLOTS.filter((s) => k[s]).map((s) => `<img src="${gearIcon(k[s], s, team)}" alt="">`).join('');
              const tip = `${v.name ?? 'Soldier'}: ${c.troops.ranks[r]!.name}, ${Math.floor(xp)} experience${next ? ` (${next.name} at ${next.xp})` : ''}. Carries ${SLOTS.map((s) => gearOf(k[s])?.name).filter(Boolean).join(', ') || 'nothing'}. Power ${pct(soldierEdge(world, v as never))}, ${pct(soldierDefence(world, v as never))} fewer wounds. Training: ${TRAIN_STATS.map((s) => { const l = trainLevel(world, v as never, s); const n = nextLevelPoints(world, v as never, s); return `${c.troops.training.stats[s].name} ${l}${n === null ? ' (top)' : ` (${Math.floor(v.train?.[s] ?? 0)}/${n})`}`; }).join(', ')}. Keep ${soldierKeep(world, v as never).coin.toFixed(2)} coin a day.`;
              return `<span class="man" title="${escapeHtml(tip)}">${'★'.repeat(r)} ${escapeHtml(v.name?.split(' ')[0] ?? 'Soldier')} ${icons}<span class="xp"><i style="width:${fill}%"></i></span></span>`;
            })
            .join('');
          return `<div class="sq"><div class="top"><span>${escapeHtml(sq.name)} · ${members.length} soldiers · ${sd ? escapeHtml(sd.name) : 'no loadout'}</span><span>${assign} ${equip} ${promote}</span></div><div class="men">${men}</div>${trainRow}</div>`;
        })
        .join('')
    : '<div class="note">No squads yet. Put people into Soldiers (Soldiers tab, S): every 5 form a squad.</div>';
  const tierSel = design ? `<div class="note">Lowest quality this loadout accepts: <select data-dtier>${c.troops.tiers.map((t, i) => `<option value="${i}"${i === (design.tier ?? 1) ? ' selected' : ''}>${escapeHtml(t.name)}</option>`).join('')}</select> (above Standard comes from Smithy orders)</div>` : '';
  const ranks = c.troops.ranks.map((r, i) => `${'★'.repeat(i) || '–'} ${r.name}${i ? ` (${r.xp} xp, ${r.cost} coin)` : ''}: power x${r.power}`).join(' · ');

  box.innerHTML = `<div class="inv">
    <div class="head"><h2>⚔ Armoury</h2><button data-close title="Close (Esc)">✕</button></div>
    <div class="parch"><div class="tabs"><span>Loadout:</span> ${tabs} <span style="flex:1"></span>${nameRow}</div>
    <div class="main">${doll}${list}</div>
    <h3>Squads</h3><div class="note">Pick a loadout above, give it to a squad, then press Equip to hand out the gear.</div>
    <div class="squads well">${squads}</div>
    ${tierSel}${smithyHtml(world, realm)}
    <div class="note" style="margin-top:6px">Ranks: ${escapeHtml(ranks)}. Soldiers earn experience fighting and drilling at a Barracks.</div>
  </div></div>`;
}

box.addEventListener('click', (e) => {
  const t = e.target as HTMLElement;
  if (t === box) return closeArmoury();
  const world = worldView();
  const realm = myRealm();
  if (!world || !realm) return;
  const realmId = realm.id;
  const designs = realm.troopDesigns ?? [];
  const design = designs.find((d) => d.id === A.design);
  const b = t.closest<HTMLElement>('button, [data-item]');
  if (!b) return;
  const ds = b.dataset;
  if (ds.close !== undefined) return closeArmoury();
  if (ds.ld) {
    A.design = Number(ds.ld);
    A.renaming = false;
  } else if (ds.slot) A.slot = ds.slot as Slot;
  else if (ds.ldnew !== undefined) {
    const base = design ?? { weapon: 'club', armour: '', shield: '' };
    send({ type: 'Troops', realmId, action: 'design', design: { name: `Loadout ${designs.length + 1}`, weapon: base.weapon, armour: base.armour, shield: base.shield, tier: 'tier' in base ? base.tier : undefined } });
    A.design = -1; // the newest one is picked once it arrives
  } else if (ds.ldrename !== undefined) A.renaming = true;
  else if (ds.ldsave !== undefined && design) {
    const name = box.querySelector<HTMLInputElement>('[data-ldname]')?.value.trim() || design.name;
    send({ type: 'Troops', realmId, action: 'design', designId: design.id, design: { name, weapon: design.weapon, armour: design.armour, shield: design.shield, tier: design.tier } });
    A.renaming = false;
  } else if (ds.lddel !== undefined && design) send({ type: 'Troops', realmId, action: 'deleteDesign', designId: design.id });
  else if (ds.repair) send({ type: 'Troops', realmId, action: 'repair', gear: ds.repair });
  else if (ds.smbuy) send({ type: 'Troops', realmId, action: 'buyItem', itemId: Number(ds.smbuy) });
  else if (ds.smsell) send({ type: 'Troops', realmId, action: 'sell', itemId: Number(ds.smsell) });
  else if (ds.smcancel) send({ type: 'Troops', realmId, action: 'cancelOrder', orderId: Number(ds.smcancel) });
  else if (ds.smorder !== undefined) send({ type: 'Troops', realmId, action: 'order', gear: SM.type, tier: SM.tier, qty: SM.qty });
  else if (ds.forge) send({ type: 'Troops', realmId, action: 'forge', gear: ds.forge });
  else if (ds.assign && design) send({ type: 'Troops', realmId, action: 'assign', squadId: Number(ds.assign), designId: design.id });
  else if (ds.equip) send({ type: 'Troops', realmId, action: 'equip', squadId: Number(ds.equip) });
  else if (ds.train) {
    const [sid, st] = ds.train.split(':');
    send({ type: 'Troops', realmId, action: 'train', squadId: Number(sid), stat: st });
  } else if (ds.promote) send({ type: 'Troops', realmId, action: 'promote', squadId: Number(ds.promote) });
  else if (ds.item !== undefined && design) {
    if (b.classList.contains('locked') || design[A.slot] === ds.item) return;
    send({ type: 'Troops', realmId, action: 'design', designId: design.id, design: { name: design.name, weapon: design.weapon, armour: design.armour, shield: design.shield, tier: design.tier, [A.slot]: ds.item } });
  }
  A.key = '';
  renderArmoury(world, realm);
});
box.addEventListener('change', (e) => {
  const t = e.target as HTMLInputElement;
  const world = worldView();
  const realm = myRealm();
  if (!world || !realm) return;
  if (t.dataset.smtype !== undefined) SM.type = t.value;
  else if (t.dataset.smtier !== undefined) SM.tier = Number(t.value);
  else if (t.dataset.smqty !== undefined) SM.qty = Math.max(1, Math.min(world.config.troops.smithing.maxQty, Math.floor(Number(t.value)) || 1));
  else if (t.dataset.autorepair !== undefined) send({ type: 'Troops', realmId: realm.id, action: 'autoRepair', qty: t.checked ? 1 : 0 });
  else if (t.dataset.dtier !== undefined) {
    const d = (realm.troopDesigns ?? []).find((x) => x.id === A.design);
    if (d) send({ type: 'Troops', realmId: realm.id, action: 'design', designId: d.id, design: { name: d.name, weapon: d.weapon, armour: d.armour, shield: d.shield, tier: Number(t.value) } });
  } else if (t.dataset.drill !== undefined) send({ type: 'Troops', realmId: realm.id, action: 'drill', squadId: Number(t.dataset.drill), stat: t.value });
  else return;
  A.key = '';
  renderArmoury(world, realm);
});
box.addEventListener('keydown', (e) => {
  e.stopPropagation(); // typing a name must not trigger game keys
  if (e.key === 'Escape') closeArmoury();
});

/** After a new loadout arrives, show it. */
export function armouryTick(world: World, realm: Realm): void {
  if (A.design === -1) {
    const designs = realm.troopDesigns ?? [];
    A.design = designs.length ? designs[designs.length - 1]!.id : null;
  }
  renderArmoury(world, realm);
}
