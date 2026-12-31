import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const clamp = THREE.MathUtils.clamp;

// ---------------------------------------------------------------------------
// Canvas textures
// ---------------------------------------------------------------------------

export function canvasTexture(w, h, draw, { repeat = false, srgb = true } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(canvas);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  if (repeat) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

/** Small repeatable random source, so the room looks the same every time. */
export function seeded(seed) {
  let a = seed;
  return () => {
    a = (a * 16807) % 2147483647;
    return a / 2147483647;
  };
}

export function woodPlanks(ctx, w, h, { planks, base, seed, gapColor }) {
  const rnd = seeded(seed);
  const pw = w / planks;
  for (let i = 0; i < planks; i++) {
    const [hue, sat, lum] = base;
    // Two boards per column, with staggered end joints.
    const joint = h * (0.2 + 0.6 * rnd());
    for (const [y0, y1] of [[0, joint], [joint, h]]) {
      ctx.fillStyle = `hsl(${hue + rnd() * 5 - 2.5} ${sat}% ${lum + rnd() * 8 - 4}%)`;
      ctx.fillRect(i * pw, y0, pw, y1 - y0);
    }
    for (let g = 0; g < 20; g++) {
      const x = i * pw + rnd() * pw;
      const sway = rnd() * 5;
      ctx.strokeStyle = `hsla(${hue - 6} ${sat}% ${lum - 20}% / ${0.05 + rnd() * 0.12})`;
      ctx.lineWidth = 0.6 + rnd() * 1.8;
      ctx.beginPath();
      for (let y = 0; y <= h; y += h / 16) {
        const px = clamp(x + Math.sin((y / h) * Math.PI * 2 + g) * sway, i * pw + 1, (i + 1) * pw - 1);
        if (y) ctx.lineTo(px, y); else ctx.moveTo(px, y);
      }
      ctx.stroke();
    }
    ctx.fillStyle = gapColor;
    ctx.fillRect(i * pw - 1, 0, 2.4, h);
    ctx.fillRect(i * pw, joint - 1, pw, 2.4);
  }
}

export const letterTexture = (letter) => canvasTexture(128, 128, (ctx, w, h) => {
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#f7e6c6';
  ctx.fillRect(14, 14, w - 28, h - 28);
  ctx.fillStyle = '#4a2f1d';
  ctx.font = '900 82px "Trebuchet MS", "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(letter, w / 2, h / 2 + 5);
});

// ---------------------------------------------------------------------------
// Geometry batching: fixed scenery is merged by material and stretch of track,
// so hundreds of objects cost a few dozen draw calls.
// ---------------------------------------------------------------------------

const _one = V(1, 1, 1);
const _c = new THREE.Color();

export const place = (pos = [0, 0, 0], rot = [0, 0, 0], scale = null) => new THREE.Matrix4().compose(
  V(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot, 'YXZ')), scale ? V(...scale) : _one);

export class Batch {
  constructor(chunk = 90) {
    this.chunk = chunk;
    this.groups = new Map();
  }

  /** Adds a geometry; `at` is its matrix, or a list of matrices applied inside-out. */
  add(material, geometry, color, ...at) {
    let geo = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    for (const m of at) geo.applyMatrix4(m);
    const count = geo.attributes.position.count;
    if (!geo.attributes.color) {
      const rgb = new Float32Array(count * 3);
      _c.set(color);
      for (let i = 0; i < count; i++) _c.toArray(rgb, i * 3);
      geo.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    }
    for (const name of Object.keys(geo.attributes)) {
      if (!['position', 'normal', 'uv', 'color'].includes(name)) geo.deleteAttribute(name);
    }
    geo.computeBoundingBox();
    const z = (geo.boundingBox.min.z + geo.boundingBox.max.z) / 2;
    const key = `${material}|${Math.floor(z / this.chunk)}`;
    if (!this.groups.has(key)) this.groups.set(key, []);
    this.groups.get(key).push(geo);
    geometry.dispose();
    return this;
  }

  build(parent, materials, { cast = false, receive = false } = {}) {
    const meshes = [];
    for (const [key, list] of this.groups) {
      const mesh = new THREE.Mesh(mergeGeometries(list), materials[key.split('|')[0]]);
      list.forEach((g) => g.dispose());
      mesh.castShadow = cast;
      mesh.receiveShadow = receive;
      mesh.matrixAutoUpdate = false;
      parent.add(mesh);
      meshes.push(mesh);
    }
    this.groups.clear();
    return meshes;
  }
}

export const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
export const soft = (w, h, d, r = 0.2, seg = 2) => new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2.01, h / 2.01, d / 2.01));
export const cyl = (r0, r1, h, seg = 16) => new THREE.CylinderGeometry(r0, r1, h, seg);

// ---------------------------------------------------------------------------
// Household objects
// ---------------------------------------------------------------------------

export function addBook(b, [w, h, d], color, matrix) {
  const cover = Math.min(0.11, h * 0.2);
  const dark = new THREE.Color(color).multiplyScalar(0.78);
  b.add('matte', soft(w, cover, d, 0.05, 1), color, place([0, h / 2 - cover / 2, 0]), matrix);
  b.add('matte', soft(w, cover, d, 0.05, 1), color, place([0, -h / 2 + cover / 2, 0]), matrix);
  b.add('matte', soft(cover, h, d, 0.05, 1), dark, place([-w / 2 + cover / 2, 0, 0]), matrix);
  b.add('matte', box(w - 0.24, h - cover * 2, d - 0.24), 0xf6ecd6, place([0, 0, 0]), matrix);
  // Foil bands on the spine and a frame on the front cover.
  for (const z of [-0.36, 0.36]) b.add('gold', box(0.02, h * 0.92, 0.09), 0xe8c26a, place([-w / 2 - 0.004, 0, d * z]), matrix);
  const y = h / 2 + 0.006;
  for (const x of [-0.36, 0.36]) b.add('gold', box(0.05, 0.012, d * 0.78), 0xe8c26a, place([w * x, y, 0]), matrix);
  for (const z of [-0.39, 0.39]) b.add('gold', box(w * 0.72, 0.012, 0.05), 0xe8c26a, place([0, y, d * z]), matrix);
}

export function addMug(b, r, h, color, matrix, finish = 'gloss') {
  const wall = r * 0.12;
  const profile = [
    [0, -h / 2], [r * 0.86, -h / 2], [r * 0.94, -h / 2 + h * 0.03], [r, -h / 2 + h * 0.1], [r, h / 2 - wall / 2],
    [r - wall / 2, h / 2], [r - wall, h / 2 - wall / 2], [r - wall, h / 2 - h * 0.16],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  b.add(finish, new THREE.LatheGeometry(profile, 28), color, matrix);
  b.add('gloss', new THREE.CircleGeometry(r - wall, 24), 0x4a2616, place([0, h / 2 - h * 0.16, 0], [-Math.PI / 2, 0, 0]), matrix);
  b.add(finish, new THREE.TorusGeometry(h * 0.27, r * 0.13, 8, 16, Math.PI), color, place([r * 0.95, 0, 0], [0, 0, -Math.PI / 2]), matrix);
  b.add(finish, new THREE.CylinderGeometry(r * 1.006, r * 1.006, h * 0.07, 28, 1, true), 0xfff4de, place([0, h * 0.24, 0]), matrix);
}

/** A pencil lying along Z. */
export function addPencil(b, r, len, color, matrix) {
  const body = len * 0.76;
  const turn = place([0, 0, 0], [-Math.PI / 2, 0, 0]);
  const part = (geo, c, z, m = 'matte') => b.add(m, geo, c, turn, place([0, 0, z]), matrix);
  const front = -len / 2;
  part(cyl(r, r, body, 6), color, front + len * 0.13 + body / 2);
  part(cyl(r * 0.22, r, len * 0.1, 6), 0xf0cd9a, front + len * 0.08);
  part(new THREE.ConeGeometry(r * 0.24, len * 0.035, 6), 0x33302e, front + len * 0.0155);
  part(cyl(r * 1.03, r * 1.03, len * 0.05, 12), 0xd8c08a, len / 2 - len * 0.085, 'gold');
  part(cyl(r * 0.96, r * 0.96, len * 0.06, 12), 0xe58d8a, len / 2 - len * 0.03);
}

export function addSofa(b, x, z, yaw, color) {
  const m = place([x, 0, z], [0, yaw, 0]);
  const light = new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.12);
  b.add('fabric', soft(58, 9, 24, 2), color, place([0, 7.5, 0]), m);
  b.add('fabric', soft(58, 24, 7, 3), color, place([0, 18, -10]), m);
  for (const sx of [-1, 1]) {
    b.add('fabric', soft(7, 17, 25, 3), color, place([sx * 28, 11, 0.5]), m);
    b.add('fabric', soft(23.5, 5, 19, 2), light, place([sx * 12, 13.5, 2.5]), m);
    b.add('fabric', soft(23, 14, 5, 2.2), light, place([sx * 12, 22, -6], [-0.16, 0, 0]), m);
    b.add('matte', cyl(1, 0.7, 4, 8), 0x5b3a22, place([sx * 26, 1.8, 8]), m);
  }
  b.add('fabric', soft(12, 12, 4, 2), 0xe2a03f, place([-20, 21, -1], [-0.3, 0.3, 0.2]), m);
  b.add('fabric', soft(11, 11, 4, 2), 0xf1e2c6, place([19, 20.5, -1], [-0.3, -0.35, -0.12]), m);
}

export function addShelf(b, x, z, yaw, rnd) {
  const m = place([x, 0, z], [0, yaw, 0]);
  const wood = 0x9a6238;
  const W = 46;
  const H = 66;
  b.add('matte', box(W, H, 1), 0x7c4d2b, place([0, H / 2, -5]), m);
  for (const sx of [-1, 1]) b.add('matte', box(1.6, H, 12), wood, place([(sx * W) / 2, H / 2, 0]), m);
  const colors = [0xb5382f, 0x2f6d7a, 0xd9962b, 0x41683f, 0x5b3f68, 0x274766, 0xe8d9bb, 0xc9643b];
  for (let i = 0; i <= 5; i++) {
    b.add('matte', box(W, 1.4, 12), wood, place([0, 1 + (i * (H - 2)) / 5, 0]), m);
    if (i === 5) break;
    let bx = -W / 2 + 2;
    while (bx < W / 2 - 4) {
      if (rnd() < 0.09) { bx += 4 + rnd() * 5; continue; }
      const w = 1.3 + rnd() * 1.6;
      const h = 7.6 + rnd() * 3.4;
      b.add('matte', box(w, h, 8), colors[Math.floor(rnd() * 8)], place([bx + w / 2, 1.7 + (i * (H - 2)) / 5 + h / 2, 0.4]), m);
      bx += w + 0.12;
    }
  }
}

export function addLamp(b, x, z) {
  const m = place([x, 0, z]);
  b.add('matte', cyl(7, 7.5, 1.4, 24), 0x4b3527, place([0, 0.7, 0]), m);
  b.add('gold', cyl(0.7, 0.7, 50, 10), 0xc99a4e, place([0, 26, 0]), m);
  b.add('glow', new THREE.CylinderGeometry(6.5, 11, 14, 28, 1, true), 0xffd793, place([0, 54, 0]), m);
}

export function addPlant(b, x, z, rnd) {
  const m = place([x, 0, z]);
  b.add('matte', cyl(7.5, 5.5, 13, 20), 0xc96f45, place([0, 6.5, 0]), m);
  b.add('matte', cyl(8.2, 8.2, 2, 20), 0xb9613a, place([0, 13, 0]), m);
  const greens = [0x4d7c4a, 0x5e9152, 0x3f6b45];
  for (let i = 0; i < 16; i++) {
    const a = i * 2.4;
    const tilt = 0.25 + rnd() * 0.85;
    const len = 17 + rnd() * 14;
    b.add('matte', new THREE.SphereGeometry(1, 8, 6), greens[i % 3],
      place([0, len / 2, 0], [0, 0, 0], [2.6, len / 2, 0.45]), place([0, 13, 0], [tilt, a, 0]), m);
  }
}

export function addWindow(b, x, z, yaw, y = 48) {
  const m = place([x, y, z], [0, yaw, 0]);
  b.add('sky', new THREE.PlaneGeometry(44, 52), 0xffffff, place([0, 0, 0.3]), m);
  for (const sx of [-22, 0, 22]) b.add('matte', box(1.8, 54, 2), 0xfff3dc, place([sx, 0, 0.8]), m);
  for (const sy of [-26, 4, 26]) b.add('matte', box(46, 1.8, 2), 0xfff3dc, place([0, sy, 0.8]), m);
  b.add('matte', box(52, 1.6, 5), 0xfff3dc, place([0, -27.5, 2]), m);
  b.add('gold', cyl(0.6, 0.6, 72, 8), 0xc99a4e, place([0, 31, 3.4], [0, 0, Math.PI / 2]), m);
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      b.add('fabric', cyl(1.6, 1.9, 74, 8), i % 2 ? 0xd98d5f : 0xcf7f52, place([sx * (25 + i * 2.3), -6.5, 3]), m);
    }
  }
}

export function addPicture(b, x, y, z, yaw, w, h, palette) {
  const m = place([x, y, z], [0, yaw, 0]);
  b.add('matte', box(w, h, 1.4), 0x5f3d25, m);
  b.add('matte', box(w - 3, h - 3, 0.3), 0xfaf0dc, place([0, 0, 0.7]), m);
  b.add('matte', new THREE.CircleGeometry(h * 0.17, 24), palette[0], place([w * 0.1, h * 0.12, 0.9]), m);
  b.add('matte', new THREE.CircleGeometry(h * 0.3, 24, 0, Math.PI), palette[1], place([-w * 0.12, -h * 0.28, 0.92]), m);
  b.add('matte', new THREE.CircleGeometry(h * 0.22, 24, 0, Math.PI), palette[2], place([w * 0.16, -h * 0.28, 0.94]), m);
}

export function addTeddy(b, x, y, z, yaw, k) {
  const m = place([x, y, z], [0, yaw, 0], [k, k, k]);
  const fur = 0xb67a45;
  const pale = 0xe6c08f;
  const ball = (r, c, p, s) => b.add('fabric', new THREE.SphereGeometry(r, 14, 10), c, place(p, [0, 0, 0], s), m);
  ball(2.3, fur, [0, 2.3, 0], [1, 1.08, 0.92]);
  ball(1.4, pale, [0, 2.2, 1.05], [1, 1.1, 0.9]);
  ball(1.75, fur, [0, 5.4, 0.1], [1.05, 1, 1]);
  ball(0.75, pale, [0, 5, 1.55], [1.1, 0.85, 0.8]);
  ball(0.24, 0x2c1b12, [0, 5.25, 2.15]);
  for (const s of [-1, 1]) {
    ball(0.62, fur, [s * 1.35, 6.8, 0]);
    ball(0.18, 0x2c1b12, [s * 0.62, 5.8, 1.62]);
    ball(0.85, fur, [s * 2.2, 3, 0.7], [0.85, 1.5, 0.85]);
    ball(0.95, fur, [s * 1.35, 0.85, 1.9], [0.95, 0.95, 1.5]);
    ball(0.55, pale, [s * 1.4, 0.9, 3.25], [1, 1, 0.3]);
  }
}
