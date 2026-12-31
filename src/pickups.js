import * as THREE from 'three';
import { Batch, box, cyl, place, soft } from './models.js';

/** One merged geometry per kind, about one metre across, for instancing. */
export function pickupGeometry(kind) {
  const b = new Batch(1000);
  if (kind === 'box') {
    // Mystery box: a bright cube with a star on every side
    b.add('x', soft(1.05, 1.05, 1.05, 0.16, 2), 0xffb71f);
    for (const [x, y, z] of [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) b.add('x', box(x ? 1.09 : 0.2, y ? 1.09 : 0.2, z ? 1.09 : 0.2), 0xffffff);
    const star = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 0.15 : 0.35;
      const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
      star[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
    }
    for (let i = 0; i < 4; i++) b.add('x', new THREE.ExtrudeGeometry(star, { depth: 0.06, bevelEnabled: false }), 0xe0392b, place([0, 0, 0.53]), place([0, 0, 0], [0, (i * Math.PI) / 2, 0]));
  } else if (kind === 'nitro') {
    b.add('x', cyl(0.3, 0.3, 0.86, 16), 0x22b7d6);
    b.add('x', new THREE.SphereGeometry(0.3, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), 0x22b7d6, place([0, 0.43, 0]));
    b.add('x', cyl(0.12, 0.12, 0.22, 10), 0xe9e4d8, place([0, 0.78, 0]));
    b.add('x', cyl(0.31, 0.31, 0.24, 16), 0xfff6e4, place([0, 0.02, 0]));
  } else if (kind === 'foam') {
    // A fat foam dart with a round nose
    const lay = place([0, 0, 0], [-Math.PI / 2, 0, 0]);
    b.add('x', cyl(0.42, 0.42, 1.1, 18), 0xff7a1f, lay);
    b.add('x', new THREE.SphereGeometry(0.5, 18, 12), 0x2f7fe0, place([0, 0.6, 0]), lay);
    b.add('x', cyl(0.44, 0.44, 0.16, 18), 0xfff6e4, place([0, -0.2, 0]), lay);
  } else {
    // Paint: a wobbly blob in three colours
    [[0, 0, 0, 0.55, 0xff3fa4], [0.35, 0.2, 0.1, 0.32, 0x35d3f0], [-0.3, -0.1, 0.28, 0.34, 0xffd32e], [0.05, -0.32, -0.3, 0.3, 0x6fd62e]]
      .forEach(([x, y, z, r, c]) => b.add('x', new THREE.SphereGeometry(r, 14, 10), c, place([x, y, z])));
  }
  return b.build(new THREE.Group(), { x: null })[0].geometry;
}
