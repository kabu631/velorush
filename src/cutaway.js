import { Vector3 } from 'three';

/**
 * Keeps the player's car in sight. Anything solid between the camera and the car, be it
 * the far side of a loop, a crest, a lamp or a rival, turns into a fine see-through mesh
 * where it covers the car. It costs a few sums per pixel and needs no ray casting.
 */
const HEAD = `
uniform vec3 carView;
uniform float carShown;
`;
const BODY = `
{
  float reach = length(carView);
  vec3 spot = -vViewPosition;
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  if (carShown > 0.5 && smoothstep(1.4, 3.0, length(spot)) < 0.04 + grain * 0.96) discard;  // brushing past the lens
  float along = dot(spot, carView) / max(reach * reach, 0.001);          // 0 at the camera, 1 at the car
  float room = (1.0 - along) * reach;                                    // metres short of the car
  if (carShown > 0.5 && along > 0.0 && room > 2.0) {
    vec3 gap = spot - carView * along;
    if (gap.y < 0.0) gap.y *= 2.2;                                       // the road under the car stays whole
    float off = length(gap) / (1.75 * along + 0.02);                     // 1 at the edge of the car's outline
    float solid = max(smoothstep(0.7, 1.0, off), 1.0 - smoothstep(2.0, 2.8, room));
    if (solid < 0.08 + grain * 0.92) discard;
  }
}
`;

export class Cutaway {
  constructor() {
    this.uniforms = { carView: { value: new Vector3() }, carShown: { value: 0 } };
    this.patch = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.fragmentShader = HEAD + shader.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${BODY}`);
    };
  }

  /** Covers every solid, lit material in the scene. */
  apply(scene) {
    scene.traverse((o) => {
      for (const m of [o.material].flat()) if (m?.isMeshStandardMaterial && !m.transparent) m.onBeforeCompile = this.patch;
    });
  }

  /** at: the middle of the car in the world, or null to switch it off. */
  update(camera, at) {
    this.uniforms.carShown.value = at ? 1 : 0;
    if (!at) return;
    camera.updateMatrixWorld();
    this.uniforms.carView.value.copy(at).applyMatrix4(camera.matrixWorldInverse);
  }
}
