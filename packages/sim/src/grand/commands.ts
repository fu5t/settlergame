// Players' commands in the grand campaign. The actor is a player id; their
// character decides what they may do.
import { cleanDeal } from './peace';
import { dispatchCommand } from './dispatch';
import { grandShapeProblem } from '../commandShape';
import { taskCommand } from './tasks';
import { defect } from './defect';
import { directiveCommand } from './directives';
import { leadershipCommand, type LeadershipAction } from './control';
import type { GrandCommand, GrandResult, GrandWorld } from '@game/shared';
import { develop, grantPrivilege, startBuilding, takeDecision } from './actions';
import { bandCommand } from './band';
import { petition, playerChar, sendLevy, startFaction } from './player';
import { diplomacy } from './diplomacy';
import { chooseEvent } from './events';
import { declareWar, findPath, offerPeace, recruit, retrain, settle } from './war';
import { cfgOf, glog } from './world';
import { runScheme, sendSpies } from './intel';
import { SUBJECT_ACTIONS, subjectAction } from './subjects';

export function applyGrandCommand(world: GrandWorld, cmd: GrandCommand): GrandResult {
  const shape = grandShapeProblem(cmd);
  if (shape) return { ok: false, error: shape };
  const c = playerChar(world, cmd.actor);
  if (!c) return { ok: false, error: 'You have no character in the world yet.' };
  const cfg = cfgOf(world);
  switch (cmd.type) {
    case 'Build':
      return startBuilding(world, c, cmd.province, cmd.building);
    case 'Develop':
      return develop(world, c, cmd.province, cmd.kind);
    case 'Decision':
      return takeDecision(world, c, cmd.decision);
    case 'Petition':
      return petition(world, c, cmd.rank);
    case 'Leadership':
      return leadershipCommand(world, c.id, cmd.province, cmd.action as LeadershipAction, cmd.gold);
    case 'Dispatch':
      return dispatchCommand(world, c.id, cmd.province);
    case 'Directive':
      return directiveCommand(world, c.id, cmd.province, cmd.kind, cmd.action, cmd.building);
    case 'CrownTask':
      return taskCommand(world, c, cmd.action);
    case 'Defect':
      return defect(world, c);
    case 'Tribute':
      c.tribute = cmd.pay;
      if (c.nation !== null) glog(world, c.nation, 'player', `${c.name} ${cmd.pay ? 'pays tribute to the crown again' : 'withholds tribute from the crown'}.`);
      return { ok: true, message: cmd.pay ? 'You pay tribute: the crown\'s favour grows.' : 'You keep your gold: the crown\'s favour falls each month.' };
    case 'Spy':
      return sendSpies(world, c, cmd.target);
    case 'Scheme':
      return runScheme(world, c, cmd.target, String(cmd.scheme));
    case 'SendLevy':
      return sendLevy(world, c, cmd.send);
    case 'ChooseEvent':
      return chooseEvent(world, c, cmd.uid, cmd.option);
    case 'Gift': {
      const gold = Math.floor(Number(cmd.gold));
      if (!(gold >= 5)) return { ok: false, error: 'Give at least 5 gold.' };
      if (c.gold < gold) return { ok: false, error: `You only have ${Math.floor(c.gold)} gold.` };
      if (c.nation === null || world.nations[c.nation]!.ruler === c.id) return { ok: false, error: 'There is nobody above you to give gifts to.' };
      const n = world.nations[c.nation]!;
      c.gold -= gold;
      n.treasury += gold;
      // Gifts help less the more the crown already likes you.
      const gain = (gold * cfg.player.giftFavour) * (c.favour > 30 ? 0.5 : 1);
      c.favour = Math.min(100, c.favour + gain);
      c.prestige += gold * 0.05;
      glog(world, n.id, 'player', `${c.name} sends a gift of ${gold} gold to the crown.`);
      return { ok: true, message: `The crown thanks you: +${gain.toFixed(1)} favour.` };
    }
    case 'ClearLair':
      return { ok: false, error: 'Lead your war band there yourself: muster it, select it and right-click the lair.' };
    case 'Band':
      return bandCommand(world, c, cmd.action, cmd.to);
    case 'StartFaction':
      return startFaction(world, c, cmd.goal);
    case 'JoinFaction': {
      const f = world.factions.find((x) => x.id === cmd.faction);
      if (!f || f.nation !== c.nation) return { ok: false, error: 'No such faction in your realm.' };
      if (c.faction !== null) return { ok: false, error: 'Leave your faction first.' };
      f.members.push(c.id);
      c.faction = f.id;
      c.favour -= 5;
      return { ok: true, message: `You joined the faction for "${cfg.factionGoals[f.goal]?.name}".` };
    }
    case 'LeaveFaction': {
      const f = world.factions.find((x) => x.id === c.faction);
      if (!f) return { ok: false, error: 'You are in no faction.' };
      f.members = f.members.filter((id) => id !== c.id);
      if (f.leader === c.id) {
        // The most renowned member takes over; with none left, the faction ends (and nobody is left pointing at it).
        const heir = f.members.map((id) => world.characters.find((x) => x.id === id)).filter((x) => x?.alive).sort((a, b) => b!.prestige - a!.prestige)[0];
        if (heir) {
          f.leader = heir.id;
          f.members = f.members.filter((id) => id !== heir.id);
          glog(world, f.nation, 'faction', `${heir.name} takes up the faction when ${c.name} walks away.`);
        } else {
          for (const o of world.characters) if (o.faction === f.id) o.faction = null;
          world.factions = world.factions.filter((x) => x.id !== f.id);
        }
      }
      c.faction = null;
      return { ok: true, message: 'You left the faction.' };
    }
    case 'EstateAction':
      if (cmd.action === 'grant' && cmd.privilege) return grantPrivilege(world, c, cmd.privilege);
      if (cmd.action === 'revoke' && cmd.privilege) return grantPrivilege(world, c, cmd.privilege, true);
      return { ok: false, error: 'Unknown estate action.' };
    case 'SetFocus': {
      if (c.nation === null || world.nations[c.nation]!.ruler !== c.id) return { ok: false, error: 'Only the ruler sets the realm\'s focus.' };
      if (cmd.field !== null && !cfg.schools[cmd.field]) return { ok: false, error: 'Unknown field.' };
      world.nations[c.nation]!.focus = cmd.field;
      return { ok: true };
    }
    case 'Diplomacy':
    case 'Retrain':
    case 'DeclareWar':
    case 'OfferPeace':
    case 'Recruit':
    case 'MoveArmy':
    case 'ArmyStance':
    case 'Settle': {
      // The realm's own business: only its ruler.
      if (c.nation === null || world.nations[c.nation]!.ruler !== c.id) return { ok: false, error: 'Only the ruler can do that.' };
      const n = world.nations[c.nation]!;
      if (cmd.type === 'Diplomacy') return Object.hasOwn(SUBJECT_ACTIONS, cmd.action) ? subjectAction(world, n, cmd.target, cmd.action) : diplomacy(world, n, cmd.target, cmd.action);
      if (cmd.type === 'Retrain') return retrain(world, n, cmd.army, cmd.regiment, cmd.unit);
      if (cmd.type === 'DeclareWar') {
        const t = world.nations[cmd.target];
        if (!t) return { ok: false, error: 'No such realm.' };
        return declareWar(world, n, t, cmd.province ?? undefined);
      }
      if (cmd.type === 'OfferPeace') return offerPeace(world, n, cmd.war, cmd.terms === 'conquer' || cmd.terms === 'tribute' || cmd.terms === 'deal' || cmd.terms === 'accept' || cmd.terms === 'refuse' ? cmd.terms : 'white', cleanDeal(cmd));
      if (cmd.type === 'Settle') return settle(world, n, cmd.province);
      if (cmd.type === 'Recruit') {
        let last: GrandResult = { ok: false, error: 'Nothing raised.' };
        for (let i = 0; i < Math.max(1, Math.min(10, cmd.count)); i++) {
          last = recruit(world, n, cmd.unit, cmd.province);
          if (!last.ok) break;
        }
        return last;
      }
      const army = world.armies.find((a) => a.id === cmd.army && a.nation === n.id && (a.ledBy === undefined || a.ledBy === c.id));
      if (!army) return { ok: false, error: 'No such army.' };
      if (cmd.type === 'ArmyStance') {
        army.stance = cmd.stance;
        return { ok: true };
      }
      if (army.battle !== null) return { ok: false, error: 'That army is in battle.' };
      if (army.retreating) return { ok: false, error: 'That army is retreating and will not listen.' };
      const path = findPath(world, n.id, army.at, cmd.to);
      if (!path.length) return { ok: false, error: 'No way there (you may need military access).' };
      army.path = path;
      army.progress = 0;
      army.siege = null;
      return { ok: true, message: `Marching: ${path.length} provinces.` };
    }
    default:
      return { ok: false, error: 'Not available yet.' };
  }
}
