import * as T from "three";
import { ADDED } from "./added.js";
import { fadingMaterial, pool } from "./fading.js";
import { beamTexture } from "./textures.js";

const middle = new T.Vector3(),
  along = new T.Vector3(),
  side = new T.Vector3(),
  look = new T.Vector3();

/**
 * Straight threads of light that last a few frames. `width` is what they
 * measure a metre away: they thin out with the distance, less than they should,
 * or the far end of a discharge would vanish.
 */
export class Beams {
  constructor(parent, count) {
    this.slots = Array.from({ length: count }, () => ({
      age: 1,
      life: 0,
      a: new T.Vector3(),
      b: new T.Vector3(),
      color: [1, 1, 1],
    }));
    this.cursor = 0;
    this.mesh = pool(
      new T.PlaneGeometry(1, 1),
      fadingMaterial({
        map: beamTexture(),
        side: T.DoubleSide,
        ...ADDED,
      }),
      count,
      true,
    );
    this.mesh.renderOrder = 5;
    parent.add(this.mesh);
  }
  add(a, b, { width, life, color }) {
    const s = this.slots[this.cursor++ % this.slots.length];
    s.a.copy(a);
    s.b.copy(b);
    Object.assign(s, { age: 0, width, life, color });
  }
  clear() {
    for (const s of this.slots) s.life = 0;
    this.mesh.count = 0;
  }
  update(dt, camera) {
    const { mesh } = this,
      m = mesh.instanceMatrix.array,
      c = mesh.instanceColor.array,
      fade = mesh.geometry.attributes.bloodFade.array;
    let i = 0;
    for (const s of this.slots) {
      if (s.age >= s.life) continue;
      const k = s.age / s.life;
      s.age += dt;
      middle.addVectors(s.a, s.b).multiplyScalar(0.5);
      along.subVectors(s.b, s.a);
      look.subVectors(camera.position, middle);
      side.crossVectors(along, look);
      if (side.lengthSq() < 1e-8) continue;
      side
        .normalize()
        .multiplyScalar(s.width * (0.5 + k) * look.length() ** 0.6);
      const o = i * 16;
      side.toArray(m, o);
      along.toArray(m, o + 4);
      look.normalize().toArray(m, o + 8);
      middle.toArray(m, o + 12);
      m[o + 3] = m[o + 7] = m[o + 11] = 0;
      m[o + 15] = 1;
      c.set(s.color, i * 3);
      fade[i++] = (1 - k) ** 2;
    }
    if (!i && !mesh.count) return;
    mesh.count = i;
    mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true;
    mesh.geometry.attributes.bloodFade.needsUpdate = true;
  }
}
