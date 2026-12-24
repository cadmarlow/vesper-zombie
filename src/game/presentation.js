import * as T from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { FXAAShader } from "three/addons/shaders/FXAAShader.js";
import {
  cinematicShader,
  sendAhead,
  softenGlints,
  softenTorch,
  WorldOcclusionPass,
} from "../rendering.js";
import { knifeModel } from "../assets.js";
import { disposeModel } from "../resources.js";
import { LampField, Torch } from "../light-pool.js";
import { siteGlow, siteGround } from "../site/material.js";
// Automatic gain: target level, how hard it corrects, and its two limits.
const SENSOR = { key: 0.2, pull: 0.66, min: 0.07, max: 2.5 };
export class Presentation {
  constructor(canvas, run) {
    this.run = run;
    this.canvas = canvas;
    this.gunCache = new Map();
    this.gpuFailures = 0;
    this.fps = 60;
    this.mobileResolutionScale = 1;
    this.desktopResolutionScale = 1;
    this.resolutionRecovery = 0;
    this.adaptiveOcclusionOff = false;
    this.mobileFrameMs = 16.7;
    this.resolutionTimer = 0;
    // Every frame goes through the composer's own render targets and ends in
    // a full-screen quad, so a multisampled canvas only adds a resolve per
    // frame. Anti-aliasing comes from the FXAA pass.
    softenGlints();
    softenTorch();
    this.renderer = new T.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: "high-performance",
    });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = T.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.toneMapping = T.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.setClearColor(0x111d25);
    sendAhead(this.renderer, [siteGlow.texture, siteGround.texture]);
    this.scene = new T.Scene();
    const pmrem = new T.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.environmentTarget = pmrem.fromScene(room, 0.04);
    this.scene.environment = this.environmentTarget.texture;
    this.scene.environmentIntensity = 0.38;
    room.dispose();
    pmrem.dispose();
    this.camera = new T.PerspectiveCamera(this.run.settings.fov, 1, 0.08, 160);
    this.camera.rotation.order = "YXZ";
    this.scene.add(this.camera);
    this.viewScene = new T.Scene();
    this.viewScene.environment = this.environmentTarget.texture;
    this.viewScene.environmentIntensity = 0.52;
    this.viewCamera = new T.PerspectiveCamera(62, 1, 0.01, 10);
    this.weaponAmbient = new T.HemisphereLight(0xc4dae7, 0x242929, 1.65);
    this.viewScene.add(this.weaponAmbient);
    const key = new T.DirectionalLight(0xdce7ea, 2.1);
    key.position.set(-2, 3, -1);
    this.viewScene.add(key);
    this.weaponKey = key;
    const rim = new T.DirectionalLight(0x779ea8, 1.5);
    rim.position.set(2, 0, 1);
    this.viewScene.add(rim);
    this.weaponRim = rim;
    this.weaponBounce = new T.PointLight(0xffbb77, 0, 5, 1.5);
    this.weaponBounce.position.set(-0.7, 0.2, -1.3);
    this.viewScene.add(this.weaponBounce);
    this.knife = knifeModel();
    this.viewScene.add(this.knife);
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.ao = new WorldOcclusionPass(this.scene, this.camera, 1, 1);
    this.ao.blendIntensity = 1.1;
    this.ao.updateGtaoMaterial({
      radius: 0.48,
      distanceExponent: 1.5,
      thickness: 0.8,
      samples: 8,
    });
    this.ao.updatePdMaterial({
      lumaPhi: 5,
      depthPhi: 2,
      normalPhi: 3,
      radius: 4,
      samples: 8,
    });
    this.composer.addPass(this.ao);
    // First-person models go through the same exposure, bloom and grading.
    this.viewPass = new RenderPass(this.viewScene, this.viewCamera);
    this.viewPass.clear = false;
    this.viewPass.clearDepth = true;
    this.composer.addPass(this.viewPass);
    this.bloom = new UnrealBloomPass(new T.Vector2(1, 1), 0.23, 0.45, 1.35);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.antialias = new ShaderPass(FXAAShader);
    this.composer.addPass(this.antialias);
    this.film = new ShaderPass(cinematicShader);
    this.composer.addPass(this.film);
    this.flash = new T.PointLight(0xffb260, 0, 8, 1);
    this.scene.add(this.flash);
    this.flashlight = new Torch(0xfff1d9, 60, 30, 0.54, 0.38, 1.7);
    this.scene.add(this.flashlight, this.flashlight.target);
    // First bounce of the beam.
    this.bounce = new T.PointLight(0xfff0dc, 0, 9, 1.35);
    // What the reflector throws around its beam. It starts beside the lens:
    // its shadows hide behind what casts them, so none are drawn.
    this.spill = new T.SpotLight(0xffead5, 0, 18, 1.25, 1, 1.25);
    this.spill.target = this.flashlight.target;
    this.scene.add(this.bounce, this.spill);
    this.grade = { ...SENSOR };
  }
  /** On WebGPU every lamp near the player goes through one looped light. */
  feedLights() {
    const { field } = this;
    field.begin(this.spill);
    for (const light of [this.bounce, this.flash]) field.add(light, true);
    for (const torch of this.run.world?.torches || []) field.add(torch);
    for (const { light } of this.run.world?.pool?.slots || []) field.add(light);
    for (const light of this.run.world?.lights || []) field.add(light.light);
  }
  // Three r185 caches each WebGPU material's bound textures across frames.
  // Removing a normal or AO map invalidates that cache. Keep these bindings
  // stable and scale resolution, screen effects and LOD on this backend.
  get surfaceQuality() {
    return this.gpu ? "high" : this.run.settings.quality;
  }
  /**
   * Phones stay on WebGL 2: this engine asks them for more work, and holds
   * the picture for every shader a fight discovers.
   */
  async enableGPU() {
    const asked = new URLSearchParams(location.search).get("renderer");
    if (
      !navigator.gpu ||
      this.gpuFailed ||
      this.gpu ||
      asked === "webgl" ||
      (this.run.touch && asked !== "webgpu")
    )
      return;
    try {
      const { createGPURenderer } = await import("../gpu/renderer.js");
      const gpu = await createGPURenderer(this);
      if (this.run.state !== "loading") {
        gpu.dispose();
        return;
      }
      this.gl = {
        renderer: this.renderer,
        composer: this.composer,
        environmentTarget: this.environmentTarget,
      };
      this.gpu = gpu;
      this.renderer = gpu.renderer;
      this.composer = gpu;
      this.environmentTarget = gpu.studio;
      this.scene.add((this.field = new LampField()));
      this.flash.visible = this.bounce.visible = this.spill.visible = false;
      this.viewScene.environment = this.scene.environment = gpu.studio.texture;
      this.renderSize = null;
      this.resize();
    } catch (error) {
      this.restoreWebGL(error);
    }
  }
  /** A device lost once may be back for the next run. Twice is no accident. */
  retryGPU() {
    this.gpuFailed = this.gpuFailures > 1;
  }
  restoreWebGL(error) {
    if (error) {
      console.warn("NÉCROSE · retour à WebGL", error);
      this.gpuFailed = true;
      this.gpuFailures++;
    }
    if (!this.gpu) return;
    const gpu = this.gpu;
    this.gpu = null;
    this.lensSplash = null;
    Object.assign(this, this.gl);
    this.gl = null;
    this.field?.removeFromParent();
    this.field = null;
    this.flash.visible = this.bounce.visible = this.spill.visible = true;
    for (const camera of [this.camera, this.viewCamera]) {
      camera.coordinateSystem = T.WebGLCoordinateSystem;
      camera.updateProjectionMatrix();
    }
    this.scene.environment = this.viewScene.environment =
      this.environmentTarget.texture;
    if (this.mapEnvironment) {
      this.mapEnvironment.dispose();
      this.mapEnvironment = null;
    }
    this.flashlight.shadow.map?.dispose();
    this.flashlight.shadow.map = null;
    this.flashlight.shadow.camera.coordinateSystem = T.WebGLCoordinateSystem;
    this.flashlight.shadow.camera.updateProjectionMatrix();
    this.renderSize = null;
    this.viewModel?.forget();
    gpu.dispose();
    this.resize();
    if (error && this.run.world) this.setBodyCamera();
  }
  /** Blood and bile dry out of sight on the glass, whichever film shows them. */
  soilLens() {
    const { stain } = this.film.uniforms,
      splash = this.lensSplash;
    if (!splash) {
      stain.value.x = 0;
      return;
    }
    const age = this.run.time - splash.time;
    stain.value.set(
      splash.strength * (1 - T.MathUtils.smoothstep(age, 0.65, 3.8)),
      age,
      splash.seed,
      splash.bile ? 1 : 0,
    );
  }
  /** Compile for the target that will really be drawn, on either backend. */
  compile(object, camera, scene) {
    if (this.gpu) return this.gpu.compile(object, camera, scene);
    // The film's own target is linear: programs made for the screen would
    // never be used, and the first frames would make them all again.
    const { renderer } = this,
      previous = renderer.getRenderTarget();
    renderer.setRenderTarget(this.composer.readBuffer);
    const materials = renderer.compile(object, camera, scene);
    renderer.setRenderTarget(previous);
    return this.compiled(materials).then(() =>
      object.traverse(({ material }) => {
        // On its first use a program is asked for its uniforms, and the page
        // waits for the driver's answer. Better now than in a fight.
        for (const m of material ? [material].flat() : [])
          renderer.properties.get(m).currentProgram?.getUniforms();
      }),
    );
  }
  /**
   * three's own compileAsync() throws, and never ends, when a run is left
   * while the driver still works: its materials are gone by then.
   */
  async compiled(materials) {
    const { properties } = this.renderer;
    for (const material of materials)
      while (properties.get(material).currentProgram?.isReady() === false)
        await new Promise((done) => setTimeout(done, 10));
  }
  setBodyCamera() {
    const lamp = this.flashlight,
      gpu = !!this.gpu;
    this.film.uniforms.bodyCam.value = 1;
    this.film.uniforms.impact.value = this.film.uniforms.loss.value = 0;
    this.lensSplash = null;
    Object.assign(this.grade, SENSOR, this.run.world?.sensor);
    this.renderer.toneMappingExposure = gpu ? 1 : 1.18;
    this.bloom.strength = 0.27;
    this.bloom.threshold = 0.93;
    lamp.visible = lamp.castShadow = true;
    lamp.color.set(0xfff1d9);
    lamp.intensity = 60;
    lamp.distance = gpu ? 34 : 28;
    lamp.decay = gpu ? 1.25 : 1.7;
    lamp.angle = gpu ? 0.74 : 0.54;
    lamp.penumbra = gpu ? 0.7 : 0.38;
    if (this.reflector?.wide !== gpu) {
      this.reflector?.dispose();
      this.reflector = lampPattern(gpu);
      this.reflector.wide = gpu;
    }
    lamp.map = this.reflector;
    const { quality } = this.run.settings;
    const resolution =
      this.run.touch || quality === "low"
        ? 512
        : gpu && quality === "high"
          ? 2048
          : 1024;
    if (lamp.shadow.mapSize.x !== resolution) {
      lamp.shadow.map?.dispose();
      lamp.shadow.map = null;
    }
    lamp.shadow.mapSize.setScalar(resolution);
    lamp.shadow.normalBias = 0.018;
    lamp.shadow.bias = -0.00022;
    lamp.shadow.radius = resolution === 2048 ? 2.4 : 1.4;
    lamp.shadow.camera.near = 0.12;
  }
  resize() {
    this.needsRender = true;
    const w = innerWidth,
      h = window.visualViewport?.height || innerHeight;
    const cap = this.run.touch
      ? this.run.settings.quality === "high"
        ? 2
        : this.run.settings.quality === "medium"
          ? 1.5
          : 1
      : this.run.settings.quality === "high"
        ? 1.65
        : this.run.settings.quality === "medium"
          ? 1.15
          : 1;
    const budget = this.run.settings.quality === "high" ? 1600000 : 1000000;
    const nativeRatio = Math.min(
      devicePixelRatio,
      cap,
      Math.sqrt((this.run.touch ? budget : 2600000) / (w * h)),
    );
    const ratio = Math.max(
      Math.min(nativeRatio, 0.75),
      nativeRatio *
        (this.run.touch
          ? this.mobileResolutionScale
          : this.desktopResolutionScale),
    );
    const composerRatio = ratio;
    const previous = this.renderSize;
    // Browser bars can emit both viewport and window resize events. Avoid
    // allocating the same render targets twice for one viewport change.
    if (!previous || previous.ratio !== ratio)
      this.renderer.setPixelRatio(ratio);
    if (!previous || previous.w !== w || previous.h !== h)
      this.renderer.setSize(w, h);
    // The composer otherwise stays at 1× and stretches the world on Retina screens.
    if (this.gpu) {
      this.gpu.resize(
        this.renderer.domElement.width,
        this.renderer.domElement.height,
        this.run.touch || this.run.settings.quality === "low" ? 0 : 4,
      );
    } else {
      if (!previous || previous.composerRatio !== composerRatio)
        this.composer.setPixelRatio(composerRatio);
      if (!previous || previous.w !== w || previous.h !== h)
        this.composer.setSize(w, h);
    }
    this.renderSize = { w, h, ratio, composerRatio };
    this.antialias.uniforms.resolution.value.set(
      1 / (w * ratio),
      1 / (h * ratio),
    );
    this.film.uniforms.texel.value.copy(
      this.antialias.uniforms.resolution.value,
    );
    this.ao.enabled =
      !this.run.touch &&
      this.run.settings.quality === "high" &&
      !this.adaptiveOcclusionOff;
    this.ao.setSize(
      Math.max(1, Math.floor(w * ratio * 0.5)),
      Math.max(1, Math.floor(h * ratio * 0.5)),
    );
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.viewCamera.aspect = w / h;
    this.viewCamera.fov = this.run.touch ? 58 : 62;
    this.viewCamera.updateProjectionMatrix();
    this.bloom.enabled = this.run.settings.quality !== "low";
  }
  dispose() {
    this.restoreWebGL();
    this.viewEffects?.dispose();
    this.viewModel?.dispose();
    for (const pass of this.composer.passes) pass.dispose?.();
    this.composer.dispose();
    disposeModel(this.knife);
    this.environmentTarget.dispose();
    this.flashlight.shadow.dispose();
    this.reflector?.dispose();
    this.renderer.dispose();
  }
}

// A flashlight reflector projects a hot centre, spill and a narrow outer ring.
// Use a linear texture so the values below directly modulate incident light.
function lampPattern(wide) {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const ctx = c.getContext("2d");
  const falloff = ctx.createRadialGradient(131, 126, 1, 128, 128, 128);
  const rings = wide
    ? [
        [0, 255],
        [0.1, 240],
        [0.2, 178],
        [0.27, 122],
        [0.29, 130],
        [0.36, 88],
        [0.52, 58],
        [0.7, 40],
        [0.76, 45],
        [0.8, 33],
        [0.95, 14],
        [1, 0],
      ]
    : NARROW;
  for (const [at, value] of rings) {
    falloff.addColorStop(at, `rgb(${value},${value},${value})`);
  }
  ctx.fillStyle = falloff;
  ctx.fillRect(0, 0, 256, 256);
  return new T.CanvasTexture(c);
}
const NARROW = [
  [0, 255],
  [0.15, 243],
  [0.29, 186],
  [0.34, 130],
  [0.36, 144],
  [0.42, 83],
  [0.67, 53],
  [0.76, 64],
  [0.79, 46],
  [0.96, 12],
  [1, 0],
];
