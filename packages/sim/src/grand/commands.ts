// Players' commands in the grand campaign. The actor is a player id; their
// character decides what they may do.
import type { GrandCommand, GrandResult, GrandWorld } from '@game/shared';
import { develop, grantPrivilege, startBuilding, takeDecision } from './actions';
import { clearLair, petition, playerChar, startFaction } from './player';
import { cfgOf, glog } from './world';

export function applyGrandCommand(world: GrandWorld, cmd: GrandCommand): GrandResult {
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
    case 'Tribute':
      c.tribute = cmd.pay;
      if (c.nation !== null) glog(world, c.nation, 'player', `${c.name} ${cmd.pay ? 'pays tribute to the crown again' : 'withholds tribute from the crown'}.`);
      return { ok: true, message: cmd.pay ? 'You pay tribute: the crown\'s favour grows.' : 'You keep your gold: the crown\'s favour falls each month.' };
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
      return clearLair(world, c, cmd.province);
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
      if (f.leader === c.id) world.factions = world.factions.filter((x) => x.id !== f.id);
      else f.members = f.members.filter((id) => id !== c.id);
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
    default:
      return { ok: false, error: 'Not available yet.' };
  }
}
