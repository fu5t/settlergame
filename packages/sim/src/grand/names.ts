// Name generators per race (original syllables; nothing borrowed from other games).

const SYL: Record<string, { start: string[]; mid: string[]; end: string[]; given: string[]; family: string[] }> = {
  humans: {
    start: ['Ald', 'Bran', 'Cor', 'Dun', 'Ever', 'Fair', 'Gal', 'Hart', 'Iver', 'Kest', 'Lor', 'Marl', 'Nor', 'Oak', 'Pell', 'Red', 'Sal', 'Thorn', 'Ul', 'Vel', 'Wes', 'Yor', 'Ash', 'Ben', 'Crow'],
    mid: ['', '', 'en', 'ar', 'el', 'is', 'on', 'ow'],
    end: ['ford', 'mere', 'ton', 'wick', 'march', 'vale', 'holm', 'bury', 'stead', 'gate', 'moor', 'field', 'haven', 'reach', 'ley'],
    given: ['Aldric', 'Bera', 'Cedric', 'Daria', 'Edwin', 'Fenna', 'Garran', 'Hilde', 'Ivo', 'Jessa', 'Konrad', 'Liese', 'Matthis', 'Nell', 'Osric', 'Petra', 'Roland', 'Sabine', 'Tobias', 'Ulla', 'Wendel', 'Ysolde'],
    family: ['Ashgrove', 'Blackmere', 'Coldwater', 'Dunmarch', 'Elmsworth', 'Fairholt', 'Greyhart', 'Hollins', 'Ironside', 'Lindqvist', 'Morrow', 'Northam', 'Redcliff', 'Stanwick', 'Varn'],
  },
  dwarves: {
    start: ['Bar', 'Dur', 'Gor', 'Khaz', 'Thor', 'Brom', 'Grim', 'Dral', 'Kor', 'Mor', 'Thrun', 'Bal', 'Hald', 'Rok', 'Zund'],
    mid: ['', 'a', 'u', 'o', 'ak', 'um'],
    end: ['hold', 'grund', 'dal', 'heim', 'gar', 'dum', 'forge', 'deep', 'karak', 'stone', 'helm', 'vault'],
    given: ['Borin', 'Dagna', 'Grundi', 'Hilka', 'Korri', 'Marta', 'Nordri', 'Odda', 'Rurik', 'Sigga', 'Thrain', 'Ulfa', 'Vigdis', 'Brokk', 'Dvala'],
    family: ['Anvilborn', 'Coalbeard', 'Deepdelver', 'Flintfist', 'Goldvein', 'Hammerfall', 'Ironjaw', 'Runecutter', 'Stonehelm', 'Tinkerhand'],
  },
  elves: {
    start: ['Ael', 'Cael', 'Eir', 'Fae', 'Gal', 'Ith', 'Lae', 'Mir', 'Nae', 'Syl', 'Thal', 'Ver', 'Yl', 'Ore', 'Elu'],
    mid: ['a', 'e', 'i', 'ia', 'ae', 'or', 'an', 'il'],
    end: ['wen', 'thil', 'dor', 'nor', 'las', 'mere', 'thas', 'rien', 'ndal', 'lith', 'vael', 'sora'],
    given: ['Aelith', 'Caelan', 'Eirwyn', 'Faelar', 'Ilyra', 'Lethiel', 'Miriel', 'Naevys', 'Sylvar', 'Thalion', 'Vaela', 'Ylris', 'Oreth', 'Ilaen'],
    family: ['of the Silver Bough', 'Dawnleaf', 'Moonbrook', 'Starweave', 'Thornsong', 'Whisperwind', 'Duskmantle', 'Highbloom'],
  },
  orcs: {
    start: ['Gor', 'Ug', 'Kru', 'Mog', 'Zar', 'Grak', 'Bol', 'Dra', 'Ruk', 'Skar', 'Thak', 'Vrog', 'Ghaz', 'Nar', 'Ur'],
    mid: ['', 'a', 'u', 'ok', 'ag', 'z'],
    end: ['gash', 'mar', 'rok', 'tuk', 'grim', 'zug', 'bad', 'gor', 'ruk', 'ka', 'thar'],
    given: ['Grasha', 'Ukhtar', 'Morga', 'Zurok', 'Bolga', 'Drakka', 'Rukhar', 'Skagga', 'Thokk', 'Vrasha', 'Gorza', 'Nagru'],
    family: ['Bloodtusk', 'Skullsplitter', 'Ironhide', 'Stormcaller', 'Bonegnaw', 'Ashfang', 'Redmaw', 'Wolfrider'],
  },
  halflings: {
    start: ['Bram', 'Cob', 'Dimp', 'Fen', 'Hob', 'Lark', 'Mead', 'Nib', 'Pud', 'Rush', 'Tum', 'Wil', 'Bris', 'Clover', 'Har'],
    mid: ['', '', 'ble', 'ly', 'er'],
    end: ['bottom', 'dale', 'brook', 'burrow', 'hill', 'wick', 'hollow', 'green', 'bank', 'field', 'by'],
    given: ['Bodo', 'Daisy', 'Fosco', 'Hilly', 'Lotho', 'Milo', 'Peony', 'Rosie', 'Tobold', 'Wilma', 'Poppy', 'Ferdi'],
    family: ['Applebough', 'Brandywine', 'Goodbarrel', 'Hornblower', 'Longbottom', 'Proudfoot', 'Thistlewood', 'Underhill', 'Tealeaf'],
  },
};

const SEA_A = ['Grey', 'Sapphire', 'Stormy', 'Silent', 'Wide', 'Amber', 'Western', 'Eastern', 'Cold', 'Salt', 'Glass', 'Sunken', 'Whale', 'Kraken', 'Pearl', 'Mist'];
const SEA_B = ['Sea', 'Gulf', 'Straits', 'Bay', 'Deep', 'Waters', 'Sound', 'Reach'];

function pick<T>(rng: () => number, list: T[]): T {
  return list[Math.floor(rng() * list.length)]!;
}

export function placeName(rng: () => number, race: string, used: Set<string>): string {
  const s = SYL[race] ?? SYL.humans!;
  for (let i = 0; i < 30; i++) {
    const n = pick(rng, s.start) + pick(rng, s.mid) + pick(rng, s.end);
    const name = n.charAt(0).toUpperCase() + n.slice(1).toLowerCase();
    if (!used.has(name)) {
      used.add(name);
      return name;
    }
  }
  const fallback = `${pick(rng, s.start)}${used.size}`;
  used.add(fallback);
  return fallback;
}

export function seaName(rng: () => number, used: Set<string>): string {
  for (let i = 0; i < 30; i++) {
    const name = `The ${pick(rng, SEA_A)} ${pick(rng, SEA_B)}`;
    if (!used.has(name)) {
      used.add(name);
      return name;
    }
  }
  return `The Sea ${used.size}`;
}

export function personName(rng: () => number, race: string): { name: string; dynasty: string } {
  const s = SYL[race] ?? SYL.humans!;
  return { name: pick(rng, s.given), dynasty: pick(rng, s.family) };
}

/** "Dun" + "march" style adjective: "Dunmarchian". */
export function adjectiveOf(name: string): string {
  const base = name.replace(/\s.*$/, '');
  if (/[aeiou]$/.test(base)) return `${base}n`;
  if (/(land|hold|holm|heim)$/.test(base)) return `${base}er`;
  return `${base}ish`;
}
