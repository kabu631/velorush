import { Body, Box, ContactMaterial, Material, Plane, SAPBroadphase, Sphere, Vec3, World } from 'cannon-es';
import { Vector3 } from 'three';
import { HALF_WIDTH } from './track.js';

const STEP = 1 / 60;
const BLOCK = 1.15;
const COLORS = [0xd9483b, 0x3f86a8, 0xe5ad36, 0x5c9150];
const FAR_AWAY = -200;
const v = new Vector3();

/**
 * The rigid-body side of the game: toy blocks and dominoes that cars plough
 * through. Cars are moved by race.js and appear here as unstoppable bumpers,
 * so they always win; every loose object is a true cannon-es body.
 */
export class Physics {
  constructor(race) {
    this.race = race;
    this.track = race.track;
    this.world = new World({ gravity: new Vec3(0, -34, 0), allowSleep: true });
    this.world.broadphase = new SAPBroadphase(this.world);
    this.world.solver.iterations = 6;
    const solid = new Material();
    const loose = new Material();
    this.world.addContactMaterial(new ContactMaterial(solid, loose, { friction: 0.4, restitution: 0.25 }));
    this.world.addContactMaterial(new ContactMaterial(loose, loose, { friction: 0.35, restitution: 0.15 }));

    const floor = new Body({ mass: 0, material: solid, shape: new Plane() });
    floor.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    this.world.addBody(floor);

    /** Loose objects: { body, kind, size, color, letter, home, turn, cluster } */
    this.loose = [];
    this.clusters = this.track.clusters.map((c, i) => this._cluster(c, i, solid, loose));

    this.onKnock = null;
    this.cars = race.all.map((racer) => {
      const body = new Body({ type: Body.KINEMATIC, mass: 0, material: solid, shape: new Box(new Vec3(0.75, 0.5, 1.3)) });
      body.position.y = FAR_AWAY;
      body.addEventListener('collide', (e) => {
        if (e.body.mass > 0) this.onKnock?.(racer, e.body);
      });
      this.world.addBody(body);
      return body;
    });
    this.reset();
  }

  _cluster({ kind, s, u }, index, solid, material) {
    const { track } = this;
    // A patch of invisible deck for the objects to stand on.
    const slab = new Body({ mass: 0, material: solid, shape: new Box(new Vec3(HALF_WIDTH + 0.4, 0.5, 9)) });
    slab.position.copy(track.point(s, 0, -0.5, v));
    slab.quaternion.copy(track.orientation(s));
    this.world.addBody(slab);

    const items = [];
    if (kind === 'pyramid') {
      [[-1.25, 0], [0, 0], [1.25, 0], [-0.62, 1], [0.62, 1], [0, 2]].forEach(([x, row], i) => {
        items.push({ kind: 'block', size: [BLOCK, BLOCK, BLOCK], mass: 0.7, at: [s, u + x, BLOCK / 2 + row * (BLOCK + 0.01) + 0.01], color: COLORS[(i + index) % 4], letter: 'TOYBOX'[i] });
      });
    } else {
      for (let i = 0; i < 6; i++) items.push({ kind: 'domino', size: [1.2, 2, 0.34], mass: 0.5, at: [s - 4 + i * 1.4, u, 1.01], color: 0xffffff });
    }
    for (const item of items) {
      const [w, h, d] = item.size;
      const body = new Body({ mass: item.mass, material, shape: new Box(new Vec3(w / 2, h / 2, d / 2)), linearDamping: 0.1, angularDamping: 0.15, sleepSpeedLimit: 0.4, sleepTimeLimit: 0.4 });
      const home = track.point(...item.at);
      const turn = track.orientation(item.at[0]);
      this.world.addBody(body);
      this.loose.push({ ...item, body, home, turn, cluster: index });
    }
    return { s, disturbed: false };
  }

  reset() {
    this.clusters.forEach((_, i) => this._restore(i));
  }

  _restore(index) {
    this.clusters[index].disturbed = false;
    for (const o of this.loose) {
      if (o.cluster !== index) continue;
      const { body } = o;
      body.position.copy(o.home);
      body.quaternion.copy(o.turn);
      body.previousPosition.copy(body.position);
      body.interpolatedPosition.copy(body.position);
      body.interpolatedQuaternion.copy(body.quaternion);
      body.velocity.setZero();
      body.angularVelocity.setZero();
      body.sleep();
    }
  }

  /** Blows nearby loose objects away from an explosion. */
  blast(point, strength = 1) {
    for (const o of this.loose) {
      const { position } = o.body;
      const d = Math.hypot(position.x - point.x, position.y - point.y, position.z - point.z);
      if (d > 9) continue;
      o.body.wakeUp();
      const k = (9 - d) * 2.4 * strength;
      o.body.velocity.set(((position.x - point.x) / (d + 0.5)) * k, 6 + k * 0.6, ((position.z - point.z) / (d + 0.5)) * k);
      o.body.angularVelocity.set(k * 0.6, k * 0.3, -k * 0.5);
      this.clusters[o.cluster].disturbed = true;
    }
  }

  update(dt) {
    const { race, track } = this;
    race.all.forEach((r, i) => {
      const body = this.cars[i];
      // Only cars near a cluster need a body in the simulation.
      const near = i < race.racers.length && !r.out && r.route === track && this.clusters.some((c) => Math.abs(track.delta(c.s, r.s)) < 14);
      if (!near) {
        body.position.set(i * 6, FAR_AWAY, 0);
        body.velocity.setZero();
        body.aabbNeedsUpdate = true;
        return;
      }
      track.point(r.s, r.u, r.h + 0.6, v);
      const f = track.fwd[track.index(r.s)];
      body.position.copy(v);
      body.quaternion.copy(track.orientation(r.s));
      body.velocity.set(f.x * r.v, f.y * r.v, f.z * r.v);
      body.aabbNeedsUpdate = true;
      for (const c of this.clusters) if (Math.abs(track.delta(c.s, r.s)) < 6) c.disturbed = true;
    });
    this.world.step(STEP, dt, 4);

    // Tidy a cluster once everyone has gone.
    this.clusters.forEach((c, i) => {
      if (c.disturbed && race.racers.every((r) => Math.abs(track.delta(c.s, r.s)) > 75)) this._restore(i);
    });
  }
}
