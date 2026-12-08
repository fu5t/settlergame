// Build tab.
import { costText, missingForCost, type World } from '@game/sim';
import { type Realm } from '@game/shared';
import { buildCategories, lockedCount } from '../ui';
import { resetLocal } from '../connection';
import { S } from './state';
import { $, freshBuild, standalone, store, tokenKey } from './core';
import { escapeHtml, toast, updateHud } from './hud';

// ---- Build tab ----
export function renderBuild(world: World, realm: Realm) {
  const cats = buildCategories(S.config!, realm.unlocked);
  const affordKey = cats.flatMap((c) => c.types.map((t) => missingForCost(world, realm, t).join(','))).join('|');
  const key = `${realm.unlocked.join(',')}#${affordKey}#${S.placing}#${[...freshBuild].join(',')}`;
  if (key === S.buildKey) return;
  S.buildKey = key;
  const el = $('build');
  const openCats = new Set([...el.querySelectorAll<HTMLDetailsElement>('details[data-cat]')].filter((d) => d.open).map((d) => d.dataset.cat!));
  const first = el.childElementCount === 0;
  el.innerHTML =
    cats
      .map((c) => {
        const items = c.types
          .map((type) => {
            const def = S.config!.buildings[type]!;
            const missing = new Set(missingForCost(world, realm, type).map((m) => m.split(' ').slice(1).join(' ')));
            const cost = Object.entries(def.cost)
              .filter(([, n]) => n > 0)
              .map(([r, n]) => {
                const name = S.config!.resources[r]?.name.toLowerCase() ?? r;
                return missing.has(name) ? `<span class="need">${n} ${name}</span>` : `${n} ${name}`;
              })
              .join(', ');
            const extra = [def.workers ? `${def.workers} workers` : '', def.upkeep ? `upkeep ${def.upkeep} coin/day` : ''].filter(Boolean).join(', ');
            const need = missingForCost(world, realm, type);
            const cls = [S.placing === type ? 'on' : '', freshBuild.has(type) ? 'fresh' : ''].filter(Boolean).join(' ');
            const title = need.length ? `${def.name}: need ${need.join(', ')} more.` : `Click, then click a grass tile near your town hall. Costs ${costText(world, type) || 'nothing'}, paid when placed. Hold Shift to place several.`;
            return `<button data-build="${type}" class="${cls}" title="${escapeHtml(title)}"${need.length ? ' data-short="1"' : ''}><span>${def.name}${freshBuild.has(type) ? ' <span class="small" style="color:var(--accent)">NEW</span>' : ''}</span><span class="cost">${cost || 'free'}</span><span class="desc">${def.desc}${extra ? ` (${extra})` : ''}</span></button>`;
          })
          .join('');
        const open = first || openCats.has(c.name) || c.types.some((t) => freshBuild.has(t));
        return `<details class="cat" data-cat="${c.name}"${open ? ' open' : ''}><summary>${c.name} (${c.types.length})</summary><div class="build">${items}</div></details>`;
      })
      .join('') + `<div class="muted small" style="margin-top:8px">${lockedCount(S.config!, realm.unlocked, realm.founders)} more buildings unlock as you build.</div>`;
  if (standalone) el.insertAdjacentHTML('beforeend', `<button id="reset-world" class="small" style="margin-top:8px" title="Throw this world away and start again.">Start a new world</button>`);
}
$('build').addEventListener('click', (e) => {
  const t = e.target as HTMLElement;
  if (t.id === 'reset-world') {
    resetLocal();
    store?.removeItem(tokenKey);
    location.reload();
    return;
  }
  const b = t.closest<HTMLButtonElement>('button[data-build]');
  if (!b) return;
  const type = b.dataset.build!;
  freshBuild.delete(type);
  if (b.dataset.short) return toast(b.title);
  S.placing = S.placing === type ? null : type;
  S.orderMode = null;
  updateHud();
});
