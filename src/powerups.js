const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** `odds` weigh how often a box holds each one: at the front of the field, then at the back. */
export const POWERUPS = {
  turbo: { name: 'Turbo Blast', odds: [2, 5] },
  emp: { name: 'EMP Pulse', odds: [2, 3] },
  paint: { name: 'Paint Splash', odds: [2, 4] },
  foam: { name: 'Foam Launcher', odds: [5, 6] },
  bubble: { name: 'Bubble Shield', odds: [5, 2] },
  magnet: { name: 'Magnetic Field', odds: [3, 1] },
  ghost: { name: 'Ghost Mode', odds: [2, 3] },
  confetti: { name: 'Confetti Burst', odds: [4, 4] },
  decoy: { name: 'Decoy Car', odds: [4, 1] },
  repair: { name: 'Repair Boost', odds: [2, 2] },
};

export const EMP_RANGE = 30;
export const COOLDOWN = 1.6;                           // seconds after using one before the next pickup
const BURST = { along: 13, across: 8 };
const PAINT_FLIGHT = 0.7;
const MAGNET = { along: 17, speed: 30 };

/** What each power-up does. All of it is toy-box stuff, and all of it moves in track coordinates. */
export class PowerUps {
  constructor(race) {
    this.race = race;
    this.reset();
  }

  reset() {
    this.foam = [];
    this.paint = [];
    this.decoys = [];
    this.nextId = 1;
  }

  /** What a box gives this car. Those behind get more help catching up. */
  roll(r) {
    const { racers } = this.race;
    const back = racers.length > 1 ? (r.rank - 1) / (racers.length - 1) : 0.5;
    const list = Object.entries(POWERUPS).filter(([k]) => {
      if (k === 'repair') return r.health < 0.85;
      if (k === 'magnet') return r.isPlayer;           // rivals don't collect coins
      return racers.length > 1 || ['turbo', 'bubble', 'magnet'].includes(k);
    });
    const weight = ([, p]) => p.odds[0] + (p.odds[1] - p.odds[0]) * back;
    let pick = Math.random() * list.reduce((sum, p) => sum + weight(p), 0);
    for (const p of list) if ((pick -= weight(p)) <= 0) return p[0];
    return 'turbo';
  }

  /** Nearest thing worth aiming at up the road. A decoy fools everyone but its owner. */
  target(r, range, villains = true) {
    const { race } = this;
    const { track, villain } = race;
    if (villains && r.isPlayer && r.route === track && villain.active && !villain.dizzy) {
      const d = track.delta(r.s, villain.s);
      if (d > -40 && d < 70) return villain;
    }
    let best = null;
    let bestD = range;
    for (const o of [...race.racers, ...this.decoys]) {
      if (o === r || o.owner === r || o.out || o.finished || o.ghost > 0 || o.route !== r.route) continue;
      const d = track.delta(r.s, o.s);
      if (d > 3 && d < bestD) { best = o; bestD = d; }
    }
    return best;
  }

  /** Would a rival bother using this right now? */
  worthUsing(r) {
    const { race } = this;
    const near = (lo, hi) => race.racers.some((o) => {
      const d = race.track.delta(r.s, o.s);
      return o !== r && !o.out && !o.finished && o.safe <= 0 && o.route === r.route && d > lo && d < hi;
    });
    const threatened = this.foam.some((k) => k.target === r) || r.trigger < -4;
    switch (r.item) {
      case 'foam': return near(6, 55);
      case 'paint': return near(8, 60);
      case 'emp': return near(-EMP_RANGE * 0.7, EMP_RANGE * 0.7);
      case 'confetti': return near(-10, 11);
      case 'decoy': return near(-40, -4) || r.trigger < -5;
      case 'turbo': return race.drivers.straight(r);
      case 'ghost': return near(2, 12);
      case 'repair': return true;
      default: return threatened;
    }
  }

  use(r, kind) {
    const { race } = this;
    const { track, villain } = race;
    let target = null;
    const reached = (o, range) => o !== r && !o.out && !o.finished && o.route === r.route && Math.abs(track.delta(r.s, o.s)) < range;
    if (kind === 'turbo') {
      r.boost = 2.4;
      r.v += 6;
      race.addTurbo(r, 0.25);
    } else if (kind === 'emp') {
      for (const o of race.racers) if (reached(o, EMP_RANGE)) race.hit(o, r, 'emp');
      if (villain.active && r.route === track && Math.abs(track.delta(r.s, villain.s)) < EMP_RANGE + 6) villain.stun(r);
    } else if (kind === 'paint') {
      target = this.target(r, 75);
      const reach = target ? track.delta(r.s, target.s) + target.v * PAINT_FLIGHT : r.v * PAINT_FLIGHT + 24;
      this.paint.push({ id: this.nextId++, owner: r, target, route: r.route, from: r.s, reach, u0: r.u, u1: target ? target.u : r.u, h0: r.h + 1, t: 0, s: r.s, u: r.u, h: 1 });
    } else if (kind === 'foam') {
      target = this.target(r, 95);
      const dir = target === villain && track.delta(r.s, target.s) < 0 ? -1 : 1;
      this.foam.push({ id: this.nextId++, owner: r, target, route: r.route, s: r.s + dir * 2.5, u: r.u, h: r.h + 0.9, dir, v: Math.max(r.v, 25) + 30, life: 3 });
    } else if (kind === 'bubble') {
      r.shield = 7;
    } else if (kind === 'magnet') {
      r.magnet = 8;
    } else if (kind === 'ghost') {
      r.ghost = 5;
    } else if (kind === 'confetti') {
      for (const o of race.racers) {
        if (!reached(o, BURST.along) || o.h > 5) continue;
        const d = Math.hypot(track.delta(r.s, o.s) / BURST.along, (o.u - r.u) / BURST.across);
        if (d < 1) race.hit(o, r, 'confetti');
      }
      if (villain.active && r.route === track && Math.abs(track.delta(r.s, villain.s)) < 16) villain.stun(r);
    } else if (kind === 'decoy') {
      this.decoys.push({ id: this.nextId++, owner: r, isDecoy: true, info: r.info, route: r.route, s: r.s - 3, u: r.u, h: 0, v: r.v * 0.86, life: 7, lane: r.u > 0 ? -2.6 : 2.6 });
    } else if (kind === 'repair') {
      Object.assign(r, { health: 1, slow: 0, emp: 0, paint: 0, spin: 0 });
      r.safe = Math.max(r.safe, 0.6);
    }
    race.emit('power', r, kind, target);
  }

  _pop(decoy) {
    decoy.life = 0;
    this.race.emit('decoyGone', decoy);
  }

  update(dt) {
    const { race } = this;
    const { track, villain } = race;
    const passed = (k, from, o, reach) => {
      const d = track.delta(from, o.s) * k.dir;
      return (o.route || track) === k.route && d > -1.5 && d < k.v * dt + 1.8 && Math.abs(o.u - k.u) < reach;
    };

    this.foam = this.foam.filter((k) => {
      k.life -= dt;
      const t = k.target;
      const from = k.s;
      race.advance(k, k.v * k.dir * dt);
      if (t && !t.out && t.life !== 0 && (t.route || track) === k.route) {
        k.u += clamp(t.u - k.u, -8.5 * dt, 8.5 * dt);
        k.h += clamp((t.h || 0) + 0.9 - k.h, -9 * dt, 9 * dt);
      } else k.h += clamp(0.9 - k.h, -6 * dt, 6 * dt);
      const struck = race.racers.find((o) => o !== k.owner && !o.out && o.ghost <= 0 && Math.abs(o.h + 0.9 - k.h) < 2 && passed(k, from, o, 1.5));
      const fooled = !struck && this.decoys.find((o) => o.owner !== k.owner && passed(k, from, o, 1.6));
      const villainHit = villain.active && k.owner.isPlayer && passed(k, from, villain, 3.8);
      if (struck) race.hit(struck, k.owner, 'foam');
      else if (fooled) this._pop(fooled);
      else if (villainHit) villain.stun(k.owner);
      else if (k.life > 0 && !track.solids.some((o) => passed(k, from, o, o.radius))) return true;
      race.emit('splash', k, 'foam');
      return false;
    });

    this.paint = this.paint.filter((b) => {
      b.t = Math.min(1, b.t + dt / PAINT_FLIGHT);
      if (b.target && !b.target.out) b.u1 = b.target.u;
      b.s = b.from + b.reach * b.t;
      b.u = b.u0 + (b.u1 - b.u0) * b.t;
      b.h = b.h0 * (1 - b.t) + 24 * b.t * (1 - b.t);
      if (b.t < 1) return true;
      for (const o of race.racers) {
        if (o === b.owner || o.out || o.route !== b.route || o.h > 4) continue;
        if (Math.abs(track.delta(b.s, o.s)) < 7 && Math.abs(o.u - b.u) < 3.2) race.hit(o, b.owner, 'paint');
      }
      if (villain.active && b.owner.isPlayer && b.route === track && Math.abs(track.delta(b.s, villain.s)) < 8) villain.stun(b.owner);
      race.emit('splash', b, 'paint');
      return false;
    });

    this.decoys = this.decoys.filter((d) => {
      d.life -= dt;
      race.advance(d, d.v * dt);
      d.u += clamp(d.lane - d.u, -3 * dt, 3 * dt);
      if (d.life <= 0 || d.route.isGap(d.s + 3)) { race.emit('decoyGone', d); return false; }
      const r = race.racers.find((o) => o !== d.owner && !o.out && o.safe <= 0 && o.h < 1.5 && o.route === d.route
        && Math.abs(track.delta(o.s, d.s)) < 2.4 && Math.abs(o.u - d.u) < 1.5);
      if (!r) return true;
      race.hit(r, d.owner, 'decoy');
      race.emit('decoyGone', d);
      return false;
    });

    // Magnet: coins slide towards the car
    const { player } = race;
    if (player.magnet > 0 && !player.out) {
      track.coins.forEach((c, i) => {
        if (race.coinTaken[i] || (c.route || track) !== player.route) return;
        const pull = race.coinPull[i] || { s: 0, u: 0, h: 0 };
        const d = track.delta(player.s, c.s + pull.s);
        if (d < -4 || d > MAGNET.along) return;
        race.coinPull[i] = pull;
        const step = MAGNET.speed * dt;
        pull.s += clamp(1 - d, -step, step);
        pull.u += clamp(player.u - c.u - pull.u, -step, step);
        pull.h += clamp(player.h + 0.7 - c.h - pull.h, -step, step);
      });
    }
  }
}
