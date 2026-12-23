import * as T from "three";
import { fadingMaterial, pool } from "./fading.js";

const { smoothstep } = T.MathUtils;
/** On WebGPU it melts into what it touches (src/gpu/afloat.js). */
export const CLOUD = "vesper-cloud-1";
const right = new T.Vector3(),
  up = new T.Vector3(),
  front = new T.Vector3();

/**
 * Smoke, dust and spray: cards that swell, slow down and thin out, coloured
 * by the light that reaches them. Drawn from the farthest to the nearest.
 */
export class Clouds {
  constructor(parent, count, map) {
    this.slots = Array.from({ length: count }, () => ({
      age: 1,
      life: 0,
      p: new T.Vector3(),
      v: new T.Vector3(),
      tint: [1, 1, 1],
    }));
    this.cursor = 0;
    this.live = [];
    // Mirrored copies show their other side.
    const material = fadingMaterial({ map, side: T.DoubleSide });
    material.customProgramCacheKey = () => CLOUD;
    this.mesh = pool(new T.PlaneGeometry(1, 1), material, count, true);
    this.mesh.renderOrder = 3;
    parent.add(this.mesh);
  }
  /** A free slot if any: a volley must not wipe out the smoke of a blast. */
  slot() {
    const { slots } = this,
      n = slots.length;
    for (let i = 0; i < n; i++) {
      const s = slots[(this.cursor + i) % n];
      if (s.age < s.life) continue;
      this.cursor += i + 1;
      return s;
    }
    return slots[this.cursor++ % n];
  }
  /**
   * `from`, `to`: diameter in metres at birth and at the end. `alpha`: at its
   * thickest. `fire`: linear colour it sends out itself, for `burn` seconds.
   * `sky`: linear colour of the moon on it, null under a roof.
   */
  add(
    p,
    {
      vx = 0,
      vy = 0,
      vz = 0,
      from = 0.1,
      to = 0.5,
      life = 1,
      delay = 0,
      alpha = 0.3,
      tint,
      drag = 2.4,
      rise = 0,
      turn = 0.3,
      onset = 0.06,
      fire = null,
      burn = 0.2,
      sky = null,
    },
  ) {
    const s = this.slot();
    s.p.copy(p);
    s.v.set(vx, vy, vz);
    s.tint[0] = tint[0];
    s.tint[1] = tint[1];
    s.tint[2] = tint[2];
    s.angle = Math.random() * 6.28;
    s.spin = (Math.random() - 0.5) * 2 * turn;
    s.flip = Math.random() < 0.5 ? -1 : 1;
    Object.assign(s, { from, to, life, alpha, drag, rise, onset, sky });
    Object.assign(s, { fire, burn });
    s.age = -delay;
  }
  update(dt, camera, light) {
    const { mesh, live } = this,
      eye = camera.position;
    live.length = 0;
    for (const s of this.slots) {
      if (s.age >= s.life) continue;
      s.age += dt;
      if (s.age < 0 || s.age >= s.life) continue;
      const slow = Math.exp(-s.drag * dt);
      s.v.x *= slow;
      s.v.y = s.v.y * slow + s.rise * dt;
      s.v.z *= slow;
      s.p.addScaledVector(s.v, dt);
      s.angle += s.spin * dt;
      s.far = s.p.distanceToSquared(eye);
      live.push(s);
    }
    if (!live.length && !mesh.count) return;
    live.sort((a, b) => b.far - a.far);
    right.set(1, 0, 0).applyQuaternion(camera.quaternion);
    up.set(0, 1, 0).applyQuaternion(camera.quaternion);
    front.set(0, 0, 1).applyQuaternion(camera.quaternion);
    const m = mesh.instanceMatrix.array,
      c = mesh.instanceColor.array,
      fade = mesh.geometry.attributes.bloodFade.array;
    live.forEach((s, i) => {
      const k = s.age / s.life,
        size = s.from + (s.to - s.from) * (1 - (1 - k) ** 3);
      const x = Math.cos(s.angle) * size,
        y = Math.sin(s.angle) * size,
        o = i * 16;
      for (const [j, axis] of [
        [0, "x"],
        [1, "y"],
        [2, "z"],
      ]) {
        m[o + j] = (right[axis] * x + up[axis] * y) * s.flip;
        m[o + 4 + j] = up[axis] * x - right[axis] * y;
        m[o + 8 + j] = front[axis];
        m[o + 12 + j] = s.p[axis];
      }
      m[o + 3] = m[o + 7] = m[o + 11] = 0;
      m[o + 15] = 1;
      const lit = light.at(s.p.x, s.p.y, s.p.z);
      if (s.sky) lit.add(s.sky);
      const heat = s.fire ? Math.max(0, 1 - s.age / s.burn) ** 2 : 0;
      c[i * 3] = s.tint[0] * lit.r + (heat && s.fire[0] * heat);
      c[i * 3 + 1] = s.tint[1] * lit.g + (heat && s.fire[1] * heat ** 1.4);
      c[i * 3 + 2] = s.tint[2] * lit.b + (heat && s.fire[2] * heat ** 2);
      fade[i] =
        s.alpha *
        Math.min(1, s.age / s.onset) *
        (1 - k) ** 1.4 *
        // A card against the lens would be a flat veil over the picture.
        smoothstep(Math.sqrt(s.far), 0.25, 0.35 + size * 0.55);
    });
    mesh.count = live.length;
    mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true;
    mesh.geometry.attributes.bloodFade.needsUpdate = true;
  }
}
