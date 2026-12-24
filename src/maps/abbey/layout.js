import * as T from "three";
import { MOONLIGHT } from "../../content/sky.js";
import { Climate } from "../../site/climate.js";
import { siteGlow } from "../../site/material.js";
import { Sky } from "../../site/sky.js";
import { buildServices, updateServices } from "../services.js";

const { damp, lerp } = T.MathUtils;
/** Light an open night sky sheds on whatever sees it. */
const NIGHT = new T.Color(0.015, 0.022, 0.034);

// Open spaces ask more of the lamp than a room does: between close walls the
// same beam would bleach the picture and drown the candles.
const OPEN = {
    color: [0.001, 0.0014, 0.0021],
    density: 0.013,
    ground: 0.05,
    height: 0.75,
    beam: 0.018,
    shafts: 0.0018,
    torchPower: 4.2,
    echo: 0.5,
    exposure: 1,
  },
  CHURCH = {
    color: [0.0006, 0.0007, 0.0009],
    density: 0.016,
    ground: 0.02,
    height: 1.2,
    beam: 0.021,
    shafts: 0.011,
    torchPower: 4.2,
    echo: 0.35,
    exposure: 1,
  },
  GALLERY = {
    ...OPEN,
    torchPower: 1.9,
    echo: 0.3,
    exposure: 0.72,
    beam: 0.036,
  },
  SACRISTY = {
    ...CHURCH,
    torchPower: 1.5,
    echo: 0.3,
    exposure: 0.8,
    beam: 0.042,
  },
  CRYPT = {
    color: [0.0008, 0.0007, 0.0006],
    density: 0.03,
    ground: 0.03,
    height: 0.5,
    beam: 0.045,
    shafts: 0.003,
    torchPower: 1.5,
    echo: 0.3,
    exposure: 0.75,
  },
  LIBRARY = { ...CRYPT, torchPower: 2.4, exposure: 0.95, beam: 0.032 };
const AIR = {
  churchyard: OPEN,
  "cloister-court": OPEN,
  "cloister-south": GALLERY,
  "cloister-north": GALLERY,
  "cloister-west": GALLERY,
  "cloister-east": GALLERY,
  sacristy: SACRISTY,
  ossuary: CRYPT,
  scriptorium: LIBRARY,
};

export function buildAbbey(world) {
  const { scene, root, field, site } = world;
  world.viewDistance = 130;
  world.probe = new T.Vector3(0, 1.7, 22);
  world.tint = new T.Color(0xe8d9bf);
  world.echo = field ? OPEN.echo : 0.7;
  world.torchPower = field ? OPEN.torchPower : 2.1;
  // The moon makes the picture here: the sensor must not chase the shadows.
  world.sensor = { max: 1.9 };
  const MOON = field ? 4.4 : 1.8;
  world.pool.power = field ? 1.6 : 1;
  scene.background = new T.Color(0x030508);
  // On WebGPU the air is drawn by the camera itself (src/gpu/air.js).
  scene.fog = field ? null : new T.FogExp2(0x0a1016, 0.019);
  scene.environmentIntensity = 0.1;
  // Without the metering of the WebGPU sensor the night has to be opened up.
  world.exposure = field ? 1 : 2.3;
  world.hemi = new T.HemisphereLight(0x8ba2c2, 0x2b2722, field ? 0.05 : 0.3);
  const moon =
    (world.moon =
    world.sun =
      new T.DirectionalLight(0xafc4e6, MOON));
  moon.position.set(...MOONLIGHT).multiplyScalar(80);
  moon.position.z += 3;
  moon.target.position.set(0, 0, 3);
  moon.castShadow = true;
  const { shadow } = moon,
    span = 47;
  Object.assign(shadow.camera, {
    left: -span,
    right: span,
    top: span,
    bottom: -span,
    near: 10,
    far: 150,
  });
  shadow.camera.updateProjectionMatrix();
  shadow.bias = -0.0006;
  shadow.normalBias = 0.05;
  shadow.radius = 1.6;
  // Nothing that casts it moves: drawn once, then again when a door opens.
  shadow.autoUpdate = false;
  shadow.needsUpdate = true;
  root.add(world.hemi, moon, moon.target);
  const sky = new Sky(root, 112, field ? 0.75 : 4);
  const climate = new Climate(world, CHURCH, AIR, {
    reach: 60,
    wind: 0.05,
    moon,
  });
  site.feed("mains", 0);
  buildServices(world);
  let nextStrike = 24 + world.random() * 20,
    strike = -10,
    open = 1;
  /** Far lightning: two or three pulses, then the dark again. */
  const lightning = (age) =>
    age > 0.9
      ? 0
      : Math.exp(-age * 9) +
        (age > 0.16 ? 0.8 * Math.exp(-(age - 0.16) * 13) : 0) +
        (age > 0.42 ? 0.45 * Math.exp(-(age - 0.42) * 8) : 0);
  return {
    update(dt, t) {
      if (world.power !== site.circuits.mains > 0)
        site.feed("mains", world.power ? 1 : 0);
      if (t > nextStrike) {
        strike = t;
        nextStrike = t + 32 + world.random() * 46;
        /** Read by the game: thunder follows the light. */
        world.thunderAt = t + 1.4 + world.random() * 2.6;
      }
      const flash = lightning(t - strike);
      moon.intensity = MOON * (1 + flash * 3.4);
      sky.set(1 + flash * 5);
      siteGlow.sky.value.copy(NIGHT).multiplyScalar(1 + flash * 5);
      const eye = world.viewer?.position;
      if (eye) {
        sky.follow(eye);
        climate.update(dt, eye);
        open = damp(open, site.glow.at(eye.x, eye.z).sky, 4, dt);
        world.open = open;
        world.moonlight = open * (1 + flash * 2);
        world.echo = lerp(1, 0.45, open);
      }
      updateServices(world, dt, t);
    },
    setQuality(quality, mobile) {
      sky.root.visible = true;
      const light = quality === "low" || mobile,
        size = light ? 1024 : 2048;
      shadow.radius = light ? 1 : 1.6;
      if (shadow.mapSize.x === size) return;
      shadow.map?.dispose();
      shadow.map = null;
      shadow.mapSize.setScalar(size);
      shadow.needsUpdate = true;
    },
  };
}
