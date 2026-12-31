import { Drivers, DIFFICULTIES } from './drivers.js';
import { COOLDOWN, PowerUps } from './powerups.js';
import { Stunts } from './stunts.js';
import { HALF_WIDTH } from './track.js';
import { attributesFor, levelsAt, statsFor, vehicleById, VEHICLES } from './vehicles.js';
import { VILLAINS } from './villain.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

const GRAVITY = 38;
const MAX_STEP = 1 / 90;
const EDGE = HALF_WIDTH - 0.85;                        // furthest a car's centre can be from the middle
const FALL_DEPTH = 7;
const WRECK_TIME = 1.7;                                // seconds out of the race after a crash
const RAM_SPEED = 9;                                   // closing speed that wrecks the car in front
const REVERSE = 9;

export const RIVALS = [
  { name: 'Volt', vehicle: 'speedster', style: 'speed' },
  { name: 'Biscuit', vehicle: 'offroad', style: 'balanced' },
  { name: 'Pickle', vehicle: 'drift', style: 'technical' },
  { name: 'Duchess', vehicle: 'formula', style: 'technical' },
  { name: 'Smudge', vehicle: 'tank', style: 'aggressive' },
  { name: 'Gumball', vehicle: 'hyper', style: 'aggressive' },
].map((r) => ({ ...r, color: vehicleById(r.vehicle).color, trim: vehicleById(r.vehicle).trim }));

/** mode: 'race' (laps against rivals), 'trial' (against the clock) or 'practice' (no finish). */
export const DEFAULTS = { mode: 'race', rivals: 6, laps: 3, difficulty: 'normal' };

/**
 * What a hit does: damage taken off durability (1 is all of it), and any effect.
 * A car that runs out of durability wrecks, and comes back a moment later.
 */
const HITS = {
  foam: { damage: 0.34, slow: 1.4 },
  emp: { damage: 0.12, emp: 1.8 },
  paint: { damage: 0, paint: 3.2 },
  confetti: { damage: 0.5, spin: 1.15 },
  decoy: { damage: 0.2, spin: 1 },
  toast: { damage: 0.3, spin: 1.15 },
  web: { damage: 0.1, slow: 1.8 },
  bolt: { damage: 0.3, emp: 1.8, spin: 0.9 },
  rock: { damage: 0.35, spin: 1.15 },
};

export class Racer {
  constructor(info, index, isPlayer) {
    Object.assign(this, { info, index, isPlayer });
    this.stats = statsFor(VEHICLES[0], levelsAt(1));
  }

  place(track, s, u) {
    Object.assign(this, {
      route: track, s, u, h: 0, v: 0, vu: 0, vy: 0, y: 0, air: false, airTime: 0, steer: 0, braking: false,
      boost: 0, turbo: 0.35, turboOn: false, spin: 0, safe: 0, shield: 0, slow: 0, emp: 0, paint: 0, ghost: 0, magnet: 0, health: 1,
      drifting: 0, driftTime: 0, slide: 0,
      item: null, wait: 0, lap: 0, finished: 0, falling: 0, respawn: 0, wreck: 0, tumble: 0, takedowns: 0, roll: 0, rollDir: 0, rolled: false,
      lane: (this.index % 3 - 1) * 2.4, think: Math.random() * 0.4, trigger: 2 + Math.random() * 3, rank: this.index + 1, fork: 0, forkKey: null, off: 0,
      lastSafe: s, scrape: 0, lapStart: 0, laps: [], checkpoint: 0, finishTime: 0,
    });
  }

  /** Not on the deck and not part of the traffic: falling, wrecked or coming back. */
  get out() { return this.falling > 0 || this.wreck > 0 || this.respawn > 0; }
  get bestLap() { return this.laps.length ? Math.min(...this.laps) : null; }
}

/**
 * One race: the cars, their laps and collisions, the power-ups and the villain.
 * Has no knowledge of rendering; the game listens through `on`.
 */
export class Race {
  /** on: { coin, box, nitro, pad, land, takeoff, bump, scrape, hit, wreck, fall, lap, checkpoint, finish, stunt, power, villain, ... } */
  constructor(track, on = {}) {
    this.track = track;
    this.on = on;
    /** Every car there could be; `racers` holds those in this race. */
    this.all = [{ name: 'You' }, ...RIVALS].map((info, i) => new Racer(info, i, i === 0));
    this.racers = this.all;
    this.player = this.all[0];
    this.config = { ...DEFAULTS };
    this.drivers = new Drivers(this);
    this.powerups = new PowerUps(this);
    this.stunts = new Stunts(this);
    this.villain = new VILLAINS[track.def.villain](this);
    this.reset();
  }

  emit(name, ...args) { this.on[name]?.(...args); }

  /** Lines up a new race. `vehicle` and `levels` are the player's. */
  reset({ vehicle = VEHICLES[0], levels = levelsAt(1), ...config } = {}) {
    this.config = { ...DEFAULTS, ...config };
    const { mode } = this.config;
    if (mode !== 'race') this.config.rivals = 0;
    if (mode === 'practice') this.config.laps = Infinity;
    this.racers = this.all.slice(0, this.config.rivals + 1);
    // The player starts at the back of the grid.
    const n = this.racers.length;
    this.racers.forEach((r, i) => {
      const slot = i === 0 ? n - 1 : i - 1;
      r.place(this.track, -5 - slot * 5, slot % 2 ? 2.7 : -2.7);
    });
    this.time = 0;
    this.started = false;
    this.finishers = 0;
    this.coinTaken = new Array(this.track.coins.length).fill(false);
    this.coinPull = [];
    this.boxTimer = new Array(this.track.boxes.length).fill(0);
    this.nitroTimer = new Array(this.track.nitro.length).fill(0);
    this.setVehicle(vehicle, levels);
    this.powerups.reset();
    this.stunts.reset();
    this.villain.reset();
    this._moveSolids();
    this._rank();
  }

  /** Rivals upgrade along with the player, but fall a little behind. */
  setVehicle(vehicle, levels) {
    this.player.stats = statsFor(vehicle, levels);
    const list = Object.values(levels);
    const average = list.reduce((a, b) => a + b, 0) / list.length;
    const level = 1 + (average - 1) * 0.88;
    // Their cars keep their character, but sit close enough to the player's for a fair fight.
    const mine = attributesFor(vehicle, levelsAt(1)).speed * 19;
    this.all.slice(1).forEach((r) => {
      const own = vehicleById(r.info.vehicle);
      const speed = mine + (own.speed - 6) * 0.35;
      r.stats = statsFor({ ...own, speed, accel: (own.accel + 6) / 2 }, levelsAt(level));
    });
  }

  /** input: { steer, throttle, brake, drift, turbo } for the player. */
  update(dt, input) {
    if (!this.started) return;
    const steps = Math.max(1, Math.ceil(dt / MAX_STEP));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) this._step(h, input);
  }

  _step(dt, input) {
    this.time += dt;
    this._moveSolids();
    for (const r of this.racers) {
      const control = r.isPlayer && !r.finished ? input : this._think(r, dt);
      this._drive(r, control, dt);
      if (!r.out) this._sensors(r);
    }
    this._bumps();
    this.powerups.update(dt);
    if (this.config.mode === 'race') this.villain.update(dt);
    this.stunts.update(dt);
    for (const list of [this.boxTimer, this.nitroTimer]) {
      for (let i = 0; i < list.length; i++) list[i] = Math.max(0, list[i] - dt);
    }
    this._rank();
  }

  _think(r, dt) { return this.drivers.think(r, dt); }

  /** Some obstacles slide from side to side. */
  _moveSolids() {
    for (const o of this.track.solids) {
      if (o.sway) o.u = Math.sin((this.time / o.sway.period) * Math.PI * 2) * o.sway.reach;
    }
  }

  // --- Routes ---------------------------------------------------------------------

  /** Moves something `metres` along whichever strip of track it is on. */
  advance(o, metres) {
    const { track } = this;
    o.s += metres * (o.route.rate || 1);
    if (o.route === track) return;
    if (track.delta(o.route.to, o.s) >= 0) {
      const b = o.route;
      o.route = track;
      if (o === this.player && !o.out) this.stunts.add('Shortcut', 120);
      this.emit('merge', o, b);
    } else if (track.delta(o.route.from, o.s) < 0) o.route = track;
  }

  /** At a fork, a car on the shortcut's side of the road takes it. */
  _fork(r) {
    const { track } = this;
    if (r.route !== track || r.air) return;
    for (const b of track.branches) {
      const d = track.delta(b.from, r.s);
      if (d < 0 || d > 11 || r.u * b.side < 2) continue;
      const p = track.point(r.s, r.u, 0);
      const s = r.s + d * (b.rate - 1);
      const i = b.index(s);
      r.u = clamp(p.sub(b.pos[i]).dot(b.right[i]), -EDGE, EDGE);
      r.s = s;
      r.route = b;
      this.emit('fork', r, b);
      return;
    }
  }

  // --- Driving ------------------------------------------------------------------

  _drive(r, control, dt) {
    const { track } = this;
    const st = r.stats;
    let { steer, throttle, brake, drift, turbo } = control;
    for (const k of ['boost', 'safe', 'shield', 'slow', 'emp', 'paint', 'ghost', 'magnet', 'wait', 'scrape']) r[k] = Math.max(0, r[k] - dt);

    if (r.falling > 0) { this._fall(r, dt); return; }
    if (r.wreck > 0) { this._tumble(r, dt); return; }
    if (r.respawn > 0) {
      r.respawn -= dt;
      if (r.respawn <= 0) Object.assign(r, { respawn: 0, v: r.restart, safe: r.isPlayer ? 2.6 : 1.8 });
      return;
    }

    const spinning = r.spin > 0;
    if (spinning) { r.spin = Math.max(0, r.spin - dt); steer = 0; turbo = false; drift = false; }
    if (r.emp > 0) { turbo = false; drift = false; steer = steer * 0.55 + Math.sin(this.time * 9 + r.index) * 0.35; }
    throttle = throttle || turbo || r.boost > 0;
    r.steer += (steer - r.steer) * Math.min(1, dt * 12);
    r.braking = brake;
    this._drift(r, drift && !brake, steer, dt);

    // Speed
    const { route } = r;
    r.turboOn = turbo && r.turbo > 0 && !brake;
    if (r.turboOn) r.turbo = Math.max(0, r.turbo - dt * st.drain);
    else r.turbo = Math.min(1, r.turbo + dt * 0.012);
    const loop = route.isLoop(r.s);
    let top = st.top * (r.pace || 1);
    if (r.boost > 0) top *= st.pad;
    if (r.turboOn) top *= st.turbo;
    if (r.slow > 0) top *= 0.55;
    if (r.emp > 0) top *= 0.8;
    if (r.drifting) top *= 0.96;
    if (spinning) top *= 0.3;
    // Cars cruise after the flag, but keep their speed up where there is a jump to clear.
    if (r.finished && !this.drivers.jumpAhead(r)) top *= 0.6;
    if (brake && !r.air) {
      r.v = r.v > 0 ? Math.max(0, r.v - 42 * dt) : Math.max(-REVERSE, r.v - 16 * dt);
    } else if (throttle) {
      if (r.v < 0) r.v += 40 * dt;
      else if (r.v < top) r.v += st.accel * (r.boost > 0 || r.turboOn ? 2.2 : 1) * clamp(1.15 - r.v / top, 0.05, 1) * dt * (r.air ? 0.3 : 1);
      else r.v -= (r.v - top) * (spinning ? 3.5 : 1.5) * dt;
    } else if (!r.air) {
      const drag = (3 + Math.abs(r.v) * 0.28) * dt;
      r.v = Math.abs(r.v) <= drag ? 0 : r.v - Math.sign(r.v) * drag;
    }
    if (!r.air && Math.abs(r.v) > 1) r.v -= route.slopeAt(r.s) * (loop ? 7 : 11) * dt;
    if (loop) r.v = Math.max(r.v, 26);                 // loops never strand a car upside down

    // Sideways: steering against the corner's outward push. Steering bites less at speed.
    const bend = route.bendAt(r.s);
    const slip = st.slip * (r.drifting ? 0.62 : 1);
    const bite = clamp(r.v / 14, -0.6, 1) * (r.drifting ? 1.12 : 1);
    const want = r.steer * st.steer * bite - (r.air ? 0 : bend * r.v * r.v * slip);
    r.vu += (want - r.vu) * Math.min(1, dt * (r.air ? 2.6 : spinning ? 1.5 : r.drifting ? st.grip * 0.6 : st.grip));
    r.u += r.vu * dt;
    const before = r.s;
    this.advance(r, (r.v * dt) / clamp(1 - bend * r.u, 0.6, 1.5));
    this._fork(r);
    this._edges(r, dt);
    this._height(r, r.route === route ? before : r.s, dt, loop);
    this._solids(r);
    if (!r.air && !r.route.isGap(r.s) && !r.route.isGap(r.s + 6)) r.lastSafe = r.s;
    this._progress(r);
  }

  /** Checkpoints and laps. */
  _progress(r) {
    const { track } = this;
    const { checkpoints, length } = track;
    const lap = Math.floor(r.s / length);
    if (r.checkpoint < checkpoints.length - 1 && r.s >= r.lap * length + checkpoints[r.checkpoint]) {
      r.checkpoint += 1;
      this.emit('checkpoint', r, r.checkpoint, this.time - r.lapStart);
    }
    if (lap <= r.lap || r.checkpoint < checkpoints.length - 1) return;
    r.laps.push(this.time - r.lapStart);
    r.lapStart = this.time;
    r.lap = lap;
    r.checkpoint = 0;
    if (lap >= this.config.laps && !r.finished) {
      r.finished = ++this.finishers;
      r.finishTime = this.time;
      this.emit('finish', r);
    } else this.emit('lap', r);
    if (r.isPlayer) { this.coinTaken.fill(false); this.coinPull = []; }
  }

  /** Holding drift through a corner slides the car round it, and pays out a boost at the end. */
  _drift(r, wanted, steer, dt) {
    const able = wanted && !r.air && r.v > 17 && !r.route.isLoop(r.s);
    if (!r.drifting) {
      if (able && Math.abs(steer) > 0.3) { r.drifting = Math.sign(steer); r.driftTime = 0; this.emit('driftStart', r); }
    } else if (able) {
      r.driftTime += dt;
    } else {
      const { driftTime } = r;
      r.drifting = 0;
      if (driftTime > 0.55 && !r.air && r.spin <= 0) {
        r.boost = Math.max(r.boost, Math.min(1.2, 0.3 + driftTime * 0.4));
        this.addTurbo(r, Math.min(0.3, driftTime * 0.12));
        if (r.isPlayer) this.stunts.drifted(driftTime);
        this.emit('drift', r, driftTime);
      }
    }
    const lean = r.drifting ? r.drifting * 0.34 + steer * 0.2 : 0;
    r.slide += (lean - r.slide) * Math.min(1, dt * 8);
  }

  _edges(r, dt) {
    const side = Math.sign(r.u);
    if (Math.abs(r.u) <= EDGE) return;
    if (r.route.isOpen(r.s, side)) {
      if (Math.abs(r.u) > HALF_WIDTH + 0.3 && !r.air) this._drop(r);
      return;
    }
    r.u = side * EDGE;
    const force = r.vu * side;
    if (force > 0) {
      if (force > 5 && !r.air) {
        r.v *= 1 - Math.min(0.12, force * 0.007);
        this.emit('bump', r, force);
      }
      r.vu = -r.vu * 0.25;
    }
    if (r.air) return;
    r.v -= Math.min(r.v, 5 * dt);
    if (r.scrape <= 0 && r.v > 15) { r.scrape = 0.07; this.emit('scrape', r, side); }
  }

  /** Follows the deck, takes off over crests and gaps, and lands again. */
  _height(r, before, dt, loop) {
    const track = r.route;
    const y0 = track.heightAt(before);
    const y1 = track.heightAt(r.s);
    if (loop) {
      if (r.air) this._land(r);
      Object.assign(r, { h: 0, vy: 0 });
      return;
    }
    if (!r.air) {
      const climb = dt > 0 ? (y1 - y0) / dt : 0;
      const free = r.vy - GRAVITY * dt;
      if (track.isGap(r.s) || climb < free - 1.5) {
        r.air = true;
        r.airTime = 0;
        r.y = y0 + r.vy * dt;
        r.vy = free;
        r.h = r.y - y1;
        r.rolled = false;
        if (track.isGap(r.s)) {
          r.rollDir = Math.abs(r.steer) > 0.45 ? Math.sign(r.steer) : 0;
          this.emit('takeoff', r);
        } else r.rollDir = 0;
      } else r.vy = climb;
      return;
    }
    r.airTime += dt;
    r.vy -= GRAVITY * dt;
    r.y += r.vy * dt;
    r.h = r.y - y1;
    if (r.rollDir) {
      r.roll += dt * 8.2;
      if (r.roll >= Math.PI * 2) { r.roll = 0; r.rollDir = 0; r.rolled = true; }
    }
    if (track.isGap(r.s)) {
      if (r.h < -2.5) this._drop(r);
    } else if (r.h < -2) this._drop(r);                // met the far edge from below
    else if (r.h <= 0) this._land(r);
  }

  _land(r) {
    const { airTime } = r;
    Object.assign(r, { air: false, h: 0, roll: 0, rollDir: 0, vy: 0 });
    if (airTime < 0.3) return;
    this.emit('land', r, clamp(airTime, 0.3, 1.4));
    if (r.rolled) this.addTurbo(r, 0.35);
    else if (airTime > 0.75) this.addTurbo(r, 0.15);
    if (r.isPlayer) this.stunts.landed(airTime, r.rolled);
    r.rolled = false;
  }

  _drop(r) {
    if (r.out) return;
    r.falling = 1.1;
    r.air = true;
    r.y = r.route.heightAt(r.s) + r.h;
    r.vy = Math.min(r.vy, 0);
    if (r.isPlayer) this.stunts.drop();
    this.emit('fall', r);
  }

  _fall(r, dt) {
    r.falling -= dt;
    r.s += r.v * 0.5 * dt * (r.route.rate || 1);
    r.u += r.vu * dt;
    r.vy -= GRAVITY * dt;
    r.y += r.vy * dt;
    r.h = Math.max(r.y - r.route.heightAt(r.s), -FALL_DEPTH * 4);
    if (r.falling <= 0) this._rejoin(r);
  }

  /** Back on the deck. Near a gap that means far enough back, and fast enough, to clear it. */
  _rejoin(r) {
    const { track } = this;
    let s = r.lastSafe;
    const gap = r.route === track && track.gaps.find((g) => { const d = track.delta(r.lastSafe, g.from); return d > -4 && d < 30; });
    if (gap) {
      s = r.lastSafe + track.delta(r.lastSafe, gap.from) - 46;
      // Between two jumps there is less room: start just past the first one, but faster.
      const first = track.gaps.find((g) => { const d = track.delta(g.to, gap.from); return g !== gap && d > 0 && d < 48; });
      if (first) s = Math.max(s, r.lastSafe + track.delta(r.lastSafe, first.to) + 3);
    }
    Object.assign(r, { s, u: 0, h: 0, v: 0, vu: 0, vy: 0, air: false, falling: 0, wreck: 0, tumble: 0, spin: 0, slow: 0, emp: 0, drifting: 0, slide: 0,
      respawn: 0.4 + (r.isPlayer ? 0 : DIFFICULTIES[this.config.difficulty].recover), boost: 0, roll: 0, rollDir: 0 });
    r.restart = gap ? 32 : 24;
    if (gap) r.boost = 2.2;
    this.emit('respawn', r);
  }

  /** Puts a stuck car back in the middle of the track. */
  recover(r) {
    if (!this.started || r.out || r.finished) return;
    this._rejoin(r);
    r.respawn = 0.8;
  }

  /** Crashes a car: it cartwheels to a stop, then rejoins the race. */
  wreck(r, by, cause) {
    if (r.out || r.finished) return;
    const track = r.route;
    Object.assign(r, {
      wreck: WRECK_TIME, tumble: 0, spin: 0, boost: 0, slow: 0, turboOn: false, roll: 0, rollDir: 0, drifting: 0, health: 1,
      y: track.heightAt(r.s) + r.h, vy: track.isLoop(r.s) ? 0 : 13, v: r.v * 0.7, air: true,
    });
    if (by && by !== r) {
      by.takedowns += 1;
      this.addTurbo(by, 0.3);
    }
    if (r.isPlayer) this.stunts.drop();
    this.emit('wreck', r, by, cause);
  }

  _tumble(r, dt) {
    const track = r.route;
    r.wreck -= dt;
    r.tumble += dt * (4 + r.v * 0.28);
    r.v *= Math.exp(-1.9 * dt);
    // Stay on this side of a gap: the wreck should not drop out of sight.
    if (!track.isGap(r.s + r.v * dt + 1)) this.advance(r, r.v * dt);
    r.u = clamp(r.u + r.vu * dt, -EDGE, EDGE);
    r.vu *= Math.exp(-2 * dt);
    r.vy -= GRAVITY * dt;
    r.h += r.vy * dt;
    if (r.h < 0) { r.h = 0; r.vy = Math.abs(r.vy) * 0.45; }
    if (r.wreck <= 0) this._rejoin(r);
  }

  _solids(r) {
    if (r.h > 2.4 || r.route !== this.track) return;
    for (const o of this.track.solids) {
      const ds = this.track.delta(r.s, o.s);
      if (Math.abs(ds) > 4) continue;
      const du = r.u - o.u;
      const reach = o.radius + 0.75;
      if (Math.abs(du) > reach || Math.abs(ds) > o.radius + 1.2) continue;
      const dir = Math.abs(du) < 0.3 ? -Math.sign(o.u) || 1 : Math.sign(du);
      const headOn = Math.abs(du) < reach * 0.75;
      if (headOn && ds > 0 && r.v > 30 && r.safe <= 0) {
        r.safe = 0.7;
        if (this.damage(r, 0.55, null, 'crash')) return;
      }
      if (headOn && ds > 0) r.v *= 0.5;
      r.u += dir * (reach - Math.abs(du)) * 0.35;
      r.vu = dir * 11;
      this.emit('bump', r, headOn ? 16 : 8);
    }
  }

  /** Cars push each other apart; a hard enough hit from behind wrecks the one in front. */
  _bumps() {
    const list = this.racers;
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i];
        const b = list[j];
        if (a.out || b.out || a.route !== b.route || a.ghost > 0 || b.ghost > 0 || Math.abs(a.h - b.h) > 1.3) continue;
        const ds = this.track.delta(a.s, b.s);
        const du = b.u - a.u;
        if (Math.abs(ds) > 2.7 || Math.abs(du) > 1.6) continue;
        if (Math.abs(ds) / 2.7 > Math.abs(du) / 1.6) {
          const [back, front] = ds > 0 ? [a, b] : [b, a];
          const closing = back.v - front.v;
          if (closing > 0) {
            // Ramming: turbo and boost pads make the hit count for more.
            const force = closing + (back.turboOn ? 5 : 0) + (back.boost > 0 ? 3 : 0);
            // Tougher cars shrug off harder hits.
            if (force > RAM_SPEED + (1.1 - front.stats.fragile) * 5 && closing > 3 && front.safe <= 0) {
              back.v -= closing * 0.25;
              if (this.hit(front, back, 'ram')) continue;
            }
            back.v -= closing * 0.55;
            front.v += closing * 0.45;
            if (closing > 5) this.emit('bump', a.isPlayer ? a : b, closing);
          }
          back.s -= (2.7 - Math.abs(ds)) * 0.25;
        } else {
          const dir = Math.sign(du) || 1;
          const push = (1.6 - Math.abs(du)) * 0.5;
          a.u -= dir * push;
          b.u += dir * push;
          const hit = (a.vu - b.vu) * dir;
          if (hit > 0) {
            a.vu -= dir * hit * 0.8;
            b.vu += dir * hit * 0.8;
            if (hit > 5) this.emit('bump', a.isPlayer ? a : b, hit);
          }
        }
      }
    }
  }

  _sensors(r) {
    const { track } = this;
    const near = (o, along, across) => (o.route || track) === r.route && Math.abs(track.delta(r.s, o.s)) < along && Math.abs(r.u - o.u) < across;
    if (r.h < 1.2) {
      for (const p of track.pads) {
        if (r.boost < 0.9 && near(p, 2.6, 2)) { r.boost = 1.25; r.v += 5; this.emit('pad', r, p); }
      }
    }
    if (r.h < 2 && !r.item && r.wait <= 0 && this.config.mode !== 'trial') {
      for (const b of track.boxes) {
        if (this.boxTimer[b.id] || !near(b, 1.7, 1.4)) continue;
        this.boxTimer[b.id] = 5;
        r.item = this.powerups.roll(r);
        r.trigger = 0.6 + Math.random() * DIFFICULTIES[this.config.difficulty].patience;
        this.emit('box', r, b);
        break;
      }
    }
    if (r.h < 2.5) {
      for (const n of track.nitro) {
        if (this.nitroTimer[n.id] || !near(n, 1.7, 1.4)) continue;
        this.nitroTimer[n.id] = 6;
        this.addTurbo(r, 0.45);
        this.emit('nitro', r, n);
      }
    }
    if (!r.isPlayer || r.finished) return;
    for (const c of track.coins) {
      if (this.coinTaken[c.id]) continue;
      const pull = this.coinPull[c.id];
      const at = pull ? { route: c.route, s: c.s + pull.s, u: c.u + pull.u, h: c.h + pull.h } : c;
      if (!near(at, 1.7, 1.5) || Math.abs(at.h - 0.6 - r.h) > 2.2) continue;
      this.coinTaken[c.id] = true;
      this.addTurbo(r, 0.035);
      this.emit('coin', r, c);
    }
  }

  addTurbo(r, amount) { r.turbo = Math.min(1, r.turbo + amount); }

  /** Takes durability off a car, wrecking it when none is left. Returns true if it wrecked. */
  damage(r, amount, by, cause) {
    r.health -= amount * r.stats.fragile;
    if (r.health > 0) return false;
    this.wreck(r, by, cause);
    return true;
  }

  /** Hits a car: see HITS. Ramming and villains wreck it outright. False if protected. */
  hit(r, by, cause) {
    if (r.out || r.safe > 0 || r.finished) return false;
    if (r.ghost > 0 && cause !== 'emp') return false;
    if (r.shield > 0) {
      r.shield = 0;
      r.safe = 0.8;
      this.emit('block', r);
      return false;
    }
    const effect = HITS[cause];
    if (!effect) {
      this.wreck(r, by, cause);
      return true;
    }
    if (by) this.addTurbo(by, 0.12);
    if (this.damage(r, effect.damage, by, cause)) return true;
    for (const k of ['slow', 'emp', 'paint', 'spin']) if (effect[k]) r[k] = Math.max(r[k], effect[k] * (r.isPlayer ? 0.85 : 1));
    if (effect.spin) {
      r.safe = r.isPlayer ? 3.2 : 2.2;                 // no chain of hits
      r.boost = 0;
      r.drifting = 0;
      if (!r.air && !r.route.isLoop(r.s)) Object.assign(r, { air: true, airTime: 0, y: r.route.heightAt(r.s), vy: 9, rollDir: 0 });
      if (r.isPlayer) this.stunts.drop();
    } else if (cause !== 'paint') r.safe = 0.7;
    if (effect.slow) r.boost = 0;
    this.emit('hit', r, by, cause);
    return true;
  }

  /** Uses the car's power-up. */
  activate(r) {
    if (!r.item || r.out || r.finished || r.emp > 0 || !this.started) return;
    const kind = r.item;
    r.item = null;
    r.wait = COOLDOWN;
    this.powerups.use(r, kind);
  }

  _rank() {
    [...this.racers]
      .sort((a, b) => (a.finished || 99) - (b.finished || 99) || b.s - a.s)
      .forEach((r, i) => { r.rank = i + 1; });
  }
}
