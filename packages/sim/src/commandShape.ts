// First gate for player commands: every field must have the right type before any rule reads it.
// Commands arrive as JSON from the network, so anything can be in them (wrong types, huge numbers,
// "__proto__" or "constructor" as a resource name). The rules then only check meaning, not shape.
import type { Command, GrandCommand } from '@game/shared';

type Spec = 'int' | 'num' | 'str' | 'bool' | 'obj' | 'arr';
/** A field spec: kind, with "?" = may be missing, "|null" = may be null. */
type Field = `${Spec}${'' | '|null'}${'' | '?'}`;

const VILLAGE: Record<string, Record<string, Field>> = {
  PlaceBuilding: { building: 'str', x: 'int', y: 'int' },
  Demolish: { buildingId: 'int' },
  SetLaw: { law: 'str', on: 'bool' },
  SetWorkforce: { jobs: 'obj', autoAssign: 'str|null?' },
  SquadOrder: { squadId: 'int', order: 'obj' },
  SquadFormation: { squadId: 'int', formation: 'str' },
  SquadStance: { squadId: 'int', stance: 'str' },
  SquadMove: { squadId: 'int', move: 'str' },
  Trade: { resource: 'str', amount: 'num' },
  SetPolicy: { policy: 'obj' },
  ChooseEvent: { uid: 'int', option: 'int' },
  Growth: { action: 'str', rules: 'obj?', buildingId: 'int?', id: 'str?', denId: 'int?' },
  ClearDen: { denId: 'int' },
  MarkClear: { x: 'int', y: 'int', w: 'int?', h: 'int?', on: 'bool' },
  CampOption: { denId: 'int', option: 'str' },
  Troops: { action: 'str', squadId: 'int?', designId: 'int?', design: 'obj?', gear: 'str?' },
  Give: { to: 'int', resource: 'str', amount: 'num' },
  Caravan: { resource: 'str', amount: 'num', dest: 'str?', guard: 'bool?' },
  MarketMove: { resource: 'str', amount: 'num' },
  BuyRequest: { resource: 'str', amount: 'num', maxPrice: 'num', days: 'num' },
  BuyCancel: { id: 'int' },
  OrderAct: { orderId: 'int', action: 'str' },
  TraderDeal: { traderId: 'int', resource: 'str', amount: 'num' },
  Scheme: { to: 'int', kind: 'str' },
  Alliance: { to: 'int', action: 'str' },
  Hamlet: { hamletId: 'int', action: 'str' },
  PeaceDeal: { to: 'int', coin: 'num', takeover: 'bool', reparations: 'bool?', humiliate: 'bool?', embargo: 'bool?', pact: 'bool?', give: 'obj?' },
};
const ORDER: Record<string, Field> = { kind: 'str', x: 'num?', y: 'num?', denId: 'int?', occId: 'int?', hamletId: 'int?', targetRealm: 'int?', battleId: 'int?', foeId: 'int?', face: 'num?', queue: 'bool?' };
const POLICY: Record<string, Field> = { tax: 'int', rations: 'int', workHours: 'int' };
const DESIGN: Record<string, Field> = { name: 'str', weapon: 'str', armour: 'str', shield: 'str' };
const RULES: Record<string, Field> = { build: 'bool?', jobs: 'bool?', trade: 'bool?', events: 'bool?', soldiers: 'bool?', policy: 'bool?', growth: 'bool?', neighbours: 'bool?', only: 'arr?', keepCoin: 'num?', maxTax: 'int?' };

const GRAND: Record<string, Record<string, Field>> = {
  Build: { province: 'int', building: 'str' },
  Develop: { province: 'int', kind: 'str' },
  SetFocus: { field: 'str|null' },
  Recruit: { province: 'int', unit: 'str', count: 'int' },
  MoveArmy: { army: 'int', to: 'int' },
  ArmyStance: { army: 'int', stance: 'str' },
  SplitArmy: { army: 'int' },
  MergeArmies: { armies: 'arr' },
  Diplomacy: { action: 'str', target: 'int' },
  Retrain: { army: 'int', regiment: 'int', unit: 'str' },
  DeclareWar: { target: 'int', goal: 'str', province: 'int|null' },
  OfferPeace: { war: 'int', terms: 'str', provinces: 'arr', gold: 'num?', returns: 'arr?', liberate: 'arr?', clauses: 'arr?', give: 'obj?' },
  EstateAction: { estate: 'str', action: 'str', privilege: 'str?' },
  ChooseEvent: { uid: 'int', option: 'int' },
  Decision: { decision: 'str' },
  Petition: { rank: 'str' },
  Leadership: { province: 'int', action: 'str', gold: 'num?' },
  Directive: { province: 'int', kind: 'str', action: 'str', amount: 'num?', building: 'str?' },
  Tribute: { pay: 'bool' },
  CrownTask: { action: 'str' },
  Defect: {},
  Gift: { gold: 'num' },
  SendLevy: { send: 'bool' },
  ClearLair: { province: 'int' },
  Spy: { target: 'int' },
  Scheme: { target: 'int', scheme: 'str' },
  Band: { action: 'str', to: 'int?' },
  Purse: { action: 'str', gold: 'num' },
  Settle: { province: 'int' },
  StartFaction: { goal: 'str' },
  JoinFaction: { faction: 'int' },
  LeaveFaction: {},
  PressFaction: {},
};

/** Names every plain object already has ("constructor", "__proto__", "toString"...): never valid ids. */
const inherited = (s: string): boolean => s in Object.prototype || s === '__proto__';

/** Largest amount a command may name: far above anything real, small enough that sums stay exact. */
const MAX = 1e9;

function ok(v: unknown, f: Field): boolean {
  if (v === undefined) return f.endsWith('?');
  if (v === null) return f.includes('|null');
  const kind = f.replace('?', '').replace('|null', '') as Spec;
  switch (kind) {
    case 'int': return typeof v === 'number' && Number.isInteger(v) && Math.abs(v) <= MAX;
    case 'num': return typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= MAX;
    case 'str': return typeof v === 'string' && v.length <= 200 && !inherited(v);
    case 'bool': return typeof v === 'boolean';
    case 'obj': return typeof v === 'object' && !Array.isArray(v);
    case 'arr': return Array.isArray(v) && v.length <= 1000;
  }
}

function fields(o: Record<string, unknown>, spec: Record<string, Field>, where: string): string | null {
  for (const [k, f] of Object.entries(spec)) if (!ok(o[k], f)) return `Bad ${where}${k}.`;
  return null;
}

/** Why a village command is malformed, or null when every field has the right type. */
export function commandShapeProblem(c: Command): string | null {
  if (!c || typeof c !== 'object') return 'Bad command.';
  const o = c as unknown as Record<string, unknown>;
  if (typeof o.type !== 'string' || !Object.hasOwn(VILLAGE, o.type)) return 'Unknown command.';
  if (typeof o.actor !== 'string' || !ok(o.realmId, 'int')) return 'Bad command.';
  const bad = fields(o, VILLAGE[o.type]!, '');
  if (bad) return bad;
  switch (c.type) {
    case 'SetWorkforce':
      for (const [k, n] of Object.entries(c.jobs)) if (inherited(k) || !ok(n, 'int') || n < 0) return 'Bad job count.';
      return null;
    case 'SquadOrder': return fields(c.order as unknown as Record<string, unknown>, ORDER, 'order ');
    case 'SetPolicy': return fields(c.policy as unknown as Record<string, unknown>, POLICY, 'policy ');
    case 'Troops': return c.design ? fields(c.design as unknown as Record<string, unknown>, DESIGN, 'design ') : null;
    case 'Growth': {
      if (!c.rules) return null;
      const bad2 = fields(c.rules as unknown as Record<string, unknown>, RULES, 'rule ');
      if (bad2) return bad2;
      return c.rules.only && !c.rules.only.every((s) => ok(s, 'str')) ? 'Bad rule only.' : null;
    }
    default: return null;
  }
}

/** Why a world-map command is malformed, or null when every field has the right type. */
export function grandShapeProblem(c: GrandCommand): string | null {
  if (!c || typeof c !== 'object') return 'Bad command.';
  const o = c as unknown as Record<string, unknown>;
  if (typeof o.type !== 'string' || !Object.hasOwn(GRAND, o.type)) return 'Unknown command.';
  if (typeof o.actor !== 'string') return 'Bad command.';
  const bad = fields(o, GRAND[o.type]!, '');
  if (bad) return bad;
  if (c.type === 'MergeArmies' && !c.armies.every((a) => ok(a, 'int'))) return 'Bad armies.';
  if (c.type === 'OfferPeace' && ![c.provinces, c.returns ?? [], c.liberate ?? []].every((l) => l.every((p) => ok(p, 'int')))) return 'Bad provinces.';
  if (c.type === 'OfferPeace' && !(c.clauses ?? []).every((x) => ok(x, 'str'))) return 'Bad terms.';
  return null;
}
