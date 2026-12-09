// Soldiers' progression: gear, ranks and troop designs.
// Each squad follows a design (a name and the gear its soldiers should carry). Equipping a squad
// takes gear from the armoury, or makes it from materials. Soldiers gain experience in fights and
// on the drill ground, and can be promoted for coin when they have enough. The forge improves one
// kind of gear for everyone who carries it.
import type { Kit, Realm, Squad, Stock, TroopDesign, Villager } from '@game/shared';
import { autoRepairDay, buyTraderItem, repairCommand } from './gearwear';
import { SLOTS, STANDARD_TIER, addOrder, armouryItems, cancelOrder, itemCost, itemOf, migrateArmoury, newItem, sellItem, syncItems, takeItem, tierName, wieldMult, type Slot } from './gear';
import { log } from './log';
import { buyTraining, drillDay, refreshSquadStats, trainMult } from './training';
import { buildingsOf, villagersOf, type World } from './world';

const NO_KIT: Kit = { weapon: 'club', armour: '', shield: '' };

export function ensureTroops(world: World, realm: Realm): void {
  if (!realm.troopDesigns) {
    realm.troopDesigns = world.config.troops.designs.map((d) => ({ id: world.nextId++, ...d }));
  }
  migrateArmoury(world, realm);
  realm.forge ??= {};
}

export const kitOf = (v: Villager): Kit => v.kit ?? NO_KIT;
export const rankOf = (v: Villager): number => v.rank ?? 0;

export function rankName(world: World, v: Villager): string {
  return world.config.troops.ranks[rankOf(v)]?.name ?? 'Recruit';
}

function gearDef(world: World, id: string) {
  return id ? world.config.troops.gear[id] : undefined;
}

/** How much better the forge has made this gear (1 = as made). */
function forgeMult(world: World, realm: Realm | undefined, id: string): number {
  return 1 + world.config.troops.forgeBonus * (realm?.forge?.[id] ?? 0);
}

/** A soldier's power multiplier from rank and weapon. */
export function soldierEdge(world: World, v: Villager): number {
  const realm = world.realms.find((r) => r.id === v.realmId);
  const k = kitOf(v);
  const rank = world.config.troops.ranks[rankOf(v)]?.power ?? 1;
  let attack = 0;
  for (const s of SLOTS) {
    const g = gearDef(world, k[s]);
    if (g) attack += g.attack * forgeMult(world, realm, k[s]) * wieldMult(world, v, itemOf(v, s));
  }
  return rank * trainMult(world, v, 'strength') * (1 + attack * trainMult(world, v, 'skill'));
}

/** Share of wounds a soldier's gear turns aside (0..0.75). */
export function soldierDefence(world: World, v: Villager): number {
  const realm = world.realms.find((r) => r.id === v.realmId);
  const k = kitOf(v);
  let d = 0;
  for (const s of SLOTS) {
    const g = gearDef(world, k[s]);
    if (g) d += g.defence * forgeMult(world, realm, k[s]) * wieldMult(world, v, itemOf(v, s));
  }
  return Math.min(0.75, d * trainMult(world, v, 'skill'));
}

export function isRanged(world: World, v: Villager): boolean {
  return !!gearDef(world, kitOf(v).weapon)?.ranged;
}

/** Most of the squad carries bows or crossbows: it strikes from a distance. */
export function isRangedSquad(world: World, members: Villager[]): boolean {
  return members.length > 0 && members.filter((v) => isRanged(world, v)).length * 2 > members.length;
}

/** Distance a weapon strikes from (tiles): its own reach, or the plain melee reach. */
export function weaponReach(world: World, v: Villager, base: number): number {
  return gearDef(world, kitOf(v).weapon)?.reach ?? base;
}

/** A squad fights at its soldiers' average weapon reach (spears out-reach swords, halberds more, bows and crossbows far more). */
export function squadReach(world: World, members: Villager[], base: number): number {
  if (!members.length) return base;
  const ranged = isRangedSquad(world, members);
  const pool = ranged ? members.filter((v) => isRanged(world, v)) : members;
  return Math.max(1, pool.reduce((a, v) => a + weaponReach(world, v, base), 0) / pool.length);
}

export function gainXp(world: World, members: Villager[], amount: number): void {
  for (const v of members) v.xp = (v.xp ?? 0) + amount;
}

export function readyToPromote(world: World, v: Villager): boolean {
  const next = world.config.troops.ranks[rankOf(v) + 1];
  return !!next && (v.xp ?? 0) >= next.xp;
}

export function designOf(world: World, realm: Realm, squad: Squad): TroopDesign | undefined {
  return realm.troopDesigns?.find((d) => d.id === squad.design);
}

/** Is this gear available to the village (its building stands)? */
export function gearProblem(world: World, realm: Realm, id: string, slot: Slot): string | null {
  if (id === '' && slot !== 'weapon') return null;
  const g = gearDef(world, id);
  if (!g || g.slot !== slot) return `Unknown ${slot}.`;
  if (g.needs && !buildingsOf(world, realm.id).some((b) => b.built && b.type === g.needs)) return `${g.name} needs a ${world.config.buildings[g.needs]?.name ?? g.needs}.`;
  return null;
}

/** Lowest tier a design accepts. */
const designTier = (d: TroopDesign) => d.tier ?? STANDARD_TIER;

/**
 * Walk a squad's soldiers and give each the design's gear: spare armoury items first (lowest tier that fits), else new gear made from
 * materials (only up to Standard: better tiers must come from Smithy orders). With apply false it only counts what it would take.
 */
function runEquip(world: World, realm: Realm, squad: Squad, design: TroopDesign, apply: boolean): { cost: Stock; fromArmoury: Record<string, number>; changes: number; problem: string | null } {
  const cost: Stock = {};
  const fromArmoury: Record<string, number> = {};
  let changes = 0;
  let problem: string | null = null;
  const minTier = designTier(design);
  const spare = apply ? armouryItems(realm) : [...armouryItems(realm)];
  const pick = (type: string) => {
    if (apply) return takeItem(realm, type, minTier);
    const idx = spare.findIndex((i) => i.type === type && i.tier >= minTier);
    return idx < 0 ? undefined : spare.splice(idx, 1)[0];
  };
  for (const v of squadMembersOf(world, squad)) {
    if (apply) syncItems(world, v);
    const k = { ...kitOf(v) };
    const items = { ...(v.items ?? {}) };
    for (const s of SLOTS) {
      const want = s === 'weapon' && !design[s] ? 'club' : design[s];
      const cur = items[s];
      const bare = want === '' || want === 'club';
      if (k[s] === want && (bare || (cur?.tier ?? STANDARD_TIER) >= minTier)) continue;
      changes++;
      if (apply && cur) armouryItems(realm).push(cur);
      delete items[s];
      if (!bare) {
        const got = pick(want);
        if (got) {
          fromArmoury[want] = (fromArmoury[want] ?? 0) + 1;
          items[s] = got;
        } else if (minTier <= STANDARD_TIER) {
          for (const [r, n] of Object.entries(itemCost(world, want, minTier))) cost[r] = (cost[r] ?? 0) + n;
          items[s] = newItem(world, want, minTier);
        } else {
          problem ??= `Not enough ${tierName(world, minTier).toLowerCase()} ${world.config.troops.gear[want]!.name.toLowerCase()} in the armoury: order them at the Smithy.`;
        }
      }
      k[s] = want;
    }
    if (apply && !problem) {
      v.kit = k;
      v.items = items;
    }
  }
  return { cost, fromArmoury, changes, problem };
}

/** What it would take to bring every soldier of a squad up to its design: gear from the armoury first, the rest made from materials. */
export function equipPlan(world: World, realm: Realm, squad: Squad): { cost: Stock; fromArmoury: Record<string, number>; changes: number; problem: string | null } {
  const design = designOf(world, realm, squad);
  if (!design) return { cost: {}, fromArmoury: {}, changes: 0, problem: 'Pick a troop design for this squad first.' };
  for (const s of SLOTS) {
    const p = gearProblem(world, realm, design[s], s);
    if (p) return { cost: {}, fromArmoury: {}, changes: 0, problem: p };
  }
  return runEquip(world, realm, squad, design, false);
}

function squadMembersOf(world: World, squad: Squad): Villager[] {
  return world.villagers.filter((v) => v.squadId === squad.id);
}

const costText = (world: World, cost: Stock) =>
  Object.entries(cost)
    .filter(([, n]) => n > 0)
    .map(([r, n]) => `${Math.ceil(n)} ${world.config.resources[r]?.name.toLowerCase() ?? r}`)
    .join(', ');

export function costLabel(world: World, cost: Stock): string {
  return costText(world, cost) || 'nothing';
}

function canPay(realm: Realm, cost: Stock): string | null {
  for (const [r, n] of Object.entries(cost)) if ((realm.stock[r] ?? 0) < n) return r;
  return null;
}

/** Give every soldier of a squad its design's gear. Old gear goes to the armoury. */
export function equipSquad(world: World, realm: Realm, squadId: number): string | null {
  const squad = realm.squads.find((s) => s.id === squadId);
  if (!squad) return 'No such squad.';
  ensureTroops(world, realm);
  const plan = equipPlan(world, realm, squad);
  if (plan.problem) return plan.problem;
  if (plan.changes === 0) return `${squad.name} already carries its gear.`;
  const short = canPay(realm, plan.cost);
  if (short) return `Not enough ${world.config.resources[short]?.name.toLowerCase() ?? short}: equipping ${squad.name} takes ${costText(world, plan.cost)}.`;
  for (const [r, n] of Object.entries(plan.cost)) realm.stock[r] = (realm.stock[r] ?? 0) - n;
  const design = designOf(world, realm, squad)!;
  runEquip(world, realm, squad, design, true);
  log(world, realm.id, 'squad', `${squad.name} equipped as ${design.name}${costText(world, plan.cost) ? ` for ${costText(world, plan.cost)}` : ' from the armoury'}.`);
  return null;
}

export function promoteCost(world: World, members: Villager[]): number {
  return members.filter((v) => readyToPromote(world, v)).reduce((a, v) => a + world.config.troops.ranks[rankOf(v) + 1]!.cost, 0);
}

/** Promote every soldier who has earned it (in one squad, or all of them). */
export function promote(world: World, realm: Realm, squadId?: number): string | null {
  const members = villagersOf(world, realm.id).filter((v) => v.squadId !== null && (squadId === undefined || v.squadId === squadId));
  const ready = members.filter((v) => readyToPromote(world, v));
  if (!ready.length) return 'Nobody is ready for promotion yet: soldiers earn it by fighting and drilling.';
  const cost = promoteCost(world, ready);
  if ((realm.stock.coin ?? 0) < cost) return `Promotions cost ${cost} coin (you have ${Math.floor(realm.stock.coin ?? 0)}).`;
  realm.stock.coin! -= cost;
  for (const v of ready) v.rank = rankOf(v) + 1;
  const names = ready.slice(0, 3).map((v) => `${v.name ?? 'a soldier'} (${rankName(world, v)})`);
  log(world, realm.id, 'squad', `Promoted ${ready.length} soldier${ready.length === 1 ? '' : 's'} for ${cost} coin: ${names.join(', ')}${ready.length > 3 ? ' and more' : ''}.`);
  return null;
}

export function forgeCost(world: World, realm: Realm, gear: string): Stock {
  const level = (realm.forge?.[gear] ?? 0) + 1;
  const out: Stock = {};
  for (const [r, n] of Object.entries(world.config.troops.forgeCost)) out[r] = n * level;
  return out;
}

export function forgeGear(world: World, realm: Realm, gear: string): string | null {
  ensureTroops(world, realm);
  const g = gearDef(world, gear);
  if (!g || gear === 'club') return 'Pick a kind of gear to improve.';
  if (g.slot === 'tool') return 'Tools are improved by ordering better tiers at the Smithy.';
  const p = gearProblem(world, realm, gear, g.slot);
  if (p) return p;
  if (!buildingsOf(world, realm.id).some((b) => b.built && b.type === 'smithy')) return 'Improving gear needs a Smithy.';
  const level = realm.forge![gear] ?? 0;
  if (level >= world.config.troops.forgeLevels) return `${g.name} cannot be improved further.`;
  const cost = forgeCost(world, realm, gear);
  const short = canPay(realm, cost);
  if (short) return `Not enough ${world.config.resources[short]?.name.toLowerCase() ?? short}: it takes ${costText(world, cost)}.`;
  for (const [r, n] of Object.entries(cost)) realm.stock[r] = (realm.stock[r] ?? 0) - n;
  realm.forge![gear] = level + 1;
  log(world, realm.id, 'squad', `Your smiths improved the ${g.name.toLowerCase()} (level ${level + 1}): +${Math.round(world.config.troops.forgeBonus * 100)}% for every soldier who carries one.`);
  return null;
}

function cleanDesign(world: World, realm: Realm, d: { name?: unknown; weapon?: unknown; armour?: unknown; shield?: unknown; tier?: unknown }): TroopDesign | string {
  const name = typeof d.name === 'string' ? d.name.trim().slice(0, 24) : '';
  if (!name) return 'Give the design a name.';
  const tier = typeof d.tier === 'number' && Number.isInteger(d.tier) && d.tier >= 0 && d.tier < world.config.troops.tiers.length ? d.tier : STANDARD_TIER;
  const out = { id: 0, name, tier, weapon: String(d.weapon ?? 'club') || 'club', armour: String(d.armour ?? ''), shield: String(d.shield ?? '') };
  for (const s of SLOTS) {
    const g = out[s] ? gearDef(world, out[s]) : undefined;
    if (out[s] && (!g || g.slot !== s)) return `Unknown ${s}.`;
  }
  return out;
}

export function troopsAction(world: World, realm: Realm, cmd: { action: string; squadId?: number; designId?: number; design?: { name: string; weapon: string; armour: string; shield: string; tier?: number }; gear?: string; tier?: number; qty?: number; orderId?: number; itemId?: number; stat?: string }): string | null {
  ensureTroops(world, realm);
  const designs = realm.troopDesigns!;
  switch (cmd.action) {
    case 'design': {
      const d = cleanDesign(world, realm, cmd.design ?? {});
      if (typeof d === 'string') return d;
      if (cmd.designId !== undefined) {
        const old = designs.find((x) => x.id === cmd.designId);
        if (!old) return 'No such design.';
        Object.assign(old, { name: d.name, weapon: d.weapon, armour: d.armour, shield: d.shield, tier: d.tier });
        log(world, realm.id, 'squad', `Troop design ${old.name} changed. Equip its squads to hand out the new gear.`);
        return null;
      }
      if (designs.length >= world.config.troops.maxDesigns) return `At most ${world.config.troops.maxDesigns} designs.`;
      designs.push({ ...d, id: world.nextId++ });
      log(world, realm.id, 'squad', `New troop design: ${d.name}.`);
      return null;
    }
    case 'deleteDesign': {
      if (!designs.some((x) => x.id === cmd.designId)) return 'No such design.';
      if (designs.length <= 1) return 'Keep at least one design.';
      realm.troopDesigns = designs.filter((x) => x.id !== cmd.designId);
      for (const s of realm.squads) if (s.design === cmd.designId) delete s.design;
      return null;
    }
    case 'assign': {
      const squad = realm.squads.find((s) => s.id === cmd.squadId);
      if (!squad) return 'No such squad.';
      const d = designs.find((x) => x.id === cmd.designId);
      if (!d) return 'No such design.';
      squad.design = d.id;
      log(world, realm.id, 'squad', `${squad.name} will be ${d.name}. Press Equip to hand out the gear.`);
      return null;
    }
    case 'equip':
      return equipSquad(world, realm, cmd.squadId ?? -1);
    case 'promote':
      return promote(world, realm, cmd.squadId);
    case 'forge':
      return forgeGear(world, realm, cmd.gear ?? '');
    case 'order':
      return addOrder(world, realm, cmd.gear ?? '', cmd.tier ?? STANDARD_TIER, cmd.qty ?? 1);
    case 'cancelOrder':
      return cancelOrder(world, realm, cmd.orderId ?? -1);
    case 'sell':
      return sellItem(world, realm, cmd.itemId ?? -1);
    case 'drill': {
      const sq = realm.squads.find((s) => s.id === cmd.squadId);
      if (!sq) return 'No such squad.';
      if (!cmd.stat) delete sq.drill;
      else if (cmd.stat in world.config.troops.training.stats) sq.drill = cmd.stat as never;
      else return 'Unknown stat.';
      return null;
    }
    case 'repair':
      return repairCommand(world, realm, cmd.gear ?? 'all');
    case 'autoRepair':
      realm.autoRepair = !!cmd.qty;
      return null;
    case 'buyItem':
      return buyTraderItem(world, realm, cmd.itemId ?? -1);
    case 'train':
      return buyTraining(world, realm, cmd.squadId ?? -1, cmd.stat ?? '');
    default:
      return 'Unknown action.';
  }
}

/** Soldiers resting at their post drill a little each day (a Barracks is needed), up to the drill cap. */
export function troopsEndOfDay(world: World, realm: Realm): void {
  ensureTroops(world, realm);
  autoRepairDay(world, realm);
  const cfg = world.config.troops;
  const barracks = buildingsOf(world, realm.id).filter((b) => b.built && b.type === 'barracks');
  if (!barracks.length) {
    for (const s of realm.squads) refreshSquadStats(world, realm, s);
    return;
  }
  drillDay(world, realm, Math.max(...barracks.map((b) => b.level ?? 1)));
  const cap = cfg.ranks[Math.min(cfg.drillCap, cfg.ranks.length - 1)]!.xp;
  for (const s of realm.squads) {
    if (s.order.kind !== 'post' || s.state !== 'holding') continue;
    for (const v of squadMembersOf(world, s)) if ((v.xp ?? 0) < cap) v.xp = Math.min(cap, (v.xp ?? 0) + cfg.xpPerDrillDay);
  }
}

/** A soldier who leaves the squads hands their gear back to the armoury. */
export function returnKit(realm: Realm, v: Villager): void {
  const pile = armouryItems(realm);
  for (const s of SLOTS) {
    const item = v.items?.[s];
    if (item) pile.push(item);
  }
  delete v.kit;
  delete v.items;
}
