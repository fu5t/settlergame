// Soldiers' progression: gear, ranks and troop designs.
// Each squad follows a design (a name and the gear its soldiers should carry). Equipping a squad
// takes gear from the armoury, or makes it from materials. Soldiers gain experience in fights and
// on the drill ground, and can be promoted for coin when they have enough. The forge improves one
// kind of gear for everyone who carries it.
import type { Kit, Realm, Squad, Stock, TroopDesign, Villager } from '@game/shared';
import { log } from './log';
import { buildingsOf, villagersOf, type World } from './world';

const NO_KIT: Kit = { weapon: 'club', armour: '', shield: '' };
const SLOTS = ['weapon', 'armour', 'shield'] as const;

export function ensureTroops(world: World, realm: Realm): void {
  if (!realm.troopDesigns) {
    realm.troopDesigns = world.config.troops.designs.map((d) => ({ id: world.nextId++, ...d }));
  }
  realm.armoury ??= {};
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
    if (g) attack += g.attack * forgeMult(world, realm, k[s]);
  }
  return rank * (1 + attack);
}

/** Share of wounds a soldier's gear turns aside (0..0.75). */
export function soldierDefence(world: World, v: Villager): number {
  const realm = world.realms.find((r) => r.id === v.realmId);
  const k = kitOf(v);
  let d = 0;
  for (const s of SLOTS) {
    const g = gearDef(world, k[s]);
    if (g) d += g.defence * forgeMult(world, realm, k[s]);
  }
  return Math.min(0.75, d);
}

export function isRanged(world: World, v: Villager): boolean {
  return !!gearDef(world, kitOf(v).weapon)?.ranged;
}

/** Most of the squad carries bows or crossbows: it strikes from a distance. */
export function isRangedSquad(world: World, members: Villager[]): boolean {
  return members.length > 0 && members.filter((v) => isRanged(world, v)).length * 2 > members.length;
}

export function squadReach(world: World, members: Villager[], base: number): number {
  return isRangedSquad(world, members) ? Math.max(base, world.config.troops.rangedReach) : base;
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
export function gearProblem(world: World, realm: Realm, id: string, slot: 'weapon' | 'armour' | 'shield'): string | null {
  if (id === '' && slot !== 'weapon') return null;
  const g = gearDef(world, id);
  if (!g || g.slot !== slot) return `Unknown ${slot}.`;
  if (g.needs && !buildingsOf(world, realm.id).some((b) => b.built && b.type === g.needs)) return `${g.name} needs a ${world.config.buildings[g.needs]?.name ?? g.needs}.`;
  return null;
}

/** What it would take to bring every soldier of a squad up to its design: gear from the armoury first, the rest made from materials. */
export function equipPlan(world: World, realm: Realm, squad: Squad): { cost: Stock; fromArmoury: Record<string, number>; changes: number; problem: string | null } {
  const design = designOf(world, realm, squad);
  const cost: Stock = {};
  const fromArmoury: Record<string, number> = {};
  let changes = 0;
  if (!design) return { cost, fromArmoury, changes, problem: 'Pick a troop design for this squad first.' };
  for (const s of SLOTS) {
    const p = gearProblem(world, realm, design[s], s);
    if (p) return { cost, fromArmoury, changes, problem: p };
  }
  const spare = { ...(realm.armoury ?? {}) };
  for (const v of squadMembersOf(world, squad)) {
    const k = kitOf(v);
    for (const s of SLOTS) {
      const want = design[s];
      if (k[s] === want || !want || want === 'club') {
        if (k[s] !== want) changes++;
        continue;
      }
      changes++;
      if ((spare[want] ?? 0) > 0) {
        spare[want]! -= 1;
        fromArmoury[want] = (fromArmoury[want] ?? 0) + 1;
      } else {
        for (const [r, n] of Object.entries(world.config.troops.gear[want]!.cost)) cost[r] = (cost[r] ?? 0) + n;
      }
    }
  }
  return { cost, fromArmoury, changes, problem: null };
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
  for (const v of squadMembersOf(world, squad)) {
    const k = { ...kitOf(v) };
    for (const s of SLOTS) {
      const want = s === 'weapon' && !design[s] ? 'club' : design[s];
      if (k[s] === want) continue;
      if (k[s] && k[s] !== 'club') realm.armoury![k[s]] = (realm.armoury![k[s]] ?? 0) + 1;
      if (want && want !== 'club' && (plan.fromArmoury[want] ?? 0) > 0) {
        plan.fromArmoury[want]! -= 1;
        realm.armoury![want] = Math.max(0, (realm.armoury![want] ?? 0) - 1);
      }
      k[s] = want;
    }
    v.kit = k;
  }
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

function cleanDesign(world: World, realm: Realm, d: { name?: unknown; weapon?: unknown; armour?: unknown; shield?: unknown }): TroopDesign | string {
  const name = typeof d.name === 'string' ? d.name.trim().slice(0, 24) : '';
  if (!name) return 'Give the design a name.';
  const out = { id: 0, name, weapon: String(d.weapon ?? 'club') || 'club', armour: String(d.armour ?? ''), shield: String(d.shield ?? '') };
  for (const s of SLOTS) {
    const g = out[s] ? gearDef(world, out[s]) : undefined;
    if (out[s] && (!g || g.slot !== s)) return `Unknown ${s}.`;
  }
  return out;
}

export function troopsAction(world: World, realm: Realm, cmd: { action: string; squadId?: number; designId?: number; design?: { name: string; weapon: string; armour: string; shield: string }; gear?: string }): string | null {
  ensureTroops(world, realm);
  const designs = realm.troopDesigns!;
  switch (cmd.action) {
    case 'design': {
      const d = cleanDesign(world, realm, cmd.design ?? {});
      if (typeof d === 'string') return d;
      if (cmd.designId !== undefined) {
        const old = designs.find((x) => x.id === cmd.designId);
        if (!old) return 'No such design.';
        Object.assign(old, { name: d.name, weapon: d.weapon, armour: d.armour, shield: d.shield });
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
    default:
      return 'Unknown action.';
  }
}

/** Soldiers resting at their post drill a little each day (a Barracks is needed), up to the drill cap. */
export function troopsEndOfDay(world: World, realm: Realm): void {
  ensureTroops(world, realm);
  const cfg = world.config.troops;
  if (!buildingsOf(world, realm.id).some((b) => b.built && b.type === 'barracks')) return;
  const cap = cfg.ranks[Math.min(cfg.drillCap, cfg.ranks.length - 1)]!.xp;
  for (const s of realm.squads) {
    if (s.order.kind !== 'post' || s.state !== 'holding') continue;
    for (const v of squadMembersOf(world, s)) if ((v.xp ?? 0) < cap) v.xp = Math.min(cap, (v.xp ?? 0) + cfg.xpPerDrillDay);
  }
}

/** A soldier who leaves the squads hands their gear back to the armoury. */
export function returnKit(realm: Realm, v: Villager): void {
  if (!v.kit) return;
  realm.armoury ??= {};
  for (const s of SLOTS) {
    const id = v.kit[s];
    if (id && id !== 'club') realm.armoury[id] = (realm.armoury[id] ?? 0) + 1;
  }
  delete v.kit;
}
