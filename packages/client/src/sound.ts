// Little sounds, made on the fly with the browser's synthesiser (no sound files):
// a knock when a site is placed, a chime when it is built, a bell for an event,
// a horn for raiders, a fanfare for goals. Off and on from the game menu.
type Cue = 'place' | 'built' | 'event' | 'horn' | 'goal' | 'birth' | 'death' | 'season' | 'coin' | 'click';

let ac: AudioContext | null = null;
let master: GainNode | null = null;
const last: Partial<Record<Cue, number>> = {};
const KEY = 'untitled-sound';

function store(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function soundOn(): boolean {
  return store()?.getItem(KEY) !== 'off';
}

export function setSound(on: boolean): void {
  store()?.setItem(KEY, on ? 'on' : 'off');
  if (master) master.gain.value = on ? 0.35 : 0;
}

/** Browsers only allow sound after the player has clicked or pressed a key. */
export function unlockSound(): void {
  if (ac) {
    if (ac.state === 'suspended') void ac.resume();
    return;
  }
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return;
  ac = new Ctor();
  master = ac.createGain();
  master.gain.value = soundOn() ? 0.35 : 0;
  master.connect(ac.destination);
  startMusic();
}

function tone(freq: number, at: number, dur: number, type: OscillatorType = 'sine', vol = 0.5, slideTo?: number): void {
  if (!ac || !master) return;
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, at);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, at + dur);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(vol, at + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g).connect(master);
  o.start(at);
  o.stop(at + dur + 0.05);
}

function noise(at: number, dur: number, vol: number, lowpass: number): void {
  if (!ac || !master) return;
  const len = Math.max(1, Math.floor(ac.sampleRate * dur));
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const d = buf.getChannelData(0);
  // A fixed pattern is enough for a knock; no need for real randomness.
  for (let i = 0; i < len; i++) d[i] = (Math.sin(i * 12.9898) * 43758.5453) % 1 * (1 - i / len);
  const src = ac.createBufferSource();
  src.buffer = buf;
  const f = ac.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = lowpass;
  const g = ac.createGain();
  g.gain.value = vol;
  src.connect(f).connect(g).connect(master);
  src.start(at);
}

export function play(cue: Cue): void {
  if (!ac || !master || !soundOn() || ac.state !== 'running') return;
  const now = ac.currentTime;
  // The same sound at most every 0.35 s, so a burst of log lines does not become noise.
  if ((last[cue] ?? -1) > now - 0.35) return;
  last[cue] = now;
  switch (cue) {
    case 'click':
      tone(660, now, 0.05, 'square', 0.08);
      break;
    case 'place':
      noise(now, 0.08, 0.5, 900);
      tone(140, now, 0.12, 'sine', 0.4, 90);
      noise(now + 0.12, 0.06, 0.35, 900);
      break;
    case 'built':
      tone(523, now, 0.3, 'triangle', 0.25);
      tone(784, now + 0.12, 0.4, 'triangle', 0.25);
      break;
    case 'event':
      tone(880, now, 0.9, 'sine', 0.22);
      tone(1320, now, 0.6, 'sine', 0.1);
      break;
    case 'horn':
      tone(196, now, 0.7, 'sawtooth', 0.12, 185);
      tone(147, now + 0.5, 0.9, 'sawtooth', 0.12, 140);
      break;
    case 'goal':
      tone(523, now, 0.18, 'square', 0.1);
      tone(659, now + 0.14, 0.18, 'square', 0.1);
      tone(784, now + 0.28, 0.45, 'square', 0.12);
      break;
    case 'birth':
      tone(1046, now, 0.25, 'sine', 0.12);
      break;
    case 'death':
      tone(220, now, 0.8, 'sine', 0.18, 180);
      break;
    case 'season':
      [392, 494, 587, 784].forEach((f, i) => tone(f, now + i * 0.11, 0.5, 'triangle', 0.12));
      break;
    case 'coin':
      tone(1568, now, 0.08, 'square', 0.06);
      tone(2093, now + 0.06, 0.12, 'square', 0.06);
      break;
  }
}

/** The sound for a log line of the player's village, if any. */
export function cueFor(type: string, message: string): Cue | null {
  if (type === 'placed') return 'place';
  if (type === 'built') return 'built';
  if (type === 'event') return 'event';
  if (type === 'raid' && /coming|Warning|pours|horde/i.test(message)) return 'horn';
  if (type === 'unlock' && /Goal reached/.test(message)) return 'goal';
  if (type === 'birth') return 'birth';
  if (type === 'death' || type === 'starvation') return 'death';
  if (type === 'season') return 'season';
  if (type === 'trade' && /sold|came back/i.test(message)) return 'coin';
  return null;
}

// ---- Music: a quiet, endless tune made on the fly (no recordings) ----
// A soft pad holds a chord for a few bars while a plucked melody wanders over a
// pentatonic scale. The season picks the key and mood. Off and on from the menu.
const MUSIC_KEY = 'untitled-music';
let musicGain: GainNode | null = null;
let musicTimer: number | null = null;
let nextNote = 0;
let step = 0;
let season = 0;
let seed = 1;

export function musicOn(): boolean {
  return store()?.getItem(MUSIC_KEY) !== 'off';
}

function rnd(): number {
  // A small, fixed pseudo-random sequence: the tune differs bar to bar but costs nothing.
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
}

// Root notes and scales per season (spring bright, summer warm, autumn wistful, winter still).
const KEYS: { root: number; scale: number[]; tempo: number }[] = [
  { root: 293.66, scale: [0, 2, 4, 7, 9, 12, 14], tempo: 0.42 },
  { root: 261.63, scale: [0, 2, 4, 7, 9, 12, 14], tempo: 0.38 },
  { root: 220.0, scale: [0, 3, 5, 7, 10, 12, 15], tempo: 0.46 },
  { root: 196.0, scale: [0, 3, 5, 7, 10, 12, 15], tempo: 0.55 },
];
const CHORDS = [
  [0, 4, 7],
  [5, 9, 12],
  [7, 11, 14],
  [-3, 0, 4],
];

function hz(root: number, semis: number): number {
  return root * Math.pow(2, semis / 12);
}

function pluck(freq: number, at: number, vol: number): void {
  if (!ac || !musicGain) return;
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.type = 'triangle';
  o.frequency.setValueAtTime(freq, at);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(vol, at + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, at + 1.4);
  o.connect(g).connect(musicGain);
  o.start(at);
  o.stop(at + 1.5);
}

function pad(freqs: number[], at: number, dur: number): void {
  if (!ac || !musicGain) return;
  for (const f of freqs) {
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(f / 2, at);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(0.05, at + dur * 0.3);
    g.gain.linearRampToValueAtTime(0.0001, at + dur);
    o.connect(g).connect(musicGain);
    o.start(at);
    o.stop(at + dur + 0.1);
  }
}

function schedule(): void {
  if (!ac || !musicGain || ac.state !== 'running') return;
  const key = KEYS[season] ?? KEYS[0]!;
  while (nextNote < ac.currentTime + 1.2) {
    const bar = Math.floor(step / 8);
    if (step % 32 === 0) {
      const chord = CHORDS[Math.floor(rnd() * CHORDS.length)]!;
      pad(chord.map((s) => hz(key.root, s)), nextNote, key.tempo * 32);
    }
    // Sparse melody: rests are part of the tune; phrases end on the root.
    const end = step % 8 === 7;
    if (end ? bar % 2 === 1 : rnd() < 0.45) {
      const deg = end ? 0 : key.scale[Math.floor(rnd() * key.scale.length)]!;
      pluck(hz(key.root * 2, deg), nextNote, 0.07 + rnd() * 0.04);
    }
    nextNote += key.tempo;
    step += 1;
  }
}

/** Tell the music which season it is (0 spring .. 3 winter). */
export function setMusicSeason(s: number): void {
  season = s;
}

export function setMusic(on: boolean): void {
  store()?.setItem(MUSIC_KEY, on ? 'on' : 'off');
  startMusic();
}

/** Start (or stop) the music to match the setting; call after the first click. */
export function startMusic(): void {
  if (!ac || !master) return;
  if (!musicGain) {
    musicGain = ac.createGain();
    musicGain.connect(ac.destination);
  }
  musicGain.gain.value = musicOn() ? 0.22 : 0;
  if (musicOn() && musicTimer === null) {
    nextNote = ac.currentTime + 0.3;
    musicTimer = window.setInterval(schedule, 300);
  } else if (!musicOn() && musicTimer !== null) {
    window.clearInterval(musicTimer);
    musicTimer = null;
  }
}
