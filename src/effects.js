import * as THREE from 'three';

const MAX = 900;
const FIREBALLS = 10;
const LINES = 44;
const rand = (a, b) => a + Math.random() * (b - a);
const color = new THREE.Color();
const matrix = new THREE.Matrix4();

/**
 * All particles share one fixed-size pool and one draw call.
 * The buffers never grow: when the pool is full the oldest particle is reused.
 */
export class Effects {
  constructor(scene, camera) {
    this.next = 0;
    this.position = new Float32Array(MAX * 3);
    this.tint = new Float32Array(MAX * 4);
    this.size = new Float32Array(MAX);
    this.velocity = new Float32Array(MAX * 3);
    this.life = new Float32Array(MAX);
    this.span = new Float32Array(MAX).fill(1);
    this.startSize = new Float32Array(MAX);
    this.gravity = new Float32Array(MAX);
    this.growth = new Float32Array(MAX);
    this.opacity = new Float32Array(MAX);

    const geo = new THREE.BufferGeometry();
    const attr = (array, n) => new THREE.BufferAttribute(array, n).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', attr(this.position, 3));
    geo.setAttribute('tint', attr(this.tint, 4));
    geo.setAttribute('size', attr(this.size, 1));
    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { scale: { value: 600 } },
      vertexShader: `
        attribute vec4 tint; attribute float size; uniform float scale; varying vec4 vTint;
        void main() {
          vTint = tint;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = size * scale / max(0.1, -mv.z);
        }`,
      fragmentShader: `
        varying vec4 vTint;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          float a = vTint.a * (1.0 - smoothstep(0.55, 1.0, d));
          if (a < 0.01) discard;
          gl_FragColor = vec4(vTint.rgb, a);
          #include <colorspace_fragment>
        }`,
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    scene.add(this.points);

    // Speed lines live in camera space and rush past the lens.
    this.rush = 0;
    this.lines = Array.from({ length: LINES }, () => ({ a: rand(0, 6.28), r: rand(2.6, 6), z: rand(-34, -3), l: rand(1.5, 4) }));
    this.lineMesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.016, 0.016, 1),
      new THREE.MeshBasicMaterial({ color: 0xeafcff, transparent: true, opacity: 0, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }),
      LINES,
    );
    this.lineMesh.frustumCulled = false;
    this.lineMesh.visible = false;
    camera.add(this.lineMesh);

    const ball = new THREE.IcosahedronGeometry(1, 2);
    this.fireballs = Array.from({ length: FIREBALLS }, () => {
      const mesh = new THREE.Mesh(ball, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false }));
      mesh.visible = false;
      scene.add(mesh);
      return { mesh, t: 1, size: 1 };
    });
    this.nextBall = 0;

    // Energy rings that spread over the deck
    const hoop = new THREE.TorusGeometry(1, 0.05, 8, 48).rotateX(Math.PI / 2);
    this.waves = Array.from({ length: 8 }, () => {
      const mesh = new THREE.Mesh(hoop, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending }));
      mesh.visible = false;
      scene.add(mesh);
      return { mesh, t: 1, size: 1 };
    });
    this.nextWave = 0;
  }

  /** A ring of light from `p`, lying in the plane of `turn`. */
  wave(p, turn, hex, size) {
    const w = this.waves[this.nextWave];
    this.nextWave = (this.nextWave + 1) % this.waves.length;
    Object.assign(w, { t: 0, size });
    w.mesh.position.copy(p);
    w.mesh.quaternion.copy(turn);
    w.mesh.material.color.setHex(hex);
  }

  /** Blobs of one or more colours thrown outwards: paint and foam. */
  splash(p, colors, count = 34, force = 9) {
    for (let i = 0; i < count; i++) {
      const a = rand(0, 6.28);
      const out = rand(1, force);
      this._spawn(p.x, p.y + 0.3, p.z, Math.cos(a) * out, rand(2, force), Math.sin(a) * out, {
        hex: colors[i % colors.length], size: rand(0.25, 0.75), life: rand(0.4, 0.95), gravity: 20,
      });
    }
  }

  /** Paper everywhere, carried along with the car. */
  party(p, v) {
    const colors = [0xff3a5e, 0xffc21a, 0x35d3f0, 0x7cff6b, 0xfff6e4, 0xb06bff];
    for (let i = 0; i < 110; i++) {
      const a = rand(0, 6.28);
      const out = rand(4, 20);
      this._spawn(p.x, p.y + 0.6, p.z, Math.cos(a) * out + v.x * 0.6, rand(3, 15), Math.sin(a) * out + v.z * 0.6, {
        hex: colors[i % 6], size: rand(0.2, 0.42), life: rand(0.7, 1.5), gravity: 15,
      });
    }
  }

  /** Sparks from sliding tyres: blue, then orange once a drift is worth a boost. */
  driftSparks(p, charged) {
    for (let i = 0; i < 2; i++) {
      this._spawn(p.x + rand(-0.6, 0.6), p.y - 0.3, p.z + rand(-0.6, 0.6), rand(-3, 3), rand(1, 5), rand(-3, 3), {
        hex: charged ? 0xffa12e : 0x6fd8ff, size: rand(0.1, 0.22), life: rand(0.15, 0.35), gravity: 12,
      });
    }
  }

  _spawn(x, y, z, vx, vy, vz, { hex, size, life, gravity = 0, growth = 0, opacity = 1 }) {
    const i = this.next;
    this.next = (i + 1) % MAX;
    this.position.set([x, y, z], i * 3);
    this.velocity.set([vx, vy, vz], i * 3);
    color.setHex(hex).toArray(this.tint, i * 4);
    this.life[i] = this.span[i] = life;
    this.startSize[i] = size;
    this.gravity[i] = gravity;
    this.growth[i] = growth;
    this.opacity[i] = opacity;
  }

  explosion(p, size = 1) {
    const b = this.fireballs[this.nextBall];
    this.nextBall = (this.nextBall + 1) % FIREBALLS;
    b.t = 0;
    b.size = 4.6 * size;
    b.mesh.position.copy(p);
    for (let i = 0; i < 34 * size; i++) {
      const a = rand(0, 6.28);
      const out = rand(3, 15) * size;
      const smoke = i % 3 === 0;
      this._spawn(p.x, p.y + 0.4, p.z, Math.cos(a) * out, rand(3, 15) * size, Math.sin(a) * out, smoke
        ? { hex: 0x4a4038, size: rand(1.2, 2.4), life: rand(0.7, 1.4), gravity: -2, growth: 1.5, opacity: 0.6 }
        : { hex: [0xff6a1f, 0xffc23d, 0xfff0b0][i % 3], size: rand(0.25, 0.7), life: rand(0.35, 0.9), gravity: 20 });
    }
  }

  crumbs(p, count = 14) {
    for (let i = 0; i < count; i++) {
      this._spawn(p.x + rand(-1, 1), p.y + 0.2, p.z + rand(-1, 1), rand(-6, 6), rand(3, 9), rand(-6, 6), {
        hex: [0x8a4a1c, 0xe2a24c, 0xfff0a0][i % 3], size: rand(0.12, 0.34), life: rand(0.4, 0.9), gravity: 24,
      });
    }
  }

  /** Bits flying off a crashed car, in its own colour. */
  debris(p, v, hex) {
    for (let i = 0; i < 22; i++) {
      this._spawn(p.x, p.y, p.z, v.x * 0.5 + rand(-7, 7), rand(3, 12), v.z * 0.5 + rand(-7, 7), {
        hex: i % 3 ? hex : 0x2a2523, size: rand(0.16, 0.4), life: rand(0.6, 1.2), gravity: 26,
      });
    }
  }

  smoke(p, hex = 0xe8e0d4, opacity = 0.4) {
    this._spawn(p.x + rand(-0.4, 0.4), p.y, p.z + rand(-0.4, 0.4), rand(-1, 1), rand(1, 3), rand(-1, 1), {
      hex, size: rand(0.5, 1), life: rand(0.4, 0.8), gravity: -1, growth: 1.8, opacity,
    });
  }

  zap(p) {
    for (let i = 0; i < 26; i++) {
      const a = rand(0, 6.28);
      this._spawn(p.x + Math.cos(a) * 1.4, p.y + rand(-0.4, 1), p.z + Math.sin(a) * 1.4, Math.cos(a) * 9, rand(-1, 5), Math.sin(a) * 9, {
        hex: i % 2 ? 0xffe95e : 0xb8f4ff, size: rand(0.12, 0.3), life: rand(0.2, 0.5),
      });
    }
  }

  /** Dust streaming from the car into the vacuum's mouth. */
  suction(from, to, strength) {
    const life = 0.45;
    for (let i = 0; i < 1 + strength * 2; i++) {
      const x = from.x + rand(-3, 3);
      const y = from.y + rand(0, 2.2);
      const z = from.z + rand(-3, 3);
      this._spawn(x, y, z, (to.x - x) / life, (to.y + 0.8 - y) / life, (to.z - z) / life, {
        hex: 0xfff0d2, size: rand(0.12, 0.3), life, opacity: 0.8,
      });
    }
  }

  landDust(p, strength) {
    for (let i = 0; i < 5 + strength * 12; i++) {
      const a = rand(0, 6.28);
      this._spawn(p.x + Math.cos(a) * 0.7, p.y - 0.5, p.z + Math.sin(a), Math.cos(a) * 3, rand(0.2, 1.3), Math.sin(a) * 3, {
        hex: 0xe9d2ad, size: rand(0.25, 0.55), life: rand(0.25, 0.6), gravity: 1, growth: 1.6, opacity: 0.5,
      });
    }
  }

  /** Bursts are carried along with the car so they stay in view at speed. */
  coinBurst(c, v) {
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * 6.28;
      this._spawn(c.x, c.y, c.z, Math.cos(a) * 3.4 + v.x * 0.55, Math.sin(a) * 3.4 + 1.4, v.z * 0.55 + Math.cos(a) * 2, {
        hex: i % 2 ? 0xffd75e : 0xffb01f, size: rand(0.13, 0.26), life: rand(0.3, 0.55), gravity: 7,
      });
    }
  }

  boost(p, v) {
    this.rush = 1;
    for (let i = 0; i < 20; i++) {
      this._spawn(p.x + rand(-1, 1), p.y + rand(-0.4, 0.4), p.z + rand(-1, 1), v.x * 0.5 + rand(-3, 3), rand(0.5, 4), v.z * 0.5 + rand(-3, 3), {
        hex: i % 3 ? 0xff8be2 : 0xffffff, size: rand(0.12, 0.3), life: rand(0.25, 0.6), gravity: 3,
      });
    }
  }

  impact(hit, v) {
    const n = Math.min(18, 4 + hit.strength);
    for (let i = 0; i < n; i++) {
      this._spawn(hit.x, hit.y, hit.z, rand(-5, 5) + v.x * 0.3, rand(1, 6), rand(-3, 4) + v.z * 0.3, {
        hex: i % 2 ? 0xffe2a0 : 0xff9d3c, size: rand(0.08, 0.17), life: rand(0.18, 0.42), gravity: 14,
      });
    }
  }

  confetti(p) {
    const colors = [0xd9483b, 0xf2c14b, 0x3f86a8, 0x5c9150, 0xfff1d8];
    for (let i = 0; i < 130; i++) {
      this._spawn(p.x + rand(-9, 9), p.y + rand(2, 8), p.z + rand(-9, 9), rand(-4, 4), rand(2, 10), rand(-4, 4), {
        hex: colors[i % 5], size: rand(0.18, 0.36), life: rand(1.2, 2.6), gravity: 6,
      });
    }
  }

  update(dt, speed, viewportHeight, fov) {
    this.material.uniforms.scale.value = viewportHeight / (2 * Math.tan((fov * Math.PI) / 360));
    for (let i = 0; i < MAX; i++) {
      if (this.life[i] <= 0) {
        this.size[i] = 0;
        this.tint[i * 4 + 3] = 0;
        continue;
      }
      this.life[i] -= dt;
      const t = Math.max(0, this.life[i] / this.span[i]);
      const k = i * 3;
      this.velocity[k + 1] -= this.gravity[i] * dt;
      this.position[k] += this.velocity[k] * dt;
      this.position[k + 1] += this.velocity[k + 1] * dt;
      this.position[k + 2] += this.velocity[k + 2] * dt;
      this.size[i] = this.startSize[i] * (this.growth[i] ? 1 + (1 - t) * this.growth[i] : 0.35 + 0.65 * t);
      this.tint[i * 4 + 3] = Math.min(1, t * 1.8) * this.opacity[i];
    }
    for (const name of ['position', 'tint', 'size']) this.points.geometry.attributes[name].needsUpdate = true;

    for (const b of this.fireballs) {
      b.mesh.visible = b.t < 1;
      if (b.t >= 1) continue;
      b.t += dt / 0.42;
      b.mesh.scale.setScalar(b.size * (0.25 + 0.75 * (1 - (1 - Math.min(1, b.t)) ** 3)));
      b.mesh.material.color.setHSL(0.13 - b.t * 0.1, 1, 0.82 - b.t * 0.36);
      b.mesh.material.opacity = Math.max(0, 0.95 * (1 - b.t ** 2));
    }

    for (const w of this.waves) {
      w.mesh.visible = w.t < 1;
      if (w.t >= 1) continue;
      w.t += dt / 0.55;
      const out = 1 - (1 - Math.min(1, w.t)) ** 3;
      w.mesh.scale.set(w.size * out + 0.1, 1 + w.size * 0.3, w.size * out + 0.1);
      w.mesh.material.opacity = Math.max(0, 1 - w.t);
    }

    this.rush = Math.max(0, this.rush - dt * 0.95);
    const strength = Math.max(this.rush, Math.min(1, Math.max(0, (speed - 42) / 26)) * 0.5);
    this.lineMesh.visible = strength > 0.02;
    if (!this.lineMesh.visible) return;
    this.lineMesh.material.opacity = strength * 0.55;
    this.lines.forEach((l, i) => {
      l.z += (30 + speed * 1.3) * dt;
      if (l.z > -1) Object.assign(l, { z: rand(-40, -28), a: rand(0, 6.28), r: rand(2.6, 6) });
      matrix.makeScale(1, 1, l.l * (0.6 + strength)).setPosition(Math.cos(l.a) * l.r, Math.sin(l.a) * l.r * 0.72, l.z);
      this.lineMesh.setMatrixAt(i, matrix);
    });
    this.lineMesh.instanceMatrix.needsUpdate = true;
  }

  clear() {
    this.life.fill(0);
    this.fireballs.forEach((b) => { b.t = 1; });
    this.waves.forEach((w) => { w.t = 1; });
    this.rush = 0;
  }
}
