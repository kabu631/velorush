import * as THREE from 'three';
import { Batch, box, canvasTexture, cyl, place, seeded, soft } from './models.js';

const std = (o) => new THREE.MeshStandardMaterial(o);

/** Is there room for something of radius r at (x, z)? */
function room(track, x, z, r) {
  for (const route of [track, ...track.branches]) {
    for (let i = 0; i < route.count; i += 3) if (Math.hypot(route.pos[i].x - x, route.pos[i].z - z) < r + 7) return false;
  }
  return true;
}

/** False where cars may be high in the air: over a gap and well past it. */
const grounded = (track, s) => track.gaps.every((g) => { const d = track.delta(g.from, s); return d < -20 || d > 120; });

/** The first clear stretch from `s` on where no other piece of road comes within r. Null if there is none. */
function alone(track, s, r) {
  for (let d = 0; d < track.length; d += 6) {
    const at = track.point(s + d, 0, 0).clone();
    const near = (route, own) => route.pos.some((p, i) => Math.hypot(p.x - at.x, p.z - at.z) < r
      && !(own && Math.abs(track.delta(s + d, (i / route.count) * route.length)) < r * 1.4));
    if (track.isClear(s + d, 14) && grounded(track, s + d) && !near(track, true) && !track.branches.some((b) => near(b))) return s + d;
  }
  return null;
}

/** Scatters n things in a ring-shaped area, keeping clear of the track and each other. */
function scatter(track, rnd, n, [x0, x1, z0, z1], size, visit) {
  const placed = [];
  for (let tries = 0; tries < n * 14 && placed.length < n; tries++) {
    const x = x0 + rnd() * (x1 - x0);
    const z = z0 + rnd() * (z1 - z0);
    const r = size(rnd);
    if (placed.some((p) => Math.hypot(p.x - x, p.z - z) < p.r + r) || !room(track, x, z, r)) continue;
    placed.push({ x, z, r });
    visit(x, z, r, placed.length);
  }
}

function ground(scene, material, size = 1300) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2), material);
  mesh.receiveShadow = true;
  scene.add(mesh);
}

function skyDome(scene, stops, paint) {
  const map = canvasTexture(512, 256, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h);
    stops.forEach(([t, color]) => g.addColorStop(t, color));
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    paint?.(c, w, h);
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(620, 32, 18), new THREE.MeshBasicMaterial({ map, side: THREE.BackSide, fog: false, depthWrite: false, toneMapped: false }));
  mesh.renderOrder = -1;
  scene.add(mesh);
}

/** Speckled ground texture. */
function speckle(base, spots, n, repeat, size = 512) {
  const map = canvasTexture(size, size, (c, w, h) => {
    const rnd = seeded(91);
    c.fillStyle = base;
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < n; i++) {
      c.fillStyle = spots[i % spots.length];
      c.globalAlpha = 0.18 + rnd() * 0.3;
      c.beginPath();
      c.ellipse(rnd() * w, rnd() * h, 4 + rnd() * 26, 3 + rnd() * 14, rnd() * 3, 0, 7);
      c.fill();
    }
    c.globalAlpha = 1;
  }, { repeat: true });
  map.repeat.set(repeat, repeat);
  return map;
}

function crateTexture(face, edge) {
  return canvasTexture(128, 128, (c, w, h) => {
    c.fillStyle = face;
    c.fillRect(0, 0, w, h);
    c.strokeStyle = edge;
    c.lineWidth = 14;
    c.strokeRect(7, 7, w - 14, h - 14);
    c.beginPath(); c.moveTo(10, 10); c.lineTo(w - 10, h - 10); c.stroke();
  });
}
const glowTile = (a, b) => canvasTexture(64, 64, (c, w, h) => {
  c.fillStyle = a; c.fillRect(0, 0, w, h);
  c.strokeStyle = b; c.lineWidth = 9; c.strokeRect(5, 5, w - 10, h - 10);
});

// ---------------------------------------------------------------------------
// Jungle
// ---------------------------------------------------------------------------

function jungleMaterials() {
  const water = canvasTexture(128, 256, (c, w, h) => {
    const rnd = seeded(5);
    c.fillStyle = '#7fd0dc';
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) {
      c.fillStyle = i % 3 ? 'rgba(255,255,255,.55)' : 'rgba(40,130,160,.35)';
      const x = rnd() * w;
      const y = rnd() * h;
      for (const dy of [0, -h]) c.fillRect(x, y + dy, 2 + rnd() * 5, 30 + rnd() * 90);
    }
  }, { repeat: true });
  return {
    ground: std({ map: speckle('#3f6b2c', ['#2f5722', '#5d8a35', '#6b5a2c', '#284a22'], 420, 14), roughness: 1 }),
    fall: new THREE.MeshBasicMaterial({ map: water, transparent: true, opacity: 0.9, side: THREE.DoubleSide }),
    river: std({ color: 0x3fa3ac, roughness: 0.12, transparent: true, opacity: 0.86, envMapIntensity: 1.6 }),
    crates: std({ map: crateTexture('#c08a4c', '#7a4a20'), roughness: 0.8 }),
    planks: std({ color: 0xb5793a, roughness: 0.8 }),
  };
}

function tree(b, rnd, x, z, r) {
  const h = 34 + rnd() * 34;
  const lean = (rnd() - 0.5) * 0.1;
  b.add('matte', cyl(1.3, 2.6, h, 9), 0x6d4a2a, place([x, h / 2, z], [lean, 0, lean]));
  for (let i = 0; i < 4; i++) b.add('matte', new THREE.ConeGeometry(1.4, 7, 5), 0x5d3f24, place([x + Math.cos(i * 1.6) * 2.4, 2.4, z + Math.sin(i * 1.6) * 2.4], [0, 0, 0]));
  const greens = [0x3f8a3a, 0x58a544, 0x2f7040, 0x74b04a];
  for (let i = 0; i < 5; i++) {
    const a = i * 1.26 + rnd();
    const out = i ? r * 0.5 : 0;
    const s = r * (i ? 0.55 : 0.75);
    b.add('matte', new THREE.IcosahedronGeometry(1, 1), greens[Math.floor(rnd() * 4)], place([x + Math.cos(a) * out, h + (i ? rnd() * 5 - 3 : 4), z + Math.sin(a) * out], [0, a, 0], [s, s * 0.62, s]));
  }
}

function fern(b, rnd, x, z, k) {
  const greens = [0x4f9a3c, 0x3b7f38, 0x79b648];
  for (let i = 0; i < 8; i++) {
    b.add('matte', new THREE.SphereGeometry(1, 7, 5), greens[i % 3],
      place([0, 4.5 * k, 0], [0, 0, 0], [1.2 * k, 4.8 * k, 0.24 * k]), place([x, 0, z], [0.55 + rnd() * 0.5, i * 0.785 + rnd() * 0.3, 0]));
  }
}

function buildJungle(scene, materials, track) {
  const rnd = seeded(31);
  const b = new Batch(140);
  const small = new Batch(140);
  skyDome(scene, [[0, '#4fa9c9'], [0.36, '#a5dcd4'], [0.5, '#e8f3c4'], [1, '#6d9a5a']]);
  ground(scene, materials.ground);

  // River, with a waterfall at each end of it
  const river = new THREE.Mesh(new THREE.PlaneGeometry(26, 330).rotateX(-Math.PI / 2), materials.river);
  river.position.set(-24, 0.3, -2);
  river.rotation.y = 0.12;
  scene.add(river);
  const cliff = (cx, cz, w, depth, h, yaw) => {
    const m = place([cx, 0, cz], [0, yaw, 0]);
    for (let i = 0; i < 26; i++) {
      const x = ((i % 9) / 8 - 0.5) * w;
      const level = Math.floor(i / 9);
      if (Math.abs(x) < 10 && level > 0) continue;
      const s = 13 + rnd() * 9;
      b.add('matte', new THREE.DodecahedronGeometry(1, 0), [0x75806c, 0x667260, 0x8a9478][i % 3],
        place([x, h * (0.16 + level * 0.33), -depth * 0.2 - rnd() * 8], [rnd(), rnd() * 3, 0], [s, h * 0.24, s]), m);
      if (level === 2) b.add('matte', new THREE.IcosahedronGeometry(1, 1), 0x4c9040, place([x, h * 0.98, -depth * 0.2], [0, rnd(), 0], [s * 1.05, 5, s]), m);
    }
    b.add('matte', box(24, h * 0.96, 10), 0x5b6656, place([0, h * 0.48, -depth * 0.3 - 6]), m);
    const fall = new THREE.Mesh(new THREE.PlaneGeometry(19, h), materials.fall);
    fall.applyMatrix4(m.clone().multiply(place([0, h / 2, 1])));
    scene.add(fall);
    for (let i = 0; i < 7; i++) small.add('matte', new THREE.SphereGeometry(1, 10, 8), 0xf0fbfa, place([(i - 3) * 3.4, 0.6, 3 + rnd() * 3], [0, 0, 0], [3.4, 1.6, 2.6]), m);
  };
  cliff(-6, -150, 150, 40, 78, 0);
  cliff(-44, 158, 130, 40, 62, Math.PI);

  // Temple
  const stone = [0x9aa088, 0x8a9079, 0xa9ae95];
  for (let i = 0; i < 5; i++) b.add('matte', soft(38 - i * 7, 3.4, 32 - i * 6, 0.4, 1), stone[i % 3], place([10, 1.7 + i * 3.4, 16]));
  b.add('matte', soft(8, 5, 6, 0.4, 1), stone[1], place([10, 19, 16]));
  b.add('matte', box(3, 3.4, 0.4), 0x20261c, place([10, 18.4, 19.1]));
  for (let i = 0; i < 9; i++) b.add('matte', box(7, 1.9, 1.7), stone[i % 3], place([10, 1 + i * 1.8, 33.6 - i * 1.65]));
  for (const x of [-12, 32]) {
    b.add('matte', soft(4, 11, 4, 0.5, 1), stone[0], place([x, 5.5, 37]));
    b.add('lamp', new THREE.SphereGeometry(1.1, 10, 8), 0xffb23a, place([x, 12, 37]));
  }

  scatter(track, rnd, 78, [-215, 245, -200, 210], () => 9 + rnd() * 6, (x, z, r) => { if (Math.hypot(x - 10, z - 16) > 34 + r) tree(b, rnd, x, z, r); });
  scatter(track, rnd, 90, [-170, 200, -140, 140], () => 1, (x, z) => { if (Math.hypot(x - 10, z - 16) > 30) fern(small, rnd, x, z, 0.8 + rnd() * 0.8); });
  // Great branches reaching right over the road
  for (const t of [0.13, 0.4, 0.55, 0.86]) {
    let s = t * track.length;
    while (!track.isClear(s, 30) || !grounded(track, s)) s += 6;
    const at = track.point(s, 0, 0);
    if (at.y > 60) continue;
    const m = new THREE.Matrix4().compose(at.clone(), track.orientation(s).clone(), new THREE.Vector3(1, 1, 1));
    b.add('matte', cyl(1.1, 1.9, 44, 9), 0x6d4a2a, place([4, 13, 0], [0, 0.2, Math.PI / 2 - 0.1]), m);
    for (let i = 0; i < 9; i++) small.add('matte', new THREE.IcosahedronGeometry(1, 1), [0x3f8a3a, 0x58a544, 0x74b04a][i % 3], place([-17 + i * 4.6, 15.5 + rnd() * 2, (rnd() - 0.5) * 7], [rnd(), 0, 0], [4.4, 1.9, 3.6]), m);
    for (let i = 0; i < 5; i++) small.add('matte', cyl(0.13, 0.13, 4 + rnd() * 3, 5), 0x4d8a3a, place([-12 + i * 6, 10.4, (rnd() - 0.5) * 3]), m);
  }
  b.build(scene, materials, { cast: true, receive: true });
  small.build(scene, materials, { receive: true });
  return (time) => { materials.fall.map.offset.y = (time * 0.7) % 1; };
}

// ---------------------------------------------------------------------------
// Desert
// ---------------------------------------------------------------------------

function desertMaterials() {
  const dunes = canvasTexture(512, 512, (c, w, h) => {
    c.fillStyle = '#e39a55';
    c.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 16) {
      c.strokeStyle = y % 32 ? 'rgba(255,222,160,.35)' : 'rgba(150,72,30,.22)';
      c.lineWidth = 6;
      c.beginPath();
      for (let x = 0; x <= w; x += 8) c[x ? 'lineTo' : 'moveTo'](x, y + Math.sin((x / w) * Math.PI * 4 + y) * 7);
      c.stroke();
    }
  }, { repeat: true });
  dunes.repeat.set(16, 16);
  return {
    ground: std({ map: dunes, roughness: 1 }),
    crates: std({ map: crateTexture('#d9a05c', '#8c4a22'), roughness: 0.8 }),
    planks: std({ color: 0x2a9d9a, roughness: 0.7 }),
  };
}

const STRATA = [0xb4552b, 0xd2733a, 0xa84a26, 0xe08a4c, 0xc2622f];

function mesa(b, rnd, x, z, r, h) {
  const layers = 5;
  const turn = rnd() * 3;
  for (let i = 0; i < layers; i++) {
    const w = r * (1 - i * 0.075) * (i % 2 ? 0.94 : 1);
    b.add('matte', cyl(w * 0.96, w, h / layers + 0.2, 9), STRATA[(i + Math.floor(rnd() * 2)) % 5], place([x, (h / layers) * (i + 0.5), z], [0, turn + i * 0.12, 0], [1, 1, 0.8 + rnd() * 0.1]));
  }
  for (let i = 0; i < 4; i++) b.add('matte', new THREE.DodecahedronGeometry(r * 0.2, 0), STRATA[i], place([x + Math.cos(i * 1.7 + turn) * r * 1.05, r * 0.08, z + Math.sin(i * 1.7 + turn) * r * 0.9], [i, i, 0]));
}

function buildDesert(scene, materials, track) {
  const rnd = seeded(47);
  const b = new Batch(140);
  skyDome(scene, [[0, '#c9643a'], [0.3, '#ee9a55'], [0.5, '#ffdf9e'], [1, '#d58a4c']], (c, w, h) => {
    const g = c.createRadialGradient(w * 0.2, h * 0.38, 4, w * 0.2, h * 0.38, 60);
    g.addColorStop(0, 'rgba(255,250,225,1)');
    g.addColorStop(0.25, 'rgba(255,240,190,.8)');
    g.addColorStop(1, 'rgba(255,220,150,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
  });
  ground(scene, materials.ground);
  // Canyon walls all round, mesas inside
  for (let i = 0; i < 30; i++) {
    const a = (i / 30) * Math.PI * 2;
    const far = 208 + rnd() * 50;
    mesa(b, rnd, 8 + Math.cos(a) * far * 1.08, Math.sin(a) * far, 26 + rnd() * 18, 50 + rnd() * 62);
  }
  scatter(track, rnd, 20, [-150, 170, -150, 150], () => 9 + rnd() * 10, (x, z, r) => mesa(b, rnd, x, z, r, 16 + rnd() * 30));
  scatter(track, rnd, 46, [-170, 185, -160, 160], () => 2, (x, z) => addCactus(b, 1.1 + rnd() * 1.4, place([x, 0, z], [0, rnd() * 3, 0])));
  scatter(track, rnd, 40, [-170, 185, -160, 160], () => 2.5, (x, z) => b.add('matte', new THREE.DodecahedronGeometry(1.5 + rnd() * 2.6, 0), STRATA[Math.floor(rnd() * 5)], place([x, 0.8, z], [rnd(), rnd(), 0], [1.2, 0.8, 1])));
  // Rock arches over the road
  for (const t of [0.2, 0.45, 0.72]) {
    const s = alone(track, t * track.length, 25);
    if (s === null) continue;
    const at = track.point(s, 0, 0).clone();
    const m = place([at.x, 0, at.z], [0, Math.atan2(-track.forward(s).x, -track.forward(s).z), 0]);
    const R = 15;
    for (let i = 0; i <= 12; i++) {
      const a = (i / 12) * Math.PI;
      b.add('matte', new THREE.DodecahedronGeometry(4.4, 0), STRATA[i % 5], place([Math.cos(a) * R, at.y - 1 + Math.sin(a) * R, 0], [i, i * 0.7, 0], [1, 1, 1.2]), m);
    }
    for (const x of [-R, R]) b.add('matte', cyl(4, 6, at.y, 8), STRATA[0], place([x, at.y / 2 - 0.5, 0]), m);
  }
  b.build(scene, materials, { cast: true, receive: true });
}

// ---------------------------------------------------------------------------
// Neon City
// ---------------------------------------------------------------------------

function neonMaterials() {
  const windows = canvasTexture(256, 256, (c, w, h) => {
    const rnd = seeded(8);
    c.fillStyle = '#0d1024';
    c.fillRect(0, 0, w, h);
    const lit = ['#ffd98a', '#8fe9ff', '#ff8fd8', '#fff3d0'];
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const on = rnd() < 0.42;
      c.fillStyle = on ? lit[Math.floor(rnd() * 4)] : '#1a1f3c';
      c.globalAlpha = on ? 0.5 + rnd() * 0.5 : 1;
      c.fillRect(x * 16 + 4, y * 16 + 4, 8, 9);
      c.globalAlpha = 1;
    }
  }, { repeat: true });
  const grid = canvasTexture(256, 256, (c, w, h) => {
    c.fillStyle = '#0a0c1c';
    c.fillRect(0, 0, w, h);
    c.strokeStyle = '#2a4b8a';
    c.lineWidth = 3;
    c.strokeRect(0, 0, w, h);
    c.strokeStyle = 'rgba(255,47,179,.35)';
    c.beginPath(); c.moveTo(w / 2, 0); c.lineTo(w / 2, h); c.moveTo(0, h / 2); c.lineTo(w, h / 2); c.stroke();
  }, { repeat: true });
  grid.repeat.set(44, 44);
  return {
    ground: std({ map: grid, emissiveMap: grid, emissive: 0xffffff, emissiveIntensity: 0.7, roughness: 0.35, metalness: 0.4 }),
    tower: std({ map: windows, emissiveMap: windows, emissive: 0xffffff, emissiveIntensity: 0.9, roughness: 0.4, metalness: 0.3 }),
    cubes: std({ map: glowTile('#15183a', '#12d8f2'), emissiveMap: glowTile('#000', '#12d8f2'), emissive: 0xffffff, emissiveIntensity: 0.9, roughness: 0.3 }),
    panels: std({ map: glowTile('#2a0f2a', '#ff2fb3'), emissiveMap: glowTile('#000', '#ff2fb3'), emissive: 0xffffff, emissiveIntensity: 0.9, roughness: 0.3 }),
  };
}

const ADS = [['VELORUSH', '#ff2fb3', '#fff'], ['ZOOM COLA', '#12d8f2', '#fff'], ['TOY-O-RAMA', '#ffd32e', '#fff'], ['WHEELS 4 U', '#7cff6b', '#fff'], ['GO FASTER', '#ff6b3c', '#fff']];

function buildNeon(scene, materials, track) {
  const rnd = seeded(64);
  const b = new Batch(180);
  skyDome(scene, [[0, '#080a1e'], [0.36, '#1c1746'], [0.5, '#6a2a80'], [1, '#0a0c1c']], (c, w, h) => {
    for (let i = 0; i < 240; i++) {
      c.fillStyle = `rgba(255,255,255,${0.2 + rnd() * 0.7})`;
      c.fillRect(rnd() * w, rnd() * h * 0.42, 1, 1);
    }
  });
  ground(scene, materials.ground);
  const edges = [0x12d8f2, 0xff2fb3, 0xffd32e, 0x8b5cff];
  const tower = (x, z, r, h) => {
    const w = r * 1.3;
    const d = r * (1 + rnd() * 0.3);
    const geo = box(w, h, d);
    const { uv } = geo.attributes;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.max(1, Math.round(w / 16)), uv.getY(i) * Math.max(1, Math.round(h / 24)));
    b.add('tower', geo, 0xffffff, place([x, h / 2, z]));
    b.add('gloss', box(w + 0.6, 1.4, d + 0.6), 0x151936, place([x, h + 0.7, z]));
    const glow = edges[Math.floor(rnd() * 4)];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add('lamp', box(0.45, h, 0.45), glow, place([x + (sx * w) / 2, h / 2, z + (sz * d) / 2]));
    b.add('lamp', box(w + 0.8, 0.5, 0.5), glow, place([x, h + 1.4, z + d / 2 + 0.2]));
    if (rnd() < 0.4) { b.add('gloss', cyl(0.3, 0.6, 14, 6), 0x3a4070, place([x, h + 7, z])); b.add('lamp', new THREE.SphereGeometry(0.8, 8, 6), 0xff3b22, place([x, h + 14, z])); }
  };
  scatter(track, rnd, 40, [-170, 170, -140, 130], () => 8 + rnd() * 8, (x, z, r) => tower(x, z, r, 14 + rnd() * 70));
  for (let i = 0; i < 54; i++) {
    const a = (i / 54) * Math.PI * 2;
    const far = 205 + rnd() * 150;
    tower(Math.cos(a) * far, Math.sin(a) * far * 0.9, 16 + rnd() * 12, 60 + rnd() * 130);
  }
  b.build(scene, materials);

  // Holograms, hanging in the air
  const signs = [];
  ADS.forEach(([text, color], i) => {
    const map = canvasTexture(512, 160, (c, w, h) => {
      c.fillStyle = color;
      c.globalAlpha = 0.16;
      c.fillRect(0, 0, w, h);
      c.globalAlpha = 1;
      c.strokeStyle = color;
      c.lineWidth = 8;
      c.strokeRect(8, 8, w - 16, h - 16);
      c.fillStyle = color;
      c.font = '900 78px "Trebuchet MS", "Segoe UI", sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(text, w / 2, h / 2 + 4);
      c.fillStyle = 'rgba(0,0,0,.35)';
      for (let y = 0; y < h; y += 6) c.fillRect(0, y, w, 2);
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(38, 12), new THREE.MeshBasicMaterial({ map, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false }));
    // Beyond the outside of a straight, facing the cars that come towards it.
    let s = ((i + 0.55) / ADS.length) * track.length;
    while (!track.isClear(s, 10)) s += 8;
    const p = track.point(s, 0, 0).clone();
    mesh.position.copy(p).add(new THREE.Vector3(0, 21, 0));
    mesh.rotation.y = Math.atan2(-track.forward(s).x, -track.forward(s).z);
    scene.add(mesh);
    signs.push({ mesh, y: mesh.position.y });
  });

  // Traffic in the streets below
  const lights = new THREE.InstancedMesh(box(2.4, 0.5, 0.7), new THREE.MeshBasicMaterial({ toneMapped: false }), 70);
  lights.frustumCulled = false;
  const cars = Array.from({ length: 70 }, (_, i) => ({ lane: Math.floor(rnd() * 14) * 29.5 - 192 + (i % 2 ? 3 : -3), at: rnd() * 500, v: (i % 2 ? 1 : -1) * (22 + rnd() * 16), across: i % 4 < 2 }));
  cars.forEach((c, i) => lights.setColorAt(i, new THREE.Color(i % 2 ? 0xff3b4a : 0xfff0c0)));
  scene.add(lights);
  const m = new THREE.Matrix4();
  const turn = new THREE.Matrix4().makeRotationY(Math.PI / 2);
  return (time) => {
    signs.forEach(({ mesh, y }, i) => {
      mesh.position.y = y + Math.sin(time * 0.8 + i) * 0.8;
      mesh.material.opacity = Math.sin(time * 13 + i * 9) > 0.96 ? 0.35 : 0.85 + Math.sin(time * 2 + i) * 0.12;
    });
    cars.forEach((c, i) => {
      const p = ((((c.at + time * c.v) % 500) + 500) % 500) - 250;
      m.identity();
      if (c.across) m.setPosition(p, 0.6, c.lane); else m.copy(turn).setPosition(c.lane, 0.6, p);
      lights.setMatrixAt(i, m);
    });
    lights.instanceMatrix.needsUpdate = true;
  };
}

// ---------------------------------------------------------------------------
// Stunt Arena
// ---------------------------------------------------------------------------

function arenaMaterials() {
  const crowd = canvasTexture(512, 256, (c, w, h) => {
    const rnd = seeded(3);
    const shirts = ['#e0392b', '#ffc21a', '#35a7d8', '#fff6e4', '#8a4fa3', '#5c9150', '#ff7a3d', '#e86f9a'];
    const skin = ['#f2c9a0', '#c98f5f', '#8a5a36', '#e3b083'];
    c.fillStyle = '#2a2145';
    c.fillRect(0, 0, w, h);
    for (let row = 0; row < 16; row++) for (let x = 0; x < 43; x++) {
      if (rnd() < 0.1) continue;
      const px = x * 12 + (row % 2) * 6;
      c.fillStyle = shirts[Math.floor(rnd() * 8)];
      c.fillRect(px, row * 16 + 6, 9, 9);
      c.fillStyle = skin[Math.floor(rnd() * 4)];
      c.beginPath(); c.arc(px + 4.5, row * 16 + 4, 3.6, 0, 7); c.fill();
    }
  }, { repeat: true });
  crowd.repeat.set(26, 2);
  const floor = canvasTexture(256, 256, (c, w, h) => {
    c.fillStyle = '#3d9a5c';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#358a52';
    c.fillRect(0, 0, w / 2, h / 2);
    c.fillRect(w / 2, h / 2, w / 2, h / 2);
  }, { repeat: true });
  floor.repeat.set(30, 30);
  return {
    ground: std({ map: floor, roughness: 0.95 }),
    crowd: std({ map: crowd, roughness: 1, emissive: 0xffffff, emissiveMap: crowd, emissiveIntensity: 0.25, side: THREE.DoubleSide }),
    cubes: std({ map: crateTexture('#ff3a5e', '#ffc21a'), roughness: 0.45 }),
    panels: std({ map: crateTexture('#ffc21a', '#5a1fb8'), roughness: 0.45 }),
  };
}

function buildArena(scene, materials, track) {
  const rnd = seeded(12);
  const b = new Batch(200);
  skyDome(scene, [[0, '#23306e'], [0.32, '#6a58b0'], [0.5, '#ffb38a'], [1, '#4a3a7a']]);
  ground(scene, materials.ground);
  const at = (a, r) => [32 + Math.cos(a) * r * 1.16, 12 + Math.sin(a) * r * 0.98];
  // The bowl: two tiers of crowd with walls between
  const lathe = (points, material, seg = 72) => {
    const mesh = new THREE.Mesh(new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), seg), material);
    mesh.scale.set(1.16, 1, 0.98);
    mesh.position.set(32, 0, 12);
    mesh.receiveShadow = true;
    scene.add(mesh);
  };
  lathe([[178, 9], [222, 34]], materials.crowd);
  lathe([[226, 42], [272, 78]], materials.crowd);
  const wall = (c) => std({ color: c, roughness: 0.6, side: THREE.DoubleSide });
  lathe([[177, 0], [177, 9.4], [178, 9.4]], wall(0x5a1fb8));
  lathe([[222, 34], [224, 35], [224, 42], [226, 42]], wall(0xffc21a));
  lathe([[272, 78], [276, 80], [276, 0]], wall(0x3a1478));
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * Math.PI * 2;
    const [x, z] = at(a, 176);
    b.add('gloss', soft(20, 5, 0.6, 0.2, 1), [0xff3a5e, 0xffc21a, 0x35d3f0, 0xfff6e4][i % 4], place([x, 4.6, z], [0, -a + Math.PI / 2, 0]));
    const [fx, fz] = at(a, 275);
    b.add('gloss', cyl(0.4, 0.4, 16, 6), 0xe8e4f4, place([fx, 88, fz]));
    b.add('fabric', box(9, 5, 0.3), [0xff3a5e, 0xffc21a, 0x35d3f0][i % 3], place([fx, 93, fz], [0, -a + Math.PI / 2, 0.06]));
  }
  // Floodlights and the big screens
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.4;
    const [x, z] = at(a, 250);
    const m = place([x, 0, z], [0, -a - Math.PI / 2, 0]);
    b.add('gloss', cyl(1.6, 2.6, 130, 10), 0x8f88b0, place([0, 65, 0]), m);
    b.add('gloss', soft(28, 14, 3, 0.6, 1), 0x2a2145, place([0, 132, 0], [0.4, 0, 0]), m);
    for (let k = 0; k < 10; k++) b.add('lamp', cyl(2.1, 2.1, 0.6, 14), 0xfffbe6, place([-10 + (k % 5) * 5, 135 - Math.floor(k / 5) * 6, 2 - Math.floor(k / 5) * 2.4], [Math.PI / 2 + 0.4, 0, 0]), m);
  }
  const screens = [0, Math.PI / 2, Math.PI, -Math.PI / 2].map((a, i) => {
    const map = canvasTexture(512, 256, (c, w, h) => {
      const g = c.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, '#ff3a5e');
      g.addColorStop(1, '#5a1fb8');
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#ffc21a';
      c.font = '900 92px "Trebuchet MS", "Segoe UI", sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(['STUNT', 'ARENA', 'GO GO GO', 'VELORUSH'][i], w / 2, h / 2);
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(64, 32), new THREE.MeshBasicMaterial({ map, toneMapped: false }));
    const [x, z] = at(a, 224);
    mesh.position.set(x, 62, z);
    mesh.lookAt(32, 40, 12);
    scene.add(mesh);
    return mesh;
  });
  // Soft-play clutter on the field
  scatter(track, rnd, 34, [-130, 190, -115, 130], () => 4 + rnd() * 4, (x, z, r, i) => {
    const color = [0xff3a5e, 0xffc21a, 0x35d3f0, 0xfff6e4, 0x5a1fb8][i % 5];
    if (i % 3 === 0) b.add('gloss', new THREE.TorusGeometry(r * 0.8, r * 0.28, 10, 26), color, place([x, r * 0.28, z], [Math.PI / 2, 0, 0]));
    else if (i % 3 === 1) b.add('gloss', new THREE.ConeGeometry(r * 0.7, r * 2, 18), color, place([x, r, z]));
    else b.add('gloss', new THREE.SphereGeometry(r * 0.8, 18, 14), color, place([x, r * 0.8, z]));
  });
  b.build(scene, materials, { receive: true });

  const blimp = new THREE.Group();
  const bb = new Batch(1000);
  bb.add('gloss', new THREE.SphereGeometry(1, 28, 18), 0xffc21a, place([0, 0, 0], [0, 0, 0], [24, 8.5, 8.5]));
  bb.add('gloss', new THREE.SphereGeometry(1, 28, 18), 0xff3a5e, place([0, 0, 0], [0, 0, 0], [24.2, 3, 8.7]));
  for (const r of [0, 1, 2, 3]) bb.add('gloss', box(7, 6, 0.6), 0x5a1fb8, place([-20, 6, 0]), place([0, 0, 0], [(r * Math.PI) / 2, 0, 0]));
  bb.add('matte', soft(9, 3, 4, 0.8, 1), 0x2a2145, place([0, -9, 0]));
  bb.build(blimp, materials);
  scene.add(blimp);
  return (time) => {
    const a = time * 0.05;
    blimp.position.set(32 + Math.cos(a) * 120, 118 + Math.sin(time * 0.4) * 2, 12 + Math.sin(a) * 100);
    blimp.rotation.y = -a - Math.PI / 2;
    // A wave goes round the stands
    materials.crowd.map.offset.y = Math.abs(Math.sin(time * 2.4)) * 0.012;
    screens.forEach((s, i) => { s.material.color.setScalar(0.85 + Math.sin(time * 3 + i) * 0.15); });
  };
}

// ---------------------------------------------------------------------------
// Obstacles from these worlds
// ---------------------------------------------------------------------------

export function addCactus(b, r, m) {
  const green = 0x4f8a4c;
  const arm = (geo, pos, rot) => b.add('matte', geo, green, place(pos, rot), m);
  arm(cyl(r * 0.62, r * 0.7, r * 3, 12), [0, r * 1.5, 0]);
  arm(new THREE.SphereGeometry(r * 0.62, 12, 8), [0, r * 3, 0]);
  for (const s of [-1, 1]) {
    const y = r * (s > 0 ? 1.7 : 1.3);
    arm(cyl(r * 0.3, r * 0.3, r * 0.8, 9), [s * r * 0.85, y, 0], [0, 0, Math.PI / 2]);
    arm(cyl(r * 0.3, r * 0.32, r * 1.1, 9), [s * r * 1.2, y + r * 0.5, 0]);
    arm(new THREE.SphereGeometry(r * 0.32, 10, 7), [s * r * 1.2, y, 0]);
    arm(new THREE.SphereGeometry(r * 0.3, 10, 7), [s * r * 1.2, y + r * 1.05, 0]);
  }
  b.add('matte', new THREE.SphereGeometry(r * 0.24, 8, 6), 0xff5a8a, place([0, r * 3.65, 0]), m);
}

export function addWorldProp(b, { kind, radius: r, color }, m) {
  if (kind === 'rock') {
    b.add('matte', new THREE.DodecahedronGeometry(r, 0), color, place([0, r * 0.7, 0], [0.4, 0.3, 0], [1, 1.05, 1]), m);
    b.add('matte', new THREE.DodecahedronGeometry(r * 0.5, 0), color, place([r * 0.8, r * 0.3, r * 0.5], [1, 0, 0.4]), m);
  } else if (kind === 'cactus') {
    addCactus(b, r * 0.8, m);
    b.add('gloss', cyl(r, r * 0.8, r * 0.8, 18), 0xc9643b, place([0, r * 0.4, 0]), m);
  } else if (kind === 'log') {
    b.add('matte', cyl(r * 0.85, r * 0.9, 3.2, 14), color, place([0, r * 0.8, 0], [0, 0, Math.PI / 2]), m);
    for (const s of [-1, 1]) b.add('matte', cyl(r * 0.66, r * 0.66, 0.06, 14), 0xd9a868, place([s * 1.62, r * 0.8, 0], [0, 0, Math.PI / 2]), m);
    b.add('matte', new THREE.IcosahedronGeometry(r * 0.4, 1), 0x58a544, place([0.6, r * 1.6, 0], [0, 0, 0], [1.4, 0.6, 1]), m);
  } else if (kind === 'idol') {
    b.add('matte', soft(r * 1.7, r * 2.5, r * 1.6, 0.25, 1), color, place([0, r * 1.25, 0]), m);
    b.add('matte', soft(r * 2, r * 0.4, r * 1.9, 0.15, 1), 0x7d8574, place([0, r * 2.6, 0]), m);
    for (const s of [-1, 1]) b.add('lamp', box(r * 0.42, r * 0.3, 0.1), 0xffb23a, place([s * r * 0.42, r * 1.75, r * 0.8]), m);
    b.add('matte', soft(r * 1.1, r * 0.3, 0.14, 0.05, 1), 0x2a2f22, place([0, r * 0.8, r * 0.82]), m);
    b.add('matte', soft(r * 0.3, r * 0.6, 0.4, 0.1, 1), color, place([0, r * 1.35, r * 0.85]), m);
  } else if (kind === 'barrel') {
    const profile = [[0, 0], [r * 0.8, 0], [r, r * 1.2], [r * 0.8, r * 2.4], [0, r * 2.4]].map(([x, y]) => new THREE.Vector2(x, y));
    b.add('gloss', new THREE.LatheGeometry(profile, 20), color, m);
    for (const y of [0.45, 1.2, 1.95]) b.add('gloss', new THREE.TorusGeometry(r * (y === 1.2 ? 1 : 0.9), 0.09, 6, 22), 0xfff6e4, place([0, r * y, 0], [Math.PI / 2, 0, 0]), m);
  } else {
    // Pylon: a fat glowing cone
    b.add('gloss', new THREE.ConeGeometry(r * 0.9, r * 2.7, 20), color, place([0, r * 1.35, 0]), m);
    b.add('gloss', soft(r * 2, 0.3, r * 2, 0.1, 1), 0x1c2140, place([0, 0.15, 0]), m);
    b.add('lamp', cyl(r * 0.56, r * 0.68, r * 0.36, 20), 0xffffff, place([0, r * 0.95, 0]), m);
    b.add('lamp', cyl(r * 0.28, r * 0.4, r * 0.36, 20), 0xffffff, place([0, r * 1.7, 0]), m);
  }
}

/**
 * sun: colour, strength and direction. hemi: sky and ground light.
 * motes: things drifting in the air: colour, size, how many, and wind.
 */
export const WORLDS = {
  jungle: {
    fog: 0xc4dcae, near: 90, far: 420, materials: jungleMaterials, build: buildJungle, wood: true,
    sun: [0xfff0c0, 3, [30, 80, 34]], hemi: [0xe6ffe0, 0x4d6b2c, 1.25], motes: { color: 0xfff6a0, size: 0.16, count: 260, wind: [0.8, 0.5, 0.4] },
  },
  desert: {
    fog: 0xf0b478, near: 70, far: 400, materials: desertMaterials, build: buildDesert,
    sun: [0xffd9a0, 3.3, [44, 70, 26]], hemi: [0xffe4bc, 0xb8683c, 1.2], motes: { color: 0xffdca8, size: 0.2, count: 520, wind: [26, 0.4, 9] },
  },
  neon: {
    fog: 0x2a1c52, near: 80, far: 460, materials: neonMaterials, build: buildNeon,
    sun: [0xb9c4ff, 1.7, [26, 80, 30]], hemi: [0x8fa4ff, 0x5a2a78, 1.5], motes: { color: 0x9fdcff, size: 0.1, count: 420, wind: [1, -30, 1] },
  },
  arena: {
    fog: 0x9a86c8, near: 160, far: 640, materials: arenaMaterials, build: buildArena,
    sun: [0xfff2dc, 2.9, [30, 80, 36]], hemi: [0xf0e6ff, 0x4a6a58, 1.35], motes: { color: 0xffc21a, size: 0.18, count: 200, wind: [1.5, -2.2, 1] },
  },
};
