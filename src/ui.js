import { Hud, mapOf } from './hud.js';
import { COIN, ICONS, num } from './icons.js';
import * as screens from './screens.js';

/** Screens that sit over a race rather than the main menu. */
const OVERLAYS = new Set(['pause', 'results', 'table']);

/**
 * Shows menus and the HUD. Buttons are plain data-do attributes: `actions` holds a
 * function for each, called with the part after the colon.
 */
export class UI {
  constructor(root, save, tracks, actions) {
    Object.assign(this, { root, save, tracks, actions });
    /** What the screens draw from, next to the save. */
    this.view = {
      save, tracks, track: save.track, maps: new Map(tracks.map((t) => [t.def.id, mapOf(t)])),
      garage: { tab: 'cars', vehicle: save.vehicle, paint: 'factory', extra: save.extra },
    };
    this.stack = [];
    root.innerHTML = `
      <div class="hud"></div>
      <div class="tools">
        <p class="purse" aria-label="Coins">${COIN}<b data-coins>0</b></p>
        <button class="tool wide" data-do="mute"></button>
        <button class="tool wide" data-do="camera-next" aria-label="Change camera" title="Camera (C)">${ICONS.camera}</button>
        <button class="tool" data-do="pause" aria-label="Pause" title="Pause (Esc)">${ICONS.pause}</button>
      </div>
      <div class="screen" hidden></div>`;
    this.hud = new Hud(root.querySelector('.hud'));
    this.tools = root.querySelector('.tools');
    this.coins = root.querySelector('[data-coins]');
    this.screen = root.querySelector('.screen');

    root.addEventListener('click', (e) => {
      const target = e.target.closest('[data-do]');
      if (!target || target.disabled) return;
      this.run(target.dataset.do);
    });
    root.addEventListener('input', (e) => {
      const { set } = e.target.dataset;
      if (set) actions.slide(set, e.target.value / 100);
    });
    window.addEventListener('keydown', (e) => this._keys(e));
    this.setTouch(window.matchMedia('(pointer: coarse)').matches);
    window.addEventListener('pointerdown', (e) => this.setTouch(e.pointerType === 'touch'), { passive: true });
  }

  run(command) {
    const [name, ...rest] = command.split(':');
    this.actions.click();
    if (name === 'open') this.open(rest[0]);
    else if (name === 'back') this.back();
    else this.actions[name](...rest);
  }

  get current() { return this.stack[this.stack.length - 1] || null; }

  /** Opens a screen on top of the current one. */
  open(name) {
    this.stack.push(name);
    this._changed();
  }

  /** Replaces everything that is open. No names closes it all. */
  only(...names) {
    this.stack = names;
    this._changed();
  }

  /** Leaves the current screen; false if there is nowhere to go back to. */
  back() {
    if (this.stack.length < 2) return false;
    this.stack.pop();
    this._changed();
    return true;
  }

  _changed() {
    this.actions.opened(this.current);
    if (!this.current && this.root.contains(document.activeElement)) document.activeElement.blur();
    this.draw(true);
  }

  /** Draws the current screen again, keeping focus and scroll unless it is `fresh`. */
  draw(fresh = false) {
    const { screen, current } = this;
    screen.hidden = !current;
    if (!current) { screen.replaceChildren(); return; }
    const focused = !fresh && screen.contains(document.activeElement) ? document.activeElement.dataset.do : null;
    const places = fresh ? null : [...screen.querySelectorAll('.sheet, .tracks, .cars, .swatches')].map((n) => [n.scrollLeft, n.scrollTop]);
    screen.className = `screen ${OVERLAYS.has(current) ? 'over' : `on-${current}`} ${fresh ? 'is-fresh' : ''}`;
    const pick = ['quick', 'trial', 'practice'].includes(current);
    screen.innerHTML = pick ? screens.picker(this.view, current) : screens[current](this.view);
    places?.forEach(([x, y], i) => {
      const n = screen.querySelectorAll('.sheet, .tracks, .cars, .swatches')[i];
      if (n) { n.scrollLeft = x; n.scrollTop = y; }
    });
    if (fresh) screen.scrollTop = 0;
    const target = (focused && screen.querySelector(`[data-do="${focused}"]:not(:disabled)`)) || (fresh || focused ? screen.querySelector('[data-first]') || screen.querySelector('button') : null);
    target?.focus({ preventScroll: true, focusVisible: fresh ? false : undefined });
    if (fresh) screen.querySelector('.track[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
    const total = screen.querySelector('[data-total]');
    if (total) this._countUp(total, Number(total.dataset.total));
  }

  /** Keeps Tab inside the open screen. */
  _keys(e) {
    if (e.key !== 'Tab' || !this.current) return;
    const items = [...this.screen.querySelectorAll('button:not(:disabled), input')];
    const edge = e.shiftKey ? items[0] : items[items.length - 1];
    if (document.activeElement !== edge && items.includes(document.activeElement)) return;
    e.preventDefault();
    (e.shiftKey ? items[items.length - 1] : items[0])?.focus();
  }

  setTouch(touch) {
    if (touch === this.view.touch) return;
    this.view.touch = touch;
    this.root.classList.toggle('touch', touch);
  }

  setState(state) { this.root.dataset.state = state; }

  setCoins(n) {
    if (this.shownCoins === n) return;
    this.shownCoins = n;
    this.coins.textContent = num(n);
  }

  bumpCoins() { this.hud.replay(this.coins.parentElement, 'is-bumped'); }

  /** Things outside the screens that follow the settings. */
  applySettings({ muted, auto }) {
    const button = this.tools.querySelector('[data-do="mute"]');
    button.innerHTML = muted ? ICONS.muted : ICONS.sound;
    button.setAttribute('aria-label', muted ? 'Unmute sound' : 'Mute sound');
    button.title = `${muted ? 'Unmute' : 'Mute'} (M)`;
    this.root.classList.toggle('auto', auto);
  }

  _countUp(el, target) {
    const start = performance.now();
    const tick = (now) => {
      if (!el.isConnected) return;
      const t = Math.min(1, Math.max(0, (now - start) / 700));
      el.textContent = num(target * (1 - (1 - t) ** 3));
      if (t < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);                       // the full amount is already there if frames stop
  }
}
