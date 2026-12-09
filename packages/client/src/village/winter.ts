// The end-of-winter pop-up: the village is told it survived the winter, with a few figures.
import { type Realm } from '@game/shared';
import { S } from './state';
import { $ } from './core';

let shownId = -1;
let started = false;

/** Called on every snapshot: opens the pop-up once for each new winter report. */
export function checkWinterPopup(realm: Realm | undefined): void {
  const w = realm?.winterReport;
  if (!w) return;
  // The first snapshot after joining only records the report, so old ones do not pop up again.
  if (!started) {
    started = true;
    shownId = w.id;
    return;
  }
  if (w.id === shownId || !S.snap) return;
  shownId = w.id;
  const m = $('modal');
  const d = w.unrest - w.unrestStart;
  const dead = w.deaths;
  const verdict = dead === 0 ? 'Nobody was lost to the cold and hunger.' : dead === 1 ? 'One villager was lost, and is remembered.' : `${dead} villagers were lost, and are remembered.`;
  m.innerHTML = `<div class="box"><b style="font-size:15px">Spring comes: the village survived the winter!</b>
    <div style="margin-top:6px">Winter of year ${w.year} is over. ${verdict}</div>
    <div class="small" style="margin-top:6px">People: ${w.popStart} → ${w.pop}<br>Deaths this winter: ${dead}<br>Food in store: ${w.food}<br>Firewood left: ${w.fuel}<br>Unrest: ${w.unrestStart} → ${w.unrest} (${d > 0 ? '+' : ''}${d})</div>
    <div class="btns"><button id="close-winter" class="on">Onward to spring</button></div></div>`;
  m.classList.remove('hidden');
  m.onclick = (e) => {
    if ((e.target as HTMLElement).id === 'close-winter') m.classList.add('hidden');
  };
}
