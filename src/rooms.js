import * as THREE from 'three';
import {
  Batch, addBook, addLamp, addMug, addPicture, addPlant, addShelf, addSofa, addTeddy, addWindow, box, canvasTexture, cyl,
  place, seeded, soft, woodPlanks,
} from './models.js';
import { KITCHEN, LIVING_ROOM } from './tracks.js';
import { addWorldProp, WORLDS } from './worlds.js';

/** Floor, walls and ceiling with skirting and cornice. */
function shell(scene, b, materials, X, Z, H, trim) {
  const plane = (w, h, material, pos, rot) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
    mesh.position.set(...pos);
    mesh.rotation.set(...rot);
    mesh.receiveShadow = material === materials.floor;
    scene.add(mesh);
  };
  plane(X * 2, Z * 2, materials.floor, [0, 0, 0], [-Math.PI / 2, 0, 0]);
  plane(X * 2, Z * 2, materials.ceiling, [0, H, 0], [Math.PI / 2, 0, 0]);
  plane(X * 2, H, materials.wall, [0, H / 2, -Z], [0, 0, 0]);
  plane(X * 2, H, materials.wall, [0, H / 2, Z], [0, Math.PI, 0]);
  plane(Z * 2, H, materials.wall, [-X, H / 2, 0], [0, Math.PI / 2, 0]);
  plane(Z * 2, H, materials.wall, [X, H / 2, 0], [0, -Math.PI / 2, 0]);
  for (const s of [-1, 1]) {
    b.add('matte', box(X * 2, 7, 1.6), trim, place([0, 3.5, s * (Z - 0.8)]));
    b.add('matte', box(1.6, 7, Z * 2), trim, place([s * (X - 0.8), 3.5, 0]));
    b.add('matte', box(X * 2, 4, 3), trim, place([0, H - 2, s * (Z - 1.5)]));
    b.add('matte', box(3, 4, Z * 2), trim, place([s * (X - 1.5), H - 2, 0]));
  }
}

/** A textured, shadow-catching horizontal surface. */
function slab(scene, material, x, y, z, w, d) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), material);
  mesh.position.set(x, y, z);
  mesh.receiveShadow = true;
  scene.add(mesh);
}

const std = (o) => new THREE.MeshStandardMaterial(o);
const ceiling = () => std({ color: 0xfff0d6, roughness: 1, emissive: 0xf3d3a2, emissiveIntensity: 0.32 });

// ---------------------------------------------------------------------------
// Living room
// ---------------------------------------------------------------------------

function livingMaterials() {
  const floor = canvasTexture(512, 1024, (c, w, h) => woodPlanks(c, w, h, { planks: 5, base: [22, 45, 33], seed: 23, gapColor: 'rgba(30,14,6,.7)' }), { repeat: true });
  floor.repeat.set(6, 3);
  const wall = canvasTexture(128, 128, (c, w, h) => {
    c.fillStyle = '#e6bb80';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#dcab6c';
    c.fillRect(0, 0, w / 2, h);
    c.fillStyle = 'rgba(255,246,226,.55)';
    c.fillRect(w / 2 - 2, 0, 4, h);
    c.fillRect(0, 0, 2, h);
    c.fillRect(w - 2, 0, 2, h);
  }, { repeat: true });
  wall.repeat.set(26, 1);
  const tableTop = canvasTexture(1024, 512, (c, w, h) => woodPlanks(c, w, h, { planks: 7, base: [28, 58, 46], seed: 11, gapColor: 'rgba(70,36,14,.55)' }));
  const domino = canvasTexture(64, 128, (c, w, h) => {
    c.fillStyle = '#fff6e4';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#33241b';
    c.fillRect(8, h / 2 - 2, w - 16, 4);
    for (const [x, y] of [[18, 18], [46, 46], [32, 32], [18, 82], [46, 82], [18, 110], [46, 110]]) {
      c.beginPath(); c.arc(x, y, 6, 0, 7); c.fill();
    }
  });
  return {
    floor: std({ map: floor, roughness: 0.6 }),
    wall: std({ map: wall, roughness: 0.95 }),
    ceiling: ceiling(),
    table: std({ map: tableTop, roughness: 0.45 }),
    dominoes: std({ map: domino, roughness: 0.4 }),
  };
}

function buildLivingRoom(scene, materials) {
  const b = new Batch(120);
  const rnd = seeded(77);
  const X = 156;
  const Z = 116;
  const H = 122;
  const TABLE = LIVING_ROOM.tops[0];

  shell(scene, b, materials, X, Z, H, 0xfff3dc);

  // Back wall
  addSofa(b, -44, -Z + 18, 0, 0x4f8078);
  addPicture(b, -44, 62, -Z + 1, 0, 40, 28, [0xe5a23c, 0x2f6d7a, 0xb5382f]);
  addShelf(b, 26, -Z + 8, 0, rnd);
  addShelf(b, 76, -Z + 8, 0, rnd);
  addWindow(b, -112, -Z + 0.5, 0);
  addPlant(b, 124, -Z + 18, rnd);
  // Right wall
  addSofa(b, X - 16, 4, -Math.PI / 2, 0xb8593f);
  addPicture(b, X - 1, 64, 4, -Math.PI / 2, 34, 28, [0x2f6d7a, 0xe5a23c, 0x41683f]);
  addWindow(b, X - 0.5, 72, -Math.PI / 2);
  addLamp(b, X - 18, -48);
  // Front wall
  addShelf(b, -58, Z - 8, Math.PI, rnd);
  addSofa(b, 24, Z - 16, Math.PI, 0xc48a3a);
  addWindow(b, 92, Z - 0.5, Math.PI);
  addPicture(b, 24, 64, Z - 1, Math.PI, 40, 26, [0xb5382f, 0x41683f, 0xe5a23c]);
  addPlant(b, -120, Z - 20, rnd);
  // Left wall
  addWindow(b, -X + 0.5, -52, Math.PI / 2);
  addShelf(b, -X + 8, 24, Math.PI / 2, rnd);
  addPicture(b, -X + 1, 60, 74, Math.PI / 2, 22, 30, [0xb5382f, 0x41683f, 0xe5a23c]);
  addLamp(b, -X + 20, -12);

  // Rug, coffee table and the clutter on it
  for (const [w, d, y, c] of [[196, 124, 0.25, 0xb5533c], [184, 112, 0.4, 0xf0dcb8], [176, 104, 0.55, 0xb5533c], [150, 78, 0.62, 0xc2654a]]) {
    b.add('fabric', box(w, 0.5, d), c, place([0, y, 4]));
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    b.add('matte', cyl(2.2, 1.6, TABLE.y - 2, 12), 0x7a4a28, place([TABLE.x + sx * (TABLE.w / 2 - 6), (TABLE.y - 2) / 2, TABLE.z + sz * (TABLE.d / 2 - 5)]));
  }
  b.add('matte', soft(TABLE.w + 0.2, 1.9, TABLE.d + 0.2, 0.6), 0x8a5530, place([TABLE.x, TABLE.y - 1.05, TABLE.z]));

  const stack = (x, y, z, n, seed, turn = 0) => {
    const r = seeded(seed);
    const colors = [0xb5382f, 0x2f6d7a, 0xd9962b, 0x41683f, 0x5b3f68, 0x274766];
    for (let i = 0; i < n; i++) {
      const h = 1.8 + r() * 1.4;
      addBook(b, [11 + r() * 2.5, h, 14 + r() * 2.5], colors[Math.floor(r() * 6)], place([x, y + h / 2, z], [0, turn + r() * 0.7 - 0.35, 0]));
      y += h;
    }
    return y;
  };
  addMug(b, 4.6, 9.5, 0xc9543c, place([30, TABLE.y + 4.75, -15], [0, 0.6, 0]));
  addMug(b, 4.2, 8.5, 0x3f7f86, place([-55, TABLE.y + 4.25, 1], [0, 2.4, 0]), 'gloss');
  let y = stack(-36, TABLE.y, 0, 3, 9, Math.PI / 2);
  addTeddy(b, -36, y, 0, 0.4, 1.25);
  // Floor toys and towers beside the circuit
  addTeddy(b, 14, 0.8, -46, 0.2, 4.2);
  y = stack(64, 0, 18, 9, 13);
  addMug(b, 5, 10, 0xe3a93a, place([64, y + 5, 18], [0, 2.2, 0]));
  y = stack(-143, 0, -86, 7, 21);
  addTeddy(b, -143, y, -86, 0.9, 2);
  y = stack(-143, 0, 68, 5, 31);
  addMug(b, 5.5, 11, 0x51739a, place([-143, y + 5.5, 68], [0, 1.2, 0]));
  y = stack(62, 0, -44, 6, 45);
  addMug(b, 4.6, 9, 0xb5382f, place([62, y + 4.5, -44], [0, 2, 0]));
  addTeddy(b, 122, 0, 84, -2.4, 3.4);
  b.build(scene, materials, { receive: true });

  slab(scene, materials.table, TABLE.x, TABLE.y, TABLE.z, TABLE.w, TABLE.d);
}

// ---------------------------------------------------------------------------
// Kitchen
// ---------------------------------------------------------------------------

function kitchenMaterials() {
  const floor = canvasTexture(512, 512, (c, w) => {
    const rnd = seeded(5);
    for (let x = 0; x < 4; x++) for (let y = 0; y < 4; y++) {
      const l = rnd() * 5;
      c.fillStyle = (x + y) % 2 ? `hsl(14 42% ${43 + l}%)` : `hsl(38 48% ${83 + l}%)`;
      c.fillRect(x * 128, y * 128, 128, 128);
    }
    c.strokeStyle = 'rgba(90,60,40,.35)';
    c.lineWidth = 4;
    for (let i = 0; i <= 4; i++) {
      c.beginPath();
      c.moveTo(i * 128, 0); c.lineTo(i * 128, w);
      c.moveTo(0, i * 128); c.lineTo(w, i * 128);
      c.stroke();
    }
  }, { repeat: true });
  floor.repeat.set(5, 3.6);
  const wall = canvasTexture(64, 64, (c) => {
    c.fillStyle = '#a9cdbf';
    c.fillRect(0, 0, 64, 64);
    c.fillStyle = 'rgba(255,255,255,.13)';
    c.fillRect(0, 0, 32, 64);
  }, { repeat: true });
  wall.repeat.set(20, 1);
  const tiles = canvasTexture(256, 256, (c, w) => {
    const rnd = seeded(31);
    c.fillStyle = '#cdbf9f';
    c.fillRect(0, 0, w, w);
    for (let x = 0; x < 4; x++) for (let y = 0; y < 4; y++) {
      c.fillStyle = rnd() < 0.12 ? '#6fa9a2' : `hsl(42 55% ${88 + rnd() * 6}%)`;
      c.beginPath();
      c.roundRect(x * 64 + 3, y * 64 + 3, 58, 58, 6);
      c.fill();
    }
  }, { repeat: true });
  tiles.repeat.set(12, 2);
  const block = canvasTexture(1024, 512, (c, w, h) => woodPlanks(c, w, h, { planks: 16, base: [32, 52, 58], seed: 8, gapColor: 'rgba(90,50,20,.4)' }));
  const stone = canvasTexture(512, 512, (c, w) => {
    const rnd = seeded(77);
    c.fillStyle = '#5f6672';
    c.fillRect(0, 0, w, w);
    for (let i = 0; i < 2600; i++) {
      c.fillStyle = ['rgba(255,255,255,.28)', 'rgba(20,24,34,.35)', 'rgba(214,180,140,.3)'][i % 3];
      c.fillRect(rnd() * w, rnd() * w, 1 + rnd() * 3, 1 + rnd() * 3);
    }
  }, { repeat: true });
  const sugar = canvasTexture(64, 64, (c) => {
    const rnd = seeded(3);
    c.fillStyle = '#fbf7ee';
    c.fillRect(0, 0, 64, 64);
    for (let i = 0; i < 500; i++) {
      c.fillStyle = i % 2 ? 'rgba(190,176,150,.3)' : '#fff';
      c.fillRect(rnd() * 64, rnd() * 64, 2, 2);
    }
  });
  const cracker = canvasTexture(64, 128, (c, w, h) => {
    c.fillStyle = '#dca150';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#efc27a';
    c.fillRect(6, 6, w - 12, h - 12);
    c.fillStyle = '#9b6428';
    for (let x = 0; x < 3; x++) for (let y = 0; y < 6; y++) { c.beginPath(); c.arc(16 + x * 16, 19 + y * 18, 2.6, 0, 7); c.fill(); }
  });
  return {
    floor: std({ map: floor, roughness: 0.35 }),
    wall: std({ map: wall, roughness: 0.95 }),
    ceiling: ceiling(),
    tiles: std({ map: tiles, roughness: 0.25 }),
    table: std({ map: block, roughness: 0.5 }),
    worktop: std({ map: stone, roughness: 0.3 }),
    water: std({ color: 0x5cc3dc, roughness: 0.08, transparent: true, opacity: 0.85 }),
    sugar: std({ map: sugar, roughness: 0.9 }),
    crackers: std({ map: cracker, roughness: 0.8 }),
  };
}

const CREAM = 0xf4ead2;
const TEAL = 0x3f8c8a;
const STEEL = 0xc3c8cc;

/** A cabinet door with a raised panel and a knob, facing +z. */
function door(b, w, h, color, m, knobX = 1, knobY = 1) {
  b.add('matte', soft(w - 0.8, h - 0.8, 1, 0.25, 1), color, place([0, 0, 0.5]), m);
  const inner = new THREE.Color(color).multiplyScalar(0.88);
  b.add('matte', soft(w - 5, h - 5, 0.5, 0.2, 1), inner, place([0, 0, 1]), m);
  b.add('gold', new THREE.SphereGeometry(0.85, 12, 8), 0xe0b45c, place([knobX * (w / 2 - 2), knobY * (h / 2 - 3.4), 1.9]), m);
}

function addPan(b, x, y, z, r, color) {
  const m = place([x, y, z]);
  const profile = [[0, 0], [r * 0.86, 0], [r, r * 0.32], [r * 0.94, r * 0.32], [r * 0.82, r * 0.08], [0, r * 0.08]].map(([a, c]) => new THREE.Vector2(a, c));
  b.add('gloss', new THREE.LatheGeometry(profile, 28), color, m);
  b.add('matte', soft(r * 1.4, r * 0.13, r * 0.26, 0.3, 1), 0x2a2523, place([-r * 1.6, r * 0.32, 0], [0, 0, -0.1]), place([0, 0, 0], [0, -0.8, 0]), m);
}

function addApple(b, r, color, m) {
  const profile = [[0, 0.1], [0.42, 0], [0.8, 0.28], [1, 0.9], [0.9, 1.45], [0.5, 1.72], [0.16, 1.6], [0, 1.48]].map(([x, y]) => new THREE.Vector2(x * r, y * r));
  b.add('gloss', new THREE.LatheGeometry(profile, 22), color, m);
  b.add('matte', cyl(r * 0.05, r * 0.07, r * 0.55, 6), 0x5b3a22, place([0.06 * r, r * 1.8, 0], [0, 0, -0.2]), m);
  b.add('matte', new THREE.SphereGeometry(r * 0.34, 8, 6), 0x5e9152, place([r * 0.36, r * 1.86, 0], [0, 0, 0.35], [1, 0.22, 0.55]), m);
}

function addCan(b, r, h, color, m) {
  b.add('gloss', cyl(r, r, h, 26), STEEL, place([0, h / 2, 0]), m);
  b.add('matte', cyl(r * 1.015, r * 1.015, h * 0.76, 26), color, place([0, h / 2, 0]), m);
  b.add('matte', cyl(r * 1.025, r * 1.025, h * 0.24, 26), 0xfff4de, place([0, h * 0.52, 0]), m);
  for (const y of [0.03, 0.97]) b.add('gloss', new THREE.TorusGeometry(r, r * 0.05, 6, 26), 0xe5e8ea, place([0, h * y, 0], [Math.PI / 2, 0, 0]), m);
}

function addShaker(b, r, h, color, m) {
  b.add('gloss', cyl(r * 0.8, r, h * 0.74, 20), color, place([0, h * 0.37, 0]), m);
  b.add('gloss', new THREE.SphereGeometry(r * 0.84, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), STEEL, place([0, h * 0.74, 0], [0, 0, 0], [1, 0.9, 1]), m);
  for (let i = 0; i < 6; i++) b.add('matte', cyl(r * 0.07, r * 0.07, 0.1, 6), 0x2a2523, place([Math.cos(i) * r * 0.32, h * 0.74 + r * 0.7, Math.sin(i) * r * 0.32]), m);
}

function addStool(b, x, z) {
  const m = place([x, 0, z]);
  b.add('matte', cyl(6, 5.4, 1.6, 24), 0xc07a3f, place([0, 15.4, 0]), m);
  b.add('fabric', cyl(5.7, 6, 1.2, 24), 0xe2a03f, place([0, 16.6, 0]), m);
  for (let i = 0; i < 4; i++) b.add('matte', cyl(0.55, 0.45, 15.4, 8), 0x8a5530, place([4.6, 7.4, 0], [0, 0, 0.09]), place([0, 0, 0], [0, (i * Math.PI) / 2 + 0.78, 0]), m);
  b.add('gold', new THREE.TorusGeometry(4.9, 0.3, 6, 24), 0xd9a950, place([0, 5, 0], [Math.PI / 2, 0, 0]), m);
}

function addPendant(b, x, y, z, H, color) {
  b.add('matte', cyl(0.2, 0.2, H - y, 6), 0x2a2523, place([x, (H + y) / 2, z]));
  b.add('gloss', new THREE.CylinderGeometry(1.6, 9, 8, 28, 1, false), color, place([x, y, z]));
  b.add('glow', new THREE.SphereGeometry(3.2, 16, 12), 0xffe2a8, place([x, y - 4.6, z]));
}

function buildKitchen(scene, materials) {
  const b = new Batch(120);
  const rnd = seeded(41);
  const X = 160;
  const Z = 116;
  const H = 126;
  const [ISLAND, COUNTER] = KITCHEN.tops;
  const top = COUNTER.y;
  const front = COUNTER.z + COUNTER.d / 2;
  const left = COUNTER.x - COUNTER.w / 2;
  shell(scene, b, materials, X, Z, H, 0xfff6e2);

  // --- Back wall: worktop with a hole for the sink, cabinets below and above
  const SINK = { x0: 18.5, x1: 39, z0: -104, z1: -72 };
  const slabs = [
    [left, SINK.x0, -Z, front], [SINK.x1, X, -Z, front], [SINK.x0, SINK.x1, -Z, SINK.z0], [SINK.x0, SINK.x1, SINK.z1, front],
  ];
  for (const [x0, x1, z0, z1] of slabs) {
    b.add('matte', box(x1 - x0, 1.8, z1 - z0), 0x555c67, place([(x0 + x1) / 2, top - 0.95, (z0 + z1) / 2]));
    slab(scene, materials.worktop, (x0 + x1) / 2, top, (z0 + z1) / 2, x1 - x0, z1 - z0);
  }
  b.add('matte', box(X - left, 4, front + Z - 6), 0x3a3431, place([(X + left) / 2, 2, (front - Z) / 2 - 3]));
  b.add('matte', box(X - left - 1, top - 6, front + Z - 3), CREAM, place([(X + left) / 2, (top + 2) / 2, (front - Z) / 2 - 1.5]));
  const oven = [104, 140];
  for (let x = left; x < X - 1; x += 19.43) {
    const mid = x + 9.7;
    if (mid > oven[0] && mid < oven[1]) continue;
    door(b, 19.43, 19, CREAM, place([mid, 13.6, front - 3]), Math.round((x - left) / 19.43) % 2 ? -1 : 1);
    b.add('matte', soft(18.6, 5.4, 1, 0.25, 1), CREAM, place([mid, 26.4, front - 2.5]));
    b.add('gold', soft(6, 0.7, 0.9, 0.3, 1), 0xe0b45c, place([mid, 26.4, front - 1.4]));
  }
  // Oven under the hob
  b.add('gloss', soft(37, 25, 1.6, 0.4, 1), 0x2c3036, place([123, 16.5, front - 2.6]));
  b.add('glow', box(27, 11, 0.4), 0xff9c4a, place([123, 13.6, front - 1.7]));
  b.add('gloss', soft(30, 1.1, 1.6, 0.4, 1), STEEL, place([123, 22, front - 0.9]));
  for (let i = 0; i < 5; i++) b.add('gloss', cyl(1.1, 1.1, 1, 14), STEEL, place([111 + i * 6, 26.4, front - 1.4], [Math.PI / 2, 0, 0]));

  // Sink
  const cx = (SINK.x0 + SINK.x1) / 2;
  const cz = (SINK.z0 + SINK.z1) / 2;
  const sw = SINK.x1 - SINK.x0;
  const sd = SINK.z1 - SINK.z0;
  b.add('gloss', box(sw, 0.6, sd), 0xaeb6bb, place([cx, 18, cz]));
  for (const s of [-1, 1]) {
    b.add('gloss', box(0.8, 14.4, sd), STEEL, place([cx + (s * sw) / 2, 25, cz]));
    b.add('gloss', box(sw, 14.4, 0.8), STEEL, place([cx, 25, cz + (s * sd) / 2]));
  }
  slab(scene, materials.water, cx, 26, cz, sw - 0.8, sd - 0.8);
  for (let i = 0; i < 26; i++) b.add('gloss', new THREE.SphereGeometry(0.6 + rnd() * 1.3, 10, 8), 0xf3fbff, place([cx - 8 + rnd() * 9, 26.2, cz + 4 + rnd() * 9]));
  b.add('matte', cyl(4.6, 4.6, 0.7, 24), 0xfff6e4, place([cx + 4, 25.8, cz - 6], [0.5, 0, 0.3]));
  b.add('gloss', cyl(1.5, 1.9, 2, 16), STEEL, place([cx, top + 1, -110]));
  b.add('gloss', cyl(0.95, 0.95, 16, 14), STEEL, place([cx, top + 9, -110]));
  b.add('gloss', new THREE.TorusGeometry(5, 0.95, 10, 20, Math.PI), STEEL, place([0, 0, 0], [0, Math.PI / 2, 0]), place([cx, top + 17, -105]));
  b.add('gloss', cyl(0.95, 1.1, 3, 14), STEEL, place([cx, top + 15.6, -100]));
  for (const s of [-1, 1]) b.add('gloss', soft(3.4, 1, 1, 0.4, 1), s > 0 ? 0xd9483b : 0x3f86c8, place([cx + s * 4, top + 2.2, -110]));

  // Tiled splashback, wall cupboards, window and hood
  const splash = new THREE.Mesh(new THREE.PlaneGeometry(X - left, 44), materials.tiles);
  splash.position.set((X + left) / 2, top + 22, -Z + 0.3);
  scene.add(splash);
  addWindow(b, cx, -Z + 0.8, 0, 68);
  for (const [x0, n] of [[left, 5], [68, 2]]) {
    b.add('matte', box(n * 20, 38, 19), TEAL, place([x0 + n * 10, 97, -Z + 9.5]));
    for (let i = 0; i < n; i++) door(b, 20, 38, TEAL, place([x0 + 10 + i * 20, 97, -Z + 19]), i % 2 ? -1 : 1, -1);
  }
  b.add('gloss', new THREE.CylinderGeometry(8, 28, 16, 4, 1), STEEL, place([0, 0, 0], [0, Math.PI / 4, 0]), place([140, 82, -Z + 20]));
  b.add('gloss', box(15, H - 90, 13), STEEL, place([140, (H + 90) / 2, -Z + 8]));

  // Hob with a pan on it, and worktop clutter along the wall
  b.add('gloss', soft(38, 0.5, 36, 0.2, 1), 0x17191d, place([139, top + 0.25, -94]));
  for (const [x, z, r] of [[130, -102, 6], [148, -102, 7], [130, -85, 6.5], [148, -85, 5.5]]) {
    for (const k of [1, 0.66, 0.33]) b.add('lamp', new THREE.RingGeometry(r * k - 0.7, r * k, 32).rotateX(-Math.PI / 2), 0xff4b22, place([x, top + 0.56, z]));
  }
  addPan(b, 148, top + 0.6, -102, 9, 0x2f3338);
  b.add('gloss', new THREE.SphereGeometry(6.4, 24, 16), 0xd23b2c, place([84, top + 5.6, -106], [0, 0, 0], [1, 0.95, 1]));
  b.add('gloss', cyl(0.7, 1.4, 6, 10), 0xd23b2c, place([90.4, top + 7, -106], [0, 0, -0.8]));
  b.add('matte', new THREE.TorusGeometry(4.6, 0.65, 8, 18, Math.PI), 0x2a2523, place([84, top + 10.6, -106]));
  [[52, 11, 0xd9962b], [60, 9, 0xf2efe6], [67, 7.4, 0x8a4a2a]].forEach(([x, h, c]) => {
    b.add('gloss', cyl(3.4, 3.4, h, 20), c, place([x, top + h / 2, -108]));
    b.add('matte', cyl(3.6, 3.6, 1.4, 20), 0xb07a45, place([x, top + h + 0.7, -108]));
  });
  // Knife block, bread bin, bottles
  b.add('matte', soft(6.4, 10, 8, 0.8, 1), 0x8a5530, place([-8, top + 5, -106]));
  for (let i = 0; i < 4; i++) b.add('matte', soft(0.9, 4.4, 1.4, 0.3, 1), 0x2a2523, place([-10.1 + i * 1.4, top + 11.6, -107 + (i % 2) * 2]));
  b.add('matte', soft(27, 13, 14, 4, 3), 0xe8b04a, place([-42, top + 6.5, -107]));
  b.add('gold', soft(9, 0.9, 1.2, 0.4, 1), 0xfff0c8, place([-42, top + 7, -99.4]));
  [[-66, 0x3f6b2f, 15], [-73, 0x9b5a24, 13], [-80, 0xe8dcb4, 14]].forEach(([x, c, h]) => {
    b.add('gloss', cyl(2.3, 2.5, h, 16), c, place([x, top + h / 2, -108]));
    b.add('gloss', cyl(0.8, 1.6, 4, 12), c, place([x, top + h + 2, -108]));
    b.add('matte', cyl(1, 1, 1.4, 10), 0xc9a36b, place([x, top + h + 4.4, -108]));
  });
  addMug(b, 3.6, 7.6, 0x3f7f86, place([-98, top + 3.8, -106], [0, 0.4, 0]));

  // Fridge in the corner
  b.add('gloss', soft(42, 104, 44, 2.4, 3), 0xe9e2d0, place([-137, 53, -Z + 22.5]));
  b.add('matte', box(42.4, 0.9, 44.4), 0x8d8776, place([-137, 70, -Z + 22.5]));
  for (const [y, h] of [[84, 16], [48, 26]]) b.add('gloss', soft(1.6, h, 1.8, 0.7, 2), STEEL, place([-120, y, -Z + 46]));
  [[-146, 88, 0xd9483b], [-138, 80, 0x3f86a8], [-150, 58, 0xe5ad36], [-133, 92, 0x5c9150]].forEach(([x, y, c], i) => {
    b.add('matte', i % 2 ? cyl(1.8, 1.8, 0.8, 16) : box(3, 3, 0.8), c, place([x, y, -Z + 45], i % 2 ? [Math.PI / 2, 0, 0] : [0, 0, 0.2]));
  });
  b.add('matte', box(11, 14, 0.3), 0xfffaf0, place([-142, 50, -Z + 44.8], [0, 0, 0.06]));

  // --- Island
  const I = ISLAND;
  b.add('matte', soft(I.w, 2.2, I.d, 0.5, 1), 0xb98246, place([I.x, I.y - 1.15, I.z]));
  slab(scene, materials.table, I.x, I.y, I.z, I.w - 0.8, I.d - 0.8);
  b.add('matte', box(I.w - 12, I.y - 5, I.d - 16), TEAL, place([I.x, (I.y + 1) / 2, I.z]));
  b.add('matte', box(I.w - 15, 3, I.d - 19), 0x3a3431, place([I.x, 1.5, I.z]));
  for (let i = 0; i < 6; i++) {
    const x = I.x - (I.w - 12) / 2 + 10.35 + i * 20.7;
    door(b, 20.7, 16, TEAL, place([x, 11, I.z + I.d / 2 - 8]), i % 2 ? -1 : 1);
    door(b, 20.7, 16, TEAL, place([x, 11, I.z - I.d / 2 + 8], [0, Math.PI, 0]), i % 2 ? -1 : 1);
  }
  for (const x of [-42, -14, 16, 46]) addStool(b, x, 40);
  for (const [i, x] of [-38, 5, 48].entries()) addPendant(b, x, 80, I.z, H, [0xe0392b, 0xf0b02e, 0xe0392b][i]);
  // Fruit bowl
  const bowl = [[0, 0], [4, 0], [7.4, 2.6], [9, 6], [8.3, 6], [6.6, 3], [0, 1]].map(([x, y]) => new THREE.Vector2(x, y));
  b.add('gloss', new THREE.LatheGeometry(bowl, 30), 0x3f86a8, place([25, I.y, -10]));
  [[-3, 0, 0xc92f2a], [3.2, 2.2, 0x9dbb3c], [1, -3.6, 0xc92f2a]].forEach(([x, z, c]) => addApple(b, 2.9, c, place([25 + x, I.y + 3, -10 + z])));
  for (const [x, z] of [[-1, 3.6], [4.4, -1.6]]) b.add('matte', new THREE.SphereGeometry(2.8, 16, 12), 0xf08a24, place([25 + x, I.y + 6.6, -10 + z]));
  for (let i = 0; i < 3; i++) b.add('matte', new THREE.TorusGeometry(5.4, 1.15, 8, 14, 1.9), 0xf3cf3a, place([26, I.y + 5.4, -10 + i * 1.7], [0.3, 0.1 * i, 0.65]));
  // Bread on a board
  b.add('matte', soft(19, 1, 9.4, 0.4, 1), 0x9a6238, place([-46, I.y + 0.5, 22]));
  b.add('matte', soft(10, 6, 6.6, 2.6, 3), 0xc98b45, place([-49, I.y + 4, 22]));
  for (let i = 0; i < 3; i++) b.add('matte', soft(0.9, 5.4, 6, 0.4, 1), 0xf0d49c, place([-42 + i * 1.6, I.y + 3.4 - i * 0.7, 22], [0, 0, -0.35 - i * 0.3]));
  addMug(b, 3.8, 7.6, 0xe3a93a, place([4, I.y + 3.8, 22.6], [0, 2, 0]));
  addShaker(b, 2.2, 8.6, 0xf6f1e4, place([33, I.y, 23]));
  addShaker(b, 2.2, 8.6, 0x4a3a30, place([40, I.y, 23.4]));

  // --- Right wall: window, plant and a shelf of cookery books
  addWindow(b, X - 0.5, -8, -Math.PI / 2);
  b.add('matte', soft(3, 17, 40, 0.8, 1), 0xfff6e2, place([X - 5, 11, -8]));
  for (let i = 0; i < 9; i++) b.add('matte', soft(2, 15, 2.6, 0.8, 1), 0xe9dec6, place([X - 7, 11, -25 + i * 4.3]));
  addShelf(b, X - 8, 50, -Math.PI / 2, rnd);
  addPlant(b, X - 20, 94, rnd);

  // --- Front wall: dresser with plates, door, bin and broom
  const dresser = place([22, 0, Z - 11], [0, Math.PI, 0]);
  b.add('matte', box(64, 32, 20), 0xd98f4e, place([0, 17, 0]), dresser);
  b.add('matte', soft(67, 2, 23, 0.5, 1), 0xa9662f, place([0, 33.6, 0]), dresser);
  for (let i = 0; i < 3; i++) door(b, 21, 27, 0xd98f4e, place([-21 + i * 21, 17, 10]).premultiply(dresser), i % 2 ? -1 : 1);
  b.add('matte', box(62, 46, 1.4), 0xb9743a, place([0, 57, -8]), dresser);
  for (let i = 0; i < 3; i++) {
    b.add('matte', box(62, 1.6, 9), 0xd98f4e, place([0, 46 + i * 16, -4]), dresser);
    if (i === 2) break;
    for (let k = 0; k < 5; k++) {
      const c = [0x3f86a8, 0xd9483b, 0xe5ad36][(i + k) % 3];
      const at = [-24 + k * 12, 53.4 + i * 16, -4.4];
      b.add('gloss', cyl(5.2, 5.2, 0.7, 24), 0xfffaf0, place(at, [Math.PI / 2 - 0.16, 0, 0]), dresser);
      b.add('gloss', new THREE.TorusGeometry(3.9, 0.34, 6, 26), c, place([at[0], at[1], at[2] + 0.5], [-0.16, 0, 0]), dresser);
    }
  }
  const way = place([-64, 0, Z - 1], [0, Math.PI, 0]);
  b.add('matte', box(52, 100, 2), 0xfff6e2, place([0, 50, 0]), way);
  b.add('matte', box(44, 95, 2), 0xd98f4e, place([0, 47.5, 0.8]), way);
  for (const x of [-10.5, 10.5]) for (const [y, h] of [[24, 34], [68, 40]]) b.add('matte', soft(17, h, 1.4, 0.5, 1), 0xb9743a, place([x, y, 1.7]), way);
  b.add('gold', new THREE.SphereGeometry(1.9, 14, 10), 0xe0b45c, place([18.4, 46, 3.6]), way);
  addPicture(b, 88, 66, Z - 1, Math.PI, 34, 30, [0xe5ad36, 0xb5382f, 0x41683f]);
  b.add('gloss', cyl(8, 7, 26, 24), 0xe0b03a, place([82, 13, Z - 14]));
  b.add('gloss', new THREE.SphereGeometry(8.2, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2), STEEL, place([82, 26, Z - 14], [0, 0, 0], [1, 0.45, 1]));
  b.add('matte', cyl(0.7, 0.7, 62, 8), 0xc99a5c, place([104, 33, Z - 7], [0.09, 0, 0]));
  b.add('fabric', soft(13, 9, 4, 1, 1), 0xd8a94a, place([104, 4.6, Z - 10]));

  // --- Left wall: window and a small table with a teddy having tea
  addWindow(b, -X + 0.5, -26, Math.PI / 2);
  addPicture(b, -X + 1, 62, 40, Math.PI / 2, 28, 24, [0xb5382f, 0x41683f, 0xe5a23c]);
  b.add('matte', cyl(15, 15, 1.6, 32), 0xc07a3f, place([-141, 20, 50]));
  b.add('matte', cyl(1.8, 4.6, 19, 14), 0x8a5530, place([-141, 9.6, 50]));
  addTeddy(b, -144, 20.8, 46, 1.4, 1.7);
  addMug(b, 3.2, 6, 0xb5382f, place([-133, 23.8, 55], [0, 1, 0]));
  addPlant(b, -X + 22, 94, rnd);

  // --- Floor: mat, and the breakfast bowl spilled under the second jump
  b.add('fabric', box(90, 0.4, 26), 0x3f8c8a, place([-20, 0.2, -44]));
  b.add('fabric', box(84, 0.5, 20), 0xf0dcb8, place([-20, 0.25, -44]));
  for (const [x, z, r] of [[9, 68, 11], [16, 74, 6], [2, 61, 6.5], [20, 63, 4]]) b.add('gloss', cyl(r, r, 0.24, 30), 0xfffdf6, place([x, 0.12, z]));
  b.add('gloss', new THREE.LatheGeometry(bowl, 30), 0xd9483b, place([8, 6, 78], [1.9, 0.4, 0], [0.8, 0.8, 0.8]));
  for (let i = 0; i < 22; i++) {
    b.add('matte', new THREE.TorusGeometry(0.95, 0.42, 6, 12), [0xe5ad36, 0xe8702a, 0xc9483b][i % 3], place([9 + (rnd() - 0.5) * 24, 0.5, 68 + (rnd() - 0.5) * 15], [Math.PI / 2 + rnd() * 0.5, 0, rnd()]));
  }
  b.build(scene, materials, { receive: true });
}

/** One obstacle, standing at the matrix `m`. */
export function addProp(b, prop, m) {
  const { kind, radius, color } = prop;
  if (kind === 'mug') addMug(b, radius, 3, color, m.clone().multiply(place([0, 1.5, 0], [0, 0.8, 0])));
  else if (kind === 'can') addCan(b, radius, 3.6, color, m);
  else if (kind === 'apple') addApple(b, radius, color, m);
  else if (kind === 'shaker') addShaker(b, radius, 4.4, color, m);
  else if (kind === 'books') {
    addBook(b, [2.8, 0.7, 3.2], color, m.clone().multiply(place([0, 0.35, 0], [0, 0.2, 0])));
    addBook(b, [2.5, 0.6, 3], 0x274766, m.clone().multiply(place([0, 1, 0], [0, -0.25, 0])));
    addBook(b, [2.3, 0.5, 2.7], 0xd9962b, m.clone().multiply(place([0, 1.55, 0], [0, 0.35, 0])));
  } else addWorldProp(b, prop, m);
}

const INDOORS = { near: 110, far: 430, sun: [0xffdcaa, 2.8, [26, 80, 30]], hemi: [0xfff2dc, 0xa8764a, 1.35], motes: { color: 0xfff2cc, size: 0.09, count: 160, wind: [0.5, 0.15, 0.3] } };

/** Every environment by track id. build() may return a function to call each frame with the time. */
export const ROOMS = {
  living: { ...INDOORS, fog: 0xeccb9c, materials: livingMaterials, build: buildLivingRoom },
  kitchen: { ...INDOORS, fog: 0xd9e2cd, materials: kitchenMaterials, build: buildKitchen },
  ...WORLDS,
};
