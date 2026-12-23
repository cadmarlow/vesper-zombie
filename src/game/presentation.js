import * as T from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { FXAAShader } from "three/addons/shaders/FXAAShader.js";
import { cinematicShader, WorldOcclusionPass } from "../rendering.js";
import { knifeModel } from "../assets.js";
import { disposeModel } from "../resources.js";
export class Presentation {
  constructor(canvas, run) {
    this.run = run;
    this.canvas = canvas;
    this.gunCache = new Map();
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
    this.knifeTrail = new T.Mesh(
      new T.RingGeometry(0.25, 0.27, 32, 1, 0.2, 1.9),
      new T.MeshBasicMaterial({
        color: 0xe8e9ce,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: T.DoubleSide,
        blending: T.AdditiveBlending,
      }),
    );
    this.knifeTrail.position.set(0, -0.01, -0.7);
    this.viewScene.add(this.knifeTrail);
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
    this.flashlight = new T.SpotLight(0xd5e8e3, 18, 23, 0.5, 0.65, 1.7);
    this.scene.add(this.flashlight, this.flashlight.target);
    this.flashlight.visible = true;
  }
  // Three r185 caches each WebGPU material's bound textures across frames.
  // Removing a normal or AO map invalidates that cache. Keep these bindings
  // stable and scale resolution, screen effects and LOD on this backend.
  get surfaceQuality() {
    return this.gpu ? "high" : this.run.settings.quality;
  }
  async enableWardGPU() {
    if (
      !navigator.gpu ||
      this.gpuFailed ||
      new URLSearchParams(location.search).get("renderer") === "webgl"
    )
      return;
    try {
      const { createWardRenderer } = await import("../gpu/ward.js");
      const gpu = await createWardRenderer(this);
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
      this.viewScene.environment = this.scene.environment = gpu.studio.texture;
      this.renderSize = null;
      this.resize();
    } catch (error) {
      this.restoreWebGL(error);
    }
  }
  restoreWebGL(error) {
    if (error) {
      console.warn("Pavillon 13 · retour à WebGL", error);
      this.gpuFailed = true;
    }
    if (!this.gpu) return;
    const gpu = this.gpu;
    this.gpu = null;
    this.lensSplash = null;
    Object.assign(this, this.gl);
    this.gl = null;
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
    gpu.dispose();
    this.resize();
    if (error && this.run.world) this.setBodyCamera(true);
  }
  setBodyCamera(enabled) {
    const lamp = this.flashlight;
    this.film.uniforms.bodyCam.value = enabled ? 1 : 0;
    this.film.uniforms.impact.value = 0;
    this.renderer.toneMappingExposure = enabled ? 1.18 : 1.04;
    this.bloom.strength = enabled ? 0.27 : 0.23;
    this.bloom.threshold = enabled ? 0.93 : 1.35;
    this.weaponKey.intensity = enabled ? 0.42 : 2.1;
    this.weaponRim.intensity = enabled ? 0.34 : 1.5;
    lamp.visible = true;
    lamp.castShadow = enabled;
    lamp.color.set(enabled ? 0xfff1d9 : 0xd5e8e3);
    lamp.intensity = enabled ? 63 : 18;
    lamp.distance = enabled ? 28 : 23;
    lamp.angle = enabled ? 0.54 : 0.5;
    lamp.penumbra = enabled ? 0.38 : 0.65;
    lamp.map = null;
    if (enabled) {
      this.reflector ??= lampPattern();
      lamp.map = this.reflector;
      const resolution =
        this.run.touch || this.run.settings.quality === "low" ? 512 : 1024;
      if (lamp.shadow.mapSize.x !== resolution) {
        lamp.shadow.map?.dispose();
        lamp.shadow.map = null;
      }
      lamp.shadow.mapSize.setScalar(resolution);
      lamp.shadow.normalBias = 0.018;
      lamp.shadow.bias = -0.00022;
      lamp.shadow.camera.near = 0.12;
    }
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
    disposeModel(this.knifeTrail);
    this.environmentTarget.dispose();
    this.flashlight.shadow.dispose();
    this.reflector?.dispose();
    this.renderer.dispose();
  }
}

// A flashlight reflector projects a hot centre, spill and a narrow outer ring.
// Use a linear texture so the values below directly modulate incident light.
function lampPattern() {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const ctx = c.getContext("2d");
  const falloff = ctx.createRadialGradient(131, 126, 1, 128, 128, 128);
  for (const [at, value] of [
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
  ])
    falloff.addColorStop(at, `rgb(${value},${value},${value})`);
  ctx.fillStyle = falloff;
  ctx.fillRect(0, 0, 256, 256);
  return new T.CanvasTexture(c);
}
