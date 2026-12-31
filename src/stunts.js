const WINDOW = 4.5;                                    // seconds to land the next stunt and keep the combo
const MAX_COMBO = 5;

/** Scores the player's tricks. Each one within a few seconds of the last raises the multiplier. */
export class Stunts {
  constructor(race) {
    this.race = race;
    this.reset();
  }

  reset() {
    Object.assign(this, { score: 0, count: 0, combo: 0, timer: 0, best: 0 });
    this.near = new Map();
    this.quiet = 0;
    this.loop = null;
  }

  add(name, points) {
    this.combo = Math.min(MAX_COMBO, this.combo + 1);
    this.best = Math.max(this.best, this.combo);
    this.timer = WINDOW;
    this.count += 1;
    const total = Math.round((points * this.combo) / 10) * 10;
    this.score += total;
    this.race.emit('stunt', this.race.player, name, total, this.combo);
  }

  /** A crash ends the combo but keeps the points. */
  drop() { this.combo = 0; this.timer = 0; }

  landed(seconds, rolled) {
    if (rolled) this.add('Barrel roll', 150 + seconds * 60);
    else if (seconds > 1.15) this.add('Massive air', seconds * 120);
    else if (seconds > 0.6) this.add('Big air', seconds * 100);
  }

  drifted(seconds) {
    if (seconds > 0.6) this.add(seconds > 1.8 ? 'Mega drift' : 'Drift', Math.min(4, seconds) * 70);
  }

  update(dt) {
    const { race } = this;
    const { player: r, track } = race;
    this.timer -= dt;
    this.quiet -= dt;
    if (this.timer <= 0) this.combo = 0;
    if (r.out || r.finished) { this.loop = null; return; }

    const loop = r.route === track ? track.loopAt(r.s) : null;
    if (!loop && this.loop) this.add(this.loop === 'corkscrew' ? 'Corkscrew' : 'Loop the loop', this.loop === 'corkscrew' ? 220 : 180);
    this.loop = loop;

    // Near misses: passing something at speed with little room to spare
    const pass = (key, o, along, close, touch) => {
      const d = track.delta(r.s, o.s);
      const was = this.near.get(key);
      this.near.set(key, d);
      if (was === undefined || was <= 0 || d > 0 || was - d > along) return;
      const gap = Math.abs(r.u - o.u);
      if (gap < close && gap > touch && r.h < 1.5 && r.v > 24 && this.quiet <= 0) {
        this.quiet = 1.2;
        this.add('Near miss', 60);
      }
    };
    if (r.route === track) {
      track.solids.forEach((o, i) => pass(i, o, 3, o.radius + 1.7, o.radius + 0.6));
      for (const o of race.racers) if (o !== r && !o.out && o.route === track && r.v - o.v > 4) pass(o, o, 3, 2.3, 1.55);
      if (race.villain.active && race.villain.kind !== 'worm') pass('villain', race.villain, 4, race.villain.width + 1.4, race.villain.width);
    }
  }
}
