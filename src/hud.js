import { clock, css, ICONS, num, ordinal } from './icons.js';
import { POWERUPS } from './powerups.js';

const AIMED = { foam: 95, paint: 75 };

/** A paint splat: a lumpy blob with drops flung out of it. */
const splat = (x, y, r, color, seed) => {
  let n = seed * 7919;
  const random = () => { n = (n * 16807) % 2147483647; return n / 2147483647; };
  const drops = Array.from({ length: 13 }, (_, i) => {
    const a = (i / 13 + random() * 0.05) * Math.PI * 2;
    const out = r * (0.75 + random() ** 2 * 1.1);
    const size = r * (0.12 + random() * 0.2);
    const [cx, cy] = [x + Math.cos(a) * out, y + Math.sin(a) * out];
    return `<path d="M${x} ${y}L${cx.toFixed(1)} ${cy.toFixed(1)}" stroke="${color}" stroke-width="${(size * 1.1).toFixed(1)}" stroke-linecap="round"/><circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${size.toFixed(1)}"/>`;
  }).join('');
  return `<g fill="${color}">${drops}<ellipse cx="${x}" cy="${y}" rx="${r * 0.9}" ry="${r * 0.8}"/></g>`;
};

/** A track seen from above as an SVG path, and where a point of it lands on that map. */
export function mapOf(track) {
  const { pos } = track;
  const xs = pos.map((p) => p.x);
  const zs = pos.map((p) => p.z);
  const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  const k = Math.min(212 / (x1 - x0), 152 / (z1 - z0));
  const at = (p) => [120 + (p.x - (x0 + x1) / 2) * k, 90 + (p.z - (z0 + z1) / 2) * k];
  const line = (points) => points.filter((_, i) => i % 3 === 0).map((p, i) => (i ? 'L' : 'M') + at(p).map((n) => n.toFixed(1)).join(' ')).join('');
  return { main: `${line(pos)}Z`, branches: track.branches.map((b) => line(b.pos)).join(''), at };
}

export const mapSvg = ({ main, branches }) => `<svg class="route" viewBox="0 0 240 180" aria-hidden="true">
  <path d="${branches}" class="edge"/><path d="${main}" class="edge"/><path d="${branches}" class="side"/><path d="${main}"/></svg>`;

/** Everything drawn over a race. */
export class Hud {
  constructor(root) {
    this.root = root;
    this.shown = {};
    root.innerHTML = `
      <div class="fx" data-fx aria-hidden="true">
        <svg class="splats" viewBox="0 0 300 200" preserveAspectRatio="xMidYMid slice">
          ${splat(70, 55, 30, '#ff3fa4', 1)}${splat(215, 48, 24, '#35d3f0', 2)}${splat(150, 86, 27, '#ffd32e', 3)}${splat(60, 142, 20, '#7ad62e', 4)}${splat(245, 130, 27, '#ff3fa4', 5)}
        </svg>
        <div class="static"></div><div class="lockon"></div>
      </div>
      <div class="topline">
        <div class="standing">
          <p class="place" data-place></p>
          <p class="lap" data-lap></p>
          <p class="time" data-time>0:00.00</p>
          <p class="split" data-split></p>
          <p class="checks" data-checks aria-hidden="true"></p>
        </div>
        <canvas class="map" data-map width="240" height="180" aria-hidden="true"></canvas>
      </div>

      <div class="dash">
        <div class="slot" data-slot>
          <span class="slot-icon" data-item-icon></span>
          <span class="slot-text"><b data-item-name></b><small data-aim></small></span>
          <kbd>E</kbd>
        </div>
        <div class="gauge">
          <p class="speedo"><b data-speed>0</b><span>km/h</span></p>
          <div class="bar turbo" data-turbo><i></i><span>Turbo</span></div>
          <div class="bar health" data-health><i></i><span>Durability</span></div>
        </div>
      </div>
      <div class="status" data-status></div>
      <div class="combo" data-combo><b></b><span></span></div>

      <div class="calls" data-calls aria-live="polite"></div>
      <p class="danger" data-danger role="alert"></p>
      <div class="briefing" data-briefing></div>
      <p class="count" data-count aria-live="assertive"></p>

      <div class="pads">
        <div class="steer"><button data-pad="left" aria-label="Steer left">${ICONS.left}</button><button data-pad="right" aria-label="Steer right">${ICONS.right}</button></div>
        <div class="pedals">
          <button class="small" data-pad="drift" aria-label="Drift">${ICONS.drift}</button>
          <button class="small turbo-pad" data-pad="turbo" aria-label="Turbo">${ICONS.turbo}</button>
          <button class="small power-pad" data-pad="power" data-power aria-label="Use power-up"><span data-power-icon></span></button>
          <button class="brake-pad" data-pad="brake" aria-label="Brake">${ICONS.brake}</button>
          <button class="go-pad" data-pad="throttle" aria-label="Accelerate">${ICONS.go}</button>
        </div>
      </div>`;
    this.el = {};
    for (const node of root.querySelectorAll('*')) {
      for (const key of Object.keys(node.dataset)) if (key !== 'pad') this.el[key] = node;
    }
    this.pads = [...root.querySelectorAll('[data-pad]')];
    this.mapCtx = this.el.map.getContext('2d');
  }

  _set(name, value) {
    if (this.shown[name] === value) return false;
    this.shown[name] = value;
    this.el[name].innerHTML = value;
    return true;
  }

  _class(name, cls, on) {
    const key = `${name}.${cls}`;
    if (this.shown[key] === on) return;
    this.shown[key] = on;
    this.el[name].classList.toggle(cls, on);
  }

  _fill(name, value) {
    const v = Math.max(0, value).toFixed(3);
    if (this.shown[`${name}-fill`] === v) return;
    this.shown[`${name}-fill`] = v;
    this.el[name].style.setProperty('--fill', v);
  }

  replay(el, cls) {
    el.classList.remove(cls);
    void el.offsetWidth;                               // restart the CSS animation
    el.classList.add(cls);
  }

  /** map: from mapOf(). Called before each race. */
  start(race, map) {
    this.map = { ...map, path: new Path2D(map.main), side: new Path2D(map.branches) };
    this.track = race.track;
    this._set('split', '');
    this._set('checks', '<i></i>'.repeat(race.track.checkpoints.length));
    this.shown.pips = null;
    this.el.calls.replaceChildren();
    for (const name of ['danger', 'count']) this.el[name].classList.remove('is-shown');
  }

  /** Shown while the camera swings in: what this race is about. */
  brief(html) { this._set('briefing', html); }

  update(race) {
    const { player: p, config } = race;
    const racing = config.mode === 'race';
    if (this._set('place', racing ? `${ordinal(p.rank)}<small>/${race.racers.length}</small>` : '')) this.replay(this.el.place, 'is-changed');
    const lap = Math.max(1, p.lap + 1);
    this._set('lap', config.mode === 'practice' ? 'Practice' : `Lap <b>${Math.min(config.laps, lap)}</b>/${config.laps}`);
    this._set('time', clock(p.finished ? p.finishTime : config.mode === 'practice' ? race.time - p.lapStart : race.time));
    const pips = p.finished ? 9 : p.checkpoint;
    if (this.shown.pips !== pips) {
      this.shown.pips = pips;
      [...this.el.checks.children].forEach((c, i) => c.classList.toggle('on', i < pips));
    }
    this._set('speed', p.out ? 0 : Math.abs(Math.round(p.v * 3.6)));
    this._fill('turbo', p.turbo);
    this._class('turbo', 'is-on', p.turboOn);
    this._fill('health', p.wreck > 0 ? 0 : p.health);
    this._class('health', 'is-low', p.health < 0.35 || p.wreck > 0);

    const item = p.item || '';
    if (this.shown.item !== item) {
      this.shown.item = item;
      const name = POWERUPS[item]?.name || 'No power-up';
      this.el.itemIcon.innerHTML = this.el.powerIcon.innerHTML = ICONS[item] || '';
      this.el.itemName.textContent = name;
      this.el.power.setAttribute('aria-label', item ? `Use ${name}` : 'No power-up');
      this._class('slot', 'is-armed', Boolean(item));
      this._class('power', 'is-armed', Boolean(item));
      if (item) this.replay(this.el.slot, 'is-new');
    }
    this._class('slot', 'is-off', race.config.mode === 'trial');
    this._class('power', 'is-off', race.config.mode === 'trial');
    this._fill('slot', p.item ? 0 : p.wait / 1.6);
    const target = AIMED[item] && race.powerups.target(p, AIMED[item]);
    this._set('aim', AIMED[item] ? (target ? `Locked on ${target.isDecoy ? 'a decoy' : target.name || target.info.name}` : 'No target') : item || p.wait <= 0 ? '' : 'Reloading');

    const status = [['shield', 'bubble', 'Shield'], ['ghost', 'ghost', 'Ghost'], ['magnet', 'magnet', 'Magnet'], ['emp', 'emp', 'Scrambled'], ['slow', 'foam', 'Slowed']]
      .filter(([k]) => p[k] > 0 && !p.out).map(([k, icon, name]) => `<p class="${k}">${ICONS[icon]}${name} <b>${Math.ceil(p[k])}</b></p>`).join('');
    this._set('status', status);
    this._class('fx', 'is-painted', p.paint > 0 && !p.out);
    this._class('fx', 'is-jammed', p.emp > 0 && !p.out);
    this._class('fx', 'is-locked', race.powerups.foam.some((k) => k.target === p) || race.powerups.paint.some((k) => k.target === p));

    const { stunts } = race;
    this._class('combo', 'is-on', stunts.combo > 1);
    if (stunts.combo > 1) {
      if (this.shown.combo !== stunts.combo) {
        this.shown.combo = stunts.combo;
        this.el.combo.firstElementChild.textContent = `x${stunts.combo}`;
        this.replay(this.el.combo, 'is-new');
      }
      this._fill('combo', stunts.timer / 4.5);
      const score = `${num(stunts.score)} pts`;
      if (this.shown.score !== score) this.el.combo.lastElementChild.textContent = this.shown.score = score;
    } else this.shown.combo = 0;
    this._drawMap(race);
  }

  _drawMap({ racers, villain, player }) {
    const c = this.mapCtx;
    const { path, side, at } = this.map;
    c.clearRect(0, 0, 240, 180);
    c.lineJoin = c.lineCap = 'round';
    for (const [style, wide, thin] of [['rgba(30,18,12,.72)', 13, 10], ['#fff6e4', 6, 3.5]]) {
      c.strokeStyle = style;
      c.lineWidth = thin;
      c.stroke(side);
      c.lineWidth = wide;
      c.stroke(path);
    }
    const dot = (route, s, r, fill, ring) => {
      const [x, y] = at(route.pos[route.index(s)]);
      c.beginPath();
      c.arc(x, y, r, 0, 7);
      c.fillStyle = fill;
      c.fill();
      c.lineWidth = 3;
      c.strokeStyle = ring;
      c.stroke();
    };
    for (let i = racers.length - 1; i > 0; i--) dot(racers[i].route, racers[i].s, 6, css(racers[i].info.color), '#2a1c14');
    if (villain.visible) dot(this.track, villain.s, 9, '#15171c', '#ff3b22');
    dot(player.route, player.s, 9, css(player.info.color), '#fff');
  }

  /** A short shout in the middle of the screen: takedowns, stunts, laps. */
  call(text, kind = '', extra = '') {
    const list = this.el.calls;
    while (list.children.length > 1) list.firstChild.remove();
    const p = document.createElement('p');
    p.textContent = text;
    if (extra) {
      const b = document.createElement('b');
      b.textContent = extra;
      p.append(' ', b);
    }
    p.className = kind;
    p.addEventListener('animationend', () => p.remove());
    list.append(p);
  }

  danger(text) {
    this.el.danger.textContent = text;
    this.replay(this.el.danger, 'is-shown');
  }

  count(text) {
    this.el.count.textContent = text;
    this.replay(this.el.count, 'is-shown');
  }

  /** Time against the best lap at a checkpoint: negative is faster. */
  split(delta) {
    this._set('split', delta === null ? '' : `<b class="${delta < 0 ? 'ahead' : 'behind'}">${delta < 0 ? '-' : '+'}${Math.abs(delta).toFixed(2)}</b>`);
    this.replay(this.el.split, 'is-new');
  }
}
