const KEYS = {
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  throttle: ['KeyW', 'ArrowUp'],
  brake: ['KeyS', 'ArrowDown'],
  drift: ['Space'],
  turbo: ['ShiftLeft', 'ShiftRight', 'KeyQ'],
};
const DRIVING = new Set(Object.values(KEYS).flat());
const ACTIONS = { KeyE: 'onPower', KeyR: 'onRecover', KeyC: 'onCamera', KeyM: 'onMute', KeyP: 'onPause', Escape: 'onPause' };

/**
 * Keyboard and touch buttons, reduced to one driving state:
 * { steer: -1..1, throttle, brake, drift, turbo }, plus one-off actions.
 *
 * `game` supplies: isDriving(), auto(), tilt(), and the on... functions named in ACTIONS, plus onGesture()
 */
export class Controls {
  constructor(game) {
    this.game = game;
    this.keys = new Set();
    this.held = new Map();                             // pointerId -> action

    window.addEventListener('pointerdown', () => game.onGesture(), { capture: true, passive: true });
    window.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', (e) => this._keyDown(e));
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.releaseAll());
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) return;
      this.releaseAll();
      if (game.isDriving()) game.onPause();
    });
  }

  /** Wires an on-screen button to one of KEYS, or to 'power'. */
  bindButton(button, action) {
    const end = (e) => {
      this.held.delete(e.pointerId);
      button.classList.remove('is-held');
    };
    button.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      button.setPointerCapture(e.pointerId);
      button.classList.add('is-held');
      if (action === 'power') this.game.onPower();
      else this.held.set(e.pointerId, action);
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) button.addEventListener(type, end);
  }

  _is(action) {
    if (KEYS[action].some((k) => this.keys.has(k))) return true;
    for (const a of this.held.values()) if (a === action) return true;
    return false;
  }

  get state() {
    const brake = this._is('brake');
    const drift = this._is('drift');
    const touching = this.held.size > 0;
    return {
      steer: (this._is('right') ? 1 : 0) - (this._is('left') ? 1 : 0) || this.game.tilt(),
      // On a touch screen one thumb covers drift and throttle, so drifting keeps the power on.
      throttle: !brake && (this._is('throttle') || this.game.auto() || (touching && drift)),
      brake,
      drift,
      turbo: this._is('turbo'),
    };
  }

  releaseAll() {
    this.keys.clear();
    this.held.clear();
  }

  _keyDown(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (DRIVING.has(e.code)) {
      this.keys.add(e.code);
      if (this.game.isDriving()) e.preventDefault();
      return;
    }
    if (e.repeat || !ACTIONS[e.code]) return;
    this.game.onGesture();
    this.game[ACTIONS[e.code]]();
  }
}
