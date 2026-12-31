const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** Every sound in the game, built from oscillators and noise. No audio files. */
export class GameAudio {
  constructor({ muted, volume, music }) {
    Object.assign(this, { muted, volume, musicVolume: music });
    this.song = null;
    this.ctx = null;
    this._lastCoin = 0;
    this._streak = 0;
    this._lastThud = 0;
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) this.ctx.suspend(); else this.ctx.resume();
    });
  }

  /** Must be called from a user gesture: browsers block audio before one. */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended' && !document.hidden) this.ctx.resume();
      return;
    }
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return;
    const ctx = new Context();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : this.volume;
    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = this.musicVolume * 0.6;
    this.musicBus.connect(this.master);
    const limiter = ctx.createDynamicsCompressor();
    this.master.connect(limiter).connect(ctx.destination);

    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this._startMotor();
    this._startVacuum();
  }

  /** Volumes run from 0 to 1. */
  set({ muted, volume, music }) {
    Object.assign(this, { muted, volume, musicVolume: music });
    if (!this.ctx) return;
    this.master.gain.setTargetAtTime(muted ? 0 : volume, this.ctx.currentTime, 0.015);
    this.musicBus.gain.setTargetAtTime(music * 0.6, this.ctx.currentTime, 0.03);
  }

  // --- Building blocks ---------------------------------------------------------

  _envelope(peak, attack, length, delay = 0) {
    const t = this.ctx.currentTime + delay;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    g.connect(this.master);
    return g;
  }

  _tone({ type = 'sine', from, to = from, peak = 0.2, attack = 0.005, length = 0.2, delay = 0, filter }) {
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(to, t + length);
    let out = osc;
    if (filter) {
      const f = this.ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = filter;
      out = osc.connect(f);
    }
    out.connect(this._envelope(peak, attack, length, delay));
    osc.start(t);
    osc.stop(t + length + 0.02);
  }

  _hiss({ type = 'bandpass', from, to = from, q = 1, peak = 0.2, attack = 0.01, length = 0.3, delay = 0 }) {
    const t = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(to, t + length);
    src.connect(f).connect(this._envelope(peak, attack, length, delay));
    src.start(t, Math.random() * 0.5);
    src.stop(t + length + 0.02);
  }

  // --- Sound effects -----------------------------------------------------------

  countdown(go) {
    if (!this.ctx) return;
    this._tone({ type: 'square', from: go ? 880 : 440, peak: 0.12, length: go ? 0.55 : 0.18, filter: 2600 });
    this._tone({ type: 'triangle', from: go ? 1760 : 880, peak: 0.1, length: go ? 0.5 : 0.16 });
  }

  /** volume 0-1: how close it is to the player. */
  explosion(volume) {
    if (!this.ctx || volume < 0.05) return;
    this._hiss({ type: 'lowpass', from: 3200, to: 90, q: 0.6, peak: 0.6 * volume, attack: 0.004, length: 0.85 });
    this._tone({ from: 130, to: 30, peak: 0.6 * volume, length: 0.6 });
    this._hiss({ type: 'highpass', from: 2500, to: 5000, peak: 0.12 * volume, attack: 0.002, length: 0.14 });
  }

  /** The sound of using each power-up. */
  power(kind, volume) {
    if (!this.ctx || volume < 0.05) return;
    const v = volume;
    if (kind === 'foam') {
      this._tone({ type: 'triangle', from: 190, to: 620, peak: 0.3 * v, length: 0.14 });
      this._hiss({ from: 700, to: 2600, q: 0.9, peak: 0.26 * v, attack: 0.01, length: 0.3 });
    } else if (kind === 'paint') {
      this._tone({ from: 1300, to: 420, peak: 0.12 * v, length: 0.6, delay: 0.04 });
      this._tone({ type: 'triangle', from: 260, to: 540, peak: 0.24 * v, length: 0.15 });
    } else if (kind === 'emp') {
      for (let i = 0; i < 6; i++) this._tone({ type: 'sawtooth', from: 900 + Math.random() * 1600, to: 120, peak: 0.12 * v, length: 0.07, delay: i * 0.045 });
      this._tone({ from: 420, to: 40, peak: 0.42 * v, length: 0.6 });
    } else if (kind === 'confetti') {
      this._hiss({ type: 'lowpass', from: 4200, to: 300, q: 0.6, peak: 0.45 * v, attack: 0.003, length: 0.35 });
      this._tone({ type: 'square', from: 330, to: 990, peak: 0.12 * v, length: 0.3, filter: 2400 });
      for (let i = 0; i < 5; i++) this._tone({ from: 1400 + i * 260, peak: 0.07 * v, length: 0.1, delay: 0.08 + i * 0.05 });
    } else if (kind === 'turbo') {
      this.boost();
    } else if (kind === 'repair') {
      [523, 659, 988].forEach((f, i) => this._tone({ type: 'triangle', from: f, peak: 0.18 * v, length: 0.2, delay: i * 0.08 }));
    } else {
      // Bubble, magnet, ghost and decoy: a rising shimmer, each at its own pitch
      const f = { bubble: 330, magnet: 220, ghost: 520, decoy: 410 }[kind] || 330;
      this._tone({ from: f, to: f * 3, peak: 0.2 * v, attack: 0.05, length: 0.45 });
      this._tone({ type: 'triangle', from: f * 1.5, to: f * 4.5, peak: 0.1 * v, attack: 0.05, length: 0.5 });
    }
  }

  /** Combo steps climb with the multiplier. */
  stunt(combo) {
    if (!this.ctx) return;
    const f = 440 * 2 ** ((combo * 3) / 12);
    this._tone({ type: 'triangle', from: f, peak: 0.16, length: 0.12 });
    this._tone({ type: 'triangle', from: f * 1.5, peak: 0.16, length: 0.24, delay: 0.08 });
  }

  jump() {
    if (this.ctx) this._hiss({ from: 400, to: 1800, q: 0.8, peak: 0.16, attack: 0.05, length: 0.4 });
  }

  checkpoint(good) {
    if (!this.ctx) return;
    this._tone({ from: good ? 1175 : 880, peak: 0.12, length: 0.16 });
    this._tone({ from: good ? 1568 : 698, peak: 0.12, length: 0.24, delay: 0.09 });
  }

  lap() {
    if (!this.ctx) return;
    [659, 880, 1319].forEach((f, i) => this._tone({ type: 'square', from: f, peak: 0.07, length: 0.2, delay: i * 0.09, filter: 3200 }));
  }

  defeat() {
    if (!this.ctx) return;
    [440, 392, 349, 294].forEach((f, i) => this._tone({ type: 'triangle', from: f, to: f * 0.97, peak: 0.18, length: 0.36, delay: i * 0.17 }));
  }

  /** What a villain drops on the road. */
  strike(kind, volume) {
    if (!this.ctx || volume < 0.05) return;
    if (kind === 'spider') this.splat(volume * 0.8);
    else if (kind === 'drone') {
      this._hiss({ type: 'highpass', from: 5200, to: 900, peak: 0.35 * volume, attack: 0.002, length: 0.3 });
      this._tone({ type: 'sawtooth', from: 1500, to: 60, peak: 0.2 * volume, length: 0.22, filter: 3000 });
    } else if (kind === 'hammer') {
      this._tone({ from: 150, to: 45, peak: 0.55 * volume, length: 0.25 });
      this._tone({ type: 'square', from: 900, to: 1700, peak: 0.08 * volume, length: 0.12, delay: 0.05, filter: 2600 });
    } else this.explosion(volume * 0.45);
  }

  pickup() {
    if (!this.ctx) return;
    this._tone({ type: 'square', from: 520, to: 780, peak: 0.08, length: 0.09, filter: 2600 });
    this._tone({ type: 'square', from: 780, to: 1170, peak: 0.08, length: 0.13, delay: 0.07, filter: 3000 });
  }

  takedown() {
    if (!this.ctx) return;
    [392, 523, 784].forEach((f, i) => this._tone({ type: 'sawtooth', from: f, peak: 0.11, length: 0.26, delay: i * 0.07, filter: 2400 }));
  }

  alarm() {
    if (!this.ctx) return;
    for (let i = 0; i < 3; i++) {
      this._tone({ type: 'square', from: 620, to: 620, peak: 0.1, length: 0.16, delay: i * 0.4, filter: 1900 });
      this._tone({ type: 'square', from: 465, to: 465, peak: 0.1, length: 0.16, delay: i * 0.4 + 0.18, filter: 1900 });
    }
  }

  /** Quick runs of coins climb a scale. */
  coin() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this._streak = now - this._lastCoin < 0.7 ? Math.min(this._streak + 1, 9) : 0;
    this._lastCoin = now;
    const steps = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21];
    const f = 988 * 2 ** (steps[this._streak] / 12);
    this._tone({ from: f, peak: 0.13, length: 0.1 });
    this._tone({ from: f * 1.335, peak: 0.16, length: 0.34, delay: 0.055 });
    this._tone({ type: 'triangle', from: f * 2.67, peak: 0.04, length: 0.22, delay: 0.055 });
  }

  boost() {
    if (!this.ctx) return;
    this._tone({ type: 'sawtooth', from: 170, to: 1050, peak: 0.13, length: 0.36, filter: 2600 });
    this._tone({ type: 'square', from: 340, to: 2100, peak: 0.045, length: 0.3, delay: 0.03, filter: 3400 });
    this._hiss({ from: 900, to: 5200, q: 0.9, peak: 0.16, length: 0.42 });
  }

  thud(strength) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this._lastThud < 0.07) return;
    this._lastThud = now;
    const k = clamp(strength / 18, 0.12, 1);
    this._tone({ from: 170 - k * 40, to: 46, peak: 0.14 + k * 0.34, length: 0.13 + k * 0.1 });
    this._hiss({ type: 'lowpass', from: 1500, to: 250, peak: 0.08 + k * 0.2, attack: 0.002, length: 0.09 });
  }

  fall() {
    if (this.ctx) this._tone({ type: 'triangle', from: 620, to: 95, peak: 0.2, attack: 0.02, length: 0.75 });
  }

  finish() {
    if (!this.ctx) return;
    [523, 659, 784, 1047, 1319].forEach((f, i) => {
      this._tone({ type: 'triangle', from: f, peak: 0.2, length: 0.42, delay: i * 0.1 });
      this._tone({ from: f * 2, peak: 0.06, length: 0.3, delay: i * 0.1 });
    });
  }

  buy() {
    if (!this.ctx) return;
    this._tone({ type: 'triangle', from: 440, to: 660, peak: 0.18, length: 0.14 });
    this._tone({ type: 'triangle', from: 660, to: 990, peak: 0.18, length: 0.26, delay: 0.1 });
  }

  click() {
    if (this.ctx) this._tone({ type: 'triangle', from: 520, to: 400, peak: 0.1, length: 0.06 });
  }

  // --- Motor and tyre rumble -----------------------------------------------------

  _startMotor() {
    const { ctx } = this;
    this.motorGain = ctx.createGain();
    this.motorGain.gain.value = 0;
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = 900;
    tone.connect(this.motorGain).connect(this.master);
    this.motor = ['sawtooth', 'square'].map((type) => {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = 70;
      osc.connect(tone);
      osc.start();
      return osc;
    });

    this.rollGain = ctx.createGain();
    this.rollGain.gain.value = 0;
    this.rollTone = ctx.createBiquadFilter();
    this.rollTone.type = 'lowpass';
    this.rollTone.frequency.value = 300;
    const roll = ctx.createBufferSource();
    roll.buffer = this.noise;
    roll.loop = true;
    roll.connect(this.rollTone).connect(this.rollGain).connect(this.master);
    roll.start();

    // Tyre squeal
    this.skidGain = ctx.createGain();
    this.skidGain.gain.value = 0;
    this.skidTone = ctx.createBiquadFilter();
    this.skidTone.type = 'bandpass';
    this.skidTone.Q.value = 9;
    const skid = ctx.createBufferSource();
    skid.buffer = this.noise;
    skid.loop = true;
    skid.connect(this.skidTone).connect(this.skidGain).connect(this.master);
    skid.start();
  }

  /** Called every frame. speed in m/s; pass 0 to silence. */
  drive(speed, grounded, { running = true, drifting = false, turbo = false } = {}) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const k = clamp(speed / 45, 0, 1);
    const moving = clamp(speed / 3, 0, 1);
    const idle = running ? 0.013 : 0;
    this.motor[0].frequency.setTargetAtTime(54 + (speed * 11) % 24 + k * 230 + (grounded ? 0 : 45) + (turbo ? 40 : 0), t, 0.06);
    this.motor[1].frequency.setTargetAtTime(31 + k * 126, t, 0.06);
    this.motorGain.gain.setTargetAtTime(running ? idle + moving * (0.006 + k * 0.03) : 0, t, 0.08);
    this.rollTone.frequency.setTargetAtTime(180 + k * 900, t, 0.08);
    this.rollGain.gain.setTargetAtTime(running && grounded ? moving * (0.03 + k * 0.1) : 0, t, 0.04);
    this.skidGain.gain.setTargetAtTime(running && drifting && grounded ? 0.05 + k * 0.05 : 0, t, 0.05);
    this.skidTone.frequency.setTargetAtTime(1250 + k * 700 + Math.sin(t * 23) * 90, t, 0.03);
  }

  /** The toaster's spring and bell. */
  toastPop(volume) {
    if (!this.ctx || volume < 0.05) return;
    this._tone({ type: 'triangle', from: 170, to: 620, peak: 0.32 * volume, length: 0.11 });
    this._tone({ from: 1960, to: 1960, peak: 0.12 * volume, length: 0.5, delay: 0.04 });
  }

  splat(volume) {
    if (!this.ctx || volume < 0.05) return;
    this._hiss({ type: 'lowpass', from: 1500, to: 240, q: 1, peak: 0.36 * volume, attack: 0.004, length: 0.16 });
    this._tone({ from: 190, to: 70, peak: 0.24 * volume, length: 0.13 });
  }

  // --- Music ------------------------------------------------------------------------

  /** song: { root (Hz), scale, tempo, drums } or null for silence. */
  play(song) {
    if (this.song === song) return;
    this.song = song;
    this.step = 0;
    this.nextStep = 0;
  }

  /** Called every frame: queues the sixteenth notes of the next moment. */
  tickMusic(intense) {
    if (!this.ctx || !this.song || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const length = 15 / this.song.tempo;
    if (!this.nextStep || this.nextStep < now - 0.3) this.nextStep = now + 0.05;
    while (this.nextStep < now + 0.14) {
      this._note(this.step, this.nextStep - now, length, intense);
      this.step = (this.step + 1) % 256;
      this.nextStep += length;
    }
  }

  _note(step, delay, length, intense) {
    const { root, scale, drums } = this.song;
    const { master } = this;
    this.master = this.musicBus;                       // route the building blocks to the music volume
    const bar = Math.floor(step / 16);
    const beat = step % 16;
    const chord = [0, 0, 5, 3, 0, 0, 4, 2, 0, 0, 5, 3, 2, 3, 4, 4][bar % 16];
    const pitch = (degree, octave = 0) => root * 2 ** (octave + (scale[((degree % 7) + 7) % 7] + 12 * Math.floor(degree / 7)) / 12);
    if (beat % 2 === 0) this._tone({ type: 'sawtooth', from: pitch(chord, beat % 8 === 6 ? 0 : -1), peak: 0.2, length: length * 1.7, delay, filter: 420 });
    if (beat === 0) for (const d of [0, 2, 4]) this._tone({ type: 'triangle', from: pitch(chord + d, 1), peak: 0.05, attack: 0.08, length: length * 15, delay });
    const arp = [0, 2, 4, 7, 4, 2, 4, 9, 7, 4, 2, 4, 0, 2, 7, 4][beat];
    if (drums ? (bar % 8 > 1 && beat % 2 === 0) || intense : beat % 4 === 0) {
      this._tone({ type: 'square', from: pitch(chord + arp, 1), peak: 0.045, length: length * 1.3, delay, filter: intense ? 3000 : 1900 });
    }
    // A tune over the second half of every eight bars
    const tune = [7, null, null, 8, null, null, 9, null, 11, null, 9, null, 8, null, 7, null][beat];
    if (drums && bar % 8 > 3 && tune !== null) this._tone({ type: 'triangle', from: pitch(tune + (bar % 2 ? chord - 2 : 0), 1), peak: 0.12, length: length * 2.4, delay });
    if (drums) {
      if (beat % 8 === 0 || (intense && beat === 10)) this._tone({ from: 150, to: 42, peak: 0.5, length: 0.16, delay });
      if (beat % 8 === 4) this._hiss({ from: 1900, to: 1500, q: 0.6, peak: 0.2, attack: 0.002, length: 0.13, delay });
      if (beat % 2 === 0) this._hiss({ type: 'highpass', from: 8000, peak: beat % 4 === 2 ? 0.07 : 0.035, attack: 0.001, length: 0.04, delay });
    }
    this.master = master;
  }

  // --- The vacuum's motor ---------------------------------------------------------

  _startVacuum() {
    const { ctx } = this;
    this.vacuumGain = ctx.createGain();
    this.vacuumGain.gain.value = 0;
    this.vacuumGain.connect(this.master);
    const whine = ctx.createOscillator();
    whine.type = 'sawtooth';
    whine.frequency.value = 148;
    const dull = ctx.createBiquadFilter();
    dull.type = 'lowpass';
    dull.frequency.value = 620;
    whine.connect(dull).connect(this.vacuumGain);
    whine.start();
    const air = ctx.createBufferSource();
    air.buffer = this.noise;
    air.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 1050;
    band.Q.value = 0.7;
    air.connect(band).connect(this.vacuumGain);
    air.start();
    this.whine = whine;
  }

  /** closeness 0-1; 0 silences it. */
  vacuum(closeness, dizzy, pitch = 1) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.vacuumGain.gain.setTargetAtTime(closeness * 0.17, t, 0.12);
    this.whine.frequency.setTargetAtTime((dizzy ? 62 : 130 + closeness * 70) * pitch, t, 0.2);
  }
}

const MINOR = [0, 2, 3, 5, 7, 8, 10];
const DORIAN = [0, 2, 3, 5, 7, 9, 10];
const MAJOR = [0, 2, 4, 5, 7, 9, 11];
/** One tune, dressed differently for each place. */
export const SONGS = {
  menu: { root: 110, scale: MAJOR, tempo: 96, drums: false },
  living: { root: 110, scale: MAJOR, tempo: 132, drums: true },
  kitchen: { root: 123.5, scale: MAJOR, tempo: 138, drums: true },
  jungle: { root: 98, scale: DORIAN, tempo: 126, drums: true },
  desert: { root: 103.8, scale: MINOR, tempo: 130, drums: true },
  neon: { root: 92.5, scale: MINOR, tempo: 140, drums: true },
  arena: { root: 116.5, scale: DORIAN, tempo: 146, drums: true },
};
