import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { PERKS } from "./content/rules.js";
import { loadModel } from "./model-file.js";

// The tonic bottle, built offline in scripts/supplies/. Its template and its
// textures belong to the renderer.
const BOTTLE = "tonic-bottle";
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const templates = new Map(),
  finishes = new Map(),
  textures = new Map(),
  labels = new Map(),
  sources = new Map();
let mobile = false;
const loadedTextures = new Set();
const shared = (object) => {
  object.userData.sharedSurface = true;
  if (object.isTexture) loadedTextures.add(object);
  return object;
};
export const supplyTextures = () => loadedTextures;

function texture(url) {
  if (!textures.has(url))
    textures.set(
      url,
      new T.TextureLoader()
        .loadAsync(url)
        .then((t) => {
          t.anisotropy = 4;
          t.flipY = false;
          return shared(t);
        })
        .catch((error) => {
          textures.delete(url);
          throw error;
        }),
    );
  return textures.get(url);
}
export async function prepareSupplies(touch = false) {
  mobile = touch;
  await document.fonts?.load('600 64px "Barlow Condensed"').catch(() => {});
  const key = `${BOTTLE}:${touch}`;
  if (!templates.has(key))
    templates.set(
      key,
      (async () => {
        const [gltf, wear, normal] = await Promise.all([
          loadModel(
            loader,
            `/models/supplies/${BOTTLE}${touch ? "-mobile" : ""}.glb`,
          ),
          texture(`/models/supplies/${BOTTLE}-wear-${touch ? 256 : 512}.webp`),
          texture(`/textures/metal-normal-${touch ? 512 : 1024}.webp`).catch(
            () => null,
          ),
        ]);
        sources.set(key, { wear, normal });
        gltf.scene.traverse((o) => {
          if (!o.isMesh) return;
          shared(o.geometry);
          o.material = finish(
            "health",
            o.material.name.split(".")[0],
            wear,
            normal,
            touch,
          );
          o.receiveShadow = true;
        });
        return gltf.scene;
      })().catch((error) => {
        templates.delete(key);
        console.warn(`Supply model unavailable: ${BOTTLE}`, error);
        return null;
      }),
    );
  const template = await templates.get(key);
  if (template)
    templates.set(
      key,
      Object.assign(Promise.resolve(template), { model: template }),
    );
}

function finish(kind, name, wear, normal, touch) {
  const key = `${kind}:${name}:${touch}`;
  if (finishes.has(key)) return finishes.get(key);
  const { color } = PERKS[kind];
  const options = {
    metal: { color: 0xb3a188, roughness: 0.29, metalness: 0.87 },
    dark: { color: 0x171d1b, roughness: 0.58, metalness: 0.28 },
    ivory: { color: 0xd2c6a8, roughness: 0.43, metalness: 0.12 },
    glass: {
      color: 0x638c7b,
      roughness: 0.12,
      metalness: 0.25,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    },
    liquid: {
      color,
      roughness: 0.28,
      metalness: 0.12,
      emissive: color,
      emissiveIntensity: 0.1,
    },
    lens: { color: 0x264e5e, roughness: 0.095, metalness: 0.82 },
    light: {
      color,
      emissive: color,
      emissiveIntensity: 1.15,
      roughness: 0.33,
      metalness: 0.25,
    },
    print: {
      color: 0xffffff,
      map: tonicLabel(kind, touch),
      roughness: 0.64,
      metalness: 0.1,
    },
  };
  const material = new T.MeshStandardMaterial(options[name] || options.dark);
  material.name = name;
  if (!["print", "glass", "light", "lens", "liquid"].includes(name)) {
    if (normal) {
      normal.wrapS = normal.wrapT = T.RepeatWrapping;
      normal.channel = 1;
      normal.repeat.set(16, 16);
      material.normalMap = normal;
      material.normalScale.set(0.18, 0.18);
    }
    material.userData.supplyWear = wear;
    material.onBeforeCompile = (shader) => {
      shader.uniforms.supplyWear = { value: wear };
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          "#include <common>\nvarying vec2 vSupplyUv; varying vec3 vSupplyPos;",
        )
        .replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\nvSupplyUv=uv; vSupplyPos=position;",
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
        uniform sampler2D supplyWear; varying vec2 vSupplyUv; varying vec3 vSupplyPos;
        float supplyHash(vec3 p) { return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453); }
        float supplyNoise(vec2 p) {
          vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
          return mix(mix(supplyHash(vec3(i,0)),supplyHash(vec3(i+vec2(1,0),0)),f.x),mix(supplyHash(vec3(i+vec2(0,1),0)),supplyHash(vec3(i+vec2(1,1),0)),f.x),f.y);
        }
      `,
        )
        .replace(
          "#include <color_fragment>",
          `#include <color_fragment>
        vec3 sw=texture2D(supplyWear,vSupplyUv).rgb;
        float grain=supplyHash(floor(vSupplyPos*530.));
        float patina=supplyNoise(vSupplyPos.xy*7.+vSupplyPos.z*.6);
        float streak=supplyNoise(vec2(vSupplyPos.x*70.+vSupplyPos.z*47.,vSupplyPos.y*2.2));
        float chip=smoothstep(.12,.65,sw.g*(.6+grain*.8));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.39,.37,.31),chip*.7);
        diffuseColor.rgb*=mix(.53,1.,sw.r)*(1.-sw.b*.33);
        diffuseColor.rgb*=.96+grain*.08;
        diffuseColor.rgb*=mix(.92,1.04,patina)*mix(.9,1.,smoothstep(.2,.6,streak));
      `,
        )
        .replace(
          "#include <roughnessmap_fragment>",
          "#include <roughnessmap_fragment>\nroughnessFactor=clamp(roughnessFactor+sw.b*.18-chip*.12+(grain-.5)*.045,.17,.98);",
        );
    };
    material.customProgramCacheKey = () => "vesper-supply-wear-1";
  }
  finishes.set(key, shared(material));
  return material;
}

function instance() {
  const template = templates.get(`${BOTTLE}:${mobile}`)?.model;
  if (template) return template.clone(true);
  // A failed download still leaves something to drink from.
  const group = new T.Group();
  const glass = new T.MeshStandardMaterial({
    name: "glass",
    color: 0x638c7b,
    roughness: 0.2,
    transparent: true,
    opacity: 0.65,
  });
  const body = new T.Mesh(
    new T.CylinderGeometry(0.036, 0.036, 0.15, 32),
    glass,
  );
  body.position.y = 0.075;
  const shoulder = new T.Mesh(
    new T.CylinderGeometry(0.014, 0.036, 0.045, 32),
    glass,
  );
  shoulder.position.y = 0.1725;
  const neck = new T.Mesh(
    new T.CylinderGeometry(0.014, 0.014, 0.04, 24),
    glass,
  );
  neck.position.y = 0.215;
  const label = new T.Mesh(
    new T.CylinderGeometry(0.0364, 0.0364, 0.1, 32, 1, true),
    new T.MeshStandardMaterial({
      name: "print",
      map: tonicLabel("health", mobile),
    }),
  );
  label.position.y = 0.08;
  const cap = new T.Group();
  cap.userData.supplyPart = "cap";
  cap.position.y = 0.24;
  cap.add(
    new T.Mesh(
      new T.CylinderGeometry(0.018, 0.018, 0.017, 24),
      new T.MeshStandardMaterial({
        name: "metal",
        color: 0xb3a188,
        metalness: 0.85,
        roughness: 0.28,
      }),
    ),
  );
  group.add(body, shoulder, neck, label, cap);
  return group;
}

function tonicLabel(kind, touch) {
  const key = `${kind}:${touch}`;
  if (labels.has(key)) return labels.get(key);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = touch ? 256 : 512;
  const c = canvas.getContext("2d");
  c.scale(canvas.width / 512, canvas.height / 512);
  const color = `#${new T.Color(PERKS[kind].color).getHexString()}`;
  c.fillStyle = "#d9ccac";
  c.fillRect(0, 0, 512, 512);
  c.fillStyle = color;
  c.fillRect(0, 0, 512, 58);
  c.fillRect(0, 454, 512, 58);
  c.strokeStyle = "#4d4436";
  c.lineWidth = 3;
  c.strokeRect(20, 75, 472, 362);
  c.textAlign = "center";
  c.fillStyle = "#222923";
  c.font = '600 28px "Barlow Condensed"';
  c.fillText("V E S P E R", 256, 111);
  c.font = '600 82px "Barlow Condensed"';
  c.fillText(
    { health: "FER", speed: "NERFS", rate: "MAIN", focus: "VEILLEUR" }[kind],
    256,
    263,
    430,
  );
  c.font = '600 34px "Barlow Condensed"';
  c.fillText(PERKS[kind].title, 256, 338, 435);
  c.font = '400 23px "Barlow Condensed"';
  c.fillText("TONIQUE · 25 cl", 256, 397);
  const t = shared(new T.CanvasTexture(canvas));
  t.colorSpace = T.SRGBColorSpace;
  t.flipY = false;
  t.anisotropy = 4;
  labels.set(key, t);
  return t;
}

export function createTonic(kind) {
  const root = instance(),
    source = sources.get(`${BOTTLE}:${mobile}`),
    parts = {};
  root.traverse((o) => {
    if (o.userData.supplyPart) parts[o.userData.supplyPart] = o;
    if (!o.isMesh) return;
    if (source)
      o.material = finish(
        kind,
        o.material.name,
        source.wear,
        source.normal,
        mobile,
      );
    else if (o.material.name === "print")
      o.material.map = tonicLabel(kind, mobile);
    o.castShadow = o.receiveShadow = false;
    o.frustumCulled = false;
    if (o.material.transparent) o.renderOrder = 2;
  });
  return { root, cap: parts.cap, liquid: parts.liquid };
}
