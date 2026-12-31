import * as THREE from 'three';
import { Batch, box, cyl, place, soft } from './models.js';

function dizzyStars(materials, y) {
  const stars = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.34), materials.star);
    star.position.set(Math.cos((i * Math.PI) / 2) * 1.9, 0, Math.sin((i * Math.PI) / 2) * 1.9);
    stars.add(star);
  }
  stars.position.y = y;
  stars.visible = false;
  return stars;
}

// ---------------------------------------------------------------------------
// The robot vacuum
// ---------------------------------------------------------------------------

export function buildVacuum(materials) {
  const group = new THREE.Group();
  const b = new Batch(1000);
  b.add('gloss', cyl(3.5, 3.7, 1.5, 36), 0x2f3440, place([0, 1.15, 0]));
  b.add('gloss', cyl(3.05, 3.5, 0.28, 36), 0x434a59, place([0, 2.02, 0]));
  b.add('matte', new THREE.TorusGeometry(3.66, 0.2, 8, 40), 0x15171c, place([0, 0.95, 0], [Math.PI / 2, 0, 0]));
  b.add('gloss', cyl(0.8, 0.95, 0.5, 20), 0x1c1f26, place([0, 2.3, 1.5]));
  // Mouth: a wide intake with teeth, on the front edge
  b.add('matte', box(4.6, 0.6, 0.5), 0x090909, place([0, 0.72, -3.3]));
  for (let i = 0; i < 9; i++) {
    b.add('matte', new THREE.ConeGeometry(0.24, 0.52, 4), 0xfff1d8, place([-2 + i * 0.5, 0.8, -3.62], [Math.PI, 0.78, 0]));
  }
  // Angry face on top, so it reads from the chase camera as well
  for (const s of [-1, 1]) {
    b.add('lamp', soft(1.25, 0.12, 0.72, 0.05, 1), 0xff3b22, place([s * 1.1, 2.2, -1.2], [0, s * -0.38, 0]));
    b.add('lamp', cyl(0.17, 0.17, 0.15, 10), 0x2a0905, place([s * 0.98, 2.23, -1.24]));
    b.add('matte', soft(1.7, 0.24, 0.3, 0.06, 1), 0x15171c, place([s * 1.12, 2.28, -0.72], [0, s * -0.42, 0]));
    b.add('lamp', soft(0.95, 0.5, 0.12, 0.05, 1), 0xff3b22, place([s * 1.35, 1.45, -3.42], [0, s * -0.38, s * 0.32]));
    b.add('matte', cyl(0.5, 0.5, 0.5, 14), 0x15171c, place([s * 3.1, 0.5, 0.4], [0, 0, Math.PI / 2]));
  }
  b.add('lamp', cyl(0.22, 0.22, 0.1, 12), 0xffb52e, place([0, 2.58, 1.5]));
  b.build(group, materials, { cast: true, receive: true }).forEach((m) => { m.frustumCulled = false; });

  const brushes = [-1, 1].map((s) => {
    const brush = new THREE.Group();
    const geo = new Batch(1000);
    for (let i = 0; i < 6; i++) geo.add('matte', box(0.09, 0.07, 1.5), 0xf2c14b, place([0, 0, 0.75]), place([0, 0, 0], [0, (i * Math.PI) / 3, 0]));
    geo.build(brush, materials);
    brush.position.set(s * 2.7, 0.2, -2.6);
    group.add(brush);
    return brush;
  });
  const stars = dizzyStars(materials, 3.7);
  group.add(stars);
  group.visible = false;
  return { group, brushes, stars };
}

// ---------------------------------------------------------------------------
// The toaster and its toast
// ---------------------------------------------------------------------------

/** One slice, lying flat and centred, butter side up. */
export function toastGeometry() {
  const slice = (k, depth) => {
    const s = new THREE.Shape();
    s.moveTo(-1.15 * k, -1.25 * k);
    s.lineTo(1.15 * k, -1.25 * k);
    s.lineTo(1.15 * k, 0.45 * k);
    s.bezierCurveTo(1.75 * k, 0.75 * k, 1.35 * k, 1.5 * k, 0.7 * k, 1.4 * k);
    s.quadraticCurveTo(0, 1.5 * k, -0.7 * k, 1.4 * k);
    s.bezierCurveTo(-1.35 * k, 1.5 * k, -1.75 * k, 0.75 * k, -1.15 * k, 0.45 * k);
    s.closePath();
    return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 1, curveSegments: 6 })
      .translate(0, 0, -depth / 2).rotateX(-Math.PI / 2);
  };
  const b = new Batch(1000);
  b.add('x', slice(1, 0.42), 0x8a4a1c);
  b.add('x', slice(0.84, 0.5), 0xe2a24c);
  b.add('x', soft(0.95, 0.24, 0.85, 0.08, 1), 0xfff0a0, place([0.1, 0.38, 0.1], [0, 0.4, 0]));
  return b.build(new THREE.Group(), { x: null })[0].geometry;
}

/** Faces +z, towards the cars behind it. */
export function buildToaster(materials) {
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);
  const b = new Batch(1000);
  b.add('gloss', soft(6.8, 4.7, 4.3, 1.3, 4), 0xd8dde0, place([0, 3, 0]));
  b.add('matte', soft(7, 0.9, 4.5, 0.4, 1), 0x2a2523, place([0, 0.9, 0]));
  b.add('matte', soft(5.4, 0.2, 2.8, 0.1, 1), 0x2a2523, place([0, 5.32, 0]));
  for (const z of [-0.72, 0.72]) b.add('lamp', box(4.4, 0.16, 0.78), 0xff6a1f, place([0, 5.38, z]));
  for (const x of [-2.6, 2.6]) for (const z of [-1.4, 1.4]) b.add('matte', cyl(0.42, 0.55, 0.7, 10), 0x2a2523, place([x, 0.35, z]));
  // Lever and dial
  b.add('matte', box(0.2, 2.6, 0.5), 0x2a2523, place([3.42, 3.2, 0]));
  b.add('gloss', soft(1, 0.6, 1.5, 0.2, 1), 0xe0392b, place([3.9, 3.9, 0]));
  b.add('gloss', cyl(0.5, 0.5, 0.4, 14), 0xe0392b, place([-3.5, 2.4, 0.6], [0, 0, Math.PI / 2]));
  // Face
  for (const s of [-1, 1]) {
    b.add('lamp', soft(1.7, 1.15, 0.2, 0.1, 1), 0xffd23a, place([s * 1.45, 3.75, 2.14], [0, 0, s * 0.2]));
    b.add('lamp', cyl(0.3, 0.3, 0.12, 12), 0x2a0905, place([s * 1.2, 3.65, 2.26], [Math.PI / 2, 0, 0]));
    b.add('matte', soft(2.3, 0.48, 0.5, 0.14, 1), 0x2a2523, place([s * 1.45, 4.5, 2.26], [0, 0, s * 0.36]));
  }
  b.add('matte', soft(4.2, 1.15, 0.2, 0.1, 1), 0x1a0f0c, place([0, 1.95, 2.14]));
  for (let i = 0; i < 6; i++) {
    b.add('matte', new THREE.ConeGeometry(0.28, 0.55, 4), 0xfff1d8, place([-1.7 + i * 0.68, 2.28, 2.24], [Math.PI, 0.78, 0]));
    if (i < 5) b.add('matte', new THREE.ConeGeometry(0.28, 0.5, 4), 0xfff1d8, place([-1.36 + i * 0.68, 1.62, 2.24], [0, 0.78, 0]));
  }
  b.build(body, materials, { cast: true, receive: true }).forEach((m) => { m.frustumCulled = false; });

  const geo = toastGeometry().rotateX(Math.PI / 2);
  const slices = [-0.72, 0.72].map((z) => {
    const mesh = new THREE.Mesh(geo, materials.matte);
    mesh.position.set(0, 5, z);
    mesh.castShadow = true;
    body.add(mesh);
    return mesh;
  });
  const stars = dizzyStars(materials, 7.2);
  group.add(stars);
  group.visible = false;
  return { group, body, slices, stars };
}

// ---------------------------------------------------------------------------
// The spider, the sand worm, the drone and the mallet. All face +z.
// ---------------------------------------------------------------------------

/** Glowing eyes with heavy brows: the family look. */
function scowl(b, x, y, z, size, color = 0xffd23a) {
  for (const s of [-1, 1]) {
    b.add('lamp', soft(1.5 * size, 1.05 * size, 0.2, 0.1, 1), color, place([s * x, y, z], [0, s * 0.18, s * 0.2]));
    b.add('lamp', cyl(0.27 * size, 0.27 * size, 0.14, 12), 0x2a0905, place([s * x * 0.85, y - 0.08, z + 0.14], [Math.PI / 2, 0, 0]));
    b.add('matte', soft(2 * size, 0.42 * size, 0.5, 0.14, 1), 0x1c1512, place([s * x, y + 0.72 * size, z + 0.06], [0, 0, s * 0.38]));
  }
}

function teeth(b, n, width, y, z, size = 1) {
  for (let i = 0; i < n; i++) b.add('matte', new THREE.ConeGeometry(0.24 * size, 0.6 * size, 4), 0xfff1d8, place([(i / (n - 1) - 0.5) * width, y, z], [Math.PI, 0.78, 0]));
}

const finish = (b, group, materials) => b.build(group, materials, { cast: true, receive: true }).forEach((m) => { m.frustumCulled = false; });

export function buildSpider(materials) {
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);
  const b = new Batch(1000);
  b.add('fabric', new THREE.SphereGeometry(2.5, 22, 16), 0x4d2a68, place([0, 3.4, -2.2], [0.2, 0, 0], [1, 0.92, 1.15]));
  b.add('fabric', new THREE.SphereGeometry(1.75, 20, 14), 0x63388a, place([0, 3, 1]));
  for (const [x, z] of [[0, -2.2], [-1.1, -3], [1.1, -3], [0, -4]]) b.add('fabric', new THREE.SphereGeometry(0.55, 10, 8), 0xffb52e, place([x, 5.35 - Math.abs(z + 2.2) * 0.32, z], [0, 0, 0], [1, 0.4, 1]));
  scowl(b, 0.78, 3.5, 2.45, 0.85);
  for (const x of [-0.35, 0.35]) b.add('lamp', new THREE.SphereGeometry(0.16, 8, 6), 0xff5a3c, place([x, 4.35, 2.05]));
  teeth(b, 2, 0.9, 2.05, 2.5, 1.5);
  finish(b, body, materials);
  const legs = [];
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) {
    const leg = new THREE.Group();
    const g = new Batch(1000);
    g.add('fabric', cyl(0.24, 0.3, 3.2, 8), 0x3a2050, place([s * 1.35, 0.75, 0], [0, 0, -s * 1.05]));
    g.add('fabric', cyl(0.1, 0.24, 4.2, 8), 0x3a2050, place([s * 3.35, -0.45, 0], [0, 0, s * 0.42]));
    g.add('fabric', new THREE.SphereGeometry(0.32, 8, 6), 0xffb52e, place([s * 2.65, 1.5, 0]));
    finish(g, leg, materials);
    leg.position.set(s * 1.1, 3, 1.2 - i * 0.8);
    leg.userData.turn = s * (0.5 - i * 0.36);
    body.add(leg);
    legs.push(leg);
  }
  const thread = new THREE.Mesh(cyl(0.07, 0.07, 60, 5).translate(0, 30, 0), new THREE.MeshBasicMaterial({ color: 0xf4f4ff }));
  thread.position.set(0, 5.4, -2.2);
  body.add(thread);
  const stars = dizzyStars(materials, 7);
  group.add(stars);
  group.visible = false;
  return { group, body, legs, thread, stars };
}

const SEGMENTS = 11;

/** Its body is a chain of segments that scene.js lays along a curve, from under the track to the head. */
export function buildWorm(materials) {
  const group = new THREE.Group();                     // the head
  const b = new Batch(1000);
  b.add('gloss', new THREE.SphereGeometry(2.7, 24, 18), 0xe0743a, place([0, 0, 0], [0, 0, 0], [1, 0.95, 1.1]));
  b.add('matte', new THREE.SphereGeometry(2, 20, 14), 0x3a0f0c, place([0, -0.75, 1.35], [0, 0, 0], [1, 0.72, 0.9]));
  scowl(b, 1.15, 1.25, 2.45, 1.05);
  teeth(b, 6, 3, -0.2, 2.95, 1.25);
  for (let i = 0; i < 5; i++) b.add('matte', new THREE.ConeGeometry(0.4, 1.2, 6), 0xffd79a, place([(i - 2) * 0.85, 2.55 - Math.abs(i - 2) * 0.35, -0.5], [-0.35, 0, -(i - 2) * 0.28]));
  finish(b, group, materials);
  const ring = new Batch(1000);
  ring.add('gloss', new THREE.SphereGeometry(2.35, 18, 12), 0xd2622c, place([0, 0, 0], [0, 0, 0], [1, 0.85, 1]));
  ring.add('gloss', new THREE.TorusGeometry(2.1, 0.4, 8, 24), 0xffb45e, place([0, 0, 0], [Math.PI / 2, 0, 0]));
  const holder = new THREE.Group();
  const [segment] = ring.build(holder, materials, { cast: true });
  const segments = Array.from({ length: SEGMENTS }, (_, i) => {
    const mesh = new THREE.Mesh(segment.geometry, segment.material);
    mesh.castShadow = true;
    mesh.visible = false;
    mesh.scale.setScalar(1 - (i / SEGMENTS) * 0.12);
    return mesh;
  });
  const stars = dizzyStars(materials, 3.9);
  group.add(stars);
  group.visible = false;
  return { group, segments, stars };
}

export function buildDrone(materials) {
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);
  const b = new Batch(1000);
  b.add('gloss', new THREE.SphereGeometry(2, 26, 16), 0x2b3050, place([0, 0, 0], [0, 0, 0], [1.25, 0.72, 1.1]));
  b.add('lamp', new THREE.TorusGeometry(2.32, 0.12, 8, 36), 0xff2fb3, place([0, 0, 0], [Math.PI / 2, 0, 0], [1, 0.94, 1]));
  b.add('gloss', new THREE.SphereGeometry(1.1, 18, 12), 0x11152c, place([0, 0.1, 1.5]));
  b.add('lamp', cyl(0.62, 0.62, 0.2, 20), 0xff3b22, place([0, 0.1, 2.52], [Math.PI / 2, 0, 0]));
  b.add('lamp', cyl(0.24, 0.24, 0.24, 14), 0xfff1d8, place([0, 0.1, 2.58], [Math.PI / 2, 0, 0]));
  for (const s of [-1, 1]) b.add('matte', soft(1.7, 0.4, 0.7, 0.14, 1), 0x0d1020, place([s * 0.8, 1.02, 1.95], [0, 0, s * 0.42]));
  b.add('lamp', new THREE.ConeGeometry(0.4, 1, 10), 0x12d8f2, place([0, -1.75, 0], [Math.PI, 0, 0]));
  const hubs = [[-3, -2], [3, -2], [-3, 2], [3, 2]];
  for (const [x, z] of hubs) {
    b.add('gloss', cyl(0.18, 0.18, Math.hypot(x, z) - 1, 8), 0x4a5078, place([0, 0, 0], [0, 0, Math.PI / 2]), place([x * 0.62, 0.2, z * 0.62], [0, Math.atan2(-z, x), 0]));
    b.add('gloss', new THREE.TorusGeometry(1.35, 0.14, 8, 26), 0x12d8f2, place([x, 0.4, z], [Math.PI / 2, 0, 0]));
    b.add('gloss', cyl(0.28, 0.34, 0.6, 10), 0x4a5078, place([x, 0.3, z]));
  }
  finish(b, body, materials);
  const blur = new THREE.MeshBasicMaterial({ color: 0xbff6ff, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide });
  const rotors = hubs.map(([x, z]) => {
    const rotor = new THREE.Mesh(new THREE.CircleGeometry(1.25, 3).rotateX(-Math.PI / 2), blur);
    rotor.position.set(x, 0.62, z);
    body.add(rotor);
    return rotor;
  });
  const stars = dizzyStars(materials, 2.6);
  body.add(stars);
  group.visible = false;
  return { group, body, rotors, stars };
}

/** A squeaky toy mallet that hops on its handle. `arm` swings the head. */
export function buildHammer(materials) {
  const group = new THREE.Group();
  const arm = new THREE.Group();
  group.add(arm);
  const b = new Batch(1000);
  b.add('gloss', cyl(0.42, 0.42, 6.4, 14), 0xffc21a, place([0, 3.2, 0]));
  b.add('gloss', cyl(0.6, 0.6, 1.8, 14), 0x5a1fb8, place([0, 0.9, 0]));
  const lay = [0, 0, Math.PI / 2];
  b.add('gloss', cyl(1.9, 1.9, 4, 28), 0xff3a5e, place([0, 7.4, 0], lay));
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) b.add('gloss', new THREE.TorusGeometry(1.95, 0.3, 8, 28), 0xffc21a, place([s * (2.2 + i * 0.45), 7.4, 0], [0, Math.PI / 2, 0]));
    b.add('gloss', cyl(2.15, 2.15, 0.6, 28), 0xff3a5e, place([s * 3.6, 7.4, 0], lay));
  }
  scowl(b, 0.95, 7.8, 1.92, 1.1);
  b.add('matte', soft(2.6, 0.8, 0.3, 0.12, 1), 0x1a0f0c, place([0, 6.35, 1.72], [0.3, 0, 0]));
  teeth(b, 5, 2.1, 6.55, 1.92);
  finish(b, arm, materials);
  const stars = dizzyStars(materials, 10.4);
  group.add(stars);
  group.visible = false;
  return { group, arm, stars };
}

/** What each villain leaves on, or drops onto, the road. */
export function strikeGeometry(kind) {
  const b = new Batch(1000);
  if (kind === 'spider') {
    for (let i = 0; i < 8; i++) b.add('x', box(0.09, 0.05, 1.9), 0xffffff, place([0, 0, 0.95]), place([0, 0, 0], [0, (i * Math.PI) / 4, 0]));
    for (const r of [0.6, 1.15, 1.7]) b.add('x', new THREE.TorusGeometry(r, 0.055, 4, 8), 0xffffff, place([0, 0, 0], [Math.PI / 2, 0, Math.PI / 8]));
  } else if (kind === 'worm') {
    b.add('x', new THREE.DodecahedronGeometry(1.25, 0), 0xb8683c, place([0, 0.7, 0], [0.3, 0.6, 0], [1.1, 0.9, 1]));
    b.add('x', new THREE.DodecahedronGeometry(0.5, 0), 0x9a5230, place([1.2, 0.25, 0.7]));
    b.add('x', new THREE.DodecahedronGeometry(0.4, 0), 0xcc8050, place([-1.1, 0.2, 0.9]));
  } else if (kind === 'drone') {
    const zig = new THREE.Shape([[0.3, 14], [-0.9, 7], [-0.1, 7], [-0.7, 0], [1, 8.6], [0.25, 8.6], [1.1, 14]].map(([x, y]) => new THREE.Vector2(x, y)));
    b.add('x', new THREE.ExtrudeGeometry(zig, { depth: 0.3, bevelEnabled: false }).translate(0, 0, -0.15), 0xffffff);
  } else {
    const lay = [Math.PI / 2, 0, 0];
    b.add('x', cyl(1.75, 1.75, 0.7, 26), 0xff3a5e, place([0, 0.35, 0]));
    b.add('x', cyl(1.45, 1.45, 3, 24), 0xff3a5e, place([0, 2.2, 0]));
    for (const y of [0.9, 1.3]) b.add('x', new THREE.TorusGeometry(1.6, 0.25, 8, 26), 0xffc21a, place([0, y, 0], lay));
    b.add('x', cyl(1.75, 1.75, 0.7, 26), 0xff3a5e, place([0, 4, 0]));
    b.add('x', cyl(0.35, 0.35, 5, 12), 0xffc21a, place([0, 2.2, -3.6], [Math.PI / 2, 0, 0]));
  }
  return b.build(new THREE.Group(), { x: null })[0].geometry;
}
