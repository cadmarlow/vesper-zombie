import * as T from "three";
import { grainTexture } from "../billboards.js";
import { ADDED } from "./added.js";
import { HEAPS, level } from "./debris.js";
import { fadingMaterial, pool } from "./fading.js";

// How far a speck moves while the sensor is open, in seconds.
const EXPOSURE = 0.017;
const axis = new T.Vector3(),
  side = new T.Vector3(),
  look = new T.Vector3();

/**
 * Small fast things, drawn as they smear over one exposure: sparks that burn
 * out, droplets that fall. `burning` ones shine by themselves and add up.
 */
export class Streaks {
  constructor(
    parent,
    count,
    { burning = false, onLand = null, floor = level } = {},
  ) {
    this.burning = burning;
    this.onLand = onLand;
    this.floor = floor;
    this.slots = Array.from({ length: count }, () => ({
      age: 1,
      life: 0,
      p: new T.Vector3(),
      v: new T.Vector3(),
      color: [1, 1, 1],
    }));
    this.cursor = 0;
    this.mesh = pool(
      new T.PlaneGeometry(1, 1),
      fadingMaterial({
        map: grainTexture(),
        side: T.DoubleSide,
        ...(burning && ADDED),
      }),
      count,
      true,
    );
    this.mesh.renderOrder = 4;
    parent.add(this.mesh);
  }
  /** `size`: width in metres. `mark`: size of what it leaves on the ground. */
  add(
    p,
    vx,
    vy,
    vz,
    { size, life, color, drag = 0.6, weight = 9.8, bounce = 0, mark = 0 },
  ) {
    const s = this.slots[this.cursor++ % this.slots.length];
    s.p.copy(p);
    s.v.set(vx, vy, vz);
    s.color[0] = color[0];
    s.color[1] = color[1];
    s.color[2] = color[2];
    Object.assign(s, { age: 0, size, life, drag, weight, bounce, mark });
  }
  update(dt, camera, light) {
    const { mesh, burning } = this,
      eye = camera.position,
      m = mesh.instanceMatrix.array,
      c = mesh.instanceColor.array,
      fade = mesh.geometry.attributes.bloodFade.array;
    let i = 0;
    for (const s of this.slots) {
      if (s.age >= s.life) continue;
      s.age += dt;
      if (s.age >= s.life) continue;
      const slow = Math.exp(-s.drag * dt);
      s.v.multiplyScalar(slow);
      s.v.y -= s.weight * dt;
      s.p.addScaledVector(s.v, dt);
      const under =
        s.v.y < 0 && s.p.y < HEAPS ? this.floor(s.p) + 0.006 : -Infinity;
      if (s.p.y < under) {
        if (s.mark) this.onLand?.(s.p, s.v, s.mark);
        s.mark = 0;
        if (!s.bounce) {
          s.life = 0;
          continue;
        }
        s.p.y = under;
        s.v.set(s.v.x * 0.6, -s.v.y * s.bounce, s.v.z * 0.6);
      }
      look.subVectors(eye, s.p);
      const far = look.length() || 1,
        k = s.age / s.life,
        // Never thinner than a pixel: it would only flicker.
        wide = Math.max(s.size, far * 0.0011);
      const speed = s.v.length();
      if (speed > 1e-3) axis.copy(s.v).divideScalar(speed);
      else axis.set(0, 1, 0);
      side.crossVectors(axis, look);
      if (side.lengthSq() < 1e-8) side.set(1, 0, 0);
      side.normalize();
      const long = Math.max(wide * 1.3, Math.min(0.34, speed * EXPOSURE)),
        o = i * 16;
      m[o] = side.x * wide;
      m[o + 1] = side.y * wide;
      m[o + 2] = side.z * wide;
      m[o + 4] = axis.x * long;
      m[o + 5] = axis.y * long;
      m[o + 6] = axis.z * long;
      m[o + 8] = look.x / far;
      m[o + 9] = look.y / far;
      m[o + 10] = look.z / far;
      m[o + 12] = s.p.x;
      m[o + 13] = s.p.y;
      m[o + 14] = s.p.z;
      m[o + 3] = m[o + 7] = m[o + 11] = 0;
      m[o + 15] = 1;
      if (burning) {
        // It cools from white to a dull red.
        const heat = 1 - k;
        c[i * 3] = s.color[0] * heat;
        c[i * 3 + 1] = s.color[1] * heat ** 2;
        c[i * 3 + 2] = s.color[2] * heat ** 3;
        fade[i] = 1;
      } else {
        const lit = light.at(s.p.x, s.p.y, s.p.z);
        c[i * 3] = s.color[0] * lit.r;
        c[i * 3 + 1] = s.color[1] * lit.g;
        c[i * 3 + 2] = s.color[2] * lit.b;
        fade[i] = Math.min(1, (1 - k) * 6) * Math.min(1, (s.size / wide) * 1.6);
      }
      i++;
    }
    if (!i && !mesh.count) return;
    mesh.count = i;
    mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true;
    mesh.geometry.attributes.bloodFade.needsUpdate = true;
  }
}
