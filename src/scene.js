import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Cutaway } from './cutaway.js';
import { ChaseCamera } from './camera.js';
import { buildCar, disposeCar, setGhost } from './cars.js';
import { buildCircuit } from './circuit.js';
import { Batch, canvasTexture, cyl, letterTexture, place, soft } from './models.js';
import { pickupGeometry } from './pickups.js';
import { ROOMS } from './rooms.js';
import { buildDrone, buildHammer, buildSpider, buildToaster, buildVacuum, buildWorm, strikeGeometry, toastGeometry } from './villainModels.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const { clamp, lerp } = THREE.MathUtils;
const _v = V(0, 0, 0);
const _w = V(0, 0, 0);
const _a = V(0, 0, 0);
const _b = V(0, 0, 0);
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _r = new THREE.Quaternion();
const _s = V(1, 1, 1);
const _e = new THREE.Euler();
const UP = V(0, 1, 0);

const BUILD = { vacuum: buildVacuum, toaster: buildToaster, spider: buildSpider, worm: buildWorm, drone: buildDrone, hammer: buildHammer };

/** Materials every car needs, on the track and in the garage. Colours are in the geometry. */
function carMaterials() {
  const std = (o) => new THREE.MeshStandardMaterial({ vertexColors: true, ...o });
  return {
    paint: new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1.7 }),
    metal: new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.2, metalness: 0.85, clearcoat: 0.6, clearcoatRoughness: 0.05, envMapIntensity: 3 }),
    chrome: std({ roughness: 0.14, metalness: 0.9, envMapIntensity: 2.8 }),
    window: std({ roughness: 0.06, metalness: 0.3, envMapIntensity: 2.6 }),
    gold: std({ roughness: 0.35, metalness: 0.75, envMapIntensity: 2 }),
    lamp: new THREE.MeshBasicMaterial({ vertexColors: true }),
    flame: new THREE.MeshBasicMaterial({ color: 0x6fe8ff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
    bubble: new THREE.MeshStandardMaterial({ color: 0x7fdcff, emissive: 0x2aa7e0, emissiveIntensity: 0.5, transparent: true, opacity: 0.32, roughness: 0.05, depthWrite: false }),
    ghost: new THREE.MeshBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.34, depthWrite: false }),
    hologram: new THREE.MeshBasicMaterial({ color: 0xff8be2, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }),
  };
}

/** The canvas and renderer, shared by every track's scene. */
export class Stage {
  constructor(container) {
    this.container = container;
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer = renderer;
    container.appendChild(renderer.domElement);
    renderer.domElement.setAttribute('aria-label', 'VeloRush game view');
    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    this.environment = pmrem.fromScene(room, 0.04).texture;
    room.dispose();
    pmrem.dispose();

    this.maxPixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    this.pixelRatio = this.maxPixelRatio;
    this.quality = { time: 0, frames: 0, before: 0, settled: false };
    window.addEventListener('resize', () => this.resize());
  }

  /** Render resolution by quality: 'auto' adapts, 'high' never drops, 'low' stays light. */
  setQuality(level) {
    this.level = level;
    this.pixelRatio = level === 'low' ? Math.min(0.8, this.maxPixelRatio) : this.maxPixelRatio;
    this.quality = { time: 0, frames: 0, before: 0, settled: level !== 'auto' };
    this.renderer.shadowMap.enabled = level !== 'low';
    this.resize();
  }

  /** Chooses which track is drawn from now on. */
  show(view) {
    this.view = view;
    this.resize();
  }

  /**
   * Lowers the render resolution on devices that cannot keep up. If a step down
   * does not speed things up, the frame rate is capped by something else (a 30 Hz
   * screen, battery saver), so full resolution comes back and stays.
   */
  watchFrameRate(dt) {
    const q = this.quality;
    if (q.settled || dt > 0.09) return;                 // long gaps are tab switches
    q.time += dt;
    if (++q.frames < 75) return;
    const average = q.time / q.frames;
    q.time = q.frames = 0;
    if (q.before && average > q.before * 0.92) {
      this.pixelRatio = this.maxPixelRatio;
      q.settled = true;
      this.resize();
    } else if (average > 1 / 45 && this.pixelRatio > 0.75) {
      q.before = average;
      this.pixelRatio = Math.max(0.75, this.pixelRatio * 0.75);
      this.resize();
    } else q.before = 0;
  }

  render() {
    this.renderer.render(this.view.scene, this.view.camera);
  }

  resize() {
    if (!this.view) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(w, h);
    const { camera } = this.view;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
}

/** Everything visible on one track: its surroundings, circuit, cars and villain. */
export class GameScene {
  constructor(race, physics, environment) {
    this.race = race;
    this.track = race.track;
    const world = ROOMS[this.track.def.id];
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(world.fog);
    scene.fog = new THREE.Fog(world.fog, world.near, world.far);
    scene.environment = environment;
    scene.environmentIntensity = 0.32;
    this.scene = scene;
    this.world = world;

    this.chase = new ChaseCamera();
    this.camera = this.chase.camera;
    scene.add(this.camera);
    this._materials(world);
    this._lights(world);
    this.animate = world.build(scene, this.materials, this.track);
    this.movers = buildCircuit(scene, this.track, this.materials);
    this._loose(physics);
    this._pads();
    this._coins();
    this._pickups();
    this._projectiles();
    this._cars();
    this._villain();
    this._motes(world.motes);
    this.cutaway = new Cutaway();
    this.cutaway.apply(scene);

    this.time = 0;
  }

  _materials(world) {
    const std = (o) => new THREE.MeshStandardMaterial({ vertexColors: true, ...o });
    const contact = canvasTexture(128, 128, (c, w) => {
      const g = c.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
      g.addColorStop(0, 'rgba(48,22,8,.75)');
      g.addColorStop(0.45, 'rgba(48,22,8,.42)');
      g.addColorStop(1, 'rgba(48,22,8,0)');
      c.fillStyle = g;
      c.fillRect(0, 0, w, w);
    });
    const sky = canvasTexture(64, 128, (c, w, h) => {
      const g = c.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#bfe0ea');
      g.addColorStop(0.6, '#fbe6bd');
      g.addColorStop(1, '#ffd08a');
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
    });
    // Track: solid colour, grooves along it and a joint every few metres. Planks in the jungle.
    const deck = canvasTexture(256, 256, (c, w, h) => {
      c.fillStyle = '#fff';
      c.fillRect(0, 0, w, h);
      if (world.wood) {
        for (let y = 0; y < h; y += 32) {
          c.fillStyle = `rgba(60,28,8,${0.05 + ((y / 32) % 3) * 0.06})`;
          c.fillRect(0, y, w, 32);
          c.fillStyle = 'rgba(40,18,6,.5)';
          c.fillRect(0, y, w, 3);
          c.fillStyle = 'rgba(40,18,6,.4)';
          for (const x of [14, w - 18]) c.fillRect(x, y + 14, 5, 5);
        }
        return;
      }
      c.fillStyle = 'rgba(0,0,0,.07)';
      for (let x = 0; x < w; x += 32) c.fillRect(x, 0, 3, h);
      c.fillStyle = 'rgba(0,0,0,.2)';
      c.fillRect(0, h - 4, w, 4);
    }, { repeat: true });

    this.materials = {
      matte: std({ roughness: 0.82 }),
      gloss: std({ roughness: 0.18, envMapIntensity: 1.6 }),
      fabric: std({ roughness: 1, envMapIntensity: 0.5 }),
      glow: std({ emissive: 0xffc66b, emissiveIntensity: 1.1, side: THREE.DoubleSide }),
      sky: new THREE.MeshBasicMaterial({ map: sky, fog: true }),
      track: std({ map: deck, roughness: world.wood ? 0.75 : 0.36, envMapIntensity: 0.8, emissive: this.track.def.night ? 0x141a4a : 0 }),
      glass: std({ color: 0xa9e6ff, transparent: true, opacity: 0.4, roughness: 0.04, metalness: 0.1, envMapIntensity: 3, side: THREE.DoubleSide, depthWrite: false }),
      star: new THREE.MeshBasicMaterial({ color: 0xffd32e }),
      pickup: std({ roughness: 0.3, emissive: 0xffffff, emissiveIntensity: 0.06, envMapIntensity: 1.8 }),
      contact: new THREE.MeshBasicMaterial({
        map: contact, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
      }),
      ...carMaterials(),
      ...world.materials(),
    };
  }

  _lights({ sun: [color, strength, offset], hemi }) {
    this.scene.add(new THREE.HemisphereLight(...hemi));
    const sun = new THREE.DirectionalLight(color, strength);
    sun.castShadow = true;
    const size = window.matchMedia('(pointer: coarse)').matches ? 1024 : 2048;
    sun.shadow.mapSize.set(size, size);
    Object.assign(sun.shadow.camera, { left: -42, right: 42, top: 42, bottom: -42, near: 5, far: 170 });
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.07;
    this.sun = sun;
    this.sunOffset = V(...offset);
    this.scene.add(sun, sun.target);
  }

  _loose(physics) {
    const geo = { block: soft(1.15, 1.15, 1.15, 0.09, 1), domino: soft(1.2, 2, 0.34, 0.08, 1) };
    const letters = {};
    this.loose = physics.loose.map((o) => {
      const style = this.track.def.loose[o.kind === 'block' ? 'pyramid' : 'dominoes'];
      let material = this.materials[style];
      if (style === 'letters') {
        letters[o.letter] ??= letterTexture(o.letter);
        material = new THREE.MeshStandardMaterial({ map: letters[o.letter], roughness: 0.6, color: new THREE.Color(o.color).lerp(new THREE.Color(0xffffff), 0.2) });
      }
      const mesh = new THREE.Mesh(geo[o.kind], material);
      mesh.castShadow = mesh.receiveShadow = true;
      this.scene.add(mesh);
      return { mesh, body: o.body };
    });
  }

  _pads() {
    const map = canvasTexture(128, 192, (c, w, h) => {
      c.strokeStyle = '#fff';
      c.lineWidth = 17;
      c.lineJoin = 'round';
      for (let y = -48; y < h + 48; y += 64) {
        c.beginPath();
        c.moveTo(22, y + 46);
        c.lineTo(w / 2, y + 8);
        c.lineTo(w - 22, y + 46);
        c.stroke();
      }
    }, { repeat: true });
    map.wrapS = THREE.ClampToEdgeWrapping;
    this.padMap = map;
    const halo = canvasTexture(128, 128, (c, w) => {
      const g = c.createRadialGradient(w / 2, w / 2, w * 0.1, w / 2, w / 2, w / 2);
      g.addColorStop(0, 'rgba(255,255,255,.9)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g;
      c.fillRect(0, 0, w, w);
    });
    const layer = (o) => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, ...o });
    const base = layer({ color: 0x3a0d52, opacity: 0.92 });
    this.pads = this.track.pads.map(({ s, u, route = this.track }) => {
      const group = new THREE.Group();
      const flat = (w, d, h, material, order) => {
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), material);
        mesh.position.y = h;
        mesh.renderOrder = order;
        group.add(mesh);
        return mesh;
      };
      flat(3.4, 5, 0.04, base, 1);
      const glow = flat(6.4, 8.4, 0.03, layer({ color: 0xff5ad1, map: halo, blending: THREE.AdditiveBlending, opacity: 0.5 }), 2);
      const arrows = flat(3.2, 5, 0.06, layer({ color: 0xff8be2, map, toneMapped: false }), 3);
      group.position.copy(route.point(s, u, 0));
      group.quaternion.copy(route.orientation(s));
      this.scene.add(group);
      return { arrows, glow, flash: 0 };
    });
  }

  _coins() {
    const disc = cyl(0.56, 0.56, 0.12, 18).rotateX(Math.PI / 2).toNonIndexed();
    const rim = new THREE.TorusGeometry(0.54, 0.075, 5, 18).toNonIndexed();
    const star = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 0.17 : 0.38;
      const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
      if (i) star.lineTo(Math.cos(a) * r, Math.sin(a) * r); else star.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    const emblem = new THREE.ExtrudeGeometry(star, { depth: 0.24, bevelEnabled: false }).translate(0, 0, -0.12);
    const geo = mergeGeometries([disc, rim, emblem.index ? emblem.toNonIndexed() : emblem]);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffc21f, metalness: 0.35, roughness: 0.3, emissive: 0xe08a00, emissiveIntensity: 0.5, envMapIntensity: 2.4 });
    this.coinMesh = this._instances(geo, mat, this.track.coins.length);
  }

  _instances(geo, material, count, shadow = true) {
    const mesh = new THREE.InstancedMesh(geo, material, count);
    mesh.castShadow = shadow;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.scene.add(mesh);
    return mesh;
  }

  /** Mystery boxes and turbo canisters, floating over a glowing disc. */
  _pickups() {
    const { boxes, nitro } = this.track;
    this.pickups = [
      { items: boxes, timer: 'boxTimer', mesh: this._instances(pickupGeometry('box'), this.materials.pickup, boxes.length) },
      { items: nitro, timer: 'nitroTimer', mesh: this._instances(pickupGeometry('nitro'), this.materials.pickup, nitro.length) },
    ];
    const ring = new THREE.RingGeometry(0.62, 0.95, 28).rotateX(-Math.PI / 2);
    const glow = (color) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false });
    this.rings = [
      { items: boxes, timer: 'boxTimer', mesh: this._instances(ring, glow(0xffc93d), boxes.length, false) },
      { items: nitro, timer: 'nitroTimer', mesh: this._instances(ring, glow(0x5cf2ff), nitro.length, false) },
    ];
  }

  _projectiles() {
    const make = (kind, n) => this._instances(pickupGeometry(kind), this.materials.pickup, n);
    this.flying = { foam: make('foam', 12), paint: make('paint', 12) };
    const warn = (color, n) => this._instances(new THREE.RingGeometry(0.8, 1, 36).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false }), n, false);
    this.warnRing = warn(0xff3b22, 24);
    this.lockRing = warn(0xff3fa4, 12);
    this.decoys = new Map();
  }

  _cars() {
    this.cars = this.race.all.map((r, i) => {
      if (i === 0) return null;
      const car = buildCar(r.info, String(i), this.materials);
      this.scene.add(car.group);
      return car;
    });
    this.setPlayer({ vehicle: 'muscle', color: 0xe0392b, trim: 0xfff1d8 });
  }

  /** What the driver sees round them in the cockpit view: bonnet, wheel and windscreen frame. */
  _cabin({ color, trim, metal }) {
    if (this.cabin) {
      this.cabin.traverse((o) => o.geometry?.dispose());
      this.camera.remove(this.cabin);
    }
    this.cabin = new THREE.Group();
    this.wheel = new THREE.Group();
    const b = new Batch(1000);
    const paint = metal ? 'metal' : 'paint';
    b.add(paint, soft(1.7, 0.24, 1.7, 0.1, 2), color, place([0, -0.92, -1.9], [0.06, 0, 0]));
    for (const x of [-0.28, 0.28]) b.add('gloss', soft(0.2, 0.02, 1.62, 0.01, 1), trim, place([x, -0.79, -1.9], [0.06, 0, 0]));
    b.add('gloss', soft(2.6, 0.3, 0.4, 0.1, 2), 0x1f2026, place([0, -0.83, -0.95]));
    for (const s of [-1, 1]) b.add('gloss', soft(0.09, 2.2, 0.09, 0.03, 1), 0x1f2026, place([s * 1.32, 0.05, -1.1], [-0.35, 0, s * 0.2]));
    b.build(this.cabin, this.materials);
    const w = new Batch(1000);
    w.add('gloss', new THREE.TorusGeometry(0.21, 0.03, 10, 30), 0x2b2c34);
    for (const a of [0, 2.1, 4.2]) w.add('chrome', soft(0.035, 0.19, 0.03, 0.01, 1), 0xd8dce2, place([0, 0.1, 0]), place([0, 0, 0], [0, 0, a + Math.PI / 3]));
    w.add('gloss', cyl(0.06, 0.06, 0.05, 16), trim, place([0, 0, 0.01], [Math.PI / 2, 0, 0]));
    w.build(this.wheel, this.materials);
    this.wheel.position.set(0, -0.56, -0.78);
    this.cabin.add(this.wheel);
    this.camera.add(this.cabin);
  }

  /** Gives the player a new car or new paint. */
  setPlayer(look) {
    const key = JSON.stringify(look);
    if (this.playerKey === key) return;
    this.playerKey = key;
    if (this.cars[0]) disposeCar(this.cars[0]);
    this.cars[0] = buildCar(look, '7', this.materials);
    this.scene.add(this.cars[0].group);
    this._cabin(look);
  }

  /** Dust, spray or fireflies drifting round the camera. */
  _motes({ color, size, count, wind }) {
    const geo = new THREE.BufferGeometry();
    this.moteBase = Float32Array.from({ length: count * 3 }, () => Math.random());
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage));
    const map = canvasTexture(32, 32, (c, w) => {
      const g = c.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.4, 'rgba(255,255,255,.7)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g;
      c.fillRect(0, 0, w, w);
    });
    this.motes = new THREE.Points(geo, new THREE.PointsMaterial({ map, color, size: size * 1.4, transparent: true, opacity: 0.8, depthWrite: false }));
    this.motes.frustumCulled = false;
    this.moteWind = wind;
    this.scene.add(this.motes);
  }

  flashPad(id) { this.pads[id].flash = 1; }

  // --- Per frame ---------------------------------------------------------------------

  _syncCars(dt) {
    const ease = 1 - Math.exp(-10 * dt);
    this.race.all.forEach((r, i) => {
      const car = this.cars[i];
      const { group, body } = car;
      if (i >= this.race.racers.length) { group.visible = false; return; }
      const { route } = r;
      // Blink while protected after a crash
      const blink = r.safe > 0 && r.spin <= 0 && r.shield <= 0 && !r.out && this.race.started && Math.sin(this.time * 34) > 0.55;
      group.visible = !(r.respawn > 0) && !blink && !(r.isPlayer && this.hidePlayer);
      route.point(r.s, r.u, r.h + 0.42, group.position);
      if (r.falling > 0) group.position.y = Math.max(1.4, group.position.y);
      route.orientation(r.s, _q);

      const drift = r.v > 4 ? clamp(Math.atan2(r.vu, r.v) * 0.9 + r.steer * 0.1, -0.6, 0.6) + r.slide : 0;
      const spin = r.spin > 0 ? (1 - r.spin / 1.15) ** 0.7 * Math.PI * 4 : 0;
      const crash = r.wreck > 0 || r.falling > 0;
      car.fall = r.falling > 0 ? (car.fall || 0) + dt * 5 : 0;
      const pitch = r.air && !crash ? clamp(r.vy * 0.012, -0.25, 0.25) : 0;
      group.quaternion.copy(_q);
      _e.set(crash ? -(r.tumble || car.fall) : pitch, -drift - spin, crash ? (r.tumble || car.fall) * 0.6 : -r.roll * (r.rollDir || 0), 'YXZ');
      group.quaternion.multiply(_r.setFromEuler(_e));
      if (crash) group.position.y += 0.35;

      // Suspension: the body squats, leans and bounces over the wheels
      if (car.wasAir && !r.air) car.sinkV -= 2.6;
      car.wasAir = r.air;
      car.sinkV += (-car.sink * 190 - car.sinkV * 13) * dt;
      car.sink = clamp(car.sink + car.sinkV * dt, -0.16, 0.12);
      car.lean += ((r.air ? 0 : r.steer * clamp(r.v / 20, 0, 1) * 0.13 + r.slide * 0.12) - car.lean) * ease;
      car.dive += ((r.braking && r.v > 2 ? -0.08 : r.boost > 0 || r.turboOn ? 0.075 : 0) - car.dive) * ease;
      const rattle = r.air ? 0 : Math.sin(this.time * 38 + i) * 0.006 * clamp(r.v / 20, 0, 1);
      body.rotation.set(car.dive, 0, car.lean);
      body.position.y = rattle + car.sink + (r.air ? 0.08 : 0);
      car.wheels.forEach(({ pivot, spin: wheel, x, z }, k) => {
        const bump = r.air ? -0.1 : Math.sin(this.time * 31 + k * 2.1 + i) * 0.012 * clamp(r.v / 20, 0, 1);
        pivot.position.y = car.axle + bump;
        if (k < 2) pivot.rotation.y = -r.steer * 0.42 + r.slide * 0.8;
        wheel.rotation.x -= (r.v / car.radius) * dt;
      });
      const burning = (r.turboOn || r.boost > 0) && !r.out;
      car.flames.forEach((f) => {
        f.visible = burning;
        if (burning) f.scale.set(1, 1, (r.turboOn ? 1.5 : 0.9) * (0.75 + Math.random() * 0.5));
      });
      const braking = r.braking && !r.out;
      car.brakeMaterial.color.setRGB(braking ? 3 : 0.75, braking ? 0.5 : 0.06, braking ? 0.3 : 0.03);
      if (car.propeller) car.propeller.rotation.y += (4 + r.v * 0.6) * dt;
      car.bubble.visible = r.shield > 0 && (r.shield > 1.5 || Math.sin(this.time * 20) > 0);
      setGhost(car, r.ghost > 0 && (r.ghost > 1 || Math.sin(this.time * 24) > 0), this.materials.ghost);
    });
  }

  /** Sets one instance from track coordinates. `tip` rolls it end over end. */
  _put(mesh, i, s, u, h, turn, size, tip = 0, route = this.track) {
    route.point(s, u, h, _v);
    route.orientation(s, _q);
    if (turn || tip) _q.multiply(_r.setFromEuler(_e.set(tip, turn, 0, 'YXZ')));
    mesh.setMatrixAt(i, _m.compose(_v, _q, typeof size === 'number' ? _s.setScalar(size) : size));
  }

  _fill(mesh, list, set) {
    mesh.count = Math.min(list.length, mesh.instanceMatrix.count);
    for (let i = 0; i < mesh.count; i++) set(mesh, i, list[i]);
    mesh.instanceMatrix.needsUpdate = true;
  }

  _syncItems() {
    const { track, race, time } = this;
    const put = this._put.bind(this);
    track.coins.forEach((c, i) => {
      const pull = race.coinPull[i];
      put(this.coinMesh, i, c.s + (pull?.s || 0), c.u + (pull?.u || 0), c.h + (pull?.h || 0) + Math.sin(time * 2.6 + c.s) * 0.08, time * 3.2 - c.s * 0.22, race.coinTaken[i] ? 0 : 1, 0, c.route);
    });
    this.coinMesh.instanceMatrix.needsUpdate = true;
    const trial = race.config.mode === 'trial';
    for (const { items, timer, mesh } of this.pickups) {
      items.forEach((b, i) => {
        // Pop back in as the timer runs out
        const size = trial && timer === 'boxTimer' ? 0 : clamp(1 - race[timer][b.id] * 4, 0, 1) * 1.15;
        put(mesh, i, b.s, b.u, 1.25 + Math.sin(time * 2.4 + b.id) * 0.13, time * 1.9 + b.id, size, 0, b.route);
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
    for (const { items, timer, mesh } of this.rings) {
      const off = trial && timer === 'boxTimer';
      items.forEach((b, i) => put(mesh, i, b.s, b.u, 0.08, 0, off || race[timer][b.id] > 0 ? 0 : 1 + Math.sin(time * 4 + b.id) * 0.08, 0, b.route));
      mesh.instanceMatrix.needsUpdate = true;
    }

    const { foam, paint, decoys } = race.powerups;
    this._fill(this.flying.foam, foam, (m, i, k) => put(m, i, k.s, k.u, k.h, k.dir < 0 ? Math.PI : 0, 1.35, 0, k.route));
    this._fill(this.flying.paint, paint, (m, i, k) => put(m, i, k.s, k.u, k.h, time * 7, 1.3, time * 5, k.route));
    // Pink rings: where paint will land, and a lock-on under whatever foam is chasing
    const locks = [...paint.map((k) => ({ s: k.from + k.reach, u: k.u1, r: 3.6 - k.t * 1.2, route: k.route })),
      ...foam.filter((k) => k.target && !k.target.out).map((k) => ({ s: k.target.s, u: k.target.u, r: 2 + Math.sin(time * 18) * 0.25, route: k.route }))];
    this._fill(this.lockRing, locks, (m, i, k) => put(m, i, k.s, k.u, 0.12, 0, k.r, 0, k.route));

    // Hologram decoys
    for (const [id, car] of this.decoys) if (!decoys.some((d) => d.id === id)) { disposeCar(car); this.decoys.delete(id); }
    for (const d of decoys) {
      if (!this.decoys.has(d.id)) {
        const look = d.owner.isPlayer ? JSON.parse(this.playerKey) : d.info;
        const car = buildCar(look, '7', this.materials);
        setGhost(car, true, this.materials.hologram);
        this.scene.add(car.group);
        this.decoys.set(d.id, car);
      }
      const { group } = this.decoys.get(d.id);
      d.route.point(d.s, d.u, 0.42, group.position);
      d.route.orientation(d.s, group.quaternion);
      group.visible = d.life > 1.2 || Math.sin(time * 26) > 0;
    }
  }

  // --- Villains ----------------------------------------------------------------------

  _villain() {
    const { kind } = this.race.villain;
    this.villain = BUILD[kind](this.materials);
    this.villain.hover = 0;
    this.scene.add(this.villain.group);
    if (kind === 'worm') this.scene.add(...this.villain.segments);
    if (kind === 'toaster') this.toast = this._instances(toastGeometry(), this.materials.matte, 40);
    else if (kind !== 'vacuum') {
      const bright = kind === 'spider' || kind === 'drone';
      const material = bright ? new THREE.MeshBasicMaterial({ color: kind === 'drone' ? 0xa8f4ff : 0xf6f6ff, toneMapped: false, side: THREE.DoubleSide }) : this.materials.gloss;
      this.strikes = this._instances(strikeGeometry(kind), material, 40, !bright);
    }
  }

  _syncVillain(dt) {
    const { villain } = this.race;
    const model = this.villain;
    const { group, stars } = model;
    if (villain.kind === 'toaster') this._syncToast(villain);
    else if (this.strikes) this._syncStrikes(villain);
    group.visible = villain.visible;
    if (model.segments) model.segments.forEach((m) => { m.visible = villain.visible; });
    if (!group.visible) { model.hover = 0; return; }
    const dizzy = villain.dizzy > 0;
    const tilt = villain.state === 'leave' ? villain.h * 0.05 : 0;
    const high = villain.state === 'strike' && !dizzy ? { spider: 3.4, worm: 5.5, drone: 5.5 }[villain.kind] || 0 : { drone: 1.7, worm: 2 }[villain.kind] || 0;
    model.hover += (high - model.hover) * Math.min(1, dt * 3.5);
    this.track.point(villain.s, villain.u, villain.h + model.hover, group.position);
    this.track.orientation(villain.s, group.quaternion);
    if (villain.kind === 'vacuum') {
      _e.set(tilt, dizzy ? this.time * 7 : Math.sin(this.time * 3) * 0.08, Math.sin(this.time * (dizzy ? 9 : 22)) * (dizzy ? 0.16 : 0.02), 'YXZ');
      group.quaternion.multiply(_r.setFromEuler(_e));
      model.brushes.forEach((b, i) => { b.rotation.y += dt * (i ? -14 : 14); });
    } else if (villain.kind === 'toaster') this._syncToaster(villain, dizzy, tilt);
    else this[`_${villain.kind}`](villain, model, dizzy, tilt, dt);
    stars.visible = dizzy;
    stars.rotation.y += dt * 5;
  }

  _spider(villain, { group, body, legs, thread }, dizzy, tilt) {
    const t = this.time;
    const hanging = this.villain.hover > 1;
    _e.set(-tilt, dizzy ? Math.sin(t * 9) * 0.9 : Math.sin(t * 1.7) * 0.18, dizzy ? Math.sin(t * 7) * 0.4 : Math.sin(t * 2.1) * (hanging ? 0.14 : 0.04), 'YXZ');
    group.quaternion.multiply(_r.setFromEuler(_e));
    body.position.y = hanging ? Math.sin(t * 2.6) * 0.5 - villain.swing * 0.9 : Math.abs(Math.sin(t * 9)) * 0.18;
    thread.visible = hanging || villain.h > 0;
    legs.forEach((leg, i) => {
      const step = Math.sin(t * (hanging ? 3 : 15) + i * 1.7);
      leg.rotation.set(0, leg.userData.turn + step * 0.16, (i < 4 ? 1 : -1) * (hanging ? 0.5 + step * 0.1 : step * 0.1));
    });
  }

  _drone(villain, { group, body, rotors }, dizzy, tilt) {
    const t = this.time;
    _e.set((dizzy ? Math.sin(t * 8) * 0.5 : 0.14) - tilt, dizzy ? t * 9 : 0, dizzy ? 0.3 : Math.sin(t * 1.9) * 0.2, 'YXZ');
    group.quaternion.multiply(_r.setFromEuler(_e));
    body.position.y = Math.sin(t * 3.1) * 0.3 + villain.swing * 0.5;
    rotors.forEach((r, i) => { r.rotation.y = t * (dizzy ? 9 : 41) * (i % 2 ? 1 : -1); });
  }

  _hammer(villain, { group, arm }, dizzy, tilt) {
    const t = this.time;
    const hop = dizzy ? 0 : Math.abs(Math.sin(t * 6));
    _e.set(-tilt, dizzy ? Math.sin(t * 9) * 0.8 : 0, dizzy ? Math.sin(t * 6) * 0.35 : Math.sin(t * 6) * 0.13, 'YXZ');
    group.quaternion.multiply(_r.setFromEuler(_e));
    arm.position.y = hop * 1.7;
    arm.rotation.x = villain.swing * villain.swing * 1.05;
  }

  /** The head leads; the body arches out of the ground beside the track. */
  _worm(villain, { group, segments }, dizzy, tilt) {
    const t = this.time;
    const { track } = this;
    _e.set((dizzy ? 0.3 : 0.12) - villain.swing * 0.5, dizzy ? Math.sin(t * 7) * 0.7 : Math.sin(t * 1.4) * 0.2, Math.sin(t * 2) * 0.1, 'YXZ');
    group.quaternion.multiply(_r.setFromEuler(_e));
    const side = 13;
    const low = villain.state === 'leave' ? -26 : -4;
    track.point(villain.s, side, low - 14, _w);        // where it leaves the sand
    track.point(villain.s - 4, side, 9 + this.villain.hover * 0.7, _a);
    _b.copy(group.position);
    if (villain.state === 'leave') { _b.lerp(_w, clamp((2 - villain.timer) / 1.1, 0, 1)); group.position.copy(_b); }
    segments.forEach((m, i) => {
      const k = 1 - (i + 0.75) / (segments.length + 0.5);
      const wave = Math.sin(t * 4 + i * 0.7) * 0.35;
      m.position.set(0, 0, 0).addScaledVector(_w, (1 - k) ** 2).addScaledVector(_a, 2 * k * (1 - k)).addScaledVector(_b, k * k);
      m.position.y += wave;
      // Line each ring up with the curve
      _v.copy(_a).sub(_w).multiplyScalar(1 - k).addScaledVector(_s.copy(_b).sub(_a), k).normalize();
      m.quaternion.setFromUnitVectors(UP, _v);
    });
  }

  /** Red rings first, then whatever comes down on them. */
  _syncStrikes({ shots, kind, s: vs, u: vu }) {
    const marks = shots.filter((k) => k.kind === 'mark');
    this._fill(this.warnRing, marks, (m, i, k) => this._put(m, i, k.s, k.u, 0.12, 0, 3.4 - k.t * 1.3));
    this._fill(this.strikes, shots, (m, i, k) => {
      const flying = k.kind === 'mark';
      const t = flying ? k.t : 1;
      if (kind === 'drone') {
        const on = !flying && k.life > -0.3;
        this._put(m, i, k.s, k.u, 0, 0, on ? _s.set(1 + Math.random() * 0.8, 1, 1 + Math.random()) : 0);
      } else if (kind === 'hammer') {
        const drop = clamp((t - 0.72) / 0.28, 0, 1) ** 2;
        const lift = flying ? lerp(17, 0, drop) : Math.max(0, -k.life) * 20;
        this._put(m, i, k.s, k.u, lift, 0, 0.9 * Math.min(1, t * 5));
      } else {
        // Thrown from the villain in an arc
        const from = lerp(this.track.delta(k.s, vs), 0, t);
        const h = flying ? 5 * (1 - t) + 26 * t * (1 - t) : 0;
        const size = k.kind === 'patch' ? clamp(k.life * 2, 0, 1) : kind === 'spider' ? 0.35 + t * 0.65 : 1;
        this._put(m, i, k.s + from, lerp(vu, k.u, t), h + (kind === 'spider' ? 0.1 : 0), flying ? this.time * 6 : k.id, size, flying ? this.time * 7 : 0);
      }
    });
  }

  /** Hops along on its feet, squashing as it lands and as it fires. */
  _syncToaster(villain, dizzy, tilt) {
    const { group, body, slices } = this.villain;
    const hop = dizzy || villain.h > 0 ? 0 : Math.abs(Math.sin(this.time * 7));
    _e.set(-tilt, dizzy ? Math.sin(this.time * 9) * 0.7 : villain.v * 0.004 * Math.sin(this.time * 7), dizzy ? Math.sin(this.time * 11) * 0.16 : 0, 'YXZ');
    group.quaternion.multiply(_r.setFromEuler(_e));
    const squash = 1 - (hop < 0.25 ? (0.25 - hop) * 0.5 : 0) + villain.pop * 0.14;
    body.position.y = hop * 1.3;
    body.scale.set(2 - squash, squash, 2 - squash);
    const ready = clamp(1 - villain.pop * 1.6, 0, 1);
    slices.forEach((m) => { m.position.y = 3.6 + ready * 1.5; m.visible = !dizzy; });
  }

  _syncToast({ shots }) {
    this._fill(this.toast, shots, (m, i, k) => {
      if (k.kind === 'lob') this._put(m, i, k.s, k.u, k.h, k.id, 1.25, this.time * 9 + k.id);
      else if (k.kind === 'skid') this._put(m, i, k.s, k.u, 0.35, this.time * 5 + k.id, 1.15);
      else this._put(m, i, k.s, k.u, 0.3, k.id, k.life < 0.5 ? k.life * 2.5 : 1.25);
    });
    this._fill(this.warnRing, shots.filter((k) => k.kind === 'lob'), (m, i, k) => this._put(m, i, k.to, k.u1, 0.1, 0, 3.4 - k.t * 1.1));
  }

  _syncMotes() {
    const { position } = this.motes.geometry.attributes;
    const c = this.camera.position;
    const box = [70, 34, 70];
    for (let i = 0; i < position.count; i++) {
      for (let k = 0; k < 3; k++) {
        const size = box[k];
        const at = this.moteBase[i * 3 + k] * size + this.time * this.moteWind[k] * (0.7 + this.moteBase[i * 3] * 0.6) + (k === 1 ? Math.sin(this.time + i) * 0.4 : 0);
        const centre = c.getComponent(k);
        position.array[i * 3 + k] = centre + ((((at - centre + size / 2) % size) + size) % size) - size / 2;
      }
      // Nothing right in front of the lens
      const [x, y, z] = [position.array[i * 3] - c.x, position.array[i * 3 + 1] - c.y, position.array[i * 3 + 2] - c.z];
      if (x * x + y * y + z * z < 16) position.array[i * 3 + 1] = -99;
    }
    position.needsUpdate = true;
  }

  /** phase: 'menu' or 'race'. intro: see ChaseCamera.update. */
  update(dt, phase, intro = 0) {
    this.time += dt;
    const { player, villain } = this.race;
    this.hidePlayer = phase === 'race' && this.chase.mode === 'cockpit' && !player.out && intro <= 0 && !player.finished;
    this.cabin.visible = this.hidePlayer;
    this.wheel.rotation.set(-0.45, 0, -player.steer * 1.3, 'XYZ');
    this._syncCars(dt);
    this._syncItems();
    this._syncVillain(dt);
    for (const { mesh, body } of this.loose) {
      mesh.position.copy(body.interpolatedPosition);
      mesh.quaternion.copy(body.interpolatedQuaternion);
    }
    for (const { prop, group } of this.movers) this.track.point(prop.s, prop.u, 0, group.position);
    this.animate?.(this.time);
    this.padMap.offset.y = -((this.time * 1.6) % 1);
    for (const pad of this.pads) {
      pad.flash = Math.max(0, pad.flash - dt * 2.2);
      pad.glow.material.opacity = 0.45 + Math.sin(this.time * 5) * 0.12 + pad.flash * 0.5;
      pad.arrows.material.color.setRGB(1 + pad.flash, 0.5 + pad.flash * 0.5, 0.9 + pad.flash * 0.6);
    }

    if (phase === 'menu') this.chase.orbit(dt, this.cars[0].group.position);
    else {
      const near = villain.chasing ? this.track.delta(villain.s, player.s) : 99;
      this.chase.update(dt, player, clamp(1.35 - near / 22, 0, 1), intro);
    }
    this.cutaway.update(this.camera, phase === 'menu' || this.hidePlayer ? null : player.route.point(player.s, player.u, player.h + 0.6, _w));
    this._syncMotes();

    // Keep the shadow window over the player, moving in whole steps so edges do not shimmer.
    const at = player.route.point(player.s + (phase === 'menu' ? 0 : 14), 0, 0, _w);
    const step = 2;
    this.sun.target.position.set(Math.round(at.x / step) * step, Math.round(at.y / step) * step, Math.round(at.z / step) * step);
    this.sun.position.copy(this.sun.target.position).add(this.sunOffset);
  }
}

/** A turntable for looking at cars. */
export class GarageView {
  constructor(environment) {
    const scene = new THREE.Scene();
    scene.background = canvasTexture(64, 256, (c, w, h) => {
      const g = c.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#2b3f63');
      g.addColorStop(0.62, '#5d86a8');
      g.addColorStop(0.63, '#2a3550');
      g.addColorStop(1, '#161c2e');
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
    });
    scene.environment = environment;
    scene.environmentIntensity = 0.5;
    this.scene = scene;
    this.camera = new THREE.PerspectiveCamera(34, 1, 0.1, 60);
    this.materials = { ...carMaterials(), gloss: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, envMapIntensity: 1.4 }) };
    scene.add(new THREE.HemisphereLight(0xdfeaff, 0x39405a, 1.2));
    const key = new THREE.DirectionalLight(0xfff2dc, 3.2);
    key.position.set(4, 7, -3);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4 });
    key.shadow.normalBias = 0.03;
    scene.add(key);
    const b = new Batch(1000);
    b.add('gloss', cyl(2.5, 2.7, 0.3, 56), 0x39496e, place([0, -0.15, 0]));
    b.add('gloss', new THREE.TorusGeometry(2.52, 0.06, 8, 64), 0xffc21a, place([0, 0, 0], [Math.PI / 2, 0, 0]));
    this.table = new THREE.Group();
    b.build(this.table, this.materials, { receive: true });
    scene.add(this.table);
    this.time = 0;
  }

  show(look) {
    const key = JSON.stringify(look);
    if (this.key === key) return;
    this.key = key;
    if (this.car) disposeCar(this.car);
    this.car = buildCar(look, '7', this.materials);
    this.car.group.position.y = 0.42;
    this.table.add(this.car.group);
    this.pop = 1;
  }

  update(dt) {
    this.time += dt;
    this.pop = Math.max(0, (this.pop || 0) - dt * 3);
    this.table.rotation.y = 0.75 + this.time * 0.35;
    if (this.car) {
      this.car.group.scale.setScalar(1 - this.pop * this.pop * 0.25);
      if (this.car.propeller) this.car.propeller.rotation.y += dt * 9;
    }
    // Wide screens show the car on the left, beside the panel; tall ones above it.
    const { camera } = this;
    const wide = camera.aspect > 1.05;
    const dist = wide ? 9.2 : 9.6 / Math.min(1, camera.aspect * 1.15);
    camera.position.set(0, 2.5, -dist);
    camera.lookAt(0, 0.45, 0);
    const { width, height } = { width: 1000 * camera.aspect, height: 1000 };
    if (wide) camera.setViewOffset(width, height, width * 0.23, 0, width, height);
    else camera.setViewOffset(width, height, 0, height * 0.29, width, height);
  }
}
