import * as T from "three";
import { MOON, SKY_FLOOR, SKY_GAIN } from "../content/sky.js";
import { rng } from "../logic.js";
import { loadTexture } from "../surfaces.js";

let picture = null,
  face = null;
export async function prepareSky(mobile) {
  picture ||= await loadTexture(
    `/textures/architecture/night-${mobile ? 1024 : 2048}.webp`,
    true,
  );
}

const field = (() => {
  const random = rng(77),
    n = 32,
    values = Float32Array.from({ length: n * n }, () => random());
  return (x, y) => {
    const i = Math.floor(x),
      j = Math.floor(y),
      a = x - i,
      b = y - j,
      at = (p, q) => values[(q % n) * n + (p % n)];
    return (
      (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) +
      (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b
    );
  };
})();
const smooth = (a, b, v) => T.MathUtils.smoothstep(v, a, b);

/** The face of the moon: seas, a few rays, a soft limb. */
function disc() {
  const n = 128,
    data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const dx = (x + 0.5) / n - 0.5,
        dy = (y + 0.5) / n - 0.5,
        r = Math.hypot(dx, dy) * 2;
      const face =
        1 -
        smooth(0.42, 0.72, field((x / n) * 6, (y / n) * 6)) * 0.5 -
        (field((x / n) * 23 + 9, (y / n) * 23) - 0.5) * 0.24;
      const edge = 1 - smooth(0.86, 0.95, r),
        i = (y * n + x) * 4;
      data[i] = Math.round(235 * face);
      data[i + 1] = Math.round(236 * face);
      data[i + 2] = Math.round(228 * face);
      data[i + 3] = Math.round(255 * edge * (1 - r * r * 0.25));
    }
  const map = new T.DataTexture(data, n, n);
  map.colorSpace = T.SRGBColorSpace;
  map.magFilter = T.LinearFilter;
  map.minFilter = T.LinearFilter;
  map.userData.sharedSurface = true;
  map.needsUpdate = true;
  return map;
}

/** Dome seen from inside. The picture runs from south, through north, back. */
function dome(radius) {
  const COLUMNS = 64,
    ROWS = 18,
    position = [],
    uv = [],
    index = [];
  for (let j = 0; j <= ROWS; j++) {
    // One extra row under the horizon keeps its last line of the picture.
    const v = Math.max(0, (j - 1) / (ROWS - 1)),
      up = j ? SKY_FLOOR + (Math.PI / 2 - SKY_FLOOR) * v : -0.6;
    for (let i = 0; i <= COLUMNS; i++) {
      const angle = (i / COLUMNS - 0.5) * Math.PI * 2;
      position.push(
        Math.sin(angle) * Math.cos(up) * radius,
        Math.sin(up) * radius,
        -Math.cos(angle) * Math.cos(up) * radius,
      );
      uv.push(i / COLUMNS, v);
      if (i === COLUMNS || j === ROWS) continue;
      const at = j * (COLUMNS + 1) + i,
        above = at + COLUMNS + 1;
      index.push(at, at + 1, above, above, at + 1, above + 1);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(position, 3));
  geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  return geometry;
}

export class Sky {
  /** `gain`: lift for a renderer whose film crushes what is this dark. */
  constructor(parent, radius, gain = 1) {
    this.gain = gain;
    face ||= disc();
    this.material = new T.MeshBasicMaterial({
      map: picture,
      side: T.DoubleSide,
      fog: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.moon = new T.MeshBasicMaterial({
      map: face,
      transparent: true,
      fog: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.root = new T.Group();
    this.root.name = "sky";
    const vault = new T.Mesh(dome(radius), this.material);
    vault.renderOrder = -10;
    vault.frustumCulled = false;
    const body = new T.Mesh(
      new T.PlaneGeometry(radius * 0.04, radius * 0.062),
      this.moon,
    );
    body.position
      .set(...MOON)
      .normalize()
      .multiplyScalar(radius * 0.96);
    body.lookAt(0, 0, 0);
    body.renderOrder = -9;
    this.root.add(vault, body);
    parent.add(this.root);
    this.set(1);
  }
  /** Overall brightness: lightning raises it for an instant. */
  set(level) {
    this.material.color.setScalar((level * this.gain) / SKY_GAIN);
    this.moon.color.setRGB(2.1, 2.2, 2.3).multiplyScalar(level);
  }
  follow(eye) {
    this.root.position.set(eye.x, 0, eye.z);
  }
}
