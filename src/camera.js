import * as THREE from 'three';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const { clamp } = THREE.MathUtils;
const _v = V(0, 0, 0);
const _q = new THREE.Quaternion();
const _r = new THREE.Quaternion();
const _w = V(0, 0, 0);
const _o = V(0, 0, 0);
const _m = new THREE.Matrix4();
const _up = V(0, 1, 0);

export const CAMERAS = { chase: 'Chase', wide: 'Cinematic', cockpit: 'Cockpit' };

/** Critically damped spring towards a target. */
function smoothDamp(state, key, target, time, dt) {
  const w = 2 / time;
  const x = w * dt;
  const e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const change = state[key] - target;
  const vk = `${key}V`;
  const temp = ((state[vk] || 0) + w * change) * dt;
  state[vk] = ((state[vk] || 0) - w * temp) * e;
  state[key] = target + (change + temp) * e;
}

/** Follows the player. `mode` is a key of CAMERAS. */
export class ChaseCamera {
  constructor() {
    this.camera = new THREE.PerspectiveCamera(60, 1, 0.3, 700);
    this.frame = new THREE.Quaternion();
    this.anchor = V(0, 0, 0);
    this.look = V(0, 0, 0);
    this.mode = 'chase';
    this.s = { push: 0 };
    this.trauma = 0;
    this.time = 0;
    this.sweep = 0;
    this.calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0.25 : 1;
  }

  bump(amount) { this.trauma = Math.min(1, this.trauma + amount * this.calm); }

  /** Swings round the car once, for big jumps and the finish. amount: -1..1 */
  cinematic(amount) { this.sweepTo = amount * this.calm; }

  /** Slow circle round the starting grid, behind the menu. */
  orbit(dt, target) {
    this.time += dt;
    const { camera } = this;
    const a = 2.25 + Math.sin(this.time * 0.16) * 0.5;
    const wide = camera.aspect < 0.8 ? 1.45 : 1;
    camera.position.set(target.x + Math.cos(a) * 12 * wide, target.y + 4.6 * wide, target.z + Math.sin(a) * 12 * wide);
    camera.lookAt(target);
    // Menus cover the left of a wide screen and the bottom of a tall one: keep the car clear of both.
    _v.set(camera.aspect > 1.05 ? -3.6 : 0, camera.aspect > 1.05 ? 0.4 : -1, 0).applyQuaternion(camera.quaternion).add(target);
    camera.lookAt(_v);
    this._fov(camera.aspect < 0.8 ? 66 : 50);
    this.fresh = true;
  }

  _fov(fov) {
    if (Math.abs(this.camera.fov - fov) < 0.01) return;
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
  }

  /**
   * menace: 0-1, how close a chasing villain is; the camera backs off to show it.
   * intro: 1-0 over the countdown, an opening shot that drops in behind the car.
   */
  update(dt, r, menace, intro = 0) {
    this.time += dt;
    const { camera, s: st } = this;
    const track = r.route;
    const snap = this.fresh || this.anchor.distanceTo(track.point(r.s, 0, 0, _v)) > 45;
    this.fresh = false;
    const portrait = camera.aspect < 0.8;
    const fast = clamp((r.v - 20) / 45, 0, 1);
    const cockpit = this.mode === 'cockpit' && !r.out && intro <= 0 && !r.finished;
    const wide = this.mode === 'wide';

    // Through loops and corkscrews the camera sticks to the road, close in and square behind the car.
    let loop = 0;
    for (const d of [-9, -3, 3, 9]) if (track.isLoop(r.s + d)) loop = 1;

    // The frame of the track itself, slightly ahead of the car. On ordinary road most of the
    // banking is taken out, so the horizon stays calm.
    track.orientation(r.s + (cockpit ? 0.5 : 3), _q);
    if (!loop && !cockpit) {
      _v.set(0, 0, -1).applyQuaternion(_q);
      _m.lookAt(_o, _v, _up);
      _q.slerp(_r.setFromRotationMatrix(_m), 0.7 * clamp((1 - Math.abs(_v.y) - 0.15) / 0.3, 0, 1));
    }
    this.frame.slerp(_q, snap ? 1 : 1 - Math.exp(-(cockpit ? 16 : loop ? 11 : 7) * dt));
    const fov = (portrait ? 70 : 56) + fast * 11 + (r.boost > 0 || r.turboOn ? 6 * this.calm : 0);

    // Swing with a drift, and round the car for a cinematic moment.
    this.sweep += ((this.sweepTo || 0) - this.sweep) * Math.min(1, dt * 1.8);
    if (Math.abs(this.sweep - (this.sweepTo || 0)) < 0.12) this.sweepTo = 0;
    if (snap || (loop && !r.finished)) { this.sweep *= snap ? 0 : 1 - Math.min(1, dt * 5); this.sweepTo = 0; }
    const lift = r.falling > 0 ? 0 : clamp(r.h, 0, 40) * 0.8;
    const roam = wide && !loop;
    // Look where the road is going: into the corner, with the car set to its outside.
    const turn = loop || r.out ? 0 : clamp((track.bendAt(r.s + 8) + track.bendAt(r.s + 20)) * 4.5, -0.3, 0.3);
    const targets = {
      // In the air follow only part of the height, which makes jumps look higher.
      u: r.falling > 0 ? clamp(r.u, -7, 7) * 0.7 : r.u * 0.86, lift, turn,
      dist: (roam ? 11.5 : wide ? 9.4 : 8.4 + fast * 1.8 + menace * 10) * (portrait ? 1.15 : 1),
      height: (roam ? 2.5 + menace * 5 : 3.3 + fast * 0.3 + menace * 6.5) * (portrait ? 1.2 : 1),
      fov: roam ? fov - 6 : cockpit ? fov + 12 : fov,
      swing: (r.slide || 0) * (roam ? 0.8 : 0.45) + (roam ? Math.sin(this.time * 0.35) * 0.22 : 0),
    };
    const times = { u: 0.18, lift: 0.12, turn: 0.45, dist: 0.45, height: 0.45, fov: 0.3, swing: 0.4 };
    for (const k of Object.keys(targets)) {
      if (snap) { st[k] = targets[k]; st[`${k}V`] = 0; } else smoothDamp(st, k, targets[k], times[k], dt);
    }
    this.trauma = Math.max(0, this.trauma - dt * 1.9);
    const shake = this.trauma * this.trauma * 0.5;
    const jx = Math.sin(this.time * 61) * shake;
    const jy = Math.sin(this.time * 47) * shake;

    if (cockpit) {
      track.point(r.s, r.u, r.h, this.anchor);
      camera.position.copy(this.anchor).add(_v.set(jx * 0.5, 1.22 + jy * 0.4, -0.35).applyQuaternion(this.frame));
      this.look.set(-Math.sin(r.slide || 0) * -8 + r.steer * 0.9, 0.7, -14).applyQuaternion(this.frame).add(this.anchor);
    } else {
      track.point(r.s, st.u, st.lift, this.anchor);
      const angle = st.swing + this.sweep * 1.5 + intro * intro * 2.7 - st.turn * 0.35;
      const dist = st.dist + intro * 3;
      _v.set(Math.sin(angle) * dist + jx, st.height * (1 - intro * 0.35) + jy, Math.cos(angle) * dist).applyQuaternion(this.frame);
      camera.position.copy(this.anchor).add(_v);
      // Never let a crest or dip behind the car come up between the two.
      if (!(r.falling > 0)) {
        const back = r.s - Math.cos(angle) * dist;
        track.point(back, 0, 0, _w);
        const clear = _v.subVectors(camera.position, _w).dot(track.up[track.index(back)]);
        const push = clear < 2 && clear > -6 ? 2 - clear : 0;
        if (snap) { st.push = push; st.pushV = 0; } else smoothDamp(st, 'push', push, 0.1, dt);
        camera.position.addScaledVector(track.up[track.index(back)], st.push);
      }
      const ahead = (9 + fast * 6) * (1 - Math.min(1, Math.abs(this.sweep) + intro));
      this.look.set(Math.sin(st.turn) * ahead, 1.5, -Math.cos(st.turn) * ahead).applyQuaternion(this.frame).add(this.anchor);
    }
    camera.up.copy(_up).applyQuaternion(this.frame);
    if (cockpit && r.roll) camera.up.applyQuaternion(_r.setFromAxisAngle(_v.subVectors(this.look, camera.position).normalize(), r.roll * (r.rollDir || 0)));
    camera.lookAt(this.look);
    camera.up.copy(_up);
    this._fov(st.fov);
  }
}
