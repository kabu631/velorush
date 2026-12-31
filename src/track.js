import { CatmullRomCurve3, Matrix4, Quaternion, Vector3 } from 'three';

/** Half the width of the driving surface, everywhere on every track. */
export const HALF_WIDTH = 6;

const UP = new Vector3(0, 1, 0);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;

/** Shared by the circuit and its branches: reading positions out of the samples. */
class Route {
  /** Fractional sample number at lap distance s; subclasses decide. */
  _at() { return 0; }

  _pair(s) {
    const f = this._at(s);
    const i = Math.min(Math.floor(f), this.count - 1);
    return [i, this._next(i), f - i];
  }

  index(s) { return this._pair(s)[0]; }

  _mix(list, s) {
    const [i, j, t] = this._pair(s);
    return lerp(list[i], list[j], t);
  }

  bendAt(s) { return this._mix(this.bend, s); }
  slopeAt(s) { return this.fwd[this.index(s)].y; }
  forward(s) { return this.fwd[this.index(s)]; }

  heightAt(s) {
    const [i, j, t] = this._pair(s);
    return lerp(this.pos[i].y, this.pos[j].y, t);
  }

  /** World position of a point given in track coordinates. */
  point(s, u, h, out = new Vector3()) {
    const [i, j, t] = this._pair(s);
    return out.copy(this.pos[i]).lerp(this.pos[j], t)
      .addScaledVector(this.right[i], u * (1 - t)).addScaledVector(this.right[j], u * t)
      .addScaledVector(this.up[i], h * (1 - t)).addScaledVector(this.up[j], h * t);
  }

  orientation(s, out = new Quaternion()) {
    const [i, j, t] = this._pair(s);
    return out.copy(this.quat[i]).slerp(this.quat[j], t);
  }

  _quats() {
    const m = new Matrix4();
    this.right = this.fwd.map((f, i) => new Vector3().crossVectors(f, this.up[i]).normalize());
    this.quat = this.fwd.map((f, i) => new Quaternion().setFromRotationMatrix(m.makeBasis(this.right[i], this.up[i], f.clone().negate())));
  }
}

/**
 * A closed circuit, sampled about once per metre.
 *
 * Everything on the track is placed by three numbers:
 *   s = metres along the lap, u = metres right of centre, h = metres above the deck.
 * Each sample stores a full frame (position, forward, up, right), which is what
 * lets cars, rockets and the camera run through a loop like any other stretch.
 */
export class Track extends Route {
  constructor(def) {
    super();
    this.def = def;
    this._build(def);
    const s = (p) => this.nearest(p);
    this.gaps = def.gaps.map((g) => ({ from: s(g.from), to: s(g.to), kick: g.kick, run: g.run }));
    this._kickers();
    /** Where shortcuts leave and rejoin. The road is level from side to side there, so the two decks can be one. */
    this.joins = (def.branches || []).flatMap((b) => [{ from: s(b.from) - 10, to: s(b.from) + 48 }, { from: s(b.to) - 48, to: s(b.to) + 10 }]);
    this._frames();
    this.open = (def.open || []).map((o) => ({ from: s(o.from), to: s(o.to), side: o.side }));
    this.gapFlag = this._flags(this.gaps);
    const range = (list) => (list || []).map((o) => ({ ...o, from: s(o.from), to: s(o.to) }));
    this.glass = range(def.glass);
    this.tunnels = range(def.tunnels);
    this.branches = (def.branches || []).map((b, i) => new Branch(this, b, i));
    if (def.auto) def = { ...def, ...populate(this, def) };
    this.pads = (def.pads || []).map(([x, y, z, u], id) => ({ id, s: s([x, y, z]), u }));
    this.boxes = def.boxes.flatMap((at) => [0, 1, 2, 3].map((i) => ({ s: s(at), u: -3.75 + i * 2.5 })));
    this.boxes.forEach((b, id) => { b.id = id; });
    this.nitro = def.nitro.map(({ at, u }, id) => ({ id, s: s(at), u }));
    this.solids = def.solids.map((o) => ({ ...o, s: s(o.at), home: o.u }));
    this.clusters = def.clusters.map((o) => ({ ...o, s: s(o.at) }));
    this.coins = def.coins.flatMap(({ at, n, u0, u1 = u0, h0 = 0.9, arc = 0 }) => {
      const start = s(at);
      return Array.from({ length: n }, (_, i) => {
        const t = n > 1 ? i / (n - 1) : 0;
        return { s: this.wrap(start + i * 3), u: lerp(u0, u1, t), h: h0 + arc * 4 * t * (1 - t) };
      });
    });
    for (const b of this.branches) {
      for (const [t, u] of b.def.pads || []) this.pads.push({ s: b.along(t), u, route: b });
      for (const [t, n, u] of b.def.coins || []) for (let i = 0; i < n; i++) this.coins.push({ s: b.along(t + (i * 3) / b.length), u, h: 0.9, route: b });
      for (const [t, u] of b.def.nitro || []) this.nitro.push({ s: b.along(t), u, route: b });
      for (const [t, u] of b.def.boxes || []) this.boxes.push({ s: b.along(t), u, route: b });
    }
    for (const list of [this.pads, this.coins, this.nitro, this.boxes]) list.forEach((o, id) => { o.id = id; });
    this._checkpoints();
  }

  /** Six gates a lap, the last one being the finish line. */
  _checkpoints() {
    const n = 6;
    this.checkpoints = [];
    for (let i = 1; i < n; i++) {
      let at = (i / n) * this.length;
      while (!this.isClear(at, 12)) at += 4;
      this.checkpoints.push(at);
    }
    this.checkpoints.push(this.length);
  }

  /** No gap, loop or fork within `margin` metres. */
  isClear(s, margin) {
    for (let d = -margin; d <= margin; d += 3) if (this.isGap(s + d) || this.isLoop(s + d)) return false;
    return !this.joins.some((j) => this.between(s, j.from - margin, j.to + margin));
  }

  /** The strip of track an object is on. */
  routeOf(o) { return o.route || this; }

  wrap(s) { return ((s % this.length) + this.length) % this.length; }

  /** Shortest signed distance from a to b along the lap. */
  delta(a, b) {
    const d = this.wrap(b - a);
    return d > this.length / 2 ? d - this.length : d;
  }

  between(s, from, to) { return this.wrap(s - from) < this.wrap(to - from); }

  _build(def) {
    // Start at a loop's exit so every stretch of spline runs from one loop to the next.
    const { path } = def;
    const first = path.findIndex((p) => p.loop);
    const order = [...path.slice(first + 1), ...path.slice(0, first + 1)];
    let entry = path[first - 1];
    const dense = [];
    let points = [];
    const exitOf = (l, p) => new Vector3(...p).addScaledVector(l.right, l.length ? 0 : l.shift).addScaledVector(l.dir, l.length || 0);
    const prep = (raw) => {
      const dir = new Vector3(...raw.dir).normalize();
      return { ...raw, dir, right: new Vector3().crossVectors(dir, UP) };
    };
    const lead = prep(path[first].loop);
    points = [exitOf(lead, entry), exitOf(lead, entry).addScaledVector(lead.dir, 7)];
    for (const item of order) {
      if (!item.loop) {
        points.push(new Vector3(...item));
        entry = item;
        continue;
      }
      const loop = prep(item.loop);
      points.splice(points.length - 1, 0, new Vector3(...entry).addScaledVector(loop.dir, -7));
      const curve = new CatmullRomCurve3(points, false, 'centripetal');
      const count = Math.round(curve.getLength() * 2);
      for (let i = 0; i < count; i++) dense.push({ p: curve.getPointAt(i / count), centre: null });
      const base = new Vector3(...entry);
      if (loop.length) loop.shift = 0;
      const turn = Math.round((loop.length ? loop.length * 1.2 : Math.PI * 2 * loop.radius) * 2);
      for (let i = 0; i < turn; i++) {
        const t = i / turn;
        const a = t * Math.PI * 2;
        const slide = t * t * (3 - 2 * t) * loop.shift;
        const p = base.clone();
        const centre = base.clone();
        if (loop.length) {
          // Corkscrew: the deck winds once round a level axis above it.
          const w = t * t * (3 - 2 * t) * Math.PI * 2;
          p.addScaledVector(loop.dir, loop.length * t).addScaledVector(loop.right, Math.sin(w) * loop.radius);
          centre.addScaledVector(loop.dir, loop.length * t);
          p.y += (1 - Math.cos(w)) * loop.radius;
        } else {
          p.addScaledVector(loop.dir, Math.sin(a) * loop.radius).addScaledVector(loop.right, slide);
          centre.addScaledVector(loop.right, slide);
          p.y += (1 - Math.cos(a)) * loop.radius;
        }
        centre.y += loop.radius;
        centre.kind = loop.length ? 'corkscrew' : 'loop';
        dense.push({ p, centre });
      }
      points = [exitOf(loop, entry), exitOf(loop, entry).addScaledVector(loop.dir, 7)];
    }

    // Ease out any kink where spline meets loop.
    const m = dense.length;
    for (let pass = 0; pass < 14; pass++) {
      const old = dense.map((d) => d.p.clone());
      dense.forEach((d, i) => {
        d.p.copy(old[i]).multiplyScalar(0.5).addScaledVector(old[(i + 1) % m], 0.25).addScaledVector(old[(i + m - 1) % m], 0.25);
      });
    }

    // Resample evenly, with s = 0 at the start line.
    const start = new Vector3(...def.start);
    let zero = 0;
    dense.forEach((d, i) => { if (d.p.distanceTo(start) < dense[zero].p.distanceTo(start)) zero = i; });
    const ring = [...dense.slice(zero), ...dense.slice(0, zero)];
    const cumulative = [0];
    for (let i = 1; i <= m; i++) cumulative.push(cumulative[i - 1] + ring[i % m].p.distanceTo(ring[i - 1].p));
    this.length = cumulative[m];
    this.count = Math.round(this.length);
    this.step = this.length / this.count;
    this.pos = [];
    this.centre = [];
    let k = 0;
    for (let i = 0; i < this.count; i++) {
      const at = i * this.step;
      while (cumulative[k + 1] < at) k++;
      const t = (at - cumulative[k]) / (cumulative[k + 1] - cumulative[k]);
      this.pos.push(ring[k].p.clone().lerp(ring[(k + 1) % m].p, t));
      this.centre.push(ring[k].centre);
    }
    this.stick = this.centre.map(Boolean);
    this.loopKind = this.centre.map((c) => (c ? c.kind : null));
  }

  /** Turns the stretch before each gap up into a take-off ramp. */
  _kickers() {
    for (const g of this.gaps) {
      for (let i = 0; i < this.count; i++) {
        const back = this.wrap(g.from - i * this.step);
        if (back <= g.run) this.pos[i].y += g.kick * (1 - back / g.run) ** 2;
      }
    }
    this._acrossGaps((i, lip, far, t) => { this.pos[i].y = this.pos[lip].y + (this.pos[far].y - this.pos[lip].y) * t; });
  }

  /** Visits the samples in the air, with the last one before the gap and the first one after it. */
  _acrossGaps(visit) {
    const n = this.count;
    const inGap = this._flags(this.gaps);
    for (let i = 0; i < n; i++) {
      if (!inGap[i]) continue;
      let before = 1;
      let after = 1;
      while (inGap[(i - before + n) % n]) before++;
      while (inGap[(i + after) % n]) after++;
      visit(i, (i - before + n) % n, (i + after) % n, before / (before + after));
    }
  }

  _flags(ranges) {
    return Array.from({ length: this.count }, (_, i) => ranges.some((r) => this.between(i * this.step, r.from, r.to)));
  }

  _frames() {
    const n = this.count;
    const isGap = this._flags(this.gaps);
    const fwd = this.pos.map((p, i) => {
      // At the edges of a gap, look only along the piece the sample belongs to.
      const next = isGap[i] === isGap[(i + 1) % n] ? this.pos[(i + 1) % n] : p;
      const last = isGap[i] === isGap[(i + n - 1) % n] ? this.pos[(i + n - 1) % n] : p;
      return new Vector3().subVectors(next, last).normalize();
    });
    // Over a gap, turn gently from the take-off to the landing.
    this._acrossGaps((i, lip, far, t) => { fwd[i].copy(fwd[lip]).lerp(fwd[far], t).normalize(); });
    const side = fwd.map((f) => new Vector3().crossVectors(f, UP).normalize());
    const raw = fwd.map((f, i) => (this.stick[i] ? 0
      : new Vector3().subVectors(fwd[(i + 1) % n], fwd[(i + n - 1) % n]).dot(side[i]) / (2 * this.step)));
    /** Sideways bend in 1/metres; positive bends right. */
    this.bend = raw.map((_, i) => {
      let sum = 0;
      for (let k = -7; k <= 7; k++) sum += raw[(i + k + n) % n];
      return this.stick[i] ? 0 : sum / 15;
    });
    this.fwd = fwd;
    this.up = fwd.map((f, i) => {
      const up = this.stick[i] ? new Vector3().subVectors(this.centre[i], this.pos[i]) : UP.clone();
      up.addScaledVector(f, -up.dot(f)).normalize();
      const right = new Vector3().crossVectors(f, up).normalize();
      const bank = clamp(this.bend[i] * 9, -0.4, 0.4) * this._bankAt(i * this.step);
      return up.multiplyScalar(Math.cos(bank)).addScaledVector(right, Math.sin(bank)).normalize();
    });
    this._quats();
  }

  /** 0 at a join, easing to 1 over the metres either side of it. */
  _bankAt(s) {
    const ease = 18;
    return this.joins.reduce((least, j) => {
      const away = this.between(s, j.from, j.to) ? 0 : Math.min(this.wrap(j.from - s), this.wrap(s - j.to)) / ease;
      const t = clamp(away, 0, 1);
      return Math.min(least, t * t * (3 - 2 * t));
    }, 1);
  }

  /** Height of the deck, carried on sideways, below or above a point near lap distance `near`. Also how far right of centre it is. */
  surface(p, near, reach = 75) {
    const n = this.count;
    const mid = this.index(near);
    const flat = (i) => (this.pos[i].x - p.x) ** 2 + (this.pos[i].z - p.z) ** 2;
    let best = mid;
    for (let d = -reach; d <= reach; d++) {
      const i = (mid + d + n) % n;
      if (flat(i) < flat(best)) best = i;
    }
    // Slide along the deck to the exact spot abreast of the point.
    const f = this.fwd[best];
    const run = ((p.x - this.pos[best].x) * f.x + (p.z - this.pos[best].z) * f.z) / Math.hypot(f.x, f.z);
    const s = (best + clamp(run / this.step, -1, 1)) * this.step;
    const centre = this.point(s, 0, 0);
    const right = this.right[best];
    return { s, u: (p.x - centre.x) * right.x + (p.z - centre.z) * right.z, y: centre.y, up: this.up[best] };
  }

  nearest([x, y, z]) {
    let best = 0;
    let bestD = Infinity;
    this.pos.forEach((p, i) => {
      if (this.stick[i]) return;
      const d = (p.x - x) ** 2 + (p.y - y) ** 2 * 0.3 + (p.z - z) ** 2;
      if (d < bestD) { bestD = d; best = i; }
    });
    return best * this.step;
  }

  _at(s) { return this.wrap(s) / this.step; }
  _next(i) { return (i + 1) % this.count; }

  /** 'loop', 'corkscrew' or null. */
  loopAt(s) { return this.loopKind[this.index(s)]; }
  isGap(s) { return this.gapFlag[this.index(s)]; }
  isLoop(s) { return this.stick[this.index(s)]; }
  isOpen(s, side) { return this.open.some((o) => o.side === side && this.between(s, o.from, o.to)); }
  inTunnel(s) { return this.tunnels.some((o) => this.between(s, o.from, o.to)); }
}

/**
 * A second way round part of the lap. Cars on it keep counting distance `s` along
 * the main circuit, so positions, laps and the map need no special cases; `rate`
 * says how much lap distance one metre of the branch is worth.
 */
export class Branch extends Route {
  constructor(track, def, id) {
    super();
    Object.assign(this, { track, def, id, side: def.side });
    this.from = track.nearest(def.from);
    this.to = track.nearest(def.to);
    this.span = track.wrap(this.to - this.from);
    const on = (s) => track.point(s, 0, 0);
    const knots = [on(this.from - 9), on(this.from), on(this.from + 5), ...def.path.map((p) => new Vector3(...p)), on(this.to - 5), on(this.to), on(this.to + 9)];
    const curve = new CatmullRomCurve3(knots, false, 'centripetal');
    const n = knots.length - 1;
    const fine = [];
    for (let i = 0; i <= 600; i++) fine.push(curve.getPoint((1 + ((n - 2) * i) / 600) / n));
    const run = [0];
    for (let i = 1; i <= 600; i++) run.push(run[i - 1] + fine[i].distanceTo(fine[i - 1]));
    this.length = run[600];
    this.count = Math.round(this.length) + 1;
    this.rate = this.span / this.length;
    this.pos = [];
    let k = 0;
    for (let i = 0; i < this.count; i++) {
      const at = (i / (this.count - 1)) * this.length;
      while (k < 599 && run[k + 1] < at) k++;
      this.pos.push(fine[k].clone().lerp(fine[k + 1], (at - run[k]) / (run[k + 1] - run[k] || 1)));
    }
    const last = this.count - 1;
    const settle = this._settle(track, last);
    this.fwd = this.pos.map((_, i) => new Vector3().subVectors(this.pos[Math.min(last, i + 1)], this.pos[Math.max(0, i - 1)]).normalize());
    const raw = this.fwd.map((f, i) => new Vector3().subVectors(this.fwd[Math.min(last, i + 1)], this.fwd[Math.max(0, i - 1)])
      .dot(new Vector3().crossVectors(f, UP).normalize()) / 2);
    this.bend = raw.map((_, i) => {
      let sum = 0;
      for (let d = -5; d <= 5; d++) sum += raw[clamp(i + d, 0, last)];
      return sum / 11;
    });
    this.up = this.fwd.map((f, i) => {
      const up = UP.clone().addScaledVector(f, -f.y).normalize();
      const right = new Vector3().crossVectors(f, up).normalize();
      const bank = clamp(this.bend[i] * 9, -0.4, 0.4);
      up.multiplyScalar(Math.cos(bank)).addScaledVector(right, Math.sin(bank));
      const { hold, over } = settle[i];
      if (hold) up.lerp(over, hold);
      return up.addScaledVector(f, -up.dot(f)).normalize();
    });
    this._quats();
  }

  /**
   * Lays both ends of the shortcut flat on the main deck for as long as any part of the
   * two overlaps, with one smooth ramp between. Returns how firmly each sample is held
   * to the main deck's tilt.
   */
  _settle(track, last) {
    const CLEAR = HALF_WIDTH * 2 + 1.4;
    const out = this.pos.map(() => ({ hold: 1, over: null }));
    const [a, b] = [[0, 1, this.from], [last, -1, this.to]].map(([first, dir, at]) => {
      const spots = [];
      let edge = 0;
      for (let k = 0; k <= last * 0.5; k++) {
        spots.push(track.surface(this.pos[first + dir * k], at));
        if (Math.abs(spots[k].u) < CLEAR) edge = k;
      }
      for (let k = 0; k <= edge; k++) this.pos[first + dir * k].y = spots[k].y;
      for (let k = 0; k <= edge; k++) {
        // Tilt to match the main deck where the two touch: at the edge nearer its middle.
        const i = first + dir * k;
        const f = new Vector3().subVectors(this.pos[Math.min(last, i + 1)], this.pos[Math.max(0, i - 1)]);
        const right = new Vector3(-f.z, 0, f.x).setLength(HALF_WIDTH);
        const [l, r] = [-1, 1].map((side) => track.surface(this.pos[i].clone().addScaledVector(right, side), at));
        right.y = Math.abs(l.u) < Math.abs(r.u) ? this.pos[i].y - l.y : r.y - this.pos[i].y;
        out[i].over = new Vector3().crossVectors(right, f).normalize();
      }
      return first + dir * edge;
    });
    this.joined = [a, b];                              // samples between these are clear of the main deck
    const run = b - a;
    const slope = (i, d) => (this.pos[i + d].y - this.pos[i].y) / d;
    const [y0, y1, m0, m1] = [this.pos[a].y, this.pos[b].y, slope(a, -3) * run, slope(b, 3) * run];
    for (let i = a + 1; i < b; i++) {
      const t = (i - a) / run;
      this.pos[i].y = (1 + 2 * t) * (1 - t) ** 2 * y0 + t * (1 - t) ** 2 * m0 + t * t * (3 - 2 * t) * y1 + t * t * (t - 1) * m1;
      const near = t < 0.5 ? a : b;
      const free = clamp(Math.abs(i - near) / Math.min(18, run / 2), 0, 1);
      out[i] = { hold: 1 - free * free * (3 - 2 * free), over: out[near].over };
    }
    return out;
  }

  _at(s) {
    const d = this.track.wrap(s - this.from);
    return (clamp(d > this.span + 60 ? 0 : d, 0, this.span) / this.span) * (this.count - 1);
  }

  _next(i) { return Math.min(i + 1, this.count - 1); }

  /** Lap distance at a fraction of the way along. */
  along(t) { return this.from + this.span * t; }
  covers(s) { return this.track.between(s, this.from, this.to); }
  isGap() { return false; }
  isLoop() { return false; }
  inTunnel() { return false; }
  /** Risky by design: no rails once clear of the main deck. */
  isOpen(s) {
    const i = this.index(s);
    return this.def.open === true && i > 24 && i < this.count - 24;
  }
}

/** Fills a circuit with pads, pickups, coins and obstacles, the same way every time. */
function populate(track, def) {
  let a = def.auto;
  const rnd = () => { a = (a * 16807) % 2147483647; return a / 2147483647; };
  const at = (s) => track.point(s, 0, 0).toArray();
  const used = [];
  /** Nearest free spot to a fraction of the lap. */
  const spot = (t, margin, room = 16) => {
    for (let k = 0; k < 120; k++) {
      const s = track.wrap(t * track.length + (k % 2 ? -1 : 1) * Math.ceil(k / 2) * 5);
      if (s > track.length - 52 || !track.isClear(s, margin) || used.some((o) => Math.abs(track.delta(o, s)) < room)) continue;
      used.push(s);
      return at(s);
    }
    return at(t * track.length);
  };
  const lane = () => (rnd() < 0.5 ? -1 : 1) * (2.4 + rnd() * 0.8);
  const out = { pads: [], boxes: [], nitro: [], solids: [], clusters: [], coins: [] };
  // A pad in front of every loop, corkscrew and jump
  for (let i = 0; i < track.count; i++) {
    const s = i * track.step;
    const starts = (track.isLoop(s) && !track.isLoop(s - track.step)) || (track.isGap(s) && !track.isGap(s - track.step));
    if (!starts) continue;
    const back = track.wrap(s - (track.isGap(s) ? 34 : 20));
    if (track.isGap(back) || track.isLoop(back)) continue;
    out.pads.push([...at(back), 0]);
    used.push(back);
  }
  // Boost tunnels
  for (const o of track.tunnels) {
    for (const t of [0.12, 0.6]) {
      const s = track.wrap(o.from + track.wrap(o.to - o.from) * t);
      out.pads.push([...at(s), 0]);
      used.push(s);
    }
  }
  for (const g of track.gaps) out.coins.push({ at: at(g.from), n: Math.max(4, Math.round(track.wrap(g.to - g.from) / 3)), u0: 0, h0: 3.4, arc: 2.6 });
  for (let i = 0; i < 4; i++) out.boxes.push(spot(0.09 + i * 0.25, 9, 22));
  for (let i = 0; i < 4; i++) out.pads.push([...spot(0.2 + i * 0.22, 4), lane()]);
  for (let i = 0; i < 4; i++) out.solids.push({ ...def.props[i % def.props.length], at: spot(0.16 + i * 0.23, 8, 20), u: lane() });
  for (let i = 0; i < 3; i++) out.clusters.push({ kind: i % 2 ? 'dominoes' : 'pyramid', at: spot(0.3 + i * 0.27, 8, 20), u: lane() });
  for (let i = 0; i < 7; i++) out.nitro.push({ at: spot(0.05 + i * 0.137, 3), u: lane() * 1.1 });
  for (let i = 0; i < 11; i++) {
    const u0 = lane();
    out.coins.push({ at: spot(0.03 + i * 0.088, 8, 10), n: 5 + Math.floor(rnd() * 4), u0, u1: rnd() < 0.4 ? -u0 : u0 });
  }
  return out;
}

