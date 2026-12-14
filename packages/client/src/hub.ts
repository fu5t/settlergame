// The launcher (hub): the first screen when the game link is opened.
// Play single-player, host a game for friends, join one (open list or invite
// link), pick the people you start as, and read how the game works.
import PATCHNOTES from '../../../PATCHNOTES.md?raw';
import type { GameInfo } from '@game/shared';
import { defaultConfig } from '@game/sim';
import { creativeHub } from './creative';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function storage(): Storage | null {
  try {
    localStorage.setItem('__t', '1');
    return localStorage;
  } catch {
    return null;
  }
}
const store = storage();

// ---- Remembered choices ----

export interface MyGame {
  id: string;
  name: string;
  solo: boolean;
  code?: string;
  /** Last played (ms since 1970, from the browser clock). */
  at: number;
}
const GAMES_KEY = 'untitled-my-games';

export function myGames(): MyGame[] {
  try {
    return (JSON.parse(store?.getItem(GAMES_KEY) ?? '[]') as MyGame[]).sort((a, b) => b.at - a.at);
  } catch {
    return [];
  }
}

export function rememberGame(g: MyGame): void {
  const rest = myGames().filter((x) => x.id !== g.id);
  store?.setItem(GAMES_KEY, JSON.stringify([g, ...rest].slice(0, 12)));
}

function forgetGame(id: string): void {
  store?.setItem(GAMES_KEY, JSON.stringify(myGames().filter((x) => x.id !== id)));
}

export function chosenPeople(): { people: string; sub: string; name: string } {
  const peoples = defaultConfig().peoples;
  const people = store?.getItem('untitled-people') ?? peoples.default;
  const kind = peoples.kinds[people] ?? peoples.kinds[peoples.default]!;
  const sub = store?.getItem('untitled-sub') ?? '';
  return { people: peoples.kinds[people] ? people : peoples.default, sub: kind.subraces[sub] ? sub : Object.keys(kind.subraces)[0]!, name: store?.getItem('untitled-name') ?? '' };
}

export function choosePeople(people: string, sub: string): void {
  store?.setItem('untitled-people', people);
  store?.setItem('untitled-sub', sub);
}

export function chooseName(name: string): void {
  store?.setItem('untitled-name', name);
}

/** Where a game is played: this page's address with ?game= (and the invite code). */
export function gameLink(id: string, code?: string): string {
  const u = new URL(location.href);
  u.search = '';
  u.searchParams.set('game', id);
  if (code) u.searchParams.set('code', code);
  return u.toString();
}

function go(id: string, code?: string): void {
  location.href = gameLink(id, code);
}

// ---- Portraits: a big pixel figure for each people (own art) ----

interface Look { skin: string[]; hair: string[]; height: number; build: number; ears: string; tusks: boolean; beard: number }

export function drawPortrait(canvas: HTMLCanvasElement, look: Look, dress: string, skinOverride?: string[], hairOverride?: string[]): void {
  const g = canvas.getContext('2d')!;
  const S = 4;
  g.clearRect(0, 0, canvas.width, canvas.height);
  const p = (x: number, y: number, w: number, h: number, c: string) => {
    g.fillStyle = c;
    g.fillRect(x * S, y * S, w * S, h * S);
  };
  const skin = (skinOverride ?? look.skin)[1] ?? look.skin[0]!;
  const hair = (hairOverride ?? look.hair)[0]!;
  // Figure on a 16 x 24 grid; height and build change its shape.
  const top = look.height >= 1.1 ? 1 : look.height <= 0.8 ? 5 : 3;
  const wide = look.build >= 1.25 ? 1 : 0;
  const cx = 8;
  // Shadow.
  p(3, 23, 10, 1, 'rgba(0,0,0,0.35)');
  // Legs and boots.
  p(cx - 3, 18, 2, 5, '#4a3a2a');
  p(cx + 1, 18, 2, 5, '#4a3a2a');
  p(cx - 3, 22, 2, 1, '#2a1e14');
  p(cx + 1, 22, 2, 1, '#2a1e14');
  // Body (dress) with a belt.
  p(cx - 4 - wide, top + 7, 8 + wide * 2, 11 - (top - 3), dress);
  p(cx - 4 - wide, 15, 8 + wide * 2, 1, '#3a2a1a');
  // Arms.
  p(cx - 5 - wide, top + 8, 1, 7, dress);
  p(cx + 4 + wide, top + 8, 1, 7, dress);
  p(cx - 5 - wide, top + 15, 1, 1, skin);
  p(cx + 4 + wide, top + 15, 1, 1, skin);
  // Head.
  p(cx - 3, top, 6, 6, skin);
  p(cx - 3, top - 1, 6, 2, hair);
  p(cx - 3, top + 1, 1, 2, hair);
  // Eyes.
  p(cx - 2, top + 2, 1, 1, '#1a1a1a');
  p(cx + 1, top + 2, 1, 1, '#1a1a1a');
  // Ears.
  if (look.ears === 'pointed') {
    p(cx - 4, top + 1, 1, 2, skin);
    p(cx + 3, top + 1, 1, 2, skin);
    p(cx - 5, top, 1, 1, skin);
    p(cx + 4, top, 1, 1, skin);
  } else if (look.ears === 'long') {
    p(cx - 4, top, 1, 3, skin);
    p(cx + 3, top, 1, 3, skin);
  } else {
    p(cx - 4, top + 2, 1, 2, skin);
    p(cx + 3, top + 2, 1, 2, skin);
  }
  // Tusks or beard.
  if (look.tusks) {
    p(cx - 2, top + 5, 1, 2, '#f4efe0');
    p(cx + 1, top + 5, 1, 2, '#f4efe0');
  } else if (look.beard >= 0.5) {
    p(cx - 3, top + 4, 6, 3, hair);
    p(cx - 2, top + 7, 4, 1, hair);
  }
}

// ---- How to play ----

/** The newest section of the patch notes, as simple HTML (headings, bullets, bold and italics). */
function whatsNew(): string {
  const lines = PATCHNOTES.split('\n');
  const start = lines.findIndex((l) => l.startsWith('## '));
  if (start < 0) return '';
  const end = lines.findIndex((l, i) => i > start && l.startsWith('## '));
  const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const inline = (t: string) => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\*(.+?)\*/g, '<i>$1</i>').replace(/`(.+?)`/g, '<code>$1</code>');
  let html = `<p><b>${inline(lines[start]!.slice(3))}</b></p>`;
  let inList = false;
  for (const l of lines.slice(start + 1, end < 0 ? undefined : end)) {
    const bullet = l.startsWith('- ');
    if (inList && !bullet) {
      html += '</ul>';
      inList = false;
    }
    if (l.startsWith('### ')) html += `<h4>${inline(l.slice(4))}</h4>`;
    else if (bullet) {
      if (!inList) html += '<ul>';
      inList = true;
      html += `<li>${inline(l.slice(2))}</li>`;
    } else if (l.trim()) html += `<p>${inline(l)}</p>`;
  }
  if (inList) html += '</ul>';
  return html;
}

const GUIDE: { id: string; title: string; body: string }[] = [
  {
    id: 'start',
    title: 'Getting started',
    body: `<p>You lead a small village of about 20 people. It sits inside one of the realms of a big fantasy world, and the realm is ruled by someone else. Your goal is to grow the village and climb: village elder, then reeve, lord, count, councillor, and perhaps one day the throne or a realm of your own.</p>
<p><b>Your first ten minutes:</b></p>
<ol>
<li>Build a <b>Woodcutter</b> near a forest, 3 or 4 <b>Fields</b> and a <b>Fishing hut</b> (Build tab, B). A <b>Quarry</b> near rock.</li>
<li>Open the <b>People</b> tab (P). Everyone has one job. Use + and − to move people. A red pill at the top warns you when someone is idle or has no workplace: press <b>Put everyone to work</b>.</li>
<li>Build <b>Houses</b> so the village can grow. Watch the <b>Food</b> number: it is how many days of food you have left.</li>
<li>Before winter (day 91) fill a <b>Granary</b>. Winter has almost no harvest.</li>
</ol>
<p>Keys: drag or arrow keys move the map, scroll zooms, H jumps home, Space pauses, 1 2 3 set the speed (host only), M opens the world map.</p>`,
  },
  {
    id: 'village',
    title: 'Jobs, skill and tools',
    body: `<p><b>Jobs:</b> people work in four groups: Resources (farming, wood, stone, fish), Crafting (mill, bakery, sawmill, smelter, smithy, healer, scholar, mystic), Building and Soldiers. Moving someone to a new job means retraining: they work slower for a while, more so when they change group.</p>
<p><b>Skill:</b> people get better at their group's work the longer they do it, up to 100. The People tab shows skill as "x/100 (+N% speed)".</p>
<p><b>Tools:</b> a Smithy makes tools from metal (Mine, then Smelter). Workers with tools work much faster. The People tab shows who has none.</p>
<p><b>Workshops need people inside:</b> a Mill or Smithy only works while someone is assigned to that job, and each holds a few workers. Too many people in a job for the buildings you have means some stand around: the warning pill tells you.</p>`,
  },
  {
    id: 'soldiers',
    title: 'Soldiers and monsters',
    body: `<p>Monsters live in dens around your village and raid it. You get a warning about three days before a raid.</p>
<p>Build a <b>Watchtower</b> to open the <b>Soldiers</b> tab (S). Raise soldiers there: every 5 form a squad. Click a squad on the map to select it, then <b>right-click</b> to move it, right-click a den to attack it, or right-click a neighbour village to take it by force. Click your <b>Watchtower</b> (or Barracks) to open the <b>Armoury</b>: pick weapons, armour and shields for each loadout, then equip and promote your squads.</p>
<p>Out in the wider world there are bigger monster lairs. On the world map (M), open the You tab and <b>Muster war band</b>: your soldiers march out as a band. Select it and right-click a province to march; stop on a lair to fight it. Fights last several days and you can march away if it goes badly. A beaten band runs home.</p>`,
  },
  {
    id: 'grow',
    title: 'Growing your village',
    body: `<p>The <b>Town</b> tab (T) is where your village grows beyond farming:</p>
<ul>
<li><b>Town hall:</b> upgrade it (hut, village hall, town hall, keep). Each level unlocks new buildings and studies, more storage, and lets workplaces be upgraded one more level.</li>
<li><b>Building upgrades:</b> click a workplace on the map and press Upgrade: each level works 40% faster.</li>
<li><b>Research:</b> build a School and put Scholars in it. Pick a study: better farming, nets, saws, masonry, ledgers and more.</li>
<li><b>Magic:</b> build a Shrine and put Mystics in it. They gather mana from the land (strong-magic land gives far more). Spend it on spells: bless the fields, ward the village, heal the sick, curse a den.</li>
<li><b>Neighbour villages:</b> small villages near yours. Send gifts, offer a trade pact, ask them to join you once you are bigger, or take them by force with your soldiers. Villages that are yours send food and coin every day and count toward your standing.</li>
</ul>`,
  },
  {
    id: 'world',
    title: 'The world and your rank',
    body: `<p>Press <b>M</b> for the world map: provinces, realms, peoples, faiths, magic and wealth. You are a village leader inside a realm run by the computer.</p>
<p><b>Climbing:</b> prestige comes from a growing village, cleared lairs and good choices in events. Favour comes from paying tribute and sending gifts to the crown. With enough of both, petition the crown (You tab):</p>
<ul>
<li><b>Reeve:</b> the crown's officer for your province. You collect its taxes and keep a share.</li>
<li><b>Lord:</b> you hold a province: its taxes, levies and fort.</li>
<li><b>Count:</b> a whole region, with lords under you.</li>
<li><b>Councillor:</b> a seat at the ruler's table.</li>
<li><b>Ruler:</b> the throne is never given. Win it through a faction, or lead a rising and found your own realm.</li>
</ul>`,
  },
  {
    id: 'friends',
    title: 'Playing with friends',
    body: `<p><b>Host a game</b> in the launcher and send your friends the invite link. Everyone in the same game shares one world: each player leads their own village, possibly inside different realms.</p>
<p>Friends on the same home network can open the link directly.</p>
<p><b>Friends somewhere else</b> need a way in to the host's computer. Two free ways:</p>
<ul>
<li><b>A quick tunnel (easiest for the host):</b> install Cloudflare's free <i>cloudflared</i> once (Windows: <code>winget install Cloudflare.cloudflared</code>), then double-click <b>PLAY-ONLINE.bat</b> in the game folder while the game server runs. It prints a web address ending in <i>trycloudflare.com</i>. Open that address in your own browser, enter your game, and copy the invite link from the ☰ Menu: it now works from anywhere. The address changes each time you start the tunnel.</li>
<li><b>Tailscale (a private network for friends):</b> everyone installs Tailscale and joins the host's network. Friends then use the host's Tailscale address (starts with 100.) instead of the home-network one.</li>
</ul>
<p>Only the host can change the game speed. Single-player games pause while you are away; shared games keep running while the server is on.</p>`,
  },
  { id: 'new', title: "What's new", body: whatsNew() },
];

// ---- The hub screen ----

export function showHub(opts: { standalone: boolean; hasLocalSave: boolean; resetLocal: () => void }): void {
  const peoples = defaultConfig().peoples;
  let choice = chosenPeople();
  const hub = $('hub');
  hub.classList.remove('hidden');
  const games = myGames();
  hub.innerHTML = `
  <div class="hub-wrap">
    <header class="hub-head">
      <div><h1>UNTITLED</h1><div class="muted">A fantasy grand strategy game: lead one village, rise through a realm, and change the world.</div></div>
      <label class="hub-name">Your village's name <input id="hub-name" maxlength="24" placeholder="e.g. Ashford" value="${esc(choice.name)}" /></label>
    </header>
    <div class="hub-cols">
      <section class="hub-card hub-play">
        <h2>Play</h2>
        <div id="hub-continue"></div>
        <button id="hub-solo" class="big on">Single-player</button>
        <div class="muted small">A world of your own with two computer neighbours. It pauses while you are away.${opts.standalone ? ' Saved in this browser.' : ''}</div>
        ${
          opts.standalone
            ? `<div class="hub-note">This is the single-file version: to play with friends, start the game server on your computer (PLAY.bat) and open its address instead.</div>`
            : `<h3>Host a game for friends</h3>
        <div class="row"><input id="host-name" maxlength="32" placeholder="Game name" /><label class="small"><input type="checkbox" id="host-private" checked /> Invite only</label></div>
        <button id="hub-host" class="big">Host game</button>
        <h3>Join with an invite</h3>
        <div class="row"><input id="invite" placeholder="Paste an invite link" /><button id="hub-invite">Join</button></div>
        <h3>Open games on this server</h3>
        <div id="hub-open" class="muted small">Looking...</div>`
        }
        <div id="hub-error" class="error"></div>
      </section>
      <section class="hub-card hub-peoples">
        <h2>Your people</h2>
        <div class="muted small">The people your village starts as. Others may settle with you later, and the realm you are born into is chosen by fate.</div>
        <div id="hub-kinds"></div>
        <div id="hub-kind"></div>
      </section>
      <section class="hub-card hub-guide">
        <h2>How to play</h2>
        <div id="guide-tabs">${GUIDE.map((gd, i) => `<button data-guide="${gd.id}" class="${i === 0 ? 'on' : ''}">${gd.title}</button>`).join('')}</div>
        <div id="guide-body">${GUIDE[0]!.body}</div>
      </section>
    </div>
  </div>`;

  // Continue: your games.
  const cont = $('hub-continue');
  const rows: string[] = [];
  if (opts.standalone && opts.hasLocalSave) rows.push(`<div class="hub-game"><span><b>Your village</b> <span class="muted small">single-player, this browser</span></span><span><button data-go="local" class="on">Continue</button> <button data-reset="1" class="small" title="Throw this world away and start again">New world</button></span></div>`);
  if (!opts.standalone)
    for (const gm of games.filter((x) => x.id !== 'local'))
      rows.push(`<div class="hub-game"><span><b>${esc(gm.name)}</b> <span class="muted small">${gm.solo ? 'single-player' : 'shared'}</span></span><span><button data-go="${esc(gm.id)}" data-code="${esc(gm.code ?? '')}" class="on">Continue</button> <button data-forget="${esc(gm.id)}" class="small" title="Remove from this list">×</button></span></div>`);
  cont.innerHTML = rows.length ? `<h3>Continue</h3>${rows.join('')}` : '';

  // Peoples.
  const renderKinds = () => {
    $('hub-kinds').innerHTML = Object.entries(peoples.kinds)
      .map(([id, k]) => `<button data-kind="${id}" class="${id === choice.people ? 'on' : ''}"><canvas width="64" height="96" data-portrait="${id}"></canvas><span>${esc(k.name)}</span></button>`)
      .join('');
    for (const c of hub.querySelectorAll<HTMLCanvasElement>('canvas[data-portrait]')) {
      const k = peoples.kinds[c.dataset.portrait!]!;
      const firstSub = Object.values(k.subraces)[0]!;
      drawPortrait(c, k.look, firstSub.dress);
    }
    const k = peoples.kinds[choice.people]!;
    const sub = k.subraces[choice.sub]!;
    // Every trait in plain words, compared with an ordinary village (1 = normal).
    const diff = (n: number) => Math.round(Math.abs(n - 1) * 100);
    const say = (n: number, more: string, less: string, why: string): [string, string] | null => (Math.abs(n - 1) < 0.005 ? null : [n > 1 ? more.replace('#', String(diff(n))) : less.replace('#', String(diff(n))), why]);
    const traits = [
      say(k.growth * (sub.growth ?? 1), 'Children come #% faster', 'Children come #% slower', 'How quickly new villagers are born when there is food and free housing.'),
      say(k.appetite * (sub.appetite ?? 1), 'Eat #% more food', 'Eat #% less food', 'Food each person eats per day. Less is better: the same Fields feed more people.'),
      say(k.cold * (sub.cold ?? 1), 'Burn #% more firewood in the cold', 'Burn #% less firewood in the cold', 'Firewood each person needs per day in autumn and winter. Without firewood, people get cold: unrest and sickness rise.'),
      say(k.frailty * (sub.frailty ?? 1), '#% more likely to fall sick', '#% less likely to fall sick', 'Chance of catching an illness each day. Sick people do not work; a Healer treats them.'),
      say(k.might * (sub.might ?? 1), 'Soldiers #% stronger', 'Soldiers #% weaker', 'Fighting power of each soldier against monsters and raiders.'),
    ].filter((x): x is [string, string] => x !== null);
    const work = Object.entries({ ...k.work })
      .map(([job, n]) => [job, n * (sub.work?.[job] ?? 1)] as const)
      .concat(Object.entries(sub.work ?? {}).filter(([j]) => !(j in k.work)))
      .filter(([, n]) => Math.abs(n - 1) >= 0.005)
      .map(([job, n]) => `${defaultConfig().jobs[job]?.name ?? job} ${n > 1 ? `${diff(n)}% faster` : `${diff(n)}% slower`}`);
    const special = Object.values(defaultConfig().buildings).find((b) => b.people?.includes(choice.people));
    $('hub-kind').innerHTML = `
      <div class="hub-kind-top"><canvas width="64" height="96" id="hub-big"></canvas><div><b>${esc(k.name)}</b><div class="small">${esc(k.desc)}</div></div></div>
      <div id="hub-subs">${Object.entries(k.subraces).map(([id, s]) => `<button data-sub="${id}" class="${id === choice.sub ? 'on' : ''}">${esc(s.name)}</button>`).join('')}</div>
      <div class="small"><b>${esc(sub.name)}:</b> ${esc(sub.desc)}</div>
      <div class="small hub-traits">${traits.map(([t, why]) => `<span title="${esc(why)}">${esc(t)}</span>`).join('')}${work.length ? `<span title="How fast they work at these jobs.">Work: ${esc(work.join(', '))}</span>` : ''}</div><div class="muted small">Compared with an ordinary village. Hover a trait for what it means.</div>${special ? `<div class="small" style="margin-top:4px"><b>Special building: ${esc(special.name)}</b> <span class="muted">${esc(special.desc.replace(/^[A-Za-z]+ special: /, ''))}</span></div>` : ''}`;
    drawPortrait($<HTMLCanvasElement>('hub-big'), k.look, sub.dress, sub.skin, sub.hair);
  };
  renderKinds();

  const name = () => {
    const n = $<HTMLInputElement>('hub-name').value.trim();
    chooseName(n);
    return n;
  };
  const error = (m: string) => ($('hub-error').textContent = m);
  const create = async (solo: boolean): Promise<void> => {
    if (!name()) {
      error('Pick a name for your village first (top right).');
      $('hub-name').focus();
      return;
    }
    if (opts.standalone) return go('local');
    try {
      const res = await fetch('/api/games', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ solo, private: solo ? false : $<HTMLInputElement>('host-private').checked, name: solo ? `${name()}'s world` : $<HTMLInputElement>('host-name').value || `${name()}'s game` }) });
      const info = (await res.json()) as GameInfo & { error?: string };
      if (!res.ok || info.error) return void error(info.error ?? 'The server could not make a game.');
      rememberGame({ id: info.id, name: info.name, solo, code: info.code, at: Date.now() });
      go(info.id, info.code);
    } catch {
      error('Could not reach the game server.');
    }
  };

  hub.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const b = t.closest<HTMLElement>('button');
    if (!b) return;
    if (b.dataset.kind) {
      choice = { ...choice, people: b.dataset.kind, sub: Object.keys(peoples.kinds[b.dataset.kind]!.subraces)[0]! };
      choosePeople(choice.people, choice.sub);
      renderKinds();
    } else if (b.dataset.sub) {
      choice = { ...choice, sub: b.dataset.sub };
      choosePeople(choice.people, choice.sub);
      renderKinds();
    } else if (b.dataset.guide) {
      for (const x of hub.querySelectorAll('#guide-tabs button')) x.classList.toggle('on', x === b);
      $('guide-body').innerHTML = GUIDE.find((gd) => gd.id === b.dataset.guide)!.body;
    } else if (b.dataset.go) {
      name();
      go(b.dataset.go, b.dataset.code || undefined);
    } else if (b.dataset.forget) {
      forgetGame(b.dataset.forget);
      b.closest('.hub-game')?.remove();
    } else if (b.dataset.reset) {
      opts.resetLocal();
      location.reload();
    } else if (b.id === 'hub-solo') void create(true);
    else if (b.id === 'hub-host') void create(false);
    else if (b.id === 'hub-invite') {
      const raw = $<HTMLInputElement>('invite').value.trim();
      try {
        const u = new URL(raw, location.href);
        const id = u.searchParams.get('game');
        if (!id) return void error('That does not look like an invite link.');
        if (!name()) return void error('Pick a name for your village first (top right).');
        go(id, u.searchParams.get('code') ?? undefined);
      } catch {
        error('That does not look like an invite link.');
      }
    }
  });

  if (!opts.standalone) {
    void creativeHub(hub.querySelector<HTMLElement>('.hub-cols')!, (id) => {
      name();
      go(id);
    });
    fetch('/api/games')
      .then((r) => r.json() as Promise<GameInfo[]>)
      .then((list) => {
        $('hub-open').innerHTML = list.length
          ? list
              .map((gm) => `<div class="hub-game"><span><b>${esc(gm.name)}</b> <span class="muted small">day ${gm.day}, ${gm.players} player${gm.players === 1 ? '' : 's'}, ${gm.online} online</span></span><button data-go="${esc(gm.id)}">Join</button></div>`)
              .join('')
          : 'No open games right now. Host one!';
      })
      .catch(() => ($('hub-open').textContent = 'Could not reach the game server.'));
  }
}
