const RAD = Math.PI / 180;
const DEAD = 2.5 * RAD;                                // resting hands are never quite level
const FULL = 24 * RAD;                                 // lean for full lock

/**
 * How far the picture leans, in radians, right side down being positive.
 * `turn` is how far the picture is turned on the device, in degrees. Working from which
 * way is up makes the same lean count whether the device is held upright or nearly flat.
 */
export function leanOf(beta, gamma, turn) {
  const x = -Math.cos(beta * RAD) * Math.sin(gamma * RAD);              // up, along the device's own axes
  const y = Math.sin(beta * RAD);
  const right = x * Math.cos(turn * RAD) - y * Math.sin(turn * RAD);
  return Math.asin(Math.max(-1, Math.min(1, -right)));
}

export function steerFrom(lean) {
  const t = Math.min(1, Math.max(0, (Math.abs(lean) - DEAD) / (FULL - DEAD)));
  return Math.sign(lean) * t ** 1.2;                   // gentle near the middle
}

/** Steering by leaning the phone or tablet. `turned` says whether orientation.js has turned the game on its side. */
export class Tilt {
  constructor(turned) {
    this.turned = turned;
    this.live = false;                                 // true once the sensor has given a reading
    this.steer = 0;
    this._read = (e) => {
      if (e.beta === null || e.gamma === null) return;
      this.live = true;
      const angle = window.screen.orientation?.angle ?? window.orientation ?? 0;
      this.steer = steerFrom(leanOf(e.beta, e.gamma, angle + (this.turned() ? 90 : 0)));
    };
  }

  /** Call from a tap: iPhones and iPads ask the player first. Resolves to why it cannot work, or null. */
  async start() {
    if (this.live) return null;
    if (!window.isSecureContext) return 'Tilt needs the game to be opened from a secure (https) address.';
    let refused = false;
    try {
      const ask = window.DeviceOrientationEvent?.requestPermission;
      refused = Boolean(ask) && await ask.call(window.DeviceOrientationEvent) !== 'granted';
    } catch { refused = true; }
    // Some browsers refuse the question yet still share the sensor, so listen before giving up.
    window.addEventListener('deviceorientation', this._read);
    for (let i = 0; i < 15 && !this.live; i++) await new Promise((done) => { setTimeout(done, 100); });
    if (this.live) return null;
    return refused ? 'Tilt needs permission to use the motion sensor.' : 'No motion sensor found on this device.';
  }

  stop() {
    window.removeEventListener('deviceorientation', this._read);
    this.live = false;
    this.steer = 0;
  }
}
