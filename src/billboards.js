import * as T from "three";
import { ADDED } from "./effects/added.js";

const right = new T.Vector3(),
  up = new T.Vector3(),
  front = new T.Vector3(),
  parentTurn = new T.Quaternion();

/**
 * Many small camera-facing cards in one draw call. Point primitives keep one
 * pixel on WebGPU, so embers, dust and sparks are cards on both renderers.
 * Colours are linear and may exceed 1; a card of size 0 is not rasterised.
 */
export class Billboards extends T.InstancedMesh {
  constructor(count, { map = null, opacity = 1 } = {}) {
    super(
      new T.PlaneGeometry(1, 1),
      new T.MeshBasicMaterial({
        ...ADDED,
        map,
        opacity,
        transparent: true,
        depthWrite: false,
        fog: false,
      }),
      count,
    );
    this.instanceColor = new T.InstancedBufferAttribute(
      new Float32Array(count * 3),
      3,
    );
    this.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.instanceColor.setUsage(T.DynamicDrawUsage);
    this.frustumCulled = false;
    this.matrixAutoUpdate = false;
    this.instanceMatrix.array.fill(0);
    for (let i = 0; i < count; i++) this.instanceMatrix.array[i * 16 + 15] = 1;
    /** Orientation of the last camera that drew the cards, in local space. */
    this.facing = new T.Quaternion();
  }
  onBeforeRender(renderer, scene, camera) {
    if (!camera.isPerspectiveCamera) return;
    this.getWorldQuaternion(parentTurn).invert();
    camera.getWorldQuaternion(this.facing).premultiply(parentTurn);
  }
  /** Call once a frame before set(): the cards turn toward the camera. */
  face(quaternion = this.facing) {
    right.set(1, 0, 0).applyQuaternion(quaternion);
    up.set(0, 1, 0).applyQuaternion(quaternion);
    front.set(0, 0, 1).applyQuaternion(quaternion);
    const m = this.instanceMatrix.array;
    for (let i = 0; i < this.count; i++) {
      m[i * 16 + 8] = front.x;
      m[i * 16 + 9] = front.y;
      m[i * 16 + 10] = front.z;
    }
  }
  set(i, x, y, z, size, r, g, b) {
    const m = this.instanceMatrix.array,
      c = this.instanceColor.array,
      o = i * 16;
    m[o] = right.x * size;
    m[o + 1] = right.y * size;
    m[o + 2] = right.z * size;
    m[o + 4] = up.x * size;
    m[o + 5] = up.y * size;
    m[o + 6] = up.z * size;
    m[o + 12] = x;
    m[o + 13] = y;
    m[o + 14] = z;
    c[i * 3] = r;
    c[i * 3 + 1] = g;
    c[i * 3 + 2] = b;
  }
  commit() {
    this.instanceMatrix.needsUpdate = this.instanceColor.needsUpdate = true;
  }
}
let soft = null;
/** Soft round grain, shared for the lifetime of the page. */
export function grainTexture() {
  if (soft) return soft;
  const n = 32,
    data = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) {
    const x = ((i % n) + 0.5) / n - 0.5,
      y = (Math.floor(i / n) + 0.5) / n - 0.5;
    const a = Math.max(0, 1 - Math.hypot(x, y) * 2) ** 1.7;
    data.set([255, 255, 255, a * 255], i * 4);
  }
  soft = new T.DataTexture(data, n, n);
  soft.magFilter = soft.minFilter = T.LinearFilter;
  soft.userData.sharedSurface = true;
  soft.needsUpdate = true;
  return soft;
}
