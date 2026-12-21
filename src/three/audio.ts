// Music, ambience and sound effects, all synthesised live with the Web Audio API.
// There are no audio files: every note and splash is generated in code, so there is
// nothing to license (see AUDIO.md). Game code talks to the `audio` singleton through
// small one-line hooks such as `audio.sfx('oar')`.
//
// Browsers only allow sound after a click or key press, so the context is created on
// the first input. M toggles mute, and so does the speaker button; the choice is saved.

export type Scene = 'title' | 'sea' | 'island' | 'silent';

export type Sfx =
  | 'oar' | 'oarWeak' | 'waveWarn' | 'waveHit' | 'rockHit' | 'capsize' | 'breath' | 'arrive'
  | 'cast' | 'bite' | 'hooked' | 'catch' | 'escape'
  | 'dig' | 'treasure' | 'sand' | 'clam' | 'tide' | 'coin' | 'click' | 'select' | 'talk' | 'step' | 'burst' | 'deep' | 'gull' | 'surf' | 'whale' | 'blow' | 'siren' | 'cannon' | 'shark' | 'ice' | 'spout' | 'kelp' | 'vent' | 'bomb' | 'gust' | 'bark' | 'dolphin';

const MUTE_KEY = 'rowboat-voyage-muted';

// ---------------------------------------------------------------- music data
// Notes are MIDI numbers (0 = rest) with lengths in eighth notes.

type Line = [number, number][];
interface Track {
  /** Seconds per eighth note. */
  step: number;
  /** Eighths per bar. */
  bar: number;
  /** Chord per bar: root MIDI note and intervals. */
  chords: [number, number[]][];
  melody: Line;
  /** Lead voice. */
  lead: 'whistle' | 'marimba';
  drums: boolean;
  /** Play the melody only every n-th time round, so it doesn't wear out. */
  melodyEvery: number;
}

const MIN = [0, 3, 7];
const MAJ = [0, 4, 7];

// "Across the Grey" (original): a slow 6/8 shanty in D minor for the open sea.
const SEA: Track = {
  step: 0.2,
  bar: 6,
  chords: [[50, MIN], [50, MIN], [48, MAJ], [48, MAJ], [53, MAJ], [48, MAJ], [50, MIN], [45, MIN], [50, MIN], [50, MIN], [48, MAJ], [48, MAJ], [46, MAJ], [48, MAJ], [45, MIN], [50, MIN]],
  melody: [
    [69, 2], [74, 1], [74, 2], [76, 1], [77, 2], [76, 1], [74, 3],
    [72, 2], [76, 1], [79, 2], [76, 1], [72, 3], [0, 3],
    [77, 2], [81, 1], [79, 2], [77, 1], [76, 2], [74, 1], [72, 3],
    [74, 2], [76, 1], [77, 2], [76, 1], [74, 5], [0, 1],
    [81, 2], [79, 1], [77, 2], [76, 1], [74, 2], [76, 1], [77, 3],
    [79, 2], [77, 1], [76, 2], [72, 1], [76, 3], [0, 3],
    [74, 2], [77, 1], [74, 2], [70, 1], [72, 2], [74, 1], [76, 3],
    [77, 2], [76, 1], [73, 2], [76, 1], [74, 5], [0, 1],
  ],
  lead: 'whistle',
  drums: true,
  melodyEvery: 2,
};

// "Gull Rock" (original): a bright market-day tune in C major, 4/4.
const ISLAND: Track = {
  step: 0.19,
  bar: 8,
  chords: [[48, MAJ], [45, MIN], [53, MAJ], [55, MAJ], [48, MAJ], [45, MIN], [53, MAJ], [48, MAJ]],
  melody: [
    [76, 1], [79, 1], [84, 2], [79, 1], [76, 1], [79, 2],
    [81, 2], [79, 1], [76, 1], [72, 4],
    [77, 1], [81, 1], [84, 2], [81, 1], [77, 1], [76, 2],
    [74, 2], [76, 1], [77, 1], [79, 4],
    [76, 1], [79, 1], [84, 2], [79, 1], [76, 1], [79, 2],
    [81, 2], [84, 1], [83, 1], [81, 4],
    [77, 1], [76, 1], [74, 2], [77, 1], [76, 1], [74, 2],
    [72, 6], [0, 2],
  ],
  lead: 'marimba',
  drums: false,
  melodyEvery: 1,
};

// Title: the sea tune, slower, with only pad and lead.
const TITLE: Track = { ...SEA, step: 0.27, drums: false, melodyEvery: 1 };

const TRACKS: Record<Exclude<Scene, 'silent'>, Track> = { sea: SEA, island: ISLAND, title: TITLE };

const hz = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);

// ---------------------------------------------------------------- engine

class AudioEngine {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private musicBus!: GainNode;
  private sfxBus!: GainNode;
  private ambBus!: GainNode;
  private noise!: AudioBuffer;
  private muted = localStorage.getItem(MUTE_KEY) === '1';
  private button: HTMLButtonElement | null = null;

  private scene: Scene = 'silent';
  private track: Track | null = null;
  private nextStep = 0;
  private stepIndex = 0;
  private melodyIndex = 0;
  private melodyLeft = 0;
  private loops = 0;

  // Ambience voices
  private sea: { gain: GainNode; filter: BiquadFilterNode } | null = null;
  private wind: { gain: GainNode; filter: BiquadFilterNode } | null = null;
  private whirl: { gain: GainNode; osc: OscillatorNode } | null = null;
  private gullTimer = 0;
  private stepTimer = 0;
  private digTimer = 0;
  private reelTimer = 0;
  private lastSfx = new Map<Sfx, number>();

  constructor() {
    const unlock = () => this.start();
    window.addEventListener('pointerdown', unlock, { capture: true });
    window.addEventListener('keydown', unlock, { capture: true });
    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyM' && !e.repeat && !(e.target instanceof HTMLInputElement)) this.toggleMute();
    });
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) void this.ctx.suspend();
      else void this.ctx.resume();
    });
    this.makeButton();
  }

  get isMuted(): boolean {
    return this.muted;
  }

  toggleMute(): void {
    this.muted = !this.muted;
    localStorage.setItem(MUTE_KEY, this.muted ? '1' : '0');
    if (this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : 1, this.ctx.currentTime, 0.05);
    this.paintButton();
  }

  /** Which music and ambience to play. Safe to call every frame. */
  setScene(scene: Scene): void {
    if (scene === this.scene) return;
    this.scene = scene;
    if (!this.ctx) return;
    this.applyScene();
  }

  /** 0..1 how close the boat is to a whirlpool's pull. */
  setWhirlpool(k: number): void {
    if (!this.ctx || !this.whirl) return;
    const t = this.ctx.currentTime;
    this.whirl.gain.gain.setTargetAtTime(Math.min(1, k) * 0.5, t, 0.3);
    this.whirl.osc.frequency.setTargetAtTime(38 + k * 22, t, 0.3);
  }

  /** 0..1 how rough the sea is right now (big swells nearby). Raises surf and wind. */
  setRoughness(k: number): void {
    if (!this.ctx || !this.sea || !this.wind || this.scene !== 'sea') return;
    const t = this.ctx.currentTime;
    this.wind.gain.gain.setTargetAtTime(0.05 + k * 0.18, t, 0.5);
    this.wind.filter.frequency.setTargetAtTime(500 + k * 900, t, 0.5);
  }

  /** Call each frame while walking; plays a footstep on the sand at walking pace. */
  walking(dt: number, moving: boolean): void {
    if (!moving) {
      this.stepTimer = 0.1;
      return;
    }
    this.stepTimer -= dt;
    if (this.stepTimer <= 0) {
      this.stepTimer = 0.34;
      this.sfx('step');
    }
  }

  /** Call each frame while holding E to dig; plays a shovel scrape per scoop. */
  digging(dt: number): void {
    this.digTimer -= dt;
    if (this.digTimer <= 0) {
      this.digTimer = 0.42;
      this.sfx('dig');
    }
  }

  /** Call each frame while reeling; the reel clicks faster while you hold. */
  reeling(dt: number, holding: boolean): void {
    this.reelTimer -= dt;
    if (this.reelTimer > 0) return;
    this.reelTimer = holding ? 0.06 : 0.16;
    if (!this.ready()) return;
    const c = this.ctx!;
    const t = c.currentTime;
    const o = c.createOscillator();
    o.type = 'square';
    o.frequency.value = holding ? 2400 : 1800;
    const g = this.env(t, 0.001, 0.02, holding ? 0.05 : 0.03);
    o.connect(g).connect(this.hp(2000)).connect(this.sfxBus);
    o.start(t);
    o.stop(t + 0.05);
  }

  sfx(name: Sfx, opts: { pan?: number; strength?: number } = {}): void {
    if (!this.ready()) return;
    const c = this.ctx!;
    const t = c.currentTime;
    // Don't stack identical sounds fired in the same instant.
    if ((this.lastSfx.get(name) ?? -1) > t - 0.03) return;
    this.lastSfx.set(name, t);
    const out = this.panner(opts.pan ?? 0);
    const s = opts.strength ?? 1;
    switch (name) {
      case 'oar':
      case 'oarWeak': {
        // The blade going in: a short watery slosh, then the pull.
        const weak = name === 'oarWeak';
        this.noiseBurst(t, { type: 'bandpass', from: 1400, to: 380, q: 1.2, attack: 0.01, length: 0.32, gain: weak ? 0.22 : 0.4 }, out);
        this.noiseBurst(t + 0.05, { type: 'lowpass', from: 600, to: 200, q: 0.7, attack: 0.08, length: 0.45, gain: weak ? 0.12 : 0.22 }, out);
        this.tone(t, { type: 'sine', from: 140, to: 90, attack: 0.005, length: 0.12, gain: 0.12 }, out);
        // Wood creak on a good stroke.
        if (!weak && Math.random() < 0.35) this.tone(t + 0.1, { type: 'sawtooth', from: 210 + Math.random() * 60, to: 170, attack: 0.04, length: 0.18, gain: 0.025, lp: 900 }, out);
        break;
      }
      case 'waveWarn':
        // A swell building out at sea: low roar that rises.
        this.noiseBurst(t, { type: 'lowpass', from: 150, to: 900, q: 0.8, attack: 1.4, length: 2.4, gain: 0.35 * s }, out);
        this.tone(t, { type: 'sine', from: 55, to: 70, attack: 1.2, length: 2.2, gain: 0.18 * s }, out);
        break;
      case 'waveHit':
        // Crash over the bow.
        this.noiseBurst(t, { type: 'lowpass', from: 5000, to: 300, q: 0.5, attack: 0.02, length: 1.8, gain: 0.8 * s }, out);
        this.noiseBurst(t + 0.05, { type: 'highpass', from: 3000, to: 1500, q: 0.5, attack: 0.05, length: 1.0, gain: 0.25 * s }, out);
        this.tone(t, { type: 'sine', from: 80, to: 35, attack: 0.01, length: 0.8, gain: 0.5 * s }, out);
        break;
      case 'ice':
        // Hull on ice: a glassy crack, a grinding scrape and a hollow knock.
        this.noiseBurst(t, { type: 'highpass', from: 5200, to: 2600, q: 1.2, attack: 0.002, length: 0.25, gain: 0.45 * s }, out);
        this.noiseBurst(t + 0.03, { type: 'bandpass', from: 900, to: 400, q: 2.5, attack: 0.05, length: 0.9, gain: 0.35 * s }, out);
        this.tone(t, { type: 'triangle', from: 140, to: 60, attack: 0.002, length: 0.4, gain: 0.5 * s }, out);
        this.tone(t + 0.01, { type: 'sine', from: 2400, to: 1900, attack: 0.002, length: 0.2, gain: 0.05 * s }, out);
        break;
      case 'spout':
        // A waterspout: a deep howling roar with spray hissing through it.
        this.noiseBurst(t, { type: 'bandpass', from: 220, to: 520, q: 1.4, attack: 0.9, length: 3.2, gain: 0.5 * s }, out);
        this.noiseBurst(t + 0.2, { type: 'highpass', from: 2800, to: 1800, q: 0.5, attack: 0.6, length: 2.6, gain: 0.12 * s }, out);
        this.tone(t, { type: 'sawtooth', from: 70, to: 95, attack: 0.8, length: 3.0, gain: 0.05 * s, lp: 400 }, out);
        break;
      case 'vent':
        // A sea-bed vent: a rising boil, then the roar and hiss of steam.
        this.noiseBurst(t, { type: 'lowpass', from: 300, to: 900, q: 1.2, attack: 0.6, length: 2.4, gain: 0.45 * s }, out);
        this.noiseBurst(t + 0.3, { type: 'highpass', from: 4000, to: 2200, q: 0.6, attack: 0.4, length: 2.2, gain: 0.22 * s }, out);
        this.tone(t, { type: 'sine', from: 45, to: 38, attack: 0.5, length: 2.4, gain: 0.25 * s }, out);
        break;
      case 'bomb':
        // A burning rock: a falling whistle, then a deep boom and hiss.
        this.tone(t, { type: 'sine', from: 1300, to: 380, attack: 0.05, length: 0.9, gain: 0.08 * s }, out);
        this.tone(t + 0.85, { type: 'sine', from: 70, to: 30, attack: 0.01, length: 1.0, gain: 0.7 * s }, out);
        this.noiseBurst(t + 0.85, { type: 'lowpass', from: 2400, to: 200, q: 0.6, attack: 0.01, length: 1.6, gain: 0.6 * s }, out);
        this.noiseBurst(t + 1.0, { type: 'highpass', from: 3500, to: 1800, q: 0.5, attack: 0.1, length: 1.4, gain: 0.15 * s }, out);
        break;
      case 'gust':
        // A squall: a rising whistle of wind, then a buffeting roar with spray in it.
        this.noiseBurst(t, { type: 'bandpass', from: 600, to: 1800, q: 3.5, attack: 0.8, length: 2.6, gain: 0.35 * s }, out);
        this.noiseBurst(t + 0.3, { type: 'lowpass', from: 500, to: 1400, q: 0.7, attack: 0.9, length: 3.0, gain: 0.45 * s }, out);
        this.tone(t, { type: 'sine', from: 520, to: 880, attack: 0.9, length: 2.2, gain: 0.03 * s }, out);
        break;
      case 'kelp':
        // Oars dragging through weed: a wet, slow rustle.
        this.noiseBurst(t, { type: 'bandpass', from: 700, to: 350, q: 1.8, attack: 0.08, length: 0.7, gain: 0.3 * s }, out);
        this.noiseBurst(t + 0.15, { type: 'lowpass', from: 600, to: 200, q: 0.8, attack: 0.1, length: 0.6, gain: 0.2 * s }, out);
        break;
      case 'rockHit':
        // Hull on rock: hollow wooden thunk and a crack.
        this.tone(t, { type: 'triangle', from: 160, to: 70, attack: 0.002, length: 0.35, gain: 0.6 }, out);
        this.tone(t, { type: 'square', from: 420, to: 260, attack: 0.002, length: 0.08, gain: 0.12, lp: 1500 }, out);
        this.noiseBurst(t, { type: 'bandpass', from: 2500, to: 900, q: 1.5, attack: 0.002, length: 0.15, gain: 0.5 }, out);
        this.noiseBurst(t + 0.04, { type: 'lowpass', from: 1800, to: 300, q: 0.7, attack: 0.02, length: 0.6, gain: 0.3 }, out);
        break;
      case 'capsize':
        this.noiseBurst(t, { type: 'lowpass', from: 3000, to: 150, q: 0.6, attack: 0.03, length: 2.2, gain: 0.8 }, out);
        this.tone(t, { type: 'sine', from: 90, to: 30, attack: 0.02, length: 1.6, gain: 0.5 }, out);
        // Sad "wah wah" on the whistle.
        [64, 63, 62].forEach((n, i) => this.whistle(t + 0.5 + i * 0.32, hz(n), i === 2 ? 0.9 : 0.28, 0.13, this.sfxBus));
        break;
      case 'burst':
        // A rushing whoosh and a rising horn note.
        this.noiseBurst(t, { type: 'bandpass', from: 400, to: 2600, q: 0.9, attack: 0.08, length: 0.7, gain: 0.45 }, out);
        this.tone(t, { type: 'sawtooth', from: 180, to: 360, attack: 0.03, length: 0.45, gain: 0.08, lp: 1400 }, out);
        break;
      case 'gull': {
        // Two or three falling cries, thin and nasal, from over the island.
        const n = 2 + Math.floor(Math.random() * 2);
        for (let i = 0; i < n; i++) {
          const f = 1500 + Math.random() * 400;
          this.tone(t + i * 0.24, { type: 'sawtooth', from: f, to: f * 0.62, attack: 0.02, length: 0.2, gain: 0.05 * s, lp: 2600 }, out);
          this.tone(t + i * 0.24, { type: 'sine', from: f * 1.01, to: f * 0.6, attack: 0.02, length: 0.2, gain: 0.05 * s }, out);
        }
        break;
      }
      case 'surf':
        // Waves breaking on a beach somewhere in the murk.
        this.noiseBurst(t, { type: 'lowpass', from: 500, to: 1800, q: 0.6, attack: 0.9, length: 2.2, gain: 0.3 * s }, out);
        this.noiseBurst(t + 0.8, { type: 'highpass', from: 2500, to: 1200, q: 0.5, attack: 0.3, length: 1.4, gain: 0.08 * s }, out);
        break;
      case 'deep':
        // A vast shape below: a long, low groan through the hull and a slow surge of water.
        this.tone(t, { type: 'sine', from: 48, to: 36, attack: 1.2, length: 4.5, gain: 0.45 }, out);
        this.tone(t + 0.4, { type: 'triangle', from: 72, to: 55, attack: 1.0, length: 3.2, gain: 0.08, lp: 300 }, out);
        this.noiseBurst(t + 0.3, { type: 'lowpass', from: 260, to: 120, q: 0.7, attack: 1.6, length: 4.0, gain: 0.3 }, out);
        break;
      case 'whale':
        // A long, rising and falling whale moan, then the rush of a breach.
        this.tone(t, { type: 'sine', from: 180, to: 320, attack: 0.6, length: 2.2, gain: 0.16 * s }, out);
        this.tone(t + 1.4, { type: 'sine', from: 330, to: 150, attack: 0.4, length: 1.8, gain: 0.12 * s }, out);
        this.tone(t, { type: 'triangle', from: 90, to: 160, attack: 0.6, length: 2.4, gain: 0.05 * s, lp: 500 }, out);
        break;
      case 'blow':
        // A whale breaking the surface: a huge splash and the spout's hiss.
        this.noiseBurst(t, { type: 'lowpass', from: 4000, to: 250, q: 0.5, attack: 0.02, length: 2.4, gain: 0.9 * s }, out);
        this.noiseBurst(t + 0.1, { type: 'highpass', from: 2200, to: 900, q: 0.6, attack: 0.15, length: 1.2, gain: 0.25 * s }, out);
        this.tone(t, { type: 'sine', from: 70, to: 28, attack: 0.02, length: 1.4, gain: 0.6 * s }, out);
        break;
      case 'siren': {
        // Far-off voices without words: a slow, wavering melody in fifths.
        const notes = [69, 72, 76, 74, 72];
        notes.forEach((n, i) => {
          const f = hz(n);
          this.tone(t + i * 0.55, { type: 'sine', from: f, to: f * 1.01, attack: 0.25, length: 0.9, gain: 0.06 * s }, out);
          this.tone(t + i * 0.55, { type: 'sine', from: f * 1.5, to: f * 1.49, attack: 0.3, length: 0.8, gain: 0.025 * s }, out);
        });
        break;
      }
      case 'cannon':
        // A distant boom with a long rumble.
        this.tone(t, { type: 'sine', from: 90, to: 32, attack: 0.005, length: 1.2, gain: 0.7 * s }, out);
        this.noiseBurst(t, { type: 'lowpass', from: 1800, to: 120, q: 0.6, attack: 0.005, length: 1.6, gain: 0.6 * s }, out);
        break;
      case 'dolphin':
        // Clicks and rising whistles: a pod chattering.
        for (let i = 0; i < 6; i++) this.noiseBurst(t + i * 0.07, { type: 'bandpass', from: 3500, to: 3000, q: 6, attack: 0.002, length: 0.03, gain: 0.12 * s }, out);
        [0.45, 0.8, 1.2].forEach((d, i) => {
          const f = 1400 + i * 350;
          this.tone(t + d, { type: 'sine', from: f, to: f * 1.7, attack: 0.04, length: 0.32, gain: 0.07 * s }, out);
        });
        break;
      case 'shark':
        // Two low notes, again and again: something circling.
        [40, 41, 40, 41].forEach((n, i) => this.tone(t + i * 0.32, { type: 'triangle', from: hz(n), to: hz(n), attack: 0.02, length: 0.26, gain: 0.22 * s, lp: 400 }, out));
        break;
      case 'breath':
        this.noiseBurst(t, { type: 'bandpass', from: 900, to: 700, q: 2, attack: 0.15, length: 0.5, gain: 0.08 }, out);
        this.noiseBurst(t + 0.6, { type: 'bandpass', from: 800, to: 600, q: 2, attack: 0.15, length: 0.5, gain: 0.07 }, out);
        break;
      case 'arrive':
        // Land ho: a rising fanfare.
        [62, 66, 69, 74].forEach((n, i) => this.whistle(t + i * 0.16, hz(n), i === 3 ? 1.0 : 0.2, 0.14, this.sfxBus));
        [50, 57].forEach((n) => this.pad(t + 0.48, hz(n), 1.6, 0.06, this.sfxBus));
        break;
      case 'cast':
        this.noiseBurst(t, { type: 'highpass', from: 2500, to: 6000, q: 0.7, attack: 0.08, length: 0.35, gain: 0.15 }, out);
        this.plop(t + 0.45, 0.35, out);
        break;
      case 'bite':
        this.plop(t, 0.5, out);
        this.marimba(t + 0.02, hz(88), 0.6, 0.12, this.sfxBus);
        break;
      case 'hooked':
        this.noiseBurst(t, { type: 'bandpass', from: 1200, to: 500, q: 1, attack: 0.01, length: 0.35, gain: 0.35 }, out);
        this.marimba(t, hz(79), 0.4, 0.12, this.sfxBus);
        this.marimba(t + 0.08, hz(84), 0.5, 0.12, this.sfxBus);
        break;
      case 'catch':
        this.noiseBurst(t, { type: 'bandpass', from: 1500, to: 400, q: 0.8, attack: 0.01, length: 0.5, gain: 0.35 }, out);
        [72, 76, 79, 84].forEach((n, i) => this.marimba(t + 0.1 + i * 0.09, hz(n), 0.8, 0.14, this.sfxBus));
        this.sfx('bark'); // the dog is delighted
        break;
      case 'escape':
        this.plop(t, 0.3, out);
        [67, 63].forEach((n, i) => this.marimba(t + 0.05 + i * 0.18, hz(n), 0.6, 0.12, this.sfxBus));
        break;
      case 'dig':
        // Shovel into sand: gritty scrape, then a soft toss.
        this.noiseBurst(t, { type: 'bandpass', from: 3200, to: 1800, q: 0.9, attack: 0.01, length: 0.16, gain: 0.25 }, out);
        this.noiseBurst(t + 0.14, { type: 'lowpass', from: 1500, to: 500, q: 0.6, attack: 0.03, length: 0.22, gain: 0.12 }, out);
        break;
      case 'sand':
        this.noiseBurst(t, { type: 'lowpass', from: 1200, to: 400, q: 0.6, attack: 0.02, length: 0.3, gain: 0.15 }, out);
        break;
      case 'treasure':
        // Lid creak, then a sparkle of coins.
        this.tone(t, { type: 'sawtooth', from: 180, to: 260, attack: 0.1, length: 0.4, gain: 0.04, lp: 1100 }, out);
        [76, 79, 84, 88, 91].forEach((n, i) => this.marimba(t + 0.35 + i * 0.08, hz(n), 1.0, 0.13, this.sfxBus));
        for (let i = 0; i < 6; i++) this.clink(t + 0.4 + i * 0.07 + Math.random() * 0.04, 0.12, out);
        this.sfx('bark');
        break;
      case 'clam':
        this.marimba(t, hz(81 + Math.floor(Math.random() * 3) * 2), 0.25, 0.1, this.sfxBus);
        this.plop(t, 0.2, out);
        break;
      case 'tide':
        this.noiseBurst(t, { type: 'lowpass', from: 400, to: 1800, q: 0.6, attack: 0.9, length: 3.0, gain: 0.3 }, out);
        break;
      case 'coin':
        for (let i = 0; i < 3; i++) this.clink(t + i * 0.06, 0.15, out);
        break;
      case 'click':
        this.tone(t, { type: 'sine', from: 900, to: 700, attack: 0.002, length: 0.05, gain: 0.08 }, out);
        break;
      case 'select':
        this.marimba(t, hz(84), 0.2, 0.1, this.sfxBus);
        break;
      case 'talk':
        [0, 1, 2].forEach((i) => this.tone(t + i * 0.07, { type: 'triangle', from: 380 + Math.random() * 160, to: 340, attack: 0.005, length: 0.06, gain: 0.05 }, out));
        break;
      case 'step':
        this.noiseBurst(t, { type: 'bandpass', from: 1100 + Math.random() * 500, to: 600, q: 0.8, attack: 0.005, length: 0.09, gain: 0.07 }, out);
        break;
      case 'bark': {
        // The dog: one or two bright, happy woofs (a pitched yelp with a breathy edge).
        const n = Math.random() < 0.5 ? 1 : 2;
        for (let i = 0; i < n; i++) {
          const at = t + i * 0.2;
          const f = 330 + Math.random() * 60;
          this.tone(at, { type: 'sawtooth', from: f * 1.25, to: f * 0.7, attack: 0.008, length: 0.13, gain: 0.07 * s, lp: 1500 }, out);
          this.tone(at, { type: 'square', from: f * 0.62, to: f * 0.38, attack: 0.008, length: 0.12, gain: 0.035 * s, lp: 900 }, out);
          this.noiseBurst(at, { type: 'bandpass', from: 1600, to: 800, q: 1.4, attack: 0.005, length: 0.1, gain: 0.12 * s }, out);
        }
        break;
      }
    }
  }

  // ---------------------------------------------------------------- setup

  private start(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended' && !document.hidden) void this.ctx.resume();
      return;
    }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const c = new AC();
    this.ctx = c;
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    this.master = c.createGain();
    this.master.gain.value = this.muted ? 0 : 1;
    this.master.connect(comp).connect(c.destination);
    this.musicBus = c.createGain();
    this.sfxBus = c.createGain();
    this.ambBus = c.createGain();
    this.musicBus.gain.value = 0;
    this.sfxBus.gain.value = 0.8;
    this.ambBus.gain.value = 0.7;
    // A little room on the music so it sits behind the sea.
    const verb = c.createConvolver();
    verb.buffer = this.impulse(2.2);
    const wet = c.createGain();
    wet.gain.value = 0.35;
    this.musicBus.connect(this.master);
    this.musicBus.connect(verb).connect(wet).connect(this.master);
    this.sfxBus.connect(this.master);
    this.ambBus.connect(this.master);

    // Two seconds of noise, reused by every splash.
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    this.startAmbience();
    this.applyScene();
    window.setInterval(() => this.tick(), 50);
  }

  private ready(): boolean {
    return !!this.ctx && this.ctx.state === 'running';
  }

  private applyScene(): void {
    const c = this.ctx!;
    const t = c.currentTime;
    const next = this.scene === 'silent' ? null : TRACKS[this.scene];
    // Fade the old tune out, then start the new one from the top.
    this.musicBus.gain.cancelScheduledValues(t);
    this.musicBus.gain.setTargetAtTime(0, t, 0.25);
    this.track = null;
    if (next) {
      window.setTimeout(() => {
        if (!this.ctx || TRACKS[this.scene as keyof typeof TRACKS] !== next) return;
        this.track = next;
        this.nextStep = this.ctx.currentTime + 0.1;
        this.stepIndex = this.melodyIndex = this.melodyLeft = this.loops = 0;
        this.musicBus.gain.cancelScheduledValues(this.ctx.currentTime);
        this.musicBus.gain.setTargetAtTime(next === ISLAND ? 0.32 : 0.28, this.ctx.currentTime, 0.6);
      }, 900);
    }
    // Ambience: open sea is louder and windier; the island has gentle surf and gulls.
    if (this.sea && this.wind) {
      const seaLevel = this.scene === 'sea' ? 0.55 : this.scene === 'island' ? 0.3 : this.scene === 'title' ? 0.4 : 0;
      this.sea.gain.gain.setTargetAtTime(seaLevel, t, 0.8);
      this.wind.gain.gain.setTargetAtTime(this.scene === 'sea' ? 0.06 : this.scene === 'title' ? 0.04 : 0.02, t, 0.8);
    }
    if (this.scene !== 'sea') this.setWhirlpool(0);
    this.gullTimer = 2;
  }

  private startAmbience(): void {
    const c = this.ctx!;
    // Surf: looping brown noise through a lowpass whose cutoff and level breathe slowly,
    // like waves rolling in and out.
    const brown = c.createBuffer(2, c.sampleRate * 6, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = brown.getChannelData(ch);
      let last = 0;
      for (let i = 0; i < d.length; i++) {
        last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
        d[i] = last * 3.5;
      }
    }
    const surf = c.createBufferSource();
    surf.buffer = brown;
    surf.loop = true;
    const sf = c.createBiquadFilter();
    sf.type = 'lowpass';
    sf.frequency.value = 500;
    const sg = c.createGain();
    sg.gain.value = 0;
    const swell = c.createGain();
    swell.gain.value = 0.7;
    const lfo = c.createOscillator();
    lfo.frequency.value = 0.11;
    const lfoAmt = c.createGain();
    lfoAmt.gain.value = 0.3;
    lfo.connect(lfoAmt).connect(swell.gain);
    const lfo2 = c.createOscillator();
    lfo2.frequency.value = 0.07;
    const lfo2Amt = c.createGain();
    lfo2Amt.gain.value = 260;
    lfo2.connect(lfo2Amt).connect(sf.frequency);
    surf.connect(sf).connect(swell).connect(sg).connect(this.ambBus);
    surf.start();
    lfo.start();
    lfo2.start();
    this.sea = { gain: sg, filter: sf };

    // Wind: white noise through a wandering bandpass.
    const wsrc = c.createBufferSource();
    wsrc.buffer = this.noise;
    wsrc.loop = true;
    const wf = c.createBiquadFilter();
    wf.type = 'bandpass';
    wf.frequency.value = 700;
    wf.Q.value = 0.6;
    const wl = c.createOscillator();
    wl.frequency.value = 0.05;
    const wla = c.createGain();
    wla.gain.value = 250;
    wl.connect(wla).connect(wf.frequency);
    const wg = c.createGain();
    wg.gain.value = 0;
    wsrc.connect(wf).connect(wg).connect(this.ambBus);
    wsrc.start();
    wl.start();
    this.wind = { gain: wg, filter: wf };

    // Whirlpool: a deep churning rumble, silent until you get close.
    const wo = c.createOscillator();
    wo.type = 'sawtooth';
    wo.frequency.value = 40;
    const wof = c.createBiquadFilter();
    wof.type = 'lowpass';
    wof.frequency.value = 160;
    const churn = c.createBufferSource();
    churn.buffer = brown;
    churn.loop = true;
    const cf = c.createBiquadFilter();
    cf.type = 'lowpass';
    cf.frequency.value = 300;
    const wgn = c.createGain();
    wgn.gain.value = 0;
    wo.connect(wof).connect(wgn);
    churn.connect(cf).connect(wgn);
    wgn.connect(this.ambBus);
    wo.start();
    churn.start();
    this.whirl = { gain: wgn, osc: wo };
  }

  // ---------------------------------------------------------------- sequencer

  private tick(): void {
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    // Seagulls now and then on the island and the title screen.
    this.gullTimer -= 0.05;
    if (this.gullTimer <= 0) {
      this.gullTimer = 5 + Math.random() * 9;
      if (this.scene === 'island' || (this.scene === 'title' && Math.random() < 0.4)) this.gull(c.currentTime, Math.random() * 1.4 - 0.7);
    }
    const tr = this.track;
    if (!tr) return;
    // Never schedule more than a short way ahead, and skip ahead if the tab stalled.
    if (this.nextStep < c.currentTime - 0.2) this.nextStep = c.currentTime + 0.05;
    while (this.nextStep < c.currentTime + 0.25) {
      this.playStep(tr, this.nextStep);
      this.nextStep += tr.step;
      this.stepIndex++;
    }
  }

  private playStep(tr: Track, t: number): void {
    const barLen = tr.bar;
    const total = tr.chords.length * barLen;
    const i = this.stepIndex % total;
    if (i === 0 && this.stepIndex > 0) {
      this.loops++;
      this.melodyIndex = 0;
      this.melodyLeft = 0;
    }
    const inBar = i % barLen;
    const [root, ivs] = tr.chords[Math.floor(i / barLen)];
    const bus = this.musicBus;
    const barSec = tr.step * barLen;

    if (inBar === 0) {
      // Pad holds the chord for the bar; bass on the downbeat.
      for (const iv of ivs) this.pad(t, hz(root + 12 + iv), barSec * 1.05, 0.03, bus);
      this.pluck(t, hz(root - 12), tr.step * 2.5, 0.22, bus, 300);
    }
    // Half-bar bass on the fifth.
    if (inBar === barLen / 2) this.pluck(t, hz(root - 5), tr.step * 2, 0.15, bus, 300);
    // Arpeggio through the chord on the off-steps.
    if (inBar % 2 === 1 || tr.bar === 6) {
      const arp = [0, ivs[1], ivs[2], 12, ivs[2], ivs[1]];
      const note = root + 12 + arp[inBar % arp.length];
      this.pluck(t, hz(note), tr.step * 1.5, inBar % 2 === 0 ? 0.05 : 0.07, bus, 1600);
    }
    if (tr.drums) {
      if (inBar === 0) this.kick(t, 0.25, bus);
      if (inBar === 3) this.kick(t, 0.12, bus);
      this.shaker(t, inBar % 3 === 0 ? 0.035 : 0.018, bus);
    }

    // Lead melody.
    const playMelody = this.loops % tr.melodyEvery === 0;
    if (this.melodyLeft <= 0) {
      const n = tr.melody[this.melodyIndex % tr.melody.length];
      this.melodyIndex++;
      this.melodyLeft = n[1];
      if (n[0] > 0 && playMelody) {
        const dur = n[1] * tr.step;
        if (tr.lead === 'whistle') this.whistle(t, hz(n[0]), dur * 0.95, 0.1, bus);
        else this.marimba(t, hz(n[0]), Math.max(0.4, dur), 0.13, bus);
      }
    }
    this.melodyLeft--;
  }

  // ---------------------------------------------------------------- instruments

  /** Tin-whistle lead: triangle with breath noise and a little vibrato. */
  private whistle(t: number, f: number, dur: number, gain: number, out: AudioNode): void {
    const c = this.ctx!;
    const o = c.createOscillator();
    o.type = 'triangle';
    o.frequency.value = f;
    const vib = c.createOscillator();
    vib.frequency.value = 5.2;
    const va = c.createGain();
    va.gain.setValueAtTime(0, t);
    va.gain.linearRampToValueAtTime(f * 0.006, t + Math.min(dur, 0.35));
    vib.connect(va).connect(o.frequency);
    const s = c.createOscillator();
    s.type = 'sine';
    s.frequency.value = f * 2;
    const sg = c.createGain();
    sg.gain.value = 0.15;
    const g = c.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.04);
    g.gain.setValueAtTime(gain * 0.85, t + Math.max(0.05, dur - 0.06));
    g.gain.linearRampToValueAtTime(0, t + dur + 0.08);
    o.connect(g);
    s.connect(sg).connect(g);
    g.connect(out);
    for (const x of [o, vib, s]) {
      x.start(t);
      x.stop(t + dur + 0.1);
    }
  }

  /** Wooden mallet: sine with a quick bright overtone. */
  private marimba(t: number, f: number, dur: number, gain: number, out: AudioNode): void {
    const c = this.ctx!;
    const o = c.createOscillator();
    o.frequency.value = f;
    const o2 = c.createOscillator();
    o2.frequency.value = f * 4;
    const g = this.env(t, 0.003, dur, gain);
    const g2 = this.env(t, 0.001, 0.08, gain * 0.35);
    o.connect(g).connect(out);
    o2.connect(g2).connect(out);
    o.start(t);
    o2.start(t);
    o.stop(t + dur + 0.05);
    o2.stop(t + 0.15);
  }

  /** Plucked string (guitar/bass): sawtooth through a closing lowpass. */
  private pluck(t: number, f: number, dur: number, gain: number, out: AudioNode, bright: number): void {
    const c = this.ctx!;
    const o = c.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = f;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(bright * 2.5, t);
    lp.frequency.exponentialRampToValueAtTime(Math.max(80, bright * 0.4), t + dur);
    const g = this.env(t, 0.004, dur, gain);
    o.connect(lp).connect(g).connect(out);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  /** Soft accordion-ish pad. */
  private pad(t: number, f: number, dur: number, gain: number, out: AudioNode): void {
    const c = this.ctx!;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1100;
    const g = c.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.25);
    g.gain.setValueAtTime(gain, t + Math.max(0.26, dur - 0.3));
    g.gain.linearRampToValueAtTime(0, t + dur);
    lp.connect(g).connect(out);
    for (const det of [-7, 7]) {
      const o = c.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      o.detune.value = det;
      o.connect(lp);
      o.start(t);
      o.stop(t + dur + 0.05);
    }
  }

  private kick(t: number, gain: number, out: AudioNode): void {
    this.tone(t, { type: 'sine', from: 110, to: 45, attack: 0.002, length: 0.3, gain }, out);
  }

  private shaker(t: number, gain: number, out: AudioNode): void {
    this.noiseBurst(t, { type: 'highpass', from: 7000, to: 6000, q: 0.7, attack: 0.005, length: 0.06, gain }, out);
  }

  private gull(t: number, pan: number): void {
    const c = this.ctx!;
    const out = this.panner(pan);
    const calls = 2 + Math.floor(Math.random() * 3);
    const base = 1300 + Math.random() * 500;
    for (let i = 0; i < calls; i++) {
      const s = t + i * (0.22 + Math.random() * 0.08);
      const o = c.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(base * 0.8, s);
      o.frequency.linearRampToValueAtTime(base * 1.15, s + 0.05);
      o.frequency.exponentialRampToValueAtTime(base * 0.55, s + 0.2);
      const bp = c.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = base * 1.6;
      bp.Q.value = 2;
      const g = this.env(s, 0.02, 0.2, 0.05);
      o.connect(bp).connect(g).connect(out);
      o.start(s);
      o.stop(s + 0.25);
    }
  }

  private plop(t: number, gain: number, out: AudioNode): void {
    this.tone(t, { type: 'sine', from: 300, to: 900, attack: 0.002, length: 0.08, gain }, out);
    this.noiseBurst(t + 0.02, { type: 'bandpass', from: 1200, to: 500, q: 1, attack: 0.005, length: 0.2, gain: gain * 0.5 }, out);
  }

  private clink(t: number, gain: number, out: AudioNode): void {
    const c = this.ctx!;
    const f = 3000 + Math.random() * 1500;
    for (const m of [1, 2.76]) {
      const o = c.createOscillator();
      o.frequency.value = f * m;
      const g = this.env(t, 0.001, 0.25 / m, gain / m);
      o.connect(g).connect(out);
      o.start(t);
      o.stop(t + 0.3);
    }
  }

  // ---------------------------------------------------------------- building blocks

  private tone(t: number, p: { type: OscillatorType; from: number; to: number; attack: number; length: number; gain: number; lp?: number }, out: AudioNode): void {
    const c = this.ctx!;
    const o = c.createOscillator();
    o.type = p.type;
    o.frequency.setValueAtTime(p.from, t);
    o.frequency.exponentialRampToValueAtTime(p.to, t + p.length);
    const g = this.env(t, p.attack, p.length, p.gain);
    if (p.lp) {
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = p.lp;
      o.connect(f).connect(g);
    } else o.connect(g);
    g.connect(out);
    o.start(t);
    o.stop(t + p.length + 0.05);
  }

  private noiseBurst(t: number, p: { type: BiquadFilterType; from: number; to: number; q: number; attack: number; length: number; gain: number }, out: AudioNode): void {
    const c = this.ctx!;
    const src = c.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 0.9 + Math.random() * 0.2;
    const f = c.createBiquadFilter();
    f.type = p.type;
    f.Q.value = p.q;
    f.frequency.setValueAtTime(p.from, t);
    f.frequency.exponentialRampToValueAtTime(p.to, t + p.length);
    const g = this.env(t, p.attack, p.length, p.gain);
    src.connect(f).connect(g).connect(out);
    src.start(t, Math.random() * 1.0);
    src.stop(t + p.length + 0.05);
  }

  /** Gain node with a linear attack and exponential decay to silence over `length`. */
  private env(t: number, attack: number, length: number, gain: number): GainNode {
    const g = this.ctx!.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(attack + 0.01, length));
    return g;
  }

  private hp(freq: number): BiquadFilterNode {
    const f = this.ctx!.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = freq;
    return f;
  }

  private panner(pan: number): AudioNode {
    const c = this.ctx!;
    if (!pan || !c.createStereoPanner) return this.sfxBus;
    const p = c.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    p.connect(this.sfxBus);
    return p;
  }

  private impulse(seconds: number): AudioBuffer {
    const c = this.ctx!;
    const len = Math.floor(c.sampleRate * seconds);
    const b = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    }
    return b;
  }

  // ---------------------------------------------------------------- mute button

  private makeButton(): void {
    const css = document.createElement('style');
    css.textContent = `
      .audio-toggle { position: fixed; right: 14px; top: 256px; z-index: 50; width: 40px; height: 40px; border-radius: 50%; border: 1px solid rgba(255,255,255,0.3); background: rgba(12,20,30,0.45); backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px); color: #f3f1ea; cursor: pointer; display: flex; align-items: center; justify-content: center; padding: 0; }
      .audio-toggle:hover { background: rgba(255,255,255,0.18); }
      .audio-toggle svg { width: 20px; height: 20px; }
    `;
    document.head.append(css);
    const b = document.createElement('button');
    b.className = 'audio-toggle';
    b.addEventListener('pointerdown', (e) => e.stopPropagation());
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      this.start();
      this.toggleMute();
      b.blur();
    });
    document.body.append(b);
    this.button = b;
    this.paintButton();
  }

  private paintButton(): void {
    const b = this.button;
    if (!b) return;
    const speaker = '<path d="M3 9v6h4l5 4V5L7 9H3z" fill="currentColor"/>';
    const waves = '<path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round"/>';
    const cross = '<path d="M16 9l6 6M22 9l-6 6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>';
    b.innerHTML = `<svg viewBox="0 0 24 24">${speaker}${this.muted ? cross : waves}</svg>`;
    b.title = this.muted ? 'Sound off (M)' : 'Sound on (M)';
    b.setAttribute('aria-label', b.title);
  }
}

export const audio = new AudioEngine();
