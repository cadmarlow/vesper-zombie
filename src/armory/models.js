import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import {
  armoryMaterial,
  prepareArmoryMaps,
  reticleMaterial,
  sightGlass,
} from "./material.js";
import { loadModel } from "../model-file.js";

// First-person and world weapon models built by scripts/armory/. A template
// is loaded once per weapon; instances clone the node tree and share
// geometry and materials. Moving parts are empties tagged with a `part`
// extra, attachment points are empties named socket_*.

const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);
const templates = new Map();

const FOLDER = "/models/armory";
export function weaponUrl(id) {
  return `${FOLDER}/${id}.glb`;
}

export function loadWeaponTemplate(id) {
  if (!templates.has(id)) {
    templates.set(
      id,
      loadModel(loader, weaponUrl(id)).then(
        (gltf) => {
          gltf.scene.traverse((o) => {
            if (o.isMesh) o.geometry.userData.sharedSurface = true;
          });
          return gltf.scene;
        },
        (error) => {
          templates.delete(id);
          throw error;
        },
      ),
    );
  }
  return templates.get(id);
}

/** True once the template is in memory (a switch can then be instant). */
export function weaponTemplateReady(id) {
  return templates.get(id)?.settled === true;
}

export async function preloadWeapons(ids, mobile) {
  await prepareArmoryMaps(mobile);
  await Promise.all(
    ids.map((id) =>
      loadWeaponTemplate(id).then((scene) => {
        templates.get(id).settled = true;
        return scene;
      }),
    ),
  );
}

const surfaces = new Map();
/** Normal and wear maps of a weapon, or null: it then shows plain finishes. */
function loadSurface(id, mobile) {
  const size = mobile ? 1024 : 2048;
  const key = `${id}-${size}`;
  if (!surfaces.has(key)) {
    const loader = new T.TextureLoader();
    const load = async (name) => {
      const url = `${FOLDER}/${id}-${name}-${size}.webp`,
        response = await fetch(url);
      if (!response.ok) throw new Error(`HTTP ${response.status}: ${url}`);
      const file = await response.blob(),
        address = URL.createObjectURL(file),
        texture = await loader.loadAsync(address);
      URL.revokeObjectURL(address);
      texture.colorSpace = T.NoColorSpace;
      texture.flipY = false;
      texture.anisotropy = 8;
      texture.userData.sharedSurface = true;
      // For the warm-up, which decodes it off the main thread.
      texture.userData.file = file;
      return texture;
    };
    surfaces.set(
      key,
      Promise.all([load("normal"), load("wear")])
        .then(([normal, wear]) => ({ normal, wear }))
        .catch((error) => {
          console.warn(`Weapon surface unavailable: ${key}`, error);
          surfaces.delete(key);
          return null;
        }),
    );
  }
  return surfaces.get(key);
}

// Resolved resources, for synchronous instancing (teammates, displays).
const resolved = { templates: new Map(), maps: new Map(), surfaces: new Map() };

/**
 * A weapon instance: clone of the template with finish materials. The
 * returned group exposes its parts, sockets and part rest transforms.
 */
export async function createWeapon(id, { camo = 0, mobile = false } = {}) {
  const [template, maps, surface] = await Promise.all([
    loadWeaponTemplate(id),
    prepareArmoryMaps(mobile),
    loadSurface(id, mobile),
  ]);
  templates.get(id).settled = true;
  resolved.templates.set(id, template);
  resolved.maps.set(mobile, maps);
  resolved.surfaces.set(`${id}-${mobile}`, surface);
  return instantiate(id, template, maps, { surface, camo, mobile });
}

// What lies in the level is lit by the lamp of the body camera itself.
const WORLD_SHADE = 0.4;
/**
 * A weapon to put in the level, whose resources are already loaded (the view
 * model streams every weapon in at the start of a run), or null.
 */
export function createWeaponSync(
  id,
  { camo = 0, mobile = false, shade = WORLD_SHADE } = {},
) {
  const template = resolved.templates.get(id);
  const maps = resolved.maps.get(mobile) || resolved.maps.get(!mobile);
  if (!template || !maps) return null;
  const surface =
    resolved.surfaces.get(`${id}-${mobile}`) ||
    resolved.surfaces.get(`${id}-${!mobile}`) ||
    null;
  return instantiate(id, template, maps, { surface, camo, mobile, shade });
}

function instantiate(id, template, maps, { surface, camo, mobile, shade }) {
  const root = template.clone(true);
  root.name = `armory-${id}`;
  const parts = {},
    sockets = {},
    meshes = [];
  root.traverse((o) => {
    if (o.userData.part) parts[o.userData.part] = o;
    if (o.name.startsWith("socket_")) sockets[o.name.slice(7)] = o;
    if (o.isMesh) {
      const name = o.material?.name || "steel";
      // Collimated sights carry their reticle kind as a node extra.
      const reticle = o.userData.reticle || o.parent?.userData.reticle;
      if (reticle) {
        o.material = reticleMaterial(reticle, {
          mobile,
          color: reticle === "eclipse" ? 0x6fffe0 : 0xff2b1c,
        });
        o.renderOrder = 2;
      } else if (name.startsWith("glass")) {
        o.material = sightGlass();
        o.renderOrder = 1;
      } else o.material = armoryMaterial(name, maps, { camo, surface, shade });
      o.castShadow = false;
      o.receiveShadow = false;
      meshes.push(o);
    }
  });
  const rest = new Map();
  for (const p of Object.values(parts))
    rest.set(p, {
      position: p.position.clone(),
      quaternion: p.quaternion.clone(),
    });
  root.userData.armory = { id, camo, parts, sockets, meshes, rest };
  return root;
}

/** True once a weapon can be instanced synchronously. */
export function weaponLoaded(id) {
  return resolved.templates.has(id);
}

/** Restore every moving part to its modelled pose. */
export function resetParts(weapon) {
  const a = weapon.userData.armory;
  for (const [p, r] of a.rest) {
    p.position.copy(r.position);
    p.quaternion.copy(r.quaternion);
  }
}

/** Socket position in the weapon root's frame. */
export function socketPosition(weapon, name, target = new T.Vector3()) {
  const s = weapon.userData.armory.sockets[name];
  if (!s) return null;
  target.set(0, 0, 0);
  let o = s;
  const m = new T.Matrix4();
  // Accumulate local transforms up to (excluding) the weapon root.
  m.identity();
  const chain = [];
  while (o && o !== weapon) {
    chain.push(o);
    o = o.parent;
  }
  for (let i = chain.length - 1; i >= 0; i--) {
    chain[i].updateMatrix();
    m.multiply(chain[i].matrix);
  }
  return target.setFromMatrixPosition(m);
}
