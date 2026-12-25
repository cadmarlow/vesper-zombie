import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { WEAPONS } from "./content/weapons.js";
import { createWeaponSync } from "./armory/models.js";
import { RIGS } from "./armory/catalog.js";
import { dressFlash, FLASH_STYLES } from "./armory/effects.js";
import { dull } from "./dull.js";
import { HORDE_BONES } from "./horde/bones.js";
import { SHADE } from "./horde/infected.js";
import { REFERENCE_HIP, hordeClip } from "./horde/library.js";
import { disposeModel } from "./resources.js";
import { loadModel } from "./model-file.js";
import { createMotion, moveSurvivor } from "./survivor-motion.js";

// The other players of a co-op game: one equipped body, built by
// scripts/survivor/build.mjs, that everybody shares. What tells a teammate
// from the next is the colour of the light sticks and of the bands they wear.

export const TEAM_COLORS = [0xe8a64a, 0x52bfe0, 0xe0655c, 0x8fd47c];
let template, loading;
export function prepareSurvivor() {
  return (loading ||= loadModel(new GLTFLoader(), "/models/survivor.glb")
    .then((gltf) => {
      gltf.scene.traverse((o) => {
        if (!o.isMesh) return;
        o.geometry.userData.sharedSurface = true;
        o.material.userData.sharedSurface = true;
        dull(o.material).color.setScalar(SHADE);
        for (const texture of Object.values(o.material))
          if (texture?.isTexture) {
            texture.userData.sharedSurface = true;
            texture.anisotropy = 8;
          }
      });
      template = gltf;
    })
    .catch((error) => {
      loading = null;
      throw error;
    }));
}

/** What is lit or reflects in the colour of its owner: a material of its own. */
const FITTINGS = {
  signal: (color) =>
    new T.MeshBasicMaterial({ color: new T.Color(color).multiplyScalar(1.7) }),
  band: (color) =>
    new T.MeshStandardMaterial({
      color: new T.Color(color).multiplyScalar(SHADE * 0.7),
      roughness: 0.6,
    }),
  lens: () => new T.MeshBasicMaterial({ color: 0x000000 }),
  led: () => new T.MeshBasicMaterial({ color: new T.Color(3, 0.06, 0.03) }),
};

export function survivorModel(color = TEAM_COLORS[0]) {
  if (!template)
    throw new Error("Survivor must be prepared before starting co-op");
  const g = new T.Group(),
    body = clone(template.scene),
    mount = new T.Group(),
    fittings = {};
  g.name = "survivor";
  g.add(body, mount);
  let mesh = null;
  body.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    const { name } = o.material;
    if (FITTINGS[name]) o.material = fittings[name] = FITTINGS[name](color);
    else {
      mesh = o;
      o.castShadow = true;
    }
    o.receiveShadow = true;
    // Every pose fits in there, on its feet or on its back.
    o.boundingSphere = new T.Sphere(new T.Vector3(0, 0.9, 0), 1.9);
  });
  const bones = Object.fromEntries(
    Object.entries(HORDE_BONES).map(([key, name]) => [
      key,
      body.getObjectByName(name),
    ]),
  );
  g.userData = {
    body,
    bones,
    fittings,
    mount,
    motion: createMotion(g, {
      mesh,
      bones,
      clips: template.animations,
      meta: template.parser.json.extras.survivor,
      ground: {
        hips: REFERENCE_HIP,
        clips: {
          Drop: hordeClip("fall_to_crawl"),
          Prone: hordeClip("getup_prone"),
          Over: hordeClip("getup_prone_m"),
        },
      },
    }),
    gun: null,
    gunId: null,
    weapon: null,
  };
  return g;
}

const stocks = new Map();
/** Where a weapon ends, against the shoulder: read once from its model. */
function stockOf(look, gun) {
  if (stocks.has(look)) return stocks.get(look);
  const point = new T.Vector3(),
    ends = [];
  let back = -Infinity;
  gun.updateMatrixWorld(true);
  const own = new T.Matrix4().copy(gun.matrixWorld).invert();
  gun.traverse(({ isMesh, geometry, matrixWorld }) => {
    if (!isMesh) return;
    const { position } = geometry.attributes,
      to = new T.Matrix4().multiplyMatrices(own, matrixWorld);
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i).applyMatrix4(to);
      back = Math.max(back, point.z);
      ends.push([point.y, point.z]);
    }
  });
  const heights = ends.filter(([, z]) => z > back - 0.02).map(([y]) => y),
    stock = [0, (Math.min(...heights) + Math.max(...heights)) / 2, back];
  stocks.set(look, stock);
  return stock;
}

/** The grip of one hand in the space of the weapon, whatever part bears it. */
function gripOf(gun, { knuckle, forward, lateral, space }) {
  const part = space && gun.userData.armory.parts[space];
  const [at, along, across] = [knuckle, forward, lateral].map((v) =>
    new T.Vector3().fromArray(v),
  );
  if (part) {
    for (const v of [at, along, across]) v.applyQuaternion(part.quaternion);
    at.add(part.position);
  }
  return { knuckle: at, forward: along, lateral: across };
}

/** Put a weapon in the hands of a teammate, in place of the previous one. */
export function equipSurvivor(g, gun, weapon) {
  const d = g.userData;
  if (d.gun) {
    d.gun.removeFromParent();
    disposeModel(d.gun);
  }
  d.mount.add(gun);
  d.gun = gun;
  d.weapon = weapon && { mount: d.mount, ...weapon };
  return gun;
}

/**
 * A teammate's weapon. Until the armory has streamed the new one in, the one
 * they had stays in their hands.
 */
export function survivorWeapon(g, id, upgraded, level = upgraded ? 1 : 0) {
  const d = g.userData,
    look = WEAPONS[id].look || id,
    key = `${id}-${level}`;
  if (d.gunId === key) return d.gun;
  const gun = createWeaponSync(look, { camo: level });
  if (!gun) return d.gun;
  const rig = RIGS[look],
    { sockets, meshes } = gun.userData.armory;
  for (const mesh of meshes) mesh.castShadow = mesh.receiveShadow = true;
  const flash = new T.Group();
  flash.position.copy(sockets.muzzle.position);
  flash.visible = false;
  gun.add(flash);
  dressFlash(flash, FLASH_STYLES[rig.flash] || FLASH_STYLES.rifle, level > 0);
  gun.userData.flash = flash;
  d.gunId = key;
  return equipSurvivor(g, gun, {
    pistol: look === "vigil",
    butt: stockOf(look, gun),
    sight: sockets.sight_rear.position.y,
    sling: rig.sprint.rotation,
    kick: rig.kick.back,
    grips: {
      right: gripOf(gun, rig.grips.right),
      left: gripOf(gun, rig.grips.left),
    },
  });
}

const STANDING = {
  pitch: 0,
  crouch: false,
  sprint: false,
  raised: false,
  down: false,
  dead: false,
  held: false,
  healing: false,
  reviving: false,
  flying: false,
  ground: null,
};
/**
 * Pose a teammate at time `t`. Their speed is read from the places they have
 * been at; `intent` is described in survivor-motion.js.
 */
export function animateSurvivor(g, t, intent = {}) {
  const d = g.userData;
  const dt = Math.max(0, Math.min(0.1, t - (d.time ?? t)));
  d.time = t;
  // Both hands are busy, or hold nothing any more.
  const { dead, held, healing, reviving } = intent;
  if (d.gun) d.gun.visible = !(dead || held || healing || reviving);
  moveSurvivor(
    g,
    d.motion,
    { ...STANDING, ...intent },
    d.gun?.visible ? d.weapon : null,
    dt,
  );
}
export function releaseSurvivor(g) {
  disposeModel(g);
}
