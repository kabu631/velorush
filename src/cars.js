import * as THREE from 'three';
import { Batch, box, canvasTexture, cyl, place, soft } from './models.js';

const DARK = 0x24211f;
const CHROME = 0xd5d8dc;
const LENS = 0xfff3c4;

/**
 * Body shells as side profiles of [forward, up] points, plus:
 *   width, cabinWidth   metres across
 *   roof    [width, length, height, z] of the roof panel
 *   wheels  [half track, front z, rear z, radius, tyre width]
 *   lights  [half spacing, height, front z, rear z]
 *   plate   distance of the number roundels from the middle
 */
const BODIES = {
  muscle: {
    shell: [[-1.18, -0.06], [1.12, -0.1], [1.2, 0.08], [1.02, 0.24], [0.3, 0.32], [-0.95, 0.38], [-1.2, 0.26]], width: 1.16,
    cabin: [[-0.78, 0.34], [0.42, 0.3], [0.02, 0.68], [-0.55, 0.7]], cabinWidth: 0.9, roof: [0.88, 0.58, 0.735, 0.26],
    wheels: [0.7, -0.8, 0.8, 0.36, 0.28], lights: [0.4, 0.08, -1.2, 1.26], plate: 0.588,
  },
  speedster: {
    shell: [[-1.2, -0.06], [1.32, -0.12], [1.36, -0.02], [0.5, 0.22], [-0.7, 0.4], [-1.22, 0.32]], width: 1.1,
    cabin: [[-0.62, 0.34], [0.5, 0.2], [0.02, 0.52], [-0.36, 0.56]], cabinWidth: 0.76, roof: [0.68, 0.34, 0.585, 0.19],
    wheels: [0.7, -0.84, 0.78, 0.35, 0.26], lights: [0.38, 0.04, -1.27, 1.25], plate: 0.56,
  },
  offroad: {
    shell: [[-1.1, 0.12], [1.06, 0.1], [1.12, 0.46], [0.94, 0.58], [0.2, 0.6], [-1.12, 0.56]], width: 1.04,
    cabin: [[-0.42, 0.56], [0.54, 0.56], [0.36, 1.02], [-0.36, 1.04]], cabinWidth: 0.94, roof: [0.98, 0.84, 1.07, 0],
    wheels: [0.74, -0.78, 0.78, 0.46, 0.34], lights: [0.36, 0.36, -1.14, 1.18], plate: 0.53,
  },
  drift: {
    shell: [[-1.18, -0.08], [1.18, -0.1], [1.26, 0.06], [1.06, 0.22], [0.42, 0.3], [-0.9, 0.38], [-1.2, 0.34]], width: 1.1,
    cabin: [[-0.95, 0.36], [0.5, 0.28], [0.12, 0.64], [-0.45, 0.68]], cabinWidth: 0.88, roof: [0.84, 0.54, 0.705, 0.17],
    wheels: [0.74, -0.82, 0.78, 0.36, 0.32], lights: [0.42, 0.1, -1.24, 1.24], plate: 0.56,
  },
  tank: {
    shell: [[-1.2, 0.02], [1.16, 0], [1.26, 0.3], [1.1, 0.5], [0.4, 0.56], [-1.2, 0.58]], width: 1.24,
    cabin: [[-0.7, 0.54], [0.34, 0.54], [0.16, 0.86], [-0.58, 0.88]], cabinWidth: 1.04, roof: [1.06, 0.72, 0.91, 0.22],
    wheels: [0.8, -0.78, 0.78, 0.44, 0.4], lights: [0.46, 0.3, -1.28, 1.28], plate: 0.63,
  },
  formula: {
    shell: [[-1.1, -0.1], [1.5, -0.14], [1.52, -0.06], [0.7, 0.1], [0.1, 0.2], [-0.5, 0.34], [-1.12, 0.2]], width: 0.52,
    cabin: [[-0.86, 0.24], [-0.1, 0.26], [-0.18, 0.58], [-0.4, 0.62]], cabinWidth: 0.26, roof: null,
    wheels: [0.8, -0.92, 0.82, 0.38, 0.34], lights: [0.14, 0.02, -1.42, 1.2], plate: 0.56,
  },
  hyper: {
    shell: [[-1.26, -0.1], [1.42, -0.14], [1.46, -0.08], [0.76, 0.12], [-0.5, 0.34], [-1.3, 0.24]], width: 1.16,
    cabin: null, cabinWidth: 0, roof: null,
    wheels: [0.72, -0.88, 0.84, 0.37, 0.3], lights: [0.42, 0.0, -1.32, 1.32], plate: 0.59,
  },
};

/** The parts that make each car itself. p(material, geometry, colour, position, rotation, scale) */
const DETAILS = {
  muscle(p, { color, trim }) {
    p('paint', soft(0.4, 0.16, 0.5, 0.06, 1), DARK, [0, 0.36, -0.62]);           // bonnet scoop
    p('paint', box(0.32, 0.08, 0.03), 0x050505, [0, 0.38, -0.88]);
    for (const x of [-0.17, 0.17]) p('body', box(0.16, 0.02, 1.0), trim, [x, 0.335, -0.5], [0.1, 0, 0]);
    wing(p, 0.72, 1.06, trim, 1.3);
    for (const x of [-0.6, 0.6]) p('chrome', cyl(0.06, 0.06, 0.9, 10), CHROME, [x, -0.1, 0.1], [Math.PI / 2, 0, 0]);
  },
  speedster(p, { color, trim }) {
    p('body', box(0.2, 0.02, 1.0), trim, [0, 0.24, -0.72], [0.2, 0, 0]);
    p('paint', soft(1.34, 0.05, 0.3, 0.02, 1), DARK, [0, -0.12, -1.3]);         // splitter
    for (const x of [-0.5, 0.5]) p('body', soft(0.06, 0.34, 0.5, 0.02, 1), trim, [x, 0.52, 0.98], [-0.25, 0, x * 0.4]);  // tail fins
    for (const x of [-0.58, 0.58]) p('paint', soft(0.06, 0.16, 0.42, 0.03, 1), 0x0b0b0c, [x, 0.12, 0.3]);
    p('body', soft(1.0, 0.05, 0.26, 0.02, 1), trim, [0, 0.62, 1.1]);
  },
  offroad(p, { trim }) {
    p('chrome', soft(1.1, 0.1, 0.1, 0.04, 1), DARK, [0, 1.17, -0.06]);          // roof bar and lamps
    for (const x of [-0.36, -0.12, 0.12, 0.36]) p('lamp', new THREE.SphereGeometry(0.09, 8, 6), LENS, [x, 1.17, -0.13]);
    for (const x of [-0.49, 0.49]) p('paint', soft(0.09, 0.2, 0.8, 0.03, 1), trim, [x, 0.68, 0.76]);
    p('chrome', cyl(0.05, 0.05, 1.0, 8), CHROME, [0, 0.3, -1.3], [0, 0, Math.PI / 2]);     // bull bar
    p('chrome', cyl(0.05, 0.05, 1.0, 8), CHROME, [0, 0.12, -1.3], [0, 0, Math.PI / 2]);
    for (const x of [-0.34, 0.34]) p('chrome', cyl(0.05, 0.05, 0.42, 8), CHROME, [x, 0.22, -1.3]);
    p('paint', cyl(0.36, 0.36, 0.2, 18), DARK, [0, 0.62, 1.2], [Math.PI / 2, 0, 0]);       // spare wheel
    p('paint', cyl(0.18, 0.18, 0.22, 14), trim, [0, 0.62, 1.2], [Math.PI / 2, 0, 0]);
  },
  drift(p, { color, trim }) {
    for (const z of [-0.82, 0.78]) for (const x of [-0.66, 0.66]) p('body', soft(0.3, 0.2, 0.92, 0.09, 2), color, [x, 0.2, z]);  // wide arches
    wing(p, 0.96, 1.12, trim, 1.46);
    p('paint', soft(1.36, 0.05, 0.36, 0.02, 1), DARK, [0, -0.13, -1.24]);
    for (const x of [-0.24, 0, 0.24]) p('paint', box(0.14, 0.03, 0.26), 0x0b0b0c, [x, 0.34, -0.66], [0.1, 0, 0]);       // vents
    p('body', box(0.92, 0.02, 0.14), trim, [0, 0.33, -0.36], [0.1, 0, 0]);
  },
  tank(p, { color, trim }) {
    p('paint', soft(1.5, 0.42, 0.12, 0.05, 1), trim, [0, 0.12, -1.34], [-0.28, 0, 0]);     // plough
    for (let i = 0; i < 5; i++) p('paint', box(0.12, 0.4, 0.02), DARK, [-0.56 + i * 0.28, 0.12, -1.415], [-0.28, 0, 0.5]);
    for (const x of [-0.66, 0.66]) {
      p('chrome', cyl(0.09, 0.09, 0.74, 12), CHROME, [x * 0.92, 0.92, 0.72]);              // stacks
      p('paint', cyl(0.095, 0.095, 0.05, 12), 0x0b0b0c, [x * 0.92, 1.3, 0.72]);
      p('body', soft(0.34, 0.14, 2.3, 0.05, 1), color, [x * 1.18, 0.46, 0]);               // track guards
      for (const z of [-0.9, -0.45, 0, 0.45, 0.9]) p('chrome', new THREE.SphereGeometry(0.045, 6, 5), CHROME, [x * 1.18, 0.54, z]);
    }
    p('paint', soft(0.5, 0.18, 0.5, 0.05, 1), trim, [0, 1.02, 0.22]);
  },
  formula(p, { color, trim }) {
    for (const x of [-0.42, 0.42]) p('body', soft(0.42, 0.24, 1.0, 0.1, 2), color, [x, 0.02, 0.25]);   // side pods
    for (const x of [-0.42, 0.42]) p('paint', box(0.3, 0.14, 0.04), 0x0b0b0c, [x, 0.05, -0.27]);
    p('body', soft(1.7, 0.05, 0.34, 0.02, 1), trim, [0, -0.13, -1.46]);                    // front wing
    for (const x of [-0.84, 0.84]) p('body', soft(0.05, 0.2, 0.42, 0.02, 1), color, [x, -0.06, -1.44]);
    wing(p, 0.72, 1.12, trim, 1.3, 0.62);
    p('lamp', new THREE.SphereGeometry(0.17, 14, 10), trim, [0, 0.38, -0.02]);              // helmet
    p('paint', box(0.2, 0.07, 0.06), 0x0b0b0c, [0, 0.39, -0.16]);
    p('chrome', new THREE.TorusGeometry(0.25, 0.035, 6, 16, Math.PI), DARK, [0, 0.42, -0.12], [-Math.PI / 2 + 0.15, 0, 0]);
    for (const z of [-0.92, 0.82]) for (const x of [-0.45, 0.45]) p('chrome', cyl(0.03, 0.03, 0.66, 6), DARK, [x, -0.02, z], [0, 0, Math.PI / 2]);
  },
  hyper(p, { color, trim }) {
    p('window', new THREE.SphereGeometry(0.5, 22, 14, 0, Math.PI * 2, 0, Math.PI / 2), 0x16222e, [0, 0.16, -0.06], [0, 0, 0], [0.84, 0.86, 1.5]);
    for (const x of [-0.6, 0.6]) {
      p('lamp', box(0.03, 0.05, 1.5), 0x5cf2ff, [x * 1.0, 0.0, 0]);                        // light strips
      p('body', soft(0.08, 0.3, 0.7, 0.03, 1), trim, [x * 0.86, 0.42, 0.9], [-0.3, 0, -x * 0.45]);
      for (const z of [-0.88, 0.84]) p('body', soft(0.28, 0.12, 0.86, 0.06, 2), color, [x * 1.1, 0.27, z]);
    }
    p('lamp', box(0.9, 0.035, 0.03), 0x5cf2ff, [0, 0.02, -1.44]);
    p('paint', soft(1.4, 0.05, 0.4, 0.02, 1), DARK, [0, -0.15, -1.3]);
    p('body', box(0.1, 0.02, 1.0), trim, [0, 0.235, -0.92], [0.17, 0, 0]);
  },
};

function wing(p, y, z, color, span, spread = 0.84) {
  for (const x of [-spread / 2, spread / 2]) p('paint', box(0.07, y - 0.32, 0.12), DARK, [x, (y + 0.32) / 2, z - 0.03]);
  p('body', soft(span, 0.07, 0.38, 0.03, 1), color, [0, y, z], [0.14, 0, 0]);
  for (const s of [-1, 1]) p('body', soft(0.05, 0.2, 0.42, 0.02, 1), color, [(s * span) / 2, y, z]);
}

const EXTRAS = {
  flag(p, top) {
    p('chrome', cyl(0.018, 0.018, 0.9, 6), CHROME, [0.38, 0.7, 0.95]);
    p('paint', box(0.02, 0.22, 0.36), 0xffc21a, [0.38, 1.04, 1.14]);
    p('paint', box(0.022, 0.07, 0.36), 0xe0392b, [0.38, 1.04, 1.14]);
  },
  horns(p, top) {
    for (const s of [-1, 1]) {
      p('paint', new THREE.ConeGeometry(0.12, 0.34, 10), 0xfff1d8, [s * 0.4, top + 0.1, 0.12], [0, 0, -s * 0.9]);
      p('paint', new THREE.ConeGeometry(0.075, 0.3, 10), 0xfff1d8, [s * 0.58, top + 0.28, 0.12], [0, 0, -s * 0.1]);
    }
  },
  crown(p, top) {
    p('gold', new THREE.CylinderGeometry(0.27, 0.25, 0.14, 20, 1, true), 0xffc21a, [0, top + 0.08, 0.15]);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      p('gold', new THREE.ConeGeometry(0.075, 0.2, 6), 0xffc21a, [Math.cos(a) * 0.25, top + 0.22, 0.15 + Math.sin(a) * 0.25]);
      p('lamp', new THREE.SphereGeometry(0.035, 8, 6), 0xff3a5e, [Math.cos(a) * 0.25, top + 0.33, 0.15 + Math.sin(a) * 0.25]);
    }
  },
};

const plates = new Map();
function plateMaterial(number) {
  if (!plates.has(number)) {
    plates.set(number, new THREE.MeshStandardMaterial({
      transparent: true, roughness: 0.4,
      map: canvasTexture(64, 64, (ctx) => {
        ctx.fillStyle = '#fff6e4';
        ctx.beginPath(); ctx.arc(32, 32, 30, 0, 7); ctx.fill();
        ctx.fillStyle = '#2a1c14';
        ctx.font = '900 44px "Trebuchet MS", "Segoe UI", sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(number, 32, 35);
      }),
    }));
  }
  return plates.get(number);
}

/**
 * Builds one car. look: { vehicle, color, trim, metal, extra }.
 * The car faces -z and its origin is 0.42 m above the road.
 */
export function buildCar({ vehicle, color, trim, metal = false, extra = 'none' }, number, materials) {
  const spec = BODIES[vehicle];
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);
  const b = new Batch(1000);
  const finish = { body: metal ? 'metal' : 'paint' };
  const p = (material, geo, tone, pos, rot, scale) => b.add(finish[material] || material, geo, tone, place(pos, rot, scale));
  const shell = (points, width, bevel) => {
    const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
    const geo = new THREE.ExtrudeGeometry(shape, { depth: width - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, steps: 1 });
    return geo.translate(0, 0, -(width - bevel * 2) / 2).rotateY(Math.PI / 2);
  };
  const shade = new THREE.Color(color).multiplyScalar(0.72);
  const [half, front, rear, radius, tyre] = spec.wheels;
  const axle = radius - 0.42;

  p('body', shell(spec.shell, spec.width, 0.06), color);
  if (spec.cabin) p('window', shell(spec.cabin, spec.cabinWidth, 0.06), vehicle === 'formula' ? color : 0x1b2630);
  if (spec.roof) {
    const [w, l, y, z] = spec.roof;
    p('body', soft(w, 0.07, l, 0.03, 1), color, [0, y, z]);
    for (const x of [-0.17, 0.17]) p('body', box(0.16, 0.02, l - 0.06), trim, [x, y + 0.045, z]);
  }
  if (vehicle !== 'formula') {
    for (const x of [-1, 1]) for (const z of [front, rear]) {
      b.add('paint', new THREE.CylinderGeometry(radius + 0.09, radius + 0.09, 0.3, 14, 1, false, -Math.PI / 2, Math.PI), shade,
        place([0, 0, 0], [0, 0, Math.PI / 2]), place([x * (half - 0.09), axle, z]));
    }
  }
  p('paint', soft(spec.width * 0.86, 0.1, 2.1, 0.04, 1), DARK, [0, -0.15, 0]);
  DETAILS[vehicle](p, { color, trim });

  const [lx, ly, lz0, lz1] = spec.lights;
  for (const s of [-1, 1]) {
    p('chrome', new THREE.TorusGeometry(0.12, 0.03, 6, 14), CHROME, [s * lx, ly, lz0]);
    p('lamp', new THREE.SphereGeometry(0.12, 10, 8), LENS, [s * lx, ly, lz0], [0, 0, 0], [1, 0.9, 0.5]);
  }
  const pipes = vehicle === 'formula' ? [0] : [-0.26, 0.26];
  const pipeY = vehicle === 'offroad' ? 0.16 : 0.03;
  for (const x of pipes) p('chrome', cyl(0.085, 0.085, 0.24, 10), CHROME, [x, pipeY, lz1 + 0.07], [Math.PI / 2, 0, 0]);
  const top = spec.roof ? spec.roof[2] + 0.04 : vehicle === 'hyper' ? 0.56 : 0.6;
  EXTRAS[extra]?.(p, top);
  b.build(body, materials, { cast: true, receive: true }).forEach((m) => { m.frustumCulled = false; });

  // Tail lights have their own material, so they can flare under braking.
  const brakeMaterial = new THREE.MeshBasicMaterial({ color: 0xff4a2e });
  const tail = [-1, 1].map((s) => {
    const mesh = new THREE.Mesh(soft(vehicle === 'formula' ? 0.12 : 0.28, 0.1, 0.05, 0.02, 1), brakeMaterial);
    mesh.position.set(s * lx, ly + 0.14, lz1);
    body.add(mesh);
    return mesh;
  });

  for (const s of [-1, 1]) {
    const plate = new THREE.Mesh(new THREE.CircleGeometry(0.18, 20), plateMaterial(number));
    plate.position.set(s * (spec.plate + 0.004), vehicle === 'formula' ? 0.03 : vehicle === 'offroad' || vehicle === 'tank' ? 0.34 : 0.14, vehicle === 'formula' ? 0.3 : 0.02);
    plate.rotation.y = (s * Math.PI) / 2;
    if (vehicle === 'formula') plate.position.x = s * 0.635;
    if (vehicle === 'formula') plate.scale.setScalar(0.62);
    body.add(plate);
  }

  // Wheels: tyre, rim, spokes and hub
  const wb = new Batch(1000);
  const lay = place([0, 0, 0], [0, 0, Math.PI / 2]);
  wb.add('paint', cyl(radius, radius, tyre * 0.72, 22), 0x1d1a19, lay);
  for (const s of [-1, 1]) wb.add('paint', new THREE.CylinderGeometry(radius * (s < 0 ? 0.86 : 1), radius * (s < 0 ? 1 : 0.86), tyre * 0.14, 22), 0x1d1a19, lay, place([-s * tyre * 0.43, 0, 0]));
  if (radius > 0.42) for (let i = 0; i < 14; i++) wb.add('paint', box(tyre * 0.8, 0.05, 0.07), 0x1d1a19, place([0, radius + 0.01, 0]), place([0, 0, 0], [(i / 14) * Math.PI * 2, 0, 0]));
  wb.add('chrome', cyl(radius * 0.66, radius * 0.66, tyre * 1.01, 20), 0x3a3d44, lay);
  for (const s of [-1, 1]) wb.add('chrome', new THREE.TorusGeometry(radius * 0.63, 0.025, 6, 22), CHROME, place([s * tyre * 0.51, 0, 0], [0, Math.PI / 2, 0]));
  for (let i = 0; i < 6; i++) wb.add('paint', box(tyre * 1.05, radius * 0.6, 0.06), trim, place([0, radius * 0.31, 0]), place([0, 0, 0], [(i / 6) * Math.PI * 2, 0, 0]));
  wb.add('chrome', cyl(radius * 0.18, radius * 0.18, tyre * 1.12, 10), CHROME, lay);
  const holder = new THREE.Group();
  const wheelMeshes = wb.build(holder, materials, { cast: true });
  const wheels = [[-half, front], [half, front], [-half, rear], [half, rear]].map(([x, z]) => {
    const pivot = new THREE.Group();
    const spin = new THREE.Group();
    for (const m of wheelMeshes) {
      const mesh = new THREE.Mesh(m.geometry, m.material);
      mesh.castShadow = true;
      spin.add(mesh);
    }
    pivot.position.set(x, axle, z);
    pivot.add(spin);
    group.add(pivot);
    return { pivot, spin, x, z };
  });

  let propeller = null;
  if (extra === 'propeller') {
    propeller = new THREE.Group();
    const g = new Batch(1000);
    g.add('chrome', cyl(0.03, 0.03, 0.24, 8), CHROME, place([0, 0.1, 0]));
    for (const s of [-1, 1]) g.add('paint', soft(0.5, 0.025, 0.13, 0.01, 1), s < 0 ? 0xe0392b : 0xffc21a, place([s * 0.26, 0.22, 0], [s * 0.3, 0, 0]));
    g.build(propeller, materials, { cast: true });
    propeller.position.set(0, top, 0.15);
    body.add(propeller);
  }

  const flames = pipes.map((x) => {
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.13, 1, 8).translate(0, 0.5, 0).rotateX(Math.PI / 2), materials.flame);
    flame.position.set(x, pipeY, lz1 + 0.18);
    flame.visible = false;
    body.add(flame);
    return flame;
  });
  const bubble = new THREE.Mesh(new THREE.SphereGeometry(1.9, 24, 16), materials.bubble);
  bubble.visible = false;
  group.add(bubble);
  return {
    group, body, wheels, flames, bubble, tail, brakeMaterial, propeller, axle, radius,
    lean: 0, dive: 0, sink: 0, sinkV: 0, wasAir: false, ghostly: false,
  };
}

/** Swaps every solid part of a car for a see-through one, or back again. */
export function setGhost(car, on, material) {
  if (car.ghostly === on) return;
  car.ghostly = on;
  car.group.traverse((o) => {
    if (!o.isMesh || o === car.bubble || car.flames.includes(o)) return;
    if (on) { o.userData.solid = o.material; o.material = material; o.castShadow = false; }
    else { o.material = o.userData.solid; o.castShadow = true; }
  });
}

/** Frees a car's own geometry. Shared materials stay. */
export function disposeCar(car) {
  car.group.removeFromParent();
  car.group.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
  car.brakeMaterial.dispose();
}
