import * as THREE from 'three';
import { Batch, box, canvasTexture, cyl, place } from './models.js';
import { addProp } from './rooms.js';
import { HALF_WIDTH } from './track.js';

const RAIL_WIDTH = 0.4;
const RAIL_HEIGHT = 0.8;
const OUTER = HALF_WIDTH + RAIL_WIDTH;
const CHUNK = 40;
const SLICES = 16;                                     // across a deck, where two meet
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const _v = V(0, 0, 0);
const _p = V(0, 0, 0);

/** Is the world point over (or level with) this strip of deck? */
function onDeck(route, p) {
  let best = Infinity;
  let k = 0;
  for (let i = 0; i < route.count; i++) {
    const d = route.pos[i].distanceToSquared(p);
    if (d < best) { best = d; k = i; }
  }
  if (best > 100) return false;
  _p.copy(p).sub(route.pos[k]);
  return Math.abs(_p.dot(route.right[k])) < HALF_WIDTH + 0.1 && Math.abs(_p.dot(route.up[k])) < 1.6 && Math.abs(_p.dot(route.fwd[k])) < 1.5;
}

/** Vertices for one material, grown face by face. */
class Faces {
  constructor() { Object.assign(this, { pos: [], uv: [], rgb: [], index: [] }); this.color = new THREE.Color(); }

  quad(points, uvs, color) {
    const base = this.pos.length / 3;
    points.forEach((p, i) => { this.pos.push(p.x, p.y, p.z); this.uv.push(...uvs[i]); });
    this.color.set(color);
    for (let k = 0; k < 4; k++) this.color.toArray(this.rgb, this.rgb.length);
    this.index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  build(scene, material, shadow) {
    if (!this.index.length) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.rgb, 3));
    geo.setIndex(this.index);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, material);
    mesh.castShadow = shadow;
    mesh.receiveShadow = shadow;
    if (!shadow) mesh.renderOrder = 1;
    scene.add(mesh);
  }
}

/** Sweeps the track's cross-section along the circuit or one of its shortcuts. */
function buildRibbon(scene, track, route, materials) {
  const main = route === track;
  const { deck: DECK, under: UNDER, rail: RAIL, stripe } = track.def.colors;
  const railMaterial = track.def.night ? materials.lamp : materials.track;
  const count = main ? track.count : route.count - 1;
  const sOf = (i) => (main ? i * track.step : route.along(i / (route.count - 1)));
  const at = (i, u, h) => {
    const k = main ? i % track.count : i;
    return route.pos[k].clone().addScaledVector(route.right[k], u).addScaledVector(route.up[k], h);
  };
  // No rail where another strip of deck joins on.
  const others = main ? track.branches : [track];
  const nearFork = (i) => (main
    ? track.branches.some((b) => Math.min(Math.abs(track.delta(b.from, sOf(i))), Math.abs(track.delta(b.to, sOf(i)))) < 60)
    : i < 60 || i > route.count - 60);
  const rails = [];
  const drop = [];
  for (let i = 0; i <= count; i++) {
    const s = sOf(i);
    const fork = nearFork(i);
    rails.push([-1, 1].map((side) => {
      if (route.isOpen(s, side)) return 0.02;
      return fork && others.some((o) => onDeck(o, at(i, side * (HALF_WIDTH + 0.2), 0))) ? -0.05 : RAIL_HEIGHT;
    }));
    // Which slices of a shortcut's deck lie on the main one. They are left out, so there is only ever one surface.
    drop.push(!main && fork ? Array.from({ length: SLICES + 1 }, (_, k) => onDeck(track, at(i, (k / SLICES * 2 - 1) * HALF_WIDTH, 0))) : null);
  }
  const section = (i) => {
    const [l, r] = rails[i];
    const w = HALF_WIDTH;
    const low = drop[i]?.some(Boolean) ? 0.07 : 0;
    // With its rail gone, the edge is just more road.
    const [left, right] = [l, r].map((h, k) => (h < 0.1 && !route.isOpen(sOf(i), k * 2 - 1) ? DECK : RAIL));
    return [
      [[-OUTER, -0.45], [-OUTER, l - low], RAIL], [[-OUTER, l - low], [-w, l - low], left], [[-w, l - low], [-w, -low], left], [[-w, -low], [w, -low], DECK],
      [[w, -low], [w, r - low], right], [[w, r - low], [OUTER, r - low], right], [[OUTER, r - low], [OUTER, -0.45], RAIL], [[OUTER, -0.45], [-OUTER, -0.45], UNDER],
    ];
  };
  const inGlass = (s) => main && track.glass.some((g) => track.between(s, g.from, g.to));
  for (let start = 0; start < count; start += CHUNK) {
    const solid = new Faces();
    const rail = track.def.night ? new Faces() : solid;
    const glass = new Faces();
    for (let i = start; i < Math.min(start + CHUNK, count); i++) {
      if (main && track.gapFlag[i]) continue;
      if (main && track.gapFlag[(i + 1) % track.count]) {
        solid.quad([at(i, -OUTER, -0.45), at(i, -OUTER, 0), at(i, OUTER, 0), at(i, OUTER, -0.45)], [[0, 0], [0, 0], [0, 0], [0, 0]], RAIL);
        continue;
      }
      const a = section(i);
      const c = section(i + 1 > count ? 0 : i + 1);
      const v0 = (i * track.step) / 6;
      const v1 = ((i + 1) * track.step) / 6;
      const clear = inGlass(sOf(i));
      const [here, next] = [drop[i], drop[i + 1]];
      const shared = here && next && (here.some(Boolean) || next.some(Boolean));
      if (shared && here.every(Boolean) && next.every(Boolean)) continue;
      a.forEach(([p0, p1, tone], f) => {
        if (shared && f === 3) {
          for (let k = 0; k < SLICES; k++) {
            if (here[k] && here[k + 1] && next[k] && next[k + 1]) continue;
            const corner = (j, flags, n) => at(j, (n / SLICES * 2 - 1) * HALF_WIDTH, flags[n] ? -0.07 : 0);
            const [x0, x1] = [k / SLICES, (k + 1) / SLICES];
            solid.quad([corner(i, here, k), corner(i, here, k + 1), corner(i + 1, next, k + 1), corner(i + 1, next, k)], [[x0, v0], [x1, v0], [x1, v1], [x0, v1]], DECK);
          }
          return;
        }
        const [q0, q1] = c[f];
        const points = [at(i, ...p0), at(i, ...p1), at(i + 1, ...q1), at(i + 1, ...q0)];
        const uvs = [[0, v0], [1, v0], [1, v1], [0, v1]];
        if (tone !== RAIL) (clear ? glass : solid).quad(points, uvs, clear ? 0xffffff : tone);
        // Candy-striped rails on corners, so bends can be read early.
        else rail.quad(points, uvs, (Math.abs(route.bend[i % route.count]) > 0.02 || !main) && Math.floor(i / 4) % 2 ? stripe : RAIL);
      });
    }
    solid.build(scene, materials.track, true);
    if (rail !== solid) rail.build(scene, railMaterial, false);
    glass.build(scene, materials.glass, false);
  }
}

function stands(b, track, route) {
  const { stand, foot } = track.def.colors;
  const main = route === track;
  const others = [track, ...track.branches];
  for (let i = main ? 6 : 26; i < route.count - (main ? 0 : 20); i += 17) {
    if ((main && (track.stick[i] || track.gapFlag[i])) || route.up[i].y < 0.85) continue;
    const p = route.pos[i];
    // Never through a lower stretch of track.
    if (others.some((o) => o.pos.some((q) => q.y < p.y - 3 && Math.hypot(q.x - p.x, q.z - p.z) < 8))) continue;
    const top = track.def.tops.find((o) => Math.abs(p.x - o.x) < o.w / 2 - 1 && Math.abs(p.z - o.z) < o.d / 2 - 1 && p.y > o.y);
    const base = top ? top.y : track.def.floor;
    const h = p.y - 0.5 - base;
    if (h < 0.6) continue;
    b.add('gloss', cyl(0.55, 0.55, h, 10), stand, place([p.x, base + h / 2, p.z]));
    b.add('gloss', cyl(1.7, 1.9, 0.5, 16), foot, place([p.x, base + 0.25, p.z]));
    b.add('gloss', box(5, 0.4, 1), foot, new THREE.Matrix4().compose(_v.copy(p).addScaledVector(route.up[i], -0.66).clone(), route.quat[i], V(1, 1, 1)));
  }
}

/** A gantry round every loop, hoops round every corkscrew. */
function loopFrames(b, track) {
  const { stand, foot, rail } = track.def.colors;
  let i = 0;
  while (i < track.count) {
    if (!track.stick[i]) { i++; continue; }
    const first = i;
    const kind = track.loopKind[i];
    while (i < track.count && track.loopKind[i] === kind) i++;
    const last = i - 1;
    const mid = track.centre[Math.round((first + last) / 2)];
    const radius = track.centre[first].y - track.pos[first].y;
    const under = track.def.tops.find((o) => Math.abs(mid.x - o.x) < o.w / 2 && Math.abs(mid.z - o.z) < o.d / 2);
    const base = under ? under.y : track.def.floor;
    if (kind === 'loop') {
      const top = mid.y + radius + 2.4;
      const [z0, z1] = [Math.min(track.pos[first].z, track.pos[last].z) - 8.5, Math.max(track.pos[first].z, track.pos[last].z) + 8.5];
      for (const z of [z0, z1]) {
        b.add('gloss', cyl(0.6, 0.6, top - base, 12), stand, place([mid.x, (top + base) / 2, z]));
        b.add('gloss', cyl(2, 2.2, 0.5, 16), foot, place([mid.x, base + 0.25, z]));
      }
      b.add('gloss', cyl(0.6, 0.6, z1 - z0 + 1.2, 12), stand, place([mid.x, top, (z0 + z1) / 2], [Math.PI / 2, 0, 0]));
      continue;
    }
    for (const t of [0.08, 0.36, 0.64, 0.92]) {
      const c = track.centre[Math.round(first + (last - first) * t)];
      const r = radius + 4.6;
      b.add('gloss', new THREE.TorusGeometry(r, 0.45, 10, 44), rail, place([c.x, c.y, c.z], [0, Math.PI / 2, 0]));
      const h = c.y - r - base;
      if (h > 0.6) {
        b.add('gloss', cyl(0.6, 0.6, h, 12), stand, place([c.x, base + h / 2, c.z]));
        b.add('gloss', cyl(2, 2.2, 0.5, 16), foot, place([c.x, base + 0.25, c.z]));
      }
    }
  }
}

const words = (text, bg, fg, w = 512, h = 128, size = 76) => canvasTexture(w, h, (c) => {
  c.fillStyle = bg;
  c.fillRect(0, 0, w, h);
  c.strokeStyle = fg;
  c.lineWidth = 8;
  c.strokeRect(8, 8, w - 16, h - 16);
  c.fillStyle = fg;
  c.font = `900 ${size}px "Trebuchet MS", "Segoe UI", sans-serif`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(text, w / 2, h / 2 + 5);
});

/** A signboard on two posts, facing the oncoming cars. */
function sign(scene, b, track, s, u, texture, w, h, y) {
  const at = track.point(s, u, 0).clone();
  const q = track.orientation(s).clone();
  const m = new THREE.Matrix4().compose(at, q, V(1, 1, 1));
  for (const x of [-w * 0.38, w * 0.38]) b.add('gloss', cyl(0.16, 0.16, y + 1.4, 8), track.def.colors.stand, place([x, (y - 1.4) / 2, -0.15]), m);
  const board = new THREE.Mesh(box(w, h, 0.22), new THREE.MeshStandardMaterial({ map: texture, roughness: 0.5, emissive: 0xffffff, emissiveMap: texture, emissiveIntensity: track.def.night ? 0.9 : 0.15 }));
  board.position.copy(at).add(V(0, y, 0).applyQuaternion(q));
  board.quaternion.copy(q);
  board.castShadow = true;
  scene.add(board);
}

/** Everything fixed to the track. Returns the obstacles that slide about: [{ prop, group }]. */
export function buildCircuit(scene, track, materials) {
  const { rail: RAIL, stand } = track.def.colors;
  for (const route of [track, ...track.branches]) buildRibbon(scene, track, route, materials);
  const b = new Batch(120);
  for (const route of [track, ...track.branches]) stands(b, track, route);
  loopFrames(b, track);

  // Checkpoint gates
  const css = `#${new THREE.Color(RAIL).getHexString()}`;
  track.checkpoints.slice(0, -1).forEach((s, i) => {
    const m = new THREE.Matrix4().compose(track.point(s, 0, 0).clone(), track.orientation(s).clone(), V(1, 1, 1));
    for (const x of [-1, 1]) {
      b.add('gloss', cyl(0.26, 0.26, 7, 10), stand, place([x * 6.9, 2.9, 0]), m);
      b.add('lamp', cyl(0.3, 0.3, 2.4, 10), 0x5cf2c0, place([x * 6.9, 3.4, 0]), m);
    }
    b.add('gloss', box(14, 0.3, 0.3), stand, place([0, 6.4, 0]), m);
    const board = new THREE.Mesh(box(5, 1.2, 0.3), new THREE.MeshStandardMaterial({ map: words(`CHECKPOINT ${i + 1}`, '#17383a', '#5cf2c0', 512, 128, 60), roughness: 0.5, emissive: 0x5cf2c0, emissiveIntensity: 0.12 }));
    board.applyMatrix4(m.clone().multiply(place([0, 6.4, 0.1])));
    scene.add(board);
  });

  // Shortcuts are signposted, and the wedge between the roads is padded.
  for (const branch of track.branches) {
    const arrow = branch.side > 0 ? 'SHORTCUT ›' : '‹ SHORTCUT';
    sign(scene, b, track, branch.from - 14, branch.side * 9.4, words(arrow, '#ffd32e', '#2a1c14'), 6, 1.5, 3.4);
  }

  // Boost tunnels: glowing hoops
  for (const o of track.tunnels) {
    const length = track.wrap(o.to - o.from);
    for (let d = 0; d <= length; d += 5.5) {
      const s = o.from + d;
      const m = new THREE.Matrix4().compose(track.point(s, 0, 0).clone(), track.orientation(s).clone(), V(1, 1, 1));
      b.add('lamp', new THREE.TorusGeometry(8, 0.24, 6, 28, Math.PI * 1.16), Math.round(d / 5.5) % 2 ? RAIL : track.def.colors.stripe, place([0, 0, 0], [0, 0, -Math.PI * 0.08]), m);
    }
  }
  b.build(scene, materials, { cast: true, receive: true });

  // Start line and gantry
  const line = canvasTexture(256, 64, (ctx) => {
    for (let x = 0; x < 16; x++) for (let y = 0; y < 4; y++) {
      ctx.fillStyle = (x + y) % 2 ? '#1c1c22' : '#fff';
      ctx.fillRect(x * 16, y * 16, 16, 16);
    }
  });
  const strip = new THREE.Mesh(new THREE.PlaneGeometry(HALF_WIDTH * 2, 3).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: line, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2 }));
  strip.position.copy(track.point(0, 0, 0.03));
  strip.quaternion.copy(track.orientation(0));
  strip.receiveShadow = true;
  scene.add(strip);

  const arch = new THREE.Group();
  const g = new Batch(1000);
  for (const s of [-1, 1]) {
    g.add('gloss', cyl(0.42, 0.42, 9.4, 12), stand, place([s * 7.1, 4.1, 0]));
    g.add('gloss', new THREE.SphereGeometry(0.7, 14, 10), RAIL, place([s * 7.1, 9, 0]));
  }
  g.build(arch, materials, { cast: true });
  const banner = canvasTexture(1024, 160, (ctx, w, h) => {
    ctx.fillStyle = '#e0392b';
    ctx.fillRect(0, 0, w, h);
    for (let x = 0; x < 64; x++) for (const y of [0, 1]) {
      ctx.fillStyle = (x + y) % 2 ? '#1c1c22' : '#fff';
      ctx.fillRect(x * 16, y * 14, 16, 14);
      ctx.fillRect(x * 16, h - 28 + y * 14, 16, 14);
    }
    ctx.fillStyle = '#fff6e4';
    ctx.font = '900 88px "Trebuchet MS", "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('VELORUSH', w / 2, h / 2 + 5);
  });
  const board = new THREE.Mesh(box(14, 2.2, 0.4), new THREE.MeshStandardMaterial({ map: banner, roughness: 0.5, emissive: 0xffffff, emissiveMap: banner, emissiveIntensity: track.def.night ? 0.7 : 0.05 }));
  board.position.y = 7.7;
  board.castShadow = true;
  arch.add(board);
  arch.position.copy(track.point(0, 0, 0));
  arch.quaternion.copy(track.orientation(0));
  scene.add(arch);

  // Obstacles: fixed ones share meshes, sliding ones each get their own.
  const o = new Batch(120);
  const movers = [];
  for (const prop of track.solids) {
    if (prop.sway) {
      const own = new Batch(1000);
      const group = new THREE.Group();
      addProp(own, prop, new THREE.Matrix4());
      own.build(group, materials, { cast: true, receive: true });
      group.quaternion.copy(track.orientation(prop.s));
      scene.add(group);
      movers.push({ prop, group });
    } else addProp(o, prop, new THREE.Matrix4().compose(track.point(prop.s, prop.u, 0).clone(), track.orientation(prop.s).clone(), V(1, 1, 1)));
  }
  o.build(scene, materials, { cast: true, receive: true });
  return movers;
}
