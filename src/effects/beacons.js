import * as T from "three";
import { Billboards, grainTexture } from "../billboards.js";
import { ADDED } from "./added.js";
import { pool } from "./fading.js";
import { shaftTexture } from "./textures.js";

const { lerp, smoothstep } = T.MathUtils;
/** Specks of dust that the light of one object carries upward. */
const MOTES = 18;
const CLIMB = 1.75;

/**
 * The light that hangs around what the dead let go of: a pale column in the
 * haze that tells where it is over a crowd, a pool on the ground under it, a
 * glow behind it that cuts its shape out of the dark, dust that rises. Three
 * draws whatever their number.
 */
export class Beacons {
  constructor(parent, most = 10) {
    this.most = most;
    const paint = (map) =>
      new T.MeshBasicMaterial({
        ...ADDED,
        map,
        transparent: true,
        depthWrite: false,
        fog: false,
        side: T.DoubleSide,
      });
    const shaft = new T.PlaneGeometry(1, 1).translate(0, 0.5, 0),
      spot = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.shafts = pool(shaft, paint(shaftTexture()), most);
    this.spots = pool(spot, paint(grainTexture()), most);
    this.dust = new Billboards(most * (MOTES + 1), { map: grainTexture() });
    this.shafts.renderOrder = this.spots.renderOrder = 2;
    this.dust.renderOrder = 4;
    parent.add(this.shafts, this.spots, this.dust);
    this.shown = 0;
  }
  /** `models`: what createPickup() made (src/maps/drops.js). */
  draw(models, camera, time) {
    const { shafts, spots, dust } = this,
      eye = camera.position,
      n = Math.min(this.most, models.length);
    if (!n && !this.shown) return;
    dust.face();
    for (let i = 0; i < n; i++) {
      const { lamp, color, floor, power, far, id } = models[i].userData.pickup,
        { x, y, z } = lamp.position,
        toward = Math.atan2(eye.x - x, eye.z - z),
        c = Math.cos(toward),
        s = Math.sin(toward);
      // Up close it would only veil the object it is there to show.
      const beam = power * lerp(0.05, 0.42, far),
        wide = lerp(0.62, 0.95, far),
        tall = 2.7;
      const m = shafts.instanceMatrix.array,
        o = i * 16;
      m.fill(0, o, o + 16);
      m[o] = c * wide;
      m[o + 2] = -s * wide;
      m[o + 5] = tall;
      m[o + 8] = s;
      m[o + 10] = c;
      m[o + 12] = x;
      m[o + 13] = floor;
      m[o + 14] = z;
      m[o + 15] = 1;
      tint(shafts, i, color, beam);
      const f = spots.instanceMatrix.array,
        size = 2.1 + 0.12 * Math.sin(time * 2.1 + id);
      f.fill(0, o, o + 16);
      f[o] = f[o + 10] = size;
      f[o + 5] = 1;
      f[o + 12] = x;
      f[o + 13] = floor + 0.035;
      f[o + 14] = z;
      f[o + 15] = 1;
      tint(spots, i, color, power * 0.2);
      // The glow behind it, then the dust.
      const k = i * (MOTES + 1),
        aura = power * lerp(0.1, 0.34, far);
      const size1 = lerp(1.15, 1.9, far);
      dust.set(
        k,
        x,
        y,
        z,
        size1,
        color.r * aura,
        color.g * aura,
        color.b * aura,
      );
      for (let j = 1; j <= MOTES; j++) {
        const seed = (id * 7.31 + j * 0.618034) % 1,
          pace = 0.2 + 0.16 * seed,
          t = (time * pace + j * 0.381966 + seed) % 1,
          turn = time * (0.5 + seed) + j * 2.4,
          reach = lerp(0.42, 0.16, t) * (0.55 + 0.45 * Math.sin(j * 5.1 + id));
        const heat =
          power *
          7 *
          smoothstep(t, 0, 0.12) *
          (1 - t) ** 1.4 *
          (0.6 + 0.4 * Math.sin(time * 9 + j * 3.7));
        dust.set(
          k + j,
          x + Math.sin(turn) * reach,
          floor + 0.05 + t * CLIMB,
          z + Math.cos(turn) * reach,
          (0.009 + 0.011 * seed) * lerp(1, 1.7, far),
          color.r * heat + 0.04 * heat,
          color.g * heat + 0.04 * heat,
          color.b * heat + 0.04 * heat,
        );
      }
    }
    for (let i = n * (MOTES + 1); i < this.shown * (MOTES + 1); i++)
      dust.set(i, 0, -9, 0, 0, 0, 0, 0);
    this.shown = shafts.count = spots.count = n;
    for (const mesh of [shafts, spots])
      mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true;
    dust.commit();
  }
}
function tint(mesh, i, color, power) {
  const c = mesh.instanceColor.array;
  c[i * 3] = color.r * power;
  c[i * 3 + 1] = color.g * power;
  c[i * 3 + 2] = color.b * power;
}
