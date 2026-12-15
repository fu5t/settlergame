// Alliances between player villages in one game. Allies send riders when raiders come
// and share what their scholars learn. Either side can break it at any time.
import { sendEnvoyToRealm, sendSpy } from './intel';
import type { Realm } from '@game/shared';
import { log } from './log';
import { guardsOnDuty } from './monsters';
import { soldierPower } from './squads';
import type { World } from './world';
import { atWar, warAction } from './villagewar';
import { termsAction } from './tradeterms';
import { refuseVillagePeace } from './villagepeace';

const DEFAULTS = { helpShare: 0.35, helpCap: 12, studyBonus: 0.1, maxAllies: 3 };

export function allianceCfg(world: World) {
  return world.config.alliance ?? DEFAULTS;
}

export function alliesOf(world: World, realm: Realm): Realm[] {
  return (realm.allies ?? []).map((id) => world.realms.find((r) => r.id === id)).filter((r): r is Realm => !!r);
}

export function allianceAction(world: World, realm: Realm, to: number, action: 'propose' | 'accept' | 'decline' | 'break' | 'envoy' | 'spy' | 'war' | 'peace' | 'acceptPeace' | 'refusePeace' | 'pact' | 'acceptPact' | 'declinePact' | 'breakPact' | 'embargo' | 'lift'): string | null {
  if (action === 'war' || action === 'peace' || action === 'acceptPeace') return warAction(world, realm, to, action);
  if (action === 'refusePeace') return refuseVillagePeace(world, realm, to);
  if (['pact', 'acceptPact', 'declinePact', 'breakPact', 'embargo', 'lift'].includes(action)) return termsAction(world, realm, to, action);
  const other = world.realms.find((r) => r.id === to);
  if (!other || other.id === realm.id) return 'Pick another village.';
  const cfg = allianceCfg(world);
  realm.allies ??= [];
  other.allies ??= [];
  realm.allyOffers ??= [];
  other.allyOffers ??= [];
  const allied = realm.allies.includes(to);
  switch (action) {
    case 'spy':
      return sendSpy(world, realm, to);
    case 'envoy': {
      const err = sendEnvoyToRealm(world, realm, to);
      if (!err) {
        realm.flags.reached_out ??= 0;
        log(world, realm.id, 'trade', `Your envoy rode to ${other.name}. You will know how they fare for a while.`);
        log(world, other.id, 'trade', `An envoy from ${realm.name} has come to stay a while.`);
      }
      return err;
    }
    case 'propose':
      if (atWar(realm, to)) return `You are at war with ${other.name}: make peace first.`;
      if (allied) return `You are already allied with ${other.name}.`;
      if (realm.allies.length >= cfg.maxAllies) return `You can have at most ${cfg.maxAllies} allies.`;
      if (realm.allyOffers.includes(to)) return allianceAction(world, realm, to, 'accept');
      if (other.allyOffers.includes(realm.id)) return `${other.name} has not answered yet.`;
      other.allyOffers.push(realm.id);
      log(world, realm.id, 'trade', `You offered ${other.name} an alliance.`);
      log(world, other.id, 'trade', `${realm.name} offers you an alliance: their riders would help against raids, and your scholars would learn from each other. Answer in the Economy tab, under Villages in this game.`);
      return null;
    case 'accept':
      if (!realm.allyOffers.includes(to)) return `${other.name} has not offered an alliance.`;
      if (realm.allies.length >= cfg.maxAllies || other.allies.length >= cfg.maxAllies) return `A village can have at most ${cfg.maxAllies} allies.`;
      realm.allyOffers = realm.allyOffers.filter((x) => x !== to);
      other.allyOffers = other.allyOffers.filter((x) => x !== realm.id);
      realm.allies.push(to);
      other.allies.push(realm.id);
      log(world, realm.id, 'trade', `You are now allied with ${other.name}.`);
      log(world, other.id, 'trade', `${realm.name} accepted your alliance.`);
      return null;
    case 'decline':
      if (!realm.allyOffers.includes(to)) return 'There is no offer to decline.';
      realm.allyOffers = realm.allyOffers.filter((x) => x !== to);
      log(world, other.id, 'trade', `${realm.name} turned down your offer of an alliance.`);
      return null;
    case 'break':
      if (!allied) return `You are not allied with ${other.name}.`;
      realm.allies = realm.allies.filter((x) => x !== to);
      other.allies = other.allies.filter((x) => x !== realm.id);
      log(world, realm.id, 'trade', `You broke the alliance with ${other.name}.`);
      log(world, other.id, 'trade', `${realm.name} broke their alliance with you.`);
      return null;
    default:
      return 'Unknown choice.';
  }
}

/** Defence the allies' riders add against a raid on this realm, and who sent them. */
export function allyHelp(world: World, realm: Realm): { total: number; from: string[] } {
  const cfg = allianceCfg(world);
  let total = 0;
  const from: string[] = [];
  for (const ally of alliesOf(world, realm)) {
    const power = guardsOnDuty(world, ally).reduce((s, v) => s + soldierPower(world, v), 0);
    const help = Math.min(cfg.helpCap, power * cfg.helpShare);
    if (help >= 0.5) {
      total += help;
      from.push(ally.name);
    }
  }
  return { total: Math.round(total * 10) / 10, from };
}

/** Study speed from allies (x1.1 per ally by default). */
export function allyStudy(world: World, realm: Realm): number {
  return 1 + allianceCfg(world).studyBonus * alliesOf(world, realm).length;
}
