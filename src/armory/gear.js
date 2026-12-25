import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { FINISHES, armoryMaterial, prepareArmoryMaps } from "./material.js";
import { loadModel } from "../model-file.js";

// What the hands bring out besides the weapons: the combat knife, the
// fragmentation grenade, the bottle of the tonics (bottle.js) and the syringe
// of the aid posts (dose.js), built by scripts/armory/build-gear.mjs. They wear finishes like the weapons, each
// with maps of its own.

Object.assign(FINISHES, {
  // Phosphated carbon steel: a dead grey that never shines, bare where it was
  // ground. Its tone is old blood, dried in the recesses.
  parkerized: {
    color: 0x33342f,
    metalness: 0.35,
    roughness: 0.62,
    detail: "micro",
    tile: 1.4,
    normal: 0.16,
    edge: 0xb4b0a8,
    edgeMetal: 0.86,
    edgeRough: 0.27,
    wear: 0.95,
    cavity: 0.9,
    smudge: 0.5,
    ao: 1,
    tone: 0x1f0a06,
  },
  // Stacked washers: dark with sweat, polished by the palm.
  leather: {
    color: 0x4a3322,
    metalness: 0,
    roughness: 0.68,
    detail: "hide",
    tile: 1.5,
    normal: 0.35,
    edge: 0x66492f,
    edgeMetal: 0,
    edgeRough: 0.4,
    wear: 0.7,
    cavity: 0.9,
    smudge: 0.3,
    ao: 1,
    tone: 0x120b07,
  },
  // Olive enamel over cast iron, brown with rust where it has chipped. Its
  // tone is the yellow paint of the markings.
  cast_iron: {
    color: 0x3b3b29,
    metalness: 0,
    roughness: 0.6,
    detail: "stipple",
    tile: 1.1,
    normal: 0.22,
    edge: 0x6c6253,
    edgeMetal: 0.55,
    edgeRough: 0.42,
    wear: 0.95,
    cavity: 0.95,
    smudge: 0.35,
    ao: 1,
    tone: 0x7c5f22,
  },
});
// The same enamel in the world. The chest lamp is far stronger there than the
// light on the hands: its sheen would turn the iron into porcelain.
FINISHES.cast_iron_world = {
  ...FINISHES.cast_iron,
  color: 0x14140d,
  metalness: 0.8,
  roughness: 0.95,
  edge: 0x2e261c,
  edgeMetal: 1,
  edgeRough: 0.8,
  tone: 0x2b210c,
};

const FOLDER = "/models/armory";
// Width of the maps, on desktop and on phones.
const SIZES = {
  knife: [1024, 512],
  grenade: [704, 352],
  tonic: [1024, 768],
  syringe: [1024, 512],
};
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const loading = new Map(),
  loaded = new Map();

function picture(id, name, size, color = false) {
  return new T.TextureLoader()
    .loadAsync(`${FOLDER}/${id}-${name}-${size}.webp`)
    .then((texture) => {
      texture.colorSpace = color ? T.SRGBColorSpace : T.NoColorSpace;
      texture.flipY = false;
      texture.anisotropy = 8;
      texture.userData.sharedSurface = true;
      return texture;
    });
}

async function fetchGear(id, mobile) {
  const size = SIZES[id][mobile ? 1 : 0];
  const [gltf, maps, normal, wear] = await Promise.all([
    loadModel(loader, `${FOLDER}/${id}.glb`),
    prepareArmoryMaps(mobile),
    picture(id, "normal", size),
    picture(id, "wear", size),
  ]);
  const surface = { normal, wear };
  const hand = gltf.scene,
    world = hand.clone(true);
  const dress = (model, place) =>
    model.traverse((o) => {
      if (!o.isMesh) return;
      o.geometry.userData.sharedSurface = true;
      const finish = o.material.name + place;
      o.material = armoryMaterial(
        FINISHES[finish] ? finish : o.material.name,
        maps,
        { surface },
      );
    });
  dress(world, "_world");
  dress(hand, "");
  loaded.set(id, { hand, world, surface });
}

/** Load a piece once per session; `gear` then copies it at once. */
export function loadGear(id, mobile = false) {
  if (!loading.has(id))
    loading.set(
      id,
      fetchGear(id, mobile).catch((error) => {
        loading.delete(id);
        throw error;
      }),
    );
  return loading.get(id);
}

/**
 * A copy of a loaded piece sharing its geometry and materials, or null. It is
 * finished for the light of the "hand" or of the "world".
 */
export const gear = (id, place = "hand") =>
  loaded.get(id)?.[place].clone(true) ?? null;

/** Every map loaded so far, for the renderer to have it before it is seen. */
export const gearTextures = () =>
  [...loaded.values()].flatMap(({ surface }) => Object.values(surface));

/** What comes off a piece: the lever and the ring of the grenade. */
export function looseParts(piece) {
  const parts = [];
  piece.traverse((o) => o.userData.part && parts.push(o));
  return parts;
}

/**
 * Fresh blood laid over the finish of the knife: 0 clean, 1 just used. It
 * darkens as it dries before it goes.
 */
export class FreshBlood {
  constructor(model, mobile) {
    const size = mobile ? 256 : 512;
    this.material = new T.MeshStandardMaterial({
      metalness: 0,
      roughness: 0.16,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    });
    this.material.name = "fresh-blood";
    this.layers = [];
    const meshes = [];
    model.traverse((o) => o.isMesh && meshes.push(o));
    for (const o of meshes) {
      const layer = new T.Mesh(o.geometry, this.material);
      layer.renderOrder = 1;
      layer.visible = false;
      o.add(layer);
      this.layers.push(layer);
    }
    this.level = 0;
    this.ready = Promise.all([
      picture("knife", "fresh", size, true),
      picture("knife", "fresh-normal", size),
    ]).then(([map, normalMap]) => {
      this.material.map = map;
      this.material.normalMap = normalMap;
      this.material.needsUpdate = true;
    });
  }
  dispose() {
    this.material.map?.dispose();
    this.material.normalMap?.dispose();
    this.material.dispose();
  }
  set(level) {
    this.level = level;
    const wet = T.MathUtils.smoothstep(level, 0.25, 0.8);
    this.material.opacity = Math.min(1, level * 1.6);
    this.material.roughness = T.MathUtils.lerp(0.55, 0.16, wet);
    this.material.color.setRGB(1, 1, 1).multiplyScalar(0.4 + 0.6 * wet);
    for (const layer of this.layers) layer.visible = level > 0.01;
  }
}

// Length and width of the bright part of the blade, in the knife's frame.
const BLADE = { root: [0, 0, -0.012], tip: [0, 0.004, -0.178] };

/**
 * What a slow shutter keeps of a fast blade: a thin sheet of steel between
 * where it was and where it is, lit like the blade itself.
 */
export class BladeSmear {
  constructor(root, columns = 12) {
    this.columns = columns;
    const geometry = new T.BufferGeometry();
    const attribute = (name, size) => {
      const a = new T.BufferAttribute(
        new Float32Array(columns * 2 * size),
        size,
      ).setUsage(T.DynamicDrawUsage);
      geometry.setAttribute(name, a);
      return a;
    };
    this.position = attribute("position", 3);
    this.normal = attribute("normal", 3);
    this.color = attribute("color", 4);
    const index = [];
    for (let i = 0; i < columns - 1; i++) {
      const a = i * 2;
      index.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    }
    geometry.setIndex(index);
    this.mesh = new T.Mesh(
      geometry,
      new T.MeshStandardMaterial({
        color: 0x8a8880,
        metalness: 0.45,
        roughness: 0.5,
        side: T.DoubleSide,
        // One sheet: a pass for each side would change nothing.
        forceSinglePass: true,
        transparent: true,
        depthWrite: false,
        vertexColors: true,
      }),
    );
    this.mesh.name = "blade-smear";
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    root.add(this.mesh);
  }
  hide() {
    this.mesh.visible = false;
  }
  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
  /** `place(age, matrix)`: where the knife was `age` seconds ago. */
  draw(place, shutter = 0.024) {
    const { columns } = this;
    let length = 0;
    for (let i = 0; i < columns; i++) {
      place((i / (columns - 1)) * shutter, matrix);
      normal.setFromMatrixColumn(matrix, 0);
      for (const [row, end] of [BLADE.root, BLADE.tip].entries()) {
        point.fromArray(end).applyMatrix4(matrix);
        if (row && i) length += point.distanceTo(last);
        if (row) last.copy(point);
        this.position.setXYZ(i * 2 + row, point.x, point.y, point.z);
        this.normal.setXYZ(i * 2 + row, normal.x, normal.y, normal.z);
      }
    }
    // Slow blades leave nothing.
    const speed = length / shutter,
      strength = T.MathUtils.smoothstep(speed, 1.6, 5) * 0.34;
    this.mesh.visible = strength > 0.01;
    if (!this.mesh.visible) return;
    for (let i = 0; i < columns; i++) {
      const alpha = strength * (1 - i / (columns - 1)) ** 2;
      this.color.setXYZW(i * 2, 1, 1, 1, alpha);
      this.color.setXYZW(i * 2 + 1, 1, 1, 1, alpha * 0.35);
    }
    this.position.needsUpdate =
      this.normal.needsUpdate =
      this.color.needsUpdate =
        true;
  }
}
const matrix = new T.Matrix4(),
  normal = new T.Vector3(),
  point = new T.Vector3(),
  last = new T.Vector3();
