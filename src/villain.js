const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * What every villain has in common. It comes and goes:
 *
 *   away -> warning -> (one of its plans) -> leave -> away
 *
 * A subclass says where it arrives, what it does while active and how it touches
 * cars. Explosives, a zap or driving into it with a shield knock it dizzy.
 */
class Villain {
  constructor(race) {
    this.race = race;
    this.reset();
  }

  reset() {
    Object.assign(this, {
      state: 'away', timer: this.first, visits: 0, s: 0, u: 0, h: 0, v: 0, vy: 0, dizzy: 0, clock: 0, pull: 0, plan: this.plans[0],
    });
    /** Things it has thrown: { s, u, h, ... } */
    this.shots = [];
  }

  /** On the deck and able to interact. */
  get active() { return this.state === this.plan; }
  get visible() { return this.active || this.state === 'leave'; }
  /** How it is coming at the player, for the camera. */
  get chasing() { return this.state === 'chase'; }
  /** Extra things rivals should steer round: { s, u, w, cost } */
  get hazards() { return []; }

  _enter(state, timer) {
    this.state = state;
    this.timer = timer;
  }

  /** Avoid arriving in mid-air or on a loop. */
  _clear(s) {
    const { track } = this.race;
    for (let d = -14; d <= 14; d += 7) if (track.isGap(s + d) || track.isLoop(s + d)) return false;
    return true;
  }

  update(dt) {
    const { race } = this;
    const { player } = race;
    this.clock += dt;
    this.timer -= dt;
    this.pull = 0;

    if (this.state === 'away') {
      if (this.timer <= 0 && !player.finished && !player.out) {
        this.plan = this.plans[this.visits++ % this.plans.length];
        this._enter('warning', 1.6);
        race.emit('villain', 'warning', this.plan);
      }
      return;
    }
    if (this.state === 'warning') {
      const { ahead, time } = this.arrival[this.plan];
      const s = player.s + ahead;
      if (this.timer > 0 || player.out || !this._clear(s)) return;
      Object.assign(this, { s, u: 0, h: 16, v: player.v, vy: 0, dizzy: 0 });
      this._enter(this.plan, time);
      return;
    }
    if (this.state === 'leave') {
      this.h += (this.vy -= 30 * dt) * dt;
      this.u += this.away * 10 * dt;
      this.s += this.v * dt;
      if (this.timer <= 0) this._enter('away', 11 + Math.random() * 6);
      return;
    }

    const landed = this.h === 0;
    this.h = Math.max(0, this.h - 26 * dt);
    if (!landed && this.h === 0) race.emit('villain', 'land', this.plan);

    if (this.dizzy > 0) {
      this.dizzy = Math.max(0, this.dizzy - dt);
      this.v *= Math.exp(-2.2 * dt);
      this.s += this.v * dt;
      if (this.dizzy === 0) this._leave();
      return;
    }
    this._act(dt, race.track.delta(this.s, player.s));
    this.s += this.v * dt;
    if (this.active) this._touch(dt);
    if (this.active && this.timer <= 0) this._leave();
  }

  /** Wrecks any car it runs into. */
  _touch() {
    const { race } = this;
    for (const r of race.racers) {
      if (r.out || r.finished || r.route !== race.track) continue;
      if (Math.abs(race.track.delta(this.s, r.s)) > this.reach || Math.abs(r.u - this.u) > this.width || r.h > 2.6 || this.h > 1.5) continue;
      if (r.shield > 0) {
        r.shield = 0;
        r.safe = 1.5;
        race.emit('block', r);
        this.stun(r);
        return;
      }
      if (race.hit(r, null, this.kind)) {
        r.vu = (Math.sign(r.u - this.u) || 1) * 9;
        if (r.isPlayer) { this._leave(); return; }
      }
    }
  }

  stun(by) {
    if (!this.active || this.dizzy > 0) return;
    this.dizzy = 1.7;
    this.race.emit('villain', 'stunned', by);
  }

  _leave() {
    this.away = this.u >= 0 ? 1 : -1;
    this.vy = 15;
    this._enter('leave', 2);
    this.race.emit('villain', 'leave');
  }
}

const SUCTION = 24;

/**
 * Living room: a robot vacuum that hates mess, and cars are mess.
 * chase: drops in behind the player, drags cars back and swallows any it reaches.
 * block: drops in ahead and weaves across the deck.
 */
export class Vacuum extends Villain {
  get kind() { return 'vacuum'; }
  get name() { return 'Vacuum'; }
  get first() { return 12; }
  get plans() { return ['chase', 'block']; }
  get arrival() { return { chase: { ahead: -30, time: 9.5 }, block: { ahead: 85, time: 12 } }; }
  get reach() { return 4.4; }
  get width() { return 4.1; }

  _act(dt, gap) {
    const { player } = this.race;
    if (this.state === 'chase') {
      // Closes in steadily; turbo, pads and clean driving pull away from it.
      const pace = player.out ? player.v : Math.min(player.v + clamp((gap - 9) * 0.9, -4, 16), 50) + 1.6;
      this.v += (pace - this.v) * Math.min(1, dt * 2.4);
      this.u += clamp(player.u * 0.7 - this.u, -4.2 * dt, 4.2 * dt);
      if (gap > 70 || player.finished) this._leave();
    } else {
      this.v += (25 - this.v) * Math.min(1, dt * 1.5);
      this.u = Math.sin(this.clock * 1.5) * 2.5;
      if (gap > 16 || player.finished) this._leave();
    }
  }

  _touch(dt) {
    if (this.state === 'chase' && this.h < 1) {
      for (const r of this.race.racers) {
        const d = this.race.track.delta(this.s, r.s);
        if (r.out || r.finished || r.route !== this.race.track || d <= 0 || d >= SUCTION) continue;
        const k = 1 - d / SUCTION;
        r.v = Math.max(8, r.v - k * (r.isPlayer ? 9 : 5) * dt);
        r.u += clamp(this.u - r.u, -1.6 * k * dt, 1.6 * k * dt);
        if (r.isPlayer) this.pull = k;
      }
    }
    super._touch();
  }
}

const FLIGHT = 1.15;                                   // seconds a lobbed slice is in the air
const SPLAT = { along: 2.7, across: 1.9 };

/**
 * Kitchen: a toaster with a grudge.
 * lob:  hops along ahead of the player, facing back, and lobs toast at the road
 *       in front of the cars. A direct hit wrecks; the slice then lies there,
 *       butter side down, and spins out whoever drives over it.
 * skid: stands its ground up ahead and sends slices skidding across the track,
 *       bouncing from rail to rail.
 */
export class Toaster extends Villain {
  get kind() { return 'toaster'; }
  get name() { return 'Toaster'; }
  get first() { return 10; }
  get plans() { return ['lob', 'skid']; }
  get arrival() { return { lob: { ahead: 46, time: 10 }, skid: { ahead: 110, time: 13 } }; }
  get reach() { return 3.2; }
  get width() { return 3.7; }

  reset() {
    super.reset();
    this.reload = 0;
    this.nextId = 1;
    this.pop = 0;
  }

  get hazards() {
    return this.shots.map((k) => ({ s: k.kind === 'lob' ? k.to : k.s, u: k.kind === 'lob' ? k.u1 : k.u, w: 2.4, cost: 7 }));
  }

  update(dt) {
    super.update(dt);
    this.pop = Math.max(0, this.pop - dt * 3);
    this._shots(dt);
  }

  _act(dt, gap) {
    const { race } = this;
    const { player, track } = race;
    this.reload -= dt;
    if (player.finished) { this._leave(); return; }
    if (this.state === 'lob') {
      // Keeps its distance, but turbo can catch it.
      const pace = player.out ? 12 : clamp(player.v + (gap + 33) * 0.7, 10, 54);
      this.v += (pace - this.v) * Math.min(1, dt * 3);
      this.u = Math.sin(this.clock * 1.1) * 2;
      if (gap > 12) { this._leave(); return; }
      if (this.reload > 0 || this.h > 0 || player.out) return;
      this.reload = 1.25;
      const mark = player.s + player.v * FLIGHT + 1;
      if (track.isGap(mark) || track.isLoop(mark) || track.isGap(mark + 5)) return;
      // One slice at the player's lane, one to the side, so there is always a way through.
      const first = clamp(player.u + player.vu * 0.3, -4.6, 4.6);
      const second = first + (first > 0 ? -1 : 1) * (4 + Math.random());
      this._lob(mark, first);
      this._lob(mark + 3 + Math.random() * 4, second);
    } else {
      this.v += (9 - this.v) * Math.min(1, dt * 2);
      this.u = Math.sin(this.clock * 0.9) * 3;
      if (gap > 12) { this._leave(); return; }
      if (this.reload > 0 || this.h > 0 || gap < -120 || gap > -14) return;
      this.reload = 0.62;
      this.side = -(this.side || 1);
      this.shots.push({ id: this.nextId++, kind: 'skid', s: this.s - 3, u: this.u, h: 0, vs: -11, vu: this.side * (6 + Math.random() * 3), life: 6 });
      this._popped();
    }
  }

  _lob(to, u1) {
    this.shots.push({ id: this.nextId++, kind: 'lob', from: this.s, to, u0: this.u, u1, t: 0, s: this.s, u: this.u, h: 4 });
    this._popped();
  }

  _popped() {
    this.pop = 1;
    this.race.emit('villain', 'pop', this.plan);
  }

  _shots(dt) {
    const { race } = this;
    const { track } = race;
    const over = (r, k, along, across) => r.route === track && Math.abs(track.delta(k.s, r.s)) < along && Math.abs(r.u - k.u) < across;
    this.shots = this.shots.filter((k) => {
      if (k.kind === 'lob') {
        k.t = Math.min(1, k.t + dt / FLIGHT);
        k.s = k.from + track.delta(k.from, k.to) * k.t;
        k.u = k.u0 + (k.u1 - k.u0) * k.t;
        k.h = 4 * (1 - k.t) + 44 * k.t * (1 - k.t);
        if (k.t < 1) return true;
        race.emit('villain', 'splat', k);
        for (const r of race.racers) if (!r.out && r.h < 2.5 && over(r, k, SPLAT.along, SPLAT.across)) race.hit(r, null, 'splat');
        Object.assign(k, { kind: 'flat', h: 0, life: 4.5 });
        return true;
      }
      k.life -= dt;
      if (k.kind === 'skid') {
        k.s += k.vs * dt;
        k.u += k.vu * dt;
        if (Math.abs(k.u) > 5) { k.u = Math.sign(k.u) * 5; k.vu = -k.vu; }
        if (track.isGap(k.s) || track.isLoop(k.s)) return false;
      }
      for (const r of race.racers) {
        if (r.out || r.finished || r.h > 1 || r.safe > 0 || !over(r, k, 1.9, 1.5)) continue;
        race.hit(r, null, 'toast');
        race.emit('villain', 'splat', k);
        return false;
      }
      return k.life > 0;
    });
  }
}

/**
 * Villains that strike marked spots on the road. A red ring shows each spot for
 * `fuse` seconds first, and there is always a way round.
 * strike: keeps ahead of the player, aiming at the road in front of the cars.
 * block:  comes down to the deck and weaves across it.
 */
class Striker extends Villain {
  get first() { return 11; }
  get plans() { return ['strike', 'block']; }
  get arrival() { return { strike: { ahead: 48, time: 10 }, block: { ahead: 88, time: 11 } }; }
  get reach() { return 3; }
  get width() { return 3.4; }
  /** fuse, every: seconds. hit: at the centre; edge: outside it. stay: seconds a patch is left behind. */
  get style() { return { fuse: 1.2, every: 1.3, hit: 'strike', edge: null, stay: 0, weave: 1.4 }; }

  reset() {
    super.reset();
    this.reload = 0;
    this.nextId = 1;
    this.swing = 0;                                    // 1 just after a strike, for the animation
  }

  get hazards() { return this.shots.map((k) => ({ s: k.s, u: k.u, w: k.w + 0.7, cost: 7 })); }

  update(dt) {
    super.update(dt);
    this.swing = Math.max(0, this.swing - dt * 2.2);
    this._shots(dt);
  }

  /** Where the spots go: lanes for one volley. */
  _pattern(player) {
    const first = clamp(player.u + player.vu * 0.3, -4.4, 4.4);
    return [[0, first], [4 + Math.random() * 4, first + (first > 0 ? -1 : 1) * (4.2 + Math.random())]];
  }

  _act(dt, gap) {
    const { player, track } = this.race;
    const { style } = this;
    this.reload -= dt;
    if (player.finished || gap > 12) { this._leave(); return; }
    if (this.state === 'block') {
      this.v += (24 - this.v) * Math.min(1, dt * 1.5);
      this.u = Math.sin(this.clock * style.weave) * 3;
      return;
    }
    const pace = player.out ? 12 : clamp(player.v + (gap + 38) * 0.7, 10, 56);
    this.v += (pace - this.v) * Math.min(1, dt * 3);
    this.u = Math.sin(this.clock * 1.1) * 2.2;
    if (this.reload > 0 || this.h > 0 || player.out || player.route !== track) return;
    this.reload = style.every;
    const mark = player.s + player.v * style.fuse + 1;
    for (const [ds, u] of this._pattern(player)) {
      const s = mark + ds;
      if (track.isGap(s) || track.isLoop(s) || track.isGap(s + 5)) continue;
      this.shots.push({ id: this.nextId++, kind: 'mark', s, u: clamp(u, -4.8, 4.8), h: 0, w: 1.9, t: 0, life: 0 });
    }
    this.race.emit('villain', 'aim', this.plan);
  }

  _shots(dt) {
    const { race, style } = this;
    const { track } = race;
    const over = (r, k, along, across) => r.route === track && !r.out && !r.finished && Math.abs(track.delta(k.s, r.s)) < along && Math.abs(r.u - k.u) < across;
    this.shots = this.shots.filter((k) => {
      if (k.kind === 'mark') {
        k.t = Math.min(1, k.t + dt / style.fuse);
        if (k.t < 1) return true;
        this.swing = 1;
        for (const r of race.racers) {
          if (r.h > 2.5 || !over(r, k, 3, k.w)) continue;
          race.hit(r, null, over(r, k, 2, k.w * 0.7) || !style.edge ? style.hit : style.edge);
        }
        race.emit('villain', 'strike', k);
        Object.assign(k, { kind: 'patch', life: style.stay });
      }
      k.life -= dt;
      if (style.stay && style.edge) {
        for (const r of race.racers) if (r.h < 1 && r.safe <= 0 && over(r, k, 1.8, 1.6)) { race.hit(r, null, style.edge); return false; }
      }
      return k.life > -0.35;
    });
  }
}

/** Jungle: hangs on its thread over the road and spits webs that stay sticky. */
export class Spider extends Striker {
  get kind() { return 'spider'; }
  get name() { return 'Spider'; }
  get style() { return { fuse: 1.15, every: 1.2, hit: 'web', edge: 'web', stay: 5, weave: 1.6 }; }
}

/** Desert: a sand worm that rears up beside the track and hurls rocks at it. */
export class Worm extends Striker {
  get kind() { return 'worm'; }
  get name() { return 'Sand worm'; }
  get style() { return { fuse: 1.3, every: 1.5, hit: 'boulder', edge: 'rock', stay: 4, weave: 1.1 }; }
}

/** Neon City: a security drone calling down lightning, three bolts in a row. */
export class Drone extends Striker {
  get kind() { return 'drone'; }
  get name() { return 'Drone'; }
  get style() { return { fuse: 1.05, every: 1.6, hit: 'bolt', edge: null, stay: 0, weave: 1.9 }; }

  _pattern(player) {
    const side = Math.random() < 0.5 ? -1 : 1;
    return [[0, clamp(player.u, -4.4, 4.4)], [9, side * 3], [18, -side * 3]];
  }
}

/** Stunt Arena: a giant squeaky mallet that slams one side of the road, then the other. */
export class Hammer extends Striker {
  get kind() { return 'hammer'; }
  get name() { return 'Mallet'; }
  get style() { return { fuse: 1.25, every: 1.1, hit: 'slam', edge: 'rock', stay: 0, weave: 1.5 }; }

  _pattern() {
    this.side = -(this.side || 1);
    return [[0, this.side * 3.3], [0, this.side * 0.7]];
  }
}

export const VILLAINS = { vacuum: Vacuum, toaster: Toaster, spider: Spider, worm: Worm, drone: Drone, hammer: Hammer };
