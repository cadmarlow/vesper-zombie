import * as T from "three";

/**
 * From how far a part is drawn from its lighter model, in metres, for a lens
 * of 75 degrees: what this one gets wrong then stays about a pixel wide (see
 * LEVELS in scripts/decor/simplify.mjs).
 */
const FAR = 16;
const LENS = 1 / Math.tan(T.MathUtils.degToRad(75) / 2);
/** Smaller than this share of its distance, a part is a dot: left out. */
const DOT = 0.0035;
/** On the way back the light one stays a little longer: no flicker. */
const HOLD = 0.92;

const matrix = new T.Matrix4(),
  view = new T.Matrix4(),
  frustum = new T.Frustum(),
  sphere = new T.Sphere();

/**
 * The copies of one surface, for phones. It draws what three.js's own batch
 * draws, with two differences.
 *
 * What stands further away comes from a lighter model of the same part.
 *
 * And a copy keeps its rank for good: out of sight, it draws no triangle.
 * Three.js packs and sorts the visible ones for every camera, then sends their
 * numbers in the middle of the picture. A phone draws tile by tile: each time
 * it has to put the unfinished picture aside and fetch it back, once per
 * surface. Its chip already skips what is hidden, sorted or not.
 */
export class Batch extends T.BatchedMesh {
  constructor(copies, vertices, indices, material) {
    super(copies, vertices, indices, material);
    /** By part: where the triangles of each of its two models are. */
    this.fine = [];
    this.light = [];
    this.shape = new Uint16Array(copies);
    /** Copies drawn from their lighter model. */
    this.away = new Uint8Array(copies);
    /** Centre and radius of each copy. */
    this.balls = new Float32Array(copies * 4);
    this.keepRanks();
  }
  keepRanks() {
    const { image } = this._indirectTexture;
    image.data.forEach((_, i, ranks) => (ranks[i] = i));
    this._indirectTexture.needsUpdate = true;
    this.packed = false;
  }
  /** `light`: the same part with fewer triangles, when that saves any. */
  addPart({ geometry, light }) {
    const id = this.addGeometry(geometry);
    this.fine[id] = this.getGeometryRangeAt(id);
    this.light[id] = light
      ? this.getGeometryRangeAt(this.addGeometry(light))
      : this.fine[id];
    return id;
  }
  addInstance(geometry) {
    const id = super.addInstance(geometry);
    this.shape[id] = geometry;
    return id;
  }
  setMatrixAt(id, place) {
    super.setMatrixAt(id, place);
    this.getBoundingSphereAt(this.shape[id], sphere).applyMatrix4(place);
    sphere.center.toArray(this.balls, id * 4);
    this.balls[id * 4 + 3] = sphere.radius;
    return this;
  }
  /**
   * `eye`: the camera that models are chosen for. The lamp's shadow follows it
   * too, or a surface would be shaded by a cruder model of itself.
   */
  choose(renderer, camera, eye) {
    const { balls, shape, away, fine, light, instanceCount } = this,
      starts = this._multiDrawStarts,
      counts = this._multiDrawCounts,
      bytes = this.geometry.index.array.BYTES_PER_ELEMENT,
      ranks = this._indirectTexture.image.data,
      // Without this extension each entry costs a call, even an empty one.
      packed = renderer.extensions?.has("WEBGL_multi_draw") === false;
    view
      .multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      .multiply(this.matrixWorld);
    frustum.setFromProjectionMatrix(
      view,
      camera.coordinateSystem,
      camera.reversedDepth,
    );
    const { planes } = frustum,
      // A scope brings things closer: it asks for finer models.
      zoom = eye ? LENS / Math.abs(eye.projectionMatrix.elements[5]) : 0;
    let ex = 0,
      ey = 0,
      ez = 0,
      last = 0;
    if (eye) {
      matrix.copy(this.matrixWorld).invert().multiply(eye.matrixWorld);
      [, , , , , , , , , , , , ex, ey, ez] = matrix.elements;
    }
    for (let i = 0, at = 0; i < instanceCount; i++, at += 4) {
      const x = balls[at],
        y = balls[at + 1],
        z = balls[at + 2],
        radius = balls[at + 3];
      let seen = true;
      for (let k = 0; k < 6 && seen; k++) {
        const { normal, constant } = planes[k];
        seen = normal.x * x + normal.y * y + normal.z * z + constant >= -radius;
      }
      if (seen && eye) {
        const distance =
          (Math.sqrt((x - ex) ** 2 + (y - ey) ** 2 + (z - ez) ** 2) - radius) *
          zoom;
        seen = radius > distance * DOT;
        away[i] = distance > (away[i] ? FAR * HOLD : FAR) ? 1 : 0;
      }
      if (!seen) {
        if (!packed) counts[i] = 0;
        continue;
      }
      const { start, count } = (eye && away[i] ? light : fine)[shape[i]],
        to = packed ? last : i;
      starts[to] = start * bytes;
      counts[to] = count;
      if (packed) ranks[to] = i;
      last = to + 1;
    }
    this._multiDrawCount = last;
    if (packed) this._indirectTexture.needsUpdate = this.packed = true;
    else if (this.packed) this.keepRanks();
  }
  onBeforeRender(renderer, scene, camera) {
    this.choose(renderer, camera, camera);
  }
  onBeforeShadow(renderer, object, camera, shadowCamera) {
    // The moon's shadow is drawn once for the whole level.
    const near = !shadowCamera.isOrthographicCamera;
    this.choose(renderer, shadowCamera, near ? camera : null);
  }
}
