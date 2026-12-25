import * as T from "three";
import { rng } from "../logic.js";
import { pool } from "./fading.js";

const dummy = new T.Object3D(),
  step = new T.Quaternion(),
  axis = new T.Vector3(),
  shade = new T.Color();

/** No heap of a level is taller: above it nothing can land yet. */
export const HEAPS = 1.5;
/** Without a level to land on. */
export const level = () => 0;

/** A broken piece of anything: no two faces alike, no face smooth. */
function chunk() {
  const geometry = new T.IcosahedronGeometry(1, 0),
    { position } = geometry.attributes,
    random = rng(881),
    moved = new Map();
  for (let i = 0; i < position.count; i++) {
    const key = [0, 1, 2]
      .map((k) => position.getComponent(i, k).toFixed(3))
      .join();
    if (!moved.has(key)) moved.set(key, 0.62 + random() * 0.6);
    const k = moved.get(key);
    position.setXYZ(
      i,
      position.getX(i) * k,
      position.getY(i) * k,
      position.getZ(i) * k,
    );
  }
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Solid bits that fly, bounce and stay where they stopped until their slot is
 * needed again: plaster, stone, splinters, bone, spent cases.
 */
export class Debris {
  /** `floor(p)`: height of what lies under a point (CombatEffects.floorAt). */
  constructor(
    parent,
    count,
    { geometry = chunk(), material, onLand = null, floor = level },
  ) {
    this.onLand = onLand;
    this.floor = floor;
    this.slots = Array.from({ length: count }, () => ({
      life: 0,
      still: true,
      p: new T.Vector3(),
      v: new T.Vector3(),
      q: new T.Quaternion(),
      w: new T.Vector3(),
      size: new T.Vector3(),
    }));
    this.cursor = 0;
    this.mesh = pool(geometry, material, count);
    this.mesh.instanceMatrix.array.fill(0);
    this.mesh.count = count;
    this.mesh.visible = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = true;
    parent.add(this.mesh);
  }
  /**
   * `size`: half extents, one number or three. `rest`: height of its middle
   * once lying. `flat`: it ends up lying on its long side.
   */
  add(
    p,
    vx,
    vy,
    vz,
    {
      size,
      color,
      tone = 0.5,
      life = 14,
      spin = 26,
      bounce = 0.32,
      rest,
      flat,
    },
  ) {
    const i = this.cursor++ % this.slots.length,
      s = this.slots[i];
    s.p.copy(p);
    s.v.set(vx, vy, vz);
    if (typeof size === "number")
      s.size.set(
        size * (0.6 + Math.random() * 0.8),
        size * (0.5 + Math.random() * 0.6),
        size * (0.6 + Math.random() * 0.8),
      );
    else s.size.fromArray(size);
    s.q
      .set(
        Math.random() - 0.5,
        Math.random() - 0.5,
        Math.random() - 0.5,
        Math.random() - 0.5,
      )
      .normalize();
    s.w
      .set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5)
      .multiplyScalar(spin * 2);
    s.rest = rest ?? Math.min(s.size.x, s.size.y, s.size.z) * 0.8;
    Object.assign(s, { life, bounce, flat, still: false, landed: false });
    shade.setHex(color).multiplyScalar(1 - tone / 2 + Math.random() * tone);
    this.mesh.setColorAt(i, shade);
    this.mesh.instanceColor.needsUpdate = true;
    this.mesh.visible = true;
  }
  update(dt) {
    if (!this.mesh.visible) return;
    let moved = false,
      any = false;
    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i];
      if (!(s.life > 0)) continue;
      any = true;
      s.life -= dt;
      if (s.still && s.life > 0.35) continue;
      moved = true;
      if (!s.still) {
        s.v.y -= 9.8 * dt;
        s.p.addScaledVector(s.v, dt);
        const turn = s.w.length() * dt;
        if (turn > 1e-4)
          s.q.premultiply(
            step.setFromAxisAngle(axis.copy(s.w).normalize(), turn),
          );
        const under =
          s.v.y < 0 && s.p.y < s.rest + HEAPS
            ? this.floor(s.p) + s.rest
            : -Infinity;
        if (s.p.y < under) {
          s.p.y = under;
          if (!s.landed) {
            s.landed = true;
            this.onLand?.(s);
          }
          if (s.v.y > -0.7) {
            s.still = true;
            if (s.flat) this.lay(s);
          } else {
            s.v.set(s.v.x * 0.55, -s.v.y * s.bounce, s.v.z * 0.55);
            s.w.multiplyScalar(0.55);
          }
        }
      }
      dummy.position.copy(s.p);
      dummy.quaternion.copy(s.q);
      dummy.scale
        .copy(s.size)
        .multiplyScalar(Math.min(1, Math.max(0, s.life / 0.35)));
      dummy.updateMatrix();
      this.mesh.setMatrixAt(i, dummy.matrix);
    }
    if (moved) this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.visible = any;
  }
  /** Keeps its heading, drops its tilt: the long axis (y) ends up level. */
  lay(s) {
    axis.set(0, 1, 0).applyQuaternion(s.q).setY(0);
    if (axis.lengthSq() < 1e-4) axis.set(1, 0, 0);
    s.q.setFromUnitVectors(dummy.up, axis.normalize());
  }
}
