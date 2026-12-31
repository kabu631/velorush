const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * Difficulty changes how well rivals drive, not what their cars can do:
 *   react     seconds between decisions
 *   wander    how far off the ideal line they drift, in metres
 *   throttle  how much of the car's speed they dare to use
 *   turbo     chance of spotting a good moment for turbo
 *   shortcut  chance of taking a shortcut
 *   patience  seconds before using a power-up
 *   recover   seconds lost getting going after a crash
 */
export const DIFFICULTIES = {
  easy: { name: 'Easy', react: 0.42, wander: 1.5, throttle: 0.925, turbo: 0.25, shortcut: 0.08, patience: 4, recover: 0.9, drift: false, catchUp: 0.03 },
  normal: { name: 'Normal', react: 0.27, wander: 0.8, throttle: 0.965, turbo: 0.6, shortcut: 0.3, patience: 2.2, recover: 0.4, drift: true, catchUp: 0.06 },
  hard: { name: 'Hard', react: 0.18, wander: 0.35, throttle: 0.985, turbo: 0.9, shortcut: 0.6, patience: 1.2, recover: 0.15, drift: true, catchUp: 0.1 },
  expert: { name: 'Expert', react: 0.12, wander: 0.1, throttle: 1, turbo: 1, shortcut: 0.85, patience: 0.6, recover: 0, drift: true, catchUp: 0.13 },
};

/** ram: goes for other cars. line: hugs corners. turbo, shortcut: how keen. defend: covers the player's lane. */
export const PERSONALITIES = {
  aggressive: { name: 'Aggressive', ram: 1, line: 0.5, turbo: 0.8, shortcut: 1, patience: 0.6, defend: 0 },
  speed: { name: 'Speed specialist', ram: 0.15, line: 0.5, turbo: 1.4, shortcut: 1.2, patience: 1, defend: 0 },
  technical: { name: 'Technical driver', ram: 0, line: 1.5, turbo: 0.7, shortcut: 0.5, patience: 1.2, defend: 0 },
  balanced: { name: 'Balanced', ram: 0.3, line: 0.9, turbo: 1, shortcut: 0.8, patience: 1, defend: 1 },
};

/** Chooses a lane, throttle and tricks for every rival, following the track's spline. */
export class Drivers {
  constructor(race) { this.race = race; }

  straight(r) {
    const { track } = this.race;
    return Math.abs(r.route.bendAt(r.s + r.v * 0.35)) < 0.014 && !r.route.isLoop(r.s) && r.route === track;
  }

  think(r, dt) {
    const { race } = this;
    const { track, player } = race;
    const skill = DIFFICULTIES[race.config.difficulty];
    const mood = PERSONALITIES[r.info.style] || PERSONALITIES.balanced;
    const { route } = r;

    // Hold the pack together: ease off when far ahead, dig in a little when far behind.
    const gap = player.finished ? 0 : r.s - player.s;
    r.pace = r.finished ? 1 : skill.throttle * (1 - clamp(gap / 150, -skill.catchUp, 0.14));

    r.think -= dt;
    if (r.think <= 0) {
      r.think = skill.react * (0.8 + Math.random() * 0.6);
      r.off = (Math.random() - 0.5) * 2 * skill.wander;
      r.wantTurbo = Math.random() < skill.turbo * mood.turbo;
      this._fork(r, skill, mood);
      r.aim = this._lane(r, mood);
    }

    const st = r.stats;
    const bend = route.bendAt(r.s + r.v * 0.08);
    const hold = (bend * r.v * r.v * st.slip) / st.steer;
    const aim = (r.aim ?? r.lane) + (r.off || 0) + (r.paint > 0 ? Math.sin(race.time * 3 + r.index) * 2.5 : 0);
    const steer = clamp((aim - r.u) * 0.32 - r.vu * 0.03 + hold, -1, 1);

    r.trigger -= dt;
    if (r.item && r.trigger <= 0 && r.spin <= 0 && !r.finished && this.race.powerups.worthUsing(r)) race.activate(r);

    const tight = Math.abs(hold);
    const jump = this.jumpAhead(r);
    const straight = Math.abs(bend) < 0.012 && !route.isLoop(r.s);
    const drift = skill.drift && !r.finished && !jump && (r.drifting ? tight > 0.35 : tight > 0.8);
    return {
      steer,
      throttle: jump || drift || tight < 1.25,
      brake: false,
      drift,
      turbo: (straight || jump) && r.wantTurbo && r.turbo > 0.3 && gap < 25 && !r.finished && r.paint <= 0,
    };
  }

  jumpAhead(r) {
    const { track } = this.race;
    return r.route === track && track.gaps.some((g) => { const d = track.delta(r.s, g.from); return d > -30 && d < 70; });
  }

  /** Decides once per fork whether to take it, then lines up. */
  _fork(r, skill, mood) {
    const { track } = this.race;
    r.fork = 0;
    if (r.route !== track || r.finished) return;
    for (const b of track.branches) {
      const d = track.delta(r.s, b.from);
      if (d < -12 || d > 75) continue;
      const key = `${b.id}:${r.lap}`;
      if (r.forkKey !== key) { r.forkKey = key; r.forkYes = Math.random() < skill.shortcut * mood.shortcut; }
      r.fork = r.forkYes ? b.side : -b.side * 0.01;
    }
  }

  _lane(r, mood) {
    const { race } = this;
    const { track } = race;
    const { route } = r;
    const main = route === track;
    if (r.fork && Math.abs(r.fork) === 1) return r.fork * 3.6;
    const look = 14 + r.v * 0.9;
    const dangers = main ? [
      ...track.solids.map((o) => ({ s: o.s, u: o.u, w: o.radius + 1.3, cost: 12 })),
      ...race.villain.hazards,
    ] : [];
    if (main && race.villain.active) dangers.push({ s: race.villain.s, u: race.villain.u, w: race.villain.width + 0.3, cost: 12 });
    const here = (o) => (o.route || track) === route;
    const treats = track.pads.filter(here).map((p) => ({ s: p.s, u: p.u, w: 1.5, gain: 3 }));
    track.nitro.forEach((n) => { if (here(n) && !race.nitroTimer[n.id]) treats.push({ s: n.s, u: n.u, w: 0.9, gain: 2 }); });
    if (!r.item) track.boxes.forEach((b) => { if (here(b) && !race.boxTimer[b.id]) treats.push({ s: b.s, u: b.u, w: 0.9, gain: 3.4 }); });
    // A decoy looks like a car worth chasing.
    for (const d of race.powerups.decoys) if (d.owner !== r && d.route === route) treats.push({ s: d.s, u: d.u, w: 1.2, gain: 6 });
    const bend = route.bendAt(r.s + r.v * 0.4);
    const { player } = race;
    const behind = track.delta(player.s, r.s);
    const cover = mood.defend && !player.out && behind > 3 && behind < 16;
    const ahead = race.racers.filter((o) => o !== r && !o.out && o.route === route).map((o) => ({ o, d: track.delta(r.s, o.s) })).filter(({ d }) => d > 0 && d < 13);
    let best = 0;
    let bestCost = Infinity;
    for (let u = -4.4; u <= 4.41; u += 0.55) {
      let cost = Math.abs(u - r.u) * 0.3 + Math.abs(u - r.lane) * 0.12 - u * bend * 14 * mood.line;
      if (route.isOpen(r.s + 12, Math.sign(u)) && Math.abs(u) > 2.8) cost += 8;
      if (r.fork && u * r.fork < -0.017) cost += 7;   // staying on the main road
      if (cover) cost += Math.abs(u - player.u) * 0.4;
      for (const d of dangers) {
        const ds = track.delta(r.s, d.s);
        if (ds > -2 && ds < look && Math.abs(d.u - u) < d.w) cost += d.cost;
      }
      for (const t of treats) {
        const ds = track.delta(r.s, t.s);
        if (ds > 2 && ds < look && Math.abs(t.u - u) < t.w) cost -= t.gain;
      }
      for (const { o } of ahead) {
        if (Math.abs(o.u - u) >= 1.9) continue;
        cost += mood.ram > 0.5 && r.turbo > 0.25 && o.safe <= 0 ? -1.6 : 2.2;
      }
      if (cost < bestCost) { bestCost = cost; best = u; }
    }
    return best;
  }
}
